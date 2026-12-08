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

// Slide the moved piece from its old square, and fade out a captured piece. Skipped if the viewer prefers less motion.
// anim: { from, to, captured: {color, type} | null, ep: boolean }
function animateMove(el, a) {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const toSq = el.querySelector(`[data-sq="${a.to}"]`);
  const fromSq = el.querySelector(`[data-sq="${a.from}"]`);
  const piece = toSq && toSq.querySelector('span[class^="piece-"]');
  if (piece && fromSq) {
    const t = toSq.getBoundingClientRect(), f = fromSq.getBoundingClientRect();
    piece.style.position = 'relative';
    piece.style.zIndex = '5';
    piece.style.transition = 'none';
    piece.style.transform = `translate(${f.left - t.left}px, ${f.top - t.top}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      piece.style.transition = 'transform .4s ease-out';
      piece.style.transform = 'translate(0, 0)';
    }));
  }
  if (a.captured && !a.ep && toSq) {
    const ghost = document.createElement('span');
    ghost.className = 'ghost piece-' + a.captured.color;
    ghost.textContent = SOLID[a.captured.type];
    // The captured piece stays put until the capturing piece arrives, then topples away from it.
    const fromSq2 = fromSq && fromSq.getBoundingClientRect(), toRect = toSq.getBoundingClientRect();
    ghost.style.setProperty('--dir', fromSq2 && fromSq2.left > toRect.left ? '-1' : '1');
    toSq.appendChild(ghost);
    setTimeout(() => ghost.remove(), 1500);
  }
}
