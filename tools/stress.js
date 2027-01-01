"use strict";

/* =========================================================
   tools/stress.js: play many random games and look for bugs
   ---------------------------------------------------------
   Usage:  node tools/stress.js [games per deck size] [--seed N]     (default 40)
   Everything that is left to chance follows from one seed. It is a new one every time, and it is printed: to play
   exactly the same games again, for instance after a failure, give the same number of games and that seed.
   The human seats make random moves through runAction (draws, rearranges,
   discards, closes, re-enters, and now and then a move that is not allowed,
   which must change nothing); the CPUs play normally. Every other game has
   several human seats, as in an online game, and their players sometimes go
   away (the CPU plays for them) and come back. After every move it checks
   that no card was lost or duplicated, and it checks that rounds end, hand
   sizes are right and nobody active is over the score limit. Games cycle through
   the reshuffle, re-entry, round-limit and lay-off settings, and it checks those rules too
   (in manual lay-off mode the human lays off random cards, takes some back, then is Done).
   Every fifth game is played by other rules (OTHER_RULES) than the usual DEFAULT_RULES, and in
   another fifth every player has rules of their own: some of the charms of a run (run.js).
   Then it plays whole runs (run.js), saving and restoring them also at the choice of a charm. They have different
   charms unlocked, and half of them are played with grudges.
   In the games with one human it undoes moves at random moments, normally or as in Practice
   mode, and checks that the game is back exactly where it was.
   In some games against the CPUs, once the human is out, the CPUs skip to the end (playAhead).
   Now and then it saves the game and restores it (as the browser does when the
   app is closed and opened again) and keeps playing from the restored copy.
   Exits with a non-zero code if anything failed.
   ========================================================= */
const { loadGame, parseArgs } = require("./harness");

const args = parseArgs(process.argv.slice(2));
const GAMES = Number(args.positional[0] ?? 40);
const SEED = Number(args.option("--seed") ?? Math.floor(Math.random() * 2 ** 31));      // (the only use of Math.random here)
if (!Number.isInteger(GAMES) || !Number.isInteger(SEED)) { console.error("Usage: node tools/stress.js [games per deck size] [--seed N]"); process.exit(1); }
const g = loadGame();
// Three sources of chance, each with its own numbers: what this test does, the shuffles, and what the CPUs do by chance
const chance = g.makeSeededRandom(SEED);
g.setRandom(g.makeSeededRandom(SEED + 1));
g.setDecisionRandom(g.makeSeededRandom(SEED + 2));
console.log(`seed ${SEED}`);
const state = g.state;
let totalErrors = 0;

// Rules as different from DEFAULT_RULES (rules.js) as a house might play them
const OTHER_RULES = { scoreLimit: 60, maxUnmatchedToClose: 5, closeBonus: -25, chinchonEndsGame: false };

for (const size of [40, 48]) {
  g.setDeckSize(size);
  console.log("--- deck", size);
  const stats = { games: 0, charmGames: 0, charmMoves: {}, penalties: 0, pots: 0, potsScored: 0, grudgesSpent: 0, challenges: {}, rounds: 0, chinchon: 0, humanOut: 0, endlessRound: 0, stuck: 0, errors: 0, stalemates: 0, tieBreaks: 0, layoffs: 0, winners: [0, 0, 0, 0], maxRoundTurns: 0, restores: 0, thefts: 0, guarded: 0, multiHuman: 0, aways: 0, refused: 0, undos: 0, practiceUndos: 0, skips: 0, runs: 0, runsWon: 0, charmsChosen: 0 };
  let playing = "";                                   // which game this is, for the messages
  const fail = (m, ...a) => { stats.errors++; if (stats.errors < 10) console.error(`FAIL (deck ${size}, ${playing})`, m, ...a); };
  const audit = (label) => {
    const all = [...state.drawPile, ...state.discardPile, ...state.hands.flat()];
    const keys = new Set(all.map(c => c.suit + c.value));
    if (all.length !== size || keys.size !== size) fail("card audit", label, all.length, keys.size);
    checkGuards(label);
  };
  const settle = () => { if (!g.drain(20000)) { stats.endlessRound++; return false; } return true; };
  // Save and restore through JSON, like a reload in the browser, then carry on from the copy.
  // The copy must save to exactly the same thing, and broken saves must be refused.
  const roundTrip = (label) => {
    const before = JSON.stringify(g.snapshotGame());
    g.clearQueue();                                   // a closed app keeps no timers
    if (!g.isSoundSave(JSON.parse(before))) fail("isSoundSave refused a good save", label);      // (for ui_move.js)
    if (!g.restoreGame(JSON.parse(before))) { fail("restore refused a good save", label); return; }
    if (JSON.stringify(g.snapshotGame()) !== before) fail("restore changed the game", label);
    // Cards are compared as objects, so a known card must be the very object in that hand
    if (state.known.some((cards, p) => cards.some(c => !state.hands[p].includes(c)))) fail("known card not re-linked", label);
    // (the drawn card is in a hand, or on the discard pile when it was discarded to close)
    if (state.lastDrawn && ![...state.hands.flat(), ...state.discardPile].includes(state.lastDrawn)) fail("drawn card not re-linked", label);
    const bad = JSON.parse(before);
    (bad.drawPile.length ? bad.drawPile : bad.discardPile).pop();   // one card missing
    if (g.restoreGame(bad) || g.restoreGame({ ...JSON.parse(before), version: -1 })) fail("restore accepted a broken save", label);
    stats.restores++;
    g.resumeTurn();
  };

  // After a round: every meld with cards laid off on it is still a meld, each player's points are
  // what they still hold, nothing was laid off when the rule says it may not be, and every card of a
  // hand appears exactly once on the results screen.
  const checkLayoffs = () => {
    const rr = state.roundResult;
    state.roundDetail.forEach((d, p) => {
      if (!d) return;
      const rules = g.rulesFor(p);                      // the owner's, for the melds and for the leftovers
      const shown = [...d.melds.flatMap(m => m.cards), ...d.unmatched, ...d.laidOff].map(c => c.suit + c.value).sort();
      if (shown.join() !== state.hands[p].map(c => c.suit + c.value).sort().join()) fail("results lose or repeat a card", p);
      for (const m of d.melds) if (!g.isMeld([...m.cards, ...m.laid.map(l => l.card)], rules)) fail("laid-off meld is not a meld", p);
      if (d.laidOff.length) {
        stats.layoffs++;
        if (state.layoffMode === "none" || p === rr.closer || g.closedPerfectly()) fail("laid off when not allowed", p);
      }
      // (and what the closer's rules make them pay: nothing after a Chinchón or when nobody closed)
      const paying = rr.closer !== null && !rr.chinchon && p !== rr.closer;
      const penalty = paying ? g.rulesFor(rr.closer).closePenalty : 0;
      // The steps on the results screen: each goes on from the last, and they end at the points scored
      if (Boolean(d.steps) !== (state.seatRules !== null && !rr.chinchon)) fail("steps where there should be none, or none", p);
      if (d.steps) {
        let total = 0;
        for (const step of d.steps) { total += step.change; if (step.total !== total) fail("a step that does not add up", p, d.steps); }
        if (total !== rr.points[p] || total !== d.points) fail("the steps do not end at the points", p, d.steps, rr.points[p]);
        const paid = d.steps.find(step => step.rule === "closePenalty")?.change ?? 0;
        if (paid !== penalty) fail("wrong penalty", p, paid, penalty);
        if (d.steps[0].rule !== "cards" || d.steps.slice(1).some(step => step.change === 0 && step.rule !== "ordagos")) fail("a step that does nothing", p, d.steps);
      }
      if (penalty) stats.penalties++;
      // (then what their own rules spare them, and what the round counts)
      const pot = paying ? state.pots[p] : 0;
      if (state.pots[p] > rules.potMax || state.pots[p] % (rules.potStep || 1)) fail("a pot that cannot be", p, state.pots[p]);
      if (d.steps && (d.steps.find(step => step.rule === "potStep")?.change ?? 0) !== (p === rr.closer ? 0 - state.pots[p] : pot)) fail("wrong pot", p, d.steps, state.pots);
      if (state.pots[p] && rr.closer !== null && !rr.chinchon) stats.potsScored++;
      const left = d.unmatched.reduce((s, c) => s + g.cardPoints(c, rules), 0) + penalty + pot;
      const spared = paying ? Math.max(0, left - rules.shield) : left;
      const due = spared * (rr.chinchon ? 1 : state.stakes), most = rr.chinchon ? null : rules.maxRoundPoints;
      if (p !== rr.closer && rr.points[p] !== (most === null ? due : Math.min(due, most))) fail("lay-off points", p);
      if (!rules.takesLayoffs && d.melds.some(m => m.laid.length)) fail("laid off onto melds that take none", p);
    });
  };

  // The close was allowed by this game's rules, and scored by them
  const checkClose = () => {
    const { closer, chinchon, points } = state.roundResult;
    if (closer === null) return;
    const rules = g.rulesFor(closer);
    if (chinchon) {
      if (rules.chinchonEndsGame && !state.gameOver) fail("the game went on after a Chinchón", closer);
      return;
    }
    const left = state.roundDetail[closer].unmatched.reduce((s, c) => s + g.cardPoints(c, rules), 0);
    if (left > rules.maxUnmatchedToClose) fail("closed with too many points", closer, left);
    const score = (g.closedPerfectly() ? rules.closeBonus : left === rules.freeClosePoints ? rules.freeCloseScore : left) - state.pots[closer] - rules.closeDiscount;
    if (points[closer] !== Math.min(score * state.stakes, rules.maxRoundPoints ?? Infinity)) fail("closer's score", closer, points[closer]);
  };

  const pick = list => list[Math.floor(chance() * list.length)];
  const human = p => state.seats[p] === "human";
  // Nobody ever takes a card that somebody else guards. (A CPU's choice is checked here, a person's where it is made.)
  const isFree = p => p === state.currentPlayer && g.mayTakeTop(p);
  for (const [name, strategy] of Object.entries(g.STRATEGIES)) {
    if (size === 48) break;                                      // (once is enough: both decks use the same strategies)
    g.STRATEGIES[name] = { ...strategy, chooseSource(p) {
      const source = strategy.chooseSource(p);
      if (source === "discard" && !isFree(p)) throw new Error(`${name} takes a card that is guarded`);
      return source;
    } };
  }
  // The guarded cards lie on the discard pile, and nobody guards more than their rules allow
  const checkGuards = (label) => {
    state.guarded.forEach((keys, p) => {
      if (keys.length > g.rulesFor(p).guardedDiscards) fail("too many guarded cards", label, p, keys);
      if (keys.some(key => key && !state.discardPile.some(card => g.cardKey(card) === key))) fail("a guarded card is not on the pile", label, p, keys);
      if (keys.length) stats.guarded++;
    });
  };
  // Player p draws from either pile, at random. A guarded card stays where it is.
  const drawAny = (p, draw) => {
    const source = chance() < 0.5 ? "deck" : "discard", refused = source === "discard" && !isFree(p), was = refused && JSON.stringify(g.snapshotGame());
    draw(source);
    if (refused && JSON.stringify(g.snapshotGame()) !== was) fail("took a guarded card", p, state.guarded);
    if (refused) draw("deck");
  };
  // Try one of the moves that charms allow (CHARM_MOVES in run.js), at random. If your rules do not allow
  // it now, nothing may change; if they do, no card is lost, and it cannot be undone.
  const tryCharm = (p) => {
    const name = pick(Object.keys(g.CHARM_MOVES)), allowed = g.mayPlayCharm(p, name);
    const before = JSON.stringify(g.snapshotGame()), size = state.hands[p].length;
    const theirs = state.discardPile.filter(card => g.guardOf(card, p) !== null);
    const args = { swap: () => [g.cardKey(pick(state.hands[p]))], steal: () => [g.cardKey(pick(state.hands[p]))],
                   // (half the time a guarded card, if there is one: that must be refused)
                   dig: () => [state.discardPile.length ? g.cardKey(pick(theirs.length && chance() < 0.5 ? theirs : state.discardPile)) : "o1"] }[name];
    g.runAction(p, name, args ? args() : []);
    if (JSON.stringify(g.snapshotGame()) === before) {
      if (allowed && name !== "dig") fail("a charm did nothing", name);       // (a discard out of reach is refused)
      return;
    }
    if (!allowed) fail("a charm that is not allowed changed the game", name, p);
    if (state.charmsUsed[p][name] > g.rulesFor(p)[g.CHARM_MOVES[name].rule]) fail("a charm used too often", name, p);
    if (theirs.some(card => state.hands[p].includes(card))) fail("a charm took a guarded card", name, p);
    if (state.hands[p].length !== size + (name === "dig" ? 1 : 0)) fail("a charm changed the size of the hand", name);
    if (state.hands.some((hand, q) => q !== p && hand.length > 7)) fail("a charm left somebody with too many cards", name);
    if (state.known.some((cards, q) => cards.some(c => !state.hands[q].includes(c)))) fail("a known card is not in that hand", name);
    if (n1 && g.undoStep(true)) fail("a charm can be undone", name);
    audit(name);
    stats.charmMoves[name] = (stats.charmMoves[name] ?? 0) + 1;
  };
  // Player p discards a card: any, but mostly a sensible one if they have a pot, because otherwise they could hardly ever close. Their pot grows if they could have closed, and nobody else's does.
  const discardAny = (p, discard) => {
    const { potStep, potMax } = g.rulesFor(p), grows = g.closeOptions(p).length > 0 && potStep > 0, was = [...state.pots], deal = state.deals;
    const drew = state.turns;
    const sensible = potStep > 0 && chance() < 0.8;
    discard(g.cardKey(sensible ? state.hands[p][g.STRATEGIES.smart.chooseDiscard(p)] : pick(state.hands[p])));
    if (state.deals !== deal || state.turns === drew) return;
    if (grows) stats.pots++;
    const due = was.map((n, q) => q === p && grows ? Math.min(potMax, n + potStep) : n);
    if (state.pots.join() !== due.join()) fail("a pot grew that should not have, or did not", p, was, state.pots);
  };
  // A move that is not allowed must change nothing: try one for a player whose turn it is not
  const tryRefused = (label) => {
    const others = state.seats.map((x, p) => p).filter(p => p !== state.currentPlayer && human(p));
    if (!others.length || state.phase === "roundOver") return;
    const before = JSON.stringify(g.snapshotGame());
    const p = pick(others);
    g.runAction(p, "draw", ["deck"]);
    g.runAction(p, "discard", [g.cardKey(state.hands[state.currentPlayer][0])]);   // a card p does not even hold
    g.runAction(state.currentPlayer, "bogus", []);
    g.runAction(state.currentPlayer, "discard", [42]);
    if (JSON.stringify(g.snapshotGame()) !== before) fail("a move that is not allowed changed the game", label);
    stats.refused++;
  };
  // Away players come back now and then (the CPU played for them meanwhile)
  const maybeBack = () => state.seats.forEach((x, p) => { if (x === "away" && chance() < 0.3) g.seatBack(p); });

  // The game as text, to compare two moments. Without `uncounted` (Undo sets it) and with your hand
  // sorted (Undo leaves the order of your cards alone); everything else must match.
  const picture = () => {
    const { uncounted, ...rest } = g.snapshotGame();      // (...rest: every field but uncounted)
    rest.hands[0].sort((a, b) => g.cardKey(a) < g.cardKey(b) ? -1 : 1);
    return JSON.stringify(rest);
  };
  // In games with one human, your moves go through playHere, as in the browser. `before` has a
  // picture of the game before each of them, by the moment it was made.
  let before = new Map();
  const play = (p, name, args) => {
    if (n1) before.set(g.thisMoment(), picture());
    return n1 ? g.playHere(name, args) : g.runAction(p, name, args);
  };
  let n1 = false;                                         // is this a game with one human?
  // Undo now, if there is anything to undo: the game must be as it was, with no CPU about to move.
  // Returns true if it did.
  const tryUndo = (label) => {
    const practice = chance() < 0.5;
    const step = n1 ? g.undoStep(practice) : null;
    if (!step) return false;
    const counted = !state.uncounted;
    if (!g.goBack(step)) { fail("undo refused by restoreGame", label); return false; }
    if (picture() !== before.get(g.thisMoment())) fail("undo did not bring the game back as it was", label);
    if (g.queued() !== 0) fail("a CPU is still about to move after an undo", label);
    if (!human(state.currentPlayer)) fail("undo went to a CPU's turn", label);
    if (state.uncounted !== (!counted || step.uncounts)) fail("undo and `uncounted` do not agree", label);
    if (step.uncounts && !practice) fail("a normal game went back too far", label);
    if (g.undoStep(false)) fail("a second normal undo in a row", label);
    g.resumeTurn();
    audit("undo");
    if (step.uncounts) stats.practiceUndos++; else stats.undos++;
    return true;
  };

  // Whole runs (run.js), one for every four games. You play at random, so most tables get a head
  // start that makes you win them: otherwise hardly any run would reach the second rival.
  const playRuns = (count) => {
    n1 = true;
    // Moves and choices that are not for this moment must change nothing
    const refuses = (label, attempt) => {
      const was = JSON.stringify(g.snapshotGame());
      attempt();
      if (JSON.stringify(g.snapshotGame()) !== was) fail("a run let something through", label);
    };
    for (let n = 0; n < count; n++) {
      before = new Map();
      // (every level in turn, and a random part of the challenges done before)
      const pool = g.unlockedCharms(Object.keys(g.CHALLENGES).filter(() => chance() < 0.5));
      playing = `run ${n + 1}`;
      g.newRun(Math.floor(chance() * 2 ** 32), n % (g.LEVELS.length + 1), { pool, grudge: n % 2 === 0 });
      stats.runs++;
      // The one who guards discards and the one who steals are in every run: otherwise these would hardly turn up. (La Abuela learns from them.)
      // Whoever sits at that table goes, or changes places with them if they are in this run already: nobody can be in it twice.
      const [guard, thief] = ["chihuahua", "mapache"], { rivals } = state.run;
      for (const [id, seat] of [[guard, n % 5], [thief, (n + 2) % 5]]) {
        if (rivals.includes(id)) rivals[rivals.indexOf(id)] = rivals[seat];
        rivals[seat] = id;
      }
      state.run.strong = state.run.strong.filter(id => state.run.rivals.includes(id)); state.run.mastered = [];
      state.run.learned = [guard, thief];
      if (state.run.second) state.run.second = state.run.rivals.slice(0, -1).map(id => id === thief ? guard : thief);
      g.dealTable();
      let stolen = null;                                   // the theft at this table, as text
      let grudges = 0, counted = null, feats = [];         // what you should hold, up to which deal, and the challenges done so far
      for (let steps = 0; !g.runIsOver(state.run) && steps < 5000; steps++) {
        const run = state.run;
        // A theft happens once per table, in its round or the first one after it, on the second turn that the rival plays
        if (run.theft && !stolen) {
          stats.thefts++;
          if (run.theft.round < g.theftPlan(run).round || run.theft.turn < 2 || !g.rulesFor(1).theftsPerTable) fail("a theft at the wrong moment", run.theft);
          if (state.currentPlayer === 0 && state.phase === "draw" && !state.hands[0].some(card => g.cardKey(card) === g.cardKey(run.theft.left))) fail("the card he left is not yours", run.theft);
        }
        if (stolen && JSON.stringify(run.theft) !== stolen && run.phase === "playing") fail("a second theft, or a forgotten one", stolen, run.theft);
        stolen = run.theft && JSON.stringify(run.theft);
        const late = g.rulesFor(1).theftsPerTable && !run.theft && state.round >= g.theftPlan(run).round;
        if (late && state.phase === "draw" && state.currentPlayer === 0 && g.rivalTurns() >= 2) fail("a theft that did not happen", state.round, state.turns);
        if (state.phase === "roundOver" && counted !== state.deals) {
          counted = state.deals;
          if ((state.roundPoints[0] ?? 0) >= g.BIG_ROUND) grudges = Math.min(2, grudges + 1);
          if (run.grudges !== (n % 2 === 0 ? grudges : null)) fail("wrong number of grudges", run.grudges, grudges);
          if (feats.some((id, i) => run.feats.done[i] !== id) || new Set(run.feats.done).size !== run.feats.done.length) fail("a challenge was forgotten or done twice", feats, run.feats.done);
          feats = [...run.feats.done];
        }
        if (run.phase === "rival") {
          audit("a new table");
          if (run.charms.length !== run.table - 1) fail("charms and tables do not agree", run);
          refuses("before sitting down", () => { g.spendGrudge(); g.playHere("draw", ["deck"]); g.chooseCharm("openDoor"); });
          if (chance() < 0.3) roundTrip("the rival");
          g.startTable();
          // (one point more and the rival is out; but a thief needs a few rounds)
          if (chance() < 0.9) state.totals = [-2000, g.rulesFor(1).theftsPerTable ? -40 : g.rulesFor(1).scoreLimit];
        } else if (run.phase === "charm") {
          const { offer, charms } = run;
          if (state.winner !== 0) fail("a charm for a table you lost");
          const size = g.strictness(run.level).charmsOffered;
          if (offer.length !== size || new Set([...offer, ...charms]).size !== size + charms.length) fail("wrong offer", offer, charms);
          if (offer.some(id => !run.pool.includes(id))) fail("a charm that is not in the pool", offer, run.pool);
          roundTrip("the charms");
          if (state.run.offer.join() !== offer.join()) fail("the offer changed after a restore");
          refuses("at the charms", () => { g.playHere("next", []); g.startTable(); g.chooseCharm("nonsense"); });
          // Spend a grudge or two: other charms, unless there are too few, or no grudge
          while (chance() < 0.5) {
            const shown = [...state.run.offer], left = run.pool.length - charms.length - size, may = state.run.grudges > 0 && left >= size;
            if (g.maySpendGrudge(state.run) !== may) fail("a grudge may be spent when it should not, or not", state.run);
            if (!may) { refuses("a grudge you do not have", () => g.spendGrudge()); break; }
            g.spendGrudge();
            grudges--; stats.grudgesSpent++;
            const now = state.run.offer;
            if (state.run.grudges !== grudges || now.length !== size || new Set([...now, ...shown, ...charms]).size !== 2 * size + charms.length ||
                now.some(id => !run.pool.includes(id))) fail("a grudge brought the wrong charms", shown, now, state.run.grudges);
            roundTrip("after a grudge");
            if (state.run.offer.join() !== now.join()) fail("the new offer changed after a restore");
          }
          g.chooseCharm(state.run.offer.includes("pot") ? "pot" : pick(state.run.offer));
          stats.charmsChosen++;
        } else if (state.phase === "roundOver") {
          checkLayoffs(); checkClose(); stats.rounds++;
          if (state.totals.some((t, p) => t > g.rulesFor(p).scoreLimit)) fail("the table went on over the limit", state.totals);
          g.playHere("next", []);
        } else if (state.currentPlayer !== 0) {
          if (chance() < 0.05) roundTrip("the rival plays");
          if (!settle()) break;
        } else {
          while (chance() < 0.7) tryCharm(0);
          if (state.phase === "draw") drawAny(0, source => g.playHere("draw", [source]));
          if (chance() < 0.3) tryCharm(0);
          if (chance() < 0.05) roundTrip("your turn");
          if (g.undoStep(false) || g.undoStep(true)) fail("Undo in a run");
          if (state.phase === "discard") {
            const options = g.closeOptions(0);
            if (options.length && chance() < 0.6) g.playHere("close", [g.cardKey(state.hands[0][pick(options).index])]);
            else discardAny(0, key => g.playHere("discard", [key]));
          }
          audit("a turn in a run");
        }
      }
      for (const id of state.run.feats.done) stats.challenges[id] = (stats.challenges[id] ?? 0) + 1;
      if (!g.runIsOver(state.run)) fail("a run never ended", state.run);
      if ((state.run.phase === "won") !== (state.winner === 0)) fail("the run and its last table do not agree", state.run.phase, state.winner);
      if (state.run.phase === "won") { stats.runsWon++; if (state.run.table !== 6) fail("won too early", state.run.table); }
      if (state.totals[0] > 50 && state.winner === 0 && !state.roundResult.chinchon) fail("won a table with more than 50");
    }
    state.run = state.seatRules = null;
  };

  for (let n = 0; n < GAMES; n++) {
    playing = `game ${n + 1}`;
    n1 = n % 2 === 0;
    before = new Map();
    state.cpuLevels = [...g.CPU_MODES[["easy", "medium", "hard", "mixed"][n % 4]]];
    state.maxReshuffles = [5, 0, 1, 2, 3, null][n % 6];       // cycle through the settings menus
    state.roundLimit = [null, 5, 10, 15, 20][Math.floor(n / 6) % 5];
    state.maxReentries = [null, 0, 1, 2][Math.floor(n / 2) % 4];
    state.layoffMode = ["auto", "manual", "none"][n % 3];
    state.rules = { ...g.DEFAULT_RULES, ...(n % 5 === 4 ? OTHER_RULES : {}) };
    const cpus = 1 + Math.floor(n / 4) % 3;                // cycle through 1, 2 and 3 CPUs
    // Rules per seat: everybody gets some of the charms and the special rule of a rival, at random (null: one set of rules for all)
    const specials = [...Object.values(g.RIVALS), ...Object.values(g.STRONGER)];
    state.seatRules = n % 5 === 2
      ? Array.from({ length: cpus + 1 }, () => ({ ...g.runRules(g.charmIds().filter(() => chance() < 0.5), {})[0], ...pick(specials),
                                                    ...(chance() < 0.5 ? { guardedDiscards: 2 } : {}) })) : null;
    if (state.seatRules) stats.charmGames++;
    if (n % 2) {
      // Several people at the table (an online game): seat 0 and at least one more seat are human
      const seats = Array.from({ length: cpus + 1 }, (_, p) => p === 0 || p === 1 || chance() < 0.5 ? "human" : "cpu");
      g.newGame(cpus, { seats, names: seats.map((x, p) => x === "human" ? `P${p}` : null) });
      stats.multiHuman++;
    } else {
      g.newGame(cpus);
    }
    settle();
    let rounds = 0, ok = true;
    while (ok && !state.gameOver && rounds < 300) {
      rounds++; stats.rounds++;
      let turns = 0;
      // (people who play at random seldom close: with no limit on reshuffles a round can take more than 800 turns)
      while (state.phase !== "roundOver" && turns++ < 10000) {
        // CPUs advance through the fake-timer queue; the humans play at random
        const p = state.currentPlayer;
        if (!human(p)) {
          if (chance() < 0.05 && tryUndo("before the CPU draws")) continue;
          if (chance() < 0.05) { g.drain(1); if (state.phase !== "roundOver" && tryUndo("between a CPU's beats")) continue; }
          if (chance() < 0.05) { g.drain(1); roundTrip("cpu turn"); }   // part-way through CPU turns
          ok = settle(); if (!ok) break;
          if (state.phase !== "roundOver" && !human(state.currentPlayer)) { stats.stuck++; ok = false; break; }
          maybeBack();
          continue;
        }
        if (chance() < 0.03) tryRefused("before draw");
        // Now and then a person (not seat 0, which stands for this device) loses their connection
        if (p !== 0 && chance() < 0.05) { g.seatAway(p); stats.aways++; continue; }
        if (chance() < 0.05 && tryUndo("your turn")) continue;
        // (an undo may bring you back to the second half of your turn: then there is nothing to draw)
        while (chance() < 0.5) tryCharm(p);
        if (state.phase === "draw") drawAny(p, source => play(p, "draw", [source]));
        audit("draw");
        if (chance() < 0.05 && tryUndo("after your draw")) continue;
        while (chance() < 0.5) tryCharm(p);
        if (chance() < 0.05) { roundTrip("your discard"); audit("restore"); }
        if (state.phase === "discard" && state.currentPlayer === p) {
          if (chance() < 0.3) {
            g.runAction(p, "order", [state.hands[p].map(g.cardKey).reverse()]);
            g.runAction(p, "order", [g.sortedHand(state.hands[p], pick(["number", "suit"])).map(g.cardKey)]);
          }
          if (chance() < 0.03) tryRefused("before discard");
          if (p !== 0 && chance() < 0.03) { g.seatAway(p); stats.aways++; continue; }   // gone after drawing
          const options = g.closeOptions(p);
          if (options.length && chance() < 0.9) g.runAction(p, "close", [g.cardKey(state.hands[p][pick(options).index])]);
          else discardAny(p, key => play(p, "discard", [key]));
        }
        audit("turn");
      }
      // Manual lay-off: each human in turn tries random placements (most do not fit), takes some
      // back, then is Done (or now and then goes away, and the CPU lays off for them)
      for (let guard = 0; ok && state.layoff && guard < 10; guard++) {
        const p = state.layoff.order[state.layoff.next];
        if (!g.awaitingLayoff(p)) { fail("lay-offs stopped at a player who is not asked", p); break; }
        if (chance() < 0.1) roundTrip("your lay-off");
        if (p !== 0 && chance() < 0.1) { g.seatAway(p); stats.aways++; continue; }
        for (let k = 0; k < 20 && g.awaitingLayoff(p); k++) {
          const left = state.roundDetail[p].unmatched;
          const targets = g.layoffTargets(p);
          if (!left.length || !targets.length) break;
          const tg = pick(targets);
          g.runAction(p, "layOff", [g.cardKey(pick(left)), tg.owner, tg.index]);
          const meld = state.roundDetail[tg.owner].melds[tg.index];
          if (meld.laid.length && chance() < 0.2) g.runAction(p, "takeBack", [tg.owner, tg.index, meld.laid.length - 1]);
        }
        g.runAction(p, "layoffDone", []);
      }
      if (state.layoff) fail("lay-offs never finished", state.layoffMode);
      // (the loop above gives up after 10,000 turns, so that a round that never ends is reported and does not hang the test)
      if (state.phase !== "roundOver") { fail("a round never ended", { turns, reshuffles: state.reshuffles, allowed: state.maxReshuffles, seats: state.seats }); break; }
      if (ok && state.roundDetail) { checkLayoffs(); checkClose(); }
      stats.maxRoundTurns = Math.max(stats.maxRoundTurns, turns);
      if (state.roundResult.closer === null) stats.stalemates++;   // no closer = stalemate
      // Nobody may close before everyone in the round has played once (closingAllowed)
      else if (state.turns < state.roundDetail.filter(Boolean).length && !g.rulesFor(state.roundResult.closer).closeInFirstLap) fail("closed in the first lap", state.turns);
      if (state.maxReshuffles !== null && state.reshuffles > state.maxReshuffles) fail("too many reshuffles", state.reshuffles);
      if (state.maxReentries !== null && state.reentries.some(r => r > state.maxReentries)) fail("too many re-entries", state.reentries);
      if (state.roundLimit !== null && state.round >= state.roundLimit && !state.gameOver) stats.tieBreaks++;   // a tie: one more round
      if (!ok) break;
      if (state.phase !== "roundOver") { stats.stuck++; break; }
      state.hands.forEach((h, p) => { if (h.length !== 0 && h.length !== 7) fail("hand size", p, h.length); });
      if (chance() < 0.1) roundTrip("round over");
      if (state.gameOver) break;
      for (const p of state.reentryPending) {
        if (state.maxReentries !== null && state.reentries[p] >= state.maxReentries) fail("asked to re-enter with none left", p);
        if (!human(p)) fail("a CPU was asked to re-enter", p);
      }
      // Everyone asked answers (in any order), or goes away and the CPU answers for them
      while (state.reentryPending.length) {
        const p = pick(state.reentryPending);
        stats.humanOut++;
        if (p !== 0 && chance() < 0.1) { g.seatAway(p); stats.aways++; }
        else g.runAction(p, "reenter", [chance() < 0.5]);
      }
      if (state.gameOver) break;
      // Out of a game against the CPUs: now and then, skip to the end instead of watching
      if (state.seats.filter(x => x !== "cpu").length === 1 && !state.inGame[0] && chance() < 0.5) {
        const comeBacks = state.reentries[0];
        for (let k = 0; k < 100000 && !state.gameOver; k++) {
          g.playAhead(2);                             // (one move: on the clock of loadGame, 2 milliseconds are over after two looks)
          audit("skip");
          if (!state.gameOver && state.phase === "roundOver") fail("skipping stopped between two rounds");
        }
        if (!state.gameOver || g.queued()) fail("skipping to the end did not end the game");
        if (state.winner === 0 || state.inGame[0] || state.reentries[0] !== comeBacks) fail("skipping brought the human back");
        rounds = state.round; stats.skips++;
        break;
      }
      maybeBack();
      // Every person presses Next round, in any order; the round starts only after the last one
      const people = state.seats.map((x, q) => q).filter(human).sort(() => chance() - 0.5);
      people.forEach((p, i) => {
        if (i > 0 && state.phase !== "roundOver") fail("the next round started before everyone pressed Next round");
        g.runAction(p, "next", []);
      });
      if (state.phase === "roundOver") fail("Next round did not start a round");
    }
    if (state.gameOver) { stats.games++; stats.winners[state.winner]++; if (state.roundResult.chinchon) stats.chinchon++; }
    // A game with a round limit must not end early by that rule, nor run past it except to break a tie
    if (state.gameOver && state.roundLimit !== null && !(state.roundResult.chinchon && state.rules.chinchonEndsGame)) {
      const active = state.totals.map((t, p) => p).filter(p => state.inGame[p]);
      const lowest = Math.min(...active.map(p => state.totals[p]));
      if (active.length > 1 && state.round < state.roundLimit) fail("ended before the round limit", state.round);
      if (active.length > 1 && (state.totals[state.winner] !== lowest || active.filter(p => state.totals[p] === lowest).length !== 1)) {
        fail("round-limit winner is not the unique lowest total", state.winner, state.totals);
      }
    }
    if (!state.gameOver && state.roundLimit !== null && rounds >= 300) fail("round-limit game never ended");
    for (let p = 0; p < state.numPlayers; p++) if (state.inGame[p] !== (state.outRound[p] === null)) fail("outRound and inGame do not agree", p, state.outRound);
    for (let p = 0; p < state.numPlayers; p++) if (state.inGame[p] && state.totals[p] > g.rulesFor(p).scoreLimit) fail("active over limit", p, state.totals[p]);
  }
  if (size === 40) playRuns(Math.ceil(GAMES / 4));          // (a run is always played with 40 cards)
  console.log(stats);
  totalErrors += stats.errors + stats.stuck + stats.endlessRound;
}
console.log(totalErrors ? `PROBLEMS FOUND: ${totalErrors}\nThe same games again: node tools/stress.js ${GAMES} --seed ${SEED}` : "stress test passed");
process.exit(totalErrors ? 1 : 0);
