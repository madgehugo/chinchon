/* =========================================================
   ui_move.js: the sheet "Move your progress" (Settings, on the title screen)
   ---------------------------------------------------------
   Everything you have done is kept by the browser, on this device (localStorage). Another device, another
   browser and also a second icon of the game on an iPhone's home screen each have a store of their own, and
   none of them can look into another. So you carry it over yourself: this sheet makes a text of it, the
   code, which you copy here and paste into the same sheet there. Nothing goes through a server.

   A code replaces what is there, it does not add to it: adding up would count the same games twice. If
   there is progress already, the sheet asks first and shows both.

   What is pasted may be anything: half a code, or one that somebody made to do harm. So nothing is stored
   before all of it has been checked (readCode).

   Loads after run_record.js, because it needs all the records, and before start.js.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   What moves, and how each part is checked
   --------------------------------------------------------- */
const isObject = value => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = value => typeof value === "string";
const isCount = value => Number.isInteger(value) && value >= 0;
const isDate = value => isText(value) && !Number.isNaN(Date.parse(value));
const listOf = (value, isGood) => Array.isArray(value) && value.every(isGood);
// (an object used as a dictionary: any keys, but every value has to be good)
const mapOf = (value, isGood) => isObject(value) && Object.values(value).every(isGood);
const isSeen = seen => isObject(seen) && listOf(seen.rounds, isText) && listOf(seen.games, isText);            // (emptySeen: record.js)
const isSeenRun = entry => isObject(entry) && isText(entry.id) && isCount(entry.reached) && isCount(entry.finished) && typeof entry.over === "boolean";
const isLevel = level => isCount(level) && level <= LEVELS.length;                                             // (run.js)

// For each place in the store: `get` gives what is in it (null: nothing), brought up to date by the file that it belongs to.
// `check` gets what a code has for it and returns what to store, or null if it cannot be used. `empty` goes first there, as
// in readStore, so that a code from an older version of the game gets the starting value of what was added since.
const fromStore = (empty, isGood) => saved => {
  const full = isObject(saved) && saved.version === empty.version ? { ...empty, ...saved } : null;
  return full && isGood(full) ? full : null;
};
const MOVED = {
  [STATS_STORAGE_KEY]: {
    get: () => { refreshStats(); return stats; },
    check: fromStore(emptyStats(), s => isCount(s.undos) && isSeen(s.seen) && mapOf(s.levels, level => isObject(level) &&
      Object.keys(emptyLevelStats()).every(key => key === "best" && level.best === null || (key === "best" || key === "points" ? Number.isInteger(level[key]) : isCount(level[key]))))),
  },
  [ACH_STORAGE_KEY]: {
    get: () => { refreshAchievements(); return achievements; },
    check: fromStore(emptyAchievements(), a => mapOf(a.unlocked, isDate) && isObject(a.counts) && Object.keys(emptyCounts()).every(key => isCount(a.counts[key])) &&
      (a.room === null || isText(a.room)) && isObject(a.seen) && isSeen(a.seen.local) && isSeen(a.seen.online)),
  },
  [RUN_RECORD_KEY]: {
    get: () => { refreshRunRecord(); return runRecord; },
    check: fromStore(emptyRunRecord(), r => listOf(r.seen, isSeenRun) && [r.runs, r.wins, r.tables, r.furthest].every(isCount) &&
      [r.unlocked, r.level, r.levelWon].every(isLevel) && r.level <= r.unlocked && [r.grudge, r.grudgeKnown, r.speedKnown].every(value => typeof value === "boolean") &&
      mapOf(r.rivals, met => isObject(met) && isCount(met.won) && isCount(met.lost) && [null, "won", "lost"].includes(met.last))),
  },
  [RUN_ACH_KEY]: {
    get: () => { refreshRunAchievements(); return runAchievements; },
    check: fromStore(emptyRunAchievements(), a => listOf(a.seen, isSeenRun) && mapOf(a.unlocked, isDate) && isCount(a.wins) && isCount(a.tables) && listOf(a.charms, isText)),
  },
  [CHALLENGES_KEY]: {
    get: () => { refreshChallengesDone(); return challengesDone; },
    check: fromStore(emptyChallengesDone(), c => mapOf(c.done, isDate) && listOf(c.untold, isText) && typeof c.tellEarned === "boolean" && isCount(c.resets)),
  },
  [SETTINGS_STORAGE_KEY]: {                                      // (loadSettings takes only values that it knows)
    get: () => kept(SETTINGS_STORAGE_KEY),
    check: settings => mapOf(settings, isText) ? settings : null,
  },
  // The unfinished games: usableSave (ui_home.js) and checkedSave (game.js) do the same for them
  [GAME_STORAGE_KEY]: { get: () => usableSave(GAME_STORAGE_KEY), check: checkedSave },
  [RUN_STORAGE_KEY]:  { get: () => usableSave(RUN_STORAGE_KEY),  check: checkedSave },
};
// (Not your seat in an online room: whoever had the code could take it.)

/* ---------------------------------------------------------
   The code: "chinchon1:<checksum>:<the stores>"
   --------------------------------------------------------- */
const CODE_START = "chinchon1";
// The form of it, anywhere in what was pasted. (Mail and chat programs may break it into lines: \s is a space or a line break)
const CODE_FORM = new RegExp(`${CODE_START}:([0-9a-z]+):([A-Za-z0-9+/=\\s]+)`);
// Nothing that we store has one of these in it, and without them no text can turn into a piece of the page (HTML)
const MARKUP = /[<>&"'`]/;

// A number that follows from a text, and changes if a letter of it is missing or different (FNV-1a), written with the digits 0-9a-z
function checksum(text) {
  let sum = 2166136261;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 16777619) >>> 0;
  return sum.toString(36);
}

// What is stored here, as an object: key -> what is in it (without what is empty)
function progressHere() {
  const all = Object.entries(MOVED).map(([key, { get }]) => [key, get()]);
  return Object.fromEntries(all.filter(([, value]) => value !== null));
}

// btoa and atob translate between bytes and base64, which has only letters that survive copying. They take the bytes as a text
// with a character for each byte.
function makeCode(progress) {
  const bytes = new TextEncoder().encode(JSON.stringify(progress));
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  const body = btoa(text);
  return `${CODE_START}:${checksum(body)}:${body}`;
}

// The progress in a pasted text, checked and ready to be stored, or null if it is not a code or cannot be used
function readCode(pasted) {
  const [, sum, spaced] = pasted.match(CODE_FORM) || [];
  if (!sum) return null;
  try {
    const body = spaced.replace(/\s/g, "");
    if (checksum(body) !== sum) return null;                     // a part is missing
    const text = new TextDecoder().decode(Uint8Array.from(atob(body), char => char.charCodeAt(0)));
    let clean = true;
    // (the second argument of JSON.parse is called with every key and value in it)
    const progress = JSON.parse(text, (key, value) => {
      if (MARKUP.test(key) || key === "__proto__" || isText(value) && MARKUP.test(value)) clean = false;
      return value;
    });
    if (!clean || !isObject(progress)) return null;
    const result = {};
    for (const [key, { check }] of Object.entries(MOVED)) {
      if (!Object.hasOwn(progress, key)) continue;
      const value = check(progress[key]);
      if (value === null) return null;
      result[key] = value;
    }
    return CHALLENGES_KEY in result && STATS_STORAGE_KEY in result ? result : null;          // (every code has these)
  } catch (err) {
    return null;                                                 // (damaged in some other way)
  }
}

// Put it in the place of what is here. All or nothing: if the browser refuses one (it is full, or stores nothing), the others go
// back to what they were. Returns whether it worked. (Not keep() from ui.js, which would hide that.)
function storeProgress(progress) {
  const put = (key, text) => { if (text === null) shelf().removeItem(shelfKey(key)); else shelf().setItem(shelfKey(key), text); };
  const before = {};
  try {
    for (const key of Object.keys(MOVED)) before[key] = shelf().getItem(shelfKey(key));
    for (const key of Object.keys(MOVED)) put(key, key in progress ? JSON.stringify(progress[key]) : null);
    return true;
  } catch (err) {
    try { for (const [key, text] of Object.entries(before)) put(key, text); } catch (err2) { /* nothing can be stored at all */ }
    return false;
  }
}

/* ---------------------------------------------------------
   The sheet
   --------------------------------------------------------- */
const move = {
  open: false,
  copied: null,       // what became of Copy: null (not pressed yet), "done", or "byHand" (the browser does not let us)
  failed: null,       // the key of the text that says why a code was not taken, or null
  waiting: null,      // progress from a code, while the sheet asks whether to replace yours
};
const MOVED_FLAG = "chinchon-moved";       // sessionStorage: progress was just brought in, and the page loads again

function setMoveOpen(open) {
  Object.assign(move, { open, copied: null, failed: null, waiting: null });
  if (open) state.showSettings = false;    // it opens in place of Settings
  document.getElementById("move-code").value = document.getElementById("move-text").value = "";
  render();
}

// "Classic games: 12 · Tables won in Abuela Takes No Prisoners: 30 · Challenges: 8"
function progressText(progress) {
  const { levels } = progress[STATS_STORAGE_KEY];
  return t("move.summary", {
    games: Object.values(levels).reduce((sum, level) => sum + level.games, 0),
    tables: progress[RUN_RECORD_KEY]?.tables ?? 0,
    challenges: Object.keys(progress[CHALLENGES_KEY].done).length,
  });
}
// Is there anything here that it would be a pity to lose?
const anythingHere = here => Object.values(here[STATS_STORAGE_KEY].levels).length > 0 || Object.keys(here[ACH_STORAGE_KEY].unlocked).length > 0 ||
  here[RUN_RECORD_KEY].seen.length > 0 || Object.keys(here[CHALLENGES_KEY].done).length > 0 || GAME_STORAGE_KEY in here || RUN_STORAGE_KEY in here;

// An icon from before 2027 on an iPhone's home screen: there the page lies under the status bar, so the strip at its top is high
// (#status-strip in style.css). Only a new icon gets rid of the blur, and that is what this sheet is for.
const onOldIcon = () => document.getElementById("status-strip").offsetHeight > 12;

// Called by render()
function renderMove() {
  document.getElementById("move-open").hidden = !home.open;      // (at a table there is a game that is not stored yet)
  if (!home.open) move.open = false;                             // (an online game has begun under it)
  document.getElementById("move-sheet").hidden = !move.open;
  if (!move.open) return;
  document.getElementById("move-icon-note").hidden = !onOldIcon();
  document.getElementById("move-code").hidden = move.copied !== "byHand";
  const copied = document.getElementById("move-copied");
  copied.hidden = move.copied === null;
  copied.textContent = move.copied ? t(`move.copied.${move.copied}`) : "";
  document.getElementById("move-take").disabled = !document.getElementById("move-text").value.trim();
  const error = document.getElementById("move-error");
  error.hidden = move.failed === null;
  error.textContent = move.failed ? t(move.failed) : "";
  document.getElementById("move-in").hidden = move.waiting !== null;
  document.getElementById("move-ask").hidden = move.waiting === null;
  if (move.waiting) {
    document.getElementById("move-theirs").textContent = progressText(move.waiting);
    document.getElementById("move-yours").textContent = progressText(progressHere());
  }
}

// Copy the code. `await` waits for the browser, which may ask you, or refuse.
async function copyCode() {
  const code = makeCode(progressHere()), box = document.getElementById("move-code");
  box.value = code;
  try {
    await navigator.clipboard.writeText(code);                   // (there is none on a page opened from disk: that is an error too)
    move.copied = "done";
  } catch (err) {
    move.copied = "byHand";                                      // show it, all of it selected, to copy by hand
  }
  render();
  if (move.copied === "byHand") { box.focus(); box.select(); }
}

function takeCode() {
  const progress = readCode(document.getElementById("move-text").value);
  move.failed = progress ? null : "move.bad";
  if (progress && anythingHere(progressHere())) {
    move.waiting = progress;
    render();
    document.getElementById("move-no").focus();
  } else if (progress) {
    bringIn(progress);
  } else {
    render();
  }
}

// Store it, and load the page again, so that every file reads its part anew
function bringIn(progress) {
  if (!storeProgress(progress)) {
    Object.assign(move, { waiting: null, failed: "move.full" });
    render();
    return;
  }
  answerTutorialOffer();                                         // (tutorial.js) you know the game
  try { sessionStorage.setItem(MOVED_FLAG, "yes"); } catch (err) { /* then nothing says that it worked, but it did */ }
  location.reload();
}

// Called once by start.js: say so if the page was loaded again for that
function tellMoved() {
  try {
    if (sessionStorage.getItem(MOVED_FLAG) === null) return;
    sessionStorage.removeItem(MOVED_FLAG);
  } catch (err) { return; }
  showThanks("move.done");                                       // (ui_feedback.js)
}

document.getElementById("move-open").addEventListener("click", () => setMoveOpen(true));
document.getElementById("move-close").addEventListener("click", () => setMoveOpen(false));
document.getElementById("move-sheet").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) setMoveOpen(false);          // a click on the dark background
});
document.getElementById("move-copy").addEventListener("click", copyCode);
document.getElementById("move-take").addEventListener("click", takeCode);
document.getElementById("move-text").addEventListener("input", () => { move.failed = null; renderMove(); });
document.getElementById("move-yes").addEventListener("click", () => bringIn(move.waiting));
document.getElementById("move-no").addEventListener("click", () => {
  move.waiting = null;
  render();
  document.getElementById("move-text").focus();
});
