// Queen Checkmate rules. Plain chess, except queens are the royal pieces.
// - Every queen a side has is royal. A move is illegal if it leaves any of
//   the mover's queens attacked, so a queen can never be captured.
// - Pawns may promote to a queen (or rook, bishop, knight). A new queen is
//   royal too.
// - A side wins when every one of the opponent's queens is attacked at the
//   same time and the opponent has no legal move. No legal move while any
//   queen is unattacked is stalemate, a draw.
// - The king is an ordinary piece. It moves like a king, may move into
//   attack, and can be captured.
// - Castling: king and rook unmoved, squares between them empty, no queen
//   of the side attacked at the start, and none attacked after. The king
//   may cross or land on attacked squares.
// - Draws: stalemate, threefold repetition, the fifty-move rule, and a
//   board with nothing but queens (a queen cannot attack an enemy queen
//   without being attacked back, so no checkmate can ever happen).
// This module has no DOM code so it can run in a page, a worker, or Node.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const VARIANT = 'Queen Checkmate';
const FILES = 'abcdefgh';
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const PROMOTIONS = ['q', 'r', 'b', 'n'];

export function sqName(i) { return FILES[i & 7] + String((i >> 3) + 1); }
export function sqIndex(s) {
  if (typeof s !== 'string' || !/^[a-h][1-8]$/.test(s)) return -1;
  return FILES.indexOf(s[0]) + (Number(s[1]) - 1) * 8;
}
export function pieceName(type) { return NAMES[type] || 'piece'; }
export function colorOf(p) { return p === p.toUpperCase() ? 'w' : 'b'; }
function own(p, color) { return p !== '' && colorOf(p) === color; }
function opp(color) { return color === 'w' ? 'b' : 'w'; }

function steps(list) {
  const table = [];
  for (let sq = 0; sq < 64; sq += 1) {
    const f = sq & 7; const r = sq >> 3; const out = [];
    for (const [df, dr] of list) {
      const nf = f + df; const nr = r + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) out.push(nr * 8 + nf);
    }
    table.push(out);
  }
  return table;
}
function rays(list) {
  const table = [];
  for (let sq = 0; sq < 64; sq += 1) {
    const f = sq & 7; const r = sq >> 3; const out = [];
    for (const [df, dr] of list) {
      const ray = []; let nf = f + df; let nr = r + dr;
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) { ray.push(nr * 8 + nf); nf += df; nr += dr; }
      if (ray.length) out.push(ray);
    }
    table.push(out);
  }
  return table;
}
const KNIGHT = steps([[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]);
const KING = steps([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]);
const DIAG = rays([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
const ORTH = rays([[1, 0], [-1, 0], [0, 1], [0, -1]]);
export const TABLES = { KNIGHT, KING, DIAG, ORTH };

const CASTLE = { K: 1, Q: 2, k: 4, q: 8 };
// Squares that clear castling rights when a piece leaves or lands on them.
const RIGHTS_MASK = new Array(64).fill(15);
RIGHTS_MASK[4] = 15 & ~3; RIGHTS_MASK[0] = 15 & ~2; RIGHTS_MASK[7] = 15 & ~1;
RIGHTS_MASK[60] = 15 & ~12; RIGHTS_MASK[56] = 15 & ~8; RIGHTS_MASK[63] = 15 & ~4;

export function parseFen(fen) {
  const parts = String(fen || START_FEN).trim().split(/\s+/);
  const rows = (parts[0] || '').split('/');
  if (rows.length !== 8) throw new Error('That position could not be read.');
  const board = new Array(64).fill('');
  rows.forEach((row, i) => {
    let f = 0; const r = 7 - i;
    for (const ch of row) {
      if (/[1-8]/.test(ch)) f += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch)) { if (f > 7) throw new Error('That position could not be read.'); board[r * 8 + f] = ch; f += 1; }
      else throw new Error('That position could not be read.');
    }
    if (f !== 8) throw new Error('That position could not be read.');
  });
  let castling = 0;
  for (const ch of parts[2] || '-') if (CASTLE[ch]) castling |= CASTLE[ch];
  return {
    board,
    turn: parts[1] === 'b' ? 'b' : 'w',
    castling,
    ep: parts[3] && parts[3] !== '-' ? sqIndex(parts[3]) : -1,
    half: Number(parts[4]) || 0,
    full: Number(parts[5]) || 1
  };
}

export function toFen(state) {
  const rows = [];
  for (let r = 7; r >= 0; r -= 1) {
    let row = ''; let empty = 0;
    for (let f = 0; f < 8; f += 1) {
      const p = state.board[r * 8 + f];
      if (!p) empty += 1; else { if (empty) row += empty; empty = 0; row += p; }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  let c = '';
  if (state.castling & 1) c += 'K'; if (state.castling & 2) c += 'Q';
  if (state.castling & 4) c += 'k'; if (state.castling & 8) c += 'q';
  return [rows.join('/'), state.turn, c || '-', state.ep >= 0 ? sqName(state.ep) : '-', state.half, state.full].join(' ');
}

export function cloneState(state) {
  return { board: state.board.slice(), turn: state.turn, castling: state.castling, ep: state.ep, half: state.half, full: state.full };
}

export function attacked(board, sq, by) {
  const f = sq & 7;
  if (by === 'w') {
    if (sq >= 8) {
      if (f > 0 && board[sq - 9] === 'P') return true;
      if (f < 7 && board[sq - 7] === 'P') return true;
    }
  } else if (sq < 56) {
    if (f > 0 && board[sq + 7] === 'p') return true;
    if (f < 7 && board[sq + 9] === 'p') return true;
  }
  const N = by === 'w' ? 'N' : 'n'; const K = by === 'w' ? 'K' : 'k';
  const B = by === 'w' ? 'B' : 'b'; const R = by === 'w' ? 'R' : 'r'; const Q = by === 'w' ? 'Q' : 'q';
  for (const t of KNIGHT[sq]) if (board[t] === N) return true;
  for (const t of KING[sq]) if (board[t] === K) return true;
  for (const ray of DIAG[sq]) for (const t of ray) { const p = board[t]; if (p) { if (p === B || p === Q) return true; break; } }
  for (const ray of ORTH[sq]) for (const t of ray) { const p = board[t]; if (p) { if (p === R || p === Q) return true; break; } }
  return false;
}

export function queenSquares(board, color) {
  const Q = color === 'w' ? 'Q' : 'q'; const out = [];
  for (let i = 0; i < 64; i += 1) if (board[i] === Q) out.push(i);
  return out;
}

// Squares of a side's queens that stand attacked right now.
export function attackedQueens(state, color) {
  const side = color || state.turn;
  return queenSquares(state.board, side).filter((sq) => attacked(state.board, sq, opp(side)));
}

// "Check": at least one of the side's queens is attacked.
export function inCheck(state, color) {
  const side = color || state.turn;
  const by = opp(side);
  const Q = side === 'w' ? 'Q' : 'q';
  for (let i = 0; i < 64; i += 1) if (state.board[i] === Q && attacked(state.board, i, by)) return true;
  return false;
}

// Every queen of the side is attacked (and it has at least one queen).
export function allQueensAttacked(state, color) {
  const side = color || state.turn;
  const queens = queenSquares(state.board, side);
  return queens.length > 0 && queens.every((sq) => attacked(state.board, sq, opp(side)));
}

function push(out, from, to, piece, captured, extra) {
  const move = { from, to, piece, captured: captured || '', promotion: '', flag: '' };
  if (extra) Object.assign(move, extra);
  out.push(move);
}

export function pseudoMoves(state, onlyFrom) {
  const { board, turn } = state;
  const out = [];
  const white = turn === 'w';
  for (let sq = 0; sq < 64; sq += 1) {
    if (onlyFrom != null && sq !== onlyFrom) continue;
    const p = board[sq];
    if (!own(p, turn)) continue;
    const type = p.toLowerCase();
    if (type === 'p') {
      const dir = white ? 8 : -8;
      const startRank = white ? 1 : 6;
      const lastRank = white ? 7 : 0;
      const f = sq & 7;
      const one = sq + dir;
      const addPawn = (to, captured, flag) => {
        if ((to >> 3) === lastRank) {
          for (const promo of PROMOTIONS) push(out, sq, to, p, captured, { promotion: promo, flag });
        } else push(out, sq, to, p, captured, { flag });
      };
      if (one >= 0 && one < 64 && !board[one]) {
        addPawn(one, '', '');
        const two = sq + 2 * dir;
        if ((sq >> 3) === startRank && !board[two]) push(out, sq, two, p, '', { flag: 'double' });
      }
      for (const df of [-1, 1]) {
        if (f + df < 0 || f + df > 7) continue;
        const to = one + df;
        if (to < 0 || to > 63) continue;
        const target = board[to];
        if (target && !own(target, turn)) addPawn(to, target, '');
        else if (!target && to === state.ep) push(out, sq, to, p, white ? 'p' : 'P', { flag: 'ep' });
      }
    } else if (type === 'n' || type === 'k') {
      for (const to of (type === 'n' ? KNIGHT : KING)[sq]) {
        const target = board[to];
        if (!own(target, turn)) push(out, sq, to, p, target);
      }
      if (type === 'k') castles(state, sq, out);
    } else {
      const sets = type === 'b' ? [DIAG] : type === 'r' ? [ORTH] : [DIAG, ORTH];
      for (const set of sets) for (const ray of set[sq]) for (const to of ray) {
        const target = board[to];
        if (!target) { push(out, sq, to, p, ''); continue; }
        if (!own(target, turn)) push(out, sq, to, p, target);
        break;
      }
    }
  }
  return out;
}

function castles(state, sq, out) {
  const { board, turn, castling } = state;
  const white = turn === 'w';
  const home = white ? 4 : 60;
  if (sq !== home || board[sq] !== (white ? 'K' : 'k')) return;
  const rook = white ? 'R' : 'r';
  const kingSide = white ? 1 : 4; const queenSide = white ? 2 : 8;
  if (!(castling & (kingSide | queenSide))) return;
  // Castling is not allowed while any queen of the side is attacked, exactly
  // as a king may not castle out of check in standard chess.
  if (inCheck(state, turn)) return;
  if ((castling & kingSide) && board[home + 3] === rook && !board[home + 1] && !board[home + 2]) {
    push(out, home, home + 2, board[home], '', { flag: 'castle', rookFrom: home + 3, rookTo: home + 1 });
  }
  if ((castling & queenSide) && board[home - 4] === rook && !board[home - 1] && !board[home - 2] && !board[home - 3]) {
    push(out, home, home - 2, board[home], '', { flag: 'castle', rookFrom: home - 4, rookTo: home - 1 });
  }
}

export function makeMove(state, move) {
  const undo = { castling: state.castling, ep: state.ep, half: state.half, full: state.full, turn: state.turn };
  const b = state.board;
  b[move.from] = '';
  if (move.flag === 'ep') b[move.to + (state.turn === 'w' ? -8 : 8)] = '';
  let placed = move.piece;
  if (move.promotion) placed = state.turn === 'w' ? move.promotion.toUpperCase() : move.promotion;
  b[move.to] = placed;
  if (move.flag === 'castle') { b[move.rookTo] = b[move.rookFrom]; b[move.rookFrom] = ''; }
  state.castling &= RIGHTS_MASK[move.from] & RIGHTS_MASK[move.to];
  state.ep = move.flag === 'double' ? (move.from + move.to) >> 1 : -1;
  state.half = (move.piece === 'P' || move.piece === 'p' || move.captured) ? 0 : state.half + 1;
  if (state.turn === 'b') state.full += 1;
  state.turn = opp(state.turn);
  return undo;
}

export function unmakeMove(state, move, undo) {
  const b = state.board;
  state.castling = undo.castling; state.ep = undo.ep; state.half = undo.half; state.full = undo.full; state.turn = undo.turn;
  if (move.flag === 'castle') { b[move.rookFrom] = b[move.rookTo]; b[move.rookTo] = ''; }
  b[move.from] = move.piece;
  if (move.flag === 'ep') { b[move.to] = ''; b[move.to + (state.turn === 'w' ? -8 : 8)] = move.captured; }
  else b[move.to] = move.captured;
}

// A move is legal when, after it, none of the mover's queens is attacked.
export function isLegalAfter(state, mover) {
  return !inCheck(state, mover);
}

export function legalMoves(state, onlyFrom) {
  const mover = state.turn;
  const out = [];
  for (const move of pseudoMoves(state, onlyFrom)) {
    const undo = makeMove(state, move);
    if (isLegalAfter(state, mover)) out.push(move);
    unmakeMove(state, move, undo);
  }
  return out;
}

export function hasLegalMove(state) {
  const mover = state.turn;
  for (const move of pseudoMoves(state)) {
    const undo = makeMove(state, move);
    const ok = isLegalAfter(state, mover);
    unmakeMove(state, move, undo);
    if (ok) return true;
  }
  return false;
}

export function insufficientMaterial(state) {
  // Nothing but queens on the board. Queen attacks are symmetric, so no
  // queen can ever legally attack an enemy queen, and no mate is possible.
  let queens = 0;
  for (const p of state.board) {
    if (!p) continue;
    if (p === 'Q' || p === 'q') queens += 1; else return false;
  }
  return queens > 0;
}

export function positionKey(state) {
  let ep = '-';
  if (state.ep >= 0) {
    const pawn = state.turn === 'w' ? 'P' : 'p';
    const f = state.ep & 7; const from = state.ep + (state.turn === 'w' ? -8 : 8);
    if ((f > 0 && state.board[from - 1] === pawn) || (f < 7 && state.board[from + 1] === pawn)) ep = sqName(state.ep);
  }
  return toFen(state).split(' ').slice(0, 3).join(' ') + ' ' + ep;
}

export function uciOf(move) { return sqName(move.from) + sqName(move.to) + (move.promotion || ''); }

export function sanOf(state, move) {
  const type = move.piece.toLowerCase();
  let san;
  if (move.flag === 'castle') san = move.to > move.from ? 'O-O' : 'O-O-O';
  else {
    const capture = !!move.captured;
    if (type === 'p') {
      san = (capture ? FILES[move.from & 7] + 'x' : '') + sqName(move.to);
      if (move.promotion) san += '=' + move.promotion.toUpperCase();
    } else {
      const rivals = legalMoves(state).filter((m) => m.piece === move.piece && m.to === move.to && m.from !== move.from);
      let dis = '';
      if (rivals.length) {
        const sameFile = rivals.some((m) => (m.from & 7) === (move.from & 7));
        const sameRank = rivals.some((m) => (m.from >> 3) === (move.from >> 3));
        if (!sameFile) dis = FILES[move.from & 7];
        else if (!sameRank) dis = String((move.from >> 3) + 1);
        else dis = sqName(move.from);
      }
      san = type.toUpperCase() + dis + (capture ? 'x' : '') + sqName(move.to);
    }
  }
  const undo = makeMove(state, move);
  if (inCheck(state)) san += !hasLegalMove(state) && allQueensAttacked(state) ? '#' : '+';
  unmakeMove(state, move, undo);
  return san;
}

export function outcomeOf(state, repeats) {
  const side = state.turn;
  const name = side === 'w' ? 'White' : 'Black';
  const other = side === 'w' ? 'Black' : 'White';
  if (queenSquares(state.board, side).length === 0) {
    return { over: true, kind: 'queenless', winner: other.toLowerCase(), check: false, text: name + ' has no queen. ' + other + ' wins.' };
  }
  const check = inCheck(state);
  if (!hasLegalMove(state)) {
    if (allQueensAttacked(state, side)) {
      const many = queenSquares(state.board, side).length > 1;
      return { over: true, kind: 'checkmate', winner: other.toLowerCase(), check: true, text: (many ? 'Queen checkmate of every queen. ' : 'Queen checkmate. ') + other + ' wins.' };
    }
    return { over: true, kind: 'draw', reasons: ['stalemate'], check, text: 'Draw by stalemate.' };
  }
  const reasons = [];
  if (insufficientMaterial(state)) reasons.push('insufficient material');
  if ((repeats || 0) >= 3) reasons.push('threefold repetition');
  if (state.half >= 100) reasons.push('the fifty-move rule');
  if (reasons.length) return { over: true, kind: 'draw', reasons, check, text: 'Draw by ' + reasons.join(' and ') + '.' };
  if (check) return { over: false, kind: 'check', check: true, text: (attackedQueens(state, side).length > 1 ? 'Queens in check. ' : 'Queen in check. ') + name + ' to move.' };
  return { over: false, kind: 'play', check: false, text: name + ' to move.' };
}

// A small game object for pages, the bot, and tests.
export class QueenGame {
  constructor(fen) { this.load(fen || START_FEN); }

  load(fen) {
    this.state = parseFen(fen);
    this.startFen = toFen(this.state);
    this.history = [];
    this.keys = [positionKey(this.state)];
  }

  turn() { return this.state.turn; }
  fen() { return toFen(this.state); }
  board() { return this.state.board.slice(); }

  pieces() {
    const map = {};
    this.state.board.forEach((p, i) => { if (p) map[sqName(i)] = { type: p.toLowerCase(), color: colorOf(p) }; });
    return map;
  }

  moves(options) {
    const opts = options || {};
    const from = opts.square ? sqIndex(opts.square) : null;
    const list = legalMoves(this.state, from);
    if (!opts.verbose) return list.map((m) => sanOf(this.state, m));
    return list.map((m) => this.describe(m));
  }

  describe(m) {
    return { from: sqName(m.from), to: sqName(m.to), piece: m.piece.toLowerCase(), color: colorOf(m.piece), captured: m.captured ? m.captured.toLowerCase() : '', promotion: m.promotion || '', flag: m.flag, uci: uciOf(m), san: sanOf(this.state, m) };
  }

  find(input) {
    let from; let to; let promotion = '';
    if (typeof input === 'string') {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(input)) return null;
      from = input.slice(0, 2); to = input.slice(2, 4); promotion = input[4] || '';
    } else if (input) {
      from = input.from; to = input.to; promotion = input.promotion || '';
    }
    const f = sqIndex(from); const t = sqIndex(to);
    const list = legalMoves(this.state, f).filter((m) => m.to === t);
    if (!list.length) return null;
    if (list[0].promotion) return list.find((m) => m.promotion === (promotion || 'q')) || null;
    return list[0];
  }

  move(input) {
    const m = this.find(input);
    if (!m) return null;
    const info = this.describe(m);
    makeMove(this.state, m);
    this.history.push(info);
    this.keys.push(positionKey(this.state));
    return info;
  }

  undo() {
    if (!this.history.length) return null;
    const last = this.history[this.history.length - 1];
    const fen = this.startFen; const replay = this.history.slice(0, -1);
    this.load(fen);
    replay.forEach((m) => this.move(m.uci));
    return last;
  }

  repeats() {
    const key = this.keys[this.keys.length - 1];
    return this.keys.filter((k) => k === key).length;
  }

  outcome() { return outcomeOf(this.state, this.repeats()); }
  inCheck() { return inCheck(this.state); }
  checkSquares(color) { return attackedQueens(this.state, color || this.state.turn).map(sqName); }
  queenCount(color) { return queenSquares(this.state.board, color).length; }
  sans() { return this.history.map((m) => m.san); }
  ucis() { return this.history.map((m) => m.uci); }

  pgn(meta) {
    const m = meta || {};
    const result = m.result || '*';
    const tags = [['Event', m.event || VARIANT], ['Site', m.site || ''], ['Date', m.date || '????.??.??'], ['Round', '1'], ['White', m.white || 'White'], ['Black', m.black || 'Black'], ['Result', result], ['Variant', VARIANT]];
    if (this.startFen !== START_FEN) tags.push(['SetUp', '1'], ['FEN', this.startFen]);
    const head = tags.map(([k, v]) => '[' + k + ' "' + String(v).replace(/["\\]/g, '') + '"]').join('\n');
    const start = parseFen(this.startFen);
    let num = start.full; let black = start.turn === 'b';
    const parts = [];
    this.history.forEach((h, i) => {
      if (!black) parts.push(num + '. ' + h.san);
      else { parts.push((i === 0 ? num + '... ' : '') + h.san); num += 1; }
      black = !black;
    });
    return head + '\n\n' + (parts.join(' ') + ' ' + result).trim() + '\n';
  }
}
