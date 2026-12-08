import { Chess } from './vendor/chess.js';

// Solid glyphs for both sides; color and outline come from CSS (outline glyphs vanish on light squares).
const SOLID = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };

// Draw a board into `el`.
// opts: { fen, flipped, last: {from,to}, selected: 'e2', targets: ['e3','e4'], hint: ['g1'] | ['g1','f3'], onSquare(name) }
export function drawBoard(el, opts) {
  const g = new Chess(opts.fen);
  const bd = g.board(); // bd[0] = rank 8
  const ranks = opts.flipped ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const files = opts.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  el.innerHTML = '';
  for (const r of ranks) {
    for (const f of files) {
      const name = 'abcdefgh'[f] + (r + 1);
      const sq = document.createElement('div');
      sq.className = 'sq ' + ((r + f) % 2 === 0 ? 'd' : 'l');
      sq.dataset.sq = name;
      if (opts.last && (opts.last.from === name || opts.last.to === name)) sq.classList.add('hl');
      if (opts.selected === name) sq.classList.add('sel');
      if (opts.targets && opts.targets.includes(name)) sq.classList.add('tgt');
      if (opts.hint && opts.hint.includes(name)) sq.classList.add('hint');
      if (opts.check === name) sq.classList.add('chk');
      if (opts.anim && opts.anim.to === name) sq.classList.add('landed');
      const p = bd[7 - r][f];
      if (p) {
        const span = document.createElement('span');
        span.className = 'piece-' + p.color;
        span.textContent = SOLID[p.type];
        if (opts.fallen === name) span.classList.add('fallen');
        sq.appendChild(span);
      }
      if (f === files[0]) { const c = document.createElement('i'); c.className = 'coord'; c.textContent = r + 1; c.style.top = '0'; c.style.bottom = 'auto'; sq.appendChild(c); }
      if (r === ranks[7]) { const c = document.createElement('i'); c.className = 'coord'; c.textContent = 'abcdefgh'[f]; c.style.right = '2px'; c.style.left = 'auto'; sq.appendChild(c); }
      if (opts.onSquare) sq.onclick = () => opts.onSquare(name);
      el.appendChild(sq);
    }
  }
  if (opts.anim) animateMove(el, opts.anim);
}

// Show a move. The player's own move just slides. The opponent's move is made easy to follow: a short pause, the
// square it leaves flashes, the piece lifts and glides slowly, an arrow marks the path, and the landing square flashes
// when it arrives. Skipped if the viewer prefers less motion.
// anim: { from, to, captured: {color, type} | null, ep: boolean, opp: boolean }
const SLOW = { delay: 450, dur: 800 }, FAST = { delay: 0, dur: 420 };
export function moveTiming(a) { return a && a.opp ? SLOW : FAST; }
// How many ms of a move animation are still playing on this board (a redraw before then would cut it short).
export const animatingFor = (el) => Math.max(0, (el._animUntil || 0) - Date.now());

function arrow(el, fromSq, toSq, ms) {
  const e = el.getBoundingClientRect(), f = fromSq.getBoundingClientRect(), t = toSq.getBoundingClientRect();
  const fx = f.left - e.left + f.width / 2, fy = f.top - e.top + f.height / 2, tx = t.left - e.left + t.width / 2, ty = t.top - e.top + t.height / 2;
  const len = Math.hypot(tx - fx, ty - fy) || 1, ux = (tx - fx) / len, uy = (ty - fy) / len, sw = f.width * 0.16, head = f.width * 0.42;
  const bx = tx - ux * head * 0.8, by = ty - uy * head * 0.8;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'move-arrow');
  svg.setAttribute('width', e.width); svg.setAttribute('height', e.height);
  svg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:6;overflow:visible';
  const line = document.createElementNS(NS, 'line');
  for (const [k, v] of [['x1', fx], ['y1', fy], ['x2', bx], ['y2', by], ['stroke', 'rgba(255,170,0,.9)'], ['stroke-width', sw], ['stroke-linecap', 'round']]) line.setAttribute(k, v);
  const tri = document.createElementNS(NS, 'polygon');
  tri.setAttribute('points', `${tx},${ty} ${bx - uy * head * 0.55},${by + ux * head * 0.55} ${bx + uy * head * 0.55},${by - ux * head * 0.55}`);
  tri.setAttribute('fill', 'rgba(255,170,0,.95)');
  svg.append(line, tri);
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  el.appendChild(svg);
  svg.animate([{ opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .75 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' }).onfinish = () => svg.remove();
}

function animateMove(el, a) {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const toSq = el.querySelector(`[data-sq="${a.to}"]`);
  const fromSq = el.querySelector(`[data-sq="${a.from}"]`);
  const piece = toSq && toSq.querySelector('span[class^="piece-"]');
  const { delay, dur } = moveTiming(a);
  el._animUntil = Date.now() + delay + dur + (a.opp ? 500 : 60);
  if (a.opp && toSq) toSq.classList.remove('landed');
  if (piece && fromSq && piece.animate) {
    const t = toSq.getBoundingClientRect(), f = fromSq.getBoundingClientRect();
    const dx = f.left - t.left, dy = f.top - t.top;
    piece.style.position = 'relative';
    piece.style.zIndex = '5';
    piece.animate(a.opp ? [
      { transform: `translate(${dx}px, ${dy}px) scale(1)`, filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' },
      { transform: `translate(${dx}px, ${dy}px) scale(1.3)`, filter: 'drop-shadow(0 6px 5px rgba(0,0,0,.45))', offset: .15 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5}px) scale(1.3)`, filter: 'drop-shadow(0 8px 6px rgba(0,0,0,.4))', offset: .55 },
      { transform: 'translate(0, 0) scale(1.3)', filter: 'drop-shadow(0 6px 5px rgba(0,0,0,.4))', offset: .88 },
      { transform: 'translate(0, 0) scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' },
    ] : [
      { transform: `translate(${dx}px, ${dy}px)` },
      { transform: 'translate(0, 0)' },
    ], { duration: dur, delay, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'backwards' });
  }
  if (a.opp && fromSq && fromSq.animate) {
    fromSq.animate([{ boxShadow: 'inset 0 0 0 100px rgba(255, 170, 0, .75)' }, { boxShadow: 'inset 0 0 0 100px rgba(255, 170, 0, .35)', offset: .6 }, { boxShadow: 'inset 0 0 0 100px rgba(255, 170, 0, 0)' }], { duration: delay + dur, easing: 'ease-out' });
    if (toSq && toSq.animate) toSq.animate([{ boxShadow: 'inset 0 0 0 100px rgba(255, 170, 0, .8)' }, { boxShadow: 'inset 0 0 0 100px rgba(255, 170, 0, 0)' }], { duration: 900, delay: delay + dur - 100, easing: 'ease-out' });
    if (toSq) arrow(el, fromSq, toSq, delay + dur + 500);
  }
  if (a.captured && !a.ep && toSq) {
    const ghost = document.createElement('span');
    ghost.className = 'ghost piece-' + a.captured.color;
    ghost.textContent = SOLID[a.captured.type];
    // The captured piece stays put until the capturing piece arrives, then topples away from it.
    const fromSq2 = fromSq && fromSq.getBoundingClientRect(), toRect = toSq.getBoundingClientRect();
    ghost.style.setProperty('--dir', fromSq2 && fromSq2.left > toRect.left ? '-1' : '1');
    ghost.style.animationDelay = (delay + dur * 0.8) / 1000 + 's';
    toSq.appendChild(ghost);
    setTimeout(() => ghost.remove(), delay + dur + 1500);
  }
}
