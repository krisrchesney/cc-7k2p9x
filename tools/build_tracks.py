"""Build data/tracks.json: ladders of puzzles that teach one idea, from obvious to hard.

Each track takes six puzzles of one theme out of data/puzzles.json (the Lichess sample), chosen to sit near target
ratings that climb from easy (about 850) to very hard (about 2100). Run from the repo root:
    py -3 tools/build_tracks.py
"""
import json
import chess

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


MIDTHEMES = {'hangingPiece', 'defensiveMove', 'fork', 'pin', 'skewer', 'trappedPiece', 'discoveredAttack', 'sacrifice'}


def first_piece(p):
    """The piece type the solver moves first (a king move is a dull way to learn a tactic)."""
    b = chess.Board(p['fen'])
    ms = p['moves'].split()
    b.push_uci(ms[0])
    return b.piece_at(chess.parse_square(ms[1][:2])).piece_type


def solver_moves(p):
    return len(p['moves'].split()) // 2


def difficulty(p):
    return p['rating'] + 60 * (solver_moves(p) - 1)


TARGETS = [850, 1100, 1350, 1600, 1850, 2100]
MIN_MOVES = [1, 1, 2, 2, 2, 2]   # how many moves the solver should have to find, at least (soft)
MAX_MOVES = [2, 2, 3, 4, 5, 6]   # ... and at most: early levels must be short


PIECE_CAP = [9, 12, 15, 19, 23, 27]  # a clean early level has few pieces on the board; later ones may be busier


def pick(theme, targets, min_moves=None, max_moves=None):
    """For each target rating, the unused puzzle of the theme nearest to it. Only clean puzzles (one clear idea, popular,
    not crowded) are used when there are enough of them; busy boards are penalized on the early levels."""
    allp = [p for p in PUZ if p['theme'] == theme]
    pool = [p for p in allp if p.get('c')]
    if len(pool) < len(targets) * 3:
        pool = allp
    out, used = [], set()
    for i, t in enumerate(targets):
        mm = (min_moves or [1] * len(targets))[i]
        mx = (max_moves or [99] * len(targets))[i]
        cap = PIECE_CAP[min(i * 6 // len(targets), 5)]
        best = min((p for p in pool if p['id'] not in used), key=lambda p: abs(p['rating'] - t) + (0 if solver_moves(p) >= mm else 150) + (0 if solver_moves(p) <= mx else 250) + 35 * max(0, p.get("n", 20) - cap) + (110 * (solver_moves(p) - 1) if i < 2 and len(targets) == 6 else 0) + (25 * max(0, 10 - p.get('n', 20)) + (140 if first_piece(p) == chess.KING else 0) if theme in MIDTHEMES else 0))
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
GUIDE = json.load(open('tools/track_guide.json', encoding='utf-8'))
for t in mid + fin:
    g = GUIDE[t['id']]
    t['guide'] = {'spot': g[0], 'mistake': g[1], 'check': g[2]}
json.dump({'mid': mid, 'finish': fin}, open('data/tracks.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
byid = {p['id']: p for p in PUZ}
for t in mid + fin:
    print(t['title'], [(byid[l['id']]['rating'], solver_moves(byid[l['id']]), byid[l['id']].get('n')) for l in t['levels']])
