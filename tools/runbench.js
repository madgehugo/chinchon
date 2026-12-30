"use strict";

/* =========================================================
   tools/runbench.js: how hard is "Abuela Takes No Prisoners"?
   ---------------------------------------------------------
   Usage:  node tools/runbench.js <runs> [--jobs N] [options]
           node tools/runbench.js <deals> --rivals [--jobs N] [options]
           node tools/runbench.js <deals> --charms [--jobs N] [options]
           node tools/runbench.js <deals> --pairs [--jobs N] [options]
           node tools/runbench.js <deals> --last planner,finish,... [--jobs N] [options]
     --only a,b,c    with --charms: only judge these charms (the others still turn up beside them)
     --jobs N        split the work over N processes (one per CPU core) to save time
     --seed N        other shuffles, to check a result on deals it was not chosen on (default 0)
     --bot NAME      the strategy that plays your seat (default finish; any of STRATEGIES in ai.js)
     --prefer a,b,c  take the first of these charms that is on offer, instead of a random one
     --level N       how strict La Abuela is, 0 to 5 (default 0; LEVELS in run.js)
     --start N       begin the run with N random charms (default 0)
     --you rule=value,...    change your rules at every table, e.g. scoreLimit=65 (see DEFAULT_RULES)
     --rival rule=value,...  the same for every rival
   The last five are for trying out changes to the design in ROGUELIKE.md without editing run.js.

   The first form plays whole runs through the real code in run.js (newRun, startTable, chooseCharm)
   and prints the share of tables and of runs won, the rounds per table, and how hard each rival is: the
   tables won against them, less what is usual at those tables ("+" is easier than the others there).

   The second form says how often each rival is beaten at each table: everybody of RIVALS plays every table
   from 1 to 5 on the same shuffles, against the same random charms of yours (as many as you have by then),
   so that only their special rule makes the difference (at tables 4 and 5 the stronger version, for those who have
   one). In a real run they only sit at the tables of their group (RIVAL_GROUPS in run.js, which this is for). At table 6 it is La Abuela, once with the rule of
   each rival, next to that of a random other one.

   The third form says what each charm is worth. Comparing players who own a charm with players
   who do not would mislead: whoever owns many charms has already won many tables. So it plays the
   same table on the same shuffles with and without the charm, next to as many other random charms
   as you would have by then, and compares the two (from table 2 on, since you have none at table 1).

   The fourth form says what each pair of charms is worth (PAIRS in run.js): tables 3 to 6 on the same shuffles
   with neither of the two, with both but without the bonus, and with the bonus.

   The fifth form compares strategies in La Abuela's place: the last table, with 5 random charms for you,
   and two rules for La Abuela as in a real run, on the same shuffles for each strategy. The differences are
   with the first one named.

   Every shuffle and every choice comes from seeded streams, so a command always prints the same.
   "se" is the standard error; a difference under about 2 x se is noise.
   The bot makes the moves that some charms allow by a few simple rules (BOT_MOVES), and closes as soon as it can. A person who waits for a clean close when it pays gets more
   out of Clean Sweep and Lucky Seven than it does.
   ========================================================= */
const { loadGame, playTurns, parseArgs, runSharded } = require("./harness");

const MAX_ROUNDS = 300;       // a table longer than this counts as unfinished (should not happen)

// ---- Command line ----
const args = parseArgs(process.argv.slice(2), ["--charms", "--rivals", "--pairs"]);
const COUNT = Number(args.positional[0] ?? 400);
const JOBS = Number(args.option("--jobs") ?? 1);
const SEED = 97531 + 1e7 * Number(args.option("--seed") ?? 0);     // base seed of all the streams
const BOT = args.option("--bot") ?? "finish";
const PREFER = (args.option("--prefer") ?? "").split(",").filter(Boolean);
const ONLY = (args.option("--only") ?? "").split(",").filter(Boolean);
const LAST = (args.option("--last") ?? "").split(",").filter(Boolean);
const LEVEL = Number(args.option("--level") ?? 0);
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
  while (g.mayPlayCharm(p, "redraw") && !g.closeOptions(p).length) {
    const before = hand.slice(0, -1);           // your seven cards before the draw
    const now = g.bestAfterDiscard(hand, rules).cost;
    if (now <= g.expectedCostAfterDraw(before, g.unseenCards(p, hand), rules)) break;
    g.runAction(p, "redraw", []);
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
  // `rivals`: "3 cura" -> how the tables number 3 against El Cura went. La Abuela counts once for each rule she has learned.
  const result = { tables: g.TABLES.map(() => ({ played: 0, won: 0, rounds: 0 })), rivals: {}, runs: 0, won: 0, unfinished: 0 };
  for (let r = k; r < COUNT; r += n) {
    const rng = seedAll(g, r);
    g.newRun(r, LEVEL);
    if (START) { s.run.charms = sample(g.charmIds(), START, rng); g.dealTable(); }
    while (!g.runIsOver(s.run)) {
      const table = s.run.table, at = result.tables[table - 1], rival = g.currentRival();
      g.startTable();
      const { won, rounds, finished } = playTable(g);
      if (!finished) { result.unfinished++; break; }
      at.played++; at.won += won; at.rounds += rounds;
      for (const who of rival.id === g.BOSS ? rival.learned.map(({ from }) => `${rival.id}:${from}`) : [rival.id]) {
        const versus = result.rivals[`${table} ${who}`] ??= { played: 0, won: 0 };      // (??= sets it if it is missing)
        versus.played++; versus.won += won;
      }
      if (s.run.phase === "charm") {
        g.chooseCharm(PREFER.find(id => s.run.offer.includes(id)) ?? sample(s.run.offer, 1, rng)[0]);
      }
    }
    result.runs++;
    if (s.run.phase === "won") result.won++;
  }
  return result;
}

// One table on its own: win it with these charms? (1 or 0; `unfinished`: called if it never ended.) `who`: the
// `rivals`, which are `strong` and what La Abuela has `learned` and `mastered`, as in state.run; left out, they are drawn as in a real run.
function winTable(g, { table, charms, seed, who = g.drawRivals(seed, LEVEL) }, unfinished) {
  seedAll(g, seed);
  g.state.run = { ...g.makeRun("bench", seed, LEVEL), ...who, table, phase: "playing", charms: [...charms] };
  g.dealTable();
  const { won, finished } = playTable(g);
  if (!finished) unfinished();
  return won ? 1 : 0;
}

function rivalsShard([k, n]) {
  const g = loadChecked(), ids = Object.keys(g.RIVALS), last = g.TABLES.length;
  const teachers = ids.filter(id => Object.keys(g.RIVALS[id]).length > 0);
  // cells["cura"][2]: 1 or 0 for every deal, for you against El Cura at table 3. In the last column, La Abuela with that rule.
  const cells = Object.fromEntries(ids.map(id => [id, g.TABLES.map(() => [])]));
  let unfinished = 0;
  for (let deal = k; deal < COUNT; deal += n) {
    const rng = g.makeSeededRandom(SEED + 3e6 + deal);
    for (let table = 1; table <= last; table++) {
      const charms = sample(g.charmIds(), START + table - 1, rng), seed = 10 * deal + table;
      for (const id of table === last ? teachers : ids) {
        const learned = [id, sample(teachers.filter(other => other !== id), 1, rng)[0]];
        const who = { rivals: g.TABLES.map((_, i) => i === last - 1 ? g.BOSS : id), learned,
                        mastered: learned.filter(from => from in g.STRONGER),       // (the tough ones are always strong when she meets them)
                        strong: g.TABLES[table - 1].stronger && id in g.STRONGER ? [id] : [] };
        cells[id][table - 1].push(winTable(g, { table, charms, seed, who }, () => unfinished++));
      }
    }
  }
  return { cells, unfinished };
}

function charmsShard([k, n]) {
  const g = loadChecked(), s = g.state, all = g.charmIds(), ids = ONLY.length ? ONLY : all;
  const result = { charms: ids.map(id => ({ id, with: 0, without: 0, diffs: [] })), unfinished: 0 };
  const wins = (table, charms, seed) => winTable(g, { table, charms, seed }, () => result.unfinished++);
  for (let deal = k; deal < COUNT; deal += n) {
    const rng = g.makeSeededRandom(SEED + 3e6 + deal);
    const sums = ids.map(() => ({ with: 0, without: 0, tables: 0 }));
    for (let table = 2; table <= g.TABLES.length; table++) {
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

function pairsShard([k, n]) {
  const g = loadChecked(), ids = Object.keys(g.PAIRS), tables = [3, 4, 5, 6];
  // rows[pair]: for every deal, the share of the tables won with neither charm, with both, and with the bonus too
  const result = { rows: ids.map(() => []), unfinished: 0 };
  for (let deal = k; deal < COUNT; deal += n) {
    const rng = g.makeSeededRandom(SEED + 3e6 + deal);
    ids.forEach((id, i) => {
      const { charms: pair, rules } = g.PAIRS[id], shares = [0, 0, 0];
      for (const table of tables) {
        const others = sample(g.charmIds().filter(charm => !pair.includes(charm)), table - 3, rng), seed = 10 * deal + table;
        const win = charms => winTable(g, { table, charms, seed }, () => result.unfinished++) / tables.length;
        shares[0] += win(others);
        g.PAIRS[id].rules = {};                    // (no bonus)
        shares[1] += win([...pair, ...others]);
        g.PAIRS[id].rules = rules;
        shares[2] += win([...pair, ...others]);
      }
      result.rows[i].push(shares);
    });
  }
  return { ...result, ids };
}

function lastShard([k, n]) {
  const g = loadChecked(), s = g.state;
  // One row per strategy. `wins`: 1 or 0 for every deal, for La Abuela
  const rows = LAST.map(id => ({ id, wins: [], rounds: 0, closes: 0, clean: 0 }));
  let unfinished = 0;
  for (let deal = k; deal < COUNT; deal += n) {
    const charms = sample(g.charmIds(), g.TABLES.length - 1, g.makeSeededRandom(SEED + 3e6 + deal));
    for (const row of rows) {
      seedAll(g, deal);
      s.run = { ...g.makeRun("bench", deal, LEVEL), table: g.TABLES.length, phase: "playing", charms: [...charms] };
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
  ...(LEVEL ? [`level ${LEVEL}`] : []), ...(START ? [`${START} to start with`] : []),
  ...[["you", YOU], ["rivals", RIVAL]].filter(([, r]) => Object.keys(r).length).map(([who, r]) => `${who}: ${JSON.stringify(r)}`)].join(", ");

function reportRuns(parts, seconds) {
  const runs = sum(parts.map(p => p.runs)), won = sum(parts.map(p => p.won)), share = won / runs;
  console.log(`${runs} runs, ${setup()}, ${sum(parts.map(p => p.unfinished))} unfinished, ${seconds.toFixed(0)}s`);
  const all = { played: 0, rounds: 0 };
  const usual = [];                              // the share of each table won, whoever sat there
  parts[0].tables.forEach((_, i) => {
    const total = field => sum(parts.map(p => p.tables[i][field]));
    const played = total("played"), rounds = total("rounds");
    all.played += played; all.rounds += rounds;
    usual.push(total("won") / played);
    console.log(`  table ${i + 1}  played ${String(played).padStart(5)}   won ${percent(total("won") / played).padStart(6)}   ` +
                `rounds ${(rounds / played).toFixed(1)}`);
  });
  // Each rival: a weighted average over the tables they sat at, compared with what is usual there
  const rivals = {};
  for (const [key, { played, won }] of parts.flatMap(p => Object.entries(p.rivals))) {
    const [table, who] = key.split(" "), share = usual[table - 1], r = rivals[who] ??= { played: 0, won: 0, expected: 0, variance: 0 };
    r.played += played; r.won += won; r.expected += played * share; r.variance += played * share * (1 - share);
  }
  const ease = r => (r.won - r.expected) / r.played;
  for (const [who, r] of Object.entries(rivals).sort((a, b) => ease(b[1]) - ease(a[1]))) {
    console.log(`  against ${who.padEnd(22)} played ${String(r.played).padStart(5)}   ${ease(r) < 0 ? "" : "+"}${(100 * ease(r)).toFixed(1)} points, ` +
                `se ${(100 * Math.sqrt(r.variance) / r.played).toFixed(1)}`);
  }
  console.log(`  rounds per table: ${(all.rounds / all.played).toFixed(1)}, rounds per run: ${(all.rounds / runs).toFixed(1)}`);
  console.log(`  runs won: ${won} of ${runs}, ${percent(share)}, se ${(100 * Math.sqrt(share * (1 - share) / runs)).toFixed(1)}`);
}

function reportRivals(parts, seconds) {
  const ids = Object.keys(parts[0].cells), tables = parts[0].cells[ids[0]].length;
  console.log(`${COUNT} deals per rival and table, ${setup()}, ${sum(parts.map(p => p.unfinished))} unfinished, ${seconds.toFixed(0)}s`);
  const mean = list => sum(list) / list.length;
  const se = list => { const m = mean(list); return Math.sqrt(sum(list.map(v => (v - m) ** 2)) / (list.length - 1) / list.length); };
  const cell = (id, t) => parts.flatMap(p => p.cells[id][t]);
  // For every deal at table t: the share of the rivals beaten on it. Comparing a rival with that takes the luck of the deal out.
  const usual = Array.from({ length: tables }, (_, t) => {
    const played = ids.map(id => cell(id, t)).filter(list => list.length);
    return played[0].map((_, deal) => mean(played.map(list => list[deal])));
  });
  const signed = x => `${x < 0 ? "" : "+"}${(100 * x).toFixed(1)}`;
  const row = (name, cols) => console.log(`  ${name.padEnd(14)}${cols.map(c => String(c).padStart(12)).join("")}`);
  // The differences from the usual at tables 1 to 5, all of them together, in deals (one number per deal)
  const rows = ids.map(id => {
    const diffs = usual.map((u, t) => cell(id, t).map((won, deal) => won - u[deal]));
    const perDeal = diffs[0].map((_, deal) => mean(diffs.slice(0, -1).map(d => d[deal])));
    return { id, diffs, average: mean(perDeal), se: se(perDeal) };
  }).sort((a, b) => b.average - a.average);

  console.log("\nTables won by the bot. Table 6: La Abuela, with the rule of this rival and of one other");
  row("", [...usual.map((_, t) => `table ${t + 1}`)]);
  for (const { id } of rows) row(id, usual.map((_, t) => cell(id, t).length ? percent(mean(cell(id, t))) : "-"));
  row("everybody", usual.map(u => percent(mean(u))));
  console.log("\nThe difference from everybody at the same table, in points, with its se (+: easier to beat)");
  row("", [...usual.map((_, t) => `table ${t + 1}`), "tables 1-5"]);
  for (const { id, diffs, average, se: error } of rows) {
    row(id, [...diffs.map(d => d.length ? `${signed(mean(d))} (${(100 * se(d)).toFixed(1)})` : "-"), `${signed(average)} (${(100 * error).toFixed(1)})`]);
  }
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

function reportPairs(parts, seconds) {
  console.log(`${COUNT} deals at each of tables 3 to 6, ${setup()}, ${sum(parts.map(p => p.unfinished))} unfinished, ${seconds.toFixed(0)}s`);
  parts[0].ids.forEach((id, i) => {
    const rows = parts.flatMap(p => p.rows[i]), mean = list => sum(list) / list.length;
    const [neither, both, bonus] = [0, 1, 2].map(k => mean(rows.map(row => row[k])));
    const diffs = rows.map(row => row[2] - row[1]), se = Math.sqrt(sum(diffs.map(d => (d - bonus + both) ** 2)) / (diffs.length - 1) / diffs.length);
    console.log(`  ${id.padEnd(12)} tables won: ${percent(neither)} with neither, ${percent(both)} with both, ${percent(bonus)} with the bonus   ` +
                `${bonus < both ? "" : "+"}${(100 * (bonus - both)).toFixed(1)} points, se ${(100 * se).toFixed(1)}`);
  });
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
else if (args.has("--rivals")) runSharded(JOBS, rivalsShard, reportRivals);
else if (args.has("--pairs")) runSharded(JOBS, pairsShard, reportPairs);
else if (args.has("--charms")) runSharded(JOBS, charmsShard, reportCharms);
else runSharded(JOBS, runsShard, reportRuns);
