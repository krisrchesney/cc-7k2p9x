// A private record of how you practice in the Traps, Finish, Midgame and puzzle trainers: one small record per
// attempt (what you tried, what went wrong, how long it took). It is kept only in this browser, can be downloaded
// from the Review tab, and is included in the profile backup. Nothing is sent anywhere.
import { saveJson, stamp } from './gamelog.js';
import { award } from './quest.js';

const KEY = 'chesscoach.train';
const CAP = 3000;
const current = {}; // module -> the attempt in progress

const read = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-CAP))); } catch { /* storage full or blocked */ } };

export const trainAttempts = () => read();

const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Begin an attempt. Any unfinished attempt in the same module is closed first as 'left'.
export function startAttempt(module, item, info = {}) {
  const prev = current[module];
  if (prev) endAttempt(prev, 'left');
  const a = { id: newId(), module, item, ...info, startedAt: new Date().toISOString(), t0: Date.now(), tries: 0, hints: 0, moves: 0, wrong: [], ended: false };
  current[module] = a;
  return a;
}

// Finish an attempt with a result word. Attempts the player never touched are not kept.
export function endAttempt(a, result, extra = {}) {
  if (!a || a.ended) return;
  a.ended = true;
  if (current[a.module] === a) current[a.module] = null;
  if (result === 'left' && !a.tries && !a.hints && !a.moves && !a.wrong.length) return;
  const { t0, ended, ...rec } = a;
  rec.durationSec = Math.round((Date.now() - t0) / 1000);
  rec.result = result;
  Object.assign(rec, extra);
  if (rec.wrong.length > 12) rec.wrong = rec.wrong.slice(0, 12);
  write([...read(), rec]);
  try { award(rec); } catch { /* the game layer is optional */ }
}

// If the page is closed mid-attempt, keep what was done so far.
if (typeof window !== 'undefined') {
  const flush = () => { for (const a of Object.values(current)) if (a) endAttempt(a, 'left'); };
  window.addEventListener('pagehide', flush);
}

// Merge records from a backup file (same id means the same record). Returns how many were new.
export function importTrain(list) {
  if (!Array.isArray(list)) return 0;
  const have = new Map(read().map((r) => [r.id, r]));
  let added = 0;
  for (const r of list) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || r.id.length > 40 || typeof r.module !== 'string' || typeof r.item !== 'string' || have.has(r.id)) continue;
    have.set(r.id, JSON.parse(JSON.stringify(r)));
    added++;
  }
  write([...have.values()].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))));
  return added;
}

export const downloadTrainLog = () => saveJson(`chess-coach-practice-${stamp()}.json`, { app: 'chess-coach', kind: 'practice', exportedAt: new Date().toISOString(), attempts: read() });
