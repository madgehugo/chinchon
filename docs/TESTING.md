# Testing and benchmarks

[Back to the README](../README.md)

## Testing

You need [Node.js](https://nodejs.org) for the tools. Run these from the repo root.

```bash
node tools/stress.js 20           # play random games on both decks, check no card is lost; ~seconds
node tools/stress.js 20 --seed 7  # ...the same games every time: a failure prints the seed that repeats it
node tools/properties.js          # what must be true of every hand, tried on thousands of random ones (needs: npm install); ~seconds
node tools/bench.js 1600 smart greedy             # compare two CPU settings
node tools/bench.js 3200 smart "smart:takeMargin=-1"   # try a SMART override against the default
node tools/gamebench.js 4000 hard medium 40 4 --jobs 8   # whole games: one A against three B, on 8 CPU cores
node tools/gamebench.js 1200 planner finish 40 2 --reshuffles 2 --layoff auto --jobs 8   # with the browser's default rules
node tools/runbench.js 1500 --jobs 8            # runs of "Abuela Takes No Prisoners" played by a bot: share won per table and per run
node tools/runbench.js 480 --rivals --jobs 8    # ...how often each rival is beaten at each table, on the same shuffles
node tools/runbench.js 480 --rivals --usual --jobs 8   # ...with everybody's usual rule at every table: compare these to sort rivals into groups
node tools/runbench.js 300 --charms --jobs 8    # ...and what each charm is worth, on the same shuffles with and without it
node tools/runbench.js 160 --pairs --jobs 8     # ...what each pair of charms is worth
node tools/runbench.js 1500 --level 3 --jobs 8  # ...and any of these at a stricter level (0 to 5)
node tools/runbench.js 1500 --pool starting --grudge --prefer siesta,umbrella --jobs 8   # ...with the ten charms of a new player, and with grudges
node tools/waiting.js prepare 1200 --jobs 8 && node tools/waiting.js measure 1300 --jobs 8   # when waiting is right with The Pot (~1 hour)
node tools/runbench.js 1600 --last planner,finish --jobs 8   # ...and how well each strategy plays as La Abuela, at the last table
node tools/bench.js 3200 finish smart 48 --reshuffles 2   # 48-card deck, at most 2 reshuffles (gamebench: also --rounds, --reentries)
node tools/bench.js 6400 "hard:takeMargin=1.5" hard --players 2 --jobs 8   # a 1v1 table (default 4 players)
npm install && npx playwright install chromium    # once, for the browser tests
cd server && npm install && cd ..  # once, for the online tests (the server's one library)
npm run test:browser              # title screen, phone feel (dropping cards on the pile, the wait before the results, Android's back button), drag, touch, results panel, laying off, 1-3 CPU layouts, 11 screen sizes, phone layout, animations, language switch, toasts and sound, resume, undo, runs and the counting of their points, the rivals who guard and steal, tutorial, offline, store app, online, feedback
cd server && npm test             # the online server: whole games, the hidden-card check, disconnects, limits
npm run test:browser -- undo resume   # ...only these; --jobs N: how many at a time (half the CPU cores if you do not say)
node tests/browser/layout.js <dir>  # only the screen sizes; saves a picture of each case in <dir> (about a thousand, two minutes; without <dir> none, seven seconds)
node tools/make_icons.js          # after changing icon.svg: redraws icons/*.png and the app/ icons (commit them)
```

* **On GitHub** (`.github/workflows/test.yml`): every push to `main` and every pull request runs the stress test, the
  server tests and the browser tests. The results are in the repo's Actions tab (or `gh run list`). The site is
  only published once they have all passed.
* Unit tests in `tests.js` run every time the page loads from disk or localhost (or with `?test` in the address,
  e.g. on GitHub Pages; `DEVELOPING` in `start.js`), but not for players; open the console (F12) and look for
  "All ... tests passed" or "TEST FAILED: ...". Each browser test prints `ok` or `FAIL` per check and exits
  with an error if any check failed.
* `tests/browser/all.js` (`npm run test:browser`) runs every file in that folder, several at a time, in about a minute, and prints what each one said when it is done.
  A new test needs no entry there. Each is a process with a browser of its own; one that needs a server takes a free port. What keeps them quick: no pictures that nobody looks at, reduced motion
  where the movement is not what is tested, and no long games in one `page.evaluate` with animations on (none can finish meanwhile, so they pile up).
* `bench.js` rotates seats and the starting player, and plays every deal twice from the same seeded shuffle with the two
  sides in swapped seats ("duplicate dealing"), so both sides get identical cards. `<rounds>` counts plays (3200 = 1600
  deals). It prints a standard error computed from the per-deal differences; differences under about two standard
  errors are noise. Use at least 1,600 rounds. `--jobs N` splits the deals over N processes, with exactly the same
  result, only faster.
* The shuffle uses `random` in `rules.js` and the easy/medium mistake rolls use a separate `decisionRandom`; both are
  `Math.random` in the browser. The benchmark swaps in two seeded generators (`makeSeededRandom`), so runs are exactly
  repeatable and a different decision can never change a later shuffle.
* **Noise control:** `smart smart` with duplicate dealing is always exactly 0, so use `node tools/bench.js 3200 smart smart --control`
  instead. It plays the two halves of each deal on independent deals (no pairing) and shows the noise a plain comparison
  would have (about 0.21 at 3200 plays). Its difference should be within about two standard errors of 0. Changing `SEED`
  in `bench.js` also shows how much a result moves.
* `bench.js` scores single rounds with every total at 0, so it cannot see anything that depends on the game score
  (elimination, re-entry, playing safe near 100). `gamebench.js` plays whole games with the real scoring and counts
  wins. It seats ONE player A against a field of B's, because two A's at one table act as a team (one A going out can
  still knock a B out for the other). Each deal is played with A in every seat, so a fair share is exactly 1/players
  (25% with 4 players); `--control` gives the noise level (about 0.7 percentage points at 4,000 games, 0.3-0.4 paired).
  4,000 games take about 5 minutes with `--jobs 8`.
* `stress.js` takes everything that is left to chance from one seed, a new one every time, so that it keeps finding new games. It prints it: with `--seed` and the same
  number of games, the same games are played again. That holds only for the same code: after a change the same seed gives other games, so a bug that was found this way also gets a test in `tests.js`.
* `properties.js` compares `rules.js` with a plain, slow way to work out the same answers (melds, points, Chinchón, closing, laying off, the points of a round), on random hands and random rules. The library
  fast-check (like Hypothesis in Python) makes the hands, and reduces one that fails to about the smallest that still does. It is a development dependency: the game does not use it. A new rule that changes
  melds, points or closing belongs in `someRules` there, and in the slow way.
* `stress.js` plays every other game with several human seats (as online), whose players sometimes go away and come
  back, and tries moves that are not allowed (which must change nothing). Each person presses Next round in a random
  order, and the round must not start before the last one has.
* `stress.js` also saves and restores the game at random moments (through JSON, as the browser does) and keeps playing
  from the copy, so a field that does not survive saving shows up there.
* `stress.js` undoes moves at random in the games with one human, normally or as in Practice mode, also part-way through a CPU's turn,
  and checks that the game is then exactly as it was, with no CPU about to move.
* `stress.js` plays every fifth game by other rules (`OTHER_RULES` there), to check that nothing assumes the default ones, and
  another fifth with random charms for every player. It also plays whole runs, with saves and restores at the choice of a charm, some of the charms unlocked, and grudges to spend in every other run.
* `runbench.js` can try out a change to the design without editing `run.js` (`--start`, `--you`, `--rival`, `--prefer`, `--pool`, `--pot`; see the
  top of the file). Do not judge a charm by the results of whoever owns it: they have already won tables. `--charms` compares fairly.
  `--seed N` gives other shuffles: use it to check a result on deals it was not chosen on.
* After changing `ui.js` (or the other screen files) or `style.css`, run the browser tests and check the page at phone width (about 390px), in both
  languages (Spanish labels are longer). `tools/stress.js` does not depend on any text: it reads `state.roundResult`.
