// Puzzle trainer used by the Midgame and Finish tabs. Puzzles come from the Lichess puzzle database (CC0), which
// were found in real games played by real people; data/puzzles.json is a curated sample built by tools/build_puzzles.py.
// In each puzzle the first move is the opponent's; the rest alternate between you and them.
import { Chess } from './vendor/chess.js';
import { LessonBoard, animOf } from './lessonboard.js';
import { startAttempt, endAttempt } from './trainlog.js';
import { confetti } from './fx.js';
import { explainPuzzle, explainWrong } from './pexplain.js';

const KEY = 'chesscoach.puzzles';
let DATA = null;
let loading = null;

export const TIPS = {
  fork: 'Look for one move that attacks two valuable things at once. Knights are the best at it, but queens and pawns fork too.',
  pin: 'A pinned piece cannot move without exposing something behind it. Look for a piece in line with a king or queen.',
  skewer: 'A skewer attacks a valuable piece so it must move, and then you take the piece behind it.',
  discoveredAttack: 'Move one piece out of the way so the piece behind it attacks. The piece that moves can make a threat of its own.',
  hangingPiece: 'Something of theirs has no defender. List their pieces, and look for the one that nothing protects.',
  trappedPiece: 'A piece with no safe squares can be won. Attack it, and check that every square it could run to is covered.',
  defensiveMove: 'You are in trouble. Find what they threaten, then the one move that stops it.',
  attraction: 'Force a piece (often their king) onto a square where it can be attacked, usually with a sacrifice.',
  deflection: 'Lure a defending piece away from the job it is doing, so something else falls.',
  quietMove: 'The winning move is not a check or a capture. It sets up a threat they cannot stop.',
  sacrifice: 'Give something up to win more. Count what you get for it before you do it.',
  backRankMate: 'A king stuck behind its own pawns on the back row can be mated by a rook or queen. Look for it, for both sides.',
  mateIn1: 'List every check. One of them is checkmate: the king has no square to go to and nothing can take or block.',
  mateIn2: 'Look at your checks first. Often a quiet move or a sacrifice forces the mate next move.',
  mateIn3: 'Start with checks and sacrifices that drive the king to the edge, then count the escape squares.',
  smotheredMate: 'A king surrounded by its own pieces can be mated by a knight. The queen sacrifice that forces it is the classic idea.',
  pawnEndgame: 'In pawn endings the king is the strongest piece. Count the squares, and think about the opposition.',
  rookEndgame: 'Keep your rook active, behind passed pawns, and your king close to the action.',
  queenEndgame: 'Beware of perpetual check. A queen and a far-advanced pawn can win or draw depending on the checks.',
  bishopEndgame: 'Bishops are strong when pawns are on both sides. Look for passed pawns and squares the bishop controls.',
  knightEndgame: 'Knights are slow. Count the moves to reach a square and keep the king close.',
  promotion: 'A pawn about to promote is worth a queen. Clear the way, or decide whether to promote to something else.',
  advancedPawn: 'A pawn far up the board ties their pieces down. Help it, or clear the way.',
  zugzwang: 'Sometimes every move makes it worse. Find the move that leaves them with only bad choices.',
  crushing: 'You are winning. Find the move that wins material or the game, and check their reply before you play it.',
  advantage: 'You can keep a clear edge. Find the move that keeps it without giving them counterplay.',
  equality: 'You are worse, but there is a way out. Look for the move that holds the draw: a check, a trap, a stalemate or a perpetual.'
};

const SHORT = {"fork": "one move attacks two things at once", "pin": "a piece cannot move without exposing a bigger one", "skewer": "attack the big piece so the one behind it falls", "discoveredAttack": "move one piece to unmask another", "hangingPiece": "something of theirs has no defender", "trappedPiece": "a piece with nowhere safe to go", "defensiveMove": "find the move that stops their threat", "attraction": "drag a piece onto a bad square", "deflection": "lure a defender away from its job", "quietMove": "a calm move that wins by threat", "sacrifice": "give something up to win more", "crushing": "you are winning: find the winning move", "advantage": "keep your edge", "equality": "you are worse: find the way out", "backRankMate": "mate on the back row", "mateIn1": "checkmate in one move", "mateIn2": "checkmate in two moves", "mateIn3": "checkmate in three moves", "smotheredMate": "a knight mates a king boxed in by its own pieces", "pawnEndgame": "only kings and pawns left", "rookEndgame": "rooks and pawns", "queenEndgame": "queens and pawns", "bishopEndgame": "bishops and pawns", "knightEndgame": "knights and pawns", "promotion": "turn a pawn into a queen", "advancedPawn": "a pawn close to promoting", "zugzwang": "every move they have makes things worse"};

function loadData() {
  if (DATA) return Promise.resolve(DATA);
  if (!loading) loading = fetch('data/puzzles.json').then((r) => r.json()).then((d) => (DATA = d)).catch(() => (DATA = { themes: {}, puzzles: [] }));
  return loading;
}
const prog = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const saveOne = (id, v) => { try { const p = prog(); p[id] = v; localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* optional */ } };

function sideChip(side) { const c = document.createElement('span'); c.className = 'sidechip ' + side; const d = document.createElement('i'); d.className = 'sdot'; c.append(d, side === 'w' ? 'You play White' : 'You play Black'); return c; }
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export async function puzzleById(id) { const d = await loadData(); return d.puzzles.find((x) => x.id === id) || null; }

// mount(container, { groups: ['mid'], title, intro, getEngine })
export async function mountPuzzles(container, opts) {
  const data = await loadData();
  const groups = opts.groups || [];
  const themes = Object.entries(data.themes).filter(([k, t]) => (opts.themes ? opts.themes.includes(k) : groups.includes(t.group)));
  const S = { att: null, list: [], i: -1, game: null, p: null, idx: 0, side: 'w', tries: 0, hintLevel: 0, busy: false, done: false, run: 0, last: null, phase: 'solve', threat: null, nullFen: null };

  container.innerHTML = '';
  const wrap = el('section', 'puzzles');
  if (!opts.player) wrap.appendChild(el('h3', 'rep-head', opts.title));
  if (opts.intro && !opts.player) wrap.appendChild(el('p', 'note small', opts.intro));
  const bar = el('div', 'row');
  const sel = el('select'); sel.setAttribute('aria-label', 'Puzzle theme');
  const all = el('option', '', 'Mixed'); all.value = 'all'; sel.appendChild(all);
  for (const [k, t] of themes) { const o = el('option', '', `${t.name} (${t.count})`); o.value = k; sel.appendChild(o); }
  const next = el('button', 'primary', 'Next puzzle'); next.type = 'button';
  const count = el('span', 'note small');
  bar.append(sel, next, count);
  if (!opts.player) wrap.appendChild(bar);
  const weak = el('div', 'note small weak');
  if (!opts.player) wrap.appendChild(weak);

  const sideTop = el('div', 'sidetop');
  wrap.appendChild(sideTop);
  const area = el('div', 'lesson-area puzzle-area');
  const bw = el('div', 'board-wrap'); const bd = el('div', 'board'); bd.setAttribute('aria-label', 'Chess board'); bw.appendChild(bd);
  const ctl = el('div', 'controls');
  const hintB = el('button', '', '💡 Hint'); const showB = el('button', 'linkbtn show-ans', 'Give up and show the answer'); const skipB = el('button', '', 'Skip'); const threatB = el('button', '', "I don't see a threat");
  for (const b of [hintB, showB, skipB, threatB]) b.type = 'button';
  threatB.hidden = true;
  ctl.append(threatB, hintB, skipB);
  // Showing the answer plays every remaining move and ends the puzzle, so it is small, set apart, and asks first.
  const giveUp = el('div', 'giveup'); const sure = el('div', 'giveup-ask'); sure.hidden = true;
  const sureYes = el('button', 'danger', 'Yes, show the whole answer'); const sureNo = el('button', '', 'No, keep trying');
  sureYes.type = 'button'; sureNo.type = 'button';
  sure.append(el('p', '', 'This plays every move of the solution for you and ends the puzzle.'), sureYes, sureNo);
  giveUp.append(showB, sure);
  if (opts.player) skipB.hidden = true;
  const panel = el('div', 'panel');
  const title = el('div', 'status'); const prompt = el('div', 'book'); const msg = el('div', 'feedback'); const hintBox = el('div', 'hintbox'); const why = el('div', 'explain');
  panel.append(title, prompt, msg, hintBox, why, giveUp);
  area.append(bw, ctl, panel);
  wrap.appendChild(area);
  container.appendChild(wrap);

  const board = new LessonBoard(bd, onMove);
  const flipped = () => S.side === 'b';
  const draw = (m) => S.phase === 'threat' ? drawThreat() : board.show({ fen: S.game.fen(), side: S.done || S.busy ? null : S.side, flipped: flipped(), last: S.last, hint: S.hintLevel === 3 ? S.hintSq : S.hintLevel === 2 ? [S.hintSq[0]] : null, anim: animOf(m) });

  function drawThreat() {
    board.show({ fen: S.nullFen, side: S.busy ? null : (S.side === 'w' ? 'b' : 'w'), flipped: flipped(), last: S.last });
  }

  function buildList() {
    const p = prog();
    let pool = data.puzzles.filter((x) => themes.some(([k]) => k === x.theme) && (sel.value === 'all' || x.theme === sel.value));
    pool = pool.sort((a, b) => ((p[a.id] ? 1 : 0) - (p[b.id] ? 1 : 0)) || a.rating - b.rating);
    if (sel.value === 'all') { // mix themes: interleave by rating among the unsolved
      const un = pool.filter((x) => !p[x.id]).sort((a, b) => a.rating - b.rating);
      pool = [...un.filter((_, i) => i % 1 === 0), ...pool.filter((x) => p[x.id])];
    }
    S.list = pool; S.i = -1;
    const solved = pool.filter((x) => p[x.id] && p[x.id].ok).length;
    count.textContent = `${solved} of ${pool.length} solved`;
    showWeak();
  }

  function start(i) {
    S.run++; clearTimeout(S.timer);
    S.i = i; S.p = S.list[i];
    if (!S.p) { msg.textContent = 'No puzzles here.'; return; }
    S.att = startAttempt('puzzle:' + container.id, S.p.id, { theme: S.p.theme, rating: S.p.rating });
    S.game = new Chess(S.p.fen); S.idx = 0; S.tries = 0; S.hintLevel = 0; S.hintSq = null; S.done = false; S.busy = true; S.last = null;
    S.side = S.game.turn() === 'w' ? 'b' : 'w'; // you play the other side from the one who moves first
    S.exp = explainPuzzle(S.p);
    hintBox.textContent = ''; why.textContent = ''; S.phase = 'solve'; threatB.hidden = true;
    giveUp.hidden = false; sure.hidden = true; showB.hidden = false;
    const t = data.themes[S.p.theme];
    title.textContent = S.hooks ? `${t.name} · Lichess puzzle rating ${S.p.rating}` : `${t.name}${SHORT[S.p.theme] ? ' (' + SHORT[S.p.theme] + ')' : ''} · Lichess puzzle rating ${S.p.rating}`;
    title.title = 'How hard this puzzle was for other players on Lichess (a puzzle rating, not a chess rating). The rating covers finding the whole line.';
    msg.textContent = 'Watch their move…';
    sideTop.replaceChildren(sideChip(S.side), el('span', 'note small', 'The board is turned so your pieces are at the bottom.'));
    prompt.textContent = '';
    draw();
    const my = S.run;
    S.timer = setTimeout(() => {
      if (my !== S.run) return;
      playUci(S.p.moves.split(' ')[0]);
      S.idx = 1; S.side = S.game.turn(); S.busy = false;
      if (opts.threatFirst && opts.getEngine && opts.getEngine()) {
        if (!S.game.inCheck()) return enterThreat(my);
        return noThreat();
      }
      enterSolve('');
    }, 700);
  }

  function enterSolve(note) {
    S.phase = 'solve'; threatB.hidden = true; S.busy = false;
    prompt.textContent = ((S.exp && S.exp.look) || 'Find the best move.') + (S.p.moves.split(' ').length > 3 ? ' There is more than one move to find.' : '');
    msg.textContent = (note ? note + ' ' : '') + 'Your move. Do the 3-second check: checks, captures, threats.';
    draw();
  }

  // Step 1 of a threat puzzle: pretend it is their turn again. What would they play? That is what they threaten.
  async function enterThreat(my) {
    S.phase = 'threat'; S.busy = true; threatB.hidden = false;
    const parts = S.game.fen().split(' '); parts[1] = parts[1] === 'w' ? 'b' : 'w'; parts[3] = '-';
    S.nullFen = parts.join(' ');
    msg.textContent = 'Thinking about their threat…'; draw();
    let lines = null;
    try { lines = await opts.getEngine().analyseMulti(S.nullFen, 12, 3); } catch { /* skip the step */ }
    if (my !== S.run) return;
    if (!lines || !lines.length || lines.some((l) => !l.best)) return noThreat();
    // Only a forcing idea (a capture, a check or a mate) is a real threat worth asking about; a quiet move is not.
    try {
      const top = lines[0].best, g = new Chess(S.nullFen);
      const m = g.move({ from: top.slice(0, 2), to: top.slice(2, 4), promotion: top[4] });
      if (!m.captured && !g.inCheck()) return noThreat();
    } catch { return noThreat(); }
    S.threat = lines; S.busy = false;
    prompt.textContent = `Step 1: if it were ${S.side === 'w' ? 'Black' : 'White'}'s turn again, what would they play? Click their piece, then the square it goes to. That is their threat.`;
    msg.textContent = 'Pretend you passed. What is their best move?';
    draw();
  }

  // This position has no forcing threat to find. In a threat-only trainer, move on to one that has (not forever).
  function noThreat() {
    S.hops = (S.hops || 0) + 1;
    if (S.hops > 25) return enterSolve('');
    const n = S.i + 1;
    if (n >= S.list.length) return enterSolve('');
    start(n);
  }

  const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  function describeThreat(uci) {
    const g = new Chess(S.nullFen);
    const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    let t = m.san;
    if (g.isCheckmate()) t += ', which would be checkmate';
    else if (m.captured) t += `, taking your ${NAME[m.captured]}`;
    else if (g.inCheck()) t += ', giving check';
    return t;
  }

  function resolveThreat(ok, guess) {
    if (S.att) S.att.threat = { ok, guess: guess || 'none', top: S.threat && S.threat[0] ? S.threat[0].best : null };
    const top = S.threat[0];
    const text = describeThreat(top.best);
    const note = ok ? `Good eye: their idea is ${text}.` : `Their most dangerous idea was ${text}.`;
    S.phase = 'solve'; threatB.hidden = true;
    hintBox.textContent = '';
    enterSolve(note + ' Step 2:');
  }

  function answerThreat(from, to) {
    const g = new Chess(S.nullFen);
    const cand = g.moves({ verbose: true }).find((x) => x.from === from && x.to === to);
    if (!cand) return;
    const sign = g.turn() === 'w' ? 1 : -1;
    const sc = (l) => sign * (l.mate !== null && l.mate !== undefined ? (l.mate > 0 ? 100 : -100) : (l.cp ?? 0) / 100);
    const cap = (v) => Math.max(-10, Math.min(10, v));
    const top = S.threat[0];
    const hit = S.threat.find((l) => l.best.slice(0, 4) === from + to);
    const ok = !!hit && cap(sc(top)) - cap(sc(hit)) <= 1.0;
    resolveThreat(ok, cand.san);
  }

  function playUci(u) {
    const m = S.game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    S.last = { from: m.from, to: m.to };
    draw(m);
    return m;
  }

  function finish(ok, note) {
    S.done = true; S.busy = false; giveUp.hidden = true;
    const hints = S.att ? S.att.hints : 0, shown = !!(S.att && S.att.shown);
    saveOne(S.p.id, { ok, tries: S.tries });
    endAttempt(S.att, ok ? 'solved' : (S.att && S.att.shown ? 'shown' : 'failed'), { firstTry: ok && !S.tries });
    msg.textContent = note;
    why.replaceChildren();
    const ex = S.exp || { why: '', line: '' };
    if (ex.why) why.appendChild(el('p', 'why-line', (ok ? 'Why it works: ' : 'Why: ') + ex.why));
    if (ex.story) why.appendChild(el('p', 'why-line', 'The whole line: ' + ex.story.charAt(0).toUpperCase() + ex.story.slice(1) + (S.p.rating >= 1500 ? ` Its Lichess puzzle rating is ${S.p.rating} because of the whole line, not the first move.` : '')));
    else if (ex.line && !ok) why.appendChild(el('p', 'why-line', 'The line: ' + ex.line));
    if (!ex.why) why.appendChild(el('p', 'why-line', (ok ? '' : 'The idea: ') + TIPS[S.p.theme]));
    const p = prog();
    count.textContent = `${S.list.filter((x) => p[x.id] && p[x.id].ok).length} of ${S.list.length} solved`;
    showWeak();
    draw();
    if (ok) confetti(bw);
    if (S.hooks) S.hooks.onDone({ ok, tries: S.tries, hints, shown });
  }

  function onMove(from, to) {
    if (S.done || S.busy) return;
    if (S.phase === 'threat') return answerThreat(from, to);
    const moves = S.p.moves.split(' ');
    const want = moves[S.idx];
    const cand = S.game.moves({ verbose: true }).find((x) => x.from === from && x.to === to);
    if (!cand) return;
    const promo = cand.promotion ? (want && want.slice(0, 4) === from + to && want[4] ? want[4] : 'q') : undefined;
    const isWant = want && want.slice(0, 4) === from + to && (want[4] || undefined) === promo;
    if (isWant) {
      S.busy = true;
      const m = S.game.move({ from, to, promotion: promo });
      S.last = { from: m.from, to: m.to };
      S.idx++; S.hintLevel = 0; hintBox.textContent = '';
      if (S.att) S.att.moves++;
      draw(m);
      if (S.idx >= moves.length) return finish(true, `Solved${S.tries ? ` (after ${S.tries} wrong ${S.tries === 1 ? 'try' : 'tries'})` : ' on the first try'}!`);
      msg.textContent = 'Correct. They reply…';
      const my = S.run;
      S.timer = setTimeout(() => {
        if (my !== S.run) return;
        playUci(moves[S.idx]); S.idx++;
        S.busy = false;
        if (S.game.isCheckmate()) return finish(false, 'Checkmate: that ends it.');
        msg.textContent = 'Good. Keep going: find the next move.';
        draw();
      }, 650);
      return;
    }
    // A different move that checkmates is fine too.
    const g = new Chess(S.game.fen());
    try { g.move({ from, to, promotion: promo }); } catch { return; }
    if (g.isCheckmate()) {
      const m = S.game.move({ from, to, promotion: promo });
      S.last = { from: m.from, to: m.to };
      return finish(true, `Checkmate with ${m.san}: that works too. Solved!`);
    }
    // Not the puzzle's move. If the engine says it is just as good (or, for free pieces, still safely wins material), accept it.
    if (opts.getEngine && want) {
      S.busy = true; msg.textContent = 'Checking your move…';
      const my = S.run, fen = S.game.fen();
      checkAlternative(fen, from, to, promo, want).then((good) => {
        if (my !== S.run) return;
        if (good) {
          let bestSan = want;
          try { bestSan = new Chess(fen).move({ from: want.slice(0, 2), to: want.slice(2, 4), promotion: want[4] }).san; } catch { /* uci */ }
          const m = S.game.move({ from, to, promotion: promo });
          S.last = { from: m.from, to: m.to };
          draw(m);
          const same = good === 'same';
          return finish(true, `${m.san} works too${same ? ', about as good as the puzzle move' : ': it is safe and wins material'}${m.san === bestSan ? '' : `. ${bestSan} was the best, and ${same ? 'also fine' : 'wins even more'}`}.`);
        }
        S.busy = false; wrongMove(cand);
      });
      return;
    }
    wrongMove(cand);
  }

  function wrongMove(cand) {
    S.tries++; S.att.tries++; S.att.wrong.push(cand.san);
    board.nudge();
    const reason = explainWrong(S.game.fen(), cand.from + cand.to + (cand.promotion || ''));
    const base = `${cand.san} is not it.${reason ? ' ' + reason : ''}`;
    const tail = ` Try again${S.tries >= 2 ? ', or press Hint' : ''}.`;
    msg.textContent = base + tail;
    draw();
    // if the engine is around, show what they would do about it
    if (opts.getEngine && opts.getEngine()) {
      const my = S.run, tried = S.tries, g = new Chess(S.game.fen());
      let after = null;
      try { g.move({ from: cand.from, to: cand.to, promotion: cand.promotion }); after = g.fen(); } catch { /* skip */ }
      if (after) opts.getEngine().analyse(after, 10).then((r) => {
        if (my !== S.run || S.done || tried !== S.tries || !r || !r.best) return;
        let reply = r.best;
        try { reply = new Chess(after).move({ from: r.best.slice(0, 2), to: r.best.slice(2, 4), promotion: r.best[4] }).san; } catch { /* uci */ }
        const side = new Chess(S.game.fen()).turn();
        const mine = (side === 'w' ? 1 : -1) * (r.mate !== null && r.mate !== undefined ? (r.mate > 0 ? 100 : -100) : (r.cp ?? 0) / 100);
        const swing = mine < -2 ? ' and you are losing' : mine < -0.5 ? ' and you are worse' : '';
        msg.textContent = `${base} They would answer ${reply}${swing}.` + tail;
      }).catch(() => {});
    }
  }

  // Ask the engine whether another move is also good. Returns 'same' (nearly as good), 'safe' (a free-piece capture that
  // still wins material) or false. Scores are in pawns from the mover's side; mates count as 100.
  async function checkAlternative(fen, from, to, promo, want) {
    try {
      const lines = await opts.getEngine().analyseMulti(fen, 12, 10);
      if (!lines || !lines.length) return false;
      const sign = new Chess(fen).turn() === 'w' ? 1 : -1;
      const sc = (l) => sign * (l.mate !== null && l.mate !== undefined ? (l.mate > 0 ? 100 : -100) : (l.cp ?? 0) / 100);
      const cap = (v) => Math.max(-10, Math.min(10, v));
      const top = lines[0];
      const hit = lines.find((l) => l.best && l.best.slice(0, 4) === from + to);
      if (!hit) return false;
      const gap = cap(sc(top)) - cap(sc(hit));
      if (gap <= 1.0 && cap(sc(hit)) > -1) return 'same';
      const g = new Chess(fen); const m = g.move({ from, to, promotion: promo });
      if (S.p.theme === 'hangingPiece' && m && m.captured && gap <= 6 && cap(sc(hit)) >= 1) return 'safe';
    } catch { /* engine trouble: treat as a wrong move */ }
    return false;
  }

  threatB.onclick = () => { if (S.phase === 'threat' && !S.busy) resolveThreat(false); };
  hintB.onclick = () => {
    if (S.done || S.busy || !S.p) return;
    if (S.att) S.att.hints++;
    if (S.phase === 'threat') { hintBox.textContent = 'Hint: look for their checks and captures first. Which of your pieces could they attack or take?'; return; }
    const want = S.p.moves.split(' ')[S.idx];
    S.hintLevel = Math.min(3, S.hintLevel + 1);
    S.hintSq = [want.slice(0, 2), want.slice(2, 4)];
    if (S.hintLevel === 1) hintBox.textContent = 'Hint 1: ' + TIPS[S.p.theme];
    else if (S.hintLevel === 2) hintBox.textContent = 'Hint 2: the piece to move is highlighted.';
    else { let san = want; try { san = new Chess(S.game.fen()).move({ from: want.slice(0, 2), to: want.slice(2, 4), promotion: want[4] }).san; } catch { /* uci */ } hintBox.textContent = `Hint 3: play ${san}.`; }
    draw();
  };
  showB.onclick = () => { if (S.done || S.busy || !S.p) return; sure.hidden = false; showB.hidden = true; };
  sureNo.onclick = () => { sure.hidden = true; showB.hidden = false; };
  sureYes.onclick = () => {
    sure.hidden = true; showB.hidden = false;
    if (S.done || S.busy || !S.p) return;
    if (S.phase === 'threat') { resolveThreat(false); return; }
    if (S.att) S.att.shown = true;
    S.busy = true;
    const moves = S.p.moves.split(' ');
    const my = S.run;
    const step = () => {
      if (my !== S.run) return;
      if (S.idx >= moves.length) return finish(false, S.hooks ? 'That was the answer. Study it, then carry on.' : 'That was the answer. Try the next one.');
      const m = playUci(moves[S.idx]); S.idx++;
      msg.textContent = `${m.san}…`;
      S.timer = setTimeout(step, 900);
    };
    step();
  };
  function showWeak() {
    const p = prog();
    const rows = [];
    for (const [k, t] of themes) {
      const tried = data.puzzles.filter((x) => x.theme === k && p[x.id]);
      if (tried.length < 3) continue;
      const first = tried.filter((x) => p[x.id].ok && p[x.id].tries === 0).length;
      rows.push({ k, name: t.name, tried: tried.length, first });
    }
    rows.sort((a, b) => a.first / a.tried - b.first / b.tried);
    const bad = rows.filter((r) => r.first / r.tried < 0.6).slice(0, 3);
    weak.textContent = '';
    if (!bad.length) { weak.textContent = rows.length ? 'Your weakest themes show up here once you have a few misses.' : ''; return; }
    weak.append('Needs work: ');
    bad.forEach((r, i) => {
      const b = el('button', 'linkbtn', `${r.name} (${r.first} of ${r.tried} first try)`); b.type = 'button';
      b.onclick = () => { sel.value = r.k; buildList(); start(0); };
      if (i) weak.append(' · ');
      weak.appendChild(b);
    });
  }
  skipB.onclick = () => { if (S.p && !S.done) { saveOne(S.p.id, { ok: false, tries: S.tries }); endAttempt(S.att, 'skipped'); } goNext(); };
  const goNext = () => { const n = S.i + 1; if (n >= S.list.length) { buildList(); start(0); } else start(n); };
  next.onclick = () => { S.hops = 0; goNext(); };
  sel.onchange = () => { S.hops = 0; buildList(); start(0); };
  if (opts.player) {
    return { play(p, hooks) { S.hooks = hooks || null; S.list = [p]; start(0); }, stop() { S.run++; clearTimeout(S.timer); } };
  }
  buildList();
  if (S.list.length) {
    // show the first puzzle without scrolling the page
    start(0);
  }
}
