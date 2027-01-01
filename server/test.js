"use strict";

/* =========================================================
   server/test.js: tests for the online server
   ---------------------------------------------------------
   Usage:  cd server && npm test       (needs npm install first; takes about a minute)
   Starts the server on a free port in this process and connects scripted
   players to it (WebSocket clients from the `ws` package), which play whole
   games with random moves, some of them not allowed. Checks:
     - nobody is ever sent a card they may not see (every view is checked
       against the real game at the moment it is made: the "hidden-card audit")
     - each player sees the table from their own seat (seat 0 = you)
     - moves that are not allowed, and messages that are malformed, change nothing
     - a player whose connection drops is played by the CPU, and gets the same
       seat back with their token; a connection that stops answering pings is closed
     - a paused game stands still when players close it, and a CPU takes over once it goes on
     - an error in one room ends that room only, and its players are told
     - the next round waits for everyone (or starts anyway after a while), the turn
       limit, reactions, pausing, joining during a game, the room's tally of wins
     - the host's tools: seats, removing a player, handing the room over
     - a player who drops never holds up the next game, nor agrees to new rules by dropping
     - an address or a message the server cannot read does not stop it, nor do downloads
       that are broken off
     - a removed player cannot go on playing; a room everybody left is gone at once
     - feedback reports: cleaned, passed on (to a stand-in for GitHub), their limits
     - the limits: nickname cleaning, unknown rooms, full rooms, the host, origins,
       flooding, tries and rooms per address (which the player cannot make up); and the
       goodbye when the server stops
   Exits with a non-zero code if anything failed.
   ========================================================= */

// Short waits for the tests (read by room.js and server.js when they load, so set before require)
process.env.AWAY_AFTER_MS = "300";
process.env.LOBBY_LEAVE_MS = "300";
process.env.CPU_DELAY_MS = "2";
// (read by server.js) Two scripted players against each other move as fast as the server
// answers, about 2,000 messages a second each on a fast machine. At 1,000 the rate limit
// sometimes cut one off mid-round (close code 4008), freezing its view. The flood test still
// trips it: it sends 100 messages at once, and the burst allowance (RATE_BURST) is 30.
process.env.RATE_PER_SECOND = "10000";
process.env.NEXT_ROUND_WAIT_MS = "300";
process.env.SECOND_MS = "30";             // a turn limit of "30 seconds" lasts 900 ms (see TURN_LIMIT_MS)
process.env.HEARTBEAT_MS = "500";         // (not much shorter: when the computer is busy, this whole process may stand still for
                                          // 100 ms, and the server then takes healthy players for lost ones)
process.env.ROOM_TRIES_PER_MINUTE = "60";
process.env.ROOMS_PER_ADDRESS = "15";     // (the tests keep about ten rooms going, all from this computer)

// The 30-second turn limit the tests use, in real milliseconds. Not much shorter: the test must
// catch a player's turn before their time runs out, and a busy machine (other programs, a slow
// GitHub runner) can hold the test up for a few hundred milliseconds.
const TURN_LIMIT_MS = 30 * Number(process.env.SECOND_MS);

const fs = require("fs");
const http = require("http");
const net = require("net");
const WebSocket = require("ws");
const { loadGame } = require("../tools/harness");

// The hidden-card audit: wrap viewFor before room.js picks it up, so that every view the
// server makes is checked against the real state it was made from.
const viewModule = require("./view");
const realViewFor = viewModule.viewFor;
let audited = 0;
viewModule.viewFor = (state, me, deckSize) => {
  const view = realViewFor(state, me, deckSize);
  auditView(state, me, view);
  return view;
};
// Feedback reports go to this stand-in instead of GitHub (server.js calls feedback.forward,
// so replacing it here, before server.js loads, is enough). forwardFails makes it fail.
const feedbackModule = require("./feedback");
const forwarded = [];
let forwardFails = false;
feedbackModule.forward = async (report) => {
  if (forwardFails) throw new Error("GitHub is down (test)");
  forwarded.push(report);
};
const { cleanReport, issueFor } = feedbackModule;
const { startServer, originAllowed, limitKey } = require("./server");
const { cleanName, isRude } = require("./names");
const protocol = require("./protocol");

let failures = 0;
function check(ok, label) {
  if (!ok) { failures++; console.error("FAIL", label); }
  else console.log("ok  ", label);
}
const sleep = ms => new Promise(done => setTimeout(done, ms));
const key = card => card.suit[0] + card.value;              // as cardKey in rules.js

// Every card in a value (an object or array of any depth): objects with a suit
function cardsIn(value, out = []) {
  if (Array.isArray(value)) value.forEach(v => cardsIn(v, out));
  else if (value && typeof value === "object") {
    if (typeof value.suit === "string") out.push(key(value));
    else Object.values(value).forEach(v => cardsIn(v, out));
  }
  return out;
}

// May player `me` see every card in `view`? Only their own hand, the discard pile, cards
// everyone saw being taken (known), and every hand once the round is over (revealed).
let auditFailures = 0;
function auditView(state, me, view) {
  audited++;
  const allowed = new Set([...state.hands[me], ...state.discardPile, ...state.known.flat()].map(key));
  if (state.revealed) state.hands.flat().forEach(card => allowed.add(key(card)));
  const leaked = cardsIn(view).filter(k => !allowed.has(k));
  const hiddenOk = view.drawPile.every(c => c.hidden) &&
                   (state.revealed || view.hands.slice(1).every(hand => hand.every(c => c.hidden)));
  // (and who played each seat when the round ended, from this player's side: the achievements need it)
  const rr = state.roundResult;
  if (rr && rr.seats.some((seat, p) => view.roundResult.seats[(p - me + rr.seats.length) % rr.seats.length] !== seat) && auditFailures++ < 5) {
    console.error("FAIL roundResult.seats is not renumbered for seat", me);
  }
  // (and when each player was knocked out, for the final standings)
  if (state.outRound.some((round, p) => view.outRound[(p - me + state.numPlayers) % state.numPlayers] !== round) && auditFailures++ < 5) {
    console.error("FAIL outRound is not renumbered for seat", me);
  }
  // The rules go along unchanged: the page needs them to know which closes are allowed
  if (JSON.stringify(view.rules) !== JSON.stringify(state.rules) && auditFailures++ < 5) {
    console.error("FAIL the view for seat", me, "has other rules than the game");
  }
  if ((leaked.length || !hiddenOk) && auditFailures++ < 5) {
    console.error("FAIL hidden-card audit: seat", me, "was sent", leaked.join(" ") || "an unhidden hand or pile");
  }
}

/* ---------------------------------------------------------
   A scripted player
   --------------------------------------------------------- */
// (`headers`: extra HTTP headers, such as the ones a hosting service adds)
function connect(port, origin, headers = {}) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://localhost:${port}`, origin ? { origin, headers } : { headers });
    const client = { socket, inbox: [], view: null, turnLeft: null, lobby: null, token: null, code: null, errors: [], closedWith: null };
    socket.on("message", (data) => {
      const m = JSON.parse(data);
      client.inbox.push(m);
      if (m.type === "view") { client.view = m.state; client.turnLeft = m.turnLeft; }
      if (m.type === "lobby") client.lobby = m;
      if (m.type === "joined") { client.token = m.token; client.code = m.code; }
      if (m.type === "error") client.errors.push(m.key);
      if (client.onMessage) client.onMessage(m);
    });
    socket.on("close", (code) => { client.closedWith = code; });
    socket.on("open", () => resolve(client));
    socket.on("error", reject);
  });
}
const send = (client, message) => client.socket.send(typeof message === "string" ? message : JSON.stringify(message));

// Wait until `test()` is true (checked every few ms), or give up after `ms`
async function until(test, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (test()) return true; await sleep(5); }
  return false;
}

// Ask the server for `path` as a browser would; resolves to the HTTP status code (200, 404...)
const httpStatus = (port, path) => new Promise((resolve, reject) => {
  http.get({ port, path }, res => { res.resume(); resolve(res.statusCode); }).on("error", reject);
});

// The engine, only to work out which closes are legal from a player's view
const rulesEngine = loadGame();
function closeKeys(view) {
  rulesEngine.state.turns = view.turns;
  rulesEngine.state.inGame = view.inGame;
  rulesEngine.state.hands = view.hands;
  rulesEngine.state.rules = view.rules;
  return rulesEngine.closeOptions(0).map(o => key(view.hands[0][o.index]));
}
const pick = list => list[Math.floor(Math.random() * list.length)];

// Play from `client`'s views with random moves until the game ends (or `stop()` says so).
// Acts at most once per moment of the game, so it does not send the same move again.
function autoplay(client, stop = () => false) {
  let lastMoment = null;
  const act = (name, ...args) => send(client, { type: "action", name, args });
  client.onMessage = (m) => {
    if (m.type !== "view" || stop()) return;
    const v = m.state;
    const moment = [v.deals, v.turns, v.phase, v.currentPlayer, v.layoff && v.layoff.next, v.reentryPending.length].join();
    if (moment === lastMoment) return;
    lastMoment = moment;
    if (v.gameOver) return;
    if (v.phase === "roundOver") {
      if (v.layoff && v.layoff.order[v.layoff.next] === 0) {
        const left = v.roundDetail[0].unmatched;
        const owners = v.roundDetail.map((d, p) => d && p !== 0 && d.melds.length ? p : -1).filter(p => p >= 0);
        if (left.length && owners.length && Math.random() < 0.7) act("layOff", key(pick(left)), pick(owners), 0);
        act("layoffDone");
      } else if (v.reentryPending.includes(0)) {
        act("reenter", Math.random() < 0.7);
      } else if (!v.layoff && !v.reentryPending.length) {
        act("next");
      }
      return;
    }
    if (v.currentPlayer !== 0 || v.seats[0] !== "human") return;
    if (v.phase === "draw") { act("draw", Math.random() < 0.5 ? "deck" : "discard"); return; }
    if (Math.random() < 0.2) act("order", [...v.hands[0]].reverse().map(key));
    const closes = closeKeys(v);
    if (closes.length && Math.random() < 0.8) act("close", pick(closes));
    else act("discard", key(pick(v.hands[0])));
  };
  if (client.view) client.onMessage({ type: "view", state: client.view });   // it may be our move already
}

/* ---------------------------------------------------------
   The tests
   --------------------------------------------------------- */
async function main() {
  // ---- Pure functions ----
  check(cleanName("  Ana  María ") === "Ana María", "cleanName trims and joins spaces");
  check(cleanName("<b>Bob</b>") === "bBobb", "cleanName drops HTML characters");
  check(cleanName("José-Luis_2.0") === "José-Luis_2.0", "cleanName keeps accents, digits and . _ -");
  check(cleanName("x".repeat(40)).length === 16, "cleanName cuts at 16 characters");
  check(cleanName("<>") === null && cleanName(5) === null, "cleanName refuses empty and non-text names");
  const rude = ["Fuck you", "fuuuuck", "F.U.C.K", "m1erda", "Cabrón", "CABRONAZO", "p u t a", "la puta", "Puto_amo", "hijo de puta", "COÑO",
                "fuuck", "c o ñ o", "puta1", "1puta", "nazi88", "pu.ta", "put4", "niggger", "shitty", "zorras", "fu\u0441k"];       // (\u0441: a Cyrillic letter)
  const fine = ["Ana María", "Scunthorpe", "Diputada", "Computadora", "Yoshito", "Cono", "Hancock", "Essex", "Dick", "El Negro",
                "Therapist", "Marco A", "A B C", "Ana 1977", "J. J. Puig", "李小龙", "Mari Conchi", "Mari-Conchi", "Mariconchi", "Mari Consuelo", "Erica Bronte",
                "Bit Chris", "Cabronero", "Pola", "Niger", "Иван"];
  check(rude.every(isRude), `isRude finds insults, also when they are disguised${rude.filter(n => !isRude(n)).map(n => ` (missed: ${n})`).join("")}`);
  check(!fine.some(isRude), `...and leaves ordinary names alone${fine.filter(isRude).map(n => ` (refused: ${n})`).join("")}`);
  // The list must notice a renamed field at any depth, or the check is worth nothing
  const now = protocol.currentList(), edited = JSON.parse(JSON.stringify(now));
  edited.view = edited.view.map(line => line.replace("hands[][].suit", "hands[][].colour"));
  edited.lobby = edited.lobby.map(line => line.replace("pauseAsk.agreed", "pauseAsk.yes"));
  edited["page to server"].remove = "target";
  check(protocol.changes(edited, now).length === 6, "protocol.js notices renamed fields deep inside a view, a lobby and a message");
  // Installed apps are older than the server: see server/protocol.js for what to do when this fails
  const changed = protocol.changes();
  check(changed.length === 0, `what goes over the network is as in protocol.json${changed.map(line => `\n       ${line}`).join("")}`);
  check(originAllowed("null", "h") && originAllowed("http://localhost:3000", "h") && originAllowed("http://192.168.1.5:8080", "192.168.1.5:8080"),
        "origins: file://, localhost and the server's own pages are allowed");
  check(!originAllowed("https://evil.example", "192.168.1.5:8080"), "origins: another site is refused");

  const server = await startServer(0);
  const port = server.port;

  // ---- Lobby errors ----
  const lone = await connect(port);
  send(lone, "not json");
  send(lone, { type: "join", code: "ZZZZ", name: "Eve" });
  send(lone, { type: "create", name: "<>" });
  send(lone, { type: "action", name: "draw", args: ["deck"] });
  await until(() => lone.errors.length >= 4);
  check(lone.errors.join() === "online.err.badMessage,online.err.noRoom,online.err.badName,online.err.notInRoom",
        "malformed message, unknown room, bad name, move outside a room: each gets its error");

  send(lone, { type: "create", name: "Puta" });
  // (this page does not say its version, so it is an old one, and gets an error text that it knows)
  check(await until(() => lone.errors.includes("online.err.badName")) && !lone.code, "a room cannot be made with an offensive name");

  // ---- Origin ----
  const refused = await connect(port, "https://evil.example").then(() => false, () => true);
  check(refused, "a page from another site cannot connect");

  // ---- Nonsense must not stop the server (it runs in this process: an uncaught error ends the test) ----
  check(await httpStatus(port, "//") === 400 && await httpStatus(port, "/%E0%A4%A") === 400, "an address that makes no sense gets a 400");
  check(await httpStatus(port, "/") === 200 && await httpStatus(port, "/server/server.js") === 404, "the game's files are served, others are not");
  const big = await connect(port);
  send(big, "x".repeat(9000));
  check(await until(() => big.closedWith === 1009), "a message that is too big closes that connection (1009)...");
  check(await httpStatus(port, "/health") === 200, "...and the server is still running");

  // Visitors who ask for a file many times over one connection and leave without reading it.
  // (/dev/fd lists the files and connections this process has open, on macOS and Linux)
  const openFiles = () => fs.readdirSync("/dev/fd").length;
  const openBefore = openFiles();
  for (let i = 0; i < 10; i++) {
    await new Promise(done => {
      const visitor = net.connect(port, "localhost", () => {
        visitor.pause();
        visitor.write("GET /ui.js HTTP/1.1\r\nHost: x\r\n\r\n".repeat(20));
        setTimeout(() => { visitor.destroy(); done(); }, 15);
      });
      visitor.on("error", done);
    });
  }
  check(await until(() => openFiles() <= openBefore + 5), "downloads that are broken off leave no files open");

  // ---- Two people and two CPUs, manual lay-offs ----
  const ana = await connect(port), luis = await connect(port);
  send(ana, { type: "create", name: "Ana", settings: { players: 4, layoffMode: "manual", roundLimit: 5, cpuMode: "mixed" } });
  await until(() => ana.code);
  send(luis, { type: "join", code: ana.code.toLowerCase(), name: "Luis" });
  await until(() => luis.lobby && luis.lobby.people.length === 2);
  check(luis.lobby.you === 1 && luis.lobby.host === 0 && luis.lobby.people[0].name === "Ana", "join with a lower-case code; lobby lists both");
  send(luis, { type: "start" });
  await until(() => luis.errors.length);
  check(luis.errors.includes("online.err.notHost"), "only the host may start");

  send(ana, { type: "start" });
  await until(() => ana.view && luis.view);
  check(ana.view.names[0] === "Ana" && ana.view.names[1] === "Luis" && luis.view.names[0] === "Luis" && luis.view.names[3] === "Ana",
        "each player is seat 0 in their own view, the others in table order");
  check(JSON.stringify(ana.view.seats) === '["human","human","cpu","cpu"]' && luis.view.seats[3] === "human",
        "people first, CPUs in the empty seats");
  check(JSON.stringify(ana.view.rules) === JSON.stringify(rulesEngine.DEFAULT_RULES), "a room plays by the default rules, and the view says so");
  check(luis.view.currentPlayer === 3 && ana.view.currentPlayer === 0, "whose turn it is, seen from each side");

  // A move out of turn, and a card Luis does not hold, change nothing
  const before = JSON.stringify(luis.view.hands[0]);
  send(luis, { type: "action", name: "draw", args: ["deck"] });
  send(ana, { type: "action", name: "draw", args: ["deck"] });
  await until(() => ana.view.phase === "discard");
  const toDiscard = ana.view.hands[0][0];
  send(ana, { type: "action", name: "discard", args: ["o99"] });
  send(ana, { type: "action", name: "discard", args: [key(luis.view.hands[0][0])] });
  send(ana, { type: "action", name: "bogus", args: [] });
  send(ana, { type: "action", name: "undo", args: [] });          // (Undo is for games on one device)
  const drawn = key(ana.view.lastDrawn), pile = ana.view.drawPile.length;
  // (The moves of charms are for runs: ACTIONS has them, no online rules allow them)
  const charmMoves = () => {
    for (const name of ["redraw", "peek", "siesta", "newHand", "ordago"]) send(ana, { type: "action", name, args: [] });
    for (const name of ["swap", "steal", "dig"]) send(ana, { type: "action", name, args: [key(ana.view.hands[0][0])] });
  };
  charmMoves();
  await sleep(50);
  check(JSON.stringify(luis.view.hands[0]) === before && luis.view.hands[0].length === 7, "a move out of turn changes nothing");
  check(ana.view.phase === "discard" && ana.view.hands[0].length === 8 && ana.view.currentPlayer === 0,
        "discarding a card you do not hold changes nothing");
  check(key(ana.view.lastDrawn) === drawn && ana.view.drawPile.length === pile && ana.view.hands[0].length === 8 &&
        ana.view.charmsUsed.every(used => Object.keys(used).length === 0) && !ana.view.skipNext && ana.view.stakes === 1 && ana.view.pots.every(n => n === 0),
        "the server refuses the moves of charms");
  check(ana.view.seatRules === null, "...and everybody has the same rules online");
  check(ana.errors.includes("online.err.badMove"), "an unknown move is reported");
  send(ana, { type: "action", name: "discard", args: [key(toDiscard)] });
  await until(() => luis.view.currentPlayer === 0);
  check(key(luis.view.discardPile.at(-1)) === key(toDiscard), "Luis sees Ana's discard, then it is his turn");

  // ---- Luis's connection drops: after the wait a CPU plays for him; he comes back ----
  const luisToken = luis.token, code = ana.code;
  autoplay(ana);
  luis.socket.terminate();
  check(await until(() => ana.view.seats[1] === "away", 2000), "a dropped player is marked away after the wait");
  check(await until(() => ana.view.turns > 6 || ana.view.phase === "roundOver", 4000), "the game goes on while he is away (the CPU plays his turns)");
  const back = await connect(port);
  send(back, { type: "rejoin", code, token: "wrong" });
  await until(() => back.errors.length);
  check(back.errors.includes("online.err.noSeat"), "a wrong token gets no seat");
  send(back, { type: "rejoin", code: ` ${code.toLowerCase()} `, token: luisToken });
  check(await until(() => back.view && back.view.seats[0] === "human" && back.view.names[0] === "Luis"), "rejoin with the token: same seat, human again");
  check(await until(() => ana.view.seats[1] === "human"), "Ana sees him back");

  // ---- Play on to the end of the game (round limit 5) ----
  autoplay(back);
  const ended = await until(() => ana.view.gameOver && back.view.gameOver, 60000);
  check(ended, "a whole game is played to the end");
  check(ana.view.winner === (back.view.winner + 1) % 4, "both see the same winner, each from their own seat");
  check(await until(() => ana.lobby.cpuWins + ana.lobby.people.reduce((sum, p) => sum + p.wins, 0) === 1),
        "the room's tally counts the game's winner");

  // ---- Joining after the start: you wait, then play from the next game ----
  const late = await connect(port);
  send(late, { type: "join", code, name: "Late" });
  await until(() => late.lobby && late.lobby.people.length === 3);
  await sleep(50);
  check(late.view === null && late.lobby.started && !late.lobby.people[2].playing && late.lobby.gameOver,
        "someone joining after the start waits (no view of the game they are not in)");
  // A new game in the same room deals them in
  const deals = ana.view.deals;
  autoplay(late);
  send(back, { type: "again" });
  check(await until(() => ana.view.deals > deals && !ana.view.gameOver), "\"again\" deals a new game for the same table");
  check(await until(() => late.view && late.view.names[0] === "Late" && ana.view.names[2] === "Late" && ana.view.seats[2] === "human"),
        "...with the newcomer in the next seat");

  // ---- Full room ----
  const solo = await connect(port), other = await connect(port), third = await connect(port);
  send(solo, { type: "create", name: "Solo", settings: { players: 2 } });
  await until(() => solo.code);
  send(other, { type: "join", code: solo.code, name: "Other" });
  await until(() => other.lobby);
  send(third, { type: "join", code: solo.code, name: "Third" });
  await until(() => third.errors.length);
  check(third.errors.includes("online.err.full"), "a full room refuses another player");
  // In the lobby, someone leaving moves the others up; their seat must still work
  send(solo, { type: "leave" });
  check(await until(() => other.lobby && other.lobby.people.length === 1 && other.lobby.you === 0 && other.lobby.host === 0),
        "when the host leaves the lobby, the next player becomes host");
  send(other, { type: "start" });
  check(await until(() => other.view && other.view.names[0] === "Other"), "the new host can start (seat numbers moved up)");

  // ---- Next round waits for everyone; reactions; the turn limit ----
  const pia = await connect(port), teo = await connect(port);
  send(pia, { type: "create", name: "Pia", settings: { players: 2, turnLimit: 30 } });
  await until(() => pia.code);
  send(teo, { type: "join", code: pia.code, name: "Teo" });
  await until(() => teo.lobby);
  check(pia.lobby.settings.turnLimit === 30 && teo.lobby.settings.deckSize === 40, "the lobby tells everyone the room's rules");
  // The turn limit stays off for the first round, so no turn timer runs while they react and
  // play (on a busy machine TURN_LIMIT_MS is short enough to hand a turn to the CPU now and
  // then, which can leave a scripted player waiting for good). Off BEFORE the start: a timer
  // starts with the first turn, and turning the setting off later would not stop that one.
  // It is back on for the next round.
  const piaRoom = server.rooms.get(pia.code);
  piaRoom.settings.turnLimit = null;
  send(pia, { type: "start" });
  await until(() => pia.view && teo.view);
  send(pia, { type: "react", id: 2 });
  send(pia, { type: "react", id: 3 });                       // too soon after the first: dropped
  send(teo, { type: "react", id: 99 });
  await until(() => teo.errors.includes("online.err.badMessage"));
  await sleep(50);
  const reacts = c => c.inbox.filter(m => m.type === "react");
  check(reacts(pia).length === 1 && reacts(pia)[0].who === 0 && reacts(teo).length === 1 && reacts(teo)[0].who === 1 && reacts(teo)[0].id === 2,
        "a reaction reaches the table, from the sender's seat; one too soon after it is dropped");

  // Each plays until the round is over, and then never again
  const untilRoundOver = c => { let over = false; return () => over || (over = c.view.phase === "roundOver"); };
  autoplay(pia, untilRoundOver(pia));
  autoplay(teo, untilRoundOver(teo));
  check(await until(() => pia.view.phase === "roundOver" && teo.view.phase === "roundOver" && !pia.view.layoff, 60000), "the two play a round");
  piaRoom.settings.turnLimit = 30;
  const deal = pia.view.deals;
  send(pia, { type: "action", name: "next", args: [] });
  check(await until(() => teo.view.ready[1]), "Teo sees that Pia pressed Next round");
  await sleep(50);
  check(pia.view.phase === "roundOver" && pia.view.deals === deal, "the next round waits for Teo...");
  check(await until(() => pia.view.deals === deal + 1, 2000), "...but starts anyway once he made Pia wait long enough");

  // Whoever's turn it is now does nothing: after the turn limit the CPU plays for them.
  // (Found the moment it is told its time, which starts with the new round's first turn.)
  let slow = null;
  await until(() => (slow = [pia, teo].find(c => c.view.currentPlayer === 0 && c.view.seats[0] === "human" && c.turnLeft > 0)));
  // (`slow &&` everywhere below: if no such moment was found, these checks fail one by one
  // instead of the whole test crashing on `slow.view`, so the tests after them still run)
  check(slow && slow.turnLeft <= TURN_LIMIT_MS, "the player whose turn it is is told how long they have");
  check(slow && await until(() => slow.view.seats[0] === "away", TURN_LIMIT_MS + 2000), "when the time is up, the CPU plays for them");
  if (slow) send(slow, { type: "back" });
  check(slow && await until(() => slow.view.seats[0] === "human"), "\"I'm back\" gives them their seat again");

  // ---- Pausing: asked, refused, agreed; the turn limit waits; anyone resumes ----
  const mia = await connect(port), rob = await connect(port);
  send(mia, { type: "create", name: "Mia", settings: { players: 3, turnLimit: 30 } });
  await until(() => mia.code);
  send(rob, { type: "join", code: mia.code, name: "Rob" });
  await until(() => rob.lobby);
  send(mia, { type: "start" });
  // Nobody moves, so the game soon waits on one of them (the CPU's turn, if first, takes 2 ms)
  let waited = null;
  await until(() => (waited = [mia, rob].find(c => c.view && c.view.currentPlayer === 0 && c.view.seats[0] === "human" && c.turnLeft > 0)));
  send(mia, { type: "pause" });
  check(await until(() => rob.lobby.pauseAsk && rob.lobby.pauseAsk.by === 0 && !rob.lobby.paused),
        "asking to pause shows the request to the others, and does not pause yet");
  send(rob, { type: "nopause" });
  check(await until(() => mia.lobby.pauseAsk === null), "a no drops the request");
  send(mia, { type: "pause" });                              // too soon after her last request: ignored
  await sleep(50);
  check(mia.lobby.pauseAsk === null, "a player cannot ask again straight away");
  send(rob, { type: "pause" });
  await until(() => mia.lobby.pauseAsk && mia.lobby.pauseAsk.by === 1);
  send(mia, { type: "pause" });                              // (a request is there: this is her yes)
  check(await until(() => mia.lobby.paused && rob.lobby.paused && !rob.lobby.pauseAsk), "once everyone agrees, the game is paused");
  check(waited && await until(() => waited.turnLeft === null), "a paused game shows no turn countdown");
  const turnsBefore = waited && waited.view.turns;
  if (waited) send(waited, { type: "action", name: "draw", args: ["deck"] });
  await sleep(TURN_LIMIT_MS + 300);
  check(waited && waited.view.turns === turnsBefore && waited.view.phase === "draw" && waited.view.seats[0] === "human",
        "while paused, moves are refused and the turn limit does not run out");
  send(waited === mia ? rob : mia, { type: "resume" });      // (not necessarily the one whose turn it is)
  check(await until(() => !mia.lobby.paused && !rob.lobby.paused), "anyone at the table can resume");
  check(waited && await until(() => waited.turnLeft > 0 && waited.turnLeft <= TURN_LIMIT_MS), "...and the turn countdown is back");
  check(waited && await until(() => waited.view.seats[0] === "away", TURN_LIMIT_MS + 2000), "...and runs out as before");

  // ---- A paused game stands still, also when a player closes it for longer than AWAY_AFTER_MS ----
  // (the moments are set up in the room's own state: waiting for them in a real game would take long)
  const twoAtATable = async (settings) => {
    const one = await connect(port), two = await connect(port);
    send(one, { type: "create", name: "One", settings: { players: 3, ...settings } });
    await until(() => one.code);
    send(two, { type: "join", code: one.code, name: "Two" });
    await until(() => two.lobby);
    send(one, { type: "start" });
    await until(() => one.view && two.view);
    return { one, two, room: server.rooms.get(one.code) };
  };
  const pauseBoth = async ({ one, two, room }) => {
    send(one, { type: "pause" });
    await until(() => two.lobby.pauseAsk);
    send(two, { type: "pause" });
    return until(() => room.paused);
  };
  const AWAY_MS = Number(process.env.AWAY_AFTER_MS);

  const asked = await twoAtATable({ maxReentries: null });     // the second player is asked whether to re-enter
  const askedState = asked.room.game.state;
  clearTimeout(askedState.timer);
  Object.assign(askedState, { phase: "roundOver", inGame: [true, false, true], totals: [10, 105, 20], entryScore: 20, reentryPending: [1],
                              roundResult: { closer: 0, chinchon: false, points: [0, 9, 3], seats: [...askedState.seats] } });
  check(await pauseBoth(asked), "(a game waiting for a re-entry answer is paused)");
  asked.two.socket.terminate();
  await sleep(AWAY_MS + 200);
  check(askedState.reentryPending.join() === "1" && askedState.seats[1] === "human",
        "while paused, nobody answers the re-entry question for a player who closed the game");
  send(asked.one, { type: "resume" });
  check(await until(() => askedState.seats[1] === "away" && askedState.reentryPending.length === 0), "...the CPU does once the game goes on");

  const ready = await twoAtATable({});                         // the first player has pressed Next round, the second has not
  const readyState = ready.room.game.state, roundBefore = readyState.round;
  clearTimeout(readyState.timer);
  Object.assign(readyState, { phase: "roundOver", ready: [true, false, false],
                              roundResult: { closer: 0, chinchon: false, points: [0, 9, 3], seats: [...readyState.seats] } });
  check(await pauseBoth(ready), "(a game waiting for Next round is paused)");
  ready.two.socket.terminate();
  await sleep(AWAY_MS + 200);
  check(readyState.round === roundBefore, "while paused, the next round does not start when a player closes the game");
  const again2 = await connect(port);
  send(again2, { type: "rejoin", code: ready.two.code, token: ready.two.token });
  await until(() => again2.view);
  send(again2, { type: "resume" });
  await until(() => !ready.room.paused);
  await sleep(50);
  check(readyState.seats[1] === "human" && readyState.round === roundBefore, "...and somebody back in time keeps their seat when it goes on");

  // ---- An error in one room: that room ends, its players are told, the others play on ----
  const broken = await twoAtATable({});
  check(broken.room.game.CACHE_LIMITS.hands <= 5000 && broken.room.game.CACHE_LIMITS.facts <= 2000, "a room's engine remembers fewer hands than the browser's");
  const realError = console.error;
  console.error = () => {};                                    // (the server reports the error; it is meant to happen here)
  broken.room.game.state.timer = broken.room.later(() => { throw new Error("a bug in one room (test)"); }, 1);
  check(await until(() => broken.one.closedWith === 4002 && broken.two.closedWith === 4002) &&
        broken.one.errors.includes("online.err.broken") && broken.two.errors.includes("online.err.broken"),
        "an error in a room's timer: its players are told that the game ended");
  // The same for the engine's own timers: a CPU's turn
  const cpuBroken = await twoAtATable({});
  for (const s of Object.values(cpuBroken.room.game.STRATEGIES)) s.chooseSource = () => { throw new Error("a bug in a CPU (test)"); };
  cpuBroken.one.socket.terminate();
  cpuBroken.two.socket.terminate();                            // (so that CPUs play every seat, whoever's turn it is)
  check(await until(() => !server.rooms.has(cpuBroken.one.code)), "...and so for an error in a CPU's turn");
  console.error = realError;
  check(!server.rooms.has(broken.one.code) && server.rooms.has(ready.one.code), "...the room is gone, and the others are still there");
  const survivor = await connect(port);
  send(survivor, { type: "ping" });
  check(await until(() => survivor.inbox.some(m => m.type === "pong")), "...and so is the server");
  for (const c of [asked.one, ready.one, again2, survivor]) c.socket.terminate();

  // ---- Changing the rules: at once in the lobby, by agreement once a game has started ----
  const eva = await connect(port), max = await connect(port);
  send(eva, { type: "create", name: "Eva", settings: { players: 3, deckSize: 40 } });
  await until(() => eva.code);
  send(max, { type: "join", code: eva.code, name: "Max" });
  await until(() => max.lobby);
  send(max, { type: "rules", settings: { deckSize: 48 } });
  send(eva, { type: "rules", settings: { deckSize: 41 } });
  await until(() => max.errors.length && eva.errors.length);
  check(max.errors.includes("online.err.notHost") && eva.errors.includes("online.err.badMessage"),
        "new rules from someone else, or a value that is not a choice, are refused");
  send(eva, { type: "rules", settings: { deckSize: 48 } });
  check(await until(() => max.lobby.settings.deckSize === 48 && !max.lobby.rulesAsk),
        "in the lobby the host's new rules are the room's at once");
  send(eva, { type: "start" });
  check(await until(() => eva.view && max.view && max.view.deckSize === 48), "...and the game is dealt with them");
  send(eva, { type: "rules", settings: { deckSize: 40, roundLimit: 5 } });
  check(await until(() => max.lobby.rulesAsk && max.lobby.rulesAsk.by === 0 && max.lobby.rulesAsk.settings.roundLimit === 5 &&
                          max.lobby.settings.deckSize === 48),
        "during a game, new rules are a request the others see, not a change yet");
  send(max, { type: "rulesno" });
  check(await until(() => eva.lobby.rulesAsk === null), "a no drops the request");
  send(eva, { type: "rules", settings: { deckSize: 40 } });  // too soon after her last request: ignored
  await sleep(50);
  check(eva.lobby.rulesAsk === null, "the host cannot ask again straight away");
  send(eva, { type: "host", seat: 1 });
  await until(() => max.lobby.host === 1);
  send(max, { type: "rules", settings: { deckSize: 40, roundLimit: 5 } });
  await until(() => eva.lobby.rulesAsk);
  const dealsBefore = eva.view.deals;
  send(eva, { type: "rulesyes" });
  check(await until(() => !eva.lobby.rulesAsk && eva.lobby.settings.deckSize === 40 && max.lobby.settings.roundLimit === 5),
        "once everyone agrees, the new rules are the room's");
  check(await until(() => eva.view.deals > dealsBefore && eva.view.deckSize === 40 && eva.view.roundLimit === 5 &&
                          eva.view.round === 1 && max.view.deckSize === 40),
        "...and a new game is dealt with them");

  // ---- A player who drops: the game goes on without them, and dropping is not a yes ----
  const nia = await connect(port), leo = await connect(port);
  send(nia, { type: "create", name: "Nia", settings: { players: 2 } });
  await until(() => nia.code);
  send(leo, { type: "join", code: nia.code, name: "Leo" });
  await until(() => leo.lobby);
  const niaRoom = server.rooms.get(nia.code);
  leo.socket.terminate();
  await until(() => !nia.lobby.people[1].connected);
  send(nia, { type: "start" });
  check(await until(() => nia.view && nia.view.seats[1] === "away", 2000), "dropped in the lobby, then the game starts: a CPU takes over after the wait");
  niaRoom.game.state.gameOver = true;                        // (as if the game had ended)
  const firstDeals = nia.view.deals;
  send(nia, { type: "again" });
  check(await until(() => nia.view.deals > firstDeals) && nia.view.seats[1] === "away", "still away at the next game: a CPU plays for them from the start");

  const leo2 = await connect(port);
  send(leo2, { type: "rejoin", code: nia.code, token: leo.token });
  await until(() => nia.view.seats[1] === "human");
  const rulesDeals = nia.view.deals;
  send(nia, { type: "rules", settings: { deckSize: 48 } });
  await until(() => leo2.lobby && leo2.lobby.rulesAsk);
  leo2.socket.terminate();
  await until(() => !nia.lobby.people[1].connected);
  check(nia.lobby.rulesAsk && nia.lobby.settings.deckSize === 40 && nia.view.deals === rulesDeals,
        "a player whose connection drops has not agreed to the new rules");
  check(await until(() => nia.view.deals > rulesDeals && nia.view.deckSize === 48 && nia.view.seats[1] === "away", 2000),
        "...but once their time to come back is up, they are not waited for");

  // Nia asks again and drops, then Leo does: with nobody left, nobody has agreed
  const leo3 = await connect(port);
  send(leo3, { type: "rejoin", code: nia.code, token: leo.token });
  await until(() => nia.view.seats[1] === "human");
  niaRoom.seats[0].lastRulesAsk = 0;                         // (no need to wait before asking again)
  send(nia, { type: "rules", settings: { deckSize: 40 } });
  await until(() => leo3.lobby && leo3.lobby.rulesAsk);
  nia.socket.terminate();
  await sleep(100);
  leo3.socket.terminate();
  check(await until(() => niaRoom.seats.every(seat => !seat.socket && !seat.awayTimer), 2000) && niaRoom.settings.deckSize === 48,
        "with nobody left in the room, new rules are not agreed to");

  // ---- The host's tools ----
  // (j2 comes from another address: after they are removed, nobody else from there can join)
  const elsewhere = { "cf-connecting-ip": "81.2.69.150" };
  const host = await connect(port), j1 = await connect(port), j2 = await connect(port, null, elsewhere);
  send(host, { type: "create", name: "Host", settings: { players: 3 } });
  await until(() => host.code);
  send(j1, { type: "join", code: host.code, name: "Uno" });
  await until(() => j1.lobby);
  send(j2, { type: "join", code: host.code, name: "Dos" });
  await until(() => host.lobby && host.lobby.people.length === 3);
  send(host, { type: "players", players: 2 });
  send(j1, { type: "players", players: 4 });
  await until(() => host.errors.length && j1.errors.length);
  check(host.errors.includes("online.err.seatsTaken") && j1.errors.includes("online.err.notHost"),
        "fewer seats than people, or a change by someone else, is refused");
  send(host, { type: "remove", seat: 2 });
  check(await until(() => j2.errors.includes("online.err.removed") && host.lobby.people.length === 2), "the host can remove a player");
  const j3 = await connect(port, null, elsewhere);
  send(j3, { type: "join", protocol: 2, code: host.code, name: "Otro" });
  check(await until(() => j3.errors.includes("online.err.keptOut")), "...who cannot join again, under any name");
  check(host.lobby.removed.length === 1 && host.lobby.removed[0].name === "Dos" && j1.lobby.removed.length === 0 &&
        !JSON.stringify([host.inbox, j1.inbox]).includes("81.2.69"), "...only the host sees who was removed, and nobody the address");
  const removedId = host.lobby.removed[0].id;
  send(j1, { type: "letin", id: removedId });
  check(await until(() => j1.errors.filter(e => e === "online.err.notHost").length === 2) && host.lobby.removed.length === 1,
        "...nobody but the host can let them back in");
  send(host, { type: "letin", id: removedId });
  await until(() => host.lobby.removed.length === 0);
  send(j3, { type: "join", code: host.code, name: "Otro" });
  check(await until(() => host.lobby.people.length === 3), "...and then they can join again");
  send(host, { type: "remove", seat: 2 });
  await until(() => host.lobby.people.length === 2);
  send(host, { type: "players", players: 2 });
  check(await until(() => j1.lobby.players === 2), "...and change the number of seats");
  send(host, { type: "host", seat: 1 });
  check(await until(() => j1.lobby.host === 1 && j1.lobby.you === 1), "...and hand the room to another player");

  // A removed player whose (tampered) page ignores the server's goodbye: their moves no longer
  // count, so the CPU keeps playing their seat and the game goes on for the others.
  const boss = await connect(port), pest = await connect(port);
  send(boss, { type: "create", name: "Boss", settings: { players: 2 } });
  await until(() => boss.code);
  send(pest, { type: "join", code: boss.code, name: "Pest" });
  await until(() => pest.lobby);
  send(boss, { type: "start" });
  await until(() => boss.view && pest.view);
  pest.socket._receiver.removeAllListeners("conclude");      // (inside `ws`: what answers a goodbye)
  send(boss, { type: "remove", seat: 1 });
  await until(() => pest.errors.includes("online.err.removed"));
  send(pest, { type: "back" });
  await sleep(100);                                           // (no answer to wait for: the server is done talking to them)
  check(server.rooms.get(boss.code).game.state.seats[1] === "away",
        "a removed player who stays connected cannot take the seat back");

  // ---- A room everybody has left is thrown away at once, even in the middle of a game ----
  send(boss, { type: "leave" });
  check(await until(() => !server.rooms.has(boss.code)), "a room everybody has left is gone at once");

  // ---- A connection that stops answering pings is closed ----
  const ghost = await connect(port);
  send(ghost, { type: "ping" });
  check(await until(() => ghost.inbox.some(m => m.type === "pong")), "a ping message gets a pong");
  send(ghost, { type: "join", code: host.code, name: "Ghost" });
  await until(() => j1.lobby.people.length === 2 && ghost.errors.includes("online.err.full"));
  send(j1, { type: "players", players: 3 });
  await until(() => j1.lobby.players === 3);
  send(ghost, { type: "join", code: host.code, name: "Ghost" });
  await until(() => j1.lobby.people.length === 3);
  ghost.socket.pause();                                      // stops reading, so it never answers a ping
  check(await until(() => j1.lobby.people[2] && !j1.lobby.people[2].connected, 2000), "a silent connection is closed by the heartbeat");

  // ---- Flooding ----
  const flood = await connect(port);
  for (let i = 0; i < 100; i++) send(flood, { type: "leave" });
  check(await until(() => flood.closedWith === 4008), "a connection that floods the server is closed");

  // ---- Too many tries at rooms from one address ----
  const guesser = await connect(port);
  for (let i = 0; i < 70; i++) {
    send(guesser, { type: "join", code: "ZZZZ", name: "Guess" });
    if (i % 10 === 9) await sleep(20);                     // (slower than the flood limit)
  }
  check(await until(() => guesser.errors.includes("online.err.tooMany")), "an address trying too many rooms is told to wait");

  // ---- Addresses: the limits count what Cloudflare says, not what the visitor writes ----
  check(limitKey("81.2.69.142") === "81.2.69.142" && limitKey("::ffff:81.2.69.142") === "::ffff:81.2.69.142", "limitKey: IPv4 stays as it is");
  check(limitKey("2001:0DB8:1:2:3:4:5:6") === "2001:db8:1:2" && limitKey("2001:db8:1:2::9") === "2001:db8:1:2" &&
        limitKey("2001:db8::9") === "2001:db8:0:0" && limitKey("::1") === "0:0:0:0",
        "limitKey: IPv6 addresses of one home count as one");
  let refusals = 0;
  for (let i = 0; i < 65; i++) {                             // (60 tries a minute are allowed: see the top)
    const liar = await connect(port, null, { "cf-connecting-ip": "81.2.69.142", "x-forwarded-for": `10.0.0.${i}` });
    send(liar, { type: "join", code: "ZZZZ", name: "Liar" });
    await until(() => liar.errors.length);
    if (liar.errors[0] === "online.err.tooMany") refusals++;
    liar.socket.terminate();
  }
  check(refusals === 5, "making up an X-Forwarded-For address does not dodge the limit");

  // ---- Rooms per address ----
  const maker = { "cf-connecting-ip": "81.2.69.143" }, makers = [];
  for (let i = 0; i < 16; i++) {
    makers.push(await connect(port, null, maker));
    send(makers[i], { type: "create", name: "Maker" });
    await until(() => makers[i].code || makers[i].errors.length);
  }
  check(makers[14].code && makers[15].errors[0] === "online.err.busy", "one address can only have so many rooms at once");
  const neighbour = await connect(port, null, { "cf-connecting-ip": "81.2.69.144" });
  send(neighbour, { type: "create", name: "Neighbour" });
  check(await until(() => neighbour.code), "...and others can still make theirs");
  for (const c of [...makers, neighbour]) c.socket.terminate();

  // ---- Feedback reports ----
  const r = cleanReport({ kind: "bug", text: "  It froze\u0007 \r\nafter a close  ",
                          details: { userAgent: "Test/1", round: 3, phase: { a: 1 }, secret: "x" } });
  check(r && r.text === "It froze \nafter a close" && r.contact === "" &&
        JSON.stringify(r.details) === JSON.stringify({ userAgent: "Test/1", round: 3 }),
        "cleanReport: control characters out, only known details that are plain values");
  check(cleanReport({ kind: "rant", text: "x" }) === null && cleanReport({ kind: "idea", text: "   " }) === null &&
        cleanReport({ kind: "idea", text: "x".repeat(1001) }) === null && cleanReport({ kind: "idea", text: 5 }) === null &&
        cleanReport({ kind: "idea", text: "x", contact: "y".repeat(101) }) === null,
        "cleanReport: a bad kind, an empty, too long or non-text message, a too long contact are refused");
  check(cleanReport({ kind: "idea", text: "😀".repeat(1000) }) !== null, "...and 1000 emoji are 1000 characters, not 2000");
  const sneaky = issueFor(cleanReport({ kind: "other", text: "```\n@someone [x](https://evil.example)\n```", contact: "@me" }));
  check(sneaky.body.includes("````\n```\n@someone [x](https://evil.example)\n```\n````") && sneaky.body.includes("```\n@me\n```") &&
        sneaky.title.startsWith("[other] "),
        "issueFor: the player's text sits in a code block it cannot close (no links or @mentions)");

  const reporter = await connect(port);                       // never joins a room
  const answers = () => reporter.inbox.filter(m => m.type === "feedbackSent" || m.type === "error").length;
  const report = { type: "feedback", kind: "bug", text: "The cards vanished", contact: "a@b.c", details: { lang: "en", evil: "x" } };
  send(reporter, report);
  check(await until(() => reporter.inbox.some(m => m.type === "feedbackSent")) && forwarded.length === 1 &&
        forwarded[0].text === "The cards vanished" && forwarded[0].contact === "a@b.c" && !("evil" in forwarded[0].details),
        "a report is passed on without being in a room, and the page is told");
  send(reporter, { type: "feedback", kind: "bug", text: "" });
  check(await until(() => reporter.errors.includes("feedback.err.bad")), "an empty report is refused");
  forwardFails = true;
  send(reporter, report);
  check(await until(() => reporter.errors.includes("feedback.err.failed")), "a report that cannot be delivered: the page is told");
  forwardFails = false;
  for (let i = 0; i < 3; i++) {                               // (one at a time: each waits for its answer)
    const before = answers();
    send(reporter, report);
    await until(() => answers() > before);
  }
  send(reporter, report);
  check(await until(() => reporter.errors.includes("feedback.err.tooMany")) && forwarded.length === 4,
        "the sixth report from one address in an hour is refused");

  // ---- Reporting a player ----
  // (addresses of their own: this computer's has used up its tries and reports by now)
  const rita = await connect(port, null, { "cf-connecting-ip": "81.2.69.160" }), troll = await connect(port, null, { "cf-connecting-ip": "81.2.69.161" });
  send(rita, { type: "create", name: "Rita" });
  await until(() => rita.code);
  send(troll, { type: "join", code: rita.code, name: "Troll" });
  await until(() => rita.lobby.people.length === 2);
  const [ritaId, trollId] = rita.lobby.people.map(person => person.id);
  check(ritaId && trollId && ritaId !== trollId && !JSON.stringify(rita.inbox).includes(troll.token), "everybody in a room has an id that others may know, which is not their token");
  forwarded.length = 0;
  send(rita, { type: "report", id: trollId, name: "Somebody else", text: "made up" });
  check(await until(() => rita.inbox.some(m => m.type === "reported" && m.id === trollId)) && forwarded.length === 1 &&
        forwarded[0].kind === "player" && forwarded[0].text.endsWith(": Troll") && forwarded[0].details.room === rita.code &&
        !JSON.stringify(forwarded[0]).includes("made up"), "a report about a player says what the room knows, not what the page says");
  check(issueFor(forwarded[0]).title.startsWith("[player] "), "...and becomes an issue of its own kind");
  send(rita, { type: "report", id: trollId });
  await until(() => rita.inbox.filter(m => m.type === "reported").length === 2);
  check(forwarded.length === 1, "...a second one about the same player is not passed on");
  send(rita, { type: "remove", seat: 1 });
  await until(() => rita.lobby.removed.length === 1);
  send(rita, { type: "report", id: trollId });
  await until(() => rita.inbox.filter(m => m.type === "reported").length === 3);
  check(forwarded.length === 1, "...also after they were removed from the room");
  send(troll, { type: "join", code: rita.code, name: "Innocent" });
  const sam = await connect(port, null, { "cf-connecting-ip": "81.2.69.162" });
  send(sam, { type: "join", protocol: 2, code: rita.code, name: "Sam" });
  await until(() => rita.lobby.people.length === 2);
  send(rita, { type: "remove", seat: 1 });
  await until(() => rita.lobby.removed.length === 2);
  send(rita, { type: "report", id: rita.lobby.removed[1].id });
  check(await until(() => forwarded.length === 2) && forwarded[1].text.endsWith(": Sam"), "...and the host can report somebody they have just removed");
  forwarded.pop();
  send(rita, { type: "report", id: ritaId });
  send(rita, { type: "report", id: "nobody" });
  check(await until(() => rita.errors.filter(e => e === "online.err.reportFailed").length === 2) && forwarded.length === 1,
        "...nor one about yourself or somebody who is not there");
  check(cleanReport({ kind: "player", text: "made up" }) === null, "...and a page cannot write one by itself");

  // ---- Old apps (MIN_PROTOCOL is read when server.js loads, so this needs a server of its own process) ----
  const strict = require("child_process").spawn(process.execPath, [require.resolve("./server")],
    { env: { ...process.env, PORT: "0", MIN_PROTOCOL: "2" } });
  const strictPort = await new Promise(done => strict.stdout.on("data", text => done(Number(String(text).match(/localhost:(\d+)/)[1]))));
  const old = await connect(strictPort), current = await connect(strictPort);
  send(old, { type: "create", name: "Old" });
  send(old, { type: "join", protocol: 1, code: "ZZZZ", name: "Old" });
  send(old, { type: "rejoin", protocol: "9", code: "ZZZZ", token: "x" });
  check(await until(() => old.errors.length === 3) && old.errors.join() === "online.err.server,online.err.update,online.err.update",
        "an app that is too old is told to update (and one from before that text, that something is wrong)");
  send(current, { type: "create", protocol: 2, name: "New" });
  check(await until(() => current.code), "...and one that is new enough plays");
  strict.kill();

  check(auditFailures === 0 && audited > 100, `hidden-card audit: ${audited} views checked, nothing leaked`);

  // ---- The server stops: everyone is told why ----
  await server.shutdown();
  check(pia.errors.includes("online.err.restart") && pia.closedWith === 1012, "when the server stops, every player is told it restarted");
  for (const c of [lone, big, ana, back, late, solo, other, third, pia, teo, mia, rob, host, j1, j2, boss, pest, ghost, guesser, reporter, rita, troll, j3, sam]) c.socket.terminate();
  console.log(failures ? `${failures} FAILED` : "server tests passed");
  process.exit(failures ? 1 : 0);
}

main().catch(err => { console.error(err); process.exit(1); });
