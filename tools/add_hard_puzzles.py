"""Add harder puzzles (rated up to about 2400) to data/puzzles.json, keeping every puzzle already in it.

Reads the same truncated Lichess puzzle file as build_puzzles.py. For each theme it adds a few puzzles per rating band
above 1700 and fills gaps lower down, so the tracks can climb from easy to really hard.
    py -3 tools/add_hard_puzzles.py <lichess_db_puzzle.csv.zst>
"""
import csv, io, json, random, sys
import chess
import zstandard

SRC = sys.argv[1]
OUT = 'data/puzzles.json'
random.seed(11)
data = json.load(open(OUT, encoding='utf-8'))
have = {p['id'] for p in data['puzzles']}
themes = set(data['themes'])
BANDS = [(1000, 1200), (1200, 1400), (1400, 1600), (1600, 1750), (1750, 1900), (1900, 2050), (2050, 2200), (2200, 2450)]
PER_BAND = 5

rows = {t: {b: [] for b in BANDS} for t in themes}
dctx = zstandard.ZstdDecompressor()
n = 0
with open(SRC, 'rb') as fh:
    text = io.TextIOWrapper(dctx.stream_reader(fh), encoding='utf-8', newline='')
    rd = csv.reader(text)
    next(rd)
    try:
        for row in rd:
            n += 1
            try:
                pid, fen, moves, rating, dev, pop, plays, ths = row[:8]
                rating, dev, pop, plays = int(rating), int(dev), int(pop), int(plays)
            except Exception:
                continue
            if dev > 90 or pop < 85 or plays < 400 or pid in have:
                continue
            band = next((b for b in BANDS if b[0] <= rating < b[1]), None)
            if not band:
                continue
            for t in ths.split():
                if t in themes:
                    rows[t][band].append((pid, fen, moves, rating))
    except Exception as e:
        print('stopped at row', n, type(e).__name__)
print('read', n, 'rows')


def legal(fen, moves):
    b = chess.Board(fen)
    ms = moves.split()
    if len(ms) < 2 or len(ms) > 12:
        return False
    for u in ms:
        try:
            m = chess.Move.from_uci(u)
        except Exception:
            return False
        if m not in b.legal_moves:
            return False
        b.push(m)
    return True


added = 0
for t in sorted(themes):
    cnt = 0
    for band in BANDS:
        c = rows[t][band]
        random.shuffle(c)
        taken = 0
        for pid, fen, moves, rating in c:
            if pid in have or not legal(fen, moves):
                continue
            data['puzzles'].append({'id': pid, 'fen': fen, 'moves': moves, 'rating': rating, 'theme': t})
            have.add(pid)
            taken += 1; cnt += 1; added += 1
            if taken >= PER_BAND:
                break
    data['themes'][t]['count'] += cnt
    print(t, '+', cnt)
data['puzzles'].sort(key=lambda p: (p['theme'], p['rating']))
json.dump(data, open(OUT, 'w', encoding='utf-8'), separators=(',', ':'))
print('added', added, 'puzzles;', len(data['puzzles']), 'in total')
