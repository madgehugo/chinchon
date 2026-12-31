"use strict";

/* =========================================================
   tools/runbot.js: a bot that plays runs ("Abuela Takes No Prisoners") in your place
   ---------------------------------------------------------
   Used by runbench.js (how hard is a run, what is a charm worth) and waiting.js (when does it pay
   to wait with the charm The Pot). One of the CPU strategies plays your cards; this file adds the
   moves that charms allow, a way to look ahead when to wait with a pot, and what it takes to play a whole table with
   seeded chance.
   ========================================================= */
const { playTurns } = require("./harness");

const MAX_ROUNDS = 300;       // a table longer than this counts as unfinished (should not happen)

// ---- The moves that charms allow (CHARM_MOVES in run.js), played simply ----
// The strategies in ai.js know nothing of them. A person can time them better than this.
// The numbers are points, and were chosen by hand: they are only meant to be sensible.
const BOT_MOVES = {
  poorHand: 32,       // Fresh Hand: swap seven cards that would leave more than this after a draw, on average (32 is usual)
  goodHand: 9,        // Órdago: double the round when they would leave less than this
  gain: 3,            // Switcheroo, Rummage: use them for at least this much...
  gainLater: 0,       // ...or for any gain from your third turn on
  peekFrom: 1,        // Peephole, Sticky Fingers: from this turn on (0 is your first)
  sleepAt: 20,        // Siesta: when you hold at most this many points, or from your third turn on
};

// Before you draw. Returns what playTurns expects: a pile, "drawn", or null to let the strategy choose.
function beforeDraw(g, p) {
  const s = g.state, rules = g.rulesFor(p), turn = Math.floor(s.turns / 2);
  const may = name => g.mayPlayCharm(p, name), use = (name, ...args) => g.runAction(p, name, args);
  // The average cost of a seven-card hand after one more draw, and the best cost with a certain eighth card
  const outlook = hand => g.expectedCostAfterDraw(hand, g.unseenCards(p, hand), rules);
  const costWith = card => g.bestAfterDiscard([...s.hands[p], card], rules).cost;
  const costWithTop = () => g.mayTakeTop(p) ? costWith(g.topDiscard()) : Infinity;        // (a rival may be guarding it)

  while (may("newHand") && outlook(s.hands[p]) > BOT_MOVES.poorHand) use("newHand");
  if (may("siesta") && (turn >= 2 || g.pointsOf(s.hands[p], rules) <= BOT_MOVES.sleepAt)) use("siesta");
  const gain = turn >= 2 ? BOT_MOVES.gainLater : BOT_MOVES.gain;

  if (may("swap")) {
    const hand = s.hands[p], top = g.topDiscard(), thrown = [...hand, top][g.bestAfterDiscard([...hand, top], rules).index];
    if (thrown !== top && outlook([...hand.filter(card => card !== thrown), top]) < outlook(hand) - gain) use("swap", g.cardKey(thrown));
  }
  if (may("steal") && turn >= BOT_MOVES.peekFrom) {
    // Slip them the card you miss least
    use("steal", g.cardKey(s.hands[p][g.bestAfterDiscard(s.hands[p], rules).index]));
  }
  if (may("dig")) {
    const cards = g.cardsToDig(p), costs = cards.map(costWith), best = Math.min(...costs);
    const otherwise = Math.min(costWithTop(), outlook(s.hands[p]));
    if (best < otherwise - gain) { use("dig", g.cardKey(cards[costs.indexOf(best)])); s.phase = "draw"; return "drawn"; }
  }
  if (may("ordago") && Math.min(costWithTop(), outlook(s.hands[p])) < BOT_MOVES.goodHand) use("ordago");
  if (may("peek") && turn >= BOT_MOVES.peekFrom) {
    use("peek");
    return g.mayTakeTop(p) && costWithTop() <= costWith(s.drawPile[s.drawPile.length - 1]) ? "discard" : "deck";
  }
  return null;
}

// Before the rival draws: a thief may steal first, as in cpuTurn (game.js). They choose the pile themselves (null).
function beforeRivalDraws(g, p) {
  if (g.theftDue(p)) g.stealCard(p);
  return null;
}

// Second Look: put the card back when the hand it leaves you with is worse than
// what the next card would give on average.
function maybeRedraw(g, p, source) {
  const s = g.state, hand = s.hands[p], rules = g.rulesFor(p);
  if (source !== "deck") return;
  s.lastDrawn = hand[hand.length - 1];
  s.phase = "discard";                          // (as humanDraw leaves it; the benchmarks draw with drawCard)
  while (g.mayPlayCharm(p, "redraw") && !g.closeOptions(p).length) {
    const before = hand.slice(0, -1);           // your seven cards before the draw
    const now = g.bestAfterDiscard(hand, rules).cost;
    if (now <= g.expectedCostAfterDraw(before, g.unseenCards(p, hand), rules)) break;
    g.runAction(p, "redraw", []);
  }
  s.phase = "draw";                             // (what playTurns goes on with)
}

// The hooks that playTurns (harness.js) needs to play seat 0 like this. `waits(g)`: play on instead of closing now?
// (Without it the bot closes as soon as it can, as the strategies do. For The Pot there is thinksAhead, below.)
const hooks = (g, waits = () => false) => ({
  beforeDraw: p => p === 0 ? beforeDraw(g, p) : beforeRivalDraws(g, p),
  afterDraw: (p, source) => { if (p === 0) maybeRedraw(g, p, source); },
  closesNow: p => p !== 0 || !waits(g),
});

// Play the table in g.state to its end: `bot` in your seat against the strategy `rival`. Returns { won, rounds, finished }.
// `afterRound()` (optional) is called at the end of every round.
function playTable(g, { bot = "finish", rival = g.state.cpuLevels[1], waits, afterRound = () => {} } = {}) {
  const s = g.state;
  g.clearQueue();
  let rounds = 0;
  while (!s.gameOver && rounds < MAX_ROUNDS) {
    rounds++;
    playTurns(g, [bot, rival], hooks(g, waits));
    afterRound();
    if (!s.gameOver) { g.nextRound(); g.clearQueue(); }
  }
  return { won: s.winner === 0, rounds, finished: s.gameOver };
}

// Seeded streams for one run or table: the shuffles, the strategies' own chance, and the choices of charms
function seedAll(g, seed) {
  g.streams = [g.makeSeededRandom(seed), g.makeSeededRandom(seed + 1e6)];       // (kept, so that bothChoices can go back to them)
  g.setRandom(g.streams[0]);
  g.setDecisionRandom(g.streams[1]);
  return g.makeSeededRandom(seed + 2e6);
}
// `n` different items of `list`, at random
function sample(list, n, rng) {
  const left = [...list];
  return Array.from({ length: Math.min(n, left.length) }, () => left.splice(Math.floor(rng() * left.length), 1)[0]);
}


/* ---------------------------------------------------------
   Looking ahead: is it better to close now, or to play on?
   ---------------------------------------------------------
   The position is played on in many "worlds": the cards you have not seen are dealt anew every time, both the
   draw pile and the rival's hand, except for the cards everybody saw the rival take. So the bot never profits
   from knowing what comes next. waiting.js explains the idea, and prepares the two tables this needs.
   --------------------------------------------------------- */
const LIMIT = 50, LOWEST = -100;                  // the totals in the table of chances; below LOWEST counts as LOWEST
const CANDIDATES = 40;                          // hands to choose the rival's from in each world (see dealUnseen)
// How good a hand is, and which kind of moment this is, as the keys of the weights
const GRADES = [7, 10, 14, 20, 30, 40, 50];       // up to 7 loose points, up to 10, ...
const gradeOf = points => { const at = GRADES.findIndex(most => points <= most); return at < 0 ? GRADES.length : at; };
const yourTurn = g => Math.floor(g.state.turns / 2) + 1;          // 1 is your first turn of the round
const momentKey = g => `${g.state.run.table <= 3 ? "early" : "late"} ${Math.min(yourTurn(g), 7)}`;
const cardsOf = g => g.state.hands[1].filter(card => !g.state.known[1].includes(card));
const rivalGrade = (g, hand) => gradeOf(g.evaluateHand(hand, g.rulesFor(1)).points);

// Deal what you have not seen anew: the rival's hand and the draw pile. `weights`: how much likelier each grade
// is than chance would have it (null: every hand is as likely).
function dealUnseen(g, rng, weights) {
  const s = g.state, known = [...s.known[1]], secret = cardsOf(g), unseen = [...s.drawPile, ...secret];
  const deal = () => { const cards = sample(unseen, unseen.length, rng); return { hand: [...known, ...cards.slice(0, secret.length)], rest: cards.slice(secret.length) }; };
  // (the best of a few by weight: the more there are, the closer this comes to the wanted distribution)
  const deals = Array.from({ length: weights ? CANDIDATES : 1 }, deal);
  const chances = deals.map(({ hand }) => weights ? weights[rivalGrade(g, hand)] + 1e-6 : 1);
  let left = rng() * chances.reduce((a, b) => a + b, 0), at = 0;
  while (at < deals.length - 1 && (left -= chances[at]) > 0) at++;
  s.hands[1] = deals[at].hand;
  s.drawPile = deals[at].rest;
}

// The chance of winning the table from these totals, before a round that player `starter` begins. `chance`: from waiting.js
function chanceFrom(g, chance, table, starter, you, them) {
  if (you > g.rulesFor(0).scoreLimit) return 0;
  if (them > g.rulesFor(1).scoreLimit) return 1;
  return chance[table][starter][(Math.max(LOWEST, you) - LOWEST) * (LIMIT - LOWEST + 1) + Math.max(LOWEST, them) - LOWEST];
}

// Both choices at a moment when seat 0 may close, for the strategy `bot`: returns { now(world), wait(world, seed), back, deal(rng) }.
//   deal   gives a world: the position with the unseen cards dealt anew
//   now    closes there; wait: plays one more turn and then closes at the first chance. Both return worth()
//   back   puts the real position back. (After a world the game in g.state is in ruins until then.)
// `worth()` is asked right after the round has ended; without it, the chance of winning the table.
function bothChoices(g, { weights, chance }, bot, worth) {
  const s = g.state, saved = JSON.stringify(g.snapshotGame()), key = momentKey(g), index = g.STRATEGIES[bot].chooseClose(0);
  const { table } = s.run, before = [...s.totals], starter = s.startPlayer, streams = g.streams;
  worth ??= () => {
    const { closer, chinchon, points } = s.roundResult;
    return chinchon ? (closer === 0 ? 1 : 0) : chanceFrom(g, chance, table, 1 - starter, before[0] + points[0], before[1] + points[1]);
  };
  const reset = () => { g.clearQueue(); g.restoreGame(JSON.parse(saved)); };
  const enter = world => { reset(); if (world) Object.assign(s, { hands: world.hands.map(h => [...h]), drawPile: [...world.drawPile], known: world.known.map(c => [...c]) }); };
  return {
    deal(rng) {
      reset(); dealUnseen(g, rng, weights[key]);
      return { hands: s.hands, drawPile: s.drawPile, known: s.known };
    },
    now(world) { enter(world); g.closeRound(0, index); return worth(); },
    wait(world, seed) {
      enter(world);
      g.setRandom(g.makeSeededRandom(seed)); g.setDecisionRandom(g.makeSeededRandom(seed + 1));
      g.playOn(0, g.STRATEGIES[bot].chooseDiscard(0));
      g.clearQueue();
      playTurns(g, [bot, s.cpuLevels[1]], hooks(g));
      return worth();
    },
    back() { reset(); g.setRandom(streams[0]); g.setDecisionRandom(streams[1]); },
  };
}

// A bot that knows when to wait: `waits` for hooks and playTable. It looks at up to MOST_WORLDS worlds, and stops
// early when closing is clearly better. `tables`: what waiting.js has prepared.
const MOST_WORLDS = 60, FIRST_LOOK = 12;
function thinksAhead(g, tables, bot = "finish") {
  return () => {
    if (!g.rulesFor(0).potStep) return false;
    const { deals, turns, run } = g.state, seed = 1e6 + 7919 * (run.seed % 1e6) + 1000 * deals + 10 * turns;       // (any number that is the same every time)
    const choices = bothChoices(g, tables, bot), rng = g.makeSeededRandom(seed);
    let n = 0, sum = 0, squares = 0;
    while (n < MOST_WORLDS) {
      const world = choices.deal(rng), d = choices.wait(world, seed + 3 * n) - choices.now(world);
      n++; sum += d; squares += d * d;
      if (n % FIRST_LOOK === 0 && sum < -1.5 * Math.sqrt(squares - sum * sum / n)) break;       // (the sum, and its standard error)
    }
    choices.back();
    return sum > 0;
  };
}

module.exports = { hooks, playTable, seedAll, sample, LIMIT, LOWEST, GRADES, yourTurn, momentKey, rivalGrade, dealUnseen, chanceFrom, bothChoices, thinksAhead };
