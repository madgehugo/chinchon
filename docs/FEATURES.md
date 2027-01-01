# Everything the game does

[Back to the README](../README.md)

## Features

* **English and Spanish**, with a language choice in the Settings sheet. The first visit follows the browser's language (Spanish if it starts with `es`, else English); after that the choice is remembered in `localStorage`. All text lives in `i18n.js`.
* **The title screen** is where the game opens: Continue (when a game is unfinished), New game, Play with friends, Records and
  achievements (a tab for each mode), Settings and Help. New game asks which of the two modes; Classic has its settings in one line ("1 CPU · Medium · 40 cards") that Change
  unfolds; it says so if it would replace an unfinished game. Nothing is dealt or played behind this screen. **Title screen** in
  the table's top bar leads back to it and saves your game. In an online game it asks first: you keep your seat, a CPU plays it
  after 30 seconds, and "Back to room K7QF" returns to it. A reload in an online room goes straight back there.
* **Abuela Takes No Prisoners**, the other mode: an unfinished run has a Continue of its
  own, above or below Classic's (the latest first). Five of the 17 other rivals turn up in each run, the gentle ones first and the tough ones at tables 4 and 5, and La Abuela is always the last.
  Each has a pixel-art portrait with moods, and says a line when you meet and another in the results of the table. They remember how your last table
  with them ended: whoever won gloats, and whoever lost sulks. Between tables a screen shows the next rival and their special rule, the
  choice of a charm (with who is next), or how far you got. Beat La Abuela and she shows how proud she is.
  Some charms are pairs: own both and one of them gets stronger. Winning a run opens the first of five levels, each with one more restriction, and New game then asks for the level. At the table your charms are small icons under your name and the rival's rule is
  under theirs; a tap on either explains them. Everybody starts with ten charms; the other eleven, and the rule Grudge, are earned with twelve challenges, which are listed in the Scores sheet and suggested, two at a time, before the first table. Eight of the 21 charms are moves you make yourself, such as looking at the next card. Each has a button where Undo is in
  Classic (three or more show as emojis only), greyed out when it cannot be used; `R` is Second Look. A run has no Undo,
  Practice mode, Suggest a move or game settings, and a record, a gallery of the rivals you have beaten, and achievements of its own.
* A slim top bar holds the title, the current round and round icon buttons for Scores, Hints, Help, Sound (on/off) and Settings,
  after **Title screen**. On a phone that one is an icon too (a house), and Sound is only in Settings.
  Settings and Scores open as sheets (from the side on a desktop, from the bottom on a phone) that close with their
  X button, Escape or a tap on the background. At the table Settings has Play online, then three groups (on the title screen only App: the
  others are under New game there): Game (CPUs, level,
  deck, Practice mode, and New game, which also closes the sheet), Rules (folded: reshuffles per round, re-entries per player, rounds per
  game, lay off leftovers) and App (language, sort mode, sound, and Speed: Normal or Fast, only for "Abuela Takes No Prisoners", so it is hidden in other games; after four tables the introduction of a rival offers it once). On the title screen it also has Move your progress, which copies everything kept on the device as a code and takes one in from elsewhere. Settings with few choices show as a row of buttons; the
  `<select>` behind them still holds the value (`makeSegments` in `ui.js`).
  Most settings have an (i) button that opens a short explanation under it (the `set.info.*` texts;
  the online create form's copies of the dropdowns have them too). Under your hand are only the play
  buttons: Sort, Close and Undo (Next round and Round results once a round is over). Hints (off by default) shows the hand
  analysis under the buttons (a fold-out box with your melds and leftover cards as small cards; folded at first on phones, with
  the leftover points always in its title), a coloured bar under each meld (striped in both colours
  for a card that fits either meld, such as the fourth 3 in 3-3-3-3 with 4-5-6 of that 3's suit), and the best closing score on the Close button.
* **Suggest a move** (a button in the Hints panel): what the hard CPU would do in your place, and why, with the pile, card or
  Close button to use ringed in gold (`suggestMove` in `ai.js`). It uses only what you can see. Not in online games or the tutorial.
* **Undo** (the arrow under your hand, or `U`), in games against the CPUs. It is for mistakes and never gives you information, so
  it goes back one step only: your discard, until the next player draws, or taking the top discard, until you discard. A CPU waits
  2 seconds instead of 1.2 after your own discard, to leave time for it. The button is greyed out rather than hidden when there is nothing to
  undo, so the others never move.
* **Practice mode** (a setting, off by default): Undo also goes back turn by turn, to the start of the round, with the draw pile in the
  same order (a reshuffle after going back is a new one, and Easy and Medium CPUs may make other mistakes). Once it has gone back
  further than a normal game allows, the rest of that game no longer counts for Your record or the achievements; the first
  time ever, a bar asks before that happens, and the CPUs wait for the answer.
* 1 human vs 1, 2 or 3 CPUs (1 by default; changing "CPUs" starts a new game). With 3 CPUs on the 40-card deck, the Settings panel suggests the 48-card deck (one button switches), since four players empty the 40-card draw pile quickly, with a CPU difficulty setting (easy, medium, hard, or mixed; medium by default). The CPUs pause on each move so you can follow them (`CPU_PAUSE` in `game.js`).
* **Online play** (Play with friends on the title screen): 2-4 people, each on their own device, with CPUs in the empty
  seats. See [ONLINE.md](ONLINE.md).
* 40-card Spanish deck (1-7, 10-12) or 48-card deck (adds the 8s and 9s), which suits bigger groups.
* Adjustable rules: how often the draw pile may be reshuffled in a round (0, 1, 2, 3, 5 or no limit, default 2; the
  number by the arrows under the draw pile is how many are left), how many times each player may re-enter after elimination (0, 1, 2 or
  no limit, default 1), how many rounds a game lasts (no limit, 5, 10, 15 or 20) and laying off leftover cards
  (automatic, manual or off; default automatic). Changing any of them starts a new game.
* Cards show their number of suit symbols (the 4 of swords has four swords), drawn as inline SVG shapes defined once in `ui.js` (`ICON_SPRITE`) so they look the same on every device.
  Both piles show one or two card edges under the top card, depending on how many cards they hold (never which cards),
  and a round badge with their card count.
* Game feel: what a CPU draws shows as a short toast near the piles (one at a time, gone before the next turn); after
  each round every seat shows its score floating up ("+12", "−10") once the results panel is out of the way; with Hints
  on, the cards of a meld you just completed glow once. Sound effects (card snaps, a tick when your turn starts,
  jingles for a close, a Chinchón and a win) are made in code in `sound.js`, start after your first tap or click (browsers
  require that), and the speaker button in the top bar (on a phone, Sound in Settings) mutes them (remembered like the settings).
  The store apps also vibrate briefly at your turn, a close, a Chinchón, a win and an achievement (Vibration in Settings, on by default).
* The store apps keep a safe copy of your progress in the phone's own storage, and put it back if the system empties the game's. If
  there is progress in both, you are asked which one stays (`native_copy.js`).
* Short card animations (260 ms or less each): the deal, drawing from either pile, discarding, and a gentle lift when you hover or press one of your cards. They switch off when the system asks for reduced motion (`prefers-reduced-motion`).
* Drag cards to rearrange your hand (the others move aside to show where it will land), or drop one on the discard pile to discard it, or to close with it in closing mode; one button sorts by number or by suit. Your hand spreads over the width
  available, so on a phone the cards overlap only as much as they must.
* Turn cues: the seat whose turn it is has a gold ring on its label and a faint gold light on the felt behind it (a CPU's label also shows animated dots while it plays), the pile
  you may draw from pulses, and the card you just drew has a small gold dot until you discard.
* Keyboard play: `1`-`8` discard that card (or close with it in closing mode), `D` draws from the pile, `T` takes the
  top discard, `C` closes, `S` sorts, `U` undoes, `Enter` starts the next round, `H` opens the help, `Escape` closes the open panel or hides the results. Game keys do nothing while a panel is open. The help line is in
  the Settings panel (hidden on touch screens, where the longer messages say "tap" instead of "click").
* A short status line under the piles says what to do next, on one line in normal play ("Discard a card or close." when you can
  close). While you lay off by hand, a line above the buttons of the results says what to do next, or why a card was refused.
* The end of a game opens the results with a banner: the winner and the final standings (who was knocked out last ranks highest;
  knocked out in the same round, the lower total does: `finalStandings` in `game.js`), with the round in which each went out. A few suit symbols float up
  when you win or someone makes a Chinchón (not with reduced motion).
* Easter egg: a Chinchón (anyone's) fills the whole screen with fireworks and emojis for about six seconds, with a
  boom and crackle per burst (`launchFireworks` in `effects.js`, a particle system on a `<canvas>` that taps go through;
  not with reduced motion; a new deal stops it).
* **Tutorial:** one guided round against a CPU, with a fixed deal, for new players. A coach box in the middle of
  the table says what to do (take the discard for a group, throw away a high card, draw, close with few points), the
  card or pile to use glows, and other moves are refused. It is offered once on a first visit (on the title screen)
  and is always at the top of the Help panel. When it ends (or on Skip) you are back where you started it, at your own game or the title screen.
* A Help panel (the `?` button or the `H` key) explains the rules, every setting, Hints, the results screen and the
  keyboard keys, in fold-out sections (`<details>` elements in `index.html`; the text is the `help.*` keys in `i18n.js`).
* The settings are remembered between visits (`localStorage`, like the language; see `saveSettings` in `ui.js`).
* **Your record** (in the Scores sheet): games won, rounds, average and best round points by CPU level, and how often
  you closed (with -10, with a Chinchón), over every game against the CPUs on this device. A game in which the level
  was changed counts for the easiest one it was played at (`recordLevel` in `record.js`). Online games and the
  tutorial do not count, and a Chinchón of yours, which scores no points, is left out of the average and best. It is kept in `localStorage` apart from `state` (see `record.js`), and each
  round is counted once, even after a reload. Under the table it says how many times you have used Undo, in any game (also
  the ones that do not count).
* **Achievements** (under the record in the Scores sheet, `achievements.js`): 18 goals, such as a first win, a Chinchón,
  beating Hard CPUs with Hints off, using Undo 50 times, or beating three friends online. A pop-up at the top of the screen (`renderUnlockPop`) and the round results say when one is unlocked. Online games
  count, unless a CPU was playing your seat when the round ended (`state.roundResult.seats`); the last five need a friend
  at the table. The level ones need the whole game at that level (`state.levelsUsed`). They are kept in `localStorage` and never sent.
  The first time, the counters start from Your record.
* **Reset** (at the end of the Scores sheet, `record.js`): one button for the mode that the sheet shows. It opens a list in which you tick what to clear: the record, the achievements and,
  for Abuela Takes No Prisoners, the challenges, which locks the charms they added and Grudge again. Nothing is ticked at first, and the list says what each one means. Levels stay open.
* A game in progress is saved whenever you leave it (the title screen, another app, closing the tab), and Continue goes on
  where it was, even mid-way through a CPU's turn. An app that is still in memory simply stays at the table.
* Installable on a phone, with offline play (see [APPS.md](APPS.md)).
* **Skip to the end:** once you are out of a game against the CPUs (and not asked whether to re-enter), this button at the table and in the
  round results plays the rest of the game without pauses, and opens its results. It does not ask you to re-enter again.
* You pick which card to close with.
* Round results screen showing every hand split into melds and leftovers. It opens after about a second, in which the last card lands and the other hands turn over; a tap opens it at once.
* Android's back button closes the open panel, then goes to the title screen, and only from there leaves the game (in the browser as in the app).
* Elimination and re-entry. Works with mouse, touch and pen.
* Layouts for phones (held upright the felt runs to both edges of the screen, the table fills the height, and your cards and the piles grow with it), tablets (larger cards), desktops, and a phone held
  sideways in the browser (small CPU cards, the play buttons in a column on the right). `tests/browser/layout.js` checks them.
