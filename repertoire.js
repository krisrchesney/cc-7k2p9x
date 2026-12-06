// A short, hand-picked list of openings to learn, grouped by the color you play and by skill level.
// Moves are the main teaching line (not the only good line). Names follow the Lichess opening names.
// level: 'beginner' | 'improving' | 'club'   style: how the positions feel
export const LEVELS = [
  ['beginner', 'Beginner'],
  ['improving', 'Improving'],
  ['club', 'Club'],
];

const L = (s) => s.trim().split(/\s+/);

// For each opening: what you are trying to achieve (plan) and what to be careful about (watch).
// These are general guidelines, not exact theory.
const NOTES = {
  'w-italian': { plan: 'Develop quickly, aim your bishop at f7 and castle. Then build the center with c3 and d3 (or d4).', watch: 'Keep your bishop from being trapped by ...a6 and ...b5, and watch for ...d5 breaks.' },
  'w-london': { plan: 'Pawns on d4, e3 and c3, bishop out to f4 before ...e6, knights to f3 and d2. Later play for e4 or a kingside attack.', watch: 'If Black plays ...c5 and ...Qb6, guard your b2 pawn instead of ignoring it.' },
  'w-scotch': { plan: 'Open the center at once, trade pawns on d4 and get your pieces active. Look for e5 pushes that gain space.', watch: 'Watch for ...Bb4+ and early queen trades that blunt your attack.' },
  'w-ruy': { plan: 'Pressure the knight on c6 that guards e5, castle, then build the center with c3 and d4. A slow, strategic fight.', watch: 'Know where your bishop retreats (b3) when Black plays ...b5 and ...d5 ideas.' },
  'w-qg': { plan: 'Offer c4 to pull Black\'s center pawn away. Develop Nc3, Nf3, Bg5, play e3 and castle, then use your extra space.', watch: 'Do not rush to win material. Finish developing first.' },
  'w-english': { plan: 'Control d5 from the side with c4, fianchetto with g3 and Bg2, castle, and pick a center plan after seeing Black\'s setup.', watch: 'If Black mirrors with ...e5, keep your knights flexible and watch the d5 square.' },
  'b-scandi': { plan: 'Take the e4 pawn with your queen, tuck it away on a5, then develop Nf6, c6, Bf5 and e6 and castle.', watch: 'Do not move the queen again and again. Develop your minor pieces first.' },
  'b-twoknights': { plan: 'Develop both knights, castle with ...Be7 and ...O-O, then break in the center with ...d5 at the right moment.', watch: 'The f7 square is a target. Keep it protected while your king is still in the center.' },
  'b-caro': { plan: 'Support ...d5 with ...c6, trade the center pawn, get your light bishop out to f5 or g4 before ...e6, then castle.', watch: 'Do not lock in the light bishop with ...e6 before it has come out.' },
  'b-qgd': { plan: 'Keep a firm pawn on d5 with ...e6, develop Nf6 and Be7, castle, then free your game with ...c5 or ...e5.', watch: 'Your light bishop is hard to develop. Plan ...b6 and ...Bb7, or the ...c5 break.' },
  'b-slav': { plan: 'Support d5 with ...c6 and get your light bishop to f5 before playing ...e6. Only take on c4 if you can keep the pawn safe.', watch: 'Do not lock the bishop in with ...e6 before it is out.' },
  'b-french': { plan: 'Build a pawn chain with ...e6 and ...d5 and hit White\'s center with ...c5. Work out how to free your light bishop.', watch: 'The bishop on c8 can feel bad. Plan ...b6 or ...c5 early.' },
  'b-najdorf': { plan: 'Fight for the center with ...cxd4, play ...a6 to stop pieces landing on b5, then ...e5 or ...e6 and counter-attack.', watch: 'White often attacks your king. Know where it is safest before lines open.' },
  'w-vienna': { plan: 'Develop with Nc3, then strike with f4 to open the f-file and the center. Castle soon so your king is safe.', watch: 'After ...d5 and ...Nxe4, do not rush: develop your pieces and keep an eye on the e4 knight.' },
  'w-fourknights': { plan: 'Develop all four minor pieces, pin the c6 knight with Bb5, castle and then play d3 and Bg5 to add pressure.', watch: 'Watch for ...Nd4 ideas and keep your pieces protected.' },
  'w-colle': { plan: 'Build the pawn pair d4 and e3, develop Nf3, Bd3 and Nbd2, castle, then push e4 to open the game for your pieces.', watch: 'If Black plays ...c5 early, be ready to trade on c5 and then take space with e4.' },
  'w-alapin': { plan: 'Play c3 and d4 to take the center. Trade off Black\'s center pawn, develop calmly and castle.', watch: 'Do not let Black take your d4 pawn without a plan. Support it with Nf3 and the c3 pawn.' },
  'w-catalan': { plan: 'Fianchetto with g3 and Bg2, castle, and press on the queenside and the long diagonal. Win the c4 pawn back at a good moment.', watch: 'Do not hurry to recapture on c4. Make sure your pieces are developed first.' },
  'w-caroadv': { plan: 'Gain space with e5, develop Nf3, Be2 and Be3, and use your space edge. Support the d4 pawn.', watch: 'Black attacks your pawn chain with ...c5. Keep d4 protected and avoid weakening your king.' },
  'b-philidor': { plan: 'Hold e5 with ...d6, develop Nf6 and Nbd7, castle, and wait for a good moment to break with ...exd4 or ...c6.', watch: 'Your position is a bit cramped. Do not get squeezed: find the right time to free it with a pawn break.' },
  'b-petrov': { plan: 'Counter-attack with ...Nf6, win the e4 pawn back with ...Nxe4, then play ...d5 to get an equal center.', watch: 'Do not take on e4 too early. Play ...d6 first so the knight is safe.' },
  'b-qga': { plan: 'Take the pawn, then give it back at the right moment while you develop and play ...c5 and ...a6 for freedom.', watch: 'If you try to keep the extra pawn at all costs, White gets a big center and strong play.' },
  'b-pirc': { plan: 'Let White build a big center, fianchetto your bishop, castle, then strike with ...c5 or ...e5 and pressure the center.', watch: 'White may attack your king with pawns. Know when to counter in the center.' },
  'b-dutch': { plan: 'Take control of e4 with ...f5, develop Nf6 and Be7, castle early, and prepare ...d6 and ...Qe8.', watch: 'The f5 pawn weakens your king and the e6 pawn. Castle quickly and avoid early adventures.' },
  'b-nimzo': { plan: 'Pin the c3 knight, fight for e4, castle and decide when to give up the bishop pair for a better structure.', watch: 'Do not trade your bishop on c3 without a reason. Make sure the doubled pawns really help you.' },
  'b-grunfeld': { plan: 'Allow White a big center, then undermine it with ...Nxc3, ...Bg7 and ...c5, using your active pieces.', watch: 'White\'s center is strong. If you do not pressure it, you get squeezed.' },
  'b-kid': { plan: 'Let White build a big center, castle, then hit it with ...e5 or ...c5 and attack on the kingside.', watch: 'If you play too slowly, White can storm you on the queenside. Keep your own counterplay going.' },
};

export const REPERTOIRE = [
  // ---------- playing White ----------
  {
    id: 'w-italian', color: 'w', level: 'beginner', style: 'Classical', name: 'Italian Game: Giuoco Pianissimo', eco: 'C54',
    blurb: 'Develop fast, aim your bishop at the weak f7 square, castle early. Simple plans and lots of tactics to spot.',
    moves: L('e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'),
  },
  {
    id: 'w-london', color: 'w', level: 'beginner', style: 'Solid', name: 'London System', eco: 'D02',
    blurb: 'Almost the same setup against everything: pawns on d4 and e3, bishop out to f4. Very little theory to memorize.',
    moves: L('d4 d5 Nf3 Nf6 Bf4 e6 e3 Bd6 Bg3 O-O Nbd2 c5 c3 Nc6'),
  },
  {
    id: 'w-scotch', color: 'w', level: 'improving', style: 'Open', name: 'Scotch Game: Mieses Variation', eco: 'C45',
    blurb: 'Open the center at once and trade pawns. You get space and active pieces, and the plans are easy to follow.',
    moves: L('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4'),
  },
  {
    id: 'w-ruy', color: 'w', level: 'improving', style: 'Strategic', name: 'Ruy Lopez: Closed', eco: 'C92',
    blurb: 'The classic. Your bishop pressures the knight that guards e5. Slower and strategic, with a lot of history to learn from.',
    moves: L('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3'),
  },
  {
    id: 'w-qg', color: 'w', level: 'improving', style: 'Classical', name: "Queen's Gambit (Black declines)", eco: 'D58',
    blurb: 'Offer a pawn to pull Black\'s center pawn away. In this line Black declines with ...e6. If Black takes the pawn instead (accepts), you win it back and own the center.',
    moves: L('d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6'),
  },
  {
    id: 'w-english', color: 'w', level: 'club', style: 'Flexible', name: 'English Opening: Four Knights, Fianchetto', eco: 'A29',
    blurb: 'Fight for the center from the side with 1.c4. Flexible, so you choose the plan after seeing Black\'s setup.',
    moves: L('c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7'),
  },

  // ---------- playing Black ----------
  {
    id: 'b-scandi', color: 'b', level: 'beginner', style: 'Simple', name: 'Scandinavian Defense: Main Line', eco: 'B01',
    blurb: 'Take the e4 pawn straight away with your queen. A clear plan: develop, castle, and use your bishop before playing ...e6.',
    moves: L('e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6'),
  },
  {
    id: 'b-twoknights', color: 'b', level: 'beginner', style: 'Classical', name: "Two Knights Defense: Modern Bishop's Opening", eco: 'C55',
    blurb: 'Bring both knights out quickly and keep the position solid. Good practice in developing pieces safely.',
    moves: L('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6'),
  },
  {
    id: 'b-caro', color: 'b', level: 'beginner', style: 'Solid', name: 'Caro-Kann Defense: Classical', eco: 'B19',
    blurb: 'A sturdy answer to 1.e4. Fight for the center with pawns, get your light bishop out early, and keep your king safe.',
    moves: L('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7'),
  },
  {
    id: 'b-qgd', color: 'b', level: 'improving', style: 'Solid', name: "Queen's Gambit Declined: Tartakower", eco: 'D58',
    blurb: 'Keep a firm pawn on d5 and develop calmly. A rock-solid reply to 1.d4 that is hard to crack.',
    moves: L('d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6'),
  },
  {
    id: 'b-slav', color: 'b', level: 'improving', style: 'Solid', name: 'Slav Defense: Czech, Classical', eco: 'D18',
    blurb: 'Like the Queen\'s Gambit Declined, but your light bishop gets out first. Solid, with good chances to win material back.',
    moves: L('d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4'),
  },
  {
    id: 'b-french', color: 'b', level: 'improving', style: 'Strategic', name: 'French Defense: Classical, Steinitz', eco: 'C14',
    blurb: 'Build a pawn chain and hit White\'s center from behind it. Your light bishop can feel boxed in, so learn how to free it.',
    moves: L('e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O'),
  },
  {
    id: 'b-najdorf', color: 'b', level: 'club', style: 'Sharp', name: 'Sicilian Najdorf: English Attack', eco: 'B90',
    blurb: 'The fighting choice: unbalanced positions where both sides attack. Lots of theory, best once you enjoy tactics.',
    moves: L('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6'),
  },
  {
    id: 'b-kid', color: 'b', level: 'club', style: 'Sharp', name: "King's Indian Defense: Orthodox", eco: 'E97',
    blurb: 'Let White build a big center, then attack it with pieces and pawn breaks. Rich plans, but sharp if you slip.',
    moves: L('d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7'),
  },

  // ---------- more openings playing White ----------
  {
    id: 'w-vienna', color: 'w', level: 'beginner', style: 'Attacking', name: 'Vienna Game: Vienna Gambit', eco: 'C29',
    blurb: 'Develop your knight to c3, then strike with f4. You get a fast, open game and real chances to attack.',
    moves: L('e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3 f5'),
  },
  {
    id: 'w-fourknights', color: 'w', level: 'beginner', style: 'Classical', name: 'Four Knights Game: Spanish Variation', eco: 'C49',
    blurb: 'Bring out both knights, then pin the knight on c6 with your bishop. A solid way to learn good development.',
    moves: L('e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6 Bg5 Bxc3 bxc3 Qe7'),
  },
  {
    id: 'w-colle', color: 'w', level: 'beginner', style: 'Solid', name: "Queen's Pawn Game: Colle System", eco: 'D05',
    blurb: 'A simple setup: pawns on d4 and e3, knight on f3, bishop on d3. Then push e4 at the right moment.',
    moves: L('d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6 Nbd2 Bd6 O-O O-O dxc5 Bxc5 e4'),
  },
  {
    id: 'w-alapin', color: 'w', level: 'improving', style: 'Solid', name: 'Sicilian Defense: Alapin', eco: 'B22',
    blurb: 'Against the Sicilian, play c3 and d4 to build a big center instead of walking into heavy theory.',
    moves: L('e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Be2 Nc6 O-O Be7'),
  },
  {
    id: 'w-catalan', color: 'w', level: 'improving', style: 'Strategic', name: 'Catalan Opening: Open Defense', eco: 'E05',
    blurb: 'Fianchetto your bishop on g2 so it pressures the long diagonal and the queenside. Patient, positional play.',
    moves: L('d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7'),
  },
  {
    id: 'w-caroadv', color: 'w', level: 'improving', style: 'Space', name: 'Caro-Kann Defense: Advance Variation', eco: 'B12',
    blurb: 'Against the Caro-Kann, push e5 to gain space and cramp Black. Know how to support the pawn chain.',
    moves: L('e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 cxd4 Nxd4 Ne7 Nd2 Nbc6'),
  },

  // ---------- more openings playing Black ----------
  {
    id: 'b-philidor', color: 'b', level: 'beginner', style: 'Solid', name: 'Philidor Defense: Hanham Variation', eco: 'C41',
    blurb: 'Hold the e5 pawn with ...d6 and build a compact, safe position. Easy to learn, hard to crush.',
    moves: L('e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7 O-O O-O Qe2 c6 a4 Qc7'),
  },
  {
    id: 'b-petrov', color: 'b', level: 'improving', style: 'Solid', name: 'Petrov Defense: Classical Attack', eco: 'C42',
    blurb: 'Answer 1.e4 e5 2.Nf3 by counter-attacking with ...Nf6. Sound, symmetrical and drawish if you want safety.',
    moves: L('e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7 c4 Nb4'),
  },
  {
    id: 'b-qga', color: 'b', level: 'improving', style: 'Open', name: "Queen's Gambit Accepted: Classical Defense", eco: 'D28',
    blurb: 'Take the pawn on c4, give it back at the right moment, and get free piece play. Do not try to hold the pawn.',
    moves: L('d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 Qe2 b5 Bb3 Nc6'),
  },
  {
    id: 'b-pirc', color: 'b', level: 'improving', style: 'Flexible', name: 'Pirc Defense: Classical Variation', eco: 'B08',
    blurb: 'Let White take the center, then attack it with your fianchettoed bishop and ...c5 or ...e5 breaks.',
    moves: L('e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O Bg4 Be3 Nc6'),
  },
  {
    id: 'b-dutch', color: 'b', level: 'improving', style: 'Aggressive', name: 'Dutch Defense: Classical Variation', eco: 'A96',
    blurb: 'Fight for e4 straight away with ...f5. It gives you kingside chances but weakens your king, so castle early.',
    moves: L('d4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6'),
  },
  {
    id: 'b-nimzo', color: 'b', level: 'club', style: 'Strategic', name: 'Nimzo-Indian Defense: Normal Variation', eco: 'E59',
    blurb: 'Pin the knight on c3, fight for e4 and decide when to give up the bishop for the knight to damage White\'s pawns.',
    moves: L('d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7'),
  },
  {
    id: 'b-grunfeld', color: 'b', level: 'club', style: 'Dynamic', name: 'Grünfeld Defense: Exchange Variation', eco: 'D85',
    blurb: 'Let White build a big center, then attack it with pieces and ...c5. White gets space, you get activity.',
    moves: L('d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Be3 Qa5'),
  },
];

for (const r of REPERTOIRE) Object.assign(r, NOTES[r.id] || {});
