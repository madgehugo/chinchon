# The rules

[Back to the README](../README.md)

## Rules as implemented

* Seven cards each. On your turn, draw from the pile or take the top discard, then discard one card or close.
* **Groups:** 3 or 4 cards of the same number. **Runs:** 3 or more consecutive cards of one suit, in deck order
  (7-10-11 is a run in the 40-card deck; 7-8-9-10 in the 48-card deck). No wraparound. A card belongs to one meld only.
* **Closing:** you need at least one meld and at most 7 unmatched points. Closing with no unmatched cards scores **-10**.
  Nobody may close in the first lap of a round: every player still in must have played one turn first.
* **Points:** 1-9 count face value, the figures (10, 11, 12) count 10. Lower is better; everyone else adds their
  unmatched points to their total.
* **Chinchón:** all seven cards form one run in a single suit. It ends the whole game with a win for that player
  (`chinchonEndsGame` in `DEFAULT_RULES`, `rules.js`).
* **Elimination:** over 100 points you are out. An eliminated player may **re-enter** with the same total as the
  highest-scoring player still in. CPUs re-enter only if that total is 70 or less (with a round limit they always
  re-enter, since a player who stays out cannot win). The re-entry setting limits how many times each player may
  come back in one game; with none left, an eliminated player stays out.
* **Stalemate:** when the draw pile runs out it is refilled from the discard pile, up to the reshuffle limit
  (a setting; 2 by default). After that, the next player to draw from the empty pile ends the round with no closer,
  and everyone scores the unmatched points in their hand. Taking the top discard instead keeps the round going.
  The board warns about this under the draw pile and in the status line.
* **Round limit** (optional setting): after the last round the player still in with the lowest total wins.
  Elimination over 100 still applies until then, and nobody re-enters after the last round. If two or more
  players tie for the lowest total, everyone still in plays one more round, until the tie is broken.
* **Laying off** (setting "Lay off leftovers"): after a close, the other players take turns, clockwise from the
  closer, to add leftover cards to any other player's melds (the closer's or another player's): the 4th card of a
  group, or the next card at either end of a run. Cards laid off earlier, by anyone, can be built on (7 then 10 onto
  4-5-6). Laid-off cards do not count. Not after a Chinchón or a close with -10, nor after a stalemate. The CPUs lay
  off as well as they can (`bestLayoff` in `rules.js`); in **automatic** mode so do you; in **manual** mode the round
  waits while you tap your leftover cards and the melds in the results panel (tap a card you laid off to take it back,
  if nothing hangs on it), then Done. With Hints on, the melds your picked card fits are outlined in green.
  Each player's melds are their best split (fewest unmatched points); nobody re-arranges a hand to lay off more.
* No jokers.

The rules above are those of the normal game. The second mode is **Abuela Takes No Prisoners**: six short tables
in a row, each against one rival (La Abuela the last), with a charm that changes your rules after each win; lose a table and the run is over. The design, with every charm and rival, is in `ROGUELIKE.md`.
