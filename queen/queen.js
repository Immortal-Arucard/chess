import { mountBoard } from '/assets/chess/board.js';
import { PALETTES, PIECE_COLORS, PIECE_STYLES, loadPrefs, pieceColors, savePrefs } from '/assets/chess/bot-prefs.js';
import { closeGameStage, syncGameStage } from '/assets/chess/game-stage.js';
import { QueenGame, START_FEN } from '/assets/chess/queen/rules.js';
import { DEFAULT_LEVEL, LEVELS, levelOf } from '/assets/chess/queen/search.js';
import { createBot } from '/assets/chess/queen/bot-client.js';
import { readQueenGame } from '/assets/chess/queen/pgn.js';
import { reviewQueenGame } from '/assets/chess/queen/review.js';
import { evalBar, evalGraph, explainMove, gradeBadge, gradeLegend, hintSquares, markSquare, navButtons, reviewSummary } from '/assets/chess/review-view.js';

const SITE = 'https://chess.theworldgovernmentincorporated.com/queen/';
const SETTINGS_KEY = 'chess.queen.settings';
const GAME_KEY = 'chess.queen.game';
const $ = (id) => document.getElementById(id);

const boardEl = $('board');
const windowEl = $('game-window');
const statusEl = $('status');
const engineEl = $('engine-status');
const promotionEl = $('promotion');
const endPanel = $('end-panel');
const movesEl = $('moves');
const pgnEl = $('pgn');
const setupStatus = $('setup-status');
const boardApi = mountBoard(boardEl, onSquare);
const bot = createBot('/assets/chess/queen/worker.js');

let prefs = loadPrefs(localStorage);
let settings = loadSettings();
let game = new QueenGame();
let phase = 'setup';
let selected = null;
let pendingPromotion = null;
let thinking = false;
let flipped = false;
let manual = null; // { result, text } for resignation
let notice = '';

function loadSettings() {
  const clean = { mode: 'bot', player: 'w', level: DEFAULT_LEVEL, reviewMode: 'normal' };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw && (raw.mode === 'bot' || raw.mode === 'pass')) clean.mode = raw.mode;
    if (raw && (raw.player === 'w' || raw.player === 'b')) clean.player = raw.player;
    if (raw && LEVELS.some((l) => l.id === Number(raw.level))) clean.level = Number(raw.level);
    if (raw && ['quick', 'normal', 'deep'].includes(raw.reviewMode)) clean.reviewMode = raw.reviewMode;
  } catch (err) { /* defaults */ }
  return clean;
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (err) { /* storage blocked */ }
}
function storeGame() {
  try {
    localStorage.setItem(GAME_KEY, JSON.stringify({ settings, ucis: game.ucis(), manual, over: phase === 'ended' }));
  } catch (err) { /* storage blocked */ }
}
function storedGame() {
  try {
    const raw = JSON.parse(localStorage.getItem(GAME_KEY) || 'null');
    if (!raw || raw.over || !Array.isArray(raw.ucis) || !raw.ucis.length) return null;
    return raw;
  } catch (err) { return null; }
}
function clearStored() { try { localStorage.removeItem(GAME_KEY); } catch (err) { /* storage blocked */ } }

function today() {
  const now = new Date();
  return now.getFullYear() + '.' + String(now.getMonth() + 1).padStart(2, '0') + '.' + String(now.getDate()).padStart(2, '0');
}
function botName() { return 'Queen bot (' + levelOf(settings.level).label + ')'; }
function names() {
  if (settings.mode === 'pass') return { white: 'White', black: 'Black' };
  return settings.player === 'w' ? { white: 'Player', black: botName() } : { white: botName(), black: 'Player' };
}

function result() {
  if (manual) return manual;
  const o = game.outcome();
  if (!o.over) return null;
  if (o.kind === 'draw') return { result: '1/2-1/2', text: o.text, kind: 'draw' };
  return { result: o.winner === 'white' ? '1-0' : '0-1', text: o.text, kind: 'win', winner: o.winner };
}

function orientation() {
  let base = settings.mode === 'pass' ? game.turn() : settings.player;
  if (settings.mode === 'pass' && phase === 'ended') {
    const res = result();
    if (res && res.winner) base = res.winner === 'white' ? 'w' : 'b';
  }
  return flipped ? (base === 'w' ? 'b' : 'w') : base;
}

function humanTurn() {
  return settings.mode === 'pass' || game.turn() === settings.player;
}

function boardState(interactive) {
  const legal = selected ? game.moves({ square: selected, verbose: true }).map((m) => m.to) : [];
  const last = game.history[game.history.length - 1];
  const checks = phase === 'setup' ? [] : game.checkSquares();
  return {
    orientation: phase === 'setup' ? (settings.mode === 'bot' ? settings.player : 'w') : orientation(),
    pieces: game.pieces(),
    selected,
    legal,
    lastMove: last ? { from: last.from, to: last.to } : null,
    checkSquare: checks[0] || null,
    interactive,
    palette: prefs.palette,
    pieceStyle: prefs.pieceStyle,
    pieceColor: prefs.pieceColor,
    pieceColors: pieceColors(prefs.pieceColor),
    checks
  };
}

function paintBoard() {
  const interactive = phase === 'playing' && humanTurn() && !thinking && !pendingPromotion;
  const state = boardState(interactive);
  boardApi.render(state);
  state.checks.forEach((sq) => {
    const cell = boardEl.querySelector('[data-square="' + sq + '"]');
    if (cell) {
      cell.classList.add('is-check');
      if (!/in check/.test(cell.getAttribute('aria-label'))) cell.setAttribute('aria-label', cell.getAttribute('aria-label') + ', in check');
    }
  });
  boardEl.dataset.turn = game.turn();
}

function choiceGroup(id, items, current, onPick) {
  const field = $(id);
  field.querySelectorAll('button').forEach((b) => b.remove());
  items.forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool';
    button.textContent = item.label;
    button.dataset.value = String(item.id);
    button.setAttribute('aria-pressed', String(item.id) === String(current) ? 'true' : 'false');
    button.addEventListener('click', () => onPick(item.id));
    field.append(button);
  });
}

function paintSetup() {
  $('mode-bot').setAttribute('aria-pressed', settings.mode === 'bot' ? 'true' : 'false');
  $('mode-pass').setAttribute('aria-pressed', settings.mode === 'pass' ? 'true' : 'false');
  $('play-white').setAttribute('aria-pressed', settings.player === 'w' ? 'true' : 'false');
  $('play-black').setAttribute('aria-pressed', settings.player === 'b' ? 'true' : 'false');
  $('side-choices').hidden = settings.mode !== 'bot';
  $('level-choices').hidden = settings.mode !== 'bot';
  choiceGroup('level-choices', LEVELS, settings.level, (id) => { settings.level = id; saveSettings(); render(); });
  choiceGroup('palette-choices', PALETTES, prefs.palette, (id) => { prefs = savePrefs(localStorage, Object.assign({}, prefs, { palette: id })); render(); });
  choiceGroup('piece-style-choices', PIECE_STYLES, prefs.pieceStyle, (id) => { prefs = savePrefs(localStorage, Object.assign({}, prefs, { pieceStyle: id })); render(); });
  choiceGroup('piece-color-choices', PIECE_COLORS, prefs.pieceColor, (id) => { prefs = savePrefs(localStorage, Object.assign({}, prefs, { pieceColor: id })); render(); });
  $('resume-game').hidden = !storedGame();
  setupStatus.textContent = notice || (settings.mode === 'bot'
    ? 'Choose your color, the bot level, and the look, then press Start game. The bot runs on this device and works offline.'
    : 'Two people share this device. The board turns toward the side to move. Press Start game.');
}

function moveList() {
  movesEl.replaceChildren();
  const sans = game.sans();
  for (let i = 0; i < sans.length; i += 2) {
    const li = document.createElement('li');
    li.textContent = sans[i] + (sans[i + 1] ? ' ' + sans[i + 1] : '');
    movesEl.append(li);
  }
}

function render() {
  document.body.dataset.phase = phase;
  document.body.dataset.mode = settings.mode;
  windowEl.hidden = phase === 'setup' || phase === 'review';
  reviewEl.hidden = phase !== 'review';
  document.body.classList.toggle('game-open', phase !== 'setup' && phase !== 'review');
  // Leave the full-screen stage first: it parks the setup area off the page.
  if (phase === 'setup' || phase === 'review') closeGameStage();
  const mount = phase === 'setup' ? 'board-preview' : phase === 'review' ? 'review-board-mount' : 'board-mount';
  document.getElementById(mount).append(boardEl);
  if (phase === 'review') {
    closeGameStage();
    $('setup').hidden = true;
    renderReview();
    return;
  }
  if (phase === 'setup') {
    paintSetup();
    paintBoard();
    closeGameStage();
    $('setup').hidden = false;
    return;
  }
  const who = names();
  $('game-summary').textContent = who.white + ' vs ' + who.black + '.' + (settings.mode === 'bot' ? '' : ' Same device.');
  const res = result();
  if (res && phase === 'playing') { phase = 'ended'; storeGame(); clearStored(); document.body.dataset.phase = phase; }
  if (!res && phase === 'ended') phase = 'playing';
  const o = game.outcome();
  if (phase === 'ended') statusEl.textContent = res.text;
  else if (thinking) statusEl.textContent = (o.check ? o.text.replace(/ (White|Black) to move\.$/, ' ') : '') + 'The bot is thinking.';
  else if (settings.mode === 'bot') statusEl.textContent = o.text.replace(/(White|Black) to move\.$/, game.turn() === settings.player ? 'Your move.' : 'Bot to move.');
  else statusEl.textContent = o.text;
  engineEl.hidden = !thinking;
  engineEl.dataset.thinking = thinking ? '1' : '0';
  engineEl.textContent = thinking ? botName() + ' is thinking' : '';
  endPanel.hidden = phase !== 'ended';
  if (phase === 'ended') {
    let title = 'Draw';
    if (res.kind === 'win') {
      const winner = res.winner === 'white' ? 'w' : 'b';
      if (settings.mode === 'bot') title = winner === settings.player ? 'You win' : 'The bot wins';
      else title = (winner === 'w' ? 'White' : 'Black') + ' wins';
    }
    $('end-title').textContent = title;
    $('end-text').textContent = res.text + ' Result ' + res.result + '.';
  }
  $('resign').disabled = phase !== 'playing';
  $('undo').disabled = !game.history.length;
  promotionEl.hidden = !pendingPromotion;
  moveList();
  const meta = Object.assign({ event: 'Queen Checkmate', site: SITE, date: today(), result: res ? res.result : '*' }, who);
  pgnEl.value = game.pgn(meta);
  paintBoard();
  syncGameStage({
    label: 'Leave game',
    confirm: phase === 'playing' ? 'Leave this game? It stays on this device and you can resume it from the start screen.' : '',
    yesLabel: 'Leave game',
    onConfirm: toSetup
  });
}

function applyMove(input) {
  const made = game.move(input);
  if (!made) return null;
  selected = null;
  storeGame();
  render();
  maybeBot();
  return made;
}

function onSquare(square) {
  if (phase !== 'playing' || thinking || pendingPromotion || !humanTurn()) return;
  if (selected) {
    const targets = game.moves({ square: selected, verbose: true }).filter((m) => m.to === square);
    if (targets.length) {
      if (targets.some((m) => m.promotion)) {
        pendingPromotion = { from: selected, to: square };
        render();
        const first = promotionEl.querySelector('button');
        if (first) first.focus();
        return;
      }
      applyMove({ from: selected, to: square });
      return;
    }
  }
  const piece = game.pieces()[square];
  selected = piece && piece.color === game.turn() && square !== selected ? square : null;
  render();
}

promotionEl.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || !pendingPromotion) return;
  const choice = button.dataset.piece;
  const move = pendingPromotion;
  pendingPromotion = null;
  if (!choice) { selected = null; render(); return; }
  applyMove({ from: move.from, to: move.to, promotion: choice });
});

let botTicket = 0;
async function maybeBot() {
  if (settings.mode !== 'bot' || phase !== 'playing' || game.turn() === settings.player || result()) return;
  const ticket = ++botTicket;
  thinking = true;
  render();
  const counts = {};
  game.keys.forEach((k) => { counts[k] = (counts[k] || 0) + 1; });
  const started = Date.now();
  try {
    const reply = await bot.think({ fen: game.fen(), level: settings.level, seenKeys: game.keys, repeatCounts: counts });
    const wait = 350 - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (ticket !== botTicket || phase !== 'playing') return;
    thinking = false;
    if (!reply.uci || !game.move(reply.uci)) { notice = 'The bot could not find a move.'; render(); return; }
    storeGame();
    render();
  } catch (err) {
    if (err && err.cancelled) return;
    if (ticket !== botTicket) return;
    thinking = false;
    statusEl.textContent = 'The bot stopped: ' + err.message;
  }
}

function stopBot() { botTicket += 1; bot.cancel(); thinking = false; }

function startGame(ucis) {
  stopBot();
  game = new QueenGame(START_FEN);
  (ucis || []).forEach((u) => game.move(u));
  selected = null; pendingPromotion = null; manual = null; flipped = false; notice = '';
  phase = 'playing';
  storeGame();
  windowEl.hidden = false;
  render();
  windowEl.focus();
  maybeBot();
}

function toSetup() {
  stopBot();
  selected = null; pendingPromotion = null;
  phase = 'setup';
  game = new QueenGame();
  render();
  const start = $('start-game');
  if (start) start.focus();
}

$('mode-bot').addEventListener('click', () => { settings.mode = 'bot'; saveSettings(); render(); });
$('mode-pass').addEventListener('click', () => { settings.mode = 'pass'; saveSettings(); render(); });
$('play-white').addEventListener('click', () => { settings.player = 'w'; saveSettings(); render(); });
$('play-black').addEventListener('click', () => { settings.player = 'b'; saveSettings(); render(); });
$('start-game').addEventListener('click', () => startGame());
$('resume-game').addEventListener('click', () => {
  const saved = storedGame();
  if (!saved) return render();
  if (saved.settings) Object.assign(settings, saved.settings);
  saveSettings();
  startGame(saved.ucis);
});
$('rematch').addEventListener('click', () => startGame());
$('to-setup').addEventListener('click', toSetup);
$('new-game').addEventListener('click', () => startGame());
$('flip').addEventListener('click', () => { flipped = !flipped; render(); });
$('resign').addEventListener('click', () => {
  if (phase !== 'playing') return;
  stopBot();
  const loser = settings.mode === 'bot' ? settings.player : game.turn();
  const winner = loser === 'w' ? 'Black' : 'White';
  manual = { result: loser === 'w' ? '0-1' : '1-0', text: (loser === 'w' ? 'White' : 'Black') + ' resigned. ' + winner + ' wins.', kind: 'win', winner: winner.toLowerCase() };
  render();
});
$('undo').addEventListener('click', () => {
  stopBot();
  manual = null;
  pendingPromotion = null;
  selected = null;
  if (settings.mode === 'bot') {
    game.undo();
    if (game.turn() !== settings.player && game.history.length) game.undo();
  } else game.undo();
  phase = 'playing';
  storeGame();
  render();
  maybeBot();
});
$('download-pgn').addEventListener('click', () => {
  const blob = new Blob([pgnEl.value], { type: 'application/x-chess-pgn' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'queen-checkmate-' + today().replaceAll('.', '-') + '.pgn';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

// ---------- Game review ----------
const reviewEl = $('review-window');
const reviewBar = evalBar();
$('review-bar-mount').append(reviewBar.node);
let review = null;
let reviewTicket = 0;

function openReview({ startFen, ucis, who, resultText, from }) {
  stopBot();
  selected = null; pendingPromotion = null;
  review = { startFen, ucis, who, resultText, from, data: null, index: 0, showBest: false, orientation: settings.mode === 'bot' && from === 'game' ? settings.player : 'w', error: '' };
  phase = 'review';
  render();
  reviewEl.focus();
  window.scrollTo(0, 0);
  runReview();
}

async function runReview() {
  if (!review) return;
  const ticket = ++reviewTicket;
  const mode = settings.reviewMode;
  review.data = null; review.error = ''; review.running = true; review.done = 0; review.total = review.ucis.length + 1;
  renderReview();
  try {
    const data = await reviewQueenGame({
      startFen: review.startFen,
      ucis: review.ucis,
      analyse: (fen, keys) => bot.analyse(fen, { mode, seenKeys: keys }),
      onProgress: (done, total) => { if (ticket === reviewTicket && review) { review.done = done; review.total = total; paintProgress(); } },
      shouldStop: () => ticket !== reviewTicket
    });
    if (ticket !== reviewTicket || !review || !data) return;
    review.data = data; review.running = false; review.index = 0; review.showBest = false;
    renderReview();
  } catch (err) {
    if (ticket !== reviewTicket || !review) return;
    review.running = false;
    review.error = err && err.cancelled ? 'Review stopped.' : 'The review stopped: ' + (err && err.message || err);
    renderReview();
  }
}

function stopReview() {
  reviewTicket += 1;
  bot.cancel();
  if (review) { review.running = false; if (!review.data) review.error = 'Review stopped. Pick a depth to start again.'; }
}

function paintProgress() {
  const bar = $('review-progress');
  bar.max = review.total || 1;
  bar.value = review.done || 0;
  $('review-status').textContent = review.error || ('Reviewing position ' + Math.min(review.total, (review.done || 0) + 1) + ' of ' + review.total + ' (' + settings.reviewMode + ' depth). The engine runs on this device.');
}

function reviewGo(where) {
  if (!review || !review.data) return;
  const last = review.data.moves.length;
  if (where === 'start') review.index = 0;
  else if (where === 'back') review.index = Math.max(0, review.index - 1);
  else if (where === 'forward') review.index = Math.min(last, review.index + 1);
  else if (where === 'end') review.index = last;
  else if (typeof where === 'number') review.index = Math.max(0, Math.min(last, where));
  review.showBest = false;
  renderReview();
}

function paintReviewBoard() {
  const data = review.data;
  const move = review.index ? data.moves[review.index - 1] : null;
  const showBest = review.showBest && move && move.bestUci;
  const fen = showBest ? data.fens[review.index - 1] : data.fens[review.index];
  const at = new QueenGame(fen);
  const checks = at.checkSquares();
  boardApi.render({
    orientation: review.orientation,
    pieces: at.pieces(),
    selected: null,
    legal: [],
    lastMove: move && !showBest ? { from: move.uci.slice(0, 2), to: move.uci.slice(2, 4) } : null,
    checkSquare: checks[0] || null,
    interactive: false,
    palette: prefs.palette,
    pieceStyle: prefs.pieceStyle,
    pieceColor: prefs.pieceColor,
    pieceColors: pieceColors(prefs.pieceColor)
  });
  checks.forEach((sq) => { const cell = boardEl.querySelector('[data-square="' + sq + '"]'); if (cell) cell.classList.add('is-check'); });
  if (showBest) hintSquares(boardEl, move.bestUci);
  else if (move) markSquare(boardEl, move.uci.slice(2, 4), move.grade);
  boardEl.dataset.turn = at.turn();
}

function renderReview() {
  if (!review) return;
  $('review-players').textContent = (review.who.white || 'White') + ' vs ' + (review.who.black || 'Black') + ' \u00b7 Queen Checkmate \u00b7 ' + Math.ceil(review.ucis.length / 2) + ' moves';
  $('review-result').textContent = review.resultText || (review.data && review.data.result) || '';
  $('review-depth').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === settings.reviewMode ? 'true' : 'false'));
  $('review-back').textContent = review.from === 'game' ? 'Back to the game' : 'Back to Queen Checkmate';
  const running = !review.data;
  $('review-running').hidden = !running;
  $('review-stop').hidden = !review.running;
  $('review-body').hidden = running;
  if (running) { paintProgress(); paintBoardPreviewOnly(); return; }
  const data = review.data;
  const move = review.index ? data.moves[review.index - 1] : null;
  paintReviewBoard();
  reviewBar.set(data.whiteEval[review.index], review.orientation);
  const explain = $('review-explain');
  explain.replaceChildren();
  if (move) explain.append(gradeBadge(move.grade));
  const words = document.createElement('span');
  words.textContent = review.showBest && move && move.bestSan ? 'Showing the position before ' + move.san + ', with the best move ' + move.bestSan + ' outlined.' : explainMove(move);
  explain.append(words);
  const best = $('review-show-best');
  best.hidden = !(move && move.bestSan);
  best.setAttribute('aria-pressed', review.showBest ? 'true' : 'false');
  best.textContent = review.showBest ? 'Show the played move' : 'Show best move';
  $('review-nav-mount').replaceChildren(navButtons({ onGo: reviewGo }));
  $('review-graph-mount').replaceChildren(evalGraph({ whiteEval: data.whiteEval, moves: data.moves, current: review.index, onPick: reviewGo }));
  const list = $('review-moves');
  list.replaceChildren();
  for (let i = 0; i < data.moves.length; i += 2) {
    const li = document.createElement('li');
    li.style.display = 'contents';
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = (i / 2 + 1) + '.';
    li.append(num);
    [data.moves[i], data.moves[i + 1]].forEach((m) => {
      if (!m) { li.append(document.createElement('span')); return; }
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.ply = String(m.ply);
      b.dataset.grade = m.grade;
      const san = document.createElement('span');
      san.textContent = m.san;
      b.append(san, gradeBadge(m.grade));
      b.setAttribute('aria-label', m.san + ', ' + m.label + (m.bestSan ? '. Best was ' + m.bestSan : ''));
      if (m.ply === review.index) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', () => reviewGo(m.ply));
      li.append(b);
    });
    list.append(li);
  }
  const current = list.querySelector('[aria-current="true"]');
  if (current && current.scrollIntoView) current.scrollIntoView({ block: 'nearest' });
  $('review-summary-mount').replaceChildren(reviewSummary({ counts: data.counts, accuracy: data.accuracy, names: review.who, variant: 'queen' }));
  if (!$('review-legend-mount').firstChild) $('review-legend-mount').append(gradeLegend({ variant: 'queen' }));
}

function paintBoardPreviewOnly() {
  const at = new QueenGame(review.startFen);
  boardApi.render({ orientation: review.orientation, pieces: at.pieces(), selected: null, legal: [], lastMove: null, checkSquare: null, interactive: false, palette: prefs.palette, pieceStyle: prefs.pieceStyle, pieceColor: prefs.pieceColor, pieceColors: pieceColors(prefs.pieceColor) });
  reviewBar.set(0, review.orientation);
}

function reviewFinishedGame() {
  const res = result();
  openReview({ startFen: game.startFen, ucis: game.ucis(), who: names(), resultText: res ? res.text + ' Result ' + res.result + '.' : '', from: 'game' });
}

function reviewImported() {
  const status = $('review-import-status');
  const read = readQueenGame($('review-text').value);
  if (!read.ok) { status.textContent = read.error; return; }
  if (!read.ucis.length) { status.textContent = 'No moves found. Paste a PGN or a move list first.'; return; }
  status.textContent = '';
  const h = read.headers || {};
  openReview({ startFen: read.startFen, ucis: read.ucis, who: { white: h.white || 'White', black: h.black || 'Black' }, resultText: h.result && h.result !== '*' ? 'Result ' + h.result + '.' : '', from: 'import' });
}

$('review-game').addEventListener('click', reviewFinishedGame);
$('review-start').addEventListener('click', reviewImported);
$('review-file').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (file.size > 512 * 1024) { $('review-import-status').textContent = 'That file is too large for one game.'; return; }
  $('review-text').value = await file.text();
  event.target.value = '';
  reviewImported();
});
$('review-depth').addEventListener('click', (event) => {
  const b = event.target.closest('button[data-mode]');
  if (!b || !review) return;
  settings.reviewMode = b.dataset.mode;
  saveSettings();
  stopReview();
  runReview();
});
$('review-stop').addEventListener('click', () => { stopReview(); renderReview(); });
$('review-show-best').addEventListener('click', () => { if (review) { review.showBest = !review.showBest; renderReview(); } });
$('review-flip').addEventListener('click', () => { if (review) { review.orientation = review.orientation === 'w' ? 'b' : 'w'; renderReview(); } });
$('review-back').addEventListener('click', () => {
  const from = review && review.from;
  stopReview();
  review = null;
  if (from === 'game' && game.history.length) { phase = 'ended'; render(); windowEl.focus(); } else toSetup();
});
reviewEl.addEventListener('keydown', (event) => {
  if (!review || !review.data || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
  const map = { ArrowLeft: 'back', ArrowRight: 'forward', Home: 'start', End: 'end' };
  if (!map[event.key] || event.target.closest('.board')) return;
  event.preventDefault();
  reviewGo(map[event.key]);
});

// Test hook: lets automated checks load a position without playing it out.
window.__queenCheckmate = {
  game: () => game,
  review: () => review && review.data,
  load(fen, opts) {
    stopBot();
    const o = opts || {};
    if (o.mode) settings.mode = o.mode;
    if (o.player) settings.player = o.player;
    if (o.level) settings.level = o.level;
    game = new QueenGame(fen);
    (o.ucis || []).forEach((u) => game.move(u));
    manual = null; selected = null; pendingPromotion = null; flipped = false;
    phase = 'playing';
    render();
    maybeBot();
  }
};

render();
