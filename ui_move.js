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
// (isCount, listOf and the others like them are in game.js, with isSoundSave)
const isDate = value => isText(value) && !Number.isNaN(Date.parse(value));
const isSeen = seen => isObject(seen) && listOf(isText)(seen.rounds) && listOf(isText)(seen.games);            // (emptySeen: record.js)
const isSeenRun = entry => isObject(entry) && isText(entry.id) && isCount(entry.reached) && isCount(entry.finished) && isYesNo(entry.over);
const isOpenLevel = level => isCount(level) && level <= LEVELS.length;                                         // (run.js)
const isLevelStats = level => Object.keys(emptyLevelStats()).every(key =>
  key === "best" ? orNull(Number.isInteger)(level[key]) : key === "points" ? Number.isInteger(level[key]) : isCount(level[key]));

// For each place in the store: `get` gives what is in it (null: nothing), brought up to date by the file that it belongs to.
// `check` gets what a code has for it and returns what to store, or null if it cannot be used. What is missing, because the code
// comes from an older version of the game, gets its starting value: `empty` goes first, as in readStore. `fill` does that deeper down.
const fromStore = (empty, isGood, fill = saved => saved) => saved => {
  if (!isObject(saved) || saved.version !== empty.version) return null;
  const full = fill({ ...empty, ...saved });
  return isGood(full) ? full : null;
};
// The unfinished games: usableSave (ui_home.js) and checkedSave (game.js) bring them up to date
const fromSave = saved => {
  const full = checkedSave(saved);
  return full && isSoundSave(full) ? full : null;
};
const MOVED = {
  [STATS_STORAGE_KEY]: {
    get: () => { refreshStats(); return stats; },
    check: fromStore(emptyStats(), s => isCount(s.undos) && isSeen(s.seen) && mapOf(isLevelStats)(s.levels),
      s => ({ ...s, levels: Object.fromEntries(Object.entries(s.levels).map(([mode, level]) => [mode, { ...emptyLevelStats(), ...level }])) })),
  },
  [ACH_STORAGE_KEY]: {
    // (without the code of the room you last played in: it is nobody else's business)
    get: () => { refreshAchievements(); return { ...achievements, room: null }; },
    check: fromStore(emptyAchievements(), a => mapOf(isDate)(a.unlocked) && mapOf(isCount)(a.counts) && a.room === null && isSeen(a.seen?.local) && isSeen(a.seen?.online),
      a => ({ ...a, counts: { ...emptyCounts(), ...a.counts } })),
  },
  [RUN_RECORD_KEY]: {
    get: () => { refreshRunRecord(); return runRecord; },
    check: fromStore(emptyRunRecord(), r => listOf(isSeenRun)(r.seen) && [r.runs, r.wins, r.tables, r.furthest].every(isCount) &&
      [r.unlocked, r.level, r.levelWon].every(isOpenLevel) && r.level <= r.unlocked && [r.grudge, r.grudgeKnown, r.speedKnown].every(isYesNo) &&
      mapOf(met => isObject(met) && isCount(met.won) && isCount(met.lost) && [null, "won", "lost"].includes(met.last))(r.rivals)),
  },
  [RUN_ACH_KEY]: {
    get: () => { refreshRunAchievements(); return runAchievements; },
    check: fromStore(emptyRunAchievements(), a => listOf(isSeenRun)(a.seen) && mapOf(isDate)(a.unlocked) && isCount(a.wins) && isCount(a.tables) && listOf(isText)(a.charms)),
  },
  [CHALLENGES_KEY]: {
    get: () => { refreshChallengesDone(); return challengesDone; },
    check: fromStore(emptyChallengesDone(), c => mapOf(isDate)(c.done) && listOf(isText)(c.untold) && isYesNo(c.tellEarned) && isCount(c.resets) && c.resets < 1e6),
  },
  [SETTINGS_STORAGE_KEY]: {                                      // (loadSettings takes only values that it knows)
    get: () => kept(SETTINGS_STORAGE_KEY),
    check: settings => mapOf(isText)(settings) ? settings : null,
  },
  [GAME_STORAGE_KEY]: { get: () => usableSave(GAME_STORAGE_KEY), check: fromSave },
  [RUN_STORAGE_KEY]:  { get: () => usableSave(RUN_STORAGE_KEY),  check: fromSave },
};
// (Not your seat in an online room: whoever had the code could take it.)

/* ---------------------------------------------------------
   The code: "chinchon1:<checksum>:<length>:<the stores>"
   --------------------------------------------------------- */
const CODE_START = "chinchon1";
const CODE_HEAD = new RegExp(`${CODE_START}:([0-9a-z]+):([0-9]+):`, "gi");           // (g: find all, i: capitals or not)
const LONGEST_CODE = 200_000;              // characters; a real one has about 10,000. A huge one could fill the browser's store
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
  const bytes = new TextEncoder().encode(JSON.stringify({ saveVersion: SAVE_VERSION, ...progress }));
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  const body = btoa(text);
  return `${CODE_START}:${checksum(body)}:${body.length}:${body}`;
}

// What the code in a pasted text holds, not checked yet, or null if there is no complete one. There may be other text around it, and mail
// programs break it into lines or put "> " before each: so skip every character that is not of base64, and then take as many as it had.
// With several codes in the text (pasted twice, or a new one after an old one) the last complete one counts.
function decode(pasted) {
  for (const head of [...pasted.matchAll(CODE_HEAD)].reverse()) {
    const length = Number(head[2]);
    if (length > LONGEST_CODE) continue;
    const body = pasted.slice(head.index + head[0].length).replace(/[^A-Za-z0-9+/=]/g, "").slice(0, length);
    if (checksum(body) !== head[1].toLowerCase()) continue;      // a part is missing
    try {
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body), char => char.charCodeAt(0))));
    } catch (err) { /* damaged in some other way */ }
  }
  return null;
}

// Is there no text in `value`, at any depth, that could do harm on the page?
const isClean = value => isText(value) ? !MARKUP.test(value)
  : typeof value !== "object" || value === null || Object.entries(value).every(([key, inside]) => key !== "__proto__" && !MARKUP.test(key) && isClean(inside));

// Read a pasted text: { progress }, checked and ready to be stored, or { failed }, the key of the text that says why not.
// With `inPart`, for the safe copy of the store apps, a part that cannot be used (an unfinished game that is too old, for instance) is left
// out, and the rest still counts. Nobody can copy that one again, as they can a code.
function readCode(pasted, inPart = false) {
  const found = decode(pasted), bad = { failed: "move.bad" };
  if (!isObject(found)) return bad;
  if (found.saveVersion > SAVE_VERSION) return { failed: "move.newer" };                     // (an icon that has not been updated yet)
  try {
    if (!inPart && !isClean(found)) return bad;
    const progress = inPart ? { [CHALLENGES_KEY]: emptyChallengesDone(), [STATS_STORAGE_KEY]: emptyStats() } : {};
    for (const [key, { check }] of Object.entries(MOVED)) {
      if (!Object.hasOwn(found, key)) continue;
      let good = null;
      try { good = isClean(found[key]) ? check(found[key]) : null; } catch (err) { /* so odd that the check fell over it */ }
      if (good !== null) progress[key] = good;
      else if (!inPart) return bad;
    }
    return CHALLENGES_KEY in progress && STATS_STORAGE_KEY in progress ? { progress } : bad;    // (every code has these)
  } catch (err) {
    return bad;                                                  // (so odd that a check fell over it)
  }
}

// The challenges that come must win from what is remembered here: another tab, and the run in it, would put theirs back. To them it has to look
// like a reset (run_record.js), so count one more than either side had. The run that comes along knows of it, or it would forget its challenges.
function asLatest(progress) {
  const theirs = progress[CHALLENGES_KEY], saved = progress[RUN_STORAGE_KEY];
  refreshChallengesDone();
  const resets = Math.max(theirs.resets, challengesDone.resets) + 1;
  const result = { ...progress, [CHALLENGES_KEY]: { ...theirs, resets } };
  // (a run from before their last reset stays behind, and forgets as it should)
  if (saved?.run && saved.run.feats.resets >= theirs.resets) {
    result[RUN_STORAGE_KEY] = { ...saved, run: { ...saved.run, feats: { ...saved.run.feats, resets } } };
  }
  return result;
}

// Put it in the place of what is here. All or nothing: if the browser refuses one (it is full, or stores nothing), the others go
// back to what they were. Returns whether it worked. (Not keep() from ui.js, which would hide that.)
function storeProgress(progress) {
  const put = (key, text) => { if (text === null) shelf().removeItem(shelfKey(key)); else shelf().setItem(shelfKey(key), text); };
  const before = {}, after = asLatest(progress), keys = [...Object.keys(MOVED), MOVED_IN_KEY], now = Date.now();
  try {
    for (const key of keys) before[key] = shelf().getItem(shelfKey(key));
    // Other tabs must know first (MOVED_IN_KEY in ui.js): they see each of these as it is stored, and would answer with something of their own.
    // And once more at the end, for one that loaded again so fast that it read only a part.
    put(MOVED_IN_KEY, String(now));
    for (const key of Object.keys(MOVED)) put(key, key in after ? JSON.stringify(after[key]) : null);
    put(MOVED_IN_KEY, String(now + 1));
    return true;
  } catch (err) {
    // (first make room: the old texts fitted together, but one of them may not fit beside what is there of the new ones)
    try {
      for (const key of Object.keys(before)) put(key, null);
      for (const [key, text] of Object.entries(before)) put(key, text);
    } catch (err2) { /* nothing can be stored at all */ }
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
  fromCopy: false,    // ...that progress comes from the phone's safe copy (native_copy.js), and the sheet only asks this
};
const MOVED_FLAG = "chinchon-moved";       // sessionStorage: progress was just brought in, and the page loads again (loadAgain)

function setMoveOpen(open) {
  Object.assign(move, { open, copied: null, failed: null, waiting: null, fromCopy: false });
  if (open) state.showSettings = false;    // it opens in place of Settings
  document.getElementById("move-code").value = document.getElementById("move-text").value = "";
  render();
}

// The games in `progress` that are not finished, as on the title screen (gameToContinue, runToContinue in ui_home.js): [Classic game, run]
function unfinished(progress) {
  const game = progress[GAME_STORAGE_KEY], run = progress[RUN_STORAGE_KEY];
  return [game && !game.gameOver ? game : null, run?.run && !runIsOver(run.run) ? run : null];
}
// "Classic games: 12 · Tables won in Abuela Takes No Prisoners: 30 · Challenges: 8 · Unfinished: Classic, round 2; ..."
function progressText(progress) {
  const { levels } = progress[STATS_STORAGE_KEY], [game, run] = unfinished(progress);
  const open = [game && t("home.classicAt", { n: game.round }), run && t("home.runAt", { n: run.run.table, total: TABLES.length })].filter(Boolean);
  const done = t("move.summary", {
    games: Object.values(levels).reduce((sum, level) => sum + level.games, 0),
    tables: progress[RUN_RECORD_KEY]?.tables ?? 0,
    challenges: Object.keys(progress[CHALLENGES_KEY].done).length,
  });
  return open.length ? `${done} · ${t("move.unfinished", { what: open.join("; ") })}` : done;
}
// Is there anything here that it would be a pity to lose?
const anythingHere = here => Object.values(here[ACH_STORAGE_KEY].counts).some(count => count > 0) || Object.keys(here[STATS_STORAGE_KEY].levels).length > 0 ||
  Object.keys(here[ACH_STORAGE_KEY].unlocked).length > 0 || here[RUN_RECORD_KEY].seen.length > 0 ||
  Object.keys(here[CHALLENGES_KEY].done).length > 0 || unfinished(here).some(Boolean);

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
  for (const id of ["move-give", "move-in-title"]) document.getElementById(id).hidden = move.fromCopy;
  document.getElementById("move-title").textContent = t(move.fromCopy ? "copy.title" : "move.open");
  document.getElementById("move-ask-text").textContent = t(move.fromCopy ? "copy.ask" : "move.ask");
  document.getElementById("move-theirs-title").textContent = t(move.fromCopy ? "copy.theirs" : "move.theirs");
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
  const { progress, failed = null } = readCode(document.getElementById("move-text").value);
  move.failed = failed;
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

// There is progress here, and other progress in the phone's safe copy: which one counts? (startCopying in native_copy.js)
function askAboutCopy(progress) {
  setMoveOpen(true);
  Object.assign(move, { waiting: progress, fromCopy: true });
  render();
  document.getElementById("move-no").focus();
}

// Store it, and load the page again, so that every file reads its part anew
function bringIn(progress) {
  if (!storeProgress(progress)) {
    Object.assign(move, { waiting: null, failed: "move.full" });
    render();
    return;
  }
  answerTutorialOffer();                                         // (tutorial.js) you know the game
  loadAgain();
}

// What start.js has to know to put the page back where it was: was it in an online room, or had it left the game of one for the title
// screen? (The seat is stored for all tabs, so a page that was not in the room would else take it.) And was the sheet to join one open, with your name and a code?
function loadAgain() {
  const noted = { inRoom: Boolean(online.code), resting: online.resting, joining: state.showOnline, name: document.getElementById("online-name").value,
                  code: online.code ? "" : document.getElementById("online-code").value };
  try { sessionStorage.setItem(MOVED_FLAG, JSON.stringify(noted)); } catch (err) { /* then nothing says that it worked, but it did */ }
  location.reload();
}

// Called once by start.js: if the page was loaded again for that, say so, and return what loadAgain noted. Else null.
function tellMoved() {
  let noted = null;
  try {
    noted = JSON.parse(sessionStorage.getItem(MOVED_FLAG));
    sessionStorage.removeItem(MOVED_FLAG);
  } catch (err) { /* nothing noted */ }
  if (noted) showThanks("move.done");                            // (ui_feedback.js)
  return noted;
}

// Another tab brought progress in: what is on this page belongs to what was there before, so load it again too. The browser tells us with
// "storage", or we see it when this tab is back on the screen, if it had been put to sleep.
window.addEventListener("storage", (e) => { if (e.key === shelfKey(MOVED_IN_KEY) && progressReplaced()) loadAgain(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && progressReplaced()) loadAgain(); });

document.getElementById("move-open").addEventListener("click", () => setMoveOpen(true));
document.getElementById("move-close").addEventListener("click", () => setMoveOpen(false));
document.getElementById("move-sheet").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) setMoveOpen(false);          // a click on the dark background
});
document.getElementById("move-copy").addEventListener("click", copyCode);
document.getElementById("move-take").addEventListener("click", takeCode);
document.getElementById("move-text").addEventListener("input", () => { move.failed = null; renderMove(); });
document.getElementById("move-yes").addEventListener("click", () => {
  if (!move.fromCopy) bringIn(move.waiting);
  else if (!takeCopy(move.waiting)) setMoveOpen(false);          // (native_copy.js; nothing has changed then, and the next start asks again)
});
document.getElementById("move-no").addEventListener("click", () => {
  if (move.fromCopy) { setMoveOpen(false); beginCopying(); return; }
  move.waiting = null;
  render();
  document.getElementById("move-text").select();                 // (selected: pasting another code replaces it)
});
