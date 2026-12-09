import { gameCard, mountQuest } from './quest.js';
// Midgame tab: short lessons on the habits that decide the middle of the game, and practice positions where the
// engine checks your answer. Data is in data/midgame.json (practice positions come from real games).
import { Chess } from './vendor/chess.js';
import { LessonBoard, animOf } from './lessonboard.js';
import { cpOf } from './feedback.js';
import { mountPuzzles } from './puzzles.js';
import { startAttempt, endAttempt } from './trainlog.js';

const $ = (id) => document.getElementById(id);
const KEY = 'chesscoach.midgame';
const TRACK_TITLES = { hangingPiece: 'Free pieces', defensiveMove: 'Defend!', fork: 'Forks', discoveredAttack: 'Discovered attacks', trappedPiece: 'Trapped pieces', pin: 'Pins', skewer: 'Skewers', sacrifice: 'Smart sacrifices' };

let DATA = { lessons: [], drills: [] };
let getEngine = () => null;
let board = null;

const S = { att: null, drill: null, game: null, side: 'w', busy: false, done: false, tries: 0, hintLevel: 0, hintSq: null, best: null, run: 0 };

function loadProg() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } }
function saveProg(id, tries) {
  try { const p = loadProg(); if (!p[id] || tries < p[id]) p[id] = tries; localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* optional */ }
  renderDrills();
  renderStrategy();
}

export async function initMidgame(opts = {}) {
  if (opts.getEngine) getEngine = opts.getEngine;
  try { DATA = await (await fetch('data/midgame.json')).json(); } catch { /* lists stay empty */ }
  board = new LessonBoard($('mid-board'), onMove);
  mountQuest($('mid-quest'));
  renderLessons();
  renderDrills();
  renderStrategy();
  mountPuzzles($('mid-threats'), { themes: ['defensiveMove', 'equality'], threatFirst: true, title: 'Spot the threat, then answer it', intro: 'Most middlegame blunders are not hanging pieces: they miss what the opponent is about to do. Here you first say what they threaten, then find the move that deals with it.', getEngine });
  mountPuzzles($('mid-puzzles'), { groups: ['mid'], title: 'Tactics from real games', intro: 'Puzzles that came out of real games played on Lichess. Pick a theme, or mix them. The first move is the opponent\'s; then it is your turn.', getEngine });
  $('mid-hint').onclick = hint;
  $('mid-restart').onclick = () => { if (S.drill) open(S.drill.id); };
  $('mid-close').onclick = () => { endAttempt(S.att, 'left'); $('mid-area').hidden = true; S.run++; };
}

function renderLessons() {
  const box = $('mid-lessons');
  if (!box) return;
  box.innerHTML = '';
  for (const l of DATA.lessons) {
    const det = document.createElement('details');
    det.className = 'lesson';
    const sum = document.createElement('summary');
    const b = document.createElement('b'); b.textContent = l.title;
    const s = document.createElement('span'); s.className = 'note small'; s.textContent = ' ' + l.summary;
    sum.append(b, s);
    const ul = document.createElement('ul');
    for (const p of l.points) { const li = document.createElement('li'); li.textContent = p; ul.appendChild(li); }
    det.append(sum, ul);
    if (l.strategy) { // a lesson leads into the quiz on its idea
      const srow = document.createElement('div'); srow.className = 'row';
      for (const id of l.strategy) {
        const topic = (DATA.strategy || []).find((x) => x.id === id); if (!topic) continue;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'primary'; b.textContent = 'Challenges: ' + topic.title;
        b.onclick = () => { const tab = document.querySelector('#midgame-tab .subtabs button[data-sub="strategy"]'); if (tab) tab.click(); const sec = document.getElementById('strat-' + id); if (sec) sec.scrollIntoView({ block: 'start' }); };
        srow.appendChild(b);
      }
      det.appendChild(srow);
    }
    if (l.practice) { // a lesson leads straight into the track that practices it
      const prow = document.createElement('div'); prow.className = 'row';
      for (const id of l.practice) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'primary'; b.textContent = 'Practice: ' + (TRACK_TITLES[id] || id);
        b.onclick = () => {
          const tab = document.querySelector('#midgame-tab .subtabs button'); if (tab) tab.click();
          const card = document.querySelector(`#mid-tracks .gcard[data-track="${id}"] button`); if (card) { card.click(); }
        };
        prow.appendChild(b);
      }
      det.appendChild(prow);
    }
    if (l.tryIds) {
      const row = document.createElement('div'); row.className = 'row';
      for (const id of l.tryIds) {
        const d = DATA.drills.find((x) => x.id === id);
        if (!d) continue;
        const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = 'Try: ' + d.title.replace(/^Real game: /, '');
        btn.onclick = () => open(id);
        row.appendChild(btn);
      }
      det.appendChild(row);
    }
    box.appendChild(det);
  }
}

function renderDrills() {
  const box = $('mid-drills');
  if (!box) return;
  box.innerHTML = '';
  const prog = loadProg();
  for (const d of DATA.drills.filter((x) => !x.idea)) {
    const t = prog[d.id];
    const stars = !t ? 0 : t === 1 ? 3 : t === 2 ? 2 : 1;
    box.appendChild(gameCard({
      icon: '🎯', title: d.title.replace(/^Real game: /, ''), blurb: d.prompt, stars,
      note: t ? (t === 1 ? 'first try' : `${t} tries`) : 'from a real game',
      button: stars ? 'Play again' : 'Play', onGo: () => open(d.id),
    }));
  }
}

// Strategy: a short lesson for each idea, then challenges where the best move is that idea.
function renderStrategy() {
  const box = $('mid-strategy');
  if (!box) return;
  box.replaceChildren();
  const prog = loadProg();
  for (const topic of DATA.strategy || []) {
    const sec = document.createElement('section'); sec.className = 'strat-topic'; sec.id = 'strat-' + topic.id;
    const h = document.createElement('h3'); h.textContent = `${topic.icon} ${topic.title}`;
    const idea = document.createElement('div'); idea.className = 'track-idea';
    const ul = document.createElement('ul'); ul.className = 'track-guide';
    for (const s of topic.teach) { const li = document.createElement('li'); li.textContent = s; ul.appendChild(li); }
    idea.appendChild(ul);
    const grid = document.createElement('div'); grid.className = 'rep-grid';
    for (const d of DATA.drills.filter((x) => x.idea === topic.id)) {
      const t = prog[d.id];
      const stars = !t ? 0 : t === 1 ? 3 : t === 2 ? 2 : 1;
      grid.appendChild(gameCard({ icon: topic.icon, title: d.title, blurb: d.prompt, stars, note: t ? (t === 1 ? 'first try' : `${t} tries`) : 'challenge', button: stars ? 'Play again' : 'Play', onGo: () => open(d.id) }));
    }
    sec.append(h, idea, grid);
    box.appendChild(sec);
  }
}

function open(id) {
  const d = DATA.drills.find((x) => x.id === id);
  if (!d) return;
  S.run++;
  S.drill = d; S.done = false; S.busy = false; S.tries = 0; S.hintLevel = 0; S.hintSq = null; S.best = null;
  S.game = new Chess(d.fen); S.side = S.game.turn();
  S.att = startAttempt('midgame', d.id, {});
  $('mid-area').hidden = false;
  $('mid-title').textContent = d.title;
  $('mid-prompt').textContent = d.prompt;
  $('mid-msg').textContent = d.idea ? 'Think about the idea of this lesson. Then click the piece you want to move, and its square.' : 'Do the 3-second check: checks, captures, threats. Then click the piece you want to move and its square.';
  $('mid-hintbox').textContent = '';
  $('mid-why').textContent = '';
  $('mid-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
  draw();
  const eng = getEngine();
  if (eng) eng.analyseMulti(d.fen, 14, 4).then((lines) => { if (S.drill === d) S.best = lines; }).catch(() => {});
}

function draw(m, last) { board.show({ fen: S.game.fen(), side: S.done || S.busy ? null : S.side, flipped: S.side === 'b', last: last || null, hint: S.hintLevel === 2 ? S.hintSq : null, anim: animOf(m) }); }

// Engine lines are from White's view; score them for the side to move.
const score = (l) => (S.side === 'w' ? 1 : -1) * (l.mate !== null && l.mate !== undefined ? (l.mate > 0 ? 100 : -100) : (l.cp ?? 0) / 100);
const sanOfUci = (fen, u) => { try { return new Chess(fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san; } catch { return u; } };

async function onMove(from, to) {
  if (S.done || S.busy) return;
  const fen = S.game.fen();
  const cand = S.game.moves({ verbose: true }).find((x) => x.from === from && x.to === to);
  if (!cand) return;
  const eng = getEngine();
  if (!eng) { $('mid-msg').textContent = 'The engine is still loading. Wait a moment and try again.'; draw(); return; }
  S.busy = true; S.tries++; S.att.tries++; S.att.moves++;
  $('mid-msg').textContent = 'Checking…'; draw();
  const my = S.run;
  try {
    const lines = S.best || await eng.analyseMulti(fen, 14, 4);
    if (my !== S.run) return;
    const top = lines[0];
    const topScore = score(top);
    const topSan = sanOfUci(fen, top.best);
    const sign = S.side === 'w' ? 1 : -1;
    const entry = lines.find((l) => sanOfUci(fen, l.best) === cand.san);
    let mine;
    if (entry) mine = score(entry);
    else {
      const g = new Chess(fen); g.move(cand.san);
      if (g.isCheckmate()) mine = 100;
      else { const r = await eng.analyse(g.fen(), 12); const c = cpOf(r); mine = c === null ? -99 : Math.max(-100, Math.min(100, (sign * c) / 100)); }
    }
    if (my !== S.run) return;
    // Past +-10 pawns a game is decided, so do not count differences out there (a forced mate against a won game is a note, not a miss).
    const cap = (v) => Math.max(-10, Math.min(10, v));
    const behind = cap(topScore) - cap(mine);
    S.busy = false;
    if (topScore >= 50 && mine >= 50) return solved(cand, topSan, 'Best move.');
    if (topScore >= 50 && mine >= 5) return solved(cand, topSan, `A winning move, but ${topSan} leads to a forced checkmate.`);
    if (behind <= 0.6) return solved(cand, topSan, behind <= 0.15 ? 'Best move.' : 'A strong move.');
    if (behind <= 1.5) return solved(cand, topSan, `A good move, but ${topSan} was stronger.`);
    S.att.wrong.push(cand.san);
    $('mid-msg').textContent = `${cand.san} is not it: it gives up about ${Math.min(behind, 20).toFixed(1)} pawns compared with the best move. Try again, or press Hint.`;
    draw();
  } catch { S.busy = false; $('mid-msg').textContent = 'The engine did not answer. Try again.'; draw(); }
}

function solved(cand, topSan, note) {
  S.game.move(cand.san);
  S.done = true; S.busy = false;
  $('mid-msg').textContent = `${cand.san}: ${note}${S.tries > 1 ? ` (solved in ${S.tries} tries)` : ' (first try)'}`;
  $('mid-why').textContent = S.drill.why;
  saveProg(S.drill.id, S.tries);
  endAttempt(S.att, 'solved', { played: cand.san, firstTry: S.tries === 1 });
  draw(null, { from: cand.from, to: cand.to });
}

async function hint() {
  if (S.done || S.busy || !S.drill) return;
  if (S.att) S.att.hints++;
  if (S.hintLevel === 0) { S.hintLevel = 1; $('mid-hintbox').textContent = S.drill.hint1 || 'Hint 1: list their loose pieces, then your checks, then your captures. One of them is the answer.'; return; }
  const eng = getEngine();
  if (!eng) return;
  const my = S.run;
  const lines = S.best || await eng.analyseMulti(S.game.fen(), 14, 4);
  if (my !== S.run) return;
  const u = lines[0] && lines[0].best;
  if (!u) return;
  S.hintLevel = 2; S.hintSq = [u.slice(0, 2), u.slice(2, 4)];
  $('mid-hintbox').textContent = `Hint 2: the engine's choice is ${sanOfUci(S.game.fen(), u)}.`;
  draw();
}
