"""Add "clean" puzzles to data/puzzles.json: positions where one idea is clearly the point.

A puzzle is clean when its Lichess theme tags contain the track's idea and nothing else tactical (so a fork puzzle is
only a fork, not a fork that also needs a deflection), it is popular and well rated by players, and the board is not
crowded. Added puzzles carry "c": 1 and "n" (the number of pieces on the board). build_tracks.py prefers them, and
orders the levels from few pieces to many.
    py -3 tools/add_clean_puzzles.py <lichess_db_puzzle.csv.zst>
"""
import csv, io, json, random, sys
import chess
import zstandard

SRC = sys.argv[1]
OUT = 'data/puzzles.json'
random.seed(23)
data = json.load(open(OUT, encoding='utf-8'))
have = {p['id']: p for p in data['puzzles']}

THEMES = ['hangingPiece', 'defensiveMove', 'fork', 'pin', 'skewer', 'trappedPiece', 'discoveredAttack', 'sacrifice',
          'backRankMate', 'promotion', 'smotheredMate', 'queenEndgame', 'rookEndgame', 'pawnEndgame', 'mateIn1', 'mateIn2', 'mateIn3']
# tags that say nothing about the idea itself
NEUTRAL = {'oneMove', 'short', 'long', 'veryLong', 'crushing', 'advantage', 'equality', 'middlegame', 'endgame', 'opening',
           'master', 'masterVsMaster', 'superGM'}
EXTRA = {  # tags a theme may also carry and still be "one idea"
    'backRankMate': {'mate', 'mateIn1', 'mateIn2', 'mateIn3'},
    'smotheredMate': {'mate', 'mateIn1', 'mateIn2', 'mateIn3'},
    'mateIn1': {'mate', 'backRankMate', 'smotheredMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'doubleBishopMate', 'hookMate', 'dovetailMate', 'killBoxMate'},
    'mateIn2': {'mate', 'backRankMate', 'smotheredMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'doubleBishopMate', 'hookMate', 'dovetailMate', 'killBoxMate'},
    'mateIn3': {'mate', 'backRankMate', 'smotheredMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'doubleBishopMate', 'hookMate', 'dovetailMate', 'killBoxMate'},
    'pawnEndgame': {'quietMove', 'zugzwang', 'promotion', 'advancedPawn'},
    'rookEndgame': {'quietMove', 'promotion', 'advancedPawn'},
    'queenEndgame': {'quietMove', 'promotion', 'advancedPawn'},
    'promotion': {'advancedPawn', 'underPromotion'},
    'sacrifice': {'mate', 'mateIn1', 'mateIn2', 'mateIn3'},
    'defensiveMove': set(),
}
MIDTHEMES = {'hangingPiece', 'defensiveMove', 'fork', 'pin', 'skewer', 'trappedPiece', 'discoveredAttack', 'sacrifice'}
BANDS = [(0, 1000), (1000, 1250), (1250, 1500), (1500, 1800), (1800, 2100), (2100, 3000)]
KEEP = 60

pool = {t: {b: [] for b in BANDS} for t in THEMES}
dctx = zstandard.ZstdDecompressor()
n = 0
with open(SRC, 'rb') as fh:
    rd = csv.reader(io.TextIOWrapper(dctx.stream_reader(fh), encoding='utf-8', newline=''))
    next(rd)
    try:
        for row in rd:
            n += 1
            try:
                pid, fen, moves, rating, dev, pop, plays, ths = row[:8]
                rating, dev, pop, plays = int(rating), int(dev), int(pop), int(plays)
            except Exception:
                continue
            if dev > 80 or pop < 90 or plays < 1500:
                continue
            tags = set(ths.split())
            for t in THEMES:
                if t not in tags:
                    continue
                if tags - NEUTRAL - {t} - EXTRA.get(t, set()):
                    continue
                pieces = sum(1 for ch in fen.split()[0] if ch.isalpha())
                b = next(b for b in BANDS if b[0] <= rating < b[1])
                if t in MIDTHEMES:  # a real middlegame board: not bare, not crowded
                    if not 9 <= pieces <= 22:
                        continue
                    key = 0
                else:
                    key = pieces
                pool[t][b].append((key, random.random(), pid, fen, moves, rating))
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


# Write the candidates for the browser-side check (tools/pick_clean.py finishes the job): the explanation code has to
# recognize the idea in each puzzle before it goes into a track.
cands = []
for t in THEMES:
    for b in BANDS:
        taken = 0
        for _k, _, pid, fen, moves, rating in sorted(pool[t][b]):
            if not legal(fen, moves):
                continue
            cands.append({'id': pid, 'fen': fen, 'moves': moves, 'rating': rating, 'theme': t, 'n': sum(1 for ch in fen.split()[0] if ch.isalpha())})
            taken += 1
            if taken >= KEEP:
                break
json.dump(cands, open('cand.json', 'w'), separators=(',', ':'))
print(len(cands), 'candidates written to cand.json')
