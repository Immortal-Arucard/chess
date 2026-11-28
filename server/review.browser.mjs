// Browser check for game review: the Queen Checkmate review (worker engine,
// grades, eval bar and graph, accuracy, counts, legend, best move, import)
// and the graded /analysis/ review for normal chess, on phone and desktop,
// plus offline. Set REVIEW_SHOTS=/some/dir to save screenshots.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const bundled = fileURLToPath(new URL('./node_modules/puppeteer-core/package.json', import.meta.url));
const puppeteer = createRequire(process.env.PUPPETEER_CORE || (existsSync(bundled) ? bundled : '/tmp/pw/node_modules/puppeteer-core/package.json'))('puppeteer-core');
const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const shots = process.env.REVIEW_SHOTS || '';
if (shots) mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript;charset=utf-8', '.mjs': 'text/javascript;charset=utf-8', '.css': 'text/css;charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.txt': 'text/plain;charset=utf-8' };

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{}'); return; }
  const relative = (url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname).replace(/^\/+/, '');
  const file = normalize(join(root, relative));
  if (!file.startsWith(root + '/') || !existsSync(file)) { res.writeHead(404); res.end('missing'); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await puppeteer.launch({ executablePath: chromePath, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--block-new-web-contents'] });

const PHONE = { width: 412, height: 915, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true };
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S921U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP = { width: 1366, height: 900, deviceScaleFactor: 1 };
let passed = 0;
const ok = (name) => { passed += 1; console.log('ok -', name); };

async function snap(page, name, full) {
  if (!shots) return;
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: join(shots, name + '.png'), fullPage: !!full });
}

async function freshPage(viewport, ua) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  if (ua) await page.setUserAgent(ua);
  await page.setViewport(viewport);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => { if (msg.type() === 'error' && !/fonts\.g|Failed to load resource/.test(msg.text())) errors.push(msg.text()); });
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('chess.queen.settings', JSON.stringify({ mode: 'pass', player: 'w', level: 2, reviewMode: 'quick' })); } catch (err) { /* blocked */ }
  });
  return { context, page, errors };
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// A finished Queen Checkmate game that ends in queen checkmate (e7#).
const QUEEN_GAME = ['g1f3','b8c6','d2d4','d7d6','d4d5','c6b8','e2e4','g8h6','b1c3','f7f6','c1h6','g7h6','f1c4','b8d7','b2b4','d7b6','c4b5','a8b8','f3d4','e7e5','d5e6','e8e7','d1g4','e7f7','c3d5','f6f5','g4f5','b6d5','e4d5','f8g7','f5f7','g7d4','e6e7'];

async function queenReview(label, viewport, ua) {
  const { context, page, errors } = await freshPage(viewport, ua);
  await page.goto(origin + '/queen/', { waitUntil: 'load' });
  await page.waitForSelector('#board [data-square="e2"]');
  await page.evaluate((ucis) => window.__queenCheckmate.load(undefined, { mode: 'pass', ucis }), QUEEN_GAME);
  await page.waitForSelector('#end-panel:not([hidden]) #review-game');
  await page.$eval('#review-game', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-game');
  await page.waitForSelector('#review-window:not([hidden])');
  const running = await page.$eval('#review-status', (el) => el.textContent);
  assert.match(running, /Reviewing position|Getting ready/);
  await page.waitForSelector('#review-body:not([hidden])', { timeout: 120000 });
  const info = await page.evaluate(() => {
    const d = window.__queenCheckmate.review();
    return {
      moves: d.moves.length,
      grades: [...new Set(d.moves.map((m) => m.grade))],
      acc: d.accuracy,
      badges: document.querySelectorAll('#review-moves .grade-badge[data-grade]').length,
      graph: document.querySelectorAll('#review-graph-mount .review-graph-step').length,
      rows: document.querySelectorAll('.review-counts tbody tr').length,
      book: !!document.querySelector('.review-counts tr[data-grade="book"]'),
      legend: [...document.querySelectorAll('.grade-legend-list .grade-name')].map((n) => n.textContent),
      stageOpen: document.body.classList.contains('game-stage'),
      result: document.getElementById('review-result').textContent,
      worker: true
    };
  });
  assert.equal(info.moves, QUEEN_GAME.length);
  assert.equal(info.badges, QUEEN_GAME.length, 'every move has a grade badge');
  assert.equal(info.graph, QUEEN_GAME.length + 1);
  assert.ok(info.grades.length >= 3, 'several grade types: ' + info.grades.join(','));
  assert.equal(info.book, false, 'Queen Checkmate has no Book grade');
  assert.equal(info.rows, 11);
  assert.deepEqual(info.legend, ['Brilliant', 'Great', 'Best', 'Excellent', 'Good', 'Forced', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder', 'Missed Win']);
  assert.ok(info.acc.w >= 0 && info.acc.w <= 100 && info.acc.b >= 0 && info.acc.b <= 100);
  assert.equal(info.stageOpen, false, 'the review is a normal page, not the full-screen game stage');
  assert.match(info.result, /White wins/);
  ok(label + ': Queen review grades every move (' + info.grades.join(', ') + '), accuracy ' + info.acc.w + '/' + info.acc.b);

  // Step through: forward to the first move, then to a non-best move and show the best move.
  await page.click('.review-nav-forward');
  let explain = await page.$eval('#review-explain', (el) => el.textContent);
  assert.match(explain, /1\. Nf3 is /);
  const target = await page.evaluate(() => {
    const d = window.__queenCheckmate.review();
    const m = d.moves.find((x) => x.bestSan && ['inaccuracy', 'mistake', 'blunder', 'miss', 'good', 'excellent', 'missed-win'].includes(x.grade));
    return m ? { ply: m.ply, best: m.bestSan, label: m.label, to: m.uci.slice(2, 4) } : null;
  });
  assert.ok(target, 'a non-best move with a best move');
  await page.$eval('#review-moves button[data-ply="' + target.ply + '"]', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-moves button[data-ply="' + target.ply + '"]');
  explain = await page.$eval('#review-explain', (el) => el.textContent);
  assert.ok(explain.includes(target.label) && explain.includes('Best was ' + target.best), explain);
  const marked = await page.$eval('#board [data-square="' + target.to + '"] .board-grade', (el) => el.dataset.grade);
  assert.ok(marked);
  await page.$eval('#review-players', (el) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); });
  await snap(page, 'queen-review-' + label);
  await page.click('#review-show-best');
  const hints = await page.$$eval('#board .is-best-hint', (els) => els.length);
  assert.equal(hints, 2, 'best move squares are outlined');
  await page.click('#review-show-best');
  ok(label + ': step-through shows grade, best move ' + target.best + ', and board badge');
  // Graph click and keyboard
  await page.$eval('#review-graph-mount .review-graph-step:last-child', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-graph-mount .review-graph-step:last-child');
  explain = await page.$eval('#review-explain', (el) => el.textContent);
  assert.match(explain, /e7# is the Best move/);
  const bar = await page.$eval('.review-bar', (el) => el.getAttribute('aria-label'));
  assert.match(bar, /1-0/);
  assert.ok((await overflow(page)) <= 0, 'no sideways scroll');
  await page.$eval('#review-summary-mount', (el) => el.scrollIntoView({ block: 'start' }));
  await snap(page, 'queen-summary-' + label);
  await page.$eval('.grade-legend summary', (el) => { el.scrollIntoView({ block: 'center' }); });
  await page.click('.grade-legend summary');
  await page.$eval('.grade-legend', (el) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); });
  assert.equal(new URL(page.url()).pathname, '/queen/');
  await snap(page, 'queen-legend-' + label);
  ok(label + ': graph, eval bar, counts, and legend work without sideways scroll');

  // Back to the finished game, then import a PGN.
  await page.$eval('#review-back', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-back');
  await page.waitForSelector('#end-panel:not([hidden])');
  await page.click('#to-setup');
  await page.waitForSelector('#setup:not([hidden]) #review-import');
  await page.$eval('#review-import summary', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-import summary');
  await page.type('#review-text', '1. e4 e5 2. Qh5 Nc6 3. Qxf7');
  await page.$eval('#review-start', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-start');
  const err = await page.$eval('#review-import-status', (el) => el.textContent);
  assert.match(err, /3\. Qxf7 is not legal in Queen Checkmate/);
  await page.$eval('#review-text', (el) => { el.value = '[White "Ann"]\n[Black "Bo"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *'; });
  await page.$eval('#review-start', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-start');
  await page.waitForSelector('#review-body:not([hidden])', { timeout: 60000 });
  const players = await page.$eval('#review-players', (el) => el.textContent);
  assert.match(players, /Ann vs Bo/);
  ok(label + ': import rejects an illegal Queen move and reviews a pasted PGN');
  assert.deepEqual(errors, []);
  await context.close();
}

async function offline() {
  const { context, page, errors } = await freshPage(PHONE, PHONE_UA);
  await page.goto(origin + '/queen/', { waitUntil: 'load' });
  const need = ['/queen/', '/queen/queen.js', '/analysis/', '/analysis/analysis.js', '/assets/chess/review-grades.js', '/assets/chess/review-material.js', '/assets/chess/review-chess.js', '/assets/chess/review-view.js', '/assets/chess/review.css', '/assets/chess/opening-book.js', '/assets/chess/queen/pgn.js', '/assets/chess/queen/review.js', '/assets/chess/queen/worker.js'];
  const deadline = Date.now() + 25000;
  let cached = false;
  while (Date.now() < deadline && !cached) {
    cached = await page.evaluate(async (list) => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg || !reg.active) return false;
      const cache = await caches.open('chess-v32');
      const keys = (await cache.keys()).map((k) => new URL(k.url).pathname);
      return list.every((p) => keys.includes(p));
    }, need);
    if (!cached) await new Promise((r) => setTimeout(r, 250));
  }
  assert.equal(cached, true, 'chess-v32 did not precache the review files');
  ok('service worker chess-v32 precaches the review modules');
  await page.reload({ waitUntil: 'load' });
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#board [data-square="e2"]');
  await page.$eval('#review-import summary', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-import summary');
  await page.$eval('#review-text', (el) => { el.value = 'e2e4 e7e5 d1h5 b8c6'; });
  await page.$eval('#review-start', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('#review-start');
  await page.waitForSelector('#review-body:not([hidden])', { timeout: 60000 });
  ok('offline: a Queen review runs from the cache');
  assert.deepEqual(errors, []);
  await context.close();
}

// Blackburne Shilling trap: book moves, then a blunder by White, and mate.
const CHESS_PGN = '[White "Ann"]\n[Black "Bo"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';

async function analysisReview(label, viewport, ua) {
  const { context, page, errors } = await freshPage(viewport, ua);
  await page.goto(origin + '/analysis/', { waitUntil: 'load' });
  await page.waitForSelector('.analysis-import textarea');
  await page.evaluate((text) => { document.querySelector('.analysis-import textarea').value = text; document.querySelector('.analysis-import').requestSubmit(); }, CHESS_PGN);
  await page.waitForFunction(() => document.querySelectorAll('.move-tree > .move-row').length === 7);
  const legendBefore = await page.$$eval('.grade-legend-list .grade-name', (n) => n.map((x) => x.textContent));
  assert.deepEqual(legendBefore, ['Brilliant', 'Great', 'Best', 'Excellent', 'Good', 'Book', 'Forced', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder', 'Missed Win']);
  await page.waitForFunction(() => { const li = document.querySelector('.engine-lines li'); return li && li.textContent.includes('Depth'); }, { timeout: 30000 });
  await page.evaluate(() => {
    const select = document.querySelector('[aria-label="Engine depth or time"]');
    select.value = '0:300';
    select.dispatchEvent(new Event('change'));
    [...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('Review')).click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('Review finished'), { timeout: 90000 });
  const info = await page.evaluate(() => ({
    grades: [...document.querySelectorAll('.move-tree button[data-grade]')].map((b) => b.dataset.grade),
    accuracy: [...document.querySelectorAll('.analysis-accuracy')].map((n) => n.textContent).find((t) => t.startsWith('Accuracy')) || '',
    mate: ([...document.querySelectorAll('.move-tree button')].find((b) => b.textContent.includes('Nf3#')) || {}).textContent || '',
    bookRow: (document.querySelector('.review-counts tr[data-grade="book"]') || {}).textContent || '',
    accCards: [...document.querySelectorAll('.review-acc-value')].map((n) => n.textContent),
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1
  }));
  assert.equal(info.grades.length, 14, 'every main-line move has a badge');
  assert.ok(info.grades.slice(0, 5).every((g) => g === 'book'), 'the opening moves are Book: ' + info.grades.join(','));
  assert.match(info.mate, /Best/);
  assert.ok(info.grades.some((g) => ['blunder', 'mistake', 'missed-win'].includes(g)), 'White\u2019s collapse is graded: ' + info.grades.join(','));
  assert.match(info.accuracy, /^Accuracy Ann \d+ · Bo \d+$/);
  assert.equal(info.accCards.length, 2);
  assert.match(info.bookRow, /Book\s*3\s*2/, 'e4 e5 Nf3 Nc6 Bc4 are Book');
  assert.equal(info.overflow, false);
  ok(label + ': analysis review grades every move (' + info.grades.join(', ') + ')');
  // Step to White's worst move and read the explanation and best move.
  const worst = await page.evaluate(() => {
    const order = ['missed-win', 'blunder', 'mistake', 'miss', 'inaccuracy'];
    const buttons = [...document.querySelectorAll('.move-tree button[data-grade]')];
    for (const g of order) { const b = buttons.find((x) => x.dataset.grade === g); if (b) { b.click(); return g; } }
    return '';
  });
  await page.waitForSelector('.review-explain');
  const explain = await page.$eval('.review-explain', (el) => el.textContent);
  assert.match(explain, /Best was /);
  const onBoard = await page.$$eval('.analysis-board .board-grade', (n) => n.map((x) => x.dataset.grade));
  assert.deepEqual(onBoard, [worst]);
  await page.$eval('.analysis-tools', (el) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); });
  await snap(page, 'chess-review-' + label);
  await page.$eval('.review-summary', (el) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); });
  await snap(page, 'chess-summary-' + label);
  ok(label + ': analysis shows "' + explain.replace(/^\W+\w+/, '').trim() + '" with a board badge');
  assert.deepEqual(errors, []);
  await context.close();
}

const only = process.env.REVIEW_ONLY || '';
try {
  if (!only || only === 'queen') {
    await queenReview('phone', PHONE, PHONE_UA);
    await queenReview('desktop', DESKTOP);
  }
  if (!only || only === 'analysis') {
    await analysisReview('phone', PHONE, PHONE_UA);
    await analysisReview('desktop', DESKTOP);
  }
  if (!only || only === 'offline') await offline();
  console.log(passed + ' game review browser checks passed');
} finally {
  await browser.close();
  server.close();
}
