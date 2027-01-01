/* =========================================================
   ui_run.js: the screens of "Abuela Takes No Prisoners"
   ---------------------------------------------------------
   The run itself is in run.js (state.run), and what it counts for in run_record.js. Here is what
   you see of it:
     - the run screen (#run), which takes the table's place between two tables: the next rival, the
       choice of a charm (and what a grudge does to it), or the end of the run (with La Abuela proud of you, if you beat her);
     - at the table: the charms you own and the rival's special rule, under the two names, and the
       panel that explains them (#run-info); a button for each charm that is a move of yours;
     - the challenges, and what they unlock: suggested on the introduction of the first rival, said in the
       results and at the end of the run, and listed with the record and the achievements in the Scores sheet.
   The title screen's part (Continue, New game) is in ui_home.js.

   A table that is won or lost shows its round results first, as in Classic. Their button leads on to
   the run screen: runView.movedOn remembers that you pressed it.

   The faces of the rivals are in portraits.js.
   Loads after ui_home.js and portraits.js; what it uses of achievements.js and run_record.js is only used later.
   ========================================================= */

"use strict";

// How this screen behaves, so not part of `state` (like closing mode)
const runView = {
  movedOn: false,      // the table is over: have you left its results for the run screen?
  picked: null,        // the charm you have tapped, before you take it
  infoOpen: false,     // is the panel about the charms and the rival open?
  giving: null,        // "swap" or "steal": you are choosing which card to give away for that charm
  digging: false,      // Rummage: is the panel with the last few discards open?
  tookSpeed: false,    // have you just used the choice in the tip about the speed? It stays open until you sit down
  spentAt: -Infinity,  // when you last spent a grudge (performance.now(), in milliseconds)
};

// An emoji for each charm, like the achievements have
const CHARM_ICONS = {
  openDoor: "🚪", cleanSweep: "🧹", lightFigures: "🪶", roundTrip: "🔁",
  luckySeven: "🍀", heavyHand: "✊", earlyBird: "🐦", umbrella: "☂️",
  tipJar: "💰", handsOff: "🔒", headStart: "🏁", littleChinchon: "⭐",
  secondLook: "👀", peephole: "🔍", switcheroo: "🪄", rummage: "🗑️",
  stickyFingers: "🧤", siesta: "😴", freshHand: "🃏", ordago: "🎲", pot: "🏺",
};

/* ---------------------------------------------------------
   Words for charms and rivals
   --------------------------------------------------------- */
const rivalName = id => t(`rival.${id}`);
const charmName = id => t(`charm.${id}.name`);
// Its text, with the number from the rule it changes (each charm changes one, only The Pot two: CHARMS in run.js)
const charmText = id => t(`charm.${id}.text`, { n: Object.values(CHARMS[id])[0], most: CHARMS[id].potMax, depth: DIG_DEPTH });

const PAIR_ICON = "🔗";
// What a pair of charms does, with the number from its rule (PAIRS in run.js)
const pairText = id => t(`pair.${id}.text`, { n: Object.values(PAIRS[id].rules)[0] });
const capital = text => text[0].toUpperCase() + text.slice(1);
// The pair that a charm belongs to (undefined: none)
const pairOf = charm => Object.keys(PAIRS).find(id => PAIRS[id].charms.includes(charm));
const partnerOf = charm => PAIRS[pairOf(charm)].charms.find(other => other !== charm);
// What a level adds to those below it, in a sentence (LEVELS in run.js)
const levelText = level => t(`strict.${level}`, { n: Object.values(LEVELS[level - 1])[0] });

// What the rival says when the table is over: "loses" or "wins"
const rivalLine = moment => t(`rival.${currentRival().id}.${moment}`);
// The same as HTML. Gilbert barks, and what he means by it follows in brackets: style.css makes that part smaller.
const spoken = line => escapeHtml(line).replace(/(\([^()]*\))$/, '<span class="meaning">$1</span>');

// What is special about a rival's rules (`rival`: from rivalAt), one text per rule. What they have learned starts with the
// name of whom they have it from. `kind` picks a variant of the text: ".short" is the few words that fit under their name at
// the table, and ".learned" is for a rule whose own text says "he", when somebody else has it. The variant ".one" is for the number 1.
// Not every rule has every variant: the first that there is in this list is taken.
// (freeCloseScore has no text of its own: it is the `score` in the one of freeClosePoints.)
const ruleTexts = (rules, kind = "") =>
  Object.entries(rules).filter(([rule]) => rule !== "freeCloseScore")
    .map(([rule, n]) => {
      const key = `rivalRule.${rule}`, variants = [...(n === 1 ? [`${key}${kind}.one`] : []), `${key}${kind}`, key];
      return t(variants.find(variant => variant in STRINGS.en), { n, inWords: n, score: rules.freeCloseScore ?? DEFAULT_RULES.freeCloseScore });
    });
const rivalRules = ({ own, learned }) =>
  [...ruleTexts(own), ...learned.map(({ from, rules }) => t("run.learned", { rival: rivalName(from), rule: ruleTexts(rules, ".learned").join(" ") }))];
const shortRules = rival => ruleTexts(rival.rules, ".short").join(" · ");
// The same as one text. (style.css keeps the line breaks: white-space)
const rivalRulesText = rival => rivalRules(rival).join("\n") || t("run.noRule");

// The face of the rival at the table (a mood of FACES in portraits.js). La Abuela does not let you see
// that she is glad when you beat her: that comes on the run screen (celebrateRun).
function rivalMood() {
  if (!state.gameOver || outcomeHidden()) return "calm";         // (effects.js: not before the points have been counted)
  if (state.winner !== 0) return "happy";
  return currentRival().id === BOSS ? "calm" : "sad";
}
const rivalFace = (className, mood = rivalMood()) => portraitHtml(currentRival().id, mood, className);

// The rivals remember you (runRecord.rivals: run_record.js). When you meet again, whoever beat you the
// last time is in high spirits, and whoever lost to you sulks. This gives the line and the face for it.
function meeting(rival) {
  const last = runRecord.rivals[rival.id]?.last;             // (?. : undefined if you have never met)
  const line = { lost: "again", won: "sulk" }[last] ?? "intro";
  const mood = { lost: "happy", won: rival.id === BOSS ? "calm" : "sad" }[last] ?? "calm";
  return { line: rivalLine(line), mood };
}

const levelName = level => t("strict.level", { n: level });                             // "Level 2"
// "Table 3 of 6", and the level if it is not the usual one
const tableOf = run => t("run.tableOf", { n: run.table, total: TABLES.length }) + (run.level ? ` · ${levelName(run.level)}` : "");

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

// Have you unlocked Grudge? (run_record.js)
const grudgeUnlocked = () => isChallengeDone("grudge");

// A new run, from the title screen or from the end of the last one
function startRun(level = runRecord.level) {
  // With the switch on the screen, the run is played as it says. The functions below read the record again, and another tab
  // may have changed it, so ask first. With no switch here, the last choice counts, wherever it was made.
  const seesSwitch = grudgePlace() === "home-grudge";
  if (!seesSwitch) refreshRunRecord();            // (run_record.js)
  const wanted = runRecord.grudge;
  if (seesSwitch) noteGrudgeKnown();              // (run_record.js)
  const old = runToContinue();                    // (ui_home.js)
  if (old) giveUpRun(old.run);                    // (run_record.js; the title screen has asked)
  // What the challenges have unlocked by now, also those of the run just given up and of another tab
  refreshChallengesDone();                        // (run_record.js)
  const pool = unlockedCharms(Object.keys(challengesDone.done)), grudgeOpen = grudgeUnlocked();      // (run.js)
  if (home.open) closeHome();
  tutorialOffered = false;
  runView.movedOn = false;
  newRun(undefined, level, { pool, grudgeOpen, grudge: grudgeOpen && wanted, resets: challengesDone.resets });       // (run.js; undefined: any seed)
  showRunScreen();
}

// From the results of a table that is over to what comes next
function leaveResults() {
  if (!state.run || !state.gameOver || justCounted()) return;        // (ui_score.js: the second tap of a double tap)
  stopFireworks();                                // (effects.js) those of a Chinchón at the table; La Abuela's are still to come
  runView.movedOn = true;
  runView.picked = null;
  state.showResults = false;
  showRunScreen();
  if (state.run.phase === "won") celebrateRun();
}

// You beat La Abuela. For a moment she looks at you as she always does. Then her face changes, and the
// hearts, the music and the fireworks begin. The face and the hearts are animations in style.css, which
// wait for as long as this too (--proud-after, set in renderRunPortrait).
const PROUD_AFTER_MS = 1400;
function celebrateRun() {
  playSound("proud");                             // (sound.js; it waits by itself)
  const { id } = state.run;
  setTimeout(() => {
    if (runScreenOpen() && state.run.id === id) launchFireworks();        // (effects.js; you may have left already)
  }, PROUD_AFTER_MS);
}

// The gold button: sit down at the table, take the charm you picked, or start again
function runGo() {
  const phase = state.run.phase;
  if (phase === "rival") {
    if (grudgePlace()) noteGrudgeKnown();         // (run_record.js)
    if (tellsEarned()) noteEarnedTold();
    if (speedTipOpen()) noteSpeedKnown();         // (run_record.js)
    runView.tookSpeed = false;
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
  } else if (phase === "won") {                   // there is a level to choose now
    leaveTable();                                 // (ui_home.js)
    showStep("run");
  } else {
    startRun(state.run.level);
  }
}

// What the end of a run won says: the level that comes after it, if there is one
function wonLine(run) {
  if (run.level === LEVELS.length) return t("strict.done");
  return `${t("strict.open", { n: run.level + 1 })} ${levelText(run.level + 1)}`;
}

// Draw the run screen (called by render() on every redraw, also at the table)
function renderRun() {
  const open = runScreenOpen();
  document.getElementById("run").hidden = !open;
  renderRunInfo();
  renderRunRecords();
  renderDig();
  renderGrudgeChoice();
  renderSpeedTip();
  fitScreen("home-run");
  if (!open) return;

  const run = state.run, rival = currentRival(), phase = run.phase;
  document.getElementById("run").dataset.phase = phase;                    // (for style.css)
  const texts = {
    rival: { heading: rivalName(rival.id), line: t("run.limit", { n: rulesFor(0).scoreLimit }), go: t("run.sitDown") },
    charm: { heading: t("run.choose"), line: t("run.chooseLine", { rival: rivalName(rival.id) }), go: t("run.take") },
    won:   { heading: t("run.won"),  line: wonLine(run), go: t("run.new") },
    lost:  { heading: t("run.lost"), line: t("run.lostLine", { rival: rivalName(rival.id), n: run.table, total: TABLES.length }), go: t("run.new") },
  }[phase];
  document.getElementById("run-table").textContent = phase === "rival" ? tableOf(run) :
    [t("mode.run"), ...(run.level ? [levelName(run.level)] : [])].join(" · ");
  document.getElementById("run-heading").textContent = texts.heading;
  document.getElementById("run-line").textContent = texts.line;

  // Who it is about, and what they say: when you meet, and La Abuela once more when you have beaten her.
  // (What they say after any other table is in its results: renderGameOverBanner in ui.js)
  renderRunPortrait(run, rival);
  const line = phase === "rival" ? meeting(rival).line : phase === "won" ? proudLine(run) : "";
  const quote = document.getElementById("run-quote");
  quote.hidden = !line;
  quote.firstElementChild.innerHTML = spoken(line);

  // The special rule of the rival you are about to play. While you choose a charm that is the next one, with
  // their face and name, so that you can choose the charm that helps against them.
  const next = phase === "charm" ? rivalAt(run, run.table + 1) : rival;
  const rule = document.getElementById("run-rule"), special = rivalRules(next).length > 0;
  rule.hidden = phase !== "rival" && phase !== "charm";
  rule.classList.toggle("special", special);
  document.getElementById("run-rule-text").textContent = rivalRulesText(next);
  // (the same in a few words: style.css shows this one instead where there is little room)
  document.getElementById("run-rule-short").textContent = phase === "charm" ? shortRules(next) || t("run.noRule") : "";
  document.getElementById("run-next").hidden = phase !== "charm";
  document.getElementById("run-next").textContent = t("run.next", { rival: rivalName(next.id) });
  const face = document.getElementById("run-next-face");
  face.hidden = phase !== "charm";
  face.innerHTML = phase === "charm" ? portraitHtml(next.id, meeting(next).mood) : "";

  // The charms to choose from: a tap picks one, and the gold button takes it (there is no way back)
  const offer = document.getElementById("run-offer");
  offer.hidden = phase !== "charm";
  offer.replaceChildren(...(phase === "charm" ? run.offer : []).map(offeredCharm));

  // Other charms, for a grudge (nothing shows if you have none)
  const spend = document.getElementById("grudge-spend");
  spend.hidden = phase !== "charm" || !run.grudges;
  spend.disabled = !maySpendGrudge(run);                                   // (run.js: too few other charms are left)
  spend.textContent = `${GRUDGE_ICON}\u00a0${t("grudge.spend", { n: run.grudges })}`;

  // From level 4 on, La Abuela takes a charm of yours away
  const taken = document.getElementById("run-confiscated");
  taken.hidden = phase !== "rival" || !run.confiscated;
  if (run.confiscated) taken.textContent = t("run.confiscated", { charm: `${CHARM_ICONS[run.confiscated]}\u00a0${charmName(run.confiscated)}` });

  // What the start of this table (a charm collected) or the end of the run unlocked
  const unlocked = document.getElementById("run-unlocked");
  const fresh = phase === "charm" ? "" : unlockedText(runUnlockedLabels());          // (its results said it already)
  unlocked.hidden = !fresh;
  unlocked.textContent = fresh;
  renderChallengeTips(run);

  document.getElementById("run-charms").hidden = run.charms.length === 0;
  document.getElementById("run-chips").replaceChildren(...run.charms.map(charmChip));

  const go = document.getElementById("run-go");
  go.textContent = texts.go;
  go.disabled = phase === "charm" && runView.picked === null;
  fitScreen("run");
}

// How many lines the texts take depends on the font, and that on the device. So if the screen turns out
// higher than the window, it gets the class "tight" (style.css), which leaves out what you can do without.
// (`id`: of the run screen, or of the choice of a level, on the title screen)
function fitScreen(id) {
  const screen = document.getElementById(id), page = document.documentElement;
  screen.classList.remove("tight");
  if (!screen.hidden && page.scrollHeight > page.clientHeight) screen.classList.add("tight");      // (reading scrollHeight makes the browser lay out the page now)
}
window.addEventListener("resize", () => { fitScreen("run"); fitScreen("home-run"); });              // (also when a phone is turned)

// The portrait on the run screen. It is only made anew when it is about something else, because making it
// starts its animations again and render() is called for any small change.
const HEARTS = 8;                                 // how many rise beside La Abuela, over and over
function renderRunPortrait(run, rival) {
  const box = document.getElementById("run-portrait"), beaten = document.getElementById("run-beaten");
  box.hidden = run.phase === "charm";             // (the charms need the room)
  beaten.hidden = run.phase !== "won";
  const mood = run.phase === "rival" ? meeting(rival).mood : rivalMood();
  const shows = [run.id, run.phase, rival.id, mood, currentLang].join(" ");
  if (box.hidden || box.dataset.shows === shows) return;
  box.dataset.shows = shows;
  if (run.phase !== "won") {
    box.innerHTML = rivalFace("", mood);
    return;
  }
  // Two pictures on top of each other: the stern one disappears after a moment (style.css)
  document.getElementById("run").style.setProperty("--proud-after", `${PROUD_AFTER_MS}ms`);
  const hearts = Array.from({ length: HEARTS }, (_, i) =>
    `<img class="heart" src="${heartUrl()}" alt="" style="left:${i % 2 ? 100 - 3 * i : 3 * i}%;--turn:${(i * 3) % HEARTS}">`);     // (left and right in turn, not over her face)
  box.innerHTML = portraitHtml(rival.id, "proud", "", t("run.proudFace")) + portraitHtml(rival.id, "calm", "before") + hearts.join("");
  document.getElementById("run-faces").innerHTML =
    run.rivals.slice(0, -1).map(id => portraitHtml(id, "happy", "", rivalName(id))).join("");
}

// What La Abuela says when you have won: something special the first time, and after that one of the others
const PROUD_LINES = 4;
const proudLine = run => t(`run.proud.${runRecord.wins <= 1 ? 1 : 2 + run.seed % (PROUD_LINES - 1)}`);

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
// ...and a line about its pair, under that
const addPairLine = (box, text) => box.append(makeElement("span", "charm-pair", text));

function offeredCharm(id) {
  const button = fillCharm(makeElement("button", "charm secondary"), id);
  button.dataset.charm = id;
  // Would it complete a pair with a charm you own?
  const pair = pairOf(id);
  if (pair && pairsIn([...state.run.charms, id]).includes(pair)) {
    addPairLine(button, `${PAIR_ICON}\u00a0${t("pair.with", { charm: charmName(partnerOf(id)) })} ${pairText(pair)}`);
  }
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
  const taken = id === state.run.confiscated;
  const chip = makeElement("button", `charm-chip secondary${taken ? " taken" : ""}`, CHARM_ICONS[id]);
  chip.append(makeElement("span", "chip-name", `\u00a0${charmName(id)}`));     // (style.css leaves it out where there is no room)
  chip.setAttribute("aria-label", charmName(id) + (taken ? ` (${t("run.taken")})` : ""));
  chip.title = charmText(id);
  chip.addEventListener("click", () => setRunInfoOpen(true));
  return chip;
}

document.getElementById("run-go").addEventListener("click", runGo);
document.getElementById("run-title").addEventListener("click", leaveTable);              // (ui_home.js; it saves the run)
document.getElementById("res-run").addEventListener("click", leaveResults);

/* ---------------------------------------------------------
   A tip: the rivals can play faster
   ---------------------------------------------------------
   The Speed setting is easy to miss. So once, when you have played a few tables at the normal speed, the introduction
   of a rival has the choice on it. It goes when you sit down, whatever you chose. Not with the first rival or La Abuela,
   whose screens are full enough.
   --------------------------------------------------------- */
const SPEED_TIP_AFTER = 4;                        // tables played to the end, in all your runs
function speedTipOpen() {
  if (!runScreenOpen() || state.run.phase !== "rival" || state.run.table === 1 || state.run.table === TABLES.length) return false;
  if (runView.tookSpeed) return true;             // (it must not disappear under your finger when you choose)
  return !fastRuns && !runRecord.speedKnown && tablesPlayed() >= SPEED_TIP_AFTER;           // (run_record.js)
}
function renderSpeedTip() {
  document.getElementById("run-speed-tip").hidden = !speedTipOpen();
  document.getElementById("run-speed-too").value = fastRuns ? "fast" : "normal";            // (game.js)
}
document.getElementById("run-speed-too").addEventListener("change", (e) => {
  runView.tookSpeed = true;
  noteSpeedKnown();                               // (run_record.js) it will not come again, also if the page is closed now
  chooseSpeed(e.target.value);                    // (ui.js)
});

/* ---------------------------------------------------------
   Grudge (section 3 of run.js)
   --------------------------------------------------------- */
const GRUDGE_ICON = "😤";

// Where the switch for it belongs at the moment (the id of an element), or null for nowhere. It goes with the choice
// of the level. Whoever has no level to choose yet, or started a run past that screen and has never seen the
// switch, finds it on the introduction of the first rival.
function grudgePlace() {
  const levels = runRecord.unlocked > 0;
  if (home.open) return home.step === "run" && levels && grudgeUnlocked() ? "home-grudge" : null;
  return runScreenOpen() && maySwitchGrudge(state.run) && !(levels && runRecord.grudgeKnown) ? "run-grudge" : null;
}

function renderGrudgeChoice() {
  const place = grudgePlace(), choice = document.getElementById("grudge-choice");
  for (const id of ["home-grudge", "run-grudge"]) document.getElementById(id).hidden = id !== place;
  if (!place) return;
  const box = document.getElementById(place);
  if (choice.parentNode !== box) box.append(choice);                       // (append moves it there)
  // (on the title screen it says how your next run will be played; on the introduction, how this one is)
  const on = home.open ? runRecord.grudge : state.run.grudges !== null;
  document.getElementById("grudge").value = on ? "on" : "off";
  // The explanation is for the first time only. (Later it is in the panel about your charms.)
  const text = document.getElementById("grudge-text");
  text.hidden = runRecord.grudgeKnown;
  text.textContent = t("grudge.text", { n: BIG_ROUND });
}
document.getElementById("grudge").addEventListener("change", (e) => {
  const on = e.target.value === "on";
  chooseGrudge(on);                               // (run_record.js) for the runs to come...
  if (runScreenOpen() && switchGrudge(on)) saveGame();                     // ...and this one, if it has not begun yet
  render();
});

// Spend one: other charms on offer. It is saved at once, so that there is no way back to the old offer.
document.getElementById("grudge-spend").addEventListener("click", () => {
  if (!spendGrudge()) return;
  runView.spentAt = performance.now();
  runView.picked = null;
  saveGame();                                     // (ui.js)
  playSound("charm");
  render();
  document.querySelector("#run-offer button").focus({ preventScroll: true });        // (the button may be gone)
});

// Then the buttons have moved under your finger. The second tap of a double tap must not spend another one, or land on
// the way to the title screen, so for a moment no button here does anything. (`capture: true`: before the button's own click)
const DOUBLE_TAP_MS = 500;
document.getElementById("run").addEventListener("click", (e) => {
  if (performance.now() - runView.spentAt < DOUBLE_TAP_MS) e.stopPropagation();
}, { capture: true });

// What the results of a round say about it (ui.js): the grudge it earned you, or that you hold as many as you can.
// Not when it is no use any more: at the last table, or when the run is lost.
function grudgeNote() {
  if (!state.run || state.run.grudges === null || state.run.table === TABLES.length || runIsOver(state.run) || yourRoundPoints() < BIG_ROUND) return "";
  return `${GRUDGE_ICON} ${t("grudge.earned", { n: state.run.grudges, max: MOST_GRUDGES })}`;
}

/* ---------------------------------------------------------
   The challenges (challenges.js), and what they unlock (run_record.js)
   ---------------------------------------------------------
   The id of a challenge is that of its reward: a charm, or "grudge".
   --------------------------------------------------------- */
const rewardName = id => id === "grudge" ? t("grudge.name") : charmName(id);
const rewardIcon = id => id === "grudge" ? GRUDGE_ICON : CHARM_ICONS[id];
const rewardText = id => id === "grudge" ? t("grudge.text", { n: BIG_ROUND }) : charmText(id);
// "🏺 The Pot · 😤 Grudge" (\u00a0 keeps an icon and its name on one line)
const rewardList = ids => ids.map(id => `${rewardIcon(id)}\u00a0${rewardName(id)}`).join(" · ");
const challengeName = id => t(`challenge.${id}.name`);
// What to do for it, with the numbers that challenges.js goes by
const challengeText = id => t(`challenge.${id}.desc`, { goal: CHALLENGES[id].goal, big: BIG_ROUND, low: LOW_CLOSE, nap: NAP_POINTS });

// These have just been done: a pop-up for each (achievements.js)
function popChallenges(ids) {
  unlockPops.push(...ids.map(id => ({ group: "challenge", icon: rewardIcon(id), title: "challenge.pop", name: `challenge.${id}.name`, reward: id })));
}

// The line in the results of the round that did it, for whoever missed the pop-up. Not before its points have been counted.
function renderChallengeLine() {
  const line = document.getElementById("results-challenges"), { round, ids } = challengesJustDone;       // (run_record.js)
  line.hidden = ids.length === 0 || round !== roundKey() || countingPoints();                            // (ui_score.js)
  line.textContent = line.hidden ? "" :
    `${plural("challenge.done", ids.length, { what: ids.map(challengeName).join(" · ") })} ${t("challenge.nextRun", { what: rewardList(ids) })}`;
}

// On the introduction of the first rival: a few challenges to try in this run. They follow from its seed, so they stay the same.
const TIPS = 2;
const atFirstRival = () => runScreenOpen() && state.run.phase === "rival" && state.run.table === 1;
const challengeTips = run => shuffle(challengesLeft(), makeSeededRandom(run.seed)).slice(0, TIPS);
// Whoever played before is told once that charms are earned now. (Not in a run from then, which goes on with all of its charms.)
const tellsEarned = () => atFirstRival() && challengesDone.tellEarned &&
  state.run.pool.every(id => STARTING_CHARMS.includes(id) || isChallengeDone(id));

function renderChallengeTips(run) {
  document.getElementById("run-earned").hidden = !tellsEarned();
  document.getElementById("run-earned").textContent = t("challenge.earned", { n: STARTING_CHARMS.length });

  const tips = atFirstRival() ? challengeTips(run) : [];
  document.getElementById("run-tips").hidden = tips.length === 0;
  document.getElementById("run-tips-list").replaceChildren(...tips.map(id => {
    const item = makeElement("li", ""), icon = makeElement("span", "tip-icon", rewardIcon(id)), words = makeElement("span", "");
    icon.setAttribute("aria-hidden", "true");
    words.append(makeElement("b", "", `${challengeName(id)}: `), challengeText(id), makeElement("span", "tip-reward", ` ${t("challenge.reward", { reward: rewardName(id) })}`));
    item.append(icon, words);
    return item;
  }));

  // At the end: what the next run has more than this one
  const next = document.getElementById("run-rewards"), rewards = runIsOver(run) ? rewardsToCome(run) : [];
  next.hidden = rewards.length === 0;
  next.textContent = rewards.length ? t("challenge.nextRun", { what: rewardList(rewards) }) : "";
}

// All of them, in the Scores sheet: what to do, how far you are, and what it brings
function renderChallengeList() {
  const ids = Object.keys(CHALLENGES), left = challengesLeft().length;
  document.getElementById("challenges-title").textContent = t("challenge.title", { n: ids.length - left, total: ids.length });
  document.getElementById("challenge-list").replaceChildren(...ids.map(id => {
    const when = challengesDone.done[id], { count, goal } = CHALLENGES[id], item = makeElement("li", when ? "" : "locked");
    const icon = makeElement("span", "ach-icon", rewardIcon(id));
    icon.setAttribute("aria-hidden", "true");
    // (those with a number to reach are about one table, so how far you are only means something while you are at it)
    const soFar = count && state.run?.phase === "playing" ? t("ach.progress", { n: count({ table: state.run.feats.table }), goal }) : t("ach.locked");
    item.append(icon, makeElement("span", "ach-name", challengeName(id)), makeElement("span", "ach-desc", challengeText(id)),
                makeElement("span", "ach-reward", `${t("challenge.reward", { reward: rewardName(id) })} ${rewardText(id)}`),
                makeElement("span", "ach-state", when ? achDate(when) : soFar));                          // (achievements.js)
    return item;
  }));
}

/* ---------------------------------------------------------
   At the table
   --------------------------------------------------------- */
// What goes under a player's name in a run: your charms as icons, or the rival's rule in a few words.
// It is a button, so that the keyboard reaches it; for a finger the whole name will do (see below).
function seatRunHtml(p) {
  // (each icon in a <span> of its own, so that it can light up: glowCharm. \u200a: a hair's width of space)
  const text = p === 0 ? charmsInPlay(state.run).map(id => `<span class="charm-mini" data-charm="${id}">${CHARM_ICONS[id]}${id === "pot" ? potHtml() : ""}</span>`).join("\u200a")
                       : shortRules(currentRival());
  if (!text) return "";
  const label = p === 0 ? t("run.yourCharms") + (rulesFor(0).potStep ? ` · ${t("pot.now", { n: state.pots[0] })}` : "") : t("run.ruleOf", { rival: playerName(p) });
  return `<button class="seat-more${p === 0 ? " icons" : ""}" title="${label}" aria-label="${label}">${text}</button>`;
}
// What is in your pot, beside its icon: "6", or "6→9" while you could close, because playing on would fill it.
// (mayClose and closing mode: ui.js. It is shown only if you own The Pot and La Abuela has not confiscated it.)
function potHtml() {
  const now = state.pots[0], next = mayClose() && !state.closing ? potIfPlayedOn(0) : now;
  return `<span class="pot-count">${now}${next > now ? `<span class="pot-next">→${next}</span>` : ""}</span>`;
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
  const { charms, confiscated } = state.run, rival = currentRival(), pairs = pairsIn(charmsInPlay(state.run));
  document.getElementById("run-info-table").textContent = tableOf(state.run);
  const list = document.getElementById("run-info-charms");
  list.replaceChildren(...charms.map(id => {
    const item = fillCharm(makeElement("li", `charm${id === confiscated ? " taken" : ""}`), id), pair = pairOf(id);
    if (id === confiscated) addPairLine(item, t("run.taken"));
    else if (pair && !pairs.includes(pair)) addPairLine(item, t("pair.partner", { charm: charmName(partnerOf(id)) }));
    return item;
  }), ...pairs.map(id => {
    const item = makeElement("li", "charm pair"), icon = makeElement("span", "charm-icon", PAIR_ICON);
    icon.setAttribute("aria-hidden", "true");
    item.append(icon, makeElement("span", "charm-name", t(`pair.${id}.name`)), makeElement("span", "charm-text", capital(pairText(id))));
    return item;
  }));
  document.getElementById("run-info-none").hidden = charms.length > 0;
  const grudge = document.getElementById("run-info-grudge"), { grudges } = state.run;
  grudge.hidden = grudges === null;
  // (how many you hold would tell how the round ended, while its points are still being counted: ui_score.js)
  const held = countingPoints() ? "" : t("grudge.held", { n: grudges, max: MOST_GRUDGES });
  grudge.textContent = `${GRUDGE_ICON} ${t("grudge.name")}: ${t("grudge.text", { n: BIG_ROUND })} ${held}`;
  document.getElementById("run-info-face").innerHTML = rivalFace();
  document.getElementById("run-info-rival").textContent = rivalName(rival.id);
  document.getElementById("run-info-rule").textContent = rivalRulesText(rival);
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

// You have just used one (animateChanges in effects.js): it lights up, on its button and under your name
const CHARM_GLOW_MS = 900;
function glowCharm(name) {
  playSound("charm");
  glow(document.getElementById(`${name}-btn`), miniOf(charmOfMove(name)));
}
// Points went into your pot
function glowPot() {
  playSound("charm");
  glow(miniOf("pot"));
}
// The icon of a charm under your name
const miniOf = id => document.querySelector(`#seat-0 .charm-mini[data-charm="${id}"]`);
// Light up these elements for a moment (`...elements`: any number of arguments, as *args in Python)
function glow(...elements) {
  if (REDUCED_MOTION.matches) return;
  for (const el of elements) {
    el?.animate([{ filter: "none", transform: "none" },
                 { filter: "brightness(1.5) drop-shadow(0 0 6px gold)", transform: "scale(1.25)", offset: 0.25 },
                 { filter: "none", transform: "none" }], { duration: CHARM_GLOW_MS, easing: "ease-out" });
  }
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
    const button = makeElement("button", "dig-card"), guard = guardOf(card, 0);        // (game.js: null if you may take it)
    button.append(guard === null ? createCardElement(card, true) : guardedCard(card, guard));       // (ui.js)
    button.setAttribute("aria-label", t("card.title", { value: card.value, suit: card.suit, fig: card.value }) +
                                      (guard === null ? "" : `. ${t("card.guarded", { who: guard })}`));
    button.setAttribute("aria-disabled", String(guard !== null));       // (not `disabled`: a tap has to say why)
    button.addEventListener("click", () => {
      if (guard !== null) { document.getElementById("dig-why").textContent = t("charm.digGuarded", { who: guard }); return; }
      setDigOpen(false);
      if (i === cards.length - 1) act("draw", "discard"); else act("dig", cardKey(card));
    });
    return button;
  }));
}
function setDigOpen(open) {
  runView.digging = open;
  document.getElementById("dig-why").textContent = "";
  render();
}
document.getElementById("dig-cancel").addEventListener("click", () => setDigOpen(false));
document.getElementById("dig").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) setDigOpen(false);       // a click on the dark background
});

/* ---------------------------------------------------------
   A theft (run.js, section 5)
   ---------------------------------------------------------
   While it is on show, the two cards that change hands lie face up in the middle, over the piles: nobody draws
   meanwhile. animateChanges (effects.js) slides them there; without motion they are simply there.
   --------------------------------------------------------- */
function renderTheft() {
  const theft = theftOnShow(), box = document.getElementById("theft");
  box.hidden = !theft;
  box.replaceChildren(...(theft ? ["took", "left"] : []).map(which => {
    const item = makeElement("div", `theft-card ${which}`);
    item.append(createCardElement(theft[which], true), makeElement("span", "", t(`theft.${which}`)));
    return item;
  }));
}

// The words on the button that leads from a finished table to the run screen
const leaveResultsText = () => t({ charm: "run.choose", won: "run.seeProud" }[state.run.phase] ?? "run.seeEnd");

/* ---------------------------------------------------------
   The record and the achievements, in the Scores sheet
   ---------------------------------------------------------
   At a table the sheet shows those of the mode you are playing; on the title screen, those of the mode whose tab is open.
   --------------------------------------------------------- */
// What the last table unlocked, as "🍷 Regular" (runJustUnlocked: run_record.js)
const runUnlockedLabels = () =>
  RUN_ACHIEVEMENTS.filter(a => runJustUnlocked.includes(a.id)).map(a => achLabel(a, "runAch"));

// At a table the sheet shows the records of its own mode. The title screen has a tab for each mode; `recordsTab` is the
// one you chose, until the page is closed (null: none yet). Then it is the mode that you have played, `usualTab`: worked out
// when the sheet opens and not on every render, or clearing your record would switch to the other tab under your eyes.
let recordsTab = null, usualTab = "classic";
const recordsMode = () => home.open ? recordsTab ?? usualTab : state.run ? "run" : "classic";
// Called when the sheet opens or closes (setScoresOpen in ui.js)
function settleRecordsTab() {
  usualTab = runRecord.furthest > 0 && Object.keys(stats.levels).length === 0 ? "run" : "classic";
  setResetOpen(false);                                       // (record.js)
}
document.getElementById("records-tabs").addEventListener("click", (e) => {
  const tab = e.target.closest("button");
  if (!tab) return;
  recordsTab = tab.dataset.mode;
  setResetOpen(false);
  render();
  document.querySelector("#scores .panel").scrollTop = 0;
});

function renderRunRecords() {
  const mode = recordsMode();
  document.getElementById("records-tabs").hidden = !home.open;
  document.querySelectorAll("#records-tabs button").forEach(tab => tab.setAttribute("aria-pressed", String(tab.dataset.mode === mode)));
  for (const id of ["record", "achievements"]) document.getElementById(id).hidden = mode !== "classic";
  document.getElementById("run-records").hidden = mode !== "run";
  if (!state.showScores || mode !== "run") return;

  const r = runRecord, played = r.furthest > 0, levels = r.unlocked > 0;       // (the column for levels comes with the first of them)
  document.getElementById("run-record-body").innerHTML = !played ? t("runRecord.none") :
    `<table><tr><th>${t("runRecord.won")}</th><th>${t("runRecord.tables")}</th><th>${t("runRecord.furthest")}</th>${levels ? `<th>${t("runRecord.level")}</th>` : ""}</tr>` +
    `<tr><td>${r.wins} / ${r.runs}</td><td>${r.tables}</td><td>${r.furthest} / ${TABLES.length}</td>${levels ? `<td>${r.levelWon} / ${LEVELS.length}</td>` : ""}</tr></table>`;

  // The gallery: everybody you can meet. Whom you have not beaten yet is a dark shape without a name.
  const everyone = [...rivalIds(), BOSS], beaten = everyone.filter(id => r.rivals[id]?.won);
  document.getElementById("gallery-title").textContent = t("gallery.title", { n: beaten.length, total: everyone.length });
  document.getElementById("gallery").replaceChildren(...everyone.map(id => {
    const won = r.rivals[id]?.won ?? 0, item = makeElement("li", won ? "" : "unknown");
    item.innerHTML = portraitHtml(id, !won ? "shadow" : id === BOSS ? "proud" : "calm") +
      `<span class="gallery-name">${won ? rivalName(id) : t("gallery.unknown")}</span>` +
      (won ? `<span class="gallery-count">${plural("gallery.beaten", won)}</span>` : "");
    return item;
  }));

  renderChallengeList();

  const a = runAchievements, done = RUN_ACHIEVEMENTS.filter(x => x.id in a.unlocked).length;
  document.getElementById("run-ach-title").textContent = t("ach.title", { n: done, total: RUN_ACHIEVEMENTS.length });
  document.getElementById("run-ach-list").replaceChildren(...RUN_ACHIEVEMENTS.map(x =>
    achievementItem(x, a.unlocked[x.id], x.count ? x.count(a) : 0, "runAch")));
}

// What Reset can clear of this mode (RESETS: record.js). (The functions are in run_record.js, which loads after this file:
// `() => resetRunRecord()` looks the name up when it is called, not now.)
RESETS.run.record = { any: () => runRecord.furthest > 0, clear: () => resetRunRecord() };
RESETS.run.challenges = { any: () => Object.keys(challengesDone.done).length > 0, clear: () => resetChallenges() };
RESETS.run.achievements = { any: () => Object.keys(runAchievements.unlocked).length > 0 || runAchievements.tables > 0, clear: () => resetRunAchievements() };
