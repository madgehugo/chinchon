/* =========================================================
   challenges.js: the challenges of "Abuela Takes No Prisoners" and what counts towards them
   ---------------------------------------------------------
   Everybody starts with ten charms (STARTING_CHARMS in run.js). Each of the others, and the rule
   Grudge, is the reward for one challenge: something to do at the table that has to do with what
   you get for it. The list, with the reasons, is in ROGUELIKE.md.

   A challenge is judged at the end of a round, from the cards on the table and from a few facts that
   those cannot tell any more, such as which cards you took from the discard pile. The facts are kept
   in state.run.feats, so they are saved with the run:
     done    the ids of the challenges done in this run, in that order
     table   about the table you are at (noTableFeats below)
     round   about the round in progress (noRoundFeats)
   This file only notes them. Like run.js it never touches the page or the storage, and what a
   finished challenge unlocks concerns the next run, never this one (`pool` in state.run).

   Loads after run.js. The engine calls the functions that start with `note` at the right moments.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   1. WHAT IS REMEMBERED ALONG THE WAY
   --------------------------------------------------------- */
const LOW_CLOSE = 3;                  // "a close with few loose points" has at most this many (Tip Jar)
const BIG_ROUND = 20;                 // a round that costs you this much hurts: it also earns a grudge (run.js)

const NAP_POINTS = 40;                // a rival who scores this much when you close early was caught napping (Siesta)

const noTableFeats = () => ({
  clean: 0,                           // how often you closed with no loose cards
  fours: 0,                           // how often you closed with a group of four
  low: 0,                             // how often you closed with LOW_CLOSE loose points or fewer
  worst: 0,                           // the most points that a round has cost you
  highest: 0,                         // the highest that your total has been after a round
});
const noRoundFeats = () => ({
  passed: null,                       // the fewest loose points of any close you could have made and did not (null: none)
  taken: [],                          // the cards you took from the discard pile (their keys)
});
// (`resets`: how often the challenges had been reset when `done` was last right; `wasReset`: did that happen during this run? See dropOldFeats)
const noFeats = (resets = 0) => ({ done: [], resets, wasReset: false, table: noTableFeats(), round: noRoundFeats() });

// The challenges have been reset `resets` times (recordChallenges in run_record.js). If that is more often than this run knows
// of, what it did before no longer counts, nor what it has counted at this table and in this round: else the next round would
// complete the same challenge again at once. (Your total at the table stays, so points from before can still help with Órdago's:
// you have yet to win the table.)
function dropOldFeats(run, resets) {
  if (run.feats.resets < resets) run.feats = { ...noFeats(resets), wasReset: true };
}

// Player p took `card` from the discard pile (drawCard in game.js, Rummage in run.js)
function noteTaken(p, card) {
  if (state.run && p === 0) state.run.feats.round.taken.push(cardKey(card));
}

// Player p got `card` from the rival's hand (Sticky Fingers, or a rival who steals and leaves you one), so it no longer
// counts as one from the pile
function noteStolen(p, card) {
  if (!state.run || p !== 0) return;
  const { round } = state.run.feats;
  round.taken = round.taken.filter(key => key !== cardKey(card));
}

// You could have closed in any of these ways (from closeOptions) and played on (playOn in game.js)
function notePassedUp(options) {
  const { round } = state.run.feats, fewest = Math.min(...options.map(({ info }) => info.points));
  round.passed = Math.min(round.passed ?? Infinity, fewest);
}

/* ---------------------------------------------------------
   2. THE CHALLENGES
   ---------------------------------------------------------
   The id of a challenge is the id of its reward: a charm, or "grudge". Each has one of
     count, goal:  done once count(x) reaches the goal
     when:         a function that says whether it is done
   Both get `x`, the news of the round that has just ended (roundNews below).
   A Chinchón is a close like any other here, except for Siesta: the rival scores nothing then.
   --------------------------------------------------------- */
const CHALLENGES = {
  pot:            { when: x => x.closed && x.round.passed !== null && x.fewest < x.round.passed },    // wait, and do better than any close you passed up
  grudge:         { when: x => x.tableWon && x.table.worst >= BIG_ROUND },                           // win a table in spite of a terrible round
  lightFigures:   { when: x => x.closed && x.hand.filter(card => card.value >= 10).length >= 6 },
  cleanSweep:     { count: x => x.table.clean, goal: 2 },
  handsOff:       { count: x => x.table.fours, goal: 2 },
  littleChinchon: { when: x => x.closed && x.hasMeld("run", 5) },
  roundTrip:      { when: x => x.closed && [1, 12].every(value => x.melded.some(card => card.value === value)) },
  ordago:         { when: x => x.tableWon && x.table.highest >= 40 },                                // win a table by a whisker
  tipJar:         { count: x => x.table.low, goal: 3 },
  stickyFingers:  { when: x => x.closed && x.melded.filter(x.wasTaken).length >= 3 },
  siesta:         { when: x => x.closed && rivalTurns() <= 1 && !state.roundResult.chinchon && state.roundPoints[1] >= NAP_POINTS },   // (nobody scores a round won with a Chinchón)
  headStart:      { when: x => state.round === 1 && state.totals[0] <= -10 },
};

// How many turns the rival has had this round. (`state.turns` counts everybody's, and the player who
// started has the odd one. The turn that Siesta makes them miss is in it too, once it is their turn.)
function rivalTurns() {
  const played = state.startPlayer === 0 ? Math.floor(state.turns / 2) : Math.ceil(state.turns / 2);
  const missed = (state.charmsUsed[0].siesta ?? 0) - (state.skipNext ? 1 : 0);
  return played - missed;
}

// What the challenges ask about the round that has just ended
function roundNews() {
  const { table, round } = state.run.feats, rules = rulesFor(0), hand = state.hands[0], { melds, unmatched } = state.roundDetail[0];
  return {
    table, round, hand,                                          // (hand: the seven cards you ended the round with)
    closed: state.roundResult.closer === 0,
    tableWon: state.winner === 0,                                // (null while the table goes on)
    loose: pointsOfCards(unmatched, rules),
    fewest: evaluateHand(hand, rules).points,                    // (the same, but for some Chinchóns, whose best split is another)
    melded: melds.flatMap(meld => meld.cards),                   // your cards in groups and sequences, as the results show them
    // Is there a group or run of `size` cards or more in your hand, however the game has split it?
    hasMeld: (type, size) => findAllMelds(hand, rules).some(meld => meld.type === type && meld.indices.length >= size),
    // Did you take this card from the discard pile? (And did you keep it: everybody then knows that you have it)
    wasTaken: card => round.taken.includes(cardKey(card)) && state.known[0].includes(card),
  };
}

// What the round that is over cost you (nobody scores a round won with a Chinchón)
const yourRoundPoints = () => state.roundResult.chinchon ? 0 : state.roundPoints[0];

// Called when a round of a run has been scored (endGame and finishRoundScoring in game.js): bring the facts
// about the table up to date, count a grudge, and see which challenges are now done
function noteRound() {
  const { run } = state;
  if (run.phase !== "playing") return;                           // (given up meanwhile)
  const { table, done } = run.feats, news = roundNews();
  const points = yourRoundPoints();
  table.worst = Math.max(table.worst, points);
  table.highest = Math.max(table.highest, state.totals[0]);
  if (news.closed && news.loose === 0) table.clean++;
  if (news.closed && news.hasMeld("group", 4)) table.fours++;
  if (news.closed && news.loose <= LOW_CLOSE) table.low++;
  if (points >= BIG_ROUND) earnGrudge();                         // (run.js)
  for (const [id, { count, goal, when }] of Object.entries(CHALLENGES)) {
    if (!done.includes(id) && (when ? when(news) : count(news) >= goal)) done.push(id);
  }
}

// Are these the feats of a run that this version can go on with? (isValidRun in run.js)
function areValidFeats(feats) {
  const counts = Boolean(feats?.table) && Object.keys(noTableFeats()).every(key => Number.isFinite(feats.table[key]));
  return counts && Number.isInteger(feats.resets) && typeof feats.wasReset === "boolean" && Array.isArray(feats.done) && feats.done.every(id => Object.hasOwn(CHALLENGES, id)) &&
         Boolean(feats.round) && (feats.round.passed === null || Number.isFinite(feats.round.passed)) && Array.isArray(feats.round.taken);
}
