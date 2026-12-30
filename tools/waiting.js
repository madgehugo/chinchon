"use strict";

/* =========================================================
   tools/waiting.js: with the charm The Pot, when is it right not to close?
   ---------------------------------------------------------
   Usage:  node tools/waiting.js prepare <rounds> [--jobs N] [--file F]
           node tools/waiting.js measure <tables> [--jobs N] [--file F] [--worlds N] [--random] [--raw R]
     <rounds>     per table and starting player, for the chance of winning from any totals (about 1200)
     --file F     where the first command leaves what the second one needs (default waiting.json, in the current folder)
     --worlds N   how often each position is played on (default 160)
     --random     at each position the bot waits or closes by the toss of a coin, so that every kind of
                  position turns up. Without it the bot waits when that is better (thinksAhead in runbot.js, with
                  3 points each time), so these are the positions of somebody who knows when to wait. Slower.
     --raw R      also write every position measured to the file R, one JSON object per line

   A bot plays tables 2 to 6 with The Pot and as many random other charms as you would have by then. In some of
   the positions where it could close (one in SAMPLED), the tool compares two things by the chance of winning
   the TABLE: closing now, and playing one more turn and then closing at the first chance.

   The bot must not profit from knowing what comes next. So each position is played on in many "worlds": the
   cards it has not seen are dealt anew every time, both the draw pile and the rival's hand, except for the cards
   everybody saw the rival take. Both choices are played in the same worlds, which takes out most of the chance.
   One thing the bot does know: a rival who has played for some turns and has not closed holds neither a
   random hand nor a finished one. So the hands dealt to the rival are weighted to be as good as real rivals' hands
   are at that turn (`prepare` measures that).

   Playing every table to its end would drown the difference in chance. Instead a round is played to its end,
   and then the chance of winning the table from those totals is looked up. `prepare` works it out:
   it plays many rounds, and the chance at any totals follows from the chances one round later (solveTotals).
   What happens in a round does not depend on the totals, but for one thing: nobody closes with a score that would
   put them out. So the rounds are played from totals of every kind, by how much room each player has left (ROOMS).

   The points are worked out for every version of the charm at once (VARIANTS), because the cards fall the same way.
   ========================================================= */
const fs = require("fs");
const { loadGame, playTurns, parseArgs, runSharded } = require("./harness");
const { hooks, playTable, seedAll, sample, LIMIT, LOWEST, GRADES, yourTurn, momentKey, rivalGrade, dealUnseen, chanceFrom, bothChoices, thinksAhead } = require("./runbot");

const args = parseArgs(process.argv.slice(2), ["--random"]);
const [MODE, TABLES] = [args.positional[0], Number(args.positional[1] ?? 400)];
const JOBS = Number(args.option("--jobs") ?? 1), FILE = args.option("--file") ?? "waiting.json";
const WORLDS = Number(args.option("--worlds") ?? 160), RAW = args.option("--raw");
const BOT = "finish", SEED = 86420, SAMPLED = 3;
// Versions of the charm: [points each time, at most]. "lost": if the rival closes the pot is lost, and not added to your points.
const VARIANTS = [[3, 12], [3, 15], [4, 12], [4, 15], [5, 12], [5, 15], [8, 24], [10, 30], [5, 15, "lost"], [8, 24, "lost"]];
const STEP = 3;                                   // while playing, the pot grows by this without a limit, so it says how often you waited

// Sit down at one of tables 2 to 6 with The Pot. Returns the stream for further choices.
function sitDown(g, i) {
  const rng = seedAll(g, SEED + i), table = 2 + i % 5;
  const charms = ["pot", ...sample(g.charmIds().filter(id => id !== "pot"), table - 2, rng)];
  g.state.run = { ...g.makeRun("bench", SEED + i, 0), table, phase: "playing", charms };
  g.dealTable();
  return rng;
}
function loadWithPot() {
  const g = loadGame();
  g.CHARMS.pot.potStep = STEP; g.CHARMS.pot.potMax = 9999;
  return g;
}

/* ---------------------------------------------------------
   prepare
   --------------------------------------------------------- */
// How much room a player has below the limit: 0 or 1 points, 2 or 3, ... The last kind is by far the most common.
const ROOMS = [[0, 1], [2, 3], [4, 6], [7, 9], [10, 70]], PLENTY = ROOMS.length - 1;
const roomOf = room => { const kind = ROOMS.findIndex(([, most]) => room <= most); return kind < 0 ? PLENTY : kind; };
// The rounds to play: many for each table when both players have plenty of room, and fewer for every other combination, which
// tables with rivals of about the same strength share. `key` is where their results are counted.
const LEAGUES = [[2, 3], [4, 5], [6]];
const leagueOf = table => LEAGUES.findIndex(tables => tables.includes(table));
const roundsKey = (table, starter, a, b) => a === PLENTY && b === PLENTY ? `${table} ${starter}` : `league${leagueOf(table)} ${starter} ${a} ${b}`;
function roundsToPlay() {
  const list = [];
  const add = (n, tables, starter, a, b) => { for (let i = 0; i < n; i++) list.push({ table: tables[i % tables.length], starter, a, b }); };
  for (const starter of [0, 1]) {
    for (const table of LEAGUES.flat()) add(TABLES, [table], starter, PLENTY, PLENTY);
    for (const tables of LEAGUES) ROOMS.forEach((_, a) => ROOMS.forEach((_, b) => { if (a !== PLENTY || b !== PLENTY) add(Math.ceil(TABLES / 10), tables, starter, a, b); }));
  }
  return list;
}

function prepareShard([k, n]) {
  const g = loadWithPot(), s = g.state;
  const rounds = {}, real = {}, random = {};      // rounds[key]: { "you them closer": how often }
  const count = (list, key, by) => { (list[key] ??= {})[by] = (list[key][by] ?? 0) + 1; };
  roundsToPlay().forEach(({ table, starter, a, b }, i) => {
    if (i % n !== k) return;
    const rng = sitDown(g, 5 * i + table - 2);    // (which makes it that table)
    const room = kind => ROOMS[kind][0] + Math.floor(rng() * (ROOMS[kind][1] - ROOMS[kind][0] + 1));
    s.startPlayer = starter;
    g.startRound();
    s.totals = [LIMIT - room(a), LIMIT - room(b)];
    g.clearQueue();
    playTurns(g, [BOT, s.cpuLevels[1]], hooks(g));
    const { chinchon, closer, points } = s.roundResult;
    count(rounds, roundsKey(table, starter, a, b), chinchon ? (closer === 0 ? "win" : "lose") : [...points, closer ?? -1].join(" "));
  });
  // The hands of rivals at the moments when you could close, next to random ones
  for (let i = k; i < 2 * TABLES; i += n) {
    const rng = sitDown(g, i + 5e6);
    playTable(g, { waits: () => {
      const key = momentKey(g), hand = s.hands[1], pile = s.drawPile;
      count(real, key, rivalGrade(g, hand));
      for (let j = 0; j < 4; j++) { dealUnseen(g, rng, null); count(random, key, rivalGrade(g, s.hands[1])); s.hands[1] = hand; s.drawPile = pile; }
      return rng() < 0.5;
    } });
  }
  return { rounds, real, random };
}

// Add up the counts of all the processes
function merge(parts) {
  const all = {};
  for (const part of parts) for (const [key, counts] of Object.entries(part)) {
    all[key] ??= {};
    for (const [by, n] of Object.entries(counts)) all[key][by] = (all[key][by] ?? 0) + n;
  }
  return all;
}

// The chance of winning a table: chance[starter][you][them], both totals counted from LOWEST. Each depends on those
// one round later, with the other player starting, so this goes over all of them until nothing changes.
function solveTotals(rounds, table) {
  const size = LIMIT - LOWEST + 1, chance = [0, 1].map(() => new Float64Array(size * size).fill(0.5));
  // What may happen in a round, by who starts and how much room both have
  const outcomes = [0, 1].map(starter => ROOMS.map((_, a) => ROOMS.map((_, b) => {
    const counts = Object.entries(rounds[roundsKey(table, starter, a, b)]), total = counts.reduce((sum, [, n]) => sum + n, 0);
    return counts.map(([key, n]) => ({ p: n / total, sure: key === "win" ? 1 : key === "lose" ? 0 : null, result: key.split(" ").map(Number) }));
  })));
  const most = size - 1, kinds = Array.from({ length: size }, (_, at) => roomOf(most - at));
  for (let sweep = 0, change = 1; sweep < 100 && change > 1e-5; sweep++) {
    change = 0;
    for (const starter of [0, 1]) for (let you = most; you >= 0; you--) for (let them = most; them >= 0; them--) {
      let sum = 0;
      for (const { p, sure, result: [yours, theirs, closer] } of outcomes[starter][kinds[you]][kinds[them]]) {
        if (sure !== null) { sum += p * sure; continue; }
        // (nobody goes out by closing: a round played with a little more room than these totals leave may say so)
        const a = closer === 0 ? Math.min(most, you + yours) : you + yours, b = closer === 1 ? Math.min(most, them + theirs) : them + theirs;
        sum += p * (a > most ? 0 : b > most ? 1 : chance[1 - starter][Math.max(0, a) * size + Math.max(0, b)]);
      }
      const at = you * size + them;
      change = Math.max(change, Math.abs(sum - chance[starter][at]));
      chance[starter][at] = sum;
    }
  }
  return chance.map(list => [...list].map(x => Number(x.toFixed(5))));
}

function reportPrepare(parts, seconds) {
  const [rounds, real, random] = ["rounds", "real", "random"].map(field => merge(parts.map(p => p[field])));
  const weights = Object.fromEntries(Object.keys(real).map(key => {
    const share = counts => { const all = Object.values(counts).reduce((a, b) => a + b, 0); return GRADES.concat(0).map((_, i) => (counts[i] ?? 0) / all); };
    const wanted = share(real[key]), chance = share(random[key]);
    return [key, wanted.map((x, i) => chance[i] ? Number((x / chance[i]).toFixed(4)) : 0)];
  }));
  const chance = Object.fromEntries([2, 3, 4, 5, 6].map(table => [table, solveTotals(rounds, table)]));
  fs.writeFileSync(FILE, JSON.stringify({ weights, chance }));
  console.log(`${roundsToPlay().length} rounds and ${2 * TABLES} tables in ${seconds.toFixed(0)}s, then solved. Weights of the rival's hands by loose points (up to ${GRADES.join(", ")}, more):`);
  for (const key of Object.keys(weights).sort()) console.log(`  ${key.padEnd(8)} ${weights[key].map(w => w.toFixed(2).padStart(6)).join("")}`);
  const at = (table, starter, you, them) => chance[table][starter][(you - LOWEST) * (LIMIT - LOWEST + 1) + them - LOWEST];
  const shown = [[0, 0], [30, 30], [45, 20], [20, 45], [48, 48], [-20, 20]];
  const row = (name, share) => console.log(`  ${name}: you win ${shown.map(([a, b]) => `${(100 * share(a, b)).toFixed(0)}% from ${a}-${b}`).join(", ")}`);
  for (const table of [2, 3, 4, 5, 6]) row(`table ${table}`, (a, b) => (at(table, 0, a, b) + at(table, 1, a, b)) / 2);
  row("all    ", (a, b) => [2, 3, 4, 5, 6].reduce((sum, table) => sum + (at(table, 0, a, b) + at(table, 1, a, b)) / 10, 0));
}

/* ---------------------------------------------------------
   measure
   --------------------------------------------------------- */
function measureShard([k, n]) {
  const g = loadWithPot(), s = g.state, tables = JSON.parse(fs.readFileSync(FILE, "utf8"));
  const positions = [];

  // Play the position on the table in many worlds, then put it back
  const measure = seed => {
    const { table } = s.run, before = [...s.totals], starter = s.startPlayer;
    // The chance of winning the table after the round that has just ended, for each variant
    const worth = () => {
      const { closer, chinchon, points } = s.roundResult, { unmatched } = s.roundDetail[0], waited = s.pots[0] / STEP;
      return VARIANTS.map(([step, most, lost]) => {
        if (chinchon) return closer === 0 ? 1 : 0;
        const pot = lost && closer !== 0 ? 0 : Math.min(most, step * waited);
        const scored = g.scoreSteps(unmatched, g.rulesFor(0), { closed: closer === 0, closerRules: closer === 1 ? g.rulesFor(1) : null, stakes: s.stakes, pot }).at(-1).total;
        return chanceFrom(g, tables.chance, table, 1 - starter, before[0] + scored, before[1] + points[1]);
      });
    };
    const index = g.STRATEGIES[BOT].chooseClose(0), info = g.closeOptions(0).find(o => o.index === index).info;
    const facts = { table, turn: yourTurn(g), waited: s.pots[0] / STEP, loose: info.points, you: before[0], them: before[1], charms: s.run.charms, asleep: s.skipNext, chinchon: info.chinchon };
    const zero = () => VARIANTS.map(() => 0), sums = { now: zero(), diff: zero(), squares: zero() };
    const choices = bothChoices(g, tables, BOT, worth), rng = g.makeSeededRandom(seed);
    for (let w = 0; w < WORLDS; w++) {
      const world = choices.deal(rng), now = choices.now(world), wait = choices.wait(world, seed + 7 * w + 1);
      VARIANTS.forEach((_, v) => { const d = wait[v] - now[v]; sums.now[v] += now[v]; sums.diff[v] += d; sums.squares[v] += d * d; });
    }
    // The same with the hand the rival really has: over many positions the two should agree (they need not in any one)
    const real = choices.now(null)[0], realDiff = choices.wait(null, seed + 7 * WORLDS)[0] - real;
    choices.back();
    const diff = sums.diff.map(x => x / WORLDS), se = sums.squares.map((q, v) => Math.sqrt(Math.max(0, q / WORLDS - diff[v] ** 2) / (WORLDS - 1)));
    positions.push({ ...facts, now: sums.now.map(x => x / WORLDS), diff, se, real, realDiff });
  };

  const knows = thinksAhead(g, tables, BOT);
  for (let i = k; i < TABLES; i += n) {
    const rng = sitDown(g, 1e7 + i);
    let met = 0;
    playTable(g, { waits: () => {
      if (rng() < 1 / SAMPLED) measure(SEED + 1e8 + 1e5 * i + 5e3 * met++);
      return args.has("--random") ? rng() < 0.5 : knows();
    } });
  }
  return positions;
}

const nameOf = ([step, most, lost]) => `${step} to ${most}${lost ? " L" : ""}`;       // (L: lost when the rival closes)
const sum = list => list.reduce((a, b) => a + b, 0), mean = list => sum(list) / list.length;
const percent = x => `${(100 * x).toFixed(1)}%`;
// The share of a normal distribution below z (an approximation that is right to 7 digits)
function below(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}
// In how many of these positions waiting is right. Chance in the measurement pulls a plain count towards half, so each position's
// difference is first pulled towards the average of its group, the more so the less certain it is.
function rightShare(rows, v) {
  const diffs = rows.map(r => r.diff[v]), centre = mean(diffs), noise = mean(rows.map(r => r.se[v] ** 2));
  const spread = Math.max(1e-7, mean(diffs.map(d => (d - centre) ** 2)) - noise);        // how much the true differences vary
  return mean(rows.map(r => {
    const error = Math.max(1e-7, r.se[v] ** 2), pull = spread / (spread + error);
    return below((centre + pull * (r.diff[v] - centre)) / Math.sqrt(pull * error));
  }));
}

function reportMeasure(parts, seconds) {
  const all = parts.flat();
  if (RAW) fs.writeFileSync(RAW, all.map(p => JSON.stringify(p)).join("\n"));
  console.log(`${all.length} positions from ${TABLES} tables, ${WORLDS} worlds each, ${args.has("--random") ? "waiting at random" : "waiting when it is better"}, ${seconds.toFixed(0)}s`);
  console.log(`  chance of winning when closing now: ${percent(mean(all.map(p => p.now[0])))} with the hands dealt to the rival, ${percent(mean(all.map(p => p.real)))} with their real ones;\n` +
              `  waiting is worth ${(100 * mean(all.map(p => p.diff[0]))).toFixed(2)} and ${(100 * mean(all.map(p => p.realDiff))).toFixed(2)} points on average`);
  const groups = [["all", () => true], ...[1, 2, 3, 4, 5].map(t => [`turn ${t}`, p => p.turn === t]), ["turn 6 on", p => p.turn >= 6],
                  ...[0, 1, 2, 3].map(w => [`waited ${w}x`, p => p.waited === w]), ["waited 4x on", p => p.waited >= 4]];
  console.log("\nWaiting is right in this share of the positions (first pulled towards the average for the chance in the measurement), by version of the charm:");
  console.log(`  ${"".padEnd(14)}${"positions".padStart(10)}${VARIANTS.map(v => nameOf(v).padStart(11)).join("")}`);
  for (const [name, test] of groups) {
    const rows = all.filter(test);
    if (rows.length < 10) continue;
    console.log(`  ${name.padEnd(14)}${String(rows.length).padStart(10)}${VARIANTS.map((_, v) => percent(rightShare(rows, v)).padStart(11)).join("")}   se about ${(100 * Math.sqrt(0.16 / rows.length)).toFixed(1)}`);
  }
  console.log("\nThe same, version by version");
  VARIANTS.forEach((variant, v) => {
    const diffs = all.map(p => p.diff[v]), close = all.filter(p => Math.abs(p.diff[v]) < 2 * p.se[v]).length;
    console.log(`  ${nameOf(variant).padEnd(12)} plain count ${percent(diffs.filter(d => d > 0).length / all.length)}, too close to call ${percent(close / all.length)}, ` +
                `waiting is worth ${(100 * mean(diffs)).toFixed(2)} points on average, ${(100 * mean(diffs.map(d => Math.max(0, d)))).toFixed(2)} if you choose well`);
  });
}

if (MODE === "prepare") runSharded(JOBS, prepareShard, reportPrepare);
else if (MODE === "measure") runSharded(JOBS, measureShard, reportMeasure);
else { console.error("Usage: node tools/waiting.js prepare|measure <tables> [options]"); process.exit(1); }
