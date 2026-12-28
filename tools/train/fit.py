"""Fit the small neural network behind the "planner" strategy, and write hand_values.js.

    python3 fit.py <folder with solve.c's output> <hand_values.js>
    python3 fit.py <folder> <abuela_values.js> --abuela        (La Abuela's own values: 40 cards, 2 players)

solve.c worked out what every hand is worth on every turn; that table is far too big for a web
page. This fits a network with about 1,000 coefficients to a sample of it, separately for each
deck, by gradient descent (Adam), and writes the coefficients as JavaScript. Needs only NumPy.

The network (computeSignals and handValue in ai.js do the same sum in JavaScript):
    x[s]     which numbers I hold in suit s (0/1), for the 4 suits
    layer 1  u = sum over suits of relu(x[s] @ A + (x[1]+...+x[4]) @ B + b)
    layer 2  w = relu([u, points] @ C + d)
    output   w @ R[g] + al[g] * points + be[g]     (g = number of players and own turn)
"""
import sys
from pathlib import Path

import numpy as np

H1, H2 = 16, 12          # sizes of the two layers (8 to 48 were tried: bigger ones did not play better)
TURNS = 12               # as in solve.c
PLAYERS = (2, 3, 4)
NAME = "d"               # solve.c's files are called d40_2.bin and so on; La Abuela's abuela40_2.bin
GROUPS = len(PLAYERS) * TURNS
EPOCHS, BATCH, RATE = 3, 4096, 4e-3
CHINCHON = 200           # solve.c's mark for a Chinchón: handled apart in ai.js, so left out here
SAMPLE = np.dtype([("hand", "<u8"), ("value", "<f4"), ("turn", "u1"), ("players", "u1"), ("points", "u1"), ("unused", "u1")])


def relu(x):
    return np.maximum(x, 0)


def load(folder, cards, rng):
    data = np.concatenate([np.fromfile(folder / f"{NAME}{cards}_{n}.bin", SAMPLE) for n in PLAYERS])
    data = data[data["points"] != CHINCHON]
    return data[rng.permutation(len(data))]


def unpack(data, cards):
    """A batch of samples as arrays: suits x numbers (0/1), points / 10, group, value."""
    bits = (data["hand"][:, None] >> np.arange(cards, dtype=np.uint64)) & np.uint64(1)
    group = (data["players"].astype(int) - 2) * TURNS + data["turn"]
    return bits.astype("f4").reshape(-1, 4, cards // 4), data["points"].astype("f4") / 10, group, data["value"]


def forward(W, x, points, group):
    n, _, ranks = x.shape
    counts = x.sum(1)
    z = (x.reshape(-1, ranks) @ W["A"]).reshape(n, 4, H1) + (counts @ W["B"] + W["b"])[:, None, :]
    u = np.concatenate([relu(z).sum(1), points[:, None]], axis=1)
    w = relu(u @ W["C"] + W["d"])
    out = (w * W["R"][group]).sum(1) + W["al"][group] * points + W["be"][group]
    return counts, z, u, w, out


def gradients(W, x, points, group, value):
    """How the squared error changes with each coefficient (back-propagation, by the chain rule)."""
    counts, z, u, w, out = forward(W, x, points, group)
    n, _, ranks = x.shape
    e = np.clip(2 * (out - value), -20, 20) / n                  # clipped, so that odd hands do not dominate
    dw = e[:, None] * W["R"][group] * (w > 0)
    dz = (dw @ W["C"].T)[:, None, :H1] * (z > 0)
    dR = np.zeros_like(W["R"])
    np.add.at(dR, group, e[:, None] * w)
    return dict(A=x.reshape(-1, ranks).T @ dz.reshape(-1, H1), B=counts.T @ dz.sum(1), b=dz.sum((0, 1)),
                C=u.T @ dw, d=dw.sum(0), R=dR,
                al=np.bincount(group, e * points, GROUPS), be=np.bincount(group, e, GROUPS))


def fit(folder, cards):
    rng = np.random.default_rng(1)
    data = load(folder, cards, rng)
    check, train = data[:200_000], data[200_000:]                # `check` is never trained on

    def start(rows, cols, size):
        return (rng.normal(size=(rows, cols)) * np.sqrt(2 / rows) * size).astype("f4")
    ranks = cards // 4
    W = dict(A=start(ranks, H1, .7), B=start(ranks, H1, .35), b=np.zeros(H1, "f4"),
             C=start(H1 + 1, H2, .5), d=np.zeros(H2, "f4"),
             R=np.tile(rng.normal(size=(1, H2)) * .3, (GROUPS, 1)).astype("f4"),
             al=np.full(GROUPS, 5, "f4"), be=np.zeros(GROUPS, "f4"))
    _, points, group, value = unpack(train[:500_000], cards)
    seen = np.maximum(np.bincount(group, minlength=GROUPS), 1)
    W["be"] = (np.bincount(group, value - 5 * points, GROUPS) / seen).astype("f4")

    def error():
        x, points, group, value = unpack(check, cards)
        return np.sqrt(((forward(W, x, points, group)[-1] - value) ** 2).mean())

    mean = {k: np.zeros_like(v) for k, v in W.items()}           # Adam: running mean and size of each gradient
    size = {k: np.zeros_like(v) for k, v in W.items()}
    steps = len(train) * EPOCHS // BATCH
    for step in range(1, steps + 1):
        at = (step * BATCH) % (len(train) - BATCH)
        grad = gradients(W, *unpack(train[at:at + BATCH], cards))
        rate = RATE * .5 * (1 + np.cos(np.pi * step / steps)) + 1e-5
        for k in W:
            mean[k] += .1 * (grad[k] - mean[k])
            size[k] += .001 * (grad[k] ** 2 - size[k])
            W[k] -= (rate * mean[k] / (1 - .9 ** step) / (np.sqrt(size[k] / (1 - .999 ** step)) + 1e-8)).astype("f4")
        if step % (steps // 6) == 0:
            print(f"{cards} cards: step {step} of {steps}, typical error {error():.3f} points", flush=True)

    # Turns that rounds hardly ever reach have too few samples: use the turn before
    counts = np.bincount((data["players"].astype(int) - 2) * TURNS + data["turn"], minlength=GROUPS)
    for g in range(GROUPS):
        if counts[g] < 3000 and g % TURNS:
            for k in ("R", "al", "be"):
                W[k][g] = W[k][g - 1]
    return W


# ---- Writing the JavaScript ----

def number(x):
    """Three significant digits, as short as JavaScript allows (.52 rather than 0.52)."""
    text = np.format_float_positional(float(f"{x:.3g}"), trim="-")
    return text.replace("0.", ".", 1) if text.startswith(("0.", "-0.")) else text


def row(values):
    return "[" + ",".join(number(v) for v in values) + "]"


def matrix(rows, indent):
    return "[\n" + "".join(f"{indent}  {row(r)},\n" for r in rows) + indent + "]"


def to_js(folder, cards, W):
    C = W["C"].copy()
    C[-1] /= 10                                                  # ai.js feeds in points, not points / 10
    out = [f"  {cards}: {{", f"    suitWeights: {matrix(W['A'], '    ')},", f"    numberWeights: {matrix(W['B'], '    ')},",
           f"    suitBias: {row(W['b'])},", f"    mixWeights: {matrix(C, '    ')},", f"    mixBias: {row(W['d'])},", "    tables: {"]
    for i, n in enumerate(PLAYERS):
        constants = np.loadtxt(folder / f"{NAME}{cards}_{n}.txt")
        turns, ranks = constants[:TURNS], constants[TURNS:]
        rows = slice(i * TURNS, (i + 1) * TURNS)
        output = np.column_stack([W["R"][rows], W["al"][rows] / 10, W["be"][rows]])
        out += [f"      {n}: {{", f"        closeRisk: {row(turns[:, 0])},", f"        othersIfTheyClose: {row(turns[:, 1])},",
                f"        othersIfIClose: {row(turns[:, 2])},", f"        kept: {number(ranks[0, 0])},",
                f"        offerOdds: {row(ranks[:, 1])},", f"        output: {matrix(output, '        ')},", "      },"]
    return "\n".join(out + ["    },", "  },"])


HEADER = """/* =========================================================
   hand_values.js: the numbers behind the "planner" strategy (hard CPUs)
   ---------------------------------------------------------
   GENERATED by tools/train/fit.py: do not edit by hand (see the README there).
   How the numbers are used is explained in ai.js, under PLANNER.

   Think of it as the saved coefficients of a fitted model, like coef(fit) in R.
   For each deck (40 or 48 cards):
     suitWeights, numberWeights, suitBias   first layer of a small neural network
     mixWeights, mixBias                    second layer
     tables[n]                              for n players still in the round:
       closeRisk            chance that somebody else closes before my next turn, by own turn
       othersIfTheyClose    the others' average points when one of them closes, by own turn
       othersIfIClose       the others' average points when I close, by own turn
                            (at 3 and 4 players both count one and a half times)
       kept                 share of my leftover points that I still have after laying off
       offerOdds            how likely each number is to lie on the discard pile (1 = by chance)
       output               last layer: one row per own turn (0 = the first lap, to 11)
   ========================================================= */

"use strict";

const HAND_MODEL = {
"""

HEADER_ABUELA = """/* =========================================================
   abuela_values.js: the numbers behind the "abuela" strategy (La Abuela, the last rival of a run)
   ---------------------------------------------------------
   GENERATED by tools/train/fit.py --abuela: do not edit by hand (see the README there).
   The same kind of numbers as HAND_MODEL in hand_values.js, where they are explained, but worked out for
   La Abuela's rules (RIVALS in run.js): 40 cards, two players, closing with up to 10 points, and
   -25 for a clean close.
   ========================================================= */

"use strict";

const ABUELA_MODEL = {
"""

if __name__ == "__main__":
    folder, target = Path(sys.argv[1]), Path(sys.argv[2])
    decks = (40, 48)
    if sys.argv[3:] == ["--abuela"]:
        PLAYERS, GROUPS, NAME, HEADER, decks = (2,), TURNS, "abuela", HEADER_ABUELA, (40,)
    blocks = [to_js(folder, cards, fit(folder, cards)) for cards in decks]
    target.write_text(HEADER + "\n".join(blocks) + "\n};\n", encoding="utf-8")
    print(f"wrote {target} ({target.stat().st_size / 1024:.0f} KB)")
