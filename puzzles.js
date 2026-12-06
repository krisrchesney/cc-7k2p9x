// Puzzle trainer used by the Midgame and Finish tabs. Puzzles come from the Lichess puzzle database (CC0), which
// were found in real games played by real people; data/puzzles.json is a curated sample built by tools/build_puzzles.py.
// In each puzzle the first move is the opponent's; the rest alternate between you and them.
import { Chess } from './vendor/chess.js';
import { LessonBoard, animOf } from './lessonboard.js';

const KEY = 'chesscoach.puzzles';
let DATA = null;
let loading = null;

const TIPS = {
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

function loadData() {
  if (DATA) return Promise.resolve(DATA);
  if (!loading) loading = fetch('data/puzzles.json').then((r) => r.json()).then((d) => (DATA = d)).catch(() => (DATA = { themes: {}, puzzles: [] }));
  return loading;
}
const prog = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const saveOne = (id, v) => { try { const p = prog(); p[id] = v; localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* optional */ } };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

// mount(container, { groups: ['mid'], title, intro, getEngine })
export async function mountPuzzles(container, opts) {
  const data = await loadData();
  const groups = opts.groups;
  const themes = Object.entries(data.themes).filter(([, t]) => groups.includes(t.group));
  const S = { list: [], i: -1, game: null, p: null, idx: 0, side: 'w', tries: 0, hintLevel: 0, busy: false, done: false, run: 0, last: null };

  container.innerHTML = '';
  const wrap = el('section', 'puzzles');
  wrap.appendChild(el('h3', 'rep-head', opts.title));
  if (opts.intro) wrap.appendChild(el('p', 'note small', opts.intro));
  const bar = el('div', 'row');
  const sel = el('select'); sel.setAttribute('aria-label', 'Puzzle theme');
  const all = el('option', '', 'Mixed'); all.value = 'all'; sel.appendChild(all);
  for (const [k, t] of themes) { const o = el('option', '', `${t.name} (${t.count})`); o.value = k; sel.appendChild(o); }
  const next = el('button', 'primary', 'Next puzzle'); next.type = 'button';
  const count = el('span', 'note small');
  bar.append(sel, next, count);
  wrap.appendChild(bar);

  const area = el('div', 'lesson-area puzzle-area');
  const bw = el('div', 'board-wrap'); const bd = el('div', 'board'); bd.setAttribute('aria-label', 'Chess board'); bw.appendChild(bd);
  const ctl = el('div', 'controls');
  const hintB = el('button', '', '💡 Hint'); const showB = el('button', '', 'Show answer'); const skipB = el('button', '', 'Skip');
  for (const b of [hintB, showB, skipB]) b.type = 'button';
  ctl.append(hintB, showB, skipB);
  const panel = el('div', 'panel');
  const title = el('div', 'status'); const prompt = el('div', 'book'); const msg = el('div', 'feedback'); const hintBox = el('div', 'hintbox'); const why = el('div', 'explain');
  panel.append(title, prompt, msg, hintBox, why);
  area.append(bw, ctl, panel);
  wrap.appendChild(area);
  container.appendChild(wrap);

  const board = new LessonBoard(bd, onMove);
  const flipped = () => S.side === 'b';
  const draw = (m) => board.show({ fen: S.game.fen(), side: S.done || S.busy ? null : S.side, flipped: flipped(), last: S.last, hint: S.hintLevel === 3 ? S.hintSq : S.hintLevel === 2 ? [S.hintSq[0]] : null, anim: animOf(m) });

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
  }

  function start(i) {
    S.run++; clearTimeout(S.timer);
    S.i = i; S.p = S.list[i];
    if (!S.p) { msg.textContent = 'No puzzles here.'; return; }
    S.game = new Chess(S.p.fen); S.idx = 0; S.tries = 0; S.hintLevel = 0; S.hintSq = null; S.done = false; S.busy = true; S.last = null;
    hintBox.textContent = ''; why.textContent = '';
    const t = data.themes[S.p.theme];
    title.textContent = `${t.name} · rated ${S.p.rating}`;
    msg.textContent = 'Watch their move…';
    prompt.textContent = '';
    draw();
    const my = S.run;
    S.timer = setTimeout(() => {
      if (my !== S.run) return;
      playUci(S.p.moves.split(' ')[0]);
      S.idx = 1; S.side = S.game.turn(); S.busy = false;
      prompt.textContent = `${S.side === 'w' ? 'White' : 'Black'} to move. Find the best move${S.p.moves.split(' ').length > 3 ? 's' : ''}.`;
      msg.textContent = 'Your move. Do the 3-second check: checks, captures, threats.';
      draw();
    }, 700);
  }

  function playUci(u) {
    const m = S.game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    S.last = { from: m.from, to: m.to };
    draw(m);
    return m;
  }

  function finish(ok, note) {
    S.done = true; S.busy = false;
    saveOne(S.p.id, { ok, tries: S.tries });
    msg.textContent = note;
    why.textContent = (ok ? '' : 'The idea: ') + TIPS[S.p.theme];
    const p = prog();
    count.textContent = `${S.list.filter((x) => p[x.id] && p[x.id].ok).length} of ${S.list.length} solved`;
    draw();
  }

  function onMove(from, to) {
    if (S.done || S.busy) return;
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
    S.tries++;
    msg.textContent = `${cand.san} is not it. Try again${S.tries >= 2 ? ', or press Hint' : ''}.`;
    draw();
  }

  hintB.onclick = () => {
    if (S.done || S.busy || !S.p) return;
    const want = S.p.moves.split(' ')[S.idx];
    S.hintLevel = Math.min(3, S.hintLevel + 1);
    S.hintSq = [want.slice(0, 2), want.slice(2, 4)];
    if (S.hintLevel === 1) hintBox.textContent = 'Hint 1: ' + TIPS[S.p.theme];
    else if (S.hintLevel === 2) hintBox.textContent = 'Hint 2: the piece to move is highlighted.';
    else { let san = want; try { san = new Chess(S.game.fen()).move({ from: want.slice(0, 2), to: want.slice(2, 4), promotion: want[4] }).san; } catch { /* uci */ } hintBox.textContent = `Hint 3: play ${san}.`; }
    draw();
  };
  showB.onclick = () => {
    if (S.done || S.busy || !S.p) return;
    S.busy = true;
    const moves = S.p.moves.split(' ');
    const my = S.run;
    const step = () => {
      if (my !== S.run) return;
      if (S.idx >= moves.length) return finish(false, 'That was the answer. Try the next one.');
      const m = playUci(moves[S.idx]); S.idx++;
      msg.textContent = `${m.san}…`;
      S.timer = setTimeout(step, 900);
    };
    step();
  };
  skipB.onclick = () => { if (S.p && !S.done) saveOne(S.p.id, { ok: false, tries: S.tries }); goNext(); };
  const goNext = () => { const n = S.i + 1; if (n >= S.list.length) { buildList(); start(0); } else start(n); };
  next.onclick = goNext;
  sel.onchange = () => { buildList(); start(0); };
  buildList();
  if (S.list.length) {
    // show the first puzzle without scrolling the page
    start(0);
  }
}
