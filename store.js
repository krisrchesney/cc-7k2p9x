// Players. Everything a player does (games, puzzle results, tracks, level and streak, settings, resume point) is kept
// under that player's name, so several people can share a device and each keeps their own progress.
//
// It works by redirecting the app's own localStorage keys: with a player chosen, "chesscoach.tracks" is read and written
// as "chesscoach.u.<name>.tracks". Look and feel (theme, light/dark, sound) stays the same for the whole device.
// This module has no imports and must run before anything else touches localStorage.
const PER = ['settings', 'finish', 'games', 'drills', 'midgame', 'prefs', 'resume', 'puzzles', 'quest', 'tracks', 'train', 'traps', 'strategy'];
const P = 'chesscoach.';
const NS = 'chesscoach.u.';
const PROFILES = 'chesscoach.profiles'; // JSON list of display names
const ACTIVE = 'chesscoach.activeProfile'; // the slug of the current player

const proto = Storage.prototype;
const rawGet = proto.getItem, rawSet = proto.setItem, rawRemove = proto.removeItem;
const ls = () => { try { return window.localStorage; } catch { return null; } };
const read = (k) => { try { return rawGet.call(ls(), k); } catch { return null; } };
const write = (k, v) => { try { rawSet.call(ls(), k, v); } catch { /* blocked or full */ } };

export const slugOf = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 30);
export const cleanName = (name) => String(name || '').trim().replace(/\s+/g, ' ').slice(0, 30);

export function listPlayers() {
  try { const a = JSON.parse(read(PROFILES) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x) : []; } catch { return []; }
}
let active = null;
{
  const s = read(ACTIVE);
  if (s && listPlayers().some((n) => slugOf(n) === s)) active = s;
}
export const activeSlug = () => active;
export const activeName = () => (active ? listPlayers().find((n) => slugOf(n) === active) || '' : '');

function mapKey(key) {
  if (typeof key !== 'string' || !key.startsWith(P)) return key;
  const base = key.slice(P.length);
  return PER.includes(base) ? (active ? `${NS}${active}.${base}` : null) : key;
}
proto.getItem = function (k) { const m = mapKey(k); return m === null ? null : rawGet.call(this, m); };
proto.removeItem = function (k) { const m = mapKey(k); if (m !== null) rawRemove.call(this, m); };
proto.setItem = function (k, v) {
  const m = mapKey(k);
  if (m === null) return;
  if (k === P + 'settings') { // the player's name is always the chosen player, whatever a backup file says
    try { const o = JSON.parse(v) || {}; o.name = activeName(); v = JSON.stringify(o); } catch { /* leave it */ }
  }
  rawSet.call(this, m, v);
};

// Choose (or create) a player. The first player created takes over any progress saved before players existed.
export function choosePlayer(name) {
  const display = cleanName(name);
  if (!display) return false;
  const slug = slugOf(display);
  const all = listPlayers();
  const existing = all.find((n) => slugOf(n) === slug);
  if (!existing) {
    if (!all.length && !read('chesscoach.legacyAdopted')) {
      for (const base of PER) { const v = read(P + base); if (v !== null) write(`${NS}${slug}.${base}`, v); }
      write('chesscoach.legacyAdopted', '1');
    }
    write(PROFILES, JSON.stringify([...all, display]));
  }
  write(ACTIVE, slug);
  active = slug;
  // keep the settings name in step (also fills in a name for a brand-new player)
  try { const o = JSON.parse(rawGet.call(ls(), `${NS}${slug}.settings`) || '{}') || {}; o.name = existing || display; write(`${NS}${slug}.settings`, JSON.stringify(o)); } catch { /* ignore */ }
  return true;
}

export function leavePlayer() { try { rawRemove.call(ls(), ACTIVE); } catch { /* ignore */ } active = null; }

// A name that could be offered to the first player: the one saved before players existed.
export function legacyName() {
  try { return cleanName((JSON.parse(read(P + 'settings') || '{}') || {}).name); } catch { return ''; }
}
