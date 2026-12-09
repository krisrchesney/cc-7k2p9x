// Plain-language explanations for puzzles, worked out from the position itself (no engine needed).
// explainPuzzle(p): what to look for, and after the solution, why it works. explainWrong(fen, uci): why a move fails.
import { Chess } from './vendor/chess.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const nm = (t) => NAME[t];
const DIRS = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]],
};

// What to look for, said in one line, before the player moves.
export const LOOK = {
  hangingPiece: 'One of their pieces has no protection. Find it and take it.',
  defensiveMove: 'They are threatening something. Find the threat, then the move that stops it.',
  fork: 'Find the move that attacks two of their pieces at once.',
  pin: 'Find the move that pins a piece: it cannot move without exposing something worth more behind it.',
  skewer: 'Find the move that attacks a valuable piece so that it must move, and a piece behind it falls.',
  trappedPiece: 'One of their pieces has no safe square. Find how to win it.',
  discoveredAttack: 'Find the move that uncovers an attack from the piece behind it.',
  sacrifice: 'Find the sacrifice. Give something up and count what you win back.',
  backRankMate: 'Their king is stuck behind its own pawns. Find the mate.',
  smotheredMate: 'Their king is boxed in by its own pieces. Find the mate.',
  promotion: 'Get the pawn to the last row.',
  mateIn1: 'Find the checkmate in one move.',
  mateIn2: 'Find the checkmate in two moves.',
  mateIn3: 'Find the checkmate in three moves.',
  queenEndgame: 'Queen ending: look for checks, and for the pawn that can run.',
  rookEndgame: 'Rook ending: keep the rook active and look for the pawn that can run.',
  pawnEndgame: 'Pawn ending: count the squares, and use your king.',
};

const gameAfter = (fen, uci) => { const g = new Chess(fen); const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return { g, m }; };
const pieces = (g, color) => g.board().flat().filter((p) => p && p.color === color);
const other = (c) => (c === 'w' ? 'b' : 'w');
const sqXY = (s) => [s.charCodeAt(0) - 97, parseInt(s[1], 10) - 1];
const xySq = (x, y) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? 'abcdefgh'[x] + (y + 1) : null);
const list = (a) => (a.length <= 1 ? a[0] || '' : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const desc = (p) => `${nm(p.type)} on ${p.square}`;
const at = (g, sq) => { const p = g.get(sq); return p ? { ...p, square: sq } : null; };
const material = (g, color) => pieces(g, color).reduce((s, p) => s + (p.type === 'k' ? 0 : VAL[p.type]), 0);

// enemy pieces worth mentioning that the piece on `sq` attacks
function attackedBy(g, sq, me) {
  const out = [];
  for (const p of pieces(g, other(me))) {
    if (!g.attackers(p.square, me).includes(sq)) continue;
    out.push(p);
  }
  return out;
}

function forkText(g, m) {
  const mover = { type: m.promotion || m.piece };
  const targets = attackedBy(g, m.to, m.color).filter((p) => p.type === 'k' || VAL[p.type] > VAL[mover.type] || (VAL[p.type] >= 3 && !g.attackers(p.square, other(m.color)).length) || (p.type !== 'p' && !g.attackers(p.square, other(m.color)).length));
  if (targets.length < 2) return null;
  // not a fork if they can simply take the forking piece (a trade is not a fork)
  if (g.attackers(m.to, other(m.color)).some((sq) => VAL[g.get(sq).type] <= VAL[mover.type])) return null;
  const king = targets.find((p) => p.type === 'k');
  const names = list(targets.map((p) => 'their ' + desc(p)));
  if (king) return `Your ${nm(mover.type)} on ${m.to} attacks ${names} at once. The king is in check, so they must deal with that, and then you take the other piece.`;
  return `Your ${nm(mover.type)} on ${m.to} attacks ${names} at once. They can only save one, so you win the other.`;
}

// walk from `to` along each direction of a sliding piece: the first piece, then the one behind it
function lineText(g, m, wantPin) {
  const t = m.promotion || m.piece;
  if (!DIRS[t]) return null;
  if (g.attackers(m.to, other(m.color)).some((sq) => VAL[g.get(sq).type] <= VAL[t])) return null; // they can just take it: a trade, not a pin or skewer
  const [x0, y0] = sqXY(m.to);
  for (const [dx, dy] of DIRS[t]) {
    let x = x0 + dx, y = y0 + dy, front = null;
    while (xySq(x, y)) {
      const p = at(g, xySq(x, y));
      if (p) {
        if (!front) { if (p.color === m.color) break; front = p; } else {
          if (p.color === m.color) break;
          const pin = VAL[p.type] > VAL[front.type];
          if (wantPin && pin) return `Your ${nm(t)} on ${m.to} pins their ${desc(front)} to their ${desc(p)}. ${p.type === 'k' ? `The ${nm(front.type)} is pinned: it cannot step off that line, because that would leave its king in check.` : `If the ${nm(front.type)} moves, you take the ${nm(p.type)}.`}`;
          if (!wantPin && !pin && VAL[front.type] > VAL[p.type]) return `Your ${nm(t)} on ${m.to} attacks their ${desc(front)}${front.type === 'k' ? ', which is check' : ''}. It has to move, and then you take their ${desc(p)} behind it.`;
          break;
        }
      }
      x += dx; y += dy;
    }
  }
  return null;
}

function discoveredText(pre, g, m) {
  for (const p of pieces(g, other(m.color))) {
    const was = pre.attackers(p.square, m.color), now = g.attackers(p.square, m.color);
    const fresh = now.filter((s) => !was.includes(s) && s !== m.to);
    if (!fresh.length) continue;
    if (p.type !== 'k' && VAL[p.type] < 3 && g.attackers(p.square, other(m.color)).length) continue;
    const by = g.get(fresh[0]);
    return `Moving the ${nm(m.piece)} uncovers an attack: your ${nm(by.type)} on ${fresh[0]} now hits their ${desc(p)}${p.type === 'k' ? ', which is check' : ''}.${m.captured || g.inCheck() ? '' : ` The ${nm(m.piece)} also makes a threat of its own.`}`;
  }
  return null;
}

function trappedText(g, m) {
  for (const p of attackedBy(g, m.to, m.color)) {
    if (p.type === 'k' || p.type === 'p' || VAL[p.type] < 3) continue;
    const moves = g.moves({ square: p.square, verbose: true });
    const safe = moves.filter((mv) => {
      const h = new Chess(g.fen()); h.move(mv);
      return !h.attackers(mv.to, m.color).length || (mv.captured && VAL[mv.captured] >= VAL[mv.piece]);
    });
    if (!safe.length) return `Their ${desc(p)} is attacked and has no safe square to run to, so it is lost.`;
  }
  return null;
}

function captureText(pre, g, m) {
  if (!m.captured) return null;
  const guards = pre.attackers(m.to, other(m.color)).length;
  const cn = nm(m.captured);
  if (!guards) return `Their ${cn} on ${m.to} had nothing protecting it, so taking it with your ${nm(m.piece)} is free.`;
  if (VAL[m.captured] > VAL[m.piece]) return `Taking their ${cn} with your ${nm(m.piece)} wins material: even if they take back, you have won the more valuable piece.`;
  return `Taking their ${cn} on ${m.to} is the key move.`;
}

function threatText(pre, m) {
  if (pre.inCheck()) {
    const ks = pieces(pre, m.color).find((p) => p.type === 'k');
    const att = ks ? pre.attackers(ks.square, other(m.color)).map((s) => at(pre, s)) : [];
    const a = att[0];
    if (a) {
      let how = 'You get the king out of the check.';
      if (m.captured && m.to === a.square) how = `You take the checking ${nm(a.type)}.`;
      else if (m.piece !== 'k') how = `You block the check with your ${nm(m.piece)}.`;
      return `Your king is in check from their ${desc(a)}. ${how}`;
    }
  }
  // what the opponent was threatening in the position before the player's move
  const parts = pre.fen().split(' '); parts[1] = other(m.color); parts[3] = '-';
  let t;
  try { t = new Chess(parts.join(' ')); } catch { return null; }
  let best = null;
  for (const mv of t.moves({ verbose: true })) {
    if (!mv.captured || mv.captured === 'k') continue;
    const g = new Chess(t.fen()); g.move(mv);
    const gain = VAL[mv.captured] - (g.attackers(mv.to, m.color).length ? VAL[mv.piece] : 0);
    if (gain > 0 && (!best || gain > best.gain)) best = { mv, gain };
  }
  if (!best) return null;
  const { mv } = best;
  const after = new Chess(pre.fen()); after.move({ from: m.from, to: m.to, promotion: m.promotion });
  let how;
  if (m.captured && m.to === mv.from) how = `You take the attacking ${nm(mv.piece)}.`;
  else if (m.from === mv.to) how = `Your move takes the ${nm(mv.captured)} out of danger.`;
  else if (after.attackers(mv.to, m.color).length) how = `Your move protects the ${nm(mv.captured)}, so taking it would no longer win anything.`;
  else how = `Your move stops that.`;
  return `Their ${nm(mv.piece)} on ${mv.from} was about to take your ${nm(mv.captured)} on ${mv.to}. ${how}`;
}

function mateText(g) {
  const loser = g.turn();
  const k = pieces(g, loser).find((p) => p.type === 'k');
  if (!k) return '';
  const [kx, ky] = sqXY(k.square);
  const own = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (!dx && !dy) continue;
    const s = xySq(kx + dx, ky + dy);
    const p = s && at(g, s);
    if (p && p.color === loser) own.push(`${nm(p.type)} on ${s}`);
  }
  const checkers = g.attackers(k.square, other(loser)).map((s) => at(g, s));
  const c = checkers[0];
  return `Checkmate: their king on ${k.square} is attacked${c ? ` by your ${nm(c.type)} on ${c.square}` : ''}${own.length ? `, its own ${list(own)} block${own.length === 1 ? 's' : ''} the way,` : ''} and it has no safe square, and nothing can take the checking piece or block it.`;
}

function sacText(pre, g, m) {
  const opp = other(m.color), mover = m.promotion || m.piece;
  const taken = g.attackers(m.to, opp).length > 0;
  if (!taken || (m.captured && VAL[m.captured] >= VAL[mover])) return null;
  return `This is a sacrifice: your ${nm(mover)} on ${m.to} can be taken${m.captured ? ` (you only win a ${nm(m.captured)} for it)` : ''}. The point is what the sacrifice opens up.`;
}

// What the endgame tablebase (exact for 7 pieces or fewer) says about the position, if the puzzle was checked against it.
function tablebaseText(tb) {
  if (!tb || !tb.ok) return '';
  if (tb.c === 'win') {
    const one = tb.good === 1;
    return ` The endgame tablebase (exact analysis of every position this small) confirms it: this position is won, and ${one ? 'this is the only winning move: every other move gives the win away' : `only ${tb.good} of the ${tb.total} legal moves keep the win`}${tb.dtm ? `. With best play it is checkmate in ${Math.ceil(tb.dtm / 2)} moves` : ''}.`;
  }
  return ` The endgame tablebase confirms it: ${tb.good === 1 ? 'this is the only move that holds the draw' : `only ${tb.good} of the ${tb.total} legal moves hold the draw`}, and the others lose.`;
}

// The explanation of the whole puzzle, from the solution line. p: { fen, moves, theme }
export function explainPuzzle(p) {
  const out = { look: LOOK[p.theme] || 'Find the best move.', why: '', line: '', story: '', kind: 'generic' };
  try {
    const ms = p.moves.split(' ');
    const g0 = new Chess(p.fen);
    g0.move({ from: ms[0].slice(0, 2), to: ms[0].slice(2, 4), promotion: ms[0][4] });
    const start = g0.fen();
    const me = g0.turn();
    const { g, m } = gameAfter(start, ms[1]);
    const pre = new Chess(start);
    // the solution line in notation
    const gl = new Chess(start); const san = [];
    for (const u of ms.slice(1)) san.push(gl.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
    out.line = san.join(', ');
    // the whole line told move by move, so the hidden idea behind a long puzzle is visible
    {
      const gs = new Chess(start); const bits = [];
      ms.slice(1).forEach((u, i) => {
        const mine = i % 2 === 0;
        const mv = gs.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        let note = '';
        if (gs.isCheckmate()) note = ', checkmate';
        else if (mv.promotion) note = `, promoting to a ${nm(mv.promotion)}`;
        else if (mv.captured) note = `, taking ${mine ? 'their' : 'your'} ${nm(mv.captured)}`;
        else if (gs.inCheck()) note = ', giving check';
        else {
          const hit = attackedBy(gs, mv.to, mv.color).filter((q) => q.type !== 'k' && (VAL[q.type] > VAL[mv.piece] || (VAL[q.type] >= 3 && !gs.attackers(q.square, other(mv.color)).length))).sort((x, y) => VAL[y.type] - VAL[x.type])[0];
          if (hit) note = `, attacking ${mine ? 'their' : 'your'} ${nm(hit.type)}`;
        }
        bits.push(`${mine ? 'you play' : 'they play'} ${mv.san}${note}`);
      });
      out.story = bits.length > 2 ? bits.join('; ') + '.' : '';
    }
    const net = material(gl, me) - material(g0, me) - (material(gl, other(me)) - material(g0, other(me)));
    let key = null;
    const order = {
      defensiveMove: ['threat', 'mate', 'capture'],
      sacrifice: ['sac', 'mate', 'capture'], backRankMate: ['finalmate'], smotheredMate: ['finalmate'], mateIn1: ['finalmate'], mateIn2: ['mate2'], mateIn3: ['mate2'],
      fork: ['fork', 'mate', 'capture'], pin: ['pin', 'fork', 'capture'], skewer: ['skewer', 'fork', 'capture'],
      discoveredAttack: ['disc', 'fork', 'capture'], trappedPiece: ['trap', 'capture'], hangingPiece: ['capture', 'fork', 'trap'],
    }[p.theme] || ['mate', 'promo', 'fork', 'pin', 'skewer', 'disc', 'trap', 'capture', 'threat'];
    for (const k of order) {
      if (k === 'mate' && g.isCheckmate()) key = `${m.san} is checkmate: the king is attacked and has no square to go to, and nothing can take the checking piece or block it.`;
      else if (k === 'sac') key = sacText(pre, g, m);
      else if (k === 'finalmate' && gl.isCheckmate()) key = mateText(gl);
      else if (k === 'mate2' && gl.isCheckmate()) key = `${san[0]} ${g.inCheck() ? 'gives check' : 'sets it up'}, and the line finishes with ${san[san.length - 1]}. ${mateText(gl)}`;
      else if (k === 'promo' && m.promotion) key = `The pawn promotes to a ${nm(m.promotion)} on ${m.to}.`;
      else if (k === 'fork') key = forkText(g, m);
      else if (k === 'pin') key = lineText(g, m, true);
      else if (k === 'skewer') key = lineText(g, m, false);
      else if (k === 'disc') key = discoveredText(pre, g, m);
      else if (k === 'trap') key = trappedText(g, m);
      else if (k === 'capture') key = captureText(pre, g, m);
      else if (k === 'threat') key = threatText(pre, m);
      if (key) { out.kind = k === 'capture' ? (!pre.attackers(m.to, other(me)).length && m.captured && VAL[m.captured] >= 3 && m.piece !== 'k' ? 'free' : 'capture') : (k === 'promo' && !m.promotion ? 'x' : k); break; }
    }
    if (!key && ms.slice(1).some((u) => u.length === 5)) out.kind = 'promoline';
if (!key) {
      let win = null; const gg = new Chess(start);
      ms.slice(1).forEach((u, i) => { const mv = gg.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); if (!win && i % 2 === 2 - 2 && i > 0 && mv.captured) win = mv; });
      const lead = g.inCheck() ? `${m.san} gives check, so they have to answer it` : p.tb ? `${m.san} is the key move` : `${m.san} is a quiet move that sets up a threat`;
      const ENDS = { pawnEndgame: ' In pawn endings the king usually does the work: it heads for the key square first.', rookEndgame: ' In rook endings, an active rook and a king close to the action matter most.', queenEndgame: ' With queens on, watch for checks and for the pawn that can run.' };
      // a forced trade: they take what I moved and I take back
      let trade = null;
      if (ms.length >= 4) {
        const t = new Chess(start); const m1 = t.move({ from: ms[1].slice(0, 2), to: ms[1].slice(2, 4), promotion: ms[1][4] });
        const m2 = t.move({ from: ms[2].slice(0, 2), to: ms[2].slice(2, 4), promotion: ms[2][4] });
        const m3 = t.move({ from: ms[3].slice(0, 2), to: ms[3].slice(2, 4), promotion: ms[3][4] });
        if (m2.captured && m2.to === m1.to && m3.captured === m2.piece && m3.to === m1.to && VAL[m2.captured] === VAL[m2.piece]) trade = m2.captured;
      }
      key = trade ? `${lead}. It forces a trade of ${nm(trade)}s, and the ending that results is the one that wins.` : win && net >= 1 ? `${lead}, and then ${win.san} wins their ${nm(win.captured)}.` : lead + '.' + (ENDS[p.theme] || '');
    }
    let tail = '';
    if (gl.isCheckmate()) tail = ' The line ends in checkmate.';
    else if (net >= 2 && ms.length > 2) tail = ` By the end of the line you are ${net} pawns of material ahead.`;
    out.why = key + tail + tablebaseText(p.tb);
  } catch { out.why = ''; }
  return out;
}

// Why a move that is not the answer fails, if the position says so.
export function explainWrong(fen, uci) {
  try {
    const { g, m } = gameAfter(fen, uci);
    const pre = new Chess(fen);
    const mover = m.promotion || m.piece;
    const opp = other(m.color);
    const guards = g.attackers(m.to, opp);
    const mineGuard = g.attackers(m.to, m.color);
    if (guards.length && !m.captured) {
      const a = g.get(guards.reduce((b, s) => (VAL[g.get(s).type] < VAL[g.get(b).type] ? s : b), guards[0]));
      if (!mineGuard.length || VAL[a.type] < VAL[mover]) return `That puts your ${nm(mover)} where their ${nm(a.type)} can take it.`;
    }
    if (m.captured && guards.length && VAL[m.captured] < VAL[mover]) return `That wins a ${nm(m.captured)} but they take back your ${nm(mover)}, which is worth more.`;
    // did it leave something of ours to be taken that was safe before?
    for (const p of pieces(g, m.color)) {
      if (p.type === 'k' || VAL[p.type] < 3) continue;
      if (!pre.attackers(p.square, opp).length && g.attackers(p.square, opp).length && !g.attackers(p.square, m.color).length) return `That leaves your ${desc(p)} unprotected and attacked.`;
    }
    if (g.inCheck()) return 'A check, but it does not win anything here.';
  } catch { /* no reason found */ }
  return '';
}
