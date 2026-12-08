// A small click-to-move board used by the lesson tabs (Traps, Finish, Midgame).
// It only draws and reports a move attempt; the lesson decides what the move means.
import { Chess } from './vendor/chess.js';
import { drawBoard } from './board.js';
import { sfx } from './fx.js';

export class LessonBoard {
  // el: the board element. onMove(from, to): called when the player picks a legal move for `side`.
  constructor(el, onMove) {
    this.el = el;
    this.onMove = onMove;
    this.opts = { fen: new Chess().fen(), flipped: false, last: null, hint: null, anim: null };
    this.side = null; // 'w' | 'b' | null (nobody may move)
    this.selected = null;
    this.targets = [];
    window.addEventListener('resize', () => this.fit());
  }

  // Size the squares so the whole board fits the space it has (nested panels eat width on a phone).
  fit() {
    const wrap = this.el.parentElement;
    if (!wrap || !wrap.clientWidth) return;
    if (window.innerWidth > 760) { this.el.style.removeProperty('--sq'); return; }
    const sq = Math.max(26, Math.min(68, Math.floor((wrap.clientWidth - 4) / 8)));
    this.el.style.setProperty('--sq', sq + 'px');
  }

  // fen: position. side: who may move now (null = nobody). flipped: view from Black. last/hint: {from,to} / [sq,sq].
  show({ fen, side = null, flipped = false, last = null, hint = null, anim = null }) {
    this.opts = { fen, flipped, last, hint, anim };
    this.side = side;
    this.selected = null;
    this.targets = [];
    this.draw();
  }

  draw() {
    this.fit();
    let chk = null, mate = false, g = null;
    try {
      g = new Chess(this.opts.fen);
      if (g.inCheck()) {
        mate = g.isCheckmate();
        for (const row of g.board()) for (const p of row) if (p && p.type === 'k' && p.color === g.turn()) chk = p.square;
      }
    } catch { /* bad fen: draw without effects */ }
    drawBoard(this.el, {
      fen: this.opts.fen, flipped: this.opts.flipped, last: this.opts.last, hint: this.opts.hint,
      selected: this.selected, targets: this.targets, anim: this.opts.anim, check: chk, fallen: mate ? chk : null,
      onSquare: (name) => this.click(name),
    });
    if (this.opts.anim) { // a move was just made: the sound that goes with it
      if (mate) sfx.mate(); else if (chk) sfx.check(); else if (this.opts.anim.captured || this.opts.anim.ep) sfx.capture(); else sfx.move();
    }
    this.opts.anim = null; // only animate right after a move
  }

  // A short shake for a wrong move.
  nudge() {
    this.el.classList.remove('nudge'); void this.el.offsetWidth; this.el.classList.add('nudge');
    sfx.bad();
    setTimeout(() => this.el.classList.remove('nudge'), 450);
  }

  click(name) {
    if (!this.side) return;
    const g = new Chess(this.opts.fen);
    if (g.turn() !== this.side) return;
    if (this.selected && this.targets.includes(name)) {
      const from = this.selected;
      this.selected = null; this.targets = [];
      this.draw();
      this.onMove(from, name);
      return;
    }
    const piece = g.get(name);
    if (piece && piece.color === this.side) {
      this.selected = name;
      this.targets = g.moves({ square: name, verbose: true }).map((m) => m.to);
    } else { this.selected = null; this.targets = []; }
    this.draw();
  }
}

// Plays from -> to on a Chess game (queen on promotion unless `promo` given). Returns the move, or null if illegal.
export function tryMove(game, from, to, promo = 'q') {
  try { return game.move({ from, to, promotion: promo }); } catch { return null; }
}

// Animation info for drawBoard from a verbose chess.js move.
export function animOf(m) {
  return m ? { from: m.from, to: m.to, captured: m.captured ? { color: m.color === 'w' ? 'b' : 'w', type: m.captured } : null, ep: m.flags.includes('e') } : null;
}
