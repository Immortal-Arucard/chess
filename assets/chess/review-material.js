// Detects sacrifices for the Brilliant grade. Works for normal chess and
// Queen Checkmate: the board geometry is the same, only the royal piece and
// the legal-move rules differ, so the caller passes a legal-captures function.
import { attacked, colorOf, parseFen, sqIndex, toFen } from './queen/rules.js';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 3 };

export function pieceValue(type, variant) {
  if (variant === 'queen') return type === 'q' ? 0 : VALUE[type] || 0;
  return type === 'k' ? 0 : VALUE[type] || 0;
}

// fen: position with the opponent to move. captures(fen) returns the legal
// moves that capture, as [{ from, to, piece }] with square names.
export function hangingAfter(fen, mover, variant, captures) {
  let state;
  try { state = parseFen(fen); } catch (err) { return 0; }
  let list;
  try { list = captures(fen) || []; } catch (err) { return 0; }
  const byTarget = new Map();
  for (const c of list) {
    const key = c.to;
    if (!byTarget.has(key)) byTarget.set(key, []);
    byTarget.get(key).push(VALUE[c.piece] || 1);
  }
  let worst = 0;
  for (const [square, attackers] of byTarget) {
    const idx = sqIndex(square);
    const p = state.board[idx];
    if (!p || colorOf(p) !== mover) continue;
    const value = pieceValue(p.toLowerCase(), variant);
    if (!value) continue;
    const defended = attacked(state.board, idx, mover);
    const cheapest = Math.min(...attackers);
    const gain = defended ? value - cheapest : value;
    if (gain > worst) worst = gain;
  }
  return worst;
}

// The same position with the other side to move (a "pass"), for measuring
// what was already hanging before the move.
export function passFen(fen) {
  const state = parseFen(fen);
  state.turn = state.turn === 'w' ? 'b' : 'w';
  state.ep = -1;
  return toFen(state);
}

// Material, in pawns, that the move newly offers after a simple exchange,
// minus what it captured. beforeFen has the mover to move; afterFen has the
// opponent to move.
export function sacrificeValue({ beforeFen, afterFen, mover, variant, captured, captures }) {
  const after = hangingAfter(afterFen, mover, variant, captures);
  if (!after) return 0;
  let before = 0;
  try { before = hangingAfter(passFen(beforeFen), mover, variant, captures); } catch (err) { before = 0; }
  const took = captured ? pieceValue(captured, variant) : 0;
  return Math.max(0, after - took - before);
}
