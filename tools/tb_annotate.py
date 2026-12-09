"""Check endgame puzzles against the Lichess endgame tablebase (exact results for positions with 7 pieces or fewer).

For each endgame puzzle, the position after the opponent's first move is looked up. The tablebase says whether the side
to move wins, draws or loses and which moves keep that result. A puzzle is kept only if the puzzle's own first move is
tablebase-optimal; the counts are stored (as "tb") so the app can say, for example, "the only winning move".
Results are cached in a file so a rerun costs no requests. Positions only (no personal data) are sent, one request at a time.
    py -3 tools/tb_annotate.py <candidates.json> <out.json>
"""
import json, sys, time, os, urllib.request, urllib.parse
import chess

SRC, OUT = sys.argv[1], sys.argv[2]
CACHE = 'D:/chess-data/tb_cache.json'
cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
cands = json.load(open(SRC))
ENDS = {'pawnEndgame', 'rookEndgame', 'queenEndgame'}


def lookup(fen):
    if fen in cache:
        return cache[fen]
    url = 'https://tablebase.lichess.ovh/standard?fen=' + urllib.parse.quote(fen)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'chess-coach-puzzle-check'}), timeout=30) as r:
                d = json.load(r)
            cache[fen] = d
            time.sleep(0.25)
            return d
        except urllib.error.HTTPError as e:
            if e.code == 429:
                print('rate limited, waiting a minute')
                time.sleep(61)
            elif e.code in (404, 400):
                cache[fen] = None
                return None
            else:
                time.sleep(3)
        except Exception:
            time.sleep(3)
    return None


out = {}
n = 0
BANDS = [1000, 1250, 1500, 1800, 2100]
PER = int(os.environ.get('TB_PER_BAND', '22'))  # lookups are slow (one at a time), so only the first few candidates per rating band
taken = {}
for p in cands:
    if p['theme'] not in ENDS:
        continue
    band = (p['theme'], sum(1 for b in BANDS if p['rating'] >= b))
    if taken.get(band, 0) >= PER:
        continue
    taken[band] = taken.get(band, 0) + 1
    ms = p['moves'].split()
    b = chess.Board(p['fen'])
    b.push_uci(ms[0])
    if len(b.piece_map()) > 7:
        continue
    d = lookup(b.fen())
    n += 1
    if n % 50 == 0:
        print(n, 'looked up'); json.dump(cache, open(CACHE, 'w'))
    if not d or not d.get('moves'):
        continue
    cat = d['category']  # for the side to move
    # a move's category is for the opponent after it: "loss" means the move wins
    want = {'win': ('loss', 'blessed-loss'), 'cursed-win': ('loss', 'blessed-loss', 'cursed-win'), 'draw': ('draw',), 'loss': None}.get(cat)
    mv = {m['uci']: m for m in d['moves']}
    mine = mv.get(ms[1])
    if mine is None:
        continue
    best_cats = []
    if cat in ('win', 'cursed-win'):
        best_cats = ['loss']          # a clean win
    elif cat == 'draw':
        best_cats = ['draw']
    else:
        continue
    good = [m for m in d['moves'] if m['category'] in best_cats]
    ok = mine['category'] in best_cats
    out[p['id']] = {'c': 'win' if cat in ('win', 'cursed-win') else 'draw', 'ok': ok, 'good': len(good), 'total': len(d['moves']),
                    'dtm': abs(mine['dtm']) if mine.get('dtm') is not None else None, 'dtz': abs(mine['dtz']) if mine.get('dtz') is not None else None}
json.dump(cache, open(CACHE, 'w'))
json.dump(out, open(OUT, 'w'))
print(len(out), 'annotated;', sum(1 for v in out.values() if v['ok']), 'tablebase-optimal;', sum(1 for v in out.values() if v['ok'] and v['good'] == 1), 'with a single best move')
