/* =========================================================
   ui.js: everything you see and click
   ---------------------------------------------------------
   Turns `state` into HTML (render) and turns clicks/drags into calls to
   the functions in game.js.
   Files after it continue it in the same global scope: effects.js
   (animations, score pop-ups, fireworks), ui_online.js (the online screens),
   ui_home.js (the title screen) and start.js (startup), among others. Functions here may call into them, because they
   only run once start.js starts the game; code that runs while this file loads
   may not, because those files have not loaded yet.
   ========================================================= */

"use strict";

const MOVE_MS          = 260;   // how long one card takes to slide (kept under 300 ms)
const DEAL_STAGGER_MS  = 30;    // delay between one dealt card and the next
const GLOW_MS          = 900;   // how long the glow on a newly completed meld lasts
const POP_MS           = 1500;  // how long a "+12" score pop-up floats above a seat
const TOAST_EXTRA_MS   = 300;   // a CPU's toast stays this long after the CPU's discard pause

// Where to put each pip on a 1-9 card (8 and 9 only exist in the 48-card deck).
// Each pair is [x%, y%] inside the card's face area:
// x = 0 (left) .. 100 (right), y = 0 (top) .. 100 (bottom).
// The number of pairs equals the card's value, so a 4 shows 4 symbols.
const PIP_LAYOUTS = {
  1: [[50, 50]],
  2: [[50, 20], [50, 80]],
  3: [[50, 15], [50, 50], [50, 85]],
  4: [[28, 22], [72, 22], [28, 78], [72, 78]],
  5: [[28, 22], [72, 22], [50, 50], [28, 78], [72, 78]],
  6: [[28, 12], [72, 12], [28, 50], [72, 50], [28, 88], [72, 88]],
  7: [[28, 12], [72, 12], [50, 31], [28, 50], [72, 50], [28, 88], [72, 88]],
  8: [[28, 12], [72, 12], [28, 37], [72, 37], [28, 63], [72, 63], [28, 88], [72, 88]],
  9: [[22, 12], [78, 12], [22, 37], [78, 37], [50, 50], [22, 63], [78, 63], [22, 88], [78, 88]],
};

// Suit symbols and button icons, drawn as inline SVG (vector graphics written as text, so they
// stay sharp at any size and need no image files). Each <symbol> is drawn once on a 24x24 grid in
// the hidden sprite below; every use is then a tiny <svg><use href="#sym-oros"/></svg> pointing
// at it (see suitIcon; index.html uses the #ico-... button icons the same way). `fill="currentColor"` means "use the text colour of the surroundings", so the
// CSS colours .suit-oros, .suit-copas, ... colour the symbols too. `--cut` is the card-paper
// colour, used for the details cut out of each shape (coin ring, cup bowl, blade groove, knots).
const ICON_SPRITE = `
<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
  <symbol id="sym-oros" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="11" fill="currentColor"/>
    <circle cx="12" cy="12" r="7.6" fill="none" stroke="var(--cut,#fffaf0)" stroke-width="1.6"/>
    <path d="M12 7.4l1.5 3.1 3.4.4-2.5 2.3.7 3.4-3.1-1.7-3.1 1.7.7-3.4-2.5-2.3 3.4-.4z" fill="var(--cut,#fffaf0)"/>
  </symbol>
  <symbol id="sym-copas" viewBox="0 0 24 24">
    <path d="M3.5 2h17c.4 7.5-3 12-8.5 12S3.1 9.5 3.5 2z" fill="currentColor"/>
    <path d="M10.6 13.5h2.8v5.2h-2.8z" fill="currentColor"/>
    <path d="M6.5 19.5c0-.6.5-1 1-1h9c.5 0 1 .4 1 1V22h-11z" fill="currentColor"/>
    <path d="M6.2 4.2h11.6c.1 3.6-2 6.3-5.8 6.3S6.1 7.8 6.2 4.2z" fill="none" stroke="var(--cut,#fffaf0)" stroke-width="1.3"/>
  </symbol>
  <symbol id="sym-espadas" viewBox="0 0 24 24">
    <path d="M12 .8l3 4.7v10H9v-10z" fill="currentColor"/>
    <path d="M12 4v10.5" stroke="var(--cut,#fffaf0)" stroke-width="1.1"/>
    <rect x="4" y="15.5" width="16" height="2.6" rx="1.3" fill="currentColor"/>
    <rect x="10.5" y="18" width="3" height="3" fill="currentColor"/>
    <circle cx="12" cy="22" r="1.8" fill="currentColor"/>
  </symbol>
  <!-- club: a smooth tapered cudgel, tilted, with two knots; drawn large so it matches the other suits -->
  <symbol id="sym-bastos" viewBox="0 0 24 24">
    <g transform="rotate(38 12 12) translate(12 12) scale(1.1) translate(-12 -12)">
      <path d="M12 1c4.4 0 5.8 2.7 5.1 6.3-.5 3-2.3 5.3-2.5 8.2l-.2 5.2c-.1 1.7-4.1 1.7-4.2 0l-.2-5.2c-.2-2.9-2-5.2-2.5-8.2C6.2 3.7 7.6 1 12 1z" fill="currentColor"/>
      <circle cx="10.8" cy="5.5" r="1.2" fill="var(--cut,#fffaf0)"/>
      <circle cx="13.8" cy="9.5" r="1" fill="var(--cut,#fffaf0)"/>
    </g>
  </symbol>
  <!-- figures: 10 Sota (page), 11 Caballo (horse), 12 Rey (king, shown as a crown) -->
  <symbol id="sym-fig-10" viewBox="0 0 24 24">
    <path d="M7.2 8C7.2 4.2 9.3 2 12 2s4.8 2.2 4.8 6z" fill="currentColor"/>
    <path d="M16.2 4.5q4-1.5 5 2.5-2.5-.8-4.3 0z" fill="currentColor"/>
    <circle cx="12" cy="10.5" r="3.6" fill="currentColor"/>
    <path d="M3.5 22c0-5.2 3.7-8 8.5-8s8.5 2.8 8.5 8z" fill="currentColor"/>
    <path d="M7.8 8.1h8.4" stroke="var(--cut,#fffaf0)" stroke-width="1"/>
    <path d="M9.3 14.8L12 18l2.7-3.2" fill="none" stroke="var(--cut,#fffaf0)" stroke-width="1.2"/>
  </symbol>
  <symbol id="sym-fig-11" viewBox="0 0 24 24">
    <path d="M5 22c0-5.5 2.2-9.5 4.8-12.5L8.2 4.8l3.2 1.8C12.5 3.8 14.8 2 17.5 2.5L17 5c3 1 5 4.3 5 8l-2 1.8-3.8-1.5c-1.5.8-2.4 2.5-2.4 4.2 0 1.7.8 3.2 1.8 4.5z" fill="currentColor"/>
    <circle cx="15.8" cy="7.8" r="1" fill="var(--cut,#fffaf0)"/>
    <path d="M9.8 9.5q3 1.5 3.8 5" fill="none" stroke="var(--cut,#fffaf0)" stroke-width="1"/>
  </symbol>
  <symbol id="sym-fig-12" viewBox="0 0 24 24">
    <path d="M2.5 19.5L1.5 6.5l6 5L12 3.5l4.5 8 6-5-1 13z" fill="currentColor"/>
    <rect x="2.5" y="19.5" width="19" height="2.8" rx="1" fill="currentColor"/>
    <circle cx="12" cy="15.5" r="1.4" fill="var(--cut,#fffaf0)"/>
    <circle cx="7" cy="15.5" r="1" fill="var(--cut,#fffaf0)"/>
    <circle cx="17" cy="15.5" r="1" fill="var(--cut,#fffaf0)"/>
  </symbol>
  <!-- button icons: lines rather than filled shapes (stroke = the line colour) -->
  <symbol id="ico-scores" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
    <path d="M3 20h18M5 20v-6h4v6M10 20V8h4v12M15 20v-9h4v9"/>
  </symbol>
  <symbol id="ico-hints" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.6.5.8 1.3.8 2.4h6c0-1.1.2-1.9.8-2.4A6 6 0 0 0 12 3z"/>
  </symbol>
  <symbol id="ico-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <circle cx="12" cy="12" r="9"/>
    <path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6"/>
    <circle cx="12" cy="17" r=".6" fill="currentColor"/>
  </symbol>
  <symbol id="ico-settings" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/>
    <circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>
  </symbol>
  <symbol id="ico-sound" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>
  </symbol>
  <symbol id="ico-mute" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>
  </symbol>
  <symbol id="ico-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <circle cx="12" cy="12" r="9"/>
    <path d="M12 11v6"/>
    <circle cx="12" cy="7.6" r=".6" fill="currentColor"/>
  </symbol>
  <symbol id="ico-friends" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.7-6 6.5-6s6.5 2.4 6.5 6"/>
    <path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.2.8 3.5 2.7 3.5 5.4"/>
  </symbol>
  <symbol id="ico-home" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3.5 11.5L12 4l8.5 7.5M6 9.5V20h12V9.5M10 20v-5.5h4V20"/>
  </symbol>
  <symbol id="ico-shuffle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 7h3.5c5 0 6 10 11 10H21M3 17h3.5c1.8 0 3-1.2 4-2.8M13.5 9.8c1-1.6 2.2-2.8 4-2.8H21M18 4l3 3-3 3M18 14l3 3-3 3"/>
  </symbol>
  <symbol id="ico-undo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M8.5 4L4 8.5 8.5 13M4 8.5h10a5.5 5.5 0 0 1 0 11H8"/>
  </symbol>
  <symbol id="ico-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
    <path d="M6 6l12 12M18 6L6 18"/>
  </symbol>
</svg>`;

// HTML for one suit symbol. Its size is 1em, so it scales with the font-size of whatever holds it.
const suitIcon = suit =>
  `<svg class="suit-icon" aria-label="${t(`suit.${suit}`)}" role="img"><use href="#sym-${suit}"/></svg>`;

// The same, for a purely decorative symbol that screen readers skip: the figure pictures
// ("fig-10" Sota, "fig-11" Caballo, "fig-12" Rey; coloured by the card's suit colour) and the
// celebration at the end of a game (a suit name).
const decorIcon = name =>
  `<svg class="suit-icon" aria-hidden="true"><use href="#sym-${name}"/></svg>`;

// Put the sprite into the page once, at load (it is invisible; it only holds the shapes).
document.body.insertAdjacentHTML("afterbegin", ICON_SPRITE);

/* ---------------------------------------------------------
   RENDERING: turn `state` into HTML elements.
   Each render function rebuilds its container from scratch.
   Simple and fine for a small game.
   --------------------------------------------------------- */

// Build one card element. faceUp = false gives the patterned back.
function createCardElement(card, faceUp) {
  const el = document.createElement("div");
  el.className = "card";

  if (!faceUp) {
    el.classList.add("back");
    return el;
  }

  el.classList.add(`suit-${card.suit}`);
  const symbol = suitIcon(card.suit);

  // Build the middle of the card.
  //  - values 1-9: that many suit symbols, positioned from PIP_LAYOUTS
  //  - values 10-12: a framed figure with its name (Sota / Caballo / Rey)
  let faceHTML;
  if (card.value <= 9) {
    const size = card.value === 1 ? "big" : card.value >= 7 ? "xs" : (card.value >= 5 ? "sm" : "");
    const pips = PIP_LAYOUTS[card.value]
      .map(([x, y]) => `<span class="pip ${size}" style="left:${x}%;top:${y}%">${symbol}</span>`)
      .join("");
    faceHTML = `<div class="face">${pips}</div>`;
  } else {
    faceHTML = `
      <div class="face figure">
        <span class="fig-suit">${symbol}</span>
        <span class="fig-icon">${decorIcon(`fig-${card.value}`)}</span>
        <span class="fig-name">${t(`card.fig.${card.value}`)}</span>
      </div>`;
  }

  // innerHTML lets us write the card's insides as an HTML string.
  // The corners show the number (the figures too: 10, 11, 12).
  el.innerHTML = `
    <div class="corner">${card.value}</div>
    ${faceHTML}
    <div class="corner bottom">${card.value}</div>
  `;
  // Tooltip on hover, e.g. "12 de oros (Rey)"; {fig} is empty for the number cards
  el.title = t("card.title", { value: card.value, suit: card.suit, fig: card.value });
  return el;
}

// Draw one player's hand into its container
function renderHand(playerIndex) {
  const container = document.getElementById(`hand-${playerIndex}`);
  container.innerHTML = "";                       // clear old cards

  // Only the human's cards show, until the round ends and everything is revealed
  const faceUp = (playerIndex === 0) || state.revealed;
  const canDiscard = playerIndex === 0 && state.currentPlayer === 0 && state.phase === "discard";

  // In closing mode: a Map from card index -> close info, for the legal cards only
  const closable = (canDiscard && state.closing)
    ? new Map(closeOptions(0).map(o => [o.index, o.info]))
    : null;

  // Hints on: the cards of each meld in your hand get a coloured bar along the bottom
  // (two colours, so two melds side by side can be told apart; 7 or 8 cards hold at most two melds).
  // A Map from card object to the meld numbers it fits; evaluateHand returns the hand's own card objects.
  const meldOf = new Map();
  if (playerIndex === 0 && state.showHints && state.hands[0].length > 0) {
    const melds = evaluateHand(state.hands[0], rulesFor(0)).melds;
    melds.forEach((m, k) => m.cards.forEach(c => meldOf.set(c, [k])));
    // A card that could just as well join the other meld (3-3-3-3 with 4-5-6 of the 3's suit:
    // that 3 fits the group or the run) gets both colours, as a striped bar
    melds.forEach((m, k) => m.cards.forEach(c => {
      melds.forEach((other, j) => { if (j !== k && isMeld([...other.cards, c], rulesFor(0))) meldOf.get(c).push(j); });
    }));
  }
  // ...and when a card you take completes a new meld, its cards glow once (see glowMelds)
  const newMeld = playerIndex === 0 && meldGrew();

  const theft = theftOnShow();
  const giving = playerIndex === 0 ? givingFor() : null;   // (ui_run.js) choosing a card to give away, for a charm

  // How many cards are in the hand: style.css uses it to spread your hand over the
  // available width (less overlap when there is room, more when there is not)
  container.style.setProperty("--hand-n", state.hands[playerIndex].length);

  state.hands[playerIndex].forEach((card, index) => {
    const el = createCardElement(card, faceUp);
    // The card you drew this turn gets a small gold dot until you discard
    if (canDiscard && card === state.lastDrawn) el.classList.add("just-drawn");
    // The card that a thief has just left you is marked for as long as the theft is on show (run.js)
    if (playerIndex === 0 && theft && cardKey(card) === cardKey(theft.left)) el.classList.add("just-left");
    // In the tutorial, the card the coach talks about glows (tutorial.js)
    if (playerIndex === 0 && isTutorialTarget(card)) el.classList.add("coach-target");
    if (meldOf.has(card)) {
      const fits = meldOf.get(card);
      el.classList.add("in-meld", fits.length > 1 ? "meld-shared" : fits[0] % 2 ? "meld-b" : "meld-a");
    }
    let onTap = null;                                        // what a plain tap or click does
    let onDrop = null;                                       // what dropping it on the discard pile does. Returns
                                                             // false if the move was not allowed (act in net.js)
    if (closable) {
      if (closable.has(index)) {
        const info = closable.get(index);
        el.classList.add("clickable", "close-option");
        el.title += info.chinchon ? t("card.closeChinchon")
                                  : t("card.closeScore", { n: info.closerScore });
        onDrop = from => { discardFrom = from; return act("close", cardKey(card)); };
      } else {
        el.classList.add("dimmed");                          // this discard is not a legal close
      }
    } else if (giving) {
      el.classList.add("clickable");
      onTap = () => { discardFrom = el.getBoundingClientRect(); giveCard(card); };
    } else if (canDiscard) {
      el.classList.add("clickable");                         // CSS highlights it
      onDrop = from => { discardFrom = from; return act("discard", cardKey(card)); };
    }
    if (onDrop) onTap = () => onDrop(el.getBoundingClientRect());                // (the card flies from where it was)
    if (playerIndex === 0) makeInteractive(el, index, onTap, onDrop);
    container.appendChild(el);
  });
  if (newMeld && meldOf.size > 0) glowMelds(container, meldOf);
}

// Has the number of melds in your hand gone up since your hand was last drawn? A new deal
// starts the count again, so a dealt hand never glows. (evalSummary in rules.js caches the
// answer, so asking on every render is cheap.)
let meldsSeen = { deals: 0, count: 0 };
function meldGrew() {
  const count = state.hands[0].length ? evalSummary(state.hands[0], rulesFor(0)).melds : 0;
  const grew = state.deals === meldsSeen.deals && count > meldsSeen.count;
  meldsSeen = { deals: state.deals, count };
  return grew;
}

// A soft green glow that rises and fades on the cards of your melds (Hints on, motion allowed)
function glowMelds(container, meldOf) {
  if (REDUCED_MOTION.matches) return;
  const cards = container.querySelectorAll(".card");
  state.hands[0].forEach((card, i) => {
    if (!meldOf.has(card)) return;
    cards[i].animate(
      [{ boxShadow: "0 0 0 0 rgba(95, 216, 138, 0)" },
       { boxShadow: "0 0 20px 5px rgba(95, 216, 138, .85)", offset: 0.35 },
       { boxShadow: "0 0 0 0 rgba(95, 216, 138, 0)" }],
      { duration: GLOW_MS, easing: "ease-out" });
  });
}

/* ---------------------------------------------------------
   Pressing one of your cards: a tap acts (discard / close), a drag
   rearranges, or does the same as a tap when you drop the card on the discard pile. Pointer events cover mouse, touch and pen with ONE code path
   (the older HTML5 drag-and-drop API does not work on most phones).
   The ORDER of state.hands[0] is the order you see, so moving a card just
   means asking for a new order (the "order" action, setHandOrder in game.js).
   --------------------------------------------------------- */
const DRAG_THRESHOLD = 8;   // pixels the pointer must travel before a press counts as a drag
const DROP_MARGIN = 12;     // how many pixels beside the discard pile still count as on it
let dragFrom = null;        // index of the card being pressed or dragged (null = idle);
                            // render() leaves your hand alone while this is set
let drag = null;            // details of the gesture in progress

function makeInteractive(el, index, onTap, onDrop) {
  el.addEventListener("contextmenu", (e) => e.preventDefault());   // no long-press menu on touch

  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;       // left button only
    if (drag && !e.isPrimary) return;                              // a second finger, while the first holds a card
    dragFrom = index;
    drag = { index, el, onTap, onDrop, shown: state.hands[0].map(cardKey), id: e.pointerId, startX: e.clientX, startY: e.clientY,
             active: false, ghost: null, target: index, overPile: false, centres: [], offX: 0, offY: 0 };
    // Capture: keep receiving this pointer's events even when it leaves the card
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* e.g. synthetic events */ }
  });

  el.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.active) {
      const moved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (moved < DRAG_THRESHOLD) return;       // still just a press (tiny finger wobble)
      startDrag();
    }
    dragTo(e.clientX, e.clientY);
  });

  el.addEventListener("pointerup",     (e) => endGesture(e, true));
  el.addEventListener("pointercancel", (e) => endGesture(e, false));
}

// The press became a drag: hide the original card and float a copy under the pointer
function startDrag() {
  const rect = drag.el.getBoundingClientRect();
  const style = getComputedStyle(drag.el);
  drag.active = true;
  drag.offX = drag.startX - rect.left;          // where on the card it was grabbed
  drag.offY = drag.startY - rect.top;
  // The places in your hand, across the screen. (offsetLeft is where a card belongs, whatever its transform: it may
  // still be flying in from the draw pile, and it moves aside while you drag)
  drag.centres = handCards().map(card => card.offsetParent.getBoundingClientRect().left + card.offsetParent.clientLeft + card.offsetLeft + card.offsetWidth / 2);
  drag.el.classList.add("dragging");
  if (drag.onDrop) document.getElementById("discard-slot").classList.add("may-drop");

  const ghost = drag.el.cloneNode(true);
  ghost.classList.remove("dragging", "clickable", "close-option", "dimmed");
  ghost.classList.add("ghost");
  // The copy lives in <body>, outside your hand, so give it the hand's card size
  ghost.style.setProperty("--card-w", style.getPropertyValue("--card-w"));
  ghost.style.setProperty("--card-h", style.getPropertyValue("--card-h"));
  document.body.appendChild(ghost);
  drag.ghost = ghost;
}

const handCards = () => [...document.querySelectorAll("#hand-0 .card")];

function dragTo(x, y) {
  drag.ghost.style.left = (x - drag.offX) + "px";
  drag.ghost.style.top  = (y - drag.offY) + "px";

  drag.overPile = drag.onDrop !== null && isOverDiscard(x, y);
  document.getElementById("discard-slot").classList.toggle("drop-here", drag.overPile);

  // Drop position: the place in your hand whose centre is nearest to the pointer (over the pile: where it came from)
  const { centres, index } = drag;
  let best = index;
  if (!drag.overPile) centres.forEach((centre, i) => { if (Math.abs(x - centre) < Math.abs(x - centres[best])) best = i; });
  drag.target = best;

  // The cards between its old place and its new one move over by one place, towards the old one
  const place = centres.length > 1 ? centres[1] - centres[0] : 0;           // how far apart two neighbours are
  handCards().forEach((card, i) => {
    const by = i === index ? best - index
             : i > index && i <= best ? -1
             : i < index && i >= best ? 1 : 0;
    card.style.transform = by ? `translateX(${by * place}px)` : "";           // (style.css lets it glide there)
  });
}

// Is the card you hold over the discard pile? The finger counts, but not while it is still among your cards. The
// middle of the card counts too, because you may have picked it up by its lower edge, once the finger is well above your
// hand: on a phone held sideways the pile is so close to it that you would discard a card while you rearrange.
function isOverDiscard(x, y) {
  const above = document.getElementById("hand-0").getBoundingClientRect().top - y;       // how far the finger is above your hand
  if (above <= 0) return false;
  const pile = document.getElementById("discard-slot").getBoundingClientRect(), card = drag.ghost.getBoundingClientRect();
  const inside = (px, py) => px > pile.left - DROP_MARGIN && px < pile.right + DROP_MARGIN &&
                             py > pile.top - DROP_MARGIN && py < pile.bottom + DROP_MARGIN;
  return inside(x, y) || (above > drag.el.offsetHeight / 2 && inside(card.left + card.width / 2, card.top + card.height / 2));
}

// Finger or button released (completed = true) or the gesture was cancelled
function endGesture(e, completed) {
  if (!drag || e.pointerId !== drag.id) return;
  const g = drag;
  drag = null;
  dragFrom = null;                              // render() may touch your hand again
  try { g.el.releasePointerCapture(g.id); } catch (err) { /* already released */ }
  const from = g.ghost && g.ghost.getBoundingClientRect();       // where you let go of the card
  if (g.ghost) g.ghost.remove();
  document.getElementById("discard-slot").classList.remove("may-drop", "drop-here");

  if (g.active) {
    // Thrown on the discard pile. (Online the hand keeps its gap until the server's answer, which draws it again.)
    if (completed && g.overPile) { if (g.onDrop(from) === false) render(); return; }        // (false: not allowed, so back in the hand)
    if (completed && g.target !== g.index) moveCard(g.shown, g.index, g.target);   // re-renders (or the server's answer will)
    else render();                                                        // dropped in place
    landCard(g.shown[g.index], from);
  } else if (completed && g.onTap) {
    g.onTap();                                  // a plain tap: discard / close
  } else {
    render();                                   // nothing to do; catch up on skipped redraws
  }
}

// The card you dropped in your hand slides from where you let go of it to its place
function landCard(key, from) {
  const el = handCards()[state.hands[0].findIndex(card => cardKey(card) === key)];
  if (el && !REDUCED_MOTION.matches) slideFrom(el, from, false);              // (effects.js)
}

// Move the card at position `from` in your hand so that it ends up at position `to`. `shown`: the keys of your cards
// as they were when you picked it up. A rival may have swapped one meanwhile (a theft in a run: run.js), and your
// hand is not drawn again while you drag: then the card that is gone drops out, and the new one stays at the end.
function moveCard(shown, from, to) {
  const keys = [...shown], now = state.hands[0].map(cardKey);
  const [key] = keys.splice(from, 1);      // take it out...
  keys.splice(to, 0, key);                 // ...and put it back at the new spot
  act("order", [...keys.filter(k => now.includes(k)), ...now.filter(k => !shown.includes(k))]);
}

// The "Sort hand" button (and choosing a sort method): sort by the method in state.sortMode
function sortMyHand() {
  if (home.open || state.hands[0].length === 0) return;
  act("order", sortedHand(state.hands[0], state.sortMode).map(cardKey));
}

// "Close round" button: switch into (or out of) closing mode. In closing mode only the
// cards that allow a legal close are clickable; clicking one discards it and closes the
// round (the "close" action). Closing mode is only how YOUR screen behaves, so it is
// not an action; renderStatus explains it while it is on.
function toggleClosing() {
  if (state.currentPlayer !== 0 || state.phase !== "discard") return;
  if (!state.closing && closeOptions(0).length === 0) return;
  if (!tutorialAllows("closing")) { tutorialNudge(); return; }   // the tutorial wants another move
  state.closing = !state.closing;
  render();
}

// ---- Undo (the button under your hand, or the U key) ----
// What may be taken back, and going back, is in game.js (undoStep, goBack). Here: not in an
// online game, the tutorial or a run, and the table is put back quietly, with nothing sliding or sounding.
const undoOffered = () => !online.playing && !tutorial.active && !state.run;
let practiceOn = false;         // the Practice mode setting: Undo goes back turn by turn (see undoStep)

function undoMove() {
  if (!undoOffered() || undoQuestionOpen() || dragFrom !== null) return;   // (not under a card you are holding)
  const step = undoStep(practiceOn);
  if (!step) return;
  if (step.uncounts && !state.uncounted && !undoWasAsked()) askUndo();
  else takeStepBack(step);
}
function takeStepBack(step) {
  if (!goBack(step)) return;
  refreshStats();
  stats.undos++;                                        // (your record; it counts these in every game)
  saveStats();
  recordUndo();                                         // (achievements.js)
  hideToast();                                          // what a CPU drew may not have happened now
  advice = null;                                        // (it points at a card object that was replaced)
  settleTable();                                        // (effects.js)
  resumeTurn();
}

// The first time ever that an Undo would stop the game counting, a bar under the buttons says so
// and asks (#undo-ask). Either answer will do: from then on you know. The CPUs wait meanwhile.
const UNDO_ASKED_KEY = "chinchon-undo-asked";   // localStorage: set once the question has been asked
let undoQuestion = null;        // the moment (thisMoment) the question is about, or null. If you play on
                                // instead of answering, the moment passes, and the question with it.
const undoQuestionOpen = () => undoOffered() && undoQuestion === thisMoment();

function undoWasAsked() {
  try { return shelf().getItem(shelfKey(UNDO_ASKED_KEY)) !== null; } catch (err) { return false; }
}
function askUndo() {
  try { shelf().setItem(shelfKey(UNDO_ASKED_KEY), "asked"); } catch (err) { /* it will ask again; fine */ }
  clearTimeout(state.timer);
  undoQuestion = thisMoment();
  render();
  document.getElementById("undo-ask").scrollIntoView({ block: "nearest" });   // (on a small phone it is below the screen)
}
function answerUndo(yes) {
  const step = undoStep(practiceOn);
  undoQuestion = null;
  if (yes && step) takeStepBack(step);
  else resumeTurn();                                    // (game.js) the CPU that was waiting moves on
}
document.getElementById("undo-yes").addEventListener("click", () => answerUndo(true));
document.getElementById("undo-no").addEventListener("click", () => answerUndo(false));

// ---- Skip to the end (once you are out of a game against the CPUs) ----
// Offered in the same games as Undo, when you are out and not being asked whether to re-enter
const skipOffered = () => undoOffered() && !state.inGame[0] && !state.gameOver && !state.reentryPending.includes(0);
const SKIP_STEP_MS = 40;        // how long the CPUs play between two looks at the table

// The CPUs play on for a moment (playAhead in game.js), the table is drawn as it is by then, and so on
// until the game is over, which opens the results. The next step waits in state.timer, where a CPU's
// next move would be, so whatever stops the CPUs (a new game, the title screen...) stops this too.
function skipToEnd() {
  if (!skipOffered()) return;
  hideToast();
  playAhead(SKIP_STEP_MS);
  settleTable();                                        // (effects.js) no sliding cards, no sounds
  render();
  if (!state.gameOver) state.timer = setTimeout(skipToEnd, 0);
}

// Text that came from a person (an online nickname), made safe to put into innerHTML:
// characters that mean something in HTML are written as entities, so "<b>" shows as
// itself instead of turning the rest of the page bold.
const HTML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => HTML_ENTITIES[ch]);

// Draw the centre piles
function renderPiles() {
  const drawSlot    = document.getElementById("draw-slot");
  const discardSlot = document.getElementById("discard-slot");
  drawSlot.innerHTML = "";
  discardSlot.innerHTML = "";

  // Draw pile: show a face-down card if any remain, else an empty outline. (The charm Peephole of a run
  // turns the top card up, for you, until you have drawn.)
  if (state.drawPile.length > 0) {
    const peek = state.peeking && state.currentPlayer === 0;
    drawSlot.appendChild(createCardElement(peek ? state.drawPile[state.drawPile.length - 1] : null, peek));
  } else {
    drawSlot.innerHTML = '<div class="pile-empty"></div>';
  }
  document.getElementById("draw-label").textContent = t("pile.draw");
  // How many more times the deck can be refilled, as an icon and a number (nothing when there
  // is no limit); or, once it is used up, a warning that drawing from it ends the round
  const left = reshufflesLeft();
  const label = document.getElementById("reshuffle-label");
  const inWords = left === null || deckIsFinished() ? "" : t("pile.reshuffles", { n: left });
  if (deckIsFinished()) label.textContent = t("pile.endsRound");
  else label.innerHTML = inWords &&
    `<svg class="ui-icon" aria-hidden="true"><use href="#ico-shuffle"/></svg>` +
    `<span aria-hidden="true">${left}</span><span class="sr-only">${inWords}</span>`;
  label.title = inWords;                         // the tooltip says what the number means
  label.classList.toggle("warn", deckIsFinished());

  // Discard pile: show only the TOP card, face-up
  if (state.discardPile.length > 0) {
    const guard = guardOf(topDiscard(), 0);             // (game.js) whose guarded card is it? null: you may take it
    discardSlot.appendChild(guard === null ? createCardElement(topDiscard(), true) : guardedCard(topDiscard(), guard));
  } else {
    discardSlot.innerHTML = '<div class="pile-empty"></div>';
  }
  document.getElementById("discard-label").textContent = t("pile.discard");

  // How thick each pile looks: the edges of 0, 1 or 2 cards peek out under the top one
  // (el.dataset.depth = ... sets the attribute data-depth, which style.css reads).
  // Only the size of the pile shows, never what is in it.
  drawSlot.dataset.depth    = pileDepth(state.drawPile.length);
  discardSlot.dataset.depth = pileDepth(state.discardPile.length);
  // ...and how many cards each holds, in a round badge on its top-right corner
  drawSlot.appendChild(pileCount(state.drawPile.length));
  discardSlot.appendChild(pileCount(state.discardPile.length));
}

// A discard that a rival is guarding, so that you cannot take it (a run: guardedDiscards in rules.js): dimmed, with a paw on it
function guardedCard(card, guard) {
  const el = createCardElement(card, true), paw = document.createElement("span");
  el.classList.add("guarded");
  el.title = t("card.guarded", { who: guard });
  paw.className = "paw";
  paw.textContent = "🐾";
  paw.setAttribute("role", "img");                      // (a screen reader says the label instead of the emoji)
  paw.setAttribute("aria-label", el.title);
  el.appendChild(paw);
  return el;
}

// You tap the discard pile, or press T: take the top card, or hear why you cannot
function takeDiscard() {
  const yourDraw = state.phase === "draw" && state.currentPlayer === 0 && state.discardPile.length > 0;
  const guard = yourDraw ? guardOf(topDiscard(), 0) : null;
  if (guard === null) { act("draw", "discard"); return; }
  runView.giving = null;                                // (choosing a card for a charm? The status line would only talk about that)
  render();
  setStatus(msg("msg.guarded", { who: guard }));
}

const pileDepth = n => Math.max(0, Math.min(2, n - 1));

// The count badge. Screen readers get "11 cards" instead of a bare number.
function pileCount(n) {
  const badge = document.createElement("span");
  badge.className = "pile-count";
  badge.textContent = n;
  badge.title = plural("pile.count", n);
  badge.setAttribute("aria-label", badge.title);
  return badge;
}

// Where each seat sits on the table (grid-area names from style.css), by number of
// players. Index = seat number. With one CPU it sits opposite you; with two they
// sit left and right; with three, left, top and right.
const SEAT_AREAS = {
  2: ["bottom", "top"],
  3: ["bottom", "left", "right"],
  4: ["bottom", "left", "top", "right"],
};

// Place the seats for the current number of players and hide the unused ones
function renderSeats() {
  const areas = SEAT_AREAS[state.numPlayers];
  document.getElementById("table").dataset.players = state.numPlayers;   // CSS reads this (data-players)
  document.getElementById("table").toggleAttribute("data-run", Boolean(state.run));      // (and this)
  for (let p = 0; p < MAX_PLAYERS; p++) {
    const seat = document.getElementById(`seat-${p}`);
    seat.hidden = p >= state.numPlayers;
    if (p < state.numPlayers) {
      seat.style.gridArea = areas[p];
      // CPUs at the left or right edge stack their cards vertically (see style.css)
      seat.classList.toggle("side", areas[p] === "left" || areas[p] === "right");
    }
  }
}

// Highlight whoever's turn it is
function renderTurnIndicator() {
  for (let p = 0; p < state.numPlayers; p++) {
    const seat = document.getElementById(`seat-${p}`);
    const active = p === state.currentPlayer && state.phase !== "roundOver";
    seat.classList.toggle("active", active);
    seat.classList.toggle("thinking", active && p !== 0);   // CSS adds animated dots to a CPU's name

    // Seat label, drawn as a "chip": a round avatar with a suit symbol (each seat has its
    // own suit), the name with the CPU level under it, the running total in a badge,
    // and OUT if eliminated. The whole chip is also read out as one line by screen
    // readers (aria-label), since the separate pieces would not make a sentence.
    // (the table keeps to itself how the round ended until the results are open and counted: effects.js, ui_score.js)
    const isOut = isOutOnShow(p), total = totalOnShow(p);
    seat.classList.toggle("out", isOut);
    const label = seat.querySelector(".seat-name");
    // Under the name: a CPU's level, "away" for an online player whose seat the CPU is playing
    // for the moment, and nothing for a person
    const under = state.run ? ""                           // (a rival in a run has no level)
                : state.seats[p] === "cpu"  ? t(`level.${state.cpuLevels[p] || "hard"}`)
                : state.seats[p] === "away" ? t("seat.away") : "";
    const level = state.run ? seatRunHtml(p)               // (ui_run.js) in a run: your charms, the rival's rule
                : under ? `<span class="seat-level">${under}</span>` : "";
    // (a run: the rival is going to miss a turn, thanks to the charm Siesta)
    const asleep = isAsleep(p);
    label.innerHTML =
      (state.run && p !== 0 ? rivalFace("avatar", asleep ? "asleep" : rivalMood())       // (ui_run.js) a rival has a face
                            : `<span class="avatar suit-${SUITS[p]}">${decorIcon(SUITS[p])}</span>`) +
      `<span class="seat-text"><span class="seat-who">${escapeHtml(playerName(p))}${asleep ? "\u00a0💤" : ""}</span>${level}</span>` +
      `<span class="score-badge">${total}</span>` +
      (isOut ? `<span class="seat-out">${t("board.out")}</span>` : "");
    label.setAttribute("aria-label", t("seat.score", { name: playerName(p), n: total }) +
                                     (isOut ? ` · ${t("board.out")}` : ""));
  }
}

// Master render: redraw everything from state. The page shows the title screen (ui_home.js), the screen
// between two tables of a run (ui_run.js) or the table, one at a time; the panels that open over them
// (Settings, Scores, Help...) are the same for all three.
function render() {
  if (playingAhead) return;           // (game.js) the CPUs are skipping to the end: skipToEnd draws now and then
  advanceTutorial();                  // (tutorial.js) first, so the highlights below are for the right step
  applyStaticText();
  // style.css hides the table and everything around it while this class is on. It comes
  // before the drawing, because the animations measure where things are on the page.
  const offTable = home.open || runScreenOpen();
  document.body.classList.toggle("off-table", offTable);
  if (!home.open) recordRun();        // (run_record.js) count what just happened in a run, and save it
  if (!offTable) startReveal();       // (effects.js) a round that has just ended: first a look at everybody's cards
  if (!offTable) startCounting();     // (ui_score.js) the points of a round of a run, before the table shows its totals
  const rebuilt = offTable ? null : renderTable();
  renderRecord();
  renderAchievements();               // (achievements.js) their list, and what this round unlocked
  renderReset();                      // (record.js) what of all that can be cleared
  renderToggles();
  renderOnline();
  renderReactions();
  renderFeedback();
  renderTitle();
  renderTutorial();                   // (tutorial.js) after renderControls, whose buttons it may hide
  renderHome();                       // (ui_home.js)
  renderRun();                        // (ui_run.js)
  renderMove();                       // (ui_move.js)
  renderUnlockPop();                  // (achievements.js)
  syncSegments();                     // after everything that sets or locks a dropdown
  if (rebuilt) animateChanges(rebuilt);   // last, because it needs the new cards to be in the page
  syncBackEntries();                  // what the browser's Back button has to close now
}

// The table and everything around it. Returns which hands were redrawn this time (the animations need it).
function renderTable() {
  renderSeats();
  const rebuilt = [];
  for (let p = 0; p < state.numPlayers; p++) {
    // While you are dragging a card, don't rebuild your hand (it would cancel the drag)
    rebuilt[p] = !(p === 0 && dragFrom !== null);
    if (rebuilt[p]) renderHand(p);
  }
  renderPiles();
  renderTheft();                      // (ui_run.js)
  renderTurnIndicator();
  renderControls();
  renderScoreboard();
  recordStats();                      // count a round or game that just finished (your record)...
  recordAchievements();               // (achievements.js) ...and the same for the achievements
  renderAnalysis();
  renderAdvice();                     // after the hand, piles and buttons, which it marks
  renderResults();
  renderStatus();
  return rebuilt;
}

// The text written in index.html (data-i18n attributes): rewritten whenever the language
// changes, and once at startup. Everything else is rebuilt by render() anyway.
let staticTextLang = null;    // the language the page text is currently in
function applyStaticText() {
  if (staticTextLang === currentLang) return;
  staticTextLang = currentLang;
  document.documentElement.lang = currentLang;                     // <html lang="es">
  document.title = t("app.title");
  document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  // data-i18n-title="key" is read in JS as dataset.i18nTitle (dashes become camelCase)
  document.querySelectorAll("[data-i18n-title]").forEach(el => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll("[data-i18n-aria]").forEach(el => {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  });
  document.getElementById("lang").value = currentLang;
  if (pendingQuestion) {                                           // a confirm bar is open
    document.getElementById("deck-confirm-text").textContent = pendingQuestion();
  }
  const toast = document.querySelector("#toasts .toast");
  if (toast && toastMessage) toast.textContent = tm(toastMessage);
}

// The top bar's buttons and the panels they open follow state. The Hints button is a
// toggle: aria-pressed tells screen readers (and style.css) whether it is on.
function renderToggles() {
  document.getElementById("hints-btn").setAttribute("aria-pressed", String(state.showHints));
  // Sound: pressed while sound is on, and a crossed-out speaker when it is off
  const sound = document.getElementById("sound-btn");
  sound.setAttribute("aria-pressed", String(soundOn));
  sound.querySelector("use").setAttribute("href", soundOn ? "#ico-sound" : "#ico-mute");
  document.getElementById("sound").value = soundOn ? "on" : "off";    // the same choice in Settings
  document.getElementById("vibration").value = vibrationOn ? "on" : "off";
  document.getElementById("settings-sheet").hidden = !state.showSettings;
  document.getElementById("settings-btn").setAttribute("aria-expanded", String(state.showSettings));
  document.getElementById("scores").hidden = !state.showScores;
  // On the title screen that sheet has only your records, and Settings only what is not about a game
  // (the settings of a game are in the step for a new one there; and the tutorial, if you came to it
  // from the title screen, is not a game of yours that a setting could start again)
  document.getElementById("scores-title").textContent = t(home.open ? "home.records" : "btn.scores");
  document.getElementById("scoreboard").hidden = home.open;
  // Nor in a run, whose rules are fixed, or in a tutorial that goes back to one.
  document.getElementById("settings-game").hidden = home.open || Boolean(state.run) ||
    (tutorial.active && (tutorial.fromHome || savedIn === RUN_STORAGE_KEY));
  document.getElementById("run-speed").value = fastRuns ? "fast" : "normal";      // (the tip on the run screen can change it too)
  // The speed of a run is no business of a Classic or an online game
  document.getElementById("run-speed-setting").hidden = !(home.open || state.run);
  document.getElementById("scores-btn").setAttribute("aria-expanded", String(state.showScores));
  // The tip is in the settings panel, so it shows up right where you picked 3 CPUs
  document.getElementById("deck-tip").hidden = !(state.numPlayers === MAX_PLAYERS && DECK_SIZE === 40);
  document.getElementById("help").hidden = !state.showHelp;
  document.getElementById("help-btn").setAttribute("aria-expanded", String(state.showHelp));
}

// Table of running totals under the game
function renderScoreboard() {
  const rows = Array.from({ length: state.numPlayers }, (_, p) => {
    const last = state.roundPoints[p];
    return `<tr class="${state.inGame[p] ? "" : "out"}">` +
           `<td>${escapeHtml(playerName(p))}</td><td>${state.totals[p]}</td>` +
           `<td>${last === null ? "–" : last}</td>` +
           `<td class="col-status">${t(state.inGame[p] ? "board.in" : "board.out")}</td></tr>`;
  }).join("");

  // "Round 3", "Round 3 of 10", or "Round 11: tie-break" once past the round limit:
  // in full above the table, and the short form in the top bar
  const vars = { n: state.round, max: state.roundLimit, limit: rulesFor(0).scoreLimit };
  const kind = state.roundLimit === null      ? "round"
             : state.round > state.roundLimit ? "tieBreak"
             :                                  "roundOf";
  const heading = t(`board.${kind}`, vars);
  // "Table 2 · Round 3 · ×2" and "Round 12 · Tie-break" are in two parts: when both do not fit, style.css shows the second alone
  const chip = document.getElementById("round-chip");
  const first = state.run ? t("top.run", { table: state.run.table }) : kind === "tieBreak" ? t("top.round", vars) : "";
  const last = t(state.run ? "top.round" : `top.${kind}`, vars) + (state.run && state.stakes > 1 ? ` · ×${state.stakes}` : "");
  chip.classList.toggle("long", Boolean(state.run) || state.roundLimit !== null);
  chip.innerHTML = (first ? `<span>${first} · </span>` : "") + `<span>${last}</span>`;
  document.getElementById("scoreboard").innerHTML =
    `<b>${heading}</b>` +
    `<table><tr><th>${t("board.player")}</th><th>${t("board.total")}</th>` +
    `<th>${t("board.last")}</th><th class="col-status">${t("board.status")}</th></tr>${rows}</table>`;
}

// May you close the round now? (Your turn, a card to discard, and a discard that leaves few enough points.)
const mayClose = () => state.currentPlayer === 0 && state.phase === "discard" &&
                       closeOptions(0).length > 0;

// Enable/disable the buttons and highlight the piles you can click
function renderControls() {
  const myTurn  = state.currentPlayer === 0;
  const drawing = myTurn && state.phase === "draw";
  const closeAllowed = mayClose();

  // Buttons that only make sense at one moment are hidden the rest of the time, so the
  // button bar stays short (on a phone it would otherwise wrap onto three rows):
  // Close round during the play, Next round and Round results once the round is over.
  const roundOver = state.phase === "roundOver";
  const tableOver = Boolean(state.run) && state.gameOver;      // a run does not end here: on to the next table
  // Once you are out, Skip to the end takes the place of the buttons for playing.
  // (a round that has just ended may have put you out: that comes with the results, see revealing in effects.js)
  const skip = revealing() ? undoOffered() && isOutOnShow(0) : skipOffered();
  document.getElementById("skip-btn").hidden = !skip;
  document.getElementById("sort-btn").hidden = skip;
  document.getElementById("close-btn").hidden = roundOver || skip;
  document.getElementById("next-btn").hidden = !roundOver;
  document.getElementById("results-btn").hidden = !roundOver;

  document.getElementById("close-btn").disabled = !closeAllowed;
  document.getElementById("close-btn").textContent = closeButtonText(closeAllowed);
  document.getElementById("sort-btn").disabled = state.hands[0].length === 0;
  document.getElementById("next-btn").disabled = !(roundCanAdvance() && !state.ready[0]) && !tableOver && !revealing();
  document.getElementById("next-btn").textContent = tableOver && !outcomeHidden() ? leaveResultsText() : t("btn.next");   // (ui_run.js)
  document.getElementById("results-btn").disabled = !(roundOver && state.roundDetail);

  // Undo keeps its place all through the round, greyed out while there is nothing to undo, so
  // that the other buttons never move
  document.getElementById("undo-btn").hidden = roundOver || !undoOffered() || skip;
  document.getElementById("undo-btn").disabled = !undoStep(practiceOn) || undoQuestionOpen();
  document.getElementById("undo-ask").hidden = !undoQuestionOpen();
  renderCharmButtons();               // (ui_run.js) in a run, the charms that are moves of yours have Undo's place

  // Re-entry question, shown only while you are out and must choose
  // (while the results panel is open, it asks the question itself)
  document.getElementById("reentry").hidden = !(state.reentryPending.includes(0) && !state.showResults);
  document.getElementById("reentry-text").textContent = reentryText();
  document.getElementById("draw-pile").classList.toggle("can-pick", drawing);
  document.getElementById("discard-pile").classList.toggle(
    "can-pick", drawing && mayTakeTop(0));          // (game.js: it is not empty, and nobody is guarding it)
}

// "Close round", or "Cancel closing" in closing mode. With Hints on and a close possible,
// it also says the best score you could close with: "Close round (3 pts)" or "Close: CHINCHÓN!".
function closeButtonText(closeAllowed) {
  if (state.closing) return t("btn.closeCancel");
  if (!closeAllowed || !state.showHints) return t("btn.close");
  const options = closeOptions(0);
  if (options.some(o => o.info.chinchon)) return t("btn.closeChinchon");
  return t("btn.closeBest", { n: Math.min(...options.map(o => o.info.closerScore)) });
}

// A card in a line of text: its number and a small suit symbol
const cardHtml = card => `${card.value}${suitIcon(card.suit)}`;

// The Hints panel under the table: how the evaluator sees YOUR hand (melds, leftover
// points, and whether and how you could close). The panel itself is a <details> in
// index.html, and only its contents are rebuilt here, so it stays open or folded.
function renderAnalysis() {
  document.getElementById("analysis").hidden = !state.showHints;
  if (!state.showHints) return;
  const points = document.getElementById("analysis-points");
  const body = document.getElementById("analysis-body");
  body.innerHTML = "";
  points.textContent = "";
  if (state.hands[0].length === 0) {          // you are out of the game
    body.textContent = t("hint.notPlaying");
    return;
  }
  const info = getCloseInfo(state.hands[0], rulesFor(0));

  // The points also show in the title line, so they can be read while the panel is folded
  const leftover = t("res.leftover", { n: info.points });
  points.textContent = leftover;

  // The hand split into small cards, drawn like a row of the round results (resultGroup)
  const cards = document.createElement("div");
  cards.className = "res-cards";
  info.melds.forEach(m => cards.append(resultGroup(m.cards, meldName(m.type), "meld")));
  if (info.unmatched.length) cards.append(resultGroup(info.unmatched, leftover, "leftover"));

  let closeText = t("hint.no");
  if (!closingAllowed(0)) {
    closeText = t("hint.notYet");                 // first lap: nobody may close yet
  } else if (state.hands[0].length > CARDS_PER_HAND) {
    // 8 cards in hand: you must discard one to close, so show the best option
    // (from closeOptions, like the Close button, so that the score includes your pot; a Chinchón goes before all others)
    const rank = o => o.info.chinchon ? -Infinity : o.info.closerScore;
    const [option] = closeOptions(0).sort((a, b) => rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0);
    if (option) {
      const discarded = cardHtml(state.hands[0][option.index]);
      closeText = option.info.chinchon
        ? t("hint.yesDiscardChinchon", { discard: discarded })
        : t("hint.yesDiscard", { discard: discarded, n: option.info.closerScore });
    }
  } else if (info.chinchon) {
    closeText = t("hint.yesChinchon");
  } else if (info.canClose) {
    closeText = t("hint.yes", { n: info.closerScore - state.pots[0] });
  }
  const closing = document.createElement("p");
  closing.innerHTML = `${t("hint.canClose")}: ${closeText}`;
  body.append(cards, closing);
}

// ---- Suggest a move (in the Hints panel) ----
// The button asks suggestMove (ai.js) once, and the answer stays until the moment it was for
// has passed: `advice` remembers that moment and is ignored at any other. Like closing mode it
// belongs to this screen only, so it is not in `state`. Not in an online game (it would be
// playing with help against people), nor in the tutorial (its coach says what to do), nor in a run.
let advice = null;            // { moment, move, card, reason } (see thisMoment in game.js, suggestMove), or null

function renderAdvice() {
  const offered = state.showHints && !online.playing && !tutorial.active && !state.run && state.phase !== "roundOver";
  document.getElementById("advice").hidden = !offered || state.hands[0].length === 0;
  const now = offered && advice && advice.moment === thisMoment() ? advice : null;

  const button = document.getElementById("advice-btn");
  button.hidden = now !== null;                       // the advice takes its place
  button.disabled = state.currentPlayer !== 0;
  document.getElementById("advice-text").innerHTML = now ? now.reason.map(adviceHtml).join(" ") : "";

  // Mark what the advice is about with the coach's gold ring (.advised in style.css). To close,
  // that is the Close button first, and the card only in closing mode: before that, a tap on
  // the card would throw it away without closing.
  const move = now && now.move;
  const marks = { "draw-pile": move === "deck", "discard-pile": move === "discard",
                  "close-btn": move === "close" && !state.closing };
  for (const [id, on] of Object.entries(marks)) document.getElementById(id).classList.toggle("advised", on);
  const card = move === "throw" || (move === "close" && state.closing) ? now.card : null;
  document.querySelectorAll("#hand-0 .card").forEach((el, i) => el.classList.toggle("advised", state.hands[0][i] === card));
  // Only the suggested pile glows: the usual "you may draw here" pulse would point at both
  if (marks["draw-pile"] || marks["discard-pile"]) {
    for (const id of ["draw-pile", "discard-pile"]) document.getElementById(id).classList.remove("can-pick");
  }
}

// One message of the advice as HTML: its cards with their suit symbols, its average with one decimal
function adviceHtml(m) {
  const vars = { ...m.vars };
  for (const key of ["pick", "other"]) if (vars[key]) vars[key] = cardHtml(vars[key]);
  if ("avg" in vars) vars.avg = vars.avg.toFixed(1);
  return t(m.key, vars);
}

document.getElementById("advice-btn").addEventListener("click", () => {
  if (state.currentPlayer !== 0) return;
  advice = { moment: thisMoment(), ...suggestMove(0) };
  render();
});

// ---- The round results panel ----
// Shows, for every player in the round, how their cards split into melds and
// leftover cards, what they scored, and their new total.

// A labelled group of small cards ("Run", "Group", "Left over" or "Laid off").
// `laidBy` (optional) says, card by card, who laid that card off onto this meld
// (undefined for the meld's own cards): those cards get a dashed outline and a tooltip.
function resultGroup(cards, label, cls, laidBy = []) {
  const box = document.createElement("div");
  box.className = "res-group " + cls;
  const row = document.createElement("div");
  row.className = "res-cards-row";
  cards.forEach((c, i) => {
    const el = createCardElement(c, true);
    if (laidBy[i] !== undefined) {
      el.classList.add("laid");
      el.title += t("card.laidBy", { who: laidBy[i] });
    }
    row.appendChild(el);
  });
  const caption = document.createElement("div");
  caption.className = "res-label";
  caption.textContent = label;
  box.append(row, caption);
  return box;
}

// Manual lay-off: the leftover card you picked in the results panel (its cardKey, not its position:
// online the cards can move up after you picked one), waiting for you to pick the meld it goes on.
// null = none picked.
// Screen-only, like dragFrom, so it lives here and not in `state`.
let layoffPick = null;
const pickedCard = () => state.roundDetail[0].unmatched.find(card => cardKey(card) === layoffPick);

// Why your last tap did nothing: a message (msg() in i18n.js) for the line above the buttons, or null
let layoffRefusal = null;

// Forget the picked card, and redraw at once so that no meld on the page still waits for it: a card that does not
// fit changes nothing in the game, and online the answer takes a moment. `refusal`: what to say, if it was refused.
function dropLayoffPick(refusal = null) {
  layoffPick = null;
  layoffRefusal = refusal;
  render();
}

// The line above the buttons of the results while you lay off by hand: what to do next, or why your last tap did
// nothing. (The status line says it too, but the results cover that.)
function renderLayoffNote() {
  const note = document.getElementById("res-layoff-note");
  note.hidden = !awaitingLayoff(0);
  if (note.hidden) { note.textContent = ""; return; }
  note.classList.toggle("refused", layoffRefusal !== null);
  const { unmatched, laidOff } = state.roundDetail[0];
  const next = layoffPick !== null    ? "res.layoff.place"
             : unmatched.length === 0 ? "res.layoff.all"
             : laidOff.length > 0     ? "res.layoff.more"
             :                          "res.layoff.pick";
  const text = statusText(layoffRefusal ?? msg(next));
  if (note.textContent !== text) note.textContent = text;       // (or a screen reader would read it again at every render)
}

// One meld on the results screen, with the cards laid off on it sorted in among its own.
// While you lay off by hand: on another player's row, a click on the meld puts your picked
// card there, and without a picked card a click on a card you laid off takes it back.
function resultMeld(d, m, index) {
  // { card, by, laidIndex }: by and laidIndex are only set for laid-off cards
  const order = inMeldOrder(meldCards(m));       // (rules.js)
  const all = [...m.cards.map(card => ({ card })),
               ...m.laid.map((l, laidIndex) => ({ card: l.card, by: l.by, laidIndex }))]
    .sort((a, b) => order.indexOf(a.card) - order.indexOf(b.card));
  const box = resultGroup(all.map(x => x.card), meldName(m.type), "meld", all.map(x => x.by));
  if (!awaitingLayoff(0) || d.p === 0) return box;

  const fits = card => isMeld([...meldCards(m), card], rulesFor(d.p));   // (by the rules of the meld's owner)
  if (layoffPick !== null) {
    box.classList.add("target");
    // Hints on: show which melds your picked card fits (with Hints off you work it out yourself)
    if (state.showHints && fits(pickedCard())) {
      box.classList.add("fits");
    }
    box.addEventListener("click", () => {
      const card = pickedCard();
      // A card that does not fit is refused here, with a message, before asking the game
      const ok = fits(card);
      dropLayoffPick(ok ? null : msg("msg.layoffNoFit", { card }));
      if (ok) act("layOff", cardKey(card), d.p, index);
    });
  }
  box.querySelectorAll(".card").forEach((el, i) => {
    if (all[i].by !== 0) return;
    el.classList.add("clickable");
    el.addEventListener("click", (e) => {
      if (layoffPick !== null) return;            // with a card picked this is a tap on the meld like any other (above)
      e.stopPropagation();
      // Refused here too, as takeBack (game.js) would: a 7 that holds your 10 in place has to wait for the 10
      const ok = isMeld(meldCards(m).filter(card => card !== all[i].card), rulesFor(d.p));
      dropLayoffPick(ok ? null : msg("msg.takeBackHeld", { card: all[i].card }));
      if (ok) act("takeBack", d.p, index, all[i].laidIndex);
    });
  });
  return box;
}

// Points as the results show them: "+12", "0" or "-10"
const pointsText = n => n > 0 ? `+${n}` : String(n);

function resultRow(d) {
  const name = playerName(d.p);
  const row = document.createElement("div");
  row.className = "res-row" + (d.closer ? " closer" : "");

  const pts = d.chinchon ? t("res.chinchon") : pointsText(d.points);
  const gameEndedHere = state.roundResult.chinchon && rulesFor(state.roundResult.closer).chinchonEndsGame;
  // (no total while lay-offs are still going on: the round has not been scored yet)
  // (nor while the points are being counted: it has its place in the row then, but cannot be seen)
  const total = gameEndedHere || state.layoff ? "" : t("res.total", { n: state.totals[d.p] });
  const badges = (d.closer && !d.chinchon ? `<span class="badge">${t("res.badgeClosed")}</span>` : "") +
                 (!state.inGame[d.p] && !countingPoints() ? `<span class="badge out">${t("res.badgeOut")}</span>` : "");
  const head = document.createElement("div");
  head.className = "res-head";
  head.innerHTML = `<b>${escapeHtml(name)}</b>${badges}` +
                   `<span class="res-pts${d.points < 0 || d.chinchon ? " good" : ""}">${pts}</span>` +
                   `<span class="res-total${countingPoints() ? " to-come" : ""}">${total}</span>`;

  const cards = document.createElement("div");
  cards.className = "res-cards";
  // What cards cost. With steps under them (a run) that is the usual cost, as in the first step: a rule that changes it is a step too
  const costOf = list => pointsOfCards(list, d.steps ? DEFAULT_RULES : rulesFor(d.p));
  d.melds.forEach((m, index) => cards.appendChild(resultMeld(d, m, index)));
  if (d.unmatched.length) {
    const box = resultGroup(d.unmatched, t("res.leftover", { n: costOf(d.unmatched) }), "leftover");
    // Laying off by hand: a click on one of your leftover cards picks it (a second click drops it)
    if (d.p === 0 && awaitingLayoff(0)) {
      box.querySelectorAll(".card").forEach((el, i) => {
        const key = cardKey(d.unmatched[i]);
        el.classList.add("clickable");
        el.classList.toggle("picked", key === layoffPick);
        el.addEventListener("click", () => {
          layoffPick = layoffPick === key ? null : key;
          layoffRefusal = null;
          render();
        });
      });
    }
    cards.appendChild(box);
  }
  if (d.laidOff.length) {
    cards.appendChild(resultGroup(d.laidOff, t("res.laidOff", { n: costOf(d.laidOff) }), "laidoff"));
  }
  row.append(head, cards);
  if (state.run && d.steps?.length) row.append(stepList(d));      // what charms and special rules did to the points (ui_score.js)
  return row;
}

function renderResults() {
  const overlay = document.getElementById("results");
  const detail = state.roundDetail;
  const show = state.phase === "roundOver" && state.showResults && detail;
  overlay.hidden = !show || revealing();         // (effects.js: first a moment to see everybody's cards)
  // A pick only lasts while you are laying off, and while the card is still one of your leftovers
  if (!awaitingLayoff(0) || !pickedCard()) layoffPick = null;
  if (!awaitingLayoff(0) || !state.showResults) layoffRefusal = null;       // (nor does a refusal wait behind hidden results)
  if (!show) return;

  const rr = state.roundResult;
  const headline = rr.closer === null ? t("res.head.stalemate")
                 : rr.chinchon        ? t(whoKey("res.head.chinchon", rr.closer), { who: rr.closer })
                 :                      t(whoKey("res.head.closed", rr.closer), { who: rr.closer });
  document.getElementById("results-title").textContent = t("res.title", { n: state.round, headline });

  const body = document.getElementById("results-body");
  body.innerHTML = "";
  detail.forEach(d => { if (d) body.appendChild(resultRow(d)); });
  showSteps();                                   // (ui_score.js: in a run the points are counted before your eyes)

  renderGameOverBanner();
  let notice = tms(state.notice);
  const askMe = state.reentryPending.includes(0);
  if (askMe) notice = `${reentryText()} ${notice}`;   // (a win is announced by the banner)
  document.getElementById("results-notice").textContent = countingPoints() ? "" : [notice, grudgeNote()].filter(Boolean).join(" ");      // (ui_run.js)

  renderLayoffNote();
  document.getElementById("res-layoff-done").hidden = !awaitingLayoff(0);
  // Next round. Online, once you have pressed it, it says who the round is still waiting for.
  const next = document.getElementById("res-next");
  // (while the points of a table's last round are counted it is there as after any other round, or you would know
  // that the table is over: pressing it then shows how it ended)
  next.hidden = !roundCanAdvance() && !countingPoints();
  next.disabled = state.ready[0];
  next.textContent = state.ready[0]
    ? t("res.waitingFor", { names: state.seats.map((x, p) => p).filter(p => isHuman(p) && !state.ready[p]) })
    : t("btn.next");
  document.getElementById("res-skip").hidden     = !skipOffered();
  document.getElementById("res-reenter").hidden  = !askMe;
  document.getElementById("res-stayout").hidden  = !askMe;
  document.getElementById("res-newgame").hidden  = !state.gameOver || Boolean(state.run);
  document.getElementById("res-run").hidden      = !state.gameOver || !state.run || countingPoints();       // (ui_run.js)
  if (state.run) document.getElementById("res-run").textContent = leaveResultsText();
}

// At the end of a game, the results panel opens with a banner: who won, and the final
// standings (finalStandings in game.js).
// When you win, or anyone makes a Chinchón, a few suit symbols float up from it.
const CELEBRATION_PIPS = 10;    // how many suit symbols float up from the banner
function renderGameOverBanner() {
  const banner = document.getElementById("results-banner");
  const over = state.gameOver && !countingPoints();          // (ui_score.js)
  banner.hidden = !over;
  if (!over) { banner.innerHTML = ""; return; }

  // Who is out also says since when, because that is what ranks them. (No round is known, 0, for who
  // was out already in a game saved before it was noted: see upgradeSave.)
  const outText = p => state.outRound[p] ? `<span class="out-round">${t("res.outRound", { n: state.outRound[p] })}</span>` : "";
  const rows = finalStandings().map((p, i) =>
    `<li class="${p === state.winner ? "winner" : ""}${state.inGame[p] ? "" : " out"}">` +
    `<span>${i + 1}. ${escapeHtml(playerName(p))}</span>${outText(p)}<span>${state.totals[p]}</span></li>`).join("");

  const celebrate = state.winner === 0 || (state.roundResult && state.roundResult.chinchon);
  const pips = celebrate
    ? Array.from({ length: CELEBRATION_PIPS }, (_, i) =>
        `<span class="confetti suit-${SUITS[i % SUITS.length]}" ` +
        `style="left:${5 + i * 90 / CELEBRATION_PIPS}%;animation-delay:${i * 90}ms">` +
        `${decorIcon(SUITS[i % SUITS.length])}</span>`).join("")
    : "";

  // Online: the games each player has won in this room so far (this one included)
  const tally = roomTally();
  // In a run it is one table that is over, not the whole game
  const label = state.run ? tableOf(state.run) : t("res.gameOver");
  const won = state.run ? t(state.winner === 0 ? "run.tableWon" : "run.tableLost", { rival: playerName(1) })
                        : t(whoKey("res.noticeWin", state.winner), { who: state.winner });
  banner.innerHTML =
    `${pips}<div class="banner-label">${label}</div>` +
    (state.run ? rivalFace("banner-face") : "") +           // (ui_run.js)
    `<div class="banner-win">${escapeHtml(won)}</div>` +
    (state.run ? `<p class="rival-line"><q>${spoken(rivalLine(state.winner === 0 ? "loses" : "wins"))}</q></p>` : "") +   // (ui_run.js)
    `<div class="banner-label">${t("res.standings")}</div><ol class="standings">${rows}</ol>` +
    (tally ? `<div class="banner-tally">${escapeHtml(t("online.tally", { tally }))}</div>` : "");
}

function setResultsOpen(open) {
  if (!open) finishCounting();                   // (ui_score.js)
  state.showResults = open;
  render();
}

// The status line. Pass messages (msg(key, data) from i18n.js), not sentences: they are kept
// in state.status so that renderStatus() can write them again in another language.
// What a CPU drew is shown as a toast near the piles instead (see showToast).
function setStatus(...messages) {
  state.status = messages;
  if (playingAhead) return;           // (as in render)
  messages.filter(isToast).forEach(showToast);
  renderStatus();
}

// ---- Toasts: a short note over the table, one at a time, that fades by itself ----
// Only for what another player (a CPU, or a person online) just drew, so it is never a log
// of moves (the owner decided against one): each toast replaces the last and is gone before
// the next turn. Your own draw is not a toast: it asks you to discard (the .you form).
const TOAST_KEYS = ["msg.drewDeck", "msg.tookDiscard"];
const isToast = m => TOAST_KEYS.includes(m.key) && m.vars.who !== 0;
let toastMessage = null;       // the message on show (re-translated on a language switch)
let toastTimer = null;
function showToast(m) {
  const box = document.getElementById("toasts");
  clearTimeout(toastTimer);
  toastMessage = m;
  box.innerHTML = "";
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = tm(m);
  box.appendChild(el);
  // stay through the CPU's pause before it discards, then fade out (style.css) and go
  toastTimer = setTimeout(() => {
    toastMessage = null;
    el.classList.add("leaving");
    toastTimer = setTimeout(() => el.remove(), 250);
  }, cpuPause("discard") + TOAST_EXTRA_MS);
}

function hideToast() {
  clearTimeout(toastTimer);
  toastMessage = null;
  document.getElementById("toasts").innerHTML = "";
}

// On a touch screen, a message with a ".touch" version (e.g. "msg.turnDeckDone.you.touch", which
// says "tap" instead of "click") is shown in that version. "(pointer: coarse)" means the main
// pointer is a finger rather than a mouse. game.js does not need to know about any of this.
const COARSE_POINTER = window.matchMedia("(pointer: coarse)");
function statusText(m) {
  const touchKey = `${messageKey(m)}.touch`;
  return COARSE_POINTER.matches && touchKey in STRINGS.en ? t(touchKey, m.vars) : tm(m);
}

// The toast messages are left out of the status line, which says "CPU 1 is playing..."
// instead while the toast shows what that CPU drew. After your own draw it says "discard",
// or "discard or close" when you may close (the Close button lights up then too). In closing
// mode (toggleClosing) it asks for the card to close with, and for some charms of a run for a card to give away.
// (with the charm The Pot it also says what playing on adds to your pot, until that is full)
function discardOrClose() {
  const more = potIfPlayedOn(0) - state.pots[0];
  return more > 0 ? msg("msg.discardOrClose.pot", { n: more }) : msg("msg.discardOrClose");
}
function renderStatus() {
  let shown = state.status.filter(m => !isToast(m));
  if (shown.length === 0 && state.status.length > 0) shown = [msg("msg.turn", { who: state.currentPlayer })];
  if (mayClose()) shown = shown.map(m => TOAST_KEYS.includes(m.key) ? discardOrClose() : m);
  if (state.closing) shown = [msg("msg.closing")];
  if (givingFor()) shown = [msg("charm.giveAsk")];                 // (ui_run.js)
  if (countingPoints()) shown = state.summary.slice(0, 1);         // (ui_score.js) who closed, but not yet what it came to
  if (revealing()) shown = [roundHeadline()];                      // (effects.js, game.js) the same, before the results open
  document.getElementById("status").textContent = shown.map(statusText).join(" ");
}

// "Capitalised meld name" for a meld type ("run" or "group")
const meldName = type => t(`meld.${type}`);

// "You are out of the game. Re-enter with 64 points?", plus "(Re-entries left: 2.)"
// when the re-entry setting has a limit (the count includes the one being offered)
function reentryText() {
  const question = plural("reentry.text", state.entryScore);
  if (state.maxReentries === null) return question;
  return `${question} ${t("reentry.left", { n: state.maxReentries - state.reentries[0] })}`;
}

/* ---------------------------------------------------------
   EVENT WIRING: connect clicks to functions.
   addEventListener("click", fn) means: "when this element is clicked,
   call fn". The human's cards get their own click handlers inside
   renderHand(), because those elements are rebuilt on every render.
   --------------------------------------------------------- */
// New game (in the Settings sheet) also closes the sheet, so you see the new deal
// (in the tutorial: back to your own game first, so the new game has your settings)
// (not on the title screen, which has a New game of its own: style.css hides this button there)
document.getElementById("new-game").addEventListener("click", () => { setSettingsOpen(false); endTutorial(); newGame(); });
document.getElementById("draw-pile").addEventListener("click", () => act("draw", "deck"));
document.getElementById("discard-pile").addEventListener("click", takeDiscard);
document.getElementById("close-btn").addEventListener("click", toggleClosing);
// On after a round: to the next one or, when a table of a run is over, to the run screen (ui_run.js)
function goOn() {
  if (revealing()) { endReveal(); return; }      // (effects.js: pressed with a key, before the results are open: open them)
  const counting = countingPoints();             // (ui_score.js; only in a run)
  finishCounting();
  if (!state.run || !state.gameOver) act("next");
  else if (!counting) leaveResults();            // (a table that has only just ended: first see how)
}
document.getElementById("next-btn").addEventListener("click", goOn);
document.getElementById("sort-btn").addEventListener("click", sortMyHand);
for (const id of ["skip-btn", "res-skip"]) document.getElementById(id).addEventListener("click", skipToEnd);
document.getElementById("undo-btn").addEventListener("click", (e) => {
  undoMove();
  e.currentTarget.blur();       // it is greyed out now, and some browsers send no keys while such a button has the focus
});
document.getElementById("hints-btn").addEventListener("click", () => {
  state.showHints = !state.showHints;
  noteHints();                                // (game.js, for the achievements)
  render();
});

// The panels opened from the top bar: Help (also the H key), Settings and Scores. Each
// closes with its own button, Escape (see the keyboard handler), or a click on the dark
// background around it.
function setHelpOpen(open) {
  state.showHelp = open;
  render();
}
// Everything that can be open and closed again, the one on top first: [is it open?, close it].
const PANELS = [
  [() => feedbackOpen,       () => setFeedbackOpen(false)],      // (ui_feedback.js)
  [() => move.open,          () => setMoveOpen(false)],          // (ui_move.js)
  [() => state.showHelp,     () => setHelpOpen(false)],          // the help opens on top of the others
  [() => state.showOnline,   () => setOnlineOpen(false)],
  [() => state.showSettings, () => setSettingsOpen(false)],
  [() => state.showScores,   () => setScoresOpen(false)],
  [() => runView.infoOpen,   () => setRunInfoOpen(false)],       // (ui_run.js)
  [() => runView.digging,    () => setDigOpen(false)],
];
// ...and what belongs to the table, so it only counts while the table is on the page
const TABLE_PANELS = [
  [() => state.showResults,  () => { if (revealing()) endReveal(); else setResultsOpen(false); }],     // (effects.js; on their way: open them)
  [() => leaveAsked,         () => askToLeave(false)],           // (ui_home.js)
  [undoQuestionOpen,         () => answerUndo(false)],
  [() => givingFor(),        () => pressCharm(givingFor())],     // (no card to give away after all)
];
const openPanels = () => {
  const onTable = !home.open && !runScreenOpen();                // (nothing to close on the run screen; the results are behind it)
  return [...PANELS, ...(onTable ? TABLE_PANELS : [])].filter(([isOpen]) => isOpen());
};

// Escape: close the panel on top, or go back a step on the title screen. Returns false if none was open.
function closeTopPanel() {
  const [top] = openPanels();
  if (top) { top[1](); return true; }
  return home.open && homeBack();                                // (ui_home.js)
}

// Android's back button: the same, and with nothing open from the table to the title screen. Returns false on
// the title screen itself, where there is nothing left to go back from but the game.
function goBackOne() {
  if (closeTopPanel()) return true;
  if (home.open) return false;
  leaveTable();                                                  // (ui_home.js; it saves the game)
  return true;
}

/* ---------------------------------------------------------
   Android's back button in the browser, and in the game installed from it. (The store app gets
   the button from Capacitor: start.js. An iPhone has none; there a swipe from the left edge would go
   back, right where your first card is, so nothing is done for it.)
   A page cannot catch that button. The browser goes back in its history: to the page before this one, so
   out of the game. But a page may add entries of its own to the history (pushState), and going back to
   one of those stays on the page and only sends a "popstate" event. So while there is anything to go back
   from, we keep a few such entries in stock. Each press of Back takes one, and we go back one step (goBackOne).
   They may only be added after a tap: Chrome skips the entries that a page adds by itself, all of them, and would
   leave the game. That is why there is a stock, and not one entry for each open panel: a panel can also open
   by itself (the results), or because of Back (the question whether you want to leave an online game).
   --------------------------------------------------------- */
const USES_BROWSER_BACK = /Android/.test(navigator.userAgent) && !window.Capacitor;
const BACK_STOCK = 5;                                   // how many times you can press Back without a tap in between
const entryNow = () => history.state?.entry ?? 0;       // which of our entries the browser is at (0: the page itself)
let backEntries = entryNow();                           // the same, as we last knew it (after a reload they are still there)
let droppingEntries = false;                            // did we ask the browser to go back ourselves? Its popstate comes later
let tappedSinceBack = false;                            // may entries be added?

// Is there anything to go back from? Only not on the title screen itself
const canGoBack = () => !home.open || openPanels().length > 0 || Boolean(HOME_STEPS[home.step]);       // (ui_home.js)

// Called at the end of render(), and at every tap: fill up the stock, or drop it on the title screen
function syncBackEntries() {
  if (!USES_BROWSER_BACK || droppingEntries) return;
  if (canGoBack()) {
    while (tappedSinceBack && backEntries < BACK_STOCK) history.pushState({ entry: ++backEntries }, "");
  } else if (backEntries > 0) {
    droppingEntries = true;
    history.go(-backEntries);
  }
}
if (USES_BROWSER_BACK) {
  // (`capture`: also if something on the page keeps the event to itself. Escape is no tap for the browser, nor is the
  // Back button of a mouse, which has a number of its own: 0 is the left button or a finger)
  for (const type of ["pointerup", "click", "keydown"]) window.addEventListener(type, (e) => {
    if (!e.isTrusted || e.key === "Escape" || e.button > 0) return;
    tappedSinceBack = true;
    syncBackEntries();
  }, { capture: true });
  window.addEventListener("popstate", () => {
    const pressed = droppingEntries ? 0 : backEntries - entryNow();      // how many steps you went back (0: we did it)
    droppingEntries = tappedSinceBack = false;
    backEntries = entryNow();
    for (let i = 0; i < pressed; i++) goBackOne();
    syncBackEntries();
  });
}

// Closing Settings with a "start a new game?" question still open counts as "no"
// (closeConfirm puts the dropdowns back to what the game is using)
function setSettingsOpen(open) {
  if (!open && pendingChange) closeConfirm(false);
  state.showSettings = open;
  render();
}
function setScoresOpen(open) {
  if (open) finishCounting();                                // (ui_score.js) they tell how the round ended
  state.showScores = open;
  settleRecordsTab();                                        // (ui_run.js) which records it shows on the title screen
  render();
}
// Wire one panel: its top-bar button toggles it, its close button and its background close it
function wirePanel(buttonId, closeId, overlayId, setOpen, isOpen) {
  document.getElementById(buttonId).addEventListener("click", () => setOpen(!isOpen()));
  document.getElementById(closeId).addEventListener("click", () => setOpen(false));
  document.getElementById(overlayId).addEventListener("click", (e) => {
    // e.target is the element actually clicked: the overlay itself only outside the panel
    if (e.target === e.currentTarget) setOpen(false);
  });
}
wirePanel("help-btn", "help-close", "help", setHelpOpen, () => state.showHelp);
wirePanel("settings-btn", "settings-close", "settings-sheet", setSettingsOpen, () => state.showSettings);
wirePanel("scores-btn", "scores-close", "scores", setScoresOpen, () => state.showScores);

// The (i) buttons next to the settings: each shows or hides the line explaining its setting
// (the element its aria-controls names). One handler on the whole page catches them all,
// including the copies in the online create form (makeRulePicks): `closest` finds the
// button even when the click lands on the icon inside it. Only the screen changes here,
// nothing in the game, so this is not part of `state`.
document.addEventListener("click", (e) => {
  const button = e.target.closest(".info-btn");
  if (!button) return;
  e.preventDefault();             // the button sits inside a <label>: don't open its dropdown too
  const info = document.getElementById(button.getAttribute("aria-controls"));
  info.hidden = !info.hidden;
  button.setAttribute("aria-expanded", String(!info.hidden));
});

// Language: setLanguage (i18n.js) remembers the choice and calls render()
document.getElementById("lang").addEventListener("change", (e) => setLanguage(e.target.value));

// Choosing a sort method also sorts straight away
document.getElementById("sort-mode").addEventListener("change", (e) => {
  state.sortMode = e.target.value;
  saveSettings();
  sortMyHand();
});

// CPU difficulty: takes effect from the next CPU move (no new game needed)
document.getElementById("cpu-mode").addEventListener("change", (e) => {
  endTutorial();                              // (tutorial.js) its CPU must not change; back to your game
  state.cpuMode = e.target.value;
  state.cpuLevels = [...CPU_MODES[state.cpuMode]];
  noteCpuMode();                              // (game.js, for the achievements)
  saveSettings();
  render();                                   // refresh the seat labels
});

// Practice mode: takes effect at once. Turned off with the question about it open, that is a "no".
document.getElementById("practice").addEventListener("change", (e) => {
  if (undoQuestionOpen()) answerUndo(false);
  practiceOn = e.target.value === "on";
  saveSettings();
  render();
});

// Speed, for runs only: takes effect from the CPU's next move. (The tip on the run screen has the same choice: ui_run.js)
function chooseSpeed(value) {
  setFastRuns(value === "fast");              // (game.js)
  saveSettings();
  render();
}
document.getElementById("run-speed").addEventListener("change", (e) => {
  noteSpeedKnown();                           // (run_record.js) whoever finds it here needs no tip
  chooseSpeed(e.target.value);
});

// The Sound button and the Sound setting turn sound on or off (sound.js); a card snap confirms that it is on
function chooseSound(on) {
  setSoundOn(on);
  saveSettings();
  render();
  playSound("draw");
}
document.getElementById("sound-btn").addEventListener("click", () => chooseSound(!soundOn));
// Vibration: only in the store apps, on a device that has it (sound.js)
document.getElementById("vibration-setting").hidden = !hasPlugin("Haptics");
document.getElementById("vibration").addEventListener("change", (e) => {
  setVibrationOn(e.target.value === "on");
  buzz("turn");                                    // (so that you feel what you chose; nothing if it is off now)
  saveSettings();
  render();
});
document.getElementById("sound").addEventListener("change", (e) => chooseSound(e.target.value === "on"));
// Browsers allow sound only after the player has touched the page: wake the audio
// engine on every tap, click and key press (cheap once it is running).
// `capture: true` runs this before any other handler, so the sound of that very tap plays.
for (const type of ["pointerdown", "keydown"]) {
  document.addEventListener(type, unlockAudio, { capture: true });
}

// Changing the deck or the number of CPUs starts a new game. If a game is under way,
// ask first with a bar inside the page (the browser's pop-up dialogs are blocked in
// some places). `pendingChange` holds the function to run if the player says yes
// (functions are ordinary values in JS, so we can store one and call it later).
let pendingChange = null;
let pendingQuestion = null;     // function giving the question text for the bar that is open

// Put the dropdowns that start a new game back to what the game is actually using
function syncSettingDropdowns() {
  document.getElementById("sort-mode").value = state.sortMode;
  document.getElementById("cpu-mode").value = state.cpuMode;
  document.getElementById("deck-size").value = String(DECK_SIZE);
  document.getElementById("cpu-count").value = String(state.numPlayers - 1);
  document.getElementById("reshuffles").value = limitToOption(state.maxReshuffles);
  document.getElementById("round-limit").value = limitToOption(state.roundLimit);
  document.getElementById("reentries").value = limitToOption(state.maxReentries);
  document.getElementById("layoff").value = state.layoffMode;
  document.getElementById("practice").value = practiceOn ? "on" : "off";
  document.getElementById("run-speed").value = fastRuns ? "fast" : "normal";
  syncSegments();
}

/* ---------------------------------------------------------
   Dropdowns shown as a row of buttons (<select class="segmented"> in index.html), for
   settings with a few short choices: one tap instead of three, and every choice in view.
   The <select> stays in the page, squeezed out of sight, and still holds the value; a
   button only sets it and announces the change, as if the player had used the dropdown.
   So the rest of the code reads, sets and listens to the <select> and need not know.
   --------------------------------------------------------- */
// Build the buttons for one dropdown (start.js does this once for each of them)
function makeSegments(select) {
  const row = document.createElement("span");
  row.className = "segments";
  row.setAttribute("role", "group");
  for (const option of select.options) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.value = option.value;
    button.addEventListener("click", () => {
      if (select.value === option.value) return;
      select.value = option.value;
      // Setting .value from code fires no "change" event, so send one ourselves
      // (bubbles: it also reaches listeners on the elements around the dropdown)
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    row.append(button);
  }
  select.after(row);
  // The buttons replace it for everyone: out of sight, out of the Tab order, silent in screen readers
  select.classList.add("sr-only");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
}

// Make every row of buttons agree with its dropdown: the text (the language may have
// changed), which one is chosen, and whether it is locked (the room's rules, online)
function syncSegments() {
  for (const row of document.querySelectorAll("select + .segments")) {
    const select = row.previousElementSibling;
    row.setAttribute("aria-label", row.closest(".opt").querySelector("[data-i18n]").textContent);
    [...row.children].forEach((button, i) => {
      button.textContent = select.options[i].textContent;
      button.setAttribute("aria-pressed", String(button.dataset.value === select.value));
      button.disabled = select.disabled;
    });
  }
}
document.addEventListener("change", syncSegments);     // a choice that waits for "Start a new game?" shows too

// The limit dropdowns use "none" for "no limit", which is null in state
function limitToOption(limit) { return limit === null ? "none" : String(limit); }
function optionToLimit(value) { return value === "none" ? null : Number(value); }

/* ---------------------------------------------------------
   Remembering the settings between visits. They are stored in localStorage
   (the browser's small per-site key/value store) as one JSON object whose keys
   are the dropdown ids and whose values are dropdown values, e.g.
   {"cpu-count": "2", "reshuffles": "none"}. The language is stored separately
   by setLanguage() in i18n.js. localStorage can throw (private windows, blocked
   site data): then keep() holds on to the text itself, until the page is closed. The
   title screen counts on that, because it reads your settings and your game back.
   --------------------------------------------------------- */
const keptHere = {};      // key -> text: only what localStorage would not take
function keep(key, text) {
  if (progressReplaced()) return;
  try { shelf().setItem(shelfKey(key), text); delete keptHere[key]; } catch (err) { keptHere[key] = text; }
  if (typeof copySoon === "function") copySoon();   // (native_copy.js, which is not there yet while the page loads)
}
// What was kept under `key`, as an object, or null if there is nothing (or it is damaged)
function kept(key) {
  try { return JSON.parse(keptHere[key] ?? shelf().getItem(shelfKey(key))); } catch (err) { return null; }
}
function forget(key) {
  if (progressReplaced()) return;
  delete keptHere[key];
  try { shelf().removeItem(shelfKey(key)); } catch (err) { /* nothing is stored there then */ }
  if (typeof copySoon === "function") copySoon();
}

// For trying things out while developing: with ?unlocks=none or ?unlocks=all in the address, the game starts with no
// challenge done, or with all of them (run_record.js). Your own games, records and settings must not notice, so
// everything above then goes into sessionStorage: a store of this browser tab only, which survives a reload and is
// gone when the tab is closed. Only on the developer's computer, never on the public page, and not in the store
// app (window.Capacitor, see start.js), which calls itself localhost too.
const ON_THIS_COMPUTER = location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(location.hostname);
const TRYING = ON_THIS_COMPUTER && !window.Capacitor
  ? ["none", "all"].find(value => value === new URLSearchParams(location.search).get("unlocks")) : undefined;      // (undefined: a normal visit)
const shelf = () => TRYING ? sessionStorage : localStorage;
const shelfKey = key => TRYING ? `trying-${TRYING}-${key}` : key;      // (so that the two do not mix in one tab either)

// When progress was last brought in from another device (ui_move.js). Another tab may have done that since this page was loaded.
// Then the game, the records and the settings on this page belong to what was replaced, and keep() stores nothing more of them.
const MOVED_IN_KEY = "chinchon-moved-in";   // localStorage key: a time, in milliseconds
const movedInAtStart = kept(MOVED_IN_KEY);
function progressReplaced() {
  const movedIn = kept(MOVED_IN_KEY);
  return movedIn !== null && movedIn !== movedInAtStart;
}

const SETTINGS_STORAGE_KEY = "chinchon-settings";   // localStorage key for the settings object

// Save what the game is actually using (state), not what the dropdowns show
// ("sound" is soundOn in sound.js, "practice" is practiceOn above):
// a dropdown can be ahead of the game while its "start a new game?" bar is open
function saveSettings() {
  const settings = {
    "sort-mode":   state.sortMode,
    "cpu-count":   String(state.numPlayers - 1),
    "cpu-mode":    state.cpuMode,
    "sound":       soundOn ? "on" : "off",
    "vibration":   vibrationOn ? "on" : "off",
    "deck-size":   String(DECK_SIZE),
    "reshuffles":  limitToOption(state.maxReshuffles),
    "reentries":   limitToOption(state.maxReentries),
    "round-limit": limitToOption(state.roundLimit),
    "layoff":      state.layoffMode,
    "practice":    practiceOn ? "on" : "off",
    "run-speed":   fastRuns ? "fast" : "normal",
  };
  if (online.playing || tutorial.active || state.run) {
    // In an online game (or the tutorial, or a run) `state` holds other rules than yours: only remember
    // the choices that are not part of it (the sort method, sound, vibration, Practice mode and the speed of a run), on top of what was saved
    Object.assign(settings, kept(SETTINGS_STORAGE_KEY), { "sort-mode": settings["sort-mode"], "sound": settings.sound, "vibration": settings.vibration,
                                                          "practice": settings.practice, "run-speed": settings["run-speed"] });
  }
  keep(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

// Put the saved settings into `state` (when the title screen opens). A value is only
// used if its dropdown has that option, so an old or edited entry cannot break the game.
// Returns the number of CPUs to start with.
function loadSettings() {
  const saved = kept(SETTINGS_STORAGE_KEY) || {};
  // The saved value for dropdown `id` if it is one of its options, else the one marked `selected` in
  // index.html, or the first. (Not the one chosen now: that may be a room's rule, after an online game.
  // `[...select.options]` turns the HTML option list into a real array so .find() works.)
  const pick = id => {
    const options = [...document.getElementById(id).options];
    return (options.find(o => o.value === saved[id]) || options.find(o => o.defaultSelected) || options[0]).value;
  };
  state.sortMode      = pick("sort-mode");
  state.cpuMode       = pick("cpu-mode");
  state.cpuLevels     = [...CPU_MODES[state.cpuMode]];
  setSoundOn(saved.sound !== "off");          // (sound.js keeps it, not state)
  setVibrationOn(saved.vibration !== "off");
  practiceOn          = pick("practice") === "on";   // (nor is this in state: Undo never turns it back)
  setFastRuns(pick("run-speed") === "fast");  // (nor this: game.js)
  setDeckSize(Number(pick("deck-size")));
  state.rules         = { ...DEFAULT_RULES };   // (no setting for these; an online room's rules end with its game)
  state.seatRules     = state.run = null;       // (these settings are for a Classic game, not for a run: see run.js)
  state.maxReshuffles = optionToLimit(pick("reshuffles"));
  state.maxReentries  = optionToLimit(pick("reentries"));
  state.roundLimit    = optionToLimit(pick("round-limit"));
  state.layoffMode    = pick("layoff");
  return Number(pick("cpu-count"));
}

/* ---------------------------------------------------------
   Remembering the game in progress. A phone may close the app at any moment
   while it is in the background, so the game is saved whenever the page is
   hidden, or left for the title screen, whose Continue brings it back.
   snapshotGame / restoreGame in game.js do the real work; this part only stores
   the result, as JSON, in localStorage.
   --------------------------------------------------------- */
// Two places, so that a run (run.js) and a Classic game in progress never overwrite each other
const GAME_STORAGE_KEY = "chinchon-game";   // localStorage key for the saved Classic game
const RUN_STORAGE_KEY  = "chinchon-run";    // ...and for the run, with the table it is at
let savedIn = GAME_STORAGE_KEY;             // where the game on this device was last saved or loaded: the one to
                                            // come back to after the tutorial or an online game

function saveGame() {
  if (home.open) return;          // the title screen: there is no game in `state` (ui_home.js)
  if (online.playing) return;     // an online game lives on the server; keep the game of this device as it was
  if (tutorial.active) return;    // the tutorial's round is not a game to keep (tutorial.js)
  savedIn = state.run ? RUN_STORAGE_KEY : GAME_STORAGE_KEY;
  // (savedAt: when, in milliseconds, so that the title screen can put the latest game first)
  keep(savedIn, JSON.stringify({ ...snapshotGame(), savedAt: Date.now() }));
}

// What is saved under `key`, as it was stored (not checked: restoreGame does that), or null
const readSavedGame = key => kept(key);

// Put the game saved under `key` into `state`. Returns false if there is none (or it is from an
// older version of the game, or damaged), and then `state` is unchanged.
function loadGame(key = savedIn) {
  const sortMode = state.sortMode;
  if (!restoreGame(readSavedGame(key))) return false;
  state.sortMode = sortMode;          // how you sort your hand is your setting, not the game's: you may have changed it since
  savedIn = key;
  undoQuestion = null;
  runView.movedOn = state.gameOver;   // (ui_run.js) a run saved after a table goes on at the run screen, not at the old results
  // The table is already as it should be: don't play the deal animation, the deal
  // sound or the score pop-ups again (see settleTable, animateChanges and queueScorePops)
  settleTable();
  // (saved in the middle of your lay-offs: the round is not scored yet, so its pop-ups are still to come)
  scorePops = { deal: state.layoff ? 0 : state.deals, points: null };
  settleCount();                      // (ui_score.js) nor count them again in a run
  return true;
}

// "visibilitychange" fires when the page is hidden (another app, the home screen, a
// locked phone) or shown again; "pagehide" when it is being left or closed. Those
// are the last moments a phone reliably gives a page, so that is when we save.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { saveGame(); return; }
  // Back on screen: an online connection may have died meanwhile (checkConnection in
  // net.js), and the title may still say "Your turn" (renderTitle)
  checkConnection();
  render();
});
// The device is back on the network (after flight mode, a tunnel...): reconnect now
window.addEventListener("online", () => checkConnection());
window.addEventListener("pagehide", saveGame);

/* ---------------------------------------------------------
   A change of a setting that starts a new game asks first (#deck-confirm)
   --------------------------------------------------------- */
function closeConfirm(accepted) {
  document.getElementById("deck-confirm").hidden = true;
  const change = pendingChange;
  pendingChange = null;
  pendingQuestion = null;
  if (accepted && change) { change(); saveSettings(); } else syncSettingDropdowns();
}

// Is this game (the one on the table, or a saved one) under way, worth asking about before it is
// replaced? Not a fresh deal before anybody has played, nor a game that is over; but a run always
// is until it is over, because its earlier tables count too.
function gameInProgress(game = state) {
  if (game.run) return !runIsOver(game.run);
  return !game.gameOver && (game.round > 1 || game.turns > 0 || game.totals.some(total => total !== 0) ||
                            game.hands[0].length > CARDS_PER_HAND);
}

// A setting that starts a new game: `change` puts it into `state`. On the title screen that is all.
// At the table it starts the new game, after asking if one is under way. `question` is a function
// returning the text, so the bar can be written again if the language is switched while it is open
// (see applyStaticText).
function changeGameSetting(question, change) {
  endTutorial();          // (tutorial.js) a new rule is for your own game: back to it first
  const apply = () => {
    change();
    if (!home.open) newGame();
    syncSettingDropdowns();                  // (the 48-card tip's button changes the Deck dropdown too)
  };
  if (home.open || !gameInProgress()) { apply(); saveSettings(); render(); return; }
  pendingChange = apply;
  pendingQuestion = question;
  document.getElementById("deck-confirm-text").textContent = question();
  document.getElementById("deck-confirm").hidden = false;
}

// The Deck dropdown and the 48-card tip's button both come here
function chooseDeckSize(size) {
  changeGameSetting(() => t("confirm.deck", { n: size }), () => setDeckSize(size));
}
document.getElementById("deck-size").addEventListener("change", (e) => chooseDeckSize(Number(e.target.value)));
document.getElementById("deck-tip-btn").addEventListener("click", () => chooseDeckSize(48));
document.getElementById("cpu-count").addEventListener("change", (e) => {
  const cpus = Number(e.target.value);
  changeGameSetting(() => plural("confirm.cpus", cpus), () => { state.numPlayers = cpus + 1; });
});
// The rule limits also start a new game, so a game is never played under mixed rules
document.getElementById("reentries").addEventListener("change", (e) => {
  const limit = optionToLimit(e.target.value);
  changeGameSetting(() => t("confirm.rules"), () => { state.maxReentries = limit; });
});
document.getElementById("reshuffles").addEventListener("change", (e) => {
  const limit = optionToLimit(e.target.value);
  changeGameSetting(() => t("confirm.rules"), () => { state.maxReshuffles = limit; });
});
document.getElementById("round-limit").addEventListener("change", (e) => {
  const limit = optionToLimit(e.target.value);
  changeGameSetting(() => t("confirm.rules"), () => { state.roundLimit = limit; });
});
document.getElementById("layoff").addEventListener("change", (e) => {
  const mode = e.target.value;
  changeGameSetting(() => t("confirm.rules"), () => { state.layoffMode = mode; });
});
document.getElementById("deck-yes").addEventListener("click", () => closeConfirm(true));
document.getElementById("deck-no").addEventListener("click", () => closeConfirm(false));
document.getElementById("reenter-yes").addEventListener("click", () => act("reenter", true));
document.getElementById("reenter-no").addEventListener("click", () => act("reenter", false));

// Results panel buttons
document.getElementById("results-btn").addEventListener("click", () => setResultsOpen(true));
// Closing with a finger opens the results while the finger's tap is not finished: its click comes a moment later,
// and lands on whatever is under the finger by then. A click that did not begin on the results is not meant for
// them, so it goes no further. (`detail` is 0 for a click made with the keyboard, which begins nowhere.)
let pressedOnResults = false;
document.addEventListener("pointerdown", (e) => { pressedOnResults = Boolean(e.target.closest("#results")); }, { capture: true });
document.getElementById("results").addEventListener("click", (e) => {
  if (e.detail > 0 && !pressedOnResults) e.stopImmediatePropagation();
}, { capture: true });
document.getElementById("res-hide").addEventListener("click", () => setResultsOpen(false));
document.getElementById("res-next").addEventListener("click", goOn);
document.getElementById("res-layoff-done").addEventListener("click", () => act("layoffDone"));
document.getElementById("res-reenter").addEventListener("click", () => act("reenter", true));
document.getElementById("res-stayout").addEventListener("click", () => act("reenter", false));
document.getElementById("res-newgame").addEventListener("click", () => {
  if (online.playing) sendOnline({ type: "again" });   // online: a new game for the same room
  else newGame();
});

// Keyboard play (handy on a desktop). The keys call the same functions as the clicks:
//   1-8 discard (or, in closing mode, close with) that card, counted from the left
//   D draw pile, T take the top discard, C close (or cancel closing), S sort, U undo,
//   Enter next round, H help, Escape close the open panel or hide the results panel.
// While a panel (help, settings, scores) or the title screen is open, only H and Escape work: no moves behind it.
// Keys are ignored while a dropdown or text box has the focus or Ctrl/Cmd/Alt is held (browser shortcuts).
// On a focused button (the one you clicked last) Enter and Space press that button, as usual
// (and fold or unfold the Hints panel on its title line, a <summary>).
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeTopPanel(); return; }
  if (e.key === "Enter" && revealing()) { e.preventDefault(); endReveal(); return; }      // (effects.js)
  if (e.ctrlKey || e.metaKey || e.altKey || dragFrom !== null) return;
  if (["SELECT", "INPUT", "TEXTAREA"].includes(e.target.tagName)) return;

  const key = e.key.toLowerCase();
  // (in a run Enter is for the results while they are open, also when the button of the table that you used last still has the focus)
  const toResults = key === "enter" && state.run && state.phase === "roundOver" && state.showResults && !e.target.closest(".overlay");
  if (["BUTTON", "SUMMARY"].includes(e.target.tagName) && (key === "enter" || key === " ") && !toResults) return;
  if (key === "h" && move.open) return;                          // (the help would open on top of it, and Escape close the wrong one)
  if (key === "h") { setHelpOpen(!state.showHelp); e.preventDefault(); return; }
  if (home.open || runScreenOpen() || runView.infoOpen || runView.digging || state.showHelp || state.showSettings || state.showScores || state.showOnline || feedbackOpen || move.open) return;
  if (key >= "1" && key <= "9" && key.length === 1) {
    const index = Number(key) - 1;
    const el = document.querySelectorAll("#hand-0 .card")[index];
    if (el && givingFor()) { discardFrom = el.getBoundingClientRect(); giveCard(state.hands[0][index]); return; }   // (a charm; ui_run.js)
    if (!el || state.currentPlayer !== 0 || state.phase !== "discard") return;
    if (state.closing && !closeOptions(0).some(o => o.index === index)) return;
    discardFrom = el.getBoundingClientRect();        // so the card slides from where it was
    act(state.closing ? "close" : "discard", cardKey(state.hands[0][index]));
  } else if (key === "d") {
    act("draw", "deck");
  } else if (key === "t") {
    takeDiscard();
  } else if (key === "c") {
    toggleClosing();
  } else if (key === "s") {
    sortMyHand();
  } else if (key === "u") {
    undoMove();
  } else if (key === "r") {
    act("redraw");                                   // (a run with Second Look; else it is refused)
  } else if (key === "enter") {
    if (!e.repeat) goOn();                           // does nothing unless a round just ended (`repeat`: the key is being held down)
  } else {
    return;                                          // not one of our keys: let the browser have it
  }
  e.preventDefault();
});

