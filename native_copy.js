/* =========================================================
   native_copy.js: a safe copy of your progress, in the App Store and Google Play apps
   ---------------------------------------------------------
   The game keeps everything in localStorage. In a store app that belongs to the web view, and a phone
   that runs out of room may empty it. So the apps keep a second copy in the phone's own store for small
   things (the "Preferences" plugin, see native.js), which is not cleared like that. It is the same code
   that "Move your progress" makes (ui_move.js), so whatever is read back is checked in the same way.

   Nothing is ever written before we have looked at what is there. COPY_CHECKED_KEY in localStorage says that
   this was done; if it is gone, localStorage was emptied (or this is the first start). Then:
     - no copy, or nothing of use in it: begin to copy;
     - a copy, and no progress here: put it back;
     - a copy, and progress here too (the last time, the copy could not be read, and you went on playing): ask you;
     - the copy cannot be read: leave it alone, copy nothing, and look again at the next start.
   A Reset leaves the mark alone, so an old copy can never undo one.

   Loads after ui_move.js and before start.js, which calls startCopying().
   ========================================================= */

"use strict";

const COPY_KEY = "chinchon-progress";               // its name in the phone's own store
const COPY_CHECKED_KEY = "chinchon-copy-checked";   // localStorage: one of these two, or nothing
const COPY_CHECKED = "1";                           // we have looked at the copy, and it follows what is here
const COPY_ASK = "ask";                             // not yet, and there was a Reset since
const COPY_AFTER_MS = 2000;                         // how long after a change the copy is made (several changes come together)

let mayCopy = false;       // not before we know that there is nothing in the copy that we need
let copyTimer = null;      // the wait before the next copy, or null
let lastCopy = null;       // the code stored last, so that the same one is not stored again

// Called by keep() and forget() (ui.js) whenever something is stored
function copySoon() {
  if (mayCopy && copyTimer === null) copyTimer = setTimeout(copyNow, COPY_AFTER_MS);
}

function copyNow() {
  clearTimeout(copyTimer);
  copyTimer = null;
  if (!mayCopy || progressReplaced()) return;                    // (replaced: the page is about to load again, and copies then)
  const code = makeCode(progressHere());                         // (ui_move.js)
  if (code === lastCopy) return;
  lastCopy = code;
  callPlugin("Preferences", "set", { key: COPY_KEY, value: code }).catch(() => { lastCopy = null; });
}

// What is in the phone's copy: { none }, { progress } checked and ready to be stored, or { failed } (then it must stay as it is)
async function readCopy() {
  let value;
  try { ({ value } = await callPlugin("Preferences", "get", { key: COPY_KEY })); } catch (err) { return { failed: true }; }
  if (value === null) return { none: true };
  if (!isText(value) || value === "") return { failed: true };    // (not an answer that the plugin should give)
  const { progress, failed } = readCode(value, true);
  if (failed === "move.newer") return { failed: true };           // (made by a newer version of the app: of use again after an update)
  // (a store that is not in the copy counts as an empty one, not as what is here)
  const empty = { [ACH_STORAGE_KEY]: emptyAchievements(), [RUN_RECORD_KEY]: emptyRunRecord() };
  return progress && anythingHere({ ...empty, ...progress }) ? { progress } : { none: true };
}

// Called once by start.js
async function startCopying() {
  if (!hasPlugin("Preferences")) return;                         // a browser
  const readMark = () => localStorage.getItem(COPY_CHECKED_KEY);
  let mark;
  try { mark = readMark(); } catch (err) { return; }             // (it stores nothing: nothing to copy either)
  if (mark !== COPY_CHECKED) {
    const found = await readCopy();
    if (found.failed) return;
    mark = readMark();                                           // (again: there may have been a Reset while the phone was reading)
    if (found.progress) {
      if (mark === null && !anythingHere(progressHere())) takeCopy(found.progress);
      // (ui_move.js; at a table, or with a panel open that could cover the question, it waits for the next start)
      else if (home.open && openPanels().length === 0) askAboutCopy(found.progress);
      return;
    }
  }
  beginCopying();
}

// From now on the copy follows what is here
function beginCopying() {
  if (!markCopy(COPY_CHECKED)) return;
  mayCopy = true;
  copyNow();
}

// Put the copy in the place of what is here, and load the page again. Returns whether it worked.
function takeCopy(progress) {
  if (!markCopy(COPY_CHECKED)) return false;                     // (first, or it could load again for ever)
  if (!storeProgress(progress)) { markCopy(null); return false; }
  answerTutorialOffer();                                         // (tutorial.js) you know the game
  loadAgain();                                                   // (ui_move.js, which then says that your progress is here)
  return true;
}

// Called by Reset (record.js). If the copy is still waiting to be looked at, it must not come back by itself any more: you are asked
function noteResetForCopy() {
  if (hasPlugin("Preferences") && !mayCopy) markCopy(COPY_ASK);
}

function markCopy(mark) {
  try {
    if (mark === null) localStorage.removeItem(COPY_CHECKED_KEY); else localStorage.setItem(COPY_CHECKED_KEY, mark);
    return true;
  } catch (err) { return false; }
}
