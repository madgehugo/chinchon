/* =========================================================
   ui_score.js: the points of a round in a run, counted before your eyes
   ---------------------------------------------------------
   In "Abuela Takes No Prisoners" (run.js) charms and special rules change what a round costs. So the
   results panel builds the points up step by step: the leftover cards first, then every charm, pair or
   rival's rule that changes them, each lit up as it acts, and then the total.

   Nothing is worked out here. The steps come from scoreSteps (rules.js), by way of state.roundDetail;
   this file only shows them one after another. The whole list is in the page from the start, with the
   steps still to come made invisible, so that the panel does not grow while you look at it.

   While the counting goes on, nothing gives away how it ends: the new totals, the rival's face, the banner
   of a table that is over, its sound, and the achievements all wait for it (countingPoints). A tap ends it
   at once, and so do Enter and putting the results away. With reduced motion the finished list is there at once.
   What only comes at the end (the banner of a table that is over, say) opens slowly, so that the panel does not jump.

   Classic and online games never come here: they have no steps.
   Loads after effects.js, whose REDUCED_MOTION it uses.
   ========================================================= */

"use strict";

// The time from one step to the next, by the Speed setting. Not less than a step takes to fade in (step-show in style.css, 220 ms)...
const STEP_MS = { normal: 350, fast: 240 };
const COUNT_MOST_MS = { normal: 2800, fast: 1920 };   // ...but a long list goes faster, so that it takes no longer than this

// Which steps are on show. Like the animations this belongs to the screen, so it is not in `state`.
//   round   the round that was counted last, or is being counted (roundKey)
//   shown   how many of its steps are on show (every player's in one list, in the order of the rows)
//   timer   the pause before the next one; null when the counting is over
//   scroll  how far the panel was scrolled to follow the steps: if it is elsewhere, you scrolled it yourself
//   endedAt when the counting ended (performance.now(), in milliseconds)
const scoreCount = { round: "", shown: 0, timer: null, scroll: 0, endedAt: -Infinity };
// Which round of which run is on the table ("": none that is over and scored)
const roundKey = () => state.run && state.phase === "roundOver" && !state.layoff ? `${state.run.id} ${state.run.table} ${state.round}` : "";

// Is it still going on? Then the rest of the page must not give away the result.
// (It asks for the round too, so that it is over as soon as that round has left the table.)
const countingPoints = () => scoreCount.timer !== null && scoreCount.round === roundKey();

// Has it only just ended? Then the panel has changed under your finger, and the second tap of a double tap
// may be on a button that was not there for the first (leaveResults in ui_run.js asks).
const JUST_COUNTED_MS = 500;
const justCounted = () => performance.now() - scoreCount.endedAt < JUST_COUNTED_MS;

// A player's total as the table shows it: from before the round until the results open (revealing in effects.js), and
// without this round's points until they have been counted
const totalOnShow = p => revealing() ? reveal.totals[p] : state.totals[p] - (countingPoints() ? state.roundPoints[p] : 0);

// How many steps the player's rows hold, all together
const allSteps = () => state.roundDetail.reduce((n, d) => n + (d?.steps?.length ?? 0), 0);

// Called by render (ui.js) before it draws anything: begin to count a round that is new here
function startCounting() {
  if (!roundKey() || !state.showResults || scoreCount.round === roundKey()) return;
  settleCount();
  // (Scores tells how the round ended, on top of the results: with that open there is nothing to wait for)
  if (!allSteps() || REDUCED_MOTION.matches || state.showScores) return;
  scoreCount.shown = scoreCount.scroll = 0;
  scheduleStep();
}

// The points on the table are not news (a saved game was loaded, or they have been counted): show all of them
function settleCount() {
  clearTimeout(scoreCount.timer);
  scoreCount.timer = null;
  scoreCount.round = roundKey();
  scoreCount.shown = Infinity;
}

function scheduleStep() {
  const speed = playingFast() ? "fast" : "normal";                          // (game.js)
  const wait = revealing() ? REVEAL_MS[speed] : 0;                          // (effects.js: the results are not open yet)
  scoreCount.timer = setTimeout(nextStep, wait + Math.min(STEP_MS[speed], COUNT_MOST_MS[speed] / allSteps()));
}

// The results open now, perhaps sooner than expected (endReveal in effects.js): the first step follows from here
function restartCounting() {
  if (!countingPoints()) return;
  clearTimeout(scoreCount.timer);
  scheduleStep();
}

function nextStep() {
  // (you left the table meanwhile, or it is another round: there is nothing to count any more)
  if (!countingPoints() || !state.showResults) { settleCount(); render(); return; }
  if (scoreCount.shown >= allSteps()) { finishCounting(); return; }          // (one more pause after the last step)
  const step = state.roundDetail.flatMap(d => d?.steps ?? [])[scoreCount.shown++];
  playSound(step.rule === "cards" ? "stepCards" : step.change < 0 ? "stepDown" : "stepUp");       // (sound.js)
  scheduleStep();
  // Only the steps change, and the panel is not built anew: a click whose button goes down on something that is
  // gone when it comes up again is no click for the browser, and would be lost.
  showSteps();
  // On a small screen the list may be longer than the panel: keep up with it ("nearest": only as far as needed)
  const panel = document.querySelector("#results .panel");
  if (Math.abs(panel.scrollTop - scoreCount.scroll) > 1) return;             // (you are looking at something else)
  document.querySelector(".res-steps .now")?.scrollIntoView({ block: "nearest" });
  scoreCount.scroll = panel.scrollTop;
}

// The end of it, reached or skipped: now everything that waited may show
function finishCounting() {
  if (!countingPoints()) return;
  settleCount();
  scoreCount.endedAt = performance.now();
  if (state.gameOver && state.winner === 0) playSound("win");                // (effects.js left it to us)
  const late = LATE_PARTS.map(id => document.getElementById(id)).filter(el => el.hidden);
  render();
  late.filter(el => !el.hidden).forEach(openSlowly);
  if (state.gameOver) document.querySelector("#results .panel").scrollTop = 0;       // (the banner is at the top)
}

// The parts of the results that wait for the end of the counting. They stand above the points, so each would push
// them down in one go.
const LATE_PARTS = ["results-banner", "results-achievements", "results-challenges"];
const OPEN_MS = 280;                              // how long they take to open (less than JUST_COUNTED_MS, so that no tap leaves the table meanwhile)

// Let an element that has just appeared grow from nothing to its height. (animate: see the top of effects.js. The
// last keyframe is left out: the browser then goes to what the style sheet says. Not so for the height, which
// must be a number, because "auto" cannot be animated.)
function openSlowly(el) {
  const height = `${el.offsetHeight}px`, nothing = { height: 0, marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0, opacity: 0 };
  el.animate([{ ...nothing, overflow: "hidden" }, { height, overflow: "hidden" }], { duration: OPEN_MS, easing: "ease-out" });
}

// A tap anywhere on the results ends the counting. On one of the buttons it does what the button says too:
// `capture: true` runs this before the button's own click. Only Next round has nothing to go to when the table
// is over: then the tap just shows how it ended.
document.getElementById("results").addEventListener("click", (e) => {
  if (!countingPoints()) return;
  if (state.gameOver && e.target.closest("#res-next")) e.stopPropagation();
  finishCounting();
}, { capture: true });

/* ---------------------------------------------------------
   Drawing a player's steps
   --------------------------------------------------------- */

// Light up the steps that are on show, and give each player the points they have come to so far. The rows are
// in the page already: this follows renderResults (ui.js), and every step.
function showSteps() {
  const counting = countingPoints();
  document.querySelectorAll("#results-body .res-steps li").forEach((item, i) => {
    item.classList.toggle("to-come", counting && i >= scoreCount.shown);
    item.classList.toggle("now", counting && i === scoreCount.shown - 1);
  });
  if (!counting) return;
  // (a new round starts at the top: the panel is still scrolled to where the last one ended)
  if (scoreCount.shown === 0) document.querySelector("#results .panel").scrollTop = 0;
  const rows = document.querySelectorAll("#results-body .res-row");
  state.roundDetail.filter(Boolean).forEach((d, i) => {
    const points = pointsSoFar(d), box = rows[i].querySelector(".res-pts");
    const text = points === null ? "\u00a0" : pointsText(points);           // (\u00a0, a space, keeps the row as high as it will be)
    // A new number swells for a moment, so that it does not just change under your eyes. (Not when the panel was drawn anew: then
    // the box still holds the points of the whole round.)
    if (points !== null && text !== box.textContent && box.dataset.counting) box.animate([{ transform: "scale(1.25)" }, { transform: "none" }], { duration: 220, easing: "ease-out" });
    box.dataset.counting = "yes";
    box.textContent = text;
    box.classList.toggle("good", points < 0);
  });
}

// Where the first step of this player's row comes in the list of all steps
function firstStepOf(d) {
  return state.roundDetail.slice(0, d.p).reduce((n, other) => n + (other?.steps?.length ?? 0), 0);
}

// The points a row shows at the moment: what its steps have come to so far (null: none of them yet)
function pointsSoFar(d) {
  const shown = Math.min(d.steps.length, scoreCount.shown - firstStepOf(d));
  return shown > 0 ? d.steps[shown - 1].total : null;
}

// The icon and the name of what made this step
function stepLabel(d, step) {
  const source = stepSource(d.p, step.rule);                                 // (run.js)
  if (source?.kind === "charm") return { icon: CHARM_ICONS[source.id], name: charmName(source.id) };
  if (source?.kind === "pair") return { icon: PAIR_ICON, name: t(`pair.${source.id}.name`) };
  if (source?.kind === "rival") return { face: source.id, name: t("res.step.rival", { rival: rivalName(source.id) }) };
  return { icon: "", name: t(step.rule === "closeBonus" ? "res.step.clean" : "res.step.cards") };
}

// The list of steps under a player's name
function stepList(d) {
  const list = makeElement("ul", "res-steps");
  d.steps.forEach(step => {
    const { icon, face, name } = stepLabel(d, step);
    const item = makeElement("li", step.rule === "cards" ? "" : "acts");
    const picture = makeElement("span", "step-icon", icon);
    picture.setAttribute("aria-hidden", "true");
    if (face) picture.innerHTML = portraitHtml(face, "calm");
    const change = step.rule === "ordagos" ? `×${state.stakes}` : step.rule === "cards" ? String(step.change) : signed(step.change);
    item.append(picture, makeElement("span", "step-name", name), makeElement("span", `step-change${step.change < 0 ? " good" : ""}`, change));
    list.append(item);
  });
  return list;
}
// "+5" or "−5" (\u2212 is a real minus sign, as wide as the plus)
const signed = n => n < 0 ? `\u2212${-n}` : `+${n}`;
