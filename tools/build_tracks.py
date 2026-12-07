"""Build data/tracks.json: ladders of puzzles that teach one idea, from obvious to hard.

Each track takes six puzzles of one theme out of data/puzzles.json (the Lichess sample) and orders them by
difficulty: rating plus a penalty for every extra move the solver has to find. Run from the repo root:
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


def pick(theme, fracs):
    pool = sorted((p for p in PUZ if p['theme'] == theme), key=difficulty)
    out, used = [], set()
    for f in fracs:
        i = round(f * (len(pool) - 1))
        while i < len(pool) and pool[i]['id'] in used:
            i += 1
        if i >= len(pool):
            i = len(pool) - 1
            while pool[i]['id'] in used:
                i -= 1
        used.add(pool[i]['id'])
        out.append(pool[i])
    return out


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
    ps = pick(theme, FRACS)
    # the first two levels must be short, then everything is ordered by difficulty
    easy = sorted((p for p in PUZ if p['theme'] == theme and solver_moves(p) <= 2 and p['id'] not in {q['id'] for q in ps}), key=difficulty)
    for i in range(2):
        if solver_moves(ps[i]) > 2 and easy:
            ps[i] = easy.pop(0)
    ps.sort(key=difficulty)
    return {'id': theme, 'theme': theme, 'title': title, 'icon': icon,
            'levels': [{'id': p['id'], 'note': LEVEL_NOTES[i]} for i, p in enumerate(ps)]}


def ladder():
    notes = ['Warm-up: mate in one move.', 'Mate in one, a little harder to see.',
             'Now mate in two: a move, their reply, then mate.', 'Mate in two, a bit sneakier.',
             'Mate in three: plan the whole sequence.', 'Boss level: mate in three, well hidden.']
    ps = pick('mateIn1', [0, .3]) + pick('mateIn2', [0, .3]) + pick('mateIn3', [0, .3])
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
