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
  try { runTests40(); runTests48(); runTestsAI(); runTestsRules(); runTestsRoundDetail(); runTestsUndo(); runTestsI18n(); }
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
  let r = evaluateHand([c(7,"oros"), c(8,"oros"), c(9,"oros"), c(10,"oros")]);
  check(r.melds.length === 1 && r.points === 0, "7-8-9-10 is one run");
  r = evaluateHand([c(8,"copas"), c(8,"oros"), c(8,"bastos"), c(9,"oros")]);
  check(r.melds.length === 1 && r.points === 9, "group of 8s leaves the 9");
  check(cardPoints(c(9,"oros")) === 9 && cardPoints(c(12,"oros")) === 10, "9 scores 9, figures score 10");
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
  r = evaluateHand([c(12,"oros"), c(1,"oros"), c(2,"oros")]);
  check(r.melds.length === 0, "12-1-2 is not a run");

  // Group of three
  r = evaluateHand([c(5,"oros"), c(5,"copas"), c(5,"bastos"), c(2,"espadas")]);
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
  r = evaluateHand([c(6,"oros"), c(6,"copas"), c(6,"bastos"), c(5,"oros"), c(7,"oros")]);
  // The 6 of oros fits the run 5-6-7 OR the group of 6s, but not both.
  // Run leaves 6+6 = 12 points; group leaves 5+7 = 12 points.
  check(r.points === 12 && r.melds.length === 1, "overlapping melds: card used once");

  // With four 6s, the best split uses BOTH melds: run 5-6-7 of oros takes
  // the 6 of oros, and the other three 6s form a group -> 0 points left.
  r = evaluateHand([c(6,"oros"), c(6,"copas"), c(6,"bastos"), c(6,"espadas"), c(5,"oros"), c(7,"oros")]);
  check(r.points === 0 && r.melds.length === 2, "run + group sharing a value");

  // findBestClose: 8 cards, discarding the loose 12 allows -10
  const eight = [1,2,3,4].map(v => c(v,"oros")).concat([5,6,7].map(v => c(v,"copas")), [c(12,"bastos")]);
  const bc = findBestClose(eight, DEFAULT_RULES);
  check(bc && eight[bc.discardIndex].value === 12 && bc.info.closerScore === -10,
        "findBestClose picks the 12 to discard");

  // isMeld: all the cards together make one meld
  check(isMeld([c(3,"oros"), c(3,"copas"), c(3,"bastos"), c(3,"espadas")]), "four 3s are one meld");
  check(isMeld([c(7,"copas"), c(10,"copas"), c(11,"copas")]), "7-10-11 is one meld");
  check(!isMeld([c(4,"copas"), c(5,"copas"), c(6,"copas"), c(6,"oros")]), "a run plus a stray card is not one meld");

  // Laying off: a card laid off can be built on (7 then 10 onto 4-5-6 of copas)
  const run456 = [c(4,"copas"), c(5,"copas"), c(6,"copas")];
  let lo = bestLayoff([c(10,"copas"), c(12,"oros"), c(7,"copas")], [run456]);
  check(lo.length === 2 && lo[0].card.value === 7 && lo[1].card.value === 10, "lay off 7 then 10 onto 4-5-6");
  // The 5 of bastos fits the group of 5s or the run 6-7-10, but only the run then takes the 4 as well
  const fives = [c(5,"oros"), c(5,"copas"), c(5,"espadas")];
  const run67 = [c(6,"bastos"), c(7,"bastos"), c(10,"bastos")];
  lo = bestLayoff([c(5,"bastos"), c(4,"bastos")], [fives, run67]);
  check(lo.length === 2 && lo.every(m => m.meld === 1), "lay off onto the meld that lets more cards follow");
  check(bestLayoff([c(12,"oros")], [run456]).length === 0, "nothing to lay off");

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
  check(handCost(closable) === 6, "hand cost is the unmatched points");
  check(handCost([1,2,3,4,5,6,7].map(v => c(v, "copas"))) === -SMART.chinchonValue, "a Chinchón is worth SMART.chinchonValue");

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
  check(!closingAllowed() && cpuBestClose(0) === null, "nobody closes in the first lap");
  check(closeOptions(0).length === 0, "the human cannot close in the first lap either");
  state.turns = 4;
  check(closingAllowed() && cpuBestClose(0) !== null, "closing allowed once everyone has played");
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
  const table = plannerTable(), value = (hand, turn) => handValue(handFacts(hand), turn, table);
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
  check(upgradeSave({ version: 4 }).version === 4 && upgradeSave(null) === null, "older saves are not touched");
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
    const discard = index => playHere("discard", [cardKey(state.hands[0][index])]);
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
