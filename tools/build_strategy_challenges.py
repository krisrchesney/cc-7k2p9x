"""Add the Strategy challenges to data/midgame.json: positions where the BEST move is the strategic idea.

Positions are quiet middlegames reached by playing a real opening line and then a few engine moves. Each was analyzed
(three best lines, depth 11, in the browser; the result is the JSON file given on the command line). A position becomes a
challenge only when the engine's top move is clearly the idea itself, for example a rook move onto an open file, a knight
move to an outpost, castling, or pushing a passed pawn, and the evaluation is modest (no tactic is deciding it).
In the app the engine judges whatever move is played (about as good as the best move is accepted).
    py -3 tools/build_strategy_challenges.py <analysis.json>
"""
import json, sys
import chess

random_seed = 3
SRC = sys.argv[1]
POS = json.load(open(SRC))
F, R = chess.square_file, chess.square_rank
PIECE_VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}


def ev(line, color):
    if line.get('mate') is not None:
        return 99 if (line['mate'] > 0) == color else -99
    return (line['cp'] if color else -line['cp']) / 100


def pawns(b, c):
    return list(b.pieces(chess.PAWN, c))


def passed(b, sq, c):
    return not any(abs(F(e) - F(sq)) <= 1 and ((R(e) > R(sq)) if c else (R(e) < R(sq))) for e in pawns(b, not c))


def isolated(b, sq, c):
    return not any(abs(F(p) - F(sq)) == 1 for p in pawns(b, c))


def outpost(b, sq, c):
    r = R(sq) if c else 7 - R(sq)
    if r < 3:
        return False
    guarded = any(abs(F(p) - F(sq)) == 1 and R(p) == (R(sq) - 1 if c else R(sq) + 1) for p in pawns(b, c))
    chased = any(abs(F(e) - F(sq)) == 1 and ((R(e) > R(sq)) if c else (R(e) < R(sq))) for e in pawns(b, not c))
    return guarded and not chased


def mat(b, c):
    return sum(v * len(b.pieces(t, c)) for t, v in PIECE_VAL.items())


def tactical(b):
    """True if either side has a capture that wins material right now (an undefended piece, or a cheaper piece taking a dearer one).
    Those positions are puzzles, not strategy."""
    for side in (True, False):
        t = b.copy(stack=False); t.turn = side; t.ep_square = None
        if t.is_check() and side != b.turn:
            return True
        for mv in t.legal_moves:
            if not t.is_capture(mv):
                continue
            tgt = t.piece_at(mv.to_square)
            if tgt is None or tgt.piece_type == chess.KING:
                continue
            att = t.piece_at(mv.from_square)
            defended = bool(t.attackers(not side, mv.to_square))
            if not defended or PIECE_VAL[tgt.piece_type] > PIECE_VAL.get(att.piece_type, 99):
                return True
    return False


found = {k: [] for k in ['castle', 'openfile', 'outpost', 'passed', 'weakpawn', 'trade']}
seen = set()
for it in POS:
    fen, lines = it['fen'], it['lines']
    if not lines or fen.split()[0] in seen:
        continue
    b = chess.Board(fen)
    if tactical(b):
        continue
    c = b.turn
    top = lines[0]
    if top.get('mate') is not None:
        continue
    e1 = ev(top, c)
    gap = e1 - ev(lines[1], c) if len(lines) > 1 else 0
    m = chess.Move.from_uci(top['best'])
    if m not in b.legal_moves:
        continue
    san = b.san(m)
    piece = b.piece_at(m.from_square)
    capture = b.is_capture(m)
    check = b.gives_check(m)
    after = b.copy(); after.push(m)
    side = 'White' if c else 'Black'
    kind = why = None
    if abs(e1) <= 3.5 and gap >= 0.1 and not check:
        if b.is_castling(m) and b.pieces(chess.QUEEN, True) and b.pieces(chess.QUEEN, False):
            kind = 'castle'
            why = f"{san} gets the king out of the middle and brings a rook toward the center in one move. With queens still on, a king in the middle is a target, so castling early is almost always right."
        elif piece.piece_type == chess.ROOK and not capture and F(m.from_square) != F(m.to_square):
            f = F(m.to_square)
            mine = any(F(p) == f for p in pawns(b, c)); theirs = any(F(p) == f for p in pawns(b, not c))
            fromf = F(m.from_square)
            from_open = not any(F(p) == fromf for p in pawns(b, c))
            if not mine and not from_open:
                kind = 'openfile'
                letter = 'abcdefgh'[f]
                why = (f"{san} puts the rook on the open {letter}-file: no pawns are in its way, so it attacks along the whole board and can reach their back rows." if not theirs
                       else f"{san} puts the rook on the half-open {letter}-file: you have no pawn there, so the rook points straight at their pawn on that file.")
        elif piece.piece_type == chess.KNIGHT and not capture and outpost(b, m.to_square, c) and not outpost(b, m.from_square, c):
            kind = 'outpost'
            sq = chess.square_name(m.to_square)
            why = f"{san} puts the knight on {sq}, an outpost: one of your pawns protects the square and no enemy pawn can ever attack it, so the knight cannot be chased away and it hits squares deep in their position."
        elif piece.piece_type == chess.PAWN and not capture and passed(b, m.from_square, c) and (R(m.to_square) if c else 7 - R(m.to_square)) >= 4:
            kind = 'passed'
            why = f"{san} pushes the passed pawn: no enemy pawn can stop it, so every step forces their pieces to deal with it. Passed pawns are strongest when they are pushed with support."
        elif not capture:
            # a quiet move that newly attacks an enemy isolated pawn
            for t in pawns(b, not c):
                if isolated(b, t, not c) and chess.square_name(t) and m.to_square != t:
                    was = c in [b.color_at(s) for s in b.attackers(c, t)]
                    now = after.attackers(c, t)
                    if not was and m.to_square in now and piece.piece_type != chess.PAWN:
                        kind = 'weakpawn'
                        why = f"{san} attacks the isolated pawn on {chess.square_name(t)}. It has no friendly pawn on a neighboring file, so no pawn can ever defend it: their pieces have to, and that ties them down."
                        break
    if kind is None and capture and not check and 2.0 <= e1 <= 6 and mat(b, c) - mat(b, not c) >= 3:
        taken = b.piece_at(m.to_square)
        if taken is not None and piece.piece_type == taken.piece_type and piece.piece_type != chess.PAWN:
            kind = 'trade'
            why = f"{side} is ahead in material, so {san} is the right idea: trade pieces. The extra material counts for more on a thinner board, and there are fewer tricks."
    if kind and len(found[kind]) < 40:
        seen.add(fen.split()[0])
        found[kind].append({'fen': fen, 'san': san, 'kind': kind, 'why': why, 'side': side, 'e1': round(e1, 2), 'gap': round(gap, 2)})

for k, v in found.items():
    print(k, len(v))

TOPICS = [
    ('castle', 'Get your king safe', '🏰', ['A king in the middle can be attacked from every side. Castle early, then keep the pawns in front of it still.', 'Castling also brings a rook toward the center.', 'If their king is the one in the middle while yours is safe, attack it.'],
     'Your king is still in the middle. What is the move?', 'Hint 1: your king is in the middle with queens on. One move fixes that and develops a rook.', 'Get your king safe'),
    ('openfile', 'Take the open file', '🛣️', ['An open file has no pawns on it. A rook there attacks along the whole board.', 'A half-open file (only the enemy has a pawn on it) is also good: your rook points at that pawn.', 'Take the file before they do.'],
     'There is a file where a rook has no pawn in its way. Where should a rook go?', 'Hint 1: look down the files for one with no pawn of yours on it. A rook belongs there.', 'Rook to the open file'),
    ('outpost', 'Knight outposts', '🐴', ['An outpost is a square in the other half of the board that your pawn protects and no enemy pawn can attack.', 'A knight there cannot be chased away, and it attacks squares deep in their position.', 'Look for squares beside your advanced pawns.'],
     'A knight is looking for a home. Find a square that your pawn protects and no enemy pawn can attack.', 'Hint 1: find a square one of your pawns protects, in their half of the board, that no enemy pawn can ever reach.', 'Knight to the outpost'),
    ('passed', 'Passed pawns', '🏃', ['A passed pawn has no enemy pawn in front of it or on the files beside it. Only pieces can stop it.', 'Protect it, push it when it is safe, and put a rook behind it.', 'Their pieces have to stay in front of it, which ties them down.'],
     'You have a passed pawn. What does it want to do?', 'Hint 1: you have a pawn that no enemy pawn can stop. Push it.', 'Push the passed pawn'),
    ('weakpawn', 'Attack weak pawns', '🎯', ['An isolated pawn has no friendly pawn on a neighboring file, so no pawn can protect it.', 'Pieces have to guard it, which ties them down. Attack it, and add attackers.', 'Look for weak pawns in their camp before you look for anything else quiet.'],
     'They have a weak pawn with no pawn to protect it. Find the move that goes after it.', 'Hint 1: find the pawn with no friendly pawn on a neighboring file, then bring a piece to attack it.', 'Go after the weak pawn'),
    ('trade', 'Trade when ahead', '🔁', ['When you are ahead in material, trade pieces. The extra material counts for more with fewer pieces.', 'Trading also takes away their chances for tricks.', 'Before a trade, count what happens after the recapture.'],
     'You are ahead in material. Find the trade that simplifies.', 'Hint 1: you are ahead, so trade. Look for a capture of a piece like your own.', 'Trade when ahead'),
]
M = json.load(open('data/midgame.json', encoding='utf-8'))
M['drills'] = [d for d in M['drills'] if not d['id'].startswith('s-')]
M['strategy'] = []
for kid, title, icon, teach, prompt, hint1, label in TOPICS:
    items = sorted(found[kid], key=lambda x: -x['gap'])[:6]
    if len(items) < 3:
        print('too few for', kid)
        continue
    M['strategy'].append({'id': kid, 'title': title, 'icon': icon, 'teach': teach})
    for i, it in enumerate(items):
        M['drills'].append({'id': f's-{kid}{i + 1}', 'idea': kid, 'title': f'{label} {i + 1}', 'fen': it['fen'], 'prompt': f"{it['side']} to move. {prompt}", 'hint1': hint1, 'why': it['why']})
json.dump(M, open('data/midgame.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('drills', len(M['drills']))
