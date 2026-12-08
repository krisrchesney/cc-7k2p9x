// Opening names and book moves from the Lichess chess-openings dataset (CC0):
// https://github.com/lichess-org/chess-openings  (data/a.txt ... e.txt (originally a.tsv ... e.tsv), columns: eco, name, pgn)
import { Chess } from './vendor/chess.js';

// Position key: piece placement + side to move + castling rights (ignores move counters and en passant).
export const keyOf = (fen) => fen.split(' ').slice(0, 3).join(' ');

let DB = null;

let loading = null;
// Building the opening index replays thousands of lines, so it runs in slices that let the page respond in between,
// and only once however many places ask for it.
export function loadOpenings() {
  if (DB) return Promise.resolve(DB);
  if (!loading) loading = buildOpenings();
  return loading;
}

async function buildOpenings() {
  const list = [];
  for (const l of ['a', 'b', 'c', 'd', 'e']) {
    const text = await (await fetch(`data/${l}.txt`)).text();
    for (const row of text.split('\n').slice(1)) {
      const [eco, name, pgn] = row.split('\t');
      if (!eco || !name || !pgn) continue;
      const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/).filter(Boolean);
      list.push({ eco, name: name.trim(), sans });
    }
  }

  const byPosition = new Map(); // key -> opening that ENDS at this position
  const next = new Map();       // key -> Map(san -> Set(opening names that continue with it))
  const ok = [];
  let n = 0;
  for (const o of list) {
    if (++n % 25 === 0) await new Promise((r) => setTimeout(r, 0)); // let clicks and typing through
    const g = new Chess();
    try {
      for (let i = 0; i < o.sans.length; i++) {
        const k = keyOf(g.fen());
        let m = next.get(k);
        if (!m) next.set(k, (m = new Map()));
        const san = o.sans[i];
        // name -> shortest line length that uses this move, so displays can list the basic openings first
        const s = m.get(san) || new Map();
        if (!s.has(o.name) || s.get(o.name) > o.sans.length) s.set(o.name, o.sans.length);
        m.set(san, s);
        g.move(san);
      }
    } catch { continue; } // skip any line chess.js can't replay
    const k = keyOf(g.fen());
    if (!byPosition.has(k)) byPosition.set(k, o);
    ok.push(o);
  }
  DB = { list: ok, byPosition, next };
  return DB;
}

// Opening that ends exactly at this position, or null.
export function lookup(fen) {
  return DB ? DB.byPosition.get(keyOf(fen)) || null : null;
}

// Book moves from this position: [{ san, count, names:[...] }], most popular first.
export function bookMoves(fen) {
  if (!DB) return [];
  const m = DB.next.get(keyOf(fen));
  if (!m) return [];
  return [...m.entries()]
    .map(([san, names]) => ({ san, count: names.size, names: [...names.entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0]) }))
    .sort((a, b) => b.count - a.count);
}

// Shortest-named example for display, e.g. the base opening name before the colon.
export function baseNames(names, max = 3) {
  const seen = [];
  for (const n of names) {
    const b = n.split(':')[0];
    if (!seen.includes(b)) seen.push(b);
    if (seen.length >= max) break;
  }
  return seen;
}

export function searchOpenings(text, limit = 80) {
  if (!DB) return [];
  const q = text.trim().toLowerCase();
  const out = [];
  for (const o of DB.list) {
    if (o.sans.length < 3) continue; // a 1-2 move "opening" is too short to drill
    if (!q || o.name.toLowerCase().includes(q) || o.eco.toLowerCase() === q) out.push(o);
    if (out.length >= limit) break;
  }
  return out;
}


// The named openings a game passed through, by side. fens[i] is the position after i moves; moves[i-1] led to it.
// Returns { w: [{ ply, san, name, eco }], b: [...] } with one entry each time the name changes.
export function openingPath(fens, moves) {
  const out = { w: [], b: [] };
  let last = null;
  for (let i = 1; i < fens.length; i++) {
    const o = lookup(fens[i]);
    if (!o || (last && o.name === last)) continue;
    last = o.name;
    const m = moves[i - 1];
    if (!m) continue;
    out[m.color].push({ ply: i, san: m.san, name: o.name, eco: o.eco });
  }
  return out;
}
