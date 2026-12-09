// Strategy quizzes (Midgame > Strategy). Each topic is a short lesson and a few real positions where you click the answer.
// The answers are worked out from the position by rule when data/strategy.json is built (tools/build_strategy.py).
import { LessonBoard } from './lessonboard.js';
import { gameCard } from './quest.js';
import { startAttempt, endAttempt } from './trainlog.js';
import { sfx } from './fx.js';

const KEY = 'chesscoach.strategy';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const save = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* optional */ } };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

class PickBoard extends LessonBoard {
  click(name) { if (this.onPick) this.onPick(name); }
}

let DATA = null;
export async function mountStrategy(host) {
  if (!host) return;
  try { DATA = await (await fetch('data/strategy.json')).json(); } catch { DATA = { topics: [] }; }
  showList(host);
  return { open: (id) => { const t = DATA.topics.find((x) => x.id === id); if (t) showTopic(host, t); } };
}

function showList(host) {
  host.replaceChildren();
  const p = load();
  const grid = el('div', 'rep-grid');
  for (const t of DATA.topics) {
    const stars = p[t.id] || 0;
    grid.appendChild(gameCard({ icon: t.icon, title: t.title, blurb: t.teach[0], stars, note: `${t.items.length} positions`, button: stars ? 'Again' : 'Start', onGo: () => showTopic(host, t) }));
  }
  host.append(el('p', 'note small', 'A short lesson, then real positions: click the answer. The answers come from the position itself, with the reason shown each time.'), grid);
}

function showTopic(host, t) {
  host.replaceChildren();
  const head = el('div', 'track-head');
  const back = el('button', '', '← All strategy topics'); back.type = 'button'; back.onclick = () => showList(host);
  head.append(back, el('h3', '', `${t.icon} ${t.title}`));
  const teach = el('div', 'track-idea'); const ul = el('ul', 'track-guide');
  for (const s of t.teach) ul.appendChild(el('li', '', s));
  teach.appendChild(ul);
  const start = el('button', 'primary', 'Start the quiz'); start.type = 'button'; start.style.marginTop = '12px';
  const quiz = el('div', 'strat-quiz'); quiz.hidden = true;
  start.onclick = () => { start.hidden = true; quiz.hidden = false; runQuiz(quiz, t, () => showList(host)); };
  host.append(head, teach, start, quiz);
}

function runQuiz(box, t, done) {
  box.replaceChildren();
  const dots = el('div', 'strat-dots');
  const area = el('div', 'lesson-area puzzle-area strat-area');
  const bw = el('div', 'board-wrap'); const bd = el('div', 'board'); bd.setAttribute('aria-label', 'Chess board'); bw.appendChild(bd);
  const panel = el('div', 'panel');
  const q = el('div', 'book'); const msg = el('div', 'feedback'); const why = el('div', 'explain'); const opts = el('div', 'strat-opts');
  const next = el('button', 'primary', 'Next'); next.type = 'button'; next.hidden = true;
  panel.append(q, opts, msg, why, next);
  area.append(bw, panel);
  box.append(dots, area);
  const board = new PickBoard(bd, () => {});
  const R = { i: 0, firstTry: 0, tries: 0, att: null, over: false };
  const paintDots = () => { dots.replaceChildren(); t.items.forEach((_, k) => dots.appendChild(el('span', 'strat-dot' + (k < R.i ? ' done' : k === R.i ? ' cur' : '')))); };

  function item() {
    const it = t.items[R.i];
    R.tries = 0; R.over = false; next.hidden = true; msg.textContent = ''; why.textContent = ''; opts.replaceChildren();
    paintDots();
    R.att = startAttempt('strategy:' + t.id, it.id, { theme: t.id });
    const flipped = it.side ? it.side === 'b' : false;
    const turn = it.fen.split(' ')[1];
    q.replaceChildren(el('b', '', t.kind === 'choice' ? `${turn === 'w' ? 'White' : 'Black'} to move. ` : (it.side ? `${it.side === 'w' ? 'White' : 'Black'}'s knight. ` : '')), document.createTextNode(t.question));
    board.show({ fen: it.fen, side: null, flipped: it.side === 'b' || (t.kind === 'choice' && turn === 'b') ? true : flipped, hint: null });
    if (t.kind === 'choice') {
      it.options.forEach((label, k) => { const b = el('button', '', label); b.type = 'button'; b.onclick = () => answer(k === it.answer, label, it); opts.appendChild(b); });
      board.onPick = null;
    } else {
      board.onPick = (sq) => { if (!R.over) answer(it.answers.includes(sq), sq, it); };
    }
  }

  function answer(ok, what, it) {
    if (R.over) return;
    if (ok) {
      R.over = true;
      if (R.tries === 0) R.firstTry++;
      sfx.good();
      msg.textContent = R.tries === 0 ? 'Right, first try!' : 'Right.';
      why.textContent = it.why;
      if (t.kind !== 'choice') board.show({ fen: it.fen, side: null, flipped: board.opts.flipped, hint: it.answers });
      opts.replaceChildren();
      endAttempt(R.att, 'solved', { firstTry: R.tries === 0 });
      next.hidden = false; next.textContent = R.i + 1 >= t.items.length ? 'Finish' : 'Next';
      return;
    }
    R.tries++;
    sfx.bad(); board.nudge();
    if (R.tries >= 2) { // show it
      R.over = true;
      msg.textContent = t.kind === 'choice' ? `The better answer here: ${it.options[it.answer]}.` : 'Here is the answer, highlighted on the board.';
      why.textContent = it.why;
      if (t.kind !== 'choice') board.show({ fen: it.fen, side: null, flipped: board.opts.flipped, hint: it.answers });
      opts.replaceChildren();
      endAttempt(R.att, 'failed', { firstTry: false });
      next.hidden = false; next.textContent = R.i + 1 >= t.items.length ? 'Finish' : 'Next';
    } else msg.textContent = t.kind === 'choice' ? 'Not quite. Think about the material, then try the other one.' : `${what} is not it. Look again.`;
  }

  next.onclick = () => {
    R.i++;
    if (R.i >= t.items.length) {
      const frac = R.firstTry / t.items.length;
      const stars = frac === 1 ? 3 : frac >= 0.6 ? 2 : 1;
      const p = load(); p[t.id] = Math.max(p[t.id] || 0, stars); save(p);
      box.replaceChildren();
      box.append(el('div', 'track-win', `${t.title}: ${R.firstTry} of ${t.items.length} right on the first try. ${stars === 3 ? 'Perfect!' : 'Do it again to push it to three stars.'}`));
      const row = el('div', 'track-actions'); const again = el('button', 'primary', 'Again'); again.type = 'button'; again.onclick = () => runQuiz(box, t, done);
      const all = el('button', '', 'All topics'); all.type = 'button'; all.onclick = done; row.append(again, all); box.appendChild(row);
      return;
    }
    item();
  };
  item();
}
