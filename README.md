# Chess Coach

A chess teaching app that runs entirely in the browser. Play bots from beginner to maximum strength, get a label on every move, learn openings, and practice opening lines. No account and no server of its own.

## What it does

- **Play a bot** at eight levels, from Beginner to Maximum, using Stockfish compiled to WebAssembly. The weaker levels are fitted to how real Lichess players of that rating play: believable slips, free captures taken, and openings chosen the way real players choose them.
- **Opening traps** (Openings tab): eight classic traps, each with a step-by-step explanation, a "spot it" test from the victim's side and a "set it" test from the trapper's side. Every line is checked for legality, and the key claims were checked with the engine.
- **Finish tab**: ending drills against the engine. Win a won ending fast (queen, rook, two rooks, king and pawn, with the best possible number of moves shown), hold a draw by keeping the opposition, and find the mate without stalemating.
- **Midgame tab**: eight short lessons (the 3-second check, loose pieces, piece activity, king safety, winning, being behind, plans, trades) and practice positions taken from real games, where the engine checks your answer.
- **Puzzles** (Midgame and Finish tabs): about 750 puzzles from the Lichess puzzle database (CC0), grouped by theme (forks, pins, free pieces, keep the advantage, save the game, mates, pawn and rook endings and more). Built by tools/build_puzzles.py from the start of the database file. The Midgame lessons quote numbers measured on Lichess games by tools/mine_struggles.py.
- **Spot the threat** (Midgame tab): before solving a defensive puzzle you say what the opponent would play if it were their turn again (the engine checks you), because most real middlegame blunders miss a threat, not a hanging piece. Puzzle trainers also list the themes you miss most.
- **Strategy challenges** (Midgame > Strategy): castle, take the open file, knight outposts, passed pawns, attack weak pawns. Each has a short lesson, then real quiet positions where you play the move and the engine judges it (about as good as the best move is accepted). tools/build_strategy_challenges.py keeps only positions where nobody has a free capture and the engine's top move is clearly the idea; the Lessons link to the matching challenges.
- **Players**: the app asks who is playing before anything opens, and every game, puzzle result, track, level, streak and setting is saved under that name (store.js redirects the app's saved data per player). Several people can share a device. Switch player from the Player chip or Settings. Theme, light/dark and sound stay per device. Progress saved before players existed is adopted by the first name entered.
- **King and pawn** (Finish > King and pawn): the opposition, holding the draw by taking it, the rule of the square, and "king first, not the pawn". 19 challenges built by tools/build_pawn_lessons.py and tools/assemble_pawn_lessons.py from random positions checked against the endgame tablebase; the accepted moves are exactly the tablebase's winning (or drawing) moves.
- **Puzzles that explain themselves**: pexplain.js works out, from the position, what to look for before you move and why the answer works after (the fork's two targets, the pin and what is behind it, the unprotected piece, the threat being stopped, the final mate). A wrong move gets a reason when there is one. Track puzzles come from the full Lichess puzzle database (6.2 million puzzles, public domain): tools/add_clean_puzzles.py keeps popular puzzles that carry one idea only, on a real but not crowded board; the browser then runs pexplain.js over them and tools/pick_clean.py keeps only those where the code recognizes the idea (a trade is not a fork, and endings must have a specific explanation); tools/build_tracks.py climbs from about 850 to 2100. Queen, rook and pawn ending puzzles are also checked against the Lichess endgame tablebase (tools/tb_annotate.py, exact for 7 pieces or fewer): a puzzle is kept only if its first move is tablebase-optimal, and the explanation says whether the position is a win or a draw, that it is the only move, and the mate distance.
- **Game feel**: pieces slide and land with a flash, a check shows a red glow, a mate drops the king, a wrong try shakes the board, and a solve throws confetti. Sounds are synthesized (move, capture, check, mate, win) and can be turned off with the Sound chip in the bar at the top of Midgame and Finish. Every puzzle says which side you play. Tracks climb from about 850 to about 2100 rated; tools/add_hard_puzzles.py added the harder puzzles.
- **Game feel**: the bot's (and each puzzle opponent's) move is shown slowly and clearly: a short pause, the square it leaves flashes, the piece lifts and glides, an arrow marks the path, and the landing square flashes. Winning a game, clearing a track, leveling up or earning a badge sets off full-screen confetti. In puzzles, a move other than the book answer is accepted if the engine rates it about as good, or, in Free pieces, as a safe capture that still wins material.
- **Themes and light/dark** (whole app): the gear in the header opens Settings, where you pick a look (Classic, Fantasy, Minecraft style, Mario style or Sci-Fi) and, separately, light, dark or match-my-device. The sun/moon button in the header flips light and dark quickly. Every look comes in both modes. In the four game looks the Midgame and Finish tracks are drawn as a scene (an inked travel map, a block world, a side-scrolling level, a star map) with the six level tiles on it; the scene turns to night, day or blueprint with the mode. Both choices are saved on this device.
- **Tracks** (Midgame and Finish tabs): each track teaches one idea in six puzzles, from obvious to hard (forks, pins, back-rank mates, a mate-in-1-2-3 ladder and more). Finishing a level unlocks the next, with up to 3 stars per level. Built by tools/build_tracks.py from the Lichess puzzle sample into data/tracks.json.
- **Levels, streaks and badges** (Midgame and Finish tabs): every solved puzzle or finished drill earns XP. You level up (Pawn to King), keep a daily streak, get a daily goal of 5 and unlock badges. Drills show up to 3 stars. Stored on this device only and included in the profile backup.
- **Practice log** (Review tab): the Traps, Finish, Midgame and puzzle trainers keep a private record of each attempt (what you tried, wrong moves, hints, time, result). It stays on this device, can be downloaded as a file, and is included in the profile backup.
- **Move feedback**: every move you make is labeled best, good, inaccuracy, mistake or blunder, based on how far it is from the best move available at that moment, in pawns (best: the top move or within 0.1, good: within 0.7, inaccuracy: within 1.3, mistake: within 2.5, otherwise blunder). If you are still about 5 pawns or more ahead after a move, it is Good however far it is from the best, because the win is not in doubt. A slower way to a forced mate is Good, not Best.
- **Explanations**: for mistakes it lists exact facts (a piece left hanging, the opponent's best reply, material lost, what the engine wanted).
- **Hints**: a nudge first, then the exact move. **Take-back** to retry a move.
- **Move timer**: time on this move and in the game, with no time limit (can be turned off in Settings).
- **Stalemate help**: a warning before a move that would stalemate you while you are winning, and a plain explanation (a stalemate is a draw, not a win).
- **Openings**: the opening name shows as you play. Book moves are checked by the engine (agrees, playable, disagrees).
- **Practice The Openings**: 27 hand-picked openings grouped by color and skill level, plus all 3,800+ named openings. Practice the main line, or let the opponent vary with sound replies from the opening book, then play on against a bot from where the book ends.
- **Spaced review**: each opening card shows when it is next due. A clean run (finished, no slips, no hints, no change of line) pushes the review out 1, 3, 7, 14, then 30 days. A run with slips repeats the same gap, and giving up resets it. Openings that are due appear in a "Time to review" box at the top.
- **Review a finished game** from a PGN or a chess.com username (games against people only; chess.com does not list bot games). Your own games are listed with filters for result, color, opening and bot, and each row shows both openings and how long the game stayed in the book.

## Your data stays on your device

There are no accounts and nothing is uploaded. Your name, settings, games and opening practice are stored in this browser only (local storage). They can be lost if you clear browser data, use a private tab, or switch phones.

- **Back up my profile** (Review tab) saves one `.json` file with your name, settings, games and opening practice.
- **Import a backup** adds the games from such a file to this device (nothing is deleted) and can also restore the settings. It reads the older "Download all my games" files too.
- The app asks the browser to protect its storage, and reminds you when a backup is due. Up to 100 games are kept on a device.

## Run it yourself

You need only Python 3 (no build step):

```
python serve.py
```

Then open http://localhost:8765/index.html. The page must be served over HTTP; opening `index.html` as a file will not load the engine. Add `--lan` to let other devices on your home network connect.

## Use it on a phone with no wifi

Open the page once while online, then add it to the home screen ("Add to Home screen" or "Install app" in the browser menu). The first visit saves every file the app needs (about 4 MB, mostly the Stockfish engine), so after that it opens and plays with no internet. Move feedback, the bots, opening practice and your history all work offline. Importing games by chess.com username and any Claude-written explanations need internet. The fonts fall back to your device's own fonts offline.

Note for iPhone: Safari can clear a site's saved files if it is not opened for several weeks, so keep a backup of your profile (see above).

## Fair play

Use this for practice against the bot and for reviewing finished games. Using an engine or hints during a live game on chess.com or another site breaks their fair-play rules.

## Credits and licences

This project is released under the GNU GPL v3 (see `LICENSE`), partly because it bundles Stockfish.js.

- [Stockfish.js](https://github.com/nmrugg/stockfish.js) by Chess.com / nmrugg, built on [Stockfish](https://stockfishchess.org/): GPL v3. Files in `vendor/`.
- [chess.js](https://github.com/jhlywa/chess.js) by Jeff Hlywa: BSD 2-Clause. `vendor/chess.js`.
- Opening names and lines from the [Lichess chess-openings](https://github.com/lichess-org/chess-openings) list: CC0 (public domain). `data/`. The files were renamed from `.tsv` to `.txt` with the content unchanged.
- Game statistics and opening choices come from the [Lichess open database](https://database.lichess.org/) (CC0, public domain); only aggregate counts are stored here (`data/openings-human/`).
- Fonts (Inter, Space Grotesk) load from Google Fonts, so your browser contacts Google when the page opens.

## About the bot levels

The five human-like levels (Beginner to Improver) are fitted to real players. I measured 322,000 rated games from the [Lichess open database](https://database.lichess.org/) (blitz, rapid and classical, October 2026, players of similar rating) and scored 24,000 of them with Lichess's own engine evaluations. For each rating band that gives an average loss per move, how often a move is much worse than the best one, and how often a free capture is taken. Each level's settings (`human` in `play.js`) were searched so the bot's numbers match one band on about 3,000 real positions, using `tools/tunedata.js`. The bot picks among the engine's top moves, almost always avoids simply handing material away (`care`), almost always takes an obvious free capture (`grab`), and now and then slips (`slip`), which is how real players make the occasional bigger mistake. The first moves come from tables of what real players of that band chose (`data/openings-human/`).

- **Ranges are Lichess ratings.** Lichess and chess.com ratings differ, and the fit is approximate: it matches how often a player makes mistakes, not how well they plan. Club and Strong are Stockfish's own strength limiter, so their ranges come from how their error rates compare with the bands.
- **Self-play is harsher than real games.** Bots playing each other reach messier, more one-sided positions than real games, so measured by self-play they make more mistakes than the bands they were fitted to.
- **The level order is checked by play.** Levels were played against each other (`tools/roundrobin.js`, 16 games per pairing) to set the relative `rating` used for the progress rating. That scale is relative to this app: it is not a Lichess, chess.com or FIDE rating.
- **Only counts are kept.** The repository holds aggregate counts, never games, player names or game ids. The tools that produced them are in `tools/` (`lichess_sample.py`, `build_openings.py`, `sample_positions.py`, `tunedata.js`, `measure.js`, `roundrobin.js`).
