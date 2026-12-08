// The game layer: points (XP), levels, a daily streak, a daily goal and badges for practice in the Traps, Finish,
// Midgame and puzzle trainers. Everything is kept in this browser only and is part of the profile backup.
import { THEMES, getTheme, setTheme, onTheme } from './themes.js';
import { sfx, soundOn, setSound } from './fx.js';
const KEY = 'chesscoach.quest';
const GOAL = 5; // successful things to do per day
const TITLES = ['Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King'];
const listeners = new Set();
let combo = 0; // puzzles solved on the first try in a row (this visit)

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
const blank = () => ({ xp: 0, days: [], goalDay: '', goalN: 0, goalPaid: false, seen: {}, seenDay: '', solved: 0, first: 0, items: {}, badges: {}, tracks: {} });

function load() {
  try { const q = JSON.parse(localStorage.getItem(KEY) || 'null'); return q && typeof q === 'object' ? { ...blank(), ...q } : blank(); } catch { return blank(); }
}
function save(q) { try { localStorage.setItem(KEY, JSON.stringify(q)); } catch { /* optional */ } }

export const levelOf = (xp) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 30));
export const titleOf = (level) => TITLES[Math.min(level - 1, TITLES.length - 1)];
const floorXp = (level) => 30 * (level - 1) ** 2;

export function streakOf(q = load()) {
  const set = new Set(q.days);
  const d = new Date();
  if (!set.has(d.toLocaleDateString('en-CA'))) d.setDate(d.getDate() - 1); // today not done yet: the streak is still alive until tonight
  let n = 0;
  while (set.has(d.toLocaleDateString('en-CA'))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const BADGES = [
  { id: 'first', icon: '🌱', name: 'First step', how: 'Solve your first puzzle or drill', ok: (q) => q.solved >= 1 },
  { id: 'sharp', icon: '👀', name: 'Sharp eyes', how: 'Solve 10 puzzles on the first try', ok: (q) => q.first >= 10 },
  { id: 'pro', icon: '🧩', name: 'Puzzle pro', how: 'Solve 50 puzzles', ok: (q) => q.solved >= 50 },
  { id: 'drills', icon: '🎯', name: 'Drill sergeant', how: 'Finish 5 different drills', ok: (q) => Object.keys(q.items).length >= 5 },
  { id: 'fire', icon: '🔥', name: 'On fire', how: 'Practice 3 days in a row', ok: (q) => streakOf(q) >= 3 },
  { id: 'week', icon: '🏆', name: 'Week warrior', how: 'Practice 7 days in a row', ok: (q) => streakOf(q) >= 7 },
  { id: 'track1', icon: '🧗', name: 'Track clear', how: 'Finish a whole track', ok: (q) => Object.keys(q.tracks).length >= 1 },
  { id: 'track4', icon: '🗺️', name: 'Trailblazer', how: 'Finish 4 tracks', ok: (q) => Object.keys(q.tracks).length >= 4 },
  { id: 'lv3', icon: '♗', name: 'Bishop', how: 'Reach level 3', ok: (q) => levelOf(q.xp) >= 3 },
  { id: 'lv5', icon: '♕', name: 'Queen', how: 'Reach level 5', ok: (q) => levelOf(q.xp) >= 5 },
];

// What each result is worth.
function worth(rec) {
  switch (rec.result) {
    case 'solved': return rec.firstTry ? 15 : 8;
    case 'mate': case 'held': return 20;
    case 'caught': case 'avoided': case 'set': return 15;
    case 'watched': return 3;
    default: return 0;
  }
}

const CHEERS = ['Nice!', 'Well done!', 'Good eye!', 'Smooth!', 'That is it!'];

export function award(rec) {
  let xp = worth(rec);
  if (!xp) { if (String(rec.module).startsWith('puzzle:')) combo = 0; return; }
  const q = load();
  const day = today();
  if (q.seenDay !== day) { q.seenDay = day; q.seen = {}; }
  const key = rec.module + '|' + rec.item;
  const repeat = !!q.seen[key];
  q.seen[key] = 1;
  const before = levelOf(q.xp);
  const parts = [];
  if (repeat) xp = Math.min(xp, 2); // replaying the same thing today is worth little: try something new
  const isPuzzle = String(rec.module).startsWith('puzzle:');
  if (isPuzzle) {
    if (rec.firstTry) { combo++; if (combo >= 3 && !repeat) { xp += 5; parts.push(`🔥 ${combo} in a row +5`); } } else combo = 0;
  }
  if (rec.result !== 'watched') {
    q.solved++;
    if (rec.firstTry) q.first++;
    if (!isPuzzle) q.items[key] = 1;
    if (q.goalDay !== day) { q.goalDay = day; q.goalN = 0; q.goalPaid = false; }
    q.goalN++;
    if (q.goalN >= GOAL && !q.goalPaid) { q.goalPaid = true; xp += 20; parts.push('🎯 Daily goal done +20'); }
  }
  if (!q.days.includes(day)) q.days = [...q.days, day].slice(-400);
  q.xp += xp;
  const msgs = [`+${xp} XP`];
  if (rec.firstTry && !repeat) msgs.unshift('✨ First try!');
  else if (!repeat && rec.result !== 'watched') msgs.unshift(CHEERS[q.solved % CHEERS.length]);
  const after = levelOf(q.xp);
  const unlocked = BADGES.filter((b) => !q.badges[b.id] && b.ok(q));
  unlocked.forEach((b) => { q.badges[b.id] = day; });
  save(q);
  toast(msgs.concat(parts).join(' · '));
  sfx.win();
  if (after > before) setTimeout(() => toast(`⬆️ Level ${after}: ${titleOf(after)}!`, 'big'), 900);
  unlocked.forEach((b, i) => setTimeout(() => toast(`${b.icon} Badge: ${b.name}`, 'big'), 1700 + i * 900));
  listeners.forEach((f) => f());
}

// A whole track finished: a one-time bonus.
export function trackDone(id, title) {
  const q = load();
  if (q.tracks[id]) return;
  q.tracks[id] = today();
  const before = levelOf(q.xp);
  q.xp += 30;
  const day = today();
  const unlocked = BADGES.filter((b) => !q.badges[b.id] && b.ok(q));
  unlocked.forEach((b) => { q.badges[b.id] = day; });
  save(q);
  toast(`🏆 Track clear: ${title} +30 XP`, 'big');
  const after = levelOf(q.xp);
  if (after > before) setTimeout(() => toast(`⬆️ Level ${after}: ${titleOf(after)}!`, 'big'), 900);
  unlocked.forEach((b, i) => setTimeout(() => toast(`${b.icon} Badge: ${b.name}`, 'big'), 1700 + i * 900));
  listeners.forEach((f) => f());
}

// ---- toasts ----
function toast(text, kind = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = text;
  box.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}

// ---- the bar at the top of the Midgame and Finish tabs ----
export function mountQuest(host) {
  if (!host) return;
  const draw = () => {
    const q = load();
    const lv = levelOf(q.xp), lo = floorXp(lv), hi = floorXp(lv + 1);
    const pct = Math.round(((q.xp - lo) / (hi - lo)) * 100);
    const streak = streakOf(q);
    const day = today();
    const n = q.goalDay === day ? Math.min(q.goalN, GOAL) : 0;
    host.innerHTML = '';
    host.className = 'quest';
    const badge = document.createElement('div'); badge.className = 'q-level'; badge.innerHTML = `<span>${lv}</span>`; badge.title = `Level ${lv}`;
    const main = document.createElement('div'); main.className = 'q-main';
    const top = document.createElement('div'); top.className = 'q-top';
    top.textContent = `${titleOf(lv)} · ${q.xp - lo} / ${hi - lo} XP to level ${lv + 1}`;
    const bar = document.createElement('div'); bar.className = 'q-bar'; const fill = document.createElement('i'); fill.style.width = Math.max(4, pct) + '%'; bar.appendChild(fill);
    const chips = document.createElement('div'); chips.className = 'q-chips';
    const c1 = document.createElement('span'); c1.className = 'q-chip' + (streak ? ' hot' : ''); c1.textContent = `🔥 ${streak} day${streak === 1 ? '' : 's'}`; c1.title = 'Days in a row you practiced';
    const c2 = document.createElement('span'); c2.className = 'q-chip' + (n >= GOAL ? ' hot' : ''); c2.textContent = n >= GOAL ? '🎯 Goal done!' : `🎯 Today ${n}/${GOAL}`; c2.title = `Do ${GOAL} drills or puzzles today for a bonus`;
    const earned = BADGES.filter((b) => q.badges[b.id]).length;
    const c3 = document.createElement('button'); c3.type = 'button'; c3.className = 'q-chip q-btn'; c3.textContent = `🏅 ${earned}/${BADGES.length}`; c3.title = 'Badges';
    const pick = document.createElement('select'); pick.className = 'q-theme'; pick.setAttribute('aria-label', 'Look and feel');
    for (const t of THEMES) { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; if (t.id === getTheme()) o.selected = true; pick.appendChild(o); }
    pick.onchange = () => setTheme(pick.value);
    const snd = document.createElement('button'); snd.type = 'button'; snd.className = 'q-chip q-btn'; snd.textContent = soundOn() ? '🔊 Sound' : '🔇 Sound off'; snd.title = 'Turn game sounds on or off';
    snd.onclick = () => { setSound(!soundOn()); if (soundOn()) sfx.move(); draw(); };
    chips.append(c1, c2, c3, snd, pick);
    main.append(top, bar, chips);
    host.append(badge, main);
    const panel = document.createElement('div'); panel.className = 'q-badges'; panel.hidden = true;
    for (const b of BADGES) {
      const got = !!q.badges[b.id];
      const d = document.createElement('div'); d.className = 'q-b' + (got ? ' got' : '');
      const i = document.createElement('span'); i.textContent = got ? b.icon : '🔒';
      const t = document.createElement('div'); const nm = document.createElement('b'); nm.textContent = b.name; const how = document.createElement('small'); how.textContent = b.how;
      t.append(nm, how); d.append(i, t); panel.appendChild(d);
    }
    host.appendChild(panel);
    c3.onclick = () => { panel.hidden = !panel.hidden; };
  };
  listeners.add(draw);
  onTheme(draw);
  draw();
}

// A game-style card: icon, title, stars (0 = not done yet), one line, and a big button.
export function gameCard({ icon, title, blurb, stars = 0, note = '', button, onGo }) {
  const card = document.createElement('article');
  card.className = 'gcard' + (stars ? ' done' : '');
  const ic = document.createElement('div'); ic.className = 'g-icon'; ic.textContent = icon;
  const body = document.createElement('div'); body.className = 'g-body';
  const h = document.createElement('div'); h.className = 'g-title'; h.textContent = title;
  const st = document.createElement('div'); st.className = 'g-stars'; st.setAttribute('aria-label', `${stars} of 3 stars`);
  for (let i = 0; i < 3; i++) { const s = document.createElement('span'); s.className = i < stars ? 'on' : ''; s.textContent = '★'; st.appendChild(s); }
  if (note) { const n = document.createElement('small'); n.textContent = note; st.appendChild(n); }
  const p = document.createElement('p'); p.className = 'g-blurb'; p.textContent = blurb;
  body.append(h, st, p);
  const go = document.createElement('button'); go.type = 'button'; go.className = 'primary g-go'; go.textContent = button || (stars ? 'Play again' : 'Play');
  go.onclick = onGo;
  card.append(ic, body, go);
  return card;
}

// ---- backup ----
export const questExport = () => load();
export function questImport(o) {
  if (!o || typeof o !== 'object' || typeof o.xp !== 'number') return false;
  const q = load();
  q.xp = Math.max(q.xp, Math.min(o.xp, 1e6));
  q.solved = Math.max(q.solved, +o.solved || 0);
  q.first = Math.max(q.first, +o.first || 0);
  q.days = [...new Set([...q.days, ...(Array.isArray(o.days) ? o.days.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)) : [])])].sort().slice(-400);
  q.items = { ...q.items, ...(o.items && typeof o.items === 'object' ? o.items : {}) };
  q.badges = { ...q.badges, ...(o.badges && typeof o.badges === 'object' ? o.badges : {}) };
  q.tracks = { ...q.tracks, ...(o.tracks && typeof o.tracks === 'object' ? o.tracks : {}) };
  save(q);
  listeners.forEach((f) => f());
  return true;
}
