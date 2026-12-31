"use strict";

/* =========================================================
   tools/properties.js: check rules.js on thousands of random hands
   ---------------------------------------------------------
   Usage:  node tools/properties.js [cases per property] [--seed N]     (default 2000; needs: npm install)

   tests.js checks examples: this hand must give that result. Here we state what must be true of EVERY hand (a
   "property") and let the library fast-check look for one that breaks it, as Hypothesis does in Python.
   When it finds one it "shrinks" it: it leaves out and simplifies whatever it can while the property still fails, so
   that what you see is about the smallest hand that goes wrong. The seed that is printed gives the same cases again.

   Most properties compare a function of rules.js with a plain, slow way to work out the same thing (section 2).
   That one is written from the rules in docs/RULES.md and shares no code with rules.js, so they do not share mistakes.

   fast-check is for this file only: the game itself uses no libraries.
   ========================================================= */
const fc = require("fast-check");
const { loadGame, parseArgs } = require("./harness");

const args = parseArgs(process.argv.slice(2));
const CASES = Number(args.positional[0] ?? 2000);
const SEED = Number(args.option("--seed") ?? Math.floor(Math.random() * 2 ** 31));
if (!Number.isInteger(CASES) || CASES < 1 || !Number.isInteger(SEED)) { console.error("Usage: node tools/properties.js [cases per property] [--seed N]"); process.exit(1); }
const g = loadGame();

/* ---------------------------------------------------------
   1. RANDOM HANDS AND RULES
   ---------------------------------------------------------
   An "arbitrary" is fast-check's word for something that makes random values, and knows how to make them simpler.
   Cards are texts such as "o12" here, so that a failure is easy to read.
   --------------------------------------------------------- */
const SUITS = ["oros", "copas", "espadas", "bastos"];
const ORDER = { 40: [1, 2, 3, 4, 5, 6, 7, 10, 11, 12], 48: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };       // the values of each deck
const cardOf = key => ({ suit: SUITS.find(suit => suit[0] === key[0]), value: Number(key.slice(1)) });
const keyOf = card => card.suit[0] + card.value;
const keysOf = cards => cards.map(keyOf);

// `count` different cards. Seven random cards seldom hold a meld, so up to three runs and groups are put in first
// (which may share cards: that is where it gets interesting), and then random cards until there are enough.
function handOf(deck, count) {
  const values = ORDER[deck], suit = fc.constantFrom("o", "c", "e", "b"), value = fc.constantFrom(...values);
  const run = fc.tuple(suit, fc.nat(values.length - 1), fc.integer({ min: 3, max: 7 }))        // (it may go on from 12 to 1)
    .map(([s, from, length]) => Array.from({ length }, (_, i) => s + values[(from + i) % values.length]));
  const group = fc.tuple(value, fc.uniqueArray(suit, { minLength: 3, maxLength: 4 })).map(([v, suits]) => suits.map(s => s + v));
  const others = fc.uniqueArray(fc.tuple(suit, value).map(([s, v]) => s + v), { minLength: count, maxLength: count });
  return fc.tuple(fc.array(fc.oneof(run, group), { maxLength: 3 }), others)
    .map(([melds, rest]) => [...new Set([...melds.flat(), ...rest])].slice(0, count));           // (a Set keeps each card once)
}

// Rules that a charm or a rival might change (DEFAULT_RULES in rules.js). Only what differs from the usual rules is in it.
const someRules = fc.record({
  runsWrap: fc.boolean(),
  figurePoints: fc.constantFrom(10, 7, 5, 1),
  chinchonLength: fc.constantFrom(7, 6),
  maxUnmatchedToClose: fc.integer({ min: 0, max: 12 }),
  closeBonus: fc.constantFrom(-10, -25),
  freeClosePoints: fc.constantFrom(null, 7),
  freeCloseScore: fc.constantFrom(0, -7),
  closeDiscount: fc.constantFrom(0, 3, 5),
  closePenalty: fc.constantFrom(0, 3, 5),
  shield: fc.constantFrom(0, 2, 4),
  maxRoundPoints: fc.constantFrom(null, 20, 17),
}, { requiredKeys: [] });
const full = changes => ({ ...g.DEFAULT_RULES, ...changes });

// A deck, a hand from it and rules: what most properties are about
const situation = count => fc.constantFrom(40, 48).chain(deck => fc.record({ deck: fc.constant(deck), hand: handOf(deck, count), rules: someRules }));

/* ---------------------------------------------------------
   2. THE SLOW WAY TO THE SAME ANSWERS
   --------------------------------------------------------- */
const sum = list => list.reduce((a, b) => a + b, 0);
const costOf = (key, rules) => { const { value } = cardOf(key); return value >= 10 ? rules.figurePoints : value; };

// Are these cards a run: one suit, and one after the other in the order of the deck?
function isRun(keys, deck, rules) {
  if (keys.length < 3 || new Set(keys.map(key => key[0])).size > 1) return false;
  const values = ORDER[deck], held = new Set(keys.map(key => cardOf(key).value));
  // Try to start at each value and count upwards. Past the 12 there is nothing, or the 1 if runs may go round the corner.
  return values.some((_, from) => keys.every((_, i) => (rules.runsWrap || from + i < values.length) && held.has(values[(from + i) % values.length])));
}
const isGroup = keys => keys.length >= 3 && new Set(keys.map(key => cardOf(key).value)).size === 1;
const makesMeld = (keys, deck, rules) => isGroup(keys) || isRun(keys, deck, rules);

// Every way to choose some of `items`, from none to all of them
const subsets = items => items.reduce((all, item) => [...all, ...all.map(set => [...set, item])], [[]]);

// The fewest points that can be left over: the first card stays loose, or goes into a meld with some of the others
function fewestPoints(keys, deck, rules) {
  if (keys.length === 0) return 0;
  const [first, ...others] = keys;
  return Math.min(costOf(first, rules) + fewestPoints(others, deck, rules),
    ...subsets(others).filter(set => makesMeld([first, ...set], deck, rules)).map(set => fewestPoints(others.filter(key => !set.includes(key)), deck, rules)));
}

// The longest run in a hand (0: none)
const longestRun = (keys, deck, rules) => Math.max(0, ...subsets(keys).filter(set => isRun(set, deck, rules)).map(set => set.length));

/* ---------------------------------------------------------
   3. THE PROPERTIES
   ---------------------------------------------------------
   Each is a name, the arbitraries for its arguments and what must hold for them.
   --------------------------------------------------------- */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameCards = (a, b) => same([...a].sort(), [...b].sort());
// Complain with both answers, so that a failure shows what was found and what should have been
function agree(found, expected, what) {
  if (!same(found, expected)) throw new Error(`${what}: rules.js says ${JSON.stringify(found)}, it should be ${JSON.stringify(expected)}`);
}

const PROPERTIES = [
  ["a hand is split into real melds, and every card is in it once", [situation(8)], ({ deck, hand, rules: changes }) => {
    g.setDeckSize(deck);
    const rules = full(changes), { melds, unmatched, points } = g.evaluateHand(hand.map(cardOf), rules);
    agree(melds.every(meld => (meld.type === "run" ? isRun(keysOf(meld.cards), deck, rules) : isGroup(keysOf(meld.cards)))), true, "all melds are melds");
    agree(sameCards([...melds.flatMap(meld => keysOf(meld.cards)), ...keysOf(unmatched)], hand), true, "the same cards");
    agree(points, sum(keysOf(unmatched).map(key => costOf(key, rules))), "the points are those of the leftover cards");
  }],

  ["no other split leaves fewer points", [fc.oneof(situation(7), situation(8))], ({ deck, hand, rules: changes }) => {
    g.setDeckSize(deck);
    const rules = full(changes);
    agree(g.evaluateHand(hand.map(cardOf), rules).points, fewestPoints(hand, deck, rules), "points left over");
  }],

  // (the second hand is the same one in another order: what is remembered about the first must be right for it, but not for other rules)
  ["remembered answers are right, whatever the order of the cards and whoever's rules came before",
    [situation(7).chain(s => fc.record({ s: fc.constant(s), shuffled: fc.shuffledSubarray(s.hand, { minLength: 7 }), others: someRules }))],
    ({ s: { deck, hand, rules: changes }, shuffled, others }) => {
      g.setDeckSize(deck);
      for (const [cards, rules] of [[hand, full(changes)], [shuffled, full(others)], [shuffled, full(changes)], [hand, full(others)]]) {
        const { points, melds } = g.evalSummary(cards.map(cardOf), rules);
        const expected = fewestPoints(cards, deck, rules);
        agree([points, melds > 0], [expected, expected < sum(cards.map(key => costOf(key, rules)))], "points, and whether there is a meld");
      }
    }],

  ["a Chinchón is a run of 7 cards (or 6, by some rules), and the longest one is shown", [situation(7)], ({ deck, hand, rules: changes }) => {
    g.setDeckSize(deck);
    const rules = full(changes), longest = longestRun(hand, deck, rules), run = g.chinchonRun(hand.map(cardOf), rules);
    agree(run ? run.length : null, longest >= rules.chinchonLength ? longest : null, "length of the Chinchón");
    if (run) agree(isRun(keysOf(run), deck, rules) && keysOf(run).every(key => hand.includes(key)), true, "it is a run from the hand");
  }],

  ["you may close with a meld and few enough points, for the score that the results then show", [situation(7)], ({ deck, hand, rules: changes }) => {
    g.setDeckSize(deck);
    const rules = full(changes), info = g.getCloseInfo(hand.map(cardOf), rules);
    const points = fewestPoints(hand, deck, rules), chinchon = longestRun(hand, deck, rules) >= rules.chinchonLength;
    const melds = points < sum(hand.map(key => costOf(key, rules)));
    agree([info.canClose, info.chinchon], [chinchon || melds && points <= rules.maxUnmatchedToClose, chinchon], "may close, with a Chinchón");
    if (!info.canClose || chinchon) return;
    // (what the button promises leaves out the most that a round may cost)
    const shown = g.scoreSteps(info.unmatched, rules, { closed: true }).at(-1).total;
    agree(Math.min(info.closerScore, rules.maxRoundPoints ?? Infinity), shown, "score of the close");
  }],

  ["the best close is the best of all eight discards", [situation(8)], ({ deck, hand, rules: changes }) => {
    g.setDeckSize(deck);
    const rules = full(changes), best = g.findBestClose(hand.map(cardOf), rules);
    const closes = hand.map((_, i) => g.getCloseInfo(hand.filter((_, j) => j !== i).map(cardOf), rules)).filter(info => info.canClose);
    const worth = info => info.chinchon ? "Chinchón" : info.closerScore;
    const expected = closes.some(info => info.chinchon) ? "Chinchón" : closes.length ? Math.min(...closes.map(worth)) : null;
    agree(best && worth(best.info), expected, "the best close");
    if (best) agree(sameCards([...best.info.melds.flatMap(meld => keysOf(meld.cards)), ...keysOf(best.info.unmatched)], hand.filter((_, i) => i !== best.discardIndex)), true, "it is about the other seven cards");
  }],

  // (the melds and the leftover cards come from hands that share no card; each meld follows the rules of its owner)
  ["laying off is allowed card by card, and nothing gets rid of more points",
    [fc.constantFrom(40, 48).chain(deck => fc.record({ deck: fc.constant(deck), cards: handOf(deck, 14), owners: fc.tuple(someRules, someRules), rules: someRules }))],
    ({ deck, cards, owners, rules: changes }) => {
      g.setDeckSize(deck);
      const rules = full(changes), left = cards.slice(10);
      // at most two melds, and four leftover cards
      const melds = owners.flatMap((owner, i) => g.evaluateHand(cards.slice(i * 5, i * 5 + 5).map(cardOf), full(owner)).melds.map(meld => ({ cards: meld.cards, rules: full(owner) })));
      const moves = g.bestLayoff(left.map(cardOf), melds, rules);
      const table = melds.map(meld => keysOf(meld.cards));
      for (const { card, meld } of moves) {
        table[meld].push(keyOf(card));
        agree(makesMeld(table[meld], deck, melds[meld].rules), true, `${keyOf(card)} fits`);
      }
      const laid = moves.map(move => keyOf(move.card));
      agree(new Set(laid).size === laid.length && laid.every(key => left.includes(key)), true, "your own cards, each once");
      // The slow way: every card stays, or goes to any of the melds, and then each meld must still be one
      const most = (i, placed, points) => i === left.length
        ? (melds.every((meld, k) => makesMeld([...keysOf(meld.cards), ...placed[k]], deck, meld.rules)) ? points : 0)
        : Math.max(most(i + 1, placed, points), ...melds.map((_, k) => most(i + 1, placed.map((list, j) => j === k ? [...list, left[i]] : list), points + costOf(left[i], rules))));
      agree(sum(laid.map(key => costOf(key, rules))), most(0, melds.map(() => []), 0), "points laid off");
    }],

  ["the steps of a round add up to what the rules say", [fc.record({
    hand: handOf(40, 7), count: fc.nat(7), rules: someRules, closerRules: fc.option(someRules), closed: fc.boolean(),
    stakes: fc.constantFrom(1, 2), pot: fc.constantFrom(0, 3, 6, 9, 12),
  })], ({ hand, count, rules: changes, closerRules: theirs, closed, stakes, pot }) => {
    const rules = full(changes), closerRules = closed || theirs === null ? null : full(theirs), cards = hand.slice(0, count);
    const steps = g.scoreSteps(cards.map(cardOf), rules, { closed, closerRules, stakes, pot });
    agree(steps.map(step => step.total), steps.map((_, i) => sum(steps.slice(0, i + 1).map(step => step.change))), "each step goes on from the last");
    const cost = sum(cards.map(key => costOf(key, rules)));
    const worth = cost === 0 ? rules.closeBonus : cost === rules.freeClosePoints ? rules.freeCloseScore : cost;
    const due = closed ? worth - pot - rules.closeDiscount
              : closerRules ? Math.max(0, cost + closerRules.closePenalty + pot - rules.shield)
              : cost;                                                                              // (nobody closed)
    agree(steps.at(-1).total, Math.min(due * stakes, rules.maxRoundPoints ?? Infinity), "points of the round");
  }],
];

/* ---------------------------------------------------------
   4. RUNNING THEM
   --------------------------------------------------------- */
console.log(`seed ${SEED}, ${CASES} cases per property`);
// (fast-check has to be awaited, and `await` needs an async function: this makes one and calls it at once)
(async () => {
  let failed = 0;
  for (const [name, arbitraries, holds] of PROPERTIES) {
    // fast-check gives the details of a run to its plugins. Ours only keeps them, to print them in our own way
    let result = null;
    const keep = () => ({ onAllRunsComplete: details => { result = details; } });
    await fc.assert(fc.property(...arbitraries, holds), { seed: SEED, numRuns: CASES, plugins: [keep], noDefaultPlugins: true });
    console.log(`${result.failed ? "FAIL" : "ok  "} ${name}`);
    if (!result.failed) continue;
    failed++;
    // The smallest case that was found, one part to a line
    for (const [part, value] of Object.entries(result.counterexample[0])) console.log(`       ${part}: ${JSON.stringify(value)}`);
    console.log(`       ${result.errorInstance?.message ?? "does not hold"}`);
  }
  console.log(failed ? `PROBLEMS FOUND: ${failed}\nThe same cases again: node tools/properties.js ${CASES} --seed ${SEED}` : "property tests passed");
  process.exit(failed ? 1 : 0);
})();
