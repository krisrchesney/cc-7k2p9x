// Tracks: six puzzles about ONE idea, from obvious to hard. Each level unlocks the next, so you learn the idea
// step by step and rarely need a hint. Puzzles come from data/puzzles.json (Lichess); the ladders from data/tracks.json.
import { mountPuzzles, puzzleById, TIPS } from './puzzles.js';
import { gameCard, trackDone } from './quest.js';
import { getTheme, onTheme, chapterWord } from './themes.js';

const KEY = 'chesscoach.tracks';
let DATA = null;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const save = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* optional */ } };

const starsFor = (r) => (r.ok ? (!r.tries && !r.hints ? 3 : r.tries <= 2 ? 2 : 1) : 0);

export async function mountTracks(host, opts) {
  if (!host) return;
  if (!DATA) { try { DATA = await (await fetch('data/tracks.json')).json(); } catch { DATA = {}; } }
  const tracks = DATA[opts.kind] || [];
  const S = { track: null, sel: 0, player: null, hooks: null };

  const listView = el('div', 'tracks-list');
  const view = el('div', 'track-view'); view.hidden = true;
  host.append(listView, view);

  const done = (t) => { const p = load()[t.id] || {}; return t.levels.filter((_, i) => p[i]).length; };
  const stars = (t) => { const p = load()[t.id] || {}; return t.levels.reduce((n, _, i) => n + (p[i] ? p[i].stars : 0), 0); };

  const LOCK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M7 10V7a5 5 0 0110 0v3h1a1 1 0 011 1v9a1 1 0 01-1 1H6a1 1 0 01-1-1v-9a1 1 0 011-1zm2 0h6V7a3 3 0 00-6 0z"/></svg>';
  const CHECK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
  const OFF = [0, 56, 80, 56, 0, -40];

  // The map: every track is a row of tiles you hop along. Glowing = next, check = done, lock = locked, last = boss.
  function drawMap() {
    listView.innerHTML = '';
    listView.appendChild(el('p', 'note small', 'Pick a track and hop along it. Each one teaches a single idea in six steps, from easy to hard.'));
    const map = el('div', 'qmap');
    tracks.forEach((t, ti) => {
      const p = load()[t.id] || {};
      const n = done(t);
      const first = t.levels.findIndex((_, i) => !p[i]);
      const sign = el('button', 'qsign'); sign.type = 'button';
      const l = el('span'); l.append(`${chapterWord()} ${ti + 1}`, document.createElement('br')); const sm = el('small', '', t.title); l.appendChild(sm);
      sign.append(l, el('span', '', `${n}/${t.levels.length}`));
      sign.onclick = () => openTrack(t);
      map.appendChild(sign);
      const world = el('div', 'qworld');
      t.levels.forEach((_, i) => {
        const plat = el('div', 'qplat'); plat.style.transform = `translateX(${OFF[i % 6]}px)`;
        const st = p[i] ? 'done' : i === first ? 'cur' : 'lock';
        const b = el('button', 'qnode ' + st + (i === t.levels.length - 1 ? ' boss' : '')); b.type = 'button';
        b.setAttribute('aria-label', `${t.title}, level ${i + 1}, ${st === 'done' ? 'done' : st === 'cur' ? 'next' : 'locked'}`);
        if (st === 'lock') { b.disabled = true; b.innerHTML = LOCK; }
        else if (i === t.levels.length - 1 && st !== 'done') { b.innerHTML = `<span class="crown">${({ fantasy: '\u265C', mario: '\u265C', scifi: '\u265B' }[getTheme()] || '\u265A') + '\uFE0E'}</span>`; }
        else if (st === 'done') b.innerHTML = CHECK;
        else b.textContent = String(i + 1);
        b.onclick = () => openTrack(t, i);
        plat.append(b, el('div', 'qground'));
        if (st === 'cur') plat.appendChild(el('span', 'qhero', '\u265E\uFE0E'));
        world.appendChild(plat);
      });
      map.appendChild(world);
    });
    listView.appendChild(map);
  }
  onTheme(() => { if (!listView.hidden) drawList(); });

  function drawList() {
    if (getTheme() !== 'classic') return drawMap();
    listView.innerHTML = '';
    listView.appendChild(el('p', 'note small', 'Pick a track. Each one teaches a single idea in six steps, from easy to hard. Finish a step to unlock the next one.'));
    const grid = el('div', 'rep-grid');
    for (const t of tracks) {
      const n = done(t);
      const full = n >= t.levels.length;
      grid.appendChild(gameCard({
        icon: t.icon, title: t.title, blurb: t.idea || TIPS[t.theme] || '',
        stars: full ? 3 : n ? 1 : 0, note: `${n}/${t.levels.length} levels`,
        button: full ? 'Replay' : n ? 'Continue' : 'Start', onGo: () => openTrack(t),
      }));
    }
    listView.appendChild(grid);
  }

  function openTrack(t, startAt) {
    S.track = t;
    listView.hidden = true; view.hidden = false;
    view.innerHTML = '';
    const head = el('div', 'track-head');
    const back = el('button', '', '← All tracks'); back.type = 'button';
    back.onclick = () => { if (S.player) S.player.stop(); view.hidden = true; listView.hidden = false; drawList(); };
    head.append(back, el('h3', '', `${t.icon} ${t.title}`));
    const idea = el('div', 'track-idea'); idea.textContent = t.idea || TIPS[t.theme] || '';
    S.pathEl = el('ol', 'path');
    S.noteEl = el('div', 'level-note');
    S.playerEl = el('div'); S.playerEl.id = `${opts.kind}-track-player`;
    S.actions = el('div', 'track-actions');
    view.append(head, idea, S.pathEl, S.noteEl, S.playerEl, S.actions);
    S.player = null;
    mountPuzzles(S.playerEl, { player: true, getEngine: opts.getEngine }).then((api) => {
      S.player = api;
      const p = load()[t.id] || {};
      let first = t.levels.findIndex((_, i) => !p[i]);
      if (first < 0) first = 0;
      if (startAt !== undefined && startAt >= 0) first = startAt;
      select(first);
    });
    drawPath();
    view.scrollIntoView({ block: 'start' });
  }

  const unlocked = (t, i) => { const p = load()[t.id] || {}; return i === 0 || !!p[i - 1]; };

  function drawPath() {
    const t = S.track, p = load()[t.id] || {};
    S.pathEl.innerHTML = '';
    t.levels.forEach((lv, i) => {
      const li = el('li', p[i] ? 'passed' : '');
      const b = el('button', 'node'); b.type = 'button'; b.setAttribute('aria-label', `Level ${i + 1}`);
      const open = unlocked(t, i);
      b.disabled = !open;
      if (p[i]) { b.classList.add(p[i].stars ? 'done' : 'seen'); b.textContent = p[i].stars ? '★' : '👀'; if (p[i].stars) { const s = el('small', '', '★'.repeat(p[i].stars)); b.appendChild(s); } }
      else if (open) { b.classList.add('cur'); b.textContent = String(i + 1); }
      else b.textContent = '🔒';
      if (i === S.sel) b.classList.add('sel');
      b.onclick = () => select(i);
      li.appendChild(b); S.pathEl.appendChild(li);
    });
  }

  async function select(i) {
    const t = S.track; if (!t || !S.player) return;
    S.sel = i; S.actions.innerHTML = '';
    const lv = t.levels[i];
    S.noteEl.textContent = `Level ${i + 1} of ${t.levels.length}: ${lv.note}`;
    drawPath();
    const pz = await puzzleById(lv.id);
    if (!pz) { S.noteEl.textContent = 'This puzzle is missing. Try another level.'; return; }
    S.player.play(pz, {
      onDone: (r) => {
        const all = load();
        const mine = all[t.id] || {};
        const st = starsFor(r);
        if (r.ok || r.shown) {
          const old = mine[i];
          if (!old || st > old.stars) mine[i] = { stars: st };
          all[t.id] = mine; save(all);
        }
        drawPath();
        S.actions.innerHTML = '';
        const last = i === t.levels.length - 1;
        if (r.ok) {
          const msg = st === 3 ? '⭐⭐⭐ Perfect: no wrong tries, no hints.' : st === 2 ? '⭐⭐ Solved.' : '⭐ Solved. Try this level again later for more stars.';
          S.actions.appendChild(el('div', 'track-win', msg));
        }
        const again = el('button', '', '↻ Try again'); again.type = 'button'; again.onclick = () => select(i);
        if (!(r.ok || r.shown)) { S.actions.appendChild(again); return; }
        if (last) {
          const complete = t.levels.every((_, k) => (load()[t.id] || {})[k]);
          if (complete) trackDone(t.id, t.title);
          const all2 = el('button', 'primary', complete ? '🏆 Track complete! All tracks' : 'All tracks'); all2.type = 'button';
          all2.onclick = () => { view.hidden = true; listView.hidden = false; drawList(); };
          S.actions.append(again, all2);
        } else {
          const nx = el('button', 'primary', 'Next level ▶'); nx.type = 'button'; nx.onclick = () => select(i + 1);
          S.actions.append(again, nx);
        }
      },
    });
  }

  drawList();
}
