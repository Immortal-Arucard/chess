// Shared game-review UI pieces for normal chess and Queen Checkmate:
// grade badges, the legend, accuracy and grade counts, the eval bar, the
// eval graph and step-through buttons. Original design; no outside assets.
import { GRADES, LIMITS, barPercent, formatEval, gradeInfo } from './review-grades.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// A colored round badge with the grade's glyph. The label is in the text for
// screen readers and tests (visually hidden unless withLabel is set).
export function gradeBadge(id, opts = {}) {
  const info = gradeInfo(id);
  const wrap = el('span', 'grade-badge' + (opts.withLabel ? ' with-label' : ''));
  if (!info) return wrap;
  wrap.dataset.grade = info.id;
  wrap.title = info.label;
  const dot = el('span', 'grade-dot', info.glyph);
  dot.setAttribute('aria-hidden', 'true');
  dot.style.background = info.color;
  dot.style.color = info.ink;
  wrap.append(dot, el('span', opts.withLabel ? 'grade-name' : 'grade-name visually-hidden', info.label));
  return wrap;
}

const pct = (v) => { const n = Math.round(v * 1000) / 10; return (Number.isInteger(n) ? String(n) : n.toFixed(1)) + '%'; };

export function thresholdsText() {
  return [
    'Each evaluation becomes expected points for the side that moved: 1 is a sure win, 0.5 is even, 0 is a sure loss (from the engine score with 1 / (1 + 10^(-pawns/4))).',
    'A move is graded by the expected points it gave away compared with the best move: Best up to ' + pct(LIMITS.best) + ', Excellent up to ' + pct(LIMITS.excellent) + ', Good up to ' + pct(LIMITS.good) + ', Inaccuracy up to ' + pct(LIMITS.inaccuracy) + ', Mistake up to ' + pct(LIMITS.mistake) + ', Blunder above that.',
    'Brilliant: a sacrifice of at least ' + LIMITS.sacrifice + ' pawns of material that is still the best move (within ' + pct(LIMITS.nearBest) + ') and leaves the mover at ' + pct(LIMITS.brilliantKeep) + ' or better, when the game was not already won.',
    'Great: the best move when the second-best move was at least ' + pct(LIMITS.greatGap) + ' worse, keeping ' + pct(LIMITS.greatKeep) + ' or better.',
    'Miss: from ' + pct(LIMITS.edge) + ' or better, a move that gave away ' + pct(LIMITS.missLoss) + ' or more but still kept ' + pct(LIMITS.missKeep) + '.',
    'Missed Win: from a winning position (' + pct(LIMITS.winning) + ' or better) down below ' + pct(LIMITS.stillWinning) + ', or skipping a forced mate for a move that is no longer clearly winning.',
    'Forced: the only legal move. Book: a move from this site\u2019s short opening list (normal chess only). Forced and Book moves do not count toward accuracy.',
    'Move accuracy is 100 / (1 + (loss / 0.08)^1.6); a side\u2019s accuracy is the average.'
  ];
}

export function gradeLegend(opts = {}) {
  const box = el('details', 'grade-legend');
  if (opts.open) box.open = true;
  box.append(el('summary', '', 'Grade legend'));
  const list = el('ul', 'grade-legend-list');
  GRADES.filter((g) => opts.variant !== 'queen' || g.id !== 'book').forEach((g) => {
    const item = el('li');
    item.append(gradeBadge(g.id, { withLabel: true }), el('span', 'grade-note', g.note));
    list.append(item);
  });
  box.append(list);
  const how = el('div', 'grade-method');
  how.append(el('h4', '', 'How grades are chosen'));
  const ul = el('ul');
  thresholdsText().forEach((t) => ul.append(el('li', '', t)));
  how.append(ul);
  box.append(how);
  return box;
}

// counts: { w: {gradeId: n}, b: {...} }, accuracy: { w, b }, names: { white, black }
export function reviewSummary({ counts, accuracy, names, variant }) {
  const box = el('div', 'review-summary');
  const acc = el('div', 'review-accuracy');
  [['w', names.white || 'White'], ['b', names.black || 'Black']].forEach(([side, name]) => {
    const card = el('div', 'review-acc review-acc-' + side);
    card.append(el('span', 'review-acc-name', name), el('strong', 'review-acc-value', accuracy[side] == null ? '\u2013' : String(accuracy[side])), el('span', 'review-acc-label', 'accuracy'));
    acc.append(card);
  });
  box.append(acc);
  const table = el('table', 'review-counts');
  const head = el('tr');
  head.append(el('th', '', 'Grade'), el('th', '', 'White'), el('th', '', 'Black'));
  const thead = el('thead'); thead.append(head);
  const body = el('tbody');
  GRADES.filter((g) => variant !== 'queen' || g.id !== 'book').forEach((g) => {
    const row = el('tr');
    row.dataset.grade = g.id;
    const cell = el('th'); cell.scope = 'row'; cell.append(gradeBadge(g.id, { withLabel: true }));
    const w = counts.w[g.id] || 0; const b = counts.b[g.id] || 0;
    const tw = el('td', w ? '' : 'zero', String(w)); const tb = el('td', b ? '' : 'zero', String(b));
    row.append(cell, tw, tb);
    body.append(row);
  });
  table.append(thead, body);
  box.append(table);
  return box;
}

// Vertical eval bar. orientation 'w' puts White at the bottom.
export function evalBar() {
  const bar = el('div', 'review-bar');
  bar.setAttribute('role', 'img');
  const fill = el('div', 'review-bar-fill');
  const text = el('span', 'review-bar-text');
  bar.append(fill, text);
  return {
    node: bar,
    set(whiteCp, orientation) {
      const p = barPercent(whiteCp);
      bar.classList.toggle('flipped', orientation === 'b');
      fill.style.height = p + '%';
      text.textContent = formatEval(whiteCp);
      bar.setAttribute('aria-label', 'Evaluation ' + (formatEval(whiteCp) || '0.00') + ' for White');
    }
  };
}

const NOTABLE = new Set(['brilliant', 'great', 'miss', 'inaccuracy', 'mistake', 'blunder', 'missed-win']);

// Graph of White's evaluation after every ply; each ply is a button.
export function evalGraph({ whiteEval, moves, current, onPick }) {
  const graph = el('div', 'review-graph');
  graph.setAttribute('role', 'group');
  graph.setAttribute('aria-label', 'Evaluation graph. Pick a move to view it.');
  whiteEval.forEach((cp, index) => {
    const b = el('button', 'review-graph-step');
    b.type = 'button';
    const move = index ? moves[index - 1] : null;
    const p = barPercent(cp);
    const bar = el('span', 'review-graph-bar ' + (p >= 50 ? 'up' : 'down'));
    bar.style.height = Math.max(2, Math.abs(p - 50)) + '%';
    b.append(bar);
    if (move && NOTABLE.has(move.grade)) {
      const info = gradeInfo(move.grade);
      const dot = el('span', 'review-graph-dot');
      dot.style.background = info.color;
      dot.style.bottom = Math.min(94, Math.max(2, p)) + '%';
      b.append(dot);
    }
    b.setAttribute('aria-label', index ? 'Move ' + Math.ceil(index / 2) + (index % 2 ? '. ' : '... ') + move.san + (move.label ? ', ' + move.label : '') + ', ' + formatEval(cp) : 'Start, ' + formatEval(cp));
    b.setAttribute('aria-pressed', index === current ? 'true' : 'false');
    b.addEventListener('click', () => onPick(index));
    graph.append(b);
  });
  return graph;
}

export function navButtons({ onGo }) {
  const nav = el('div', 'review-nav');
  [['start', '\u23EE', 'First position'], ['back', '\u25C0', 'Previous move'], ['forward', '\u25B6', 'Next move'], ['end', '\u23ED', 'Last position']].forEach(([id, glyph, label]) => {
    const b = el('button', 'tool review-nav-' + id, glyph);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.addEventListener('click', () => onGo(id));
    nav.append(b);
  });
  return nav;
}

// One plain sentence about the move at this ply.
export function explainMove(move) {
  if (!move) return 'Start position. Step through the game to see each grade.';
  const info = gradeInfo(move.grade);
  const num = Math.ceil(move.ply / 2) + (move.ply % 2 ? '. ' : '... ');
  if (!info) return num + move.san + '.';
  const phrase = { brilliant: 'Brilliant', great: 'a Great move', best: 'the Best move', excellent: 'Excellent', good: 'Good', book: 'a Book move', forced: 'Forced', inaccuracy: 'an Inaccuracy', mistake: 'a Mistake', miss: 'a Miss', blunder: 'a Blunder', 'missed-win': 'a Missed Win' }[info.id];
  let text = num + move.san + ' is ' + phrase + (info.id === 'book' && move.opening ? ' (' + move.opening + ')' : '') + '.';
  if (move.bestSan && !['best', 'forced', 'book', 'brilliant', 'great'].includes(info.id)) text += ' Best was ' + move.bestSan + '.';
  else if (move.bestSan && ['brilliant', 'great'].includes(info.id)) text += ' The engine also liked ' + move.bestSan + '.';
  return text;
}

// Put a small grade badge on a board square (the played move's target).
export function markSquare(boardRoot, square, gradeId) {
  boardRoot.querySelectorAll('.board-grade').forEach((n) => n.remove());
  if (!square || !gradeId) return;
  const cell = boardRoot.querySelector('[data-square="' + square + '"]');
  if (!cell) return;
  const badge = gradeBadge(gradeId);
  badge.classList.add('board-grade');
  cell.append(badge);
  const info = gradeInfo(gradeId);
  if (info && !/graded /.test(cell.getAttribute('aria-label') || '')) cell.setAttribute('aria-label', (cell.getAttribute('aria-label') || square) + ', last move graded ' + info.label);
}

// Outline the squares of the engine's best move.
export function hintSquares(boardRoot, uci) {
  boardRoot.querySelectorAll('.is-best-hint').forEach((n) => n.classList.remove('is-best-hint'));
  if (!uci) return;
  [uci.slice(0, 2), uci.slice(2, 4)].forEach((sq) => {
    const cell = boardRoot.querySelector('[data-square="' + sq + '"]');
    if (cell) cell.classList.add('is-best-hint');
  });
}
