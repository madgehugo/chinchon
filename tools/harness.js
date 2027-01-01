"use strict";

/* =========================================================
   tools/harness.js: run the game engine in Node (no browser)
   ---------------------------------------------------------
   Loads the game's own files (rules.js, i18n.js, hand_values.js, ai.js, game.js, run.js, challenges.js) into a
   sandbox and replaces the page with stand-ins (loadEngine). For the tools the
   stand-ins do nothing and the timers are fake (loadGame), so a whole game (CPU
   turns included) plays out instantly; the online server (server/room.js) uses
   loadEngine with real timers instead.
   Also holds what the benchmarks share: strategy specs, the turn
   loop, command-line parsing and splitting the work over processes.
   Used by bench.js, gamebench.js, runbench.js, stress.js and the server. ui.js and net.js are NOT loaded.
   ========================================================= */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { fork } = require("child_process");          // to start worker processes (for --jobs)

const ROOT  = path.join(__dirname, "..");
const FILES = ["rules.js", "i18n.js", "hand_values.js", "ai.js", "game.js", "run.js", "challenges.js"];   // same order as index.html

// Load the engine into a fresh sandbox. `hooks` replaces what the page would do:
//   setTimeout / clearTimeout  the timers the engine uses for CPU turns
//   render()                   called whenever state changed (instead of redrawing a page)
//   status(messages)           called after setStatus() has stored the messages in state.status
//   Date                       (optional) another clock than the real one
// Each call gives a separate game with its own `state` (the online server runs one per room).
function loadEngine(hooks) {
  const sandbox = { console, setTimeout: hooks.setTimeout, clearTimeout: hooks.clearTimeout, __hooks: hooks };
  if (hooks.Date) sandbox.Date = hooks.Date;

  // The game's files, then stand-ins for the two functions game.js expects from
  // ui.js, then an object exposing what the tools need (top-level `const`s are
  // not visible from outside the sandbox otherwise).
  const source = FILES.map(f => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n") + `
function render() { __hooks.render(); }
function setStatus(...messages) { state.status = messages; __hooks.status(messages); }
globalThis.__game = {
  state, STRATEGIES, FINISH, SMART, PLANNER, CPU_MODES, DEFAULT_RULES, rulesFor, CPU_PAUSE, CACHE_LIMITS,
  setRandom, setDecisionRandom, makeSeededRandom, setDeckSize, deckSize: () => DECK_SIZE,
  newGame, startRound, nextRound, playAhead, roundCanAdvance, REACTIONS, humanReenter,
  drawCard, discardCard, playOn, endTurn, closeRound, closedPerfectly, closeOptions, sortedHand, cardKey,
  cpuWantsReentry, snapshotGame, restoreGame, checkedSave, isSoundSave, resumeTurn, seatAway, seatBack, runAction, ACTIONS,
  awaitingLayoff, layoffTargets, isMeld, cardPoints,
  guardOf, mayTakeTop, theftDue, stealCard, theftPlan, rivalTurns, rivalIds, cardsToDig,
  mayPlayCharm, CHARM_MOVES, diggableCards, unseenCards, bestAfterDiscard, expectedCostAfterDraw, pointsOf, topDiscard,
  CHARMS, PAIRS, LEVELS, strictness, makeRun, RIVALS, STRONGER, TABLES, BOSS, charmIds, runRules, drawRivals, currentRival, newRun, dealTable, startTable, chooseCharm, runIsOver, scoreSteps,
  STARTING_CHARMS, unlockedCharms, maySpendGrudge, spendGrudge, otherCharms, CHALLENGES, BIG_ROUND, evaluateHand, closingScore,
  evalSummary, chinchonRun, getCloseInfo, findBestClose, bestLayoff,
  playHere, undoStep, goBack, thisMoment,
};`;
  vm.runInNewContext(source, sandbox, { filename: "game-bundle.js" });
  return sandbox.__game;
}

// The engine for the tools: nothing to draw, and fake timers. setTimeout just queues
// the callback and drain() runs the queue, so a whole game (CPU turns included) plays
// out instantly. The clock is fake too: it goes on by a millisecond each time somebody looks at it, so
// that nothing depends on how fast the computer is, and a seed always gives the same games (stress.js).
function loadGame() {
  const queue = [];                                  // pending fake timers
  let now = 0;
  const g = loadEngine({
    setTimeout: (fn) => { queue.push(fn); return queue.length; },
    clearTimeout: () => { queue.length = 0; },
    render: () => {},
    status: () => {},
    Date: { now: () => ++now },
  });
  g.clearQueue = () => { queue.length = 0; };
  g.queued = () => queue.length;                     // how many timers are pending
  // Run queued timers (CPU turns) until there are none left. Returns false if
  // it hit the safety limit, which would mean a turn loop that never ends.
  g.drain = (max = 20000) => {
    let n = 0;
    while (queue.length && n < max) { queue.shift()(); n++; }
    return n < max;
  };
  return g;
}

// Turn a strategy spec such as "smart:takeMargin=-1" into a registered strategy that
// applies those settings (from SMART, FINISH or PLANNER in ai.js) while it decides, then
// puts the defaults back. A plain name ("hard") is returned as it is. Returns the name
// to look up in g.STRATEGIES.
function registerSpec(g, spec) {
  const [base, settings] = spec.split(":");
  if (!(base in g.STRATEGIES)) { console.error(`Unknown strategy "${base}". Known: ${Object.keys(g.STRATEGIES).join(", ")}`); process.exit(1); }
  if (!settings) return base;                               // plain level name
  const targets = [g.SMART, g.FINISH, g.PLANNER];           // settings objects an override may name
  const overrides = [];                                     // [object, key, value]
  for (const pair of settings.split(",")) {
    const [key, value] = pair.split("=");
    const named = targets.filter(t => key in t);            // (chinchonValue is in two of them: set both)
    if (!named.length) { console.error(`Unknown setting "${key}". Known: ${targets.flatMap(Object.keys).join(", ")}`); process.exit(1); }
    for (const target of named) overrides.push([target, key, Number(value)]);
  }
  const inner = g.STRATEGIES[base];
  const wrap = (method) => (...args) => {
    const saved = overrides.map(([t, k]) => t[k]);
    overrides.forEach(([t, k, v]) => { t[k] = v; });
    try { return inner[method](...args); } finally { overrides.forEach(([t, k], i) => { t[k] = saved[i]; }); }
  };
  g.STRATEGIES[spec] = { chooseSource: wrap("chooseSource"), chooseClose: wrap("chooseClose"), chooseDiscard: wrap("chooseDiscard") };
  return spec;
}

// Play the current round to the end, every seat (seat 0 included) run by the strategy
// named in `seat`, as cpuTurn() does in the game. The benchmarks drive the turns
// themselves, so the CPU timer that endTurn() queues is dropped each time.
// Three optional hooks, for moves that no strategy knows of (runbench.js):
//   beforeDraw(p)          player p is about to draw. It may return the pile to draw from, or
//                          "drawn" if it has made p take a card already.
//   afterDraw(p, source)   player p has drawn from a pile and not yet played on.
//   closesNow(p)           player p is about to close. If it returns false they play on instead.
function playTurns(g, seat, { beforeDraw = () => null, afterDraw = () => {}, closesNow = () => true } = {}) {
  const s = g.state;
  for (let guard = 0; s.phase !== "roundOver" && guard < 3000; guard++) {
    const p = s.currentPlayer;
    const strategy = g.STRATEGIES[seat[p]];
    const source = beforeDraw(p) ?? strategy.chooseSource(p);
    if (source !== "drawn") {
      if (!g.drawCard(p, source)) return;                   // stalemate ended the round
      afterDraw(p, source);
    }
    const closeIndex = strategy.chooseClose(p);
    if (closeIndex !== null && closesNow(p)) { g.closeRound(p, closeIndex); return; }
    g.playOn(p, strategy.chooseDiscard(p));
    g.clearQueue();
  }
}

// Split the command line into positional arguments and "--name value" options.
// `flags` lists the options that take no value (such as --control).
// Returns { positional, has(name), option(name) }; option() is undefined when absent.
function parseArgs(argv, flags = ["--control"]) {
  const positional = [], options = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) positional.push(a);
    else if (flags.includes(a)) options[a] = true;
    else options[a] = argv[++i];                            // the value is the next argument
  }
  return { positional, has: name => name in options, option: name => options[name] };
}

// "none" means no limit (null); absent stays undefined; anything else is a number
const parseLimit = value => value === undefined ? undefined : value === "none" ? null : Number(value);

// Run `runShard([k, n])` over `jobs` processes and pass the list of their results to
// `report(parts, seconds)`. Shard k of n handles items k, k+n, k+2n, ... With one job
// it simply runs in this process. Otherwise fork() starts the calling script again as
// a child process with the shard in an environment variable; each child runs its
// share and sends the result back with process.send(), and every "message" event in
// the parent receives one child's result. (Disconnecting afterwards closes the channel
// to the parent, which lets the child exit.)
function runSharded(jobs, runShard, report) {
  const started = Date.now();
  const seconds = () => (Date.now() - started) / 1000;
  const script = require.main.filename;                     // the tool that called us
  if (process.env.HARNESS_SHARD) {
    process.send(runShard(process.env.HARNESS_SHARD.split("/").map(Number)), () => process.disconnect());
  } else if (jobs > 1) {
    const parts = [];
    for (let k = 0; k < jobs; k++) {
      const child = fork(script, process.argv.slice(2), { env: { ...process.env, HARNESS_SHARD: `${k}/${jobs}` } });
      child.on("message", part => {
        parts.push(part);
        if (parts.length === jobs) report(parts, seconds());
      });
    }
  } else {
    report([runShard([0, 1])], seconds());
  }
}

module.exports = { loadEngine, loadGame, registerSpec, playTurns, parseArgs, parseLimit, runSharded };
