// Opening traps: learn how each one works, spot it from the victim's side, and set it from the trapper's side.
// Data is in data/traps.json (every line there is checked to be legal and to end the way it says).
import { Chess } from './vendor/chess.js';
import { LessonBoard, tryMove, animOf } from './lessonboard.js';
import { cpOf } from './feedback.js';
import { startAttempt, endAttempt } from './trainlog.js';

const $ = (id) => document.getElementById(id);
const KEY = 'chesscoach.traps';
const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

let TRAPS = [];
let getEngine = () => null;
let board = null;
const S = { att: null, trap: null, mode: 'watch', idx: 0, game: null, busy: false, run: 0, done: false, last: null, hintLevel: 0, hintSq: null, slips: 0 };

// What the player has done, kept in this browser only: { id: { spot: true, set: true } }
function loadProg() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } }
function saveProg(id, field) {
  try { const p = loadProg(); p[id] = { ...(p[id] || {}), [field]: true }; localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* optional */ }
  renderGrid();
}

export async function initTraps(opts = {}) {
  if (opts.getEngine) getEngine = opts.getEngine;
  try {
    const res = await fetch('data/traps.json');
    TRAPS = await res.json();
  } catch { TRAPS = []; }
  board = new LessonBoard($('trap-board'), onMove);
  renderGrid();
  document.querySelectorAll('#trap-modes button').forEach((b) => { b.onclick = () => setMode(b.dataset.v); });
  $('trap-next').onclick = watchNext;
  $('trap-back').onclick = watchBack;
  $('trap-restart').onclick = () => startMode();
  $('trap-hint').onclick = hint;
  $('trap-close').onclick = () => { endAttempt(S.att, 'left'); $('trap-area').hidden = true; S.run++; clearTimeout(S.timer); $('traps-section').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
}

function renderGrid() {
  const grid = $('trap-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const prog = loadProg();
  const order = { beginner: 0, improving: 1 };
  for (const t of [...TRAPS].sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9))) {
    const card = document.createElement('article');
    card.className = 'rep-card';
    const name = document.createElement('div'); name.className = 'rep-name'; name.textContent = t.name;
    const tags = document.createElement('div'); tags.className = 'rep-tags';
    const mk = (cls, txt) => { const s = document.createElement('span'); s.className = 'tag ' + cls; s.textContent = txt; tags.appendChild(s); };
    mk('lvl ' + t.level, t.level === 'beginner' ? 'Beginner' : 'Improving');
    mk('style', t.opening);
    const p = prog[t.id] || {};
    if (p.spot) mk('srs later', 'Spotted');
    if (p.set) mk('srs later', 'Set it');
    const blurb = document.createElement('p'); blurb.className = 'rep-blurb'; blurb.textContent = t.intro;
    const who = document.createElement('p'); who.className = 'rep-plan';
    const b = document.createElement('b'); b.textContent = t.victim === 'w' ? 'The trap is for White. ' : 'The trap is for Black. ';
    who.append(b, document.createTextNode(t.result + '.'));
    const go = document.createElement('button'); go.className = 'primary'; go.textContent = 'Learn this trap';
    go.onclick = () => openTrap(t.id);
    card.append(name, tags, blurb, who, go);
    grid.appendChild(card);
  }
}

function openTrap(id) {
  S.trap = TRAPS.find((t) => t.id === id);
  if (!S.trap) return;
  $('trap-area').hidden = false;
  $('trap-title').textContent = S.trap.name + ' · ' + S.trap.opening;
  setMode('watch');
  $('trap-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function setMode(m) {
  S.mode = m;
  document.querySelectorAll('#trap-modes button').forEach((b) => b.classList.toggle('on', b.dataset.v === m));
  startMode();
}

function startMode() {
  const t = S.trap;
  if (!t) return;
  S.run++; clearTimeout(S.timer);
  S.busy = false; S.done = false; S.slips = 0; S.hintLevel = 0; S.hintSq = null; S.last = null;
  S.att = startAttempt('trap', t.id, { mode: S.mode, victim: t.victim });
  $('trap-hintbox').textContent = '';
  const victim = t.victim, trapper = victim === 'w' ? 'b' : 'w';
  if (S.mode === 'watch') {
    S.game = new Chess(); S.idx = 0;
    $('trap-msg').textContent = t.intro;
    $('trap-notes').textContent = 'Press Next to step through the moves.';
    drawWatch(null);
  } else if (S.mode === 'spot') {
    S.game = new Chess();
    for (let i = 0; i < t.trigger; i++) S.game.move(t.moves[i]);
    S.idx = t.trigger;
    $('trap-msg').textContent = t.spot;
    $('trap-notes').textContent = '';
    drawPlay(victim);
  } else {
    S.game = new Chess(); S.idx = 0;
    $('trap-msg').textContent = `You are ${trapper === 'w' ? 'White' : 'Black'} and you want to set this trap. Play the moves from memory; the other side plays into it.`;
    $('trap-notes').textContent = '';
    advanceSet();
  }
  updateButtons();
}

// Watch and Spot show the board from the victim's side; Set shows it from the trapper's side.
function flipped() { return S.mode === 'set' ? S.trap.victim === 'w' : S.trap.victim === 'b'; }

function drawWatch(m) {
  board.show({ fen: S.game.fen(), side: null, flipped: flipped(), last: S.last, anim: animOf(m) });
}
function drawPlay(side, m) {
  board.show({ fen: S.game.fen(), side, flipped: flipped(), last: S.last, hint: S.hintSq, anim: animOf(m) });
}

function updateButtons() {
  const watch = S.mode === 'watch';
  $('trap-next').hidden = !watch; $('trap-back').hidden = !watch;
  $('trap-hint').hidden = watch;
  $('trap-back').disabled = S.idx === 0;
  $('trap-next').disabled = S.idx >= S.trap.moves.length;
  $('trap-hint').disabled = S.done || S.busy;
  $('trap-progress').textContent = watch ? `Move ${S.idx} of ${S.trap.moves.length}` : '';
}

// ---- Watch: step forward and back with a note for each move ----
function moveLabel(i) { return `${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '...'} ${S.trap.moves[i]}`; }

function watchNext() {
  const t = S.trap;
  if (S.idx >= t.moves.length) return;
  const m = S.game.move(t.moves[S.idx]);
  S.last = { from: m.from, to: m.to };
  const note = t.notes[String(S.idx)];
  $('trap-notes').textContent = `${moveLabel(S.idx)}${note ? ': ' + note : ''}`;
  S.idx++;
  if (S.att) S.att.moves++;
  drawWatch(m);
  if (S.idx >= t.moves.length) {
    endAttempt(S.att, 'watched');
    $('trap-msg').textContent = `${t.result}. How to avoid it: ${t.avoid}`;
    $('trap-notes').textContent += `\n\nLesson: ${t.lesson}`;
  }
  updateButtons();
}

function watchBack() {
  if (S.idx === 0) return;
  S.game.undo(); S.idx--;
  const h = S.game.history({ verbose: true });
  const last = h[h.length - 1];
  S.last = last ? { from: last.from, to: last.to } : null;
  const note = S.idx > 0 ? S.trap.notes[String(S.idx - 1)] : '';
  $('trap-notes').textContent = S.idx > 0 ? `${moveLabel(S.idx - 1)}${note ? ': ' + note : ''}` : 'Press Next to step through the moves.';
  $('trap-msg').textContent = S.trap.intro;
  drawWatch(null);
  updateButtons();
}

// ---- Spot it: the player is the victim at the key moment ----
async function onMove(from, to) {
  if (S.done || S.busy) return;
  const t = S.trap;
  const cand = S.game.moves({ verbose: true }).find((x) => x.from === from && x.to === to);
  if (!cand) return;
  if (S.mode === 'spot') return attemptSpot(cand);
  if (S.mode === 'set') return attemptSet(cand);
}

async function attemptSpot(cand) {
  const t = S.trap;
  const san = cand.san;
  const bait = t.moves[t.trigger];
  if (san === bait) {
    S.busy = true;
    const m = S.game.move(san);
    S.last = { from: m.from, to: m.to };
    S.att.tries++; S.att.moves++;
    endAttempt(S.att, 'caught', { played: san });
    $('trap-msg').textContent = `Caught! ${san} is the trap move.`;
    drawPlay(null, m);
    return playRest(t.trigger + 1, true);
  }
  let ok = t.safe.includes(san), why = '';
  if (!ok) {
    S.busy = true; $('trap-msg').textContent = 'Checking…'; drawPlay(null);
    const my = S.run;
    const check = await engineCheck(san, bait);
    if (my !== S.run) return;
    S.busy = false;
    if (check === null) ok = true; // no engine: it is not the trap move, so accept it
    else { ok = check.ok; why = check.text; }
  }
  if (!ok) {
    S.slips++; S.att.tries++; S.att.wrong.push(san);
    $('trap-msg').textContent = `${san} does not fall for this trap, but it ${why || 'gives something up'}. Try another move, or press Hint.`;
    drawPlay(S.trap.victim);
    return;
  }
  S.done = true; S.busy = false;
  const m = S.game.move(san);
  S.last = { from: m.from, to: m.to };
  $('trap-msg').textContent = `Well spotted: ${san} avoids it. ${t.avoid}`;
  $('trap-notes').textContent = `Lesson: ${t.lesson}`;
  drawPlay(null, m);
  S.att.tries++; S.att.moves++;
  endAttempt(S.att, 'avoided', { played: san });
  saveProg(t.id, 'spot');
  updateButtons();
}

// Is the player's own move at least reasonable? Compare with the trap move using the engine (white-view score).
async function engineCheck(san, bait) {
  const eng = getEngine();
  if (!eng) return null;
  try {
    const fen = S.game.fen();
    const victim = S.trap.victim;
    const sign = victim === 'w' ? 1 : -1;
    const g = new Chess(fen); g.move(san);
    if (g.isCheckmate()) return { ok: true, text: '' };
    const mine = cpOf(await eng.analyse(g.fen(), 9));
    if (mine === null) return null;
    const mineP = Math.max(-20, Math.min(20, (sign * mine) / 100));
    if (mineP >= -1.2) return { ok: true, text: '' };
    return { ok: false, text: mineP <= -19 ? 'allows checkmate' : `loses about ${Math.abs(mineP).toFixed(1)} pawns` };
  } catch { return null; }
}

// After the player falls for it: play the rest of the line with a note on each move.
function playRest(from, caught) {
  const t = S.trap;
  const my = S.run;
  const step = (i) => {
    if (my !== S.run) return;
    if (i >= t.moves.length) {
      S.done = true; S.busy = false;
      $('trap-msg').textContent = `${caught ? 'The trap worked on you. ' : ''}${t.result}. ${t.avoid}`;
      $('trap-notes').textContent = `Lesson: ${t.lesson}`;
      updateButtons();
      return;
    }
    const m = S.game.move(t.moves[i]);
    S.last = { from: m.from, to: m.to };
    const note = t.notes[String(i)];
    $('trap-notes').textContent = `${moveLabel(i)}${note ? ': ' + note : ''}`;
    drawPlay(null, m);
    S.timer = setTimeout(() => step(i + 1), 1700);
  };
  S.timer = setTimeout(() => step(from), 1200);
}

// ---- Set it: the player is the trapper and plays the trap moves; the other side's moves are played for them ----
function trapperColor() { return S.trap.victim === 'w' ? 'b' : 'w'; }

function advanceSet() {
  const t = S.trap;
  const my = S.run;
  if (S.idx >= t.moves.length) {
    S.done = true; S.busy = false;
    $('trap-msg').textContent = `You set the trap. ${t.result}. ${t.lesson}`;
    drawPlay(null);
    endAttempt(S.att, 'set');
    saveProg(t.id, 'set');
    updateButtons();
    return;
  }
  if (S.game.turn() === trapperColor()) { S.busy = false; drawPlay(trapperColor()); updateButtons(); return; }
  S.busy = true;
  drawPlay(null);
  S.timer = setTimeout(() => {
    if (my !== S.run) return;
    const m = S.game.move(t.moves[S.idx]);
    S.last = { from: m.from, to: m.to };
    const note = t.notes[String(S.idx)];
    if (note) $('trap-notes').textContent = `${moveLabel(S.idx)}: ${note}`;
    S.idx++;
    drawPlay(null, m);
    advanceSet();
  }, 650);
}

function attemptSet(cand) {
  const t = S.trap;
  const want = t.moves[S.idx];
  if (cand.san !== want) {
    S.slips++; S.att.tries++; S.att.wrong.push(cand.san);
    $('trap-msg').textContent = `${cand.san} is not the trap move. Try again, or press Hint.`;
    drawPlay(trapperColor());
    return;
  }
  const m = S.game.move(want);
  S.att.moves++;
  S.last = { from: m.from, to: m.to };
  const note = t.notes[String(S.idx)];
  $('trap-notes').textContent = `${moveLabel(S.idx)}${note ? ': ' + note : ''}`;
  $('trap-msg').textContent = `Correct: ${want}.`;
  $('trap-hintbox').textContent = '';
  S.hintLevel = 0; S.hintSq = null;
  S.idx++;
  drawPlay(null, m);
  advanceSet();
}

function hint() {
  const t = S.trap;
  if (S.done || S.busy) return;
  if (S.att) S.att.hints++;
  if (S.mode === 'spot') {
    const safe = t.safe[0];
    const mv = S.game.moves({ verbose: true }).find((m) => m.san === safe);
    if (S.hintLevel === 0) { S.hintLevel = 1; $('trap-hintbox').textContent = 'Hint 1: look at what the other side is aiming at, and at which of your squares is weakest.'; }
    else if (mv) { S.hintLevel = 2; S.hintSq = [mv.from, mv.to]; $('trap-hintbox').textContent = `Hint 2: ${safe} avoids the trap.`; drawPlay(t.victim); }
  } else if (S.mode === 'set') {
    const want = t.moves[S.idx];
    const mv = S.game.moves({ verbose: true }).find((m) => m.san === want);
    if (!mv) return;
    if (S.hintLevel === 0) { S.hintLevel = 1; $('trap-hintbox').textContent = `Hint 1: move your ${PIECE[mv.piece]}. Press Hint again for the exact move.`; }
    else { S.hintLevel = 2; S.hintSq = [mv.from, mv.to]; $('trap-hintbox').textContent = `Hint 2: play ${want}.`; drawPlay(trapperColor()); }
  }
}
