// "Better moves": the engine's other good moves, each with a plain reason taken from exact board facts
// (a capture, a check, a fork, a pin, saving a piece, castling...). If no concrete reason applies, we say so
// and show the engine's line instead of inventing one.
import { Chess } from './vendor/chess.js';
import { forkAfterMove, pinsAgainst, newPins, listNames, lineOutcome, words, netText, sacrificeText, NAME, VAL } from './patterns.js';
export { lineOutcome, sacrificeText };
import { hangingPieces } from './explain.js';
import { cpOf } from './feedback.js';

// What does this move actually do? Returns { san, reasons: [up to 2 short phrases] }.
// `pv` (optional) is the engine's line from this move, used to name the follow-up idea.
export function describeMove(fen, uci, color, pv = []) {
  let g, mv;
  try { g = new Chess(fen); mv = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return { san: null, reasons: [] }; }
  const opp = color === 'w' ? 'b' : 'w';
  const after = g.fen();
  const reasons = [];

  if (/#/.test(mv.san)) reasons.push('is checkmate');
  else if (mv.captured) {
    // A capture that can simply be taken back is not "winning" the piece: say so.
    const canRetake = new Chess(after).attackers(mv.to, opp).length > 0;
    const retake = VAL[mv.piece] > VAL[mv.captured] && canRetake;
    if (canRetake && VAL[mv.piece] === VAL[mv.captured]) reasons.push(tradeReason(fen, mv, color, opp));
    else reasons.push(retake ? `captures their ${NAME[mv.captured]} on ${mv.to}. Your ${NAME[mv.piece]} can be taken back there, so it only works because of what follows (see the line)` : `captures their ${NAME[mv.captured]} on ${mv.to}`);
  }

  const fork = forkAfterMove(fen, uci, color);
  if (fork) reasons.push(`forks their ${listNames(fork.targets)}`);
  if (/\+/.test(mv.san)) reasons.push('gives check');

  const pins = newPins(pinsAgainst(after, opp), pinsAgainst(fen, opp));
  if (pins[0]) reasons.push(`pins their ${NAME[pins[0].pinned.piece]} on ${pins[0].pinned.square} to their ${NAME[pins[0].behind.piece]}`);
  if (/[kq]/.test(mv.flags)) reasons.push('castles, tucking your king away');

  // Does it rescue something that was in danger?
  const hangBefore = hangingPieces(fen, color);
  const hangAfter = new Set(hangingPieces(after, color).map((h) => h.piece + h.square));
  const saved = hangBefore.find((h) => h.square === mv.from || !hangAfter.has(h.piece + h.square));
  if (saved && hangBefore.length > hangAfter.size && !reasons.some((r) => r.includes(`on ${saved.square} was attacked`))) {
    if (saved.square === mv.from) reasons.push(`moves your ${NAME[saved.piece]} out of danger (it was attacked and unprotected on ${saved.square})`);
    else if (new Chess(after).attackers(saved.square, color).length > 0) reasons.push(`protects your ${NAME[saved.piece]} on ${saved.square}, which was attacked and unprotected`);
    else reasons.push(`saves your ${NAME[saved.piece]} on ${saved.square}`);
  }

  // Does the moved piece attack something worth attacking?
  if (!mv.captured && !fork) {
    const g2 = new Chess(after);
    const hits = [];
    for (const row of g2.board()) for (const p of row) {
      if (!p || p.color !== opp || p.type === 'k' || p.type === 'p') continue;
      if (!g2.attackers(p.square, color).includes(mv.to)) continue;
      const defended = g2.attackers(p.square, opp).length > 0;
      if (!defended || VAL[p.type] > VAL[mv.piece]) hits.push(p);
    }
    if (hits.length) reasons.push(`attacks their ${NAME[hits[0].type]} on ${hits[0].square}`);
  }
  // No "sets up X" claims: they depend on the opponent's reply, which a bot may not play. Only facts about the move itself.
  // Quiet-move reasons that can be checked exactly: open file, centre, activity.
  if (reasons.length < 2 && (mv.piece === 'r' || mv.piece === 'q')) {
    const file = mv.to[0];
    let own = 0, theirs = 0;
    for (const row of g.board()) for (const p of row) if (p && p.type === 'p' && p.square[0] === file) { if (p.color === color) own++; else theirs++; }
    if (own === 0 && theirs === 0) reasons.push(`puts your ${NAME[mv.piece]} on the open ${file}-file`);
    else if (own === 0) reasons.push(`puts your ${NAME[mv.piece]} on the half-open ${file}-file, pointing at their pawn`);
  }
  if (reasons.length < 2) {
    const opened = openedLine(fen, after, mv, color);
    if (opened) reasons.push(opened);
  }
  if (reasons.length < 2 && mv.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(mv.to)) reasons.push('claims space in the centre');
  if (reasons.length < 2 && mv.piece !== 'p' && mv.piece !== 'k') {
    const gain = activity(fen, after, mv, color);
    if (gain) reasons.push(gain);
  }
  if (!reasons.length && 'nb'.includes(mv.piece) && mv.from[1] === (color === 'w' ? '1' : '8')) reasons.push('brings a piece into play');
  return { san: mv.san, reasons: reasons.slice(0, 2) };
}

// Did this move free another of your long-range pieces? (for example a pawn move that unblocks a bishop)
function openedLine(before, after, mv, color) {
  try {
    const pass = (fenStr) => { const p = fenStr.split(' '); p[1] = color; p[3] = '-'; return new Chess(p.join(' ')); };
    const gb = pass(before), ga = pass(after);
    let best = null;
    for (const row of ga.board()) for (const p of row) {
      if (!p || p.color !== color || !'brq'.includes(p.type) || p.square === mv.to) continue;
      const a = ga.moves({ square: p.square, verbose: true }).length;
      const b = gb.moves({ square: p.square, verbose: true }).length;
      if (a >= b + 3 && (!best || a - b > best.a - best.b)) best = { p, a, b };
    }
    if (best) return `opens the way for your ${NAME[best.p.type]} on ${best.p.square} (it can reach ${best.a} squares instead of ${best.b})`;
  } catch { /* null-move position can be illegal */ }
  return null;
}

// A plain sentence for why a move is good, with no appeal to the engine. Falls back to honest general terms.
export function whyText(fen, uci, color, pv = []) {
  const d = describeMove(fen, uci, color, pv);
  if (d.reasons.length) return `It ${d.reasons.join(' and ')}.`;
  return 'It does not win anything by force. It is a quieter move that improves how your pieces work together or how safe your king is.';
}

// An even trade (they can take back): say why it still helps, using exact facts about the position.
function tradeReason(fen, mv, color, opp) {
  const base = `trades your ${NAME[mv.piece]} for their ${NAME[mv.captured]}`;
  try {
    const g = new Chess(fen);
    const underAttack = g.attackers(mv.from, opp).length > 0 && g.attackers(mv.from, color).length === 0;
    if (underAttack) return `${base}. Your ${NAME[mv.piece]} on ${mv.from} was attacked and unprotected, so trading it off keeps you from losing it for nothing`;
    let mine = 0, theirs = 0;
    for (const row of g.board()) for (const p of row) if (p && p.type !== 'k') { if (p.color === color) mine += VAL[p.type]; else theirs += VAL[p.type]; }
    if (mine - theirs >= 1) return `${base}. You are ahead in material, and even trades make that lead count for more`;
    if (theirs - mine >= 1) return `${base}. You are behind in material, so be careful: trades usually help the side that is ahead`;
  } catch { /* fall through */ }
  return `${base}. Material stays even, but it changes the structure and opens lines`;
}

// After `after` (their move), they play replyUci, then we play nextUci. Describe our second move if it does something concrete.
function followUp(after, replyUci, nextUci, color) {
  try {
    const g = new Chess(after);
    g.move({ from: replyUci.slice(0, 2), to: replyUci.slice(2, 4), promotion: replyUci[4] });
    const fen2 = g.fen();
    const d = describeMove(fen2, nextUci, color, []); // no recursion into plans
    const concrete = d.reasons.filter((r) => !/brings a piece into play/.test(r));
    if (!d.san || !concrete.length) return null;
    return `sets up ${d.san}, which ${concrete[0]}`;
  } catch { return null; }
}

// How many more squares can the moved piece reach? Only reported when it is a clear gain.
function activity(before, after, mv, color) {
  try {
    const b = new Chess(before).moves({ square: mv.from, verbose: true }).length;
    const p = after.split(' ');
    p[1] = color; p[3] = '-'; // same position, our turn again (a pass), to count where the piece can go
    const a = new Chess(p.join(' ')).moves({ square: mv.to, verbose: true }).length;
    if (a >= b + 3 && a >= 5) return `makes your ${NAME[mv.piece]} much more active (it can reach ${a} squares instead of ${b})`;
  } catch { /* null-move position can be illegal if their king is in check */ }
  return null;
}

// Why the engine's move beat the one that was played: both lines to the same length, with exact captures.
// bestPv: engine line from the position before the move. playedPv: engine line from the position after the played move.
export function explainPreferred({ prevFen, bestPv, playedUci, playedPv, color }) {
  if (!bestPv || bestPv.length < 3) return null;
  const n = Math.min(bestPv.length, playedPv ? playedPv.length + 1 : bestPv.length, 12);
  const plies = n - (n % 2); // end after the opponent's reply, so both sides have moved equally
  if (plies < 2) return null;
  const best = lineOutcome(prevFen, bestPv, color, plies);
  const hasPlayed = playedUci && playedPv && playedPv.length;
  const played = hasPlayed ? lineOutcome(prevFen, [playedUci, ...playedPv], color, plies) : null;
  let t = `Engine's line: ${best.sans.join(' ')}. In it you take ${words(best.mine)} and they take ${words(best.theirs)}: ${netText(best.net)}.`;
  if (played && played.sans.length === best.sans.length) {
    t += `\nYour move's line: ${played.sans.join(' ')}. You take ${words(played.mine)} and they take ${words(played.theirs)}: ${netText(played.net)}.`;
  }
  t += '\nThis counts captured pieces only. The engine\'s score also weighs king safety and piece activity, so the gap can be bigger than the material.';
  return t;
}

// multi: result of engine.analyseMulti(prevFen). Skips the move that was actually played.
export function buildAlternatives({ prevFen, multi, color, playedUci }) {
  const sign = color === 'w' ? 1 : -1;
  const out = [];
  for (const l of multi || []) {
    if (!l.best || l.best === playedUci) continue;
    const d = describeMove(prevFen, l.best, color);
    if (!d.san) continue;
    const cp = cpOf(l);
    const g = new Chess(prevFen);
    const line = [];
    for (const u of l.pv.slice(0, 4)) {
      try { line.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
    }
    const oc = lineOutcome(prevFen, l.pv, color, 8);
    const sacrifice = oc.sacrifice ? sacrificeText(oc) : null;
    out.push({
      san: d.san, reasons: d.reasons, line, sacrifice,
      evalForUser: cp === null ? null : Math.round(Math.max(-20, Math.min(20, (sign * cp) / 100)) * 10) / 10,
      mate: l.mate === null ? null : sign * l.mate,
    });
  }
  return out.slice(0, 3);
}
