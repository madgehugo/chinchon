/* =========================================================
   run_record.js: the record, the achievements and the finished challenges of "Abuela Takes No Prisoners"
   ---------------------------------------------------------
   The same idea as "Your record" (record.js) and achievements.js, for runs (run.js) instead of Classic
   games. Both are kept in localStorage on this device, each under its own key, apart from each
   other and from the Classic ones: resetting one never touches another.

   render() calls recordRun(), which looks at state.run and counts what is new: a table reached, a
   table finished, a run over. A table or a run must be counted once only, even if the game is
   closed at a bad moment and the same table is played again. So each of the two stores remembers,
   for the last few runs, how far it has counted them (`seen`), by the run's id. (Classic looks at
   the cards on the table instead; here a table played again would have other cards.)

   The challenges you have done (challenges.js) are in a third place: what they unlocked is yours until you
   reset the challenges themselves. A challenge can only be done once, so there is nothing to count here.

   ui_run.js shows them, in the Scores sheet.
   Loads after achievements.js and before start.js.
   ========================================================= */

"use strict";

const RUN_RECORD_KEY = "chinchon-run-record";              // localStorage keys
const RUN_ACH_KEY    = "chinchon-run-achievements";
const RUN_STORE_VERSION = 1;          // bump if the shape of either changes (the old one is then dropped)
const RUNS_REMEMBERED = 20;           // how many runs `seen` goes back

// `furthest`: the furthest table reached, 1 to 6 (0: none yet)
// `rivals`: id -> { won, lost, last }: the tables you won and lost against them, and how the last one ended
// ("won" or "lost", for you). The gallery shows whom you have beaten, and the rivals remember it too
// (both in ui_run.js). A rival you have never finished a table with is not in it.
// `unlocked`: the strictest level you may play (LEVELS in run.js); `level`: the one you chose last; `levelWon`: the strictest you have won
// `speedKnown`: do you know that there is a Speed setting? (you have seen the tip about it, or changed it yourself)
// `grudge`: do you play your runs with grudges (your last choice)? `grudgeKnown`: has the switch for it been explained to you?
const emptyRunRecord = () => ({ version: RUN_STORE_VERSION, seen: [], runs: 0, wins: 0, tables: 0, furthest: 0, rivals: {},
                                unlocked: 0, level: 0, levelWon: 0, grudge: true, grudgeKnown: false, speedKnown: false });
// `unlocked`: id -> when (a date as text). `charms`: the ids of every charm you have ever owned.
const emptyRunAchievements = () => ({ version: RUN_STORE_VERSION, seen: [], unlocked: {}, wins: 0, tables: 0, charms: [] });

// The achievements, in the order to show them. Each has one of (as in achievements.js):
//   count, goal: unlocked once count(a) reaches the goal, where a is what is stored (above)
//   when:        a function that gets the news (runNews below) and says whether it earns the achievement
const RUN_ACHIEVEMENTS = [
  { id: "regular",    icon: "🍷", count: a => a.tables, goal: 10 },
  { id: "family",     icon: "👵", count: a => a.wins,   goal: 1 },          // beating La Abuela is winning the run
  { id: "favourite",  icon: "❤️", count: a => a.wins,   goal: 5 },
  { id: "noHelp",     icon: "🧠", when: news => news.runWon && !state.run.helped },
  { id: "cleanSlate", icon: "🧽", when: news => news.tableWon && state.totals[0] <= 0 },
  { id: "fullCircle", icon: "🔄", when: news => news.tableWon && wrappedChinchon() },
  { id: "collector",  icon: "🧿", count: a => a.charms.length, goal: charmIds().length },
];

// Did you just win with a Chinchón that goes round the corner (12 to 1), which only Round Trip allows?
// (By the same rules without wrapping, those seven cards would not be one.)
function wrappedChinchon() {
  const { closer, chinchon } = state.roundResult;
  return closer === 0 && chinchon && !isChinchon(state.hands[0], { ...rulesFor(0), runsWrap: false });
}

/* ---------------------------------------------------------
   What is stored
   --------------------------------------------------------- */
// (readStore and saveStore: record.js.) Each refresh takes in what another tab may have added meanwhile;
// call it before adding something.
let runRecord       = emptyRunRecord();
let runAchievements = emptyRunAchievements();
function refreshRunRecord() {
  runRecord = readStore(RUN_RECORD_KEY, emptyRunRecord()) || runRecord;
  if (!Array.isArray(runRecord.seen)) runRecord.seen = [];            // (a damaged store)
  // Whoever won a run before there were levels has earned the first one
  if (runRecord.wins > 0) runRecord.unlocked = Math.max(runRecord.unlocked, 1);
}
function refreshRunAchievements() {
  runAchievements = readStore(RUN_ACH_KEY, emptyRunAchievements()) || runAchievements;
}
refreshRunRecord();
refreshRunAchievements();
let runJustUnlocked = [];             // the ids this table unlocked, for the screen that shows them

// Forget one of the two. `seen` stays, so that the run in progress is not counted again, and so do the
// levels you have opened (a reset should not lock a part of the game) and what you chose for your runs.
function resetRunRecord() {
  refreshRunRecord();
  const { seen, unlocked, level, grudge, grudgeKnown, speedKnown } = runRecord;
  runRecord = { ...emptyRunRecord(), seen, unlocked, level, grudge, grudgeKnown, speedKnown };
  saveStore(RUN_RECORD_KEY, runRecord);
}
function resetRunAchievements() {
  refreshRunAchievements();
  runAchievements = { ...emptyRunAchievements(), seen: runAchievements.seen };
  runJustUnlocked = [];
  clearUnlockPops("runAch");                                          // (achievements.js)
  saveStore(RUN_ACH_KEY, runAchievements);
}

// The level for your next runs, if you have opened it
function chooseLevel(level) {
  refreshRunRecord();
  if (level < 0 || level > runRecord.unlocked) return;
  runRecord.level = level;
  saveStore(RUN_RECORD_KEY, runRecord);
}

// Your next runs with or without grudges
function chooseGrudge(on) {
  refreshRunRecord();
  runRecord.grudge = on;
  saveStore(RUN_RECORD_KEY, runRecord);
}
// You have begun a run with the switch before you, so from now on it needs no explanation
function noteGrudgeKnown() {
  refreshRunRecord();
  if (runRecord.grudgeKnown) return;
  runRecord.grudgeKnown = true;
  saveStore(RUN_RECORD_KEY, runRecord);
}

// The same for the Speed setting: the tip about it does not come again
function noteSpeedKnown() {
  refreshRunRecord();
  if (runRecord.speedKnown) return;
  runRecord.speedKnown = true;
  saveStore(RUN_RECORD_KEY, runRecord);
}
// How many tables you have played to the end, won or lost
const tablesPlayed = () => Object.values(runRecord.rivals).reduce((sum, met) => sum + met.won + met.lost, 0);       // (reduce adds them up)

/* ---------------------------------------------------------
   The challenges you have done, and so what is unlocked
   --------------------------------------------------------- */
const CHALLENGES_KEY = "chinchon-challenges";              // localStorage key
// Do not bump this to change the shape: readStore would drop the old store, and everybody's charms would be locked
// again. A new field gets its starting value from emptyChallengesDone.
const CHALLENGES_VERSION = 1;

// `done`: id -> when (a date as text). The id of a challenge is that of its reward: a charm, or "grudge".
// `untold`: the ids of those whose pop-up has not been shown yet, because the page may be closed before it is
// `tellEarned`: you played this mode before charms had to be earned, and have not been told yet that they do now
// `resets`: how often you have reset the challenges. Another tab, and a run in progress, remember challenges too, and would
// put them back: they compare this number with theirs, and if it is higher here, what they remember is no longer true.
const emptyChallengesDone = () => ({ version: CHALLENGES_VERSION, done: {}, untold: [], tellEarned: false, resets: 0 });

function readChallengesDone() {
  const saved = readStore(CHALLENGES_KEY, emptyChallengesDone());
  // (copies, and empty ones if they are damaged)
  const untold = Array.isArray(saved?.untold) ? saved.untold.filter(id => Object.hasOwn(CHALLENGES, id)) : [];
  return saved && { ...saved, done: { ...saved.done }, untold, resets: Number.isInteger(saved.resets) ? saved.resets : 0 };
}
let challengesDone = readChallengesDone();
if (!challengesDone) {
  // The first visit with challenges. It is stored at once: only now can we tell who has played this mode before.
  challengesDone = { ...emptyChallengesDone(), tellEarned: runRecord.seen.length > 0 };
  if (TRYING === "all") for (const id of Object.keys(CHALLENGES)) challengesDone.done[id] = new Date().toISOString();      // (ui.js)
  saveStore(CHALLENGES_KEY, challengesDone);
}
// Take in what another tab may have added. Between two resets nothing is ever taken back, so what either of them knows
// counts. After a reset in the other tab only what is stored does; and a store from before our own reset counts for nothing.
function refreshChallengesDone() {
  const saved = readChallengesDone();
  if (!saved || saved.resets < challengesDone.resets) return;
  if (saved.resets > challengesDone.resets) {
    challengesDone = saved;
    dropChallengeNews();
  } else {
    challengesDone = { ...saved, done: { ...challengesDone.done, ...saved.done } };
  }
}
// After a reset: the pop-ups still to come, and the line in the results, are about challenges that are no longer done
function dropChallengeNews() {
  clearUnlockPops("challenge");                               // (achievements.js)
  challengesJustDone = { round: "", ids: [] };
}

// Start again with the ten charms that everybody has. (The run in progress keeps its charms; the next recordChallenges makes it
// forget what it did. What you have been told stays told.)
function resetChallenges() {
  refreshChallengesDone();
  challengesDone = { ...emptyChallengesDone(), tellEarned: challengesDone.tellEarned, resets: challengesDone.resets + 1 };
  dropChallengeNews();
  saveStore(CHALLENGES_KEY, challengesDone);
}

// Two tabs that store something at the same moment do not see each other's yet, and the later one wins. But the browser
// tells a tab when another one has stored something ("storage"): if a challenge of ours is missing there, or our reset, put
// it back. (Both then have the same, so this ends by itself.)
// (A tab that the browser had put to sleep may have missed that, so it looks again when it is back on the screen.)
window.addEventListener("storage", (e) => { if (e.key === CHALLENGES_KEY && e.newValue !== null) compareWithOtherTabs(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") compareWithOtherTabs(); });
function compareWithOtherTabs() {
  const { resets } = challengesDone;
  refreshChallengesDone();
  const stored = readChallengesDone();
  const missing = stored && (stored.resets < challengesDone.resets || Object.keys(challengesDone.done).some(id => !(id in stored.done)));
  if (missing) saveStore(CHALLENGES_KEY, challengesDone);
  // Reset in the other tab: the run here must forget its challenges now (render calls recordRun), before it does another
  if (challengesDone.resets !== resets) render();
}

const isChallengeDone = id => id in challengesDone.done;
const challengesLeft = () => Object.keys(CHALLENGES).filter(id => !isChallengeDone(id));

// Keep what `run` has done of the challenges. Returns the ids of those that you had not done before.
// `tell`: will there be a pop-up about them?
function recordChallenges(run, tell = true) {
  dropOldFeats(run, challengesDone.resets);                   // (challenges.js)
  if (run.feats.done.every(isChallengeDone)) return [];
  refreshChallengesDone();
  dropOldFeats(run, challengesDone.resets);                   // (once more: only now do we know of a reset in another tab)
  const fresh = run.feats.done.filter(id => !isChallengeDone(id));
  for (const id of fresh) challengesDone.done[id] = new Date().toISOString();
  if (tell) challengesDone.untold.push(...fresh);
  saveStore(CHALLENGES_KEY, challengesDone);
  return fresh;
}

// The pop-up about this one is on the screen (renderUnlockPop in achievements.js)
function noteChallengeTold(id) {
  refreshChallengesDone();
  challengesDone.untold = challengesDone.untold.filter(other => other !== id);
  saveStore(CHALLENGES_KEY, challengesDone);
}

// What your next run has that this one did not: a list of ids, as above
function rewardsToCome(run) {
  // A run from before the challenges, or from before you reset them, had charms that are locked now. What it brings for the
  // next is what was done in it.
  const early = run.feats.wasReset || run.pool.some(id => !STARTING_CHARMS.includes(id) && !isChallengeDone(id));
  const had = early ? id => !run.feats.done.includes(id)
                    : id => id === "grudge" ? run.grudgeOpen : run.pool.includes(id);
  return Object.keys(CHALLENGES).filter(id => isChallengeDone(id) && !had(id));
}

// You have been told that charms are earned now
function noteEarnedTold() {
  refreshChallengesDone();
  challengesDone.tellEarned = false;
  saveStore(CHALLENGES_KEY, challengesDone);
}

/* ---------------------------------------------------------
   Counting
   --------------------------------------------------------- */
// The challenges that the round on the table completed (roundKey: ui_score.js), for its results
let challengesJustDone = { round: "", ids: [] };

// What is new about `run` for a store with this `seen`, or null if there is nothing new. It notes
// it in `seen`, so asking again gives null. Returns
//   { reached: a table number, or null;  tableWon, runOver, runWon: true or false }
function runNews(seen, run) {
  let entry = seen.find(e => e.id === run.id);
  if (!entry) {
    entry = { id: run.id, reached: 0, finished: 0, over: false };
    remember(seen, entry, RUNS_REMEMBERED);                   // (record.js)
  }
  if (entry.over) return null;                                // counted to the end already
  const news = { reached: null, tableWon: false, runOver: false, runWon: false };
  if (run.table > entry.reached) news.reached = entry.reached = run.table;
  const won = run.phase === "charm" || run.phase === "won";   // the table you are at
  if (won && run.table > entry.finished) {
    news.tableWon = true;
    entry.finished = run.table;
  }
  if (runIsOver(run)) {
    news.runOver = entry.over = true;
    news.runWon = run.phase === "won";
  }
  return news.reached || news.tableWon || news.runOver ? news : null;
}

// Called by render(): count what is new in the run on the table, and save the run at once, so
// that what was counted and the saved run agree
function recordRun() {
  if (!state.run || online.playing || tutorial.active) return;
  const fresh = recordChallenges(state.run);
  if (fresh.length > 0) {
    challengesJustDone = { round: roundKey(), ids: fresh };
    popChallenges(fresh);                                     // (ui_run.js)
  }
  if (countRun(state.run) || fresh.length > 0) saveGame();    // (ui.js)
}

// Count what is new about `run` in both stores. Returns true if there was anything.
// `gaveUp`: you ended the run yourself, so the rival at the table has not beaten you.
function countRun(run, gaveUp = false) {
  refreshRunRecord();
  const news = runNews(runRecord.seen, run);
  if (news) {
    if (news.reached) runRecord.furthest = Math.max(runRecord.furthest, news.reached);
    if (news.tableWon) runRecord.tables++;
    if (news.runOver) runRecord.runs++;
    if (news.runWon) {
      runRecord.wins++;
      runRecord.levelWon = Math.max(runRecord.levelWon, run.level);
      // The strictest level so far is won: the next one opens, and is suggested for the next run
      if (run.level >= runRecord.unlocked && run.level < LEVELS.length) runRecord.level = runRecord.unlocked = run.level + 1;
    }
    const lostTable = news.runOver && !news.runWon && !gaveUp;
    if (news.tableWon || lostTable) {
      const id = run.rivals[run.table - 1], result = news.tableWon ? "won" : "lost";
      const met = runRecord.rivals[id] ??= { won: 0, lost: 0, last: null };        // (??= sets it if it is missing)
      met[result]++;
      met.last = result;
    }
    saveStore(RUN_RECORD_KEY, runRecord);
  }

  refreshRunAchievements();
  const a = runAchievements, achNews = runNews(a.seen, run);
  if (achNews) {
    const newest = run.charms[run.charms.length - 1];         // (chosen just before this table was reached)
    if (achNews.reached && newest && !a.charms.includes(newest)) a.charms.push(newest);
    if (achNews.tableWon) a.tables++;
    if (achNews.runWon) a.wins++;
    const earned = RUN_ACHIEVEMENTS.filter(x => !(x.id in a.unlocked) &&
      (x.count ? x.count(a) >= x.goal : x.when(achNews)));
    for (const x of earned) a.unlocked[x.id] = new Date().toISOString();
    runJustUnlocked = earned.map(x => x.id);
    popUnlocked(earned, "runAch");                            // (achievements.js)
    saveStore(RUN_ACH_KEY, a);
  }
  return Boolean(news || achNews);
}

// Give up a run that is not over: it counts as played and lost, and its saved game goes. `run` may
// be the one on the table or one in a saved game (starting a new run over an old one gives that up).
function giveUpRun(run) {
  if (runIsOver(run)) return;
  recordChallenges(run, false);                               // (they count, even so)
  run.phase = "lost";
  run.offer = null;
  countRun(run, true);
  forget(RUN_STORAGE_KEY);                                    // (ui.js)
}
