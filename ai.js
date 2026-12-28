/* =========================================================
   ai.js: the CPU players
   ---------------------------------------------------------
   Strategies decide WHAT to do; game.js decides WHEN (see cpuTurn there).
   Everything here only reads `state` and the helpers in rules.js.
   Ideas that were benchmarked and did not make the CPUs stronger are
   listed, with their results, in CPU_EXPERIMENTS.md.
   ========================================================= */

"use strict";

// CPU difficulty. Each mode lists the strategy for seats 0-3 (seat 0 is you); with fewer
// CPUs in the game only the first entries are used.
// The keys "easy", "medium" and "hard" refer to entries in STRATEGIES (bottom of this file).
const CPU_MODES = {
  easy:   [null, "easy",   "easy",   "easy"],
  medium: [null, "medium", "medium", "medium"],
  hard:   [null, "hard",   "hard",   "hard"],
  mixed:  [null, "easy",   "medium", "hard"],   // one CPU of each level
};
// (the name shown next to each CPU on the table is the text key "level.<name>" in i18n.js)

// Chance (0 to 1) that a CPU makes a deliberate mistake on a decision (where to
// draw from, what to discard). Easy plays "greedy" with mistakes; medium plays
// "planner", as hard does, but with mistakes. Hard never makes one. Medium's value was tuned
// with tools/bench.js (results in the comment above STRATEGIES.easy).
const EASY_MISTAKE_CHANCE   = 0.25;
const MEDIUM_MISTAKE_CHANCE = 0.16;

/* ---------------------------------------------------------
   CPU STRATEGIES
   ---------------------------------------------------------
   A strategy is an object with three decision functions. Each receives the
   player index `p` and reads the table from `state`:
     chooseSource(p)  -> "deck" or "discard"     (hand has 7 cards)
     chooseClose(p)   -> discard index to close with, or null to keep playing
                         (hand has 8 cards, after drawing)
     chooseDiscard(p) -> index of the card to throw away (hand has 8 cards)
   cpuTurn() calls them in that order. Adding a new CPU level is just adding
   another entry to STRATEGIES. The three levels shown to the player (easy,
   medium, hard) are built from the base strategies greedy (easy) and planner
   (medium and hard); planner falls back on finish, a refinement of smart.
   --------------------------------------------------------- */

// Tunable settings for the "smart" strategy. tools/bench.js can override them for
// one side of a benchmark, e.g. "smart:takeMargin=-1" (see registerSpec in tools/harness.js).
const SMART = {
  chinchonValue: 100,  // how much a Chinchón is worth, in "points saved" (it wins the game)
  takeMargin:    0,    // take the discard only if it beats drawing by more than this
  closeMax:      Infinity, // never close above this many unmatched points (Infinity: whenever the rules allow it)
};

// ---- Helpers shared by the strategies ----

// All of them take the `rules` of the player whose hand it is (rulesFor in game.js), because
// those can change what a run is and what a card costs.

// Is this 7-card hand a Chinchón (one suit, 7 consecutive cards)? Cheap check.
function isSingleSuitRun(hand, rules) {
  if (hand.length !== CHINCHON_LENGTH) return false;
  if (!hand.every(card => card.suit === hand[0].suit)) return false;
  const ranks = hand.map(rankIndex).sort((a, b) => a - b);
  const gaps = ranks.filter((r, i) => i > 0 && r !== ranks[i - 1] + 1).length;
  if (gaps === 0) return true;
  // Round the corner (10-11-12-1-2-3-4): sorted, that has one gap, and both the 1 and the 12
  return rules.runsWrap && gaps === 1 && ranks[0] === 0 && ranks[ranks.length - 1] === VALUES.length - 1;
}

// How "bad" a 7-card hand is (lower = better): its unmatched points, or a big
// negative number for a Chinchón.
function handCost(hand, rules) {
  return isSingleSuitRun(hand, rules) ? -SMART.chinchonValue : pointsOf(hand, rules);
}

// Given 8 cards, the discard that leaves the best 7-card hand right now
// (ties: throw the higher card). Returns { cost, index }.
// `costOf` scores a 7-card hand; greedy passes pointsOf instead of the default.
// (`costOf = handCost` is a default argument, like Python's.)
function bestAfterDiscard(hand, rules, costOf = handCost) {
  let best = null;
  for (let i = 0; i < hand.length; i++) {
    const rest = hand.filter((card, j) => j !== i);
    const cost = costOf(rest, rules);
    const better = best === null || cost < best.cost ||
                   (cost === best.cost && cardPoints(hand[i], rules) > cardPoints(hand[best.index], rules));
    if (better) best = { cost, index: i };
  }
  return best;
}

// Cards that could still be in the draw pile, as far as player p can tell:
// everything except p's own hand, the discard pile, and cards other players
// are known to be holding (because they took them from the discard pile).
function unseenCards(p, hand) {
  const seen = new Set([...hand, ...state.discardPile].map(cardKey));
  for (let q = 0; q < state.numPlayers; q++) {
    if (q !== p) state.known[q].forEach(card => seen.add(cardKey(card)));
  }
  return createDeck().filter(card => !seen.has(cardKey(card)));
}

// One-step lookahead: if I hold this 7-card hand and draw a random card from
// `pool`, then make the best discard, what is the AVERAGE cost of my hand?
// This rewards hands that are close to completing melds ("outs").
function expectedCostAfterDraw(hand7, pool, rules) {
  if (pool.length === 0) return handCost(hand7, rules);
  let sum = 0;
  for (const card of pool) sum += bestAfterDiscard([...hand7, card], rules).cost;
  return sum / pool.length;
}

// smart's discard: the card that leaves the hand with the best AVERAGE result after
// the next draw. A card that is one step from a meld is worth keeping even if it has
// a high point value. (Ties, within rounding: throw the higher card.)
function smartDiscard(p) {
  const hand = state.hands[p], rules = rulesFor(p);
  const unseen = unseenCards(p, hand);
  let best = null;
  for (let i = 0; i < hand.length; i++) {
    const score = expectedCostAfterDraw(hand.filter((card, j) => j !== i), unseen, rules);
    const better = best === null || score < best.score - 1e-9 ||
                   (Math.abs(score - best.score) <= 1e-9 &&
                    cardPoints(hand[i], rules) > cardPoints(hand[best.index], rules));
    if (better) best = { score, index: i };
  }
  return best.index;
}

// The top card of the discard pile (call only when the pile is not empty)
const topDiscard = () => state.discardPile[state.discardPile.length - 1];

// ---- Which closes a CPU will consider ----
// The best close for CPU p (findBestClose in rules.js), or null if there is none it
// will take. On top of the rules (no closing in the first lap, see closingAllowed in
// game.js), a CPU never closes with a score that would put its own total over
// its score limit, even when it could re-enter afterwards. A Chinchón is always fine (it
// wins). findBestClose returns the lowest closing score, so if that one goes over,
// every other way of closing would too.
function cpuBestClose(p) {
  if (!closingAllowed(p)) return null;
  const option = findBestClose(state.hands[p], rulesFor(p));
  if (option && !option.info.chinchon &&
      state.totals[p] + option.info.closerScore > rulesFor(p).scoreLimit) return null;
  return option;
}

// ---- The base strategies ----

const STRATEGIES = {

  // GREEDY: looks only at the points right now.
  greedy: {
    // Take the top discard only if holding it makes the hand strictly better
    chooseSource(p) {
      if (state.discardPile.length === 0) return "deck";
      const hand = state.hands[p], rules = rulesFor(p);
      return bestAfterDiscard([...hand, topDiscard()], rules, pointsOf).cost < pointsOf(hand, rules) ? "discard" : "deck";
    },
    // Close as soon as the rules allow it (and it does not put me out, see cpuBestClose)
    chooseClose(p) {
      const option = cpuBestClose(p);
      return option ? option.discardIndex : null;
    },
    // Discard the card that leaves the fewest unmatched points
    chooseDiscard(p) {
      return bestAfterDiscard(state.hands[p], rulesFor(p), pointsOf).index;
    },
  },

  // SMART: thinks about probabilities.
  smart: {
    // Compare the sure thing (take the visible card) with the gamble (draw a
    // random unseen card), using the average result of the gamble.
    chooseSource(p) {
      if (state.discardPile.length === 0) return "deck";
      const hand = state.hands[p], rules = rulesFor(p);
      const takeCost = bestAfterDiscard([...hand, topDiscard()], rules).cost;
      const drawCost = expectedCostAfterDraw(hand, unseenCards(p, hand), rules);
      return takeCost < drawCost - SMART.takeMargin ? "discard" : "deck";
    },

    // Close for a Chinchón or a -10 right away; otherwise close if the score is at
    // most SMART.closeMax.
    chooseClose(p) {
      const option = cpuBestClose(p);
      if (!option) return null;
      const info = option.info;
      if (info.chinchon || info.unmatched.length === 0) return option.discardIndex;
      return info.closerScore > SMART.closeMax ? null : option.discardIndex;
    },

    chooseDiscard: smartDiscard,
  },
};

// ---- End-of-deck awareness (the "finish" strategy) ----
// With a reshuffle limit (state.maxReshuffles) the end of a round can be seen coming:
// once no reshuffles are left, the round ends when someone has to draw from an empty
// deck, and everyone then pays the points in their hand. smart ignores this, which
// costs it in three places:
//   * when the deck is finished, drawing from it ends the round with the hand as it
//     is, so the real choice is "take the discard" or "stop here";
//   * when the deck is empty but will be reshuffled, the next card comes from the
//     discard pile, whose cards are known, not from the unseen cards;
//   * when it will not draw again, building towards future melds is pointless and
//     the discard should simply leave the fewest points.
// Benchmarked against plain smart (6,400 rounds each, A - B, negative = better):
//   reshuffles      0              1              2              5 (default)
//   40-card deck   -0.03 se 0.02  -0.02 se 0.02   0.00 se 0.02  +0.02 se 0.02
//   48-card deck   -0.02 se 0.01  -0.01 se 0.01  -0.01 se 0.01  -0.02 se 0.01
// Never measurably worse and slightly better when the deck runs out often, so planner
// uses its rules at the end of the deck. The gain is small because these moments are rare and short.
// lastDraws 1 (switch to "points now" one turn earlier) was WORSE: +0.25 se 0.04 on the
// 40-card deck with 0 reshuffles, no difference elsewhere.
// (FINISH's rules never act at 2 players: the 25-card draw pile does not run out.)
const FINISH = {
  lastDraws: 0,      // discard for points now once p expects at most this many more draws
};

// How many more cards p expects to draw from the deck this round (Infinity while the
// deck can still be refilled). Players draw in turn, so with `left` cards in the pile
// and `n` players, p's next draw is the n-th card from now, the one after the 2n-th...
function drawsLeft(p) {
  if (reshufflesLeft() !== 0) return Infinity;              // 0 = the last pile; null or more = no end in sight
  return Math.floor(state.drawPile.length / activePlayers().length);
}

// The cards a draw from the deck could give p: normally the unseen cards, but right
// after the pile ran out it is refilled from the discard pile (all but its top card).
function drawableCards(p, hand) {
  if (state.drawPile.length === 0 && !deckIsFinished()) return state.discardPile.slice(0, -1);
  return unseenCards(p, hand);
}

// FINISH: smart, plus the three end-of-deck rules above. Closing is smart's.
// (`...STRATEGIES.smart` copies smart's functions in; the ones below replace two of them.)
STRATEGIES.finish = {
  ...STRATEGIES.smart,
  chooseSource(p) {
    if (state.discardPile.length === 0) return "deck";
    const hand = state.hands[p], rules = rulesFor(p);
    const takeCost = bestAfterDiscard([...hand, topDiscard()], rules).cost;
    // Drawing would end the round now: take the discard only if it improves the hand
    if (deckIsFinished()) return takeCost < handCost(hand, rules) ? "discard" : "deck";
    const drawCost = expectedCostAfterDraw(hand, drawableCards(p, hand), rules);
    return takeCost < drawCost - SMART.takeMargin ? "discard" : "deck";
  },
  chooseDiscard(p) {
    if (drawsLeft(p) <= FINISH.lastDraws) return bestAfterDiscard(state.hands[p], rulesFor(p)).index;
    return smartDiscard(p);
  },
};

/* ---------------------------------------------------------
   PLANNER: play for how the round will END (hard; medium with mistakes)
   ---------------------------------------------------------
   smart asks "how many points will I hold after one more draw?". What counts is something
   else: how many points I end the round with, compared with the others, and that depends on
   who closes first. So planner gives each 7-card hand a VALUE: the points I can expect to end
   the round with, minus the others' (lower = better), if I hold this hand at this moment.

   Where the values come from: they were worked out beforehand, backwards from the last turn
   (dynamic programming), for every possible hand: 18.6 million with 40 cards, 73.6 million
   with 48. That table is far too big for a web page, so a small neural network was fitted to
   it, and only its coefficients (HAND_MODEL in hand_values.js) are shipped. The programs that
   made them are in tools/train/. Nothing is learned while you play.

   A decision then takes one step of looking ahead, like smart's, with these values instead of
   the points. Like the other strategies it uses only what player p can see.
   Closing: always when allowed, like smart (waiting for a better close made it worse).
   Results against finish (the old hard level) are in CPU_EXPERIMENTS.md.
   --------------------------------------------------------- */
const PLANNER = {
  chinchonValue: 60,   // how much a Chinchón is worth, in points
};

// A planner is this section's code with one set of numbers. `planner` has those for
// the usual rules; tools/train/abuela_bench.js tries others for La Abuela. `outlook` gathers what player p's planner decides by now:
//   model   the network for this deck        table   its numbers for this many players
//   rules   those of player p                cache   what is remembered of hands judged by this model
const outlook = (planner, p) => {
  const model = planner.models[DECK_SIZE];
  return { model, table: model.tables[activePlayers().length], rules: rulesFor(p), cache: planner.cache };
};
// How many turns each player has had this round: 0 during the first lap
const ownTurn = () => Math.floor(state.turns / activePlayers().length);
// The values cover this many turns of a round. Rounds hardly ever last longer; planner then plays
// like finish (which also makes sure that a round cannot go round in circles).
const PLANNED_TURNS = 11;

// Add the numbers of `row` to those of `sums`, times `factor` (sums += factor * row in R or NumPy)
function addRow(sums, row, factor = 1) {
  for (let i = 0; i < sums.length; i++) sums[i] += factor * row[i];
}

// The network, up to its last layer: what it "sees" in a 7-card hand, as a short list of numbers.
// Layer 1 looks at one suit at a time: which numbers I hold in that suit (runs), and which
// numbers I hold in any suit (groups). The four suits are treated alike and added up, because
// swapping two suits never changes what a hand is worth. Layer 2 combines the results.
// Between layers every negative number becomes 0 (a "ReLU"): that is what lets a network
// describe more than straight lines.
function computeSignals(hand, { model, rules }) {
  const shared = [...model.suitBias];                         // from the numbers held in any suit
  const perSuit = SUITS.map(() => shared.map(() => 0));       // from the numbers held in each suit
  for (const card of hand) {
    const rank = rankIndex(card);
    addRow(shared, model.numberWeights[rank]);
    addRow(perSuit[SUITS.indexOf(card.suit)], model.suitWeights[rank]);
  }

  const signals = [...model.mixBias];
  shared.forEach((fromNumbers, i) => {
    let sum = 0;
    for (const suit of perSuit) sum += Math.max(0, suit[i] + fromNumbers);
    addRow(signals, model.mixWeights[i], sum);
  });
  addRow(signals, model.mixWeights[shared.length], pointsOf(hand, rules));   // the unmatched points are an input too
  return signals.map(x => Math.max(0, x));
}

// What the functions below need to know about a 7-card hand: { points, chinchon, signals }.
// Remembered, as evalSummary does in rules.js: looking ahead meets the same hands over and over.
// (The key holds the rules these facts depend on: see REMEMBERING EVALUATIONS in rules.js. Each
// planner remembers its own, because the signals come from its model.)
function handFacts(hand, by) {
  const { rules, cache } = by;
  const key = DECK_SIZE + " " + rulesKey(rules) + handKey(hand);
  let facts = cache.get(key);
  if (facts === undefined) {
    facts = { points: pointsOf(hand, rules), chinchon: isSingleSuitRun(hand, rules), signals: computeSignals(hand, by) };
    if (cache.size > 50000) cache.clear();                    // keep memory bounded
    cache.set(key, facts);
  }
  return facts;
}

// The value of holding a 7-card hand after own turn number `turn` (lower = better), given its
// facts. The last layer is a weighted sum, with its own weights for every turn: a hand full of
// promising pairs is worth more early in a round than late.
function handValue({ points, chinchon, signals }, turn, table) {
  if (chinchon) return -PLANNER.chinchonValue;
  const weights = table.output[turn];                         // one per signal, then one for the points, then a constant
  let value = weights[signals.length] * points + weights[signals.length + 1];
  for (let i = 0; i < signals.length; i++) value += weights[i] * signals[i];
  return value;
}

// The value of holding these 8 cards on own turn `turn`: the best I can do with them,
// which is to close (by my rules) or to throw a card and play on. `by`: see outlook()
function valueOfEight(hand8, turn, by) {
  const { table, rules } = by;
  let best = Infinity;
  for (let i = 0; i < hand8.length; i++) {
    const facts = handFacts(hand8.filter((card, j) => j !== i), by);
    best = Math.min(best, handValue(facts, turn, table));
    // (turn 0 is the first lap, when closing is not allowed as a rule)
    if ((turn > 0 || rules.closeInFirstLap) && facts.points <= rules.maxUnmatchedToClose) {
      best = Math.min(best, closingScore(facts.points, rules) - table.othersIfIClose[turn]);
    }
  }
  return best;
}

// The value of keeping `hand7` once I have thrown a card on own turn `turn`. Two things can happen:
//   * somebody closes before I play again: I pay my leftovers (less what I can lay off);
//   * nobody does: I see the card on the discard pile, and take it if it is better than an
//     average card from the deck. offerOdds says how likely each number is to be there
//     (players throw high cards more often).
function valueAfterDiscard(hand7, turn, pool, by) {
  const { table, rules } = by;
  if (pool.length === 0) return handValue(handFacts(hand7, by), turn, table);
  const next = pool.map(card => valueOfEight([...hand7, card], turn + 1, by));
  const fromDeck = next.reduce((a, b) => a + b, 0) / next.length;
  let sum = 0, odds = 0;
  pool.forEach((card, i) => {
    const w = table.offerOdds[rankIndex(card)];
    sum += w * Math.min(next[i], fromDeck);
    odds += w;
  });
  const risk = table.closeRisk[turn];
  const ifClosed = table.kept * pointsOf(hand7, rules) - table.othersIfTheyClose[turn];
  return risk * ifClosed + (1 - risk) * sum / odds;
}

// (Its numbers assume that everyone plays by DEFAULT_RULES, apart from the score limit, which does
// not matter to them. With other rules it still counts its own closes by its own rules (valueOfEight),
// but its idea of how the round will end is a little off. In a run (run.js) La Abuela plays like
// that: neither finish nor numbers for their own rules did better, see ROGUELIKE.md. If other rules
// ever make planner play badly, HERE is where to hand over to another strategy: in the two `if`s
// below that already hand over to finish. Then Medium, Suggest a move and the CPU playing for an
// away player all follow. The check must look at every player still in, since the values weigh my
// points against everyone else's.)
const makePlanner = (models, { mayWait = false } = {}) => ({
  models, mayWait,
  cache: new Map(),
  ...STRATEGIES.finish,
  chooseSource(p) {
    const turn = ownTurn();
    if (state.discardPile.length === 0 || deckIsFinished() || turn >= PLANNED_TURNS) {
      return STRATEGIES.finish.chooseSource(p);
    }
    const hand = state.hands[p], by = outlook(this, p);
    const pool = drawableCards(p, hand);
    const drawn = pool.reduce((sum, card) => sum + valueOfEight([...hand, card], turn, by), 0) / pool.length;
    return valueOfEight([...hand, topDiscard()], turn, by) < drawn ? "discard" : "deck";
  },
  chooseDiscard(p) {
    const turn = ownTurn();
    if (drawsLeft(p) <= FINISH.lastDraws || turn >= PLANNED_TURNS) return STRATEGIES.finish.chooseDiscard(p);
    const values = this.discardValues(p, turn);
    return values.indexOf(Math.min(...values));
  },
  // What throwing each card and playing on is worth
  discardValues(p, turn) {
    const hand = state.hands[p], pool = unseenCards(p, hand), by = outlook(this, p);
    return hand.map((_, i) => valueAfterDiscard(hand.filter((card, j) => j !== i), turn, pool, by));
  },
  chooseClose(p) {
    const close = STRATEGIES.finish.chooseClose(p), turn = ownTurn();
    if (!this.mayWait || close === null || drawsLeft(p) <= FINISH.lastDraws || turn >= PLANNED_TURNS) return close;
    const { info } = cpuBestClose(p), { table } = outlook(this, p);
    if (info.chinchon) return close;
    return info.closerScore - table.othersIfIClose[turn] <= Math.min(...this.discardValues(p, turn)) ? close : null;
  },
});
STRATEGIES.planner = makePlanner(HAND_MODEL);

// ---- The levels ----

// Wrap a strategy so that, with probability `chance`, it makes a mistake when
// choosing where to draw from or what to discard. A mistake is the opposite
// source, or a random card. Closing is left alone: a CPU that has a legal close
// takes it, so the mistakes only affect how well the hand is built.
// (`base` is passed in rather than looked up, so any strategy can be wrapped.)
function withMistakes(base, chance) {
  return {
    chooseSource(p) {
      const source = base.chooseSource(p);
      if (decisionRandom() >= chance || state.discardPile.length === 0) return source;
      return source === "deck" ? "discard" : "deck";
    },
    chooseClose: (p) => base.chooseClose(p),
    chooseDiscard(p) {
      if (decisionRandom() >= chance) return base.chooseDiscard(p);
      return Math.floor(decisionRandom() * state.hands[p].length);   // random int 0..n-1
    },
  };
}

// Benchmarked over 3,200 rounds each (2 CPUs of each level, seats and starting player
// rotated; se about 0.2). Average points lost per round against hard:
//   easy   (greedy,  25% mistakes)  9.25 worse than hard (48 cards: 11.54)
//   medium (planner, 16% mistakes)  4.82 worse than hard (48 cards: 5.87); target: about half of easy's
// Tuning medium: 14% -> 4.14, 16% -> 4.82, 18% -> 5.41.
// In whole games of two players (40 cards), hard wins 78% against medium, and medium 81% against easy.
// Retune only if you change the strategies.
STRATEGIES.easy   = withMistakes(STRATEGIES.greedy, EASY_MISTAKE_CHANCE);
STRATEGIES.medium = withMistakes(STRATEGIES.planner, MEDIUM_MISTAKE_CHANCE);
STRATEGIES.hard   = STRATEGIES.planner;  // the very same object: hard IS planner

/* ---------------------------------------------------------
   ADVICE: what the hard CPU would do in player p's place
   ---------------------------------------------------------
   Behind the "Suggest a move" button in the Hints panel (renderAdvice in ui.js).
   The move comes straight from STRATEGIES.hard, which only uses what p can see:
   their own hand, the discard pile, and the cards others took from it.
   The numbers in the explanation are points, which mean something to a player; the strategy
   itself compares hand values (see PLANNER).
   --------------------------------------------------------- */

// What one more random card from `pool`, and then the best discard, does to a 7-card hand:
//   avg:      the average unmatched points afterwards
//   chinchon: could that card complete a Chinchón?
// (Like expectedCostAfterDraw, but that one counts a Chinchón as -100 points: right for
// choosing a move, but not a number to show to a player.)
function outlookAfterDraw(hand7, pool, rules) {
  if (pool.length === 0) return { avg: pointsOf(hand7, rules), chinchon: false };
  let sum = 0, chinchon = false;
  for (const card of pool) {
    const hand8 = [...hand7, card];
    sum += bestAfterDiscard(hand8, rules, pointsOf).cost;
    if (bestAfterDiscard(hand8, rules).cost < 0) chinchon = true;     // only a Chinchón costs less than 0
  }
  return { avg: sum / pool.length, chinchon };
}

// The suggested move for player p, whose turn it is, with the reason as messages (see msg
// in i18n.js). Returns { move, card, reason }:
//   move:   the pile to draw from, "deck" or "discard"; or, with 8 cards, "throw" or "close"
//   card:   the card to throw away or close with (null when drawing)
//   reason: a list of messages; {pick} and {other} in them are cards
function suggestMove(p) {
  return state.phase === "draw" ? suggestDraw(p) : suggestDiscard(p);
}

function suggestDraw(p) {
  const hand = state.hands[p], pick = topDiscard(), rules = rulesFor(p);
  const take = STRATEGIES.hard.chooseSource(p) === "discard";
  const best = bestAfterDiscard([...hand, pick], rules).cost;         // what taking the visible card leads to
  const advise = (key, vars) => ({ move: take ? "discard" : "deck", card: null, reason: [msg(key, vars)] });

  if (take && best < 0) return advise("advice.takeChinchon", { pick });
  if (deckIsFinished()) return advise(take ? "advice.lastTake" : "advice.lastStop", { pick, n: best });
  const { avg, chinchon } = outlookAfterDraw(hand, drawableCards(p, hand), rules);
  if (!take && chinchon) return advise("advice.deckChinchon", {});
  // The numbers shown are points after this one draw, but the hard CPU looks further ahead (see
  // PLANNER). When it goes against those numbers, the reason must say so.
  const agrees = take ? best < avg : best > avg;
  return advise((take ? "advice.take" : "advice.deck") + (agrees ? "" : "Plan"), { pick, n: best, avg });
}

function suggestDiscard(p) {
  const hand = state.hands[p], rules = rulesFor(p);
  const without = index => hand.filter((card, j) => j !== index);

  const closeIndex = STRATEGIES.hard.chooseClose(p);
  if (closeIndex !== null) {
    const pick = hand[closeIndex], info = getCloseInfo(without(closeIndex), rules);
    const key = info.chinchon ? "advice.closeChinchon"
              : info.perfect ? "advice.closePerfect" : "advice.close";
    return { move: "close", card: pick, reason: [msg(key, { pick, n: info.closerScore })] };
  }

  const index = STRATEGIES.hard.chooseDiscard(p);
  const pick = hand[index], rest = without(index), n = pointsOf(rest, rules);
  const pool = unseenCards(p, hand);
  const { avg, chinchon } = outlookAfterDraw(rest, pool, rules);
  // The discard that leaves the fewest points right now: often a tempting mistake, so when the
  // suggestion is another card, explain why
  const tempting = bestAfterDiscard(hand, rules, pointsOf);

  let reason;
  if (drawsLeft(p) <= FINISH.lastDraws) reason = msg("advice.throwLast", { pick, n });
  else if (chinchon) reason = msg("advice.throwChinchon", { pick });
  else if (tempting.cost < n && outlookAfterDraw(without(tempting.index), pool, rules).avg > avg + 1e-9) {
    reason = msg("advice.throwNotOther", { pick, other: hand[tempting.index] });
  } else reason = msg("advice.throw", { pick, n, avg });

  // A legal close that the strategy turned down: it would put p over the limit (cpuBestClose)
  const closeTurnedDown = closingAllowed(p) && findBestClose(hand, rules) !== null;
  return { move: "throw", card: pick,
           reason: closeTurnedDown ? [reason, msg("advice.overLimit", { limit: rules.scoreLimit })] : [reason] };
}
