// Look and feel for the whole app. Two separate settings, both kept on this device:
//   theme: classic, fantasy, minecraft, mario or scifi (the style: colors, fonts, maps, borders)
//   mode:  light, dark, or auto (follow the device); every theme comes in both
// They are set as data-qtheme and data-mode on <html>; the CSS variables in style.css do the rest.
const KEY = 'chesscoach.qtheme';
const MODE_KEY = 'chesscoach.mode';
export const THEMES = [
  { id: 'classic', name: 'Classic', blurb: 'Clean and calm' },
  { id: 'fantasy', name: 'Fantasy', blurb: 'Parchment and adventure maps' },
  { id: 'minecraft', name: 'Minecraft style', blurb: 'Blocks, grass and stone' },
  { id: 'mario', name: 'Mario style', blurb: 'Sky, bricks and ? blocks' },
  { id: 'scifi', name: 'Sci-Fi', blurb: 'A starship console' },
];
const listeners = new Set();
let cur = 'classic';
let pref = 'auto'; // 'light' | 'dark' | 'auto'
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
try {
  const v = localStorage.getItem(KEY);
  if (THEMES.some((t) => t.id === v)) cur = v;
  else if (v === 'dark') { cur = 'classic'; pref = 'dark'; } // older versions had Dark as a theme
  const m = localStorage.getItem(MODE_KEY);
  if (m === 'light' || m === 'dark' || m === 'auto') pref = m;
} catch { /* defaults */ }

export const getModePref = () => pref;
export const getMode = () => (pref === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : pref);

function apply() {
  const r = document.documentElement;
  r.dataset.qtheme = cur;
  r.dataset.mode = getMode();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) { const bg = getComputedStyle(r).getPropertyValue('--bg').trim(); if (bg) meta.content = bg; }
}
export const getTheme = () => cur;
export const MAP_THEMES = ['fantasy', 'minecraft', 'mario', 'scifi'];
export const hasMapTheme = () => MAP_THEMES.includes(cur);
export const chapterWord = () => (cur === 'fantasy' ? 'Chapter' : cur === 'minecraft' ? 'Realm' : cur === 'scifi' ? 'Sector' : 'World');
export function setTheme(id) {
  if (!THEMES.some((t) => t.id === id)) return;
  cur = id;
  try { localStorage.setItem(KEY, id); } catch { /* optional */ }
  apply();
  listeners.forEach((f) => f());
}
export function setModePref(v) {
  if (v !== 'light' && v !== 'dark' && v !== 'auto') return;
  pref = v;
  try { localStorage.setItem(MODE_KEY, v); } catch { /* optional */ }
  apply();
  listeners.forEach((f) => f());
}
// The sun/moon button: flip to the other mode.
export const toggleMode = () => setModePref(getMode() === 'dark' ? 'light' : 'dark');
export const onTheme = (fn) => { listeners.add(fn); };
if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (pref === 'auto') { apply(); listeners.forEach((f) => f()); } });
apply();
