"""Where do real players (about 1000 to 1800 on Lichess) struggle? Measured on the games that carry Lichess' own
engine evaluations, from the monthly open database sample (CC0). Writes a small summary, no games.

py -3 tools/mine_struggles.py <part.pgn.zst> <out.json>
"""
import io, json, sys, statistics
from collections import Counter, defaultdict
import chess, chess.pgn
import zstandard

SRC, OUT = sys.argv[1], sys.argv[2]
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}


def material(b, color):
    return sum(VAL[p.piece_type] for p in b.piece_map().values() if p.color == color and p.piece_type in VAL)


def pieces(b):
    return len(b.piece_map())


def phase_of(ply, n):
    return 'opening' if ply <= 20 else ('ending' if n <= 12 else 'middle')


def sig(b):
    """Which pieces are left besides kings and pawns, like 'R v R' or 'Q+R v Q+R'."""
    def side(c):
        s = ''.join(sym for pt, sym in ((chess.QUEEN, 'Q'), (chess.ROOK, 'R'), (chess.BISHOP, 'B'), (chess.KNIGHT, 'N')) for _ in b.pieces(pt, c))
        return s or '-'
    w, bl = side(True), side(False)
    return ' v '.join(sorted([w, bl], reverse=True))


def games(path):
    dctx = zstandard.ZstdDecompressor()
    with open(path, 'rb') as fh:
        text = io.TextIOWrapper(dctx.stream_reader(fh), encoding='utf-8', errors='replace')
        buf, in_moves = [], False
        for line in text:
            if line.startswith('[Event ') and buf and in_moves:
                yield ''.join(buf)
                buf, in_moves = [], False
            buf.append(line)
            if line.strip() and not line.startswith('['):
                in_moves = True
        if buf and in_moves:
            yield ''.join(buf)


stats = {
    'games': 0, 'plies': Counter(), 'blunders': Counter(), 'mistakes': Counter(),
    'kind': defaultdict(Counter), 'throw': Counter(), 'lead3': Counter(), 'lead3_notwin': Counter(),
    'finish_moves': [], 'ending_sigs': Counter(), 'swindle': Counter(), 'down3': Counter(), 'down3_saved': Counter(),
    'first_blunder_move': [], 'game_lengths': [], 'result_by_blunder_phase': defaultdict(Counter),
}

n_read = 0
for txt in games(SRC):
    n_read += 1
    if '[%eval' not in txt:
        continue
    g = chess.pgn.read_game(io.StringIO(txt))
    if g is None:
        continue
    h = g.headers
    try:
        we, be = int(h.get('WhiteElo', 0)), int(h.get('BlackElo', 0))
    except ValueError:
        continue
    if not (1000 <= we <= 1900 and 1000 <= be <= 1900) or h.get('Result') not in ('1-0', '0-1', '1/2-1/2'):
        continue
    nodes = list(g.mainline())
    if len(nodes) < 20 or any(nd.eval() is None for nd in nodes):
        continue
    ev = [nd.eval().white().score(mate_score=1500) for nd in nodes]  # centipawns, White's view, after each ply
    ev = [max(-1500, min(1500, e)) for e in ev]
    b = g.board()
    res = h['Result']
    stats['games'] += 1
    stats['game_lengths'].append(len(nodes) // 2)
    mats = []
    npieces = []
    boards = [b.copy()]
    for nd in nodes:
        b.push(nd.move)
        boards.append(b.copy())
    E = [20] + ev  # eval before ply i (index i-1 -> ply i)
    first_blunder = {True: None, False: None}
    for i, nd in enumerate(nodes, start=1):
        mover_white = (i % 2 == 1)
        sgn = 1 if mover_white else -1
        before, after = sgn * E[i - 1], sgn * E[i]
        bd = boards[i - 1]
        ph = phase_of(i, pieces(bd))
        stats['plies'][ph] += 1
        drop = before - after
        if drop >= 200 and before > -1000:
            stats['blunders'][ph] += 1
            if first_blunder[mover_white] is None:
                first_blunder[mover_white] = i
            # did material go away within the next two plies?
            m0 = material(boards[i - 1], mover_white) - material(boards[i - 1], not mover_white)
            j = min(i + 2, len(boards) - 1)
            m1 = material(boards[j], mover_white) - material(boards[j], not mover_white)
            if m1 - m0 <= -2:
                kind = 'lost material'
            elif before >= 300:
                kind = 'threw away a lead (no material lost)'
            else:
                kind = 'allowed a tactic or attack (no material lost)'
            stats['kind'][ph][kind] += 1
        elif drop >= 100 and before > -1000:
            stats['mistakes'][ph] += 1
    # conversion: reached +3 for a stretch, how did it end?
    for white in (True, False):
        s = 1 if white else -1
        won = (res == '1-0' and white) or (res == '0-1' and not white)
        idx = next((k for k in range(1, len(E) - 1) if s * E[k] >= 300 and s * E[k + 1] >= 300), None)
        if idx is not None:
            ph = phase_of(idx, pieces(boards[idx]))
            stats['lead3'][ph] += 1
            if not won:
                stats['lead3_notwin'][ph] += 1
        idx = next((k for k in range(1, len(E) - 1) if s * E[k] <= -300 and s * E[k + 1] <= -300), None)
        if idx is not None:
            stats['down3'][phase_of(idx, pieces(boards[idx]))] += 1
            if res == '1/2-1/2' or won:
                stats['down3_saved'][phase_of(idx, pieces(boards[idx]))] += 1
    # finishing speed: winner reaches +5 with few pieces; moves to the end (mate games only)
    last = boards[-1]
    if last.is_checkmate():
        winner_white = (res == '1-0')
        s = 1 if winner_white else -1
        k = next((k for k in range(1, len(E)) if s * E[k] >= 500 and pieces(boards[k]) <= 12), None)
        if k is not None:
            stats['finish_moves'].append((len(nodes) - k + 1) // 2)
    # which piece-only endings are common once the game gets there, and who wins them
    for k in range(len(boards) - 1, 0, -1):
        if pieces(boards[k]) > 10:
            continue
        stats['ending_sigs'][sig(boards[k])] += 1
        break
    for white, fb in first_blunder.items():
        if fb is not None:
            stats['first_blunder_move'].append((fb + 1) // 2)
            won = (res == '1-0' and white) or (res == '0-1' and not white)
            stats['result_by_blunder_phase'][phase_of(fb, pieces(boards[fb - 1]))]['win' if won else ('draw' if res == '1/2-1/2' else 'loss')] += 1


def med(v):
    return statistics.median(v) if v else None


out = {
    'games_read': n_read, 'games_used': stats['games'],
    'plies': dict(stats['plies']),
    'blunder_rate_per_100_moves': {k: round(100 * stats['blunders'][k] / max(1, stats['plies'][k]), 2) for k in stats['plies']},
    'mistake_rate_per_100_moves': {k: round(100 * stats['mistakes'][k] / max(1, stats['plies'][k]), 2) for k in stats['plies']},
    'blunders': dict(stats['blunders']),
    'blunder_kinds': {k: dict(v) for k, v in stats['kind'].items()},
    'lead3_reached': dict(stats['lead3']), 'lead3_not_won': dict(stats['lead3_notwin']),
    'lead3_not_won_pct': {k: round(100 * stats['lead3_notwin'][k] / max(1, stats['lead3'][k]), 1) for k in stats['lead3']},
    'down3_reached': dict(stats['down3']), 'down3_saved_or_won': dict(stats['down3_saved']),
    'down3_saved_pct': {k: round(100 * stats['down3_saved'][k] / max(1, stats['down3'][k]), 1) for k in stats['down3']},
    'finish_moves_median': med(stats['finish_moves']), 'finish_moves_mean': round(statistics.mean(stats['finish_moves']), 1) if stats['finish_moves'] else None,
    'finish_moves_p75': sorted(stats['finish_moves'])[int(len(stats['finish_moves']) * .75)] if stats['finish_moves'] else None,
    'finish_games': len(stats['finish_moves']),
    'first_blunder_move_median': med(stats['first_blunder_move']),
    'median_game_length_moves': med(stats['game_lengths']),
    'common_endings': stats['ending_sigs'].most_common(15),
    'result_after_first_blunder_by_phase': {k: dict(v) for k, v in stats['result_by_blunder_phase'].items()},
}
json.dump(out, open(OUT, 'w', encoding='utf-8'), indent=1)
print(json.dumps(out, indent=1))
