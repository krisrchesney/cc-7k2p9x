// "My progress": a rating, a help trend and accuracy for one player name, built from saved games.
//
// Rating rules (simple on purpose, and shown on the page):
//  - Start at 800. Each finished game against a bot moves the rating like Elo (K = 32).
//  - A WIN only counts if no hint was shown and no move was taken back. An assisted win leaves the rating alone.
//  - Losses (including resigning) and draws always count.
//  - Hints and take-backs are also tracked as their own trend, so you can see them go down.
import { loadAllGames, loadAllDrills } from './gamelog.js';
import { LEVELS } from './play.js';
import { loadSettings } from './explain.js';

const $ = (id) => document.getElementById(id);
const START = 500, K = 32; // new players start near the Novice/Easy bots

export function botRating(levelId) {
  const l = LEVELS.find((x) => x.id === levelId);
  return l && l.rating ? l.rating : 1000;
}

const scoreOf = (r) => (r === 'win' ? 1 : r === 'draw' ? 0.5 : 0); // loss, resigned: 0

export function computeProfile(games, name) {
  const want = name.trim().toLowerCase();
  const mine = games
    // Finished games only, and not ones given up in the first few moves (they say nothing about your play).
    .filter((g) => (g.player || '').trim().toLowerCase() === want && g.result && !['in progress', 'abandoned'].includes(g.result) && ((g.summary && g.summary.yourMoves) || 0) >= 5)
    .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
  let rating = START;
  const rows = [];
  for (const g of mine) {
    const s = g.summary || {};
    const moves = s.yourMoves || 0;
    const help = (s.hints || 0) + (s.takebacks || 0);
    const helpPer10 = moves ? (help / moves) * 10 : 0;
    const acc = moves && s.labels ? ((s.labels.best || 0) + (s.labels.good || 0)) / moves : null;
    const win = g.result === 'win';
    const counted = !(win && help > 0);
    const opp = botRating(g.botLevel);
    if (counted) {
      const expected = 1 / (1 + Math.pow(10, (opp - rating) / 400));
      rating += K * (scoreOf(g.result) - expected);
    }
    rows.push({ id: g.id, date: g.startedAt, level: g.botLevel, opp, result: g.result, win, counted, hints: s.hints || 0, takebacks: s.takebacks || 0, moves, help, helpPer10, acc, rating: Math.round(rating), coachAnswered: s.coachAnswered || 0, coachCorrect: s.coachCorrect || 0, durationSec: g.durationSec || 0 });
  }
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const last5 = rows.slice(-5), prev5 = rows.slice(-10, -5);
  const avg = (arr, f) => (arr.length ? arr.reduce((a, r) => a + f(r), 0) / arr.length : null);
  return {
    rows, rating: Math.round(rating), games: rows.length,
    cleanWins: rows.filter((r) => r.win && r.counted).length,
    assistedWins: rows.filter((r) => r.win && !r.counted).length,
    losses: rows.filter((r) => r.result !== 'win' && r.result !== 'draw').length,
    draws: rows.filter((r) => r.result === 'draw').length,
    cleanGamesPct: rows.length ? Math.round((rows.filter((r) => r.help === 0).length / rows.length) * 100) : null,
    helpLast5: avg(last5, (r) => r.helpPer10), helpPrev5: avg(prev5, (r) => r.helpPer10),
    accuracy: rows.filter((r) => r.acc !== null).length ? Math.round((sum((r) => r.acc || 0) / rows.filter((r) => r.acc !== null).length) * 100) : null,
    coachAnswered: sum((r) => r.coachAnswered), coachCorrect: sum((r) => r.coachCorrect),
  };
}

// ---------- drawing ----------
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
const html = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

function tile(label, value, sub) {
  const t = html('div', 'tile');
  t.append(html('div', 'tile-v', value), html('div', 'tile-l', label));
  if (sub) t.appendChild(html('div', 'tile-s', sub));
  return t;
}

function lineChart(rows) {
  const W = 400, H = 120, pad = 12;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Rating over your games' });
  if (rows.length < 2) { const t = svgEl('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'chart-t' }); t.textContent = 'Play a few more games to see a trend'; svg.appendChild(t); return svg; }
  const vals = rows.map((r) => r.rating);
  const lo = Math.min(...vals) - 20, hi = Math.max(...vals) + 20;
  const x = (i) => pad + (i / (rows.length - 1)) * (W - pad * 2);
  const y = (v) => H - pad - ((v - lo) / (hi - lo || 1)) * (H - pad * 2);
  svg.appendChild(svgEl('polyline', { points: rows.map((r, i) => `${x(i)},${y(r.rating)}`).join(' '), fill: 'none', class: 'chart-line', 'stroke-width': 2 }));
  rows.forEach((r, i) => svg.appendChild(svgEl('circle', { cx: x(i), cy: y(r.rating), r: r.counted ? 3.4 : 3, class: r.counted ? 'dot-counted' : 'dot-skipped' })));
  return svg;
}

function barChart(rows) {
  const shown = rows.slice(-20);
  const W = 400, H = 100, pad = 8;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Hints and take-backs per 10 moves, by game' });
  if (!shown.length) return svg;
  const max = Math.max(2, ...shown.map((r) => r.helpPer10));
  const bw = (W - pad * 2) / shown.length;
  shown.forEach((r, i) => {
    const h = (r.helpPer10 / max) * (H - pad * 2);
    svg.appendChild(svgEl('rect', { x: pad + i * bw + bw * 0.15, y: H - pad - h, width: bw * 0.7, height: Math.max(h, r.helpPer10 ? 2 : 0), rx: 2, class: 'bar' }));
    if (!r.helpPer10) svg.appendChild(svgEl('rect', { x: pad + i * bw + bw * 0.15, y: H - pad - 2, width: bw * 0.7, height: 2, class: 'bar-zero' }));
  });
  return svg;
}

function trendText(p) {
  if (p.helpLast5 === null) return 'No games yet.';
  if (p.helpPrev5 === null) return `About ${p.helpLast5.toFixed(1)} hints and take-backs per 10 moves in your recent games. Play more games to see a trend.`;
  const change = p.helpLast5 - p.helpPrev5;
  const word = Math.abs(change) < 0.3 ? 'about the same as' : change < 0 ? 'lower than' : 'higher than';
  return `${p.helpLast5.toFixed(1)} per 10 moves in your last 5 games, ${word} the 5 before (${p.helpPrev5.toFixed(1)}). Lower is better.`;
}

const RESULT = { win: 'Win', loss: 'Loss', resigned: 'Resigned', draw: 'Draw', ended: 'Ended' };

export function renderProfile(p, name, source) {
  const out = $('progress-out');
  out.innerHTML = '';
  if (!p.games) {
    out.appendChild(html('p', 'note', `No finished games found for "${name}" in ${source}. Finish a game to start your profile. Names must match the one you typed before the game (capital letters don't matter).`));
    return;
  }
  const tiles = html('div', 'tiles');
  tiles.append(
    tile('Rating', String(p.rating), `${p.games} games`),
    tile('Clean wins', String(p.cleanWins), p.assistedWins ? `${p.assistedWins} with help (not counted)` : 'no help used'),
    tile('Games with no help', p.cleanGamesPct + '%', 'no hints, no take-backs'),
    tile('Accuracy', p.accuracy === null ? '–' : p.accuracy + '%', 'moves rated best or good'),
  );
  out.appendChild(tiles);

  const c1 = html('div', 'chartcard');
  c1.append(html('h3', '', 'Rating'), lineChart(p.rows), html('p', 'note small', 'Each dot is a game. Hollow dots are wins that used help, which do not change your rating.'));
  const c2 = html('div', 'chartcard');
  c2.append(html('h3', '', 'Hints and take-backs'), barChart(p.rows), html('p', 'note small', trendText(p)));
  out.append(c1, c2);

  if (p.coachAnswered) {
    out.appendChild(html('p', 'note', `Coach me questions: ${p.coachCorrect} of ${p.coachAnswered} answered correctly (${Math.round((p.coachCorrect / p.coachAnswered) * 100)}%).`));
  }

  const table = html('table', 'games');
  const head = html('tr');
  for (const h of ['Date', 'Bot', 'Result', 'Hints', 'Take-backs', 'Moves', 'Rating']) head.appendChild(html('th', '', h));
  table.appendChild(head);
  for (const r of [...p.rows].reverse().slice(0, 30)) {
    const tr = html('tr');
    const d = new Date(r.date);
    const resultText = (RESULT[r.result] || r.result) + (r.win && !r.counted ? ' (help)' : '');
    for (const v of [d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), `${r.level} (${r.opp})`, resultText, r.hints, r.takebacks, r.moves, r.rating]) tr.appendChild(html('td', '', String(v)));
    table.appendChild(tr);
  }
  const wrap = html('div', 'tablewrap');
  wrap.appendChild(table);
  out.appendChild(wrap);
  out.appendChild(html('p', 'note small', `Games read from ${source}.`));
}

// ---------- opening drills ----------
export function drillSummary(drills, name) {
  const want = name.trim().toLowerCase();
  const groups = new Map();
  for (const d of drills) {
    if ((d.player || '').trim().toLowerCase() !== want) continue;
    const key = d.opening + '|' + d.color + '|' + (d.mode || 'line');
    const g = groups.get(key) || { opening: d.opening + (d.mode === 'variations' ? ' (variations)' : ''), color: d.color, tries: 0, completed: 0, perfect: 0, slips: 0, last: '' };
    g.tries++;
    if (d.completed) { g.completed++; g.slips += d.slips || 0; }
    if (d.perfect) g.perfect++;
    if (d.startedAt > g.last) g.last = d.startedAt;
    groups.set(key, g);
  }
  // Openings that need the most work come first.
  return [...groups.values()].sort((a, b) => (a.perfect / a.tries) - (b.perfect / b.tries) || (a.last < b.last ? -1 : 1));
}

function renderDrills(rows) {
  if (!rows.length) return;
  const out = $('progress-out');
  const card = html('div', 'chartcard');
  card.appendChild(html('h3', '', 'Opening practice'));
  const table = html('table', 'games');
  const head = html('tr');
  for (const h of ['Opening', 'Side', 'Tries', 'Perfect', 'Avg slips', 'Status']) head.appendChild(html('th', '', h));
  table.appendChild(head);
  for (const r of rows) {
    const tr = html('tr');
    const status = r.perfect >= 2 ? 'Solid' : r.perfect === 1 ? 'Getting there' : 'Needs practice';
    for (const v of [r.opening, r.color, r.tries, `${r.perfect}`, r.completed ? (r.slips / r.completed).toFixed(1) : '–', status]) tr.appendChild(html('td', '', String(v)));
    table.appendChild(tr);
  }
  const wrap = html('div', 'tablewrap');
  wrap.appendChild(table);
  card.append(wrap, html('p', 'note small', 'A perfect run is a full line with no wrong moves and no hints. Openings that need practice are listed first.'));
  out.appendChild(card);
}

let requestId = 0;

export function initProgress() {
  $('progress-name').value = loadSettings().name || '';
  const show = async () => {
    const name = $('progress-name').value.trim();
    if (!name) { $('progress-out').textContent = 'Type a name first.'; return; }
    const mine = ++requestId; // if a second load starts, only the newest one draws
    $('progress-out').textContent = 'Loading games…';
    try {
      const { games, source } = await loadAllGames();
      const drills = await loadAllDrills();
      if (mine !== requestId) return;
      renderProfile(computeProfile(games, name), name, source);
      renderDrills(drillSummary(drills, name));
    } catch (e) {
      $('progress-out').textContent = 'Could not load games.';
    }
  };
  $('progress-show').onclick = show;
  $('progress-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') show(); });
  document.querySelector('[data-tab=progress]').addEventListener('click', () => {
    $('progress-name').value = loadSettings().name || $('progress-name').value;
    if ($('progress-name').value.trim()) show();
  });
}
