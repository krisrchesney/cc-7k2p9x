// App settings: a sun/moon button and a gear in the header. The gear opens a dialog with the look (theme), the
// light/dark mode and the game sounds. These apply to the whole app and are kept on this device.
import { THEMES, getTheme, setTheme, getMode, getModePref, setModePref, toggleMode, onTheme } from './themes.js';
import { sfx, soundOn, setSound } from './fx.js';
import { activeName, leavePlayer } from './store.js';

const NS = 'http://www.w3.org/2000/svg';
function icon(kind) {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const add = (tag, attrs, cls) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (cls) e.setAttribute('class', cls); svg.appendChild(e); };
  if (kind === 'moon') add('path', { d: 'M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z' }, 'moon');
  else if (kind === 'sun') {
    add('circle', { cx: 12, cy: 12, r: 4.2 });
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); add('line', { x1: 12 + c * 7.4, y1: 12 + s * 7.4, x2: 12 + c * 9.6, y2: 12 + s * 9.6 }); }
  } else { // gear
    add('circle', { cx: 12, cy: 12, r: 3 });
    add('path', { d: 'M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z' });
  }
  return svg;
}
const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

function init() {
  const header = document.querySelector('header');
  if (!header) return;
  const wrap = mk('span', 'hdr-actions');
  const modeBtn = mk('button', 'hdr-btn'); modeBtn.type = 'button';
  const gear = mk('button', 'hdr-btn'); gear.type = 'button'; gear.title = 'Settings: look, light or dark, sound'; gear.setAttribute('aria-label', 'Settings'); gear.appendChild(icon('gear'));
  const who = mk('button', 'who-chip'); who.type = 'button'; who.textContent = 'Player: ' + (activeName() || 'Player'); who.title = 'Who is playing. Tap to switch player.';
  wrap.append(who, modeBtn, gear);
  header.appendChild(wrap);

  const dlg = mk('dialog', 'info-dialog app-settings'); dlg.setAttribute('aria-label', 'Settings');
  document.body.appendChild(dlg);

  function paintModeBtn() {
    const dark = getMode() === 'dark';
    modeBtn.replaceChildren(icon(dark ? 'moon' : 'sun'));
    modeBtn.title = dark ? 'Dark mode. Tap for light.' : 'Light mode. Tap for dark.';
    modeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }
  modeBtn.onclick = toggleMode;

  function paintDialog() {
    dlg.replaceChildren();
    const head = mk('div', 'as-head'); head.append(mk('h2', '', 'Settings'));
    const x = mk('button', 'as-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = () => dlg.close();
    head.append(x);

    const look = mk('h3', '', 'Look'); const tiles = mk('div', 'th-tiles');
    for (const t of THEMES) {
      const b = mk('button', 'th-tile'); b.type = 'button'; b.dataset.qtheme = t.id; b.dataset.mode = getMode();
      b.setAttribute('aria-pressed', String(t.id === getTheme()));
      const sw = mk('span', 'sw'); for (const c of ['s', 'a', 'l', 'd']) sw.appendChild(mk('i', c));
      b.append(mk('b', '', t.name), sw, mk('small', '', t.blurb));
      b.onclick = () => setTheme(t.id);
      tiles.appendChild(b);
    }

    const mh = mk('h3', '', 'Light or dark'); const seg = mk('div', 'mode-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Light or dark');
    for (const [v, label] of [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Match my device']]) {
      const b = mk('button', '', label); b.type = 'button'; b.setAttribute('aria-pressed', String(getModePref() === v)); b.onclick = () => setModePref(v); seg.appendChild(b);
    }

    const sh = mk('h3', '', 'Sound'); const row = mk('label', 'as-row');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = soundOn();
    cb.onchange = () => { setSound(cb.checked); if (cb.checked) sfx.good(); };
    row.append(cb, mk('span', '', 'Game sounds on the lesson boards'));
    const ph = mk('h3', '', 'Player'); const prow = mk('div', 'as-row');
    const sw = mk('button', '', 'Switch player or add a new one'); sw.type = 'button';
    sw.onclick = () => { leavePlayer(); location.reload(); };
    prow.append(mk('span', '', 'Playing as '), mk('b', '', activeName() || 'nobody'), sw);
    dlg.append(head, ph, prow, look, tiles, mh, seg, sh, row);
  }

  who.onclick = () => { paintDialog(); if (!dlg.open) dlg.showModal(); };
  gear.onclick = () => { paintDialog(); if (!dlg.open) dlg.showModal(); };
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  onTheme(() => { paintModeBtn(); if (dlg.open) paintDialog(); });
  paintModeBtn();
}
init();
