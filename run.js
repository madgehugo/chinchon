/* =========================================================
   run.js: the mode "Abuela Takes No Prisoners": rivals, charms and the run
   ---------------------------------------------------------
   One attempt at this mode is a "run": six short games ("tables") of you against one rival at
   a time, with a new charm after each win. Who the first five rivals are changes from run to run;
   La Abuela always waits at the last table. The design, and how the charms combine, is in
   ROGUELIKE.md.

   A charm is nothing but a change to YOUR rules (DEFAULT_RULES in rules.js), and a rival's
   special rule a change to THEIRS. So everything here is data: runRules() turns it into one set
   of rules per seat, for state.seatRules, and the rest of the game only ever asks rulesFor(p).
   Some of those rules allow a move that nobody else has, such as looking at the next card. Those
   moves are in section 4. Like game.js, this file never touches the page.

   Where a run has got to is state.run (section 2), so it is saved with the table in progress and
   the two can never disagree. What you do in it for the challenges is noted in challenges.js, what a run
   counts for is in run_record.js, and its screens are in ui_run.js.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   1. RIVALS, CHARMS AND LEVELS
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
  // These allow a move of their own, so many times per round (section 4)
  secondLook:   { redraws: 1 },                 // put a deck card back and draw again
  peephole:     { peeks: 2 },                   // look at the next card of the draw pile (twice per round)
  switcheroo:   { swaps: 1 },                   // swap a card for the top discard, before you draw
  rummage:      { digs: 1 },                    // take one of the last few discards, not only the top one
  stickyFingers: { steals: 1 },                 // swap a card for a random one of your rival's, before you draw
  siesta:       { siestas: 1 },                 // your rival misses a turn
  freshHand:    { newHands: 1 },                // swap all seven cards on your first turn
  ordago:       { ordagos: 1 },                 // make the round count double, before you draw
  // Play on when you could close and 3 points go into the pot, up to 12: they come off your points if you close
  // later, and are added to them if the rival does (playOn in game.js, scoreSteps in rules.js)
  pot:          { potStep: 3, potMax: 12 },
};
const charmIds = () => Object.keys(CHARMS);

// The charms that everybody has from the first run on. The others are rewards for challenges (challenges.js).
const STARTING_CHARMS = ["openDoor", "heavyHand", "umbrella", "luckySeven", "secondLook", "switcheroo", "peephole", "rummage", "earlyBird", "freshHand"];
// The charms that a new run may offer to somebody who has done these challenges
const unlockedCharms = done => charmIds().filter(id => STARTING_CHARMS.includes(id) || done.includes(id));

// Some charms are a pair: whoever owns both gets a stronger version of one of them. `rules` takes the
// place of what the charm itself says about that rule. No charm is in two pairs.
const PAIRS = {
  eagleEye:   { charms: ["peephole", "secondLook"],        rules: { redraws: 2 } },
  lark:       { charms: ["earlyBird", "freshHand"],        rules: { newHands: 2 } },
  luckyTips:  { charms: ["luckySeven", "tipJar"],          rules: { closeDiscount: 7 } },
  grandTour:  { charms: ["littleChinchon", "roundTrip"],   rules: { chinchonLength: 5 } },
  danceFloor: { charms: ["lightFigures", "openDoor"],      rules: { figurePoints: 5 } },      // (two loose figures are few enough to close)
  spotless:   { charms: ["cleanSweep", "handsOff"],        rules: { closeBonus: -40 } },
};
// The ids of the pairs that are complete with these charms
const pairsIn = charms => Object.keys(PAIRS).filter(id => PAIRS[id].charms.every(charm => charms.includes(charm)));

// The six tables: how well whoever sits there plays (a strategy from ai.js, and the chance that they
// make a mistake when they draw or discard). This belongs to the table and not to the rival, so a run
// gets harder in the same way whoever turns up. The mistakes get rarer from table to table, because
// your charms alone would make the first tables the hardest.
// What does depend on the table is who may sit there: `group` is one of RIVAL_GROUPS (below), and at a
// `stronger` table they play by the stronger version of their rule (STRONGER). The last is La Abuela's.
const TABLES = [
  { strategy: "greedy",  mistakes: 0.20, group: "gentle" },
  { strategy: "smart",   mistakes: 0.15, group: "gentle" },
  { strategy: "finish",  mistakes: 0.10, group: "middling" },
  { strategy: "finish",  mistakes: 0.05, group: "tough", stronger: true },
  { strategy: "finish",  mistakes: 0,    group: "tough", stronger: true },
  { strategy: "planner", mistakes: 0 },
];
// Each table is an entry of STRATEGIES ("table1" to "table6"), which is what state.cpuLevels holds in a run
const tableLevel = table => `table${table}`;
TABLES.forEach(({ strategy, mistakes }, i) => {
  STRATEGIES[tableLevel(i + 1)] = mistakes ? withMistakes(STRATEGIES[strategy], mistakes) : STRATEGIES[strategy];
});

// The rivals who may turn up at tables 1 to 5: id -> what is different in their rules. No two
// rivals change the same rule, because La Abuela puts two of them together (below).
// Their faces are in portraits.js, and their names and what they say in i18n.js.
const RIVALS = {
  primo:       {},                              // the cousin and the neighbour play by the usual rules
  vecina:      {},
  camarero:    { closePenalty: 3 },             // the waiter brings the bill: when they close, you pay 3 extra
  cura:        { closeBonus: -25 },             // the priest: a clean close is worth more
  alcaldesa:   { maxUnmatchedToClose: 9 },      // the mayor makes the rules: closes with up to 9
  panadera:    { startPoints: -5 },             // the baker was up at four: starts ahead
  taxista:     { runsWrap: true },              // the taxi driver goes round and round: runs from 12 on to 1
  pescadera:   { takesLayoffs: false },         // the fishmonger: do not touch the goods
  farmaceutica: { shield: 2 },                  // the pharmacist has a remedy: your closes hurt less
  peluquero:   { closeDiscount: 3 },            // the hairdresser takes a little off
  cartero:     { closeInFirstLap: true },       // the postman always comes early
  bailaora:    { figurePoints: 7 },             // the flamenco dancer has light feet and light figures
  lotera:      { freeClosePoints: 7 },          // the lottery seller: 7 is the lucky number
  maestro:     { chinchonLength: 6 },           // the teacher rounds up: six in a row will do
  abuelo:      { maxRoundPoints: 20 },          // the grandfather has seen worse: no round costs more than this
  chihuahua:   { guardedDiscards: 1 },          // the little dog guards his first discard of a round
  mapache:     { theftsPerTable: 1 },           // the raccoon steals a card of yours, once (section 5)
};

// How hard their rules make them to beat, measured with `tools/runbench.js 480 --rivals` ("Balance" in ROGUELIKE.md).
// Everybody is in one group. A run has 2 of the 6 gentle ones, 1 of the 4 middling and 2 of the 7 tough ones (TABLES), so they turn
// up in 33%, 25% and 29% of all runs.
const RIVAL_GROUPS = {
  gentle:   ["primo", "vecina", "cura", "maestro", "cartero", "pescadera"],
  middling: ["bailaora", "panadera", "taxista", "mapache"],
  tough:    ["farmaceutica", "lotera", "peluquero", "abuelo", "camarero", "alcaldesa", "chihuahua"],
};
const groupOf = id => Object.values(RIVAL_GROUPS).find(ids => ids.includes(id));      // (the ids of the whole group)
// Everybody you can meet before La Abuela
const rivalIds = () => Object.keys(RIVALS).filter(groupOf);

// By the last tables you have a few charms, so the tough rivals play by more of the same there: this takes the
// place of their entry in RIVALS. La Abuela learns what she saw at the table, so from them the stronger version. (Others,
// at level 5, learn the usual one.)
const STRONGER = {
  farmaceutica: { shield: 4 },
  lotera:      { freeClosePoints: 7, freeCloseScore: -7 },      // her 7 counts the other way round
  peluquero:   { closeDiscount: 5 },
  abuelo:      { maxRoundPoints: 17 },
  camarero:    { closePenalty: 5 },
  alcaldesa:   { maxUnmatchedToClose: 10 },
  chihuahua:   { guardedDiscards: 2 },
};

// La Abuela, always at the last table. She has been watching: she plays by the special rules of some of
// the rivals you beat on the way (run.learned, drawn by drawRivals), so she is never quite the same.
const BOSS = "abuela";

// All of these rules together. (Object.assign(a, b, c) copies the fields of b, then of c, into a.)
const mergeRules = list => Object.assign({}, ...list);

// How strict La Abuela is. A run is played at a level: 0 is the usual game, and every level from 1 on adds
// one restriction to those before it. Winning a level opens the next one (run_record.js).
const USUAL = {
  scoreLimit: RUN_TABLE_RULES.scoreLimit,       // your limit (the rival's never changes)
  charmsOffered: 3,                             // how many charms you choose from after a table
  rulesLearned: 2,                              // how many rules La Abuela has learned
  confiscates: false,                           // does she take one of your charms away for the last table?
  rivalsLearn: false,                           // does every other rival have a rule of somebody else's too?
};
const LEVELS = [                                // level 1 is the first of these
  { scoreLimit: 45 },
  { charmsOffered: 2 },
  { rulesLearned: 3 },
  { confiscates: true },
  { rivalsLearn: true },
];
const strictness = level => ({ ...USUAL, ...mergeRules(LEVELS.slice(0, level)) });

// The rules per seat for a table: yours (seat 0) with the charms you own at this level, and those of a
// rival with `theirRules` (what rivalAt gives as `rules`)
function runRules(charms, theirRules, level = 0) {
  return [{ ...DEFAULT_RULES, ...RUN_TABLE_RULES, ...RUN_PLAYER_RULES, scoreLimit: strictness(level).scoreLimit,
            ...mergeRules(charms.map(id => CHARMS[id])), ...mergeRules(pairsIn(charms).map(id => PAIRS[id].rules)) },
          { ...DEFAULT_RULES, ...RUN_TABLE_RULES, ...theirRules }];
}

/* ---------------------------------------------------------
   2. THE RUN: from table to table
   ---------------------------------------------------------
   state.run is null in every other game. In a run it is
     id       tells this run from every other one (run_record.js counts each only once)
     seed     the number that fixes who you meet (drawRivals) and which charms are offered (charmOffer)
     rivals   the ids of the six rivals, in the order you meet them; the last is always La Abuela
     level    how strict La Abuela is: 0 to 5 (LEVELS)
     strong   the ids of those of them who play by the stronger version of their rule (STRONGER)
     learned  the ids of those of them whose special rules La Abuela plays by
     mastered the ids of those in `learned` from whom she has the stronger version (they were `strong`)
     second   null, or from level 5 on whose special rule each of the five others has learned (five ids)
     table    the table you are at, 1 to 6: rivals[table - 1] is across from you
     phase    "rival"   about to sit down: the cards are dealt, but nobody may play yet
              "playing" at the table
              "charm"   you won the table: choose one of `offer`
              "won"     you beat all six
              "lost"    you lost a table, or gave up
     charms   the ids of the charms you own, in the order you chose them
     confiscated  the id of the one that La Abuela has taken away, once you are at her table (or null)
     offer    the ids of the charms to choose from in phase "charm", else null
     helped   were Hints on at any time so far?
     pool     the ids of the charms that this run may offer: those you had unlocked when it began
     grudgeOpen  had you unlocked Grudge when it began? Only then may it be switched on or off (switchGrudge)
     grudges  how many grudges you hold (section 3 below), or null if this run is played without them
     rerolls  how many you have spent
     feats    what counts towards the challenges (challenges.js)
     theft    null, or what a thief among the rivals took from you at this table (section 5)

     newRun -> "rival" -> startTable -> "playing" -> endGame (game.js) calls finishTable
                  ^                                       |            |            |
                  '---------------- chooseCharm <--- "charm"         "won"        "lost"

   These functions are not ACTIONS: the server runs those for whoever asks, and runs are never
   played online. Each checks the phase, so calling one at the wrong moment changes nothing.
   --------------------------------------------------------- */
const RUN_PHASES = ["rival", "playing", "charm", "won", "lost"];

// The rival at a table of this run. Returns
//   { id, own: their own special rule, learned: a list of { from: whose rule they have learned, rules: that rule },
//     rules: all of it }
// La Abuela has no rule of her own, and hardly anybody else has learned one (only from level 5 on).
function rivalAt(run, table) {
  const id = run.rivals[table - 1], own = (run.strong.includes(id) ? STRONGER : RIVALS)[id] ?? {};
  const teachers = id === BOSS ? run.learned : run.second ? [run.second[table - 1]] : [];
  const learned = teachers.map(from => ({ from, rules: (id === BOSS && run.mastered.includes(from) ? STRONGER : RIVALS)[from] }));
  return { id, own, learned, rules: mergeRules([own, ...learned.map(lesson => lesson.rules)]) };
}
const currentRival = () => rivalAt(state.run, state.run.table);       // who is across from you
// Is there still something to play in this run? (`run`: state.run, or the one in a saved game)
const runIsOver = run => run.phase === "won" || run.phase === "lost";

// The charms that count at the table you are at: all but the one La Abuela has confiscated
const charmsInPlay = run => run.charms.filter(id => id !== run.confiscated);

// Who you meet in the run with this seed: at tables 1 to 5 somebody from the group of that table, so that the
// rivals get harder on the way, then La Abuela, who has learned from some of the five that have a rule to
// teach (there are always enough: only two rivals have none).
// From level 5 on each of the five has learned a rule too, from somebody else of their group: it is as hard as their own.
// It is kept in state.run, so that a run in progress stays as it is when a later version has more rivals.
function drawRivals(seed, level = 0) {
  const rng = makeSeededRandom(seed), { rulesLearned, rivalsLearn } = strictness(level);
  const teaches = id => Object.keys(RIVALS[id]).length > 0;
  // Every group in a random order; each table then takes the next one of its group. (`[...ids]` copies the
  // list, because shuffle changes the one it is given.)
  const waiting = Object.fromEntries(Object.entries(RIVAL_GROUPS).map(([group, ids]) => [group, shuffle([...ids], rng)]));
  const five = TABLES.slice(0, -1).map(({ group }) => waiting[group].pop());
  const strong = five.filter((id, i) => TABLES[i].stronger && id in STRONGER);
  const learned = shuffle(five.filter(teaches), rng).slice(0, rulesLearned);
  const teacherFor = pupil => shuffle(groupOf(pupil).filter(id => teaches(id) && id !== pupil), rng)[0];
  const mastered = learned.filter(id => strong.includes(id));
  return { rivals: [...five, BOSS], strong, learned, mastered, second: rivalsLearn ? five.map(teacherFor) : null };
}

// A run at its beginning, as it goes into state.run. `pool`: the ids of the charms it may offer; `grudge`: is it
// played with grudges? `grudgeOpen`: may that still be changed before the first table?
// `resets`: how often have the challenges been reset so far?
// (`{ pool = ..., grudge = ... } = {}` are named arguments with defaults, as in Python.)
const makeRun = (id, seed, level, { pool = charmIds(), grudge = false, grudgeOpen = grudge, resets = 0 } = {}) => ({
  id, seed, level, ...drawRivals(seed, level), table: 1, phase: "rival", charms: [], confiscated: null, offer: null, helped: false,
  pool: [...pool], grudgeOpen, grudges: grudge ? 0 : null, rerolls: 0, feats: noFeats(resets), theft: null });

// Start a new run, at the first table. Whatever was in `state` is replaced, so save it first.
// `seed` is only given by the tools and tests, to get the same rivals and offers again.
// (JS uses the default for an argument that is undefined, so newRun(undefined, 2) is any run at level 2.)
// `options`: the pool and the grudges, as for makeRun.
function newRun(seed = Math.floor(Math.random() * 2 ** 32), level = 0, options = {}) {
  // (the time in base 36, which uses the letters too, plus some of the seed: short and never the same twice)
  state.run = makeRun(`${Date.now().toString(36)}-${seed.toString(36)}`, seed, level, options);
  dealTable();
}

// Set the table for the current rival and deal its first round. You play first in it, so no CPU
// starts moving behind the rival's introduction.
function dealTable() {
  state.run.feats.table = noTableFeats();
  state.run.theft = null;
  setDeckSize(40);
  state.rules = { ...DEFAULT_RULES };
  state.seatRules = runRules(charmsInPlay(state.run), currentRival().rules, state.run.level);
  state.cpuLevels = [null, tableLevel(state.run.table), null, null];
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
  else if (run.table === TABLES.length) run.phase = "won";
  else {
    run.phase = "charm";
    run.offer = charmOffer(run);
  }
}

// The charms of this run that you do not own yet. (Always in the order of CHARMS, so that an offer
// depends only on which charms are in the pool.)
const charmsLeft = run => charmIds().filter(id => run.pool.includes(id) && !run.charms.includes(id));

// The charms on offer after this table: three (from level 2 on, two) of `from`. They follow from the run's seed and
// the table, not from new chance, so closing the game and coming back can never change them. `again` is 0 for the
// first offer, and another number for each offer that a grudge brings.
function charmOffer(run, from = charmsLeft(run), again = 0) {
  return shuffle(from, makeSeededRandom(run.seed + run.table + 10 * again)).slice(0, strictness(run.level).charmsOffered);
}

// Take one of the charms on offer, and on to the next rival
function chooseCharm(id) {
  const run = state.run;
  if (!run || run.phase !== "charm" || !run.offer.includes(id)) return false;
  run.charms.push(id);
  run.offer = null;
  run.table++;
  run.phase = "rival";
  // (which one she takes follows from the seed too, like the offers)
  if (run.table === TABLES.length && strictness(run.level).confiscates) {
    run.confiscated = shuffle(run.charms, makeSeededRandom(run.seed + run.table))[0];
  }
  dealTable();
  return true;
}

// The 20 charms there were before the Pot, all of them for everybody
const FIRST_CHARMS = charmIds().filter(id => id !== "pot");

// Before save version 11 every run had the same rivals in the same order, and La Abuela the rules of the
// same two, and there were no levels. Before version 12 nobody had a stronger rule, and before version 13 La Abuela
// never learned one. Before version 15 every run could offer all the charms there were, nobody held a grudge, and
// nothing counted towards a challenge. A run saved then goes on like that, but from now on its challenges count.
// Before version 16 no rival was a thief. Before version 17 your closes with a group of four were not counted.
// Before version 18 the challenges could not be reset.
// (upgradeSave in game.js; null when there is no run)
// (`total`: yours at the table in the save. The highest so far cannot be told any more, but it was at least this.)
const upgradeRun = (run, total) => run && { ...run,
  rivals: run.rivals ?? ["primo", "vecina", "camarero", "cura", "alcaldesa", BOSS],
  strong: run.strong ?? [], learned: run.learned ?? ["cura", "alcaldesa"], mastered: run.mastered ?? [],
  level: run.level ?? 0, second: run.second ?? null, confiscated: run.confiscated ?? null,
  pool: run.pool ?? FIRST_CHARMS, grudgeOpen: run.grudgeOpen ?? false, grudges: run.grudges ?? null, rerolls: run.rerolls ?? 0, theft: run.theft ?? null,
  feats: run.feats ? { ...run.feats, resets: run.feats.resets ?? 0, wasReset: run.feats.wasReset ?? false, table: { ...run.feats.table, fours: run.feats.table?.fours ?? 0 } } : { ...noFeats(), table: { ...noTableFeats(), highest: Math.max(0, total) } } };

// Is `run`, from a saved game, one that this version of the game can go on with?
function isValidRun(run) {
  // A list of different ids that are all in `table` (CHARMS or RIVALS)?
  const known = (list, table) => Array.isArray(list) && list.every(id => Object.hasOwn(table, id)) && new Set(list).size === list.length;
  return Boolean(run) && typeof run.id === "string" && Number.isInteger(run.seed) &&
         Number.isInteger(run.table) && run.table >= 1 && run.table <= TABLES.length &&
         Array.isArray(run.rivals) && run.rivals.length === TABLES.length && run.rivals.at(-1) === BOSS &&
         known(run.rivals.slice(0, -1), RIVALS) && known(run.learned, RIVALS) && run.learned.every(id => run.rivals.includes(id)) &&
         known(run.strong, STRONGER) && run.strong.every(id => run.rivals.includes(id)) &&
         known(run.mastered, STRONGER) && run.mastered.every(id => run.learned.includes(id)) &&
         Number.isInteger(run.level) && run.level >= 0 && run.level <= LEVELS.length &&
         (run.second === null || Array.isArray(run.second) && run.second.length === TABLES.length - 1 && run.second.every(id => Object.hasOwn(RIVALS, id))) &&
         RUN_PHASES.includes(run.phase) && known(run.charms, CHARMS) &&
         known(run.pool, CHARMS) && run.pool.length >= STARTING_CHARMS.length && run.charms.every(id => run.pool.includes(id)) &&
         (run.confiscated === null || run.charms.includes(run.confiscated)) &&
         (run.phase === "charm" ? known(run.offer, CHARMS) && run.offer.length > 0 && run.offer.every(id => charmsLeft(run).includes(id)) : run.offer === null) &&
         typeof run.grudgeOpen === "boolean" && (run.grudgeOpen || run.grudges === null) &&
         (run.grudges === null || Number.isInteger(run.grudges) && run.grudges >= 0 && run.grudges <= MOST_GRUDGES) &&
         Number.isInteger(run.rerolls) && run.rerolls >= 0 && areValidFeats(run.feats) && isValidTheft(run.theft);
}

// Where a rule of player p comes from, when it is not the usual one, so that the results of a round can
// name it: { kind: "charm" or "pair", id } for yours, { kind: "rival", id } for whose rule it is (La Abuela
// has hers from somebody else), or null if nobody changed it.
function ruleSource(p, rule) {
  const has = rules => Object.hasOwn(rules, rule);
  if (p === 0) {
    const charms = charmsInPlay(state.run);
    const pair = pairsIn(charms).find(id => has(PAIRS[id].rules)), charm = charms.find(id => has(CHARMS[id]));
    return pair ? { kind: "pair", id: pair } : charm ? { kind: "charm", id: charm } : null;
  }
  const { id, own, learned } = currentRival();
  if (has(own)) return { kind: "rival", id };
  const lesson = learned.find(({ rules }) => has(rules));
  return lesson ? { kind: "rival", id: lesson.from } : null;
}
// The same for one step of player p's points in the round that is over (scoreSteps in rules.js). Two rules act on
// everybody's points: the closer's closePenalty, and the double round, which only a charm of yours can bring.
const stepSource = (p, rule) =>
  ruleSource(rule === "closePenalty" ? state.roundResult.closer : rule === "ordagos" ? 0 : p, rule);

/* ---------------------------------------------------------
   3. GRUDGES
   ---------------------------------------------------------
   A rule, not a charm: a round that costs you BIG_ROUND points or more (challenges.js) earns you a grudge.
   When you choose a charm, you may spend one to get other charms on offer. They are kept from table to
   table. state.run.grudges is null in a run without them, and then nothing below ever does anything.
   Like chooseCharm, switchGrudge and spendGrudge are not ACTIONS.
   --------------------------------------------------------- */
const MOST_GRUDGES = 2;               // you can hold this many

// Before you sit down at the first table you may still play the run with or without grudges. After that it is settled.
const maySwitchGrudge = run => run.grudgeOpen && run.phase === "rival" && run.table === 1;
function switchGrudge(on) {
  const { run } = state;
  if (!run || !maySwitchGrudge(run)) return false;
  run.grudges = on ? 0 : null;
  return true;
}

// (noteRound in challenges.js calls it after such a round)
function earnGrudge() {
  if (state.run.grudges !== null) state.run.grudges = Math.min(MOST_GRUDGES, state.run.grudges + 1);
}

// The charms that a grudge could bring now: those that you neither own nor see on offer. One that was
// on offer earlier may come back.
const otherCharms = run => charmsLeft(run).filter(id => !run.offer.includes(id));

// May you spend a grudge now? Only if there are enough other charms for a whole new offer. (null > 0 is false.)
const maySpendGrudge = run => run.phase === "charm" && run.grudges > 0 && otherCharms(run).length >= run.offer.length;

// Replace the charms on offer with others
function spendGrudge() {
  const { run } = state;
  if (!run || !maySpendGrudge(run)) return false;
  run.grudges--;
  run.rerolls++;
  run.offer = charmOffer(run, otherCharms(run), run.rerolls);
  return true;
}

/* ---------------------------------------------------------
   4. THE MOVES THAT CHARMS ALLOW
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
// Those that player p may take with it: not the top one, and none that is guarded (guardOf in game.js)
const cardsToDig = p => diggableCards().slice(0, -1).filter(card => guardOf(card, p) === null);

// Player p swaps their card at position `index` for the one at position `at` in the hand of `victim`. Each goes to the
// end of the other hand, and both players know where it is now. Returns { took, left }: the two cards, as p sees it.
function tradeCards(p, index, victim, at) {
  const handOver = (from, position, to) => {
    const [card] = state.hands[from].splice(position, 1);
    noteStolen(to, card);                                        // (challenges.js)
    state.known[from] = state.known[from].filter(c => c !== card);
    state.hands[to].push(card);
    state.known[to].push(card);
    return card;
  };
  const took = handOver(victim, at, p);                          // (it goes to the end of p's hand, so `index` still holds)
  return { took, left: handOver(p, index, victim) };
}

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
    ready: p => drawing() && mayTakeTop(p),
    play(p, key) {
      const index = indexOfKey(p, key);
      if (index < 0) return false;
      drawCard(p, "discard");                                    // (it goes to the end of your hand, so `index` still holds)
      discardCard(p, index);
      return [];
    },
  },

  // Rummage: take a discard from under the top one. (The top one itself is an ordinary draw.) Not one that the rival guards.
  dig: {
    rule: "digs",
    ready: p => drawing() && cardsToDig(p).length > 0,
    play(p, key) {
      const card = cardsToDig(p).find(c => cardKey(c) === key);
      if (!card) return false;
      state.discardPile.splice(state.discardPile.indexOf(card), 1);
      stopGuarding(card);
      state.hands[p].push(card);
      state.known[p].push(card);                                 // everyone saw you take it
      noteTaken(p, card);                                        // (challenges.js)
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
      tradeCards(p, index, victim, Math.floor(decisionRandom() * state.hands[victim].length));
      return [];
    },
  },

  // Siesta: the next player misses their turn (endTurn in game.js)
  siesta: {
    rule: "siestas",
    ready: () => !state.skipNext,
    play() {
      state.skipNext = true;
      return [turnMessage()];        // (game.js; the status line may still say that a card is guarded, and now it is free)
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

/* ---------------------------------------------------------
   5. A THIEF AMONG THE RIVALS
   ---------------------------------------------------------
   El Mapache (and whoever has learned it from him: the rule theftsPerTable) does once per table what Sticky Fingers lets
   you do: he swaps one of his cards for a random one of yours. It is no move of yours, so it is not one of the
   ACTIONS: cpuTurn (game.js) asks before he draws, and so do the benchmarks (tools/runbot.js).

   He does it in round 1, 2 or 3, at the start of the second turn that he plays in it. If the round is over before that, he
   does it in the next one. In which round, and which of your cards it will be, follows from the run's seed: nobody is told,
   and closing the game and coming back changes neither. state.run.theft says that it has happened, so there is never a second one:
     { round, turn   when it was: state.round and state.turns
       took, left }  the card he took from you, and the one he left you
   --------------------------------------------------------- */
const THEFT_ROUNDS = 3;                         // he steals in one of the first so many rounds

// What he has in mind for this table: { round, luck }. `luck`, from 0 to 1, says which of your cards it will be.
// (The offers of charms use the numbers just above the seed, hence the 1000.)
function theftPlan(run) {
  const rng = makeSeededRandom(run.seed + 1000 * run.table);
  return { round: 1 + Math.floor(rng() * THEFT_ROUNDS), luck: rng() };
}

// Is this the moment for player p to steal? (Asked at the start of their turn. rivalTurns is in challenges.js:
// it leaves out the turns they slept through.)
function theftDue(p) {
  const { run } = state;
  return Boolean(run) && rulesFor(p).theftsPerTable > 0 && run.theft === null && drawing() &&
         state.round >= theftPlan(run).round && rivalTurns() >= 1;
}

// Player p steals: the card they miss least for one of the next player's. Returns { took, left }.
function stealCard(p) {
  const { run } = state, victim = nextActivePlayer(p), hand = state.hands[victim];
  // (from your cards in a fixed order, so that it makes no difference how you have arranged them)
  const inOrder = hand.map(cardKey).sort(), key = inOrder[Math.floor(theftPlan(run).luck * inOrder.length)];
  const cards = tradeCards(p, bestAfterDiscard(state.hands[p], rulesFor(p)).index, victim, indexOfKey(victim, key));
  run.theft = { round: state.round, turn: state.turns, ...cards };
  return cards;
}

// The theft that everybody is looking at: from the moment he steals until he draws his card. null: none. (It follows from what
// is in `state`, so it is still there after closing the game and coming back: resumeTurn in game.js.)
function theftOnShow() {
  const theft = state.run?.theft;
  return theft && drawing() && !isHuman(state.currentPlayer) && theft.round === state.round && theft.turn === state.turns ? theft : null;
}

// Is this the `theft` of a run that this version can go on with? (isValidRun)
function isValidTheft(theft) {
  const isCard = card => SUITS.includes(card?.suit) && VALUES_40.includes(card.value);
  return theft === null || Boolean(theft) && Number.isInteger(theft.round) && Number.isInteger(theft.turn) && isCard(theft.took) && isCard(theft.left);
}
