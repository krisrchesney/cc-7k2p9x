import { lineOutcome } from './patterns.js';
// Move labelling from engine evaluations.
// Each move is compared with the best move at that moment, in pawns (see classify). Winning chances only feed the
// "points" number shown beside a label.

export const LABELS = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
export const LABEL_TEXT = {
  best: 'Best', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder',
};
export const LABEL_HELP = {
  best: "The strongest move, or one the engine scores the same (within 0.1 pawns).",
  good: 'A fine move, up to 0.7 pawns behind the best one. If you are already winning by about 5 pawns or more, any move that keeps that win is Good. A slower way to checkmate is Good too.',
  inaccuracy: "A weaker move than the best one, but not a disaster. It is roughly 0.7 to 1.3 pawns worse than the best move.",
  mistake: 'It gives up real ground: roughly 1.3 to 2.5 pawns worse than the best move.',
  blunder: 'It loses a lot, more than 2.5 pawns compared with the best move. Often a piece, or the game.',
};

const MATE_CP = 10000;

// White-view centipawns for any engine result (handles mates and finished games).
export function cpOf(res) {
  if (!res) return null;
  if (res.terminal === 'mate') return res.whiteMated ? -MATE_CP : MATE_CP;
  if (res.terminal === 'draw') return 0;
  if (res.mate !== null) return res.mate > 0 ? MATE_CP : -MATE_CP;
  return res.cp;
}

// Lichess' logistic curve: centipawns -> win probability (0-100) for the side the score favours.
export function winPct(cp) {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

// prev = engine result for the position before the move, cur = result after it (both white view).
// playedUci like "e2e4" / "e7e8q"; color = 'w' | 'b' (who moved).
// A move is rated by how far it is from the best move available at that moment, in pawns, whether you are winning,
// level or losing. Winning chances are still worked out (they feed the "points" shown next to a label).
export function classify(prev, cur, playedUci, color, prevFen = null) {
  const a = cpOf(prev), b = cpOf(cur);
  if (a === null || b === null) return null;
  const sign = color === 'w' ? 1 : -1;
  const before = winPct(sign * a);
  const after = winPct(sign * b);
  const loss = Math.max(0, before - after);
  const isEngineMove = !!prev.best && prev.best === playedUci;
  const out = { label: 'best', loss, before, after, engineBest: prev.best || null, isEngineMove };
  if (!isEngineMove) rateByPawns(out, prev, cur, sign * a, sign * b, sign);
  if (prevFen && !isEngineMove && (out.label === 'best' || out.label === 'good')) materialCheck(out, prev, cur, playedUci, color, prevFen);
  return out;
}

// Centipawns this move gave away compared with the best move, and the label that earns.
// Limits are tunable. Scores beyond +-1000 are treated as equal (a won game is a won game).
export const PAWN_LIMITS = { best: 10, good: 70, inaccuracy: 130, mistake: 250 }; // centipawns behind the best move
const STILL_WINNING = 500; // if you are still this far ahead after the move, the gap to the best move does not matter: it is Good
function rateByPawns(out, prev, cur, cpBefore, cpAfter, sign) {
  // Past +-10 pawns a game is decided, and the engine's number there jumps around from search to search (+13 one time,
  // +20 the next), so differences out there are noise, not a real gap between two moves.
  const clamp = (v) => Math.max(-1000, Math.min(1000, v));
  const behind = clamp(cpBefore) - clamp(cpAfter);
  out.pawnsBehind = Math.max(0, Math.round(behind / 10) / 10);
  let label = behind <= PAWN_LIMITS.best ? 'best' : behind <= PAWN_LIMITS.good ? 'good' : behind <= PAWN_LIMITS.inaccuracy ? 'inaccuracy' : behind <= PAWN_LIMITS.mistake ? 'mistake' : 'blunder';
  // A forced mate that is still there but slower: the best move was faster, so this one is Good, not Best.
  const mateBefore = prev.mate !== null && prev.mate !== undefined && sign * prev.mate > 0 ? Math.abs(prev.mate) : null;
  const mateAfter = cur.terminal === 'mate' ? 0 : (cur.mate !== null && cur.mate !== undefined && sign * cur.mate > 0 ? Math.abs(cur.mate) : null);
  if (mateBefore !== null && mateAfter !== null) {
    const slower = mateAfter + 1 - mateBefore;
    label = slower <= 0 ? 'best' : 'good';
    out.mateSlower = Math.max(0, slower);
  } else if (cpAfter >= STILL_WINNING && LABELS.indexOf(label) > LABELS.indexOf('good')) {
    label = 'good'; // still clearly winning: a weaker move that keeps a won game is Good, not a mistake
  }
  // A forced mate was there and this move drops it but keeps a big lead: Good, not Best (the lead is why it is not worse).
  if (mateBefore !== null && mateAfter === null && label === 'best' && cpAfter >= STILL_WINNING) { label = 'good'; out.lostMate = true; }
  if (cpAfter >= STILL_WINNING && label !== 'best') out.stillWinning = true;
  if (cpBefore <= -300 && label !== 'best' && label !== 'good') out.pawnsLost = out.pawnsBehind; // already lost: say how much worse it got
  out.label = label;
  out.loss = label === 'best' ? Math.min(out.loss, 1) : Math.max(out.loss, label === 'blunder' ? 25 : label === 'mistake' ? 13 : label === 'inaccuracy' ? 7 : 3);
}

// Winning chances stop moving once you are far ahead, so a move that throws a piece away can still look "best".
// If the position is clearly winning and the move gives up material that the top move would have kept, rate it by
// the material instead. (Skipped when a forced checkmate follows: giving up a piece for mate is fine.)
function materialCheck(out, prev, cur, playedUci, color, prevFen) {
  try {
    const sign = color === 'w' ? 1 : -1;
    const afterCp = cpOf(cur);
    const mateForUs = cur.terminal === 'mate' || (cur.mate !== null && sign * cur.mate > 0);
    if (afterCp === null || sign * afterCp < 300 || mateForUs) return;
    if (!prev.pv || prev.pv.length < 3 || !cur.pv || cur.pv.length < 2) return;
    const bestNet = lineOutcome(prevFen, prev.pv, color, 4).net;
    const ourNet = lineOutcome(prevFen, [playedUci, ...cur.pv], color, 4).net;
    const gave = bestNet - ourNet;
    if (gave < 3 || ourNet > -2) return;
    const label = gave >= 8 ? 'blunder' : gave >= 5 ? 'mistake' : 'inaccuracy';
    out.originalLabel = out.label;
    out.label = label;
    out.loss = Math.max(out.loss, label === 'blunder' ? 25 : label === 'mistake' ? 13 : 7);
    out.material = { gave, lost: -ourNet };
  } catch { /* keep the win-chance label */ }
}
