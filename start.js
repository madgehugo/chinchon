/* =========================================================
   start.js: runs once when the page loads, after every other file
   ---------------------------------------------------------
   Opens the title screen, rejoins an online room, offers the tutorial, and sets
   up the installed app (service worker) and the store app (Capacitor). It is the
   last <script>, so everything the other files define already exists.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   START: run once when the page loads
   --------------------------------------------------------- */
// The self-tests (tests.js) run only while developing: opened from disk (as the browser
// tests do), from this computer, or with ?test in the address. Players are spared the work.
// (Not in the store app: its address is "localhost" too, whoever's phone it is on.)
const DEVELOPING = !NATIVE_APP && (ON_THIS_COMPUTER || new URLSearchParams(location.search).has("test"));       // (native.js, ui.js)
if (DEVELOPING && typeof runSelfTests === "function") runSelfTests();   // results in the console (F12)
if (TRYING) console.info(`?unlocks=${TRYING}: only for trying things out. Nothing here touches your own games and records.`);
// The dropdowns with few choices are drawn as buttons (ui.js); by now ui_online.js has made its copies too
document.querySelectorAll("select.segmented").forEach(makeSegments);
popChallenges(challengesDone.untold);      // (ui_run.js) challenges done just before the page was closed last time
const movedIn = tellMoved();       // (ui_move.js) after progress was brought in from somewhere else
openHome();                // (ui_home.js) the title screen, with last visit's settings (or the defaults written in index.html)

// The Hints panel (a <details>, see renderAnalysis) starts unfolded where there is room for it
document.getElementById("analysis").open = window.matchMedia("(min-width: 721px) and (min-height: 501px)").matches;

// Online: your nickname from last time; back into the room you were in (a reload, or the
// app was closed); or, opened from a shared link (?room=K7QF), the join form with its code.
// With both, the old room comes first (you may be in the middle of its game); if it turns out
// to be gone, net.js opens the join form (online.invite).
try { document.getElementById("online-name").value = localStorage.getItem(NAME_STORAGE_KEY) || ""; } catch (err) { /* fine */ }
if (movedIn?.name) document.getElementById("online-name").value = movedIn.name;      // (`?.` gives undefined if movedIn is null: a normal visit)
if (!movedIn || movedIn.inRoom) resumeRoom(movedIn?.resting);
// (a store app gets its link in another way, below, and keeps the code in `movedIn` when it has to load again)
const linkedRoom = (new URLSearchParams(location.search).get("room") || (movedIn?.joining && movedIn.code) || "").toUpperCase().slice(0, 4);
if (linkedRoom && serverUrl() && (!movedIn || movedIn.joining)) {      // (not if you had closed the form before the page loaded again)
  document.getElementById("online-code").value = linkedRoom;
  if (online.code) online.invite = linkedRoom; else setOnlineOpen(true);
}
// A first visit (no saved settings or game, no run ever played, not opened from a room link): offer the
// tutorial. (runRecord.seen, in run_record.js, lists the runs counted, and a reset keeps it.)
if (!readSavedGame(GAME_STORAGE_KEY) && runRecord.seen.length === 0 && !linkedRoom && !online.code) offerTutorial();

// The licences of what the store apps are built with (in Help) are for the apps only: the web page has no such parts
if (NATIVE_APP) {
  const licences = document.getElementById("help-licences");
  licences.hidden = false;
  // (the file is inside the app, so this works offline; it is read when somebody unfolds them for the first time)
  licences.addEventListener("toggle", async () => {
    licences.querySelector("pre").textContent = await (await fetch("licences.txt")).text();
  }, { once: true });
}

// Offline play once the game is installed on a phone: register sw.js, the "service
// worker" (a script the browser keeps running in the background that answers the
// page's file requests, from a saved copy when there is no network). Browsers allow
// one only on https:// or localhost, so this is skipped when the game is opened
// from disk (file://), and in the store app, whose files are on the phone already.
// Inside some embeds it can still fail; that is fine, the game just has no offline
// copy. (.catch on a promise = what to do if it fails.)
if ("serviceWorker" in navigator && !NATIVE_APP &&
    (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* no offline copy; fine */ });
}

// In the store app: a second copy of your progress, in case the phone empties the web view's store (native_copy.js)
startCopying();

// In the store app: what the phone tells the game, through the native "App" plugin (see native.js)
if (hasPlugin("App")) {
  // "pause": the app went to the background. Android's web view does not always report
  // that to the page (no visibilitychange), so save here too.
  window.Capacitor.addListener("App", "pause", () => { saveGame(); copyNow(); });             // (native_copy.js)
  // Opened with a link to a room (https://chinchongame.app/r/K7QF), also while it was running already
  window.Capacitor.addListener("App", "appUrlOpen", ({ url }) => followLink(url));            // (ui_online.js)
  // Android's back button: close the open panel, as Escape does; with none open, go from the table to
  // the title screen, and from there out of the app (the default would be to go back a page, and the
  // game has only one).
  if (window.Capacitor.getPlatform() === "android") {
    window.Capacitor.addListener("App", "backButton", () => {
      if (!goBackOne()) window.Capacitor.nativeCallback("App", "exitApp", {});        // (ui.js, which does the same in a browser)
    });
  }
}
