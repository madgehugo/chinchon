/* =========================================================
   game.js: game state and the flow of play
   ---------------------------------------------------------
   Holds `state` (everything that changes), deals rounds, runs turns for
   you and the CPUs, closes rounds and keeps score. It never builds HTML
   itself: it just calls render() and setStatus(), which live in ui.js.
   It also never stores a finished sentence: messages are kept as msg(key, data)
   (see i18n.js) so they can be shown in whichever language is current.
   ========================================================= */

"use strict";

// A CPU turn has two beats so you can follow it: first it draws (you see which
// pile it took from), then, after a pause, it discards. These are the pauses in
// milliseconds before each beat. `undo` is added to the first one after your own discard in
// a game on this device, so that you have time to notice a slip and undo it (see playHere).
// (An object, not three constants, so the tests can shorten them: server/room.js and
// tests/browser/ change the numbers inside.)
// `theft` is how long the two cards of a theft stay on show (a rival's rule in a run: theftDue in run.js).
const CPU_PAUSE = { draw: 1200, discard: 1000, undo: 800, theft: 2500 };
// The shorter pauses of the Speed setting "Fast", which is only for runs (run.js). They have no `undo`,
// because there is no Undo in a run. Like the sound (sound.js), the choice itself is not part of `state`.
const FAST_PAUSE = { draw: 500, discard: 400, theft: 1800 };
let fastRuns = false;
function setFastRuns(on) { fastRuns = on; }
// Is the game on the table one that is played fast?
const playingFast = () => fastRuns && state.run !== null;
// How long a CPU waits now before this beat, "draw" or "discard", or after a "theft"
const cpuPause = beat => (playingFast() ? FAST_PAUSE : CPU_PAUSE)[beat];

/* ---------------------------------------------------------
   1. GAME STATE: one object holding everything that changes.
   The rendering functions in ui.js only READ this; game logic WRITES it.
   Keeping state separate from display is the key design idea.
   --------------------------------------------------------- */
const state = {
  drawPile:    [],   // array of cards; the LAST element is the top card
  discardPile: [],   // same convention
  hands:       [],   // hands[p] = player p's cards (on this device seat 0 is always you)
  numPlayers:  MAX_PLAYERS,   // seats in use this game (2-4): you plus 1-3 others. All per-player arrays have this length.
                             // (the browser's first-visit defaults for this and the other settings are the
                             // `selected` options in index.html: 1 CPU, medium, 2 reshuffles, 1 re-entry)
  currentPlayer: 0,  // index of whose turn it is

  // Where we are inside a turn. Every turn is: draw -> (close, or discard).
  //   "draw"      - current player must take a card (hand has 7 cards)
  //   "discard"   - current player holds 8 cards and must discard one
  //   "roundOver" - someone closed; nothing more can be played
  phase: "draw",
  revealed: false,   // true after the round ends: show every hand face-up
  roundResult: null, // { closer, chinchon, points[], seats[] } once the round ends (seats: who played each
                     // seat at that moment, a copy of `seats` below: somebody may come back after it)
  timer: null,       // id of the pending CPU setTimeout (so we can cancel it)
  reshuffles: 0,     // how many times the draw pile has been refilled this round
  turns: 0,          // turns completed so far this round (all players); see closingAllowed
  // The moves that some charms of a run allow (CHARM_MOVES in run.js). Nothing here changes in any other game.
  charmsUsed: [{}, {}, {}, {}], // which of them each player has made this round, and how often, e.g. { redraw: 1 }
  peeking: false,    // is the top card of the draw pile face up for the player whose turn it is?
  skipNext: false,   // does the next player miss their turn?
  stakes: 1,         // what the points of this round are multiplied by
  pots: [0, 0, 0, 0], // what is in each player's pot (the charm The Pot): it grows in playOn and counts in scoreSteps
  // The discards that each player has guarded this round, as card keys (the rule guardedDiscards: see guardOf).
  // null stands for one that has left the discard pile: it no longer matters, but it counts as one of the first few.
  guarded: [[], [], [], []],
  closing: false,    // true while you are choosing which card to close with
  lastDrawn: null,   // the card you drew this turn (your hand marks it until you discard)
  sortMode: "number",// how the Sort button orders your hand: "number" or "suit"
  cpuMode: "hard",   // "easy" | "medium" | "hard" | "mixed" (see CPU_MODES)
  // How this game was played, for the achievements (achievements.js): see noteCpuMode and noteHints
  levelsUsed: [],    // every cpuMode this game was played at (the level may change during a game)
  helped: false,     // were Hints on at any time in this game?
  uncounted: false,  // has Practice mode gone back further than a normal game allows? Then the rest of this
                     // game is left out of your record and the achievements (see goBack)
  showHints: false,  // is the hand analysis table visible? (off by default)
  showSettings: false, // is the settings panel open?
  showHelp: false,   // is the help panel (rules, settings, keys) open?
  showScores: false, // is the scores panel open?
  showOnline: false, // is the online panel (create / join a room) open?
  rules: { ...DEFAULT_RULES }, // this game's scoring and closing rules (rules.js). Read them through rulesFor(p) below.
                               // (`{ ...x }` makes a copy of the object x, like dict(x) in Python)
  seatRules: null,             // in a run each player has their own rules instead: [rules of seat 0, of seat 1]
                               // (see run.js); null in every other game
  run: null,         // the run this table belongs to, with its charms (run.js); null in every other game
  maxReshuffles: MAX_RESHUFFLES, // reshuffles allowed per round (null = no limit); a setting
  roundLimit: null,  // rounds per game (null = no limit: play until one player is left); a setting
  maxReentries: null, // times each player may re-enter after elimination (null = no limit); a setting
  layoffMode: "none", // laying off leftovers after a close: "auto" | "manual" | "none"; a setting
                      // (the Node tools keep "none"; the browser starts from index.html, "auto")
  layoff: null,       // while lay-offs are under way: { order: [players, in turn order], next: index into order }

  // What every player can see: cards a player took from the discard pile are
  // known to be in their hand until they discard them again. The smart-based CPUs
  // use this to work out which cards can still come from the draw pile (unseenCards in ai.js).
  known: [[], [], [], []],
  // Which strategy each CPU uses (see STRATEGIES). Index 0 is the human.
  cpuLevels: [null, "hard", "hard", "hard"],
  // Who plays each seat: "human" (waits for clicks, or for moves sent over the network),
  // "cpu", or "away" (a human whose connection dropped in an online game: a CPU plays
  // for them until they come back; see seatAway). On one device it is you plus CPUs.
  seats: ["human", "cpu", "cpu", "cpu"],
  names: [null, null, null, null],    // online nicknames by seat (null = "You" / "CPU n"; see playerName)

  // ---- Game-level state: lasts across rounds ----
  round: 0,
  deals: 0,                           // how many times cards have been dealt (the UI plays the dealing animation when it changes)
  totals: [0, 0, 0, 0],               // running score per player (lower is better)
  inGame: [true, true, true, true],   // false = eliminated (may re-enter)
  outRound: [null, null, null, null], // the round in which each player was knocked out (null = still in; see finalStandings)
  startPlayer: 0,                     // who plays first this round (rotates)
  roundPoints: [null, null, null, null], // points from the last round (null = didn't play)
  entryScore: 0,                      // total a re-entering player starts with
  reentries: [0, 0, 0, 0],            // how many times each player has re-entered this game
  reentryPending: [],                 // human players who are out and must still choose re-enter / stay out
  ready: [false, false, false, false], // after a round: who has pressed Next round (online, every person must; see humanNext)
  gameOver: false,
  winner: null,
  status: [],                         // messages (see msg in i18n.js) shown in the status line; set by setStatus()
  summary: [],                        // messages describing how the last round ended
  notice: [],                         // messages about eliminations / re-entries after the last round
  roundDetail: null,                  // per-player breakdown of the round that just ended
  showResults: false,                 // is the results panel open?
};

// The rules that apply to player p: the one place to ask. Always ask for the player the rule is
// about: the one closing, the one whose total is checked, the holder of a leftover card, the
// owner of a meld. In most games everybody has the same ones, but not in a run (state.seatRules).
function rulesFor(p) {
  return state.seatRules ? state.seatRules[p] : state.rules;
}

/* ---------------------------------------------------------
   2. GAME SETUP: shuffle, deal, flip first discard, set turn
   --------------------------------------------------------- */
// Start a brand-new GAME: reset all scores, then start round 1.
// `cpuCount` (1-3) optionally changes how many CPUs play; omitted, it keeps the current number.
// `table` (optional, used by the online server) says who sits where: { seats, names }, one
// entry per seat. Without it, it is you in seat 0 and CPUs in the others.
// `deck` (optional, used by the tutorial) is the first round's deck in a fixed order
// instead of a shuffled one (see startRound).
function newGame(cpuCount, table, deck) {
  clearTimeout(state.timer);
  // The "New game" buttons call newGame(clickEvent), so only trust a plain number
  if (typeof cpuCount === "number") {
    state.numPlayers = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, cpuCount + 1));
  }
  state.seats = table ? [...table.seats]
                      : Array.from({ length: state.numPlayers }, (_, p) => p === 0 ? "human" : "cpu");
  state.names = table ? [...table.names] : Array(state.numPlayers).fill(null);
  state.round = 0;
  state.totals = Array.from({ length: state.numPlayers }, (_, p) => rulesFor(p).startPoints);   // (0, but for a charm)
  state.inGame = Array(state.numPlayers).fill(true);
  state.outRound = Array(state.numPlayers).fill(null);
  state.reentries = Array(state.numPlayers).fill(0);
  state.startPlayer = 0;                       // you play first in round 1
  state.roundPoints = Array(state.numPlayers).fill(null);
  state.reentryPending = [];
  state.gameOver = false;
  state.winner = null;
  state.summary = [];
  state.notice = [];
  state.levelsUsed = [state.cpuMode];
  state.helped = state.showHints;
  state.uncounted = false;
  startRound(deck);
}

// The CPU level was changed: remember that this game has (also) been played at the new one.
// Before anybody has played a turn, the new level simply replaces the old one.
function noteCpuMode() {
  if (state.gameOver) return;
  if (state.round === 1 && state.turns === 0) state.levelsUsed = [];
  if (!state.levelsUsed.includes(state.cpuMode)) state.levelsUsed.push(state.cpuMode);
}

// Hints were turned on or off: remember if this game was played with their help
function noteHints() {
  if (state.showHints && !state.gameOver) state.helped = true;
}

// Start a new ROUND within the current game: shuffle, deal to the players
// who are still in the game, flip the first discard, and begin the turns.
// `deck` (optional) replaces the shuffle with a fixed order. Cards are dealt with pop(),
// from the END of the array, so a fixed deck lists the last card to be drawn first.
function startRound(deck) {
  // Fresh shuffled deck (`[...deck]` copies the array, so the caller's stays as it was)
  state.drawPile = deck ? [...deck] : shuffle(createDeck());

  // Empty hands for each player, e.g. [[], [], []]
  state.hands = Array.from({ length: state.numPlayers }, () => []);

  // Deal one card at a time around the table (like a real dealer),
  // rather than 7 in a row to each player.
  for (let n = 0; n < CARDS_PER_HAND; n++) {
    for (let p = 0; p < state.numPlayers; p++) {
      if (state.inGame[p]) state.hands[p].push(state.drawPile.pop());   // skip eliminated players
    }
  }

  // Turn the next card face-up to start the discard pile
  state.discardPile = [state.drawPile.pop()];

  clearTimeout(state.timer);        // cancel any CPU move left from a previous round
  forgetMoves();                    // and Undo never goes back into it
  state.round++;
  state.deals++;
  state.reshuffles = 0;
  state.turns = 0;
  state.charmsUsed = Array.from({ length: state.numPlayers }, () => ({}));
  state.peeking = state.skipNext = false;
  state.stakes = 1;
  state.pots = Array(state.numPlayers).fill(0);
  state.guarded = Array.from({ length: state.numPlayers }, () => []);
  if (state.run) state.run.feats.round = noRoundFeats();        // (challenges.js)
  state.lastDrawn = null;
  state.known = Array.from({ length: state.numPlayers }, () => []);
  state.currentPlayer = state.inGame[state.startPlayer]
    ? state.startPlayer
    : nextActivePlayer(state.startPlayer);
  state.phase = "draw";
  state.revealed = false;
  state.roundResult = null;
  state.roundDetail = null;
  state.layoff = null;
  state.ready = Array(state.numPlayers).fill(false);
  state.showResults = false;

  beginTurn();
}

/* ---------------------------------------------------------
   3. TURN LOGIC: what happens when players act
   ---------------------------------------------------------
   Pattern used everywhere below:
     1. check the action is allowed (right player, right phase)
     2. change `state`
     3. call render() so the page reflects the new state
   --------------------------------------------------------- */

// If the draw pile ran out, shuffle the discard pile back in
// (leaving its top card in place so there is still something to take).
// Returns false if the pile could not be refilled (stalemate).
function refillDrawPileIfEmpty() {
  if (state.drawPile.length > 0) return true;
  if (deckIsFinished()) return false;

  state.reshuffles++;
  const top = state.discardPile.pop();
  state.discardPile.forEach(stopGuarding);
  state.drawPile = shuffle(state.discardPile);
  state.discardPile = [top];
  return true;
}

// How many more times the draw pile may be refilled this round (null = no limit).
// Everyone can see this; the board shows it and the hard CPU plans with it.
function reshufflesLeft() {
  return state.maxReshuffles === null ? null : Math.max(0, state.maxReshuffles - state.reshuffles);
}

// True when drawing from the deck is no longer possible: the pile is empty and cannot be
// refilled. The next player who draws from the deck then ends the round (a stalemate).
function deckIsFinished() {
  return state.drawPile.length === 0 && (state.discardPile.length <= 1 || reshufflesLeft() === 0);
}

// A CPU re-enters after elimination if the entry score is low enough. With a round
// limit a player who stays out can no longer win, so then the CPUs always come back.
function cpuWantsReentry() {
  return state.roundLimit !== null || state.entryScore <= CPU_REENTRY_MAX;
}

// True once the round limit has been reached: the game is decided after this round
// (or, after a tie for the lowest total, after the next round that breaks it)
function isLastRound() {
  return state.roundLimit !== null && state.round >= state.roundLimit;
}

// Nobody can close and the deck keeps running out: end the round with no
// closer. Everyone just scores their own unmatched points (no -10 bonus).
function endRoundStalemate() {
  state.roundDetail = buildRoundDetail(null, false, state.hands.map(() => 0));
  state.roundDetail.forEach(d => { if (d) countPoints(d, null); });
  const points = state.roundDetail.map(d => d ? d.points : 0);      // (0: sat this round out)
  state.roundResult = { closer: null, chinchon: false, points, seats: [...state.seats] };
  state.showResults = true;
  state.phase = "roundOver";
  state.revealed = true;

  state.summary = [roundHeadline(), msg("sum.points", { list: pointsList(points, null, false) })];
  render();
  setStatus(...state.summary);
  scoreRound(null, { chinchon: false }, points);
}

// Work out what a player scores in the round that is over, from their entry `d` of state.roundDetail
// (`closer`: who closed it, or null). In a run the steps are kept too, for the results screen (ui_score.js).
function countPoints(d, closer) {
  const steps = scoreSteps(d.unmatched, rulesFor(d.p), {
    closed: d.p === closer,
    closerRules: closer === null || d.p === closer ? null : rulesFor(closer),
    stakes: state.stakes,
    pot: state.pots[d.p],
  });
  d.points = steps[steps.length - 1].total;
  if (state.seatRules) d.steps = steps;
}

// The data behind "Round points: You: 5 | CPU 1: 3" (the "list" placeholder in i18n.js):
// one row per player who took part in the round. Players who sat it out are left
// out, and so is anyone who is out by the time this is called.
function pointsList(points, closer, chinchon) {
  return points
    .map((pts, p) => ({ p, pts, chinchon: chinchon && p === closer }))
    .filter(row => state.inGame[row.p]);
}

// ---- Guarded discards (the rule guardedDiscards, of a rival in a run) ----
// Some players guard their first few discards of a round: nobody else may take those, in any way.
// Whatever takes a card from the discard pile must ask here first, and so must a CPU that thinks about it.

// Is player p about to miss their turn, thanks to the charm Siesta?
const isAsleep = p => state.skipNext && state.phase !== "roundOver" && p === nextActivePlayer(state.currentPlayer);

// Who keeps player p from taking `card` from the discard pile? A seat, or null if it is free to take.
// (Somebody who is asleep guards nothing.)
function guardOf(card, p) {
  const guard = state.guarded.findIndex((keys, q) => q !== p && keys.includes(cardKey(card)) && !isAsleep(q));
  return guard < 0 ? null : guard;
}
// May player p take the top discard? (Not if there is none.)
const mayTakeTop = p => state.discardPile.length > 0 && guardOf(topDiscard(), p) === null;

// Player p has just discarded `card` and plays on: do they guard it?
function guardDiscard(p, card) {
  if (state.guarded[p].length < rulesFor(p).guardedDiscards) state.guarded[p].push(cardKey(card));
}
// `card` leaves the discard pile. If somebody discards it again later, it is a card like any other.
function stopGuarding(card) {
  state.guarded = state.guarded.map(keys => keys.map(key => key === cardKey(card) ? null : key));
}

// Move a card from a pile into a player's hand.
// source is "deck" (face-down draw pile) or "discard" (top face-up card).
// Returns the card, or null if the round ended in a stalemate instead.
function drawCard(player, source) {
  let card;
  if (source === "discard") {
    card = state.discardPile.pop();
    stopGuarding(card);
    state.known[player].push(card);       // everyone saw them take it
    noteTaken(player, card);              // (challenges.js)
  } else {
    if (!refillDrawPileIfEmpty()) {
      endRoundStalemate();
      return null;
    }
    card = state.drawPile.pop();
  }
  state.hands[player].push(card);
  return card;
}

// Move the card at position `cardIndex` from a hand onto the discard pile.
function discardCard(player, cardIndex) {
  const [card] = state.hands[player].splice(cardIndex, 1);   // remove 1 item
  state.discardPile.push(card);

  const k = state.known[player];                  // no longer a secret: it's on the pile
  const at = k.indexOf(card);
  if (at >= 0) k.splice(at, 1);
  return card;
}

// ---- Rearranging a hand (state changes only; ui.js handles the dragging) ----
// Put player p's hand in the order given by `keys` (card keys such as "o12", see cardKey
// in rules.js). Cards are named by key, not by position, because over the network a
// position can be out of date. Ignored unless `keys` names exactly the cards in the hand.
function setHandOrder(p, keys) {
  const hand = state.hands[p];
  if (!hand || keys.length !== hand.length) return;
  const byKey = new Map(hand.map(card => [cardKey(card), card]));
  const ordered = keys.map(key => byKey.get(key));
  if (ordered.some(card => !card) || new Set(keys).size !== keys.length) return;
  hand.splice(0, hand.length, ...ordered);    // replace the contents, keeping the same array
  render();
}

// A sorted copy of a hand, for the "Sort hand" button. The "Sort by" setting picks the method:
//   "number": by value (1..12), ties broken by suit. Good for spotting groups.
//   "suit":   by suit, then by value. Good for spotting runs.
// (sort() compares two cards at a time; a negative result puts `a` first, and
// `x || y` means "use y only when x is 0", i.e. a tie-breaker.)
function sortedHand(hand, mode) {
  const bySuit  = (a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);
  const byValue = (a, b) => rankIndex(a) - rankIndex(b);
  return [...hand].sort(mode === "suit"
    ? (a, b) => bySuit(a, b)  || byValue(a, b)
    : (a, b) => byValue(a, b) || bySuit(a, b));
}

// Pass the turn to the next player. Order is clockwise around the table:
// you (bottom) -> CPU 1 (left) -> CPU 2 (top) -> CPU 3 (right) -> you.
// With fewer CPUs the order is the same, just shorter (see SEAT_AREAS in ui.js).
// (Eliminated players are skipped.)
// `state.skipNext` (the charm Siesta) makes the next player miss their turn, which counts as played.
function endTurn() {
  state.turns++;
  state.lastDrawn = null;
  state.peeking = false;
  state.currentPlayer = nextActivePlayer(state.currentPlayer);
  let asleep = null;
  if (state.skipNext) {
    asleep = state.currentPlayer;
    state.skipNext = false;
    state.turns++;
    state.currentPlayer = nextActivePlayer(asleep);
  }
  state.phase = "draw";
  beginTurn(asleep);
}

// Players still in the game, e.g. [0, 2, 3]
function activePlayers() {
  return state.inGame.map((isIn, p) => isIn ? p : -1).filter(p => p >= 0);
}

// The next player clockwise after `from` who is still in the game
function nextActivePlayer(from) {
  for (let i = 1; i <= state.numPlayers; i++) {
    const p = (from + i) % state.numPlayers;
    if (state.inGame[p]) return p;
  }
  return from;
}

// Is seat p played by a person who is here (on this device or connected)? "away" seats
// are humans who lost their connection: the CPU plays for them, so they count as not human.
function isHuman(p) {
  return state.seats[p] === "human";
}

// Whose turn it is. With the deck used up, clicking it ends the round: this says so before it happens.
const turnMessage = () => msg(deckIsFinished() ? "msg.turnDeckDone" : "msg.turn", { who: state.currentPlayer });

// Show the table, then either wait for the human or schedule the CPU's move.
// The status message names the player (`who`); i18n.js then says "Your turn..." to that
// player and "Ana is playing..." to everyone else (see the .you / .cpu keys there).
// `asleep` (optional): the player whose turn was just skipped.
function beginTurn(asleep = null) {
  state.closing = false;     // never carry "closing mode" into another turn
  render();
  setStatus(...(asleep === null ? [] : [msg("msg.asleep", { who: asleep })]), turnMessage());
  if (!isHuman(state.currentPlayer)) {
    state.timer = setTimeout(cpuTurn, cpuPause("draw"));   // run cpuTurn() after a pause
  }
}

// ---- Human actions (called through ACTIONS below: from clicks, or from the network) ----
// Each one first checks that the move is allowed (right player, right moment) and does
// nothing otherwise, so a stale click or a message from a cheating client changes nothing.

// The position of the card with key `key` in player p's hand, or -1
const indexOfKey = (p, key) => state.hands[p].findIndex(card => cardKey(card) === key);

function humanDraw(p, source) {
  if (state.currentPlayer !== p || !isHuman(p) || state.phase !== "draw") return;   // not allowed now
  if (source === "discard" && !mayTakeTop(p)) return;

  const card = drawCard(p, source);
  if (!card) return;                     // null = stalemate already ended the round
  holdDrawnCard(card);
  render();
  setStatus(drewMessage(p, source, card));
}

// The person whose turn it is has taken `card`, from wherever: now they must discard
function holdDrawnCard(card) {
  state.lastDrawn = card;                // objects compare by identity, so this marks exactly this card
  state.peeking = false;
  state.phase = "discard";
}

// What everyone is told about a draw: the player who drew is asked to discard, the others
// see a toast "Ana drew from the draw pile..." (the .you / .cpu keys in i18n.js). The card
// is only named when it came from the discard pile, where everyone saw it.
function drewMessage(p, source, card) {
  return source === "discard" ? msg("msg.tookDiscard", { who: p, card })
                              : msg("msg.drewDeck", { who: p });
}

function humanDiscard(p, key) {
  if (state.currentPlayer !== p || !isHuman(p) || state.phase !== "discard") return;
  const index = indexOfKey(p, key);
  if (index < 0) return;
  playOn(p, index);
}

// What will be in player p's pot if they could close now but play on (the charm The Pot; 0 for everybody else)
const potIfPlayedOn = p => Math.min(rulesFor(p).potMax, state.pots[p] + rulesFor(p).potStep);

// Player p plays on instead of closing the round: discard the card at position `index` and pass the turn.
// If they could have closed, that fills their pot, for those who have one (the charm The Pot, in a run).
function playOn(p, index) {
  const yourRun = state.run && p === 0;
  // (working out the closes takes a moment, so only for whom it matters)
  const passedUp = rulesFor(p).potStep || yourRun ? closeOptions(p) : [];
  if (passedUp.length) {
    state.pots[p] = potIfPlayedOn(p);
    if (yourRun) notePassedUp(passedUp);          // (challenges.js)
  }
  guardDiscard(p, discardCard(p, index));
  endTurn();
}

// Close the round by discarding the card with key `key`. Only a card that allows a
// legal close is accepted (closeOptions); the round then ends (closeRound).
function humanCloseWith(p, key) {
  if (state.currentPlayer !== p || !isHuman(p) || state.phase !== "discard") return;
  const index = indexOfKey(p, key);
  if (!closeOptions(p).some(o => o.index === index)) return;
  closeRound(p, index);
}

// Nobody may close during the first lap of a round: every player still in the
// round must have played one turn first. `state.turns` counts the turns completed
// this round, so with 4 players the starter's second turn (turns = 4) is the first
// one where closing is allowed. Applies to the human and the CPUs alike, except to a player whose
// own rules let them close at once (closeInFirstLap).
function closingAllowed(p) {
  return rulesFor(p).closeInFirstLap || state.turns >= activePlayers().length;
}

// Every card player p could discard to close the round, with what that would score (before Órdago doubles it).
// Returns [{ index, info }, ...] (empty if they cannot close this turn). It takes the player,
// not a hand, because the rules for closing are the player's (rulesFor), and so is the pot that comes off the score.
function closeOptions(p) {
  const hand = state.hands[p];
  const options = [];
  if (!closingAllowed(p)) return options;         // still the first lap
  hand.forEach((card, index) => {
    const info = getCloseInfo(hand.filter((c, j) => j !== index), rulesFor(p));
    if (info.closerScore !== null) info.closerScore -= state.pots[p];       // (null: no close, or a Chinchón)
    if (info.canClose) options.push({ index, info });
  });
  return options;
}

// A CPU turn happens in two beats, with a pause between them (see CPU_PAUSE):
//   beat 1, cpuTurn():       draw a card and show where it came from
//   beat 2, cpuFinishTurn(): close the round, or discard, then pass the turn
// Once per table, a thief among the rivals of a run steals a card before beat 1 (theftDue in run.js). Then
// cpuTurn() shows that, and is called a second time for the draw.
// The strategy (see STRATEGIES) makes the actual decisions.
function cpuStrategy(p) {
  return STRATEGIES[state.cpuLevels[p]] || STRATEGIES.hard;
}

function cpuTurn() {
  const p = state.currentPlayer;
  // Stale timer: an away player came back in the meantime and plays this turn themselves
  if (state.phase !== "draw" || isHuman(p)) return;
  if (theftDue(p)) {
    stealCard(p);
    showTheft();
    return;
  }
  const source = cpuStrategy(p).chooseSource(p);
  const card = drawCard(p, source);
  if (!card) return;                      // null = stalemate ended the round

  state.phase = "discard";                // (this only matters to the human's buttons)
  render();                               // the discard pile / draw pile count change here
  setStatus(drewMessage(p, source, card));
  state.timer = setTimeout(cpuFinishTurn, cpuPause("discard"));
}

// The pause in which you see which card was stolen and which you have for it. Then the CPU goes on with its turn.
function showTheft() {
  const { took, left } = theftOnShow();   // (run.js)
  render();
  setStatus(msg("msg.theft", { who: state.currentPlayer, took, left }));
  state.timer = setTimeout(cpuTurn, cpuPause("theft"));
}

function cpuFinishTurn() {
  if (state.phase !== "discard" || isHuman(state.currentPlayer)) return;   // stale timer
  const p = state.currentPlayer;
  const strategy = cpuStrategy(p);

  const closeIndex = strategy.chooseClose(p);
  if (closeIndex !== null) {
    closeRound(p, closeIndex);
    return;
  }

  playOn(p, strategy.chooseDiscard(p));
}

// What the results screen shows: for every player who took part in the round,
// how their 7 cards split into melds and leftover cards, and the points they
// score. (`closer` is null after a stalemate.) A Chinchón is shown as a single
// run, since the best split for scoring might cut it into 3 + 4. (With the charm Little
// Chinchón one card may be left over beside it.)
function buildRoundDetail(closer, chinchon, points) {
  return state.hands.map((hand, p) => {
    if (!state.inGame[p]) return null;              // sat this round out
    const ev = evaluateHand(hand, rulesFor(p));
    const run = chinchon && p === closer ? chinchonRun(hand, rulesFor(p)) : null;
    const unmatched = run ? hand.filter(card => !run.includes(card)) : ev.unmatched;
    const melds = run
      ? [{ type: "run", cards: inMeldOrder(run) }]
      : ev.melds.map(m => ({ type: m.type, cards: inMeldOrder(m.cards) }));
    return {
      p,
      // `laid`: cards other players laid off onto this meld, as { card, by: player }
      melds: melds.map(m => ({ ...m, laid: [] })),
      unmatched: [...unmatched].sort((a, b) => rankIndex(a) - rankIndex(b)),
      laidOff: [],                                  // this player's cards that went onto others' melds
      points: points[p],                            // what this player scores this round (countPoints has the last word)
      closer: p === closer,
      chinchon: run !== null,
    };
  });
}

// ---- End of round ----
// `closer` discards their last card and the round ends. Everyone's hand is
// evaluated: the closer gets their closing score (-10 bonus, or their
// unmatched points); everyone else gets their own unmatched points.
// With the lay-off rule on, the other players first lay off leftover cards
// (see LAYING OFF below), and only then is the round scored.
// scoreRound() then adds them to the running totals.
function closeRound(closer, discardIndex) {
  state.closing = false;
  discardCard(closer, discardIndex);
  const info = getCloseInfo(state.hands[closer], rulesFor(closer));

  const points = state.hands.map((hand, p) =>
    p === closer ? info.closerScore : evaluateHand(hand, rulesFor(p)).points);

  state.roundResult = { closer, chinchon: info.chinchon, points, seats: [...state.seats] };
  state.roundDetail = buildRoundDetail(closer, info.chinchon, points);
  state.showResults = true;
  state.phase = "roundOver";
  state.revealed = true;

  // Nobody lays off after a Chinchón (the game is over) or a close with no unmatched cards (-10)
  const layoffs = state.layoffMode !== "none" && !info.chinchon && !info.perfect;
  state.layoff = layoffs ? { order: layoffOrder(closer), next: 0 } : null;
  continueLayoffs();
}

// Did the round on the results screen end with a "perfect" close: no unmatched cards, and not a
// Chinchón? (`perfect` in getCloseInfo, but for a round that is over. The closer never lays
// off, so their leftover cards on the results screen are the ones they closed with.)
function closedPerfectly() {
  const { closer, chinchon } = state.roundResult;
  return closer !== null && !chinchon && state.roundDetail[closer].unmatched.length === 0;
}

// How the round that is over ended, as a message: "CPU 1 closed the round."
// (the .you / .cpu form is picked when the message is shown, so each player reads it from their side)
function roundHeadline() {
  const { closer, chinchon } = state.roundResult;
  return closer === null ? msg("sum.stalemate") : msg(chinchon ? "sum.chinchon" : "sum.closed", { who: closer });
}

// The second half of closeRound, once every lay-off is done: the round's points
// (the leftovers each player still holds) are final, so announce and score them.
function finishClose() {
  const { closer, chinchon } = state.roundResult;
  // (After a Chinchón, which wins the game, nobody's points count any more.)
  state.roundDetail.forEach(d => { if (d && !chinchon) countPoints(d, closer); });
  const points = state.roundResult.points.map((pts, p) =>
    state.roundDetail[p] ? state.roundDetail[p].points : pts);
  state.roundResult.points = points;
  render();

  state.summary = [roundHeadline(), msg("sum.points", { list: pointsList(points, closer, chinchon) })];
  setStatus(...state.summary);

  scoreRound(closer, { chinchon }, points);
}

/* ---------------------------------------------------------
   LAYING OFF (the "Lay off leftovers" setting, state.layoffMode)
   ---------------------------------------------------------
   After a close, the other players take turns, clockwise from the closer, to
   lay off leftover cards onto any other player's melds (the closer's or another
   player's), including cards laid off before them. Each laid-off card no longer
   counts against its owner. The CPUs always lay off as well as they can
   (bestLayoff in rules.js); so do you in "auto" mode. In "manual" mode play stops
   at your turn until you have placed your cards and pressed Done.
   Everything happens in state.roundDetail (the results screen); the hands stay as they were.
   --------------------------------------------------------- */

// Who lays off, in turn order: everyone who played the round except the closer, clockwise from the closer
function layoffOrder(closer) {
  const order = [];
  for (let i = 1; i < state.numPlayers; i++) {
    const p = (closer + i) % state.numPlayers;
    if (state.roundDetail[p]) order.push(p);
  }
  return order;
}

// Play the lay-offs from state.layoff.next on. Stops (returns) at a human's turn in manual
// mode, unless they have no leftover cards; humanLayoffDone() then carries on from there.
function continueLayoffs() {
  const lo = state.layoff;
  while (lo && lo.next < lo.order.length) {
    const p = lo.order[lo.next];
    if (isHuman(p) && state.layoffMode === "manual" && state.roundDetail[p].unmatched.length > 0) {
      render();
      setStatus(msg("msg.layoff", { who: p }));
      return;
    }
    autoLayoff(p);
    lo.next++;
  }
  state.layoff = null;
  finishClose();
}

// True while the game is waiting for player p to lay off their cards (manual mode)
function awaitingLayoff(p) {
  return state.layoff !== null && state.layoff.order[state.layoff.next] === p;
}

// Every meld player p may lay off onto: the melds of every other player in the round,
// each with the cards laid off on it so far. [{ owner, index, cards, rules }, ...]
// (rules: the owner's, which say what fits on it; see bestLayoff in rules.js)
function layoffTargets(p) {
  const targets = [];
  state.roundDetail.forEach((d, owner) => {
    if (!d || owner === p || !rulesFor(owner).takesLayoffs) return;
    d.melds.forEach((m, index) => targets.push({ owner, index, cards: meldCards(m), rules: rulesFor(owner) }));
  });
  return targets;
}

// All the cards of a meld on the results screen: its own and the ones laid off on it
const meldCards = m => [...m.cards, ...m.laid.map(l => l.card)];

// Unmatched points of a list of cards, by the rules of whoever holds them
const pointsOfCards = (cards, rules) => cards.reduce((sum, card) => sum + cardPoints(card, rules), 0);

// Player p lays off leftover card number `cardIndex` onto meld `index` of player `owner`.
// Returns false, changing nothing, if the card does not fit there.
function layOff(p, cardIndex, owner, index) {
  const d = state.roundDetail[p];
  const target = owner !== p && state.roundDetail[owner] && rulesFor(owner).takesLayoffs && state.roundDetail[owner].melds[index];
  const card = d.unmatched[cardIndex];
  if (!target || !card || !isMeld([...meldCards(target), card], rulesFor(owner))) return false;
  d.unmatched.splice(cardIndex, 1);
  d.laidOff.push(card);
  target.laid.push({ card, by: p });
  d.points = pointsOfCards(d.unmatched, rulesFor(p));
  return true;
}

// Player p takes back laid-off card number `laidIndex` from meld `index` of player `owner`
// (your undo in manual mode). Only allowed if the meld is still a meld without it.
function takeBack(p, owner, index, laidIndex) {
  const target = state.roundDetail[owner] && state.roundDetail[owner].melds[index];
  const laid = target && target.laid[laidIndex];
  if (!laid || laid.by !== p) return false;
  const rest = meldCards(target).filter(card => card !== laid.card);
  if (!isMeld(rest, rulesFor(owner))) return false;   // another card hangs on this one
  const d = state.roundDetail[p];
  target.laid.splice(laidIndex, 1);
  // (found by key, not as the same object: after a saved game is restored, the copy in
  // d.laidOff and the one on the meld are two separate objects)
  d.laidOff.splice(d.laidOff.findIndex(card => cardKey(card) === cardKey(laid.card)), 1);
  d.unmatched.push(laid.card);
  d.unmatched.sort((a, b) => rankIndex(a) - rankIndex(b));
  d.points = pointsOfCards(d.unmatched, rulesFor(p));
  return true;
}

// The best lay-off for player p, played out card by card
function autoLayoff(p) {
  const d = state.roundDetail[p];
  const targets = layoffTargets(p);
  for (const { card, meld } of bestLayoff(d.unmatched, targets, rulesFor(p))) {
    layOff(p, d.unmatched.indexOf(card), targets[meld].owner, targets[meld].index);
  }
}

// ---- A human's lay-offs in manual mode (from the results panel in ui.js, through ACTIONS) ----
// The leftover card is named by key, like the cards of a hand (see setHandOrder).
// Returns false, changing nothing, when it is not p's turn to lay off or the card does not fit.
function humanLayOff(p, key, owner, index) {
  if (!awaitingLayoff(p) || !isHuman(p)) return false;
  const cardIndex = state.roundDetail[p].unmatched.findIndex(card => cardKey(card) === key);
  if (cardIndex < 0 || !layOff(p, cardIndex, owner, index)) return false;
  render();
  return true;
}
function humanTakeBack(p, owner, index, laidIndex) {
  if (!awaitingLayoff(p) || !isHuman(p)) return false;
  const ok = takeBack(p, owner, index, laidIndex);
  render();
  return ok;
}
// "Done": the players after p lay off, then the round is scored
function humanLayoffDone(p) {
  if (!awaitingLayoff(p) || !isHuman(p)) return;
  state.layoff.next++;
  continueLayoffs();
}

/* ---------------------------------------------------------
   4. SCORING: totals, elimination, re-entry, next round
   ---------------------------------------------------------
   After every round:
     1. each player's round points are added to their total
     2. anyone above the score limit (rulesFor(p).scoreLimit) is eliminated
     3. eliminated players may RE-ENTER, starting with the same total as
        the highest-scoring player still in the game (the "entry score").
        CPUs decide automatically; the human is asked.
     4. if only one player is left in the game, they win
   With a round limit (state.roundLimit), the game also ends after that many rounds:
   the lowest total among the players still in wins, and a tie means one more round.
   --------------------------------------------------------- */
function scoreRound(closer, info, points) {
  state.notice = [];            // forget last round's eliminations / re-entries
  state.roundPoints = points.map((pts, p) => state.inGame[p] ? pts : null);

  // Chinchón ends the whole game immediately (traditional rule). Without that rule it scores
  // nothing for the closer (closerScore is null), and the game goes on.
  if (info.chinchon && rulesFor(closer).chinchonEndsGame) {
    endGame(closer, "reason.chinchon");
    return;
  }

  // 1. Add the round's points to the running totals
  for (let p = 0; p < state.numPlayers; p++) {
    if (state.inGame[p]) state.totals[p] += points[p] ?? 0;   // ?? = "if null, use 0"
  }

  // 2. Eliminate anyone over the limit
  const busted = [];
  for (let p = 0; p < state.numPlayers; p++) {
    if (state.inGame[p] && state.totals[p] > rulesFor(p).scoreLimit) {
      state.inGame[p] = false;
      state.outRound[p] = state.round;
      busted.push(p);
    }
  }
  const notes = [];
  // (one message for them all, since they have the same limit; if players ever have different
  // limits, this needs one message per limit)
  if (busted.length) notes.push(msg("notice.out", { limit: rulesFor(busted[0]).scoreLimit, names: busted }));

  // Edge case: everyone went over the limit in the same round. The lowest total wins the game,
  // among the players whose rules let them win like that (in a run you have lost: see run.js).
  const active = activePlayers();
  if (active.length === 0) {
    const eligible = busted.filter(p => rulesFor(p).mayWinWhenOver);
    const winner = (eligible.length ? eligible : busted).reduce((a, b) => state.totals[a] <= state.totals[b] ? a : b);
    const byTotal = !eligible.length || eligible.length === busted.length;
    endGame(winner, byTotal ? "reason.allOut" : "reason.outLoses");
    return;
  }

  // Only one player left under the limit: they win, and nobody gets to re-enter.
  if (active.length === 1) {
    state.notice = notes;
    endGame(active[0], "reason.lastStanding");
    return;
  }

  // Round limit reached: the lowest total among the players still in wins. A tie for
  // the lowest total means one more round for everyone still in, then the same check.
  // Nobody re-enters any more: an eliminated player could no longer win.
  if (isLastRound()) {
    const lowest = Math.min(...active.map(p => state.totals[p]));
    const leaders = active.filter(p => state.totals[p] === lowest);
    state.notice = notes;
    if (leaders.length === 1) {
      endGame(leaders[0], "reason.roundLimit");
      return;
    }
    notes.push(msg("notice.tieBreak", { score: lowest, names: leaders }));
    finishRoundScoring();
    return;
  }

  // 3. Re-entry. The entry score is the highest total among players still in.
  state.entryScore = Math.max(...active.map(p => state.totals[p]));
  const returned = [];
  for (let p = 0; p < state.numPlayers; p++) {          // CPUs (and away players) decide automatically
    if (!isHuman(p) && !state.inGame[p] && canReenter(p) && cpuWantsReentry()) {
      reenter(p);
      returned.push(p);
    }
  }
  if (returned.length) {
    notes.push(msg("notice.reentered", { score: state.entryScore, names: returned }));
  }
  state.notice = notes;

  // Humans who are out and still allowed back must choose (buttons appear; see renderControls)
  state.reentryPending = playersOut().filter(p => isHuman(p) && canReenter(p));
  if (state.reentryPending.length) {
    askReentry();
    return;
  }
  finishRoundScoring();
}

// Players who are out of the game, e.g. [1]
function playersOut() {
  return state.inGame.map((isIn, p) => isIn ? -1 : p).filter(p => p >= 0);
}

// Show the re-entry question to whoever still has to answer it (one message per player:
// "You may re-enter below" to them, "Waiting for Ana..." to the others)
function askReentry() {
  render();
  setStatus(...state.summary, ...state.notice,
            ...state.reentryPending.map(p => msg("msg.mayReenter", { who: p })));
}

// Has player p any re-entries left under the re-entry limit?
function canReenter(p) {
  return state.maxReentries === null || state.reentries[p] < state.maxReentries;
}

// Put a player back in the game with the entry score
function reenter(p) {
  state.inGame[p] = true;
  state.outRound[p] = null;
  state.totals[p] = state.entryScore;
  state.reentries[p]++;
}

// Called when human player p answers the re-entry question. Once everyone has answered,
// the round's scoring is finished.
function humanReenter(p, wantsIn) {
  if (!state.reentryPending.includes(p)) return;
  state.reentryPending = state.reentryPending.filter(q => q !== p);
  if (wantsIn) reenter(p);
  if (state.reentryPending.length) askReentry();
  else finishRoundScoring();
}

// 4. Wait for "Next round" (a game with one player left was already ended in step 2)
function finishRoundScoring() {
  if (state.run) noteRound();         // (challenges.js)
  render();
  setStatus(...state.summary, ...state.notice, msg("msg.pressNext"));
}

// `reason` is a message key ("reason.chinchon", ...), not a sentence
function endGame(winner, reason) {
  state.gameOver = true;
  state.winner = winner;
  state.reentryPending = [];
  if (state.run) {
    noteRound();                      // (challenges.js; before finishTable, while the run is still at this table)
    finishTable();                    // (run.js) on to a charm, or the end of the run
  }
  render();
  // Short on purpose: the round summary and totals are in the results panel
  setStatus(msg("msg.gameOver", { winner, reason }));
}

// The final ranking, as a list of players, best first: the winner, then the others still in (by
// total), then those who are out, the last one knocked out first. Players knocked out in the same
// round are ranked by total. Who re-entered and went out again counts from the last time.
// (sort() takes a function that compares two players; `x || y` means "use y only when x is 0", a tie.)
function finalStandings() {
  const lasted = p => state.inGame[p] ? Infinity : state.outRound[p];
  const compare = (a, b) => {
    if (a === state.winner || b === state.winner) return a === state.winner ? -1 : 1;
    if (lasted(a) !== lasted(b)) return lasted(b) > lasted(a) ? 1 : -1;     // (not lasted(b) - lasted(a): Infinity - Infinity is NaN)
    return state.totals[a] - state.totals[b];
  };
  return state.totals.map((total, p) => p).sort(compare);
}

// Is the round over and scored, with nothing left to answer, so that the next one may start?
function roundCanAdvance() {
  return state.phase === "roundOver" && !state.layoff && !state.reentryPending.length && !state.gameOver;
}

// Has every person at the table pressed Next round? (CPUs and away players never hold it up)
function everyoneReady() {
  return state.seats.every((seat, p) => seat !== "human" || state.ready[p]);
}

// Player p pressed "Next round". In an online game every person must press it, so that
// nobody's look at the results is cut short by a quicker player; on one device there is
// only you, so the next round starts at once.
function humanNext(p) {
  if (!isHuman(p) || !roundCanAdvance()) return;
  state.ready[p] = true;
  if (everyoneReady()) nextRound();
  else render();
}

// Start the next round: rotate the starting player, then deal again. (The online server
// also calls this directly when someone has waited too long for the others; see room.js.)
function nextRound() {
  if (!roundCanAdvance()) return;
  state.startPlayer = nextActivePlayer(state.startPlayer);
  startRound();
}

// ---- Skip to the end: you are out, and the CPUs play the rest of the game without pauses ----
// Play on for about `ms` milliseconds, or until the game is over. The CPUs make the same moves as
// always (cpuTurn, cpuFinishTurn), only without waiting for their timers. It never stops between two
// rounds, and it answers "no" if you are asked to re-enter. Like Undo it is not one of the ACTIONS,
// so the server never runs it: skipToEnd in ui.js calls this, again and again until the game is over.
// (Hard CPUs need a second or more for the rest of a game, and a browser is frozen while a
// function runs, hence the short turns.)
let playingAhead = false;           // true meanwhile: render() and setStatus() in ui.js then draw nothing
function playAhead(ms) {
  const until = Date.now() + ms;
  playingAhead = true;
  try {
    while (!state.gameOver && (Date.now() < until || state.phase === "roundOver")) {
      clearTimeout(state.timer);    // the pause that the last move began
      if (state.phase === "draw") cpuTurn();
      else if (state.phase === "discard") cpuFinishTurn();
      else if (state.reentryPending.includes(0)) humanReenter(0, false);
      else nextRound();
    }
    clearTimeout(state.timer);
  } finally {
    playingAhead = false;           // (`finally` runs even after an error, as in Python)
  }
}

/* ---------------------------------------------------------
   5. SAVING AND RESTORING A GAME
   ---------------------------------------------------------
   A phone may close the app whenever it is in the background, so ui.js saves
   the game in progress (in localStorage) when the page is hidden, and restores
   it when the page opens again. The functions here only turn `state` into a
   plain object and back; they never touch the page or the storage, so the Node
   tools can test them (and a future server could use them as they are).
   --------------------------------------------------------- */
const SAVE_VERSION = 18;   // bump when the shape of `state` changes: older saves are then ignored,
                          // unless upgradeSave knows how to bring them up to date
                          // (2: laying off, state.layoffMode and state.layoff;
                          //  3: several human seats, state.seats, state.names and state.reentryPending;
                          //  4: state.ready, for Next round with several people;
                          //  5: state.levelsUsed, state.helped and roundResult.seats, for the achievements;
                          //  6: state.rules;
                          //  7: state.uncounted, for Undo in Practice mode;
                          //  8: state.seatRules, state.redrawsUsed and state.run, for runs;
                          //  9: state.outRound, for the final standings;
                          //  10: state.charmsUsed (instead of redrawsUsed), peeking, skipNext and stakes, for more charms;
                          //  11: state.run.rivals and learned, for other rivals in every run;
                          //  12: state.run.strong, for the tough rivals at the last tables;
                          //  13: state.run.mastered, for the stronger rules that La Abuela has learned;
                          //  14: the steps in state.roundDetail, for the results of a round in a run;
                          //  15: state.pots, and state.run.pool, grudges, rerolls and feats, for the Pot, Grudge and the challenges;
                          //  16: state.guarded and state.run.theft, for a rival who guards discards and one who steals;
                          //  17: state.run.feats.table.fours, for the challenge of Hands Off;
                          //  18: state.run.feats.resets and wasReset, for resetting the challenges)
// Fields of `state` that describe this moment on screen rather than the game, so are not saved
const UNSAVED_FIELDS = ["timer", "closing", "showSettings", "showHelp", "showScores", "showOnline"];

// Fields that always hold a list. Worked out here, as the file loads, because some others (roundDetail,
// seatRules) are null at the start and hold a list only at times.
const LIST_FIELDS = Object.keys(state).filter(key => Array.isArray(state[key]));

// A copy of the game as a plain object, ready for JSON.stringify.
// JSON.parse(JSON.stringify(x)) is a quick deep copy (like copy.deepcopy in Python)
// for data made only of objects, arrays, strings, numbers, booleans and null.
function snapshotGame() {
  const saved = JSON.parse(JSON.stringify(state));
  for (const key of UNSAVED_FIELDS) delete saved[key];
  saved.version = SAVE_VERSION;
  saved.deckSize = DECK_SIZE;        // lives in rules.js, not in state; a 48-card game must resume on 48
  return saved;
}

const OLDEST_SAVE = 5;    // the oldest version that upgradeSave can bring up to date

// Bring a save from version 5 to 17 up to date (returns a new object; anything else comes back as it is).
// Version 5 had no `rules` because everybody played by DEFAULT_RULES, so those games can carry on
// with them. The same line fills in a rule that was added after the game was saved, and so does
// the one for the rules per seat.
// (`...undefined` adds nothing, so a save without rules just gets the defaults.)
// Before version 7 there was no Undo, so those games all count (Boolean(undefined) is false).
// Before version 8 there were no runs, so no rules per seat and nobody who could put a card back.
// Before version 9 nobody noted when a player went out: call it round 0 for all of them, so that
// they rank by total among themselves, below whoever goes out later.
// Before version 10 the only move that a charm allowed was putting a card back, counted in redrawsUsed.
// Before version 11 the rivals of a run were always the same (upgradeRun in run.js), and the level of
// the CPU there was kept under the id of the rival instead of the table.
// Before version 12 no rival had a stronger version of their rule, and before version 13 La Abuela learned
// only the usual versions (upgradeRun too).
// Before version 14 the results of a round did not say step by step how the points came about. The points
// themselves are there, and the results show only those (d.steps is missing: ui_score.js).
// Before version 15 nobody had a pot (and see upgradeRun).
// Before version 16 nobody guarded a discard. (For versions 17 and 18 see upgradeRun.)
// (`a ?? b` is b when a is missing or null.)
function upgradeSave(saved) {
  if (!saved || !(saved.version >= OLDEST_SAVE && saved.version <= SAVE_VERSION)) return saved;
  const seatRules = Array.isArray(saved.seatRules) ? saved.seatRules.map(rules => ({ ...DEFAULT_RULES, ...rules })) : null;
  const redraws = saved.redrawsUsed ?? Array(saved.numPlayers).fill(0);
  return { ...saved, version: SAVE_VERSION, rules: { ...DEFAULT_RULES, ...saved.rules }, seatRules,
           uncounted: Boolean(saved.uncounted), run: upgradeRun(saved.run ?? null, saved.totals?.[0]),
           cpuLevels: saved.run ? [null, tableLevel(saved.run.table), null, null] : saved.cpuLevels,
           charmsUsed: saved.charmsUsed ?? redraws.map(n => n ? { redraw: n } : {}),
           peeking: Boolean(saved.peeking), skipNext: Boolean(saved.skipNext), stakes: saved.stakes ?? 1,
           pots: saved.pots ?? Array(saved.numPlayers).fill(0),
           guarded: saved.guarded ?? Array.from({ length: saved.numPlayers }, () => []),
           outRound: saved.outRound ?? (saved.inGame ?? []).map(isIn => isIn ? null : 0) };
}

// Is `saved` a game we can safely continue? Checks the version, that every field is there,
// and that the piles and hands hold exactly one full deck, each card once.
function isValidSave(saved) {
  if (!saved || saved.version !== SAVE_VERSION) return false;
  const fields = Object.keys(state).filter(key => !UNSAVED_FIELDS.includes(key));
  if (!fields.every(key => key in saved)) return false;
  if (!LIST_FIELDS.every(key => Array.isArray(saved[key]))) return false;
  if (![...saved.hands, ...saved.known, ...saved.guarded].every(Array.isArray)) return false;
  if (!(saved.numPlayers >= MIN_PLAYERS && saved.numPlayers <= MAX_PLAYERS)) return false;
  if (!Array.isArray(saved.hands) || saved.hands.length !== saved.numPlayers) return false;
  if (saved.pots.length !== saved.numPlayers || !saved.pots.every(Number.isFinite)) return false;
  if (saved.guarded.length !== saved.numPlayers) return false;
  if (saved.deckSize !== 40 && saved.deckSize !== 48) return false;
  if (saved.run !== null && !(isValidRun(saved.run) && saved.seatRules)) return false;     // (run.js)

  const values = saved.deckSize === 48 ? VALUES_48 : VALUES_40;
  const cards = [...saved.drawPile, ...saved.discardPile, ...saved.hands.flat()];
  const ok = card => card && SUITS.includes(card.suit) && values.includes(card.value);
  return cards.length === saved.deckSize && cards.every(ok) &&
         new Set(cards.map(cardKey)).size === saved.deckSize;
}

// A save brought up to date, or null if it cannot be used. (A damaged one may have anything in it, and
// make the two functions above fail halfway: that also just means it cannot be used.)
function checkedSave(saved) {
  try {
    const upgraded = upgradeSave(saved);
    return isValidSave(upgraded) ? upgraded : null;
  } catch (err) {
    return null;
  }
}

// A save that somebody brought along (ui_move.js) may have been made up to do harm. checkedSave trusts that a save of the right
// version was written by this game; this one looks at every field, so that nothing in it can stop the page later on.
// A field of `state` that is not listed here fails the check, and so does one that holds something new: stress.js notices.
const isObject = value => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = value => typeof value === "string";
const isYesNo = value => typeof value === "boolean";
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const isCardLike = card => SUITS.includes(card?.suit) && VALUES_48.includes(card.value);
// These four make a check from another one
const orNull = isGood => value => value === null || isGood(value);
const oneOf = values => value => values.includes(value);
const listOf = isGood => value => Array.isArray(value) && value.every(isGood);
const mapOf = isGood => value => isObject(value) && Object.values(value).every(isGood);      // (any keys, but every value has to be good)

function isSoundSave(saved) {
  const isSeat = value => isCount(value) && value < saved.numPlayers;
  const perSeat = isGood => list => listOf(isGood)(list) && list.length >= saved.numPlayers;
  const isLevel = level => Object.hasOwn(STRATEGIES, level), isMode = mode => Object.hasOwn(CPU_MODES, mode);
  // (every rule is a number or yes/no, or null for "no limit")
  const isRules = rules => isObject(rules) && Object.entries(DEFAULT_RULES).every(([rule, usual]) =>
    isYesNo(usual) ? isYesNo(rules[rule]) : orNull(Number.isFinite)(rules[rule]));
  const isKey = key => isText(key) && !(key in {});               // (every object has a few names of its own, like "toString": t() would find those)
  // What a message may hold, by name, as in FORMATTERS (i18n.js)
  // (a Chinchón has no points: null, and only there)
  const isPoints = (points, chinchon) => chinchon ? points === null : Number.isFinite(points);
  const isRow = row => isSeat(row?.p) && isYesNo(row.chinchon) && isPoints(row.pts, row.chinchon);
  const VARS = { who: isSeat, winner: isSeat, names: listOf(isSeat), card: isCardLike, took: isCardLike, left: isCardLike,
                 reason: isKey, list: listOf(isRow), limit: Number.isFinite, score: Number.isFinite };
  const isMessage = m => isKey(m?.key) && isObject(m.vars) && Object.entries(m.vars).every(([name, value]) => Object.hasOwn(VARS, name) && VARS[name](value));
  const isMeldShown = m => ["group", "run"].includes(m?.type) && listOf(isCardLike)(m.cards) && listOf(l => isSeat(l?.by) && isCardLike(l.card))(m.laid);
  const isStep = s => isText(s?.rule) && Number.isFinite(s.change) && Number.isFinite(s.total);
  const isDetail = d => isSeat(d?.p) && isYesNo(d.closer) && isYesNo(d.chinchon) && isPoints(d.points, d.chinchon) && listOf(isMeldShown)(d.melds) &&
    listOf(isCardLike)(d.unmatched) && listOf(isCardLike)(d.laidOff) && (d.steps === undefined || listOf(isStep)(d.steps));
  const isResult = r => orNull(isSeat)(r?.closer) && isYesNo(r.chinchon) && perSeat(() => true)(r.points) && r.points.every((points, p) => isPoints(points, r.chinchon && p === r.closer)) && perSeat(isText)(r.seats);
  const SHAPE = {
    drawPile: listOf(isCardLike), discardPile: listOf(isCardLike), hands: perSeat(listOf(isCardLike)), numPlayers: isCount, currentPlayer: isSeat,
    phase: oneOf(["draw", "discard", "roundOver"]), revealed: isYesNo, roundResult: orNull(isResult), reshuffles: isCount, turns: isCount,
    charmsUsed: perSeat(mapOf(isCount)), peeking: isYesNo, skipNext: isYesNo, stakes: isCount, pots: perSeat(Number.isFinite),
    guarded: perSeat(listOf(orNull(isText))), lastDrawn: orNull(isCardLike), sortMode: oneOf(["number", "suit"]), cpuMode: isMode,
    levelsUsed: listOf(isMode), helped: isYesNo, uncounted: isYesNo, showHints: isYesNo, rules: isRules, seatRules: orNull(perSeat(isRules)),
    run: run => run === null || typeof run.helped === "boolean" && listOf(isText)(run.feats.round.taken), maxReshuffles: orNull(isCount), roundLimit: orNull(isCount),
    maxReentries: orNull(isCount), layoffMode: oneOf(["auto", "manual", "none"]), layoff: orNull(l => listOf(isSeat)(l?.order) && isCount(l.next)),
    known: perSeat(listOf(isCardLike)), cpuLevels: perSeat(orNull(isLevel)), seats: perSeat(oneOf(["human", "cpu", "away"])), names: perSeat(orNull(isText)),
    round: isCount, deals: isCount, totals: perSeat(Number.isFinite), inGame: perSeat(isYesNo), outRound: perSeat(orNull(isCount)), startPlayer: isSeat,
    roundPoints: perSeat(orNull(Number.isFinite)), entryScore: Number.isFinite, reentries: perSeat(isCount), reentryPending: listOf(isSeat),
    ready: listOf(isYesNo), gameOver: isYesNo, winner: orNull(isSeat), status: listOf(isMessage), summary: listOf(isMessage), notice: listOf(isMessage),
    roundDetail: orNull(perSeat(orNull(isDetail))), showResults: isYesNo,
  };
  // Until the game is over at least two are in it, or may still re-enter. While a round is being played one of them is on the move, only they have cards, and nobody is asked to re-enter (in a run nobody ever is)
  const fitsTogether = () => {
    const over = saved.phase === "roundOver";
    return (saved.gameOver || saved.inGame.filter(Boolean).length + saved.reentryPending.length >= 2) &&
      (over ? saved.roundResult !== null && saved.roundDetail !== null : saved.inGame[saved.currentPlayer] &&
        saved.hands.every((hand, p) => saved.inGame[p] === hand.length > 0)) &&
      (saved.reentryPending.length === 0 || over && saved.run === null) && (!saved.gameOver || saved.winner !== null);
  };
  try {
    return Object.keys(state).every(key => UNSAVED_FIELDS.includes(key) || SHAPE[key](saved[key])) &&
           (saved.savedAt === undefined || Number.isFinite(saved.savedAt)) && fitsTogether();
  } catch (err) {
    return false;                                                // (a field that is not in SHAPE, or a run without its feats)
  }
}

// Put a saved game into `state`. Returns false, changing nothing, if the save is not usable.
function restoreGame(saved) {
  saved = checkedSave(saved);
  if (!saved) return false;
  clearTimeout(state.timer);
  setDeckSize(saved.deckSize);
  for (const key of Object.keys(state)) {
    if (!UNSAVED_FIELDS.includes(key)) state[key] = saved[key];
  }
  state.timer = null;
  state.closing = false;
  state.showSettings = state.showHelp = state.showScores = state.showOnline = false;
  relinkCards();
  forgetMoves();                    // the moves before belong to another game (goBack puts its own back)
  return true;
}

// Re-link cards after state was filled from JSON (a saved game, or a view sent by the
// online server). In JS, `a === b` on two objects asks "the same object?" (like Python's
// `is`), and the game relies on that: state.lastDrawn must be the very card object in your
// hand, and state.known must hold the card objects in the hands (discardCard looks them up
// with indexOf). After JSON they are look-alike copies, so point them back at the real
// cards, found by their key ("o12" = 12 of oros). Cards the online view hides from you
// ({ hidden: true }, see server/view.js) have no key and are skipped; a known card that is
// not on show stays the copy it is.
function relinkCards() {
  const all = [...state.drawPile, ...state.discardPile, ...state.hands.flat()].filter(card => card.suit);
  const real = new Map(all.map(card => [cardKey(card), card]));
  const relink = card => card && (real.get(cardKey(card)) || card);
  state.lastDrawn = relink(state.lastDrawn) || null;
  state.known = state.known.map(cards => cards.map(relink));
}

// Carry on playing after restoreGame(): draw the table, and if a CPU was on the move,
// start its timer again (a timer does not survive the app being closed).
function resumeTurn() {
  if (state.phase === "roundOver") {
    render();
  } else if (!isHuman(state.currentPlayer) && state.phase === "discard") {
    // The CPU had drawn and was about to discard: do its second beat
    render();
    setStatus(msg("msg.turn", { who: state.currentPlayer }));
    state.timer = setTimeout(cpuFinishTurn, cpuPause("discard"));
  } else if (state.phase === "discard") {
    render();      // you had drawn: the status line that came with the game still asks for a discard
  } else if (theftOnShow()) {
    showTheft();   // a rival of a run had just stolen a card
  } else {
    beginTurn();   // your turn, or a CPU about to draw
  }
}

/* ---------------------------------------------------------
   6. PLAYERS LEAVING AND COMING BACK (online games)
   ---------------------------------------------------------
   When an online player's connection drops for long enough, the server calls
   seatAway(p): the seat is then played by the CPU (cpuStrategy) until seatBack(p).
   Whatever the game was waiting for from that player happens straight away, so one
   player leaving never stalls the game for the others. On one device these are
   never called.
   --------------------------------------------------------- */
function seatAway(p) {
  if (state.seats[p] !== "human") return;
  state.seats[p] = "away";
  if (state.reentryPending.includes(p)) {           // asked to re-enter: answer as a CPU would
    humanReenter(p, cpuWantsReentry());
  } else if (awaitingLayoff(p)) {                    // laying off by hand: lay off as a CPU would
    autoLayoff(p);
    state.layoff.next++;
    continueLayoffs();
  } else if (state.currentPlayer === p && state.phase !== "roundOver") {
    // Their turn: the CPU takes the next beat (drawing, or discarding if they already drew)
    clearTimeout(state.timer);
    state.timer = setTimeout(state.phase === "draw" ? cpuTurn : cpuFinishTurn,
                             cpuPause("discard"));
    render();
  } else if (roundCanAdvance() && everyoneReady()) {  // the others were only waiting for them to press Next round
    nextRound();
  } else {
    render();
  }
}

// The player is back. A CPU beat already scheduled for them finds the seat human again
// and does nothing (see the checks at the top of cpuTurn and cpuFinishTurn), so if it is
// their turn they simply carry on from where the CPU left it.
function seatBack(p) {
  if (state.seats[p] !== "away") return;
  state.seats[p] = "human";
  render();
}

/* ---------------------------------------------------------
   7. ACTIONS: everything a human player can ask the game to do
   ---------------------------------------------------------
   The one doorway for a player's moves. On one device ui.js calls these for
   seat 0 (through act() in net.js); in an online game the server calls them
   for whichever seat sent the move. Each entry lists the TYPES of its arguments
   (after the player), so the server can check a message from the network before
   it gets anywhere near the game:
     "source": "deck" or "discard"
     "card":   a card key such as "o12"
     "cards":  a list of card keys
     "seat":   a seat number (the server turns the sender's numbering into the real one)
     "count":  a small whole number
     "bool":   true or false
   The functions themselves check that the move is allowed right now.
   --------------------------------------------------------- */
const ACTIONS = {
  draw:       { args: ["source"],                run: (p, source) => humanDraw(p, source) },
  discard:    { args: ["card"],                  run: (p, key) => humanDiscard(p, key) },
  close:      { args: ["card"],                  run: (p, key) => humanCloseWith(p, key) },
  order:      { args: ["cards"],                 run: (p, keys) => setHandOrder(p, keys) },
  layOff:     { args: ["card", "seat", "count"], run: (p, key, owner, index) => humanLayOff(p, key, owner, index) },
  takeBack:   { args: ["seat", "count", "count"], run: (p, owner, index, laidIndex) => humanTakeBack(p, owner, index, laidIndex) },
  layoffDone: { args: [],                        run: (p) => humanLayoffDone(p) },
  reenter:    { args: ["bool"],                  run: (p, wantsIn) => humanReenter(p, wantsIn) },
  next:       { args: [],                        run: (p) => humanNext(p) },
  // The moves that some charms allow (playCharm in run.js). Only in a run: elsewhere no rules allow them.
  redraw:     { args: [],                        run: (p) => playCharm(p, "redraw") },
  peek:       { args: [],                        run: (p) => playCharm(p, "peek") },
  swap:       { args: ["card"],                  run: (p, key) => playCharm(p, "swap", key) },
  dig:        { args: ["card"],                  run: (p, key) => playCharm(p, "dig", key) },
  steal:      { args: ["card"],                  run: (p, key) => playCharm(p, "steal", key) },
  siesta:     { args: [],                        run: (p) => playCharm(p, "siesta") },
  newHand:    { args: [],                        run: (p) => playCharm(p, "newHand") },
  ordago:     { args: [],                        run: (p) => playCharm(p, "ordago") },
};

// Does `value` have the argument type `type` (see the list above)?
function isActionArg(type, value) {
  const isKey = v => typeof v === "string" && v.length <= 3 && /^[ocbe]\d{1,2}$/.test(v);
  const isCount = v => Number.isInteger(v) && v >= 0 && v < 100;
  switch (type) {
    case "source": return value === "deck" || value === "discard";
    case "card":   return isKey(value);
    case "cards":  return Array.isArray(value) && value.length <= 8 && value.every(isKey);
    case "seat":   return Number.isInteger(value) && value >= 0 && value < state.numPlayers;
    case "count":  return isCount(value);
    case "bool":   return typeof value === "boolean";
    default:       return false;
  }
}

// Run action `name` for player p, if the arguments have the right types.
// Returns what the action returned (false from a lay-off that did not fit), or false
// when the request itself was malformed.
function runAction(p, name, args) {
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;   // (hasOwn: not "toString" and friends)
  if (!action || !Array.isArray(args) || args.length !== action.args.length) return false;
  if (!action.args.every((type, i) => isActionArg(type, args[i]))) return false;
  return action.run(p, ...args);
}

/* ---------------------------------------------------------
   8. UNDO: taking back a move in a game on this device
   ---------------------------------------------------------
   Undo is for mistakes and never gives you information, so in a normal game it goes back
   one step only:
     - your discard, until the next player draws;
     - taking the top discard, until you discard;
     - drawing from the deck, the moves that charms allow, closing and laying off: never.
   Practice mode (a setting, kept in ui.js) goes back turn by turn, as far as the start of
   the round, and then the game no longer counts (state.uncounted).
   In a run (run.js) there is no Undo at all.

   Undo is not one of the ACTIONS, because the server runs those for whoever asks. Moves are
   remembered in playHere(), which only act() in net.js calls, for a game on this device; so
   an online game never has anything to undo. What is remembered stays out of `state`, so it
   is never saved or sent.
   --------------------------------------------------------- */

// The fields of `state` that a turn changes. Going back restores these and nothing else: Hints,
// `helped`, `levelsUsed`, the CPU level and the settings stay as they are now. Otherwise you
// could switch Hints on, look, undo, and still have played "without help".
// (tools/stress.js notices if a field is missing here.)
const TURN_FIELDS = ["drawPile", "discardPile", "hands", "known", "currentPlayer", "phase",
                     "turns", "reshuffles", "charmsUsed", "peeking", "skipNext", "stakes", "pots", "guarded", "lastDrawn", "status"];

// Your moves in this round, the latest last. Each is
//   { position,   the TURN_FIELDS as they were before the move
//     move,       "deck" or "take" (a draw), or "discard"
//     after }     the moment right after it, or null once a normal Undo may not take it back any more
let undoHistory = [];
function forgetMoves() { undoHistory = []; }

// Where the game is: this deal, this turn, and which half of the turn. It changes with every
// draw and every discard, whoever makes it.
const momentOf = (turns, phase) => `${state.deals}/${turns}/${phase}`;
const thisMoment = () => momentOf(state.turns, state.phase);

// Do one of the ACTIONS as you (seat 0) in a game on this device, and remember it for Undo.
// Returns what the action returned.
function playHere(name, args) {
  if (state.run) return state.run.phase === "playing" ? runAction(0, name, args) : false;   // (no Undo in a run)
  if (name !== "draw" && name !== "discard") return runAction(0, name, args);
  const move = name === "discard" ? "discard" : args[0] === "deck" ? "deck" : "take";
  // Where the move will bring the game: a draw to the second half of this turn, a discard to the next turn
  const after = move === "discard" ? momentOf(state.turns + 1, "draw") : momentOf(state.turns, "discard");
  // Remembered before the move is made, because making it draws the table, with the Undo button...
  undoHistory.push({ position: turnPosition(), move, after });
  const result = runAction(0, name, args);
  // ...and forgotten again if it was not allowed (nothing changed) or ended the round
  if (thisMoment() !== after) { undoHistory.pop(); return result; }

  // The next CPU waits a little longer than usual, to leave you time for Undo
  if (move === "discard" && !isHuman(state.currentPlayer)) {
    clearTimeout(state.timer);
    state.timer = setTimeout(cpuTurn, CPU_PAUSE.draw + CPU_PAUSE.undo);
  }
  return result;
}

// A copy of the TURN_FIELDS as they are now
function turnPosition() {
  const now = snapshotGame();
  return Object.fromEntries(TURN_FIELDS.map(key => [key, now[key]]));   // (like dict(pairs) in Python)
}

// What Undo would take back now: { index, uncounts }, or null if there is nothing to undo.
//   index:    the entry of undoHistory whose position it goes back to
//   uncounts: true if a normal game would not allow it, so that the game stops counting
function undoStep(practice) {
  const last = undoHistory.length - 1;
  if (last < 0 || state.phase === "roundOver" || state.run) return null;
  // A slip that may be put right in any game. Once the next player has drawn (or you have
  // discarded), the moment is no longer the one right after your move.
  if (undoHistory[last].move !== "deck" && undoHistory[last].after === thisMoment()) {
    return { index: last, uncounts: false };
  }
  // Practice mode: the start of the last turn you began, before you drew
  const start = undoHistory.findLastIndex(entry => entry.position.phase === "draw");
  return practice && start >= 0 ? { index: start, uncounts: true } : null;
}

// Go back to where `step` (from undoStep) leads. This only changes `state`; call resumeTurn()
// afterwards to carry on, as after restoreGame(), which does most of the work: it also cancels
// the CPU's timer, so no CPU plays on a position that was undone.
function goBack(step) {
  const { position } = undoHistory[step.index];
  const earlier = undoHistory.slice(0, step.index);
  const hands = [keepArrangement(position.hands[0], state.hands[0]), ...position.hands.slice(1)];
  const restored = restoreGame({ ...snapshotGame(), ...position, hands,
                                 uncounted: state.uncounted || step.uncounts });
  if (!restored) return false;
  undoHistory = earlier;                             // (restoreGame forgot them)
  // One step only: a normal Undo cannot follow another without a new move between them
  if (earlier.length > 0) earlier[earlier.length - 1].after = null;
  return true;
}

// Your hand as it was (`before`), but in the order you have put the cards in since then (`now`):
// rearranging your hand is not a move, so Undo leaves it alone. The cards you no longer have
// go back to their old places.
function keepArrangement(before, now) {
  const has = (cards, card) => cards.some(c => cardKey(c) === cardKey(card));
  const hand = now.filter(card => has(before, card));
  before.forEach((card, index) => { if (!has(hand, card)) hand.splice(index, 0, card); });
  return hand;
}
