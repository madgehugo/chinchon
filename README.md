# Chinchón

A browser game of **Chinchón**, the Spanish card game: you against one to three CPU players, or online with friends.
Plain HTML, CSS and JavaScript, with no build step, no framework and no libraries. (The online server in `server/`
is a small Node program with one library; the game itself needs nothing.)

**Play it:** `https://madgehugo.github.io/chinchon/` (GitHub Pages).
Or download the repo and open `index.html` in a browser. It works straight from disk.

## Install on your phone

From the GitHub Pages link the game installs as an app: its own icon on the home screen, full screen with no
browser bars, and it opens without a network once it has been opened online once.

* **iPhone / iPad (Safari):** open the link, tap Share, then **Add to Home Screen**.
* **Android (Chrome):** open the link, then tap **Install** when offered, or menu (⋮) → **Add to Home screen** / **Install app**.

Updates: while online the app always loads the newest files (see `sw.js`), so a push to `main` reaches installed
copies the next time they open. If the network does not answer within 4 seconds, the saved copy opens instead. Installing needs https, so it does not work from a file opened from disk.

## Phone app (App Store and Google Play)

The store apps are the same files inside [Capacitor](https://capacitorjs.com), a native shell that shows the game
full screen in the phone's own web view. Everything for it lives in `app/`, the one folder with dependencies; the game
itself still has none, and never loads anything from `app/`.

| In `app/` | What it is |
| --- | --- |
| `package.json` | Capacitor and its `App` plugin (Android's back button), pinned to exact versions, and the commands below. |
| `capacitor.config.json` | App id `io.github.madgehugo.chinchon` (permanent once published), name, launch colour, Android system bars. |
| `copy_web.js` | Copies the game into `www/` (git-ignored). The file list is `APP_FILES` in `sw.js`, so there is one list to keep. |
| `ios/`, `android/` | The native projects for Xcode and Android Studio, made by Capacitor. Committed: signing and version numbers live there. |

**Once:** install Xcode (Mac App Store; then `sudo xcode-select -s /Applications/Xcode.app` and open it once) and
Android Studio (it brings its own Java; open it once to install the SDK and an emulator). Then `cd app && npm install`.
(`app/android` uses Gradle 9.5.1 instead of the 8.14.3 Capacitor sets up, because the Java that comes with Android
Studio, version 25, is too new for 8.14. Gradle 9.6 and later do not work with the Android plugin in use, so stay on 9.5
until Capacitor moves to a newer one.)

**After changing the game:** `cd app && npm run sync` (copies the files into both native projects), then build:
`npm run ios` opens Xcode (choose a simulator or your phone, press Run); `npm run android` opens Android Studio (Run).
After changing `icon.svg`, `node tools/make_icons.js` also redraws the native icons and launch screens.
Inside the app `start.js` sees `window.Capacitor` (`NATIVE_APP`): it skips the service worker, saves on the native `pause` event (Android's web view does not always report going to the background) and handles the back button.

**Upright on phones:** the apps lock phones to portrait and let tablets turn. iOS does it in `Info.plist` (the iPhone list
of orientations has no landscape, the iPad list does), Android in `MainActivity.java` (portrait if the screen's
smallest width is under 600dp, because a lock in the manifest would hold tablets too).

**Store pictures:** `node tools/make_store.js` takes the screenshots for both stores: five moments with fixed cards,
in both languages, in the sizes the stores ask for, into `app/store/screenshots/` (git-ignored; made again at any time). Moments,
captions and sizes are lists at the top of that file. Google Play also asks for a 1024x500 banner:
`app/store/banner-en.png` and `banner-es.png`, drawn from `app/store/banner.html` by `node tools/make_social.js`.

**Versions:** each upload needs a higher build number. iOS: Xcode → the App target → General → Version and Build.
Android: `versionName` and `versionCode` in `app/android/app/build.gradle`.

**Publishing checklist**

* Privacy policy URL for both stores: `https://madgehugo.github.io/chinchon/privacy.html` (`privacy.html`).
* iOS ([Apple Developer Program](https://developer.apple.com/programs/), $99/year): in Xcode set your Team under
  Signing & Capabilities; Product → Archive → Distribute → App Store Connect. In App Store Connect create the app
  (same bundle id), add screenshots (`iphone-*` and `ipad-13` from `tools/make_store.js`), description, age rating and App Privacy (see "Store privacy answers" below); test with
  TestFlight, then submit for review.
* Android ([Google Play Console](https://play.google.com/console), $25 once): Build → Generate Signed App Bundle
  (.aab). **Back up the keystore and its passwords**: every update must be signed with it. In the Console: store
  listing (the `android-*` screenshots and the banner), Data safety (see "Store privacy answers" below), content rating, then a closed test (new personal
  accounts need 12 testers for 14 days) before production.

**Store privacy answers.** Since online play, the app sends two things to the game server: the **nickname** you
type and your **moves**. The server only uses them to run the game, keeps them in memory while the room exists
(at most 30 minutes after everyone has left, or until a restart), never saves them to disk, and shares them with
nobody. There are no accounts, adverts, analytics or tracking. The stores reword their forms now and then, so
match these answers to the current wording. They must agree with `privacy.html`; if the game ever sends something
new, update all three.

* **App Store Connect → App Privacy:**
  * "Do you or your third-party partners collect data from this app?" **Yes.**
  * **Identifiers → User ID.** Apple's examples include "screen name", which is what the nickname is.
  * **User Content → Gameplay Content.** Apple's examples include multiplayer gameplay.
  * For each of the two:
    * Purpose: **App Functionality** only.
    * Linked to the user's identity: **No**. There is no account, and nothing ties the name to a person.
    * Used for tracking: **No.**
* **Play Console → Data safety:**
  * "Does your app collect or share any of the required user data types?" **Yes.**
  * "Is all of the user data collected by your app encrypted in transit?" **Yes** (the connection is `wss://`).
  * Account creation: the app has **no accounts**.
  * Data types, each **collected, not shared**:
    * **Personal info → Name.** Google's definition includes "nickname".
    * **App activity → App interactions**, for the moves.
  * For each of the two:
    * Processed ephemerally: **No**. It is kept for the life of the room, which is longer than one request.
    * Collection: **optional**. You can play without going online.
    * Purpose: **App functionality** only.
  * The hosting company (Render) is a service provider working for you, so this does not count as "sharing" in
    Google's sense.
  * Deletion: the data is deleted by itself when the room is thrown away, and there is nothing stored to ask to
    delete. Say so if the form asks.
* **Feedback reports** (Report a bug or send an idea) add, only when a player chooses to send one: the
  **message** they type, an optional **email address** for an answer, and for bug reports a few **diagnostics**
  (browser and device as the user agent, screen size, web or store app, language, game settings and where the game
  is; no cards, no names). They are passed on to the developer as an issue in a private GitHub repository and kept
  there until deleted; the game server keeps no copy.
  * App Store: **User Content → Customer Support**, **Contact Info → Email Address** (optional) and **Diagnostics →
    Other Diagnostic Data**; purpose **App Functionality** (and Apple's "Developer's Advertising" etc. **no**);
    tracking **No**; the email address is **linked** to the user (it names them), the others are not.
  * Play Console: **Messages → Other in-app messages**, **Personal info → Email address** (optional) and **App info
    and performance → Diagnostics**; collected, not shared (GitHub and Render are service providers); optional;
    purpose **App functionality**; not processed ephemerally; deletion on request (by email or an issue).
* **Not declared:** the IP address that every internet connection carries. It is not used, stored or turned into a
  location by the game; only Render's ordinary connection logs see it (mentioned in `privacy.html`).

## Online play

Friends play on their own phones or computers. One player presses **Play with friends** on the title screen (it is also the first thing in
Settings, at the table), types a name and creates a room; the room gets a 4-letter code (no I, L, O, 0 or 1, which look alike) and a link to share.
The others open the link (or type the code), and the host presses Start. People take the first seats and CPUs the
rest. The host chooses the room's rules in the create form: the deck, CPU level, and the rules from
Settings (copies of those dropdowns, starting at the host's own Settings; `ROOM_RULES` in `ui_online.js`), plus a **time per
turn** (no limit (the default), 30 seconds, 1 minute or 2 minutes). The online sheet lists the room's rules for everyone.

* **Next round waits for everyone.** Each person presses Next round (`state.ready`, `humanNext` in `game.js`), and
  the button then says who the round is still waiting for. Once someone has pressed it, the others get 90 seconds
  (`NEXT_ROUND_WAIT_MS` in `server/room.js`) before the round starts anyway. On one device you are the only person,
  so it starts at once.
* **Time per turn.** When a person's time runs out (a turn, their lay-offs, or the re-entry question), a CPU plays
  for them, as for a dropped connection, and a bar under the table offers **I'm back**; any move of theirs also
  gives the seat back. The last 15 seconds show as a countdown. (`watchWaits` in `server/room.js`.)
* **Joining late.** Anyone may join while there is a free place, even during a game: they wait in the lobby and are
  dealt in when someone presses New game. The seats of players who left for good go to newcomers (or the CPUs) then.
* **The host's tools,** between games: the number of seats; and at any time: Remove a player (during a game a CPU
  plays their seat to the end) and Make host. If the host leaves, the next person takes over.
* **Changing the rules.** The host's **Change the rules** in the room panel opens the room's rules (deck, CPU level,
  reshuffles, re-entries, rounds, laying off, time per turn). Before the first game the change is made at once. After
  that it asks everyone: a bar under the table (and the room panel) shows what would change, with Agree and Keep the old
  rules. Once everyone in the room who is connected has agreed, a game in progress ends and a new one starts with the
  new rules (after a game, the next one uses them). Someone whose connection has just dropped still has to agree, until
  their time to come back is up. A no from anyone, or a new host, drops the request; one nobody
  answers lapses after a minute, and the host may ask once per 10 seconds. (`proposeRules`/`checkRules` in `server/room.js`.)
* **Reactions.** The smiley button by the play buttons sends one of a few emoji (`REACTIONS` in `i18n.js`), which pops
  up by the sender's seat and fades. Emoji only, so nothing needs translating or checking; one per 1.5 seconds each.
* **Pausing.** Pause the game (in the room panel) asks the table; a bar under the table lets the others agree or
  say no. Once everyone connected has agreed, the game stops: no moves (rearranging your hand still works), the
  CPUs wait, the turn limit keeps its time and the wait for Next round starts again afterwards. Anyone at the table
  may resume. A request nobody answers lapses after a minute, and each player may ask once per 10 seconds.
  The room lives on the server, so a pause survives players closing the game (a CPU takes over the seat of whoever is
  still gone when it goes on, not before), but a room nobody is connected to
  is still thrown away after 30 minutes, and a server restart ends it. (`pause`/`resume` in `server/room.js`.)
* **Your turn in the background.** While the game is in another tab or app, the tab's title says it is your turn,
  and a phone that allows it buzzes.
* **The room's tally:** games won by each person (and by the CPUs) in this room, in the lobby and on the game-over banner.

**How it works.** The game runs on a server, never on the players' devices: anything a page holds can be read by
whoever uses it, so the deck and the other hands must stay on the server. `server/room.js` loads the real
`rules.js`, `ai.js` and `game.js` into a sandbox for each room (as the benchmark tools do) and runs the game there with
real timers. Every change is sent to each player as a **view** (`server/view.js`): `state` with the other hands and the
draw pile replaced by face-down placeholders, and the seats renumbered so that the player is seat 0. Because `ui.js`
already draws seat 0 as "You" at the bottom, it draws an online game with no changes. Moves go the other way as
`ACTIONS` (`game.js`), the only door into the game, and each one is checked by type and by whether it is allowed.

* **Leaving and coming back.** If a connection drops, the seat waits 30 seconds (`AWAY_AFTER_MS`), then a CPU plays
  for that player (`state.seats[p] === "away"`) until they are back. Opening the game again rejoins the same seat with
  a secret token kept in `localStorage`. Leave room gives the seat to the CPU for good and brings back your own game.
  The server pings every connection every 15 seconds and closes one that stops answering (a phone that lost its signal
  without a goodbye), so that wait starts at once; a page coming back on screen checks its own connection with a
  `ping` message and reconnects straight away if it is dead (`checkConnection` in `net.js`).
  A seat is played in one tab at a time: opening the game in a second one moves the seat there, and the first says so.
* **A sleeping server.** Render's free plan stops the server when nobody plays, and the first connection then takes up
  to a minute. The page connects as soon as the online sheet opens, and says the server is waking up if it takes a while.
* **Restarts.** When the server is stopped (a push to `main` redeploys it), it tells every player first, and their
  pages go back to their own games with that message rather than retrying a room that is gone.
* **Your own game** on the device is saved when an online game starts and comes back when you leave.
* **Rooms live in memory.** A server restart ends the games in progress, and a room nobody has been connected to
  for 30 minutes is thrown away. A room takes at most about 2 MB (`ROOM_CACHE_LIMITS` in `server/room.js`), and there
  are at most 100 (`MAX_ROOMS` in `server/server.js`), to fit in the 512 MB of Render's free plan.
* **Errors.** A bug in one room's game ends that room, with a message to its players, and not the server: every timer of
  a room goes through `later()` in `server/room.js`.

**Running the server on your computer** (for testing; you need Node.js):

```bash
cd server && npm install && npm start      # http://localhost:8080
```

The server also serves the game's files, so you can open `http://localhost:8080`. To test with phones, put them on
the same Wi-Fi and open `http://<your computer's address>:8080` (on a Mac: System Settings → Wi-Fi → Details →
IP address). On those addresses the page uses the server it came from; anywhere else (GitHub Pages, a file, the
store apps) it uses `SERVER_URL` in `net.js`. A page on
those addresses, or opened from a file, can be pointed at another server with `?server=ws://address:8080` in its
address; the published game ignores that, since a link to a stranger's server could run their code on the page.

**Deploying the server.** It runs on [Render](https://render.com) at `https://chinchon.onrender.com` (a Web Service
connected to this repo: root directory empty, build `cd server && npm ci`, start `node server/server.js`, health check
`/health`, one instance). Every push to `main` redeploys it, which ends the online games in progress. Any other host
that runs Node and allows WebSockets would do too (Fly.io, Railway, a VPS...). The steps for a host:

1. Run `npm install` and `npm start` in `server/`. It listens on `PORT` (default 8080), and `/health` answers "ok"
   for hosts that check the server is up. The whole repo must be there, since the server loads the game files from it.
2. The host must give it an **https** address: GitHub Pages is https, and browsers block an https page from talking
   to an unencrypted `ws://` server, so the page connects with `wss://` (the encrypted form).
3. Set the environment variable `ALLOWED_ORIGINS=https://madgehugo.github.io` (the address the game is published at;
   several are separated by commas). Pages from other sites are refused.
4. Put the server's address in `SERVER_URL` at the top of `net.js` (now `"wss://chinchon.onrender.com"`),
   push to `main`, and run `cd app && npm run sync` for the store apps.
   The limits per address need to know who is calling: behind Cloudflare (as on Render) that is the
   `CF-Connecting-IP` header, which a visitor cannot make up. On a host without Cloudflare the server falls back to
   `X-Forwarded-For`, which they can, so check what that host offers (`clientAddress` in `server/server.js`).
5. The store listings change: the privacy answers become "data is collected" (see `privacy.html`): the nickname you
   type and your moves are sent to the server, used only to run the game, kept in memory only for the life of the
   room, and never shared or sold. Not linked to your identity, not used for tracking.
6. Feedback reports (optional; see "Feedback" below): create a **private** GitHub repository for them
   (e.g. `madgehugo/chinchon-feedback`) and a fine-grained personal access token (GitHub → Settings → Developer
   settings → Fine-grained tokens) for **only that repository**, with the one permission **Issues: Read and
   write**. On Render set `FEEDBACK_REPO=madgehugo/chinchon-feedback` and `FEEDBACK_GITHUB_TOKEN=<the token>`
   (Environment → add as a secret). Without them reports are only printed in Render's logs. Tokens expire: set a
   reminder to make a new one.

| In `server/` | What it is |
| --- | --- |
| `server.js` | The HTTP and WebSocket server: the message types (listed at the top), checking what pages send (nicknames, origins, message size, a rate limit per connection, and limits on room tries and on rooms per address), rooms by code, the heartbeat, telling players when it stops, and serving the game files. |
| `room.js` | One room: the lobby, the seats and their tokens, the host's tools, loading the engine and starting the game, players going away and coming back, joining late, the turn limit and the wait for Next round, reactions, pausing, the tally of wins, and sending each player their view. |
| `view.js` | `viewFor(state, seat)`: what one player may see, renumbered so that they are seat 0. |
| `feedback.js` | Feedback reports: `cleanReport` (what a report may hold), `issueFor` (the GitHub issue, with the player's text in code blocks) and `forward` (to GitHub, or the console when no token is set). |
| `test.js` | Server tests (`npm test`): whole games with scripted players, a check that no view ever holds a card that player may not see, disconnect and rejoin, the heartbeat, Next round, the turn limit, reactions, pausing, joining late, the host's tools, feedback reports, the limits, and stopping. |
| `package.json` | Its one dependency, [`ws`](https://github.com/websockets/ws) (the WebSocket server), pinned to an exact version. |

## Feedback

**Report a bug or send an idea** (in Settings, and at the bottom of Help) opens a sheet where a player picks what
it is about, types up to 1,000 characters and may leave an email address for an answer. A bug report also carries
a few details, listed in the sheet before sending: the browser and device (user agent), screen size, web /
installed / store app, language, the game's settings, and the round, turn and phase (in a run also the table and your charms; `feedbackDetails` in
`ui_feedback.js`); no cards and no names. The report travels over the online server's WebSocket (`sendFeedback` in
`net.js`, which opens a connection just for it when you are not playing online, and closes it after), so the game
still makes no other requests. The server checks it (`cleanReport` in `server/feedback.js`), allows 5 per address
per hour and 200 a day in all, and opens an issue in a private GitHub repository (`forward`), or prints it in the
log when `FEEDBACK_GITHUB_TOKEN` / `FEEDBACK_REPO` are not set (setup: step 6 of "Deploying the server"). With no
internet the sheet says it could not reach the server and keeps the text. Once a report is sent, the sheet closes
and a toast at the top says thank you. GitHub does not email you about issues made with your own token unless
"Include your own updates" is on in its notification settings.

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
  game, lay off leftovers) and App (language, sort mode, sound, and Speed: Normal or Fast, only for "Abuela Takes No Prisoners", so it is hidden in other games). Settings with few choices show as a row of buttons; the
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
  seats. See "Online play" below.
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
* Short card animations (260 ms or less each): the deal, drawing from either pile, discarding, and a gentle lift when you hover or press one of your cards. They switch off when the system asks for reduced motion (`prefers-reduced-motion`).
* Drag cards to rearrange your hand; one button sorts by number or by suit. Your hand spreads over the width
  available, so on a phone the cards overlap only as much as they must.
* Turn cues: the seat whose turn it is has a gold ring on its label and a faint gold light on the felt behind it (a CPU's label also shows animated dots while it plays), the pile
  you may draw from pulses, and the card you just drew has a small gold dot until you discard.
* Keyboard play: `1`-`8` discard that card (or close with it in closing mode), `D` draws from the pile, `T` takes the
  top discard, `C` closes, `S` sorts, `U` undoes, `Enter` starts the next round, `H` opens the help, `Escape` closes the open panel or hides the results. Game keys do nothing while a panel is open. The help line is in
  the Settings panel (hidden on touch screens, where the longer messages say "tap" instead of "click").
* A short status line under the piles says what to do next, on one line in normal play ("Discard a card or close." when you can
  close).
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
  round is counted once, even after a reload; Reset record clears it. Under the table it says how many times you have used Undo, in any game (also
  the ones that do not count).
* **Achievements** (under the record in the Scores sheet, `achievements.js`): 18 goals, such as a first win, a Chinchón,
  beating Hard CPUs with Hints off, using Undo 50 times, or beating three friends online. A pop-up at the top of the screen (`renderUnlockPop`) and the round results say when one is unlocked. Online games
  count, unless a CPU was playing your seat when the round ended (`state.roundResult.seats`); the last five need a friend
  at the table. The level ones need the whole game at that level (`state.levelsUsed`). They are kept in `localStorage`, never sent, and have their own reset.
  The first time, the counters start from Your record.
* A game in progress is saved whenever you leave it (the title screen, another app, closing the tab), and Continue goes on
  where it was, even mid-way through a CPU's turn. An app that is still in memory simply stays at the table.
* Installable on a phone, with offline play (see "Install on your phone" above).
* **Skip to the end:** once you are out of a game against the CPUs (and not asked whether to re-enter), this button at the table and in the
  round results plays the rest of the game without pauses, and opens its results. It does not ask you to re-enter again.
* You pick which card to close with.
* Round results screen showing every hand split into melds and leftovers.
* Elimination and re-entry. Works with mouse, touch and pen.
* Layouts for phones (the table fills the height, and the piles grow with it), tablets (larger cards), desktops, and a phone held
  sideways in the browser (small CPU cards, the play buttons in a column on the right). `tests/browser/layout.js` checks them.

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

## Files

| File | What it contains |
| --- | --- |
| `index.html` | The page skeleton: empty containers that the JavaScript fills in. |
| `favicon.svg` | The small icon in the browser tab (two cards on the green table). |
| `icon.svg`, `icons/` | The app icon for phones: `icon.svg` is the picture (full-bleed, cards inside the mask "safe zone"); `icons/*.png` are made from it by `tools/make_icons.js`. |
| `manifest.webmanifest` | What a phone needs to install the game as an app: name, icons, colours, full-screen mode. |
| `sw.js` | The service worker: keeps a copy of the files so the installed app opens offline (network first, cache as fallback). Not one of the page's `<script>` tags; `start.js` registers it. |
| `style.css` | How it looks, including the phone layout (`@media` block at the end). |
| `rules.js` | The rules: deck, shuffling, runs and groups, scoring, closing. No display code. |
| `i18n.js` | All the player-visible text in English and Spanish (`STRINGS`), `t(key, vars)`, `plural()`, `setLanguage()`, and the `msg()` helper for messages kept in `state`. |
| `hand_values.js` | The numbers the hard CPUs judge their hands by: the coefficients of a small fitted model. Generated by `tools/train/`; do not edit by hand. |
| `ai.js` | The CPU players: base strategies `greedy`, `smart`, `finish` and `planner`, the easy/medium/hard levels built from them, the tunable `SMART` settings, and the advice behind Suggest a move. |
| `CPU_EXPERIMENTS.md` | Ideas for a stronger CPU that were benchmarked, with their results: what worked and what did not. |
| `game.js` | The game state (`state`), turns, rounds, scoring, elimination and re-entry, saving and restoring, players leaving and coming back (online), `ACTIONS`, the list of moves a player can make, and Undo. |
| `run.js` | The mode "Abuela Takes No Prisoners": its rivals and charms, the rules they give each seat, the run from table to table (`state.run`), and the moves that some charms allow (`CHARM_MOVES`). |
| `challenges.js` | The challenges of that mode, which unlock charms: the list, and the facts about a round and a table that count towards them (`state.run.feats`). |
| `run_record.js` | The record, the achievements and the finished challenges of that mode, apart from the Classic ones. |
| `ROGUELIKE.md` | The design of that mode: the rules, the charms and how they combine, the balance. |
| `net.js` | Where your moves go (`act()`): into the game on this device, or to the online server; the connection, and putting the server's views into `state`. |
| `tests.js` | Unit tests for the rules and CPU logic; they run on page load while developing (from disk, localhost or with `?test`) and report in the console (F12). |
| `sound.js` | Sound effects made in code with the Web Audio API (no audio files); only the screen files call it. |
| `tutorial.js` | The tutorial: the fixed deal, the scripted CPU (`STRATEGIES.tutorial`), the coach's steps, which moves are allowed, and the first-visit offer. Screen only, like `ui.js`. |
| `ui.js` | Drawing the table (`render()`), clicks, touch and mouse dragging, the panels, toasts, saving settings and the game. |
| `record.js` | Your record (the results of your Classic games, by CPU level), and what the three records share: reading and saving a store, remembering what was counted already, the Reset buttons that ask first. |
| `effects.js` | Card animations, sounds at the right moments, score pop-ups and the Chinchón fireworks (`animateChanges`, called at the end of `render()`). |
| `ui_score.js` | The points of a round in a run, counted step by step in the results panel. It only shows the steps that `scoreSteps` (`rules.js`) worked out. |
| `ui_online.js` | The online screens: the online sheet (create or join a room, the room's rules, the people in it), the turn countdown, the pause bar, reactions, the tab title. |
| `achievements.js` | The achievements: the list of goals, counting and unlocking when a round or game ends, and showing them in the Scores sheet and the round results. |
| `ui_home.js` | The title screen: its menu, the step for a new Classic game, and the way from the table to it and back. |
| `portraits.js` | The faces of the rivals of a run, as pixel art written in text, and the painter that turns them into pictures. |
| `ui_run.js` | The screens of a run: the one between two tables, the charms and the rival's rule at the table, the buttons of the charms that are moves, the pot, the switch for Grudge and the button that spends one, and the run's record and gallery in the Scores sheet. |
| `ui_feedback.js` | The feedback sheet: a bug report or an idea, with the details a bug report carries shown before sending. |
| `start.js` | Startup, run once after every other file has loaded: the title screen, rejoining a room, the tutorial offer, the service worker and the store app's hooks. |
| `social.html`, `icons/social.png` | The picture shown when the game's link is shared (the `og:` tags in `index.html`); `tools/make_social.js` screenshots the HTML into the PNG. Not loaded by the game. |
| `tools/` | Node scripts: `harness.js` (runs the engine without a browser, plus what the benchmarks share), `bench.js` (CPU benchmark over single rounds), `gamebench.js` (CPU benchmark over whole games), `runbench.js` (how hard the mode of `run.js` is, and what each charm is worth), `waiting.js` (when it pays to wait with the charm The Pot), `runbot.js` (the bot that plays your seat in those two), `stress.js` (random-game bug hunt), `properties.js` (what must be true of every hand, tried on random ones), `make_icons.js` (draws the app icons, and the store apps' icons and launch screens), `make_social.js` (draws the link-preview picture and the Google Play banner), `make_store.js` (takes the store screenshots). `tools/train/` holds the programs that make `hand_values.js` (C and Python, with their own README). |
| `tests/browser/` | Playwright browser tests (the title screen, drag, touch, results panel, laying off and the striped Hints bar, Suggest a move, 1-3 CPU layouts, nothing overlapping at 11 screen sizes (`layout.js`), phone layout, animations, language switch, toasts, pop-ups, Chinchón fireworks and sound, saving and resuming, Undo and Practice mode, a run, its record and its screens, your record, the tutorial, installing and offline play, the store app's back button and pause save, two people playing online, the feedback sheet); `helpers.js` holds what they share. |
| `build_single.py` | Optional: bundles everything into one `chinchon-single.html` for emailing or hosting as one file (it plays the same, but cannot be installed as an app). |
| `privacy.html` | The privacy policy page the app stores ask for (English and Spanish). Not part of the game. |
| `app/` | The App Store and Google Play apps (see "Phone app" above). |
| `server/` | The online server (see "Online play" above). |
| `CLAUDE.md` | Notes for Claude Code (and a useful summary for any contributor). |

The scripts share one global scope, so the order of the `<script>` tags in `index.html` matters: each file may use what
the files above it define (`rules.js, i18n.js, hand_values.js, ai.js, game.js, run.js, challenges.js, net.js, tests.js, sound.js, tutorial.js, ui.js, record.js, effects.js, ui_score.js, ui_online.js, ui_feedback.js, ui_home.js, portraits.js, ui_run.js, achievements.js, run_record.js, start.js`). A file may also call, from inside its functions, what later files define, as long as
that only happens once `start.js` has run (`render()` in `ui.js` calls `animateChanges` from `effects.js`). They are plain scripts rather than ES modules so
the game also works from `file://`, where browsers block modules.

## How the pieces connect

* **`state.numPlayers`** (2-4) is how many seats are in use; every per-player array has that length, and `MAX_PLAYERS`
  in `rules.js` is the table size. `renderSeats()` in `ui.js` places the seats (1 CPU sits opposite you).
* **`state`** (in `game.js`) holds everything that changes. Game logic writes to it; `render()` in `ui.js` only reads it
  and rebuilds the page. Nearly every action is "check it is allowed, change `state`, call `render()`".
* **The rules of a game.** The score limit, the closing limit, the close bonus and "a Chinchón ends the game" are data,
  so that a game can have its own: `DEFAULT_RULES` in `rules.js` holds the usual ones, `state.rules` the ones of this game
  (always a copy of the defaults for now; there is no setting for them), and `rulesFor(p)` in `game.js` is the one place to ask which apply to player p. The
  functions in `rules.js` that need them take them as an argument, `getCloseInfo(hand, rules)`, and never read `state`.
* **Rules per seat.** In a run (`run.js`) each player has rules of their own, in `state.seatRules`, which is null in every other
  game; `rulesFor(p)` looks there first. A rule can change what a run is (`runsWrap`) or what a card costs (`figurePoints`),
  so everything that finds melds or counts points takes `rules` too. Whose: a leftover card costs what its holder's rules
  say, and what fits on a meld is up to the rules of the player who made it (`layoffTargets` passes them on to `bestLayoff`).
* **A run** is `state.run` (its fields are listed in `run.js`), so it is saved together with the table it is at. It has a place of its own
  in localStorage (`chinchon-run`; Classic keeps `chinchon-game`), so neither can overwrite the other: `saveGame()` picks the
  place, and `loadGame(key)` reads one. `newRun`, `startTable` and `chooseCharm` move it on; they are not `ACTIONS`, because
  the server runs those for anybody who asks. `endGame()` calls `finishTable()`. The three charms on offer follow from the
  run's `seed` and the table, so a reload cannot change them. They come from `state.run.pool`, the charms that were unlocked when the run began, and a grudge (`spendGrudge()`) replaces them.
  Whether a run is played with grudges is settled before its first table (`switchGrudge()`); the last choice is in `runRecord.grudge`. `render()` calls `recordRun()` (`run_record.js`), which counts a table or a run once
  per run id, even if an older save is played again, and saves the run whenever it counted something.
* **Charms that are moves** (`CHARM_MOVES` in `run.js`). Each is an action too, refused unless a rule of that player allows it (`peeks: 2`), so
  neither Classic nor the server ever runs one. `playCharm(p, name)` checks, makes the move and counts it in `state.charmsUsed`.
  A new one needs a rule in `DEFAULT_RULES`, an entry in `CHARMS`, `CHARM_MOVES` and `ACTIONS`, an icon in `ui_run.js` and its texts; its button makes itself.
* **The Pot** (`potStep`, `potMax`). What is in each player's pot is `state.pots`. `playOn(p, index)` in `game.js` is the one way to discard without closing, for
  people and CPUs alike, and fills it; `scoreSteps` counts it. `potIfPlayedOn(p)` says what would be in it, for `playOn` as well as for the screen.
* **Challenges** (`challenges.js`). The id of a challenge is that of its reward. `noteTaken`, `notePassedUp` and `noteRound` are called by the engine and
  only do something in a run. A challenge done is in `state.run.feats.done`; what it unlocks is a matter for the next run. `recordRun()` copies it to a store of its own at once
  (`challengesDone` in `run_record.js`, `chinchon-challenges` in localStorage), which neither Reset touches, and `startRun()` (`ui_run.js`) gives the next run its `pool` from there.
  To try the mode with nothing or everything unlocked, open the game on your own computer with `?unlocks=none` or `?unlocks=all`. It then keeps everything apart, in `sessionStorage`
  (`TRYING` in `ui.js`), so your own games and records stay as they are; closing the tab ends it. It does nothing on the public page or in the store apps.
* **The rivals of a run.** `TABLES` in `run.js` says how well whoever sits at a table plays, and `RIVALS` what is special about each person's rules. `RIVAL_GROUPS` sorts them by how hard they are to beat, and
  `STRONGER` has the version of their rule that the tough ones play by at tables 4 and 5. `drawRivals(seed)` picks who turns up, from the group of each table, who is `strong`,
  and which two rules La Abuela has learned from them (`mastered`: those she has in the stronger version). All of it is kept in `state.run`, so that a saved run never changes, and `rivalAt(run, table)` puts them together.
  `runRecord.rivals` (`run_record.js`) counts the tables won and lost against each and how the last one ended: the gallery and the rivals' memory (`meeting` in `ui_run.js`) come from it.
* **A rival who guards discards** (`guardedDiscards`, Gilbert the chihuahua). `playOn` notes his first discards of a round in `state.guarded`, and `guardOf(card, p)` in `game.js`
  says who keeps player `p` from taking a card (null: nobody). Everything that takes a card from the discard pile, or thinks about it, asks that or `mayTakeTop(p)`:
  your moves, the strategies in `ai.js`, the bot in `tools/runbot.js`.
* **A rival who steals** (`theftsPerTable`, El Mapache). When and which card follows from the run's seed (`theftPlan` in `run.js`), so a reload changes neither, and
  `state.run.theft` keeps what happened, so it happens once per table. `cpuTurn()` asks `theftDue(p)` before the rival draws; the pause to show it is `cpuPause("theft")`.
* **Pairs and levels.** `PAIRS` in `run.js` holds the rule that two charms change together, and `LEVELS` the restriction that each level adds; `strictness(level)` adds them up.
  `runRules` puts your charms, their pairs and the level into your rules. `runRecord` knows which levels are open (`unlocked`) and which was chosen last (`level`).
* **Portraits** (`portraits.js`). A rival is 24 rows of 24 letters, painted over a bust that everybody shares, with a face for each mood between the two. `portraitUrl(id, mood)` paints
  it on a small canvas once and keeps the picture.
* **The screens of a run** (`ui_run.js`). `state.run.phase` says where the run is (`rival`, `playing`, `charm`, `won`, `lost`), and `runScreenOpen()`
  works out from it whether the page shows the run screen (`#run`) or the table. The next table is already dealt behind the rival's screen, which is
  why nothing can be played before Sit down. When a table is over its results come first, and `runView.movedOn` (screen only, not
  saved) remembers that you went on from them; a run loaded after that point goes straight to the run screen.
* **Seats and moves.** `state.seats` says who plays each seat: `"human"`, `"cpu"`, or `"away"` (an online player whose
  connection dropped, played by the CPU). On one device it is you in seat 0 and CPUs. A player's moves are the
  `ACTIONS` in `game.js` (draw, discard, close, order, lay off, take back, done, re-enter, next, and the moves that charms allow); `ui.js` never calls the
  move functions itself but `act(name, ...)` in `net.js`, which runs the action for seat 0 or sends it to the server.
  Cards in moves are named by key (`"o12"`, see `cardKey`), not by position. Closing mode (`state.closing`) is only how
  your screen behaves, so it is not an action.
* A **turn** is: draw, then discard one card or close. `state.phase` tracks this (`draw`, `discard`, `roundOver`).
* **Text and languages.** Nothing in the game files is a finished sentence. A message is a key plus its data,
  `msg("sum.closed", { who: 2 })`; `state.status`, `state.summary` and `state.notice` hold lists of these, and
  `t()` turns them into words only when the page is drawn. That is why `setLanguage()` can call `render()` and have
  everything, including the status line written earlier, appear in the new language. Placeholders named `who`,
  `names`, `card`, `list`, ... hold data (a player number, a card) and are formatted by `FORMATTERS` in `i18n.js`.
  Messages whose verb changes with the subject come as `key.you` and `key.cpu`; the form is chosen when the message
  is shown, from its `who` (see `messageKey`), so "Your turn" to player 2 is "Ana is playing..." to everyone else.
  game.js only says who a message is about. Online nicknames are in `state.names` (shown by `playerName`; they are
  what people typed, so `ui.js` escapes them before they go into HTML). Counts use
  `key.one` / `key.other` (see `plural`). Static HTML text carries `data-i18n="key"` (or `data-i18n-title`,
  `data-i18n-aria` for attributes), and `applyStaticText()` in `ui.js` fills it in.
* **To add or change a text:** add the key to BOTH `en` and `es` in `STRINGS`. The unit test `runTestsI18n` fails if the two languages differ in keys
  or `{placeholders}`. **To add a language:** add an entry to `STRINGS` and an `<option>` to `#lang` in `index.html`.
* **Saving and resuming.** `snapshotGame()` in `game.js` turns `state` into a plain object (leaving out what only
  belongs to the screen: the timer, open panels, closing mode) and `restoreGame()` checks a saved one (version
  `SAVE_VERSION`, every field present, exactly one full deck) and puts it back; `resumeTurn()` restarts play, including a
  CPU's pending timer. They never touch the page or storage. `saveGame()` / `loadGame()` in `ui.js` keep the JSON in
  `localStorage` and save on `visibilitychange` / `pagehide`. **If you add or rename a field of `state`, bump
  `SAVE_VERSION`**, so an old save is ignored instead of loaded half-right, or teach `upgradeSave()` to fill the field in
  (it does so for `state.rules`, which version 5 did not have, `state.uncounted`, which came with version 7, `state.seatRules` and `state.redrawsUsed`, which came with version 8, `state.outRound`, which came with version 9, and `state.charmsUsed`, which replaced `redrawsUsed` in version 10; `upgradeRun` in `run.js` does the same for `state.run`). A new rule in `DEFAULT_RULES` needs neither: an older save gets its default. Cards are compared as objects
  (`state.lastDrawn`, `state.known`), so `restoreGame` re-links those to the card objects in the hands.
* **Skip to the end.** `playAhead(ms)` in `game.js` lets the CPUs play without their timers for a moment, with `render()` and
  `setStatus()` switched off (`playingAhead`); `skipToEnd()` in `ui.js` calls it again and again, drawing the table in between, so
  that the page never freezes. The next step waits in `state.timer`, so whatever cancels a CPU's move cancels this too. It is not
  one of the `ACTIONS`: the server never runs it.
* **Undo** (the last section of `game.js`). `act()` sends your moves on this device through `playHere()`, which remembers the position
  before each draw and discard in `undoHistory`, outside `state`, so it is never saved or sent. `undoStep(practice)` says what Undo
  would take back now, and whether the game would then stop counting; `goBack(step)` does it. It puts back only the
  `TURN_FIELDS` (piles, hands, whose turn...), so Hints, `helped`, `levelsUsed` and the settings stay as they are, and it does so through
  `restoreGame()`, which also cancels the CPU's timer. **A new field of `state` that changes during a turn must go into
  `TURN_FIELDS`**; `stress.js` compares the whole game after an undo and fails if one is missing. `undoMove()` in `ui.js` is the button: it
  asks first if need be, and calls `settleTable()` (`effects.js`) so that nothing slides or sounds. Undo is not one of the
  `ACTIONS`, because the server runs those for whoever asks. `state.uncounted` (this game no longer counts) is part of `state`, so it survives closing the game.
* **The title screen** (`ui_home.js`) belongs to the screen too: `home.open` says whether the page shows it or the table, and
  `render()` draws only that one (the class `off-table` on the body hides the rest; the run screen uses it too). While it is open there is no game in `state`, only
  your settings, ready for a new game: `openHome()` stops the CPU's timer and loads them, `saveGame()` does nothing, and Continue reads
  the saved game back. So whoever calls `openHome()` must have saved the game first, as `leaveTable()` does. The settings of a game
  (`#game-settings`) are in the page once, and move between the Settings sheet and the step for a new game.
  Leaving an online game this way (`restOnline()` in `net.js`) closes the connection but keeps the room, and `resumeOnline()` takes the seat back.
* **Installing and offline.** `index.html` links `manifest.webmanifest` and the iOS icon; `start.js` registers `sw.js` on
  https or localhost only, and not in the store app. Every file the page loads must also be in `APP_FILES` in `sw.js`
  (`tests/browser/pwa.js` checks); `app/copy_web.js` uses the same list.
* **The tutorial** belongs to the screen, like closing mode: its progress is the `tutorial` object in `tutorial.js`,
  never part of `state`, so it is not saved and the server never sees it. It saves your game if you have one on the table (`saveGame`), then plays
  a normal game whose first deck is given in a fixed order (`newGame(cpus, null, deck)`; `startRound` deals with
  `pop()`, so the deck lists the last card first) against a CPU whose strategy is `tutorial`. `act()` in `net.js` and
  `toggleClosing` ask `tutorialAllows()` before any move; `render()` moves the steps on (each step's `done()` reads
  `state`) and draws the coach. While it runs, `saveGame` and `saveSettings` keep your own game and settings as they
  were; New game, a rule change and going online end it first.
* **Laying off** happens in `closeRound` (`game.js`) before the round is scored: `state.layoff` holds the turn
  order and whose turn it is; `continueLayoffs()` plays the CPUs' lay-offs and stops at a human's in manual mode, and
  `humanLayoffDone()` carries on. Cards move only within `state.roundDetail` (the results screen), never in the
  hands; `finishClose()` then scores what each player still holds, with `countPoints()`. That calls `scoreSteps()` in `rules.js`, the only
  place where the points of a round are worked out; in a run its steps are kept (`state.roundDetail[p].steps`) for the results screen.
* CPU turns have two timed beats (draw, then discard) so you can follow them. Decisions come from a **strategy** object in
  `ai.js` with three functions: `chooseSource`, `chooseClose`, `chooseDiscard`. A new level is an entry in `STRATEGIES`
  plus an entry in `CPU_MODES` and a `level.<name>` text in `i18n.js`.

## CPU levels

| Level | How it plays |
| --- | --- |
| Easy | `greedy` (looks only at points right now), with a 25% chance per decision of a mistake (`EASY_MISTAKE_CHANCE`). |
| Medium | `planner`, the same strategy as Hard, with a 16% chance per decision of a mistake (`MEDIUM_MISTAKE_CHANCE`). |
| Hard | `planner` (judges each hand by how the whole round is likely to end, compared with the others), no mistakes. |
| Mixed | One CPU of each level: CPU 1 easy, CPU 2 medium, CPU 3 hard (with fewer CPUs, the first ones). |

A mistake is drawing from the other pile or discarding a random card; CPUs never miss a legal close, except that no
CPU closes with a score that would put its total over 100 (even when it could re-enter).
Benchmark (`node tools/bench.js 3200 <A> <B>`, 2 CPUs of each level, seats and starter rotated, duplicate dealing, standard error about 0.2):

| A vs B | A avg points | B avg points | A - B |
| --- | --- | --- | --- |
| hard vs easy | 13.78 | 23.03 | -9.25 |
| hard vs medium | 15.14 | 19.97 | -4.82 |
| medium vs easy | 16.80 | 21.25 | -4.45 |

* A **tap** on one of your cards discards it (or closes, in closing mode); a **drag** rearranges the hand. Both use pointer
  events, so mouse, touch and pen share one code path.

## Changing things

The rule numbers are near the top of `rules.js`: `DEFAULT_RULES` (score limit, closing limit, close bonus, whether a
Chinchón ends the game) and a few constants that are the same in every game. The help, the tutorial and a few other texts in `i18n.js`
write some of these numbers out, so change them there too. CPU tuning lives in the `SMART`, `FINISH` and `PLANNER` objects in `ai.js`.
After changing the closing or scoring rules, remake `hand_values.js` too (`tools/train/README.md`): the hard CPUs' numbers assume them.
`planner` uses the rules of `finish` at the end of the deck: `finish` is `smart` plus three rules for when the deck runs out under the reshuffle limit
(take-or-stop when drawing would end the round, draw odds from the known discards when the pile is about to be refilled,
and discarding for points once no draw is left). Results above `FINISH`: slightly better with few reshuffles, never worse.
Hard is `planner`, and Medium is `planner` with mistakes. It looks one draw ahead like `smart`, but compares hands by their value for the whole round (my points minus
the others'), worked out beforehand for every possible hand. Against `finish`, the hard level before it, it wins about 55% of
two-player games (58% with 48 cards) and 29% of four-player games, where 25% would be even (33% with 48 cards).
Many other ideas for a stronger CPU were benchmarked (tuning settings, round-length and game-risk awareness, deeper
search, Monte Carlo rollouts, a simple opponent model, at 2, 3 and 4 players) and did not help. `CPU_EXPERIMENTS.md` has the results
and says where the code for them is in the git history.

## Testing

You need [Node.js](https://nodejs.org) for the tools. Run these from the repo root.

```bash
node tools/stress.js 20           # play random games on both decks, check no card is lost; ~seconds
node tools/stress.js 20 --seed 7  # ...the same games every time: a failure prints the seed that repeats it
node tools/properties.js          # what must be true of every hand, tried on thousands of random ones (needs: npm install); ~seconds
node tools/bench.js 1600 smart greedy             # compare two CPU settings
node tools/bench.js 3200 smart "smart:takeMargin=-1"   # try a SMART override against the default
node tools/gamebench.js 4000 hard medium 40 4 --jobs 8   # whole games: one A against three B, on 8 CPU cores
node tools/gamebench.js 1200 planner finish 40 2 --reshuffles 2 --layoff auto --jobs 8   # with the browser's default rules
node tools/runbench.js 1500 --jobs 8            # runs of "Abuela Takes No Prisoners" played by a bot: share won per table and per run
node tools/runbench.js 480 --rivals --jobs 8    # ...how often each rival is beaten at each table, on the same shuffles
node tools/runbench.js 480 --rivals --usual --jobs 8   # ...with everybody's usual rule at every table: compare these to sort rivals into groups
node tools/runbench.js 300 --charms --jobs 8    # ...and what each charm is worth, on the same shuffles with and without it
node tools/runbench.js 160 --pairs --jobs 8     # ...what each pair of charms is worth
node tools/runbench.js 1500 --level 3 --jobs 8  # ...and any of these at a stricter level (0 to 5)
node tools/runbench.js 1500 --pool starting --grudge --prefer siesta,umbrella --jobs 8   # ...with the ten charms of a new player, and with grudges
node tools/waiting.js prepare 1200 --jobs 8 && node tools/waiting.js measure 1300 --jobs 8   # when waiting is right with The Pot (~1 hour)
node tools/runbench.js 1600 --last planner,finish --jobs 8   # ...and how well each strategy plays as La Abuela, at the last table
node tools/bench.js 3200 finish smart 48 --reshuffles 2   # 48-card deck, at most 2 reshuffles (gamebench: also --rounds, --reentries)
node tools/bench.js 6400 "hard:takeMargin=1.5" hard --players 2 --jobs 8   # a 1v1 table (default 4 players)
npm install && npx playwright install chromium    # once, for the browser tests
cd server && npm install && cd ..  # once, for the online tests (the server's one library)
npm run test:browser              # title screen, drag, touch, results panel, laying off, 1-3 CPU layouts, 11 screen sizes, phone layout, animations, language switch, toasts and sound, resume, undo, runs and the counting of their points, the rivals who guard and steal, tutorial, offline, store app, online, feedback
cd server && npm test             # the online server: whole games, the hidden-card check, disconnects, limits
node tests/browser/layout.js <dir>  # only the screen sizes; saves a picture of each case in <dir>
node tools/make_icons.js          # after changing icon.svg: redraws icons/*.png and the app/ icons (commit them)
```

* **On GitHub** (`.github/workflows/test.yml`): every push to `main` and every pull request runs the stress test, the
  server tests and the browser tests. The results are in the repo's Actions tab (or `gh run list`). A push goes live
  before the checks finish, so look there after pushing.
* Unit tests in `tests.js` run every time the page loads from disk or localhost (or with `?test` in the address,
  e.g. on GitHub Pages; `DEVELOPING` in `start.js`), but not for players; open the console (F12) and look for
  "All ... tests passed" or "TEST FAILED: ...". Each browser test prints `ok` or `FAIL` per check and exits
  with an error if any check failed.
* `bench.js` rotates seats and the starting player, and plays every deal twice from the same seeded shuffle with the two
  sides in swapped seats ("duplicate dealing"), so both sides get identical cards. `<rounds>` counts plays (3200 = 1600
  deals). It prints a standard error computed from the per-deal differences; differences under about two standard
  errors are noise. Use at least 1,600 rounds. `--jobs N` splits the deals over N processes, with exactly the same
  result, only faster.
* The shuffle uses `random` in `rules.js` and the easy/medium mistake rolls use a separate `decisionRandom`; both are
  `Math.random` in the browser. The benchmark swaps in two seeded generators (`makeSeededRandom`), so runs are exactly
  repeatable and a different decision can never change a later shuffle.
* **Noise control:** `smart smart` with duplicate dealing is always exactly 0, so use `node tools/bench.js 3200 smart smart --control`
  instead. It plays the two halves of each deal on independent deals (no pairing) and shows the noise a plain comparison
  would have (about 0.21 at 3200 plays). Its difference should be within about two standard errors of 0. Changing `SEED`
  in `bench.js` also shows how much a result moves.
* `bench.js` scores single rounds with every total at 0, so it cannot see anything that depends on the game score
  (elimination, re-entry, playing safe near 100). `gamebench.js` plays whole games with the real scoring and counts
  wins. It seats ONE player A against a field of B's, because two A's at one table act as a team (one A going out can
  still knock a B out for the other). Each deal is played with A in every seat, so a fair share is exactly 1/players
  (25% with 4 players); `--control` gives the noise level (about 0.7 percentage points at 4,000 games, 0.3-0.4 paired).
  4,000 games take about 5 minutes with `--jobs 8`.
* `stress.js` takes everything that is left to chance from one seed, a new one every time, so that it keeps finding new games. It prints it: with `--seed` and the same
  number of games, the same games are played again. That holds only for the same code: after a change the same seed gives other games, so a bug that was found this way also gets a test in `tests.js`.
* `properties.js` compares `rules.js` with a plain, slow way to work out the same answers (melds, points, Chinchón, closing, laying off, the points of a round), on random hands and random rules. The library
  fast-check (like Hypothesis in Python) makes the hands, and reduces one that fails to about the smallest that still does. It is a development dependency: the game does not use it. A new rule that changes
  melds, points or closing belongs in `someRules` there, and in the slow way.
* `stress.js` plays every other game with several human seats (as online), whose players sometimes go away and come
  back, and tries moves that are not allowed (which must change nothing). Each person presses Next round in a random
  order, and the round must not start before the last one has.
* `stress.js` also saves and restores the game at random moments (through JSON, as the browser does) and keeps playing
  from the copy, so a field that does not survive saving shows up there.
* `stress.js` undoes moves at random in the games with one human, normally or as in Practice mode, also part-way through a CPU's turn,
  and checks that the game is then exactly as it was, with no CPU about to move.
* `stress.js` plays every fifth game by other rules (`OTHER_RULES` there), to check that nothing assumes the default ones, and
  another fifth with random charms for every player. It also plays whole runs, with saves and restores at the choice of a charm, some of the charms unlocked, and grudges to spend in every other run.
* `runbench.js` can try out a change to the design without editing `run.js` (`--start`, `--you`, `--rival`, `--prefer`, `--pool`, `--pot`; see the
  top of the file). Do not judge a charm by the results of whoever owns it: they have already won tables. `--charms` compares fairly.
  `--seed N` gives other shuffles: use it to check a result on deals it was not chosen on.
* After changing `ui.js` (or the other screen files) or `style.css`, run the browser tests and check the page at phone width (about 390px), in both
  languages (Spanish labels are longer). `tools/stress.js` does not depend on any text: it reads `state.roundResult`.

## Building a single file

```bash
python3 build_single.py            # writes chinchon-single.html
```

## Deploying

The site is served by GitHub Pages from the `main` branch root. Push to `main` and it redeploys in a minute or two.
The online server is deployed separately (see "Online play").
There is no build step, so what is in the repo is what is served. The store apps do not update this way: see
"Phone app" above (sync, a new build number, upload, review).

## License

MIT. See [`LICENSE`](LICENSE).
