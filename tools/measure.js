// Measure how a bot level plays, with the same numbers tools/lichess_sample.py takes from real games:
// average pawns lost per move, how often a move is worse than the best by 0.7 / 1.3 / 2.5 pawns, free captures
// taken, and pieces left hanging. The bot plays itself; every position is scored by Stockfish; moves after ply 10 count.
// Dev tool, run from a page served on localhost. Usage:
//   const { measure } = await import('/tools/measure.js');
//   const stats = await measure(level, { games: 24, parallel: 4 });
import { Engine } from '../engine.js';
import { Chess } from '../vendor/chess.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ENGINE_URL = '/vendor/stockfish-19-lite-single.js';

// Best material gain from a capture by the side to move: victim minus attacker if the victim is defended.
function bestCaptureNet(g) {
  let best = 0;
  const mover = g.turn();
  for (const m of g.moves({ verbose: true })) {
    if (!m.captured) continue;
    const defended = g.attackers(m.to, mover === 'w' ? 'b' : 'w').length > 0;
    const net = VAL[m.captured] - (defended ? VAL[m.piece] : 0);
    if (net > best) best = net;
  }
  return best;
}

const toPawns = (r) => {
  if (r.terminal === 'mate') return r.whiteMated ? -10 : 10;
  if (r.terminal === 'draw') return 0;
  if (r.mate !== null) return r.mate > 0 ? 10 : -10;
  return Math.max(-10, Math.min(10, r.cp / 100));
};

export function emptyStats() {
  return { games: 0, plies: 0, moves: 0, loss_sum: 0, w03: 0, w07: 0, w13: 0, w25: 0, grab_chances: 0, grab_taken: 0, big_chances: 0, big_taken: 0, hang_moves: 0, hang_new: 0 };
}

export function summarize(s) {
  const m = Math.max(s.moves, 1);
  return {
    moves: s.moves, games: s.games,
    avgLoss: +(s.loss_sum / m).toFixed(2),
    worse07: +(100 * s.w07 / m).toFixed(1), worse13: +(100 * s.w13 / m).toFixed(1), worse25: +(100 * s.w25 / m).toFixed(1),
    grabAny: +(100 * s.grab_taken / Math.max(s.grab_chances, 1)).toFixed(1),
    grabBig: +(100 * s.big_taken / Math.max(s.big_chances, 1)).toFixed(1),
    hang: +(100 * s.hang_new / Math.max(s.hang_moves, 1)).toFixed(1),
  };
}

async function oneGame(botEng, anEng, level, maxPlies, depth, stats) {
  const g = new Chess();
  const fens = [g.fen()], ucis = [];
  while (!g.isGameOver() && ucis.length < maxPlies) {
    const uci = await botEng.bot(g.fen(), level);
    if (!uci) break;
    try { g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { break; }
    ucis.push(uci); fens.push(g.fen());
  }
  // A position is scored twice: one ply deeper when it is the position before a move, and at `depth` when it is the
  // position after one. A move's child search already sees one ply further, so this keeps the two sides of the
  // comparison equally deep (as tools/tunedata.js does) instead of adding noise that looks like extra mistakes.
  const evalsBefore = [], evals = [];
  for (const f of fens) {
    const c = new Chess(f);
    if (c.isCheckmate()) { const t = { terminal: 'mate', whiteMated: c.turn() === 'w' }; evals.push(t); evalsBefore.push(t); }
    else if (c.isGameOver()) { const t = { terminal: 'draw' }; evals.push(t); evalsBefore.push(t); }
    else { evals.push(await anEng.analyse(f, depth)); evalsBefore.push(await anEng.analyse(f, depth + 1)); }
  }
  stats.games++; stats.plies += ucis.length;
  for (let i = 10; i < ucis.length; i++) { // plies 11 onward
    const before = new Chess(fens[i]);
    const mover = before.turn();
    const sign = mover === 'w' ? 1 : -1;
    const loss = Math.max(0, sign * toPawns(evalsBefore[i]) - sign * toPawns(evals[i + 1]));
    stats.moves++; stats.loss_sum += loss;
    if (loss > 0.3) stats.w03++; if (loss > 0.7) stats.w07++; if (loss > 1.3) stats.w13++; if (loss > 2.5) stats.w25++;
    const mv = before.move({ from: ucis[i].slice(0, 2), to: ucis[i].slice(2, 4), promotion: ucis[i][4] });
    const chanceBoard = new Chess(fens[i]);
    if (!chanceBoard.isCheck()) {
      const chance = bestCaptureNet(chanceBoard);
      if (chance >= 1) {
        stats.grab_chances++; if (mv.captured) stats.grab_taken++;
        if (chance >= 3) { stats.big_chances++; if (mv.captured) stats.big_taken++; }
      }
    }
    stats.hang_moves++;
    if (!before.isGameOver() && bestCaptureNet(before) >= 3) stats.hang_new++;
  }
}

export async function measure(level, { games = 24, parallel = 4, depth = 10, maxPlies = 90, onProgress } = {}) {
  const stats = emptyStats();
  let started = 0;
  const lane = async () => {
    const botEng = new Engine(ENGINE_URL), anEng = new Engine(ENGINE_URL);
    try {
      while (started < games) {
        started++;
        await oneGame(botEng, anEng, level, maxPlies, depth, stats);
        if (onProgress) onProgress(stats.games, games);
      }
    } finally { botEng.worker.terminate(); anEng.worker.terminate(); }
  };
  await Promise.all(Array.from({ length: parallel }, lane));
  return stats;
}
