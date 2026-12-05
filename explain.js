// Explanations for a move. Two layers:
//  1. computeFacts(): exact things chess.js and the engine can tell us (hanging pieces, the opponent's best
//     reply, material won or lost, what the engine wanted instead). No AI, no guessing.
//  2. askClaude(): Claude turns those facts into a short plain-English explanation, via the Artifact
//     `sample` capability. If Claude is not available, templateExplanation() writes the same facts in words.
import { Chess } from './vendor/chess.js';
import { cpOf } from './feedback.js';
import { describeMove } from './alternatives.js';
import { forkAt, forkAfterMove, pinsAgainst, newPins, listNames, lineOutcome, sacrificeText } from './patterns.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COLOR = { w: 'White', b: 'Black' };

// ---------- settings (kept per browser) ----------
export const LEVEL_CHOICES = [
  ['learning', 'Just learning the rules'],
  ['beginner', 'Beginner'],
  ['improving', 'Improving'],
  ['club', 'Club player'],
];
const DEFAULTS = { level: 'beginner', kid: false, auto: true, length: 'short', name: '', nudge: true, quiet: false, clock: true };

export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('chesscoach.settings') || '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem('chesscoach.settings', JSON.stringify(s)); } catch { /* storage may be blocked */ }
}

// ---------- layer 1: facts ----------

// The `color` side's pieces that the opponent could win material from right now.
export function hangingPieces(fen, color) {
  const g = new Chess(fen);
  const opp = color === 'w' ? 'b' : 'w';
  const out = [];
  for (const row of g.board()) {
    for (const p of row) {
      if (!p || p.color !== color || p.type === 'k') continue;
      const atk = g.attackers(p.square, opp).map((sq) => ({ sq, piece: g.get(sq).type }));
      if (!atk.length) continue;
      const defenders = g.attackers(p.square, color).length;
      const usable = defenders > 0 ? atk.filter((a) => a.piece !== 'k') : atk; // a king can't take a protected piece
      if (!usable.length) continue;
      const lowest = Math.min(...usable.map((a) => VAL[a.piece]));
      if (defenders === 0 || lowest < VAL[p.type]) {
        out.push({
          piece: p.type, square: p.square, defended: defenders > 0,
          attackedBy: usable.sort((a, b) => VAL[a.piece] - VAL[b.piece]).map((a) => `${NAME[a.piece]} on ${a.sq}`),
          wouldWin: defenders === 0 ? VAL[p.type] : VAL[p.type] - lowest,
        });
      }
    }
  }
  return out.sort((a, b) => b.wouldWin - a.wouldWin);
}

function material(g, color) {
  let t = 0;
  for (const row of g.board()) for (const p of row) if (p && p.color === color) t += VAL[p.type];
  return t;
}

function uciToSans(fen, uciList, max) {
  const g = new Chess(fen);
  const sans = [];
  for (const u of (uciList || []).slice(0, max)) {
    try { sans.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
  }
  return sans;
}

// prevFen: position before the move; uci: the move played; prev/cur: engine results before/after (white's view);
// label: the object from classify(); color: 'w' | 'b' (who moved).
export function computeFacts({ prevFen, uci, prev, cur, label, color }) {
  const opp = color === 'w' ? 'b' : 'w';
  const g0 = new Chess(prevFen);
  const move = g0.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const afterFen = g0.fen();
  const sign = color === 'w' ? 1 : -1;
  const pawns = (res) => {
    const cp = cpOf(res);
    return cp === null ? null : Math.max(-20, Math.min(20, (sign * cp) / 100));
  };

  const hangBefore = hangingPieces(prevFen, color);
  const hangAfter = hangingPieces(afterFen, color);
  const key = (h) => h.piece + h.square;
  const beforeKeys = new Set(hangBefore.map(key));
  // A piece that moved changes square, so compare by "was it already hanging where it stood".
  const newlyHanging = hangAfter.filter((h) => !beforeKeys.has(key(h)) || (move.to === h.square));

  // The opponent's best line after our move (engine pv from the position after our move).
  const oppLine = uciToSans(afterFen, cur && cur.pv, 4);
  let oppReply = null;
  let materialAfterLine = null;
  if (cur && cur.pv && cur.pv.length) {
    const g1 = new Chess(afterFen);
    const mine0 = material(g1, color), theirs0 = material(g1, opp);
    let reply = null;
    const plies = Math.min(cur.pv.length, 2); // opponent reply + our answer, so captures can balance out
    for (let i = 0; i < plies; i++) {
      const u = cur.pv[i];
      try {
        const mv = g1.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        if (i === 0) reply = { san: mv.san, captured: mv.captured ? NAME[mv.captured] : null, check: mv.san.includes('+'), mate: mv.san.includes('#'), piece: NAME[mv.piece] };
      } catch { break; }
    }
    oppReply = reply;
    materialAfterLine = (material(g1, color) - mine0) - (material(g1, opp) - theirs0);
  }

  // What the engine wanted instead.
  const bestSans = uciToSans(prevFen, prev && prev.pv, 5);
  const bestSan = bestSans[0] || null;
  let bestWhy = [];
  try { if (prev && prev.best) bestWhy = describeMove(prevFen, prev.best, color, prev.pv || []).reasons; } catch { /* no reason */ }
  let missed = null;
  if (bestSan && !label.isEngineMove) {
    if (bestSan.includes('#')) missed = 'checkmate';
    else if (bestSan.includes('x')) missed = 'a capture';
    else if (bestSan.includes('+')) missed = 'a check';
  }

  // Forks and pins, from exact board checks.
  const safe = (fn) => { try { return fn(); } catch { return null; } };
  const replyUci = cur && cur.pv && cur.pv[0];
  const forkAgainstUs = replyUci ? safe(() => forkAfterMove(afterFen, replyUci, opp)) : null;
  const walkedIntoPin = safe(() => newPins(pinsAgainst(afterFen, color), pinsAgainst(prevFen, color))) || [];
  const weCreatedPin = safe(() => newPins(pinsAgainst(afterFen, opp), pinsAgainst(prevFen, opp))) || [];
  const ourFork = safe(() => forkAt(afterFen, color, move.to));
  const missedFork = prev && prev.best && !label.isEngineMove ? safe(() => forkAfterMove(prevFen, prev.best, color)) : null;

  const bestOutcome = prev && prev.pv && prev.pv.length >= 3 && !label.isEngineMove ? safe(() => lineOutcome(prevFen, prev.pv, color, 8)) : null;
  const bestSacrifice = bestOutcome && bestOutcome.sacrifice ? sacrificeText(bestOutcome) : null;

  const mateRes = cur && cur.mate !== null ? sign * cur.mate : null; // negative: the opponent mates us
  const careless = label.material || null; // set by classify() when a winning position hid a material loss
  return {
    prevFen, afterFen,
    side: COLOR[color], opponent: COLOR[opp],
    label: label.label, loss: Math.round(label.loss),
    move: move.san, movedPiece: NAME[move.piece], captured: move.captured ? NAME[move.captured] : null,
    gaveCheck: move.san.includes('+'),
    bestMove: label.isEngineMove ? null : bestSan, bestWhy: label.isEngineMove ? [] : bestWhy, bestLine: label.isEngineMove ? [] : bestSans,
    evalBefore: pawns(prev), evalAfter: pawns(cur),
    newlyHanging: newlyHanging.slice(0, 3),
    stillHanging: hangAfter.filter((h) => !newlyHanging.includes(h)).slice(0, 2),
    opponentBestReply: oppReply, opponentLine: oppLine,
    materialAfterLine,
    forkAgainstUs, walkedIntoPin: walkedIntoPin.slice(0, 2), weCreatedPin: weCreatedPin.slice(0, 1), ourFork, missedFork,
    forcedMateAgainstUs: mateRes !== null && mateRes < 0 ? Math.abs(mateRes) : null,
    missed, bestSacrifice, careless,
    // For good and best moves: what the move itself does, and the engine's plan from it.
    color, uci, alternatives: null,
    playedWhy: safe(() => describeMove(prevFen, uci, color, (prev && prev.pv) || []).reasons) || [],
    engineLine: prev && prev.pv ? uciToSans(prevFen, prev.pv, 6) : [],
  };
}

// A plain-words reading of an evaluation in pawns, from the mover's side.
function plainEval(p) {
  if (p === null || p === undefined) return '';
  const a = Math.abs(p);
  if (a < 0.5) return 'about equal';
  if (a < 1.5) return p > 0 ? 'you are slightly better' : 'you are slightly worse';
  if (a < 3) return p > 0 ? 'you are clearly better' : 'you are clearly worse';
  return p > 0 ? 'you are winning' : 'you are losing';
}

// Why a "best" move was strong, from exact facts: what it does, what the position is after it, and how it
// compares with the engine's other choices (filled in the first time "Why?" is opened).
function bestMoveWhy(f, nice) {
  const parts = [...nice];
  const reasons = f.playedWhy || [];
  // Best means "the top move or within about a point of it", so say when the engine's top choice was a different move.
  if (f.bestMove) parts.push(`The engine's top choice was ${f.bestMove}. ${f.move} scored ${f.loss <= 0 ? 'the same' : 'within ' + f.loss + ' point' + (f.loss === 1 ? '' : 's') + ' of it'}, so the two are effectively tied.`);
  if (reasons.length) parts.push(`${f.move} ${reasons.join(' and ')}.`);
  const ev = f.evalAfter;
  if (ev !== null && ev !== undefined) parts.push(`After it the engine rates the position ${fmt(ev)} for you (${plainEval(ev)}).`);
  const alts = (f.alternatives || []).filter((a) => a.evalForUser !== null || a.mate !== null);
  if (alts.length && ev !== null && ev !== undefined) {
    const a = alts[0];
    const ae = a.mate !== null && a.mate < 0 ? -20 : a.mate !== null && a.mate > 0 ? 20 : a.evalForUser;
    const gap = ev - ae;
    const shown = a.mate ? `mate in ${Math.abs(a.mate)} for ${a.mate > 0 ? 'you' : 'them'}` : fmt(a.evalForUser);
    if (gap >= 1) parts.push(`It was clearly the best choice. The next best move, ${a.san}, would leave you at ${shown}, about ${gap.toFixed(1)} pawns worse.`);
    else if (gap >= 0.3) parts.push(`The next best move was ${a.san} (${shown}), a little behind.`);
    else if (gap <= -0.3) parts.push(`The engine scored a couple of other moves a little higher (${alts.slice(0, 2).map((x) => x.san + ' ' + (x.mate ? 'mate' : fmt(x.evalForUser))).join(', ')}), so this was one of several good choices rather than the single best.`);
    else parts.push(`Several moves were about as good (${alts.slice(0, 2).map((x) => x.san + ' ' + (x.mate ? 'mate' : fmt(x.evalForUser))).join(', ')}), so this was a fine pick.`);
  } else if (!f.alternatives) {
    parts.push('(Comparing with the engine\'s other choices…)');
  }
  if (f.engineLine && f.engineLine.length >= 3 && f.engineLine[0] === f.move) parts.push(`The engine\'s expected continuation: ${f.engineLine.join(' ')}.`);
  if (!reasons.length) parts.push('It does not capture, check or threaten anything right away. It is a quiet move that the engine likes because it keeps your pieces working together and your position safe.');
  return parts.join(' ');
}

// ---------- fallback: the same facts in words (no AI) ----------

const fmt = (n) => (n === null ? '?' : (n > 0 ? '+' : '') + n.toFixed(1));

export function templateExplanation(f) {
  const nice = [];
  if (f.ourFork) nice.push(`Nice: your ${NAME[f.ourFork.piece]} on ${f.ourFork.square} now attacks your opponent's ${listNames(f.ourFork.targets)} at once. That is called a fork.`);
  if (f.weCreatedPin && f.weCreatedPin[0]) {
    const p = f.weCreatedPin[0];
    nice.push(`Your ${NAME[p.by.piece]} on ${p.by.square} now pins their ${NAME[p.pinned.piece]} on ${p.pinned.square} to their ${NAME[p.behind.piece]}.${p.absolute ? ' It cannot legally move.' : ' Moving it would lose the piece behind it.'}`);
  }
  const carelessText = '';
  if (f.label === 'best') {
    return bestMoveWhy(f, nice) + carelessText;
  }
  if (f.label === 'good') {
    // A fine move that was not the very best: say what it gives up or what the top move did better.
    const g = [...nice];
    g.push(`${f.move} is a fine move: it does not lose material and keeps your position healthy.`);
    const allows = [];
    if (f.forkAgainstUs) allows.push(`it lets ${f.opponent} play ${f.forkAgainstUs.move}, a fork of your ${listNames(f.forkAgainstUs.targets)}`);
    for (const p of (f.walkedIntoPin || []).slice(0, 1)) allows.push(`it leaves your ${NAME[p.pinned.piece]} on ${p.pinned.square} pinned to your ${NAME[p.behind.piece]}`);
    for (const h of (f.newlyHanging || []).slice(0, 1)) allows.push(`your ${NAME[h.piece]} on ${h.square} can be captured by ${f.opponent}'s ${h.attackedBy[0]}`);
    if (f.opponentBestReply && f.opponentBestReply.captured && f.materialAfterLine !== null && f.materialAfterLine <= -1) allows.push(`${f.opponent} can reply ${f.opponentBestReply.san}, which costs you about ${Math.abs(f.materialAfterLine)} point${Math.abs(f.materialAfterLine) === 1 ? '' : 's'} of material`);
    if (f.bestMove) {
      let t = `${f.bestMove} was a little stronger`;
      if (f.bestWhy && f.bestWhy.length) t += `: it ${f.bestWhy.join(' and ')}`;
      else t += ', a quieter move that fits the position a little better';
      t += allows.length ? `. By comparison, ${allows.join(' and ')}.` : '. Your move does not allow anything bad; it just does a bit less.';
      g.push(t);
    } else if (allows.length) g.push(`One thing to watch: ${allows.join(' and ')}.`);
    return g.join(' ') + carelessText;
  }
  const s = [];
  // First say what actually happened in the game. Everything after that is what a stronger opponent could do.
  const ar = f.actualReply;
  const intro = [];
  if (ar) {
    if (ar.sameAsExpected) intro.push(`${f.opponent} replied ${ar.san}, the strongest reply, and made the most of it.`);
    else {
      let t = `${f.opponent} actually played ${ar.san}${ar.expectedBestReply ? `, not ${ar.expectedBestReply}` : ''}, so it did not take full advantage.`;
      if (ar.weakerThanExpected && ar.evalAfterReply !== null) t += ` You are at ${fmt(ar.evalAfterReply)} now, better than the ${fmt(ar.evalIfBestReply)} a strong reply would have left you.`;
      intro.push(t);
    }
  }
  if (f.forcedMateAgainstUs) s.push(`This lets ${f.opponent} force checkmate in ${f.forcedMateAgainstUs}.`);
  if (f.forkAgainstUs) {
    s.push(`${f.opponent} can reply ${f.forkAgainstUs.move}. That is a fork: the ${NAME[f.forkAgainstUs.piece]} attacks your ${listNames(f.forkAgainstUs.targets)} at once.`);
  }
  for (const p of (f.walkedIntoPin || []).slice(0, 1)) {
    s.push(`Your ${NAME[p.pinned.piece]} on ${p.pinned.square} is now pinned to your ${NAME[p.behind.piece]} by ${f.opponent}'s ${NAME[p.by.piece]} on ${p.by.square}.${p.absolute ? ' It cannot legally move.' : ' If it moves, you lose the piece behind it.'}`);
  }
  if (f.missedFork) s.push(`You could have played ${f.missedFork.move}, a fork of their ${listNames(f.missedFork.targets)}.`);
  for (const h of f.newlyHanging.slice(0, 2)) {
    s.push(`After ${f.move}, your ${NAME[h.piece]} on ${h.square} can be captured by ${f.opponent}'s ${h.attackedBy[0]}` +
      (h.defended ? ', and that trade loses you material.' : ', and it is not protected.'));
  }
  // A capture reply only costs you something if you do not get the material back (a plain trade is not a loss).
  const net = f.materialAfterLine;
  const losesMaterial = net !== null && net <= -1;
  if (!f.newlyHanging.length && f.opponentBestReply && f.opponentBestReply.captured && losesMaterial) {
    s.push(`${f.opponent} can reply ${f.opponentBestReply.san}, capturing your ${f.opponentBestReply.captured}, and the engine's line leaves you down about ${Math.abs(net)} point${Math.abs(net) === 1 ? '' : 's'} of material.`);
  } else if (losesMaterial && net <= -2) {
    s.push(`The engine's line costs you about ${Math.abs(net)} points of material.`);
  }
  if (f.missed) s.push(`You had ${f.missed} available: ${f.bestMove}.${f.bestSacrifice ? ' ' + f.bestSacrifice : ''}`);
  const hadConcrete = s.length > 0;
  if (!s.length) {
    // Nothing concrete is lost, so say that plainly and show what the engine expects instead.
    const trade = f.opponentBestReply && f.opponentBestReply.captured && !losesMaterial;
    let t = `No piece is lost and nothing is left hanging, but the position got worse for you: your edge went from ${fmt(f.evalBefore)} to ${fmt(f.evalAfter)}.`;
    if (trade) t += ` ${f.opponent}'s best reply ${f.opponentBestReply.san} is only an even trade, but it changes the position in ${f.opponent}'s favour.`;
    if (f.opponentLine && f.opponentLine.length > 1) t += ar && !ar.sameAsExpected ? ` A strong reply would have been: ${f.opponentLine.join(' ')}.` : ` The engine expects: ${f.opponentLine.join(' ')}.`;
    if (f.bestMove) t += ` ${f.bestMove} keeps more of your advantage.`;
    s.push(t);
  } else if (f.bestMove && !f.missed) s.push(`A stronger idea was ${f.bestMove}${f.bestWhy && f.bestWhy.length ? `. It ${f.bestWhy.join(' and ')}` : ''}.`);
  if (f.newlyHanging.length) s.push('Habit to build: before you move a piece, ask what it was protecting and what the opponent can attack afterwards.');
  else if (f.forkAgainstUs) s.push('Habit to build: before you move, check where their knights, bishops and queen can jump to next.');
  else if (!f.forcedMateAgainstUs && !(f.walkedIntoPin && f.walkedIntoPin.length) && !f.missed && !f.missedFork && !losesMaterial && f.opponentBestReply && f.opponentBestReply.captured) s.push('Habit to build: before a trade, ask who it helps. Does it open lines for their pieces or help their king get safe?');
  // What really happened comes first. The facts below it are what a stronger opponent could have done.
  const bridge = hadConcrete && ar && !ar.sameAsExpected ? ['A stronger opponent could have done this instead:'] : [];
  return [...intro, ...bridge, ...s].join(' ');
}

// ---------- layer 2: Claude ----------

export function buildPrompt(f, settings) {
  const audience = {
    learning: 'someone who is still learning how the pieces move',
    beginner: 'a beginner (under ~800 rating)',
    improving: 'an improving player (~800-1200)',
    club: 'a club player (1200+)',
  }[settings.level] || 'a beginner';
  const tone = settings.kid
    ? 'The reader is a child. Use very short sentences, simple everyday words, and a friendly tone. No chess jargon unless you explain it in a few words.'
    : 'Use plain English. Explain any chess term you use.';
  const size = settings.length === 'detailed'
    ? 'Write at most 5 short sentences (about 90 words).'
    : 'Be brief: 2 or 3 short sentences, under 45 words in total.';
  return [
    'You are a friendly chess coach. A student just played a move in a practice game against a bot.',
    `The student is ${audience}. ${tone} ${size}`,
    '',
    'Use ONLY the verified facts below. They come from a chess engine and exact board checks (forks and pins in these facts are verified too). materialAfterLine is the net material change for the student after the expected reply and the recapture: 0 means an even trade, which is NOT a loss, so never describe an even trade as losing material. opponentLine is the expected continuation from the engine. actualReply, when present, is what the bot REALLY played next: begin by saying what actually happened. opponentBestReply and opponentLine are only what a stronger opponent could have played, so describe them as hypothetical (for example: a stronger player would have played...) and never as if they happened. alternatives (when present) lists other good moves from the engine for the student, each with an evalForUser score and verified reasons; when explaining what to play instead, prefer these reasons and say so plainly if a move has no reason listed. bestSacrifice, when present, means the engine move gives up material first and wins it back: say plainly that it is a sacrifice and describe it using that text, and never describe that move as simply winning a pawn or piece. bestWhy lists verified reasons the stronger move is good: use them, and never explain a move only by saying the engine prefers it. Do not invent threats, pieces, squares or lines that are not listed. If the facts do not show a concrete tactic, say the engine simply prefers the other move and say what general idea it follows (activity, safety, center), without claiming specifics.',
    '',
    'Answer as plain text with no markdown symbols and no headings. Cover, in this order and as briefly as you can:',
    '(1) what went wrong or right, naming the pieces and squares; (2) the better move if one is listed; (3) one short habit for next time (skip it if the answer is already long).',
    '',
    'Verified facts (JSON):',
    JSON.stringify(f),
  ].join('\n');
}

let samplePromise = null;
export function getSample() {
  if (!samplePromise) {
    samplePromise = (window.claude && window.claude.use ? window.claude.use('sample') : Promise.resolve(null)).catch(() => null);
  }
  return samplePromise;
}

// Resolves { text } or rejects { code, message, text? } (Claude's error shape).
export async function askClaude(facts, settings, { onText, signal } = {}) {
  const sample = await getSample();
  if (!sample) throw { code: 'unavailable', message: 'Claude is not available here.' };
  return sample(buildPrompt(facts, settings), { onText, signal, modelTier: 'default' });
}
