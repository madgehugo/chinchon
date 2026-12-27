# Making `hand_values.js`

The hard CPUs (`planner` in `ai.js`) judge a hand by numbers worked out beforehand. The game never
needs this folder; it is here so that the numbers can be made again, for instance after a change to
the rules (`maxUnmatchedToClose` or `closeBonus` in `DEFAULT_RULES`, the points of a card...). `solve.c` has its own
short copy of the rules, so change them there too.

1. `solve.c` works out what every 7-card hand is worth on every turn, by dynamic programming, and
   writes a sample of the answers. Needs a C compiler and about 6 GB of memory for the 48-card deck.
2. `fit.py` fits a small neural network to the sample and writes `hand_values.js`. Needs NumPy.

```bash
cd tools/train
mkdir -p data                                    # git-ignored: about 600 MB
clang -O3 -march=native -DNV=10 -o data/solve40 solve.c -lm
clang -O3 -march=native -DNV=12 -o data/solve48 solve.c -lm
for deck in 40 48; do                            # players, weight of the others, trust in offer odds, passes
  data/solve$deck 2 1   0.15 3 data/d${deck}_2
  data/solve$deck 3 1.5 0.6  3 data/d${deck}_3
  data/solve$deck 4 1.5 0.8  3 data/d${deck}_4
done
python3 fit.py data ../../hand_values.js
```

Then measure it: `node tools/gamebench.js 4000 planner finish 40 2 --jobs 8` (and with 3 and 4 players,
and deck 48). How the settings were chosen is in `CPU_EXPERIMENTS.md`.
