import assert from 'node:assert/strict';
import { QueenGame, START_FEN } from './rules.js';
import { LEVELS, MATE, search } from './search.js';

let count = 0;
function test(name, fn) { fn(); count += 1; console.log('ok -', name); }
const legal = (fen) => new QueenGame(fen).moves({ verbose: true }).map((m) => m.uci);

const POSITIONS = {
  start: START_FEN,
  middlegame: 'r1b1kb1r/pppp1ppp/2n2n2/4p1q1/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 2 5',
  queenInCheck: '4q3/8/8/8/8/8/8/Q3R2K b - - 0 1',
  kingless: '3q4/8/8/8/8/8/4k3/Q3R1K1 b - - 0 1',
  promotion: '8/1P5q/8/8/8/8/8/Q3K3 w - - 0 1'
};

test('every level returns a legal move in every test position', () => {
  for (const level of LEVELS) {
    for (const [name, fen] of Object.entries(POSITIONS)) {
      const r = search(fen, { level: level.id, ms: Math.min(level.ms, 700) });
      assert.ok(legal(fen).includes(r.uci), level.label + ' gave ' + r.uci + ' in ' + name);
    }
  }
});

test('each level at its real time limit returns a legal opening move', () => {
  for (const level of LEVELS) {
    const t = Date.now();
    const r = search(START_FEN, { level: level.id });
    assert.ok(legal(START_FEN).includes(r.uci));
    assert.ok(Date.now() - t < level.ms + 1500, level.label + ' took too long');
    console.log('   ', level.label, r.uci, 'depth', r.depth, 'nodes', r.nodes, (Date.now() - t) + 'ms');
  }
});

test('every level finds a queen checkmate in one', () => {
  const fen = 'qN3RNq/NN4PP/5B2/3N2N1/8/8/8/RR2K2Q w - - 0 1';
  for (const level of LEVELS) {
    const r = search(fen, { level: level.id, ms: 700 });
    const g = new QueenGame(fen);
    g.move(r.uci);
    assert.equal(g.outcome().kind, 'checkmate', level.label + ' played ' + r.uci);
    assert.ok(r.score >= MATE - 100);
  }
});

test('the bot gets its queen out of check', () => {
  const fen = POSITIONS.queenInCheck;
  for (const level of LEVELS) {
    const r = search(fen, { level: level.id, ms: 500 });
    const g = new QueenGame(fen);
    g.move(r.uci);
    assert.equal(g.checkSquares('b').length, 0, level.label);
  }
});

test('the bot returns no move when the game is over', () => {
  const r = search('R6q/6pp/8/8/8/8/8/R3K2Q b - - 0 1', { level: 3 });
  assert.equal(r.uci, null);
});

test('bot against bot plays only legal moves (all levels, short games)', () => {
  let seed = 3;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const level of LEVELS) {
    const g = new QueenGame();
    for (let ply = 0; ply < 16 && !g.outcome().over; ply += 1) {
      const r = search(g.fen(), { level: level.id, ms: 120, random, seenKeys: g.keys });
      assert.ok(g.moves({ verbose: true }).some((m) => m.uci === r.uci), level.label + ' ply ' + ply + ' ' + r.uci);
      g.move(r.uci);
    }
  }
});

console.log(count + ' queen checkmate bot tests passed');
