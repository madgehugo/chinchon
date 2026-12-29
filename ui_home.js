/* =========================================================
   ui_home.js: the title screen
   ---------------------------------------------------------
   What you see when the game opens: Continue, New game, Play with friends, your records, Settings
   and Help. ("home" in the code, because renderTitle in ui_online.js is about the browser tab.)

   The page shows either the title screen or the table, never both: home.open says which, and
   render() (ui.js) draws only that one. While the title screen is open
     - no game is in `state`: it holds your settings, ready for a new game (openHome loads them).
       The game you left is in localStorage, and Continue reads it from there;
     - so nothing is dealt, no CPU timer runs, and saveGame() must do nothing: it would put this
       empty table over your game.
   `home` belongs to this screen, like closing mode, so it is not part of `state`.

   Loads after ui_feedback.js; start.js opens the title screen when the page loads.
   ========================================================= */

"use strict";

const home = {
  open: true,          // the title screen (true) or the table (false)?
  step: "title",       // one of HOME_STEPS
  optionsOpen: false,  // step "classic": are the settings unfolded?
};

// The steps, and which one Back leads to. Each is an element "home-<step>" in index.html.
const HOME_STEPS = {
  title:   null,                               // the menu
  modes:   "title",                            // New game: which one?
  classic: "modes",                            // a new Classic game, with its settings
  run:     "modes",                            // a new run: at which level, and is it all right to end the unfinished one?
};

// The cards fanned out over the title: one of each suit
const HOME_FAN = [{ value: 1, suit: "oros" }, { value: 12, suit: "copas" }, { value: 11, suit: "espadas" }, { value: 10, suit: "bastos" }];

/* ---------------------------------------------------------
   From the table to the title screen and back
   --------------------------------------------------------- */

// Show the title screen in place of the table. This SAVES NOTHING: whoever calls it has saved the
// game on the table, or knows that it is not one to keep (an online game, the tutorial's round).
function openHome() {
  clearTimeout(state.timer);                      // no CPU plays behind the title screen
  state.timer = null;
  if (pendingChange) closeConfirm(false);         // (ui.js) an open "Start a new game?" counts as no
  home.open = true;
  home.step = "title";
  state.showSettings = state.showHelp = state.showScores = state.showOnline = state.showResults = false;
  state.closing = false;
  undoQuestion = null;
  runView.movedOn = runView.infoOpen = false;     // (ui_run.js)
  forgetMoves();                                  // (game.js)
  hideToast();
  stopFireworks();                                // (effects.js)
  state.numPlayers = loadSettings() + 1;          // from here on, `state` is your settings
  syncSettingDropdowns();
  render();
}

// The table takes the title screen's place. The caller puts a game on it, and draws it.
function closeHome() {
  home.open = false;
  document.activeElement.blur();                  // (the button you pressed is gone: Enter must not press it again)
  window.scrollTo(0, 0);
}

// The button in the table's top bar (and Android's back button, start.js). Your game is saved;
// an online game goes on without you, so that one asks first.
function leaveTable() {
  if (online.playing) { askToLeave(true); return; }
  if (tutorial.active) quitTutorial();            // (tutorial.js; a game of yours was saved when it began)
  else saveGame();
  openHome();
  focusHeading();
}

let leaveAsked = false;          // is the bar "Go to the title screen? Your seat is kept" (#home-ask) open?
function askToLeave(open) {
  leaveAsked = open;
  render();
  if (open) document.getElementById("home-ask").scrollIntoView({ block: "nearest" });   // (on a small phone it is below the screen)
}
document.getElementById("home-btn").addEventListener("click", leaveTable);
document.getElementById("home-no").addEventListener("click", () => askToLeave(false));
document.getElementById("home-yes").addEventListener("click", () => {
  restOnline();                                   // (net.js) lets go of the connection, and keeps the seat
  openHome();
  focusHeading();
});

/* ---------------------------------------------------------
   The menu
   --------------------------------------------------------- */

// The game saved under `key` if this version of the game can load it, else null
function usableSave(key) {
  const saved = upgradeSave(readSavedGame(key));  // (game.js, ui.js)
  return isValidSave(saved) ? saved : null;
}
// The saved Classic game if there is one to go on with, else null
function gameToContinue() {
  const saved = usableSave(GAME_STORAGE_KEY);
  return saved && !saved.gameOver ? saved : null;
}
// The same for the saved run. (A table that is over is not the end of it: a charm may be waiting.)
function runToContinue() {
  const saved = usableSave(RUN_STORAGE_KEY);
  return saved && saved.run && !runIsOver(saved.run) ? saved : null;
}

// Go on with the game saved under `key`
function continueGame(key) {
  // (it may be gone meanwhile, for instance finished in another tab)
  if (!(key === RUN_STORAGE_KEY ? runToContinue() : gameToContinue())) { render(); return; }
  closeHome();
  loadGame(key);
  syncSettingDropdowns();
  resumeTurn();                                   // (game.js; it draws the table)
}

// Start a new Classic game with your settings, which are in `state` already (openHome)
function startClassic() {
  closeHome();
  tutorialOffered = false;                        // (you know enough to play; Help still has the tutorial)
  newGame();
  saveGame();
}

// A new run: at once, unless it would end an unfinished one or you have a level to choose
function chooseRun() {
  if (runToContinue() || runRecord.unlocked > 0) showStep("run"); else startRun();          // (ui_run.js)
}

function showStep(step) {
  home.step = step;
  home.optionsOpen = false;
  render();
  window.scrollTo(0, 0);
  focusHeading();
}
// Escape, Android's back button and Back: one step back. False if you are at the menu already.
function homeBack() {
  if (home.step === "title") return false;
  showStep(HOME_STEPS[home.step]);
  return true;
}
// Move the keyboard's focus (and a screen reader) to the top of what just appeared
function focusHeading() {
  document.getElementById(home.step === "title" ? "home-heading" : `home-${home.step}-heading`).focus();
}

/* ---------------------------------------------------------
   Drawing it (called by render() on every redraw, also at the table)
   --------------------------------------------------------- */
function renderHome() {
  if (!online.playing) leaveAsked = false;
  document.getElementById("home-ask").hidden = !leaveAsked;
  document.getElementById("home").hidden = !home.open;

  // The Game settings are in the page only once. They move into the step for a new game while that is
  // open, and back into the Settings sheet at the table. (append moves an element that is already in the page.)
  const choosing = home.open && home.step === "classic";
  const settings = document.getElementById("game-settings");
  const place = document.getElementById(choosing ? "home-options" : "settings-game");
  if (settings.parentNode !== place) place.append(settings);
  if (!home.open) return;

  for (const step of Object.keys(HOME_STEPS)) document.getElementById(`home-${step}`).hidden = home.step !== step;
  const game = gameToContinue(), run = runToContinue();
  if (home.step === "title") renderMenu(game, run);
  if (home.step === "classic") renderClassicStep(game);
  if (home.step === "run") renderRunStep(run);
}

// A new run: how strict La Abuela is, once there is a choice, and a warning if it ends an unfinished one
function renderRunStep(run) {
  const { unlocked, level } = runRecord;                          // (run_record.js)
  document.getElementById("home-run-levels").hidden = unlocked === 0;
  document.getElementById("level-buttons").replaceChildren(...Array.from({ length: LEVELS.length + 1 }, (_, n) => {
    const button = makeElement("button", "", n === 0 ? t("strict.none") : n <= unlocked ? String(n) : "🔒");      // (ui_run.js)
    button.dataset.level = n;
    button.disabled = n > unlocked;
    button.setAttribute("aria-pressed", String(n === level));
    button.setAttribute("aria-label", n === 0 ? t("strict.none") : levelName(n));
    button.addEventListener("click", () => {
      chooseLevel(n);
      render();
      document.querySelector(`#level-buttons [data-level="${n}"]`).focus();       // (render made new buttons)
    });
    return button;
  }));
  // Everything that holds at this level, the newest first. The whole list, because each level keeps what the ones before it brought.
  const rules = Array.from({ length: level }, (_, i) => levelText(level - i));
  document.getElementById("level-rules").replaceChildren(...(rules.length ? rules : [t("strict.none.text")]).map(text => makeElement("li", "", `${text} `)));      // (the space: in low windows they follow each other)

  document.getElementById("home-run-replaces").hidden = document.getElementById("home-run-keep").hidden = !run;
  if (run) document.getElementById("home-run-replaces").textContent = t("home.replacesRun", { n: run.run.table, total: TABLES.length });
}

function renderMenu(game, run) {
  // The fan of cards (redrawn only when the language changes, because the figures have names)
  const fan = document.getElementById("home-fan");
  if (fan.dataset.lang !== currentLang) {
    fan.dataset.lang = currentLang;
    fan.replaceChildren(...HOME_FAN.map(card => createCardElement(card, true)));
  }

  // The room you are in comes first
  const room = document.getElementById("home-room");
  room.hidden = !online.code;
  if (online.code) {
    room.querySelector(".home-main").textContent = t("home.room", { code: online.code });
    room.querySelector(".home-sub").textContent =
      online.resting ? t("home.roomResting") : online.connection === "open" ? t("home.roomOpen") : t("online.connecting");
  }

  // Continue, once for each mode with an unfinished game, the latest first
  const resume = document.getElementById("home-continue"), resumeRun = document.getElementById("home-continue-run");
  resume.hidden = !game;
  if (game) resume.querySelector(".home-sub").textContent = t("home.classicAt", { n: game.round });
  resumeRun.hidden = !run;
  if (run) resumeRun.querySelector(".home-sub").textContent = t("home.runAt", { n: run.run.table, total: TABLES.length });
  const runFirst = Boolean(run && !(game && (game.savedAt ?? 0) > (run.savedAt ?? 0)));   // (saves from before savedAt are the oldest)
  const [first, second] = runFirst ? [resumeRun, resume] : [resume, resumeRun];
  if (first.nextElementSibling !== second) second.before(first);
  // One gold button: the first thing you would want to press (on a first visit, the tutorial's)
  document.getElementById("home-new").classList.toggle("secondary", Boolean(game || run || online.code || tutorialOffered));
  first.classList.toggle("secondary", Boolean(online.code));
  second.classList.add("secondary");
  document.getElementById("home-friends").hidden = !serverUrl() || Boolean(online.code);
}

// A new Classic game: how it will be played, and a warning if it replaces an unfinished one
function renderClassicStep(game) {
  document.getElementById("home-summary").textContent =
    [plural("home.cpus", state.numPlayers - 1), t(`level.${state.cpuMode}`), t(`set.deck.${DECK_SIZE}`)].join(" · ");
  document.getElementById("home-change").setAttribute("aria-expanded", String(home.optionsOpen));
  document.getElementById("home-options").hidden = !home.optionsOpen;
  const replaces = Boolean(game && gameInProgress(game));          // (ui.js; a deal nobody has played in is no loss)
  const note = document.getElementById("home-replaces");
  note.hidden = !replaces;
  if (replaces) note.textContent = t("home.replaces", { n: game.round });
  document.getElementById("home-keep").hidden = !replaces;
}

// Back into the room you are in. The sheet (ui_online.js) connects again if need be and says how that
// is going, until the room's game takes its place; with no game yet, it shows who is in the room.
document.getElementById("home-room").addEventListener("click", openOnlineSheet);
document.getElementById("home-continue").addEventListener("click", () => continueGame(GAME_STORAGE_KEY));
document.getElementById("home-continue-run").addEventListener("click", () => continueGame(RUN_STORAGE_KEY));
document.getElementById("home-new").addEventListener("click", () => showStep("modes"));
document.getElementById("mode-classic").addEventListener("click", () => showStep("classic"));
document.getElementById("mode-run").addEventListener("click", chooseRun);
document.getElementById("home-friends").addEventListener("click", openOnlineSheet);
document.getElementById("home-records").addEventListener("click", () => setScoresOpen(true));
document.getElementById("home-settings").addEventListener("click", () => setSettingsOpen(true));
document.getElementById("home-help").addEventListener("click", () => setHelpOpen(true));
document.querySelectorAll(".home-back").forEach(button => button.addEventListener("click", homeBack));
for (const id of ["home-keep", "home-run-keep"]) document.getElementById(id).addEventListener("click", () => showStep("title"));
document.getElementById("home-run-start").addEventListener("click", () => startRun());
document.getElementById("home-start").addEventListener("click", startClassic);
document.getElementById("home-change").addEventListener("click", () => {
  home.optionsOpen = !home.optionsOpen;
  render();
});
