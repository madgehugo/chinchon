/* =========================================================
   achievements.js: small goals that stay unlocked ("First win", "Beat three friends"...)
   ---------------------------------------------------------
   Like "Your record" (record.js), this belongs to the screen, not to the game: it is kept in
   localStorage on this device and never sent anywhere. render() calls recordAchievements(),
   which looks at `state` when a round or a game has just finished, and renderAchievements(),
   which draws the list in the Scores sheet and the "unlocked" line in the round results. A pop-up says so too.

   Differences from the record:
     - online games count too (and some achievements are only for them), but only rounds and
       games you finished yourself, not ones a CPU finished for you while you were away;
     - it has its own counters, so clearing your record does not touch it.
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
// unlocked: id -> when (a date as text). seen: the last rounds and games counted, by where they
// were played (emptySeen in record.js). Two places, because
// your own game waits on this device while you play online: coming back to it, finished, must
// not count it again.
const emptyAchievements = () => ({ version: ACH_VERSION, unlocked: {}, counts: emptyCounts(), room: null,
                                   seen: { local: emptySeen(), online: emptySeen() } });

// What is stored, or null if there is nothing (or it cannot be used)
function readAchievements() {
  const saved = readStore(ACH_STORAGE_KEY, emptyAchievements());                  // (record.js)
  if (!saved) return null;
  // One place's `seen`; it used to be one round and one game. (`?.` gives undefined if there is none at all)
  const seenAt = where => saved.seen?.[where]?.rounds ? saved.seen[where] : seenOnce(saved.seen?.[where]?.round, saved.seen?.[where]?.game);
  return { ...saved, unlocked: { ...saved.unlocked }, counts: { ...emptyCounts(), ...saved.counts },
           seen: { local: seenAt("local"), online: seenAt("online") } };
}
// Before adding something: take in what another tab may have added meanwhile
function refreshAchievements() { achievements = readAchievements() || achievements; }
const saveAchievements = () => saveStore(ACH_STORAGE_KEY, achievements);

// The first time: count what the record (`stats` in record.js) already holds, over all CPU levels
function achievementsFromRecord() {
  const a = emptyAchievements();
  for (const level of Object.values(stats.levels)) {
    for (const key of ["rounds", "wins", "perfect", "chinchons"]) a.counts[key] += level[key];
  }
  a.counts.undos = stats.undos;
  a.seen.local = { rounds: [...stats.seen.rounds], games: [...stats.seen.games] };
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
  const mark = tableFingerprint();                            // (record.js)
  if (unlockedEarly.length > 0) {
    announceUnlocked(mark, unlockedEarly);
    unlockedEarly = [];
  }
  if (state.run) return;                                      // a run has its own achievements (run_record.js)
  if (state.uncounted) return;                                // Practice mode went back in this game (goBack in game.js)
  const where = online.playing ? "online" : "local";
  const isNew = what => !achievements.seen[where][what].includes(mark);
  if (!isNew("rounds") && !(state.gameOver && isNew("games"))) return;

  refreshAchievements();                                      // (so what is new is asked again below)
  const newRound = isNew("rounds"), newGame = state.gameOver && isNew("games");
  if (newRound) remember(achievements.seen[where].rounds, mark);
  if (newGame) remember(achievements.seen[where].games, mark);
  const finish = describeFinish(result, newRound, newGame);
  if (finish) {
    countFinish(finish);
    const earned = unlockEarned(finish);
    announceUnlocked(mark, earned);
    popUnlocked(ACHIEVEMENTS.filter(a => earned.includes(a.id)));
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
  refreshAchievements();
  achievements.counts.undos++;
  const earned = unlockEarned(null);
  unlockedEarly.push(...earned);
  popUnlocked(ACHIEVEMENTS.filter(a => earned.includes(a.id)));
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
   The pop-up: an achievement is unlocked
   ---------------------------------------------------------
   A note at the top of the window, over whatever is open, that goes away by itself; taps go through it.
   One at a time: several unlocked together follow each other. In a run it waits until the points of the
   round have been counted (countingPoints in ui_score.js) and its results are open (revealing in effects.js), or it would give away how the round ended.
   A line in the results (or on the run screen) is there as well, for whoever looked away; for Undo, it is in the next ones.
   --------------------------------------------------------- */
const UNLOCK_POP_MS = 4000;
// Those to show, as { group, icon, title, name }: the last two are keys of i18n.js. A challenge (popChallenges in ui_run.js) also has
// `reward`, the id of what it unlocks. The first is on show, if...
let unlockPops = [];
let unlockPopTimer = null;       // ...this timer is running, which takes it away

// `group`: as in achName below
function popUnlocked(list, group = "ach") {
  unlockPops.push(...list.map(a => ({ group, icon: a.icon, title: "ach.pop", name: `${group}.${a.id}.name` })));
}

// The achievements of this group were reset: of those, what was still to be shown is no longer true
function clearUnlockPops(group) {
  if (unlockPops[0]?.group === group) {                       // (the one on show)
    clearTimeout(unlockPopTimer);
    unlockPopTimer = null;
  }
  unlockPops = unlockPops.filter(pop => pop.group !== group);
}

// Called by render()
function renderUnlockPop() {
  if (unlockPopTimer === null && unlockPops.length > 0 && !countingPoints() && !revealing()) {
    unlockPopTimer = setTimeout(() => {
      unlockPops.shift();
      unlockPopTimer = null;
      renderUnlockPop();
    }, UNLOCK_POP_MS);
    if (unlockPops[0].reward) noteChallengeTold(unlockPops[0].reward);          // (run_record.js)
  }
  const box = document.getElementById("unlock-pop"), pop = unlockPopTimer === null ? null : unlockPops[0];
  // Only made anew when it is about something else: that starts its animation, and is read out by a screen reader
  const joins = pop?.reward ? t("challenge.joins", { reward: rewardName(pop.reward) }) : "";      // (ui_run.js)
  const text = pop ? `${t(pop.title)}: ${t(pop.name)}. ${joins}` : "";
  if (box.dataset.shows === text) return;
  box.dataset.shows = text;
  box.replaceChildren();
  if (!pop) return;
  buzz("achievement");                                                       // (sound.js)
  const toast = makeElement("div", "toast"), words = makeElement("span", ""), icon = makeElement("span", "pop-icon", pop.icon);     // (ui_run.js)
  icon.setAttribute("aria-hidden", "true");
  words.append(makeElement("span", "pop-label", t(pop.title)), makeElement("span", "", t(pop.name)));
  if (joins) words.append(makeElement("span", "pop-joins", joins));
  toast.append(icon, words);
  box.append(toast);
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
  line.hidden = labels.length === 0 || countingPoints();                     // (ui_score.js: first the points, in a run)

  renderChallengeLine();                                                     // (ui_run.js) the same for a challenge

  // In the Scores sheet: all of them, the locked ones greyed out with how far you are
  if (!state.showScores) return;
  const done = ACHIEVEMENTS.filter(a => a.id in achievements.unlocked).length;
  document.getElementById("ach-title").textContent = t("ach.title", { n: done, total: ACHIEVEMENTS.length });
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

RESETS.classic.achievements = {                                // (record.js)
  any: () => Object.keys(achievements.unlocked).length > 0,
  clear() {
    // Keep the fingerprints, so the round on the table now is not counted again
    refreshAchievements();
    achievements = { ...emptyAchievements(), seen: achievements.seen };
    justUnlocked = { mark: null, ids: [] };
    unlockedEarly = [];
    clearUnlockPops("ach");
    saveAchievements();
  },
};
