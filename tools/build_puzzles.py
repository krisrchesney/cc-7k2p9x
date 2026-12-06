"""Build data/puzzles.json from (the start of) the Lichess puzzle database (CC0, https://database.lichess.org/#puzzles).

Input is a possibly truncated lichess_db_puzzle.csv.zst. Output keeps a few hundred puzzles per theme, rated for
players around 800 to 1700, with the moves checked as legal. Run with: py -3 tools/build_puzzles.py <file.csv.zst>
"""
import csv, io, json, random, sys
import chess
import zstandard

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else 'data/puzzles.json'
random.seed(7)

# theme -> (group, nice name, how many to keep)
THEMES = {
    'fork': ('mid', 'Forks', 40), 'pin': ('mid', 'Pins', 40), 'skewer': ('mid', 'Skewers', 25),
    'discoveredAttack': ('mid', 'Discovered attacks', 30), 'hangingPiece': ('mid', 'Free pieces', 40),
    'trappedPiece': ('mid', 'Trapped pieces', 25), 'defensiveMove': ('mid', 'Defend', 60),
    'attraction': ('mid', 'Attraction', 20), 'deflection': ('mid', 'Deflection', 20),
    'quietMove': ('mid', 'Quiet moves', 20), 'sacrifice': ('mid', 'Sacrifices', 25),
    'crushing': ('mid', 'Win it (crushing)', 35), 'advantage': ('mid', 'Keep the advantage', 35), 'equality': ('mid', 'Save the game', 45),
    'backRankMate': ('mate', 'Back-rank mates', 30), 'mateIn1': ('mate', 'Mate in 1', 40), 'mateIn2': ('mate', 'Mate in 2', 40),
    'mateIn3': ('mate', 'Mate in 3', 25), 'smotheredMate': ('mate', 'Smothered mates', 15),
    'pawnEndgame': ('end', 'Pawn endings', 30), 'rookEndgame': ('end', 'Rook endings', 30), 'queenEndgame': ('end', 'Queen endings', 25),
    'bishopEndgame': ('end', 'Bishop endings', 20), 'knightEndgame': ('end', 'Knight endings', 20),
    'promotion': ('end', 'Promotion', 30), 'advancedPawn': ('end', 'Advanced pawns', 20), 'zugzwang': ('end', 'Zugzwang', 15),
}
LO, HI = 800, 1700

rows = {t: [] for t in THEMES}
dctx = zstandard.ZstdDecompressor()
with open(SRC, 'rb') as fh:
    reader = dctx.stream_reader(fh)
    text = io.TextIOWrapper(reader, encoding='utf-8', newline='')
    rd = csv.reader(text)
    next(rd)
    n = 0
    try:
        for row in rd:
            n += 1
            try:
                pid, fen, moves, rating, dev, pop, plays, themes = row[:8]
                rating, dev, pop, plays = int(rating), int(dev), int(pop), int(plays)
            except Exception:
                continue
            if not (LO <= rating <= HI) or dev > 90 or pop < 90 or plays < 500:
                continue
            ts = themes.split()
            for t in ts:
                if t in THEMES:
                    rows[t].append((pid, fen, moves, rating, ts))
    except Exception as e:  # truncated download: keep what was read
        print('stopped at row', n, type(e).__name__)
print('read', n, 'rows')


def check(fen, moves):
    b = chess.Board(fen)
    ms = moves.split()
    if len(ms) < 2 or len(ms) > 12:
        return None
    for u in ms:
        try:
            m = chess.Move.from_uci(u)
        except Exception:
            return None
        if m not in b.legal_moves:
            return None
        b.push(m)
    return True


out = {'themes': {}, 'puzzles': []}
seen = set()
for t, (group, nice, keep) in THEMES.items():
    cand = rows[t]
    random.shuffle(cand)
    chosen = []
    for pid, fen, moves, rating, ts in cand:
        if pid in seen or not check(fen, moves):
            continue
        chosen.append((pid, fen, moves, rating, ts))
        seen.add(pid)
        if len(chosen) >= keep:
            break
    chosen.sort(key=lambda x: x[3])
    out['themes'][t] = {'group': group, 'name': nice, 'count': len(chosen)}
    for pid, fen, moves, rating, ts in chosen:
        out['puzzles'].append({'id': pid, 'fen': fen, 'moves': moves, 'rating': rating, 'theme': t})
    print(t, len(cand), '->', len(chosen))

json.dump(out, open(OUT, 'w', encoding='utf-8'), separators=(',', ':'))
print('wrote', OUT, len(out['puzzles']), 'puzzles')
