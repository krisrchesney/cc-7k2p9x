"""Pick random middlegame positions (plies 12-70) from the games in a Lichess sample, with the move the human
played and the rating band of the game, for bot tuning. Writes only FENs, moves and band numbers.
Usage: py -3 tools/sample_positions.py <part.pgn.zst> <out.json> [per_band]
"""
import json, random, sys
import chess
sys.path.insert(0, __file__.rsplit('tools', 1)[0] + 'tools')
from lichess_sample import games, parse_moves, band_of, BANDS  # noqa: E402


def main(path, out, per_band=400):
    random.seed(7)
    rows = []
    have = [0] * len(BANDS)
    seen = 0
    for head, movetext in games(path):
        ev = head.get('Event', '')
        if 'Bullet' in ev or 'Correspondence' in ev or head.get('Variant', 'Standard') != 'Standard':
            continue
        try:
            band = band_of(int(head['WhiteElo']), int(head['BlackElo']))
        except (KeyError, ValueError):
            continue
        if band is None or have[band] >= per_band:
            continue
        seen += 1
        # take a share of games so positions come from all over the sample, not just its first minutes
        if random.random() > (0.5 if band == 0 else 0.05 if band == 1 else 0.02):
            continue
        moves, _ = parse_moves(movetext)
        if len(moves) < 40:
            continue
        ply = random.randint(12, min(70, len(moves) - 2))
        board = chess.Board()
        try:
            for m in moves[:ply]:
                board.push_san(m)
            mv = board.parse_san(moves[ply])
        except ValueError:
            continue
        if board.is_game_over():
            continue
        rows.append({'fen': board.fen(), 'move': mv.uci(), 'band': band})
        have[band] += 1
        if all(h >= per_band for h in have):
            break
    json.dump(rows, open(out, 'w'))
    print(len(rows), 'positions from', seen, 'games; per band', have)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 400)
