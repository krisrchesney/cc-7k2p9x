# Chess Coach

A chess teaching app that runs entirely in the browser. Play bots from beginner to maximum strength, get a label on every move, learn openings, and practice opening lines. No account and no server of its own.

## What it does

- **Play a bot** at eight levels, from Beginner to Maximum, using Stockfish compiled to WebAssembly. The weaker levels pick from the engine's top moves, so they make believable slips instead of random blunders.
- **Move feedback**: every move you make is labeled best, good, inaccuracy, mistake or blunder, based on how far it is from the best move available at that moment, in pawns (best: within 0.3, good: within 0.7, inaccuracy: within 1.3, mistake: within 2.5, otherwise blunder). That holds whether you are winning, level or losing. If you are still far ahead after a move, it is never called worse than an inaccuracy, and a slower way to a forced mate is Good, not Best.
- **Explanations**: for mistakes it lists exact facts (a piece left hanging, the opponent's best reply, material lost, what the engine wanted).
- **Hints**: a nudge first, then the exact move. **Take-back** to retry a move.
- **Move timer**: time on this move and in the game, with no time limit (can be turned off in Settings).
- **Stalemate help**: a warning before a move that would stalemate you while you are winning, and a plain explanation (a stalemate is a draw, not a win).
- **Openings**: the opening name shows as you play. Book moves are checked by the engine (agrees, playable, disagrees).
- **Practice The Openings**: 27 hand-picked openings grouped by color and skill level, plus all 3,800+ named openings. Practise the main line, or let the opponent vary with sound replies from the opening book, then play on against a bot from where the book ends.
- **Spaced review**: each opening card shows when it is next due. A clean run (finished, no slips, no hints, no change of line) pushes the review out 1, 3, 7, 14, then 30 days. A run with slips repeats the same gap, and giving up resets it. Openings that are due appear in a "Time to review" box at the top.
- **Review a finished game** from a PGN or a chess.com username (games against people only; chess.com does not list bot games). Your own games are listed with filters for result, colour, opening and bot, and each row shows both openings and how long the game stayed in the book.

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

## Fair play

Use this for practice against the bot and for reviewing finished games. Using an engine or hints during a live game on chess.com or another site breaks their fair-play rules.

## Credits and licences

This project is released under the GNU GPL v3 (see `LICENSE`), partly because it bundles Stockfish.js.

- [Stockfish.js](https://github.com/nmrugg/stockfish.js) by Chess.com / nmrugg, built on [Stockfish](https://stockfishchess.org/): GPL v3. Files in `vendor/`.
- [chess.js](https://github.com/jhlywa/chess.js) by Jeff Hlywa: BSD 2-Clause. `vendor/chess.js`.
- Opening names and lines from the [Lichess chess-openings](https://github.com/lichess-org/chess-openings) list: CC0 (public domain). `data/`. The files were renamed from `.tsv` to `.txt` with the content unchanged.
- Fonts (Inter, Space Grotesk) load from Google Fonts, so your browser contacts Google when the page opens.

## About the bot ratings

The five weaker levels pick among the engine's top moves with some randomness, so they make believable slips. Most of the time (75 to 95%, depending on the level) they also check that a move does not simply hand over material, and drop moves that do, so their mistakes look like oversights rather than random giveaways. They also take an obvious free capture (a piece or pawn they can win for nothing, with no trap) about 90 to 95% of the time, so they do not walk past a hanging piece. The bot levels were measured by playing them against each other (`tools/calibrate.html`, 8 to 10 games per pairing) and fitting a scale with the Club level fixed at 1470. They rank the levels reliably but are relative to this app, not chess.com or FIDE ratings. The ranges shown next to each level (for example Casual, about 900 to 1100) are rough guesses at a chess.com-style rating, not official numbers.
