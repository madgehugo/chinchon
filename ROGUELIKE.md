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
* While you choose a charm you see the next rival and their special rule, so that you can choose for what is coming.
* Each rival has a face (`portraits.js`), and says one line when you meet (on their introduction), and one when the table is over (in its results).
* The rivals remember how your last table with them ended, over all runs. Whoever beat you gloats when you meet again ("You again?"), and
  whoever lost to you sulks. A run that you give up is no victory for the rival at the table. Resetting the record makes them forget.
* When you beat La Abuela, her results show the same stern face as ever. On the next screen she looks at you for a moment, and then is proud: a
  portrait in a gold frame, hearts, music, fireworks, a line of her own (a special one the first time), and the five others who came to see it.

* The points of a round are counted before your eyes, one step at a time: the leftover cards at their usual cost, then each charm, pair or
  rival's rule that changes them (`scoreSteps` in `rules.js` works them out, `ui_score.js` shows them). A tap ends the counting. Until then
  nothing on the page says how the round ended. A charm that only allows something (Open Door, Round Trip) is not a step.
* Speed, a setting for this mode only: Fast makes the rival wait 500 ms before drawing and 400 ms before discarding, and counts the points faster.
  It is easy to miss, so after four tables played to the end the introduction of a rival (tables 2 to 5) has the choice on it, once (`speedTipOpen` in `ui_run.js`).

### The charms

There are 21. Thirteen change your rules and work by themselves:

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
| The Pot | Each time you could close but play on, 3 points go into the pot, up to 12. They come off your points when you close later, and are added to them when your rival closes. | `potStep: 3`, `potMax: 12` |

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

### Pairs of charms

Six pairs of charms go together. Whoever owns both gets a stronger version of one of them (`PAIRS` in `run.js`: the rule in the last column takes
the place of what the charm itself says). The choice of a charm says so when one would complete a pair, and the panel about your charms names the partner of each.

| Pair | Name | Bonus | Rule |
| --- | --- | --- | --- |
| Peephole + Second Look | Eagle Eye | two Second Looks per round | `redraws: 2` |
| Early Bird + Fresh Hand | Up with the Lark | swap all seven cards twice | `newHands: 2` |
| Lucky Seven + Tip Jar | Lucky Tips | each close scores 7 fewer, not 5 | `closeDiscount: 7` |
| Little Chinchón + Round Trip | The Grand Tour | five in a row are a Chinchón | `chinchonLength: 5` |
| Light Figures + Open Door | Dance Floor | figures cost 5, so two of them are few enough to close with | `figurePoints: 5` |
| Clean Sweep + Hands Off | Spotless | a clean close scores -40 | `closeBonus: -40` |

### The levels: a stricter Abuela

A run is played at a level (`LEVELS` in `run.js`). Level 0 is the usual game. Each level from 1 to 5 adds one restriction to those before it:

1. You lose a table over 45 points. The rival's limit stays 50.
2. Two charms are on offer after each table, not three.
3. La Abuela has learned three rules, not two.
4. La Abuela confiscates one of your charms for her table, at random (it follows from the run's seed, so a reload does not change it). A pair it belongs to stops counting too.
5. Every other rival has learned the special rule of somebody else in their group, besides their own.

Winning a level opens the next. From then on New game asks for the level, with the newest one chosen. Any level that is open can be played again. Whoever had won
a run before there were levels has level 1 open. Resetting the record does not lock levels again.

### The rivals

Who a rival is and how well they play are two things. Skill belongs to the table, so that a run gets harder in the same way whoever turns up:

| Table | Strategy | Mistakes |
| --- | --- | --- |
| 1 | `greedy` | 20% |
| 2 | `smart` | 15% |
| 3 | `finish` | 10% |
| 4 | `finish` | 5% |
| 5 | `finish` | none |
| 6 | `planner` | none |

The special rule and the lines belong to the rival. There are 18. The first 17 are in three groups, by how hard their rules make them to beat (`RIVAL_GROUPS` in
`run.js`, from the table under "Balance"), and each table draws from its own group, so that the rivals get harder on the way:

| Tables | Group | Rivals |
| --- | --- | --- |
| 1 and 2 | gentle | El Primo, La Vecina, El Cura, El Maestro, El Cartero, La Pescadera |
| 3 | middling | La Bailaora, La Panadera, El Taxista, El Mapache |
| 4 and 5 | tough | La Farmacéutica, La Lotera, El Peluquero, El Abuelo, El Camarero, La Alcaldesa, Gilbert |

With groups of 6, 4 and 7, each gentle rival turns up in 33% of all runs, each middling one in 25% and each tough one in 29%. (With 6, 3 and 6, before Gilbert and El Mapache, it was a third for everybody.) (At first any five came in any order, so El Primo could sit at table 5, an easy win with four
charms, and La Alcaldesa at table 2.) The rules:

| Rival | Special rule | Rule it changes |
| --- | --- | --- |
| El Primo, La Vecina | none | |
| El Camarero | when they close, you pay 3 extra points | `closePenalty: 3` |
| El Cura | a clean close scores -25 | `closeBonus: -25` |
| La Alcaldesa | may close with up to 9 points | `maxUnmatchedToClose: 9` |
| La Panadera | starts the table with -5 points | `startPoints: -5` |
| El Taxista | runs may wrap from 12 to 1 | `runsWrap: true` |
| La Pescadera | you cannot lay off onto their melds | `takesLayoffs: false` |
| La Farmacéutica | when you close, they score 2 points fewer | `shield: 2` |
| El Peluquero | each time they close, they score 3 points fewer | `closeDiscount: 3` |
| El Cartero | may close in the first lap | `closeInFirstLap: true` |
| La Bailaora | unmatched figures cost 7 each | `figurePoints: 7` |
| La Lotera | closing on exactly 7 scores 0 | `freeClosePoints: 7` |
| El Maestro | 6 cards in a row are a Chinchón | `chinchonLength: 6` |
| El Abuelo | never scores more than 20 points in one round | `maxRoundPoints: 20` |
| Gilbert (`chihuahua`) | you cannot take his first discard of a round | `guardedDiscards: 1` |
| El Mapache | once per table, he swaps one of his cards for a random one of yours | `theftsPerTable: 1` |

**Gilbert** (Gilberto in Spanish) guards his discards in every way: neither an ordinary draw nor The Switcheroo nor Rummage gets at them. The card turned up at the
start of a round is not his, so it is free. In the code he is `chihuahua`, never his name, because his name and face may be replaced, and nobody should lose their record against him then.

**El Mapache** steals in round 1, 2 or 3 of a table, at the start of the second turn that he plays in it, before he draws. If the round ends before that, or he sleeps through that turn, he
does it at the next chance. He gives away the card that he misses least. The round and the card follow from the run's seed, and the round is not announced.
Whoever learns the rule (La Abuela, or another rival at level 5) also steals once per table.

**On the page.** A guarded discard is dimmed, with a paw on it, and does not glow like a card you may take; a tap on it (or T) says who is guarding it. It looks the same in the panel of Rummage.
When a card is stolen, everything waits for 2.5 seconds (1.8 at Fast): both cards lie face up over the piles, "Taken" and "For you", the new one is marked in your hand, and the status line says it too.
Without motion only the sliding is left out. Closing the game during the pause and coming back shows the same theft again.

By tables 4 and 5 you own three or four charms, so the tough rivals play by a stronger version of their rule there (`STRONGER` in `run.js`):

| Rival | Usual version | At tables 4 and 5 |
| --- | --- | --- |
| La Farmacéutica | 2 points fewer when you close | 4 |
| La Lotera | closing on exactly 7 scores 0 | it scores -7: her seven counts the other way round (`freeCloseScore: -7`) |
| El Peluquero | 3 points fewer when they close | 5 |
| El Abuelo | at most 20 points in one round | 17 |
| El Camarero | you pay 3 extra points when they close | 5 |
| La Alcaldesa | may close with up to 9 points | 10 |
| Gilbert | guards his first discard of a round | his first two (which is how you always meet him: only rivals at level 5 learn the usual version) |

La Abuela learns what she saw, so what she has from one of them is the stronger version. The other rivals, at level 5, learn the usual one.

**La Abuela** is always at table 6. She learns from the others: she plays by the special rules of two of the five rivals you beat on the way, drawn when the run begins.
No two rivals change the same rule, so any two go together, which makes 99 different Abuelas (two of the four middling rivals are never in one run). (Before, she always had the rules of El Cura and La Alcaldesa.)

A mistake is what Easy and Medium make in Classic (`withMistakes` in `ai.js`): each time they draw or discard there is this
chance that they draw from the other pile, or throw a random card. They never miss a close. The mistakes get rarer from
table to table because the charms alone made the first tables the hardest (see "Balance").

`smart` and `finish` play exactly alike with two players, because the deck hardly ever runs out: what sets tables 2 to 5 apart is
the mistakes and who sits there.

## How the rules combine

A meld on the table follows the rules of the player who made it, also when the other player lays off onto it. A leftover
card costs what its holder's rules say. Each player's hand is split in the way that leaves the fewest points by their rules.

| Combination | Result |
| --- | --- |
| Open Door + Lucky Seven | 7 scores 0; 8, 9 and 10 score as they are. |
| Light Figures + Open Door + Lucky Seven | A figure costs 5 (Dance Floor), so closing with one of them no longer comes to 7, and scores 5 instead of 0. |
| Light Figures alone | One loose figure (7) is few enough to close with, if nothing else is loose. |
| Open Door + Light Figures | A pair: two loose figures, or one with up to 5 more points. |
| Lucky Seven + Light Figures | The 7 is counted with your own card values, so closing with one loose figure scores 0. |
| Lucky Seven + laying off | A 7 that scores 0 is not a clean close: the rival still lays off. |
| Lucky Seven + Clean Sweep | Separate: no unmatched cards scores -25, exactly 7 scores 0. |
| Lucky Seven, breaking up a meld | Not possible: 7 must be the fewest points your cards can leave. |
| Heavy Hand + any close | 5 points on top, after the lay-offs, also on a clean close. Never on a Chinchón (the table is over) or a round nobody closed. |
| Round Trip + laying off | The rival may extend your 11-12-1 with a 2 or a 10. You may not extend their 10-11-12 with a 1. |
| Round Trip + Chinchón | Seven cards in a row round the corner (10-11-12-1-2-3-4) are a Chinchón. |
| Early Bird + Second Look | Both work on your first turn. |
| Lucky Seven or Clean Sweep + Tip Jar | Tip Jar comes off last: closing on 7 scores -7 (Lucky Seven and Tip Jar are a pair), a clean close -30. |
| Umbrella + El Camarero's rule | The 3 extra points are added first, so Umbrella takes them off again. |
| Órdago + anything | Doubling comes after the bill, Umbrella and Tip Jar; only El Abuelo's limit comes later. A clean close doubles too (-20). A Chinchón wins the table anyway. |
| El Abuelo's limit + anything | It comes after everything else, so a double round costs them no more than any other. |
| Little Chinchón + Round Trip | A pair: five in a row are a Chinchón, round the corner too. |
| Hands Off + your lay-offs | You may still lay off onto your rival's melds. |
| Siesta + closing | A skipped turn counts as played, so the rival's first lap may pass while they sleep. |
| Peephole + The Switcheroo, Sticky Fingers | The card you saw stays on top of the pile: use them in any order before you draw. |
| Second Look, the last card | Not possible when the pile is empty after your draw: you would get the same card back. |
| Guard Dog + The Switcheroo | Not possible while the top discard is guarded. The charm is not used up. |
| Guard Dog + Rummage | The guarded cards stay where they are, the others within reach can be taken. |
| Guard Dog + Siesta | He guards nothing from the moment you play it until his missed turn is over. Then he guards again what is still in the pile. A card you took meanwhile is a card like any other. |
| Guard Dog + Peephole | Worth less: while the top discard is guarded you will draw the card you saw anyway, unless Rummage reaches another. |
| Guard Dog + Second Look | Worth more, because you draw from the deck more often. |
| Guard Dog + Sticky Fingers | They have nothing to do with each other: that charm takes from his hand, not from the pile. |
| Guard Dog + The Pot | Playing on is riskier in those turns, with only the deck to improve from. |
| Light Fingers + Siesta | The turn he sleeps through does not count, so the theft comes later. It is not cancelled. |
| Light Fingers + Sticky Fingers | Separate. Either of you may steal a card back. |
| Light Fingers + Peephole | He steals before he draws, so the pile stays as it is. |
| Light Fingers + The Pot | The pot stays, but he may break up the hand you were waiting with. |
| Light Fingers + Fresh Hand | You swap on your first turn and he steals on his second, so he always steals from the new hand. |
| Light Fingers + Early Bird | You may close before he has had the chance. He then does it in the next round. |
| Light Fingers + Órdago | He may still steal after you have doubled the round. |
| Light Fingers + What's Yours Is Mine | A card from the discard pile that he steals no longer counts for this challenge, unless you take it from the pile again. |

The order in which a round is scored (`scoreSteps`): the leftover cards; Light Figures; what a clean close or Lucky Seven makes of them, or the bill for
who did not close; The Pot; Tip Jar for whoever closed, or Umbrella for the other; Órdago; El Abuelo's limit.

## The record and the achievements

Runs do not count for the Classic record or achievements, and Classic does not count for these. Resetting one never resets
the other. A table or a run is counted once, even after a reload. Starting a new run over an unfinished one counts the old
one as played and lost, after a confirmation.

* Record: runs played, runs won, furthest table reached, tables won, and the strictest level won.
* Gallery, part of the record: the 18 rivals, and how often you have beaten each. Whom you have not beaten yet is a dark shape without a name.
* Achievements (names are placeholders):
  * Regular: win 10 tables in total
  * Part of the Family: beat La Abuela (the same as winning a run)
  * Abuela's Favourite: win 5 runs
  * No Help Needed: win a run with Hints off throughout
  * Clean Slate: win a table with a total of 0 or less
  * Full Circle: make a Chinchón that wraps from 12 to 1, using Round Trip
  * Collector: own each of the 21 charms at least once, over any number of runs

## Balance

`tools/runbench.js` lets `finish` play your seat through many runs, choosing charms at random. The aims:

* 15% to 25% of runs won by this bot
* 3 to 5 rounds per table on average
* no charm that is useless, and none far stronger than the rest
* no rival far harder or easier than the others of their group

As the game is now, at level 0 (3000 runs), the bot wins **15.0% of the runs** (se 0.7), at the lower edge of the aim. A table lasts 4.2 rounds. From
table 1 to table 6 it wins 84%, 78%, 73%, 67%, 66% and 70% of the tables. (Before Gilbert and El Mapache: 16.2%, se 0.7. The difference may be chance.)

La Abuela is the last, but not the hardest: by then you have five charms. When she learned only the usual version of every rule, the bot won 74% of its tables against
her (the same 3000 runs, 16.7% of them won). On 1600 deals of table 6 with random charms, the stronger versions take her from 29.1% of the tables won to 33.1%.
Tried and not in the game: she always learns from the two at tables 4 and 5. Then the bot wins 64% against her, less than at any other table, and 14.4% of
the runs, just under the aim; but there would be only 15 different Abuelas.

(Before the rivals were in groups: 18.4% of the runs, and 82%, 76%, 75%, 74%, 72% and
74% of the tables. Before that, without the pairs: 17.9%. With the same six rivals in every run: 15.8%.)

The levels, with a bot that takes the strongest charm on offer, because fewer charms to choose from make no difference to one that chooses at random (`--prefer`; 1500 runs each, se about 1):

| Level | 0 | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| Runs won, before the groups | 30.5% | 23.0% | 19.6% | 18.7% | 16.7% | 14.0% |
| Runs won with the groups | 27.6% | | | | | 11.5% |
| Runs won before Gilbert and El Mapache | 26.8% | | | | | 10.5% |

(Now: taking charms in the order of "What the charms are worth", below.) Even now this bot wins more often at table 5 (81%) than at table 4 (75%), at level 0: good charms add up faster than the rivals get harder.

How often the bot beats each rival at each table (`runbench.js 480 --rivals`): 480 deals per rival and table, all rivals on the same shuffles and against
the same charms. This was measured before the groups, which were made from it, with everybody's usual rule at every table. The last columns say how much easier (+) or harder (-) a rival is than the others, in points, over tables 1 to 5:

| Rival | Table 1 | 2 | 3 | 4 | 5 | La Abuela with this rule | Difference, tables 1 to 5 | se |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| El Primo | 86.5% | 79.4% | 77.1% | 77.5% | 76.3% | - | +3.2 | 0.2 |
| La Vecina | 86.5% | 79.4% | 77.1% | 77.5% | 76.3% | - | +3.2 | 0.2 |
| El Cura | 85.2% | 78.3% | 76.0% | 76.0% | 76.3% | 75.0% | +2.2 | 0.2 |
| El Maestro | 85.2% | 78.5% | 74.8% | 76.9% | 76.5% | 76.0% | +2.2 | 0.3 |
| El Cartero | 85.4% | 77.7% | 76.0% | 76.0% | 74.6% | 74.0% | +1.8 | 0.3 |
| La Pescadera | 84.4% | 76.3% | 74.2% | 75.0% | 74.2% | 72.1% | +0.7 | 0.3 |
| La Bailaora | 84.6% | 75.2% | 74.8% | 74.2% | 74.6% | 75.4% | +0.5 | 0.6 |
| La Panadera | 82.5% | 75.4% | 74.6% | 75.0% | 74.6% | 75.4% | +0.3 | 0.3 |
| El Taxista | 83.1% | 72.3% | 75.2% | 74.8% | 72.9% | 72.1% | -0.5 | 0.5 |
| La Farmacéutica | 82.3% | 74.4% | 73.3% | 74.0% | 74.0% | 72.7% | -0.5 | 0.3 |
| La Lotera | 81.7% | 74.2% | 73.1% | 73.8% | 72.3% | 71.3% | -1.1 | 0.3 |
| El Peluquero | 80.6% | 72.7% | 72.7% | 72.3% | 72.9% | 71.0% | -1.9 | 0.3 |
| El Abuelo | 81.5% | 72.7% | 71.5% | 71.9% | 70.2% | 67.3% | -2.6 | 0.4 |
| El Camarero | 80.4% | 72.7% | 70.6% | 70.4% | 68.1% | 68.1% | -3.7 | 0.5 |
| La Alcaldesa | 84.4% | 68.5% | 67.5% | 71.0% | 69.8% | 68.8% | -3.9 | 0.6 |
| *everybody* | 83.6% | 75.2% | 73.9% | 74.4% | 73.6% | 72.2% | - | - |

**Gilbert and El Mapache**, measured with all the others and all 21 charms (480 deals per rival and table). The first two columns are with everybody's usual rule at every table
(`--usual`), as in the table above; the last two with the stronger rules of the tough ones at tables 4 and 5:

| Rival | Difference, tables 1 to 5 | se | The bot wins at table 4 | at table 5 |
| --- | --- | --- | --- | --- |
| El Primo, La Vecina | +3.9 | 0.2 | 80.0% | 74.6% |
| El Cura | +3.1 | 0.3 | 80.0% | 73.5% |
| El Maestro | +3.0 | 0.3 | 79.2% | 73.1% |
| El Cartero | +2.4 | 0.3 | 78.5% | 72.9% |
| La Bailaora | +1.1 | 0.6 | 74.8% | 74.0% |
| La Pescadera | +1.0 | 0.3 | 76.5% | 70.4% |
| **El Mapache** | **+0.3** | 0.6 | 74.4% | 72.9% |
| La Panadera | +0.3 | 0.3 | 77.7% | 70.6% |
| La Farmacéutica | -0.3 | 0.3 | 70.4% | 64.8% |
| El Taxista | -0.9 | 0.5 | 74.6% | 70.2% |
| La Lotera | -1.1 | 0.4 | 70.8% | 63.3% |
| El Peluquero | -1.7 | 0.4 | 70.8% | 64.6% |
| El Abuelo | -2.6 | 0.4 | 69.8% | 64.6% |
| El Camarero | -3.0 | 0.4 | 65.4% | 63.1% |
| La Alcaldesa | -3.3 | 0.6 | 64.4% | 65.6% |
| **Gilbert** | **-6.1** | 0.7 | 69.8% | 64.6% |

El Mapache gets to steal at 91 to 95% of his tables; the others are over before that. So he is middling. Gilbert was measured with two guarded discards
at every table. That is tough even among the tough rivals, so two became his stronger rule, and one his usual rule.

How many discards Gilbert guards, against El Primo on the same shuffles (700 deals at each of tables 1 to 5; how much less often the bot wins, in points). For comparison, in the table above
the usual rules of the tough rivals come to 4 to 7 points, and their stronger ones to 10 to 13 at tables 4 and 5:

| Guarded discards | Points |
| --- | --- |
| 1 | -4.4 |
| 2 | -9.8 |
| 3 | -12.9 |

**The stronger rules** at tables 4 and 5, against El Primo there (700 deals at each table, random charms; how much less often the bot wins, in points):

| Rival | Rule | Points | se |
| --- | --- | --- | --- |
| La Lotera | 7 scores 0 (usual) | -5.4 | 0.6 |
| **La Lotera** | **7 scores -7** | -8.2 | 0.7 |
| La Lotera | 7 scores -10 | -10.1 | 0.8 |
| La Lotera | 7 scores -14 | -12.2 | 0.9 |
| La Farmacéutica | `shield: 4` | -8.9 | 0.8 |
| El Peluquero | `closeDiscount: 5` | -9.0 | 0.8 |
| El Camarero | `closePenalty: 5` | -10.1 | 0.8 |
| La Alcaldesa | `maxUnmatchedToClose: 10` | -10.3 | 1.0 |
| El Abuelo | `maxRoundPoints: 15` | -13.5 | 0.9 |
| El Abuelo | `maxRoundPoints: 16` | -11.6 | 0.9 |
| **El Abuelo** | **`maxRoundPoints: 17`** | -10.8 | 0.8 |
| El Abuelo | `maxRoundPoints: 18` | -9.6 | 0.8 |

El Abuelo had 15 at first, which made him the hardest of them by about 3 points. (The shares of runs won "with the groups", above, were measured with that.)

What was changed after the first measurement, with the owner's agreement:

* **La Alcaldesa** closed with up to 10 points, and was 7.8 points harder than the others (13 at table 2). With up to 9 it is 3.9, about the same as El Camarero.
* **El Abuelo** was out only over 55 points, which came to exactly the same as La Panadera's start at -5. Now no round costs them more than 20. A limit of 15 or 18
  points was too strong: the bot beat them 12 and 8 points less often than El Primo, and with 20 it is about 6.

The rules of El Cura, El Maestro and El Cartero change hardly anything for a CPU, which closes as soon as it can and does not collect a suit.

### The Pot, Grudge and the challenges

**When is waiting right with The Pot?** `tools/waiting.js` takes positions in which you own it and could close, and plays each on from the same 160
possible worlds (the unseen cards dealt anew), once after closing now and once after playing on for a turn and closing at the first chance. What counts is the
chance of winning the table. 989 positions, se 1.3, corrected for the chance in the measurement:

| Points per turn, up to | Waiting is right in |
| --- | --- |
| **3, up to 12 (chosen)** or 15 | **13%** |
| 4, up to 12 or 15 | 16% |
| 5, up to 12 or 15 | 19% |
| 8, up to 24 | 28% |
| 10, up to 30 | 32% |
| 5, up to 15, and lost instead of added when the rival closes | 31% |
| 8, up to 24, the same | 47% |

With 3 up to 12 it is right in 16% of the positions on your second and third turns, and in 10% from the sixth on. Waiting costs 3.1 points of winning chance on
average, and is worth 0.55 per position to somebody who always chooses well. The first aim was 35 to 65%. The owner kept 3 up to 12 all the same: it goes with other
charms, using it is the player's choice, and the risk stays small.

As a charm (tables won with it minus without, tables 2 to 6, 300 deals each, by a bot that looks ahead before it waits): +1.6 (se 0.7) for 3 up to 12, +1.9 for 4 up to 12, +2.1 for 5
up to 12 or 15. For a bot that never waits it is worth +1.2 (se 0.3).

**Runs won** (3000 runs each, se 0.7 to 0.8, level 0):

| The bot takes | The ten starting charms | All 21 | The 20 from before |
| --- | --- | --- | --- |
| any charm | 17.2% | 14.6% | 16.2% |
| the strongest on offer | 22.8% | 24.2% | |
| ...and spends its grudges | 23.9% | 25.3% | |

So unlocking charms makes little difference to how hard a run is, as intended. **Grudge:** a run has 1.3 to 1.5 rounds of 20 points or more, 82 to 86% of the runs have at least one, and
the bot spends 0.3 to 0.4 grudges per run (most runs end first, and it spends one only if nothing strong is on offer). That adds about 1 point to the runs won, which is within the margin of error.

**The second grudge at table 5** always brings back the three charms you saw first, if you play with ten: you own four, so there are only two sets of three.

### Measured before the levels and pairs were built

**Other ideas for level 4**, on top of levels 1 to 3 (18.7%), without the pairs. The same bot, 1500 runs each:

| Level 4 | Runs won by the bot |
| --- | --- |
| La Abuela confiscates a charm at random (chosen) | 15.7% |
| ...your best charm | 15.9% |
| ...the charm you can best do without | 17.2% |
| every other rival has a second rule (now level 5) | 13.4% |
| no rival makes mistakes | 6.6% (the bot loses half of the first tables) |

**Charm pairs**: what a bonus for owning both adds to the share of tables won (tables 3 to 6, 160 deals each). The owner chose six: the pairs with a
weak charm in them, and Lucky Seven + Tip Jar. The other four are not in the game.

| Pair | Bonus | With both | With the bonus | Points added | se |
| --- | --- | --- | --- | --- | --- |
| Sticky Fingers + Siesta | `steals: 2` | 79.7% | 86.7% | +7.0 | 1.5 |
| Peephole + Second Look | `redraws: 2` | 73.1% | 78.1% | +5.0 | 1.6 |
| Early Bird + Fresh Hand | `newHands: 2` | 68.8% | 73.3% | +4.5 | 1.6 |
| Umbrella + Heavy Hand | `shield: 5` | 80.8% | 85.2% | +4.4 | 0.9 |
| Órdago + Head Start | `startPoints: -15` | 77.2% | 80.6% | +3.4 | 0.7 |
| Lucky Seven + Tip Jar | `closeDiscount: 7` | 76.4% | 78.8% | +2.3 | 0.7 |
| Little Chinchón + Round Trip | `chinchonLength: 5` | 69.7% | 71.3% | +1.6 | 1.2 |
| The Switcheroo + Rummage | `swaps: 2, digs: 2` | 75.8% | 76.7% | +0.9 | 1.0 |
| Light Figures + Open Door | `figurePoints: 5` | 73.6% | 74.5% | +0.9 | 1.7 |
| Clean Sweep + Hands Off | `closeBonus: -40` | 68.8% | 69.2% | +0.5 | 0.3 |

### What the charms are worth

This was measured before the rivals were shuffled, but for the columns "Now": with the rivals in groups, the pairs and all 21 charms. The ten starting charms are
worth 4.3 points on average there, and the eleven that are rewards 3.9.

What a charm adds to the share of tables won, on the same shuffles with and without it (tables 2 to 6, 300 deals each; se:
standard error). The bot makes the moves of charms by a few simple rules (`BOT_MOVES` in `runbot.js`):

| Charm | Points added | se | Now | se |
| --- | --- | --- | --- | --- |
| Tip Jar | +9.8 | 0.8 | +9.4 | 0.8 |
| Siesta | +9.6 | 1.4 | +6.6 | 1.3 |
| Sticky Fingers | +9.6 | 1.5 | +7.9 | 1.4 |
| Head Start | +9.5 | 0.8 | +7.3 | 0.7 |
| Umbrella | +8.9 | 0.8 | +7.8 | 0.8 |
| Open Door | +8.4 | 1.0 | +6.8 | 1.1 |
| Heavy Hand | +8.0 | 0.8 | +7.3 | 0.7 |
| Second Look | +7.6 | 1.5 | +6.2 | 1.5 |
| Lucky Seven | +5.8 | 0.6 | +5.2 | 0.6 |
| Órdago | +5.0 | 1.1 | +2.6 | 1.0 |
| Fresh Hand | +4.9 | 1.5 | +2.4 | 1.4 |
| The Switcheroo | +4.9 | 1.3 | +3.3 | 1.3 |
| Round Trip | +4.0 | 0.9 | +4.2 | 0.9 |
| Rummage | +3.9 | 0.8 | +3.5 | 0.8 |
| Peephole | +2.3 | 1.3 | +0.4 | 1.2 |
| Hands Off | +2.2 | 0.4 | +2.0 | 0.4 |
| Light Figures | +1.4 | 1.1 | +1.3 | 1.1 |
| Clean Sweep | +0.5 | 0.2 | +0.7 | 0.2 |
| Early Bird | +0.5 | 0.3 | +0.5 | 0.5 |
| Little Chinchón | +0.0 | 0.3 | -0.4 | 0.4 |
| The Pot | | | +1.2 | 0.3 |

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

Meta-progression other than the levels, currency, wild cards, adding or removing cards from the deck, and more than
one rival at a table.

## The next version: the Pot, Grudge and challenges

Agreed, and built in four stages. **A is released; B, C and D are built** (on their branch), and are released together.

* **A.** The points of a round step by step, the Speed setting, and a pop-up for achievements (in every mode).
* **B.** The Pot, Grudge and the challenges in the engine, with their balance measured, and no screens.
* **C.** The screens for the Pot and Grudge.
* **D.** The screens for challenges and what they unlock, and a note for whoever played before.

**The Pot (El Bote), the 21st charm.** Each time you could close after drawing but discard instead, 3 points go into the pot, up to 12. It
starts empty every round. If you close later it comes off your points, which may go below 0; if the rival closes it is added to yours; if nobody
closes, or on a Chinchón, it counts for nothing. It is scored after the bill, and before Umbrella and Tip Jar:

| Combination | Result |
| --- | --- |
| The Pot + Umbrella | The Pot first: 2 loose points and a pot of 12 are 2 + 12 - 3 = 11. |
| The Pot + Tip Jar | Both come off: 5 - 9 - 5 = -9. |
| The Pot + Órdago | The pot doubles too: (5 - 12) × 2 = -14, or (8 + 12) × 2 = 40 when the rival closes. |
| The Pot + El Abuelo's limit | They never meet: the limit is the rival's, the pot is yours. |
| The Pot + Lucky Seven, Clean Sweep | Closing on 7 with a pot of 12 scores -12, a clean close -37. |
| The Pot + Siesta | Playing on is safe in the turn that your rival misses. (To be measured.) |
| The Pot + Second Look, The Switcheroo | These add nothing to the pot: only your discard does. |

**Grudge (Rencor), a rule and not a charm.** 20 points or more in one round earn a grudge; you can hold 2, also between tables. When you choose
a charm, one replaces the charms on offer with others that are not on the screen (earlier ones may come back). They come from the run's seed and
are saved. Not available if too few are left. Once unlocked it can be switched on or off with the choice of the level (or, with no level to choose
yet, on the introduction of the first rival), for the whole run.

**Challenges.** Everybody starts with ten charms: Open Door, Heavy Hand, Umbrella, Lucky Seven, Second Look, The Switcheroo, Peephole, Rummage,
Early Bird and Fresh Hand. The others and Grudge are rewards. A challenge counts as soon as it is done, and its reward joins from the next run.
"By accident" is the share of runs in which a bot that does not try completes it with the ten starting charms (3000 runs, any charm).

| Reward | Challenge | Name | By accident |
| --- | --- | --- | --- |
| The Pot | Pass up a close, then close later in that round with fewer loose points than at any close you passed up | No Rush / Sin Prisa | 12% (it never waits on purpose, but does not close if that would put it out) |
| Grudge | Win a table after scoring 20 or more points in one of its rounds | I'll Remember That / Esta Me la Guardo | 36% |
| Light Figures | Close with six or more 10s, 11s and 12s among your seven cards | Good Company / En Buena Compañía | 3.3% |
| Clean Sweep | Two closes with no loose cards at one table | Spick and Span / Como los Chorros del Oro | 1.8% (hard on purpose) |
| Hands Off | Close twice at one table with a group of four | All Present / No Falta Nadie | 19% |
| Little Chinchón | Close with a sequence of five or more, however the game splits it | Five in a Row / Cinco Seguidas | 31% |
| Round Trip | Close with a 1 and a 12 that are both part of a group or sequence | End to End / De Punta a Punta | 9% |
| Órdago | Win a table after your total reached 40 or more | By a Whisker / Por los Pelos | 38% |
| Tip Jar | Close three times at one table with 3 or fewer loose points each time | Keep the Change / Calderilla | 28% |
| Sticky Fingers | Close with at least three cards from the discard pile in your groups and sequences | What's Yours Is Mine / Lo Tuyo Es Mío | 10% |
| Siesta | Close a round before your rival has had a second turn, and they score 40 or more in it (so not with a Chinchón, when nobody scores) | Caught Napping / Pillado en la Siesta | 16% |
| Head Start | Have -10 points or fewer after the first round of a table | Flying Start / Empezar con Buen Pie | 9% |

Hands Off and Siesta were made harder after a player had done five challenges in a first run: one group of four at a close (69%) and any close before
the rival's second turn (55%) were the easiest of all. In 1200 first runs of the bot, the average went from 3.1 challenges to 2.2, the runs with five
or more from 28% to 13%, and the runs with none from 15% to 26%. Also measured for Hands Off: at most 3 loose points beside the group 34%, none 17%. For Siesta: the rival scores
30 or more 36%, 35 or more 26%, 45 or more 7%; twice at one table 9%.

**On the screen.** The Pot stands beside its icon under your name, as "6", or as "6→9" while you could close, and the status line then says "Discard (+3 in the pot) or
close." The switch for Grudge explains itself the first time; after that the panel about your charms does. The results of a round say when it earned you a grudge, and a button
under the charms on offer spends one, at once and for good.

A challenge done pops up at the top of the screen, once the points of the round have been counted, and the results say so too. The introduction of the first rival suggests up to
two unfinished challenges, any two, and the end of a run says what the next one adds. All twelve are in the Scores sheet, above the achievements, with their rewards.

The offers stay random. Clearing the record or the achievements locks no charm again; only resetting the challenges does, which the player ticks by itself and which says so. A run in
progress then keeps its charms, and what it has done and counted so far no longer counts.

A run from before there were challenges keeps its charms and the 20 it draws from, and has no Grudge; what is done in it counts. Whoever played before starts with the ten charms too, keeps record, levels, gallery and achievements (also Collector, which now takes all 21), and is told once, before their first new run.

## Stages

The first version was built in seven.

* **A.** Rules per seat and the charms, with tests and no screens.
* **B.** The run, its record and achievements, and `runbench.js`, without screens.
* **C.** The title screen, with the Classic game complete. This mode did not show in it yet.
* **D.** The screens for this mode (`ui_run.js`).
* **E.** Open to everybody, with 20 charms instead of 8 and the lines of the rivals.
* **F.** 16 rivals with faces, other ones in every run; La Abuela learns from them and is proud when you win; the rivals remember you, and a gallery.
* **G.** Six pairs of charms, and five levels of a stricter Abuela.
* **H.** Two rivals who are animals and do something new at the table: Gilbert guards his discards, and El Mapache steals.
