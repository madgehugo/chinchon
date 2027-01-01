"use strict";

/* =========================================================
   server/server.js: the online game server
   ---------------------------------------------------------
   Usage:  cd server && npm install && npm start      (PORT=8080 by default)

   Players' pages connect here over a WebSocket: a connection that stays open,
   so both sides can send messages whenever they like (unlike a normal web
   request, where only the page asks). Every message is a small JSON object
   with a `type`:

     page -> server
       create  { protocol, name, settings }   make a room; you are its host
       join    { protocol, code, name }       sit down in a room (during a game: you play from the next one)
       rejoin  { protocol, code, token }      come back to your seat (after a reload or a lost connection)
                                    (protocol: the version of this list that the page knows; see MIN_PROTOCOL)
       start   {}                   the host starts the game
       action  { name, args }       a move: one of ACTIONS in game.js
       back    {}                   "I'm back": you play your seat again after your time ran out
       react   { id }               a reaction for the table (an index into REACTIONS in i18n.js)
       pause   {}                   ask the table to pause the game, or agree to someone's request
       nopause {}                   say no to the request to pause (or take back your own)
       resume  {}                   go on with a paused game (anyone at the table)
       again   {}                   a new game in the same room, once a game is over
       players { players }          the host changes the number of seats (between games)
       rules   { settings }         the host changes the rules (deck, CPU level...; not the seats):
                                    in the lobby at once, after that once everyone agrees
       rulesyes {}                  agree to the host's new rules
       rulesno {}                   say no to the new rules (or, the host, take the request back)
       remove  { seat }             the host removes a player from the room, who cannot join it again...
       letin   { id }               ...until the host lets them back in
       report  { id }               tell the developer about a player with an offensive name or reactions
                                    (id: the one that the player has in "lobby")
       host    { seat }             the host hands the room to another player
       ping    {}                   "are you there?" (the page checks its connection when it wakes up)
       feedback { kind, text, contact, details }
                                    a bug report or idea for the developer (server/feedback.js);
                                    works without being in a room
       leave   {}                   leave the room for good
     server -> page
       joined  { code, token }      you are in; keep the token to rejoin
       lobby   { code, you, host, started, gameOver, players, settings, cpuWins, paused, pauseAsk, rulesAsk, people, removed }
                                    who is in the room, its rules, the games each has won,
                                    whether the game is paused or someone asked to pause it, and
                                    the host's request to change the rules
       view    { state, turnLeft }  the game as you may see it (server/view.js), and the
                                    milliseconds you have left for your turn (null: no limit running)
       react   { who, id }          somebody's reaction (who: their seat, in your numbering)
       pong    {}                   the answer to ping
       feedbackSent {}              your feedback was passed on
       reported { id }              your report about that player was passed on
       error   { key }              something went wrong; key is a text key in i18n.js

   The server also sends a WebSocket "ping" frame every HEARTBEAT_MS, which
   browsers answer by themselves. A connection that stops answering (a phone
   that lost its signal without saying goodbye) is closed, so the player's
   30-second wait before a CPU takes over starts straight away.

   The server checks everything a page sends: a page can be changed by whoever
   uses it, so it is never trusted. Moves go through runAction (game.js), which
   checks their types and whether they are allowed.

   It also serves the game's own files (the list in ../sw.js), so phones on the
   same Wi-Fi can open http://<this computer's address>:8080 while you test.
   ========================================================= */
const fs = require("fs");
const path = require("path");
const http = require("http");
const vm = require("vm");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");
const { Room } = require("./room");
const feedback = require("./feedback");      // (used as feedback.forward, so the tests can swap it)
const { cleanName, isRude } = require("./names");

const PORT = Number(process.env.PORT ?? 8080);      // (??: 0 is kept, which means "any free port")
// The oldest version of the messages that still works with this server. A page says which one it knows
// (PROTOCOL in net.js; one that says nothing is from before there were numbers, so 1). The web page is
// always as new as the server, but an app from a store can be months old. When a change would break old
// apps, raise PROTOCOL there and this number here: they are then told to update (server/protocol.js).
const MIN_PROTOCOL = Number(process.env.MIN_PROTOCOL) || 1;
const MAX_ROOMS = 100;                       // rooms at once (a bound on memory: a game takes 0.5 to 2 MB, see
                                             // ROOM_CACHE_LIMITS in room.js, and Render's free plan has 512 MB)
const ROOMS_PER_ADDRESS = Number(process.env.ROOMS_PER_ADDRESS) || 10;   // rooms at once made from one address (so nobody can take them all)
const MAX_MESSAGE_BYTES = 8192;              // a bigger message is refused (the biggest real one is a feedback
                                             // report: 1,000 characters can be ~3 KB in UTF-8, plus its details)
const RATE_PER_SECOND = Number(process.env.RATE_PER_SECOND) || 10;   // messages a connection may send per second, on average...
                                             // (test.js raises it: its players move far faster than people)
const RATE_BURST = 30;                       // ...and in one burst
const ROOM_TRIES_PER_MINUTE = Number(process.env.ROOM_TRIES_PER_MINUTE) || 30;   // create/join/rejoin from one address per minute
                                             // (room codes are short: this stops anyone trying them all)
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_MS) || 15 * 1000;   // how often to check that each connection is still alive
// What a page that is older than these error texts gets instead
const KEYS_FOR_OLD_PAGES = { "online.err.rudeName": "online.err.badName", "online.err.keptOut": "online.err.removed",
                             "online.err.update": "online.err.server" };
const FEEDBACK_PER_HOUR = 5;                 // feedback reports from one address per hour
const FEEDBACK_PER_DAY = 200;                // ...and from everyone together per day (so a flood never reaches GitHub)
const EMPTY_ROOM_MS = 30 * 60 * 1000;        // a room nobody has been connected to for this long is thrown away
const SWEEP_EVERY_MS = 60 * 1000;            // how often to look for such rooms
const SHUTDOWN_WAIT_MS = 500;                // when stopping, time for the goodbye messages to go out
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // no I/L/1 or O/0, which look alike
const CODE_LENGTH = 4;
// Web pages allowed to connect, besides pages served by this server and local testing. The
// published game's address goes here, e.g. ALLOWED_ORIGINS=https://madgehugo.github.io
// (several separated by commas). "null" is a page opened from disk (file://), and the two
// localhost ones are the store apps (Capacitor on iOS and Android).
const ALLOWED_ORIGINS = new Set(["null", "capacitor://localhost", "https://localhost",
  ...(process.env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean)]);

/* ---------------------------------------------------------
   Serving the game's files (for testing on phones over Wi-Fi)
   --------------------------------------------------------- */
const ROOT = path.join(__dirname, "..");
// The files the page loads: APP_FILES in sw.js (read the way app/copy_web.js does), plus sw.js itself
const swText = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const GAME_FILES = new Set([...vm.runInNewContext(swText.match(/const APP_FILES = (\[[\s\S]*?\]);/)[1]), "sw.js"]
  .filter(f => f !== "./"));
const CONTENT_TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".webmanifest": "application/manifest+json" };

function serveFile(req, res) {
  // The address is whatever the visitor sent, and both URL and decodeURIComponent throw on one
  // that makes no sense (such as "//"). Nothing here may throw: an error nobody catches stops
  // the whole server, and every game with it.
  let file;
  try {
    const { pathname } = new URL(req.url, "http://x");       // (only the path matters here)
    file = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
  } catch (err) { res.writeHead(400); res.end("bad address"); return; }
  if (file === "health") { res.end("ok"); return; }          // for hosting services that check the server is up
  if (!GAME_FILES.has(file)) { res.writeHead(404); res.end("not found"); return; }   // only the game's own files
  // The whole file is read before any of it is sent (they are small). Sending it bit by bit
  // while reading (a "stream") would leave the file open whenever a visitor went away halfway,
  // and too many open files stop the server.
  fs.readFile(path.join(ROOT, file), (err, data) => {
    if (err) { console.error(err.message); res.writeHead(500); res.end("cannot read the file"); return; }
    res.writeHead(200, { "Content-Type": CONTENT_TYPES[path.extname(file)] || "application/octet-stream",
                         "Cache-Control": "no-cache" });
    res.end(data);
  });
}

/* ---------------------------------------------------------
   Checking what pages send
   --------------------------------------------------------- */

// Is this page new enough to play on this server? (see MIN_PROTOCOL)
const isCurrent = m => (Number.isInteger(m.protocol) ? m.protocol : 1) >= MIN_PROTOCOL;

// May a page from `origin` connect? Pages served by this server, local testing, and the
// addresses in ALLOWED_ORIGINS. (A program that is not a browser can claim any origin; this
// only stops other web sites from using the server from their pages.)
function originAllowed(origin, host) {
  if (!origin || ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.host === host || url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch (err) {
    return false;
  }
}

// The address a connection comes from, for the limits per address. Behind a hosting service
// the connection itself comes from its proxy, which passes the real address on in a header:
//   - CF-Connecting-IP is set by Cloudflare, which stands in front of every Render service.
//     It overwrites whatever the visitor sent, so it can be trusted there.
//   - X-Forwarded-For ("client, proxy1, ...") is the usual one elsewhere. A visitor can write
//     its first entry themselves and so dodge the limits: it is only used without the other.
function clientAddress(req) {
  const forwarded = req.headers["x-forwarded-for"];
  return limitKey((req.headers["cf-connecting-ip"] || (forwarded ? forwarded.split(",")[0] : req.socket.remoteAddress) || "").trim());
}

// What the limits count an address as. One home gets a whole block of IPv6 addresses (written
// like 2001:db8:1:2:3:4:5:6, and "::" stands for a run of zeros), so for those only the first
// four groups count, which are the same for the whole block. IPv4 addresses stay as they are.
function limitKey(address) {
  if (!address.includes(":") || address.includes(".")) return address;
  const [start, end] = address.toLowerCase().split("::").map(part => part.split(":").filter(Boolean));
  const zeros = end ? Array(Math.max(0, 8 - start.length - end.length)).fill("0") : [];
  return [...start, ...zeros, ...(end || [])].slice(0, 4).map(group => group.replace(/^0+(?=.)/, "")).join(":");
}

function newCode(rooms) {
  for (;;) {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)];
    if (!rooms.has(code)) return code;
  }
}

/* ---------------------------------------------------------
   The server
   --------------------------------------------------------- */
function startServer(port = PORT) {
  const rooms = new Map();                   // code -> Room
  const tries = new Map();                   // address -> create/join/rejoin messages this minute (emptied by the sweeper)
  const reports = new Map();                 // address -> feedback reports this hour (emptied by the sweeper)
  const today = { day: "", reports: 0 };     // feedback reports from everyone on `day` (a "2026-11-10" date)
  const httpServer = http.createServer(serveFile);
  const wss = new WebSocketServer({
    server: httpServer,
    maxPayload: MAX_MESSAGE_BYTES,
    verifyClient: ({ origin, req }) => originAllowed(origin, req.headers.host),
  });

  // Throw a room away at once when everybody in it has left for good: nobody can come back to it
  function dropIfDeserted(room) {
    if (room.people().length > 0) return;
    room.close();
    rooms.delete(room.code);
  }

  // Messages for a player in a room, by type: each returns an error key, or null.
  // (s = the sender's seat; see the list at the top of this file)
  const ROOM_MESSAGES = {
    start:   (room, s)    => room.start(s),
    action:  (room, s, m) => room.action(s, m.name, m.args),
    back:    (room, s)    => room.back(s),
    react:   (room, s, m) => room.react(s, m.id),
    pause:   (room, s)    => room.pause(s),
    nopause: (room, s)    => room.noPause(s),
    resume:  (room, s)    => room.resume(s),
    again:   (room, s)    => room.again(s),
    players: (room, s, m) => room.setPlayers(s, m.players),
    rules:   (room, s, m) => room.proposeRules(s, m.settings),
    rulesyes: (room, s)   => room.rulesYes(s),
    rulesno: (room, s)    => room.rulesNo(s),
    remove:  (room, s, m) => room.remove(s, m.seat),
    host:    (room, s, m) => room.makeHost(s, m.seat),
    letin:   (room, s, m) => room.letIn(s, m.id),
  };

  wss.on("connection", (socket, req) => {
    // What this connection is: which room and seat (once it has joined), and its message allowance.
    // The seat is kept as the object in room.seats, not its number: in the lobby the numbers
    // move up when someone leaves. seatNumber() looks the number up when it is needed.
    const conn = { room: null, seat: null, allowance: RATE_BURST, last: Date.now(), reporting: false, old: false };
    const seatNumber = () => conn.room.seats.indexOf(conn.seat);
    // Is that seat still ours? Not once the host removed us, or a newer connection took it over.
    // We are told to close then, but a page that was tampered with may stay and go on sending.
    const holdsSeat = () => conn.room !== null && conn.seat.socket === socket && seatNumber() >= 0;
    // (readyState 1 = OPEN: a feedback answer may come after the connection closed)
    const send = message => { if (socket.readyState === 1) socket.send(JSON.stringify(message)); };
    // (`old`: a page from before it sent its version. It would show a key that it does not know as it is.)
    const fail = key => send({ type: "error", key: (conn.old && KEYS_FOR_OLD_PAGES[key]) || key });
    const address = clientAddress(req);
    // One more try at a room from this address: false once it has had its share this minute
    const mayTry = () => {
      tries.set(address, (tries.get(address) || 0) + 1);
      return tries.get(address) <= ROOM_TRIES_PER_MINUTE;
    };
    // One more report for the developer from this address, or are there too many already?
    const mayReport = () => {
      const day = new Date().toISOString().slice(0, 10);
      if (today.day !== day) { today.day = day; today.reports = 0; }
      if ((reports.get(address) || 0) >= FEEDBACK_PER_HOUR || today.reports >= FEEDBACK_PER_DAY) return false;
      reports.set(address, (reports.get(address) || 0) + 1);
      today.reports++;
      return true;
    };
    // Pass a report on, then say how it went: `answer` if it worked, the error `failKey` if not.
    // forward() finishes later (it waits for GitHub): .then runs when it worked, .catch when not
    const passOn = (report, answer, failKey) => {
      conn.reporting = true;
      return feedback.forward(report)
        .then(() => { send(answer); return true; })
        .catch((err) => { console.error("report not delivered:", err.message); fail(failKey); return false; })
        .finally(() => { conn.reporting = false; });
    };
    // The heartbeat (see the top of this file): a pong is the browser's answer to our ping
    socket.alive = true;
    socket.on("pong", () => { socket.alive = true; });
    // A broken connection, or a message `ws` refuses (over MAX_MESSAGE_BYTES, not valid
    // WebSocket data). `ws` closes the connection by itself and the "close" handler below does
    // the rest, but an "error" event with no listener would stop the whole server.
    socket.on("error", () => {});

    socket.on("message", (data) => {
      // Rate limit ("token bucket"): the allowance grows by RATE_PER_SECOND each second up to
      // RATE_BURST, and each message spends one. A page that floods the server is cut off.
      const now = Date.now();
      conn.allowance = Math.min(RATE_BURST, conn.allowance + (now - conn.last) / 1000 * RATE_PER_SECOND);
      conn.last = now;
      if (--conn.allowance < 0) { socket.close(4008, "too many messages"); return; }

      let m;
      try { m = JSON.parse(data); } catch (err) { fail("online.err.badMessage"); return; }
      if (!m || typeof m !== "object") { fail("online.err.badMessage"); return; }
      // A bug must not stop the server for every other room: report it and carry on
      try { handle(m); } catch (err) { console.error(err); fail("online.err.server"); }
    });

    socket.on("close", () => {
      // (safely: an error here has no try around it, unlike the messages above; see room.js)
      if (conn.room) conn.room.safely(() => conn.room.disconnect(seatNumber(), false, socket));
    });

    // Sit this connection in seat `s` of `room` (or report the error key that join/rejoin returned)
    function seated(room, s) {
      if (typeof s === "string") { fail(s); return; }
      conn.room = room;
      conn.seat = room.seats[s];
      send({ type: "joined", code: room.code, token: room.seats[s].token });
      room.sendLobby();
      room.queueFlush();
    }

    function handle(m) {
      const room = conn.room;
      if (["create", "join", "rejoin"].includes(m.type)) conn.old = m.protocol === undefined;
      switch (m.type) {
        case "create": {
          if (room) return fail("online.err.inRoom");
          if (!isCurrent(m)) return fail("online.err.update");
          if (!mayTry()) return fail("online.err.tooMany");
          const name = cleanName(m.name);
          if (!name) return fail("online.err.badName");
          if (isRude(name)) return fail("online.err.rudeName");
          const mine = [...rooms.values()].filter(other => other.madeFrom === address).length;
          if (rooms.size >= MAX_ROOMS || mine >= ROOMS_PER_ADDRESS) return fail("online.err.busy");
          const created = new Room(newCode(rooms), m.settings);
          created.madeFrom = address;
          created.onBroken = () => rooms.delete(created.code);
          rooms.set(created.code, created);
          return seated(created, created.join(name, socket, address));
        }
        case "join": {
          if (room) return fail("online.err.inRoom");
          if (!isCurrent(m)) return fail("online.err.update");
          if (!mayTry()) return fail("online.err.tooMany");
          const name = cleanName(m.name);
          if (!name) return fail("online.err.badName");
          if (isRude(name)) return fail("online.err.rudeName");
          const target = typeof m.code === "string" && rooms.get(m.code.trim().toUpperCase());
          if (!target) return fail("online.err.noRoom");
          return seated(target, target.join(name, socket, address));
        }
        case "rejoin": {
          if (room) return fail("online.err.inRoom");
          if (!isCurrent(m)) return fail("online.err.update");
          if (!mayTry()) return fail("online.err.tooMany");
          const target = typeof m.code === "string" && rooms.get(m.code.trim().toUpperCase());
          if (!target) return fail("online.err.noRoom");
          if (typeof m.token !== "string") return fail("online.err.noSeat");
          return seated(target, target.rejoin(m.token, socket));
        }
        case "ping":
          return send({ type: "pong" });
        case "feedback": {
          if (conn.reporting) return fail("feedback.err.tooMany");      // one report at a time
          const report = feedback.cleanReport(m);
          if (!report) return fail("feedback.err.bad");
          if (!mayReport()) return fail("feedback.err.tooMany");
          passOn(report, { type: "feedbackSent" }, "feedback.err.failed");
          return;
        }
        case "report": {
          if (!holdsSeat()) return fail("online.err.notInRoom");
          // Everything in it comes from the room, not from the page: nobody can report a name that was never there
          // (the host can also report somebody they have just removed)
          const reported = room.seats.find(seat => seat.id === m.id && seat !== conn.seat) ||
                           (conn.seat === room.seats[room.host] && room.removed.find(person => person.id === m.id));
          if (!reported) return fail("online.err.reportFailed");
          const answer = { type: "reported", id: reported.id };
          if (reported.reportedBy.has(conn.seat)) return send(answer);      // (once is enough)
          if (!mayReport()) return fail("online.err.reportFailed");
          const reporter = conn.seat;
          reported.reportedBy.add(reporter);                    // (at once, so that a double tap sends one report)
          passOn(feedback.playerReport(room.code, reported.name), answer, "online.err.reportFailed")
            .then(worked => { if (!worked) reported.reportedBy.delete(reporter); });
          return;
        }
        case "leave": {
          if (!room) return;
          room.disconnect(seatNumber(), true, socket);
          conn.room = null;
          dropIfDeserted(room);
          return;
        }
        default: {
          // (Object.hasOwn: only the types listed, not names every object has, like "toString")
          if (!Object.hasOwn(ROOM_MESSAGES, m.type)) return fail("online.err.badMessage");
          if (!holdsSeat()) return fail("online.err.notInRoom");
          const error = ROOM_MESSAGES[m.type](room, seatNumber(), m);
          if (error) fail(error);
        }
      }
    }
  });

  // The heartbeat: a connection that did not answer the last ping is closed (which runs its
  // "close" handler above, as if it had dropped); the others are pinged again
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (!client.alive) { client.terminate(); continue; }
      client.alive = false;
      client.ping();
    }
  }, HEARTBEAT_MS);

  // Throw away rooms that nobody has been connected to for too long (or that lost every player),
  // and start counting everyone's tries at rooms afresh (and their feedback reports, hourly)
  let sweeps = 0;
  const sweeper = setInterval(() => {
    tries.clear();
    if (++sweeps % 60 === 0) reports.clear();      // (once an hour: every 60th sweep of a minute)
    const now = Date.now();
    for (const [code, room] of rooms) {
      const empty = room.people().length === 0 || (room.emptySince !== null && now - room.emptySince > EMPTY_ROOM_MS);
      if (empty) { room.close(); rooms.delete(code); }
    }
  }, SWEEP_EVERY_MS);

  return new Promise(resolve => {
    httpServer.listen(port, () => {
      resolve({
        port: httpServer.address().port,       // (port 0 = "any free port", used by the tests)
        rooms,
        close() {
          clearInterval(sweeper);
          clearInterval(heartbeat);
          for (const room of rooms.values()) room.close();
          for (const client of wss.clients) client.terminate();
          wss.close();
          return new Promise(done => httpServer.close(done));
        },
        // The server is being stopped (a new version is going live): tell every player why
        // their game ends, so their page goes back to its own game instead of trying to
        // reconnect to a room that will not exist. close() with a code lets the message out first.
        shutdown() {
          for (const client of wss.clients) {
            if (client.readyState === 1) client.send(JSON.stringify({ type: "error", key: "online.err.restart" }));
            client.close(1012, "restart");             // 1012 = "service restart"
          }
          return new Promise(done => setTimeout(done, SHUTDOWN_WAIT_MS)).then(() => this.close());
        },
      });
    });
  });
}

// `node server.js` starts the server; `require("./server")` (the tests) only loads the function
if (require.main === module) {
  startServer().then((server) => {
    console.log(`Chinchón server on http://localhost:${server.port}`);
    // SIGTERM is how a hosting service (Render) stops the server before starting a new
    // version; SIGINT is Ctrl+C in the terminal
    for (const signal of ["SIGTERM", "SIGINT"]) {
      process.on(signal, () => server.shutdown().then(() => process.exit(0)));
    }
  });
}

module.exports = { startServer, originAllowed, limitKey };
