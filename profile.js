// Profile backup and import. The history lives only in this browser, so this file is how it moves between
// phones and how it is kept safe. One file holds the name, settings, games and opening practice.
import { localGames, localDrills, importGames, importDrills, saveJson, stamp, GAME_CAP } from './gamelog.js';
import { trainAttempts, importTrain } from './trainlog.js';
import { questExport, questImport } from './quest.js';
import { loadSettings, saveSettings } from './explain.js';

const LAST_KEY = 'chesscoach.lastBackup';
const DAY = 86400000;
const $ = (id) => document.getElementById(id);

const lastBackup = () => { try { return Number(localStorage.getItem(LAST_KEY)) || 0; } catch { return 0; } };

export function buildProfile() {
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('chesscoach.prefs') || '{}'); } catch { /* none */ }
  const settings = loadSettings();
  return {
    app: 'chess-coach', kind: 'profile', version: 1, exportedAt: new Date().toISOString(),
    name: settings.name || '', settings, prefs, games: localGames(), drills: localDrills(), training: trainAttempts(), quest: questExport(),
  };
}

// Only known settings with the right type come through; anything else in the file is ignored.
function cleanSettings(s) {
  if (!s || typeof s !== 'object') return null;
  const cur = loadSettings(), out = { ...cur };
  for (const k of Object.keys(cur)) {
    if (!(k in s) || typeof s[k] !== typeof cur[k]) continue;
    out[k] = typeof s[k] === 'string' ? s[k].slice(0, 30) : s[k];
  }
  return out;
}

function fileKind(data) {
  if (Array.isArray(data)) return { games: data, drills: [], training: [], settings: null, name: '' }; // the older "download games" files
  if (data && typeof data === 'object' && data.app === 'chess-coach' && data.kind === 'profile') {
    return { games: Array.isArray(data.games) ? data.games : [], drills: Array.isArray(data.drills) ? data.drills : [], training: Array.isArray(data.training) ? data.training : [], quest: data.quest, settings: data.settings, name: String(data.name || '').slice(0, 30) };
  }
  return null;
}

function note() {
  const games = localGames();
  const last = lastBackup();
  const since = games.filter((g) => Date.parse(g.startedAt) > last).length;
  const n = $('profile-note');
  if (!n) return;
  let text = `Your games and settings are saved only in this browser (${games.length} game${games.length === 1 ? '' : 's'} now, up to ${GAME_CAP}). `
    + 'Clearing browser data, a private tab or switching phones would lose them. ';
  let warn = false;
  if (!last) { text += games.length ? 'You have not made a backup yet.' : 'Make a backup after you have played a few games.'; warn = games.length > 0; }
  else {
    const days = Math.floor((Date.now() - last) / DAY);
    text += `Last backup: ${days < 1 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago'}` + (since ? `, with ${since} new game${since === 1 ? '' : 's'} since.` : '.');
    warn = since >= 5 || (since > 0 && days >= 7);
  }
  n.textContent = text;
  n.classList.toggle('warn', warn);
}

async function backup() {
  const msg = $('profile-msg');
  const p = buildProfile();
  const who = (p.name || 'profile').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'profile';
  try {
    await saveJson(`chess-coach-${who}-${stamp()}.json`, p);
    try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch { /* ignore */ }
    msg.textContent = `Backed up ${p.games.length} game${p.games.length === 1 ? '' : 's'}, ${p.drills.length} opening practice record${p.drills.length === 1 ? '' : 's'} and your settings. Keep the file somewhere safe (email it to yourself or save it to cloud storage).`;
  } catch { msg.textContent = 'Could not make the backup file.'; }
  note();
}

async function restore(file) {
  const msg = $('profile-msg');
  if (!file) return;
  if (file.size > 20e6) { msg.textContent = 'That file is too large to be a Chess Coach backup.'; return; }
  let data;
  try { data = JSON.parse(await file.text()); } catch { msg.textContent = 'That file could not be read. It should be a .json file made by "Back up my profile" or "Download all games".'; return; }
  const k = fileKind(data);
  if (!k) { msg.textContent = 'That does not look like a Chess Coach backup.'; return; }
  const goodGames = k.games.filter((g) => g && typeof g.id === 'string' && Array.isArray(g.events)).length;
  const settings = cleanSettings(k.settings);
  const ask = `Import ${goodGames} game${goodGames === 1 ? '' : 's'} and ${k.drills.length} opening practice record${k.drills.length === 1 ? '' : 's'} from this file? `
    + 'Games already on this device are kept, nothing is deleted.';
  if (!confirm(ask)) { msg.textContent = 'Import canceled.'; return; }
  let useSettings = false;
  if (settings) useSettings = confirm(`Also use the settings${k.name ? ` and the name "${k.name}"` : ''} from the file? This replaces the settings on this device.`);
  try {
    const g = importGames(k.games), d = importDrills(k.drills), tr = importTrain(k.training); questImport(k.quest);
    if (useSettings) saveSettings(settings);
    const bits = [`${g.added} new game${g.added === 1 ? '' : 's'}`];
    if (g.updated) bits.push(`${g.updated} updated`);
    if (d.added) bits.push(`${d.added} opening practice record${d.added === 1 ? '' : 's'}`);
    if (tr) bits.push(`${tr} practice attempt${tr === 1 ? '' : 's'}`);
    if (g.skipped || d.skipped) bits.push(`${g.skipped + d.skipped} skipped (not valid)`);
    if (g.dropped) bits.push(`the oldest ${g.dropped} dropped to stay under the ${GAME_CAP}-game limit`);
    msg.textContent = 'Imported: ' + bits.join(', ') + '. Reloading…';
    setTimeout(() => location.reload(), 1600);
  } catch { msg.textContent = 'Could not save the imported games (browser storage may be full or blocked).'; }
}

export function initProfile() {
  if (!$('profile-export')) return;
  $('profile-export').onclick = backup;
  $('profile-import').onclick = () => $('profile-file').click();
  $('profile-file').onchange = (e) => { restore(e.target.files[0]); e.target.value = ''; };
  note();
  // Ask the browser not to clear this site's data when the phone runs low on space (it may decline).
  try {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().then((ok) => { const s = $('profile-store'); if (s) s.textContent = ok ? 'Browser storage is protected on this device.' : 'This browser has not marked the storage as protected, so it can be cleared if space runs low.'; }).catch(() => {});
    }
  } catch { /* optional */ }
}
export { note as refreshProfileNote };
