// Grading unit tests: one hand-made position per grade. The positions decide
// the legal-move count, sacrifices, and book; the engine scores are set by
// hand (mover's view, centipawns; mate in N plies = 10000 - N).
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js/chess.js';
import { GRADES, LIMITS, expected, gradeMove, moveAccuracy, sideAccuracy, countGrades, formatEval, barPercent } from './review-grades.js';
import { sacrificeValue } from './review-material.js';
import { chessCaptures, gradeChessGame } from './review-chess.js';
import { bookPlies } from './opening-book.js';
import { legalMoves, parseFen, sqName } from './queen/rules.js';

let count = 0;
function test(name, fn) { fn(); count += 1; console.log('ok -', name); }

function chessCase({ fen, san, bestCp, playedCp, secondCp, best, sans }) {
  const chess = new Chess(fen);
  const legalCount = chess.moves().length;
  const move = chess.move(san);
  const uci = move.from + move.to + (move.promotion || '');
  const sacrifice = sacrificeValue({ beforeFen: fen, afterFen: chess.fen(), mover: move.color, variant: 'chess', captured: move.captured, captures: chessCaptures });
  const book = sans ? !!bookPlies(sans)[sans.length - 1] : false;
  return gradeMove({ bestCp, playedCp, secondCp, matchedBest: best ? best === uci : false, legalCount, sacrifice, book, endsGame: chess.isCheckmate() });
}

test('the grade list has every tier in order, down to Missed Win', () => {
  assert.deepEqual(GRADES.map((g) => g.label), ['Brilliant', 'Great', 'Best', 'Excellent', 'Good', 'Book', 'Forced', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder', 'Missed Win']);
  assert.equal(new Set(GRADES.map((g) => g.color)).size, GRADES.length, 'each grade has its own color');
});

test('expected points: even is 0.5, mate is certain', () => {
  assert.equal(expected(0), 0.5);
  assert.ok(expected(100) > 0.63 && expected(100) < 0.65);
  assert.equal(expected(9990), 1);
  assert.equal(expected(-9990), 0);
});

const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
const QUIET = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 4';

test('Brilliant: the Greek-gift bishop sacrifice Bxh7+ that is the best move', () => {
  const fen = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 7';
  const g = chessCase({ fen, san: 'Bxh7+', bestCp: 160, playedCp: 160, secondCp: 40, best: 'd3h7' });
  assert.equal(g.grade, 'brilliant');
});

test('Great: the only move that keeps the balance', () => {
  const g = chessCase({ fen: QUIET, san: 'O-O', bestCp: 30, playedCp: 30, secondCp: -260, best: 'e1g1' });
  assert.equal(g.grade, 'great');
});

test('Best: the engine\u2019s top move in a normal position', () => {
  const g = chessCase({ fen: QUIET, san: 'O-O', bestCp: 30, playedCp: 30, secondCp: 20, best: 'e1g1' });
  assert.equal(g.grade, 'best');
});

test('Excellent: about 0.015 expected points lost', () => {
  const g = chessCase({ fen: QUIET, san: 'd3', bestCp: 30, playedCp: 20, best: 'e1g1' });
  assert.equal(g.grade, 'excellent');
});

test('Good: about 0.04 expected points lost', () => {
  const g = chessCase({ fen: QUIET, san: 'h3', bestCp: 30, playedCp: 0, best: 'e1g1' });
  assert.equal(g.grade, 'good');
});

test('Book: 3...Bc5 in the Italian Game follows the opening list', () => {
  const g = chessCase({ fen: ITALIAN, san: 'Bc5', bestCp: 20, playedCp: -40, sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] });
  assert.equal(g.grade, 'book');
  assert.equal(bookPlies(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'h6']).pop(), '');
});

test('Forced: Kf2 is the only legal move', () => {
  const fen = '7k/8/8/8/8/8/6PP/r5K1 w - - 0 1';
  assert.equal(new Chess(fen).moves().length, 1);
  const g = chessCase({ fen, san: 'Kf2', bestCp: -500, playedCp: -500 });
  assert.equal(g.grade, 'forced');
});

test('Inaccuracy: about 0.09 expected points lost', () => {
  const g = chessCase({ fen: QUIET, san: 'a3', bestCp: 30, playedCp: -35, best: 'e1g1' });
  assert.equal(g.grade, 'inaccuracy');
});

test('Mistake: about 0.17 expected points lost', () => {
  const g = chessCase({ fen: QUIET, san: 'Rg1', bestCp: 30, playedCp: -90, best: 'e1g1' });
  assert.equal(g.grade, 'mistake');
});

test('Miss: a clear edge was there (+3) and the move settled for less (+1.2)', () => {
  const g = chessCase({ fen: QUIET, san: 'a4', bestCp: 300, playedCp: 120, best: 'c3d5' });
  assert.equal(g.grade, 'miss');
});

test('Blunder: from equal to -3', () => {
  const g = chessCase({ fen: QUIET, san: 'Nxe5', bestCp: 0, playedCp: -300, best: 'e1g1' });
  assert.equal(g.grade, 'blunder');
});

test('Missed Win: a winning +6 thrown away to +0.5', () => {
  const g = chessCase({ fen: QUIET, san: 'b3', bestCp: 600, playedCp: 50, best: 'e1g1' });
  assert.equal(g.grade, 'missed-win');
});

test('Missed Win: a mate in one was available and the move only kept +3', () => {
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const mate = chessCase({ fen, san: 'Qxf7#', bestCp: 9999, playedCp: 9999, best: 'h5f7' });
  assert.equal(mate.grade, 'best', 'the mate itself is Best');
  const g = chessCase({ fen, san: 'Qe2', bestCp: 9999, playedCp: 300, best: 'h5f7' });
  assert.equal(g.grade, 'missed-win');
});

test('a sacrifice that loses is not Brilliant', () => {
  const fen = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 7';
  const g = chessCase({ fen, san: 'Bxh7+', bestCp: 160, playedCp: -150, best: 'e1g1' });
  assert.notEqual(g.grade, 'brilliant');
  assert.ok(['blunder', 'mistake', 'miss'].includes(g.grade));
});

test('quiet moves are not sacrifices; a capture that wins material is not either', () => {
  const quiet = new Chess(QUIET); const before = quiet.fen(); quiet.move('O-O');
  assert.equal(sacrificeValue({ beforeFen: before, afterFen: quiet.fen(), mover: 'w', variant: 'chess', captured: '', captures: chessCaptures }), 0);
  const take = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
  const c = new Chess(take); c.move('exd5');
  assert.equal(sacrificeValue({ beforeFen: take, afterFen: c.fen(), mover: 'w', variant: 'chess', captured: 'p', captures: chessCaptures }), 0);
});

test('Queen Checkmate sacrifices: the king is material, queens are never at risk', () => {
  // White king walks next to a defended black rook: legal here, worth 3.
  const before = '4q3/8/8/8/8/3r4/2r5/3K3Q w - - 0 1';
  const state = parseFen(before);
  const move = legalMoves(state).find((m) => sqName(m.from) === 'd1' && sqName(m.to) === 'e2');
  assert.ok(move, 'the king may step next to the rooks');
  const qCaps = (fen) => legalMoves(parseFen(fen)).filter((m) => m.captured).map((m) => ({ from: sqName(m.from), to: sqName(m.to), piece: m.piece.toLowerCase() }));
  const after = '4q3/8/8/8/8/3r4/2r1K3/7Q b - - 1 1';
  assert.equal(sacrificeValue({ beforeFen: before, afterFen: after, mover: 'w', variant: 'queen', captured: '', captures: qCaps }), 3);
  assert.equal(gradeMove({ bestCp: 120, playedCp: 120, matchedBest: true, legalCount: 20, sacrifice: 3 }).grade, 'brilliant');
});

test('accuracy curve and counts', () => {
  assert.equal(Math.round(moveAccuracy(0)), 100);
  assert.ok(moveAccuracy(0.02) > 88 && moveAccuracy(0.02) < 92);
  assert.ok(moveAccuracy(0.2) < 25);
  assert.equal(sideAccuracy([0, 0, 0]), 100);
  const c = countGrades(['best', 'best', 'blunder', 'missed-win']);
  assert.equal(c.best, 2); assert.equal(c.blunder, 1); assert.equal(c['missed-win'], 1); assert.equal(c.brilliant, 0);
  assert.equal(formatEval(9997), 'M2');
  assert.equal(formatEval(-9999), '-M1');
  assert.equal(formatEval(125), '+1.25');
  assert.equal(barPercent(0), 50);
});

test('gradeChessGame grades a whole game: book, best, and the final mate', () => {
  const ucis = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];
  const evals = [
    { cp: 30, lines: [{ uci: 'e2e4', cp: 30 }] },
    { cp: -30, lines: [{ uci: 'e7e5', cp: -30 }] },
    { cp: 30, lines: [{ uci: 'g1f3', cp: 30 }] },
    { cp: -40, lines: [{ uci: 'g8f6', cp: -40 }] },
    { cp: 20, lines: [{ uci: 'g1f3', cp: 20 }] },
    { cp: 0, lines: [{ uci: 'g7g6', cp: 0 }, { uci: 'd8e7', cp: -20 }] },
    { cp: 9999, lines: [{ uci: 'h5f7', cp: 9999 }] },
    { cp: -10000, lines: [] }
  ];
  const r = gradeChessGame({ startFen: new Chess().fen(), ucis, evals });
  assert.equal(r.moves[0].grade, 'book');
  assert.equal(r.moves[1].grade, 'book');
  assert.equal(r.moves[5].grade, 'blunder', '...Nf6 allows mate');
  assert.equal(r.moves[5].bestSan, 'g6');
  assert.equal(r.moves[6].grade, 'best');
  assert.equal(r.moves[6].san, 'Qxf7#');
  assert.ok(r.accuracy.w >= 0 && r.accuracy.b >= 0);
});

console.log(count + ' grading tests passed');
