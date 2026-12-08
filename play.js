import { Chess } from './vendor/chess.js';
import { Engine, swingOf, pickSafeHint } from './engine.js?v=4';
import { drawBoard, moveTiming, animatingFor } from './board.js';
import { sfx, celebrate } from './fx.js';
import { loadBook, pickBookMove } from './book.js';
import { classify, cpOf, LABEL_TEXT } from './feedback.js';
import { loadOpenings, lookup, bookMoves, baseNames } from './openings.js';
import { GameLog, localGames, downloadLocalGames } from './gamelog.js';
import { initAsk } from './ask.js';
import { sanMeaning } from './notation.js';
import { initCalm } from './calm.js';
import { buildAlternatives, describeMove } from './alternatives.js';
import { nullMovePosition, threatQuestion, kindQuestion, pieceQuestion, mistakeQuestion, runQuestions } from './coach.js';
import { computeFacts, templateExplanation, askClaude, getSample, loadSettings, saveSettings, LEVEL_CHOICES } from './explain.js';

const settings = loadSettings();
let explainCtl = null;

const $ = (id) => document.getElementById(id);
const LABEL_MARK = { best: '★', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' };
const PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

// Bot levels. The five human-like levels are tuned to play like real Lichess players of a rating band: the settings
// (`human`) were fitted so the bot's average loss per move, its rate of big mistakes and how often it takes a free
// piece match 322,000 real games from the Lichess open database (see tools/). `range` is that Lichess rating band, shown
// to the player; `band` picks which real players' opening choices it copies (data/openings-human).
// `rating` is a relative scale for this app, measured by playing the levels against each other (tools/calibrate.html);
// it orders the levels and drives the progress rating. It is not a Lichess or chess.com rating.
export const LEVELS = [
  { id: 'beginner', name: 'Beginner', rating: 700, range: 'under 800', band: 0, human: { depth: 1, n: 16, T: 567, maxLoss: 452, slip: 0.298, slipLoss: 2597, care: 0.59, grab: 0.95 } },
  { id: 'novice', name: 'Novice', rating: 860, range: '800 to 1000', band: 1, human: { depth: 1, n: 12, T: 629, maxLoss: 511, slip: 0.277, slipLoss: 935, care: 0.87, grab: 0.95 } },
  { id: 'easy', name: 'Easy', rating: 1030, range: '1000 to 1200', band: 2, human: { depth: 2, n: 8, T: 680, maxLoss: 575, slip: 0.25, slipLoss: 1200, care: 0.85, grab: 0.95 } },
  { id: 'casual', name: 'Casual', rating: 1240, range: '1200 to 1400', band: 3, human: { depth: 2, n: 8, T: 467, maxLoss: 291, slip: 0.292, slipLoss: 661, care: 0.93, grab: 0.95 } },
  { id: 'improver', name: 'Improver', rating: 1340, range: '1400 to 1600', band: 4, human: { depth: 2, n: 8, T: 193, maxLoss: 237, slip: 0.268, slipLoss: 1026, care: 0.77, grab: 0.95 } },
  { id: 'club', name: 'Club', rating: 1470, range: '1500 to 1700', band: 5, elo: 1500, movetime: 300 },
  { id: 'strong', name: 'Strong', rating: 1710, range: '1800 to 2000', band: 6, elo: 1900, movetime: 400 },
  { id: 'max', name: 'Maximum', rating: 2100, range: '2500+', band: 7, movetime: 800 },
];

export const levelLabel = (l) => `${l.name} (${l.range})`;

const S = {
  game: null, color: 'w', level: LEVELS[1], active: false, busy: false,
  selected: null, targets: [], last: null,
  labels: [],        // labels[ply] for the user's moves (null for bot moves)
  turnEval: null,    // promise of the engine analysis of the current position (user to move)
  turnFen: null,
  hintLevel: 0, hintMove: null,
  token: 0,          // bumps on take-back / new game so stale async work is ignored
};

let getEngine = () => null;
let onReview = () => {};
let bot = null;

export function initPlay(opts) {
  getEngine = opts.getEngine;
  initCalm();
  onReview = opts.onReview;
  for (const l of LEVELS) { const o = document.createElement('option'); o.value = l.id; o.textContent = levelLabel(l); $('level').appendChild(o); }
  $('level').value = 'easy';
  try {
    const pr = JSON.parse(localStorage.getItem('chesscoach.prefs') || '{}');
    if (pr.level && LEVELS.some((l) => l.id === pr.level)) $('level').value = pr.level;
    if (['w', 'b', 'random'].includes(pr.color)) $('color').value = pr.color;
  } catch { /* storage may be blocked */ }
  const savePrefs = () => { try { localStorage.setItem('chesscoach.prefs', JSON.stringify({ level: $('level').value, color: $('color').value })); } catch { /* ignore */ } };
  $('level').addEventListener('change', savePrefs); $('color').addEventListener('change', savePrefs);
  loadOpenings().then(() => { if (S.game) { recomputeOpening(); render(); } }).catch(() => {
    $('play-opening').textContent = 'Opening names could not be loaded.';
  });
  for (const [v, t] of LEVEL_CHOICES) { const o = document.createElement('option'); o.value = v; o.textContent = t; $('set-level').appendChild(o); }
  $('set-level').value = settings.level;
  $('set-kid').checked = settings.kid;
  $('set-auto').checked = settings.auto;
  $('set-length').value = settings.length;
  $('set-nudge').checked = settings.nudge !== false;
  $('set-quiet').checked = !!settings.quiet;
  $('set-clock').checked = !!settings.clock;
  $('set-name').value = settings.name || '';
  const syncSettings = () => {
    settings.level = $('set-level').value; settings.kid = $('set-kid').checked;
    settings.auto = $('set-auto').checked; settings.length = $('set-length').value;
    settings.name = $('set-name').value.trim().slice(0, 30);
    settings.nudge = $('set-nudge').checked; settings.quiet = $('set-quiet').checked;
    settings.clock = $('set-clock').checked;
    saveSettings(settings);
    tickClock();
  };
  for (const id of ['set-level', 'set-kid', 'set-auto', 'set-length', 'set-name', 'set-nudge', 'set-quiet', 'set-clock']) $(id).onchange = syncSettings;
  setInterval(tickClock, 500);
  $('explain').onclick = toggleExplain;
  $('ask-claude').onclick = () => runExplain(false);
  // Claude wording only exists inside claude.ai. Elsewhere the exact computed explanation is used on its own.
  getSample().then((s) => { S.hasClaude = !!s; renderExplain(); render(); });
  initAsk({
    getGame: () => S.game, getColor: () => S.color, getLevel: () => S.level, getSettings: () => settings,
    getEngine: () => getEngine(), getFacts: () => S.facts, getTurnEval: () => S.turnEval || Promise.resolve(null),
    log: (t, d) => { if (S.log) S.log.event(t, d); },
  });
  $('dl-games').onclick = downloadLocalGames;
  $('dl-games').hidden = localGames().length === 0;
  $('end-close').onclick = () => { if (S.ended) S.ended.dismissed = true; render(); };
  $('end-review').onclick = () => $('review-play').click();
  $('end-recap').onclick = () => {
    if (S.ended) S.ended.dismissed = true;
    renderRecap(); render();
    $('recap').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $('end-again').onclick = startGame;
  $('start').onclick = startGame;
  $('resume-btn').onclick = resumeGame;
  $('resume-drop').onclick = () => { const r = loadResume(); if (r) abandonStored(r); clearResume(); showResume(); };
  showResume();
  const openSetup = (settings) => {
    $('setup-full').hidden = false; $('setup-compact').hidden = true;
    const det = document.querySelector('#setup-full details.settings');
    if (det) det.open = !!settings;
    $('setup-full').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $('new-game').onclick = () => openSetup(false);
  $('open-settings').onclick = () => openSetup(true);
  // "How the bot levels were built": a details window whose table is filled from LEVELS so it never goes stale.
  const info = $('bots-info');
  $('bots-info-btn').onclick = () => {
    const body = $('bots-table').querySelector('tbody');
    body.textContent = '';
    for (const l of LEVELS) {
      const tr = document.createElement('tr');
      const how = l.human ? 'Fitted to real players' : l.elo ? 'Stockfish with a strength limit' : 'Stockfish at full strength';
      for (const v of [l.name, l.range, String(l.rating), how]) { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); }
      body.appendChild(tr);
    }
    if (info.showModal) info.showModal(); else info.setAttribute('open', '');
  };
  info.addEventListener('click', (e) => { if (e.target === info) info.close(); }); // a click on the dimmed backdrop closes it
  $('takeback').onclick = takeBack;
  $('hint').onclick = coachMe;
  $('resign').onclick = () => { $('more-menu').open = false; if (S.active && !confirm('Resign this game?')) return; endGame('You resigned.', 'resigned'); };
  $('review-play').onclick = () => onReview(S.game.pgn(), 'My game vs ' + S.level.name.split(' (')[0] + ' bot', S.color === 'b');
  $('play-flip').onclick = () => { S.flipped = !S.flipped; $('more-menu').open = false; render(); };
}

// ---------- resume an unfinished game ----------
const RESUME_KEY = 'chesscoach.resume';

function saveResume() {
  if (!S.game || !S.active || !S.log) return;
  try { S.log.rec.pgn = S.game.pgn(); } catch { /* keep going */ }
  try {
    localStorage.setItem(RESUME_KEY, JSON.stringify({
      v: 1, savedAt: Date.now(), moves: S.game.history(), color: S.color, levelId: S.level.id,
      labels: S.labels.map((l) => (l ? { label: l.label, loss: l.loss } : null)), rec: S.log.rec,
    }));
  } catch { /* storage may be blocked */ }
}
function clearResume() { try { localStorage.removeItem(RESUME_KEY); } catch { /* ignore */ } }
function loadResume() {
  try {
    const r = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null');
    return r && r.v === 1 && Array.isArray(r.moves) && r.moves.length && r.rec ? r : null;
  } catch { return null; }
}

// Mark a stored unfinished game as abandoned (it was left, or replaced by a new game).
function abandonStored(r) {
  try { new GameLog({ player: r.rec.player, color: r.rec.color, botLevel: r.rec.botLevel }, () => {}, r.rec).end('abandoned'); } catch { /* ignore */ }
}

function showResume() {
  const r = loadResume();
  $('resume-row').hidden = !r;
  if (!r) return;
  const lvl = LEVELS.find((l) => l.id === r.levelId);
  $('resume-info').textContent = `${r.rec.player || 'Your'} game as ${r.color === 'w' ? 'White' : 'Black'} against ${lvl ? lvl.name : 'the bot'}, move ${Math.ceil(r.moves.length / 2)}.`;
}

function resumeGame() {
  const r = loadResume();
  if (!r) return showResume();
  const lvl = LEVELS.find((l) => l.id === r.levelId) || LEVELS[2];
  const game = new Chess();
  try { for (const m of r.moves) game.move(m); } catch { clearResume(); return showResume(); }
  S.token++;
  S.color = r.color; S.level = lvl; S.game = game;
  S.active = true; S.busy = false; S.selected = null; S.targets = []; S.flipped = r.color === 'b';
  S.labels = new Array(r.moves.length).fill(null);
  (r.labels || []).forEach((l, i) => { if (l && i < S.labels.length) S.labels[i] = { label: l.label, loss: l.loss }; });
  const h = game.history({ verbose: true });
  S.last = h.length ? { from: h[h.length - 1].from, to: h[h.length - 1].to } : null;
  S.lastNudgePly = 0;
  S.hintLevel = 0; S.hintMove = null; S.opening = null; S.ended = null; S.anim = null; S.bookVet = null;
  recomputeOpening();
  settings.name = r.rec.player || settings.name;
  $('set-name').value = settings.name || '';
  $('setup-full').hidden = true; $('setup-compact').hidden = false;
  $('setup-summary').textContent = `${settings.name} · ${r.color === 'w' ? 'White' : 'Black'} · ${levelLabel(lvl)}`;
  S.log = new GameLog({ player: settings.name, color: r.rec.color, botLevel: lvl.id }, (t) => { $('log-status').textContent = /could not|off/i.test(t) ? t : ''; $('dl-games').hidden = localGames().length === 0; }, r.rec);
  S.log.event('resume', { ply: r.moves.length });
  resetExplain();
  $('play-area').hidden = false;
  $('review-play').hidden = true;
  $('play-feedback').className = 'feedback';
  $('play-feedback').textContent = 'Welcome back. Your game is just as you left it.';
  $('play-hint').textContent = '';
  $('resume-row').hidden = true;
  render();
  $('play-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
  ensureBot();
  nextTurn();
}

function ensureBot() {
  if (!bot) bot = new Engine();
  return bot;
}

function setStatus(t) { $('play-status').textContent = t; }

// Start a normal game from a position reached in opening practice (a list of SAN moves).
export function startFromMoves(moves, color) {
  $('color').value = color;
  startGame({ moves });
}

function startGame(opts) {
  if (!$('set-name').value.trim()) {
    $('start-msg').textContent = 'Please type your name first, so your games are saved under it.';
    $('start-msg').className = 'msg err';
    $('set-name').focus();
    return;
  }
  $('start-msg').textContent = '';
  S.token++;
  const pick = $('color').value;
  S.color = pick === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : pick;
  S.level = LEVELS.find((l) => l.id === $('level').value);
  if (S.log && S.game && S.active && S.log.rec.result === 'in progress') S.log.end('abandoned'); // started a new game mid-game
  const stored = loadResume();
  if (stored && !(S.log && S.log.rec.id === stored.rec.id)) abandonStored(stored); // an older unfinished game that was never resumed
  clearResume();
  settings.name = $('set-name').value.trim().slice(0, 30);
  saveSettings(settings);
  // Once a game starts, shrink the setup form to one line so the board stays in view.
  $('setup-full').hidden = true; $('setup-compact').hidden = false;
  $('setup-summary').textContent = `${settings.name} · ${S.color === 'w' ? 'White' : 'Black'} · ${levelLabel(S.level)}`;
  S.log = new GameLog({ player: settings.name, color: S.color === 'w' ? 'white' : 'black', botLevel: S.level.id }, (t) => { $('log-status').textContent = /could not|off/i.test(t) ? t : ''; $('dl-games').hidden = localGames().length === 0; });
  S.game = new Chess();
  S.active = true; S.busy = false; S.labels = []; S.selected = null; S.targets = []; S.last = null;
  if (opts && Array.isArray(opts.moves) && opts.moves.length) {
    try {
      for (const m of opts.moves) S.game.move(m);
      S.labels = new Array(opts.moves.length).fill(null);
      const h = S.game.history({ verbose: true });
      S.last = { from: h[h.length - 1].from, to: h[h.length - 1].to };
      S.log.event('from-practice', { moves: opts.moves.length });
    } catch { S.game = new Chess(); S.labels = []; S.last = null; }
  }
  S.flipped = S.color === 'b';
  S.hintLevel = 0; S.hintMove = null; S.opening = null;
  $('play-area').hidden = false;
  $('review-play').hidden = true;
  resetExplain(); S.ended = null; S.anim = null; S.bookVet = null;
  $('play-feedback').className = 'feedback';
  $('play-feedback').textContent = 'Good luck! Look at the checklist before each move.';
  $('play-hint').textContent = '';
  render();
  $('play-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
  ensureBot();
  nextTurn();
}

// Called whenever it is somebody's turn to move.
async function nextTurn() {
  if (!S.active) return;
  if (S.game.isGameOver()) return finishNaturally();
  if (S.game.turn() === S.color) {
    S.busy = false;
    S.hintLevel = 0; S.hintMove = null;
    closeCoach();
    S.turnStartedAt = Date.now(); S.turnHints = 0; S.bookVet = null;
    setStatus('Your move.');
    startAnalysis();
    vetBookMoves();
    threatCheck();
    render();
  } else {
    await botMove();
  }
}

// Ask the engine how good each book move really is, so "book" and "engine" don't contradict each other.
async function vetBookMoves() {
  const fen = S.game.fen();
  const eng = getEngine();
  const bm = bookMoves(fen).slice(0, 4);
  if (!eng || !bm.length) return;
  const my = S.token;
  const prev = await S.turnEval;
  if (!prev || my !== S.token || S.turnFen !== fen) return;
  const out = [];
  for (const b of bm) {
    const g = new Chess(fen);
    let mv;
    try { mv = g.move(b.san); } catch { continue; }
    let cur;
    try { cur = g.isGameOver() ? null : await eng.analyse(g.fen(), 8); } catch { cur = null; }
    if (!cur) continue;
    if (my !== S.token || S.turnFen !== fen) return;
    const c = classify(prev, cur, mv.from + mv.to + (mv.promotion || ''), mv.color);
    if (c) out.push({ san: b.san, label: c.label, loss: Math.round(c.loss), verdict: c.label === 'best' || c.label === 'good' ? 'agrees' : c.label === 'inaccuracy' ? 'playable' : 'disagrees' });
  }
  S.bookVet = { fen, items: out, engineTop: prev.best ? sanFromUci(fen, prev.best) : null };
  render();
}

function sanFromUci(fen, uci) {
  try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return null; }
}

function startAnalysis() {
  const eng = getEngine();
  S.turnFen = S.game.fen();
  S.turnEval = eng ? eng.analyse(S.turnFen, 12).catch(() => null) : Promise.resolve(null);
}

async function botMove() {
  const my = S.token;
  S.busy = true;
  setStatus('Bot is thinking…');
  render();
  const started = Date.now();
  let uci = null;
  let err = '';
  try {
    // In the first moves, pick what real players of this level choose; after that (or off the table) the engine logic decides.
    uci = pickBookMove(S.game.fen(), await loadBook(S.level.band));
    if (!uci) uci = await ensureBot().bot(S.game.fen(), S.level);
  } catch (e) { err = e.message || String(e); }
  // Don't answer instantly on the weak levels: it feels abrupt.
  const wait = 400 - (Date.now() - started);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  if (my !== S.token || !S.active) return;
  if (!uci) return setStatus('The bot could not find a move.' + (err ? ' (' + err + ')' : ''));
  const m = S.game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  S.labels[S.game.history().length - 1] = null;
  S.last = { from: m.from, to: m.to };
  S.anim = { ...animOf(m), opp: true }; // the bot's move: shown slowly, with an arrow, so it is easy to follow
  S.log.event('move', { by: 'bot', ply: S.game.history().length, san: m.san });
  saveResume();
  const factsForReply = S.facts, replyDone = S.replyDone;
  S.replyDone = null;
  nextTurn();
  attachActualReply(factsForReply, m, replyDone);
}

// Record what the bot REALLY played against the student's last move, so explanations talk about the game
// that happened and treat the engine's predicted reply as "what a stronger opponent could do".
async function attachActualReply(f, m, done) {
  try {
    if (f && f.label && f.label !== 'best') {
      let evalNow = null;
      if (!S.game.isGameOver() && S.turnEval) {
        const res = await Promise.race([S.turnEval, new Promise((r) => setTimeout(() => r(null), 4000))]);
        const c = res ? cpOf(res) : null;
        const sign = S.color === 'w' ? 1 : -1;
        if (c !== null) evalNow = Math.round(Math.max(-20, Math.min(20, (sign * c) / 100)) * 10) / 10;
      }
      if (S.facts !== f) return; // taken back or a new move was played meanwhile
      const expected = f.opponentBestReply ? f.opponentBestReply.san : null;
      f.actualReply = {
        san: m.san, expectedBestReply: expected, sameAsExpected: expected === m.san,
        evalAfterReply: evalNow, evalIfBestReply: f.evalAfter,
        weakerThanExpected: evalNow !== null && f.evalAfter !== null && evalNow - f.evalAfter >= 0.5,
      };
      const e = S.explain;
      if (e && e.facts === f && !e.claudeDone && !e.loading) { e.text = templateExplanation(f); renderExplain(); }
    }
  } catch { /* the explanation just stays without it */ } finally { if (done) done(); }
}

// A short plain label for what went wrong, used in the log and in the end-of-game lessons.
function issueOf(f, label) {
  if (f && f.careless) return 'gave away material while winning';
  if (!f || !label || label.label === 'best' || label.label === 'good') return undefined;
  if (f.forcedMateAgainstUs) return 'allowed a forced checkmate';
  if (f.forkAgainstUs) return 'allowed a fork';
  if (f.walkedIntoPin && f.walkedIntoPin.length) return 'walked into a pin';
  if (f.newlyHanging && f.newlyHanging.length) return 'left a piece hanging';
  if (f.missedFork) return 'missed a fork';
  if (f.opponentBestReply && f.opponentBestReply.captured && f.materialAfterLine !== null && f.materialAfterLine <= -1) return 'allowed a capture';
  if (f.missed === 'checkmate') return 'missed a checkmate';
  if (f.missed) return `missed ${f.missed}`;
  if (f.opponentBestReply && f.opponentBestReply.captured) return 'made a trade that helped the other side';
  return 'chose a weaker plan';
}

const LESSON_TIP = {
  'left a piece hanging': 'Before you move, ask what the piece you move was protecting.',
  'allowed a capture': 'After choosing a move, check what the other side can capture.',
  'allowed a forced checkmate': 'Look at checks against your king before you commit.',
  'allowed a fork': "Before you move, look at where the other side's knights and queen can jump to next.",
  'walked into a pin': "Check whether your move lines up two of your pieces with their bishop, rook or queen.",
  'missed a fork': 'Look for moves that attack two things at once, especially with a knight.',
  'missed a checkmate': 'Always scan for checks first: a mate can hide in one of them.',
  'missed a capture': 'Check every capture available before settling on a quiet move.',
  'missed a check': 'Look at every check, even if you reject it.',
  'made a trade that helped the other side': 'Before a trade, ask who it helps: does it open lines for their pieces or help their king get safe?',
  'chose a weaker plan': 'Try Coach me when the position feels quiet and see what the engine values.',
};

function animOf(m) {
  return { from: m.from, to: m.to, ep: (m.flags || '').includes('e'), captured: m.captured ? { color: m.color === 'w' ? 'b' : 'w', type: m.captured } : null };
}

// Material in pawns for each side, to tell whether the player is clearly winning.
function materialLead(game, color) {
  const val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  let mine = 0, theirs = 0;
  for (const row of game.board()) for (const p of row) if (p && p.type !== 'k') (p.color === color ? (mine += val[p.type]) : (theirs += val[p.type]));
  return mine - theirs;
}

// Winning, and this move leaves the other side with no legal move and no check: that is a draw, not a win.
// Warn once; clicking the same move again plays it anyway.
function stalemateWarning(from, to) {
  const key = from + to;
  if (S.stalePending === key) return false;
  try {
    const g = new Chess(S.game.fen());
    if (materialLead(g, S.color) < 3) return false;
    g.move({ from, to, promotion: 'q' });
    if (!g.isStalemate()) return false;
    const back = new Chess(S.game.fen());
    let mate = null;
    for (const m of back.moves({ verbose: true })) { const t = new Chess(S.game.fen()); t.move(m.san); if (t.isCheckmate()) { mate = m.san; break; } }
    S.stalePending = key;
    setStatus('Careful: stalemate!');
    $('play-feedback').textContent = `That move leaves them with no legal move and no check. That is stalemate, and the game would be a draw even though you are winning.${mate ? ` Checkmate is available: ${mate}.` : ' Try a move that gives check, or leaves their king one square to move to.'} Tap the same move again to play it anyway.`;
    return true;
  } catch { return false; }
}

function onSquare(name) {
  if (!S.active || S.busy || S.game.turn() !== S.color) return;
  const piece = S.game.get(name);
  if (S.selected && S.targets.includes(name)) { if (stalemateWarning(S.selected, name)) return; S.stalePending = null; return userMove(S.selected, name); }
  S.stalePending = null;
  if (piece && piece.color === S.color) {
    S.selected = name;
    S.targets = S.game.moves({ square: name, verbose: true }).map((m) => m.to);
  } else {
    S.selected = null; S.targets = [];
  }
  render();
}

async function userMove(from, to) {
  const my = S.token;
  const prevPromise = S.turnEval;
  const prevFen = S.turnFen;
  const thinkMs = S.turnStartedAt ? Date.now() - S.turnStartedAt : undefined;
  const hintsUsed = S.turnHints || 0;
  const m = S.game.move({ from, to, promotion: 'q' });
  const note = bookNote(prevFen, m.san);
  const suggested = S.bookVet && S.bookVet.fen === prevFen ? S.bookVet : null; // what the app showed as book moves
  S.anim = animOf(m);
  S.busy = true; S.selected = null; S.targets = []; S.last = { from: m.from, to: m.to };
  S.hintLevel = 0;
  closeCoach();
  $('play-hint').textContent = '';
  const ply = S.game.history().length - 1;
  S.labels[ply] = null;
  setStatus('Checking your move…');
  render();

  const eng = getEngine();
  let label = null, prev = null, cur = null;
  if (eng) {
    try {
      prev = await prevPromise;
      if (S.game.isCheckmate()) cur = { terminal: 'mate', whiteMated: S.game.turn() === 'w', mate: 0, cp: null, pv: [] };
      else if (S.game.isGameOver()) cur = { terminal: 'draw', cp: 0, mate: null, pv: [] };
      else cur = await eng.analyse(S.game.fen(), 12);
      if (my !== S.token) return;
      label = prev ? classify(prev, cur, from + to + (m.promotion || ''), m.color, prevFen) : null;
      if (label) label.prevFen = prevFen;
    } catch { /* leave label null */ }
  }
  S.labels[ply] = label;
  showFeedback(label, m, note);
  S.facts = null;
  if (label) {
    try { S.facts = computeFacts({ prevFen, uci: from + to + (m.promotion || ''), prev, cur, label, color: m.color }); } catch { /* no facts */ }
  }
  const facts = S.facts;
  resetExplain();
  S.facts = facts;
  if (facts) S.explain.facts = facts;
  const auto = !!(S.facts && settings.auto && !settings.quiet && S.hasClaude && label && (label.label === 'mistake' || label.label === 'blunder'));
  const playedVet = suggested ? suggested.items.find((i) => i.san === m.san) : null;
  S.log.event('move', {
    by: 'you', ply: ply + 1, san: m.san, thinkMs, hintsUsed,
    label: label ? label.label : undefined, loss: label ? Math.round(label.loss) : undefined,
    issue: issueOf(S.facts, label),
    nice: S.facts && S.facts.ourFork ? 'fork' : S.facts && S.facts.weCreatedPin && S.facts.weCreatedPin[0] ? 'pin' : undefined,
    nudge: S.nudge && S.nudge.fen === prevFen ? (S.nudge.accepted ? 'accepted' : 'ignored') : undefined,
    book: note.includes('Not a book') ? 'off-book' : note.includes('Book move') ? 'book' : undefined,
    // what the app suggested, so it can be compared with what was played
    engineTop: sanFromUci(prevFen, prev && prev.best) || undefined,
    engineBest: S.facts && S.facts.bestMove ? S.facts.bestMove : undefined,
    bookSuggested: suggested ? suggested.items.map((i) => i.san + ':' + i.verdict) : undefined,
    playedBookVerdict: playedVet ? playedVet.verdict : undefined,
    evalAfter: S.facts && S.facts.evalAfter !== null ? Math.round(S.facts.evalAfter * 10) / 10 : undefined,
    opening: S.opening ? S.opening.name : undefined,
  });
  // "Good" covers moves a little behind the best one: say how far behind, in pawns, so it is not mistaken for "best".
  if (S.facts && label && label.label === 'good' && S.facts.evalBefore != null && S.facts.evalAfter != null) {
    const behind = S.facts.evalBefore - S.facts.evalAfter;
    if (label.stillWinning && S.facts.bestMove && !label.lostMate && !label.mateSlower) $('play-feedback').textContent = `${m.san}: Good. You are still clearly winning, though ${S.facts.bestMove} was stronger.`;
    else if (behind >= 0.1 && S.facts.bestMove && !label.lostMate && !label.mateSlower) $('play-feedback').textContent = `${m.san}: Good, about ${behind.toFixed(1)} pawns behind the best (${S.facts.bestMove}).`;
  }
  // A faster win was available (for example mate in 1) even though the move kept the win.
  if (S.facts && label && label.label === 'best' && S.facts.missed === 'checkmate') {
    $('play-feedback').textContent += ` There was a faster win: ${S.facts.bestMove}.`;
  }
  // Resolves when the bot has replied (or at once if the game is over), so Claude can be told what really happened.
  let replyDoneFn;
  const replyReady = new Promise((r) => { replyDoneFn = r; });
  S.replyDone = S.game.isGameOver() ? null : replyDoneFn;
  if (S.game.isGameOver()) replyDoneFn();
  if (S.facts && label.label !== 'best') {
    S.explain.text = templateExplanation(S.facts); // free, exact facts straight away
    S.explain.open = !settings.quiet && (label.label === 'mistake' || label.label === 'blunder');
    // Find the engine's better moves (and why) for slips. Claude's wording waits briefly so it can use them.
    let altsReady = Promise.resolve();
    if (eng && ['inaccuracy', 'mistake', 'blunder'].includes(label.label)) {
      altsReady = eng.analyseMulti(prevFen, 11, 3).then((multi) => {
        if (S.facts !== facts) return; // the move was taken back or a new one was played
        const alts = buildAlternatives({ prevFen, multi, color: m.color, playedUci: from + to + (m.promotion || '') });
        facts.alternatives = alts;
        // The first search and this one can disagree on the top move. Show one answer everywhere: the top of this list.
        const topLine = (multi || []).find((l) => l.best && l.best !== from + to + (m.promotion || ''));
        if (topLine && alts[0] && facts.bestMove && alts[0].san !== facts.bestMove) {
          const old = facts.bestMove;
          facts.bestMove = alts[0].san;
          facts.bestWhy = alts[0].reasons;
          facts.bestLine = alts[0].line;
          if (label) label.engineBest = topLine.best;
          const fb = $('play-feedback');
          if (fb.textContent.includes(`Better: ${old}.`)) fb.textContent = fb.textContent.replace(`Better: ${old}.`, `Better: ${alts[0].san}.`);
          S.explain.text = templateExplanation(facts);
          renderExplain();
        }
        // Only list a move as "better" if it is really better than the one played (0.7 pawns, the Good limit). Past +-10
        // pawns the numbers are noise, so two winning moves are never shown as better than each other.
        const cap = (v) => Math.max(-10, Math.min(10, v));
        const playedEval = facts.evalAfter;
        const shown = alts.filter((a) => a.mate !== null && a.mate > 0 ? true : a.evalForUser == null || playedEval == null || cap(a.evalForUser) - cap(playedEval) >= 0.7);
        renderBetter(shown, facts);
        S.log.event('better', { ply: ply + 1, alts: shown.map((a) => ({ san: a.san, why: a.reasons.join(' and ') })) });
      }).catch(() => {});
    }
    // Claude's wording waits for the bot's real reply (so it describes what happened), up to a few seconds.
    if (auto) Promise.race([Promise.all([altsReady, replyReady]), new Promise((r) => setTimeout(r, 9000))]).then(() => { if (S.facts === facts) runExplain(true); });
  }
  renderExplain();
  render();
  saveResume();
  nextTurn();
}

// ---------- explanation box: ask once, then show / hide ----------

// "Better moves": the engine's other good moves with a reason for each.
function renderBetter(alts, facts) {
  const box = $('better');
  box.innerHTML = '';
  if (!alts || !alts.length) { box.hidden = true; return; }
  const h = document.createElement('div');
  h.className = 'better-head';
  h.textContent = 'Better moves';
  box.appendChild(h);
  const showEval = (e, mate) => (mate ? `mate in ${Math.abs(mate)}` : e === null ? '' : (e > 0 ? '+' : '') + e.toFixed(1));
  if (facts && facts.evalAfter !== null && facts.evalAfter !== undefined) {
    const you = document.createElement('div');
    you.className = 'better-you';
    you.textContent = `Your move ${facts.move}: ${showEval(facts.evalAfter)}`;
    box.appendChild(you);
  }
  for (const a of alts) {
    const row = document.createElement('div');
    row.className = 'better-row';
    const top = document.createElement('div');
    top.className = 'better-top';
    const san = document.createElement('strong');
    san.textContent = a.san;
    const ev = document.createElement('span');
    ev.className = 'better-eval';
    ev.textContent = showEval(a.evalForUser, a.mate);
    top.append(san, ev);
    const why = document.createElement('div');
    why.className = 'better-why';
    why.textContent = a.reasons.length ? `It ${a.reasons.join(' and ')}.` : 'It does not win anything by force. It is a quieter move that improves how your pieces work together or how safe your king is.';
    const line = document.createElement('div');
    line.className = 'better-line';
    line.textContent = a.line.length > 1 ? `Engine line: ${a.line.join(' ')}` : '';
    row.append(top, why);
    if (a.sacrifice) {
      const sac = document.createElement('div');
      sac.className = 'better-why';
      sac.textContent = a.sacrifice;
      row.appendChild(sac);
    }
    if (line.textContent) row.appendChild(line);
    box.appendChild(row);
  }
  box.hidden = false;
}

function resetExplain() {
  if ($('better')) $('better').hidden = true;
  if ($('recap') && S.active) $('recap').hidden = true;
  if (explainCtl) explainCtl.abort();
  S.facts = null;
  S.explain = { facts: null, text: '', loading: false, open: false, claudeDone: false };
  renderExplain();
}

function renderExplain() {
  const e = S.explain || { facts: null, text: '', loading: false, open: false };
  const btn = $('explain'), box = $('play-explain');
  box.hidden = !e.open || !e.text;
  box.textContent = e.text;
  btn.disabled = !e.facts;
  btn.textContent = e.open ? 'Hide' : 'Why?';
  $('better').classList.toggle('later-hide', !e.open);
  $('ask-claude').hidden = !(e.open && e.facts && !e.claudeDone && !e.loading && S.hasClaude);
}

// The button only shows or hides. The first press on a move shows the free, exact explanation;
// Claude is asked separately (or automatically for mistakes and blunders).
function toggleExplain() {
  const e = S.explain;
  if (!e || !e.facts) return;
  if (e.open) e.open = false;
  else { if (!e.text) e.text = templateExplanation(e.facts); e.open = true; compareBest(e); }
  renderExplain();
}

// For a "best" move, the first time Why? is opened, look at the engine's other choices so the explanation can say
// how much better this move was. It waits until asked so it never slows the game down.
function compareBest(e) {
  const f = e.facts, eng = getEngine();
  if (!f || !eng || f.label !== 'best' || f.alternatives || f.comparing) return;
  f.comparing = true;
  eng.analyseMulti(f.prevFen, 11, 4).then((multi) => {
    f.alternatives = buildAlternatives({ prevFen: f.prevFen, multi, color: f.color, playedUci: f.uci });
    if (S.explain === e && !e.claudeDone) { e.text = templateExplanation(f); renderExplain(); }
  }).catch(() => { f.comparing = false; });
}

// Ask Claude to explain the last move in plain English. Falls back to the computed facts in words.
async function runExplain(auto = false) {
  const e = S.explain;
  const f = e && e.facts;
  if (!f || e.loading || e.claudeDone) { if (e) { e.open = true; renderExplain(); } return; }
  S.log.event('explain', { auto, ply: S.game.history().length, move: f.move });
  if (explainCtl) explainCtl.abort();
  const ctl = (explainCtl = new AbortController());
  e.loading = true; e.open = true;
  e.text = 'Asking Claude…';
  renderExplain();
  try {
    const r = await askClaude(f, settings, { signal: ctl.signal, onText: ({ text }) => { if (S.explain === e && !ctl.signal.aborted) { e.text = text; renderExplain(); } } });
    if (S.explain === e && !ctl.signal.aborted) { e.text = r.text + (r.truncated ? ' …' : ''); e.claudeDone = true; }
  } catch (err) {
    if (ctl.signal.aborted || S.explain !== e) return;
    const why = err && err.code === 'unavailable' ? ''
      : err && err.code === 'not_granted' ? 'Claude was not allowed for this page.'
      : `Claude could not answer (${(err && err.code) || 'error'}).`;
    e.text = templateExplanation(f) + (why ? '\n(' + why + ')' : '');
    e.claudeDone = true; // do not keep re-asking after a failure; the viewer can retry with the next move
  } finally {
    if (S.explain === e) { e.loading = false; renderExplain(); }
  }
}

// Compare a move with the opening book at the position it was played from.
function bookNote(fen, san) {
  const bm = bookMoves(fen);
  if (!bm.length) return '';
  const hit = bm.find((b) => b.san === san);
  if (hit) return ` Book move (${baseNames(hit.names, 2).join(', ')}).`;
  return ` Not a book move. Book moves here: ${bm.slice(0, 3).map((b) => b.san).join(', ')}.`;
}

function recomputeOpening() {
  S.opening = null;
  const g = new Chess();
  const o0 = lookup(g.fen());
  if (o0) S.opening = o0;
  for (const m of S.game.history()) {
    g.move(m);
    const o = lookup(g.fen());
    if (o) S.opening = o;
  }
}

function showFeedback(label, m, note = '') {
  const box = $('play-feedback');
  box.className = 'feedback' + (label ? ' ' + label.label : '');
  if (!label) { box.textContent = `You played ${m.san}.` + note; return; }
  // One short line. The detail (why, better moves, book notes) is one tap away under "Why?".
  let txt = `${m.san}: ${LABEL_TEXT[label.label]}`;
  const top = label.engineBest ? sanFromUci(label.prevFen, label.engineBest) : null;
  if (label.label === 'best') txt += top && !label.isEngineMove ? `, about equal to ${top}. Well done.` : '. Well done.';
  else if (label.label === 'good') {
    txt += label.mateSlower && top ? `. You still mate, but ${top} was ${label.mateSlower === 1 ? 'a move' : label.mateSlower + ' moves'} faster.`
      : label.lostMate && top ? `. You are still winning big, but ${top} had a forced checkmate.` : '.';
  } else {
    if (top) txt += `. Better: ${top}.`;
    if (label.stillWinning) txt += ' You are still clearly winning.';
    if (label.pawnsLost) txt += ` It cost about ${label.pawnsLost.toFixed(1)} more pawns in a game that was already hard.`;
    if (label.label === 'mistake' || label.label === 'blunder') txt += ' You can take it back and try again.';
  }
  box.textContent = txt;
}

// ---------- Think first: a gentle warning when the bot has really created a threat ----------

async function threatCheck() {
  const nudge = $('nudge');
  nudge.hidden = true;
  if (!settings.nudge || settings.quiet) return;
  const fen = S.game.fen();
  const eng = getEngine();
  const info = nullMovePosition(fen);
  if (!eng || !info) return; // in check: the threat is obvious
  const res = await S.turnEval;
  if (!res || S.game.fen() !== fen) return;
  let threatRes;
  try { threatRes = await eng.analyse(info.fen, 10); } catch { return; }
  if (S.game.fen() !== fen || !S.active) return;
  S.threatCache = { fen, res: threatRes };
  const q = threatQuestion({ fen, color: S.color, curRes: res, threatRes, kid: settings.kid });
  // Only warn about a threat that is both big and concrete: mate, a fork, or losing a piece. Never about vague "pressure".
  if (!q || !['mate', 'fork', 'bigcapture'].includes(q.kind) || q.drop < 12) return;
  // At most one warning every three of your moves, so it does not become noise.
  const nowPly = S.game.history().length;
  if (S.lastNudgePly && nowPly - S.lastNudgePly < 6 && q.kind !== 'mate') return;
  S.lastNudgePly = nowPly;
  if (S.coachFen === fen) return; // already being coached on this move
  S.nudge = { fen, accepted: false };
  nudge.innerHTML = '';
  const msg = document.createElement('span');
  msg.textContent = settings.kid ? 'Careful! The bot is up to something. Can you spot it?' : "Heads up: the bot's last move creates a threat. Can you spot it?";
  const check = document.createElement('button');
  check.className = 'primary'; check.textContent = 'Check it';
  const skip = document.createElement('button');
  skip.className = 'linkbtn'; skip.textContent = 'I see it';
  check.onclick = () => {
    S.nudge.accepted = true;
    S.log.event('nudge', { action: 'accepted', ply: S.game.history().length + 1 });
    nudge.hidden = true;
    S.coachFen = fen;
    const card = $('coach-card');
    runQuestions(card, [q], {
      title: 'Think first',
      finalText: 'Now choose your move.',
      onAnswer: (rec) => S.log.event('coach', { ...rec, kind: 'nudge', ply: S.game.history().length + 1 }),
      escape: { label: 'Skip', run: closeCoach },
      final: [{ label: 'Got it', primary: true, run: closeCoach }],
    });
    card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  skip.onclick = () => { S.log.event('nudge', { action: 'dismissed', ply: S.game.history().length + 1 }); nudge.hidden = true; };
  nudge.append(msg, check, skip);
  nudge.hidden = false;
  S.log.event('nudge', { action: 'shown', ply: S.game.history().length + 1 });
}

// ---------- Coach me: questions first, the exact move only if you ask ----------

function closeCoach() { $('coach-card').hidden = true; S.coachFen = null; $('nudge').hidden = true; }

async function coachMe() {
  if (!S.active || S.busy || S.game.turn() !== S.color) return;
  const card = $('coach-card');
  if (!card.hidden && S.coachFen === S.game.fen()) return; // already open
  const fen = S.game.fen();
  S.coachFen = fen;
  card.hidden = false;
  card.textContent = 'Looking at the position…';
  let res = await S.turnEval;
  if (S.game.fen() !== fen || !S.active) return;
  if (!res || !res.best) { card.textContent = 'The engine is still thinking. Press Coach me again in a moment.'; S.coachFen = null; return; }
  // The engine's first choice can be a move that simply hangs a piece. Unless the game is already lost, suggest the
  // safest of its near-best moves instead. When you are 3 or more pawns behind, a trap (a piece offered on purpose) is
  // often the best chance to come back, so the engine's own choice stays, with a warning that it can be captured.
  try {
    const lostNow = res.mate === null && res.cp !== null && res.cp !== undefined && (S.color === 'w' ? 1 : -1) * res.cp <= -300;
    const eng0 = lostNow ? null : getEngine();
    if (eng0) {
      const multi = await eng0.analyseMulti(fen, 12, 5);
      if (S.game.fen() !== fen || !S.active) return;
      const pick = pickSafeHint(fen, multi, res.best);
      if (pick && pick.best !== res.best) res = { ...res, best: pick.best, pv: pick.pv, cp: pick.cp, mate: pick.mate };
    }
  } catch { /* keep the engine's own choice */ }

  // What would the other side do if it were their move? (skipped when you are in check)
  let threatRes = null;
  const info = nullMovePosition(fen);
  const eng = getEngine();
  if (S.threatCache && S.threatCache.fen === fen) threatRes = S.threatCache.res; // already worked out for the warning
  else if (info && eng) { try { threatRes = await eng.analyse(info.fen, 10); } catch { threatRes = null; } }
  if (S.game.fen() !== fen || !S.active) return;

  const common = { fen, color: S.color, bestUci: res.best, kid: settings.kid };
  const qs = [];
  const t = threatQuestion({ fen, color: S.color, curRes: res, threatRes, kid: settings.kid });
  if (t) qs.push(t);
  // Fewer questions at higher levels; everyone can always ask for the answer.
  if (settings.level !== 'club' || !t) { const k = kindQuestion(common); if (k) qs.push(k); }
  if (settings.level === 'learning' || settings.level === 'beginner') { const p = pieceQuestion(common); if (p) qs.push(p); }
  if (!qs.length) {
    // Nothing concrete to ask about this position. Do not use up a hint silently: let the player choose.
    card.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'cc-stem';
    p.textContent = 'No tactic or threat stands out here, so there is no useful question to ask. Think about developing your pieces, protecting your king and fighting for the center, or ask to see the engine move.';
    const row = document.createElement('div');
    row.className = 'cc-actions';
    const show = document.createElement('button');
    show.textContent = 'Show me the move';
    show.onclick = () => { revealMove(res.best, res); closeCoach(); };
    const close = document.createElement('button');
    close.className = 'primary';
    close.textContent = 'Close';
    close.onclick = closeCoach;
    row.append(close, show);
    card.append(p, row);
    return;
  }

  runQuestions(card, qs, {
    title: 'Coach me',
    finalText: 'Now make your move, or ask to see the engine\'s move.',
    onAnswer: (rec) => S.log.event('coach', { ...rec, ply: S.game.history().length + 1 }),
    onHighlight: (sqs) => { S.hintMove = sqs; S.hintLevel = 2; render(); },
    escape: { label: 'Just show me the move', run: () => { revealMove(res.best, res); closeCoach(); } },
    final: [
      { label: 'Show me the move', primary: false, run: () => { revealMove(res.best, res); closeCoach(); } },
      { label: 'Close', run: closeCoach },
    ],
  });
  card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// Showing the exact move is the only part that counts as using a hint.
function revealMove(uci, res = null) {
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  const san = sanFromUci(S.game.fen(), uci) || uci;
  S.turnHints = (S.turnHints || 0) + 1;
  S.log.event('hint', { level: 2, ply: S.game.history().length + 1, suggested: san });
  S.hintLevel = 2; S.hintMove = [from, to];
  const why = describeMove(S.game.fen(), uci, S.color).reasons;
  let text = `Try ${san}${why.length ? `. It ${why.join(' and ')}` : ', a quiet improving move'}.`;
  // Be honest when the suggestion is a trick (a piece that can be taken) or when the game is already lost.
  try {
    const fen = S.game.fen();
    const same = res && res.best === uci;
    if (swingOf(fen, uci) <= -1) {
      const g = new Chess(fen);
      const line = [];
      for (const u of (same && res.pv ? res.pv : []).slice(0, 5)) { try { line.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
      text += ` Careful: this leaves something of yours that can be captured, so only play it if you see why it works.${line.length >= 3 ? ` The engine's idea: ${line.join(' ')}.` : ''}`;
    }
    if (same && res.mate === null && res.cp !== null && res.cp !== undefined) {
      const mine = (S.color === 'w' ? 1 : -1) * res.cp / 100;
      if (mine <= -3) text += ` You are clearly behind here (${mine.toFixed(1)}), so this is the toughest try, not a way back to equal.`;
    }
  } catch { /* the plain hint is enough */ }
  $('play-hint').textContent = text;
  render();
}

// Taking back a mistake or blunder first asks, once, what was wrong with it. It can always be skipped.
function takeBack() {
  if (S.busy || !S.game) return;
  const f = S.facts;
  if (f && (f.label === 'mistake' || f.label === 'blunder') && S.tbAsked !== f) {
    const q = mistakeQuestion(f, S.color);
    if (q) {
      S.tbAsked = f;
      const card = $('coach-card');
      runQuestions(card, [q], {
        title: 'Before you take it back',
        finalText: 'Ready to try again?',
        onAnswer: (rec) => S.log.event('coach', { ...rec, kind: 'takeback', ply: S.game.history().length }),
        escape: { label: 'Just take it back', run: () => { closeCoach(); doTakeBack(); } },
        final: [{ label: 'Take it back', primary: true, run: () => { closeCoach(); doTakeBack(); } }],
      });
      card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
  }
  doTakeBack();
}

function doTakeBack() {
  if (!S.active && !S.game) return;
  if (S.busy) return;
  const hist = S.game.history({ verbose: true });
  if (!hist.some((m) => m.color === S.color)) return;
  S.token++;
  S.active = true;
  const undone = [];
  for (;;) {
    const m = S.game.undo();
    S.labels.length = S.game.history().length;
    if (m) undone.push(m.san);
    if (!m || m.color === S.color) break;
  }
  S.log.reopen();
  S.log.event('takeback', { undone, toPly: S.game.history().length });
  const h = S.game.history({ verbose: true });
  S.last = h.length ? { from: h[h.length - 1].from, to: h[h.length - 1].to } : null;
  S.selected = null; S.targets = [];
  recomputeOpening();
  resetExplain(); S.ended = null; S.anim = null;
  saveResume();
  // Show where we are now: how your previous move was rated, and how the position stands.
  const fb = $('play-feedback');
  const hv = S.game.history({ verbose: true });
  let mineIdx = -1;
  hv.forEach((m, i) => { if (m.color === S.color) mineIdx = i; });
  const prevLab = mineIdx >= 0 ? S.labels[mineIdx] : null;
  const where = `Back at move ${Math.floor(hv.length / 2) + 1}.`;
  const lead = prevLab ? `${where} Your last move, ${hv[mineIdx].san}, was rated ${LABEL_TEXT[prevLab.label].toLowerCase()}.` : `${where} Try a different idea.`;
  fb.className = 'feedback' + (prevLab ? ' ' + prevLab.label : '');
  fb.textContent = lead;
  $('play-hint').textContent = '';
  $('review-play').hidden = true;
  nextTurn();
  // Add the position's status once the engine has looked at it.
  const fenNow = S.game.fen();
  Promise.resolve(S.turnEval).then((res) => {
    if (!res || S.game.fen() !== fenNow || fb.textContent !== lead) return;
    const cp = cpOf(res);
    if (cp === null) return;
    const mine = (S.color === 'w' ? 1 : -1) * cp / 100;
    const word = mine >= 1.5 ? 'you are clearly ahead' : mine >= 0.5 ? 'you are slightly ahead' : mine > -0.5 ? 'the position is about equal' : mine > -1.5 ? 'you are slightly behind' : 'you are clearly behind';
    fb.textContent = `${lead} Position now: ${word} (${mine > 0 ? '+' : ''}${mine.toFixed(1)}).`;
  }).catch(() => {});
}

function finishNaturally() {
  const g = S.game;
  let msg;
  if (g.isCheckmate()) msg = g.turn() === S.color ? 'Checkmate. The bot wins.' : 'Checkmate! You win!';
  else if (g.isStalemate()) msg = materialLead(g, S.color) >= 3 ? 'Stalemate: a draw. The bot had no legal move and was not in check, so nobody wins. You were winning, so this is a missed checkmate.' : 'Stalemate: a draw. The side to move had no legal move and was not in check.';
  else if (g.isThreefoldRepetition()) msg = 'Draw by repetition.';
  else if (g.isInsufficientMaterial()) msg = 'Draw: not enough pieces to checkmate.';
  else msg = 'Draw.';
  const result = g.isCheckmate() ? (g.turn() === S.color ? 'loss' : 'win') : 'draw';
  endGame(msg, result);
}

// ---------- game recap: your biggest slips (with a better move) and your best moments ----------
function recapFromLog(rec) {
  let moves = [], betters = [];
  for (const e of rec.events) {
    if (e.type === 'move') moves.push(e);
    else if (e.type === 'better') betters.push(e);
    else if (e.type === 'takeback') { moves = moves.filter((m) => m.ply <= e.toPly); betters = betters.filter((b) => b.ply <= e.toPly); }
  }
  const mine = moves.filter((m) => m.by === 'you');
  const slips = mine.filter((m) => ['inaccuracy', 'mistake', 'blunder'].includes(m.label)).sort((a, b) => (b.loss || 0) - (a.loss || 0)).slice(0, 3)
    .map((m) => { const b = [...betters].reverse().find((x) => x.ply === m.ply); return { ...m, better: b && b.alts && b.alts[0] ? b.alts[0] : null }; });
  const nice = mine.filter((m) => m.nice && (m.label === 'best' || m.label === 'good')).slice(0, 3);
  return { mine, slips, nice };
}

function renderRecap() {
  const box = $('recap');
  const rec = S.log && S.log.rec;
  if (!rec) { box.hidden = true; return; }
  const { mine, slips, nice } = recapFromLog(rec);
  box.innerHTML = '';
  const add = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; box.appendChild(e); return e; };
  add('div', 'recap-head', 'Game recap');
  const count = (l) => mine.filter((m) => m.label === l).length;
  add('p', 'recap-sum', `You played ${mine.length} moves: ${count('best')} best, ${count('good')} good, ${count('inaccuracy')} inaccuracies, ${count('mistake')} mistakes, ${count('blunder')} blunders.`);
  if (nice.length) {
    add('div', 'recap-sub', 'Good moments');
    for (const m of nice) add('p', 'recap-item', `Move ${Math.ceil(m.ply / 2)}: ${m.san} made a ${m.nice}. Well spotted.`);
  }
  if (slips.length) {
    add('div', 'recap-sub', 'Your biggest slips');
    for (const m of slips) {
      const wrap = document.createElement('div');
      wrap.className = 'recap-item';
      const t = document.createElement('div');
      t.className = 'recap-title';
      t.textContent = `Move ${Math.ceil(m.ply / 2)}: ${m.san}, ${LABEL_TEXT[m.label].toLowerCase()} (cost about ${m.loss} points)`;
      wrap.appendChild(t);
      if (m.issue) { const w = document.createElement('div'); w.textContent = `You ${m.issue}.`; wrap.appendChild(w); }
      const better = m.better ? `${m.better.san}${m.better.why ? `, which ${m.better.why.replace(/^it /, '')}` : ''}` : m.engineTop || m.engineBest || null;
      if (better) { const b = document.createElement('div'); b.className = 'recap-better'; b.textContent = `Better: ${better}`; wrap.appendChild(b); }
      box.appendChild(wrap);
    }
  } else if (mine.length > 3) add('p', 'recap-item', 'No inaccuracies, mistakes or blunders. Nicely played.');
  if (S.ended && S.ended.lessons) add('p', 'recap-lesson', S.ended.lessons);
  box.hidden = false;
}

function lessonsText(st) {
  if (!st || !st.issues || !st.issues.length) return st && st.yourMoves > 3 ? 'No big slips this game. Nicely played.' : '';
  const [top] = st.issues;
  const list = st.issues.map((i) => `${i.issue} (${i.count}×)`).join(', ');
  return `Your slips: ${list}. ${LESSON_TIP[top.issue] || ''}`.trim();
}

function endGame(msg, result = 'ended') {
  if (S.log) { try { S.log.rec.pgn = S.game.pgn(); } catch { /* keep going */ } S.log.end(result); }
  clearResume();
  S.active = false; S.busy = false; S.token++;
  const titles = { win: 'You win!', loss: 'You lost', draw: 'Draw', resigned: 'You resigned' };
  const st = S.log ? S.log.stats() : null;
  const mm = st ? `${Math.floor(st.durationSec / 60)}:${String(st.durationSec % 60).padStart(2, '0')}` : '';
  S.ended = {
    title: titles[result] || 'Game over', sub: msg, dismissed: false,
    stats: st ? `${st.yourMoves} moves · ${st.hints} hints · ${st.takebacks} take-backs · ${mm}` : '',
    lessons: lessonsText(st),
  };
  setStatus(msg + ' Press Review to go through your game, or Take back to continue.');
  $('review-play').hidden = false;
  render();
  if (result === 'win') { setTimeout(() => { celebrate(); sfx.win(); }, 1000); }
}

// ---------- play clock (just a gentle cue; there is no time limit) ----------

const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
function tickClock() {
  const box = $('play-clock');
  const on = !!settings.clock && !!S.game && !!S.active && !S.ended;
  box.hidden = !on;
  if (!on) return;
  const mine = S.game.turn() === S.color && S.turnStartedAt;
  const sec = mine ? Math.floor((Date.now() - S.turnStartedAt) / 1000) : 0;
  $('clock-move').textContent = mine ? `This move ${mmss(sec)}` : 'Bot is moving';
  const played = S.log ? Math.floor((Date.now() - S.log.t0) / 1000) : 0;
  $('clock-game').textContent = `Game ${mmss(played)}`;
  const fill = $('clock-fill');
  fill.style.width = (mine ? Math.min(100, (sec / 60) * 100) : 0) + '%';
  fill.className = sec >= 60 ? 'slow' : sec >= 30 ? 'mid' : '';
}

// ---------- rendering ----------

function render() {
  if (!S.game) return;
  const hintSq = S.hintLevel === 2 && S.hintMove ? S.hintMove : null;
  $('ask-box').hidden = !S.hasClaude; // asking Claude only exists inside claude.ai
  const anim = S.anim; S.anim = null; // play each move animation once
  let fallen = null;
  if (S.game.isCheckmate()) {
    const loser = S.game.turn();
    for (const row of S.game.board()) for (const p of row) if (p && p.type === 'k' && p.color === loser) fallen = p.square;
  }
  const wait = anim ? 0 : animatingFor($('play-board')); // a redraw now would cut a move animation short
  if (wait > 0) { clearTimeout(S.redrawT); S.redrawT = setTimeout(render, wait + 20); }
  else drawBoard($('play-board'), {
    fen: S.game.fen(), flipped: S.flipped, last: S.last,
    selected: S.selected, targets: S.targets, hint: hintSq, onSquare, anim, fallen,
  });
  if (anim) { // the sound that goes with the move, timed to when the piece lands
    const t = moveTiming(anim), snd = S.game.isCheckmate() ? sfx.mate : S.game.inCheck() ? sfx.check : (anim.captured || anim.ep) ? sfx.capture : sfx.move;
    if (anim.opp) setTimeout(snd, t.delay + t.dur * 0.85); else snd();
  }
  const e = S.ended;
  $('end-banner').hidden = !(e && !e.dismissed);
  if (e) { $('end-title').textContent = e.title; $('end-sub').textContent = e.sub; $('end-stats').textContent = e.stats; $('end-lessons').textContent = e.lessons || ''; }
  const here = lookup(S.game.fen());
  if (here) S.opening = here;
  // The opening chip only matters early in the game; after that it just takes up room.
  // Name the side an opening belongs to: a "Defense" is Black's choice, anything else is White's.
  // If the game has left the named lines, say so instead of showing a stale name as if it still applied.
  if (S.opening && S.game.history().length <= 30) {
    const owner = /Defen[cs]e/.test(S.opening.name) ? "Black's setup" : "White's opening";
    $('play-opening').textContent = `${owner}: ${S.opening.name}${here ? '' : ' - the game has left the named lines'}`;
  } else $('play-opening').textContent = '';
  const bm = bookMoves(S.game.fen());
  if (S.active && S.game.turn() === S.color && !S.busy) {
    const vet = S.bookVet && S.bookVet.fen === S.game.fen() ? S.bookVet : null;
    const mark = { agrees: '✓', playable: '~', disagrees: '✗' };
    $('book-help').hidden = !bm.length;
    if (bm.length) {
      const items = bm.slice(0, 4).map((b) => {
        const v = vet && vet.items.find((i) => i.san === b.san);
        return `${b.san} ${v ? mark[v.verdict] : '…'} (${baseNames(b.names, 1).join(', ')})`;
      });
      let t = 'Opening book moves (named openings): ' + items.join('; ') + '.';
      if (vet && vet.engineTop && !bm.some((b) => b.san === vet.engineTop)) t += ` Engine's top pick: ${vet.engineTop} (not in the book).`;
      if (!vet) t += ' Checking them with the engine…';
      $('play-book').textContent = t;
    } else {
      $('play-book').textContent = ''; // out of the book: show nothing, the line is only useful in the opening
    }
  } else { $('play-book').textContent = ''; $('book-help').hidden = true; }
  $('hint').disabled = !S.active || S.busy || S.game.turn() !== S.color;
  $('takeback').disabled = S.busy || !S.game.history({ verbose: true }).some((m) => m.color === S.color);
  const box = $('play-moves');
  box.innerHTML = '';
  const hist = S.game.history({ verbose: true });
  for (let i = 0; i < hist.length; i += 2) {
    const num = document.createElement('span');
    num.className = 'num'; num.textContent = i / 2 + 1 + '.';
    box.appendChild(num);
    for (const j of [i, i + 1]) {
      const cell = document.createElement('span');
      if (j < hist.length) {
        cell.textContent = hist[j].san;
        cell.className = 'tapmove';
        cell.onclick = () => { $('san-tip').textContent = `${hist[j].san}: ${sanMeaning(hist[j].before, hist[j].san) || ''}`; $('san-tip').hidden = false; };
        const lab = S.labels[j];
        if (lab) {
          const mk = document.createElement('span');
          mk.className = 'mark ' + lab.label; mk.textContent = LABEL_MARK[lab.label]; mk.title = LABEL_TEXT[lab.label];
          cell.appendChild(mk);
        }
      }
      box.appendChild(cell);
    }
  }
  box.scrollTop = box.scrollHeight;
}
