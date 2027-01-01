/* =========================================================
   tests.js: self-tests for the rules, run when the page loads
   ---------------------------------------------------------
   They run only while developing (the page opened from disk or localhost, or
   with ?test in its address; see DEVELOPING in start.js), so players never
   wait for them. Open the browser console (F12 > Console) to see the results. Each group
   prints one "All ... tests passed" line; a failing check logs
   "TEST FAILED: ...". tools/harness.js loads this file too.
   ========================================================= */

"use strict";

function runSelfTests() {
  const originalDeck = DECK_SIZE;
  setDeckSize(40);                                // the tests below assume the 40-card deck
  try { runTests40(); runTests48(); runTestsAI(); runTestsRules(); runTestsCharms(); runTestsRunTable(); runTestsRun(); runTestsChallenges(); runTestsStandings(); runTestsRoundDetail(); runTestsUndo(); runTestsI18n(); }
  finally { setDeckSize(originalDeck); }          // always restore the player's choice
}

// One test group's checker: check(condition, label) logs "TEST FAILED: label" when the
// condition is false, and done() prints a summary line for the group.
// (Returning an object of two functions that share `failures` is a "closure": each
// function keeps access to the variable after makeChecker has returned.)
function makeChecker(group) {
  let failures = 0;
  return {
    check(ok, label) { if (!ok) { failures++; console.error("TEST FAILED:", label); } },
    done() { console.log(failures === 0 ? `All ${group} tests passed.` : `${failures} ${group} test(s) failed.`); },
  };
}

// 48-card deck: 8 and 9 exist, so 7-8-9-10 are consecutive
function runTests48() {
  setDeckSize(48);
  const c = (value, suit) => ({ value, suit });   // shorthand card builder
  const { check, done } = makeChecker("48-card");

  check(createDeck().length === 48, "48-card deck has 48 cards");
  let r = evaluateHand([c(7,"oros"), c(8,"oros"), c(9,"oros"), c(10,"oros")], DEFAULT_RULES);
  check(r.melds.length === 1 && r.points === 0, "7-8-9-10 is one run");
  r = evaluateHand([c(8,"copas"), c(8,"oros"), c(8,"bastos"), c(9,"oros")], DEFAULT_RULES);
  check(r.melds.length === 1 && r.points === 9, "group of 8s leaves the 9");
  check(cardPoints(c(9,"oros"), DEFAULT_RULES) === 9 && cardPoints(c(12,"oros"), DEFAULT_RULES) === 10, "9 scores 9, figures score 10");
  const chin = [4,5,6,7,8,9,10].map(v => c(v, "espadas"));
  check(getCloseInfo(chin, DEFAULT_RULES).chinchon, "Chinchón across the 7/8 boundary");
  setDeckSize(40);                                // the groups after this one assume 40 cards
  done();
}

function runTests40() {
  const c = (value, suit) => ({ value, suit });
  const { check, done } = makeChecker("hand-evaluation");

  // Run across the 7 -> 10 gap
  let r = getCloseInfo([c(7,"oros"), c(10,"oros"), c(11,"oros"), c(1,"copas")], DEFAULT_RULES);
  check(r.melds.length === 1 && r.melds[0].type === "run", "7-10-11 is a run");

  // No wrap-around: 12, 1, 2 is NOT a run
  r = evaluateHand([c(12,"oros"), c(1,"oros"), c(2,"oros")], DEFAULT_RULES);
  check(r.melds.length === 0, "12-1-2 is not a run");

  // Group of three
  r = evaluateHand([c(5,"oros"), c(5,"copas"), c(5,"bastos"), c(2,"espadas")], DEFAULT_RULES);
  check(r.melds.length === 1 && r.points === 2, "group of three 5s");

  // Chinchón: 7 consecutive cards of one suit
  const chin = [1,2,3,4,5,6,7].map(v => c(v, "oros"));
  r = getCloseInfo(chin, DEFAULT_RULES);
  check(r.chinchon && r.canClose && r.closerScore === null, "Chinchón detected");

  // All cards matched but not Chinchón: runs 1-4 oros + 5-7 copas -> -10
  r = getCloseInfo([1,2,3,4].map(v => c(v,"oros")).concat([5,6,7].map(v => c(v,"copas"))), DEFAULT_RULES);
  check(!r.chinchon && r.canClose && r.closerScore === -10, "no unmatched = -10");

  // Close allowed with exactly 7 unmatched points (meld + 3 + 4)
  r = getCloseInfo([c(1,"oros"), c(2,"oros"), c(3,"oros"), c(3,"copas"), c(4,"espadas")], DEFAULT_RULES);
  check(r.canClose && r.points === 7 && r.closerScore === 7, "close at 7 points");

  // Not allowed with 8 unmatched points
  r = getCloseInfo([c(1,"oros"), c(2,"oros"), c(3,"oros"), c(4,"copas"), c(4,"espadas")], DEFAULT_RULES);
  check(!r.canClose, "cannot close at 8 points");

  // Not allowed without a meld, even if points are low
  r = getCloseInfo([c(1,"oros"), c(2,"copas"), c(3,"espadas")], DEFAULT_RULES);
  check(!r.canClose, "cannot close without a meld");

  // The engine picks the best arrangement, not the first one it finds
  r = evaluateHand([c(6,"oros"), c(6,"copas"), c(6,"bastos"), c(5,"oros"), c(7,"oros")], DEFAULT_RULES);
  // The 6 of oros fits the run 5-6-7 OR the group of 6s, but not both.
  // Run leaves 6+6 = 12 points; group leaves 5+7 = 12 points.
  check(r.points === 12 && r.melds.length === 1, "overlapping melds: card used once");

  // With four 6s, the best split uses BOTH melds: run 5-6-7 of oros takes
  // the 6 of oros, and the other three 6s form a group -> 0 points left.
  r = evaluateHand([c(6,"oros"), c(6,"copas"), c(6,"bastos"), c(6,"espadas"), c(5,"oros"), c(7,"oros")], DEFAULT_RULES);
  check(r.points === 0 && r.melds.length === 2, "run + group sharing a value");

  // findBestClose: 8 cards, discarding the loose 12 allows -10
  const eight = [1,2,3,4].map(v => c(v,"oros")).concat([5,6,7].map(v => c(v,"copas")), [c(12,"bastos")]);
  const bc = findBestClose(eight, DEFAULT_RULES);
  check(bc && eight[bc.discardIndex].value === 12 && bc.info.closerScore === -10,
        "findBestClose picks the 12 to discard");

  // isMeld: all the cards together make one meld
  check(isMeld([c(3,"oros"), c(3,"copas"), c(3,"bastos"), c(3,"espadas")], DEFAULT_RULES), "four 3s are one meld");
  check(isMeld([c(7,"copas"), c(10,"copas"), c(11,"copas")], DEFAULT_RULES), "7-10-11 is one meld");
  check(!isMeld([c(4,"copas"), c(5,"copas"), c(6,"copas"), c(6,"oros")], DEFAULT_RULES), "a run plus a stray card is not one meld");

  // Laying off: a card laid off can be built on (7 then 10 onto 4-5-6 of copas)
  const run456 = [c(4,"copas"), c(5,"copas"), c(6,"copas")];
  // (bestLayoff wants to know who made each meld: { cards, rules })
  const layoff = (cards, ...melds) => bestLayoff(cards, melds.map(m => ({ cards: m, rules: DEFAULT_RULES })), DEFAULT_RULES);
  let lo = layoff([c(10,"copas"), c(12,"oros"), c(7,"copas")], run456);
  check(lo.length === 2 && lo[0].card.value === 7 && lo[1].card.value === 10, "lay off 7 then 10 onto 4-5-6");
  // The 5 of bastos fits the group of 5s or the run 6-7-10, but only the run then takes the 4 as well
  const fives = [c(5,"oros"), c(5,"copas"), c(5,"espadas")];
  const run67 = [c(6,"bastos"), c(7,"bastos"), c(10,"bastos")];
  lo = layoff([c(5,"bastos"), c(4,"bastos")], fives, run67);
  check(lo.length === 2 && lo.every(m => m.meld === 1), "lay off onto the meld that lets more cards follow");
  check(layoff([c(12,"oros")], run456).length === 0, "nothing to lay off");

  done();
}

// The CPU's helper functions (ai.js)
function runTestsAI() {
  const c = (value, suit) => ({ value, suit });
  const { check, done } = makeChecker("CPU helper");
  const savedKnown = state.known, savedIn = state.inGame, savedDiscards = state.discardPile;
  const savedHands = state.hands, savedTotals = state.totals, savedTurns = state.turns;
  state.inGame = [true, true, true, true];

  // handCost: the unmatched points, or a big reward for a Chinchón
  const closable = [c(1,"oros"), c(2,"oros"), c(3,"oros"), c(4,"copas"), c(2,"bastos")];   // 6 points
  check(handCost(closable, DEFAULT_RULES) === 6, "hand cost is the unmatched points");
  check(handCost([1,2,3,4,5,6,7].map(v => c(v, "copas")), DEFAULT_RULES) === -SMART.chinchonValue, "a Chinchón is worth SMART.chinchonValue");

  // unseenCards: everything except my hand, the discard pile and cards others are known to hold
  state.known = [[], [c(5, "oros")], [], []];
  state.discardPile = [c(7, "copas")];
  const unseen = unseenCards(0, closable).map(cardKey);
  check(unseen.length === 40 - 5 - 1 - 1, "unseen = deck minus hand, discards and known cards");
  check(!unseen.includes("o5") && !unseen.includes("c7") && unseen.includes("e12"), "unseen leaves out exactly the seen cards");

  // cpuBestClose: no closing in the first lap, and never a close that goes over the score limit.
  // The 8-card hand closes on 7 points at best (discard the 12, keep the 7).
  const eight = [c(1,"oros"), c(2,"oros"), c(3,"oros"), c(4,"copas"), c(5,"copas"), c(6,"copas"), c(7,"bastos"), c(12,"bastos")];
  state.hands = [eight, [], [], []];
  state.totals = [0, 0, 0, 0];
  state.turns = 3;                                  // 4 players, only 3 turns played: first lap
  check(!closingAllowed(0) && cpuBestClose(0) === null, "nobody closes in the first lap");
  check(closeOptions(0).length === 0, "the human cannot close in the first lap either");
  state.turns = 4;
  check(closingAllowed(0) && cpuBestClose(0) !== null, "closing allowed once everyone has played");
  state.totals = [DEFAULT_RULES.scoreLimit - 7, 0, 0, 0];
  check(cpuBestClose(0) !== null, "a close that lands exactly on the limit is fine");
  state.totals = [DEFAULT_RULES.scoreLimit - 6, 0, 0, 0];
  check(cpuBestClose(0) === null, "a CPU does not close if it would go over the limit");

  // planner (the hard CPUs): the value of a hand, lower = better
  for (const size of [40, 48]) {
    const { suitWeights, numberWeights, mixWeights, mixBias, tables } = HAND_MODEL[size];
    const numbers = size / SUITS.length, turns = PLANNED_TURNS + 1;
    check(suitWeights.length === numbers && numberWeights.length === numbers, `${size}-card model: one row per number`);
    check([2, 3, 4].every(n => tables[n].output.length === turns && tables[n].closeRisk.length === turns &&
                               tables[n].offerOdds.length === numbers &&
                               tables[n].output.every(row => row.length === mixBias.length + 2)), `${size}-card model: complete tables`);
    check([...suitWeights, ...numberWeights, ...mixWeights].flat().every(Number.isFinite), `${size}-card model: only numbers`);
  }
  const table = plannerTable(), value = (hand, turn) => handValue(handFacts(hand, DEFAULT_RULES), turn, table);
  const strong = [1,2,3].map(v => c(v,"oros")).concat([6,7].map(v => c(v,"copas")), [c(2,"bastos"), c(7,"bastos")]);
  const weak   = [c(1,"oros"), c(4,"copas"), c(6,"bastos"), c(10,"espadas"), c(11,"oros"), c(12,"copas"), c(12,"bastos")];
  check([0, 2, 5].every(turn => value(strong, turn) < value(weak, turn)), "planner: a run and near-melds beat loose high cards");
  const swapped = strong.map(card => c(card.value, SUITS[(SUITS.indexOf(card.suit) + 1) % 4]));
  check(Math.abs(value(strong, 2) - value(swapped, 2)) < 1e-9, "planner: swapping suits does not change a hand's value");
  check(value([1,2,3,4,5,6,7].map(v => c(v,"copas")), 0) === -PLANNER.chinchonValue, "planner: a Chinchón has its own value");

  // suggestMove: the hard CPU's move for player 0, with its reason
  const savedPhase = state.phase, savedDraw = state.drawPile, savedReshuffles = state.maxReshuffles;
  const suggests = (move, key, card) => {
    const s = suggestMove(0);
    return s.move === move && s.reason[0].key === key && (card ? cardKey(s.card) === card : s.card === null);
  };
  state.phase = "discard"; state.known = [[], [], [], []];
  state.drawPile = createDeck().slice(0, 20); state.maxReshuffles = 2;
  state.totals = [0, 0, 0, 0];
  check(suggests("close", "advice.close", "b12"), "advice: close, throwing the 12");
  state.totals = [DEFAULT_RULES.scoreLimit - 6, 0, 0, 0];
  const declined = suggestMove(0);
  check(declined.move === "throw" && declined.reason[1].key === "advice.overLimit", "advice: no close over the limit, and it says so");
  state.totals = [0, 0, 0, 0];
  state.hands[0] = [1,2,3,4].map(v => c(v,"oros")).concat([5,6,7].map(v => c(v,"copas")), [c(12,"bastos")]);
  check(suggests("close", "advice.closePerfect", "b12"), "advice: close with -10");
  state.hands[0] = [1,2,3,4,5,6,7].map(v => c(v,"oros")).concat([c(12,"bastos")]);
  check(suggests("close", "advice.closeChinchon", "b12"), "advice: close with a Chinchón");
  state.turns = 3;                                  // first lap: no closing, so throw a card instead
  check(suggestMove(0).move === "throw", "advice: never a close in the first lap");
  state.phase = "draw"; state.turns = 8;
  state.hands[0] = [c(7,"oros"), c(7,"bastos"), c(1,"oros"), c(2,"copas"), c(4,"espadas"), c(11,"bastos"), c(12,"copas")];
  state.discardPile = [c(7,"copas")];
  check(suggests("discard", "advice.take"), "advice: take the third 7");
  state.discardPile = [c(12,"espadas")];
  check(suggests("deck", "advice.deck"), "advice: leave a useless 12");
  state.drawPile = []; state.maxReshuffles = 0;
  check(suggests("deck", "advice.lastStop"), "advice: with the deck used up, a useless card means ending the round");
  state.discardPile = [c(7,"copas")];
  check(suggests("discard", "advice.lastTake"), "advice: ...and a useful one is taken");
  state.phase = savedPhase; state.drawPile = savedDraw; state.maxReshuffles = savedReshuffles;

  // leave the game state as we found it
  state.hands = savedHands; state.totals = savedTotals; state.turns = savedTurns;
  state.known = savedKnown; state.inGame = savedIn; state.discardPile = savedDiscards;
  done();
}

// Games with other rules than DEFAULT_RULES, and saved games from before they had any
// (what happens after a Chinchón that does not end the game is in tests/browser/results_panel.js)
function runTestsRules() {
  const c = (value, suit) => ({ value, suit });
  const { check, done } = makeChecker("rules");
  // DEFAULT_RULES with some of them changed: withRules({ closeBonus: -25 })
  const withRules = changes => ({ ...DEFAULT_RULES, ...changes });
  const run = [c(1,"oros"), c(2,"oros"), c(3,"oros")];          // every hand below has this meld

  // A closing limit of 5
  const limit5 = withRules({ maxUnmatchedToClose: 5 });
  const canClose = (rest, rules) => getCloseInfo([...run, ...rest], rules).canClose;
  check(canClose([c(5,"copas")], limit5), "limit 5: close on 5 points");
  check(!canClose([c(6,"copas")], limit5) && canClose([c(6,"copas")], DEFAULT_RULES), "limit 5: no close on 6 points");
  check(!canClose([c(3,"copas"), c(4,"espadas")], limit5), "limit 5: no close on 7 points");
  // findBestClose passes the rules on: without the 12, 6 points are left
  const loose6 = [...run, c(6,"copas"), c(12,"bastos")];
  check(findBestClose(loose6, limit5) === null && findBestClose(loose6, DEFAULT_RULES) !== null, "limit 5: findBestClose follows it");

  // Another close bonus
  const bonus = getCloseInfo(run, withRules({ closeBonus: -25 }));
  check(bonus.perfect && bonus.closerScore === -25, "a close with no unmatched cards scores the bonus of these rules");
  const plus3 = withRules({ closeBonus: 3 });
  check(getCloseInfo(run, plus3).perfect && !getCloseInfo([...run, c(3,"copas")], plus3).perfect,
        "a close on 3 points is not a perfect one, even when that scores 3 too");

  // In a game: closeOptions and the CPUs go by state.rules. This hand closes on 6 points at best.
  const saved = { rules: state.rules, hands: state.hands, totals: state.totals, turns: state.turns, inGame: state.inGame };
  state.inGame = [true, true, true, true]; state.turns = 8;
  state.hands = [[...run, c(4,"copas"), c(5,"copas"), c(6,"copas"), c(6,"bastos"), c(12,"bastos")], [], [], []];
  state.totals = [45, 0, 0, 0];
  state.rules = withRules({});
  check(closeOptions(0).length === 1 && cpuBestClose(0) !== null, "default rules: this hand can close");
  state.rules = limit5;
  check(closeOptions(0).length === 0 && cpuBestClose(0) === null, "limit 5: neither you nor a CPU can close with it");
  state.rules = withRules({ scoreLimit: 50 });
  check(closeOptions(0).length === 1 && cpuBestClose(0) === null, "score limit 50: a CPU does not close to 51");
  Object.assign(state, saved);                      // (copies the saved fields back into state)

  // Saved games: version 5 had no rules and gets the defaults; later ones keep their own
  const old = upgradeSave({ version: 5, round: 3 });
  check(old.version === SAVE_VERSION && old.round === 3 && old.rules.scoreLimit === 100, "a version 5 save gets the default rules");
  const own = upgradeSave({ version: SAVE_VERSION, rules: { scoreLimit: 60 } });
  check(own.rules.scoreLimit === 60 && own.rules.closeBonus === -10, "a save keeps its own rules, and gets the default of one it lacks");
  const six = upgradeSave({ version: 6, rules: { scoreLimit: 60 } });
  check(six.version === SAVE_VERSION && six.rules.scoreLimit === 60 && six.uncounted === false, "a version 6 save counts, and keeps its rules");
  check(old.uncounted === false && upgradeSave({ version: SAVE_VERSION, uncounted: true }).uncounted === true, "a game that no longer counts stays so");
  const seven = upgradeSave({ version: 7, numPlayers: 3, uncounted: true });
  check(seven.seatRules === null && seven.charmsUsed.length === 3 && seven.stakes === 1 && seven.uncounted, "a version 7 save has no rules per seat and no charms used");
  const nine = upgradeSave({ version: 9, numPlayers: 2, inGame: [true, true], redrawsUsed: [1, 0], uncounted: false });
  check(nine.charmsUsed[0].redraw === 1 && !("redraw" in nine.charmsUsed[1]) && !nine.peeking && !nine.skipNext, "a version 9 save knows that Second Look was used");
  const eight = upgradeSave({ version: 8, inGame: [false, true, false] });
  check(eight.outRound.join() === "0,,0", "a version 8 save does not know when players went out");     // (null joins as "")
  check(upgradeSave({ version: 4 }).version === 4 && upgradeSave(null) === null, "older saves are not touched");
  done();
}

// The charms of a run (run.js), one by one and combined, as rules for a single hand
function runTestsCharms() {
  const { check, done } = makeChecker("charm");
  // Cards from their keys, to keep the hands below short: cards("o1 c12") is the 1 of oros and the 12 of copas
  const suitOf = Object.fromEntries(SUITS.map(suit => [suit[0], suit]));
  const cards = keys => keys.split(" ").map(key => ({ suit: suitOf[key[0]], value: Number(key.slice(1)) }));
  const withCharms = (...ids) => runRules(ids, RIVALS.primo)[0];       // your rules with these charms
  const none = withCharms();
  const score = (keys, rules) => getCloseInfo(cards(keys), rules).closerScore;   // null = this hand may not close
  const show = list => list.map(cardKey).join(" ");

  check(none.scoreLimit === 50 && charmIds().every(id => Object.keys(CHARMS[id]).every(rule => rule in DEFAULT_RULES)),
        "every charm changes a rule that exists");
  const changed = charmIds().flatMap(id => Object.keys(CHARMS[id]));
  check(new Set(changed).size === changed.length, "no two charms change the same rule");
  check(runRules(["heavyHand"], RIVALS.camarero)[1].closePenalty === 3 && runRules(["openDoor"], RIVALS.primo)[1].maxUnmatchedToClose === 7,
        "a rival has their own rule, and none of your charms");

  // Pairs of charms: the bonus takes the place of what one of the two says
  const paired = Object.values(PAIRS).flatMap(pair => pair.charms);
  check(new Set(paired).size === paired.length && paired.every(id => id in CHARMS), "no charm is in two pairs");
  check(Object.values(PAIRS).every(({ charms, rules }) => Object.keys(rules).every(rule => charms.some(id => rule in CHARMS[id])) &&
        Object.entries(rules).every(([rule, value]) => runRules(charms, {})[0][rule] === value && charms.every(id => runRules([id], {})[0][rule] !== value))),
        "a pair makes one of its charms stronger, and only with both");
  check(isChinchon(cards("o11 o12 o1 o2 o3 c7 b4"), withCharms("littleChinchon", "roundTrip")) && !isChinchon(cards("o11 o12 o1 o2 c3 c7 b4"), withCharms("littleChinchon", "roundTrip")),
        "The Grand Tour: five in a row, round the corner too");
  check(score("o1 o2 o3 c10 e12", withCharms("lightFigures", "openDoor")) === 10, "Dance Floor: close with two loose figures");
  check(score("o1 o2 o3 o4 c5 c6 c7", withCharms("cleanSweep", "handsOff")) === -40, "Spotless");
  check(score("o1 o2 o3 c5 c6 c7 e7", withCharms("luckySeven", "tipJar")) === -7, "Lucky Tips");

  // The levels: each adds one restriction to those before it
  check(LEVELS.length === 5 && LEVELS.every(change => Object.keys(change).every(key => key in USUAL)) &&
        JSON.stringify(strictness(0)) === JSON.stringify(USUAL), "five levels, and level 0 is the usual game");
  check(LEVELS.every((change, i) => Object.keys(USUAL).filter(key => strictness(i + 1)[key] !== strictness(i)[key]).join() === Object.keys(change).join()),
        "every level adds one restriction");
  const [me, them] = runRules([], RIVALS.primo, 1);
  check(me.scoreLimit === 45 && them.scoreLimit === 50, "level 1: your limit is 45, the rival's 50");

  // Open Door: up to 10 points
  check(score("o1 o2 o3 c4 e6", none) === null && score("o1 o2 o3 c4 e6", withCharms("openDoor")) === 10, "Open Door closes on 10");
  check(score("o1 o2 o3 c5 e6", withCharms("openDoor")) === null, "...but not on 11");

  // Clean Sweep: only a close with nothing left over
  check(score("o1 o2 o3 o4 c5 c6 c7", withCharms("cleanSweep")) === -25 && score("o1 o2 o3 c2", withCharms("cleanSweep")) === 2, "Clean Sweep");

  // Light Figures: 7 each, and the cheapest split may be another one
  const light = withCharms("lightFigures");
  check(pointsOf(cards("o10 c11 e12 b1"), none) === 31 && pointsOf(cards("o10 c11 e12 b1"), light) === 22, "Light Figures: 7 for each figure");
  check(pointsOf(cards("o10 c11 e12 b1"), none) === 31, "...and the remembered answer for other rules is still right");
  check(score("o1 o2 o3 c12", none) === null && score("o1 o2 o3 c12", light) === 7 && score("o1 o2 o3 c12 e1", light) === null,
        "...so one loose figure is few enough to close with, but nothing next to it");

  // Round Trip: runs round the corner
  const trip = withCharms("roundTrip");
  check(!isMeld(cards("o11 o12 o1"), none) && isMeld(cards("o1 o11 o12"), trip) && isMeld(cards("o12 o1 o2"), trip), "Round Trip: 11-12-1 and 12-1-2");
  check(!isMeld(cards("o12 o1 c2"), trip) && !isMeld(cards("o11 o1 o2"), trip), "...one suit, and none missing");
  check(isMeld(cards("o10 o11 o12"), trip) && isMeld(cards("o7 o10 o11"), trip), "...and runs that do not wrap as before");
  check(isMeld(createDeck().slice(0, 10), trip) && !isMeld(createDeck().slice(0, 11), trip), "a whole suit is one run, whatever was laid off on it");
  const corner = cards("o10 o11 o12 o1 o2 o3 o4");
  check(getCloseInfo(corner, trip).chinchon && !getCloseInfo(corner, none).chinchon, "a Chinchón round the corner");
  check(isSingleSuitRun(corner, trip) && !isSingleSuitRun(corner, none), "...the CPUs' quick check agrees");
  // (that quick check against the thorough one, for every 7 cards of one suit)
  check(combinations(createDeck().slice(0, 10), 7).every(hand =>
          isSingleSuitRun(hand, trip) === isChinchon(hand, trip) && isSingleSuitRun(hand, none) === isChinchon(hand, none)),
        "...for every seven cards of a suit");
  check(show(inMeldOrder(cards("o1 o12 o2 o11"))) === "o11 o12 o1 o2" && show(inMeldOrder(cards("o7 o5 o6"))) === "o5 o6 o7" &&
        inMeldOrder(cards("o3 c3 e3")).length === 3, "a wrapped run is shown in the order it is played");

  // Lucky Seven: exactly 7
  const lucky = withCharms("luckySeven");
  check(score("o1 o2 o3 c7", lucky) === 0 && score("o1 o2 o3 c6", lucky) === 6 && score("o1 o2 o3 c5 e2", lucky) === 0, "Lucky Seven: only 7 scores 0");
  check(!getCloseInfo(cards("o1 o2 o3 c7"), lucky).perfect, "...and it is not a clean close");
  // The 7 of oros could be left out of its run to leave 7, but the fewest points are what counts
  check(score("o4 o5 o6 o7 c2", lucky) === 2, "...a meld is not broken up for it");
  // Throw the 7 and 4 points are left, throw the 4 and it is 7
  check(findBestClose(cards("o1 o2 o3 c7 e4"), lucky).info.closerScore === 0, "...and the best close is the one that scores 0");
  const luckier = runRules([], STRONGER.lotera)[1];
  check(score("o1 o2 o3 c7", luckier) === -7 && score("o1 o2 o3 c6", luckier) === 6 && !getCloseInfo(cards("o1 o2 o3 c7"), luckier).perfect,
        "La Lotera at the last tables: 7 scores -7, and is not a clean close");

  // Together
  const doorSeven = withCharms("openDoor", "luckySeven");
  check(score("o1 o2 o3 c7", doorSeven) === 0 && score("o1 o2 o3 c7 e1", doorSeven) === 8 && score("o1 o2 o3 c4 e6", doorSeven) === 10,
        "Open Door + Lucky Seven: 7 is free, 8 to 10 are not");
  const doorLight = withCharms("openDoor", "lightFigures");
  check(score("o1 o2 o3 c12", doorLight) === 5 && score("o1 o2 o3 c12 e5", doorLight) === 10 && score("o1 o2 o3 c12 e6", doorLight) === null,
        "Open Door + Light Figures: a loose figure costs 5, with up to 5 points more");
  check(score("o1 o2 o3 c12", withCharms("lightFigures", "luckySeven")) === 0 && score("o1 o2 o3 c7", withCharms("lightFigures", "luckySeven")) === 0,
        "Light Figures + Lucky Seven: one loose figure scores 0, as a 7 does");
  const sweepSeven = withCharms("cleanSweep", "luckySeven");
  check(score("o1 o2 o3", sweepSeven) === -25 && score("o1 o2 o3 c7", sweepSeven) === 0, "Clean Sweep + Lucky Seven do not touch each other");
  check(pointsOf(cards("o11 o12 o1 c10"), withCharms("roundTrip", "lightFigures")) === 7, "Round Trip + Light Figures");
  const all = withCharms(...charmIds());
  check(getCloseInfo(corner, all).chinchon && score("o11 o12 o1 c7", all) === -7 && score("o11 o12 o1 c12 e1", all) === -1 && score("o11 o12 o1", all) === -47,
        "all of them at once");
  check(rulesKey(DEFAULT_RULES) === "" && new Set([none, light, trip, all].map(rulesKey)).size === 4, "each kind of melds and points has its own cache key");
  done();
}

// Grudges, the pool of charms, and the challenges (run.js and challenges.js)
function runTestsChallenges() {
  const { check, done } = makeChecker("challenge");
  const saved = { ...state }, savedRender = render, savedSetStatus = setStatus;
  render = () => {};                                 // (as in runTestsUndo)
  setStatus = (...messages) => { state.status = messages; };
  try {
    const suitOf = Object.fromEntries(SUITS.map(suit => [suit[0], suit]));
    const cards = keys => keys.split(" ").map(key => ({ suit: suitOf[key[0]], value: Number(key.slice(1)) }));
    const run = () => state.run, feats = () => state.run.feats;
    const sorted = list => [...list].sort().join();

    // ---- What a run may offer ----
    const rewards = Object.keys(CHALLENGES).filter(id => id !== "grudge");
    check(sorted([...STARTING_CHARMS, ...rewards]) === sorted(charmIds()) && charmIds().length === 21, "every charm is there from the start or the reward of one challenge");
    check(STARTING_CHARMS.length === 10 && unlockedCharms([]).length === 10 && unlockedCharms(["pot", "grudge"]).length === 11, "ten to begin with, and more with each challenge");
    const hands = (yours, theirs, turns = 4) => {
      state.hands = [cards(yours), cards(theirs)]; state.known = [[], []];
      const held = new Set(state.hands.flat().map(cardKey)), rest = createDeck().filter(card => !held.has(cardKey(card)));
      state.discardPile = [rest.pop()]; state.drawPile = rest;
      state.turns = turns; state.currentPlayer = 0; state.phase = "discard";
    };
    // The whole run with this pool, taking the first charm on offer; `eachOffer()` is called at every choice
    const winTable = () => { startTable(); state.totals = [-200, 200]; endRoundStalemate(); clearTimeout(state.timer); };
    const playRun = (seed, options, eachOffer) => {
      newRun(seed, 0, options);
      while (run().table < TABLES.length) { winTable(); eachOffer(run()); chooseCharm(run().offer[0]); }
    };
    const pool = unlockedCharms(["siesta"]);
    playRun(5, { pool }, r => check(r.offer.length === 3 && r.offer.every(id => pool.includes(id)), "only charms of the pool are on offer"));
    const offers = options => { const seen = []; playRun(77, options, r => seen.push(r.offer.join())); return seen.join(" "); };
    check(offers({ pool }) === offers({ pool: [...pool].reverse() }) && offers({ pool }) !== offers({}), "the offers follow from the seed and from which charms are in the pool");
    check(offers({ pool }) === offers({ pool, grudge: true }), "...and grudges that you do not spend change nothing");

    // ---- Grudges ----
    const bigRound = points => { startTable(); state.totals = [-100, 0]; hands(points, "o3 c12 e5 b6 c2 e7 b11"); endRoundStalemate(); clearTimeout(state.timer); };
    newRun(5, 0, { grudge: true });
    bigRound("o2 o4 c3 c5 e1 e3 b4");
    check(run().grudges === 1 && state.roundPoints[0] === 22, "20 points or more in a round earn a grudge");
    bigRound("o1 o2 o4 c1 e2 e4 b5");
    check(run().grudges === 1, "...but not 19");
    bigRound("o10 c10 e1 e2 e4 b2 b4"); bigRound("o10 c10 e1 e2 e4 b2 b4");
    check(run().grudges === 2, "...and you hold at most two");
    state.totals = [-200, 200]; endRoundStalemate();
    const first = [...run().offer];
    check(run().phase === "charm" && run().grudges === 2 && maySpendGrudge(run()) && spendGrudge(), "you keep them, and may spend one at the choice of a charm");
    const second = [...run().offer];
    check(run().grudges === 1 && second.length === 3 && second.every(id => !first.includes(id)) && new Set(second).size === 3, "...for charms you were not just shown");
    const save = JSON.stringify(snapshotGame());
    check(restoreGame(JSON.parse(save)) && run().offer.join() === second.join() && run().grudges === 1 && run().rerolls === 1, "a reload brings back the new offer and the grudges you have left");
    spendGrudge();
    const third = run().offer.join();
    check(!spendGrudge() && run().grudges === 0 && run().offer.join() === third, "no grudge left: nothing happens");
    restoreGame(JSON.parse(save)); spendGrudge();
    check(run().offer.join() === third, "...and the next offer follows from the seed too");
    chooseCharm(run().offer[0]);
    check(run().phase === "rival" && !spendGrudge(), "not after the choice");
    newRun(5);
    bigRound("o10 c10 e1 e2 e4 b2 b4"); winTable();
    check(run().grudges === null && !maySpendGrudge(run()) && !spendGrudge(), "a run without grudges never has one");
    newRun(5, 0, { pool: ["openDoor", "umbrella", "luckySeven", "peephole", "rummage"], grudge: true });
    winTable(); run().grudges = 1;
    check(!maySpendGrudge(run()) && !spendGrudge() && run().grudges === 1, "not with too few other charms left");

    // The switch: only before the first table, and only if Grudge was unlocked when the run began
    newRun(5, 0, { grudgeOpen: true });
    check(run().grudges === null && switchGrudge(true) && run().grudges === 0 && switchGrudge(false) && run().grudges === null, "before the first table grudges can be switched on and off");
    switchGrudge(true); startTable();
    check(!switchGrudge(false) && run().grudges === 0, "...but not once you have sat down");
    winTable(); chooseCharm(run().offer[0]);
    check(run().phase === "rival" && !switchGrudge(false) && run().grudges !== null, "...nor before the second table");
    newRun(5);
    check(!switchGrudge(true) && run().grudges === null, "...nor ever while Grudge is locked");

    // ---- Saved games ----
    newRun(5, 0, { pool: FIRST_CHARMS, grudge: true }); winTable(); chooseCharm(run().offer[0]); startTable();
    const good = JSON.stringify(snapshotGame());
    const broken = change => { const copy = JSON.parse(good); change(copy.run); return !restoreGame(copy); };
    check(broken(r => { r.pool = ["nonsense"]; }) && broken(r => { r.pool = []; }) && broken(r => { r.grudges = 3; }) && broken(r => { r.rerolls = -1; }) && broken(r => { r.grudgeOpen = false; }) &&
          broken(r => { r.feats = {}; }) && broken(r => { r.feats.done = ["nonsense"]; }) && broken(r => { r.feats.resets = "x"; }) && broken(r => { delete r.feats.table.clean; }) && broken(r => { r.feats.round = null; }) &&
          broken(r => { r.feats.round.taken = null; }) && !broken(() => {}), "a run with a damaged pool, grudges or feats is not continued");
    const spoilt = change => { const copy = JSON.parse(good); change(copy); return !restoreGame(copy); };
    check(spoilt(s => { s.pots = ["x", 0]; }) && spoilt(s => { s.pots = [0]; }), "...nor a game with damaged pots");
    newRun(5);
    const fresh = JSON.stringify(snapshotGame()), withPool = pool => { const copy = JSON.parse(fresh); copy.run.pool = pool; return restoreGame(copy); };
    check(!withPool([]) && !withPool(["openDoor", "umbrella"]) && withPool(unlockedCharms([])), "...nor a run with too few charms to offer");
    const old = JSON.parse(good);
    old.version = 14; delete old.pots; old.totals = [42, 0];
    for (const field of ["pool", "grudgeOpen", "grudges", "rerolls", "feats"]) delete old.run[field];
    for (const rules of old.seatRules) { delete rules.potStep; delete rules.potMax; }
    check(restoreGame(old) && run().charms.length === 1 && run().pool.length === 20 && !run().pool.includes("pot") && run().grudges === null && !run().grudgeOpen && state.pots.join() === "0,0" && rulesFor(0).potStep === 0,
          "a version 14 run keeps its charms, goes on with the 20 of then, and has no grudges");
    check(feats().table.highest === 42, "...and the total you had counts for Órdago's challenge");
    const sixteen = JSON.parse(good);
    sixteen.version = 16; delete sixteen.run.feats.table.fours; sixteen.run.feats.table.low = 2; sixteen.run.feats.done = ["siesta"];
    check(restoreGame(sixteen) && feats().table.fours === 0 && feats().table.low === 2 && feats().done.join() === "siesta", "a version 16 run goes on, and keeps what it had counted and done");
    const seventeen = JSON.parse(good);
    seventeen.version = 17; delete seventeen.run.feats.resets; delete seventeen.run.feats.wasReset; seventeen.run.feats.done = ["siesta"]; seventeen.run.feats.table.low = 2;
    check(restoreGame(seventeen) && feats().resets === 0 && feats().done.join() === "siesta", "a version 17 run goes on, with what it has done");
    dropOldFeats(run(), 0);
    check(feats().done.join() === "siesta" && feats().table.low === 2, "...as long as the challenges have not been reset");
    feats().round.passed = 5; dropOldFeats(run(), 1);
    check(feats().done.length === 0 && feats().table.low === 0 && feats().round.passed === null && feats().wasReset && feats().resets === 1 && areValidFeats(feats()), "after a reset it forgets what it has done and counted");
    feats().done.push("pot"); dropOldFeats(run(), 1);
    check(feats().done.join() === "pot", "...once: what it does from then on counts");
    restoreGame(JSON.parse(JSON.stringify(old)));
    state.totals = [-200, 200]; endRoundStalemate();
    check(run().offer.length === 3 && !run().offer.includes("pot"), "...and is never offered the Pot");

    // ---- The challenges ----
    // Sit at a table of a run with these charms and hands. You hold 8 cards, or 7 if it is not your move.
    const table = (yours, theirs = "o10 c11 e10 b3 c2 e5 b7", { charms = [], turns = 4 } = {}) => {
      newRun(5); startTable(); clearTimeout(state.timer);
      run().charms = charms; state.seatRules = runRules(charms, {});
      hands(yours, theirs, turns);
    };
    const close = (p = 0) => { state.currentPlayer = p; closeRound(p, state.hands[p].length - 1); clearTimeout(state.timer); };
    const isDone = id => feats().done.includes(id);
    // Close with these cards (the last one goes): which challenges does that do? Late enough not to surprise anybody.
    const closing = (yours, options) => { table(yours, undefined, options); close(); return sorted(feats().done); };

    check(closing("o1 o2 o3 c5 c6 c7 e2 b12") === "", "an ordinary close does no challenge");
    check(closing("o1 o2 o3 c5 c6 c7 e2 b12", { turns: 2 }) === "siesta" && closing("o1 o2 o3 c5 c6 c7 e2 b12", { turns: 4 }) === "", "Siesta: close before the rival's second turn");
    table("o1 o2 o3 c5 c6 c7 e2 b12", undefined, { turns: 3 }); state.startPlayer = 1; close();
    check(!isDone("siesta"), "...when they began, that turn comes sooner");
    table("o1 o2 o3 c5 c6 c7 e2 b12", undefined, { turns: 1 }); state.startPlayer = 1; state.seatRules[0].closeInFirstLap = true; close();
    check(isDone("siesta"), "...after their first turn it is still in time");
    table("o1 o2 o3 c5 c6 c7 e2 b12", undefined, { turns: 4, charms: ["siesta"] }); state.charmsUsed[0].siesta = 1; close();
    check(isDone("siesta"), "...and a turn they slept through is none");
    table("o1 o2 o3 c5 c6 c7 e2 b12", undefined, { turns: 4, charms: ["siesta"] }); state.charmsUsed[0].siesta = 1; state.skipNext = true; close();
    check(!isDone("siesta"), "...unless they have not slept yet");
    const napping = theirs => { table("o1 o2 o3 c5 c6 c7 e2 b12", theirs, { turns: 2 }); close(); return [state.roundPoints[1], isDone("siesta")].join(); };
    check(napping("o10 c11 e10 b3 c2 e1 b4") === "40,true" && napping("o10 c11 e10 b2 c3 e1 e3") === "39,false", "...and the rival has to score 40 or more");
    table("o5 c5 e5 b5 o1 o2 o3 b12"); state.totals = [0, -200]; close();          // (the rival's total is low, so that the table goes on)
    check(sorted(feats().done) === "headStart" && feats().table.fours === 1, "Hands Off: one group of four is not enough");
    const again = yours => { nextRound(); clearTimeout(state.timer); hands(yours, "o10 c11 e10 b3 c2 e6 b7"); close(); };
    again("o5 c5 e5 o1 o2 o3 e2 b12");
    check(!isDone("handsOff") && feats().table.fours === 1, "...a group of three does not count");
    again("o5 c5 e5 b5 o1 o2 o3 b12");
    check(isDone("handsOff"), "...the second one at the table does it");
    table("o1 o2 o3 o4 o5 o6 o7 b12", "o10 c11 e10 b3 c2 e5 b7", { turns: 2 }); close();
    check(state.roundResult.chinchon && rivalTurns() <= 1 && !isDone("siesta"), "Siesta: not with a Chinchón, when the rival scores nothing");
    check(closing("o1 o2 o3 o4 o5 c2 e1 b12") === "littleChinchon" && closing("o1 o2 o3 o4 c5 c6 c7 b12") === "headStart", "Little Chinchón: five in a row, not four");
    check(closing("o4 o5 o6 o7 o10 c4 e4 b12").includes("littleChinchon"), "...however the game splits them");
    check(closing("o1 o2 o3 c12 e12 b12 c4 b7") === "roundTrip" && closing("o1 c5 c6 c7 e12 b12 o12 b7") === "", "Round Trip: a 1 and a 12 that both belong to something");
    check(closing("o10 o11 o12 c10 c11 c12 e1 b7") === "lightFigures" && closing("o10 o11 o12 c10 e10 b10 e1 b7").includes("lightFigures") &&
          closing("o10 o11 o12 c2 c3 c4 e1 b7") === "", "Light Figures: six figures");
    check(closing("o1 o2 o3 o4 o5 o6 o7 b12").includes("littleChinchon") && state.winner === 0, "a Chinchón is a close too");
    table("o1 o2 o3 c5 c6 c7 e2", "e4 e5 e6 b1 b2 b3 c1 b11"); close(1);
    check(feats().done.length === 0, "the rival's close does nothing for you");
    table("o10 c10 e1 b2 b4 c6 o6", "o1 o2 o3 o4 o5 e7 e11 b12"); state.seatRules[1].chinchonLength = 5; run().grudges = 0; close(1);
    check(state.winner === 1 && run().grudges === 0 && feats().table.worst === 0, "the rival's Chinchón costs you no points, so it earns no grudge");

    // Taken from the discard pile, in whatever way, and in a group or run at the end
    table("o1 o2 o3 c5 c6 c7 e2 b12"); ["o1", "o2", "e2"].forEach(key => { const card = state.hands[0].find(c => cardKey(c) === key); state.known[0].push(card); noteTaken(0, card); }); close();
    check(!isDone("stickyFingers"), "Sticky Fingers: loose cards do not count");
    table("o1 o2 o3 c5 c6 c7 e2 b12"); ["o1", "o2", "c6"].forEach(key => { const card = state.hands[0].find(c => cardKey(c) === key); state.known[0].push(card); noteTaken(0, card); });
    noteTaken(1, state.hands[1][0]); close();
    check(isDone("stickyFingers") && feats().round.taken.length === 3, "...three in your runs do");
    table("o1 o2 o3 c5 c6 c7 e2 b12"); state.known[0] = state.hands[0].slice(0, 3); close();
    check(!isDone("stickyFingers"), "...and a card you stole did not come from the pile");
    table("o1 o2 o3 c5 c6 c7 e2", undefined, { charms: ["rummage", "switcheroo"] }); state.phase = "draw"; state.discardPile.push(...state.drawPile.splice(0, 3));
    const [under, top] = state.discardPile.slice(-2).map(cardKey);
    playCharm(0, "swap", "e2");
    playCharm(0, "dig", under);
    check(feats().round.taken.join() === `${top},${under}`, "...with The Switcheroo and Rummage too");

    // Take a card from the pile, throw it away, and steal it back from the rival: then it is a stolen card
    table("o1 o2 o3 c5 c6 c7 e2", undefined, { charms: ["stickyFingers"] }); state.phase = "draw";
    state.hands[1] = cards("o4"); state.drawPile = state.drawPile.filter(card => cardKey(card) !== "o4").concat(cards("o10 c11 e10 b3 c2 e5 b7").filter(card => !state.drawPile.some(c => cardKey(c) === cardKey(card)) && cardKey(state.discardPile[0]) !== cardKey(card)));
    feats().round.taken = ["o4", "o1", "o2"]; state.known[0] = state.hands[0].slice(0, 2);
    playCharm(0, "steal", "e2");
    state.hands[0].push({ suit: "bastos", value: 12 }); state.phase = "discard"; close();
    check(!isDone("stickyFingers") && state.roundDetail[0].melds.some(m => m.cards.some(card => cardKey(card) === "o4")), "...also if you had once taken that card from the pile");

    // Waiting for a better close
    const pass = () => { playOn(0, state.hands[0].length - 1); clearTimeout(state.timer); };
    table("o1 o2 o3 c5 c6 c7 e5 b12"); pass();
    check(feats().round.passed === 5, "a close you pass up is remembered by its loose points");
    hands("o1 o2 o3 c5 c6 c7 e2 b12", "o10 c11 e10 b3 c2 e6 b7", 6); pass();
    check(feats().round.passed === 2, "...the best one of the round");
    hands("o1 o2 o3 c5 c6 c7 e4 b12", "o10 c11 e10 b3 c2 e6 b7", 8); close();
    check(!isDone("pot"), "better than one of them is not enough");
    table("o1 o2 o3 c5 c6 c7 e5 b12"); pass();
    hands("o1 o2 o3 c5 c6 c7 e4 b12", "o10 c11 e10 b3 c2 e6 b7", 6); close();
    check(isDone("pot"), "The Pot: pass up a close and do better later");
    table("o1 o2 o3 c5 c6 c7 e5 b12"); pass(); endRoundStalemate(); nextRound(); clearTimeout(state.timer);
    check(feats().round.passed === null, "...in the same round");

    // Over a whole table. (Your total starts low, so that the table goes on)
    table("o1 o2 o3 o4 c5 c6 c7 b12"); state.totals = [0, -100]; close();
    check(feats().table.clean === 1 && !isDone("cleanSweep") && isDone("headStart"), "Head Start: -10 after the first round");
    nextRound(); clearTimeout(state.timer); hands("e1 e2 e3 e4 c5 c6 c7 b12", "o10 c11 e10 b3 c2 e5 b7"); close();
    check(isDone("cleanSweep") && !isDone("tipJar"), "Clean Sweep: two clean closes at one table");
    nextRound(); clearTimeout(state.timer); hands("e1 e2 e3 c5 c6 c7 c3 b12", "o10 c11 e10 b3 c2 e5 b7"); close();
    check(isDone("tipJar"), "Tip Jar: three closes with 3 points or fewer");
    state.totals = [0, 200]; nextRound(); clearTimeout(state.timer);
    table("o1 o2 o3 c5 c6 c7 e5 b12"); state.totals = [0, -100]; close(); nextRound(); clearTimeout(state.timer);
    hands("e1 e2 e3 e4 c5 c6 c7 b12", "o10 c11 e10 b3 c2 e5 b7"); close();
    check(state.totals[0] === -5 && !isDone("headStart"), "Head Start: only after the first round");
    table("o1 o2 o3 c5 c6 c7 e2 b12"); state.totals = [40, 20]; close();
    check(state.winner === 0 && isDone("ordago") && !isDone("grudge"), "Órdago: win a table from 40 or more");
    table("o1 o2 o3 c5 c6 c7 e2 b12"); state.totals = [30, 20]; close();
    check(state.winner === 0 && !isDone("ordago"), "...not from 32");
    table("o10 c10 e1 b2 b4 c6 o6"); state.totals = [0, 0]; endRoundStalemate();
    check(feats().table.worst === 39 && !isDone("grudge"), "a terrible round is remembered");
    nextRound(); clearTimeout(state.timer); hands("o1 o2 o3 c5 c6 c7 e2 b12", "o10 c11 e10 b3 c2 e5 b7"); close();
    check(state.winner === 0 && isDone("grudge") && run().grudges === null, "Grudge: ...and win the table all the same, also in a run without grudges");
    chooseCharm(run().offer[0]);
    check(sorted(feats().done).includes("grudge") && feats().table.worst === 0 && run().pool.length === 21, "the next table starts afresh, and what you did stays done");
    const kept = JSON.stringify(snapshotGame());
    check(restoreGame(JSON.parse(kept)) && JSON.stringify(snapshotGame()) === kept, "all of it is saved with the run");
    newRun(5); startTable(); run().phase = "lost"; state.totals = [60, 0]; endRoundStalemate();
    check(feats().table.highest === 0, "nothing counts in a run you have given up");
  } finally {
    clearTimeout(state.timer);
    forgetMoves();
    render = savedRender; setStatus = savedSetStatus;
    Object.assign(state, saved);
  }
  done();
}

// The final ranking (finalStandings in game.js)
function runTestsStandings() {
  const { check, done } = makeChecker("standings");
  const saved = { totals: state.totals, inGame: state.inGame, outRound: state.outRound, winner: state.winner };
  const ranking = (winner, totals, outRound) => {
    Object.assign(state, { winner, totals, outRound, inGame: outRound.map(round => round === null) });
    return finalStandings().join();
  };
  check(ranking(3, [101, 130, 105, 60], [2, 7, 5, null]) === "3,1,2,0", "who was knocked out last ranks highest, whatever the totals");
  check(ranking(3, [120, 130, 105, 60], [4, 7, 4, null]) === "3,1,2,0", "knocked out in the same round: the lower total ranks higher");
  check(ranking(2, [102, 80, 90, 40], [9, null, null, null]) === "2,3,1,0", "a Chinchón wins, then those still in by total, then those out");
  check(ranking(1, [110, 104, 101], [6, 6, 3]) === "1,0,2", "everybody out: the winner still comes first");
  Object.assign(state, saved);
  done();
}

// A table of a run: you and a rival with different rules in the same round (game.js)
function runTestsRunTable() {
  const { check, done } = makeChecker("run table");
  const saved = { ...state }, savedRender = render, savedSetStatus = setStatus;
  render = () => {};                                 // (as in runTestsUndo)
  setStatus = (...messages) => { state.status = messages; };
  try {
    const suitOf = Object.fromEntries(SUITS.map(suit => [suit[0], suit]));
    const cards = keys => keys.split(" ").map(key => ({ suit: suitOf[key[0]], value: Number(key.slice(1)) }));
    // A table with these charms against this rival (an id of RIVALS). The hands may be given; the other cards are the draw pile.
    const table = (charms, rival, yours, theirs, turns = 4) => {
      state.maxReentries = 0; state.maxReshuffles = 2; state.roundLimit = null; state.layoffMode = "auto";
      state.seatRules = runRules(charms, RIVALS[rival]);
      newGame(1);
      clearTimeout(state.timer);
      if (!yours) return;
      state.hands = [cards(yours), cards(theirs)];
      const held = new Set(state.hands.flat().map(cardKey));
      const rest = createDeck().filter(card => !held.has(cardKey(card)));
      state.discardPile = [rest.pop()]; state.drawPile = rest;
      state.turns = turns;
      state.phase = state.hands[0].length > CARDS_PER_HAND ? "discard" : "draw";     // (8 cards: you have drawn already)
    };
    // Player p, holding 8 cards, closes by throwing the last one
    const close = p => { state.currentPlayer = p; closeRound(p, 7); };
    const scored = () => state.roundPoints.join();
    // What a rule did to player p's points (0: nothing), and all the steps of player p as text
    const did = (p, rule) => state.roundDetail[p].steps.find(step => step.rule === rule)?.change ?? 0;
    const story = p => state.roundDetail[p].steps.map(step => `${step.rule} ${step.change} ${step.total}`).join(", ");

    // Everybody's leftovers cost what their own rules say, and closing follows the closer's
    table(["lightFigures"], "primo", "o1 o2 o3 c5 c6 c7 e12 b11", "o10 c11 e10 b3 c2 e5 b7");
    close(0);
    check(scored() === "7,47", "your 12 costs 7, the rival's figures 10 each");
    table([], "alcaldesa", "o1 o2 o3 e4 c12 b7 b5", "c4 c5 c6 c7 e1 e2 b6 b11");
    close(1);
    check(scored() === "26,9", "La Alcaldesa closes on 9");
    state.hands = [cards("o1 o2 o3 c5 c6 c7 b10 b11"), []]; state.phase = "discard"; state.currentPlayer = 0; state.turns = 4;
    check(closeOptions(0).length === 0, "...which you may not do");

    // Heavy Hand and the bill: the others pay when that player closes, and only then
    table(["heavyHand"], "camarero", "o1 o2 o3 c5 c6 c7 e2 b12", "o10 c11 e10 b3 c2 e5 b7");
    close(0);
    check(scored() === "2,52" && did(1, "closePenalty") === 5 && state.gameOver && state.winner === 0, "Heavy Hand: 47 and 5 more, which puts the rival out");
    table(["heavyHand"], "camarero", "o1 o2 o3 e5 c12 b7 b5", "e1 e2 e3 c5 c6 c7 b2 b11");
    close(1);
    check(scored() === "30,2", "the bill: 27 and 3 more for you, nothing extra for the rival");
    table(["heavyHand", "cleanSweep"], "primo", "o1 o2 o3 o4 c5 c6 c7 b12", "o10 c11 e10 b3 c2 e5 b7");
    close(0);
    check(scored() === "-25,52", "Heavy Hand + Clean Sweep: both on one close");
    table(["heavyHand"], "primo", "o1 o2 o3 c5 c6 c7 e2", "o10 c11 e10 b3 c2 e5 b7");
    endRoundStalemate();
    check(scored() === "2,47", "nobody pays extra when nobody closed");
    table(["heavyHand"], "primo", "o1 o2 o3 o4 o5 o6 o7 e2", "o10 c11 e10 b3 c2 e5 b7");
    close(0);
    check(state.gameOver && state.winner === 0 && state.totals.join() === "0,0", "a Chinchón wins the table");

    // El Abuelo: a limit on what a round costs, which comes last, whoever closes
    const most = RIVALS.abuelo.maxRoundPoints;
    table(["heavyHand"], "abuelo", "o1 o2 o3 c5 c6 c7 e2 b12", "o10 c11 e10 b3 c2 e5 b7");
    state.stakes = 2;
    close(0);
    check(scored() === `4,${most}` && did(1, "maxRoundPoints") === most - 2 * (47 + 5) && !state.gameOver, "El Abuelo's limit holds, also for a double round");
    table([], "abuelo", "o10 c11 e10 b3 c2 e5 b7", "o11 c12 e11 b4 c1 e6 b2");
    endRoundStalemate();
    check(scored() === `47,${most}` && did(1, "maxRoundPoints") === most - 43, "...and when nobody closed, and never for you");
    table([], "abuelo", "o1 o2 o3 e5 c12 b7 b5", "e1 e2 e3 c5 c6 c7 b2 b11");
    close(1);
    check(scored() === "27,2" && did(1, "maxRoundPoints") === 0, "...and it changes nothing below it");

    // Laying off: a meld follows the rules of whoever made it
    table(["roundTrip"], "primo", "o11 o12 o1 c5 c6 c7 e2 b12", "o2 o3 c11 e10 b3 c2 e5");
    close(0);
    check(state.roundDetail[1].laidOff.map(cardKey).join() === "o2,o3" && scored() === "2,30", "the rival adds 2 and 3 to your 11-12-1");
    check(state.roundDetail[0].melds.some(m => inMeldOrder(meldCards(m)).map(cardKey).join() === "o11,o12,o1,o2,o3"), "...shown in the order it is played");
    table(["roundTrip"], "primo", "o1 c2 c4 e4 b6 e7 b7", "o10 o11 o12 c5 c6 c7 e2 b12");
    close(1);
    check(!state.roundDetail[0].laidOff.some(card => cardKey(card) === "o1"), "you may not add the 1 to the rival's 10-11-12");
    table(["luckySeven"], "primo", "o1 o2 o3 c4 c5 c6 e7 b12", "o4 c11 e10 b3 c2 e5 b7");
    close(0);
    check(state.roundPoints[0] === 0 && !closedPerfectly() && state.roundDetail[1].laidOff.length > 0, "Lucky Seven scores 0, and the rival still lays off");

    // Early Bird: you may close at once, the rival may not
    table(["earlyBird"], "primo", "o1 o2 o3 c5 c6 c7 e2 b12", "e1 e2 e3 b5 b6 b7 c2", 0);
    check(closeOptions(0).length > 0 && closingAllowed(0) && !closingAllowed(1), "Early Bird closes in the first lap");
    table([], "primo", "o1 o2 o3 c5 c6 c7 e2 b12", "e1 e2 e3 b5 b6 b7 c2", 0);
    check(closeOptions(0).length === 0, "...and without it nobody does");

    // Over 50 you lose, whatever the rival has
    table([], "primo", "o12 c12 e11 b10 c5 e3 b7", "o10 c11 e10 b11 o7 e5 b12");
    state.totals = [20, 40];                                     // you end on 75, the rival on 102
    endRoundStalemate();
    check(state.gameOver && state.winner === 1 && state.status[0].vars.reason === "reason.outLoses", "both over: you lose, even with the lower total");
    state.seatRules = null; state.rules = { ...DEFAULT_RULES };
    newGame(1); clearTimeout(state.timer);
    state.hands = [cards("o12 c12 e11 b10 c5 e3 b7"), cards("o10 c11 e10 b11 o7 e5 b12")];
    state.totals = [80, 90];
    endRoundStalemate();
    check(state.winner === 0 && state.status[0].vars.reason === "reason.allOut", "...but in a Classic game the lowest total wins");

    // Second Look
    const all = () => [...state.drawPile, ...state.discardPile, ...state.hands.flat()].map(cardKey).sort().join();
    table(["secondLook"], "primo");
    const whole = all(), next = cardKey(state.drawPile[state.drawPile.length - 2]);
    check(!mayPlayCharm(0, "redraw"), "Second Look: not before you draw");
    playHere("draw", ["deck"]);
    const first = cardKey(state.lastDrawn);
    check(mayPlayCharm(0, "redraw") && !mayPlayCharm(1, "redraw"), "...only for the player who drew");
    playHere("order", [state.hands[0].map(cardKey).reverse()]);   // (the card may be anywhere in your hand)
    playHere("redraw", []);
    check(cardKey(state.lastDrawn) === next && cardKey(state.drawPile[0]) === first && state.hands[0].length === 8 && all() === whole,
          "...the card goes to the bottom and you get the next one");
    check(!undoStep(false) && !undoStep(true), "...and it can never be undone");
    playHere("redraw", []);
    check(cardKey(state.lastDrawn) === next && !mayPlayCharm(0, "redraw"), "...once per round");
    startRound(); clearTimeout(state.timer);
    state.currentPlayer = 0;
    check(!("redraw" in state.charmsUsed[0]), "...and again in the next round");
    playHere("draw", ["discard"]);
    check(!mayPlayCharm(0, "redraw"), "...not for a card from the discard pile");
    table(["secondLook"], "primo");
    state.discardPile.unshift(...state.drawPile.splice(0, state.drawPile.length - 1));
    playHere("draw", ["deck"]);
    check(state.drawPile.length === 0 && !mayPlayCharm(0, "redraw"), "...nor for the last card of the pile");
    table([], "primo");
    playHere("draw", ["deck"]);
    check(!mayPlayCharm(0, "redraw"), "...nor without the charm");

    // ---- The charms that change the score ----
    table(["umbrella"], "camarero", "o1 o2 o3 e4 c12 b7 b5", "e1 e2 e3 c5 c6 c7 b2 b11");
    close(1);
    check(scored() === "22,2" && did(0, "closePenalty") === 3 && did(0, "shield") === -3, "Umbrella: it takes off what the bill adds (and your 4 went onto their run)");
    table(["umbrella"], "primo", "o1 o2 o3 c4 c5 c6 b1", "e1 e2 e3 c10 c11 c12 b2 b11");
    close(1);
    check(scored() === "0,2" && did(0, "shield") === -1, "...and never leaves you below 0");
    table(["umbrella"], "primo", "o1 o2 o3 c5 c6 c7 e2 b12", "o10 c11 e10 b3 c2 e5 b7");
    close(0);
    check(scored() === "2,47", "...nor counts when you close");
    table(["tipJar", "luckySeven"], "primo", "o1 o2 o3 c4 c5 c6 e7 b12", "o10 c11 e10 b3 c2 e5 b2");
    close(0);
    check(state.roundPoints[0] === -7 && !closedPerfectly(), "Tip Jar + Lucky Seven: 7 fewer than 0");
    table(["handsOff"], "primo", "o1 o2 o3 c5 c6 c7 e2 b12", "o4 c4 e10 b3 c2 e5 b7");
    close(0);
    check(state.roundDetail[1].laidOff.length === 0 && scored() === "2,35", "Hands Off: the rival lays off nothing");
    table(["handsOff"], "primo", "o4 c4 e10 b3 c2 e5 b7", "o1 o2 o3 c5 c6 c7 e2 b12");
    close(1);
    check(state.roundDetail[0].laidOff.length === 2, "...but you still may");

    // ---- The steps behind the points (scoreSteps in rules.js), which the results show one by one ----
    table(["lightFigures", "openDoor", "tipJar"], "farmaceutica", "o1 o2 o3 c5 c6 c7 e12 b11", "o10 c11 e10 b3 c2 e5 b7");
    state.stakes = 2;
    close(0);
    check(story(0) === "cards 10 10, figurePoints -5 5, closeDiscount -5 0, ordagos 0 0", "a loose figure: 10, Dance Floor, Tip Jar, and doubled");
    check(story(1) === "cards 47 47, shield -2 45, ordagos 45 90", "...and the rival's: their shield first, then doubled");
    state.run = { ...makeRun("test", 1, 0), rivals: ["farmaceutica", "primo", "primo", "primo", "primo", BOSS], strong: [], charms: ["lightFigures", "openDoor", "tipJar", "ordago"] };
    const from = (p, rule) => { const source = stepSource(p, rule); return source && `${source.kind} ${source.id}`; };
    check(from(0, "figurePoints") === "pair danceFloor" && from(0, "closeDiscount") === "charm tipJar" && from(1, "shield") === "rival farmaceutica" &&
          from(1, "ordagos") === "charm ordago" && from(0, "cards") === null && from(0, "closeBonus") === null, "every step knows which charm, pair or rival it comes from");
    Object.assign(state.run, { table: 6, learned: ["farmaceutica", "camarero"], mastered: ["farmaceutica"] });
    state.roundResult.closer = 1;
    check(from(0, "closePenalty") === "rival camarero" && from(1, "shield") === "rival farmaceutica", "...and La Abuela's rules are those of whom she has them from");
    state.run.confiscated = "tipJar";
    check(from(0, "closeDiscount") === null, "...but not a charm she has confiscated");
    state.run = null;
    table(["luckySeven", "cleanSweep"], "camarero", "o1 o2 o3 c4 c5 c6 e7 b12", "o10 c11 e10 b3 c2 e5 b2");
    close(0);
    check(story(0) === "cards 7 7, freeClosePoints -7 0", "Lucky Seven is a step of its own");
    table(["cleanSweep"], "primo", "o1 o2 o3 o4 c5 c6 c7 b12", "o10 c11 e10 b3 c2 e5 b7");
    close(0);
    check(story(0) === "cards 0 0, closeBonus -25 -25" && story(1) === "cards 47 47", "...and so is a clean close");
    table(["umbrella"], "camarero", "o1 o2 o3 e4 c12 b7 b5", "e1 e2 e3 c5 c6 c7 b2 b11");
    close(1);
    check(story(0) === "cards 22 22, closePenalty 3 25, shield -3 22", "the bill comes before Umbrella");
    table(["umbrella"], "primo", "o1 o2 o3 o4 o5 o6 o7 e2", "o10 c11 e10 b3 c2 e5 b7");
    close(0);
    check(state.roundDetail.every(d => !d.steps), "no steps after a Chinchón: the points count no more");
    // The CPUs judge a close by closingScore: that must be what the steps come to, for any number of points
    const anyRules = [DEFAULT_RULES, runRules(["luckySeven", "tipJar", "cleanSweep"], {})[0], runRules([], STRONGER.lotera)[1]];
    check(anyRules.every(rules => [[], ["o1"], ["o7"], ["o3", "c4"], ["e12"]].every(keys => { const loose = keys.length ? cards(keys.join(" ")) : [];
            return scoreSteps(loose, rules, { closed: true }).at(-1).total === closingScore(pointsOfCards(loose, rules), rules); })),
          "closing scores what the CPUs expect it to");
    state.seatRules = null; newGame(1); clearTimeout(state.timer);
    state.hands = [cards("o1 o2 o3 c5 c6 c7 e2 b12"), cards("o10 c11 e10 b3 c2 e5 b7")]; state.stakes = 1; state.turns = 4; state.layoffMode = "none";
    close(0);
    check(scored() === "2,47" && state.roundDetail.every(d => !("steps" in d)), "a Classic game keeps no steps");
    state.layoffMode = "auto";

    // ---- The pauses of the Speed setting, which is only for runs ----
    const wasFast = fastRuns;
    setFastRuns(true);
    check(cpuPause("draw") === CPU_PAUSE.draw && cpuPause("discard") === CPU_PAUSE.discard, "Fast changes nothing in a Classic game");
    state.run = makeRun("test", 1, 0);
    check(cpuPause("draw") === 500 && cpuPause("discard") === 400, "...but in a run");
    setFastRuns(false);
    check(cpuPause("draw") === CPU_PAUSE.draw, "...only if it is on");
    setFastRuns(wasFast);
    state.run = null;

    table(["headStart"], "primo");
    check(state.totals.join() === "-10,0", "Head Start: you start with -10");
    state.seatRules = null; newGame(1); clearTimeout(state.timer);
    check(state.totals.join() === "0,0", "...and nobody does in a Classic game");

    // Little Chinchón: six in a row will do, for you only, and the seventh card may be anything
    table(["littleChinchon"], "primo", "o1 o2 o3 o4 o5 o6 c12 b12", "o10 c11 e10 b3 c2 e5 b7");
    close(0);
    check(state.gameOver && state.winner === 0 && state.roundDetail[0].melds[0].cards.length === 6 && state.roundDetail[0].unmatched.length === 1, "Little Chinchón: six cards win the table");
    check(isSingleSuitRun(cards("o1 o2 o3 o4 o5 o6 c12"), rulesFor(0)) && !isSingleSuitRun(cards("o1 o2 o3 o4 o5 c6 c12"), rulesFor(0)), "...and a strategy sees it too");
    check(!isChinchon(state.hands[0], rulesFor(1)), "...but not for the rival");
    check(isChinchon(cards("o10 o11 o12 o1 o2 o3 c5"), runRules(["littleChinchon", "roundTrip"], RIVALS.primo)[0]), "...also round the corner, with Round Trip");

    // ---- The Pot ----
    // With these 8 cards you may close by throwing the last one, the 12; the rival's come to 48 points
    const waiting = (charms, rival = "primo", yours = "o1 o2 o3 c5 c6 c7 e5 b12") => table(["pot", ...charms], rival, yours, "o10 c11 e10 b3 c2 e6 b7");
    waiting([]);
    playOn(0, 7); clearTimeout(state.timer);
    check(state.pots.join() === "3,0" && state.currentPlayer === 1, "The Pot: playing on when you could close puts 3 in it");
    waiting([]); state.turns = 1;
    playOn(0, 7); clearTimeout(state.timer);
    check(state.pots.join() === "0,0", "...but not in the first lap, when you could not");
    table(["pot"], "primo", "o1 o2 c5 c6 e5 b12 b11 e7", "o10 c11 e10 b3 c2 e6 b7");
    playOn(0, 7); clearTimeout(state.timer);
    check(state.pots.join() === "0,0", "...nor with a hand that may not close");
    waiting([]); state.pots = [12, 0];
    playOn(0, 7); clearTimeout(state.timer);
    check(state.pots[0] === 12, "...and never more than 12");
    table([], "primo", "o1 o2 o3 c5 c6 c7 e5 b12", "o10 c11 e10 b3 c2 e6 b7");
    playOn(0, 7); clearTimeout(state.timer);
    check(state.pots.join() === "0,0", "without the charm there is no pot");
    waiting(["switcheroo"]);
    state.hands[0].pop(); state.drawPile.unshift(cards("b12")[0]); state.phase = "draw";
    playCharm(0, "swap", "e5");
    check(state.charmsUsed[0].swap === 1 && state.pots[0] === 0, "The Switcheroo adds nothing: only your discard does");
    // What it does to the points, by who closes. The order: after the bill, before Tip Jar and Umbrella, and doubled by Órdago
    const withPot = (pot, stakes = 1) => { state.pots = [pot, 0]; state.stakes = stakes; };
    waiting(["tipJar"]); withPot(9);
    check(closeOptions(0).find(o => o.index === 7).info.closerScore === -9, "the Close button counts the pot");
    close(0);
    check(story(0) === "cards 5 5, potStep -9 -4, closeDiscount -5 -9" && did(1, "potStep") === 0, "close, and the pot comes off: 5 - 9 - 5");
    waiting([]); withPot(12, 2); close(0);
    check(scored() === "-14,96", "Órdago doubles it: (5 - 12) x 2");
    waiting(["luckySeven"], "primo", "o1 o2 o3 c4 c5 c6 e7 b12"); withPot(12); close(0);
    check(scored().startsWith("-12,"), "closing on 7 with a full pot");
    waiting(["cleanSweep"], "primo", "o1 o2 o3 o4 c5 c6 c7 b12"); withPot(12); close(0);
    check(scored().startsWith("-37,"), "a clean close with a full pot");
    const rivalCloses = (charms, rival, pot, stakes, yours = "o1 o2 o3 c5 c6 c7 e2") => {
      table(["pot", ...charms], rival, yours, "e4 e5 e6 b1 b2 b3 c1 b11"); withPot(pot, stakes); close(1);
    };
    rivalCloses(["umbrella"], "primo", 12, 1);
    check(story(0) === "cards 2 2, potStep 12 14, shield -3 11", "the rival closes, and it is added: 2 + 12 - 3");
    rivalCloses([], "primo", 12, 2, "o1 o2 o3 c5 c6 c7 b7");
    check(state.roundDetail[0].points === 2 * (7 + 12), "...and doubled");
    rivalCloses(["umbrella"], "camarero", 6, 1);
    check(story(0) === "cards 2 2, closePenalty 3 5, potStep 6 11, shield -3 8", "...after the bill");
    waiting([], "primo", "o1 o2 o3 c5 c6 c7 e5"); withPot(12); endRoundStalemate();
    check(scored() === "5,48" && did(0, "potStep") === 0, "nobody closes: the pot is lost");
    check(state.pots[0] === 12, "...(it is still there while the results show)");
    nextRound(); clearTimeout(state.timer);
    check(state.pots.join() === "0,0", "...and a new round starts without one");
    waiting([], "primo", "o1 o2 o3 o4 o5 o6 o7 b12"); withPot(12); close(0);
    check(state.gameOver && state.winner === 0 && state.totals[0] === 0, "after a Chinchón it does not matter");

    // ---- The other charms that are moves ----
    const mine = "o1 c2 e4 b6 o7 c10 e12", theirs = "o2 c4 e6 b7 o10 c11 b12";
    const topOf = pile => cardKey(pile[pile.length - 1]), held = p => state.hands[p].map(cardKey);

    table(["peephole"], "primo", mine, theirs);
    let was = all();
    playHere("peek", []);
    const nextUp = topOf(state.drawPile);
    check(state.peeking && !mayPlayCharm(0, "peek") && all() === was, "Peephole: the next card is face up");
    playHere("draw", ["discard"]);
    check(!state.peeking && topOf(state.drawPile) === nextUp && !mayPlayCharm(0, "peek"), "...until you draw, from either pile");
    state.phase = "draw"; playHere("peek", []); playHere("draw", ["deck"]);
    check(cardKey(state.lastDrawn) === nextUp, "...and it is the one you get");
    state.phase = "draw"; playHere("peek", []);
    check(!state.peeking, "...twice per round, no more");

    table(["switcheroo"], "primo", mine, theirs);
    was = all();
    const wanted = topOf(state.discardPile);
    playHere("swap", ["o2"]);
    check(held(0).join(" ") === mine, "The Switcheroo: only a card of yours");
    playHere("swap", ["e12"]);
    check(held(0).includes(wanted) && topOf(state.discardPile) === "e12" && held(0).length === 7 && state.phase === "draw" && all() === was, "...for the top discard, and then you still draw");
    playHere("swap", ["o1"]);
    check(topOf(state.discardPile) === "e12", "...once per round");

    table(["rummage"], "primo", mine, theirs);
    check(!mayPlayCharm(0, "dig"), "Rummage: not with a single discard");
    state.discardPile = [...state.drawPile.splice(0, 7), ...state.discardPile];
    was = all();
    const pile = state.discardPile.map(cardKey);
    playHere("dig", [pile[8 - DIG_DEPTH - 1]]);
    playHere("dig", [pile[7]]);
    check(state.phase === "draw", "...not too deep, and not the top one, which is an ordinary draw");
    playHere("dig", [pile[8 - DIG_DEPTH]]);
    check(state.phase === "discard" && cardKey(state.lastDrawn) === pile[8 - DIG_DEPTH] && state.discardPile.length === 7 && state.known[0].length === 1 && all() === was,
          "...but the deepest you can reach: it is your draw, and everyone saw it");

    table(["stickyFingers", "secondLook"], "primo", mine, theirs);
    was = all();
    playHere("steal", ["e12"]);
    const stolen = held(0).find(key => theirs.split(" ").includes(key));
    check(held(1).includes("e12") && stolen && !held(1).includes(stolen) && held(0).length === 7 && held(1).length === 7 && all() === was, "Sticky Fingers: one of theirs for the card you give");
    check(state.known[0].map(cardKey).join() === stolen && state.known[1].map(cardKey).join() === "e12" && state.phase === "draw", "...both know what went where, and you still draw");

    table(["siesta"], "primo", mine, theirs, 0);
    playHere("siesta", []);
    playHere("draw", ["deck"]); playHere("discard", [held(0)[0]]);
    check(state.currentPlayer === 0 && state.phase === "draw" && state.turns === 2 && !state.skipNext && held(1).join(" ") === theirs, "Siesta: the rival misses a turn");
    check(state.status[0].key === "msg.asleep" && state.status[0].vars.who === 1, "...and the status line says so");
    playHere("draw", ["deck"]); playHere("discard", [held(0)[0]]);
    clearTimeout(state.timer);
    check(state.currentPlayer === 1, "...only one");

    table(["freshHand"], "primo", mine, theirs, 0);
    was = all();
    const seven = state.drawPile.slice(-7).map(cardKey).sort().join();
    playHere("newHand", []);
    check([...held(0)].sort().join() === seven && state.drawPile.slice(0, 7).map(cardKey).sort().join(" ") === mine.split(" ").sort().join(" ") && all() === was,
          "Fresh Hand: seven new cards, and the old ones go to the bottom");
    table(["freshHand"], "primo", mine, theirs, 2);
    check(!mayPlayCharm(0, "newHand"), "...on your first turn only");

    table(["ordago", "tipJar", "umbrella"], "camarero", "o1 o2 o3 c5 c6 c7 e2", "o10 c11 e10 b3 c2 e5 b7");
    playHere("ordago", []);
    playHere("draw", ["deck"]);
    check(state.stakes === 2 && !mayPlayCharm(0, "ordago"), "Órdago: before you draw");
    state.hands[0] = cards("o1 o2 o3 c5 c6 c7 e2 b12");
    close(0);
    check(scored() === "-6,94", "...the round counts double for both, after everything else");
    startRound(); clearTimeout(state.timer);
    check(state.stakes === 1, "...and the next one is an ordinary round");
    table(["ordago"], "primo", mine, theirs);
    playHere("ordago", []);
    endRoundStalemate();
    check(scored() === "80,98", "...also when nobody closes");

    // ---- Guard Dog: nobody else takes his first two discards of a round ----
    const guards = (charms = [], turns = 1) => { table(charms, "chihuahua", mine, theirs, turns); state.phase = "draw"; Object.assign(state.seatRules[1], STRONGER.chihuahua); };      // (two discards)
    // The rival, holding 7 cards, draws and throws this one of them
    const throws = key => { clearTimeout(state.timer); state.currentPlayer = 1; drawCard(1, "deck"); state.phase = "discard"; playOn(1, held(1).indexOf(key)); clearTimeout(state.timer); };
    const passes = () => { playHere("draw", ["deck"]); playHere("discard", [held(0)[0]]); clearTimeout(state.timer); };
    guards(["switcheroo", "rummage", "peephole"], 0);
    check(mayTakeTop(0), "Guard Dog: the card turned up at the start is free to take");
    passes(); throws("c11");
    was = JSON.stringify(snapshotGame());
    playHere("draw", ["discard"]); playHere("swap", ["o1"]); playHere("dig", ["c11"]);
    check(topOf(state.discardPile) === "c11" && JSON.stringify(snapshotGame()) === was && !mayTakeTop(0) && mayTakeTop(1), "...but not the first one he throws, not even with The Switcheroo");
    check(["greedy", "smart", "finish", "planner"].every(name => STRATEGIES[name].chooseSource(0) === "deck"), "...and no strategy tries to");
    setDecisionRandom(() => 0);                      // (always a mistake)
    check(STRATEGIES.easy.chooseSource(0) === "deck", "...not even by mistake");
    setDecisionRandom(Math.random);
    const under = state.discardPile.slice(0, -1).map(cardKey);
    check(cardsToDig(0).map(cardKey).join() === under.join() && mayPlayCharm(0, "dig"), "...Rummage still reaches the others");
    passes(); throws("b12");
    check(!cardsToDig(0).some(card => ["c11", "b12"].includes(cardKey(card))) && !mayTakeTop(0), "...the second one too");
    playHere("dig", ["c11"]);
    check(state.phase === "draw", "...and Rummage leaves it where it is");
    passes(); throws("o10");
    check(mayTakeTop(0) && state.guarded[1].join() === "c11,b12", "...and the third is free");
    startRound(); clearTimeout(state.timer);
    check(state.guarded.every(keys => keys.length === 0), "...a new round begins without guarded cards");

    guards(["siesta"], 0); passes(); throws("c11");
    playHere("siesta", []);
    check(isAsleep(1) && mayTakeTop(0), "While he sleeps he guards nothing");
    playHere("draw", ["discard"]);
    check(held(0).includes("c11") && state.guarded[1].join() === "", "...so you may take it");
    playHere("discard", ["c11"]); clearTimeout(state.timer);
    check(guardOf(cards("c11")[0], 0) === null && !isAsleep(1), "...and once you throw it away it is a card like any other");
    passes(); throws("b12");
    check(!mayTakeTop(0), "...but his second discard is guarded again");
    guards(["siesta"], 0); passes(); throws("c11");
    playHere("siesta", []); passes();
    check(guardOf(cards("c11")[0], 0) === 1, "...and so is the first, if you left it there and he is awake");
    state.discardPile = [...state.discardPile, ...state.drawPile]; state.drawPile = [];
    refillDrawPileIfEmpty();
    check(guardOf(cards("c11")[0], 0) === null && state.guarded[1].length === 1, "a guarded card that is shuffled into the deck is free, but still one of the two");

    // ---- Light Fingers: once per table he swaps a card of his for a random one of yours ----
    const seedFor = (round, at = 1) => Array.from({ length: 200 }, (_, seed) => seed).find(seed => theftPlan({ seed, table: at }).round === round);
    const thief = (round, charms = [], turns = 0) => {
      state.run = { ...makeRun("test", seedFor(round), 0), rivals: ["mapache", "primo", "vecina", "cura", "maestro", BOSS], learned: ["mapache", "cura"], strong: [], mastered: [], phase: "playing" };
      table(charms, "mapache", mine, theirs, turns);
    };
    // One turn of the rival, beat by beat: returns whether he stole first
    const rivalPlays = () => {
      clearTimeout(state.timer);
      const had = state.run.theft;
      cpuTurn(); clearTimeout(state.timer);
      const stole = state.run.theft !== had;
      if (stole) { check(state.phase === "draw" && state.status[0].key === "msg.theft" && state.hands.every(hand => hand.length === 7), "a theft is a beat of its own, before he draws"); cpuTurn(); clearTimeout(state.timer); }
      if (state.phase === "discard") { playOn(1, 0); clearTimeout(state.timer); }              // (never closes here)
      return stole;
    };
    const plans = Array.from({ length: 600 }, (_, seed) => theftPlan({ seed, table: 1 + seed % 6 }));
    check([1, 2, 3].every(round => { const n = plans.filter(plan => plan.round === round).length; return n > 150 && n < 250; }), "he steals in round 1, 2 or 3, each as often");
    thief(1); was = all();
    passes();
    check(!rivalPlays(), "not on his first turn");
    passes();
    const yours = held(0), his = held(1);
    check(rivalPlays(), "...but on his second");
    const { took, left } = state.run.theft;
    check(yours.includes(cardKey(took)) && his.includes(cardKey(left)) && !held(0).includes(cardKey(took)) && held(0).at(-1) === cardKey(left) && all() === was, "...one card for the other, and none is lost");
    check(state.known[0].some(card => card === state.hands[0].at(-1)) && state.hands[0].length === 7, "...and he knows which one he left you");
    passes(); check(!rivalPlays(), "...and never again");
    startRound(); clearTimeout(state.timer); state.currentPlayer = 0; state.phase = "draw";
    passes(); rivalPlays(); passes();
    check(!rivalPlays(), "...not in the next round either");

    // A reload changes neither when nor what
    thief(1); passes(); rivalPlays(); passes(); clearTimeout(state.timer);
    const eve = JSON.stringify(snapshotGame());
    const loot = [1, 2, 3].map(() => { check(restoreGame(JSON.parse(eve)), "a run with a thief is saved"); rivalPlays(); return cardKey(state.run.theft.took); });
    check(new Set(loot).size === 1, "...and comes back with the same theft in store");
    restoreGame(JSON.parse(eve)); state.hands[0].reverse(); rivalPlays();
    check(cardKey(state.run.theft.took) === loot[0], "...however you arrange your cards");
    restoreGame(JSON.parse(eve)); clearTimeout(state.timer); cpuTurn(); clearTimeout(state.timer);
    const during = JSON.stringify(snapshotGame());
    check(restoreGame(JSON.parse(during)) && !theftDue(1) && !rivalPlays() && cardKey(state.run.theft.took) === loot[0], "...and a reload while he shows it brings no second one");
    const tampered = change => { const copy = JSON.parse(during); change(copy); return !restoreGame(copy); };
    check(tampered(s => { s.run.theft = {}; }) && tampered(s => { s.run.theft.took = { suit: "x", value: 1 }; }) && tampered(s => { s.guarded = [[]]; }), "a damaged theft is not continued");

    // If he does not get to it, he does it at the next chance
    thief(1, ["siesta"]); playHere("siesta", []); passes();                 // (he sleeps through his first turn)
    passes(); check(!rivalPlays(), "asleep on his first turn: the next one is his first");
    passes(); check(rivalPlays(), "...and he steals on the one after that");
    thief(1, ["siesta"]); passes(); rivalPlays(); playHere("siesta", []); passes();
    check(state.run.theft === null && state.currentPlayer === 0, "asleep on his second turn: no theft yet");
    passes(); check(rivalPlays(), "...but on his next");
    thief(1); passes(); rivalPlays(); startRound(); clearTimeout(state.timer); state.currentPlayer = 0; state.startPlayer = 0;
    check(state.run.theft === null, "a round that ends before his second turn");
    passes(); rivalPlays(); passes(); check(rivalPlays() && state.run.theft.round === 2, "...and he does it in the next one");
    thief(3); passes(); rivalPlays(); passes();
    check(!rivalPlays() && state.run.theft === null, "a theft in round 3 does not come in round 1");
    // A card you took from the pile and he steals is no longer one from the pile (the challenge What's Yours Is Mine)
    thief(1); state.run.feats.round.taken = mine.split(" "); state.known[0] = [...state.hands[0]];
    stealCard(1);
    check(!state.known[0].includes(state.run.theft.took) && state.known[1].map(cardKey).includes(cardKey(state.run.theft.took)), "a stolen card no longer counts as yours from the pile");
    // La Abuela, if she learned it: once at her table too
    thief(1); state.run.table = 6; dealTable(); clearTimeout(state.timer);
    check(currentRival().id === BOSS && rulesFor(1).theftsPerTable === 1 && state.run.theft === null, "La Abuela can learn to steal");
    state.run.seed = seedFor(1, 6);
    passes(); rivalPlays(); passes(); check(rivalPlays(), "...and does it once at her table");
    passes(); check(!rivalPlays(), "...no more");
    state.run = null;
    table([], "mapache", mine, theirs, 3); state.currentPlayer = 1;
    check(!theftDue(1), "without a run nobody steals");

    // Without its charm none of them does anything
    table([], "primo", mine, theirs, 0);
    was = JSON.stringify(snapshotGame());
    for (const [name, action] of Object.entries(ACTIONS)) {
      if (name in CHARM_MOVES) playHere(name, action.args.length ? [held(0)[0]] : []);
    }
    check(JSON.stringify(snapshotGame()) === was && Object.keys(CHARM_MOVES).every(name => name in ACTIONS), "no charm, no move");
  } finally {
    clearTimeout(state.timer);
    forgetMoves();
    render = savedRender; setStatus = savedSetStatus;
    Object.assign(state, saved);
  }
  done();
}

// A run (run.js) from table to table: charms, the end, and saving it part-way
function runTestsRun() {
  const { check, done } = makeChecker("run");
  const saved = { ...state }, savedRender = render, savedSetStatus = setStatus;
  render = () => {};                                 // (as in runTestsUndo)
  setStatus = (...messages) => { state.status = messages; };
  try {
    // End the table at once: a round nobody closes, after which the rival (or you) is over 50
    const endTable = (youWin = true) => {
      state.totals = youWin ? [-200, 200] : [200, -200];
      endRoundStalemate();
    };
    // Play a run with these choices (the first charm on offer each time) and list what was offered
    const offers = seed => {
      const seen = [];
      newRun(seed);
      while (state.run.table < TABLES.length) {
        startTable();
        endTable();
        seen.push(state.run.offer.join("+"));
        chooseCharm(state.run.offer[0]);
      }
      return seen;
    };

    newRun(5);
    const run = () => state.run;
    check(run().table === 1 && run().phase === "rival" && run().charms.length === 0 && state.numPlayers === 2 && DECK_SIZE === 40, "a run starts at table 1");
    check(rulesFor(0).scoreLimit === 50 && rulesFor(1).scoreLimit === 50 && state.currentPlayer === 0, "...to 50 points, and you play first");
    const hand = state.hands[0].length;
    playHere("draw", ["deck"]);
    check(state.hands[0].length === hand && !chooseCharm("openDoor"), "nothing may be played or chosen before you sit down");
    check(startTable() && !startTable(), "you sit down once");
    playHere("draw", ["discard"]);
    check(state.hands[0].length === hand + 1 && !undoStep(false) && !undoStep(true), "...then you play, with no Undo, not even in Practice mode");

    // The pause that leaves time for Undo in other games (CPU_PAUSE.undo) is not for a run: the timer is set once, by beginTurn
    const realTimeout = globalThis.setTimeout, waits = [];
    globalThis.setTimeout = (fn, ms) => { waits.push(ms); return 0; };
    try { playHere("discard", [cardKey(state.hands[0][0])]); } finally { globalThis.setTimeout = realTimeout; }
    check(waits.join() === String(cpuPause("draw")), "...and the rival does not wait for you to undo anything");

    endTable();
    check(run().phase === "charm" && run().offer.length === 3 && new Set(run().offer).size === 3, "a table won: three charms to choose from");
    playHere("next", []);
    check(state.gameOver && !chooseCharm("nonsense") && !chooseCharm(charmIds().find(id => !run().offer.includes(id))), "...only one of those on offer may be taken");

    // Saved at the choice: the same offer comes back, and a damaged run is refused
    const offer = run().offer.join(), save = JSON.stringify(snapshotGame());
    check(restoreGame(JSON.parse(save)) && run().offer.join() === offer && run().phase === "charm", "a saved run comes back with the same offer");
    const broken = change => { const copy = JSON.parse(save); change(copy); return !restoreGame(copy); };
    check(broken(s => { s.run.charms = ["nonsense"]; }) && broken(s => { s.run.table = 7; }) && broken(s => { s.run.rivals[0] = "abuela"; }) && broken(s => { s.run.learned = ["nonsense"]; }) && broken(s => { s.run.strong = ["primo"]; }) && broken(s => { s.run.phase = "?"; }) &&
          broken(s => { s.run.offer = null; }) && broken(s => { s.seatRules = null; }), "a damaged run is not continued");
    const older = JSON.parse(save);
    delete older.seatRules[0].redraws;               // (as if this rule had been added since)
    check(restoreGame(older) && rulesFor(0).redraws === 0, "a rule added after a run was saved gets its default");
    const ten = JSON.parse(save);                    // (a run from before the rivals were shuffled)
    ten.version = 10; ten.cpuLevels = [null, "primo", null, null]; for (const field of ["rivals", "strong", "learned", "mastered", "level", "second", "confiscated"]) delete ten.run[field];
    check(restoreGame(ten) && currentRival().id === "primo" && run().level === 0 && run().rivals.at(-1) === BOSS && state.cpuLevels[1] === "table1", "a version 10 run keeps its rivals");
    const eleven = JSON.parse(save);                 // (from before some of them had a stronger rule)
    eleven.version = 11; delete eleven.run.strong; delete eleven.run.mastered;
    const twelve = JSON.parse(save);                 // (from before La Abuela learned the stronger rules)
    twelve.version = 12; delete twelve.run.mastered;
    check(restoreGame(twelve) && run().mastered.length === 0 && rivalAt(run(), 6).learned.every(({ from, rules }) => rules === RIVALS[from]), "in a version 12 run La Abuela keeps the usual rules");
    check(restoreGame(eleven) && run().strong.length === 0 && rivalAt(run(), 5).own === RIVALS[run().rivals[4]], "a version 11 run keeps the usual rules");
    const fifteen = JSON.parse(save);                // (from before there was a rival who guards discards, and one who steals)
    fifteen.version = 15; delete fifteen.guarded; delete fifteen.run.theft;
    for (const rules of fifteen.seatRules) { delete rules.guardedDiscards; delete rules.theftsPerTable; }
    check(restoreGame(fifteen) && run().theft === null && state.guarded.length === 2 && rulesFor(1).guardedDiscards === 0 && run().offer.join() === offer, "a version 15 run goes on as it was");
    restoreGame(JSON.parse(save));

    const taken = run().offer[1];
    check(chooseCharm(taken) && !chooseCharm(taken), "one charm per table");
    check(run().table === 2 && run().charms.join() === taken && run().offer === null && state.totals.join() === "0,0" && !state.gameOver, "...then the next rival, from 0");
    const [rule, value] = Object.entries(CHARMS[taken])[0];
    check(rulesFor(0)[rule] === value && rulesFor(1)[rule] === DEFAULT_RULES[rule], "...and the charm holds for you only");

    startTable();
    endTable(false);
    check(run().phase === "lost" && runIsOver(run()) && run().offer === null && !startTable(), "lose a table and the run is over");

    const first = offers(77);
    check(first.length === 5 && first.join() === offers(77).join() && first.join() !== offers(78).join(), "the offers follow from the seed");
    check(new Set(run().charms).size === 5, "a charm you own is never offered again");
    check(currentRival().id === BOSS && state.cpuLevels[1] === "table6" && STRATEGIES.table6 === STRATEGIES.planner, "La Abuela sits at the last table");
    check(run().learned.length === 2 && run().learned.every(id => run().rivals.includes(id) &&
          Object.entries(RIVALS[id]).length > 0 &&
          Object.entries(run().strong.includes(id) ? STRONGER[id] : RIVALS[id]).every(([rule, value]) => rulesFor(1)[rule] === value)),
          "...and plays by the rules of two rivals you beat");

    // Who you meet: other people in every run, and always La Abuela at the end
    const drawn = Array.from({ length: 200 }, (_, seed) => drawRivals(seed));
    check(Object.keys(RIVALS).length + 1 >= 15 && rivalIds().every(id => drawn.some(d => d.rivals.includes(id))), "at least 15 rivals, and each turns up");
    const grouped = Object.values(RIVAL_GROUPS).flat();
    check(new Set(grouped).size === grouped.length && Object.keys(RIVALS).every(id => grouped.includes(id)), "everybody is in one group");
    check(drawn.every(d => TABLES.slice(0, -1).every(({ group }, i) => RIVAL_GROUPS[group].includes(d.rivals[i]))), "the rivals get harder: each table has its group");
    const seenAt = i => new Set(drawn.map(d => d.rivals[i]));                        // everybody who ever sits at table i + 1
    check([0, 1].every(i => seenAt(i).size === RIVAL_GROUPS.gentle.length) && [3, 4].every(i => seenAt(i).size === RIVAL_GROUPS.tough.length),
          "...and anybody of a group with two tables may be at either");
    check(drawn.every(d => d.strong.join() === d.rivals.slice(3, 5).join()), "the two before La Abuela play by a stronger rule");
    check(Object.entries(STRONGER).every(([id, rules]) => Object.keys(RIVALS[id]).every(rule => rule in rules) && Object.keys(rules).every(rule => rule in DEFAULT_RULES) &&
          JSON.stringify(rules) !== JSON.stringify(RIVALS[id])), "...which is more of their usual one");
    check(drawn.every(d => [3, 4].every(i => { const { id, own, rules } = rivalAt(d, i + 1); return own === STRONGER[id] && Object.keys(own).every(rule => rules[rule] === own[rule]); }) &&
          rivalAt(d, 1).own === RIVALS[d.rivals[0]]), "...at those tables only");
    const lessons = drawn.flatMap(d => rivalAt(d, 6).learned.map(({ from, rules }) => ({ from, rules, all: rivalAt(d, 6).rules, tough: from in STRONGER })));
    check(lessons.some(l => l.tough) && lessons.some(l => !l.tough) &&
          lessons.every(l => l.rules === (l.tough ? STRONGER : RIVALS)[l.from] && Object.keys(l.rules).every(rule => l.all[rule] === l.rules[rule])),
          "La Abuela learns what she saw: the stronger version from the tough ones");
    check(Array.from({ length: 50 }, (_, seed) => drawRivals(seed, LEVELS.length)).every(d => d.second.every((id, i) => id !== d.rivals[i] && groupOf(d.rivals[i]).includes(id))),
          "at level 5 they learn from somebody of their own group");
    check(rivalAt({ ...drawRivals(1, LEVELS.length), rivals: ["primo", "primo", "primo", "camarero", "abuelo", BOSS], strong: ["camarero", "abuelo"], learned: ["abuelo"], mastered: ["abuelo"],
                    second: ["cura", "cura", "cura", "abuelo", "camarero"] }, 4).rules.maxRoundPoints === RIVALS.abuelo.maxRoundPoints, "...and always the usual version");
    check(drawn.every(d => d.rivals.length === 6 && new Set(d.rivals).size === 6 && d.rivals[5] === BOSS), "six different rivals, La Abuela the last");
    check(new Set(drawn.map(d => [...d.learned].sort().join())).size > 50, "what she has learned changes from run to run");
    const taught = Object.values(RIVALS).flatMap(rules => Object.keys(rules));
    check(new Set(taught).size === taught.length && taught.every(rule => rule in DEFAULT_RULES), "every rival changes a rule that exists, and no two the same one");
    check(JSON.stringify(drawRivals(7)) === JSON.stringify(drawn[7]), "the rivals follow from the seed");
    startTable();
    endTable();
    check(run().phase === "won" && run().offer === null && run().charms.length === 5, "beat all six and the run is won");
    run().phase = "lost";
    finishTable();
    check(run().phase === "lost", "a run given up stays lost");

    // The strictest level
    const strictest = LEVELS.length;
    newRun(9, strictest);
    check(rulesFor(0).scoreLimit === 45 && run().learned.length === 3 && run().second.length === 5 &&
          run().second.every((id, i) => id !== run().rivals[i] && Object.keys(RIVALS[id]).length > 0), "level 5: three rules for La Abuela, and a second for everybody else");
    check(Object.entries({ ...RIVALS[run().rivals[0]], ...RIVALS[run().second[0]] }).every(([rule, value]) => rulesFor(1)[rule] === value), "...which count at the table");
    while (run().table < TABLES.length) {
      startTable(); endTable();
      check(run().offer.length === 2 && run().confiscated === null, "level 5: two charms to choose from");
      chooseCharm(run().offer[0]);
    }
    const gone = run().confiscated, kept = run().charms.filter(id => id !== gone);
    check(run().charms.length === 5 && kept.length === 4 && charmsInPlay(run()).join() === kept.join(), "La Abuela confiscates one of your five charms");
    check(JSON.stringify(state.seatRules) === JSON.stringify(runRules(kept, currentRival().rules, strictest)), "...and you play her without it");
    const last = JSON.stringify(snapshotGame());
    check(restoreGame(JSON.parse(last)) && run().confiscated === gone, "...also after a reload");
    const odd = change => { const copy = JSON.parse(last); change(copy.run); return !restoreGame(copy); };
    check(odd(r => { r.level = 6; }) && odd(r => { r.second = ["primo"]; }) && odd(r => { r.confiscated = "nonsense"; }), "a damaged level is not continued");
    newRun(9, 3);
    check(run().second === null && run().learned.length === 3, "level 3 has neither of these yet");

    // Hints on at any time in the run
    newRun(5);
    state.showHints = false;
    dealTable(); startTable(); endTable(); chooseCharm(run().offer[0]); startTable(); endTable();
    check(!run().helped, "Hints off so far");
    chooseCharm(run().offer[0]); startTable();
    state.helped = true;                             // (what noteHints does when they are switched on)
    endTable(); chooseCharm(run().offer[0]); startTable(); endTable();
    check(run().helped, "...and once they were on, the run remembers it");
  } finally {
    clearTimeout(state.timer);
    forgetMoves();
    render = savedRender; setStatus = savedSetStatus;
    Object.assign(state, saved);
  }
  done();
}

// Undo (game.js): what a normal game may take back, and Practice mode
function runTestsUndo() {
  const { check, done } = makeChecker("undo");
  // These tests play a real round, so nothing may be drawn meanwhile. A function is a variable like
  // any other in JS: render and setStatus are swapped for quiet ones and put back at the end.
  const saved = { ...state }, savedRender = render, savedSetStatus = setStatus;
  render = () => {};
  setStatus = (...messages) => { state.status = messages; };
  try {
    const hand = () => state.hands[0].map(cardKey).join(" ");
    const top = () => cardKey(state.discardPile[state.discardPile.length - 1]);
    const undo = practice => { const step = undoStep(practice); return step !== null && goBack(step); };
    // A CPU's whole turn: it draws from the deck and throws that card away
    const cpuPlays = () => { drawCard(1, "deck"); state.phase = "discard"; discardCard(1, 7); endTurn(); };
    // (these tests make the CPUs' moves themselves. A timer left waiting would go off seconds later, in the
    // middle of whatever game is on the table by then)
    const discard = index => { playHere("discard", [cardKey(state.hands[0][index])]); clearTimeout(state.timer); };
    const start = () => { state.showHints = false; newGame(1); };

    // A discard can be undone until the next player draws
    start();
    check(!undo(false) && !undo(true), "nothing to undo at the start of a round");
    playHere("draw", ["deck"]);
    check(!undo(false), "a draw from the deck cannot be undone");
    const eight = hand();
    discard(2);
    check(state.currentPlayer === 1 && undo(false), "a discard can be undone");
    check(hand() === eight && state.phase === "discard" && state.currentPlayer === 0, "...the card is back in its place, and it is your discard");
    check(state.hands[0].includes(state.lastDrawn), "...and the card you drew is still marked");
    check(!state.uncounted && !undo(false), "...the game still counts, and there is no second step");
    discard(0);
    cpuTurn();
    check(state.phase === "discard" && !undo(false), "not once a CPU has drawn");

    // Every field that a turn changes goes back, also the pot. (There is no Undo in a run, so rules per seat without a run)
    start();
    state.seatRules = runRules(["pot"], {});
    const suitOf = { o: "oros", c: "copas", b: "bastos" };
    state.hands[0] = ["o1", "o2", "o3", "c5", "c6", "c7", "b2", "b1"].map(key => ({ suit: suitOf[key[0]], value: Number(key.slice(1)) }));
    const others = createDeck().filter(card => !state.hands[0].some(c => cardKey(c) === cardKey(card)));
    [state.hands[1], state.discardPile, state.drawPile] = [others.slice(0, 7), others.slice(7, 8), others.slice(8)];
    state.phase = "discard"; state.turns = 4;
    discard(7);
    check(state.pots.join() === "3,0" && undo(false) && state.pots.join() === "0,0", "undo a discard and the pot goes back too");
    state.seatRules = null;

    // Taking the top discard can be undone until you discard
    start();
    const seven = hand(), taken = top();
    playHere("draw", ["discard"]);
    check(hand().endsWith(taken) && undo(false), "taking the discard can be undone");
    check(hand() === seven && top() === taken && state.known[0].length === 0, "...the card is back on the pile, and not known to be yours");
    playHere("draw", ["discard"]);
    discard(0);
    check(undo(false) && state.phase === "discard" && !undo(false), "after your discard only the discard can be undone");
    playHere("bogus", []); playHere("draw", ["deck"]);          // (you hold 8 cards: not allowed)
    check(!undo(false), "a move that was refused is not remembered");

    // Practice mode: turn by turn to the start of the round, with the same cards again
    start();
    const first = hand(), deck = state.drawPile.map(cardKey).join(" ");
    for (let turn = 0; turn < 3; turn++) { playHere("draw", ["deck"]); discard(0); cpuPlays(); }
    playHere("draw", ["deck"]);
    check(undo(true) && state.turns === 6 && state.phase === "draw", "Practice: first to the start of this turn");
    check(state.uncounted, "...and from now on the game does not count");
    check(undo(true) && state.turns === 4 && undo(true) && state.turns === 2 && undo(true) && state.turns === 0, "...then one turn at a time");
    check(hand() === first && state.drawPile.map(cardKey).join(" ") === deck && !undo(true), "...to the start of the round, with the deck in the same order");
    playHere("draw", ["deck"]); discard(0);
    state.uncounted = false;
    check(undo(true) && state.phase === "discard" && !state.uncounted, "Practice: a slip is put right as in a normal game");

    // Back past a reshuffle: the empty pile, the discards under it and the number of reshuffles
    start();
    state.maxReshuffles = 2;
    state.discardPile.unshift(...state.drawPile.splice(0));     // every card of the draw pile is a discard now
    playHere("draw", ["deck"]);
    check(state.reshuffles === 1 && undo(true) && state.reshuffles === 0 && state.drawPile.length === 0, "Practice: a reshuffle is undone too");

    // What is not a move stays as it is now
    start();
    state.cpuMode = "easy"; state.levelsUsed = ["easy"];
    playHere("draw", ["deck"]); discard(0); cpuPlays();
    state.showHints = true; noteHints();
    state.cpuMode = "hard"; noteCpuMode();
    playHere("order", [state.hands[0].map(cardKey).reverse()]);
    const reversed = state.hands[0].map(cardKey);
    undo(true);
    check(state.showHints && state.helped, "Hints stay on, and the game was helped");
    check(state.cpuMode === "hard" && state.levelsUsed.join() === "easy,hard", "the CPU level and the levels used stay");
    const still = state.hands[0].map(cardKey).filter(key => reversed.includes(key));
    check(still.join() === reversed.filter(key => still.includes(key)).join(), "the cards stay in the order you put them in");

    // Nothing goes back into a round that is over, or into the one before
    start();
    playHere("draw", ["discard"]);
    endRoundStalemate();
    check(!undo(true), "not once the round is over");
    startRound();
    check(!undo(true), "nor from the next round");
  } finally {
    clearTimeout(state.timer);
    forgetMoves();
    render = savedRender; setStatus = savedSetStatus;
    Object.assign(state, saved);                    // leave the game as we found it
  }
  done();
}

// The per-player breakdown shown on the round results screen (game.js)
function runTestsRoundDetail() {
  const c = (value, suit) => ({ value, suit });
  const { check, done } = makeChecker("round-detail");
  const savedHands = state.hands, savedIn = state.inGame;

  const run = [1,2,3,4,5,6,7].map(v => c(v, "oros"));
  const mixed = [c(1,"oros"), c(2,"oros"), c(3,"oros"), c(5,"copas"), c(12,"bastos"), c(7,"espadas"), c(4,"copas")];
  state.inGame = [true, true, false, true];
  state.hands = [run, mixed, [], mixed];
  const d = buildRoundDetail(0, true, [null, 33, 0, 33]);

  check(d[2] === null, "a player who sat out has no entry");
  check(d[0].chinchon && d[0].melds.length === 1 && d[0].melds[0].cards.length === 7, "Chinchón shows as ONE run of 7");
  check(d[1].melds.length === 1 && d[1].melds[0].type === "run" && d[1].unmatched.length === 4, "other hands split into meld + leftovers");
  check(d[1].points === 33 && !d[1].closer, "points come from the points array");

  state.hands = savedHands; state.inGame = savedIn;
  done();
}

// The texts (i18n.js): both languages must be complete and agree with each other
function runTestsI18n() {
  const { check, done } = makeChecker("text (i18n)");
  const placeholders = text => (text.match(/\{\w+\}/g) || []).sort().join(",");
  const savedLang = currentLang;
  const reference = STRINGS.en;

  for (const lang of LANGUAGES) {
    for (const key of Object.keys(reference)) {
      check(key in STRINGS[lang], `${lang} is missing "${key}"`);
      if (key in STRINGS[lang]) {
        check(placeholders(STRINGS[lang][key]) === placeholders(reference[key]),
              `${lang} "${key}" has different {placeholders} from English`);
      }
    }
    for (const key of Object.keys(STRINGS[lang])) check(key in reference, `${lang} has an extra key "${key}"`);
  }

  // t() fills placeholders; plural() picks key.one or key.other; players get a name in each language
  currentLang = "en";
  check(t("pile.reshuffles", { n: 5 }) === "Reshuffles left: 5", "t fills {n}");
  check(plural("confirm.cpus", 1).includes("1 CPU?") && plural("confirm.cpus", 3).includes("3 CPUs?"), "plural: one / other");
  check(playerName(0) === "You" && playerName(2) === "CPU 2", "English player names");
  currentLang = "es";
  check(playerName(0) === "Tú" && plural("pile.count", 2) === "2 cartas", "Spanish text");
  check(t(whoKey("sum.closed", 1), { who: 1 }) === "CPU 1 cerró la ronda.", "who formatter + .cpu variant");

  // A message about a player reads from the reader's side: you are player 0 (see messageKey)
  currentLang = "en";
  check(tm(msg("msg.turn", { who: 0 })).startsWith("Your turn") && tm(msg("msg.turn", { who: 2 })) === "CPU 2 is playing...",
        "msg.turn: .you form for you, .cpu form for the others");
  check(tm(msg("sum.closed", { who: 0 })) === "You closed the round.", "sum.closed picks the .you form");
  // Online nicknames are shown as typed; seat 0 is still "You"
  const savedNames = state.names;
  state.names = ["Ana", "Luis", null, null];
  check(playerName(0) === "You" && playerName(1) === "Luis" && playerName(2) === "CPU 2", "nicknames, with CPU n for the rest");
  state.names = savedNames;
  currentLang = savedLang;

  done();
}
