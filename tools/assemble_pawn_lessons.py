"""Turn the tablebase-checked positions from build_pawn_lessons.py into challenges in data/finish.json ("find" items with pawn: true).
    py -3 tools/assemble_pawn_lessons.py <items.json> [<more items.json> ...]
"""
import json, sys
import chess

items = {'opposition': [], 'hold': [], 'square': [], 'kingfirst': []}
for path in sys.argv[1:]:
    d = json.load(open(path))
    for k, v in d.items():
        items[k].extend(v)

seen = set()


def uniq(lst, n):
    out = []
    for it in lst:
        key = it[0].split()[0]
        if key in seen:
            continue
        seen.add(key)
        out.append(it)
        if len(out) >= n:
            break
    return out


def san(fen, uci):
    return chess.Board(fen).san(chess.Move.from_uci(uci))


F = json.load(open('data/finish.json', encoding='utf-8'))
F['find'] = [x for x in F['find'] if not x.get('pawn')]
F['pawnTeach'] = [
    'In king-and-pawn endings the kings matter more than the pawn. The best place for your king is in front of your pawn. The pawn follows the king; it does not lead.',
    'Opposition: the kings face each other with one square between them. The side that does not have to move holds the opposition, and the other king has to step aside.',
    'The rule of the square: count the moves. If their king needs more moves to reach the pawn\'s last square than the pawn needs to get there, the pawn cannot be caught.',
    'When you are winning and not sure, bring the king first. Pushing the pawn too early lets the other king take the key squares in front of it and draw.',
    'Every answer in this part was checked against the endgame tablebase, which knows the exact result of every position this small.',
]
n = 0
for it in uniq(items['opposition'], 5):
    fen, win, draw = it[0], it[1], it[2]
    n += 1; s = san(fen, win[0]['uci'])
    F['find'].append({'id': f'pawn-opp{n}', 'pawn': True, 'title': f'Take the opposition {n}', 'fen': fen, 'prompt': 'White to move and White is winning. Which king move wins?',
                      'accept': [s], 'hint1': 'Hint 1: put your king where the two kings face each other with one square between them, with Black to move.',
                      'wrong': 'After the right move the kings face each other, one square apart, and it is Black\'s turn.',
                      'why': f'{s} takes the opposition: the kings face each other with one square between them and it is Black\'s turn, so Black\'s king has to give way and yours walks in. Every other move ({", ".join(san(fen, m["uci"]) for m in draw[:4])}{", ..." if len(draw) > 4 else ""}) lets Black hold the draw.'})
n = 0
for it in uniq(items['hold'], 5):
    fen, hold, lose = it[0], it[1], it[2]
    n += 1; s = san(fen, hold[0]['uci'])
    F['find'].append({'id': f'pawn-hold{n}', 'pawn': True, 'title': f'Hold the draw {n}', 'fen': fen, 'prompt': 'Black to move. White is pressing, but Black can hold the draw. Which move?',
                      'accept': [s], 'hint1': 'Hint 1: face their king with one square between the kings, so that White has to move first.',
                      'wrong': 'Only one move holds the draw: the one that takes the opposition.',
                      'why': f'{s} takes the opposition: the kings face each other with one square between them and now White has to move, so White\'s king cannot get in front of the pawn. Every other move loses.'})
n = 0
for it in uniq(items['square'], 4):
    fen, win, draw, dist, k = it[0], it[1], it[2], it[3], it[4]
    n += 1
    F['find'].append({'id': f'pawn-sq{n}', 'pawn': True, 'title': f'Can the king catch it? {n}', 'fen': fen, 'prompt': 'White to move. Their king is far from your pawn. Which moves win?',
                      'accept': [san(fen, m['uci']) for m in win], 'hint1': f'Hint 1: count. Your pawn needs {dist} moves to promote. Their king needs {k} moves to reach the last square of the pawn\'s file.',
                      'wrong': 'Count the moves of the pawn and of their king.',
                      'why': f'Your pawn needs {dist} moves to queen. Their king needs {k} moves just to reach the pawn\'s last square, so it cannot catch up. Pushing the pawn wins.'})
n = 0
for it in uniq(items['kingfirst'], 5):
    fen, win, draw = it[0], it[1], it[2]
    n += 1
    pawn_move = [m for m in draw if chess.Board(fen).piece_at(chess.Move.from_uci(m['uci']).from_square).piece_type == chess.PAWN]
    ps = san(fen, pawn_move[0]['uci']) if pawn_move else 'the pawn push'
    F['find'].append({'id': f'pawn-king{n}', 'pawn': True, 'title': f'King first {n}', 'fen': fen, 'prompt': 'White to move and White is winning, but most moves throw the win away. Which move keeps it?',
                      'accept': [san(fen, m['uci']) for m in win], 'hint1': 'Hint 1: do not rush the pawn. Bring your king to the squares in front of it.',
                      'wrong': f'Careful: pushing the pawn ({ps}) only draws here.',
                      'why': f'{", ".join(san(fen, m["uci"]) for m in win)} keeps the win: the king has to lead the pawn. Pushing the pawn at once ({ps}) lets Black take the opposition and draw.'})
json.dump(F, open('data/finish.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print({k: sum(1 for x in F['find'] if x['id'].startswith('pawn-' + k)) for k in ['opp', 'hold', 'sq', 'king']})
