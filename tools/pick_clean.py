"""Second half of add_clean_puzzles.py: keep the candidates whose idea the explanation code recognizes.

cand.json (from add_clean_puzzles.py) is run through pexplain.js in a browser, which labels each puzzle with the idea it
found (kinds.json: id -> kind). A fork puzzle is only kept if the code finds a fork in it, a pin puzzle a pin, and so on,
so the explanation shown after solving is always specific. Run from the repo root:
    py -3 tools/pick_clean.py
"""
import json, os, subprocess, sys

data = json.load(open('data/puzzles.json', encoding='utf-8'))
cands = json.load(open('cand.json'))
kinds = json.load(open('kinds.json'))
TB = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else {}  # tools/tb_annotate.py output: endgame tablebase checks
ALL = None
ACCEPT = {
    'hangingPiece': {'free'}, 'defensiveMove': {'threat'}, 'fork': {'fork'}, 'pin': {'pin'}, 'skewer': {'skewer'},
    'trappedPiece': {'trap'}, 'discoveredAttack': {'disc'}, 'sacrifice': {'sac'}, 'backRankMate': {'finalmate', 'mate2'},
    'smotheredMate': {'finalmate'}, 'promotion': {'promo', 'promoline'}, 'mateIn1': {'finalmate'}, 'mateIn2': {'mate2'},
    'mateIn3': {'mate2'},
    # endings: only where the explanation can say something specific (not a bare "quiet move" or a plain queen trade)
    # (the three endings are checked against the endgame tablebase instead: see below)
    'queenEndgame': ALL, 'rookEndgame': ALL, 'pawnEndgame': ALL,
}
TB_THEMES = {'queenEndgame', 'rookEndgame', 'pawnEndgame'}
BANDS = [(0, 1000), (1000, 1250), (1250, 1500), (1500, 1800), (1800, 2100), (2100, 3000)]
KEEP = 14

orig = set(p['id'] for p in json.loads(subprocess.check_output(['git', 'show', 'HEAD:data/puzzles.json']).decode('utf-8'))['puzzles'])
for p in data['puzzles']:
    p.pop('c', None)
chosen, counts = {}, {}
for t, ok in ACCEPT.items():
    for b in BANDS:
        taken = 0
        pool = [c for c in cands if c['theme'] == t]
        if t in TB_THEMES:  # clearest first: the fewer moves keep the result, the clearer the lesson
            pool.sort(key=lambda c: (TB.get(c['id']) or {}).get('good', 99))
        for c in pool:
            if c['theme'] != t or not (b[0] <= c['rating'] < b[1]):
                continue
            if ok is not None and kinds.get(c['id']) not in ok:
                continue
            if t in TB_THEMES and not (TB.get(c['id']) or {}).get('ok'):
                continue  # only endings whose solution the tablebase confirms
            chosen[c['id']] = c
            taken += 1
            if taken >= KEEP:
                break
        counts[(t, b)] = taken
by = {p['id']: p for p in data['puzzles']}
for pid, c in chosen.items():
    if pid in by:
        by[pid]['c'] = 1
        by[pid]['n'] = c['n']
    else:
        by[pid] = {'id': pid, 'fen': c['fen'], 'moves': c['moves'], 'rating': c['rating'], 'theme': c['theme'], 'c': 1, 'n': c['n']}
    if c['theme'] in TB_THEMES and pid in TB:
        by[pid]['tb'] = TB[pid]
data['puzzles'] = [p for p in by.values() if p['id'] in orig or p.get('c')]
for p in data['puzzles']:
    p.setdefault('n', sum(1 for ch in p['fen'].split()[0] if ch.isalpha()))
data['puzzles'].sort(key=lambda p: (p['theme'], p['rating']))
for t in data['themes']:
    data['themes'][t]['count'] = sum(1 for p in data['puzzles'] if p['theme'] == t)
json.dump(data, open('data/puzzles.json', 'w', encoding='utf-8'), separators=(',', ':'))
print(len(data['puzzles']), 'puzzles;', len(chosen), 'clean')
for t in ACCEPT:
    print(t, [counts[(t, b)] for b in BANDS])
