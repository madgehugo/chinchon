/* =========================================================
   native_copy.js: a safe copy of your progress, in the App Store and Google Play apps
   ---------------------------------------------------------
   The game keeps everything in localStorage. In a store app that belongs to the web view, and a phone
   that runs out of room may empty it. So the apps keep a second copy in the phone's own store for small
   things (the "Preferences" plugin, see native.js), which is not cleared like that. It is the same code
   that "Move your progress" makes (ui_move.js), so whatever is read back is checked in the same way.

   The copy is only ever taken out again if this page has never had anything to do with it before
   (COPY_CHECKED_KEY is gone, so localStorage was emptied) and there is no progress here. A Reset leaves
   that mark alone, so an old copy can never undo one.

   Loads after ui_move.js and before start.js, which calls startCopying().
   ========================================================= */

"use strict";

const COPY_KEY = "chinchon-progress";               // its name in the phone's own store
const COPY_CHECKED_KEY = "chinchon-copy-checked";   // localStorage: "1" once we have looked whether there is a copy to take out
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

// Was localStorage emptied since last time? Then put the copy back, and load the page again. Else begin to copy.
async function startCopying() {
  if (!hasPlugin("Preferences")) return;                         // a browser
  let checked = true;
  try { checked = localStorage.getItem(COPY_CHECKED_KEY) !== null; } catch (err) { return; }      // (it stores nothing: nothing to copy either)
  if (!checked && !anythingHere(progressHere())) {
    let found;
    try {
      found = (await callPlugin("Preferences", "get", { key: COPY_KEY })).value;
    } catch (err) {
      return;                                                    // could not look: then do not write over it, and look again next time
    }
    const { progress, failed } = found ? readCode(found, true) : {};
    if (failed === "move.newer") return;                         // (made by a newer version of the app: it will be of use again after an update)
    // (while we waited, you may have begun a game: then that one stays)
    if (progress && anythingHere({ ...progressHere(), ...progress }) && !anythingHere(progressHere())) {
      if (!storeProgress(progress)) return;
      if (!noteChecked()) return;                                // (or it would load again for ever)
      answerTutorialOffer();                                     // (tutorial.js) you know the game
      loadAgain();                                               // (ui_move.js, which then says that your progress is here)
      return;
    }
  }
  if (!noteChecked()) return;
  mayCopy = true;
  copyNow();
}
function noteChecked() {
  try { localStorage.setItem(COPY_CHECKED_KEY, "1"); return true; } catch (err) { return false; }
}
