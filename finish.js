import { gameCard, mountQuest } from './quest.js';
// Finish tab: win a won ending quickly, hold a drawn or lost one, and find the move without stalemating.
// Data is in data/finish.json. The engine plays the other side and checks your defense.
import { Chess } from './vendor/chess.js';
import { LessonBoard, animOf } from './lessonboard.js';
import { cpOf } from './feedback.js';
import { startAttempt, endAttempt } from './trainlog.js';
import { mountPuzzles } from './puzzles.js';

const $ = (id) => document.getElementById(id);
const KEY = 'chesscoach.finish';
const BOT = { movetime: 250 };

let DATA = { win: [], save: [], find: [] };
let getEngine = () => null;
let board = null;
const W = { ex: null, i: 0, playing: false, timer: null, n: 0 }; // the worked example being shown
const S = { att: null, drill: null, kind: null, game: null, side: 'w', userMoves: 0, hints: 0, hintLevel: 0, hintSq: null, busy: false, done: false, run: 0, last: null, timer: null, startFen: null };

function loadProg() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } }
function saveProg(id, value) {
  try { const p = loadProg(); const old = p[id]; if (old === undefined || value < old || value === true) p[id] = value; localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* optional */ }
  renderLists();
}

export async function initFinish(opts = {}) {
  if (opts.getEngine) getEngine = opts.getEngine;
  try { DATA = await (await fetch('data/finish.json')).json(); } catch { /* lists stay empty */ }
  board = new LessonBoard($('finish-board'), onMove);
  mountQuest($('finish-quest'));
  renderLists();
  mountPuzzles($('finish-puzzles'), { groups: ['end', 'mate'], title: 'Endings and mates from real games', intro: 'Puzzles that came out of real games played on Lichess: mates in 1, 2 and 3, back-rank mates, promotion and pawn, rook, queen, bishop and knight endings.', getEngine });
  $('finish-hint').onclick = hint;
  $('fw-back').onclick = () => { pauseExample(); stepExample(-1); };
  $('fw-next').onclick = () => { pauseExample(); stepExample(1); };
  $('fw-play').onclick = () => { if (W.playing) pauseExample(); else { if (W.i >= W.ex.moves.length) return; W.playing = true; $('fw-play').textContent = '⏸ Pause'; autoStep(); } };
  $('fw-try').onclick = () => { if (S.drill) open(S.kind, S.drill.id); };
  $('finish-restart').onclick = () => { if (S.drill) open(S.kind, S.drill.id); };
  $('finish-back').onclick = takeBack;
  $('finish-close').onclick = () => { clearTimeout(W.timer); endAttempt(S.att, 'left'); $('finish-area').hidden = true; S.run++; clearTimeout(S.timer); window.scrollTo({ top: 0, behavior: 'smooth' }); };
}

const FICON = { 'kq-mate': '👑', 'kr-mate': '🏰', 'rr-mate': '🪜', 'kp-promote': '♟️', 'lucena-play': '🌉', 'hold-opposition': '🛡️', 'hold-opposition-2': '🛡️', 'philidor': '🏯' };
function renderLists() {
  const prog = loadProg();
  const fill = (id, kind, items) => {
    const box = $(id);
    if (!box) return;
    box.innerHTML = '';
    for (const d of items) {
      const best = prog[d.id];
      let stars = 0;
      if (best !== undefined) stars = kind === 'win' && typeof best === 'number' ? (best <= (d.par || best) ? 3 : best <= (d.par || best) * 1.5 ? 2 : 1) : 3;
      const note = kind === 'win' && typeof best === 'number' ? `best ${best} moves` : '';
      box.appendChild(gameCard({
        icon: FICON[d.id] || (kind === 'win' ? '⚔️' : kind === 'save' ? '🛡️' : '🔎'),
        title: d.title, blurb: d.goal || d.prompt, stars, note,
        button: stars ? 'Play again' : (kind === 'find' ? 'Solve it' : 'Play'),
        onGo: () => open(kind, d.id),
      }));
    }
  };
  fill('finish-win', 'win', DATA.win);
  fill('finish-save', 'save', DATA.save);
  fill('finish-find', 'find', DATA.find.filter((x) => !x.pawn));
  fill('finish-pawn', 'find', DATA.find.filter((x) => x.pawn));
  const teach = $('finish-pawn-teach');
  if (teach && DATA.pawnTeach) {
    teach.replaceChildren();
    const ul = document.createElement('ul'); ul.className = 'track-guide';
    for (const t of DATA.pawnTeach) { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); }
    teach.appendChild(ul);
  }
}

function open(kind, id) {
  const d = DATA[kind].find((x) => x.id === id);
  if (!d) return;
  S.run++; clearTimeout(S.timer); clearTimeout(W.timer); W.playing = false; S.watching = false;
  $('finish-watchbar').hidden = true;
  S.drill = d; S.kind = kind; S.done = false; S.busy = false; S.userMoves = 0; S.hints = 0; S.hintLevel = 0; S.hintSq = null; S.last = null;
  S.game = new Chess(d.fen); S.startFen = d.fen;
  S.att = startAttempt('finish', d.id, { kind, par: d.par || null });
  S.att.line = [];
  S.side = kind === 'save' ? d.side : S.game.turn();
  $('finish-area').hidden = false;
  $('finish-title').textContent = d.title;
  $('finish-goal').textContent = d.goal || d.prompt;
  $('finish-hintbox').textContent = '';
  $('finish-msg').textContent = kind === 'find' ? 'Click the piece you want to move, then its square.' : kind === 'save' ? 'Make your move. The engine plays the attacker.' : 'Your move. The engine defends as well as it can.';
  $('finish-tips').textContent = d.stages ? 'The method in 3 stages:\n' + d.stages.map((t, i) => `${i + 1}. ${t}`).join('\n') : (d.tips || []).map((t, i) => `${i + 1}. ${t}`).join('\n');
  $('finish-back').hidden = kind === 'find';
  renderExampleButtons(d);
  $('finish-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
  draw();
  updateStatus();
  if (kind !== 'find' && S.game.turn() !== S.side) botMove();
}

const flipped = () => S.side === 'b';
function draw(m) { board.show({ fen: S.game.fen(), side: S.done || S.busy ? null : S.side, flipped: flipped(), last: S.last, hint: S.hintLevel === 2 ? S.hintSq : null, anim: animOf(m) }); }
function updateStatus() {
  const d = S.drill;
  $('finish-status').textContent = S.kind === 'win' ? `Your moves: ${S.userMoves} (a good target is ${d.par})`
    : S.kind === 'save' ? `Moves held: ${S.userMoves} of ${d.par}` : '';
  $('finish-hint').disabled = S.done || S.busy;
  $('finish-back').disabled = S.done || S.busy || S.game.history().length < (S.game.turn() === S.side ? 2 : 1);
}

// ---- the player's move ----
async function onMove(from, to) {
  if (S.done || S.busy) return;
  const cand = S.game.moves({ verbose: true }).find((x) => x.from === from && x.to === to);
  if (!cand) return;
  if (S.kind === 'find') return answerFind(cand);
  const promo = cand.promotion ? 'q' : undefined;
  const before = S.game.fen();
  const m = S.game.move({ from, to, promotion: promo });
  S.last = { from: m.from, to: m.to };
  S.userMoves++; S.hintLevel = 0; S.hintSq = null; $('finish-hintbox').textContent = '';
  S.att.moves++; if (S.att.line.length < 80) S.att.line.push(m.san);
  draw(m);
  if (S.kind === 'win') return afterWinMove(m);
  return afterSaveMove(m, before);
}

function endNow(text, result = 'done') { endAttempt(S.att, result, { userMoves: S.userMoves }); S.done = true; S.busy = false; $('finish-msg').textContent = text; draw(); updateStatus(); }

function afterWinMove(m) {
  const d = S.drill;
  if (S.game.isCheckmate()) {
    const over = S.userMoves - d.par;
    const grade = over <= 1 ? 'Excellent: right on target.' : over <= 4 ? 'Good: only a few moves over the target.' : `That works, but a good target is ${d.par} moves. Practice again with the tips.`;
    saveProg(d.id, S.userMoves);
    return endNow(`Checkmate in ${S.userMoves} moves. ${grade}`, 'mate');
  }
  if (S.game.isStalemate()) return endNow('Stalemate: a draw. Their king had no legal move but was not in check. Press Restart and keep a square free for their king until the final move.', 'stalemate');
  if (S.game.isDraw()) return endNow('That is a draw. Press Restart to try again.', 'draw');
  if (S.userMoves >= 60) return endNow('Too many moves for this ending. Look at the tips and try again.', 'too-long');
  botMove();
}

async function afterSaveMove(m, before) {
  const d = S.drill;
  if (S.game.isGameOver() || S.game.isDraw()) {
    if (S.game.isCheckmate()) return endNow('You were checkmated. Press Restart and try again.', 'lost');
    saveProg(d.id, true);
    return endNow('Drawn. You held it. That is the result you wanted.', 'held');
  }
  const eng = getEngine();
  S.busy = true; draw();
  const my = S.run;
  if (eng) {
    // Did that move keep the draw? Compare the position after it, from the defender's side.
    try {
      const r = await eng.analyse(S.game.fen(), 11);
      if (my !== S.run) return;
      const c = cpOf(r);
      const mine = c === null ? 0 : (S.side === 'w' ? 1 : -1) * c;
      if (mine <= -300) {
        const bestUci = (await eng.analyse(before, 11)).best;
        if (my !== S.run) return;
        let bestSan = null;
        try { const g = new Chess(before); const u = bestUci; bestSan = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san; } catch { /* no hint */ }
        S.busy = false;
        S.att.tries++; S.att.wrong.push(m.san);
        $('finish-msg').textContent = `${m.san} lets them win.${bestSan ? ` The move that held the draw was ${bestSan}.` : ''} Press Take back and try again.`;
        draw(); updateStatus();
        return;
      }
    } catch { /* carry on without the check */ }
  }
  if (my !== S.run) return;
  if (S.userMoves >= d.par) {
    saveProg(d.id, true);
    return endNow(`You held the draw for ${d.par} moves. That is exactly how it is done.`, 'held');
  }
  S.busy = false;
  botMove();
}

async function botMove() {
  const eng = getEngine();
  if (!eng) { $('finish-msg').textContent = 'The engine is still loading. Wait a moment and press Restart.'; return; }
  S.busy = true; draw(); updateStatus();
  const my = S.run;
  try {
    const u = await eng.bot(S.game.fen(), BOT);
    if (my !== S.run) return;
    const m = S.game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    S.last = { from: m.from, to: m.to };
    S.busy = false;
    draw(m);
    if (S.game.isCheckmate()) return endNow('You were checkmated. Press Restart and try again.', 'lost');
    if (S.game.isStalemate() || S.game.isDraw()) {
      if (S.kind === 'save') { saveProg(S.drill.id, true); return endNow('Drawn. You held it.', 'held'); }
      return endNow('That is a draw. Press Restart to try again.', 'draw');
    }
    $('finish-msg').textContent = `${m.san}. Your move.`;
    updateStatus();
  } catch { S.busy = false; $('finish-msg').textContent = 'The engine did not answer. Press Restart.'; draw(); }
}

function takeBack() {
  if (S.busy || S.done) return;
  const h = S.game.history().length;
  if (S.game.turn() !== S.side) { if (h < 1) return; S.game.undo(); } // their reply is not on the board yet
  else { if (h < 2) return; S.game.undo(); S.game.undo(); }
  S.userMoves = Math.max(0, S.userMoves - 1);
  S.att.takebacks = (S.att.takebacks || 0) + 1;
  S.last = null; S.hintLevel = 0; S.hintSq = null; $('finish-hintbox').textContent = '';
  $('finish-msg').textContent = 'Taken back. Try a different move.';
  draw(); updateStatus();
}

// ---- find the move ----
function answerFind(cand) {
  const d = S.drill;
  const mates = [];
  for (const m of S.game.moves({ verbose: true })) { const g = new Chess(S.game.fen()); g.move(m.san); if (g.isCheckmate()) mates.push(m.san); }
  const stale = [];
  for (const m of S.game.moves({ verbose: true })) { const g = new Chess(S.game.fen()); g.move(m.san); if (g.isStalemate()) stale.push(m.san); }
  const good = d.accept ? d.accept : mates;
  if (good.includes(cand.san)) {
    S.game.move(cand.san); S.last = { from: cand.from, to: cand.to };
    saveProg(d.id, true);
    S.att.moves++;
    return endNow(`Correct: ${cand.san}. ${d.why}${stale.length ? ` (Stalemating moves here: ${stale.join(', ')}.)` : ''}`, 'solved');
  }
  S.att.tries++; S.att.wrong.push(cand.san);
  const g = new Chess(S.game.fen()); g.move(cand.san);
  if (g.isStalemate()) { $('finish-msg').textContent = `${cand.san} is stalemate: a draw. Try again.`; }
  else $('finish-msg').textContent = d.pawn ? `${cand.san} is not it. ${d.wrong || ''} Try again, or press Hint.` : `${cand.san} is not the move. Try again, or press Hint.`;
  draw();
}

async function hint() {
  const d = S.drill;
  if (S.done || S.busy || !d) return;
  if (S.att) S.att.hints++;
  const tips = d.tips || [];
  if (S.kind === 'find') {
    const g = new Chess(S.game.fen());
    let want = d.accept ? d.accept[0] : null;
    if (!want) for (const m of g.moves()) { const h = new Chess(S.game.fen()); h.move(m); if (h.isCheckmate()) { want = m; break; } }
    const mv = g.moves({ verbose: true }).find((m) => m.san === want);
    if (!mv) return;
    if (S.hintLevel === 0) { S.hintLevel = 1; $('finish-hintbox').textContent = d.hint1 || 'Hint 1: which of your pieces gives the final blow? Look at where their king can and cannot go.'; }
    else { S.hintLevel = 2; S.hintSq = [mv.from, mv.to]; $('finish-hintbox').textContent = `Hint 2: play ${want}.`; draw(); }
    return;
  }
  if (S.hintLevel === 0) { S.hintLevel = 1; $('finish-hintbox').textContent = 'Hint 1: ' + (tips[S.userMoves % Math.max(1, tips.length)] || 'Think about what their king can still do.'); return; }
  const eng = getEngine();
  if (!eng) return;
  S.busy = true; updateStatus();
  const my = S.run;
  try {
    const r = await eng.analyse(S.game.fen(), 12);
    if (my !== S.run) return;
    const u = r.best;
    if (u) {
      const g = new Chess(S.game.fen());
      const m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      S.hints++; S.hintLevel = 2; S.hintSq = [m.from, m.to];
      $('finish-hintbox').textContent = `Hint 2: the engine plays ${m.san} here.`;
    }
  } catch { /* no hint */ }
  S.busy = false; draw(); updateStatus();
}


// ---- worked examples: watch the winning method played out, with a note on every move ----
const PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

function renderExampleButtons(d) {
  const box = $('finish-examples');
  box.innerHTML = '';
  if (!d.examples || !d.examples.length) return;
  const label = document.createElement('span'); label.className = 'note small'; label.textContent = 'Watch:';
  box.appendChild(label);
  d.examples.forEach((ex, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = `▶ ${ex.title}`;
    b.onclick = () => startExample(i);
    box.appendChild(b);
  });
}

function startExample(n) {
  const d = S.drill, ex = d && d.examples && d.examples[n];
  if (!ex) return;
  S.run++; clearTimeout(S.timer); clearTimeout(W.timer);
  endAttempt(S.att, 'left');
  S.att = startAttempt('finish', d.id, { kind: 'example', example: n + 1 });
  S.att.moves = 1;
  S.watching = true; S.busy = true; S.done = false; S.hintLevel = 0; S.hintSq = null; S.last = null;
  S.game = new Chess(ex.fen); S.side = 'w';
  W.ex = ex; W.i = 0; W.n = n; W.playing = true;
  $('finish-watchbar').hidden = false;
  $('fw-play').textContent = '⏸ Pause';
  $('finish-hintbox').textContent = '';
  $('finish-msg').textContent = `${ex.title}: watch how it is done. You play White. Each move has a note. Pause or step with the buttons, and press "Try it yourself" when you are ready.`;
  $('finish-status').textContent = `${ex.title}: move 0 of ${ex.moves.length}`;
  draw();
  autoStep();
}

function pauseExample() { W.playing = false; clearTimeout(W.timer); $('fw-play').textContent = '▶ Play'; }

function autoStep() {
  clearTimeout(W.timer);
  const my = S.run;
  W.timer = setTimeout(() => {
    if (my !== S.run || !W.playing) return;
    stepExample(1);
    if (W.i < W.ex.moves.length) autoStep(); else { W.playing = false; $('fw-play').textContent = '▶ Replay'; }
  }, 1700);
}

function stepExample(dir) {
  if (!W.ex) return;
  if (dir > 0) {
    if (W.i >= W.ex.moves.length) { if ($('fw-play').textContent.includes('Replay')) startExample(W.n); return; }
    const m = S.game.move(W.ex.moves[W.i]);
    W.i++;
    S.last = { from: m.from, to: m.to };
    $('finish-msg').textContent = noteFor(m) + (W.i >= W.ex.moves.length ? ' That is the whole method. Press "Try it yourself" to play it.' : '');
    draw(m);
  } else {
    if (W.i === 0) return;
    S.game.undo(); W.i--;
    const h = S.game.history({ verbose: true });
    const last = h[h.length - 1];
    S.last = last ? { from: last.from, to: last.to } : null;
    $('finish-msg').textContent = W.i === 0 ? 'The start position. Press Next to begin.' : `Back to move ${W.i}.`;
    draw();
  }
  $('finish-status').textContent = `${W.ex.title}: move ${W.i} of ${W.ex.moves.length}`;
  $('fw-play').textContent = W.playing ? '⏸ Pause' : (W.i >= W.ex.moves.length ? '▶ Replay' : '▶ Play');
}

// A note for one move, built from the position itself: how many squares their king has left, and how close the kings are.
function noteFor(m) {
  const g = S.game;
  const kings = [];
  for (const row of g.board()) for (const p of row) if (p && p.type === 'k') kings.push(p.square);
  const dist = kings.length === 2 ? Math.max(Math.abs(kings[0].charCodeAt(0) - kings[1].charCodeAt(0)), Math.abs(+kings[0][1] - +kings[1][1])) : null;
  const kingMoves = g.moves({ verbose: true }).filter((x) => x.piece === 'k').length;
  if (g.isCheckmate()) return `${m.san}: checkmate! Their king is attacked and has no square to go to.`;
  if (m.color === 'b') {
    return `${m.san}: their king moves to ${m.to}. Your turn: shrink its room again.`;
  }
  const sq = `Their king can go to ${kingMoves} square${kingMoves === 1 ? '' : 's'}.`;
  if (m.promotion) return `${m.san}: the pawn becomes a ${PIECE_NAME[m.promotion]}. ${sq}`;
  if (m.piece === 'k') return `${m.san}: your king steps closer${dist !== null ? ` (the kings are now ${dist} square${dist === 1 ? '' : 's'} apart)` : ''}. Your king has to help; the other pieces cannot mate alone.`;
  if (m.piece === 'p') return `${m.san}: the pawn advances. ${sq}`;
  return `${m.san}: your ${PIECE_NAME[m.piece]} ${g.inCheck() ? 'gives check' : 'takes squares away from their king'}. ${sq}`;
}
