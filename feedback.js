import { lineOutcome } from './patterns.js';
// Move labelling from engine evaluations.
// We compare win probability (not raw centipawns) before and after a move, from the mover's side,
// so a move that goes from +9.0 to +6.0 (still winning) is not called a blunder.

export const LABELS = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
export const LABEL_TEXT = {
  best: 'Best', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder',
};
export const LABEL_HELP = {
  best: "The strongest move, or as good as it.",
  good: 'A fine move. It gives up almost nothing.',
  inaccuracy: "A weaker move than the best one, but not a disaster. It costs about 5 to 10 points of winning chances.",
  mistake: 'It gives up real ground: about 10 to 20 points of winning chances.',
  blunder: 'It loses a lot, more than 20 points of winning chances. Often a piece, or the game.',
};

// Win-loss thresholds in win-probability points (0-100) lost by the mover.
// Tunable: these are the numbers to adjust once we see them on real games.
export const THRESHOLDS = { best: 1, good: 5, inaccuracy: 10, mistake: 20 }; // above mistake = blunder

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
export function classify(prev, cur, playedUci, color, prevFen = null) {
  const a = cpOf(prev), b = cpOf(cur);
  if (a === null || b === null) return null;
  const sign = color === 'w' ? 1 : -1;
  const before = winPct(sign * a);
  const after = winPct(sign * b);
  const loss = Math.max(0, before - after);
  const isEngineMove = !!prev.best && prev.best === playedUci;
  let label;
  if (isEngineMove || loss <= THRESHOLDS.best) label = 'best';
  else if (loss <= THRESHOLDS.good) label = 'good';
  else if (loss <= THRESHOLDS.inaccuracy) label = 'inaccuracy';
  else if (loss <= THRESHOLDS.mistake) label = 'mistake';
  else label = 'blunder';
  const out = { label, loss, before, after, engineBest: prev.best || null, isEngineMove };
  if (prevFen && !isEngineMove && (label === 'best' || label === 'good')) materialCheck(out, prev, cur, playedUci, color, prevFen);
  if (!isEngineMove) lostGameCheck(out, sign * a, sign * b);
  return out;
}

// Winning chances also flatten when you are far BEHIND: from -6 pawns, losing a queen for a rook barely moves them,
// so the move would look "good". When the game is already clearly lost, rate the move by how many pawns it costs.
function lostGameCheck(out, cpBefore, cpAfter) {
  if (cpBefore > -300) return;
  const clamp = (v) => Math.max(-2000, Math.min(2000, v));
  const lost = clamp(cpBefore) - clamp(cpAfter); // centipawns this move gave away
  const byPawns = lost >= 350 ? 'blunder' : lost >= 200 ? 'mistake' : lost >= 120 ? 'inaccuracy' : null;
  if (!byPawns || LABELS.indexOf(byPawns) <= LABELS.indexOf(out.label)) return;
  out.originalLabel = out.originalLabel || out.label;
  out.label = byPawns;
  out.loss = Math.max(out.loss, byPawns === 'blunder' ? 25 : byPawns === 'mistake' ? 13 : 7);
  out.pawnsLost = Math.round(lost / 10) / 10;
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
