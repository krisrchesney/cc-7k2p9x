// Stockfish (WASM, single-threaded lite build) in a Web Worker, wrapped in a small promise API.
// All scores are returned from WHITE's point of view.

import { Chess } from './vendor/chess.js';

export class Engine {
  constructor(url = 'vendor/stockfish-19-lite-single.js') {
    this.worker = new Worker(url);
    this.listeners = new Set();
    this.queue = Promise.resolve();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : String(e.data);
      for (const fn of [...this.listeners]) fn(line);
    };
    this.worker.onerror = (e) => { this.error = e.message || 'engine worker error'; };
    this.ready = this._init();
  }

  _send(cmd) { this.worker.postMessage(cmd); }

  _waitFor(test, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(fn);
        reject(new Error('engine timeout'));
      }, timeoutMs);
      const fn = (line) => {
        if (test(line)) {
          clearTimeout(timer);
          this.listeners.delete(fn);
          resolve(line);
        }
      };
      this.listeners.add(fn);
    });
  }

  async _init() {
    this._send('uci');
    await this._waitFor((l) => l === 'uciok');
    this._send('setoption name Threads value 1');
    this._send('setoption name Hash value 32');
    this._send('isready');
    await this._waitFor((l) => l === 'readyok');
    return true;
  }

  // Analyse a FEN to a fixed depth. Returns { cp, mate, best, pv, depth } (white's view).
  // cp is centipawns, mate is moves-to-mate (positive: white mates), one of them is null.
  analyse(fen, depth = 12) {
    const job = this.queue.then(() => this._analyse(fen, depth));
    this.queue = job.catch(() => {});
    return job;
  }

  async _analyse(fen, depth) {
    await this.ready;
    const whiteToMove = fen.split(' ')[1] === 'w';
    let last = { cp: 0, mate: null, pv: [], depth: 0 };
    const onInfo = (line) => {
      if (!line.startsWith('info') || !line.includes(' pv ') || line.includes('lowerbound') || line.includes('upperbound')) return;
      const d = /\bdepth (\d+)/.exec(line);
      const cp = /\bscore cp (-?\d+)/.exec(line);
      const mate = /\bscore mate (-?\d+)/.exec(line);
      const pv = /\bpv (.+)$/.exec(line);
      if (!pv || (!cp && !mate)) return;
      const sign = whiteToMove ? 1 : -1;
      last = {
        cp: cp ? sign * parseInt(cp[1], 10) : null,
        mate: mate ? sign * parseInt(mate[1], 10) : null,
        pv: pv[1].trim().split(/\s+/),
        depth: d ? parseInt(d[1], 10) : last.depth,
      };
    };
    this.listeners.add(onInfo);
    this._send('ucinewgame');
    this._send('position fen ' + fen);
    this._send('go depth ' + depth);
    try {
      const done = await this._waitFor((l) => l.startsWith('bestmove'), 60000);
      const best = done.split(/\s+/)[1];
      return { ...last, best: best === '(none)' ? null : best };
    } finally {
      this.listeners.delete(onInfo);
    }
  }

  // The engine's top `n` moves for a position, best first. Scores are white's view like analyse().
  analyseMulti(fen, depth = 11, n = 3) {
    const job = this.queue.then(() => this._analyseMulti(fen, depth, n));
    this.queue = job.catch(() => {});
    return job;
  }

  async _analyseMulti(fen, depth, n) {
    await this.ready;
    const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
    const lines = {};
    const onInfo = (line) => {
      if (!line.startsWith('info') || !line.includes(' pv ') || line.includes('lowerbound') || line.includes('upperbound')) return;
      const mp = /\bmultipv (\d+)/.exec(line);
      const k = mp ? parseInt(mp[1], 10) : 1;
      const cp = /\bscore cp (-?\d+)/.exec(line), mate = /\bscore mate (-?\d+)/.exec(line);
      const pv = /\bpv (.+)$/.exec(line), d = /\bdepth (\d+)/.exec(line);
      if (!pv || (!cp && !mate)) return;
      lines[k] = { rank: k, cp: cp ? sign * parseInt(cp[1], 10) : null, mate: mate ? sign * parseInt(mate[1], 10) : null, pv: pv[1].trim().split(/\s+/), depth: d ? parseInt(d[1], 10) : 0 };
    };
    this.listeners.add(onInfo);
    this._send('setoption name MultiPV value ' + n);
    this._send('ucinewgame');
    this._send('position fen ' + fen);
    this._send('go depth ' + depth);
    try {
      await this._waitFor((l) => l.startsWith('bestmove'), 90000);
    } finally {
      this.listeners.delete(onInfo);
      this._send('setoption name MultiPV value 1');
    }
    return Object.values(lines).sort((a, b) => a.rank - b.rank).map((l) => ({ ...l, best: l.pv[0] }));
  }

  // Ask this engine for a move at a limited strength (use a dedicated Engine instance for bot play).
  // level = { elo } for UCI_Elo limiting (1320+), or { skill, depth } for the weaker levels, or {} for full strength.
  bot(fen, level) {
    const job = this.queue.then(() => this._bot(fen, level));
    this.queue = job.catch(() => {});
    return job;
  }

  // A human-like weak bot: look at the engine's top moves and pick one with a taste for the best, so it makes
  // believable slips (a slightly worse move, a missed capture) but never a wild one like dropping the queen for
  // nothing. `human` = { depth, n, T, maxLoss }: T is how loosely it chooses (centipawns), maxLoss the worst it may play.
  async _humanMove(fen, h) {
    const lines = await this._analyseMulti(fen, h.depth, h.n || 8);
    if (!lines.length) return null;
    const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
    const score = (l) => (l.mate !== null ? (sign * l.mate > 0 ? 10000 - Math.abs(l.mate) : -10000 + Math.abs(l.mate)) : sign * l.cp);
    const scored = lines.map((l) => ({ move: l.best, s: score(l) })).sort((a, b) => b.s - a.s);
    const top = scored[0].s;
    let pool = scored.filter((c) => c.s >= top - h.maxLoss && (c.s > -5000 || top <= -5000));
    if (!pool.length) pool = [scored[0]];
    const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    // A human usually checks "can they just take something of mine?" before moving. So most of the time (`care`),
    // drop candidate moves that lose material at once: the moved piece or another of its pieces can be captured for
    // more than the move wins. The rest of the time it overlooks, which is where the believable blunders come from.
    // Moves are scored by material only: points won by the move, minus the best capture the opponent has next
    // (counting one recapture).
    if (h.care && Math.random() < h.care) {
      const swing = (uci) => {
        try {
          const g = new Chess(fen);
          const mover = g.turn();
          const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
          let worst = 0;
          for (const r of g.moves({ verbose: true })) {
            if (!r.captured) continue;
            g.move(r);
            const recapture = g.attackers(r.to, mover).length > 0;
            g.undo();
            const gain = VAL[r.captured] - (recapture ? VAL[r.piece] : 0);
            if (gain > worst) worst = gain;
          }
          return (m.captured ? VAL[m.captured] : 0) - worst;
        } catch { return 0; }
      };
      // Keep the moves that lose no more than the least bad one (and never more than a point), so when everything
      // loses something (a piece is already attacked) it still will not throw a queen away.
      const sw = pool.map((c) => ({ c, s: swing(c.move) }));
      const floor = Math.min(-1, Math.max(...sw.map((x) => x.s)));
      pool = sw.filter((x) => x.s >= floor).map((x) => x.c);
    }
    // Almost always take an obvious capture that costs nothing: a piece (or pawn) it can win for free, or win more
    // than it risks, as long as the engine does not see a trap. `grab` is how often it does (0 = never).
    if (h.grab) {
      const grabs = [];
      for (const c of pool) {
        if (c.s < top - (h.grabTol === undefined ? 150 : h.grabTol)) continue; // the engine thinks it is a mistake
        try {
          const g = new Chess(fen);
          const m = g.move({ from: c.move.slice(0, 2), to: c.move.slice(2, 4), promotion: c.move[4] });
          if (!m.captured) continue;
          const defended = g.attackers(m.to, g.turn()).length > 0; // after the move, `g.turn()` is the opponent
          const net = VAL[m.captured] - (defended ? VAL[m.piece] : 0);
          if (net >= 1) grabs.push({ c, net });
        } catch { /* skip this candidate */ }
      }
      if (grabs.length && Math.random() < h.grab) {
        grabs.sort((a, b) => b.net - a.net || b.c.s - a.c.s);
        return grabs[0].c.move;
      }
    }
    const w = pool.map((c) => Math.exp((c.s - top) / h.T));
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i].move; }
    return pool[0].move;
  }

  async _bot(fen, level) {
    await this.ready;
    if (level.human) {
      const mv = await this._humanMove(fen, level.human);
      if (mv) return mv;
    }
    // Weak bots also play a random legal move some of the time, the way a beginner overlooks things.
    if (level.blunder && Math.random() < level.blunder) {
      const ms = new Chess(fen).moves({ verbose: true });
      if (ms.length) { const m = ms[Math.floor(Math.random() * ms.length)]; return m.from + m.to + (m.promotion || ''); }
    }
    if (level.elo) {
      this._send('setoption name Skill Level value 20');
      this._send('setoption name UCI_LimitStrength value true');
      this._send('setoption name UCI_Elo value ' + level.elo);
    } else if (level.skill !== undefined) {
      this._send('setoption name UCI_LimitStrength value false');
      this._send('setoption name Skill Level value ' + level.skill);
    } else {
      this._send('setoption name UCI_LimitStrength value false');
      this._send('setoption name Skill Level value 20');
    }
    this._send('ucinewgame');
    this._send('position fen ' + fen);
    this._send(level.depth ? 'go depth ' + level.depth : 'go movetime ' + (level.movetime || 500));
    const done = await this._waitFor((l) => l.startsWith('bestmove'), 30000);
    const mv = done.split(/\s+/)[1];
    return mv === '(none)' ? null : mv;
  }

  stop() { this._send('stop'); }
}

// Turn a white-view score into a number of pawns for display / bar, clamped.
export function scoreToPawns(s) {
  if (s.mate !== null) return s.mate > 0 ? 99 : -99;
  return s.cp / 100;
}

export function formatScore(s) {
  if (s.mate !== null) return (s.mate > 0 ? '+' : '-') + 'M' + Math.abs(s.mate);
  const p = s.cp / 100;
  return (p > 0 ? '+' : '') + p.toFixed(2);
}
