# Abuela Takes No Prisoners

A second game mode, "Abuela Takes No Prisoners" in English and "La Abuela no perdona" in Spanish. The normal game is
"Classic" / "Clásico". This first version exists to find out whether the mode is fun, so it is kept small. In the code
one attempt is called a **run**, and its files start with `run`.

Until the owner says otherwise, the mode only shows with `?run` in the address.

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
* Never online: the server refuses Second Look, the one move that only exists here.

### The charms (names are placeholders)

| Charm | What it does | Rule it changes (`DEFAULT_RULES` in `rules.js`) |
| --- | --- | --- |
| Open Door | You may close with up to 10 unmatched points. | `maxUnmatchedToClose: 10` |
| Clean Sweep | Closing with no unmatched cards scores -25 instead of -10. | `closeBonus: -25` |
| Light Figures | Your unmatched 10s, 11s and 12s cost 8 points each. | `figurePoints: 8` |
| Round Trip | Your runs may wrap from 12 to 1. | `runsWrap: true` |
| Lucky Seven | Closing on exactly 7 unmatched points scores 0. | `freeClosePoints: 7` |
| Heavy Hand | When you close, your rival gets 5 extra points. | `closePenalty: 5` |
| Early Bird | You may close in the first lap of a round. | `closeInFirstLap: true` |
| Second Look | Once per round, put the deck card you just drew at the bottom of the deck and draw again. | `redraws: 1` |

### The rivals

| Table | Rival | Strategy | Special rule |
| --- | --- | --- | --- |
| 1 | El Primo | `greedy` | none |
| 2 | La Vecina | `smart` | none |
| 3 | El Camarero | `finish` | "La cuenta" (The bill): when they close, you pay 3 extra points |
| 4 | El Cura | `finish` | a clean close scores -25 |
| 5 | La Alcaldesa | `finish` | may close with up to 10 points |
| 6 | La Abuela | `planner` | both of the last two |

`smart` and `finish` play exactly alike with two players, because the deck hardly ever runs out. That is why El Camarero
has a rule of their own.

## How the rules combine

A meld on the table follows the rules of the player who made it, also when the other player lays off onto it. A leftover
card costs what its holder's rules say. Each player's hand is split in the way that leaves the fewest points by their rules.

| Combination | Result |
| --- | --- |
| Open Door + Lucky Seven | 7 scores 0; 8, 9 and 10 score as they are. |
| Open Door + Light Figures | One loose figure (8) is few enough to close with, alone or with a 1 or a 2. |
| Lucky Seven + Light Figures | The 7 is counted with your own card values. |
| Lucky Seven + laying off | A 7 that scores 0 is not a clean close: the rival still lays off. |
| Lucky Seven + Clean Sweep | Separate: no unmatched cards scores -25, exactly 7 scores 0. |
| Lucky Seven, breaking up a meld | Not possible: 7 must be the fewest points your cards can leave. |
| Heavy Hand + any close | 5 points on top, after the lay-offs, also on a clean close. Never on a Chinchón (the table is over) or a round nobody closed. |
| Round Trip + laying off | The rival may extend your 11-12-1 with a 2 or a 10. You may not extend their 10-11-12 with a 1. |
| Round Trip + Chinchón | Seven cards in a row round the corner (10-11-12-1-2-3-4) are a Chinchón. |
| Early Bird + Second Look | Both work on your first turn. |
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
  * Collector: own each of the 8 charms at least once, over any number of runs

## Balance

`tools/runbench.js` lets `finish` play your seat through many runs, choosing charms at random. The aims:

* 15% to 25% of runs won by this bot
* 3 to 5 rounds per table on average
* no charm that is useless, and none far stronger than the rest

Measured with `runbench.js` in stage B (se: standard error):

| Runs | Change to the design | Runs won by the bot | Rounds per table |
| --- | --- | --- | --- |
| 1500 | none | 5.7% (se 0.6) | 4.5 |
| 600 | the bot takes the strongest charm on offer | 7.0% (se 1.0) | 4.4 |
| 2400 | start with 1 charm | 8.1% (se 0.6) | 4.3 |
| 600 | start with 2 charms | 12.7% (se 1.4) | 4.1 |
| 2400 | your score limit 65, the rival's 50 | 17.5% (se 0.8) | 4.9 |
| 2400 | start with 1 charm, your limit 60 | 18.4% (se 0.8) | 4.5 |
| 2400 | start with 1 charm, your limit 65 | 24.7% (se 0.9) | 4.6 |

As designed, the bot wins 59%, 57%, 57%, 68%, 62% and 71% of the tables, from El Primo to La Abuela: your charms grow faster than the
rivals do, so the first tables are the hardest.

What a charm adds to the share of tables won, on the same shuffles with and without it (tables 2 to 6, 300 deals each):
Open Door +11.2 points, Heavy Hand +10.6, Second Look +8.9, Lucky Seven +6.9, Round Trip +4.9, Clean Sweep +1.1, Early
Bird +0.6, Light Figures +0.4 (se 0.3 to 1.7). The bot closes as soon as it can, so it makes too little of Clean Sweep and
Lucky Seven, and it never plans for Early Bird.

The numbers in the design are not tuned without asking the owner.

## Where it clashed with the code

* **La Abuela.** `planner` judges hands by numbers worked out for the usual closing rules, and a note in `ai.js` said it should give way
  to `finish` under other rules. Over 900 tables each the bot won 63% against `planner` and 64% against `finish`: no
  clear difference, so La Abuela keeps `planner`.
* **Wrapped runs** were shown sorted by number (1-11-12). `inMeldOrder` in `rules.js` puts them in the order they are played (11-12-1).
* **Rules per seat.** `state.rules` was one set of rules for the whole table. `state.seatRules` now holds one per seat, and is null in every other game.
* **Second Look** leaves as many cards in the hand and the pile as before, so the animation code does not notice it by itself (stage D).

## Out of scope

Meta-progression, unlocks, currency, new art or sounds, wild cards, adding or removing cards from the deck, and more than
one rival at a table.

## Stages

* **A.** Rules per seat and the charms, with tests and no screens.
* **B.** The run, its record and achievements, and `runbench.js`, without screens.
* **C.** The title screen, with the Classic game complete.
* **D.** The screens for this mode.
