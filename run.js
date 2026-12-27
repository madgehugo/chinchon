/* =========================================================
   run.js: the mode "Abuela Takes No Prisoners": rivals and charms
   ---------------------------------------------------------
   One attempt at this mode is a "run": six short games ("tables") of you against one rival at
   a time, with a new charm after each win. The design, and how the charms combine, is in
   ROGUELIKE.md.

   A charm is nothing but a change to YOUR rules (DEFAULT_RULES in rules.js), and a rival's
   special rule a change to THEIRS. So everything here is data: runRules() turns it into one set
   of rules per seat, for state.seatRules, and the rest of the game only ever asks rulesFor(p).
   Like game.js, this file never touches the page.

   So far this holds the rules of the mode. What moves a run on from table to table comes next
   (stage B in ROGUELIKE.md), and nothing on the page leads here yet.
   ========================================================= */

"use strict";

// The rules both players have at every table, where they differ from DEFAULT_RULES
const RUN_TABLE_RULES = { scoreLimit: 50 };
// ...and what only holds for you: go over the limit and you lose, even if your rival does too
const RUN_PLAYER_RULES = { mayWinWhenOver: false };

// The charms: id -> what it changes in your rules. No two charms change the same rule, so they
// can be combined in any order.
const CHARMS = {
  openDoor:     { maxUnmatchedToClose: 10 },    // close with up to 10 unmatched points
  cleanSweep:   { closeBonus: -25 },            // a close with no unmatched cards scores -25
  lightFigures: { figurePoints: 8 },            // unmatched 10s, 11s and 12s cost 8 points
  roundTrip:    { runsWrap: true },             // runs may go on from 12 to 1
  luckySeven:   { freeClosePoints: 7 },         // closing on exactly 7 unmatched points scores 0
  heavyHand:    { closePenalty: 5 },            // when you close, your rival gets 5 extra points
  earlyBird:    { closeInFirstLap: true },      // you may close in the first lap of a round
  secondLook:   { redraws: 1 },                 // once per round, put a deck card back and draw again
};
const charmIds = () => Object.keys(CHARMS);

// The rivals, in the order you meet them: how they play (STRATEGIES in ai.js) and what is
// different in their rules
const RIVALS = [
  { id: "primo",     strategy: "greedy",  rules: {} },
  { id: "vecina",    strategy: "smart",   rules: {} },
  { id: "camarero",  strategy: "finish",  rules: { closePenalty: 3 } },          // "the bill": when they close, you pay 3 extra
  { id: "cura",      strategy: "finish",  rules: { closeBonus: -25 } },
  { id: "alcaldesa", strategy: "finish",  rules: { maxUnmatchedToClose: 10 } },
  { id: "abuela",    strategy: "planner", rules: { closeBonus: -25, maxUnmatchedToClose: 10 } },
];

// The rules per seat for a table: yours (seat 0) with the charms you own, and those of `rival`,
// one of RIVALS. (Object.assign(a, b, c) copies the fields of b, then of c, into a.)
function runRules(charms, rival) {
  const yours = { ...DEFAULT_RULES, ...RUN_TABLE_RULES, ...RUN_PLAYER_RULES };
  for (const id of charms) Object.assign(yours, CHARMS[id]);
  return [yours, { ...DEFAULT_RULES, ...RUN_TABLE_RULES, ...rival.rules }];
}
