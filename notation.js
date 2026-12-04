// Plain-English meaning of a move written in chess notation (SAN), e.g. "Nxh6+" ->
// "Knight from g4 captures the pawn on h6. The + means check: the king is attacked."
import { Chess } from './vendor/chess.js';

const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// fen: the position BEFORE the move. Returns a short sentence or null.
export function sanMeaning(fen, san) {
  let mv;
  try { mv = new Chess(fen).move(san); } catch { return null; }
  if (!mv) return null;
  const parts = [];
  if (mv.flags.includes('k')) parts.push('Castles kingside (O-O): the king hops over and the rook comes next to it, which keeps the king safer.');
  else if (mv.flags.includes('q')) parts.push('Castles queenside (O-O-O): the king moves toward the corner and the rook comes next to it.');
  else {
    let t = `${cap(NAME[mv.piece])} from ${mv.from} to ${mv.to}`;
    if (mv.captured) t += `, capturing the ${NAME[mv.captured]} (the x means a capture)`;
    if (mv.promotion) t += `, and the pawn becomes a ${NAME[mv.promotion]} (the = sign means promotion)`;
    parts.push(t + '.');
  }
  if (/#/.test(mv.san)) parts.push('The # means checkmate: the game is over.');
  else if (/\+/.test(mv.san)) parts.push('The + means check: the king is attacked and must deal with it.');
  return parts.join(' ');
}
