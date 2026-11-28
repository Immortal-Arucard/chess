// Queen Checkmate game review. Replays the game with the Queen Checkmate
// rules, asks the engine for the two best moves in every position, and
// grades each move with the shared grade system. Pure module: the caller
// passes the analyse function (a Web Worker in the page, direct in tests).
import { QueenGame, legalMoves, parseFen, sqName } from './rules.js';
import { countGrades, gradeMove, sideAccuracy } from '../review-grades.js';
import { sacrificeValue } from '../review-material.js';

function queenCaptures(fen) {
  const state = parseFen(fen);
  return legalMoves(state).filter((m) => m.captured).map((m) => ({ from: sqName(m.from), to: sqName(m.to), piece: m.piece.toLowerCase() }));
}

// Score of a finished position for the side to move.
function terminalCp(game) {
  const o = game.outcome();
  if (!o.over) return null;
  if (o.kind === 'checkmate' || o.kind === 'queenless') return -10000;
  return 0;
}

export async function reviewQueenGame({ startFen, ucis, analyse, onProgress, shouldStop }) {
  const game = new QueenGame(startFen);
  const fens = [game.fen()];
  const keys = [game.keys.slice()];
  const sans = [];
  const legal = [game.moves({ verbose: true })];
  for (const uci of ucis) {
    const made = game.move(uci);
    if (!made) throw new Error('Move ' + uci + ' is not legal in Queen Checkmate.');
    sans.push(made.san);
    fens.push(game.fen());
    keys.push(game.keys.slice());
    legal.push(game.moves({ verbose: true }));
  }
  const evals = [];
  for (let i = 0; i < fens.length; i += 1) {
    if (shouldStop && shouldStop()) return null;
    const at = new QueenGame(startFen);
    for (let k = 0; k < i; k += 1) at.move(ucis[k]);
    const done = terminalCp(at);
    if (done != null) evals.push({ cp: done, lines: [], terminal: at.outcome() });
    else {
      const found = await analyse(fens[i], keys[i].slice(0, -1));
      evals.push({ cp: found.lines[0].cp, lines: found.lines, depth: found.depth });
    }
    if (onProgress) onProgress(i + 1, fens.length);
  }
  const moves = [];
  for (let k = 1; k < fens.length; k += 1) {
    const before = evals[k - 1];
    const after = evals[k];
    const mover = fens[k - 1].split(' ')[1];
    const best = before.lines[0];
    const second = before.lines[1];
    const uci = ucis[k - 1];
    const options = legal[k - 1];
    const playedMove = options.find((m) => m.uci === uci);
    const endsGame = !!(after.terminal && after.terminal.kind === 'checkmate');
    const sacrifice = sacrificeValue({ beforeFen: fens[k - 1], afterFen: fens[k], mover, variant: 'queen', captured: playedMove && playedMove.captured, captures: queenCaptures });
    const graded = gradeMove({
      bestCp: best ? best.cp : after.cp == null ? null : -after.cp,
      playedCp: after.cp == null ? null : -after.cp,
      secondCp: second ? second.cp : null,
      matchedBest: !!best && best.uci === uci,
      legalCount: options.length,
      sacrifice,
      endsGame
    });
    const bestMove = best && best.uci !== uci ? options.find((m) => m.uci === best.uci) : null;
    moves.push({
      ply: k,
      san: sans[k - 1],
      uci,
      mover,
      fen: fens[k],
      grade: graded.grade,
      label: graded.label,
      loss: graded.loss,
      bestUci: bestMove ? bestMove.uci : null,
      bestSan: bestMove ? bestMove.san : null,
      sacrifice
    });
  }
  const whiteEval = evals.map((e, i) => (fens[i].split(' ')[1] === 'w' ? e.cp : -e.cp) + 0);
  const losses = { w: [], b: [] };
  moves.forEach((m) => { if (m.loss != null && m.grade !== 'forced') losses[m.mover].push(m.loss); });
  return {
    variant: 'queen',
    startFen,
    fens,
    moves,
    whiteEval,
    accuracy: { w: sideAccuracy(losses.w), b: sideAccuracy(losses.b) },
    counts: { w: countGrades(moves.filter((m) => m.mover === 'w').map((m) => m.grade)), b: countGrades(moves.filter((m) => m.mover === 'b').map((m) => m.grade)) },
    result: evals[evals.length - 1].terminal ? evals[evals.length - 1].terminal.text : ''
  };
}
