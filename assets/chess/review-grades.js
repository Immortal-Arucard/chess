// Move grades for game review, shared by normal chess and Queen Checkmate.
// Original method: every evaluation is turned into expected points for the
// side that moved (1 = sure win, 0.5 = even, 0 = sure loss), and a move is
// graded by how many expected points it gave away compared with the best
// move found. Special grades (Forced, Book, Brilliant, Great, Miss, Missed
// Win) are checked first. Pure module: no DOM, no engine.

export const GRADES = [
  { id: 'brilliant', label: 'Brilliant', glyph: '!!', color: '#c026d3', ink: '#fff', note: 'A sound sacrifice that is the best or nearly best move.' },
  { id: 'great', label: 'Great', glyph: '!', color: '#0ea5e9', ink: '#001018', note: 'The only good move, or a critical find that keeps the result.' },
  { id: 'best', label: 'Best', glyph: '\u2605', color: '#16a34a', ink: '#fff', note: 'The engine\u2019s top move, or just as good.' },
  { id: 'excellent', label: 'Excellent', glyph: '\u25B2', color: '#4ade80', ink: '#03200d', note: 'Gave away almost nothing.' },
  { id: 'good', label: 'Good', glyph: '\u2713', color: '#a3c96b', ink: '#142006', note: 'A small loss, still a solid move.' },
  { id: 'book', label: 'Book', glyph: '\u25A4', color: '#b08d63', ink: '#1a1006', note: 'Known opening theory (normal chess only).' },
  { id: 'forced', label: 'Forced', glyph: '\u2192', color: '#8b97a8', ink: '#0b1220', note: 'The only legal move.' },
  { id: 'inaccuracy', label: 'Inaccuracy', glyph: '?!', color: '#eab308', ink: '#1c1400', note: 'A clear but modest loss.' },
  { id: 'mistake', label: 'Mistake', glyph: '?', color: '#f97316', ink: '#1f0a00', note: 'A serious loss.' },
  { id: 'miss', label: 'Miss', glyph: '\u21B7', color: '#ec4899', ink: '#fff', note: 'A clear advantage was there to take, and the move let it slip.' },
  { id: 'blunder', label: 'Blunder', glyph: '??', color: '#dc2626', ink: '#fff', note: 'A very large loss.' },
  { id: 'missed-win', label: 'Missed Win', glyph: '\u2715', color: '#7f1d1d', ink: '#fff', note: 'A winning or mating line was available and the move threw it away.' }
];
export const GRADE_IDS = GRADES.map((g) => g.id);
export function gradeInfo(id) { return GRADES.find((g) => g.id === id) || null; }
export function gradeByLabel(label) { return GRADES.find((g) => g.label === label) || null; }

// Thresholds, in expected points lost by the mover (0 to 1).
export const LIMITS = {
  best: 0.005,       // at or below: Best (or the engine's top move)
  excellent: 0.02,   // at or below: Excellent
  good: 0.05,        // at or below: Good
  inaccuracy: 0.10,  // at or below: Inaccuracy
  mistake: 0.20,     // at or below: Mistake; above: Blunder
  nearBest: 0.01,    // Brilliant and Great must lose no more than this
  greatGap: 0.15,    // Great: the second-best move is at least this much worse
  greatKeep: 0.40,   // Great: after the move the mover still has at least this
  winning: 0.90,     // Missed Win: before the move the mover had at least this
  stillWinning: 0.70,// Missed Win: after the move the mover has less than this
  edge: 0.70,        // Miss: before the move the mover had at least this
  missLoss: 0.10,    // Miss: and lost at least this
  missKeep: 0.40,    // Miss: and still has at least this (not a collapse)
  brilliantKeep: 0.45, // Brilliant: after the sacrifice the mover has at least this
  brilliantCap: 0.98,  // Brilliant: not when the game was already this won
  sacrifice: 2       // Brilliant: material at risk, in pawns, after exchanges
};

export const MATE_CP = 10000;

// Expected points for the side whose score this is, from centipawns. Mate
// scores (|cp| >= 9000) count as a sure result.
export function expected(cp) {
  if (cp == null || !Number.isFinite(cp)) return null;
  if (cp >= MATE_CP - 1000) return 1;
  if (cp <= -(MATE_CP - 1000)) return 0;
  return 1 / (1 + Math.pow(10, -cp / 400));
}

export function isMateScore(cp) { return cp != null && Math.abs(cp) >= MATE_CP - 1000; }

// input: {
//   bestCp: mover's score of the position before the move (best play),
//   playedCp: mover's score after the played move (best replies),
//   secondCp: mover's score of the second-best move, if known,
//   matchedBest: the played move is the engine's top move,
//   legalCount: legal moves the mover had,
//   book: the move is known opening theory,
//   sacrifice: material in pawns the move leaves en prise after exchanges (0 if none),
//   endsGame: the move ends the game with a win for the mover
// }
export function gradeMove(input) {
  const i = input || {};
  if (i.legalCount === 1) return result('forced', 0, i);
  if (i.book) return result('book', 0, i);
  if (i.endsGame) return result('best', 0, i);
  const before = expected(i.bestCp);
  const after = expected(i.playedCp);
  if (before == null || after == null) return { grade: '', loss: null };
  let loss = Math.max(0, before - after);
  if (i.matchedBest) loss = Math.min(loss, LIMITS.best);
  const nearBest = i.matchedBest || loss <= LIMITS.nearBest;
  if (nearBest && (i.sacrifice || 0) >= LIMITS.sacrifice && after >= LIMITS.brilliantKeep && before < LIMITS.brilliantCap) {
    return result('brilliant', loss, i);
  }
  if (nearBest && i.secondCp != null && (i.legalCount || 2) > 1) {
    const gap = after - expected(i.secondCp);
    if (gap >= LIMITS.greatGap && after >= LIMITS.greatKeep) return result('great', loss, i);
  }
  if (before >= LIMITS.winning && after < LIMITS.stillWinning) return result('missed-win', loss, i);
  if (isMateScore(i.bestCp) && i.bestCp > 0 && !isMateScore(i.playedCp) && after < LIMITS.winning) return result('missed-win', loss, i);
  if (before >= LIMITS.edge && loss >= LIMITS.missLoss && after >= LIMITS.missKeep) return result('miss', loss, i);
  if (i.matchedBest || loss <= LIMITS.best) return result('best', loss, i);
  if (loss <= LIMITS.excellent) return result('excellent', loss, i);
  if (loss <= LIMITS.good) return result('good', loss, i);
  if (loss <= LIMITS.inaccuracy) return result('inaccuracy', loss, i);
  if (loss <= LIMITS.mistake) return result('mistake', loss, i);
  return result('blunder', loss, i);
}

function result(grade, loss) {
  return { grade, label: gradeInfo(grade).label, loss };
}

// Accuracy of one move, 0..100, from expected points lost. Original curve:
// 100 / (1 + (loss / 0.08) ^ 1.6). Losing 0.02 is about 90, 0.05 about 68,
// 0.10 about 41, 0.20 about 19.
export function moveAccuracy(loss) {
  const l = Math.max(0, Number(loss) || 0);
  return Math.max(0, Math.min(100, 100 / (1 + Math.pow(l / 0.08, 1.6))));
}

export function sideAccuracy(losses) {
  const list = losses.filter((l) => l != null);
  if (!list.length) return null;
  return Math.round(list.reduce((sum, l) => sum + moveAccuracy(l), 0) / list.length);
}

export function countGrades(grades) {
  const counts = {};
  GRADE_IDS.forEach((id) => { counts[id] = 0; });
  grades.forEach((g) => { if (g && counts[g] != null) counts[g] += 1; });
  return counts;
}

// Material left en prise by a move, in pawns, after one simple exchange.
// target: { value, defended, attackers: [values of opponent pieces that can
// legally capture it] }. Returns the largest net gain for the opponent.
export function hangingValue(targets) {
  let worst = 0;
  for (const t of targets || []) {
    if (!t.attackers || !t.attackers.length) continue;
    const cheapest = Math.min(...t.attackers);
    const gain = t.defended ? t.value - cheapest : t.value;
    if (gain > worst) worst = gain;
  }
  return worst;
}

// White-perspective centipawns to a 0..100 bar height for White.
export function barPercent(whiteCp) {
  const e = expected(whiteCp == null ? 0 : whiteCp);
  return Math.round(e * 1000) / 10;
}

export function formatEval(whiteCp) {
  if (whiteCp == null) return '';
  if (isMateScore(whiteCp)) {
    const plies = MATE_CP - Math.abs(whiteCp);
    if (plies <= 0) return whiteCp > 0 ? '1-0' : '0-1';
    const moves = Math.max(1, Math.ceil(plies / 2));
    return (whiteCp > 0 ? '' : '-') + 'M' + moves;
  }
  const v = whiteCp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}
