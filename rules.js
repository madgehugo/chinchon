/* =========================================================
   rules.js: the rules of Chinchón (no display code, no CPU logic)
   ---------------------------------------------------------
   Everything here is "pure": functions take cards or hands and return
   answers without touching the page or the game state. That makes them
   easy to test (see tests.js) and to reuse (ai.js builds on them).

   Quick translation guide from Python/R:
     const x = ...      constant binding (can't be reassigned)
     let x = ...        normal variable
     [ ... ]            array  (Python list / R vector)
     { a: 1, b: 2 }     object (Python dict / R named list)
     arr.map(f)         like a list comprehension / sapply
     arr.push(x)        like list.append(x)
     arr.pop()          removes & returns the LAST element
     x => x * 2         arrow function (Python lambda)
     `Hi ${name}`       template string (Python f-string)
   ========================================================= */

"use strict"; // makes JS stricter about mistakes (catches typos)

/* ---------------------------------------------------------
   1. CONSTANTS: the shape of a Spanish deck
   --------------------------------------------------------- */
const SUITS  = ["oros", "copas", "espadas", "bastos"];
// Two deck variants. The 48-card deck adds the 8s and 9s, which suits bigger
// tables. `VALUES` is the list currently in use; it is a `let` (not `const`)
// because setDeckSize() swaps it. Everything else (building the deck, run
// detection via rankIndex) reads VALUES, so it adapts automatically.
const VALUES_40 = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
const VALUES_48 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
let VALUES = VALUES_40;
let DECK_SIZE = 40;      // 40 or 48; kept in step with VALUES by setDeckSize()

function setDeckSize(size) {
  VALUES = (size === 48) ? VALUES_48 : VALUES_40;
  DECK_SIZE = (size === 48) ? 48 : 40;
  evalCache.clear();     // cached hand scores depend on which cards are consecutive
}

const SUIT_SYMBOL = { oros: "🪙", copas: "🏆", espadas: "🗡️", bastos: "🪵" };

const MAX_PLAYERS    = 4;   // seats at the table: player 0 = you, players 1-3 = CPUs (or, online, other people)
const MIN_PLAYERS    = 2;   // you plus at least one other player
// (how many seats are actually used in the current game is state.numPlayers, in game.js)
const CARDS_PER_HAND = 7;
// (player names are text, so they live in i18n.js: see playerName)

/* ---------------------------------------------------------
   2. DECK FUNCTIONS
   --------------------------------------------------------- */

// Build an ordered deck (40 or 48 cards, see VALUES). Each card is a small object.
function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const value of VALUES) {
      deck.push({ suit, value });   // shorthand for { suit: suit, value: value }
    }
  }
  return deck;
}

// The random number source used by shuffle(). The game uses Math.random; the
// benchmark swaps in a seeded generator with setRandom() so that the same deal
// can be replayed. (A function can be stored in a variable and replaced, like
// assigning a callable to a name in Python.)
let random = Math.random;
function setRandom(fn) { random = fn; }

// A second, separate source for the CPUs' deliberate mistakes (easy and medium levels,
// see ai.js). Keeping it apart from the shuffle means a different decision in one play
// can never change which cards a later shuffle produces.
let decisionRandom = Math.random;
function setDecisionRandom(fn) { decisionRandom = fn; }

// A small seeded random number generator (mulberry32): the same seed always gives
// the same sequence of numbers between 0 and 1. Only used by the Node benchmarks.
function makeSeededRandom(seed) {
  let a = seed >>> 0;                  // keep it a 32-bit unsigned integer
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates shuffle: walk backwards, swapping each card with a
// randomly chosen card at or before it. Unbiased, unlike sort(random).
// `rng` (optional): another source of random numbers than the game's own.
function shuffle(deck, rng = random) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));   // random int 0..i
    [deck[i], deck[j]] = [deck[j], deck[i]];         // swap
  }
  return deck;
}

/* ---------------------------------------------------------
   3. HAND EVALUATION: melds, points, closing rules
   ---------------------------------------------------------
   Terminology:
     - Group: 3 or 4 cards of the SAME VALUE (any suits)
     - Run:   3+ cards of the SAME SUIT in consecutive order
              (deck order is 1 2 3 4 5 6 7 10 11 12, so 7-10-11 counts)
     - Meld:  a group or a run
     - Unmatched cards: cards that are not part of any chosen meld
   A card can only belong to ONE meld at a time.
   --------------------------------------------------------- */

// ---- The rules a game may change ----
// Every game carries its own copy (state.rules in game.js), and rulesFor(p) there says which
// rules apply to player p. The functions in this file never look them up: those that depend on
// them take a `rules` object like this one as an argument. The argument has no default on
// purpose, so that forgetting it is an error instead of quietly playing by these numbers.
// (Object.freeze makes an object read-only: an attempt to change it is an error.)
const DEFAULT_RULES = Object.freeze({
  scoreLimit:          100,   // a player is out when their total goes over this
  maxUnmatchedToClose: 7,     // unmatched points allowed when closing
  closeBonus:          -10,   // score for closing with NO unmatched cards
  chinchonEndsGame:    true,  // traditional rule: a Chinchón wins the whole game
  // The rules below only change in a run (see run.js), where each player can have their own
  figurePoints:        10,    // points an unmatched 10, 11 or 12 costs
  runsWrap:            false, // may a run go on from 12 to 1? (11-12-1-2)
  freeClosePoints:     null,  // closing on exactly this many unmatched points scores freeCloseScore (null = no such number)
  freeCloseScore:      0,     // ...which is nothing, or even less
  closePenalty:        0,     // extra points for every other player when this player closes
  closeInFirstLap:     false, // may this player close before everyone has played once?
  mayWinWhenOver:      true,  // if everyone goes over the score limit in one round, can this player still win?
  startPoints:         0,     // the total this player starts a game with
  closeDiscount:       0,     // points taken off the closing score of this player, whatever it is
  shield:              0,     // points taken off this player's round when somebody else closes (never below 0)
  maxRoundPoints:      null,  // this player never scores more than this in one round (null = no such limit)
  takesLayoffs:        true,  // may the others lay off cards onto this player's melds?
  chinchonLength:      7,     // this many cards in a row of one suit are a Chinchón
  potStep:             0,     // points that go into this player's pot each time they could close but play on (the charm The Pot)
  potMax:              0,     // ...until it holds this many
  guardedDiscards:     0,     // nobody else may take this player's first so many discards of a round (guardOf in game.js)
  theftsPerTable:      0,     // 1: once per table of a run, this player swaps a card for a random one of the next player's (theftDue in run.js)
  // How often per round this player may make a move that only some charms allow (CHARM_MOVES in run.js)
  redraws:             0,     // put the deck card just drawn back and draw again
  peeks:               0,     // look at the next card of the draw pile
  swaps:               0,     // swap a card for the top discard, before drawing
  digs:                0,     // take a discard from under the top one
  steals:              0,     // swap a card for a random one of the next player's, before drawing
  siestas:             0,     // make the next player miss a turn
  newHands:            0,     // swap all seven cards on the first turn
  ordagos:             0,     // make the round count double, before drawing
});

// ---- Rules that are the same in every game ----
const CPU_REENTRY_MAX        = 70;   // a CPU re-enters only if the entry score is <= this
const MAX_RESHUFFLES         = 5;    // default for state.maxReshuffles: if the deck runs out more
                                     // than this many times in a round, the round ends with no closer
                                     // (the Node tools use it; the browser starts from the option marked
                                     // `selected` in index.html, which is 2)

// Points an unmatched card costs its holder, by the holder's `rules`. Traditional rule: figures
// (10, 11, 12) are worth 10 points each; 1-7 are worth their face value.
function cardPoints(card, rules) {
  return card.value >= 10 ? rules.figurePoints : card.value;
}

// Position of a card in the deck order: values 1..7 -> 0..6, 10 -> 7,
// 11 -> 8, 12 -> 9. Two cards are "consecutive" if their ranks differ by 1.
// (So 7 and 10 are consecutive. 12 and 1 are not, unless the player's rules say so: see nextRank.)
function rankIndex(card) {
  return VALUES.indexOf(card.value);
}

// The position that follows `rank` in a run. After the 12 comes nothing (a position no card has),
// or, with rules.runsWrap, the 1 again.
function nextRank(rank, rules) {
  return rules.runsWrap && rank === VALUES.length - 1 ? 0 : rank + 1;
}

// The cards of a meld in the order to show them: by rank, but a run that goes round the corner
// starts after its gap, so 1-2-11-12 becomes 11-12-1-2. (Only such a run has a gap: in any other
// meld each rank is the same as the one before it, or the next one.)
function inMeldOrder(cards) {
  const sorted = [...cards].sort((a, b) => rankIndex(a) - rankIndex(b));
  const gap = sorted.findIndex((card, i) => i > 0 && rankIndex(card) > rankIndex(sorted[i - 1]) + 1);
  return gap < 0 ? sorted : [...sorted.slice(gap), ...sorted.slice(0, gap)];
}

// All ways to choose `size` items from `items` (like Python's
// itertools.combinations). Recursive: either take the first item or skip it.
function combinations(items, size) {
  if (size === 0) return [[]];
  if (items.length < size) return [];
  const [first, ...rest] = items;                 // destructuring
  const withFirst    = combinations(rest, size - 1).map(c => [first, ...c]);
  const withoutFirst = combinations(rest, size);
  return withFirst.concat(withoutFirst);
}

// Find EVERY possible meld in a hand. Melds are described by the INDICES
// of the cards in the hand (not copies), so we can check overlaps easily.
// `rules` are those of the player the cards belong to.
function findAllMelds(hand, rules) {
  const melds = [];
  const allIdx = hand.map((card, i) => i);        // [0, 1, 2, ...]

  // Groups: for each value, every subset of 3 or more cards with that value
  for (const value of VALUES) {
    const idx = allIdx.filter(i => hand[i].value === value);
    for (let size = 3; size <= idx.length; size++) {
      for (const combo of combinations(idx, size)) {
        melds.push({ type: "group", indices: combo });
      }
    }
  }

  // Runs: per suit, sort by rank, then extend each start point while the next card is
  // consecutive. Every stretch of 3+ is a valid run. After the last card comes the first one
  // again (`% n`), for runs round the corner; without rules.runsWrap nextRank never allows that step.
  for (const suit of SUITS) {
    const idx = allIdx
      .filter(i => hand[i].suit === suit)
      .sort((a, b) => rankIndex(hand[a]) - rankIndex(hand[b]));
    const n = idx.length;
    if (n < 3) continue;
    const ranks = idx.map(i => rankIndex(hand[i]));
    for (let start = 0; start < n; start++) {
      let length = 1;
      while (length < n && ranks[(start + length) % n] === nextRank(ranks[(start + length - 1) % n], rules)) {
        length++;
        if (length >= 3) melds.push({ type: "run", indices: [...idx, ...idx].slice(start, start + length) });
      }
    }
  }
  return melds;
}

// Find the arrangement of non-overlapping melds that leaves the FEWEST
// unmatched points. Brute force (try every combination of melds) is fine
// for 7-8 cards. Returns { melds, unmatched, points }.
// `rules`: those of the player holding the hand (they decide what a run is and what a card costs).
function evaluateHand(hand, rules) {
  const allMelds = findAllMelds(hand, rules);
  const totalPoints = hand.reduce((sum, card) => sum + cardPoints(card, rules), 0);

  let best = { melds: [], points: totalPoints };  // start: no melds at all

  // Depth-first search. `from` makes us consider melds in order, so we
  // never try the same set twice in a different order.
  function search(from, used, chosen, meldedPoints) {
    const points = totalPoints - meldedPoints;
    if (points < best.points) best = { melds: [...chosen], points };

    for (let k = from; k < allMelds.length; k++) {
      const meld = allMelds[k];
      if (meld.indices.some(i => used.has(i))) continue;   // overlaps: skip

      meld.indices.forEach(i => used.add(i));
      chosen.push(meld);
      const pts = meld.indices.reduce((s, i) => s + cardPoints(hand[i], rules), 0);
      search(k + 1, used, chosen, meldedPoints + pts);
      chosen.pop();                                         // undo (backtrack)
      meld.indices.forEach(i => used.delete(i));
    }
  }
  search(0, new Set(), [], 0);

  // Convert indices back into real cards for the caller
  const usedIdx = new Set(best.melds.flatMap(m => m.indices));
  return {
    melds: best.melds.map(m => ({ type: m.type, cards: m.indices.map(i => hand[i]) })),
    unmatched: hand.filter((card, i) => !usedIdx.has(i)),
    points: best.points,
  };
}

// Chinchón: the whole 7-card hand is a single run in one suit (or, by a player's own rules, 6 of
// the 7 cards are: rules.chinchonLength). Checked separately because a 7-run can also be split as
// 3+4, which would hide it from the "fewest points" search above.
// chinchonRun gives the cards of that run (the longest, if there are several), or null.
function chinchonRun(hand, rules) {
  if (hand.length !== CARDS_PER_HAND) return null;
  const runs = findAllMelds(hand, rules).filter(m => m.type === "run" && m.indices.length >= rules.chinchonLength);
  if (runs.length === 0) return null;
  const longest = runs.reduce((a, b) => b.indices.length > a.indices.length ? b : a);
  return longest.indices.map(i => hand[i]);
}
const isChinchon = (hand, rules) => chinchonRun(hand, rules) !== null;

// Everything the game needs to know about a hand at closing time, under these `rules`
// (see DEFAULT_RULES; in a game, the rules of the player closing: rulesFor in game.js).
//   canClose    - at least one meld AND few enough unmatched points (rules.maxUnmatchedToClose)
//   chinchon    - 7-card run (see chinchonRun): wins the round outright
//   closerScore - what the closer adds to their total
//                 (closingScore below; null for a Chinchón)
//   perfect     - a close with no unmatched cards that is not a Chinchón. Ask this rather than
//                 comparing closerScore with the bonus: some other close could score the same
function getCloseInfo(hand, rules) {
  const ev = evaluateHand(hand, rules);
  const chinchon = isChinchon(hand, rules);
  const canClose = chinchon ||
                   (ev.melds.length >= 1 && ev.points <= rules.maxUnmatchedToClose);

  const perfect = canClose && !chinchon && ev.unmatched.length === 0;
  const closerScore = canClose && !chinchon ? closingScore(ev.points, rules) : null;
  return { ...ev, chinchon, canClose, closerScore, perfect };
}

// What closing with `points` unmatched points scores: the bonus for none at all, freeCloseScore (usually
// nothing) for the number that is free by these rules (if there is one), and otherwise the points themselves.
// Then the closer's discount comes off, if their rules give them one.
// (Every card costs at least 1 point, so "no points" and "no unmatched cards" are the same.)
function closingScore(points, rules) {
  return scoreBeforeDiscount(points, rules) - rules.closeDiscount;
}
const scoreBeforeDiscount = (points, rules) =>
  points === 0 ? rules.closeBonus : points === rules.freeClosePoints ? rules.freeCloseScore : points;

// What a player scores in a round, step by step: the one place where a round's points are worked out
// (finishClose and endRoundStalemate in game.js). Returns a list of { rule, change, total }, in the order
// in which they count: which rule it was ("cards" for the leftover cards themselves, else a name from
// DEFAULT_RULES), what it did to the points, and what they came to. The last total is what the player scores.
// Only what changes something is in it, so in most games that is one step, or two for a clean close.
//   cards        the player's leftover cards, once every lay-off is done
//   rules        the player's own
//   closed       did they close the round themselves?
//   closerRules  the rules of whoever else closed it (null: nobody did, or they did it themselves)
//   stakes       what the round is multiplied by (state.stakes)
//   pot          what is in the player's pot (state.pots): it comes off a close of theirs, and is added when somebody else closes
// (Not for a round won with a Chinchón, which ends the game.)
function scoreSteps(cards, rules, { closed = false, closerRules = null, stakes = 1, pot = 0 } = {}) {
  const steps = [];
  let total = 0;
  const step = (rule, change) => { total += change; steps.push({ rule, change, total }); };
  const costBy = by => cards.reduce((sum, card) => sum + cardPoints(card, by), 0);

  // 1. The cards at their usual cost, and what the player's own rules make of that
  const usual = costBy(DEFAULT_RULES), points = costBy(rules);
  step("cards", usual);
  if (points !== usual) step("figurePoints", points - usual);
  // 2. What the close itself does: to the closer, what it is worth; to everybody else, what the closer's rules make them pay
  if (closed) {
    const worth = scoreBeforeDiscount(points, rules);
    if (worth !== points) step(points === 0 ? "closeBonus" : "freeClosePoints", worth - points);
  }
  if (closerRules?.closePenalty) step("closePenalty", closerRules.closePenalty);
  // 3. The pot, which is lost when nobody closes
  if (pot && closed) step("potStep", -pot);
  if (pot && closerRules) step("potStep", pot);
  // 4. What the player's own rules spare them, as the closer or not
  if (closed && rules.closeDiscount) step("closeDiscount", -rules.closeDiscount);
  if (closerRules) {
    const spared = Math.min(rules.shield, total);
    if (spared) step("shield", -spared);
  }
  // 5. The round may count double, and last of all comes the most that a round may cost this player
  if (stakes !== 1) step("ordagos", total * (stakes - 1));
  if (total > (rules.maxRoundPoints ?? Infinity)) step("maxRoundPoints", rules.maxRoundPoints - total);
  return steps;
}

// With 8 cards in hand (after drawing), which card should be discarded to
// close the round? Tries each discard; prefers Chinchón, then lowest score.
// Returns { discardIndex, info } or null if no discard allows closing.
// Used by the "Close round" button and by the CPU strategies.
function findBestClose(hand, rules) {
  let best = null;
  for (let i = 0; i < hand.length; i++) {
    const rest = hand.filter((card, j) => j !== i);
    const info = getCloseInfo(rest, rules);
    if (!info.canClose) continue;
    const rank = info.chinchon ? -Infinity : info.closerScore;   // lower = better
    if (best === null || rank < best.rank) best = { discardIndex: i, info, rank };
  }
  return best && { discardIndex: best.discardIndex, info: best.info };
}

// Do these cards make ONE meld, all of them together (one group or one run)?
// `rules`: those of the player who made the meld, also when somebody else adds a card to it.
function isMeld(cards, rules) {
  return cards.length >= 3 && findAllMelds(cards, rules).some(m => m.indices.length === cards.length);
}

/* ---------------------------------------------------------
   4. LAYING OFF: leftover cards onto other players' melds
   ---------------------------------------------------------
   An optional rule (state.layoffMode in game.js): once a round is closed, the
   other players may get rid of leftover cards by adding them to melds on the
   table, so those cards no longer count against them. A card can only extend
   a meld (the 4th card of a group, or the next card at either end of a run),
   and a card just laid off can itself be built on: 7 then 10 onto 4-5-6.
   --------------------------------------------------------- */

// The best way to lay off `cards` onto `melds`: the placement that gets rid of the most points.
// `melds` is a list of { cards, rules }, with the rules of whoever made that meld: they decide what
// fits on it. `rules` are those of the player laying off: they decide what each card costs.
// Order matters: a group of 5s can take the 5 of
// bastos, but so can the run 6-7-10 of bastos, and only the run then takes the 4 too.
// So this tries every order (a depth-first search like evaluateHand's), skipping
// placements it has already seen in another order. Returns [{ card, meld }, ...]
// (meld = index into `melds`) in an order that can be played out one by one.
function bestLayoff(cards, melds, rules) {
  const table = melds.map(m => [...m.cards]);       // copies that the search grows and shrinks
  const seen = new Set();                     // placements already explored, as text keys
  let best = { points: 0, moves: [] };

  function search(left, moves, points) {
    // The same cards in the same melds, whatever the order, is the same position
    const key = moves.map(m => `${cardKey(m.card)}>${m.meld}`).sort().join(" ");
    if (seen.has(key)) return;
    seen.add(key);
    if (points > best.points) best = { points, moves: [...moves] };

    left.forEach((card, i) => {
      table.forEach((meld, k) => {
        if (!isMeld([...meld, card], melds[k].rules)) return;   // does not fit this meld
        meld.push(card);
        moves.push({ card, meld: k });
        search(left.filter((c, j) => j !== i), moves, points + cardPoints(card, rules));
        moves.pop();                                       // undo (backtrack)
        meld.pop();
      });
    });
  }
  search(cards, [], 0);
  return best.moves;
}

/* ---------------------------------------------------------
   5. REMEMBERING EVALUATIONS
   ---------------------------------------------------------
   evaluateHand() is the slow part, and the same hands come up again and again
   (especially while the CPUs look ahead). So we remember the answers: a "cache"
   or "memo". The key ignores card order, since the order doesn't change the score.

   The key must hold everything the answer depends on. That is the cards (and the deck:
   setDeckSize empties the cache) and the rules that change melds or the points of a card,
   which rulesKey turns into a letter each. A new rule of that kind must be added to rulesKey;
   plannerCache (ai.js) uses it too, and also remembers whether a hand is a Chinchón. The other rules (whether a hand may close, and for what
   score: getCloseInfo) are not remembered here. Emptying the cache when the rules change would
   not do instead: two players at one table may have different rules.
   --------------------------------------------------------- */
const cardKey = card => card.suit[0] + card.value;                 // e.g. "o12"
const handKey = hand => hand.map(cardKey).sort().join(" ");        // order-independent

// The rules that change melds or points, as text for a cache key: "" for the usual ones
const rulesKey = rules => (rules.runsWrap ? "w" : "") + (rules.figurePoints === 10 ? "" : `f${rules.figurePoints} `) +
                          (rules.chinchonLength === CARDS_PER_HAND ? "" : `c${rules.chinchonLength} `);

// How many answers each cache may hold before it is emptied (`hands`: evalCache here; `facts`: plannerCache
// in ai.js). An object, so that the online server can lower them: it has one engine per room (server/room.js).
// They only bound the memory used; what the CPUs play does not depend on them.
const CACHE_LIMITS = { hands: 200000, facts: 50000 };

const evalCache = new Map();
// Returns { points, melds } where `melds` is how many melds the best split uses.
function evalSummary(hand, rules) {
  const key = rulesKey(rules) + handKey(hand);
  let summary = evalCache.get(key);
  if (summary === undefined) {
    const ev = evaluateHand(hand, rules);
    summary = { points: ev.points, melds: ev.melds.length };
    if (evalCache.size > CACHE_LIMITS.hands) evalCache.clear();                // keep memory bounded
    evalCache.set(key, summary);
  }
  return summary;
}
// Just the unmatched points of a hand (cached)
function pointsOf(hand, rules) { return evalSummary(hand, rules).points; }
