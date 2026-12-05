// Human opening choices: for each rating band, how often real players picked each move in the first 10 plies
// (counts from a sample of Lichess games; no player names or game ids). A bot at that level picks its opening moves
// in the same proportions, then hands over to the engine logic once the position is out of the table.
import { Chess } from './vendor/chess.js';

const cache = new Map(); // band -> Promise<table | null>

export function loadBook(band) {
  if (band === undefined || band === null) return Promise.resolve(null);
  if (!cache.has(band)) {
    cache.set(band, fetch(`data/openings-human/b${band}.json`).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.pos) || null).catch(() => null));
  }
  return cache.get(band);
}

// Key = board placement, side to move, castling rights (as in the table builder).
export const bookKey = (fen) => fen.split(' ').slice(0, 3).join(' ');

// Returns a legal UCI move, chosen in proportion to how often real players chose it, or null if the position
// is not in the table.
export function pickBookMove(fen, table, rnd = Math.random) {
  if (!table) return null;
  const e = table[bookKey(fen)];
  if (!e) return null;
  const moves = Object.entries(e[1]);
  const total = moves.reduce((a, [, c]) => a + c, 0);
  let r = rnd() * total;
  let chosen = moves[0][0];
  for (const [m, c] of moves) { r -= c; if (r <= 0) { chosen = m; break; } }
  try {
    new Chess(fen).move({ from: chosen.slice(0, 2), to: chosen.slice(2, 4), promotion: chosen[4] });
    return chosen;
  } catch { return null; } // e.g. an en passant capture the key cannot see
}
