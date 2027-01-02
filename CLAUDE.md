# Chinchón: notes for Claude Code

Browser Chinchón (Spanish card game), 1 human vs 1-3 CPUs, or online with friends (`server/`). Plain HTML/CSS/JS, no build step, no dependencies.
The owner is an experienced Python/R programmer who is new to web languages and wants this codebase to be
clean, readable and well commented so they can learn from it. Keep comments explanatory, and explain
JS/CSS idioms briefly where they are not obvious to a Python/R programmer.

See `docs/ARCHITECTURE.md` for the file map and how the pieces connect, and `docs/RULES.md` for the rules as implemented. Do not duplicate them here.
`README.md` is for visitors: keep it short, and put details in `docs/`.
The licence is PolyForm Noncommercial, without the name, icon and characters (`NOTICE.md`): call the project "source available", never "open source". Add no code from elsewhere whose licence does not allow commercial use.

## Hard constraints

* **Classic `<script>` tags in one shared global scope, no ES modules**, so the game works from `file://`.
  Script order in `index.html` is `rules.js, i18n.js, hand_values.js, ai.js, game.js, run.js, challenges.js, native.js, net.js, tests.js, sound.js, tutorial.js, ui.js, record.js, effects.js, ui_score.js, ui_online.js, ui_feedback.js, ui_home.js, portraits.js, ui_run.js, achievements.js, run_record.js, ui_move.js, native_copy.js, start.js`; a file may only use what earlier
  files define at load time. `build_single.py` depends on the exact `<link>`/`<script src>` tag shapes in `index.html`.
* **No libraries, no build step, no external requests** (the game itself; `app/` and `server/` are the exceptions, below).
  The one request the game makes is the online mode's WebSocket to the server (`serverUrl()` in `net.js`), which also
  carries feedback reports (`sendFeedback`); the server passes those on to GitHub (`server/feedback.js`).
* **Text and languages (English + Spanish):** no player-visible string in JS or `state`. Look text up with
  `t("key", vars)` / `plural()` from `i18n.js`; static HTML uses `data-i18n`. `state` stores messages as
  `msg(key, data)` (never finished sentences, never player names) so `setLanguage()` + `render()` redraws everything.
  `setStatus()` takes messages, not strings. Every new key goes into BOTH `en` and `es`. Tools and tests must not match on text: read `state`
  (e.g. `state.roundResult`). Console messages in `tests.js` and `tools/` stay English.
* **Logic vs display:** `rules.js`, `ai.js`, `game.js`, `run.js`, `challenges.js`, `net.js` never touch the DOM except through `render()` and `setStatus()`
  (defined in `ui.js`; stubbed in `tools/harness.js`). Keep it that way, because the Node tools and the server rely on it.
* **Moves go through `ACTIONS`** (`game.js`): `ui.js` calls `act(name, ...)` (`net.js`), never the move functions. Each
  action lists its argument types and checks that the move is allowed: the server passes moves from the network straight
  in. Cards in moves are named by `cardKey`, not by position. Screen-only modes (closing mode) are not actions.
* **Undo is not an action:** the server runs `ACTIONS` straight from the network. Your moves on this device go through
  `playHere` (`game.js`, called by `act()`), which remembers them in `undoHistory`, outside `state`. Going back restores only
  `TURN_FIELDS`: a new field of `state` that changes during a turn must be added there, and nothing else may be (Hints,
  `helped`, `levelsUsed` and settings must not turn back). After replacing `state` like this, call `settleTable()` before rendering.
* **Skip to the end** (`skipToEnd` in `ui.js`, `playAhead` in `game.js`) is not an action either: only games on this device, once you are
  out. It plays the CPUs' ordinary moves without their timers, and its next step is in `state.timer`, so that clearing that stops it.
* **Seats:** never assume seat 0 is the only human; use `isHuman(p)` (`state.seats`: human / cpu / away). On a screen,
  seat 0 is always the viewer (the server renumbers seats per player). A message about a player carries `who`, and if its
  wording differs for "you" it has `.you` / `.cpu` keys, chosen when shown (`messageKey` in `i18n.js`).
* **Online views:** a new field of `state` that is per seat, or that holds a seat number (also inside message vars), must
  be renumbered in `viewFor` in `server/view.js`, and anything secret must be hidden there; `server/test.js` audits every
  view for leaked cards. Nicknames (`state.names`) are user text: escape them before they go into innerHTML.
* **Rules of a game:** the score limit, closing limit, close bonus and `chinchonEndsGame` are data (`DEFAULT_RULES` in
  `rules.js`, this game's in `state.rules`). Read them only through `rulesFor(p)` (`game.js`), with the player the rule is
  about; `rules.js` never reads `state`, so its functions take `rules` as an argument, without a default. Recognise a -10
  close by `perfect` / `closedPerfectly()`, never by its score. A rule that changes melds or card points must go into
  `rulesKey` (`rules.js`), which is part of the keys of `evalCache` and `plannerCache`.
* **Rules per seat:** in a run (`run.js`, design in `ROGUELIKE.md`) `state.seatRules` holds one set of rules per seat; it is null in
  every other game, and whatever sets `state.rules` for a new table must set it too. A leftover card costs what its
  holder's rules say; what fits on a meld follows the rules of the player who made it. Charms and rivals are data
  (`CHARMS`, `RIVALS`): changes to rules, never `if`s on a charm's name. Do not tune their numbers without asking.
* **Rivals of a run:** how well a rival plays belongs to the table (`TABLES` in `run.js`), what is special about them to the person (`RIVALS`).
  Each table draws from its group (`RIVAL_GROUPS`, by measured difficulty); tough rivals play by `STRONGER` at tables 4 and 5. La Abuela learns that version from them (`run.mastered`), other rivals the usual one from `RIVALS`.
  `drawRivals` picks five, who of them is `strong` and what La Abuela has learned from two of them, into `state.run`. A new rival needs an entry in `RIVALS` with a rule nobody else
  changes, a place in `RIVAL_GROUPS` (now 6, 4 and 7: a bigger group means that each of its members turns up less often), an entry in `STRONGER` if tough, a portrait in `portraits.js` (text, one letter per pixel; no picture files; an animal has a `bust` of its own), and their name and five lines (`.intro`, `.again`, `.sulk`, `.loses`, `.wins`)
  in both languages (a rule text that says "he" needs a `.learned` one too, for whoever learns the rule); check them with `node tools/runbench.js 480 --rivals --jobs 8`.
* **The points of a round** are worked out only in `scoreSteps` (`rules.js`), as an ordered list of steps; the last total is what is scored. A new rule that
  changes points is a step there, in the order that `ROGUELIKE.md` gives, never a sum in the UI. In a run the steps are kept in `state.roundDetail[p].steps`,
  `stepSource` (`run.js`) says which charm, pair or rival each comes from, and `ui_score.js` shows them one by one. While `countingPoints()`,
  nothing on the page may give away how the round ended.
* **Fast** (the Speed setting) is only for runs: read a CPU's pauses through `cpuPause()` (`game.js`), not from `CPU_PAUSE`. Only `playHere` adds `CPU_PAUSE.undo`, and it never does in a run.
* **Pairs and levels of a run** are data too: `PAIRS` (a rule that replaces what one of two charms says) and `LEVELS` (each adds one restriction; read them
  through `strictness(level)`) in `run.js`. What La Abuela has confiscated no longer counts: ask `charmsInPlay(run)`, not `run.charms`, which charms do.
  The record keeps which levels are open (`runRecord.unlocked`), also after a reset.
* **A run** is `state.run` (null in every other game, and whatever sets up another table must set it to null). It is saved in its own
  place (`RUN_STORAGE_KEY` in `ui.js`), and its record and achievements have their own too (`run_record.js`), counted once per run id.
* **Before the results open** (`revealing()` in `effects.js`) `state.showResults` is true already: anything new on the page that tells how the round
  ended, in any mode, must wait for `outcomeHidden()` (that and `countingPoints()`), and totals and OUT come from `totalOnShow` and `isOutOnShow`. Browser tests that need the panel right after a close wait for `#results`, or use reduced motion.
* **A new panel** needs an entry in `PANELS` or `TABLE_PANELS` (`ui.js`), or Escape and Android's back button do not know it. Test that button with the browser's own Back (`phone.js`): `history.back()` does not skip entries, and `page.evaluate` counts as a tap.
* **The three records** (`record.js`, `achievements.js`, `run_record.js`) read, save and remember what they counted through the
  functions at the top of `record.js`. Two tabs share them: call the `refresh...()` of a record before adding to it.
  `newRun`, `startTable`, `chooseCharm`, `switchGrudge` and `spendGrudge` are not actions: the server must never run them.
  Its screens are in `ui_run.js`.
* **Charms that are moves** (`CHARM_MOVES` in `run.js`) are actions that a rule of the player allows (`peeks: 2`), 0 in `DEFAULT_RULES`, so that
  Classic and the server refuse them. `playCharm` counts them in `state.charmsUsed`. They need simple play for the bot in `runbench.js` (`beforeDraw`).
* **What a run may offer** is `state.run.pool`, fixed when it begins: ask `charmsLeft(run)`, not `charmIds()`. Ten charms are there from the start (`STARTING_CHARMS`),
  the others and Grudge are rewards of `CHALLENGES` (`challenges.js`: data, one entry per reward; the facts they need go into `state.run.feats`). A new charm needs a challenge.
  What you have unlocked is in `challengesDone` (`run_record.js`), a store that only resetting the challenges empties, and whose version must never be bumped (that would lock everybody's charms): `recordRun` copies `feats.done` there at once, and only `startRun` reads it, for the next run.
  A reset raises `challengesDone.resets`; runs (`feats.resets`) and other tabs that know of fewer forget what they remember. Whatever else remembers finished challenges must compare it too, or they come back.
  `state.run.grudges` is null in a run without Grudge, and then nothing about it may show. Spending one is saved at once (`#grudge-spend` in `ui_run.js`).
  A score of a close on the page must include the pot: take it from `closeOptions`.
* **Move your progress** (`ui_move.js`) copies what is kept on the device as a code and takes one in. A new store, or a new field of one, needs its entry or its check in `MOVED` there
  (`tests/browser/move.js` fails for a store that is not listed). A code is text from anybody: store nothing that has not been checked. Never put the seat in an online room in it.
  A new field of `state` needs its check in `isSoundSave` (`game.js`), or every code with a game in it is refused (`stress.js` fails).
  To other tabs, progress that was brought in looks like a reset of the challenges (`asLatest`), and they load again (`MOVED_IN_KEY`); until they have, `keep` and `forget` store nothing.
* **`?unlocks=none|all`** (`TRYING` in `ui.js`) starts with nothing or everything unlocked, on this computer only. It must never touch the real records: store things with `keep`, `kept` and `forget`,
  which then use `sessionStorage`, never with `localStorage` directly.
* **Discarding without closing** goes through `playOn` (`game.js`), for people, CPUs and the tools: it fills The Pot (`state.pots`) and notes a close passed up.
* **State flow:** change `state`, then call `render()`. `render()` only reads `state`.
* **Title screen** (`ui_home.js`): the page shows it, the run screen (`runScreenOpen()`) or the table (`home.open`, not part of `state`), and `render()` draws only that one.
  While it is open `state` holds settings and no game: nothing may be dealt, timed or saved. Save before calling `openHome()`. Going there
  from an online game keeps the seat without a connection (`online.resting`); nothing may reconnect until the player goes back.
* Files must not contain the text `</script` (the single-file bundler refuses it).
* **The top of the installed app on iPhones** is blurred by iOS unless `#status-strip` (`style.css`) is at the top edge, fixed, full width, at least 11px high and of one solid colour, and the status bar style in `index.html` stays `default`
  (not `black-translucent`). It must be there on every screen, also the title screen, where `body.off-table` hides most things. No browser test can show the blur itself: see `docs/APPS.md`, and look at it in the iOS simulator, installed on the home screen, after changing either.
* **Installable app:** a new file the page loads must also go into `APP_FILES` in `sw.js` (`tests/browser/pwa.js` checks).
  A new or renamed field of `state` needs `SAVE_VERSION` in `game.js` bumped, or old saved games load wrongly.
  `upgradeSave` there can bring an older save up to date, so that players keep their game (it does for `state.rules`).
* **Old apps on a new server:** an installed app keeps its old files, while the server is always the newest. Whatever goes over the network is listed in
  `server/protocol.json`, and `server/test.js` fails when it changes: `server/protocol.js` says at the top what to decide then (`--accept`, or also raise `PROTOCOL` in `net.js`).
  It cannot see a change of meaning, nor a rule that `rules.js` works out differently: think of those yourself.
* **Other people's names** (`server/names.js` has the filter): show them through `personName()` or `playerName()`, which know who is hidden. A report says only what the
  server knows. Pages may know the `id` of a person, never their token or address.
* **The phone's own functions** (store apps): through `hasPlugin()` and `callPlugin()` in `native.js`, always with something else to do in a browser. Links to share use `LINK_SITE` (`net.js`); a link that comes in is text from anybody (`roomInLink` in `ui_online.js`).
* **The safe copy** (`native_copy.js`, store apps only): `keep` and `forget` start it, so a store that is written in another way is not copied. Nothing is written
  before the copy was looked at (`COPY_CHECKED_KEY`), never over one that could not be read, and with progress on both sides the player chooses. A Reset must leave that key alone, or an old copy undoes it.
* **Online server (`server/`):** Node, with one pinned dependency (`ws`); it loads the game files through
  `loadEngine` in `tools/harness.js`, one sandbox per room. The game files never load anything from it.
  In `server/room.js` use `this.later()`, never `setTimeout`: an error in a bare timer stops the server and every room.
* **Store apps (`app/`):** dependencies (Capacitor); the game files never load anything from it.
  Code for the native shell only runs behind `NATIVE_APP` in `start.js` and talks to plugins through the bridge functions on
  `window.Capacitor` (no Capacitor JS library in the game). `tests/browser/native.js` fakes the shell. After changing
  game files run `cd app && npm run sync` before a native build. Versions are set in `app/package.json`. Do not edit `app/www/` (refilled from `sw.js`'s list).

## Decisions the owner made (do not undo without asking)

* No move log and no "discarded by X" label on the discard pile: "the player should keep track themselves".
* The player chooses which card to close with. Closing with no unmatched cards scores -10 (and is not a Chinchón).
* Close rule: at least one meld and at most 7 unmatched points, any number of cards. No jokers.
* Re-entry after elimination uses the highest current total among players still in.
* The final standings go by who was knocked out last, and by total only among players knocked out in the same round (`finalStandings`).
* CPU turns are deliberately slow by default so the player can follow discards (`CPU_PAUSE` in `game.js`).
* Sort button defaults to sorting by number; the user can switch to suit.
* CPU draws show as a toast that replaces the previous one and fades before the next turn; it must never become a
  list of moves (see "no move log" above).
* Laying off (setting, default automatic): onto ANY other player's melds, not only the closer's; cards laid off
  earlier can be built on, in turn order from the closer; never after a -10 close. In manual mode the step always shows
  while you have leftover cards, even if none fit (the game must not reveal that).
* Undo fixes mistakes; it never gives the player information. One step only: your discard until the next player draws, taking the
  top discard until you discard; never a deck draw, a close or a lay-off. Accepted: undoing a take although Close lights up meanwhile.
  Practice mode is the exception, by the player's choice: it goes back turn by turn within the round, and the rest of the game
  then does not count (`state.uncounted`). It asks only the first time ever, not once per game. Never online or in the tutorial.
* Runs ("Abuela Takes No Prisoners"): no Undo at all, no Practice mode, no Suggest a move, never online, and going over the limit
  always loses, even if the rival goes over too. They do not count for the Classic record or achievements. The mode is
  public: New game asks which of the two. 21 charms, at least 6 of them moves of the player.
* At least 15 rivals, other ones in every run, from gentle to tough, the tough ones with stronger rules at tables 4 and 5; La Abuela always last, with the special rules of two rivals you beat in that run (the stronger version, if they played by it). Skill and mistakes
  belong to the table. The choice of a charm shows the next rival and their rule. La Abuela shows that she is proud only once the run is won.
* The next version (the Pot, Grudge, challenges that unlock charms) is designed in `ROGUELIKE.md`, "The next version", and built in stages. Do not change its numbers without asking.
* Everybody starts with ten charms, and each of the other eleven and Grudge is the reward for a challenge that has to do with it. There is no way to unlock everything at once.
* One Reset per mode, at the end of the Scores sheet: the player ticks what to clear (`RESETS` in `record.js`), with nothing ticked at first. Only Challenges takes charms and Grudge back, and says so. Levels always stay open.
* The Pot stays at 3 points a turn, up to 12, although waiting is seldom right for the bot (13% of the positions; the first aim was 35 to 65%): it goes with
  other charms, using it is the player's choice, and the risk should stay small.
* An achievement pops up at the top of the screen for 4 seconds, in every mode; the line in the results stays.
* Five levels, one more restriction each, opened by winning the one before; six pairs of charms. (What was measured and left out: "Balance" in `ROGUELIKE.md`.)
* The tip about the Speed setting comes once, after four tables, on the introduction of a rival; Normal stays the default.
* After your own discard a CPU waits 2 seconds (`CPU_PAUSE.undo` on top of `draw`), local games only.
* The Undo counter in Your record and the "Indecisive" achievement (50 undos) count every undo, also in games that do not count.
* The game opens on the title screen, also with an unfinished game (Continue is one tap). Only an online room or a room link goes past it.
* No `alert`/`confirm`/`prompt` (they do not work when the game runs inside a published Claude artifact); use in-page
  bars like `#deck-confirm`.

* Store apps are upright-only on phones; tablets turn. Sideways phones are supported in the browser only.
* On a phone held upright the felt runs to both edges, with wood only above and below, so that your cards can be bigger. No text under 12px
  (one exception: three charms on a small phone on its side).
* The status line stays short: one line in normal play. The table has no pile names and no stitching.
* Card faces, card back and app icon stay as they are.
* Settings with few choices are `<select class="segmented">`: buttons are drawn beside it (`makeSegments` in `ui.js`), but
  the select holds the value. After setting one from code, `syncSegments()` must run (`render()` does it).

## CPU tuning: what was already tried

`ai.js` has `greedy` ("simple"), `smart` (expected cost after the next draw), `finish` (`smart` plus end-of-deck
rules for the reshuffle limit, which only change moves when the deck runs out; results above `FINISH`) and `planner`.
Hard is `planner`; medium is `planner` with mistakes; easy is `greedy` with mistakes. `planner` looks one draw ahead like `smart`, but judges hands by their
value for the whole round (my points minus the others'), worked out by dynamic programming in `tools/train/` and
shipped as a small fitted network in `hand_values.js` (GENERATED: remake it with `tools/train/README.md`, for instance after a
change to the closing or scoring rules, and do not edit it by hand). It is the first idea to win clearly more games.

**Judge ideas by games won (`gamebench.js`), not by points per round (`bench.js`):** closing sooner costs the others points
and can win games while a player's own average hardly moves. Several earlier ideas were judged by points alone.

Before `planner`, many ideas were benchmarked and none beat plain `smart`: tuning settings
(close bonus, perfect bonus, denial of known cards, take margins, waiting to close), combinations of them, round-length
awareness, game-risk awareness, deeper search, Monte Carlo rollouts and a simple opponent model (from what each player took, passed on and threw;
commit `588aa48`), at 2, 3 and 4 players. The results are in
`CPU_EXPERIMENTS.md`, and the experiment code was removed from `ai.js` (it is in git history up to `e8550f9`). Do not
re-run those without a new idea. What was tried and left out of `planner` (waiting to close, remembering reshuffled cards) is there too, and so are
hand values worked out for La Abuela's own rules (no gain; waiting for a clean close is clearly worse).

Benchmark with `tools/bench.js`; the harness rotates seats and the starting player because an earlier version without
that rotation gave a false advantage to whoever started. It also deals each hand twice with the two sides in swapped
seats (seeded shuffle via `setRandom`; the browser keeps `Math.random`), which cuts the standard error by about a third.
`smart smart` always prints exactly 0; for a noise control use `node tools/bench.js 3200 smart smart --control`
(independent deals, no pairing; se about 0.21). Shuffles and CPU mistake rolls come from seeded streams in benchmarks,
so runs are repeatable: a refactor that must not change CPU play should leave bench output byte-for-byte identical.
`bench.js` and `gamebench.js` take `--jobs N` and `--reshuffles N`; `bench.js` also takes `--players N` (2-4);
`gamebench.js` also takes `--rounds N` and `--reentries N` (the game settings). Both take `--layoff auto` (the browser's
default; the tools' is none). Benchmark on both decks (`48` after the
two strategies) when a change could depend on deck size. Game-level ideas need `tools/gamebench.js` (whole games, one
A against a field of B's), since `bench.js` plays single rounds with all totals at 0.

## How to check your work

```bash
node tools/stress.js 20                      # engine: random games on both decks, card audit (must print "stress test passed"); a failure prints the seed: repeat it with --seed N
node tools/properties.js                     # rules.js on random hands, against a slow way to the same answers (fast-check; needs npm install)
node tools/bench.js 1600 smart greedy        # CPU strength
node tools/gamebench.js 4000 hard medium 40 4 --jobs 8   # CPU strength over whole games (~5 min)
node tools/runbench.js 1500 --jobs 8         # how hard a run is (~5 min); --rivals: each rival at each table; --charms, --pairs: what each charm or pair is worth; --pool starting: a new player's ten charms; --level N; --last: strategies as La Abuela
npm run test:browser                         # all files of tests/browser/, several at a time (~1 min); `-- undo resume` runs only these. Needs: npm install && npx playwright install chromium, and cd server && npm install
cd server && npm test                        # online server: whole games, hidden-card audit, disconnects, limits
```

* Unit tests (`tests.js`) run on page load while developing (`file://`, localhost or `?test`; `DEVELOPING` in `start.js`)
  and print to the browser console.
* UI changes: run the browser tests and look at the page at about 390px width (no horizontal overflow, cards tappable).
* `tests/browser/layout.js` checks overlaps and off-screen buttons at 11 screen sizes, both languages, 1-3 CPUs, the tutorial and a run;
  run it alone after a layout change (`node tests/browser/layout.js <dir>` saves pictures of every case, which takes two minutes instead of seconds).
  Run it with `WIDE_FONT=1` too: the fonts of Android and of GitHub's computers are wider than a Mac's, so texts take more lines there.
* The page opens on the title screen: browser tests sit down with `openTable(page)` and reload with `reloadTable(page)` (`tests/browser/helpers.js`).
* Tests in `tests.js` that move a CPU by hand must clear `state.timer` first, or the leftover timer goes off in the real game seconds later.
* If you change the HTML ids that the browser tests use (`#close-btn`, `#results`, `#res-next`, `#lang`, ...), update them too.
* Check the page at about 390px in both languages (`node tests/browser/language.js <dir>` saves screenshots).

## Adversarial review

A new agent that has not seen the work looks for what breaks in it, and tries it out. There are two moments for it:

* **While building:** as soon as a high-risk part is built and its tests pass, before anything is built on top of it. This review covers that part only.
* **Before the final push or merge to `main`** (which deploys as soon as the tests pass): a complete review of everything that goes out, high risk or not, also the screens, texts,
  tests and docs, and how the parts work together. It takes place when the work is finished and all tests pass, also if parts of it were reviewed before.
  Its depth follows the change: for a small one with nothing high-risk in it, the agent only reads the diff and checks what looks suspicious. A large
  change, or any with a high-risk part, gets the full treatment, with cases tried out.

**High risk:** saves and `upgradeSave` / `upgradeRun`; the records, achievements and `challengesDone` (what is counted, unlocked or reset, two tabs,
`?unlocks=`); rules, scoring and the end of a round, table or game; `ACTIONS`, Undo and grudges; the server, `viewFor` and hidden cards; `sw.js` and updates of the installed app.
Other parts (screens, styles, texts, docs, tools) get the browser tests and a look at the page while building, and wait for the complete review.

**How:** one agent each time. Tell it what to review, what that is meant to do and to read this file, but not what you think of the result. It changes nothing in the
repo, and says for each finding whether it reproduced it. Check its findings yourself, fix the real ones, and give the fixes a test. A second round only if the first found
a real bug in a high-risk part. Tell the owner what the complete review found before asking to push: it does not replace their OK.

## Conventions

* Constants in UPPER_CASE near the top of a file; one-line comment on what each is.
* Each section of a file starts with a banner comment saying what the section is for.
* Mobile first matters: hand cards use `touch-action: none` and pointer events, with an 8px tap-versus-drag threshold.
* After a change, update the files in `docs/` (and `README.md`, if a visitor would notice) if the rules, features, files or commands changed.

## Deploying

The small site at chinchongame.app (`site/`, `tools/make_landing.js`, `render.yaml`) is a static site on Render, apart from the game and its server. The game must not
move there without a way to take everybody's progress along: browsers keep it per address. The app id `app.chinchongame` is permanent.

Push to `main` (after the complete review, see "Adversarial review"); nothing else to do. Once the tests have passed on GitHub, the `deploy` job in
`.github/workflows/test.yml` publishes the files that `tools/make_site.js` collects on GitHub Pages. The online server runs on Render
(`wss://chinchon.onrender.com`, `SERVER_URL` in `net.js`) and redeploys on every push to `main`, which ends online
games in progress (`docs/ONLINE.md`). `chinchon-single.html` is a
build product and is git-ignored.
