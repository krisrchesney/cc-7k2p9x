"""Build data/strategy.json: quiz positions for the Strategy lessons.

Every answer is computed from the position by rule (pawn structure, files, outposts, bishops, king shelter, material),
so nothing here depends on opinion or on an engine. Positions are real ones, taken from the puzzle pool (data/puzzles.json)
with a middlegame number of pieces. Run from the repo root:
    py -3 tools/build_strategy.py
"""
import json, random
import chess

random.seed(5)
PUZ = json.load(open('data/puzzles.json', encoding='utf-8'))['puzzles']
FENS = []
seen = set()
for p in PUZ:
    b = chess.Board(p['fen'])
    n = len(b.piece_map())
    key = p['fen'].split()[0]
    if 14 <= n <= 28 and key not in seen:
        seen.add(key)
        FENS.append(p['fen'])
random.shuffle(FENS)

F = chess.square_file
R = chess.square_rank


def pawns(b, color):
    return list(b.pieces(chess.PAWN, color))


def passed(b, sq, color):
    for e in pawns(b, not color):
        if abs(F(e) - F(sq)) <= 1 and ((R(e) > R(sq)) if color else (R(e) < R(sq))):
            return False
    return True


def isolated(b, sq, color):
    return not any(abs(F(p) - F(sq)) == 1 for p in pawns(b, color))


def name(b, sq):
    return chess.square_name(sq)


def side_word(color):
    return 'White' if color else 'Black'


def piece_word(b, sq):
    return chess.piece_name(b.piece_at(sq).piece_type)


items = {k: [] for k in ['passed', 'isolated', 'doubled', 'openfile', 'outpost', 'badbishop', 'kingsafe', 'trade']}

for fen in FENS:
    b = chess.Board(fen)
    allp = [(sq, c) for c in (True, False) for sq in pawns(b, c)]
    if len(allp) < 8:
        continue
    # passed pawn: exactly one on the board
    pp = [(sq, c) for sq, c in allp if passed(b, sq, c)]
    if len(pp) == 1:
        sq, c = pp[0]
        items['passed'].append({'fen': fen, 'answers': [name(b, sq)], 'why': f"The {side_word(c).lower()} pawn on {name(b, sq)} is passed: no enemy pawn is in front of it on its file or on the files beside it, so no pawn can stop it. Only pieces can. A passed pawn is worth pushing and protecting."})
    # isolated pawn: exactly one on the board
    iso = [(sq, c) for sq, c in allp if isolated(b, sq, c)]
    if len(iso) == 1:
        sq, c = iso[0]
        items['isolated'].append({'fen': fen, 'answers': [name(b, sq)], 'why': f"The {side_word(c).lower()} pawn on {name(b, sq)} is isolated: it has no friendly pawn on either neighboring file, so no pawn can ever protect it. Pieces have to guard it, which ties them down, and the square in front of it is a good post for the other side."})
    # doubled pawns: exactly one pair
    dbl = []
    for c in (True, False):
        for f in range(8):
            col = [sq for sq in pawns(b, c) if F(sq) == f]
            if len(col) == 2:
                dbl.append((col, c))
    if len(dbl) == 1:
        col, c = dbl[0]
        items['doubled'].append({'fen': fen, 'answers': [name(b, s) for s in col], 'why': f"The {side_word(c).lower()} pawns on {name(b, col[0])} and {name(b, col[1])} are doubled: two pawns on one file. They block each other and cannot protect each other, and the file loses a pawn that could have made a passed pawn."})
    # an open file: exactly one file with no pawns, and a rook on the board
    openf = [f for f in range(8) if not any(F(sq) == f for sq, _ in allp)]
    if len(openf) == 1 and b.pieces(chess.ROOK, True) and b.pieces(chess.ROOK, False):
        f = openf[0]
        letter = 'abcdefgh'[f]
        items['openfile'].append({'fen': fen, 'answers': [letter + str(r) for r in range(1, 9)], 'why': f"The {letter}-file has no pawns on it at all, so it is open. A rook on an open file attacks along the whole board and can reach the enemy's back rows. That is where rooks belong."})
    # knight outposts for a side that has a knight
    for c in (True, False):
        if not b.pieces(chess.KNIGHT, c):
            continue
        outs = []
        for sq in chess.SQUARES:
            r = R(sq) if c else 7 - R(sq)
            if not 3 <= r <= 5 or b.piece_at(sq):
                continue
            guarded = any(abs(F(p) - F(sq)) == 1 and R(p) == (R(sq) - 1 if c else R(sq) + 1) for p in pawns(b, c))
            chased = any(abs(F(e) - F(sq)) == 1 and ((R(e) > R(sq)) if c else (R(e) < R(sq))) for e in pawns(b, not c))
            if guarded and not chased:
                outs.append(sq)
        if 1 <= len(outs) <= 3:
            items['outpost'].append({'fen': fen, 'side': 'w' if c else 'b', 'answers': [name(b, s) for s in outs], 'why': f"{', '.join(name(b, s) for s in outs)} {'is an outpost' if len(outs) == 1 else 'are outposts'} for the {side_word(c).lower()} knight: a pawn protects the square and no enemy pawn can ever attack it, so a knight there cannot be chased away. A knight on an outpost often outplays everything around it."})
            break
    # bad bishop: each side has exactly one bishop; one has at least 2 more own pawns on its color
    wb, bb = list(b.pieces(chess.BISHOP, True)), list(b.pieces(chess.BISHOP, False))
    if len(wb) == 1 and len(bb) == 1:
        def same(bs, c):
            light = (F(bs) + R(bs)) % 2 == 1
            return sum(1 for p in pawns(b, c) if ((F(p) + R(p)) % 2 == 1) == light)
        a, d = same(wb[0], True), same(bb[0], False)
        if abs(a - d) >= 2:
            bad, c = (wb[0], True) if a > d else (bb[0], False)
            items['badbishop'].append({'fen': fen, 'answers': [name(b, bad)], 'why': f"The {side_word(c).lower()} bishop on {name(b, bad)} is the bad one: {max(a, d)} of its own pawns stand on the same color of square as the bishop, so they block it and it has little room. A good bishop has its pawns on the other color."})
    # king safety: one king still in the middle, the other castled behind pawns
    def shield(c):
        k = b.king(c)
        step = 1 if c else -1
        return sum(1 for p in pawns(b, c) if abs(F(p) - F(k)) <= 1 and 0 < (R(p) - R(k)) * step <= 2)
    wk, bk = b.king(True), b.king(False)
    def home(c, k):
        return R(k) == (0 if c else 7)
    def castled(c, k):
        return home(c, k) and F(k) in (0, 1, 2, 6, 7) and shield(c) >= 2
    def centered(c, k):
        return home(c, k) and F(k) in (3, 4) and not b.has_castling_rights(c)
    q = b.pieces(chess.QUEEN, True) and b.pieces(chess.QUEEN, False)
    if q:
        for c, k, c2, k2 in ((True, wk, False, bk), (False, bk, True, wk)):
            if centered(c, k) and castled(c2, k2):
                items['kingsafe'].append({'fen': fen, 'answers': [name(b, k)], 'why': f"The {side_word(c).lower()} king on {name(b, k)} is in more danger. It is still in the middle, has lost the right to castle, and has few pawns around it, while the other king is tucked away behind its pawns. Queens are still on, so lines can open fast."})
                break
    # trades: one side clearly ahead in material
    val = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}
    def mat(c):
        return sum(val[t] * len(b.pieces(t, c)) for t in val)
    diff = mat(b.turn) - mat(not b.turn)
    if abs(diff) >= 3:
        ahead = diff > 0
        side = side_word(b.turn)
        items['trade'].append({'fen': fen, 'side': 'w' if b.turn else 'b', 'options': ['Trade pieces', 'Keep pieces on the board'], 'answer': 0 if ahead else 1,
                               'why': (f"{side} is ahead by about {abs(diff)} pawns of material. When you are ahead, trade pieces: the extra material counts for more on a thinner board, and there are fewer tricks." if ahead else
                                       f"{side} is behind by about {abs(diff)} pawns of material. When you are behind, avoid trades: keep the board busy, because the more pieces there are, the more chances there are for the other side to slip.")})

TOPICS = [
    ('passed', 'Passed pawns', '🏃', ['A passed pawn has no enemy pawn in front of it, or on the files beside it. No pawn can stop it, only pieces.', 'It is a long-term asset. Protect it, push it when it is safe, and put a rook behind it.', 'The other side has to keep a piece in front of it (a "blockader"). That ties their piece down.'], 'Click the passed pawn.', 'square'),
    ('isolated', 'Weak pawns: isolated', '🧱', ['An isolated pawn has no friendly pawn on a neighboring file, so no pawn can ever protect it.', 'Pieces have to guard it, and the square in front of it is a good home for an enemy knight.', 'Targets for you: attack weak pawns with pieces, and trade off their defenders.'], 'Click the isolated pawn.', 'square'),
    ('doubled', 'Weak pawns: doubled', '👯', ['Doubled pawns are two of your pawns on one file, usually after a capture toward the center.', 'They block each other and cannot protect each other. The file is weaker, and you have one fewer pawn to make a passed pawn.', 'Sometimes you get something for them: an open file for a rook, or two bishops.'], 'Click either of the doubled pawns.', 'square'),
    ('openfile', 'Open files', '🛣️', ['An open file has no pawns on it. A rook on an open file attacks along the whole board.', 'Take the open file first. If both sides have rooks, the one who gets there first (and gets a rook onto the 7th row) is usually better.', 'A half-open file (only the enemy has a pawn on it) is also good: it points your rook at that pawn.'], 'Click a square on the open file, where a rook belongs.', 'square'),
    ('outpost', 'Knight outposts', '🐴', ['An outpost is a square in the other half of the board that your own pawn protects and that no enemy pawn can attack.', 'A knight there cannot be chased away by a pawn, and it attacks squares deep in their position.', 'To find one: look for squares next to your advanced pawns, on a file where the enemy has no pawn on the neighboring files that could capture there.'], 'Click a good outpost square for the knight.', 'square'),
    ('badbishop', 'Good and bad bishops', '⛪', ['A bishop stays on one color of square forever. If many of your own pawns are on that color, they block the bishop. That is a bad bishop.', 'Put your pawns on the opposite color to your bishop where you can, and keep the bishop outside the pawn chain.', 'A good trade idea: trade your bad bishop for their good one.'], 'Click the bishop that is worse off.', 'square'),
    ('kingsafe', 'King safety', '🏰', ['A king in the middle can be attacked from every side. Castle early, then keep the pawns in front of it still.', 'Count the defenders around a king: pawns in front of it and pieces near it.', 'If their king is the one in the middle while yours is safe, attack it: open files and diagonals toward it.'], 'Click the king that is in more danger.', 'square'),
    ('trade', 'Trading pieces', '🔁', ['When you are ahead in material, trade pieces. The extra material counts for more with fewer pieces.', 'When you are behind, avoid trades. Keep the board busy and look for tricks.', 'Trade your bad piece for their good one. Before any trade, count what happens after the recapture.'], 'Should the side to move trade pieces or keep them on?', 'choice'),
]
out = {'topics': []}
for tid, title, icon, teach, question, kind in TOPICS:
    pool = items[tid]
    pick = []
    seen_f = set()
    # choose up to 5, spread across the shuffled pool; for trades mix ahead and behind
    if tid == 'trade':
        ahead = [i for i in pool if i['answer'] == 0][:3]
        behind = [i for i in pool if i['answer'] == 1][:3]
        pick = [x for pair in zip(ahead, behind) for x in pair]
    else:
        pick = pool[:5]
    for i, it in enumerate(pick):
        it['id'] = f'{tid}{i + 1}'
    out['topics'].append({'id': tid, 'title': title, 'icon': icon, 'teach': teach, 'question': question, 'kind': kind, 'items': pick})
    print(tid, len(pool), '->', len(pick))
json.dump(out, open('data/strategy.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
