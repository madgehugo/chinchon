# Abuela Takes No Prisoners

A second game mode, "Abuela Takes No Prisoners" in English and "La Abuela no perdona" in Spanish. The normal game is
"Classic" / "Clásico". In the code one attempt is called a **run**, and its files start with `run`.

The mode is part of the game for everybody: New game asks which of the two. (It was behind `?run` in the address at first.)

## The design

* A run is 6 tables. Each is a short game of you against one rival. Lose one and the run is over; beat all 6 and you
  win it. Totals start at 0 at every table.
* At every table: 40 cards, score limit 50 for both players, no re-entry, 2 reshuffles, automatic laying off.
  A Chinchón wins the table.
* **Go over 50 and you lose the table, whatever the rival's total is.** (In Classic, when everyone goes over in the same
  round, the lowest total wins.) This is rare: it takes a round nobody closes, or closing with a score that puts you over.
* After tables 1 to 5 you choose 1 of 3 charms. You keep it for the rest of the run, and a charm you own is not offered again.
* A charm changes the rules for you only.
* No Undo, no Practice mode and no Suggest a move during a run. Hints are allowed.
* Never online: the server refuses the moves that only exist here.
* Each rival says one line when you meet (on their introduction), and one when the table is over (in its results).

### The charms

There are 20. Twelve change your rules and work by themselves:

| Charm | What it does | Rule it changes (`DEFAULT_RULES` in `rules.js`) |
| --- | --- | --- |
| Open Door | You may close with up to 10 unmatched points. | `maxUnmatchedToClose: 10` |
| Clean Sweep | Closing with no unmatched cards scores -25 instead of -10. | `closeBonus: -25` |
| Light Figures | Your unmatched 10s, 11s and 12s cost 7 points each. | `figurePoints: 7` |
| Round Trip | Your runs may wrap from 12 to 1. | `runsWrap: true` |
| Lucky Seven | Closing on exactly 7 unmatched points scores 0. | `freeClosePoints: 7` |
| Heavy Hand | When you close, your rival gets 5 extra points. | `closePenalty: 5` |
| Early Bird | You may close in the first lap of a round. | `closeInFirstLap: true` |
| Umbrella | When your rival closes, you score 3 points fewer (never below 0). | `shield: 3` |
| Tip Jar | Each time you close, you score 5 points fewer. | `closeDiscount: 5` |
| Hands Off | Your rival cannot lay off cards onto your melds. | `takesLayoffs: false` |
| Head Start | You start every table with -10 points. | `startPoints: -10` |
| Little Chinchón | 6 cards in a row of one suit are enough for a Chinchón. | `chinchonLength: 6` |

Eight are moves you make yourself, with a button each (`CHARM_MOVES` in `run.js`). None can be undone:

| Charm | What it does | Rule |
| --- | --- | --- |
| Second Look | Once per round, put the deck card you just drew at the bottom of the deck and draw again. | `redraws: 1` |
| Peephole | Twice per round, look at the next card of the pile before you choose where to draw. | `peeks: 2` |
| The Switcheroo | Once per round, before you draw, swap one of your cards for the top discard. | `swaps: 1` |
| Rummage | Once per round, take any of the last 5 discards, not just the top one. | `digs: 1` |
| Sticky Fingers | Once per round, before you draw, give your rival one of your cards for a random one of theirs. | `steals: 1` |
| Siesta | Once per round, your rival misses their next turn. | `siestas: 1` |
| Fresh Hand | On your first turn of a round, before you draw, swap all seven cards. | `newHands: 1` |
| Órdago | Once per round, before you draw, make the points of this round count double for both. | `ordagos: 1` |

### The rivals

| Table | Rival | Strategy | Mistakes | Special rule |
| --- | --- | --- | --- | --- |
| 1 | El Primo | `greedy` | 20% | none |
| 2 | La Vecina | `smart` | 15% | none |
| 3 | El Camarero | `finish` | 10% | "La cuenta" (The bill): when they close, you pay 3 extra points |
| 4 | El Cura | `finish` | 5% | a clean close scores -25 |
| 5 | La Alcaldesa | `finish` | none | may close with up to 10 points |
| 6 | La Abuela | `planner` | none | both of the last two |

A mistake is what Easy and Medium make in Classic (`withMistakes` in `ai.js`): each time they draw or discard there is this
chance that they draw from the other pile, or throw a random card. They never miss a close. The mistakes get rarer from
table to table because the charms alone made the first tables the hardest (see "Balance").

`smart` and `finish` play exactly alike with two players, because the deck hardly ever runs out. That is why El Camarero
has a rule of their own.

## How the rules combine

A meld on the table follows the rules of the player who made it, also when the other player lays off onto it. A leftover
card costs what its holder's rules say. Each player's hand is split in the way that leaves the fewest points by their rules.

| Combination | Result |
| --- | --- |
| Open Door + Lucky Seven | 7 scores 0; 8, 9 and 10 score as they are. |
| Light Figures alone | One loose figure (7) is few enough to close with, if nothing else is loose. |
| Open Door + Light Figures | One loose figure, alone or with up to 3 more points. |
| Lucky Seven + Light Figures | The 7 is counted with your own card values, so closing with one loose figure scores 0. |
| Lucky Seven + laying off | A 7 that scores 0 is not a clean close: the rival still lays off. |
| Lucky Seven + Clean Sweep | Separate: no unmatched cards scores -25, exactly 7 scores 0. |
| Lucky Seven, breaking up a meld | Not possible: 7 must be the fewest points your cards can leave. |
| Heavy Hand + any close | 5 points on top, after the lay-offs, also on a clean close. Never on a Chinchón (the table is over) or a round nobody closed. |
| Round Trip + laying off | The rival may extend your 11-12-1 with a 2 or a 10. You may not extend their 10-11-12 with a 1. |
| Round Trip + Chinchón | Seven cards in a row round the corner (10-11-12-1-2-3-4) are a Chinchón. |
| Early Bird + Second Look | Both work on your first turn. |
| Lucky Seven or Clean Sweep + Tip Jar | Tip Jar comes off last: closing on 7 scores -5, a clean close -30. |
| Umbrella + El Camarero's bill | The bill is added first, so Umbrella takes its 3 points off again. |
| Órdago + anything | Doubling comes last, after the bill, Umbrella and Tip Jar. A clean close doubles too (-20). A Chinchón wins the table anyway. |
| Little Chinchón + Round Trip | Six in a row round the corner are a Chinchón. |
| Hands Off + your lay-offs | You may still lay off onto your rival's melds. |
| Siesta + closing | A skipped turn counts as played, so the rival's first lap may pass while they sleep. |
| Peephole + The Switcheroo, Sticky Fingers | The card you saw stays on top of the pile: use them in any order before you draw. |
| Second Look, the last card | Not possible when the pile is empty after your draw: you would get the same card back. |

## The record and the achievements

Runs do not count for the Classic record or achievements, and Classic does not count for these. Resetting one never resets
the other. A table or a run is counted once, even after a reload. Starting a new run over an unfinished one counts the old
one as played and lost, after a confirmation.

* Record: runs played, runs won, furthest table reached, tables won.
* Achievements (names are placeholders):
  * Regular: win 10 tables in total
  * Part of the Family: beat La Abuela (the same as winning a run)
  * Abuela's Favourite: win 5 runs
  * No Help Needed: win a run with Hints off throughout
  * Clean Slate: win a table with a total of 0 or less
  * Full Circle: make a Chinchón that wraps from 12 to 1, using Round Trip
  * Collector: own each of the 20 charms at least once, over any number of runs

## Balance

`tools/runbench.js` lets `finish` play your seat through many runs, choosing charms at random. The aims:

* 15% to 25% of runs won by this bot
* 3 to 5 rounds per table on average
* no charm that is useless, and none far stronger than the rest

As the design is now (2400 runs), the bot wins **15.8% of the runs** (se 0.7), just inside the aim. A table lasts 4.1 rounds
and a run 14.7. From El Primo to La Abuela it wins 86%, 79%, 70%, 75%, 64% and 69% of the tables. (With the first 8 charms it won 13.5% of the runs.)

What a charm adds to the share of tables won, on the same shuffles with and without it (tables 2 to 6, 300 deals each; se:
standard error). The bot makes the moves of charms by a few simple rules (`BOT_MOVES` in `runbench.js`):

| Charm | Points added | se |
| --- | --- | --- |
| Tip Jar | +9.8 | 0.8 |
| Siesta | +9.6 | 1.4 |
| Sticky Fingers | +9.6 | 1.5 |
| Head Start | +9.5 | 0.8 |
| Umbrella | +8.9 | 0.8 |
| Open Door | +8.4 | 1.0 |
| Heavy Hand | +8.0 | 0.8 |
| Second Look | +7.6 | 1.5 |
| Lucky Seven | +5.8 | 0.6 |
| Órdago | +5.0 | 1.1 |
| Fresh Hand | +4.9 | 1.5 |
| The Switcheroo | +4.9 | 1.3 |
| Round Trip | +4.0 | 0.9 |
| Rummage | +3.9 | 0.8 |
| Peephole | +2.3 | 1.3 |
| Hands Off | +2.2 | 0.4 |
| Light Figures | +1.4 | 1.1 |
| Clean Sweep | +0.5 | 0.2 |
| Early Bird | +0.5 | 0.3 |
| Little Chinchón | +0.0 | 0.3 |

The bot closes as soon as it can, so it makes too little of Clean Sweep and Lucky Seven, it never plans for Early Bird, and it never
collects a suit for Little Chinchón. A person who plays for them should get more out of these four; how much has not been measured.

Tried first and changed: Umbrella at 5 points (+11.2, too strong), Tip Jar at 3 (+2.7), Peephole once per round (+1.2), Rummage four
cards deep (+1.5), Órdago on the first turn only (-0.4), and Sticky Fingers in place of your draw, with a new card for the rival
(-2.4). These were measured with 100 deals per table, and the bot's rules for the moves were improved at the same time.

### How it got here

In the first design no rival made mistakes and Light Figures cost 8 per figure. The bot won 5.7% of the runs, and 59%, 57%, 57%, 68%, 62%
and 71% of the tables: the charms grew faster than the rivals did, so the first tables were the hardest. What was measured then:

| Runs | Change to the first design | Runs won by the bot |
| --- | --- | --- |
| 1500 | none | 5.7% (se 0.6) |
| 600 | the bot takes the strongest charm on offer | 7.0% (se 1.0) |
| 2400 | start with 1 charm | 8.1% (se 0.6) |
| 600 | start with 2 charms | 12.7% (se 1.4) |
| 2400 | your score limit 65, the rival's 50 | 17.5% (se 0.8) |
| 2400 | start with 1 charm, your limit 60 | 18.4% (se 0.8) |
| 2400 | start with 1 charm, your limit 65 | 24.7% (se 0.9) |

The owner wants neither a charm to start with nor a higher limit for the player. So these were measured next, all with Light Figures at 6:

| Runs | Change | Runs won by the bot |
| --- | --- | --- |
| 2400 | only Light Figures at 6 | 5.8% |
| 2400 | choose two charms after table 1 | 8.9% |
| 2400 | choose two charms after tables 1 and 2 | 12.0% |
| 2400 | one lost table per run may be played again | 19.2% |
| 2400 | rivals make mistakes: 20, 15, 10, 5, 0 and 0% | 14.7% |
| 2400 | rivals make more mistakes: 25, 20, 15, 10, 5 and 0% | 21.5% |

The owner chose the gentler mistakes, with Light Figures at 7.

The numbers in the design are not tuned without asking the owner.

## Where it clashed with the code

* **La Abuela.** `planner` judges hands by numbers worked out for the usual closing rules, and a note in `ai.js` said it should give way
  to `finish` under other rules. Measured at table 6, it should not: La Abuela wins 35.4% of the tables with `planner` and 33.9% with
  `finish` (4,000 tables each on the same shuffles; difference 1.6, se 0.7). (An earlier test of 900 tables each was too small to show it.)
  Numbers worked out for La Abuela's own rules were tried too. They play no better, so La Abuela keeps `planner`: see "La Abuela" in
  `CPU_EXPERIMENTS.md`.
* **Wrapped runs** were shown sorted by number (1-11-12). `inMeldOrder` in `rules.js` puts them in the order they are played (11-12-1).
* **Rules per seat.** `state.rules` was one set of rules for the whole table. `state.seatRules` now holds one per seat, and is null in every other game.
* **Second Look** and other moves of charms leave as many cards in the hand as before, so the animation code does not notice them by
  itself: `animateChanges` (`effects.js`) also looks at `state.charmsUsed`.
* **Settings.** `state` holds the run's rules during a run, so saving the settings then (after changing the sort order, say) would have
  written them over Classic's. `saveSettings` now treats a run like an online game: only the settings of the app are saved.

## Out of scope

Meta-progression, unlocks, currency, new art or sounds, wild cards, adding or removing cards from the deck, and more than
one rival at a table.

## Stages

All five are built.

* **A.** Rules per seat and the charms, with tests and no screens.
* **B.** The run, its record and achievements, and `runbench.js`, without screens.
* **C.** The title screen, with the Classic game complete. This mode did not show in it yet.
* **D.** The screens for this mode (`ui_run.js`).
* **E.** Open to everybody, with 20 charms instead of 8 and the lines of the rivals.
