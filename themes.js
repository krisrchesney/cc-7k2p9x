// Look-and-feel themes for the Midgame and Finish tabs. A theme only re-colors those tabs (CSS variables set by
// [data-qtheme] in style.css); the choice is kept on this device.
const KEY = 'chesscoach.qtheme';
export const THEMES = [
  { id: 'classic', name: 'Classic' },
  { id: 'dark', name: 'Dark' },
  { id: 'fantasy', name: 'Fantasy' },
  { id: 'minecraft', name: 'Minecraft style' },
  { id: 'mario', name: 'Mario style' },
  { id: 'scifi', name: 'Sci-fi' },
];
const listeners = new Set();
let cur = 'dark';
try { const v = localStorage.getItem(KEY); if (THEMES.some((t) => t.id === v)) cur = v; } catch { /* default */ }

function apply() {
  for (const id of ['midgame-tab', 'finish-tab']) { const el = document.getElementById(id); if (el) el.dataset.qtheme = cur; }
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
export const onTheme = (fn) => { listeners.add(fn); };
apply();
