// Fast tuning of the human-like bots. The slow part (scoring moves with Stockfish) is done once per position and
// kept; after that any setting of the bot (T, maxLoss, care, grab, depth) can be tried thousands of times in
// seconds by re-running the move choice (chooseHuman) on the saved candidate lines.
// Dev tool, run from a page served on localhost.
import { Engine, chooseHuman } from '../engine.js';
import { Chess } from '../vendor/chess.js';
import { emptyStats, summarize } from './measure.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ENGINE_URL = '/vendor/stockfish-19-lite-single.js';
const DEPTHS = [1, 2, 3];

function bestCaptureNet(g) {
  let best = 0;
  const mover = g.turn();
  for (const m of g.moves({ verbose: true })) {
    if (!m.captured) continue;
    const defended = g.attackers(m.to, mover === 'w' ? 'b' : 'w').length > 0;
    const net = VAL[m.captured] - (defended ? VAL[m.piece] : 0);
    if (net > best) best = net;
  }
  return best;
}
const toPawns = (r) => {
  if (r.terminal === 'mate') return r.whiteMated ? -10 : 10;
  if (r.terminal === 'draw') return 0;
  if (r.mate !== null) return r.mate > 0 ? 10 : -10;
  return Math.max(-10, Math.min(10, r.cp / 100));
};

async function onePosition(botEng, anEng, item, evalDepth) {
  const fen = typeof item === 'string' ? item : item.fen;
  const g = new Chess(fen);
  if (g.isGameOver()) return null;
  const sign = g.turn() === 'w' ? 1 : -1;
  const before = sign * toPawns(await anEng.analyse(fen, evalDepth + 1));
  const lines = {};
  const cand = {};
  if (item.move) cand[item.move] = null; // the move the human actually played
  for (const d of DEPTHS) {
    lines[d] = await botEng.analyseMulti(fen, d, 8);
    for (const l of lines[d]) cand[l.best] = null;
  }
  const chanceBoard = new Chess(fen);
  const chance = chanceBoard.isCheck() ? 0 : bestCaptureNet(chanceBoard);
  for (const uci of Object.keys(cand)) {
    const c = new Chess(fen);
    let mv;
    try { mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { delete cand[uci]; continue; }
    let after;
    if (c.isCheckmate()) after = 10 * sign; // the mover mates
    else if (c.isGameOver()) after = 0;
    else after = toPawns(await anEng.analyse(c.fen(), evalDepth));
    cand[uci] = { loss: Math.max(0, before - sign * after), capture: !!mv.captured, hang: !c.isGameOver() && bestCaptureNet(c) >= 3 };
  }
  return { fen, before, chance, lines, cand, human: item.move || null, band: item.band };
}

// positions ({fen, move, band} or plain FEN strings) -> data. Runs `parallel` lanes, each with its own pair of engines.
export async function buildData(items, { parallel = 5, evalDepth = 10, onProgress } = {}) {
  const data = [];
  let next = 0;
  const lane = async () => {
    const botEng = new Engine(ENGINE_URL), anEng = new Engine(ENGINE_URL);
    try {
      while (next < items.length) {
        const f = items[next++];
        try { const r = await onePosition(botEng, anEng, f, evalDepth); if (r) data.push(r); } catch { /* skip */ }
        if (onProgress && data.length % 50 === 0) onProgress(data.length, items.length);
      }
    } finally { botEng.worker.terminate(); anEng.worker.terminate(); }
  };
  await Promise.all(Array.from({ length: parallel }, lane));
  return data;
}

// Try a bot setting on the saved positions. Returns the same numbers as measure.summarize().
export function simulate(data, h, reps = 20, rnd = Math.random) {
  const s = emptyStats();
  for (const p of data) {
    const lines = (p.lines[h.depth] || p.lines[DEPTHS[DEPTHS.length - 1]]).slice(0, h.n || 8);
    for (let k = 0; k < reps; k++) {
      p.memo = p.memo || new Map();
      const uci = chooseHuman(p.fen, lines, h, rnd, p.memo);
      const c = uci && p.cand[uci];
      if (!c) continue;
      s.moves++; s.loss_sum += c.loss;
      if (c.loss > 0.7) s.w07++; if (c.loss > 1.3) s.w13++; if (c.loss > 2.5) s.w25++;
      if (p.chance >= 1) { s.grab_chances++; if (c.capture) s.grab_taken++; if (p.chance >= 3) { s.big_chances++; if (c.capture) s.big_taken++; } }
      s.hang_moves++; if (c.hang) s.hang_new++;
    }
  }
  return summarize(s);
}

// Keep the slow part between page loads (IndexedDB on the localhost origin).
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('tunedata', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export async function saveData(data, key = 'positions') {
  const db = await idb();
  return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(JSON.stringify(data), key); t.oncomplete = res; t.onerror = () => rej(t.error); });
}
export async function loadData(key = 'positions') {
  const db = await idb();
  return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(key); q.onsuccess = () => res(q.result ? JSON.parse(q.result) : null); q.onerror = () => rej(q.error); });
}

// What the humans in the saved positions did (the move they played), in the same numbers.
export function humanStats(data) {
  const s = emptyStats();
  for (const p of data) {
    const c = p.human && p.cand[p.human];
    if (!c) continue;
    s.moves++; s.loss_sum += c.loss;
    if (c.loss > 0.7) s.w07++; if (c.loss > 1.3) s.w13++; if (c.loss > 2.5) s.w25++;
    if (p.chance >= 1) { s.grab_chances++; if (c.capture) s.grab_taken++; if (p.chance >= 3) { s.big_chances++; if (c.capture) s.big_taken++; } }
    s.hang_moves++; if (c.hang) s.hang_new++;
  }
  return summarize(s);
}

// ---- search for bot settings that play like a rating band ----
// Real numbers per Lichess rating band, from the 322,000-game sample (tools/lichess_sample.py).
export const TARGETS = {
  0: { avgLoss: 1.14, worse13: 22.6, worse25: 13.4, grabBig: 76.9 },
  1: { avgLoss: 1.01, worse13: 21.1, worse25: 11.9, grabBig: 81.2 },
  2: { avgLoss: 0.93, worse13: 19.5, worse25: 10.7, grabBig: 84.8 },
  3: { avgLoss: 0.84, worse13: 18.0, worse25: 9.5, grabBig: 86.5 },
  4: { avgLoss: 0.77, worse13: 16.6, worse25: 8.5, grabBig: 88.2 },
  5: { avgLoss: 0.71, worse13: 15.2, worse25: 7.7, grabBig: 89.2 },
};
const TOL = { avgLoss: 0.05, worse13: 1.5, worse25: 1.0, grabBig: 4 };
export const distance = (r, t) => Object.keys(TOL).reduce((a, k) => a + ((r[k] - t[k]) / TOL[k]) ** 2, 0);

export async function tune(data, band, { iters = 160, refine = 80, reps = 4, fixed = {}, hangCap = null } = {}) {
  const D = data.filter((p) => p.band === band), t = TARGETS[band];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const evalH = (h) => { const r = simulate(D, h, reps); return { h, r, sc: distance(r, t) + (hangCap !== null ? (Math.max(0, r.hang - hangCap) / 0.7) ** 2 : 0) }; };
  const mk = () => ({ depth: pick([1, 2, 3]), n: pick(band <= 2 ? [8, 12, 16, 20] : [8]), T: Math.round(rnd(60, 600)), maxLoss: Math.round(rnd(150, 600)), slip: +rnd(0, 0.35).toFixed(3), slipLoss: Math.round(rnd(600, 2500)), care: +rnd(0.5, 1).toFixed(2), grab: pick([0.85, 0.9, 0.95]), ...fixed });
  let best = null;
  for (let i = 0; i < iters; i++) { const e = evalH(mk()); if (!best || e.sc < best.sc) best = e; if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0)); }
  for (let i = 0; i < refine; i++) {
    const b = best.h;
    const h = { ...b, T: Math.max(40, Math.round(b.T * rnd(0.8, 1.25))), maxLoss: Math.max(120, Math.round(b.maxLoss * rnd(0.85, 1.18))), slip: Math.min(0.6, Math.max(0, +(b.slip + rnd(-0.04, 0.04)).toFixed(3))), slipLoss: Math.max(400, Math.round(b.slipLoss * rnd(0.8, 1.25))), care: Math.min(1, Math.max(0.3, +(b.care + rnd(-0.08, 0.08)).toFixed(2))) };
    const e = evalH(h); if (e.sc < best.sc) best = e;
    if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  const final = simulate(D, best.h, 12);
  return { band, h: best.h, r: final, dist: +distance(final, t).toFixed(2), target: t, positions: D.length };
}

// Add wider candidate lists (n moves) for some bands, so weak bots can make the bigger mistakes real beginners make.
export async function extendData(data, bands, { n = 20, parallel = 7, evalDepth = 10, depths = [1, 2] } = {}) {
  const todo = data.filter((p) => bands.includes(p.band));
  let next = 0;
  const lane = async () => {
    const botEng = new Engine(ENGINE_URL), anEng = new Engine(ENGINE_URL);
    try {
      while (next < todo.length) {
        const p = todo[next++];
        try {
          const sign = new Chess(p.fen).turn() === 'w' ? 1 : -1;
          for (const d of depths) {
            p.lines[d] = await botEng.analyseMulti(p.fen, d, n);
            for (const l of p.lines[d]) {
              if (p.cand[l.best]) continue;
              const c = new Chess(p.fen);
              let mv;
              try { mv = c.move({ from: l.best.slice(0, 2), to: l.best.slice(2, 4), promotion: l.best[4] }); } catch { continue; }
              let after;
              if (c.isCheckmate()) after = 10 * sign; else if (c.isGameOver()) after = 0; else after = toPawns(await anEng.analyse(c.fen(), evalDepth));
              p.cand[l.best] = { loss: Math.max(0, p.before - sign * after), capture: !!mv.captured, hang: !c.isGameOver() && bestCaptureNet(c) >= 3 };
            }
          }
        } catch { /* skip */ }
      }
    } finally { botEng.worker.terminate(); anEng.worker.terminate(); }
  };
  await Promise.all(Array.from({ length: parallel }, lane));
  return todo.length;
}
