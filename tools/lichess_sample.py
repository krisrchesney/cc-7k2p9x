"""Read a (partial) Lichess monthly PGN file and write AGGREGATE numbers only.

Dev tool, not shipped. Needs: pip install zstandard chess
Usage: py -3 tools/lichess_sample.py <part.pgn.zst> <out.json>

For each rating band (average of the two players' Lichess ratings):
  - opening tables: how often each move was played in each position in the first 10 plies
  - move quality from Lichess's own engine scores (only games that carry them): average loss, how often a move
    is worse than the best by 0.3 / 0.7 / 1.3 / 2.5 pawns, free captures taken, pieces left hanging
No usernames or game ids are kept.
"""
import io, json, re, sys, collections
import zstandard, chess

BANDS = [(0, 800), (800, 1000), (1000, 1200), (1200, 1400), (1400, 1600), (1600, 1800), (1800, 2000), (2000, 9999)]
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}
OPEN_PLIES = 10
TOKEN = re.compile(r'\{([^}]*)\}|([^\s{}]+)')
EVAL = re.compile(r'\[%eval ([^\]]+)\]')
SKIP = re.compile(r'^(\d+\.+|1-0|0-1|1/2-1/2|\*)$')


def band_of(w, b):
    if abs(w - b) > 200:
        return None
    avg = (w + b) / 2
    for i, (lo, hi) in enumerate(BANDS):
        if lo <= avg < hi:
            return i
    return None


def games(path):
    dctx = zstandard.ZstdDecompressor()
    with open(path, 'rb') as f:
        reader = dctx.stream_reader(f, read_across_frames=True)
        text = io.TextIOWrapper(reader, encoding='utf-8', errors='replace')
        head = {}
        try:
            for line in text:
                if line.startswith('['):
                    m = re.match(r'\[(\w+) "(.*)"\]', line)
                    if m:
                        head[m.group(1)] = m.group(2)
                elif line.strip():
                    yield head, line
                    head = {}
        except zstandard.ZstdError:
            return  # the file was cut off in the middle of a block: stop here


def parse_moves(movetext):
    moves, evals = [], []
    for m in TOKEN.finditer(movetext):
        if m.group(1) is not None:
            if moves and len(evals) < len(moves):
                e = EVAL.search(m.group(1))
                evals.append(e.group(1) if e else None)
            continue
        tok = m.group(2)
        if SKIP.match(tok):
            continue
        # a move; first fill a missing eval for the previous move
        while len(evals) < len(moves):
            evals.append(None)
        moves.append(tok.rstrip('?!'))
    while len(evals) < len(moves):
        evals.append(None)
    return moves, evals


def to_pawns(s):
    if s is None:
        return None
    if s.startswith('#'):
        return 10.0 if not s.startswith('#-') else -10.0
    return max(-10.0, min(10.0, float(s)))


def best_capture_net(board, mover):
    """Best material gain from a capture by `mover` (victim minus attacker if the victim is defended)."""
    best = 0
    for mv in board.legal_moves:
        if board.turn != mover:
            break
        if not board.is_capture(mv):
            continue
        if board.is_en_passant(mv):
            victim = 1
        else:
            vp = board.piece_at(mv.to_square)
            victim = VAL.get(vp.piece_type, 0)  # capturing a king never happens
        attacker = VAL.get(board.piece_type_at(mv.from_square), 0)
        defended = board.is_attacked_by(not mover, mv.to_square)
        net = victim - (attacker if defended else 0)
        if net > best:
            best = net
    return best


def new_stats():
    return {
        'games': 0, 'eval_games': 0, 'moves': 0,
        'loss_sum': 0.0, 'worse_0.3': 0, 'worse_0.7': 0, 'worse_1.3': 0, 'worse_2.5': 0,
        'bal_moves': 0, 'bal_loss_sum': 0.0, 'bal_worse_0.7': 0, 'bal_worse_1.3': 0, 'bal_worse_2.5': 0,
        'grab_chances': 0, 'grab_taken': 0, 'big_grab_chances': 0, 'big_grab_taken': 0,
        'hang_moves': 0, 'hang_new': 0,
    }


def main(path, out):
    stats = [new_stats() for _ in BANDS]
    openings = [collections.defaultdict(collections.Counter) for _ in BANDS]
    n = 0
    for head, movetext in games(path):
        n += 1
        if n % 20000 == 0:
            print(n, 'games read', flush=True)
        ev = head.get('Event', '')
        if 'Bullet' in ev or 'Correspondence' in ev or head.get('Variant', 'Standard') != 'Standard':
            continue
        try:
            w, b = int(head['WhiteElo']), int(head['BlackElo'])
        except (KeyError, ValueError):
            continue
        band = band_of(w, b)
        if band is None:
            continue
        st = stats[band]
        st['games'] += 1
        has_eval = '[%eval' in movetext
        moves, evals = parse_moves(movetext)
        if len(moves) < 12:
            continue
        board = chess.Board()
        # --- opening table (first OPEN_PLIES plies) ---
        ok = True
        full = has_eval and all(e is not None for e in evals[:-1])
        track_moves = len(moves) if full else min(len(moves), OPEN_PLIES)
        prev_eval = None
        for i in range(track_moves):
            try:
                mv = board.parse_san(moves[i])
            except ValueError:
                ok = False
                break
            mover = board.turn
            if i < OPEN_PLIES:
                key = ' '.join(board.epd().split(' ')[:3])  # placement, turn, castling
                openings[band][key][mv.uci()] += 1
            cur_eval = to_pawns(evals[i]) if full else None
            if full and i >= 10 and prev_eval is not None and cur_eval is not None:
                sign = 1 if mover == chess.WHITE else -1
                before, after = sign * prev_eval, sign * cur_eval
                loss = max(0.0, before - after)
                st['moves'] += 1
                st['loss_sum'] += loss
                for t in ('0.3', '0.7', '1.3', '2.5'):
                    if loss > float(t):
                        st['worse_' + t] += 1
                if abs(before) <= 1.5:
                    st['bal_moves'] += 1
                    st['bal_loss_sum'] += loss
                    for t in ('0.7', '1.3', '2.5'):
                        if loss > float(t):
                            st['bal_worse_' + t] += 1
                # free captures: was one on offer, and did the player take one?
                if not board.is_check():
                    chance = best_capture_net(board, mover)
                    if chance >= 1:
                        st['grab_chances'] += 1
                        took = board.is_capture(mv)
                        if took:
                            st['grab_taken'] += 1
                        if chance >= 3:
                            st['big_grab_chances'] += 1
                            if took:
                                st['big_grab_taken'] += 1
                # hanging pieces after the move
                board.push(mv)
                st['hang_moves'] += 1
                if not board.is_game_over() and best_capture_net(board, board.turn) >= 3:
                    st['hang_new'] += 1
                prev_eval = cur_eval
                continue
            board.push(mv)
            prev_eval = cur_eval
        if ok and full:
            st['eval_games'] += 1
    result = {'games_read': n, 'bands': [], 'note': 'aggregate counts only'}
    for i, (lo, hi) in enumerate(BANDS):
        table = {}
        for key, c in openings[i].items():
            tot = sum(c.values())
            if tot >= 30:
                table[key] = {'n': tot, 'moves': dict(c.most_common(6))}
        result['bands'].append({'lo': lo, 'hi': hi, 'stats': stats[i], 'opening_positions': len(table), 'openings': table})
    with open(out, 'w', encoding='utf8') as f:
        json.dump(result, f)
    print('done', n, 'games', flush=True)
    for i, (lo, hi) in enumerate(BANDS):
        s = stats[i]
        print(f"{lo}-{hi}: games {s['games']}, with scores {s['eval_games']}, moves measured {s['moves']}", flush=True)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
