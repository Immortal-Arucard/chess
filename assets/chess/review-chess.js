// Normal-chess side of game review: turns engine results for each position
// into graded moves with the shared grade system and the opening list.
import { Chess } from '../vendor/chess.js/chess.js';
import { countGrades, gradeMove, sideAccuracy } from './review-grades.js';
import { sacrificeValue } from './review-material.js';
import { bookPlies } from './opening-book.js';

const START = new Chess().fen();

export function chessCaptures(fen) {
  const chess = new Chess(fen);
  return chess.moves({ verbose: true }).filter((m) => m.captured).map((m) => ({ from: m.from, to: m.to, piece: m.piece }));
}

// Score of a finished position for the side to move, or null.
export function chessTerminalCp(fen) {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return -10000;
  if (chess.isDraw() || chess.isStalemate()) return 0;
  return null;
}

// evals[i]: { cp, lines: [{ uci, cp }] } for position i, scores from the
// side to move (mate in N plies as +/-(10000 - N)). positions = ucis.length + 1.
export function gradeChessGame({ startFen, ucis, evals }) {
  const fens = [startFen];
  const sans = [];
  const legalCounts = [];
  const captured = [];
  const chess = new Chess(startFen);
  for (const uci of ucis) {
    legalCounts.push(chess.moves().length);
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    sans.push(move.san);
    captured.push(move.captured || '');
    fens.push(chess.fen());
  }
  const book = startFen === START ? bookPlies(sans) : sans.map(() => '');
  const moves = ucis.map((uci, i) => {
    const before = evals[i] || {};
    const after = evals[i + 1] || {};
    const mover = fens[i].split(' ')[1];
    const best = before.lines && before.lines[0];
    const second = before.lines && before.lines[1];
    const endsGame = new Chess(fens[i + 1]).isCheckmate();
    const sacrifice = sacrificeValue({ beforeFen: fens[i], afterFen: fens[i + 1], mover, variant: 'chess', captured: captured[i], captures: chessCaptures });
    const graded = gradeMove({
      bestCp: best ? best.cp : before.cp,
      playedCp: after.cp == null ? null : -after.cp,
      secondCp: second ? second.cp : null,
      matchedBest: !!best && best.uci === uci,
      legalCount: legalCounts[i],
      book: !!book[i],
      sacrifice,
      endsGame
    });
    let bestSan = null;
    if (best && best.uci !== uci) {
      try {
        const at = new Chess(fens[i]);
        const m = at.move({ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), promotion: best.uci[4] || undefined });
        bestSan = m ? m.san : null;
      } catch (err) { bestSan = null; }
    }
    return { ply: i + 1, uci, san: sans[i], mover, grade: graded.grade, label: graded.label, loss: graded.loss, bestUci: bestSan ? best.uci : null, bestSan, opening: book[i] || '', sacrifice };
  });
  const losses = { w: [], b: [] };
  moves.forEach((m) => { if (m.loss != null && m.grade !== 'forced' && m.grade !== 'book') losses[m.mover].push(m.loss); });
  return {
    variant: 'chess',
    moves,
    accuracy: { w: sideAccuracy(losses.w), b: sideAccuracy(losses.b) },
    counts: { w: countGrades(moves.filter((m) => m.mover === 'w').map((m) => m.grade)), b: countGrades(moves.filter((m) => m.mover === 'b').map((m) => m.grade)) }
  };
}
