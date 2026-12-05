// Bot levels play each other (several games at once) and a rating scale is fitted, with one level held fixed.
// Same method as tools/calibrate.html, but in parallel lanes. Dev tool, run from a page served on localhost.
//   const { roundRobin } = await import('/tools/roundrobin.js');
//   const out = await roundRobin(levels, { games: 12, anchor: 'club', anchorRating: 1470 });
import { Chess } from '../vendor/chess.js';
import { Engine } from '../engine.js';

const ENGINE_URL = '/vendor/stockfish-19-lite-single.js';
const OPENINGS = ['e2e4 e7e5 g1f3 b8c6', 'd2d4 d7d5 c2c4 e7e6', 'e2e4 c7c5 g1f3 d7d6', 'd2d4 g8f6 c2c4 g7g6',
  'e2e4 e7e6 d2d4 d7d5', 'g1f3 d7d5 g2g3 g8f6', 'c2c4 e7e5 b1c3 g8f6', 'e2e4 c7c6 d2d4 d7d5'];
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const material = (g) => { let s = 0; for (const row of g.board()) for (const p of row) if (p && p.type !== 'k') s += (p.color === 'w' ? 1 : -1) * VAL[p.type]; return s; };

async function play(eW, eB, white, black, line) {
  const g = new Chess();
  for (const u of line.split(' ')) g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  let lead = 0, plies = 0;
  while (!g.isGameOver() && plies < 220) {
    const lvl = g.turn() === 'w' ? white : black;
    const mv = await (g.turn() === 'w' ? eW : eB).bot(g.fen(), lvl);
    if (!mv) break;
    g.move({ from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] });
    plies++;
    const m = material(g);
    if (Math.abs(m) >= 9 && (lead === 0 || Math.sign(m) === Math.sign(lead))) lead += Math.sign(m);
    else lead = Math.abs(m) >= 9 ? Math.sign(m) : 0;
    if (Math.abs(lead) >= 8) break; // clearly decided: a queen up for 8 plies in a row
  }
  if (g.isCheckmate()) return g.turn() === 'w' ? 0 : 1;
  if (g.isGameOver()) return 0.5;
  const m = material(g);
  return m >= 5 ? 1 : m <= -5 ? 0 : 0.5;
}

export function fit(levels, games, anchor, anchorRating) {
  const r = Object.fromEntries(levels.map((l) => [l.id, anchorRating]));
  for (let it = 0; it < 4000; it++) {
    for (const l of levels) {
      if (l.id === anchor) continue;
      let exp = 0, act = 0;
      for (const g of games) {
        if (g.a !== l.id && g.b !== l.id) continue;
        const me = g.a === l.id, opp = me ? g.b : g.a;
        exp += 1 / (1 + Math.pow(10, (r[opp] - r[l.id]) / 400));
        act += me ? g.score : 1 - g.score;
      }
      if (exp > 0) r[l.id] += (act - exp) * 12;
    }
  }
  return r;
}

// Each level plays the next two levels up. `levels` must be in order, weakest first.
export async function roundRobin(levels, { games = 12, parallel = 7, anchor = 'club', anchorRating = 1470, reach = 2, onProgress } = {}) {
  const tasks = [];
  for (let i = 0; i < levels.length; i++) {
    for (let j = i + 1; j <= Math.min(i + reach, levels.length - 1); j++) {
      for (let n = 0; n < games; n++) tasks.push({ a: levels[i], b: levels[j], n });
    }
  }
  const results = [];
  let next = 0;
  const lane = async () => {
    const eW = new Engine(ENGINE_URL), eB = new Engine(ENGINE_URL);
    try {
      while (next < tasks.length) {
        const t = tasks[next++];
        const aWhite = t.n % 2 === 0;
        const res = await play(eW, eB, aWhite ? t.a : t.b, aWhite ? t.b : t.a, OPENINGS[(t.n >> 1) % OPENINGS.length]);
        results.push({ a: t.a.id, b: t.b.id, score: aWhite ? res : 1 - res });
        if (onProgress) onProgress(results.length, tasks.length);
      }
    } finally { eW.worker.terminate(); eB.worker.terminate(); }
  };
  await Promise.all(Array.from({ length: parallel }, lane));
  const pairs = {};
  for (const g of results) { const k = g.a + ' v ' + g.b; pairs[k] = pairs[k] || { score: 0, n: 0 }; pairs[k].score += g.score; pairs[k].n++; }
  return { results, pairs, fit: fit(levels, results, anchor, anchorRating) };
}
