"use strict";

/* =========================================================
   tools/runbench.js: how hard is "Abuela Takes No Prisoners"?
   ---------------------------------------------------------
   Usage:  node tools/runbench.js <runs> [--jobs N] [options]
           node tools/runbench.js <deals> --charms [--jobs N] [options]
           node tools/runbench.js <deals> --last planner,finish,... [--jobs N] [options]
     --only a,b,c    with --charms: only judge these charms (the others still turn up beside them)
     --jobs N        split the work over N processes (one per CPU core) to save time
     --seed N        other shuffles, to check a result on deals it was not chosen on (default 0)
     --bot NAME      the strategy that plays your seat (default finish; any of STRATEGIES in ai.js)
     --prefer a,b,c  take the first of these charms that is on offer, instead of a random one
     --start N       begin the run with N random charms (default 0)
     --you rule=value,...    change your rules at every table, e.g. scoreLimit=65 (see DEFAULT_RULES)
     --rival rule=value,...  the same for every rival
   The last four are for trying out changes to the design in ROGUELIKE.md without editing run.js.

   The first form plays whole runs through the real code in run.js (newRun, startTable, chooseCharm)
   and prints the share of tables and of runs won, and the rounds per table.

   The second form says what each charm is worth. Comparing players who own a charm with players
   who do not would mislead: whoever owns many charms has already won many tables. So it plays the
   same table on the same shuffles with and without the charm, next to as many other random charms
   as you would have by then, and compares the two (from table 2 on, since you have none at table 1).

   The third form compares strategies in La Abuela's place: the last table, with 5 random charms for you,
   on the same shuffles for each strategy. The differences are with the first one named.

   Every shuffle and every choice comes from seeded streams, so a command always prints the same.
   "se" is the standard error; a difference under about 2 x se is noise.
   The bot makes the moves that some charms allow by a few simple rules (BOT_MOVES), and closes as soon as it can. A person who waits for a clean close when it pays gets more
   out of Clean Sweep and Lucky Seven than it does.
   ========================================================= */
const { loadGame, playTurns, parseArgs, runSharded } = require("./harness");

const MAX_ROUNDS = 300;       // a table longer than this counts as unfinished (should not happen)

// ---- Command line ----
const args = parseArgs(process.argv.slice(2), ["--charms"]);
const COUNT = Number(args.positional[0] ?? 400);
const JOBS = Number(args.option("--jobs") ?? 1);
const SEED = 97531 + 1e7 * Number(args.option("--seed") ?? 0);     // base seed of all the streams
const BOT = args.option("--bot") ?? "finish";
const PREFER = (args.option("--prefer") ?? "").split(",").filter(Boolean);
const ONLY = (args.option("--only") ?? "").split(",").filter(Boolean);
const LAST = (args.option("--last") ?? "").split(",").filter(Boolean);
const START = Number(args.option("--start") ?? 0);
// "scoreLimit=65,closeBonus=-15" -> { scoreLimit: 65, closeBonus: -15 }  (JSON.parse also reads true and false)
const parseRules = text => Object.fromEntries((text ?? "").split(",").filter(Boolean)
  .map(pair => pair.split("=")).map(([rule, value]) => [rule, JSON.parse(value)]));
const YOU = parseRules(args.option("--you")), RIVAL = parseRules(args.option("--rival"));

/* ---------------------------------------------------------
   Playing (what each worker process does)
   --------------------------------------------------------- */

// Load the engine and check the names on the command line against it
function loadChecked() {
  const g = loadGame();
  const known = (names, list, what) => {
    const wrong = names.find(name => !(name in list));
    if (wrong) { console.error(`Unknown ${what} "${wrong}". Known: ${Object.keys(list).join(", ")}`); process.exit(1); }
  };
  known([BOT, ...LAST], g.STRATEGIES, "strategy");
  known([...PREFER, ...ONLY], g.CHARMS, "charm");
  known([...Object.keys(YOU), ...Object.keys(RIVAL)], g.DEFAULT_RULES, "rule");
  return g;
}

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

  if (may("newHand") && outlook(s.hands[p]) > BOT_MOVES.poorHand) use("newHand");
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
    const cards = g.diggableCards().slice(0, -1), costs = cards.map(costWith), best = Math.min(...costs);
    const otherwise = Math.min(costWith(g.topDiscard()), outlook(s.hands[p]));
    if (best < otherwise - gain) { use("dig", g.cardKey(cards[costs.indexOf(best)])); s.phase = "draw"; return "drawn"; }
  }
  if (may("ordago") && Math.min(costWith(g.topDiscard()), outlook(s.hands[p])) < BOT_MOVES.goodHand) use("ordago");
  if (may("peek") && turn >= BOT_MOVES.peekFrom) {
    use("peek");
    return s.discardPile.length && costWith(g.topDiscard()) <= costWith(s.drawPile[s.drawPile.length - 1]) ? "discard" : "deck";
  }
  return null;
}

// Second Look: put the card back when the hand it leaves you with is worse than
// what the next card would give on average.
function maybeRedraw(g, p, source) {
  const s = g.state, hand = s.hands[p], rules = g.rulesFor(p);
  if (source !== "deck") return;
  s.lastDrawn = hand[hand.length - 1];
  s.phase = "discard";                          // (as humanDraw leaves it; the benchmarks draw with drawCard)
  if (g.mayPlayCharm(p, "redraw") && !g.closeOptions(p).length) {
    const before = hand.slice(0, -1);           // your seven cards before the draw
    const now = g.bestAfterDiscard(hand, rules).cost;
    if (now > g.expectedCostAfterDraw(before, g.unseenCards(p, hand), rules)) g.runAction(p, "redraw", []);
  }
  s.phase = "draw";                             // (what playTurns goes on with)
}

// Play the table in g.state to its end, against the strategy `rival`. Returns { won, rounds, finished }.
// `afterRound()` (optional) is called at the end of every round.
function playTable(g, rival = g.state.cpuLevels[1], afterRound = () => {}) {
  const s = g.state;
  Object.assign(s.seatRules[0], YOU);
  Object.assign(s.seatRules[1], RIVAL);
  g.clearQueue();
  let rounds = 0;
  while (!s.gameOver && rounds < MAX_ROUNDS) {
    rounds++;
    playTurns(g, [BOT, rival], {
      beforeDraw: p => p === 0 ? beforeDraw(g, p) : null,
      afterDraw: (p, source) => { if (p === 0) maybeRedraw(g, p, source); },
    });
    afterRound();
    if (!s.gameOver) { g.nextRound(); g.clearQueue(); }
  }
  return { won: s.winner === 0, rounds, finished: s.gameOver };
}

// Seeded streams for one run or table: the shuffles, the strategies' own chance, and the choices of charms
function seedAll(g, seed) {
  g.setRandom(g.makeSeededRandom(SEED + seed));
  g.setDecisionRandom(g.makeSeededRandom(SEED + 1e6 + seed));
  return g.makeSeededRandom(SEED + 2e6 + seed);
}
// `n` different items of `list`, at random
function sample(list, n, rng) {
  const left = [...list];
  return Array.from({ length: Math.min(n, left.length) }, () => left.splice(Math.floor(rng() * left.length), 1)[0]);
}

function runsShard([k, n]) {
  const g = loadChecked(), s = g.state;
  const result = { tables: g.RIVALS.map(r => ({ id: r.id, played: 0, won: 0, rounds: 0 })), runs: 0, won: 0, unfinished: 0 };
  for (let r = k; r < COUNT; r += n) {
    const rng = seedAll(g, r);
    g.newRun(r);
    if (START) { s.run.charms = sample(g.charmIds(), START, rng); g.dealTable(); }
    while (!g.runIsOver(s.run)) {
      const at = result.tables[s.run.table - 1];
      g.startTable();
      const { won, rounds, finished } = playTable(g);
      if (!finished) { result.unfinished++; break; }
      at.played++; at.won += won; at.rounds += rounds;
      if (s.run.phase === "charm") {
        g.chooseCharm(PREFER.find(id => s.run.offer.includes(id)) ?? sample(s.run.offer, 1, rng)[0]);
      }
    }
    result.runs++;
    if (s.run.phase === "won") result.won++;
  }
  return result;
}

function charmsShard([k, n]) {
  const g = loadChecked(), s = g.state, all = g.charmIds(), ids = ONLY.length ? ONLY : all;
  const result = { charms: ids.map(id => ({ id, with: 0, without: 0, diffs: [] })), unfinished: 0 };
  // One table on its own: win it with these charms?
  const wins = (table, charms, seed) => {
    seedAll(g, seed);
    s.run = { id: "bench", seed: 0, table, phase: "playing", charms: [...charms], offer: null, helped: false };
    g.dealTable();
    const { won, finished } = playTable(g);
    if (!finished) result.unfinished++;
    return won ? 1 : 0;
  };
  for (let deal = k; deal < COUNT; deal += n) {
    const rng = g.makeSeededRandom(SEED + 3e6 + deal);
    const sums = ids.map(() => ({ with: 0, without: 0, tables: 0 }));
    for (let table = 2; table <= g.RIVALS.length; table++) {
      const others = sample(all, START + table - 2, rng);     // you own table - 1 charms: these and the one being judged
      const seed = 10 * deal + table;
      const without = wins(table, others, seed);
      ids.forEach((id, i) => {
        if (others.includes(id)) return;
        sums[i].with += wins(table, [...others, id], seed);
        sums[i].without += without;
        sums[i].tables++;
      });
    }
    // One number per deal and charm, so that the standard error is right although its tables share charms
    sums.forEach((x, i) => {
      if (!x.tables) return;
      const c = result.charms[i];
      c.with += x.with / x.tables; c.without += x.without / x.tables;
      c.diffs.push((x.with - x.without) / x.tables);
    });
  }
  return result;
}

function lastShard([k, n]) {
  const g = loadChecked(), s = g.state;
  // One row per strategy. `wins`: 1 or 0 for every deal, for La Abuela
  const rows = LAST.map(id => ({ id, wins: [], rounds: 0, closes: 0, clean: 0 }));
  let unfinished = 0;
  for (let deal = k; deal < COUNT; deal += n) {
    const charms = sample(g.charmIds(), g.RIVALS.length - 1, g.makeSeededRandom(SEED + 3e6 + deal));
    for (const row of rows) {
      seedAll(g, deal);
      s.run = { id: "bench", seed: 0, table: g.RIVALS.length, phase: "playing", charms: [...charms], offer: null, helped: false };
      g.dealTable();
      const { won, rounds, finished } = playTable(g, row.id, () => {
        if (s.roundResult.closer !== 1) return;
        row.closes++;
        if (g.closedPerfectly()) row.clean++;
      });
      if (!finished) unfinished++;
      row.wins.push(won ? 0 : 1);
      row.rounds += rounds;
    }
  }
  return { rows, unfinished };
}

/* ---------------------------------------------------------
   Combining and reporting (the main process)
   --------------------------------------------------------- */
const percent = (x, digits = 1) => `${(100 * x).toFixed(digits)}%`;
const sum = list => list.reduce((a, b) => a + b, 0);
const setup = () => [`bot ${BOT}`, PREFER.length ? `prefers ${PREFER.join(", ")}` : "random charms",
  ...(START ? [`${START} to start with`] : []),
  ...[["you", YOU], ["rivals", RIVAL]].filter(([, r]) => Object.keys(r).length).map(([who, r]) => `${who}: ${JSON.stringify(r)}`)].join(", ");

function reportRuns(parts, seconds) {
  const runs = sum(parts.map(p => p.runs)), won = sum(parts.map(p => p.won)), share = won / runs;
  console.log(`${runs} runs, ${setup()}, ${sum(parts.map(p => p.unfinished))} unfinished, ${seconds.toFixed(0)}s`);
  const all = { played: 0, rounds: 0 };
  parts[0].tables.forEach(({ id }, i) => {
    const total = field => sum(parts.map(p => p.tables[i][field]));
    const played = total("played"), rounds = total("rounds");
    all.played += played; all.rounds += rounds;
    console.log(`  table ${i + 1}  ${id.padEnd(10)} played ${String(played).padStart(5)}   won ${percent(total("won") / played).padStart(6)}   ` +
                `rounds ${(rounds / played).toFixed(1)}`);
  });
  console.log(`  rounds per table: ${(all.rounds / all.played).toFixed(1)}, rounds per run: ${(all.rounds / runs).toFixed(1)}`);
  console.log(`  runs won: ${won} of ${runs}, ${percent(share)}, se ${(100 * Math.sqrt(share * (1 - share) / runs)).toFixed(1)}`);
}

function reportCharms(parts, seconds) {
  console.log(`${COUNT} deals at each of tables 2 to 6, ${setup()}, ${sum(parts.map(p => p.unfinished))} unfinished, ${seconds.toFixed(0)}s`);
  const rows = parts[0].charms.map(({ id }, i) => {
    const mine = parts.map(p => p.charms[i]), x = mine.flatMap(c => c.diffs), mean = sum(x) / x.length;
    const se = Math.sqrt(sum(x.map(v => (v - mean) ** 2)) / (x.length - 1) / x.length);
    return { id, with: sum(mine.map(c => c.with)) / x.length, without: sum(mine.map(c => c.without)) / x.length, mean, se };
  });
  for (const r of rows.sort((a, b) => b.mean - a.mean)) {
    console.log(`  ${r.id.padEnd(13)} tables won: ${percent(r.without)} without, ${percent(r.with)} with   ` +
                `${r.mean < 0 ? "" : "+"}${(100 * r.mean).toFixed(1)} points, se ${(100 * r.se).toFixed(1)}`);
  }
}

function reportLast(parts, seconds) {
  console.log(`${COUNT} deals at table 6, ${setup()}, ${sum(parts.map(p => p.unfinished))} unfinished, ${seconds.toFixed(0)}s`);
  const all = parts[0].rows.map((_, i) => parts.map(p => p.rows[i]));       // (per strategy, one row from every process)
  const wins = all.map(rows => rows.flatMap(r => r.wins));
  all.forEach((rows, i) => {
    const total = field => sum(rows.map(r => r[field]));
    const diffs = wins[i].map((w, d) => w - wins[0][d]), mean = sum(diffs) / diffs.length;
    const se = Math.sqrt(sum(diffs.map(v => (v - mean) ** 2)) / (diffs.length - 1) / diffs.length);
    console.log(`  ${rows[0].id.padEnd(20)} La Abuela wins ${percent(sum(wins[i]) / wins[i].length)}   ` +
                (i ? `${mean < 0 ? "" : "+"}${(100 * mean).toFixed(1)} points, se ${(100 * se).toFixed(1)}   ` : " ".repeat(24)) +
                `rounds ${(total("rounds") / wins[i].length).toFixed(1)}   closes ${percent(total("closes") / total("rounds"))}, ` +
                `clean ${percent(total("clean") / total("rounds"))} of rounds`);
  });
}

if (LAST.length) runSharded(JOBS, lastShard, reportLast);
else if (args.has("--charms")) runSharded(JOBS, charmsShard, reportCharms);
else runSharded(JOBS, runsShard, reportRuns);
