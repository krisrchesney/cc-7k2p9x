// "Coach me": short multiple-choice questions before a move, and one optional question before a take-back.
// Every question is built from the board and the engine, and every wrong choice is a statement that is
// actually false in this position, so a correct answer is never a guess about the AI's opinion.
import { Chess } from './vendor/chess.js';
import { winPct, cpOf } from './feedback.js';
import { hangingPieces } from './explain.js';
import { forkAfterMove, listNames } from './patterns.js';
import { describeMove } from './alternatives.js';

const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const shuffle = (a) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
};
const uciOf = (m) => m.from + m.to + (m.promotion || '');
const inCheck = (g) => (g.inCheck ? g.inCheck() : g.isCheck());

// The same position with the other side to move ("what would they do if it were their turn?").
// Returns null when that is not possible (for example, you are in check).
export function nullMovePosition(fen) {
  try {
    if (inCheck(new Chess(fen))) return null;
    const p = fen.split(' ');
    p[1] = p[1] === 'w' ? 'b' : 'w';
    p[3] = '-';
    const nf = p.join(' ');
    const g2 = new Chess(nf);
    const moves = g2.moves({ verbose: true });
    return { fen: nf, moves, captures: moves.filter((m) => m.captured), checks: moves.filter((m) => /[+#]/.test(m.san)) };
  } catch { return null; }
}

function piecesOf(fen, color, skipKing = true) {
  const out = [];
  for (const row of new Chess(fen).board()) for (const p of row) if (p && p.color === color && !(skipKing && p.type === 'k')) out.push(p);
  return out;
}

// ---------- question 1: what is the other side threatening? ----------
// curRes: engine result for the current position (you to move); threatRes: result for the null-move position.
// Returns null when there is nothing concrete to ask. q.kind and q.drop tell the caller how serious a real threat is.
export function threatQuestion({ fen, color, curRes, threatRes, kid }) {
  const info = nullMovePosition(fen);
  if (!info || !curRes || !threatRes) return null;
  const a = cpOf(curRes), b = cpOf(threatRes);
  if (a === null || b === null) return null;
  const sign = color === 'w' ? 1 : -1;
  const drop = winPct(sign * a) - winPct(sign * b); // how much worse you would be if they moved now
  const bm = info.moves.find((m) => uciOf(m) === threatRes.best);
  const serious = drop >= 6 && !!bm;

  let correct, detail, kind = 'other';
  if (!serious) {
    kind = 'none';
    correct = 'Nothing serious';
    detail = 'The engine finds no strong threat, so you have time to improve your position.';
  } else if (/#/.test(bm.san)) {
    kind = 'mate';
    correct = 'They threaten checkmate';
    detail = `${bm.san} would be checkmate.`;
  } else if (forkAfterMove(info.fen, threatRes.best, color === 'w' ? 'b' : 'w')) {
    const fk = forkAfterMove(info.fen, threatRes.best, color === 'w' ? 'b' : 'w');
    kind = 'fork';
    correct = 'They can fork two of your pieces';
    detail = `${fk.move} would attack your ${listNames(fk.targets)} at once.`;
  } else if (bm.captured) {
    kind = VAL[bm.captured] >= 3 ? 'bigcapture' : 'capture';
    correct = `They can capture your ${NAME[bm.captured]} on ${bm.to}`;
    detail = `${bm.san} would win it.`;
  } else if (/\+/.test(bm.san)) {
    kind = 'check';
    correct = 'They can give check';
    detail = `${bm.san} is a strong check.`;
  } else {
    // A quiet move is only worth asking about if we can say exactly what it does.
    const d = describeMove(info.fen, threatRes.best, color === 'w' ? 'b' : 'w');
    // Only threats against us count (an attack, a fork, a pin, a check); the reasons are worded from the mover's side, so flip "your"/"their".
    const flip = (r) => r.replace(/your/g, '').replace(/their/g, 'your').replace(//g, 'their');
    const concrete = d.reasons.filter((r) => /captures|forks|attacks|pins|gives check/.test(r)).map(flip);
    if (!d.san || !concrete.length) return null;
    correct = `They can play ${d.san}, which ${concrete[0]}`;
    detail = `${d.san} ${concrete.join(' and ')}.`;
    kind = 'quiet';
  }

  // Wrong choices: things that are really not available to them.
  const capturable = new Set(info.captures.map((m) => m.to));
  const falseCaptures = piecesOf(fen, color)
    .filter((p) => p.type !== 'p' && !capturable.has(p.square))
    .sort((x, y) => VAL[y.type] - VAL[x.type])
    .slice(0, 4)
    .map((p) => `They can capture your ${NAME[p.type]} on ${p.square}`);
  const pool = shuffle(falseCaptures).slice(0, 2);
  if (!info.checks.length && correct !== 'They can give check') pool.push('They can give check');
  if (serious) pool.push('Nothing serious');
  const wrong = shuffle(pool.filter((s) => s !== correct)).slice(0, 2);
  if (!wrong.length) return null;

  return {
    id: 'threat', kind, drop,
    stem: kid ? 'What could the other side do next?' : 'What is the bot threatening?',
    options: [...shuffle([{ label: correct, correct: true }, ...wrong.map((l) => ({ label: l }))])],
    right: 'Yes. ' + detail,
    wrong: `The real answer: ${correct}. ${detail}`,
  };
}

// ---------- question 2: what kind of move helps most? ----------
const KINDS = {
  capture: ['Capture something', 'Winning material is worth checking first.'],
  check: ['Give check', 'A check forces the other side to answer.'],
  castle: ['Castle', 'It tucks your king away and wakes up a rook.'],
  defend: ['Protect a piece in danger', 'Something of yours was in danger, so saving it came first.'],
  develop: ['Bring out a knight or bishop', 'Getting pieces into play early gives you more choices.'],
  pawn: ['Move a pawn', 'A pawn move here claims space or opens lines.'],
  improve: ["Improve a piece's position", 'A quiet improvement. No tactics, just a better square.'],
};

export function kindOf(fen, color, bestUci) {
  const g = new Chess(fen);
  const moves = g.moves({ verbose: true });
  const mv = moves.find((m) => uciOf(m) === bestUci);
  if (!mv) return null;
  const home = color === 'w' ? '1' : '8';
  const hangBefore = hangingPieces(fen, color).length;
  const g2 = new Chess(fen);
  g2.move(mv);
  const hangAfter = hangingPieces(g2.fen(), color).length;
  let kind;
  if (mv.captured) kind = 'capture';
  else if (/[+#]/.test(mv.san)) kind = 'check';
  else if (/[kq]/.test(mv.flags)) kind = 'castle';
  else if (hangBefore && hangAfter < hangBefore) kind = 'defend';
  else if ('nb'.includes(mv.piece) && mv.from[1] === home && mv.to[1] !== home) kind = 'develop';
  else if (mv.piece === 'p') kind = 'pawn';
  else kind = 'improve';

  const feasible = new Set(['pawn', 'improve']);
  if (moves.some((m) => m.captured)) feasible.add('capture');
  if (moves.some((m) => /[+#]/.test(m.san))) feasible.add('check');
  if (moves.some((m) => /[kq]/.test(m.flags))) feasible.add('castle');
  if (hangBefore) feasible.add('defend');
  if (moves.some((m) => 'nb'.includes(m.piece) && m.from[1] === home && m.to[1] !== home)) feasible.add('develop');
  return { kind, mv, feasible: [...feasible].filter((k) => k !== kind) };
}

export function kindQuestion({ fen, color, bestUci, kid }) {
  const k = kindOf(fen, color, bestUci);
  // "Move a pawn" and "improve a piece" are too vague to teach anything, so ask only about concrete kinds.
  if (!k || k.kind === 'pawn' || k.kind === 'improve') return null;
  const wrong = shuffle(k.feasible.filter((x) => x !== 'pawn' && x !== 'improve')).slice(0, 2);
  if (!wrong.length) return null;
  const [label, why] = KINDS[k.kind];
  return {
    id: 'kind',
    stem: kid ? 'What kind of move is best?' : 'What kind of move helps most here?',
    options: [...shuffle([{ label, correct: true }, ...wrong.map((w) => ({ label: KINDS[w][0] }))])],
    right: `Yes: ${label.toLowerCase()}. ${why}`,
    wrong: `The strongest idea here is: ${label.toLowerCase()}. ${why} Other ideas can be fine too.`,
  };
}

// ---------- question 3: which piece? ----------
export function pieceQuestion({ fen, color, bestUci, kid }) {
  const g = new Chess(fen);
  const moves = g.moves({ verbose: true });
  const mv = moves.find((m) => uciOf(m) === bestUci);
  if (!mv) return null;
  const types = [...new Set(moves.map((m) => m.piece))].filter((t) => t !== mv.piece);
  const wrong = shuffle(types).slice(0, 2);
  if (!wrong.length) return null;
  const name = NAME[mv.piece];
  const idea = describeMove(fen, bestUci, color).reasons.filter((r) => !/brings a piece into play/.test(r));
  const ideaText = idea.length ? ` Its idea: it ${idea.join(' and ')}.` : '';
  return {
    id: 'piece',
    stem: kid ? 'Which piece should move?' : 'Which piece would you move?',
    options: [...shuffle([{ label: 'The ' + name, correct: true }, ...wrong.map((t) => ({ label: 'The ' + NAME[t] }))])],
    right: `Yes, the ${name}. It is highlighted on the board.${ideaText}`,
    wrong: `The engine would move the ${name}. It is highlighted on the board.${ideaText}`,
    highlight: [mv.from],
  };
}

// ---------- before a take-back: what was wrong with the move? ----------
export function mistakeQuestion(facts, color) {
  if (!facts || !facts.afterFen) return null;
  let correct, detail;
  const h = facts.newlyHanging && facts.newlyHanging[0];
  const r = facts.opponentBestReply;
  if (facts.forcedMateAgainstUs) {
    correct = 'It let them force checkmate';
    detail = `${facts.opponent} could force mate in ${facts.forcedMateAgainstUs}.`;
  } else if (facts.forkAgainstUs) {
    const fk = facts.forkAgainstUs;
    correct = 'It allowed a fork';
    detail = `${fk.move} attacks your ${listNames(fk.targets)} at once.`;
  } else if (facts.walkedIntoPin && facts.walkedIntoPin.length) {
    const p = facts.walkedIntoPin[0];
    correct = 'It walked into a pin';
    detail = `Your ${NAME[p.pinned.piece]} on ${p.pinned.square} is pinned to your ${NAME[p.behind.piece]}${p.absolute ? ' and cannot legally move' : ''}.`;
  } else if (h) {
    correct = `It left your ${NAME[h.piece]} on ${h.square} open to capture`;
    detail = `A ${h.attackedBy[0]} can take it${h.defended ? ', and the trade loses material' : ', and it is not protected'}.`;
  } else if (r && r.captured && facts.materialAfterLine !== null && facts.materialAfterLine <= -1) {
    // Only when the capture really wins material. A trade you can answer by recapturing is not a mistake in itself.
    correct = `It allowed ${r.san}, and you could not win the material back`;
    detail = `The engine's line leaves you about ${Math.abs(facts.materialAfterLine)} point${Math.abs(facts.materialAfterLine) === 1 ? '' : 's'} down.`;
  } else if (facts.missed && facts.bestMove) {
    correct = `It missed ${facts.missed}`;
    detail = `${facts.bestMove} was available.`;
  } else return null;

  const hanging = new Set(hangingPieces(facts.afterFen, color).map((x) => x.square));
  const falseOnes = piecesOf(facts.afterFen, color)
    .filter((p) => p.type !== 'p' && !hanging.has(p.square) && !(h && p.square === h.square))
    .sort((x, y) => VAL[y.type] - VAL[x.type])
    .slice(0, 3)
    .map((p) => `It left your ${NAME[p.type]} on ${p.square} open to capture`);
  const wrong = shuffle(falseOnes).slice(0, 2);
  if (!wrong.length) return null;
  return {
    id: 'mistake',
    stem: 'Before you take it back: what was wrong with that move?',
    options: [...shuffle([{ label: correct, correct: true }, ...wrong.map((l) => ({ label: l }))])],
    right: 'Yes. ' + detail,
    wrong: `The real answer: ${correct}. ${detail}`,
  };
}

// ---------- the question card ----------
// opts: { title, escape: {label, run}, final: [{label, primary, run}], onAnswer(rec), onHighlight(squares) }
export function runQuestions(box, questions, opts) {
  box.hidden = false;
  let i = 0;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  const finish = () => {
    box.innerHTML = '';
    box.appendChild(el('div', 'cc-head', opts.title));
    box.appendChild(el('p', 'cc-stem', opts.finalText || 'Now make your move.'));
    const row = el('div', 'cc-actions');
    for (const b of opts.final) {
      const btn = el('button', b.primary ? 'primary' : '', b.label);
      btn.onclick = () => { b.run(); };
      row.appendChild(btn);
    }
    box.appendChild(row);
  };

  const show = () => {
    if (i >= questions.length) return finish();
    const q = questions[i];
    box.innerHTML = '';
    const head = el('div', 'cc-head');
    head.append(el('span', '', opts.title), el('span', 'cc-step', `Question ${i + 1} of ${questions.length}`));
    box.appendChild(head);
    box.appendChild(el('p', 'cc-stem', q.stem));
    const list = el('div', 'cc-opts');
    const fb = el('p', 'cc-fb');
    fb.hidden = true;
    const actions = el('div', 'cc-actions');
    const nextBtn = el('button', 'primary', i + 1 < questions.length ? 'Next question' : 'Continue');
    nextBtn.hidden = true;
    nextBtn.onclick = () => { i++; show(); };

    const settle = (chosen) => {
      for (const b of list.querySelectorAll('button')) b.disabled = true;
      const rec = { id: q.id, answer: chosen.label, correct: chosen.unsure ? null : !!chosen.correct, unsure: !!chosen.unsure };
      for (const b of list.querySelectorAll('button')) {
        const o = b._opt;
        if (o.correct) b.classList.add('right');
        else if (o === chosen && !chosen.unsure) b.classList.add('wrong');
      }
      fb.hidden = false;
      fb.textContent = chosen.correct ? q.right : (chosen.unsure ? "That's okay. " + q.wrong : 'Not quite. ' + q.wrong);
      fb.className = 'cc-fb ' + (chosen.correct ? 'ok' : 'no');
      if (q.highlight && opts.onHighlight) opts.onHighlight(q.highlight);
      skip.hidden = true;
      nextBtn.hidden = false;
      if (opts.onAnswer) opts.onAnswer(rec);
    };
    for (const o of q.options) {
      const b = el('button', 'cc-opt', o.label);
      b._opt = o;
      b.onclick = () => settle(o);
      list.appendChild(b);
    }
    const skip = el('button', 'linkbtn', 'Skip this question');
    skip.onclick = () => { if (opts.onAnswer) opts.onAnswer({ id: q.id, skipped: true }); i++; show(); };
    actions.append(nextBtn, skip);
    if (opts.escape) {
      const esc = el('button', 'linkbtn', opts.escape.label);
      esc.onclick = () => opts.escape.run();
      actions.appendChild(esc);
    }
    box.append(list, fb, actions);
  };
  show();
}
