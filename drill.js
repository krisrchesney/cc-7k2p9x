import { Chess } from './vendor/chess.js';
import { drawBoard } from './board.js';
import { loadOpenings, searchOpenings, bookMoves } from './openings.js';
import { cpOf } from './feedback.js';
import { REPERTOIRE, LEVELS as REP_LEVELS } from './repertoire.js';
import { saveDrill, newDrillId, loadAllDrills } from './gamelog.js';
import { loadSettings } from './explain.js';
import { schedule, status, keyFor } from './srs.js';

const $ = (id) => document.getElementById(id);
const PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

const D = {
  opening: null, game: null, color: 'w', idx: 0, slips: 0, done: false,
  selected: null, targets: [], last: null, hintLevel: 0, flipped: false, timer: null,
};

const filter = { color: 'all', level: 'all' };
const LEVEL_NAME = Object.fromEntries(REP_LEVELS);

// Review schedule for the current player, from their saved practice runs.
let SCHED = new Map();
let schedReq = 0;
export async function refreshSchedule() {
  const my = ++schedReq;
  let all = [];
  try { all = await loadAllDrills(); } catch { all = []; }
  if (my !== schedReq) return;
  const name = (loadSettings().name || '').trim().toLowerCase();
  SCHED = schedule(all.filter((d) => String(d.player || '').trim().toLowerCase() === name));
  renderCards();
}

function renderDue() {
  const box = $('rep-due');
  if (!box) return;
  box.innerHTML = '';
  const due = REPERTOIRE.map((r) => ({ r, s: SCHED.get(keyFor(r.name, r.color)) }))
    .filter((x) => x.s && status(x.s).state === 'due')
    .sort((a, b) => a.s.due - b.s.due);
  box.hidden = !due.length;
  if (!due.length) return;
  const h = document.createElement('div');
  h.className = 'due-title';
  h.textContent = `Time to review (${due.length})`;
  const sub = document.createElement('p');
  sub.className = 'note small';
  sub.textContent = 'Openings you practised before. A clean run (no slips, no hints) pushes the next review further away.';
  box.append(h, sub);
  const row = document.createElement('div');
  row.className = 'due-row';
  for (const { r } of due.slice(0, 6)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${r.name} (${r.color === 'w' ? 'White' : 'Black'})`;
    b.onclick = () => startWith({ eco: r.eco, name: r.name, sans: r.moves, plan: r.plan, watch: r.watch }, r.color);
    row.appendChild(b);
  }
  box.appendChild(row);
}

function renderCards() {
  renderDue();
  const grid = $('rep-grid');
  grid.innerHTML = '';
  let shown = 0;
  for (const color of ['w', 'b']) {
    if (filter.color !== 'all' && filter.color !== color) continue;
    const items = REPERTOIRE.filter((r) => r.color === color && (filter.level === 'all' || r.level === filter.level));
    if (!items.length) continue;
    const h = document.createElement('h3');
    h.className = 'rep-head';
    h.textContent = color === 'w' ? 'Playing White' : 'Playing Black';
    grid.appendChild(h);
    const wrap = document.createElement('div');
    wrap.className = 'rep-grid';
    items.sort((a, b) => REP_LEVELS.findIndex((l) => l[0] === a.level) - REP_LEVELS.findIndex((l) => l[0] === b.level));
    for (const r of items) {
      const card = document.createElement('article');
      card.className = 'rep-card';
      const top = document.createElement('div');
      top.className = 'rep-top';
      const name = document.createElement('div');
      name.className = 'rep-name';
      name.textContent = r.name;
      const tags = document.createElement('div');
      tags.className = 'rep-tags';
      const st = status(SCHED.get(keyFor(r.name, r.color)));
      for (const [cls, txt] of [['lvl ' + r.level, LEVEL_NAME[r.level]], ['style', r.style], ['srs ' + st.state, st.text]]) {
        const t = document.createElement('span');
        t.className = 'tag ' + cls;
        t.textContent = txt;
        tags.appendChild(t);
      }
      top.append(name, tags);
      const blurb = document.createElement('p');
      blurb.className = 'rep-blurb';
      blurb.textContent = r.blurb;
      let planEl = null;
      if (r.plan) {
        planEl = document.createElement('p');
        planEl.className = 'rep-plan';
        const b = document.createElement('b');
        b.textContent = 'Aim: ';
        planEl.append(b, document.createTextNode(r.plan));
      }
      const line = document.createElement('div');
      line.className = 'rep-line';
      line.textContent = r.moves.slice(0, 8).map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + m).join(' ') + (r.moves.length > 8 ? ' …' : '');
      const go = document.createElement('button');
      go.className = 'primary';
      go.textContent = 'Practice this';
      go.onclick = () => startWith({ eco: r.eco, name: r.name, sans: r.moves, plan: r.plan, watch: r.watch }, r.color);
      card.append(top, blurb, ...(planEl ? [planEl] : []), line, go);
      wrap.appendChild(card);
      shown++;
    }
    grid.appendChild(wrap);
  }
  if (!shown) grid.textContent = 'No openings match these filters.';
}

function wireFilter(id, key) {
  $(id).querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      filter[key] = b.dataset.v;
      $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      renderCards();
    };
  });
}

// 'line': the opponent always plays the main line. 'variations': it picks among sound common replies.
let mode = 'line';
let getEngine = () => null;
let onPlayOn = () => {};

export function initDrill(opts = {}) {
  if (opts.getEngine) getEngine = opts.getEngine;
  if (opts.onPlayOn) onPlayOn = opts.onPlayOn;
  renderCards();
  refreshSchedule();
  document.querySelector('[data-tab="drill"]')?.addEventListener('click', refreshSchedule);
  wireFilter('f-color', 'color');
  wireFilter('f-level', 'level');
  $('f-mode').querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      mode = b.dataset.v;
      $('f-mode').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      $('mode-note').textContent = mode === 'variations'
        ? 'The opponent picks among common replies from the opening book. Any sound book move is accepted from you, and the app explains when a move is not.'
        : 'The opponent always plays the same main line. Learn the moves first.';
    };
  });
  $('drill-playon').onclick = () => { if (D.game) onPlayOn(D.game.history(), D.color); };
  loadOpenings().then(() => fillList()).catch(() => { $('drill-msg').textContent = 'Opening data could not be loaded.'; });
  $('drill-search').addEventListener('input', fillList);
  $('drill-start').onclick = start;
  $('drill-hint').onclick = hint;
  $('drill-restart').onclick = () => { if (lastStart) startWith(lastStart.opening, lastStart.color); };
}

function fillList() {
  const sel = $('drill-list');
  sel.innerHTML = '';
  const found = searchOpenings($('drill-search').value, 120);
  for (const o of found) {
    const opt = document.createElement('option');
    opt.value = String(o.eco + '|' + o.name);
    opt.textContent = `${o.name} (${Math.ceil(o.sans.length / 2)} moves)`;
    opt._o = o;
    sel.appendChild(opt);
  }
  if (found.length) sel.selectedIndex = 0;
  $('drill-count').textContent = found.length ? `${found.length} shown${found.length === 120 ? ' (type to narrow)' : ''}` : 'No match.';
}

function start() {
  const opt = $('drill-list').selectedOptions[0];
  if (!opt) return;
  startWith(opt._o, $('drill-color').value);
}

// Save the drill attempt (finished, or given up part-way) so progress can be tracked.
function finalizeDrill(completed) {
  const r = D.rec;
  if (!r || r.saved) return;
  if (!completed && !D.slips && D.idx < 2) return; // opened and left without really trying
  r.saved = true;
  r.completed = completed;
  r.slips = D.slips; r.hints = D.hints;
  r.mode = D.mode; r.deviations = (D.deviations || []).length; r.endedOffLine = !D.onLine;
  r.studentDeviations = (D.deviations || []).filter((x) => x.byStudent).length;
  r.perfect = completed && D.slips === 0 && D.hints === 0 && !r.studentDeviations;
  r.endedAt = new Date().toISOString();
  r.durationSec = Math.round((Date.now() - Date.parse(r.startedAt)) / 1000);
  const { saved, ...out } = r;
  Promise.resolve(saveDrill(out)).then(() => refreshSchedule());
}

let lastStart = null;
function startWith(opening, color) {
  finalizeDrill(false); // an attempt left unfinished
  D.run = (D.run || 0) + 1; // lets old asynchronous work notice it is out of date
  D.mode = mode; D.onLine = true; D.deviations = []; D.busy = false; D.vet = new Map(); D.hintSq = null;
  D.hints = 0;
  D.rec = { id: newDrillId(), player: loadSettings().name || '', opening: opening.name, eco: opening.eco || '', color: color === 'w' ? 'white' : 'black', startedAt: new Date().toISOString(), moves: opening.sans.length };
  lastStart = { opening, color };
  clearTimeout(D.timer);
  D.opening = opening;
  D.color = color;
  D.game = new Chess();
  D.idx = 0; D.slips = 0; D.done = false; D.selected = null; D.targets = []; D.last = null; D.hintLevel = 0;
  D.flipped = D.color === 'b';
  $('drill-area').hidden = false;
  $('drill-title').textContent = `${D.opening.name}${D.mode === 'variations' ? ' · with variations' : ''}`;
  $('drill-playon').hidden = true;
  $('drill-msg').textContent = D.color === 'w' ? 'Your move. Play the opening moves from memory.' : 'The line begins. Watch, then play your reply.';
  $('drill-hintbox').textContent = '';
  $('drill-plan').textContent = '';
  $('drill-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
  step();
}

// Advance until it is the user's turn.
function step() {
  D.hintSq = null;
  return D.mode === 'variations' ? stepVariations() : stepLine();
}

// Main-line mode: the bot plays the line's moves for the other side.
function stepLine() {
  if (D.idx >= D.opening.sans.length) return finish();
  if (D.game.turn() !== D.color) {
    render();
    D.timer = setTimeout(() => {
      const m = D.game.move(D.opening.sans[D.idx]);
      D.idx++;
      D.last = { from: m.from, to: m.to };
      step();
    }, 600);
  } else {
    D.hintLevel = 0;
    render();
  }
}

// How good each candidate move is for the side to move, in pawns (engine, depth 8). Cached per position.
async function vetMoves(fen, sans) {
  const eng = getEngine();
  const out = D.vet.get(fen) || new Map();
  const sign = new Chess(fen).turn() === 'w' ? 1 : -1;
  for (const san of sans) {
    if (out.has(san)) continue;
    if (!eng) { out.set(san, 0); continue; }
    try {
      const g = new Chess(fen);
      g.move(san);
      if (g.isCheckmate()) { out.set(san, 20); continue; }
      const r = await eng.analyse(g.fen(), 8);
      const c = cpOf(r);
      out.set(san, c === null ? 0 : Math.max(-20, Math.min(20, (sign * c) / 100)));
    } catch { out.set(san, 0); }
  }
  D.vet.set(fen, out);
  return out;
}

// The opponent's reply in variations mode: usually the main line, otherwise a sound common book move.
async function chooseReply() {
  const fen = D.game.fen();
  const lineMove = D.onLine ? D.opening.sans[D.idx] : null;
  const book = bookMoves(fen).slice(0, 6);
  const weights = new Map(book.map((b) => [b.san, Math.sqrt(b.count)]));
  if (lineMove && !weights.has(lineMove)) weights.set(lineMove, 1);
  if (!weights.size) return null; // out of the book
  const vet = await vetMoves(fen, [...weights.keys()]);
  const best = Math.max(...vet.values());
  for (const san of [...weights.keys()]) if (san !== lineMove && best - (vet.get(san) ?? best) > 0.8) weights.delete(san); // no blunders
  if (lineMove && (weights.size === 1 || Math.random() < 0.5)) return lineMove;
  const others = [...weights].filter(([s]) => s !== lineMove);
  const pool = others.length ? others : [...weights];
  let r = Math.random() * pool.reduce((a, [, w]) => a + w, 0);
  for (const [san, w] of pool) { r -= w; if (r <= 0) return san; }
  return pool[0][0];
}

async function stepVariations() {
  const my = D.run;
  await loadOpenings();
  if (my !== D.run) return;
  if (D.onLine && D.idx >= D.opening.sans.length) return finish();
  if (D.game.turn() !== D.color) {
    D.busy = true;
    render();
    const started = Date.now();
    let san = null;
    try { san = await chooseReply(); } catch { san = null; }
    const wait = 600 - (Date.now() - started);
    if (wait > 0) await new Promise((r) => { D.timer = setTimeout(r, wait); });
    if (my !== D.run) return;
    if (!san) { D.busy = false; return endOfBook(); }
    const lineMove = D.onLine ? D.opening.sans[D.idx] : null;
    const m = D.game.move(san);
    D.last = { from: m.from, to: m.to };
    if (D.onLine) {
      if (san === lineMove) D.idx++;
      else {
        D.onLine = false;
        D.deviations.push({ ply: D.game.history().length, played: san, mainLine: lineMove });
        $('drill-msg').textContent = `The opponent left the main line: it played ${san} instead of ${lineMove}. Now find a sound book move.`;
      }
    }
    D.busy = false;
    return stepVariations();
  }
  D.hintLevel = 0;
  if (!D.onLine && bookMoves(D.game.fen()).length === 0) return endOfBook();
  D.busy = false;
  render();
}

function showPlan() {
  const o = D.opening;
  $('drill-plan').textContent = o.plan ? `What you are aiming for: ${o.plan}${o.watch ? `\nWatch out: ${o.watch}` : ''}` : '';
}

function finish() {
  D.done = true;
  D.busy = false;
  finalizeDrill(true);
  render();
  const full = D.opening.sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + s).join(' ');
  $('drill-msg').textContent = (D.slips === 0 ? 'Perfect, no slips! ' : `Line complete with ${D.slips} slip${D.slips > 1 ? 's' : ''}. `) +
    `Full line: ${full}. Press Restart to try again, play on against the bot, or pick another opening.`;
  showPlan(); // what the opening is for, so the moves mean something
}

// Variations mode ends when no named opening continues from the position.
function endOfBook() {
  D.done = true;
  D.busy = false;
  finalizeDrill(true);
  render();
  const n = D.deviations.length;
  $('drill-msg').textContent = 'You reached the end of the opening book: no named opening continues from here. ' +
    (n ? `The opponent varied ${n} time${n > 1 ? 's' : ''}. ` : '') +
    (D.slips === 0 ? 'No slips.' : `${D.slips} slip${D.slips > 1 ? 's' : ''}.`) +
    ' You can play on against the bot from this position.';
  showPlan();
}

function onSquare(name) {
  if (D.done || D.busy || !D.game || D.game.turn() !== D.color) return;
  const piece = D.game.get(name);
  if (D.selected && D.targets.includes(name)) return attempt(D.selected, name);
  if (piece && piece.color === D.color) {
    D.selected = name;
    D.targets = D.game.moves({ square: name, verbose: true }).map((m) => m.to);
  } else { D.selected = null; D.targets = []; }
  render();
}

async function attempt(from, to) {
  D.selected = null; D.targets = [];
  const fenBefore = D.game.fen();
  const cand = D.game.moves({ verbose: true }).find((x) => x.from === from && x.to === to);
  if (!cand) return render();
  const san = cand.san;
  const play = () => {
    const m = D.game.move({ from, to, promotion: 'q' });
    D.last = { from: m.from, to: m.to };
    D.busy = false;
    $('drill-hintbox').textContent = '';
    step();
  };
  const reject = (text) => { D.slips++; D.busy = false; $('drill-msg').textContent = text; render(); };
  const lineMove = D.onLine ? D.opening.sans[D.idx] : null;
  if (san === lineMove) { D.idx++; $('drill-msg').textContent = `Correct: ${san}.`; return play(); }
  if (D.mode === 'line') return reject(`${san} is not the move in this line. Try another move, or press Hint.`);

  // Variations mode: any sound book move is fine, even if it is not the main line.
  await loadOpenings();
  const book = bookMoves(fenBefore);
  if (!book.some((b) => b.san === san)) {
    const top = book.slice(0, 3).map((b) => b.san).join(', ');
    return reject(D.onLine ? `${san} is not the move in the main line. Try another move, or press Hint.`
      : `${san} is not a known book move here.${top ? ` Book moves: ${top}.` : ''} Try again, or press Hint.`);
  }
  D.busy = true;
  render();
  const my = D.run;
  const vet = await vetMoves(fenBefore, [...new Set([...book.slice(0, 6).map((b) => b.san), san])]);
  if (my !== D.run) return;
  const best = Math.max(...vet.values());
  const mine = vet.get(san) ?? best;
  if (best - mine > 0.8) {
    return reject(`${san} is a named book move, but the engine rates it clearly weaker here (about ${(best - mine).toFixed(1)} pawns worse than the best book move). Try another, or press Hint.`);
  }
  if (D.onLine) {
    D.onLine = false;
    D.deviations.push({ ply: D.game.history().length + 1, played: san, mainLine: lineMove, byStudent: true });
    $('drill-msg').textContent = `${san} is a sound book move, but not the main line (${lineMove}). You are now off the main line, and this run will not count as a clean review of ${D.opening.name}.`;
  } else {
    $('drill-msg').textContent = `Good: ${san} is a sound book move.`;
  }
  return play();
}

// The move to hint at: the main-line move while on the line, otherwise the best-rated book move.
async function hintSan() {
  if (D.mode === 'line' || D.onLine) return D.opening.sans[D.idx];
  const fen = D.game.fen();
  const sans = bookMoves(fen).slice(0, 6).map((b) => b.san);
  if (!sans.length) return null;
  const vet = await vetMoves(fen, sans);
  let best = sans[0], bv = -99;
  for (const s of sans) if ((vet.get(s) ?? -99) > bv) { bv = vet.get(s); best = s; }
  return best;
}

async function hint() {
  if (D.done || D.busy || !D.game || D.game.turn() !== D.color) return;
  const want = await hintSan();
  if (!want) return;
  const mv = D.game.moves({ verbose: true }).find((m) => m.san === want);
  if (!mv) return;
  D.hints++;
  if (D.hintLevel === 0) {
    D.hintLevel = 1;
    $('drill-hintbox').textContent = `Hint 1: think about moving your ${PIECE_NAME[mv.piece]}. Press Hint again for the exact move.`;
  } else {
    D.hintLevel = 2;
    D.hintSq = [mv.from, mv.to];
    $('drill-hintbox').textContent = `Hint 2: play ${mv.san}.`;
  }
  render();
}

function render() {
  if (!D.game) return;
  drawBoard($('drill-board'), { fen: D.game.fen(), flipped: D.flipped, last: D.last, selected: D.selected, targets: D.targets, hint: D.hintLevel === 2 && !D.done ? D.hintSq : null, onSquare });
  $('drill-progress').textContent = D.mode === 'variations' && !D.onLine
    ? 'Off the main line: stay inside the opening book with sound moves.'
    : `Move ${Math.min(D.idx + 1, D.opening.sans.length)} of ${D.opening.sans.length} in the main line${D.mode === 'variations' ? ' (the opponent may vary)' : ''}`;
  $('drill-hint').disabled = D.done || D.busy || D.game.turn() !== D.color;
  $('drill-playon').hidden = !D.done;
}
