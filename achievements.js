/* =========================================================
   achievements.js: small goals that stay unlocked ("First win", "Beat three friends"...)
   ---------------------------------------------------------
   Like "Your record" (ui.js), this belongs to the screen, not to the game: it is kept in
   localStorage on this device and never sent anywhere. render() calls recordAchievements(),
   which looks at `state` when a round or a game has just finished, and renderAchievements(),
   which draws the list in the Scores sheet and the "unlocked" line in the round results.

   Differences from the record:
     - online games count too (and some achievements are only for them), but only rounds and
       games you finished yourself, not ones a CPU finished for you while you were away;
     - it has its own counters, so Reset record does not touch it (it has its own reset).
       The first time, the counters start from the record you already have;
     - the number of undos goes up in every game, even one that does not count (recordUndo).
     - runs do not count: they have achievements of their own (run_record.js).
   Loads after ui_feedback.js and before run_record.js and start.js.
   ========================================================= */

"use strict";

const ACH_STORAGE_KEY = "chinchon-achievements";   // localStorage key
const ACH_VERSION = 1;                 // bump if the shape of what is stored changes (the old one is then dropped)

// Every achievement, in the order the list shows them. The name and the description are the
// texts ach.<id>.name and ach.<id>.desc in i18n.js. Each has one of:
//   count, goal: unlocked once that counter (emptyCounts below) reaches the goal
//   when:        a function that gets the round or game that just finished (describeFinish
//                below) and says whether it earns the achievement
const ACHIEVEMENTS = [
  { id: "firstWin",  icon: "🏆", count: "wins",      goal: 1 },
  { id: "wins10",    icon: "👑", count: "wins",      goal: 10 },
  { id: "streak3",   icon: "🔥", count: "streak",    goal: 3 },
  { id: "rounds100", icon: "📅", count: "rounds",    goal: 100 },
  { id: "perfect",   icon: "✨", count: "perfect",   goal: 1 },
  { id: "chinchon",  icon: "🎆", count: "chinchons", goal: 1 },
  { id: "indecisive", icon: "🤔", count: "undos",    goal: 50 },
  { id: "comeback",  icon: "💪", when: f => f.won && state.reentries[0] > 0 },
  { id: "deck48",    icon: "🎴", when: f => f.won && DECK_SIZE === 48 },
  // Against the CPUs, on this device
  { id: "threeCpus", icon: "🤖", when: f => f.won && !f.online && state.numPlayers === MAX_PLAYERS },
  { id: "medium",    icon: "🥈", when: f => f.won && !f.online && playedOnlyAt(["medium", "hard"]) },
  { id: "hard",      icon: "🥇", when: f => f.won && !f.online && playedOnlyAt(["hard"]) },
  { id: "noHelp",    icon: "🧠", when: f => f.won && !f.online && playedOnlyAt(["hard"]) && !state.helped },
  // Online, with at least one friend at the table
  { id: "onlineWin",      icon: "🌍", when: f => f.won && f.friends >= 1 },
  { id: "onlineThree",    icon: "👥", when: f => f.won && f.friends === MAX_PLAYERS - 1 },
  { id: "onlinePerfect",  icon: "🌟", when: f => f.perfect && f.friends >= 1 },
  { id: "onlineChinchon", icon: "🎉", when: f => f.chinchon && f.friends >= 1 },
  { id: "onlineRoom3",    icon: "🏠", count: "roomWins", goal: 3 },
];

// Were the CPUs at one of these levels for the whole game? (levelsUsed: see noteCpuMode in game.js)
const playedOnlyAt = levels => state.levelsUsed.length > 0 && state.levelsUsed.every(level => levels.includes(level));

/* ---------------------------------------------------------
   What is stored
   --------------------------------------------------------- */
// roomWins: games won with friends in the online room `room` (below), so far
const emptyCounts = () => ({ rounds: 0, wins: 0, streak: 0, perfect: 0, chinchons: 0, roomWins: 0, undos: 0 });
// unlocked: id -> when (a date as text). seen: the last round and game counted, by where they
// were played, as a fingerprint of the cards (tableFingerprint in ui.js). Two places, because
// your own game waits on this device while you play online: coming back to it, finished, must
// not count it again.
const emptyAchievements = () => ({ version: ACH_VERSION, unlocked: {}, counts: emptyCounts(), room: null,
                                   seen: { local: { round: null, game: null }, online: { round: null, game: null } } });

// What is in localStorage, or null if there is nothing (or it cannot be used). The empty one
// goes first in each {...}, so a field that is missing gets its starting value.
function readAchievements() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(ACH_STORAGE_KEY)); } catch (err) { /* none saved */ }
  if (!saved || saved.version !== ACH_VERSION) return null;
  const empty = emptyAchievements();
  return { ...empty, ...saved, unlocked: { ...saved.unlocked }, counts: { ...empty.counts, ...saved.counts },
           seen: { ...empty.seen, ...saved.seen } };
}
function saveAchievements() {
  try { localStorage.setItem(ACH_STORAGE_KEY, JSON.stringify(achievements)); } catch (err) { /* not remembered; fine */ }
}

// The first time: count what the record (`stats` in ui.js) already holds, over all CPU levels
function achievementsFromRecord() {
  const a = emptyAchievements();
  for (const level of Object.values(stats.levels)) {
    for (const key of ["rounds", "wins", "perfect", "chinchons"]) a.counts[key] += level[key];
  }
  a.counts.undos = stats.undos;
  a.seen.local = { round: stats.seenRounds.at(-1) ?? null, game: stats.seenGames.at(-1) ?? null };   // (at(-1): the last one)
  return a;
}

let achievements = readAchievements();
if (!achievements) {
  achievements = achievementsFromRecord();
  unlockEarned(null);
  saveAchievements();
}
let justUnlocked = { mark: null, ids: [] };   // what the round on the table unlocked (for its results panel)
let unlockedEarly = [];                       // unlocked in the middle of a round: shown with its results

/* ---------------------------------------------------------
   Counting and unlocking
   --------------------------------------------------------- */

// Unlock everything that is earned by now and was not yet; returns the new ids.
// `finish` is what just finished (describeFinish), or null to look only at the counters.
function unlockEarned(finish) {
  const earned = ACHIEVEMENTS.filter(a => !(a.id in achievements.unlocked) &&
    (a.count ? achievements.counts[a.count] >= a.goal : finish !== null && a.when(finish)));
  for (const a of earned) achievements.unlocked[a.id] = new Date().toISOString();
  return earned.map(a => a.id);
}

// Called by render(): count the round, and the game, that has just finished, once each
function recordAchievements() {
  const result = state.roundResult;
  // (points are final once the lay-offs are done: state.layoff is null again)
  if (tutorial.active || state.phase !== "roundOver" || !result || state.layoff) return;
  const mark = tableFingerprint();                            // (ui.js)
  if (unlockedEarly.length > 0) {
    announceUnlocked(mark, unlockedEarly);
    unlockedEarly = [];
  }
  if (state.run) return;                                      // a run has its own achievements (run_record.js)
  if (state.uncounted) return;                                // Practice mode went back in this game (goBack in game.js)
  const where = online.playing ? "online" : "local";
  const isNew = what => achievements.seen[where][what] !== mark;
  if (!isNew("round") && !(state.gameOver && isNew("game"))) return;

  achievements = readAchievements() || achievements;          // (another tab may have unlocked something)
  const finish = describeFinish(result, isNew("round"), state.gameOver && isNew("game"));
  const seen = achievements.seen[where];
  seen.round = mark;
  if (state.gameOver) seen.game = mark;
  if (finish) {
    countFinish(finish);
    announceUnlocked(mark, unlockEarned(finish));
  }
  saveAchievements();
}

// Show these achievements in the results of the round with this fingerprint. The end of a round
// and the end of the game are two renders: the second one adds to what the first one unlocked.
function announceUnlocked(mark, ids) {
  justUnlocked = { mark, ids: justUnlocked.mark === mark ? [...justUnlocked.ids, ...ids] : ids };
}

// Called after every Undo (takeStepBack in ui.js)
function recordUndo() {
  achievements = readAchievements() || achievements;          // (another tab may have unlocked something)
  achievements.counts.undos++;
  unlockedEarly.push(...unlockEarned(null));
  saveAchievements();
}

// What just finished, from your side, or null if it was not you who finished it: a CPU was
// playing your seat (result.seats: who played each seat when the round ended; `?.` gives
// undefined instead of an error if a server from before achievements left it out).
function describeFinish(result, newRound, newGame) {
  if (result.seats?.[0] !== "human") return null;
  const closed = newRound && result.closer === 0;
  return {
    online: online.playing,
    friends: online.playing ? result.seats.slice(1).filter(seat => seat !== "cpu").length : 0,   // (one who is away is still a friend)
    round: newRound && Boolean(state.roundDetail && state.roundDetail[0]),   // (null: you sat it out)
    perfect: closed && closedPerfectly(),
    chinchon: closed && result.chinchon,
    game: newGame,
    won: newGame && state.winner === 0,
  };
}

function countFinish(f) {
  const c = achievements.counts;
  if (f.round) c.rounds++;
  if (f.perfect) c.perfect++;
  if (f.chinchon) c.chinchons++;
  if (!f.game) return;
  if (f.won) c.wins++;
  c.streak = f.won ? c.streak + 1 : 0;
  if (f.friends === 0) return;
  if (achievements.room !== online.code) {                    // another room: start counting afresh
    achievements.room = online.code;
    c.roomWins = 0;
  }
  if (f.won) c.roomWins++;
}

/* ---------------------------------------------------------
   Showing them
   --------------------------------------------------------- */
// (`group` is the start of the text keys: "ach" here, "runAch" for the achievements of a run, which
// ui_run.js draws with these same functions)
const achName = (a, group = "ach") => t(`${group}.${a.id}.name`);
// "🏆 First win". (\u00a0 is a space that keeps the icon and its name on one line)
const achLabel = (a, group = "ach") => `${a.icon}\u00a0${achName(a, group)}`;
// "Achievements unlocked: ..." from a list of such labels; "" for none
const unlockedText = labels => labels.length === 0 ? "" : plural("ach.unlocked", labels.length, { what: labels.join(" · ") });

function renderAchievements() {
  // In the round results: what this round unlocked
  const line = document.getElementById("results-achievements");
  const fresh = state.phase === "roundOver" && justUnlocked.mark === tableFingerprint()
    ? ACHIEVEMENTS.filter(a => justUnlocked.ids.includes(a.id)) : [];
  const labels = fresh.map(a => achLabel(a));
  if (state.run && state.gameOver) labels.push(...runUnlockedLabels());      // (ui_run.js)
  line.textContent = unlockedText(labels);
  line.hidden = labels.length === 0;

  // In the Scores sheet: all of them, the locked ones greyed out with how far you are
  if (!state.showScores) return;
  const done = ACHIEVEMENTS.filter(a => a.id in achievements.unlocked).length;
  document.getElementById("ach-title").textContent = t("ach.title", { n: done, total: ACHIEVEMENTS.length });
  document.getElementById("ach-reset").hidden = done === 0;
  document.getElementById("ach-list").replaceChildren(...ACHIEVEMENTS.map(a =>
    achievementItem(a, achievements.unlocked[a.id], achievements.counts[a.count])));
}

// One line of the list. `when`: the date it was unlocked, or undefined; `count`: how far you are towards a.goal
function achievementItem(a, when, count, group = "ach") {
  const li = document.createElement("li");
  li.classList.toggle("locked", !when);
  // One <span> per piece of text, with its class (see "Achievements" in style.css)
  const add = (className, text) => {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    li.appendChild(span);
    return span;
  };
  add("ach-icon", a.icon).setAttribute("aria-hidden", "true");
  add("ach-name", achName(a, group));
  add("ach-desc", t(`${group}.${a.id}.desc`, { goal: a.goal }));
  add("ach-state", when ? achDate(when)
                 : a.goal > 1 ? t("ach.progress", { n: count, goal: a.goal })
                 : t("ach.locked"));
  return li;
}

// "25 Dec 2026" / "25 dic 2026"
const achDate = when => new Date(when).toLocaleDateString(currentLang === "en" ? "en-GB" : currentLang,
                                                          { day: "numeric", month: "short", year: "numeric" });

// "Reset achievements" asks first, like Reset record
document.getElementById("ach-reset").addEventListener("click", () => {
  document.getElementById("ach-confirm").hidden = false;
});
document.getElementById("ach-no").addEventListener("click", () => {
  document.getElementById("ach-confirm").hidden = true;
});
document.getElementById("ach-yes").addEventListener("click", () => {
  // Keep the fingerprints, so the round on the table now is not counted again
  achievements = { ...emptyAchievements(), seen: achievements.seen };
  justUnlocked = { mark: null, ids: [] };
  unlockedEarly = [];
  saveAchievements();
  document.getElementById("ach-confirm").hidden = true;
  render();
});
