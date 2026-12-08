// Tracks: six puzzles about ONE idea, from obvious to hard. Each level unlocks the next, so you learn the idea
// step by step and rarely need a hint. Puzzles come from data/puzzles.json (Lichess); the ladders from data/tracks.json.
import { mountPuzzles, puzzleById, TIPS } from './puzzles.js';
import { gameCard, trackDone } from './quest.js';
import { getTheme, onTheme, chapterWord, hasMapTheme } from './themes.js';
import { sceneFor } from './maps.js';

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

  // The map: each track is a scene in the chosen theme with six level tiles on it.
  // Glowing = next, check = done, lock = locked, the last one is the boss.
  function drawMap() {
    listView.innerHTML = '';
    listView.appendChild(el('p', 'note small', 'Pick a track and travel along it. Each one teaches a single idea in six steps, from easy to hard.'));
    const map = el('div', 'qmap');
    const nextT = tracks.find((x) => done(x) < x.levels.length);
    tracks.forEach((t, ti) => {
      const p = load()[t.id] || {};
      const n = done(t);
      const first = t.levels.findIndex((_, i) => !p[i]);
      const sign = el('button', 'qsign'); sign.type = 'button';
      const l = el('span'); l.append(`${chapterWord()} ${ti + 1}`, document.createElement('br')); const sm = el('small', '', t.title); l.appendChild(sm);
      sign.append(l, el('span', '', `${n}/${t.levels.length}`));
      if (t === nextT) { sign.classList.add('next'); sign.appendChild(el('span', 'qnext', 'Next up')); }
      sign.onclick = () => openTrack(t);
      map.appendChild(sign);
      const states = t.levels.map((_, i) => (p[i] ? 'done' : i === first ? 'cur' : 'lock'));
      map.appendChild(sceneFor(getTheme(), states, (i) => `${t.title}, level ${i + 1}, ${states[i] === 'done' ? 'done' : states[i] === 'cur' ? 'next' : 'locked'}`, (i) => openTrack(t, i)));
    });
    listView.appendChild(map);
  }
  onTheme(() => { if (!listView.hidden) drawList(); });

  function drawList() {
    if (hasMapTheme()) return drawMap();
    listView.innerHTML = '';
    listView.appendChild(el('p', 'note small', 'Pick a track. Each one teaches a single idea in six steps, from easy to hard. Finish a step to unlock the next one.'));
    const grid = el('div', 'rep-grid');
    const nextT = tracks.find((x) => done(x) < x.levels.length);
    tracks.forEach((t, ti) => {
      const n = done(t);
      const full = n >= t.levels.length;
      const card = gameCard({
        icon: t.icon, title: `${ti + 1}. ${t.title}`, blurb: t.idea || TIPS[t.theme] || '',
        stars: full ? 3 : n ? 1 : 0, note: `${n}/${t.levels.length} levels`,
        button: full ? 'Replay' : n ? 'Continue' : 'Start', onGo: () => openTrack(t),
      });
      card.dataset.track = t.id;
      if (t === nextT) { card.classList.add('gnext'); card.appendChild(el('span', 'qnext', 'Next up')); }
      grid.appendChild(card);
    });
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
    const idea = el('div', 'track-idea');
    if (t.guide) {
      const ul = el('ul', 'track-guide');
      for (const [k, label] of [['spot', 'How to spot it'], ['mistake', 'The usual mistake'], ['check', 'Check before you play']]) { const li = el('li'); li.append(el('b', '', label + ': '), document.createTextNode(t.guide[k])); ul.appendChild(li); }
      idea.appendChild(ul);
    } else idea.textContent = t.idea || TIPS[t.theme] || '';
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
