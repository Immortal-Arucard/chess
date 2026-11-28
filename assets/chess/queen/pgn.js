// Reads a Queen Checkmate game from PGN text or a bare move list (SAN like
// "e4 e5 Nf3" or UCI like "e2e4 e7e5"). Every move is checked with the
// Queen Checkmate rules, so an illegal move stops the import with a clear note.
import { QueenGame, START_FEN, parseFen, toFen } from './rules.js';

function clean(token) {
  return token.replace(/[+#!?]+$/g, '').replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O');
}

export function readHeaders(text) {
  const headers = {};
  String(text || '').replace(/\[(\w+)\s+"([^"]*)"\]/g, (all, key, value) => { headers[key] = value; return ''; });
  return headers;
}

export function moveTokens(text) {
  let body = String(text || '').replace(/\r\n/g, '\n');
  body = body.replace(/\[[^\]]*\]/g, ' ');
  body = body.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let depth = 0; let out = '';
  for (const ch of body) {
    if (ch === '(') { depth += 1; continue; }
    if (ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (!depth) out += ch;
  }
  return out
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
}

export function readQueenGame(text) {
  const headers = readHeaders(text);
  let startFen = START_FEN;
  if (headers.FEN) {
    try { startFen = toFen(parseFen(headers.FEN)); } catch (err) { return { ok: false, error: 'The FEN tag could not be read.' }; }
  }
  const game = new QueenGame(startFen);
  const tokens = moveTokens(text);
  if (!tokens.length) return { ok: false, error: 'No moves were found. Paste a PGN or a move list such as "e4 e5 Nf3".' };
  for (let i = 0; i < tokens.length; i += 1) {
    const raw = tokens[i];
    const token = clean(raw);
    let played = null;
    if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(token)) played = game.move(token);
    else {
      const options = game.moves({ verbose: true });
      const want = token;
      let match = options.find((m) => clean(m.san) === want);
      if (!match) match = options.find((m) => clean(m.san).replace('x', '') === want.replace('x', ''));
      if (!match && /=?[QRBN]$/.test(want) === false && /^[a-h]x?[a-h]?[18]$/.test(want)) {
        match = options.find((m) => m.promotion === 'q' && clean(m.san).replace(/=Q$/, '') === want);
      }
      if (match) played = game.move(match.uci);
    }
    if (!played) {
      const number = Math.floor(i / 2) + 1;
      return { ok: false, error: 'Move ' + number + (i % 2 ? '...' : '.') + ' ' + raw + ' is not legal in Queen Checkmate.', partial: game };
    }
    if (game.outcome().over && i < tokens.length - 1) break;
  }
  return {
    ok: true,
    startFen,
    ucis: game.ucis(),
    sans: game.sans(),
    headers: {
      white: headers.White && headers.White !== '?' ? headers.White : 'White',
      black: headers.Black && headers.Black !== '?' ? headers.Black : 'Black',
      result: headers.Result || '*',
      variant: headers.Variant || ''
    }
  };
}
