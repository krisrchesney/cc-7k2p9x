"""Build the king-and-pawn lessons for the Finish tab (data/finish.json, "pawn" items).

Random king-and-pawn-against-king positions are checked against the Lichess endgame tablebase (exact). A position becomes a
lesson only when the tablebase shows one clear idea:
  opposition  White wins, and the one winning move takes the opposition (kings facing, one square between, Black to move)
  hold        Black draws, and the one drawing move takes the opposition
  square      the pawn push is the only winning move, and the black king is too far to catch the pawn (counted)
  kingfirst   a king move wins, and pushing the pawn only draws
The accepted moves are exactly the tablebase's winning (or drawing) moves, so no correct move is marked wrong.
    py -3 tools/build_pawn_lessons.py            (needs the internet: tablebase.lichess.ovh, one request at a time)
"""
import json, os, random, time, urllib.request, urllib.parse
import chess

random.seed(int(os.environ.get('SEED', '7')))
CACHE = 'D:/chess-data/tb_cache.json'
cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
BUDGET = int(os.environ.get('BUDGET', '600'))


def tb(fen):
    if fen in cache:
        return cache[fen]
    url = 'https://tablebase.lichess.ovh/standard?fen=' + urllib.parse.quote(fen)
    for _ in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'chess-coach-lesson-build'}), timeout=30) as r:
                d = json.load(r)
            cache[fen] = d
            time.sleep(0.2)
            return d
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(61)
            else:
                cache[fen] = None
                return None
        except Exception:
            time.sleep(3)
    return None


F, R = chess.square_file, chess.square_rank


def cheb(a, b):
    return max(abs(F(a) - F(b)), abs(R(a) - R(b)))


def opposition_after(b, move):
    """After the move: kings on the same file or rank, exactly one square between, and the other side to move."""
    t = b.copy(); t.push(move)
    wk, bk = t.king(chess.WHITE), t.king(chess.BLACK)
    return (F(wk) == F(bk) and abs(R(wk) - R(bk)) == 2) or (R(wk) == R(bk) and abs(F(wk) - F(bk)) == 2)


items = {'opposition': [], 'hold': [], 'square': [], 'kingfirst': []}
q = 0
while q < BUDGET and any(len(v) < 8 for v in items.values()):
    pf, pr = random.randint(1, 6), random.randint(2, 5)          # b..g file, ranks 3..6 (0-based 2..5)
    pawn = chess.square(pf, pr)
    mode = random.random()
    def near(sq, r):
        c = [t for t in chess.SQUARES if cheb(t, sq) <= r and t != pawn]
        return random.choice(c)
    if mode < 0.5:      # kings close to the pawn: where the opposition matters
        front = chess.square(pf, min(7, pr + random.randint(1, 3)))
        bk = near(front, 1)
        wk = near(chess.square(pf, max(0, pr - random.randint(0, 1))), 1)
    elif mode < 0.8:    # white king far from the pawn: the rule of the square
        bk = near(chess.square(random.randint(0, 7), random.randint(max(pr, 3), 7)), 1)
        wk = near(chess.square(random.randint(0, 7), random.randint(0, 2)), 1)
    else:
        bk, wk = random.sample(list(chess.SQUARES), 2)
    if len({pawn, wk, bk}) < 3 or cheb(wk, bk) < 2 or R(pawn) in (0, 7):
        continue
    turn = random.choice([chess.WHITE, chess.BLACK])
    b = chess.Board(None)
    b.set_piece_at(pawn, chess.Piece(chess.PAWN, chess.WHITE))
    b.set_piece_at(wk, chess.Piece(chess.KING, chess.WHITE))
    b.set_piece_at(bk, chess.Piece(chess.KING, chess.BLACK))
    b.turn = turn
    if not b.is_valid() or b.is_game_over():
        continue
    # keep the interesting region: the black king near the pawn's path, the white king not far behind
    if cheb(bk, chess.square(pf, 7)) > 5 or cheb(wk, pawn) > 5:
        continue
    fen = b.fen()
    d = tb(fen)
    q += 1
    if not d or not d.get('moves'):
        continue
    mv = d['moves']
    if turn == chess.WHITE and d['category'] == 'win':
        win = [m for m in mv if m['category'] == 'loss']
        draw = [m for m in mv if m['category'] == 'draw']
        pushes = [m for m in win if b.piece_at(chess.Move.from_uci(m['uci']).from_square).piece_type == chess.PAWN]
        kings = [m for m in win if b.piece_at(chess.Move.from_uci(m['uci']).from_square).piece_type == chess.KING]
        if len(win) == 1 and kings and opposition_after(b, chess.Move.from_uci(win[0]['uci'])) and draw:
            items['opposition'].append((fen, win, draw))
        elif pushes and cheb(wk, pawn) >= 4:
            k = cheb(bk, chess.square(pf, 7)); dist = 7 - pr  # moves the pawn needs to queen
            if k > dist + 1:
                items['square'].append((fen, win, draw, dist, k))
        elif kings and not pushes and draw and len(win) <= 2:
            if any(m['uci'] == chess.Move(pawn, pawn + 8).uci() for m in draw):  # the push only draws
                items['kingfirst'].append((fen, win, draw))
    elif turn == chess.BLACK and d['category'] == 'draw':
        hold = [m for m in mv if m['category'] == 'draw']
        lose = [m for m in mv if m['category'] == 'win']
        if len(hold) == 1 and lose and opposition_after(b, chess.Move.from_uci(hold[0]['uci'])):
            items['hold'].append((fen, hold, lose))
json.dump(cache, open(CACHE, 'w'))
print('queries', q, {k: len(v) for k, v in items.items()})
json.dump({k: v for k, v in items.items()}, open('D:/chess-data/pawn_items.json', 'w'))
