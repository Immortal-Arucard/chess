// A small, original list of well-known opening lines (normal chess only),
// written out by hand as move sequences. A move is "Book" when the game's
// moves up to and including it follow one of these lines from the start.
export const OPENING_LINES = [
  ['Italian Game', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'],
  ['Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O'],
  ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  ['Ruy Lopez, Berlin', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5'],
  ['Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7'],
  ['Petrov Defense', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3'],
  ['Vienna Game', 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4'],
  ['King\u2019s Gambit', 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5'],
  ['Philidor Defense', 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7'],
  ['Sicilian, Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6'],
  ['Sicilian, Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6'],
  ['Sicilian, Open', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6'],
  ['Sicilian, Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be2 a6'],
  ['Sicilian, Alapin', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6'],
  ['French Defense', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7'],
  ['French, Winawer', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7'],
  ['French, Advance', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6'],
  ['Caro-Kann Defense', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7'],
  ['Caro-Kann, Advance', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5'],
  ['Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O'],
  ['Scandinavian Defense', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6'],
  ['Alekhine Defense', 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6'],
  ['Queen\u2019s Gambit Declined', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6'],
  ['Queen\u2019s Gambit Accepted', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6'],
  ['Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4'],
  ['Semi-Slav', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5'],
  ['King\u2019s Indian Defense', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6'],
  ['Gr\u00fcnfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  ['Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5'],
  ['Queen\u2019s Indian Defense', 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7'],
  ['Catalan', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4'],
  ['Dutch Defense', 'd4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6'],
  ['Benoni Defense', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6'],
  ['London System', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O'],
  ['London vs King\u2019s Indian', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3'],
  ['English Opening', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'],
  ['English, Symmetrical', 'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 Nf6 O-O O-O'],
  ['R\u00e9ti Opening', 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O'],
  ['King\u2019s Indian Attack', 'Nf3 Nf6 g3 g6 Bg2 Bg7 O-O O-O d3 d6 e4 e5'],
  ['Bird Opening', 'f4 d5 Nf3 Nf6 e3 g6 b3 Bg7 Bb2 O-O']
];

function plain(san) { return String(san || '').replace(/[+#!?]+$/g, ''); }
const LINES = OPENING_LINES.map(([name, moves]) => ({ name, moves: moves.split(' ').map(plain) }));

// sans: the game's moves from the standard start. Returns, for each ply, the
// opening name if the game is still in a known line there, else ''.
export function bookPlies(sans) {
  const out = [];
  let alive = LINES.slice();
  for (let i = 0; i < sans.length; i += 1) {
    const move = plain(sans[i]);
    alive = alive.filter((line) => line.moves[i] === move);
    out.push(alive.length ? alive[0].name : '');
    if (!alive.length) {
      for (let j = i + 1; j < sans.length; j += 1) out.push('');
      break;
    }
  }
  return out;
}
