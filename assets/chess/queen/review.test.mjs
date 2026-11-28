// Queen Checkmate review tests: the real Queen engine scores every position,
// and the review must follow the variant rules exactly.
import assert from 'node:assert/strict';
import { reviewQueenGame } from './review.js';
import { readQueenGame } from './pgn.js';
import { analyse } from './search.js';
import { GRADE_IDS } from '../review-grades.js';

let count = 0;
async function test(name, fn) { await fn(); count += 1; console.log('ok -', name); }
const quick = (fen, seenKeys) => analyse(fen, { ms: 250, depth: 5, seenKeys });

await test('a two-queen checkmate is graded Best and ends the review as a win', async () => {
  const r = await reviewQueenGame({ startFen: 'qN3RNq/NN4PP/5B2/3N2N1/8/8/8/RR2K2Q w - - 0 1', ucis: ['d5c7'], analyse: quick });
  assert.equal(r.moves[0].grade, 'best');
  assert.equal(r.moves[0].san, 'Nc7#');
  assert.match(r.result, /Queen checkmate of every queen/);
  assert.equal(r.whiteEval[1], 10000, 'the mated side scores a sure loss');
});

await test('throwing away a queen mate into stalemate is a Missed Win (stalemate is a draw)', async () => {
  const r = await reviewQueenGame({ startFen: 'qN3RNq/NN4PP/5B2/3N2N1/8/8/8/RR2K2Q w - - 0 1', ucis: ['e1d2'], analyse: quick });
  assert.equal(r.result, 'Draw by stalemate.');
  assert.equal(r.whiteEval[1], 0);
  assert.equal(r.moves[0].grade, 'missed-win');
  assert.ok(['d5c7', 'd5b6'].includes(r.moves[0].bestUci));
  assert.match(r.moves[0].bestSan, /^N[bc][67]#$/);
});

await test('one queen attacked, the other safe, no legal move: the review shows a draw, not a win', async () => {
  const r = await reviewQueenGame({ startFen: 'qN3RNq/NN4PP/5B2/3N2N1/8/8/8/RR2K2Q w - - 0 1', ucis: ['a1a2'], analyse: quick });
  assert.equal(r.result, 'Draw by stalemate.');
});

await test('the only legal move is Forced', async () => {
  // Black's only queen is attacked along the 8th rank; capturing the
  // unguarded rook is the only legal reply (pawn moves leave it attacked).
  const start = 'R6q/6pp/8/8/8/8/8/4Q1K1 b - - 0 1';
  const r = await reviewQueenGame({ startFen: start, ucis: ['h8a8'], analyse: quick });
  assert.equal(r.moves[0].grade, 'forced');
  assert.equal(r.moves[0].san, 'Qxa8');
});

await test('Ra8 mates at once and is graded Best', async () => {
  // Ra8 mates: the h8 queen is attacked along the rank and Qxa8 runs into the a1 rook.
  const pre = '7q/R5pp/8/8/8/8/8/R3K2Q w - - 0 1';
  const r = await reviewQueenGame({ startFen: pre, ucis: ['a7a8'], analyse: quick });
  assert.equal(r.moves[0].grade, 'best');
  assert.match(r.result, /Queen checkmate\. White wins\./);
});

await test('dropping a rook for nothing is a Blunder, with a better move shown', async () => {
  const pre = '7q/R5pp/8/8/2r5/1r6/8/R3K1Q1 b - - 0 1';
  const r = await reviewQueenGame({ startFen: pre, ucis: ['b3b1'], analyse: quick });
  assert.equal(r.moves[0].grade, 'blunder');
  assert.ok(r.moves[0].bestSan && r.moves[0].bestUci !== 'b3b1');
  assert.ok(r.moves[0].loss > 0.2);
  assert.ok(r.accuracy.b < 30);
});

await test('promotion to a queen imports and reviews; the new queen is royal', async () => {
  const read = readQueenGame('[Variant "Queen Checkmate"]\n[FEN "8/1P5q/8/8/8/8/8/Q3K3 w - - 0 1"]\n\n1. b8=Q Qh5 *');
  assert.equal(read.ok, true, read.error);
  assert.deepEqual(read.ucis, ['b7b8q', 'h7h5']);
  const r = await reviewQueenGame({ startFen: read.startFen, ucis: read.ucis, analyse: quick });
  assert.equal(r.moves.length, 2);
  assert.ok(GRADE_IDS.includes(r.moves[0].grade));
});

await test('an import with a move that leaves a queen attacked is rejected', async () => {
  // Qxf7 would put the white queen next to the black king: illegal here.
  const read = readQueenGame('1. e4 e5 2. Qh5 Nc6 3. Qxf7');
  assert.equal(read.ok, false);
  assert.match(read.error, /3\. Qxf7 is not legal in Queen Checkmate/);
  const kings = readQueenGame('1. e4 e5 2. Ke2 Ke7 3. Ke3 Ke6 4. Kf3 Kf6');
  assert.equal(kings.ok, true, 'kings are ordinary pieces and may stand next to each other');
  const bad = readQueenGame('1. e4 d5 2. exd5 Qxd5 3. Nc3 Qxd2');
  assert.equal(bad.ok, false, 'a move that leaves the queen attacked is refused');
  const uci = readQueenGame('e2e4 e7e5 g1f3');
  assert.equal(uci.ok, true);
  assert.deepEqual(uci.sans, ['e4', 'e5', 'Nf3']);
});

await test('a whole bot game reviews into grades, accuracy, counts and best moves', async () => {
  // A bot-vs-bot game: White ends it by capturing the king (an ordinary piece) and e7#.
  const sans = 'Nf3 Nc6 d4 d6 d5 Nb8 e4 Nh6 Nc3 f6 Bxh6 gxh6 Bc4 Nd7 b4 Nb6 Bb5 Rb8 Nd4 e5 dxe6 Ke7 Qg4 Kf7 Nd5 f5+ Qxf5 Nxd5 exd5 Bg7 Qxf7 Bxd4 e7#'.split(' ');
  const pgn = sans.map((m, i) => (i % 2 ? m : (i / 2 + 1) + '. ' + m)).join(' ') + ' 1-0';
  const read = readQueenGame(pgn);
  assert.equal(read.ok, true, read.error);
  const r = await reviewQueenGame({ startFen: read.startFen, ucis: read.ucis, analyse: quick });
  assert.equal(r.moves.length, read.ucis.length);
  r.moves.forEach((m) => {
    assert.ok(GRADE_IDS.includes(m.grade), m.san + ' ' + m.grade);
    if (m.grade !== 'best' && m.grade !== 'forced' && m.grade !== 'book' && m.bestSan) assert.ok(m.bestUci);
  });
  for (const side of ['w', 'b']) {
    assert.ok(r.accuracy[side] >= 0 && r.accuracy[side] <= 100);
    const total = Object.values(r.counts[side]).reduce((a, b) => a + b, 0);
    assert.equal(total, r.moves.filter((m) => m.mover === side).length);
  }
  assert.equal(r.counts.w.book + r.counts.b.book, 0, 'no Book grade in Queen Checkmate');
  assert.equal(r.whiteEval.length, read.ucis.length + 1);
  assert.match(r.result, /White wins/);
  assert.equal(r.moves.at(-1).grade, 'best');
  console.log('    ', r.moves.map((m) => m.san + ':' + m.grade).join(' '));
});

console.log(count + ' queen review tests passed');
