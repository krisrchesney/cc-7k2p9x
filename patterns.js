// Exact tactical pattern checks (forks and pins) using only the board, no engine and no guessing.
import { Chess } from './vendor/chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const other = (c) => (c === 'w' ? 'b' : 'w');

// Squares as [file 0-7, rank 0-7] <-> 'a1'
const sq = (f, r) => 'abcdefgh'[f] + (r + 1);

function pieceMap(g) {
  const map = {};
  for (const row of g.board()) for (const p of row) if (p) map[p.square] = p;
  return map;
}

// Does the piece standing on `square` (belonging to `moverColor`) fork two or more enemy pieces?
// A target counts when it is the king, or is worth more than the forking piece, or is not defended.
// The fork must be safe: the forking piece cannot simply be captured by something cheaper.
export function forkAt(fen, moverColor, square) {
  let g;
  try { g = new Chess(fen); } catch { return null; }
  const piece = g.get(square);
  if (!piece || piece.color !== moverColor || piece.type === 'k') return null;
  const enemy = other(moverColor);
  const targets = [];
  for (const [s, p] of Object.entries(pieceMap(g))) {
    if (p.color !== enemy || p.type === 'p') continue;
    if (!g.attackers(s, moverColor).includes(square)) continue;
    const defended = g.attackers(s, enemy).filter((a) => a !== s).length > 0;
    if (p.type === 'k' || VAL[p.type] > VAL[piece.type] || !defended) targets.push({ piece: p.type, square: s });
  }
  if (targets.length < 2) return null;
  // Safety: can the forking piece be taken by a piece of lower value (or any piece if it is undefended)?
  const takers = g.attackers(square, enemy).map((s) => g.get(s));
  const protectedBy = g.attackers(square, moverColor).length;
  if (takers.some((t) => t && (VAL[t.type] < VAL[piece.type] || (protectedBy === 0 && t.type !== 'k')))) {
    if (!targets.some((t) => t.piece === 'k')) return null; // a check still forces the issue
  }
  return { piece: piece.type, square, targets: targets.sort((a, b) => VAL[b.piece] - VAL[a.piece]).slice(0, 3) };
}

// Apply a move (as 'e2e4' style text) and report whether the moved piece forks.
export function forkAfterMove(fen, uci, moverColor) {
  try {
    const g = new Chess(fen);
    const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const f = forkAt(g.fen(), moverColor, m.to);
    return f ? { ...f, move: m.san } : null;
  } catch { return null; }
}

const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];

// Pieces of `victimColor` that are pinned: an enemy bishop, rook or queen looks through one of them at something
// more valuable (or the king) behind it. absolute = pinned to the king, so the piece cannot legally move.
export function pinsAgainst(fen, victimColor) {
  let g;
  try { g = new Chess(fen); } catch { return []; }
  const pm = pieceMap(g);
  const attacker = other(victimColor);
  const pins = [];
  for (const [s, a] of Object.entries(pm)) {
    if (a.color !== attacker || !DIRS[a.type]) continue;
    const f0 = 'abcdefgh'.indexOf(s[0]), r0 = Number(s[1]) - 1;
    for (const [df, dr] of DIRS[a.type]) {
      let f = f0 + df, r = r0 + dr, first = null;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const p = pm[sq(f, r)];
        if (p) {
          if (!first) {
            if (p.color !== victimColor) break; // blocked by its own piece
            first = { ...p, square: sq(f, r) };
          } else {
            if (p.color === victimColor && first.type !== 'k' && (p.type === 'k' || VAL[p.type] > VAL[first.type])) {
              pins.push({ pinned: { piece: first.type, square: first.square }, behind: { piece: p.type, square: sq(f, r) }, by: { piece: a.type, square: s }, absolute: p.type === 'k' });
            }
            break;
          }
        }
        f += df; r += dr;
      }
    }
  }
  return pins;
}

const pinKey = (p) => p.pinned.square + '>' + p.by.square;
// Pins in `after` that were not already there in `before`.
export function newPins(after, before) {
  const had = new Set(before.map(pinKey));
  return after.filter((p) => !had.has(pinKey(p)));
}

export const listNames = (targets) => targets.map((t) => `${NAME[t.piece]} on ${t.square}`).join(' and ');

// Play a line (UCI moves) from `fen` and count exactly what each side captures.
// Returns { sans, mine: [piece types we take], theirs: [piece types they take], net, worst, sacrifice }.
// net is in pawns for `color`. `worst` is the lowest net reached right after one of their replies.
// `sacrifice`: we are at least 2 points down at some point, then end at least 2 points better than that low.
export function lineOutcome(fen, ucis, color, plies = 12) {
  const g = new Chess(fen);
  const sans = [], mine = [], theirs = [];
  let net = 0, worst = 0;
  const n = ucis.length - (ucis.length % 2 ? 1 : 0);
  for (const u of ucis.slice(0, Math.min(plies, Math.max(n, 2)))) {
    let m;
    try { m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    sans.push(m.san);
    if (m.captured) { (m.color === color ? mine : theirs).push(m.captured); net += (m.color === color ? 1 : -1) * VAL[m.captured]; }
    if (m.color !== color) worst = Math.min(worst, net); // measured after their reply
  }
  return { sans, mine, theirs, net, worst, sacrifice: worst <= -2 && net >= worst + 2 && net >= 1 };
}

export const words = (arr) => (arr.length ? arr.map((p) => NAME[p]).join(', ') : 'nothing');
export function netText(n) {
  if (n === 0) return 'even material';
  return `${n > 0 ? 'up' : 'down'} ${Math.abs(n)} point${Math.abs(n) === 1 ? '' : 's'} of material`;
}

// "This is a sacrifice: ..." in plain words, from a lineOutcome with sacrifice === true.
export function sacrificeText(oc) {
  return `This gives up material first (you are down ${Math.abs(oc.worst)} points at one point), but the line wins it back and more: in ${oc.sans.length} moves you take ${words(oc.mine)} and they take ${words(oc.theirs)}, ending ${netText(oc.net)}.`;
}

