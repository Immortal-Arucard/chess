// Queen Checkmate bot: iterative-deepening alpha-beta with quiescence.
// It knows the variant: queens are royal, the king is an ordinary piece,
// and the game is won only by attacking every enemy queen with no reply.
import {
  TABLES, allQueensAttacked, attacked, inCheck, insufficientMaterial, legalMoves, makeMove, parseFen,
  positionKey, pseudoMoves, unmakeMove, uciOf
} from './rules.js';

export const LEVELS = [
  { id: 1, label: 'Beginner', depth: 1, ms: 300, noise: 160 },
  { id: 2, label: 'Casual', depth: 2, ms: 500, noise: 60 },
  { id: 3, label: 'Club', depth: 3, ms: 900, noise: 15 },
  { id: 4, label: 'Strong', depth: 5, ms: 1600, noise: 0 },
  { id: 5, label: 'Expert', depth: 8, ms: 3000, noise: 0 }
];
export const DEFAULT_LEVEL = 3;
export function levelOf(id) { return LEVELS.find((l) => l.id === Number(id)) || LEVELS[DEFAULT_LEVEL - 1]; }

export const MATE = 100000;
// Search score to review centipawns: mate in N plies becomes +/-(10000 - N).
export function toCp(score) {
  if (score >= MATE - 500) return 10000 - (MATE - score);
  if (score <= -(MATE - 500)) return -(10000 - (MATE + score));
  return Math.round(score);
}

// Review mode: deeper, no randomness, exact scores for the top two moves.
export const REVIEW_DEPTHS = [
  { id: 'quick', label: 'Quick', ms: 400, depth: 6 },
  { id: 'normal', label: 'Normal', ms: 1000, depth: 9 },
  { id: 'deep', label: 'Deep', ms: 2500, depth: 12 }
];
export function analyse(fen, options) {
  const o = options || {};
  const pick = REVIEW_DEPTHS.find((r) => r.id === o.mode) || REVIEW_DEPTHS[1];
  return search(fen, { level: 5, ms: o.ms || pick.ms, depth: o.depth || pick.depth, multipv: 2, seenKeys: o.seenKeys });
}
// The king is an ordinary piece here, worth about a minor piece. A queen is
// worth more than in standard chess because losing its safety loses the game.
export const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 950, k: 300 };
const CENTER = [];
for (let sq = 0; sq < 64; sq += 1) {
  const f = sq & 7; const r = sq >> 3;
  CENTER.push(14 - 2 * (Math.abs(3.5 - f) + Math.abs(3.5 - r)));
}

export function evaluate(state) {
  // Score from the side to move.
  const b = state.board;
  let score = 0;
  let pieces = 0;
  for (let sq = 0; sq < 64; sq += 1) if (b[sq] && b[sq].toLowerCase() !== 'p') pieces += 1;
  const endgame = pieces <= 8;
  for (let sq = 0; sq < 64; sq += 1) {
    const p = b[sq];
    if (!p) continue;
    const white = p === p.toUpperCase();
    const t = p.toLowerCase();
    let v = VALUES[t];
    const r = sq >> 3;
    if (t === 'p') {
      const f = sq & 7;
      const advance = white ? r - 1 : 6 - r;
      v += advance * (endgame ? 14 : 4);
      if (f >= 2 && f <= 5 && advance > 0) v += (f === 3 || f === 4 ? 12 : 5);
      if ((f === 0 || f === 7) && advance > 0 && !endgame) v -= 6;
    } else if (t === 'n' || t === 'b') {
      v += CENTER[sq] * 2;
      if (r === (white ? 0 : 7)) v -= 12;
    }
    else if (t === 'k') v += endgame ? CENTER[sq] * 2 : CENTER[sq];
    else if (t === 'r') v += (white ? r === 6 : r === 1) ? 15 : 0;
    else if (t === 'q') {
      // Royal queen safety: squares around it covered by the enemy.
      const by = white ? 'b' : 'w';
      let covered = 0;
      for (const n of TABLES.KING[sq]) if (attacked(b, n, by)) covered += 1;
      v -= covered * 9;
      v += endgame ? CENTER[sq] : 0;
    }
    score += white ? v : -v;
  }
  return state.turn === 'w' ? score : -score;
}

function order(moves, killers) {
  for (const m of moves) {
    let s = 0;
    if (m.captured) s += 10 * VALUES[m.captured.toLowerCase()] - VALUES[m.piece.toLowerCase()] + 10000;
    if (m.promotion) s += 9000 + VALUES[m.promotion];
    if (killers && killers.some((k) => k && k.from === m.from && k.to === m.to)) s += 5000;
    m.order = s;
  }
  moves.sort((a, b) => b.order - a.order);
  return moves;
}

class Timeout extends Error {}

export function search(fen, options) {
  const opts = options || {};
  const level = levelOf(opts.level);
  const maxDepth = opts.depth || level.depth;
  const limit = opts.ms != null ? opts.ms : level.ms;
  const random = opts.random || Math.random;
  const seen = new Set(opts.seenKeys || []);
  const state = parseFen(fen);
  const start = Date.now();
  let nodes = 0;
  const killers = [];

  function tick() {
    nodes += 1;
    if ((nodes & 1023) === 0 && Date.now() - start > limit) throw new Timeout();
  }

  function legalOrdered(ply, capturesOnly) {
    const mover = state.turn;
    const list = [];
    for (const m of pseudoMoves(state)) {
      if (capturesOnly && !m.captured && !m.promotion) continue;
      const u = makeMove(state, m);
      if (!inCheck(state, mover)) list.push(m);
      unmakeMove(state, m, u);
    }
    return order(list, killers[ply]);
  }

  function terminal(ply) {
    return allQueensAttacked(state) ? -MATE + ply : 0;
  }

  function quiesce(alpha, beta, ply, qdepth) {
    tick();
    const check = inCheck(state);
    if (check && qdepth < 4) {
      const moves = legalOrdered(ply, false);
      if (!moves.length) return terminal(ply);
      let best = -Infinity;
      for (const m of moves) {
        const u = makeMove(state, m);
        const score = -quiesce(-beta, -alpha, ply + 1, qdepth + 1);
        unmakeMove(state, m, u);
        if (score > best) best = score;
        if (score > alpha) alpha = score;
        if (alpha >= beta) break;
      }
      return best;
    }
    const stand = evaluate(state);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (qdepth >= 8) return stand;
    const moves = legalOrdered(ply, true);
    for (const m of moves) {
      const u = makeMove(state, m);
      const score = -quiesce(-beta, -alpha, ply + 1, qdepth + 1);
      unmakeMove(state, m, u);
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function negamax(depth, alpha, beta, ply) {
    tick();
    if (state.half >= 100 || insufficientMaterial(state)) return 0;
    if (ply > 0 && seen.has(positionKey(state))) return 0;
    if (depth <= 0) return quiesce(alpha, beta, ply, 0);
    const moves = legalOrdered(ply, false);
    if (!moves.length) return terminal(ply);
    let best = -Infinity;
    for (const m of moves) {
      const u = makeMove(state, m);
      const extend = inCheck(state) && ply < 6 ? 1 : 0;
      const score = -negamax(depth - 1 + extend, -beta, -alpha, ply + 1);
      unmakeMove(state, m, u);
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!m.captured) killers[ply] = [m, (killers[ply] || [])[0]];
        break;
      }
    }
    return best;
  }

  const rootMoves = legalMoves(state);
  if (!rootMoves.length) return { uci: null, score: terminal(0), depth: 0, nodes };
  order(rootMoves);
  let scored = rootMoves.map((m) => ({ m, score: 0 }));
  let doneDepth = 0;
  const exact = Math.max(1, Number(opts.multipv) || 1);
  const noise = opts.multipv ? 0 : level.noise;
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const next = [];
    try {
      // With multipv N the window stays open until N moves are scored, so
      // the top N scores are exact; the rest are upper bounds.
      const top = [];
      for (const entry of scored) {
        const m = entry.m;
        const u = makeMove(state, m);
        const key = positionKey(state);
        const alpha = top.length >= exact ? top[exact - 1] : -Infinity;
        let score;
        if (seen.has(key) && opts.repeatCounts && opts.repeatCounts[key] >= 2) score = 0;
        else score = -negamax(depth - 1, -Infinity, -alpha + noise + 1, 1);
        unmakeMove(state, m, u);
        next.push({ m, score });
        top.push(score);
        top.sort((a, b) => b - a);
        if (top.length > exact) top.length = exact;
      }
    } catch (err) {
      if (!(err instanceof Timeout)) throw err;
      break;
    }
    next.sort((a, b) => b.score - a.score);
    scored = next;
    doneDepth = depth;
    if (scored[0].score >= MATE - 100) break;
    if (Date.now() - start > limit * (opts.multipv ? 0.45 : 0.6)) break;
  }
  if (opts.multipv) {
    return {
      uci: uciOf(scored[0].m),
      score: scored[0].score,
      lines: scored.slice(0, exact).map((e) => ({ uci: uciOf(e.m), score: e.score, cp: toCp(e.score) })),
      depth: doneDepth,
      nodes,
      ms: Date.now() - start
    };
  }
  let pick = scored[0];
  if (level.noise > 0 && pick.score < MATE - 100) {
    const top = pick.score;
    const near = scored.filter((e) => e.score >= top - level.noise && e.score > -MATE + 100);
    pick = near[Math.floor(random() * near.length)] || pick;
  }
  return { uci: uciOf(pick.m), score: pick.score, depth: doneDepth, nodes, ms: Date.now() - start };
}
