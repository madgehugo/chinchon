/* =========================================================
   ui_run.js: the screens of "Abuela Takes No Prisoners"
   ---------------------------------------------------------
   The run itself is in run.js (state.run), and what it counts for in run_record.js. Here is what
   you see of it:
     - the run screen (#run), which takes the table's place between two tables: the next rival, the
       choice of a charm, or the end of the run;
     - at the table: the charms you own and the rival's special rule, under the two names, and the
       panel that explains them (#run-info); a button for each charm that is a move of yours;
     - the record and the achievements of this mode, in the Scores sheet.
   The title screen's part (Continue, New game) is in ui_home.js.

   A table that is won or lost shows its round results first, as in Classic. Their button leads on to
   the run screen: runView.movedOn remembers that you pressed it.

   Loads after ui_home.js; what it uses of achievements.js and run_record.js is only used later.
   ========================================================= */

"use strict";

// How this screen behaves, so not part of `state` (like closing mode)
const runView = {
  movedOn: false,      // the table is over: have you left its results for the run screen?
  picked: null,        // the charm you have tapped, before you take it
  infoOpen: false,     // is the panel about the charms and the rival open?
  giving: null,        // "swap" or "steal": you are choosing which card to give away for that charm
  digging: false,      // Rummage: is the panel with the last few discards open?
};

// An emoji for each charm, like the achievements have
const CHARM_ICONS = {
  openDoor: "🚪", cleanSweep: "🧹", lightFigures: "🪶", roundTrip: "🔁",
  luckySeven: "🍀", heavyHand: "✊", earlyBird: "🐦", umbrella: "☂️",
  tipJar: "💰", handsOff: "🔒", headStart: "🏁", littleChinchon: "⭐",
  secondLook: "👀", peephole: "🔍", switcheroo: "🪄", rummage: "🗑️",
  stickyFingers: "🧤", siesta: "😴", freshHand: "🃏", ordago: "🎲",
};

/* ---------------------------------------------------------
   Words for charms and rivals
   --------------------------------------------------------- */
const rivalName = id => t(`rival.${id}`);
const charmName = id => t(`charm.${id}.name`);
// Its text, with the number from the rule it changes (each charm changes one: CHARMS in run.js)
const charmText = id => t(`charm.${id}.text`, { n: Object.values(CHARMS[id])[0], depth: DIG_DEPTH });

// What the rival says: "intro" when you meet, "loses" or "wins" when the table is over
const rivalLine = moment => t(`rival.${currentRival().id}.${moment}`);

// What is special about a rival's rules, one text per rule. `short`: the few words that fit under
// their name at the table.
const rivalRules = (rival, short = false) =>
  Object.entries(rival.rules).map(([rule, n]) => t(`rivalRule.${rule}${short ? ".short" : ""}`, { n }));

const tableOf = run => t("run.tableOf", { n: run.table, total: RIVALS.length });      // "Table 3 of 6"

/* ---------------------------------------------------------
   The run screen
   --------------------------------------------------------- */
// Does the run screen take the table's place at the moment?
function runScreenOpen() {
  if (home.open || !state.run) return false;
  return state.run.phase === "rival" || (state.run.phase !== "playing" && runView.movedOn);
}

// Show the run screen from its top, with the keyboard's focus (and a screen reader) on its heading
function showRunScreen() {
  render();
  window.scrollTo(0, 0);
  document.getElementById("run-heading").focus();
}

// A new run, from the title screen or from the end of the last one
function startRun() {
  const old = runToContinue();                    // (ui_home.js)
  if (old) giveUpRun(old.run);                    // (run_record.js; the title screen has asked)
  if (home.open) closeHome();
  tutorialOffered = false;
  runView.movedOn = false;
  newRun();                                       // (run.js)
  showRunScreen();
}

// From the results of a table that is over to what comes next
function leaveResults() {
  if (!state.run || !state.gameOver) return;
  runView.movedOn = true;
  runView.picked = null;
  state.showResults = false;
  showRunScreen();
}

// The gold button: sit down at the table, take the charm you picked, or start again
function runGo() {
  const phase = state.run.phase;
  if (phase === "rival") {
    // The table was set behind this screen. Forget that, so that the cards are dealt before your eyes.
    animSeen.deals = null;                        // (effects.js)
    document.activeElement.blur();                // (so that Enter does not press this button again)
    startTable();
    window.scrollTo(0, 0);
  } else if (phase === "charm") {
    if (!chooseCharm(runView.picked)) return;
    runView.movedOn = false;
    runView.picked = null;
    showRunScreen();
  } else {
    startRun();
  }
}

// Draw the run screen (called by render() on every redraw, also at the table)
function renderRun() {
  const open = runScreenOpen();
  document.getElementById("run").hidden = !open;
  renderRunInfo();
  renderRunRecords();
  renderDig();
  if (!open) return;

  const run = state.run, rival = currentRival(), phase = run.phase;
  const texts = {
    rival: { heading: rivalName(rival.id), line: t("run.limit", { n: rulesFor(0).scoreLimit }), go: t("run.sitDown") },
    charm: { heading: t("run.choose"), line: t("run.chooseLine", { rival: rivalName(rival.id) }), go: t("run.take") },
    won:   { heading: t("run.won"),  line: t("run.wonLine", { total: RIVALS.length }), go: t("run.new") },
    lost:  { heading: t("run.lost"), line: t("run.lostLine", { rival: rivalName(rival.id), n: run.table, total: RIVALS.length }), go: t("run.new") },
  }[phase];
  document.getElementById("run-table").textContent = phase === "rival" ? tableOf(run) : t("mode.run");
  document.getElementById("run-heading").textContent = texts.heading;
  document.getElementById("run-line").textContent = texts.line;

  // What the rival says when you meet. (What they say after the table is in its results: renderGameOverBanner in ui.js)
  const quote = document.getElementById("run-quote");
  quote.hidden = phase !== "rival";
  quote.firstElementChild.textContent = phase === "rival" ? rivalLine("intro") : "";

  // The rival's special rule, before you play against it
  const rule = document.getElementById("run-rule");
  const rules = rivalRules(rival);
  rule.hidden = phase !== "rival";
  rule.textContent = rules.length ? rules.join(" ") : t("run.noRule");
  rule.classList.toggle("special", rules.length > 0);

  // The charms to choose from: a tap picks one, and the gold button takes it (there is no way back)
  const offer = document.getElementById("run-offer");
  offer.hidden = phase !== "charm";
  offer.replaceChildren(...(phase === "charm" ? run.offer : []).map(offeredCharm));

  // What the start of this table (a charm collected) or the end of the run unlocked
  const unlocked = document.getElementById("run-unlocked");
  const fresh = phase === "charm" ? "" : unlockedText(runUnlockedLabels());          // (its results said it already)
  unlocked.hidden = !fresh;
  unlocked.textContent = fresh;

  document.getElementById("run-charms").hidden = run.charms.length === 0;
  document.getElementById("run-chips").replaceChildren(...run.charms.map(charmChip));

  const go = document.getElementById("run-go");
  go.textContent = texts.go;
  go.disabled = phase === "charm" && runView.picked === null;
}

// An element with a class and, optionally, a text
function makeElement(tag, className, text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

// The icon, name and text of a charm, inside `box`
function fillCharm(box, id) {
  const icon = makeElement("span", "charm-icon", CHARM_ICONS[id]);
  icon.setAttribute("aria-hidden", "true");
  box.append(icon, makeElement("span", "charm-name", charmName(id)), makeElement("span", "charm-text", charmText(id)));
  return box;
}

function offeredCharm(id) {
  const button = fillCharm(makeElement("button", "charm secondary"), id);
  button.dataset.charm = id;
  button.setAttribute("aria-pressed", String(runView.picked === id));       // (style.css draws the ring from this)
  button.addEventListener("click", () => {
    runView.picked = id;
    render();
    document.querySelector(`#run-offer [data-charm="${id}"]`).focus();       // (render made new buttons)
  });
  return button;
}

// A charm you own, in short. A tap opens the panel that explains them all.
function charmChip(id) {
  const chip = makeElement("button", "charm-chip secondary", `${CHARM_ICONS[id]}\u00a0${charmName(id)}`);
  chip.title = charmText(id);
  chip.addEventListener("click", () => setRunInfoOpen(true));
  return chip;
}

document.getElementById("run-go").addEventListener("click", runGo);
document.getElementById("run-title").addEventListener("click", leaveTable);              // (ui_home.js; it saves the run)
document.getElementById("res-run").addEventListener("click", leaveResults);

/* ---------------------------------------------------------
   At the table
   --------------------------------------------------------- */
// What goes under a player's name in a run: your charms as icons, or the rival's rule in a few words.
// It is a button, so that the keyboard reaches it; for a finger the whole name will do (see below).
function seatRunHtml(p) {
  const text = p === 0 ? state.run.charms.map(id => CHARM_ICONS[id]).join("\u200a")      // (\u200a: a hair's width of space)
                       : rivalRules(currentRival(), true).join(" · ");
  if (!text) return "";
  const label = p === 0 ? t("run.yourCharms") : t("run.ruleOf", { rival: playerName(p) });
  return `<button class="seat-more${p === 0 ? " icons" : ""}" title="${label}" aria-label="${label}">${text}</button>`;
}
// (one listener on the whole table, because the names are rebuilt on every render)
document.getElementById("table").addEventListener("click", (e) => {
  if (state.run && e.target.closest(".seat-name")) setRunInfoOpen(true);
});

function setRunInfoOpen(open) {
  runView.infoOpen = open;
  render();
  // (closed: let go of its button, or a key like Enter would still go to it)
  if (open) document.getElementById("run-info-close").focus(); else document.activeElement.blur();
}

// The panel that explains your charms and the rival's rule
function renderRunInfo() {
  if (!state.run) runView.infoOpen = false;
  document.getElementById("run-info").hidden = !runView.infoOpen;
  if (!runView.infoOpen) return;
  const { charms } = state.run, rival = currentRival();
  document.getElementById("run-info-table").textContent = tableOf(state.run);
  const list = document.getElementById("run-info-charms");
  list.replaceChildren(...charms.map(id => fillCharm(makeElement("li", "charm"), id)));
  document.getElementById("run-info-none").hidden = charms.length > 0;
  document.getElementById("run-info-rival").textContent = rivalName(rival.id);
  document.getElementById("run-info-rule").textContent = rivalRules(rival).join(" ") || t("run.noRule");
}
document.getElementById("run-info-close").addEventListener("click", () => setRunInfoOpen(false));
document.getElementById("run-info").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) setRunInfoOpen(false);   // a click on the dark background
});

// ---- The charms that are moves of yours (CHARM_MOVES in run.js) ----
// Each has a button, made once, here. It is there all through the round if you own the charm, and greyed
// out when it cannot be used, so that the other buttons never move.
const charmOfMove = name => charmIds().find(id => CHARM_MOVES[name].rule in CHARMS[id]);
for (const name of Object.keys(CHARM_MOVES)) {
  const button = makeElement("button", "secondary icon");
  button.id = `${name}-btn`;                        // "redraw-btn", "peek-btn"...
  const icon = makeElement("span", "btn-emoji", CHARM_ICONS[charmOfMove(name)]);
  icon.setAttribute("aria-hidden", "true");
  button.append(icon, makeElement("span", "btn-word"));
  button.addEventListener("click", () => {
    pressCharm(name);
    button.blur();                                  // (it may be greyed out now: see undo-btn in ui.js)
  });
  document.getElementById("charm-btns").append(button);
}

function renderCharmButtons() {
  if (runView.giving && !mayPlayCharm(0, runView.giving)) runView.giving = null;     // (the moment has passed)
  let shown = 0;
  for (const [name, { rule }] of Object.entries(CHARM_MOVES)) {
    const button = document.getElementById(`${name}-btn`), id = charmOfMove(name);
    button.hidden = !state.run || rulesFor(0)[rule] === 0;
    if (button.hidden) continue;
    shown++;
    button.disabled = !mayPlayCharm(0, name) || state.closing;
    button.setAttribute("aria-pressed", String(runView.giving === name));
    button.setAttribute("aria-label", charmName(id));
    button.title = `${charmName(id)}: ${charmText(id)}`;
    button.querySelector(".btn-word").textContent = charmName(id);
  }
  const box = document.getElementById("charm-btns");
  box.hidden = shown === 0 || state.phase === "roundOver";
  box.dataset.count = shown;                        // (style.css: one button beside Sort and Close, more on a row of their own)
}

// A press on one of them. Two of the moves first ask which card you give away, and one which discard you take.
function pressCharm(name) {
  if (CHARM_NEEDS_CARD.includes(name)) runView.giving = runView.giving === name ? null : name;    // (a second press cancels)
  else if (name === "dig") runView.digging = true;
  else { runView.giving = null; act(name); return; }
  render();
  if (runView.digging) document.querySelector("#dig-cards button").focus();
}
const CHARM_NEEDS_CARD = ["swap", "steal"];

// Which move are you choosing a card for (null: none)? renderHand (ui.js) then makes your cards do this.
const givingFor = () => runView.giving && mayPlayCharm(0, runView.giving) ? runView.giving : null;
function giveCard(card) {
  const name = runView.giving;
  runView.giving = null;
  act(name, cardKey(card));
}

// The panel of Rummage: the discards you can reach, the top one last. (Taking that one is an ordinary draw,
// and leaves the charm for later.)
function renderDig() {
  if (!state.run || !mayPlayCharm(0, "dig")) runView.digging = false;
  document.getElementById("dig").hidden = !runView.digging;
  if (!runView.digging) return;
  const cards = diggableCards();
  document.getElementById("dig-cards").replaceChildren(...cards.map((card, i) => {
    const button = makeElement("button", "dig-card");
    button.append(createCardElement(card, true));
    button.setAttribute("aria-label", t("card.title", { value: card.value, suit: card.suit, fig: card.value }));
    button.addEventListener("click", () => {
      setDigOpen(false);
      if (i === cards.length - 1) act("draw", "discard"); else act("dig", cardKey(card));
    });
    return button;
  }));
}
function setDigOpen(open) {
  runView.digging = open;
  render();
}
document.getElementById("dig-cancel").addEventListener("click", () => setDigOpen(false));
document.getElementById("dig").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) setDigOpen(false);       // a click on the dark background
});

// What the rules of a run did to somebody's points in a round, as short texts for the results
// (`d`: their entry of state.roundDetail)
function pointNotes(d) {
  const { closer } = state.roundResult, notes = [];
  if (d.penalty) notes.push(t(whoKey("res.penalty", closer), { n: d.penalty, who: closer }));
  if (d.shield) notes.push(t("res.charm", { n: d.shield, charm: charmName("umbrella") }));
  if (d.discount) notes.push(t("res.charm", { n: d.discount, charm: charmName("tipJar") }));
  if (state.stakes > 1 && !d.chinchon) notes.push(t("res.stakes", { n: state.stakes, charm: charmName("ordago") }));
  return notes;
}

// The words on the button that leads from a finished table to the run screen
const leaveResultsText = () => t(state.run.phase === "charm" ? "run.choose" : "run.seeEnd");

/* ---------------------------------------------------------
   The record and the achievements, in the Scores sheet
   ---------------------------------------------------------
   At a table the sheet shows those of the mode you are playing; on the title screen, both.
   --------------------------------------------------------- */
// What the last table unlocked, as "🍷 Regular" (runJustUnlocked: run_record.js)
const runUnlockedLabels = () =>
  RUN_ACHIEVEMENTS.filter(a => runJustUnlocked.includes(a.id)).map(a => achLabel(a, "runAch"));

function renderRunRecords() {
  const both = home.open;
  document.getElementById("records-classic").hidden = !both;                 // (the heading: only needed with both)
  for (const id of ["record", "achievements"]) document.getElementById(id).hidden = Boolean(state.run);
  document.getElementById("run-records").hidden = !(both || state.run);
  if (!state.showScores || !(both || state.run)) return;

  const r = runRecord, played = r.furthest > 0;
  document.getElementById("run-record-body").innerHTML = !played ? t("runRecord.none") :
    `<table><tr><th>${t("runRecord.won")}</th><th>${t("runRecord.tables")}</th><th>${t("runRecord.furthest")}</th></tr>` +
    `<tr><td>${r.wins} / ${r.runs}</td><td>${r.tables}</td><td>${r.furthest} / ${RIVALS.length}</td></tr></table>`;
  document.getElementById("run-record-reset").hidden = !played;

  const a = runAchievements, done = RUN_ACHIEVEMENTS.filter(x => x.id in a.unlocked).length;
  document.getElementById("run-ach-title").textContent = t("ach.title", { n: done, total: RUN_ACHIEVEMENTS.length });
  document.getElementById("run-ach-reset").hidden = done === 0 && a.tables === 0;
  document.getElementById("run-ach-list").replaceChildren(...RUN_ACHIEVEMENTS.map(x =>
    achievementItem(x, a.unlocked[x.id], x.count ? x.count(a) : 0, "runAch")));
}

// The two Reset buttons ask first, with a bar in the sheet. `name` is the start of their ids.
function wireRunReset(name, reset) {
  const bar = document.getElementById(`${name}-confirm`);
  document.getElementById(`${name}-reset`).addEventListener("click", () => { bar.hidden = false; });
  document.getElementById(`${name}-no`).addEventListener("click", () => { bar.hidden = true; });
  document.getElementById(`${name}-yes`).addEventListener("click", () => { bar.hidden = true; reset(); render(); });
}
wireRunReset("run-record", () => resetRunRecord());           // (run_record.js, which loads after this file)
wireRunReset("run-ach", () => resetRunAchievements());
