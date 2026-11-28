import assert from 'node:assert/strict';
import {
  QueenGame, START_FEN, allQueensAttacked, attacked, inCheck, legalMoves, makeMove, parseFen, queenSquares,
  sqIndex, toFen, unmakeMove, uciOf
} from './rules.js';

let count = 0;
function test(name, fn) { fn(); count += 1; console.log('ok -', name); }
const ucis = (fen, from) => new QueenGame(fen).moves({ square: from, verbose: true }).map((m) => m.uci);
const allUcis = (fen) => new QueenGame(fen).moves({ verbose: true }).map((m) => m.uci);

test('start position has the 20 normal moves', () => {
  const g = new QueenGame();
  assert.equal(g.moves().length, 20);
  assert.equal(g.outcome().kind, 'play');
  assert.equal(g.fen(), START_FEN);
});

test('make and unmake restore every position (perft 3, two positions)', () => {
  for (const fen of [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1']) {
    const s = parseFen(fen);
    const walk = (d) => { if (!d) return; for (const m of legalMoves(s)) { const u = makeMove(s, m); walk(d - 1); unmakeMove(s, m, u); } };
    walk(3);
    assert.equal(toFen(s), toFen(parseFen(fen)));
  }
});

test('the king can be sacrificed: a rook may capture it and play goes on', () => {
  const fen = '3qk3/8/8/8/8/8/8/Q3R1K1 w - - 0 1';
  assert.ok(ucis(fen, 'e1').includes('e1e8'));
  const g = new QueenGame(fen);
  const m = g.move('e1e8');
  assert.equal(m.captured, 'k');
  assert.equal(g.outcome().over, false);
  assert.ok(g.moves().length > 0, 'the side without a king still has moves');
});

test('the king may move into attack and capture a guarded piece', () => {
  const fen = '3q4/8/8/8/8/8/4k3/Q3R1K1 b - - 0 1';
  const kingMoves = ucis(fen, 'e2');
  assert.ok(kingMoves.includes('e2e1'), 'king captures the rook that the queen guards');
  assert.ok(kingMoves.includes('e2d1'), 'king steps onto a square the rook and queen attack');
  assert.ok(attacked(parseFen(fen).board, sqIndex('e1'), 'w'), 'e1 really is guarded');
});

test('kings may stand next to each other', () => {
  const fen = '3q4/8/8/8/8/8/4k3/Q3R1K1 b - - 0 1';
  assert.ok(ucis(fen, 'e2').includes('e2f1'), 'Kf1 lands next to the white king on g1');
  assert.ok(ucis(fen, 'e2').includes('e2f2'), 'Kf2 lands next to the white king on g1');
  const g = new QueenGame('3q4/8/8/8/8/8/5k2/Q3R1K1 w - - 0 1');
  assert.ok(g.moves({ square: 'g1', verbose: true }).some((m) => m.to === 'f2' && m.captured === 'k'), 'a king may capture a king');
});

test('a piece pinned to its queen cannot move', () => {
  const fen = '4q3/4b3/8/8/8/8/8/Q3R2K b - - 0 1';
  assert.deepEqual(ucis(fen, 'e7'), []);
});

test('a queen may never move onto an attacked square', () => {
  const g = new QueenGame('4q3/8/8/8/8/8/8/Q2R3K b - - 0 1');
  const moves = g.moves({ square: 'e8', verbose: true });
  assert.ok(moves.length > 0);
  assert.ok(!moves.some((m) => m.to[0] === 'd'), 'no queen move onto the d-file the rook covers');
});

test('a queen in check must be saved; other moves are illegal', () => {
  const fen = '4q3/8/8/8/8/8/8/Q3R2K b - - 0 1';
  const g = new QueenGame(fen);
  assert.equal(g.inCheck(), true);
  assert.deepEqual(g.checkSquares(), ['e8']);
  for (const uci of allUcis(fen)) {
    const s = parseFen(fen);
    const m = legalMoves(s).find((x) => uciOf(x) === uci);
    makeMove(s, m);
    assert.equal(inCheck(s, 'b'), false, uci + ' leaves the queen attacked');
  }
});

test('queens are never captured in random games, and nobody leaves a queen attacked', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let game = 0; game < 60; game += 1) {
    const g = new QueenGame();
    for (let ply = 0; ply < 160; ply += 1) {
      if (g.outcome().over) break;
      const moves = g.moves({ verbose: true });
      const mover = g.turn();
      const before = g.queenCount(mover === 'w' ? 'b' : 'w');
      const m = moves[Math.floor(rnd() * moves.length)];
      assert.notEqual(m.captured, 'q', 'a queen was captured');
      g.move(m.uci);
      assert.equal(inCheck(g.state, mover), false, 'the mover left a queen attacked');
      assert.equal(g.queenCount(mover === 'w' ? 'b' : 'w'), before, 'the opponent lost a queen');
    }
  }
});

test('queen checkmate: the only queen attacked and no legal move wins', () => {
  const fen = 'R6q/6pp/8/8/8/8/8/R3K2Q b - - 0 1';
  const g = new QueenGame(fen);
  assert.equal(g.moves().length, 0);
  const o = g.outcome();
  assert.equal(o.over, true);
  assert.equal(o.kind, 'checkmate');
  assert.equal(o.winner, 'white');
});

test('stalemate: no legal move while the queen is not attacked is a draw', () => {
  const fen = 'qN5R/NN6/8/8/8/8/8/RR2K2Q b - - 0 1';
  const g = new QueenGame(fen);
  assert.equal(g.inCheck(), false);
  assert.equal(g.moves().length, 0);
  assert.equal(g.outcome().kind, 'draw');
  assert.deepEqual(g.outcome().reasons, ['stalemate']);
});

test('two queens, one safe, no legal move: stalemate draw, not a win', () => {
  const fen = 'qN3RNq/NN4PP/5B2/6N1/8/8/8/RR2K2Q b - - 0 1';
  const g = new QueenGame(fen);
  assert.equal(g.queenCount('b'), 2);
  assert.deepEqual(g.checkSquares('b'), ['h8']);
  assert.equal(g.moves().length, 0);
  const o = g.outcome();
  assert.equal(o.kind, 'draw');
  assert.deepEqual(o.reasons, ['stalemate']);
});

test('two-queen mate: both queens attacked and no legal move wins', () => {
  const fen = 'qN3RNq/NNN3PP/5B2/6N1/8/8/8/RR2K2Q b - - 0 1';
  const s = parseFen(fen);
  assert.equal(allQueensAttacked(s, 'b'), true);
  const g = new QueenGame(fen);
  assert.equal(g.moves().length, 0);
  assert.equal(g.outcome().kind, 'checkmate');
  assert.equal(g.outcome().winner, 'white');
  assert.match(g.outcome().text, /every queen/);
});

test('SAN marks queen checkmate of every queen with # and a lone check with +', () => {
  const g = new QueenGame('qN3RNq/NN4PP/5B2/3N2N1/8/8/8/RR2K2Q w - - 0 1');
  const mate = g.move('d5c7');
  assert.equal(mate.san, 'Nc7#');
  const h = new QueenGame('4q3/8/8/8/8/8/8/Q2R3K w - - 0 1');
  assert.equal(h.move('d1e1').san, 'Re1+');
});

test('promotion to a queen is allowed and makes a second royal queen', () => {
  const fen = '8/1P5q/8/8/8/8/8/Q3K3 w - - 0 1';
  const promos = ucis(fen, 'b7').filter((u) => u.startsWith('b7b8')).sort();
  assert.deepEqual(promos, ['b7b8b', 'b7b8n', 'b7b8q', 'b7b8r']);
  const g = new QueenGame(fen);
  assert.equal(g.move('b7b8q').san, 'b8=Q');
  assert.equal(g.queenCount('w'), 2);
  // Black cannot attack... black moves; now white must keep BOTH queens safe.
  const s = parseFen('1Q6/7q/8/8/8/8/8/Q3K2r w - - 0 1');
  for (const m of legalMoves(s)) {
    const u = makeMove(s, m);
    assert.equal(queenSquares(s.board, 'w').some((q) => attacked(s.board, q, 'b')), false, uciOf(m));
    unmakeMove(s, m, u);
  }
});

test('promoting to a queen on an attacked square is illegal, other promotions are not', () => {
  const fen = '7r/1P6/8/8/8/8/8/Q3K2q w - - 0 1';
  const promos = ucis(fen, 'b7');
  assert.equal(promos.includes('b7b8q'), false, 'the new queen would stand attacked by the rook');
  assert.ok(promos.includes('b7b8r'));
  assert.ok(promos.includes('b7b8n'));
});

test('promoting to a queen does not escape check while another queen is attacked', () => {
  const fen = 'r7/1P5q/8/8/8/8/8/Q3K3 w - - 0 1';
  const g = new QueenGame(fen);
  assert.deepEqual(g.checkSquares('w'), ['a1']);
  const pawn = ucis(fen, 'b7');
  assert.equal(pawn.includes('b7b8q'), false, 'the a1 queen would still be attacked');
  assert.ok(pawn.includes('b7a8q'), 'capturing the attacker while promoting is fine');
  g.move('b7a8q');
  assert.equal(g.queenCount('w'), 2);
  assert.equal(inCheck(g.state, 'w'), false);
});

test('a second queen from promotion is royal: the opponent must attack both to win', () => {
  // Black has one queen attacked and a promoted second queen that is safe.
  const two = new QueenGame('qN3RNq/NN4PP/5B2/6N1/8/8/8/RR2K2Q b - - 0 1');
  assert.equal(two.outcome().kind, 'draw');
  const both = new QueenGame('qN3RNq/NNN3PP/5B2/6N1/8/8/8/RR2K2Q b - - 0 1');
  assert.equal(both.outcome().kind, 'checkmate');
});

test('castling works and the king may pass through attacked squares', () => {
  const fen = '4kr2/8/2q5/8/8/8/8/R2QK2R w KQ - 0 1';
  assert.ok(attacked(parseFen(fen).board, sqIndex('f1'), 'b'));
  const g = new QueenGame(fen);
  assert.ok(g.moves({ square: 'e1', verbose: true }).some((m) => m.uci === 'e1g1' && m.flag === 'castle'));
  g.move('e1g1');
  assert.equal(g.pieces().g1.type, 'k');
  assert.equal(g.pieces().f1.type, 'r');
  assert.equal(g.fen().split(' ')[2], '-');
});

test('castling queenside needs b1, c1, d1 empty (the queen must have moved)', () => {
  assert.equal(ucis('4kr2/8/2q5/8/8/8/8/R2QK2R w KQ - 0 1', 'e1').includes('e1c1'), false);
  assert.ok(ucis('4k3/8/2q5/8/8/8/3Q4/R3K2R w KQ - 0 1', 'e1').includes('e1c1'));
});

test('no castling while a queen is in check', () => {
  const fen = '3rk3/8/8/8/8/8/3Q4/R3K2R w KQ - 0 1';
  const king = ucis(fen, 'e1');
  assert.equal(king.includes('e1g1'), false);
  assert.equal(king.includes('e1c1'), false);
});

test('castling is allowed while the king itself is attacked', () => {
  const fen = '4r1k1/8/2q5/8/8/8/8/R2QK2R w KQ - 0 1';
  assert.ok(attacked(parseFen(fen).board, sqIndex('e1'), 'b'));
  assert.ok(ucis(fen, 'e1').includes('e1g1'));
});

test('castling rights are lost when the king moves or is captured', () => {
  const g = new QueenGame('4k3/8/2q5/8/8/8/3Q4/R3K2R w KQ - 0 1');
  g.move('e1f1'); g.move('c6c5'); g.move('f1e1'); g.move('c5c6');
  assert.equal(g.moves({ square: 'e1', verbose: true }).some((m) => m.flag === 'castle'), false);
  const h = new QueenGame('4k3/8/8/8/8/8/3Q4/r3K2R b K - 0 1');
  h.move('a1e1');
  assert.equal(h.fen().split(' ')[2], '-');
});

test('en passant still works', () => {
  const fen = '4k3/7q/8/3pP3/8/8/8/Q3K3 w - d6 0 2';
  const g = new QueenGame(fen);
  const m = g.move('e5d6');
  assert.equal(m.flag, 'ep');
  assert.equal(g.pieces().d5, undefined);
});

test('threefold repetition is a draw', () => {
  const g = new QueenGame();
  ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'].forEach((u) => assert.ok(g.move(u), u));
  assert.equal(g.outcome().kind, 'draw');
  assert.ok(g.outcome().reasons.includes('threefold repetition'));
});

test('the fifty-move rule is a draw', () => {
  const g = new QueenGame('4k3/7q/8/8/8/8/8/Q3K3 w - - 100 80');
  assert.ok(g.outcome().reasons.includes('the fifty-move rule'));
});

test('nothing but queens left is a draw by insufficient material', () => {
  assert.ok(new QueenGame('q7/8/8/8/8/8/8/6Q1 w - - 0 1').outcome().reasons.includes('insufficient material'));
  assert.ok(new QueenGame('q7/8/8/8/2Q5/8/8/6Q1 w - - 0 1').outcome().reasons.includes('insufficient material'));
  assert.equal(new QueenGame('q7/8/8/8/8/8/8/4K1Q1 w - - 0 1').outcome().over, false);
});

test('PGN carries the variant tag and the result', () => {
  const g = new QueenGame();
  g.move('e2e4'); g.move('e7e5');
  const pgn = g.pgn({ white: 'A', black: 'B', result: '*' });
  assert.match(pgn, /\[Variant "Queen Checkmate"\]/);
  assert.match(pgn, /1\. e4 e5 \*/);
});

console.log(count + ' queen checkmate rule tests passed');
