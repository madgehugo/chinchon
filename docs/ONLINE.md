# Online play, the server and feedback

[Back to the README](../README.md)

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
  plays their seat to the end) and Make host. If the host leaves, the next person takes over. Whoever was removed cannot
  join that room again. There are no accounts, so they are known by the address of their connection, which everybody in
  one home shares; that is why the host sees who was removed and can let them back in. It is not watertight: from another
  connection they can join again, and a host who removes somebody in their own home and then loses their seat is kept out too.
* **Offensive names.** The server refuses nicknames with insults in English or Spanish (`server/names.js`). What gets
  through, anybody can deal with through the "⋯" by a person's name in the room panel: **Hide** replaces their name and
  drops their reactions, on your screen only, and **Report** sends the name and the room code to the developer, by the
  same way as feedback (`[player]` in the issue's title), and hides them too.
  Hiding goes by the seat, so somebody who leaves and joins again has to be hidden again.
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
`/health`, one instance). Every push to `main` redeploys it (set Auto-Deploy to "After CI Checks Pass", so that a push that fails the tests does not, and the server and the page change at about the same time), which ends the online games in progress. Any other host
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
| `names.js` | Nicknames: which characters they may have (`cleanName`) and which words are refused (`isRude`). |
| `protocol.js`, `protocol.json` | A list of everything that goes over the network, which the tests compare with the code, so that no change breaks installed apps unnoticed (see "Old apps" below). |
| `feedback.js` | Feedback reports: `cleanReport` (what a report may hold), `issueFor` (the GitHub issue, with the player's text in code blocks) and `forward` (to GitHub, or the console when no token is set). |
| `test.js` | Server tests (`npm test`): whole games with scripted players, a check that no view ever holds a card that player may not see, disconnect and rejoin, the heartbeat, Next round, the turn limit, reactions, pausing, joining late, the host's tools, feedback reports, the limits, and stopping. |
| `package.json` | Its one dependency, [`ws`](https://github.com/websockets/ws) (the WebSocket server), pinned to an exact version. |

## The site at chinchongame.app

A second, free service on Render, a static site described in `render.yaml` and made by `tools/make_landing.js`: the front page, support, privacy and
the links to rooms. It has nothing to do with the game server, and a push that changes none of its files does not publish it again. To set it up:

1. On Render: New → **Blueprint**, and choose this repo. It reads `render.yaml` and creates `chinchongame-site`.
2. Its page on Render → Settings → Custom Domains says which DNS records the domain needs. At the domain's seller (Porkbun → DNS), remove the two
   parking records (for `chinchongame.app` and `*.chinchongame.app`) and add an **ALIAS** record for the domain itself and a **CNAME** for `www`, both with the site's
   `....onrender.com` address. Leave the **MX** and **TXT** records alone: they forward the support email.
3. Open `https://chinchongame.app/r/TEST`: it must end in the game with the join form.

## Old apps

The web page is always as new as the server, but an app from a store may be months old. Every page says which version
of the messages it knows (`PROTOCOL` in `net.js`), and the server refuses those older than `MIN_PROTOCOL` (`server.js`)
with a text that asks to update; games on the device itself go on working. `cd server && npm test` fails when anything
that goes over the network has changed. What to do then is at the top of `server/protocol.js`.

**Fewer restarts.** A change that only concerns the page need not restart the server and end everybody's games. On Render,
under Settings → Build & Deploy → **Build Filters**, set the included paths to `server/**`, `tools/harness.js`, `rules.js`,
`i18n.js`, `hand_values.js`, `ai.js`, `game.js`, `run.js`, `challenges.js` and `sw.js` (the files that the server loads).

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
