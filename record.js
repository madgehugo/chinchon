/* =========================================================
   record.js: "Your record", and what it shares with the other two records
   ---------------------------------------------------------
   Three things are counted on this device, each apart from the others; Reset (below) can clear each by itself:
     - your record: rounds and games against the CPUs (this file);
     - the achievements (achievements.js);
     - the record, the achievements and the challenges of the runs (run_record.js).
   All of them are kept in localStorage, belong to the screen and not to the game, and are never sent
   anywhere. Each must count a thing once only, also when the page is reloaded or the game is open in
   two tabs. The first section has the tools for that, so that there is one way of doing it.

   Loads after ui.js, which stores texts (keep, kept) and draws the Scores sheet they all show up in.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   What the records share
   --------------------------------------------------------- */
// What is stored under `key`, or null if there is nothing, it is damaged, or its shape is of another
// version. `empty` is such a store with nothing in it: it says which version we want, and it goes
// first, so that a field added since it was saved gets its starting value.
function readStore(key, empty) {
  const saved = kept(key);                                       // (ui.js)
  return saved && saved.version === empty.version ? { ...empty, ...saved } : null;
}
const saveStore = (key, store) => keep(key, JSON.stringify(store));

// Add something to a list of what was counted last, the latest at the end, and forget the oldest
const MARKS_REMEMBERED = 10;
function remember(list, item, most = MARKS_REMEMBERED) {
  list.push(item);
  if (list.length > most) list.shift();                          // (shift takes the first one out)
}

// The rounds and the games counted last, as fingerprints of the cards (tableFingerprint below)
const emptySeen = () => ({ rounds: [], games: [] });
// The same from the time when only the last one of each was remembered (either may be missing)
const seenOnce = (round, game) => ({ rounds: round ? [round] : [], games: game ? [game] : [] });

/* ---------------------------------------------------------
   Reset
   ---------------------------------------------------------
   One button at the end of the Scores sheet, for the records of the mode that the sheet shows. It opens a list in which
   you tick what to clear (no browser pop-ups; see #deck-confirm). Each record says here what there is to clear of it:
     RESETS[mode][what] = { any: is there anything to clear?   clear: clear it }
   where `what` is the data-reset of its line in index.html. To add one: an entry, a line there, and its texts in i18n.js.
   --------------------------------------------------------- */
const RESETS = { classic: {}, run: {} };
const resetTicks = [...document.querySelectorAll("#reset-box input")];       // ([...list] makes a real array of it, which has .filter)
let resetMode = null;                                    // the mode that the list was opened for (null: it is closed)
let resetDone = [];                                     // what was just cleared, for the line that says so
const canReset = tick => Boolean(RESETS[recordsMode()][tick.dataset.reset]?.any());      // (recordsMode: ui_run.js)
const ticked = () => resetTicks.filter(tick => tick.checked && canReset(tick));

// Called by render()
function renderReset() {
  if (!state.showScores) return;
  const mode = recordsMode();
  // The sheet can change to the other mode by itself, when the game of an online room starts under it. What you ticked was about the first one
  if (resetMode !== null && resetMode !== mode) setResetOpen(false);
  const open = resetMode !== null;
  for (const tick of resetTicks) tick.closest("label").hidden = !canReset(tick);        // (closest: the element around it)
  document.getElementById("reset-record-about").textContent = t(`reset.record.${mode}`);
  document.getElementById("reset-open").hidden = open || !resetTicks.some(canReset);
  document.getElementById("reset-yes").disabled = ticked().length === 0;
  const line = document.getElementById("reset-done");
  const text = resetDone.length ? t("reset.done", { what: resetDone.map(what => t(`reset.${what}`)).join(", ") }) : "";
  if (line.textContent !== text) line.textContent = text;        // (only if it is new: a screen reader reads out every change)
}

// Open or close the list, always with nothing ticked. It also closes with the sheet, and when you go to its other tab.
function setResetOpen(open) {
  resetMode = open ? recordsMode() : null;
  document.getElementById("reset-box").hidden = !open;
  for (const tick of resetTicks) tick.checked = false;
  resetDone = [];
}

document.getElementById("reset-open").addEventListener("click", () => {
  setResetOpen(true);
  render();
  document.getElementById("reset-box").scrollIntoView();                           // (on a low screen it may be taller than the sheet: then from its top)
  resetTicks.find(canReset)?.focus({ preventScroll: true });                       // the button you were on is gone: the keyboard goes on here
});
document.getElementById("reset-no").addEventListener("click", () => {
  setResetOpen(false);
  render();
  document.getElementById("reset-open").focus({ preventScroll: true });
});
document.getElementById("reset-box").addEventListener("change", renderReset);
document.getElementById("reset-yes").addEventListener("click", () => {
  const chosen = ticked().map(tick => tick.dataset.reset), resets = RESETS[resetMode];
  setResetOpen(false);
  for (const what of chosen) resets[what].clear();
  noteResetForCopy();                                            // (native_copy.js)
  resetDone = chosen;
  render();
  // The button you were on is gone, so the keyboard goes on at Reset, or at Close if there is nothing left to clear
  const next = document.getElementById("reset-open");
  (next.hidden ? document.getElementById("scores-close") : next).focus({ preventScroll: true });
});

/* ---------------------------------------------------------
   YOUR RECORD: your results over many games, by CPU level, kept on this device
   ---------------------------------------------------------
   Like the settings (ui.js), this belongs to the screen, not to the game: it is
   never part of `state`, so the saved game, the server and the tools do not
   know about it. render() calls recordStats(), which looks at `state` and counts
   a round once its points are final and a game once it is over. It counts games
   against the CPUs on this device only: not online games, not the tutorial, not runs, and not
   the rest of a game in which Practice mode went back (state.uncounted).
   A round must never be counted twice, not even after a reload that brings the
   same finished round back. So the stats remember a "fingerprint" of the last few
   rounds and games they counted: every card on the table, which is different
   for every deal (see tableFingerprint). A few, not one, because the game may be open
   in two tabs, each with its own round on the table. The tabs share one record, so it
   is read again just before anything is added to it (refreshStats).
   --------------------------------------------------------- */
const STATS_STORAGE_KEY = "chinchon-stats";   // localStorage key for the record
const STATS_VERSION = 1;                      // bump if the shape of the record changes (old records are then dropped)

// An empty record. `levels` gets one entry per CPU level played (a key of CPU_MODES), made by levelStats.
// `seen` holds the fingerprints of what was counted last (emptySeen above).
// `undos` is how many times Undo was used, at any level, Practice mode and games that do not count included.
const emptyStats = () => ({ version: STATS_VERSION, seen: emptySeen(), levels: {}, undos: 0 });

// The record kept for one level: counts, plus the sum of your round points (for the
// average) and your best (lowest) round
const emptyLevelStats = () => ({ games: 0, wins: 0, rounds: 0, points: 0, best: null,
                                 closes: 0, perfect: 0, chinchons: 0 });

let stats = readStats() || emptyStats();

// What is stored, or null if there is nothing (or it cannot be used)
function readStats() {
  const saved = readStore(STATS_STORAGE_KEY, emptyStats());
  if (!saved || !saved.levels) return null;
  // Records used to remember only one round and one game, as lastRound and lastGame.
  // (`{ a, ...rest } = x` takes a out of x and puts all the other fields in rest)
  const { lastRound, lastGame, ...rest } = saved;
  return lastRound || lastGame ? { ...rest, seen: seenOnce(lastRound, lastGame) } : rest;
}
// Before adding to the record: take in what another tab may have added meanwhile
function refreshStats() { stats = readStats() || stats; }
const saveStats = () => saveStore(STATS_STORAGE_KEY, stats);

// The level a game counts for: the easiest it was played at, so that turning the CPUs up to Hard for
// the last round does not make it a Hard win. (state.levelsUsed: see noteCpuMode in game.js)
const EASIEST_FIRST = ["easy", "mixed", "medium", "hard"];       // the keys of CPU_MODES
const recordLevel = () => EASIEST_FIRST.find(level => state.levelsUsed.includes(level)) || state.cpuMode;

// The record for that level, made on first use
function levelStats() {
  const level = recordLevel();
  if (!stats.levels[level]) stats.levels[level] = emptyLevelStats();
  return stats.levels[level];
}

// Every card in every hand: at the end of a round this is different for every deal, so it
// tells "this round" apart from "a round already counted". The keys are sorted, because you
// may still rearrange your hand after the round (Sort hand, dragging): it is the same round.
const tableFingerprint = () => state.hands.map(hand => hand.map(cardKey).sort().join("")).join("|");

// Called by render(): count what has just finished, once
function recordStats() {
  if (online.playing || tutorial.active || state.phase !== "roundOver") return;
  if (state.run) return;                              // a run has its own record (run_record.js)
  if (state.uncounted) return;                        // Practice mode went back in this game (goBack in game.js)
  const result = state.roundResult;
  // Points are final once the lay-offs are done (state.layoff is null again)
  if (!result || state.layoff) return;
  const mark = tableFingerprint();
  // A round you played in (roundDetail[0] is null when you sat it out, being out of the game)
  const newRound = () => !stats.seen.rounds.includes(mark) && Boolean(state.roundDetail && state.roundDetail[0]);
  const newGame  = () => !stats.seen.games.includes(mark) && state.gameOver;
  if (!newRound() && !newGame()) return;
  refreshStats();                                     // (so what is new is asked again below)

  if (newRound()) {
    const s = levelStats(), pts = result.points[0];
    s.rounds++;
    // Your own Chinchón ends the game and scores no points (null), so it is left out of the
    // average and the best round. (In JS null counts as 0 in sums and comparisons: null < 3 is true.)
    if (pts !== null) {
      s.points += pts;
      if (s.best === null || pts < s.best) s.best = pts;
    }
    if (result.closer === 0) {
      s.closes++;
      if (result.chinchon) s.chinchons++;
      else if (closedPerfectly()) s.perfect++;        // closed with no unmatched cards: -10
    }
    remember(stats.seen.rounds, mark);
  }
  if (newGame()) {
    const s = levelStats();
    s.games++;
    if (state.winner === 0) s.wins++;
    remember(stats.seen.games, mark);
  }
  saveStats();
}

// The "Your record" part of the Scores sheet: one row per level played
function renderRecord() {
  document.getElementById("record-uncounted").hidden = !(state.uncounted && undoOffered() && !home.open);
  const levels = Object.keys(CPU_MODES).filter(level => stats.levels[level]);   // in the Settings order
  const box = document.getElementById("record-body");
  const undos = stats.undos ? `<p id="record-undos">${t("stats.undos", { n: stats.undos })}</p>` : "";
  if (levels.length === 0) { box.innerHTML = t("stats.none") + undos; return; }

  const all = emptyLevelStats();                        // the sums over every level, for the line under the table
  const rows = levels.map(level => {
    const s = stats.levels[level];
    for (const key of ["closes", "perfect", "chinchons"]) all[key] += s[key];
    const scored = s.rounds - s.chinchons;              // the rounds that gave you points (see recordStats)
    const avg = scored ? (s.points / scored).toFixed(1) : "–";
    return `<tr><td>${t(`level.${level}`)}</td><td>${s.wins} / ${s.games}</td>` +
           `<td>${s.rounds}</td><td>${avg}</td><td>${s.best === null ? "–" : s.best}</td></tr>`;
  }).join("");
  box.innerHTML =
    `<table><tr><th>${t("stats.level")}</th><th>${t("stats.won")}</th><th>${t("stats.rounds")}</th>` +
    `<th>${t("stats.avg")}</th><th>${t("stats.best")}</th></tr>${rows}</table>` +
    `<p>${t("stats.closes", { n: all.closes, perfect: all.perfect, chinchons: all.chinchons })}</p>${undos}`;
}

RESETS.classic.record = {
  any: () => Object.keys(stats.levels).length > 0 || stats.undos > 0,
  clear() {
    // Keep the fingerprints, so the round on the table now is not counted again
    refreshStats();
    stats = { ...emptyStats(), seen: stats.seen };
    saveStats();
  },
};
