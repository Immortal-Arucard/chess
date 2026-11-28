// Browser check for the Queen Checkmate page: load, bot play in a worker,
// same-device play, a queen-checkmate win screen, and offline reload.
// Set QUEEN_SHOTS=/some/dir to also save mobile and desktop screenshots.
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
const shots = process.env.QUEEN_SHOTS || '';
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
  await new Promise((r) => setTimeout(r, 250));
  await page.screenshot({ path: join(shots, name + '.png'), fullPage: !!full });
}

async function clickSquare(page, square) {
  const selector = '#board [data-square="' + square + '"]';
  await page.$eval(selector, (el) => el.scrollIntoView({ block: 'center' }));
  await page.click(selector);
}

async function freshPage(viewport, ua) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  if (ua) await page.setUserAgent(ua);
  await page.setViewport(viewport);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => { if (msg.type() === 'error' && !/fonts\.g|Failed to load resource/.test(msg.text())) errors.push(msg.text()); });
  return { context, page, errors };
}

async function run(label, viewport, ua) {
  const { context, page, errors } = await freshPage(viewport, ua);
  await page.goto(origin + '/queen/', { waitUntil: 'load' });
  await page.waitForSelector('#board [data-square="e2"]');
  const text = await page.$eval('main', (m) => m.innerText);
  assert.match(text, /Queen Checkmate/);
  assert.match(text, /The king is an ordinary piece/);
  assert.match(text, /Attack every one of your opponent's queens/);
  assert.match(text, /Stalemate is a draw/);
  ok(label + ': page loads with the rules');
  await snap(page, label + '-1-start');
  await page.$eval('#setup', (el) => el.scrollIntoView({ block: 'start' }));
  await snap(page, label + '-1b-start-setup');
  await snap(page, label + '-1c-start-full-page', true);

  // Bot game as White.
  await page.click('#mode-bot');
  await page.click('#play-white');
  await page.click('#level-choices button[data-value="2"]');
  await page.click('#start-game');
  await page.waitForSelector('#game-window:not([hidden])');
  await clickSquare(page, 'e2');
  await clickSquare(page, 'e4');
  await page.waitForFunction(() => document.querySelectorAll('#moves li').length === 1 && /e4 \S+/.test(document.querySelector('#moves li').textContent), { timeout: 15000 });
  ok(label + ': bot answers a move from its worker');
  await clickSquare(page, 'g1');
  await clickSquare(page, 'f3');
  await page.waitForFunction(() => document.querySelectorAll('#moves li').length === 2 && document.querySelectorAll('#moves li')[1].textContent.split(' ').length === 2, { timeout: 15000 });
  await clickSquare(page, 'f1');
  await clickSquare(page, 'c4');
  await page.waitForFunction(() => document.querySelectorAll('#moves li').length === 3 && document.querySelectorAll('#moves li')[2].textContent.split(' ').length === 2, { timeout: 15000 });
  const pgn = await page.$eval('#pgn', (el) => el.value);
  assert.match(pgn, /\[Variant "Queen Checkmate"\]/);
  ok(label + ': three-move bot game recorded in the PGN');
  await snap(page, label + '-3-bot-mode');

  // A game in progress, same device, with a queen in check highlighted.
  await page.evaluate(() => window.__queenCheckmate.load(undefined, { mode: 'pass', ucis: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'd8f6', 'b1c3', 'f8c5', 'd2d3', 'g8e7', 'c1g5'] }));
  const check = await page.$$eval('#board .is-check', (els) => els.map((e) => e.dataset.square));
  assert.deepEqual(check, ['f6']);
  const status = await page.$eval('#status', (el) => el.textContent);
  assert.match(status, /Queen in check\. Black to move\./);
  ok(label + ': same device shows the queen in check');
  await page.$eval('#game-window', (el) => el.scrollTo(0, 0));
  await page.evaluate(() => window.scrollTo(0, 0));
  await snap(page, label + '-2-game-in-progress');

  // Queen checkmate win screen from a human move.
  await page.evaluate(() => window.__queenCheckmate.load('qN3RNq/NN4PP/5B2/3N2N1/8/8/8/RR2K2Q w - - 0 1', { mode: 'pass' }));
  await clickSquare(page, 'd5');
  await clickSquare(page, 'c7');
  await page.waitForSelector('#end-panel:not([hidden])');
  const end = await page.$eval('#end-panel', (el) => el.innerText);
  assert.match(end, /White wins/);
  assert.match(end, /Queen checkmate of every queen/);
  ok(label + ': queen checkmate shows the win screen');
  await snap(page, label + '-4-queen-checkmate-win');

  // King sacrifice is allowed in the UI.
  await page.evaluate(() => window.__queenCheckmate.load('3qk3/8/8/8/8/8/8/Q3R1K1 w - - 0 1', { mode: 'pass' }));
  await clickSquare(page, 'e1');
  await clickSquare(page, 'e8');
  const afterSac = await page.$eval('#moves', (el) => el.innerText);
  assert.match(afterSac, /Rxe8/);
  ok(label + ': a rook can take the king');

  // Promotion choices include the queen.
  await page.evaluate(() => window.__queenCheckmate.load('8/1P5q/8/8/8/8/8/Q3K3 w - - 0 1', { mode: 'pass' }));
  await clickSquare(page, 'b7');
  await clickSquare(page, 'b8');
  await page.waitForSelector('#promotion:not([hidden])');
  await page.click('#promotion button[data-piece="q"]');
  const promoted = await page.$eval('#moves', (el) => el.innerText);
  assert.match(promoted, /b8=Q/);
  ok(label + ': promotion to a queen from the board');

  assert.deepEqual(errors, []);
  await context.close();
}

async function offline() {
  const { context, page, errors } = await freshPage(PHONE, PHONE_UA);
  await page.goto(origin + '/', { waitUntil: 'load' });
  const link = await page.$eval('a[href="/queen/"]', (a) => a.innerText);
  assert.match(link, /Queen Checkmate/);
  await page.goto(origin + '/queen/', { waitUntil: 'load' });
  const deadline = Date.now() + 20000;
  let cached = false;
  while (Date.now() < deadline && !cached) {
    cached = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg || !reg.active) return false;
      const cache = await caches.open('chess-v31');
      const keys = (await cache.keys()).map((k) => new URL(k.url).pathname);
      return ['/queen/', '/queen/queen.js', '/assets/chess/queen/rules.js', '/assets/chess/queen/search.js', '/assets/chess/queen/worker.js', '/assets/chess/queen/bot-client.js', '/assets/chess/queen/queen.css'].every((p) => keys.includes(p));
    });
    if (!cached) await new Promise((r) => setTimeout(r, 250));
  }
  assert.equal(cached, true, 'chess-v31 did not precache the Queen Checkmate files');
  ok('service worker chess-v31 precaches the Queen Checkmate page, rules, and bot');
  await page.reload({ waitUntil: 'load' });
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#board [data-square="e2"]');
  await page.click('#mode-bot');
  await page.click('#play-black');
  await page.click('#level-choices button[data-value="1"]');
  await page.click('#start-game');
  await page.waitForFunction(() => document.querySelectorAll('#moves li').length === 1, { timeout: 15000 });
  const orient = await page.$eval('#board [data-square]', (el) => el.dataset.square);
  assert.equal(orient, 'h1', 'the board turns to Black');
  ok('offline: page reloads and the bot opens as White in a worker');
  assert.deepEqual(errors, []);
  await context.close();
}

try {
  await run('phone', PHONE, PHONE_UA);
  await run('desktop', DESKTOP);
  await offline();
  console.log(passed + ' queen checkmate browser checks passed');
} finally {
  await browser.close();
  server.close();
}
