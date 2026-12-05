"""Turn the aggregate output of lichess_sample.py into small opening tables the app can load.

Usage: py -3 tools/build_openings.py <sample.json> <out_dir>
Writes <out_dir>/b0.json ... one file per rating band: {"lo":..,"hi":..,"pos":{key:[n,{uci:count}]}}.
Only counts, never names or game ids. Key = board placement, side to move, castling rights.
"""
import json, os, sys

MIN_POSITION = 30   # a position must have been seen this often in the band
MIN_MOVE = 2        # ignore moves played fewer times than this
KEEP = 6            # at most this many moves per position


def main(src, out_dir):
    data = json.load(open(src, encoding='utf8'))
    os.makedirs(out_dir, exist_ok=True)
    for i, band in enumerate(data['bands']):
        pos = {}
        for key, v in band['openings'].items():
            if v['n'] < MIN_POSITION:
                continue
            moves = {m: c for m, c in v['moves'].items() if c >= MIN_MOVE}
            if not moves:
                continue
            top = dict(sorted(moves.items(), key=lambda kv: -kv[1])[:KEEP])
            pos[key] = [sum(top.values()), top]
        path = os.path.join(out_dir, f'b{i}.json')
        with open(path, 'w', encoding='utf8') as f:
            json.dump({'lo': band['lo'], 'hi': band['hi'], 'pos': pos}, f, separators=(',', ':'))
        print(i, band['lo'], band['hi'], len(pos), 'positions', os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
