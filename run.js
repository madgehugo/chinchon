/* =========================================================
   run.js: the mode "Abuela Takes No Prisoners": rivals, charms and the run
   ---------------------------------------------------------
   One attempt at this mode is a "run": six short games ("tables") of you against one rival at
   a time, with a new charm after each win. The design, and how the charms combine, is in
   ROGUELIKE.md.

   A charm is nothing but a change to YOUR rules (DEFAULT_RULES in rules.js), and a rival's
   special rule a change to THEIRS. So everything here is data: runRules() turns it into one set
   of rules per seat, for state.seatRules, and the rest of the game only ever asks rulesFor(p).
   Some of those rules allow a move that nobody else has, such as looking at the next card. Those
   moves are in section 3. Like game.js, this file never touches the page.

   Where a run has got to is state.run (section 2), so it is saved with the table in progress and
   the two can never disagree. What a run counts for is in run_record.js, and its screens are in
   ui_run.js.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   1. RIVALS AND CHARMS
   --------------------------------------------------------- */

// The rules both players have at every table, where they differ from DEFAULT_RULES
const RUN_TABLE_RULES = { scoreLimit: 50 };
// ...and what only holds for you: go over the limit and you lose, even if your rival does too
const RUN_PLAYER_RULES = { mayWinWhenOver: false };

// The charms: id -> what it changes in your rules. No two charms change the same rule, so they
// can be combined in any order.
const CHARMS = {
  openDoor:     { maxUnmatchedToClose: 10 },    // close with up to 10 unmatched points
  cleanSweep:   { closeBonus: -25 },            // a close with no unmatched cards scores -25
  lightFigures: { figurePoints: 7 },            // unmatched 10s, 11s and 12s cost 7 points, few enough to close with one
  roundTrip:    { runsWrap: true },             // runs may go on from 12 to 1
  luckySeven:   { freeClosePoints: 7 },         // closing on exactly 7 unmatched points scores 0
  heavyHand:    { closePenalty: 5 },            // when you close, your rival gets 5 extra points
  earlyBird:    { closeInFirstLap: true },      // you may close in the first lap of a round
  umbrella:     { shield: 3 },                  // when your rival closes, you score 3 points fewer
  tipJar:       { closeDiscount: 5 },           // every close of yours scores 5 points fewer
  handsOff:     { takesLayoffs: false },        // your rival may not lay off onto your melds
  headStart:    { startPoints: -10 },           // you start every table with -10 points
  littleChinchon: { chinchonLength: 6 },        // six in a row are a Chinchón too
  // These allow a move of their own, so many times per round (section 3)
  secondLook:   { redraws: 1 },                 // put a deck card back and draw again
  peephole:     { peeks: 2 },                   // look at the next card of the draw pile (twice per round)
  switcheroo:   { swaps: 1 },                   // swap a card for the top discard, before you draw
  rummage:      { digs: 1 },                    // take one of the last few discards, not only the top one
  stickyFingers: { steals: 1 },                 // swap a card for a random one of your rival's, before you draw
  siesta:       { siestas: 1 },                 // your rival misses a turn
  freshHand:    { newHands: 1 },                // swap all seven cards on your first turn
  ordago:       { ordagos: 1 },                 // make the round count double, before you draw
};
const charmIds = () => Object.keys(CHARMS);

// The rivals, in the order you meet them: how they play (a strategy from ai.js, and the chance that
// they make a mistake when they draw or discard) and what is different in their rules. The mistakes
// get rarer from table to table, because your charms alone would make the first tables the hardest.
const RIVALS = [
  { id: "primo",     strategy: "greedy",  mistakes: 0.20, rules: {} },
  { id: "vecina",    strategy: "smart",   mistakes: 0.15, rules: {} },
  { id: "camarero",  strategy: "finish",  mistakes: 0.10, rules: { closePenalty: 3 } },   // "the bill": when they close, you pay 3 extra
  { id: "cura",      strategy: "finish",  mistakes: 0.05, rules: { closeBonus: -25 } },
  { id: "alcaldesa", strategy: "finish",  mistakes: 0,    rules: { maxUnmatchedToClose: 10 } },
  { id: "abuela",    strategy: "planner", mistakes: 0,    rules: { closeBonus: -25, maxUnmatchedToClose: 10 } },
];
// Each rival is an entry of STRATEGIES under their own id, which is what state.cpuLevels holds in a run
for (const { id, strategy, mistakes } of RIVALS) {
  STRATEGIES[id] = mistakes ? withMistakes(STRATEGIES[strategy], mistakes) : STRATEGIES[strategy];
}

// The rules per seat for a table: yours (seat 0) with the charms you own, and those of `rival`,
// one of RIVALS. (Object.assign(a, b, c) copies the fields of b, then of c, into a.)
function runRules(charms, rival) {
  const yours = { ...DEFAULT_RULES, ...RUN_TABLE_RULES, ...RUN_PLAYER_RULES };
  for (const id of charms) Object.assign(yours, CHARMS[id]);
  return [yours, { ...DEFAULT_RULES, ...RUN_TABLE_RULES, ...rival.rules }];
}

/* ---------------------------------------------------------
   2. THE RUN: from table to table
   ---------------------------------------------------------
   state.run is null in every other game. In a run it is
     id       tells this run from every other one (run_record.js counts each only once)
     seed     the number that fixes which charms this run offers (see charmOffer)
     table    the table you are at, 1 to 6: RIVALS[table - 1] is across from you
     phase    "rival"   about to sit down: the cards are dealt, but nobody may play yet
              "playing" at the table
              "charm"   you won the table: choose one of `offer`
              "won"     you beat all six
              "lost"    you lost a table, or gave up
     charms   the ids of the charms you own, in the order you chose them
     offer    the ids of the charms to choose from in phase "charm", else null
     helped   were Hints on at any time so far?

     newRun -> "rival" -> startTable -> "playing" -> endGame (game.js) calls finishTable
                  ^                                       |            |            |
                  '---------------- chooseCharm <--- "charm"         "won"        "lost"

   These functions are not ACTIONS: the server runs those for whoever asks, and runs are never
   played online. Each checks the phase, so calling one at the wrong moment changes nothing.
   --------------------------------------------------------- */
const CHARMS_OFFERED = 3;                       // how many charms you choose from after a table
const RUN_PHASES = ["rival", "playing", "charm", "won", "lost"];

const currentRival = () => RIVALS[state.run.table - 1];
// Is there still something to play in this run? (`run`: state.run, or the one in a saved game)
const runIsOver = run => run.phase === "won" || run.phase === "lost";

// Start a new run, at the first table. Whatever was in `state` is replaced, so save it first.
// `seed` is only given by the tools and tests, to get the same offers again.
function newRun(seed = Math.floor(Math.random() * 2 ** 32)) {
  // (the time in base 36, which uses the letters too, plus some of the seed: short and never the same twice)
  const id = `${Date.now().toString(36)}-${seed.toString(36)}`;
  state.run = { id, seed, table: 1, phase: "rival", charms: [], offer: null, helped: false };
  dealTable();
}

// Set the table for the current rival and deal its first round. You play first in it, so no CPU
// starts moving behind the rival's introduction.
function dealTable() {
  setDeckSize(40);
  state.rules = { ...DEFAULT_RULES };
  state.seatRules = runRules(state.run.charms, currentRival());
  state.cpuLevels = [null, currentRival().id, null, null];
  state.maxReshuffles = 2;
  state.maxReentries = 0;
  state.roundLimit = null;
  state.layoffMode = "auto";
  newGame(1);
}

// You have seen who the rival is: play
function startTable() {
  if (!state.run || state.run.phase !== "rival") return false;
  state.run.phase = "playing";
  render();
  return true;
}

// Called by endGame (game.js) when a table is decided, before the table is drawn
function finishTable() {
  const run = state.run;
  if (run.phase !== "playing") return;          // (given up meanwhile: it stays lost)
  run.helped = run.helped || state.helped;
  if (state.winner !== 0) run.phase = "lost";
  else if (run.table === RIVALS.length) run.phase = "won";
  else {
    run.phase = "charm";
    run.offer = charmOffer(run);
  }
}

// The charms on offer after this table: three you do not own. They follow from the run's seed and
// the table, not from new chance, so closing the game and coming back can never change them.
function charmOffer(run) {
  const left = charmIds().filter(id => !run.charms.includes(id));
  return shuffle(left, makeSeededRandom(run.seed + run.table)).slice(0, CHARMS_OFFERED);
}

// Take one of the charms on offer, and on to the next rival
function chooseCharm(id) {
  const run = state.run;
  if (!run || run.phase !== "charm" || !run.offer.includes(id)) return false;
  run.charms.push(id);
  run.offer = null;
  run.table++;
  run.phase = "rival";
  dealTable();
  return true;
}

// Is `run`, from a saved game, one that this version of the game can go on with?
function isValidRun(run) {
  const known = list => Array.isArray(list) && list.every(id => Object.hasOwn(CHARMS, id)) && new Set(list).size === list.length;
  return Boolean(run) && typeof run.id === "string" && Number.isInteger(run.seed) &&
         Number.isInteger(run.table) && run.table >= 1 && run.table <= RIVALS.length &&
         RUN_PHASES.includes(run.phase) && known(run.charms) &&
         (run.phase === "charm" ? known(run.offer) && run.offer.length > 0 : run.offer === null);
}

/* ---------------------------------------------------------
   3. THE MOVES THAT CHARMS ALLOW
   ---------------------------------------------------------
   Eight charms let you do something that is not in the usual rules, once or twice per round. Each move here
   is one of the ACTIONS (game.js) under the same name, and has
     rule   the rule that says how often per round a player may make it (0 in DEFAULT_RULES, so in a
            Classic or an online game it is always refused)
     ready  is this the moment for it? (asked only on player p's own turn, before the round is over)
     play   makes the move: changes `state` and returns the messages for the status line (none: it
            stays as it is), or false if `key` names a card that will not do, and then nothing has changed
   What has been used this round is in state.charmsUsed. None of these can be undone.
   --------------------------------------------------------- */
const DIG_DEPTH = 5;                            // Rummage reaches this many discards deep, the top one included

const drawing = () => state.phase === "draw";
// Is it player p's first turn of the round, before they draw?
const onFirstTurn = () => drawing() && state.turns < activePlayers().length;
// The discards that Rummage can reach, the top one last
const diggableCards = () => state.discardPile.slice(-DIG_DEPTH);

const CHARM_MOVES = {
  // Second Look: put the deck card you just drew at the bottom of the pile and draw again. (Not when the
  // pile is empty now: the same card would be the very next one to come up.)
  redraw: {
    rule: "redraws",
    ready: p => state.phase === "discard" && state.lastDrawn !== null && state.drawPile.length > 0 &&
                !state.known[p].includes(state.lastDrawn),       // (everyone saw it: it did not come from the deck)
    play(p) {
      const hand = state.hands[p];
      hand.splice(hand.indexOf(state.lastDrawn), 1);
      state.drawPile.unshift(state.lastDrawn);                   // (unshift adds at the front, and the top of the pile is the end)
      state.lastDrawn = drawCard(p, "deck");
      return [drewMessage(p, "deck", state.lastDrawn)];
    },
  },

  // Peephole: the next card of the draw pile lies face up until you have drawn
  peek: {
    rule: "peeks",
    ready: () => drawing() && !state.peeking && state.drawPile.length > 0,
    play() {
      state.peeking = true;
      return [];
    },
  },

  // The Switcheroo: give one of your cards for the top discard, and then play your turn as usual
  swap: {
    rule: "swaps",
    ready: () => drawing() && state.discardPile.length > 0,
    play(p, key) {
      const index = indexOfKey(p, key);
      if (index < 0) return false;
      drawCard(p, "discard");                                    // (it goes to the end of your hand, so `index` still holds)
      discardCard(p, index);
      return [];
    },
  },

  // Rummage: take a discard from under the top one. (The top one itself is an ordinary draw.)
  dig: {
    rule: "digs",
    ready: () => drawing() && state.discardPile.length > 1,
    play(p, key) {
      const card = diggableCards().slice(0, -1).find(c => cardKey(c) === key);
      if (!card) return false;
      state.discardPile.splice(state.discardPile.indexOf(card), 1);
      state.hands[p].push(card);
      state.known[p].push(card);                                 // everyone saw you take it
      holdDrawnCard(card);
      return [drewMessage(p, "discard", card)];
    },
  },

  // Sticky Fingers: slip the next player one of your cards for a random one of theirs, and then play your
  // turn as usual. (Chance comes from decisionRandom, so that in the benchmarks it changes no shuffle.)
  steal: {
    rule: "steals",
    ready: drawing,
    play(p, key) {
      const index = indexOfKey(p, key), victim = nextActivePlayer(p);
      if (index < 0) return false;
      // Move the card at position `at` from one hand to the other. Both players know where it is now.
      const handOver = (from, at, to) => {
        const [card] = state.hands[from].splice(at, 1);
        state.known[from] = state.known[from].filter(c => c !== card);
        state.hands[to].push(card);
        state.known[to].push(card);
      };
      handOver(victim, Math.floor(decisionRandom() * state.hands[victim].length), p);     // (it goes to the end of your hand)
      handOver(p, index, victim);
      return [];
    },
  },

  // Siesta: the next player misses their turn (endTurn in game.js)
  siesta: {
    rule: "siestas",
    ready: () => !state.skipNext,
    play() {
      state.skipNext = true;
      return [];
    },
  },

  // Fresh Hand: before your first draw, put your seven cards at the bottom of the pile and take seven others
  newHand: {
    rule: "newHands",
    ready: () => onFirstTurn() && state.drawPile.length >= CARDS_PER_HAND,
    play(p) {
      const old = shuffle(state.hands[p], decisionRandom);
      state.hands[p] = Array.from({ length: CARDS_PER_HAND }, () => state.drawPile.pop());
      state.drawPile.unshift(...old);
      state.known[p] = [];
      state.peeking = false;                                     // (the card you had looked at is in your hand now)
      return [];
    },
  },

  // Órdago (the all-in bet of the card game Mus): before you draw, make the round count double for everyone
  ordago: {
    rule: "ordagos",
    ready: drawing,
    play(p) {
      state.stakes = 2;
      return [msg("msg.ordago"), msg("msg.turn", { who: p })];
    },
  },
};

// May player p make this move now?
function mayPlayCharm(p, name) {
  const move = CHARM_MOVES[name];
  return state.currentPlayer === p && state.phase !== "roundOver" &&
         (state.charmsUsed[p][name] ?? 0) < rulesFor(p)[move.rule] && move.ready(p);
}

// Make it. Refused moves change nothing, as with every other action.
function playCharm(p, name, key) {
  if (!isHuman(p) || !mayPlayCharm(p, name)) return;
  const status = CHARM_MOVES[name].play(p, key);
  if (status === false) return;
  state.charmsUsed[p][name] = (state.charmsUsed[p][name] ?? 0) + 1;
  forgetMoves();                                // you may have seen another card, so Undo never goes back past this
  render();
  if (status.length) setStatus(...status);
}
