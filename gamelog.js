// Saves one record per game to the Artifact database (collection "games"), so games can be reviewed later.
// Works only inside the published Artifact (the `db` capability); elsewhere it quietly does nothing.
//
// Record shape (one document per game, "games/<id>"):
//   player, color, botLevel, startedAt, endedAt, result, durationSec,
//   summary { yourMoves, hints, takebacks, explains, avgThinkSec, labels:{best,good,inaccuracy,mistake,blunder} }
//   events  [ { t: ms since start, type: 'move'|'hint'|'takeback'|'explain'|'end', ... } ]   <- every choice, in order
let dbPromise = null;
function getDb() {
  if (!dbPromise) dbPromise = (window.claude && window.claude.use ? window.claude.use('db') : Promise.resolve(null)).catch(() => null);
  return dbPromise;
}

const LOCAL_KEY = 'chesscoach.games';
export const GAME_CAP = 100; // a game is about 25 KB, and browsers allow roughly 5 MB per site

// Games saved in this browser (used when the shared database is not available).
export function localGames() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch { return []; }
}

// ---------- opening drill attempts ----------
const DRILL_KEY = 'chesscoach.drills';
export function localDrills() {
  try { return JSON.parse(localStorage.getItem(DRILL_KEY) || '[]'); } catch { return []; }
}

// One record per drill attempt: { id, player, opening, eco, color, startedAt, endedAt, completed, perfect, slips, hints, durationSec }
export async function saveDrill(rec) {
  const body = JSON.parse(JSON.stringify(rec));
  const db = await getDb();
  if (db) {
    try { await db.doc('drills/' + body.id).set(body); return; } catch { /* fall back to this device */ }
  }
  try {
    const arr = localDrills();
    const i = arr.findIndex((d) => d.id === body.id);
    if (i >= 0) arr[i] = body; else arr.push(body);
    while (arr.length > 300) arr.shift();
    localStorage.setItem(DRILL_KEY, JSON.stringify(arr));
  } catch { /* storage may be blocked */ }
}

export async function loadAllDrills() {
  const byId = new Map();
  for (const d of localDrills()) if (d && d.id) byId.set(d.id, d);
  const db = await getDb();
  if (db) {
    try {
      const snap = await db.collection('drills').get();
      for (const d of snap.docs) { const x = d.data(); if (x && x.id) byId.set(x.id, x); }
    } catch { /* local only */ }
  }
  return [...byId.values()];
}

export const newDrillId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Every saved game this viewer can see: the shared database when available, plus games saved on this device.
export async function loadAllGames() {
  const byId = new Map();
  for (const g of localGames()) if (g && g.id) byId.set(g.id, g);
  const db = await getDb();
  let source = 'this device';
  if (db) {
    try {
      const snap = await db.collection('games').get();
      for (const d of snap.docs) { const x = d.data(); if (x && x.id) byId.set(x.id, x); }
      source = 'the shared game log';
    } catch { /* fall back to local games only */ }
  }
  return { games: [...byId.values()], source };
}

// Short local timestamp for file names, like 2026-12-03-1521.
export function stamp(date = new Date()) {
  const d = date, p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export async function saveJson(fname, records) {
  const text = JSON.stringify(records, null, 1);
  // Inside claude.ai, page-started downloads are blocked, so use its `downloads` capability when present.
  try {
    const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
    if (dl) { await dl.save({ filename: fname, data: text }); return; }
  } catch { /* fall through to the normal browser download */ }
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fname;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const downloadLocalGames = () => saveJson(`chess-coach-games-${stamp()}.json`, localGames());
// One game, named after when it was played.
export const downloadOneGame = (rec) => saveJson(`chess-coach-game-${stamp(new Date(rec.startedAt))}.json`, [rec]);
// Any chosen set of games, as one file (a single game gets the one-game name).
export const downloadGames = (recs) => (recs.length === 1 ? downloadOneGame(recs[0]) : saveJson(`chess-coach-games-${stamp()}.json`, recs));

// ---------- backup import ----------
// Records from a file are untrusted: keep only well-formed ones, as plain JSON.
const isGame = (g) => g && typeof g === 'object' && typeof g.id === 'string' && g.id.length <= 40
  && typeof g.startedAt === 'string' && Array.isArray(g.events);
const isDrill = (d) => d && typeof d === 'object' && typeof d.id === 'string' && d.id.length <= 40 && typeof d.startedAt === 'string';

function mergeInto(key, current, incoming, ok, cap, better) {
  const byId = new Map(current.map((x) => [x.id, x]));
  let added = 0, updated = 0, skipped = 0;
  for (const raw of incoming) {
    if (!ok(raw)) { skipped++; continue; }
    const rec = JSON.parse(JSON.stringify(raw));
    const have = byId.get(rec.id);
    if (!have) { byId.set(rec.id, rec); added++; } else if (better(rec, have)) { byId.set(rec.id, rec); updated++; }
  }
  const all = [...byId.values()].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  const dropped = Math.max(0, all.length - cap);
  localStorage.setItem(key, JSON.stringify(all.slice(dropped)));
  return { added, updated, skipped, dropped };
}

// Adds games from a backup; a game already here is replaced only if the file's copy has more moves in it.
export function importGames(list) {
  return mergeInto(LOCAL_KEY, localGames(), list, isGame, GAME_CAP, (n, o) => n.events.length > o.events.length);
}
export function importDrills(list) {
  return mergeInto(DRILL_KEY, localDrills(), list, isDrill, 300, () => false);
}

const newId = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export class GameLog {
  // `existing` continues a saved record (a resumed game) instead of starting a new one.
  constructor(meta, onStatus, existing) {
    this.t0 = Date.now();
    this.onStatus = onStatus || (() => {});
    this.rec = {
      id: newId(), app: 1,
      player: meta.player || '', color: meta.color, botLevel: meta.botLevel,
      startedAt: new Date(this.t0).toISOString(), endedAt: null, result: 'in progress', durationSec: 0,
      summary: {}, events: [],
    };
    this.timer = null;
    this.chain = Promise.resolve();
    this.off = false;
    if (existing) {
      this.rec = existing;
      this.rec.endedAt = null;
      this.rec.result = 'in progress';
      const last = existing.events[existing.events.length - 1];
      this.t0 = Date.now() - (last ? last.t : 0); // time away does not count as time played
    }
    this._schedule(true);
  }

  // type: 'move' | 'hint' | 'takeback' | 'explain' | 'end'
  event(type, data = {}) {
    this.rec.events.push({ t: Date.now() - this.t0, type, ...clean(data) });
    this._schedule(type === 'end');
  }

  end(result) {
    this.rec.result = result;
    this.rec.endedAt = new Date().toISOString();
    this.event('end', { result });
  }

  stats() {
    this._summarise();
    return { ...this.rec.summary, durationSec: this.rec.durationSec };
  }

  // A take-back after the game ended reopens it.
  reopen() { this.rec.result = 'in progress'; this.rec.endedAt = null; }

  _summarise() {
    const ev = this.rec.events;
    const mine = ev.filter((e) => e.type === 'move' && e.by === 'you');
    const labels = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
    let think = 0, thinkN = 0;
    for (const m of mine) {
      if (m.label && m.label in labels) labels[m.label]++;
      if (typeof m.thinkMs === 'number') { think += m.thinkMs; thinkN++; }
    }
    // What kinds of slips happened most (inaccuracies and worse), for the end-of-game lessons.
    const counts = {};
    for (const m of mine) if (m.issue && ['inaccuracy', 'mistake', 'blunder'].includes(m.label)) counts[m.issue] = (counts[m.issue] || 0) + 1;
    const issues = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([issue, count]) => ({ issue, count }));
    this.rec.durationSec = Math.round(((this.rec.endedAt ? Date.parse(this.rec.endedAt) : Date.now()) - this.t0) / 1000);
    this.rec.summary = {
      yourMoves: mine.length,
      issues,
      hints: ev.filter((e) => e.type === 'hint').length,
      takebacks: ev.filter((e) => e.type === 'takeback').length,
      explains: ev.filter((e) => e.type === 'explain').length,
      // Coach me questions. Only revealing the exact move counts as a hint; answering questions is thinking.
      coachAnswered: ev.filter((e) => e.type === 'coach' && !e.skipped).length,
      coachCorrect: ev.filter((e) => e.type === 'coach' && e.correct === true).length,
      coachSkipped: ev.filter((e) => e.type === 'coach' && e.skipped).length,
      nudgesShown: ev.filter((e) => e.type === 'nudge' && e.action === 'shown').length,
      nudgesAccepted: ev.filter((e) => e.type === 'nudge' && e.action === 'accepted').length,
      avgThinkSec: thinkN ? Math.round(think / thinkN / 100) / 10 : null,
      labels,
    };
  }

  _saveLocal(body) {
    try {
      const arr = localGames();
      const i = arr.findIndex((g) => g.id === body.id);
      if (i >= 0) arr[i] = body; else arr.push(body);
      while (arr.length > GAME_CAP) arr.shift(); // keep the newest games
      localStorage.setItem(LOCAL_KEY, JSON.stringify(arr));
      this.onStatus('Game saved on this device.');
    } catch {
      this.onStatus('Could not save the game on this device (browser storage may be blocked).');
    }
  }

  _schedule(now) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this._save(), now ? 0 : 700);
  }

  _save() {
    this._summarise();
    const body = JSON.parse(JSON.stringify(this.rec)); // snapshot now; plain JSON only
    this.chain = this.chain.then(async () => {
      if (this.off) return;
      const db = await getDb();
      if (!db) { this._saveLocal(body); return; } // outside the Claude Artifact: keep games on this device instead
      try {
        await db.doc('games/' + body.id).set(body);
        this.onStatus('Game log saved.');
      } catch (e) {
        this.onStatus('Game log could not be saved (' + ((e && e.code) || 'error') + ').');
      }
    });
  }
}

// Firestore-style stores reject undefined; drop it.
function clean(o) {
  const out = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v;
  return out;
}
