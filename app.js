import { Chess } from './vendor/chess.js';
import { Engine, scoreToPawns, formatScore } from './engine.js?v=4';
import { initPlay, startFromMoves, LEVELS } from './play.js';
import { initDrill } from './drill.js';
import { initTraps } from './traps.js';
import { initFinish } from './finish.js';
import { initMidgame } from './midgame.js';
import { initSubtabs } from './subtabs.js';
import { mountTracks } from './tracks.js';
import './themes.js';
import './settings.js';
import { explainPreferred, describeMove } from './alternatives.js';
import { loadOpenings, openingPath, lookup, bookMoves } from './openings.js';
import { sanMeaning } from './notation.js';
import { loadAllGames, downloadOneGame, downloadGames } from './gamelog.js';
import { trainAttempts, downloadTrainLog } from './trainlog.js';
import { initProgress } from './progress.js';
import { initProfile, refreshProfileNote } from './profile.js';
import { classify, cpOf, winPct, LABELS, LABEL_TEXT } from './feedback.js';

const LABEL_MARK = { best: '★', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' };

const $ = (id) => document.getElementById(id);
// Solid glyphs for both sides; color and outline come from CSS (outline glyphs vanish on light squares).
const SOLID = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
const ANALYSIS_DEPTH = 12;

const state = {
  fens: [],        // fens[i] = position after i half-moves (0 = start)
  moves: [],       // verbose chess.js move objects
  evals: [],       // evals[i] = engine result for fens[i] (white's view), filled in as analysis runs
  labels: [],      // labels[i] = classification of moves[i] (the move that leads to fens[i+1]), or null
  ply: 0,
  flipped: false,
  title: '',
  runId: 0,        // bumps whenever a new game loads, so stale analysis stops
};

let engine = null;
// A popup over the page while the engine loads, so nobody wonders why the buttons do nothing yet.
export function showLoading() {
  const box = document.createElement('div');
  box.id = 'engine-loading';
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-live', 'polite');
  box.setAttribute('aria-label', 'Loading the chess engine');
  box.innerHTML = '<div class="card"><div class="spinner" aria-hidden="true"></div><h2>Loading the chess engine…</h2>'
    + '<p class="el-text">The bots and move feedback need it. This takes a few seconds, and a bit longer the first time.</p>'
    + '<button type="button" class="el-retry" hidden>Try again</button></div>';
  document.body.appendChild(box);
  const text = box.querySelector('.el-text');
  const slow = setTimeout(() => { text.textContent = 'Still loading. A slow connection can take up to a minute the first time. Please wait.'; }, 12000);
  box.querySelector('.el-retry').onclick = () => location.reload();
  return {
    done() { clearTimeout(slow); box.remove(); },
    fail(msg) {
      clearTimeout(slow);
      box.querySelector('h2').textContent = 'The chess engine did not load';
      box.querySelector('.spinner').hidden = true;
      text.textContent = `${msg || 'Unknown error'}. Check your connection, then try again. You can also close this and look at games without the bot.`;
      const retry = box.querySelector('.el-retry');
      retry.hidden = false;
      const close = document.createElement('button');
      close.type = 'button'; close.textContent = 'Close'; close.onclick = () => box.remove();
      retry.after(close);
    },
  };
}

function startEngine() {
  const el = $('engine-status');
  const loading = showLoading();
  try {
    engine = new Engine();
    engine.ready.then(
      () => { el.textContent = 'engine: Stockfish 19 lite ready'; el.className = 'pill ok'; loading.done(); },
      (e) => { el.textContent = 'engine failed: ' + e.message; el.className = 'pill bad'; loading.fail(e.message); }
    );
  } catch (e) {
    el.textContent = 'engine failed: ' + e.message;
    el.className = 'pill bad';
    loading.fail(e.message);
  }
}

// ---------- loading games ----------

function setMsg(text, isErr = false) {
  $('msg').textContent = text;
  $('msg').className = 'msg' + (isErr ? ' err' : '');
}

async function fetchGames() {
  const user = $('username').value.trim().toLowerCase();
  if (!user) return setMsg('Type a chess.com username first.', true);
  setMsg('Looking up games…');
  $('game-list').innerHTML = '';
  try {
    const arch = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`);
    if (!arch.ok) throw new Error(arch.status === 404 ? 'No such user.' : 'chess.com returned ' + arch.status);
    const months = (await arch.json()).archives;
    if (!months.length) throw new Error('That user has no games yet.');
    let games = [];
    for (let i = months.length - 1; i >= 0 && games.length < 15; i--) {
      const r = await fetch(months[i]);
      if (!r.ok) continue;
      games = games.concat((await r.json()).games.filter((g) => g.pgn).reverse());
    }
    games = games.slice(0, 15);
    if (!games.length) throw new Error('No games with a PGN found.');
    setMsg(`Showing your ${games.length} most recent games. Pick one.`);
    for (const g of games) {
      const b = document.createElement('button');
      const white = g.white.username, black = g.black.username;
      const me = user === white.toLowerCase() ? 'white' : 'black';
      const mine = g[me].result, label = mine === 'win' ? 'Won' : ['checkmated', 'resigned', 'timeout', 'abandoned'].includes(mine) ? 'Lost' : 'Draw';
      const date = new Date(g.end_time * 1000).toLocaleDateString();
      b.textContent = `${date} · ${g.time_class} · ${white} vs ${black} · ${label}`;
      b.onclick = () => loadPgn(g.pgn, `${white} vs ${black} (${date})`, me === 'black');
      $('game-list').appendChild(b);
    }
  } catch (e) {
    setMsg('Could not load games: ' + e.message + ' (you can paste a PGN instead).', true);
  }
}

// ---------- games played in this app ----------

// The saved PGN, or (for older records) the moves rebuilt from the event log when they are complete from move 1.
function pgnOf(rec) {
  if (rec.pgn) return rec.pgn;
  const sans = [];
  for (const e of rec.events || []) {
    if (e.type === 'move' && e.san && e.ply) { sans.length = Math.min(sans.length, e.ply - 1); if (sans.length !== e.ply - 1) return null; sans.push(e.san); }
    else if (e.type === 'takeback') sans.length = Math.min(sans.length, e.toPly);
  }
  if (!sans.length) return null;
  try { const g = new Chess(); for (const s of sans) g.move(s); return g.pgn(); } catch { return null; }
}

const MY = { sort: 'new', result: 'all', color: 'all', opening: 'all', bot: 'all', more: false, choose: false, picked: new Set() };
const FIRST_SHOWN = 6;

const resultKind = (r) => (r.result === 'win' ? 'win' : r.result === 'loss' || r.result === 'resigned' ? 'loss' : r.result === 'draw' ? 'draw' : 'open');
const RESULT_WORD = { win: 'Won', loss: 'Lost', draw: 'Draw', open: 'Unfinished' };

// What opening a game used: White's opening, Black's reply or defense, and how long it stayed in the book.
const OPEN_CACHE = new Map();
function openingInfo(r, pgn) {
  const key = r.id + ':' + pgn.length;
  if (OPEN_CACHE.has(key)) return OPEN_CACHE.get(key);
  const info = { white: '', black: '', label: '', bookMoves: 0, hasNames: false };
  try {
    const g = new Chess(); g.loadPgn(pgn);
    const moves = g.history({ verbose: true });
    const replay = new Chess(); const fens = [replay.fen()];
    for (const m of moves) { replay.move(m.san); fens.push(replay.fen()); }
    const path = openingPath(fens, moves);
    // Names are shared by both sides, so tell them apart by wording: a defense, "Accepted" or "Declined" is Black's reply.
    const names = [...path.w, ...path.b].sort((p, q) => p.ply - q.ply).map((e) => e.name.split(':')[0]);
    const isReply = (n) => /(Defen[cs]e|Accepted|Declined|Counter)/i.test(n);
    info.white = [...names].reverse().find((n) => !isReply(n)) || '';
    info.black = [...names].reverse().find(isReply) || '';
    info.hasNames = !!(info.white || info.black);
    // The deepest named opening overall (it is what the game ended up in), without the variation.
    let deepest = '';
    for (let i = 1; i < fens.length; i++) { const o = lookup(fens[i]); if (o) deepest = o.name.split(':')[0]; }
    info.label = deepest || info.white || info.black;
    // Moves played in the opening book: each move is in some named line, counted until one is not.
    let plies = 0;
    for (let i = 1; i < fens.length; i++) { if (bookMoves(fens[i - 1]).some((b) => b.san === moves[i - 1].san)) plies = i; else break; }
    info.bookMoves = Math.ceil(plies / 2);
    info.totalMoves = Math.ceil(moves.length / 2);
  } catch { /* leave blank */ }
  OPEN_CACHE.set(key, info);
  return info;
}
function openingLine(info) {
  if (!info.hasNames) return info.totalMoves ? 'Off the opening book from move 1' : 'No opening';
  const w = info.white, b = info.black;
  const names = [w && `${w} (White)`, b && `${b} (Black)`].filter(Boolean).join(' · ');
  const book = info.bookMoves >= info.totalMoves ? 'all in book' : `book for ${info.bookMoves} move${info.bookMoves === 1 ? '' : 's'}, then off book`;
  return `${names} · ${book}`;
}
const lengthText = (secs) => (!secs ? '' : secs >= 3600 ? Math.floor(secs / 3600) + 'h ' + Math.round((secs % 3600) / 60) + 'm' : secs >= 60 ? Math.round(secs / 60) + ' min' : secs + ' sec');
const botName = (r) => { const l = LEVELS.find((x) => x.id === r.botLevel); return l ? l.name.split(' (')[0] : 'Bot'; };

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

async function showMyGames() {
  let all;
  try { all = (await loadAllGames()).games; } catch { all = []; }
  try { await loadOpenings(); } catch { /* names just stay blank */ }
  const list = $('my-game-list');
  list.innerHTML = '';
  const have = all.map((r) => ({ r, pgn: pgnOf(r), kind: resultKind(r), info: openingInfo(r, pgnOf(r) || ''), bot: botName(r) })).filter((x) => x.pgn);
  $('my-games').hidden = have.length === 0;
  $('no-my-games').hidden = have.length > 0;
  $('dl-games').hidden = have.length === 0;
  if (!have.length) return;
  $('dl-games').textContent = `Download all ${have.length} game${have.length === 1 ? '' : 's'} as a file`;

  // Filters
  const openings = new Map();
  for (const x of have) if (x.info.label) openings.set(x.info.label, (openings.get(x.info.label) || 0) + 1);
  const bots = [...new Set(have.map((x) => x.bot))];
  if (MY.opening !== 'all' && !openings.has(MY.opening)) MY.opening = 'all';
  if (MY.bot !== 'all' && !bots.includes(MY.bot)) MY.bot = 'all';
  const filtered = have.filter((x) => (MY.result === 'all' || x.kind === MY.result)
    && (MY.color === 'all' || (x.r.color === 'black' ? 'black' : 'white') === MY.color)
    && (MY.opening === 'all' || x.info.label === MY.opening)
    && (MY.bot === 'all' || x.bot === MY.bot));
  const dur = (r) => r.durationSec || 0;
  const bySort = {
    new: (p, q) => String(q.r.startedAt).localeCompare(String(p.r.startedAt)),
    long: (p, q) => dur(q.r) - dur(p.r),
    short: (p, q) => (dur(p.r) || 1e9) - (dur(q.r) || 1e9),
  };
  filtered.sort(bySort[MY.sort]);
  const total = filtered.length;
  const rows = MY.more ? filtered : filtered.slice(0, FIRST_SHOWN);

  const bar = el('div', 'listbar');
  const mk = (label, key, opts) => {
    const sel = el('select');
    sel.setAttribute('aria-label', label);
    if (MY[key] !== 'all' && key !== 'sort') sel.classList.add('on');
    for (const [v, t] of opts) { const o = el('option', '', t); o.value = v; if (MY[key] === v) o.selected = true; sel.appendChild(o); }
    sel.onchange = () => { MY[key] = sel.value; MY.more = false; showMyGames(); };
    return sel;
  };
  bar.appendChild(mk('Result', 'result', [['all', 'Any result'], ['win', 'Won'], ['loss', 'Lost'], ['draw', 'Draw'], ['open', 'Unfinished']]));
  bar.appendChild(mk('Color', 'color', [['all', 'Either color'], ['white', 'As White'], ['black', 'As Black']]));
  if (openings.size) bar.appendChild(mk('Opening', 'opening', [['all', 'Any opening'], ...[...openings].sort((p, q) => q[1] - p[1]).map(([n, c]) => [n, `${n} (${c})`])]));
  if (bots.length > 1) bar.appendChild(mk('Bot', 'bot', [['all', 'Any bot'], ...bots.map((n) => [n, n])]));
  bar.appendChild(mk('Sort', 'sort', [['new', 'Newest first'], ['long', 'Longest first'], ['short', 'Shortest first']]));
  list.appendChild(bar);

  const active = ['result', 'color', 'opening', 'bot'].some((k) => MY[k] !== 'all');
  const count = el('div', 'listcount', `${total === have.length ? total : `${total} of ${have.length}`} game${total === 1 ? '' : 's'}`);
  if (active) {
    const clear = el('button', 'linkbtn', 'Clear filters'); clear.type = 'button';
    clear.onclick = () => { Object.assign(MY, { result: 'all', color: 'all', opening: 'all', bot: 'all', more: false }); showMyGames(); };
    count.append(' · ', clear);
  }
  list.appendChild(count);

  // Choose which games to download: tick the ones you want (the filters above narrow the list), then save them as one file.
  const chooseBar = el('div', 'choosebar');
  if (!MY.choose) {
    const start = el('button', '', 'Select multiple'); start.type = 'button'; start.title = 'Tick several games, then download just those';
    start.onclick = () => { MY.choose = true; MY.more = true; showMyGames(); };
    chooseBar.appendChild(start);
  } else {
    const shownIds = filtered.map((x) => x.r.id);
    const nPicked = MY.picked.size;
    const all = el('button', 'linkbtn', `Tick all ${total} shown`); all.type = 'button';
    all.onclick = () => { for (const id of shownIds) MY.picked.add(id); showMyGames(); };
    const none = el('button', 'linkbtn', 'Clear ticks'); none.type = 'button';
    none.onclick = () => { MY.picked.clear(); showMyGames(); };
    const go = el('button', '', nPicked ? `Download ${nPicked} game${nPicked === 1 ? '' : 's'}` : 'Download ticked games'); go.type = 'button';
    go.disabled = nPicked === 0;
    go.onclick = () => { const recs = have.map((x) => x.r).filter((r) => MY.picked.has(r.id)); if (recs.length) downloadGames(recs); };
    const done = el('button', 'linkbtn', 'Done'); done.type = 'button';
    done.onclick = () => { MY.choose = false; MY.picked.clear(); showMyGames(); };
    chooseBar.append(all, none, go, done);
  }
  list.appendChild(chooseBar);

  const dayName = (d) => {
    const t = new Date(); const y = new Date(Date.now() - 864e5);
    return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday'
      : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  };
  let lastDay = '';
  for (const { r, pgn, kind, info, bot } of rows) {
    const when = new Date(r.startedAt);
    if (MY.sort === 'new' && when.toDateString() !== lastDay) { lastDay = when.toDateString(); list.appendChild(el('div', 'dayhead', dayName(when))); }
    const time = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const stamp = MY.sort === 'new' ? time : when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + time;
    const n = (r.events || []).filter((e) => e.type === 'move' && e.by === 'you').length;
    const side = r.color === 'black' ? 'black' : 'white';

    const row = el('div', 'grow ' + kind);
    const b = el('button', 'gbtn');
    b.appendChild(el('span', 'badge ' + kind, RESULT_WORD[kind]));
    const main = el('span', 'gmain');
    const title = el('span', 'gtitle');
    const me = r.player || 'You';
    const mine = el('span', 'who'); mine.append(el('i', 'pc ' + side), `${me} (${side === 'white' ? 'White' : 'Black'})`);
    const theirs = el('span', 'who'); theirs.append(el('i', 'pc ' + (side === 'white' ? 'black' : 'white')), `${bot} (${side === 'white' ? 'Black' : 'White'})`);
    title.append(mine, el('span', 'vs', 'vs'), theirs);
    main.appendChild(title);
    main.appendChild(el('span', 'gopen', openingLine(info)));
    b.appendChild(main);
    b.appendChild(el('span', 'gmeta', [stamp, n ? n + ' moves' : '', lengthText(r.durationSec)].filter(Boolean).join(' · ')));
    b.onclick = () => loadPgn(pgn, 'My game vs ' + bot + ' bot', r.color === 'black');
    const dl = el('button', 'dl1', 'Save'); dl.type = 'button'; dl.title = 'Download just this game as a file';
    dl.onclick = () => downloadOneGame(r);
    if (MY.choose) {
      const tick = el('input', 'pick'); tick.type = 'checkbox'; tick.checked = MY.picked.has(r.id);
      tick.setAttribute('aria-label', `Select the game on ${stamp}`);
      tick.onchange = () => { if (tick.checked) MY.picked.add(r.id); else MY.picked.delete(r.id); showMyGames(); };
      row.append(tick, b);
    } else row.append(b, dl);
    list.appendChild(row);
  }
  if (!total) list.appendChild(el('p', 'note small', 'No games match those filters.'));
  if (total > FIRST_SHOWN) {
    const more = el('button', 'linkbtn', MY.more ? 'Show fewer' : `Show ${total - FIRST_SHOWN} more game${total - FIRST_SHOWN === 1 ? '' : 's'}`);
    more.type = 'button';
    more.onclick = () => { MY.more = !MY.more; showMyGames(); };
    list.appendChild(more);
  }
}

function loadPgn(pgn, title, flip = false) {
  const game = new Chess();
  try {
    game.loadPgn(pgn);
  } catch (e) {
    return setMsg('That PGN could not be read: ' + e.message, true);
  }
  const moves = game.history({ verbose: true });
  if (!moves.length) return setMsg('That PGN has no moves.', true);
  const replay = new Chess();
  const fens = [replay.fen()];
  for (const m of moves) { replay.move(m.san); fens.push(replay.fen()); }

  state.runId++;
  Object.assign(state, { fens, moves, evals: new Array(fens.length).fill(null), labels: new Array(moves.length).fill(null), ply: 0, flipped: flip, title: title || 'Pasted game' });
  setMsg('');
  $('viewer').hidden = false;
  $('game-title').textContent = state.title;
  render();
  analyseAll(state.runId);
  $('viewer').scrollIntoView({ behavior: 'smooth' });
}

// ---------- engine analysis of every position ----------

async function analyseAll(runId) {
  if (!engine) return;
  const total = state.fens.length;
  for (let i = 0; i < total; i++) {
    if (runId !== state.runId) return;
    // Game-over positions have no legal moves; give them a fixed score instead of asking the engine.
    const over = new Chess(state.fens[i]);
    let res;
    if (over.isCheckmate()) res = { cp: null, mate: over.turn() === 'w' ? -0 : 0, pv: [], best: null, terminal: 'mate', whiteMated: over.turn() === 'w' };
    else if (over.isGameOver()) res = { cp: 0, mate: null, pv: [], best: null, terminal: 'draw' };
    else {
      try { res = await engine.analyse(state.fens[i], ANALYSIS_DEPTH); }
      catch (e) { $('progress').textContent = 'Engine error: ' + e.message; return; }
    }
    if (runId !== state.runId) return;
    state.evals[i] = res;
    if (i >= 1) {
      const m = state.moves[i - 1];
      state.labels[i - 1] = classify(state.evals[i - 1], res, m.from + m.to + (m.promotion || ''), m.color, state.fens[i - 1]);
    }
    renderGraph();
    $('progress').textContent = i + 1 < total ? `Analyzing… ${i + 1}/${total} positions` : 'Analysis complete.';
    renderMoves();
    if (i === state.ply) renderInfo();
  }
}

// ---------- rendering ----------

function evalText(res) {
  if (!res) return '…';
  if (res.terminal === 'mate') return res.whiteMated ? '0-1' : '1-0';
  if (res.terminal === 'draw') return '0.00';
  return formatScore(res);
}
function evalPawns(res) {
  if (!res) return 0;
  if (res.terminal === 'mate') return res.whiteMated ? -99 : 99;
  if (res.terminal === 'draw') return 0;
  return scoreToPawns(res);
}

function renderBoard() {
  const g = new Chess(state.fens[state.ply]);
  const last = state.ply > 0 ? state.moves[state.ply - 1] : null;
  const board = $('board');
  board.innerHTML = '';
  const ranks = state.flipped ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const files = state.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const bd = g.board(); // bd[0] = rank 8
  for (const r of ranks) {
    for (const f of files) {
      const name = 'abcdefgh'[f] + (r + 1);
      const sq = document.createElement('div');
      sq.className = 'sq ' + ((r + f) % 2 === 0 ? 'd' : 'l');
      if (last && (last.from === name || last.to === name)) sq.classList.add('hl');
      const p = bd[7 - r][f];
      if (p) {
        const span = document.createElement('span');
        span.className = 'piece-' + p.color;
        span.textContent = SOLID[p.type];
        sq.appendChild(span);
      }
      if (f === files[0]) { const c = document.createElement('i'); c.className = 'coord'; c.textContent = r + 1; c.style.left = '2px'; c.style.top = '0'; c.style.bottom = 'auto'; sq.appendChild(c); }
      if (r === ranks[7]) { const c = document.createElement('i'); c.className = 'coord'; c.textContent = 'abcdefgh'[f]; c.style.right = '2px'; c.style.left = 'auto'; sq.appendChild(c); }
      board.appendChild(sq);
    }
  }
}

function renderInfo() {
  const res = state.evals[state.ply];
  const m = state.ply > 0 ? state.moves[state.ply - 1] : null;
  const who = m ? `${Math.ceil(state.ply / 2)}${m.color === 'w' ? '.' : '...'} ${m.san}` : 'Starting position';
  let txt = `${who}  ·  eval ${evalText(res)}`;
  const lab = state.ply > 0 ? state.labels[state.ply - 1] : null;
  if (lab) {
    txt += `\n${LABEL_TEXT[lab.label]}`;
    if (lab.label !== 'best') {
      txt += lab.pawnsBehind ? ` (${lab.pawnsBehind.toFixed(1)} pawns behind the best move)` : ` (cost ${lab.loss.toFixed(0)} win-chance points)`;
      if (lab.engineBest) {
        try {
          const g0 = new Chess(state.fens[state.ply - 1]);
          const bm = g0.move({ from: lab.engineBest.slice(0, 2), to: lab.engineBest.slice(2, 4), promotion: lab.engineBest[4] });
          let bw = []; try { bw = describeMove(state.fens[state.ply - 1], lab.engineBest, state.moves[state.ply - 1].color).reasons; } catch { /* none */ }
          txt += `. A stronger idea was ${bm.san}${bw.length ? '. It ' + bw.join(' and ') : ''}`;
          const prev = state.evals[state.ply - 1], mv = state.moves[state.ply - 1];
          const why = explainPreferred({
            prevFen: state.fens[state.ply - 1], bestPv: prev && prev.pv, color: mv.color,
            playedUci: mv.from + mv.to + (mv.promotion || ''), playedPv: res && res.pv,
          });
          if (why) txt += `\n${why}`;
        } catch { /* ignore */ }
      }
    }
  }
  if (state.ply > 0) {
    try {
      const after = new Chess(state.fens[state.ply]);
      if (after.isStalemate()) {
        const before = new Chess(state.fens[state.ply - 1]);
        let mate = null;
        for (const mv of before.moves({ verbose: true })) { const t = new Chess(state.fens[state.ply - 1]); t.move(mv.san); if (t.isCheckmate()) { mate = mv.san; break; } }
        txt += `\nStalemate: ${after.turn() === 'w' ? 'White' : 'Black'} had no legal move and was not in check, so the game is a draw, not a win.${mate ? ` Checkmate was available: ${mate}.` : ''}`;
      }
    } catch { /* ignore */ }
  }
  if (res && res.best && res.pv.length) {
    try {
      const g = new Chess(state.fens[state.ply]);
      const line = [];
      for (const u of res.pv.slice(0, 6)) {
        const mv = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        line.push(mv.san);
      }
      txt += `\nEngine's line from here: ${line.join(' ')}`;
    } catch { /* ignore a bad pv */ }
  }
  if (m) { const mean = sanMeaning(state.fens[state.ply - 1], m.san); if (mean) txt += `
What this move means: ${mean}`; }
  $('position-info').textContent = txt;
  $('position-info').style.whiteSpace = 'pre-line';
  const pawns = Math.max(-8, Math.min(8, evalPawns(res)));
  $('evalfill').style.height = (50 + (pawns / 8) * 50) + '%';
}

function renderMoves() {
  const ol = $('moves');
  ol.innerHTML = '';
  for (let i = 0; i < state.moves.length; i += 2) {
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = i / 2 + 1 + '.';
    ol.appendChild(num);
    for (const j of [i, i + 1]) {
      if (j >= state.moves.length) { ol.appendChild(document.createElement('span')); continue; }
      const b = document.createElement('button');
      b.textContent = state.moves[j].san;
      const lab = state.labels[j];
      if (lab) {
        const mk = document.createElement('span');
        mk.className = 'mark ' + lab.label;
        mk.textContent = LABEL_MARK[lab.label];
        mk.title = LABEL_TEXT[lab.label];
        b.appendChild(mk);
      }
      const ev = document.createElement('span');
      ev.className = 'ev';
      ev.textContent = evalText(state.evals[j + 1]);
      b.appendChild(ev);
      if (j + 1 === state.ply) b.classList.add('cur');
      b.onclick = () => go(j + 1);
      ol.appendChild(b);
    }
  }
  const cur = ol.querySelector('.cur');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
}

function renderGraph() {
  const n = state.fens.length;
  const W = 400, H = 100;
  const x = (i) => (n > 1 ? (i / (n - 1)) * W : 0);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const cp = cpOf(state.evals[i]);
    if (cp === null) continue;
    pts.push([x(i), H - (winPct(cp) / 100) * H, i]);
  }
  let svg = `<rect width="${W}" height="${H}" fill="#2b2b2b"/>`;
  if (pts.length > 1) {
    const line = pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    svg += `<polygon points="${pts[0][0]},${H} ${line} ${pts[pts.length - 1][0]},${H}" fill="#e8e8e8"/>`;
  }
  svg += `<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#888" stroke-dasharray="3 3" stroke-width="1"/>`;
  const COL = { inaccuracy: '#e6b800', mistake: '#e67e22', blunder: '#d63031' };
  for (const p of pts) {
    const lab = p[2] > 0 ? state.labels[p[2] - 1] : null;
    if (lab && COL[lab.label]) svg += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="${COL[lab.label]}" stroke="#000" stroke-width=".6"/>`;
  }
  svg += `<line x1="${x(state.ply)}" x2="${x(state.ply)}" y1="0" y2="${H}" stroke="#3b9cff" stroke-width="1.5"/>`;
  $('graph').innerHTML = svg;
  renderSummary();
}

loadOpenings().then(() => { if (state.labels && state.labels.length) renderSummary(); }).catch(() => {});

function renderSummary() {
  const counts = { w: {}, b: {} };
  let any = false;
  state.labels.forEach((lab, i) => {
    if (!lab) return;
    any = true;
    const c = counts[state.moves[i].color];
    c[lab.label] = (c[lab.label] || 0) + 1;
  });
  if (!any) { $('summary').innerHTML = ''; return; }
  // Which named openings each side played, in order (a "Defense" is always Black's).
  const path = openingPath(state.fens, state.moves);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const side = (name, steps) => steps.length
    ? `<div><b>${name}:</b> ` + steps.map((x) => `${esc(x.name)} <span class="note small">(after ${Math.ceil(x.ply / 2)}${x.ply % 2 ? '.' : '...'} ${esc(x.san)})</span>`).join(' &rarr; ') + '</div>'
    : '';
  const openings = (path.w.length || path.b.length) ? `<div class="openpath">${side('White', path.w)}${side('Black', path.b)}</div>` : '';
  const row = (name, c) => `<tr><th>${name}</th>` + LABELS.map((l) => `<td class="mark ${l}" title="${LABEL_TEXT[l]}">${c[l] || 0}</td>`).join('') + '</tr>';
  const slips = biggestSlips();
  const slipHtml = slips.length ? '<div class="slips"><div class="slips-title">Biggest slips (tap to see the position)</div>' + slips.map((x) =>
    `<button type="button" class="slip" data-ply="${x.ply}"><b>${esc(x.who)}: move ${Math.ceil(x.ply / 2)}, ${esc(x.san)}</b> <span class="mark ${x.label}">${esc(LABEL_TEXT[x.label])}</span><span class="note small"> cost ${x.loss.toFixed(0)} points${x.better ? '. Better: ' + esc(x.better) : ''}</span></button>`).join('') + '</div>' : '';
  $('summary').innerHTML = '<table><tr><th></th>' + LABELS.map((l) => `<th>${LABEL_TEXT[l]}</th>`).join('') + '</tr>' + row('White', counts.w) + row('Black', counts.b) + '</table>' + slipHtml + openings;
  $('summary').querySelectorAll('.slip').forEach((b) => { b.onclick = () => go(Number(b.dataset.ply)); });
}

// The worst move for each side (or just yours, for a game played here), with the engine's better move.
function biggestSlips() {
  const mine = state.title.startsWith('My game') ? (state.flipped ? 'b' : 'w') : null;
  const out = [];
  for (const c of ['w', 'b']) {
    if (mine && c !== mine) continue;
    let best = null;
    state.labels.forEach((lab, i) => {
      if (!lab || state.moves[i].color !== c || !['mistake', 'blunder'].includes(lab.label)) return;
      if (!best || lab.loss > best.lab.loss) best = { lab, i };
    });
    if (!best) continue;
    let better = '';
    if (best.lab.engineBest) {
      try { better = new Chess(state.fens[best.i]).move({ from: best.lab.engineBest.slice(0, 2), to: best.lab.engineBest.slice(2, 4), promotion: best.lab.engineBest[4] }).san; } catch { /* none */ }
    }
    out.push({ ply: best.i + 1, san: state.moves[best.i].san, label: best.lab.label, loss: best.lab.loss, better, who: mine ? 'You' : (c === 'w' ? 'White' : 'Black') });
  }
  return out;
}

function render() { renderBoard(); renderInfo(); renderMoves(); renderGraph(); }

function go(ply) {
  state.ply = Math.max(0, Math.min(state.fens.length - 1, ply));
  render();
}

// ---------- wiring ----------

$('fetch').onclick = fetchGames;
$('username').addEventListener('keydown', (e) => { if (e.key === 'Enter') fetchGames(); });
$('load-pgn').onclick = () => loadPgn($('pgn').value.trim(), 'Pasted game');
$('graph').addEventListener('click', (e) => {
  const r = $('graph').getBoundingClientRect();
  go(Math.round(((e.clientX - r.left) / r.width) * (state.fens.length - 1)));
});
$('first').onclick = () => go(0);
$('prev').onclick = () => go(state.ply - 1);
$('next').onclick = () => go(state.ply + 1);
$('last').onclick = () => go(state.fens.length - 1);
$('flip').onclick = () => { state.flipped = !state.flipped; renderBoard(); };
document.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) || $('viewer').hidden) return;
  if (e.key === 'ArrowLeft') go(state.ply - 1);
  else if (e.key === 'ArrowRight') go(state.ply + 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(state.fens.length - 1);
});

function refreshTrainButton() {
  const b = $('dl-train');
  if (!b) return;
  const n = trainAttempts().length;
  b.hidden = n === 0;
  b.textContent = `Download my practice log (${n} attempt${n === 1 ? '' : 's'})`;
  b.onclick = () => downloadTrainLog();
}

function showTab(name) {
  $('play-tab').hidden = name !== 'play';
  $('review-tab').hidden = name !== 'review';
  $('drill-tab').hidden = name !== 'drill';
  $('progress-tab').hidden = name !== 'progress';
  $('finish-tab').hidden = name !== 'finish';
  $('midgame-tab').hidden = name !== 'midgame';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => { showTab(b.dataset.tab); if (b.dataset.tab === 'review') { showMyGames(); refreshProfileNote(); refreshTrainButton(); } }; });
showMyGames();

startEngine();
initDrill({
  getEngine: () => engine,
  // After an opening practice ends, carry on from that position in a normal game against the bot.
  onPlayOn: (moves, color) => { showTab('play'); startFromMoves(moves, color); },
});
initTraps({ getEngine: () => engine });
initFinish({ getEngine: () => engine });
initMidgame({ getEngine: () => engine });
mountTracks(document.getElementById('mid-tracks'), { kind: 'mid', getEngine: () => engine });
mountTracks(document.getElementById('finish-tracks'), { kind: 'finish', getEngine: () => engine });
initSubtabs(document.getElementById('midgame-tab'));
initSubtabs(document.getElementById('finish-tab'));
initProgress();
initProfile();
initPlay({
  getEngine: () => engine,
  onReview: (pgn, title, flip) => { showTab('review'); loadPgn(pgn, title, flip); },
});

// Work offline after the first visit (only on the stand-alone site, not inside claude.ai).
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !(window.claude && window.claude.use)) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* offline mode is optional */ });
}
