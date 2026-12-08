"""Build data/tracks.json: ladders of puzzles that teach one idea, from obvious to hard.

Each track takes six puzzles of one theme out of data/puzzles.json (the Lichess sample), chosen to sit near target
ratings that climb from easy (about 850) to very hard (about 2100). Run from the repo root:
    py -3 tools/build_tracks.py
"""
import json

PUZ = json.load(open('data/puzzles.json', encoding='utf-8'))['puzzles']
LEVEL_NOTES = [
    'Warm-up: the idea in its simplest form.',
    'Same idea, a little less obvious.',
    'Same idea again. Look carefully.',
    'Harder: there may be an extra step.',
    'Tough one. Use everything you learned.',
    'Boss level! The same idea, well hidden.',
]
FRACS = [0, .14, .32, .52, .74, .94]


def solver_moves(p):
    return len(p['moves'].split()) // 2


def difficulty(p):
    return p['rating'] + 60 * (solver_moves(p) - 1)


TARGETS = [850, 1100, 1350, 1600, 1850, 2100]
MIN_MOVES = [1, 1, 2, 2, 2, 2]   # how many moves the solver should have to find, at least (soft)
MAX_MOVES = [2, 2, 3, 4, 5, 6]   # ... and at most: early levels must be short


def pick(theme, targets, min_moves=None, max_moves=None):
    """For each target rating, the unused puzzle of the theme nearest to it (shorter ones are skipped for later levels)."""
    pool = [p for p in PUZ if p['theme'] == theme]
    out, used = [], set()
    for i, t in enumerate(targets):
        mm = (min_moves or [1] * len(targets))[i]
        mx = (max_moves or [99] * len(targets))[i]
        best = min((p for p in pool if p['id'] not in used), key=lambda p: abs(p['rating'] - t) + (0 if solver_moves(p) >= mm else 150) + (0 if solver_moves(p) <= mx else 250))
        used.add(best['id'])
        out.append(best)
    return sorted(out, key=lambda p: p['rating'])


# The order is the learning order: spot loose pieces, learn to defend, then attack ideas from the simplest, then
# the ones that need the others (discovered attacks, sacrifices) last.
MID = [
    ('hangingPiece', 'Free pieces', '🎁'),
    ('defensiveMove', 'Defend!', '🛡️'),
    ('fork', 'Forks', '🍴'),
    ('pin', 'Pins', '📌'),
    ('skewer', 'Skewers', '🗡️'),
    ('trappedPiece', 'Trapped pieces', '🪤'),
    ('discoveredAttack', 'Discovered attacks', '💥'),
    ('sacrifice', 'Smart sacrifices', '💎'),
]
# Mates first (the ladder, then the most common mate), promotion, a fun rare pattern, then the endings. Pawn endings
# are the foundation but also the hardest puzzles, so they come last, after the Win it / Save it drills.
FIN = [
    ('backRankMate', 'Back-rank mates', '🧱'),
    ('promotion', 'Promote the pawn', '👑'),
    ('smotheredMate', 'Smothered mates', '🐴'),
    ('queenEndgame', 'Queen endings', '👸'),
    ('rookEndgame', 'Rook endings', '🏰'),
    ('pawnEndgame', 'Pawn endings', '♟️'),
]


def single(theme, title, icon):
    ps = pick(theme, TARGETS, MIN_MOVES, MAX_MOVES)
    return {'id': theme, 'theme': theme, 'title': title, 'icon': icon,
            'levels': [{'id': p['id'], 'note': LEVEL_NOTES[i]} for i, p in enumerate(ps)]}


def ladder():
    notes = ['Warm-up: mate in one move.', 'Mate in one, a little harder to see.',
             'Now mate in two: a move, their reply, then mate.', 'Mate in two, a bit sneakier.',
             'Mate in three: plan the whole sequence.', 'Boss level: mate in three, well hidden.']
    ps = pick('mateIn1', [830, 1300]) + pick('mateIn2', [1000, 1650]) + pick('mateIn3', [1350, 2000])
    return {'id': 'mateLadder', 'theme': 'mateIn2', 'title': 'The checkmate ladder', 'icon': '♚',
            'idea': 'Start with mate in 1, then 2, then 3. Always begin with your checks.',
            'levels': [{'id': p['id'], 'note': notes[i]} for i, p in enumerate(ps)]}


mid = [single(*t) for t in MID]
fin = [ladder()] + [single(*t) for t in FIN]
for t in fin:
    if t['id'] == 'pawnEndgame':
        t['idea'] = 'In pawn endings the king is the strongest piece. Count the squares, and think about the opposition. Tip: do the Win it and Save it drills (king and pawn, the opposition) first.'
json.dump({'mid': mid, 'finish': fin}, open('data/tracks.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
byid = {p['id']: p for p in PUZ}
for t in mid + fin:
    print(t['title'], [(byid[l['id']]['rating'], solver_moves(byid[l['id']])) for l in t['levels']])
