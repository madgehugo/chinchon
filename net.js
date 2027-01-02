/* =========================================================
   net.js: where a player's moves go, and the online connection
   ---------------------------------------------------------
   ui.js never calls the game's move functions directly. It calls act(name, ...)
   with the name of one of the ACTIONS in game.js ("draw", "discard", ...), and
   act() decides where the move goes:
     - on one device, straight into the game, for you in seat 0;
     - in an online game, to the server (server/server.js), which runs the real
       game and sends back a VIEW of it: `state` as you may see it, with the
       other hands hidden and the seats renumbered so that you are seat 0
       (server/view.js). applyView() puts that view into `state` and calls
       render(), so ui.js draws an online game exactly as it draws a local one.

   The connection is a WebSocket: a connection to the server that stays open,
   so the server can send a new view whenever anybody moves. Messages are small
   JSON objects with a `type` (the list is at the top of server/server.js).
   When the connection drops (a phone locks, the network changes), it is opened
   again by itself and you "rejoin" your seat with the token the server gave you.
   The server waits 30 seconds for you before a CPU plays for you. When the page
   comes back to the screen it checks at once that the connection still works
   (checkConnection), since a phone may have dropped it without noticing.

   The server may be asleep (a free hosting plan stops it when nobody plays), and
   then the first connection takes up to a minute. So the connection is opened as
   soon as the online sheet opens (warmUpServer), and the sheet says the server is
   waking up when it takes a while.

   The same connection carries feedback reports (sendFeedback, for ui_feedback.js),
   opening one just for the report when you are not playing online.

   This file never touches the page: it changes `online` and `state` and calls
   render(), like game.js. The online sheet in ui.js shows `online`.
   ========================================================= */

"use strict";

// The online server (server/ in this repo, running on Render). wss:// is the encrypted
// WebSocket form of https://. (Testing: a page opened from the server itself on this
// computer or the home network finds it at the same address instead; such a page, or one
// opened from disk, can also be given any other server with ?server=ws://... in its address.)
const SERVER_URL = "wss://chinchon.onrender.com";
// Where the game is published. The store apps need it for links to share: their own address means nothing to anybody else.
const SITE_URL = "https://madgehugo.github.io/chinchon/";
// The small site around the game (site/): privacy, support, and the links to rooms. Those open the store app where it is
// installed, and lead to the game above everywhere else.
const LINK_SITE = "https://chinchongame.app/";
// The version of the messages between page and server that this page knows. The server tells pages that are
// too old to update (MIN_PROTOCOL in server/server.js). When to raise it: see server/protocol.js.
const PROTOCOL = 2;
const ROOM_STORAGE_KEY = "chinchon-room";        // localStorage: { code, token, hidden } of the room you are in
const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000];   // waits between tries after a dropped connection
const WAKING_AFTER_MS = 5000;                    // connecting for longer than this: say the server is waking up
const PONG_WAIT_MS = 4000;                       // checkConnection: no answer within this long means the connection is dead
// Errors after which the room is gone for us: stop trying to get back in
const ROOM_GONE_ERRORS = ["online.err.noRoom", "online.err.noSeat", "online.err.restart", "online.err.broken",
                          "online.err.removed", "online.err.update"];
const REPLACED_CODE = 4000;                      // the close code when our seat was taken over from another tab (rejoin in server/room.js)
// Fields of `state` that belong to this screen, not to the game: a view from the server
// never overwrites them (where your panels are, closing mode, how you sort your hand)
const VIEWER_FIELDS = ["closing", "sortMode", "showHints", "showSettings", "showHelp", "showScores",
                       "showResults", "showOnline", "timer"];

// Everything about the online connection. ui.js reads it to draw the online sheet.
const online = {
  socket: null,        // the WebSocket, while one is open or opening
  connection: "off",   // "off" | "connecting" | "open" | "lost" (dropped; trying again)
  waking: false,       // true while connecting has taken longer than WAKING_AFTER_MS
  code: null,          // the room you are in ("K7QF"), or null
  token: null,         // your secret for coming back to your seat (never shown to anybody)
  lobby: null,         // the last list of players from the server (see sendLobby in server/room.js)
  error: null,         // the last problem, as a text key ("online.err...") for the online sheet
  resting: false,      // you went to the title screen in the middle of an online game: no connection, but your seat is kept
  returning: false,    // the page has just loaded, and goes straight back into the room it was in (resumeRoom)
  overTable: false,    // did the online game take the place of a game at your own table? (leaving it leads back there)
  hidden: [],          // the ids of the people whose names and reactions you do not want to see (hidePerson)
  reported: [],        // ...of those you have reported to the developer
  names: [],           // the nicknames in the last view, by seat, before hiding any...
  seatIds: null,       // ...and the ids of those people (kept with the names: a new lobby can come before its view)
  invite: null,        // the room code of the link the page was opened from, while we first try our old room (start.js)
  playing: false,      // true once a view has arrived: the table shows the online game
  tries: 0,            // reconnection attempts since the connection dropped
  queued: null,        // a create or join waiting for the connection to open...
  asking: false,       // ...or sent, and waiting for the server's answer
  turnEndsAt: null,    // when your time for this turn runs out (Date.now() time), or null if no limit is running
  reaction: null,      // the latest reaction from anyone: { who, id, n } (n counts them, so ui.js shows each once)
  lastPong: 0,         // when the server last answered a ping (checkConnection)
  // A feedback report (sendFeedback): status "idle" | "sending" | "sent" | "failed", the
  // error key if it failed, and the report itself while it waits for the connection to open
  feedback: { status: "idle", error: null, waiting: null },
  feedbackSocket: null, // a connection opened only for feedback, closed again once it is answered
};

// Do move `name` (one of ACTIONS in game.js) with its arguments, as you (seat 0).
// On one device this returns what the move returned (false = it was not allowed). Online it
// returns true once the move is sent; the server's answer (a new view) redraws the table.
function act(name, ...args) {
  // The tutorial allows only the move its coach asks for (tutorialAllows in tutorial.js,
  // which is loaded later but is there by the time anyone clicks)
  if (!tutorialAllows(name, args)) { tutorialNudge(); return false; }
  // On this device: playHere (game.js) also remembers the move for Undo, which the tutorial does not have
  if (tutorial.active) return runAction(0, name, args);
  if (!online.playing) return playHere(name, args);
  if (online.connection !== "open") return false;
  // A paused game takes no moves, except rearranging your hand (the server refuses them too)
  if (onlinePaused() && name !== "order") return false;
  // Rearranging your hand shows at once rather than after the server's answer (a drag that
  // jumps back for a moment looks broken); the server's view then puts it the same way
  if (name === "order") setHandOrder(0, args[0]);
  sendOnline({ type: "action", name, args });
  return true;
}

/* ---------------------------------------------------------
   Connecting
   --------------------------------------------------------- */

// Is this page being tested: served by the game server on this computer or the home network
// (npm start in server/)? Not the published game, nor the store app (which is on "localhost" too).
function onLocalNetwork() {
  const local = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.local)$/;
  return location.protocol === "http:" && local.test(location.hostname) && !window.Capacitor;
}

// The server asked for with ?server=ws://... in the page's address, or null. Only for testing:
// the page trusts what its server sends (a view goes straight onto the page), so on the
// published game a link with somebody else's server in it could run their code. There it is ignored.
function askedServer() {
  if (!onLocalNetwork() && location.protocol !== "file:") return null;
  return new URLSearchParams(location.search).get("server");
}

// Where the server is, or null if there is none to use (then ui.js hides "Play online")
function serverUrl() {
  const asked = askedServer();
  if (asked) return asked;
  // While testing, the server is at the same address as the page, not the published one.
  // ws:// is the WebSocket form of http://.
  if (onLocalNetwork()) return `ws://${location.host}`;
  return SERVER_URL || null;
}

// Open the connection, then, if we are in a room already, rejoin it, or else send the
// create or join waiting in online.queued (if any)
function connectOnline() {
  const url = serverUrl();
  if (!url) { online.error = "online.err.noServer"; render(); return; }
  if (online.socket) online.socket.close();
  online.connection = "connecting";
  online.waking = false;
  render();
  let socket;
  try { socket = new WebSocket(url); } catch (err) { online.connection = "off"; online.error = "online.err.noServer"; render(); return; }
  online.socket = socket;
  // Still not open after a few seconds: the server is probably starting up (see the top of this file)
  setTimeout(() => {
    if (online.socket === socket && socket.readyState === WebSocket.CONNECTING) { online.waking = true; render(); }
  }, WAKING_AFTER_MS);

  // (addEventListener with an arrow function, like the click handlers in ui.js)
  socket.addEventListener("open", () => {
    online.connection = "open";
    online.waking = false;
    online.tries = 0;
    if (online.code && !online.resting) sendRejoin();
    else sendQueued();
    if (online.feedback.waiting) {
      sendOnline(online.feedback.waiting);
      online.feedback.waiting = null;
    }
    render();
  });
  socket.addEventListener("message", (e) => {
    if (online.socket !== socket) return;          // an old connection: what was still on its way no longer counts
    let m;
    try { m = JSON.parse(e.data); } catch (err) { return; }
    handleServerMessage(m);
  });
  socket.addEventListener("close", (e) => {
    if (online.socket !== socket) return;          // an old connection we replaced
    online.socket = null;
    online.waking = false;
    // A report on its way gets no answer now: say so (the sheet keeps the text, to try again)
    if (online.feedback.status === "sending") online.feedback = { status: "failed", error: "online.err.noServer", waiting: null };
    if (online.code && e.code === REPLACED_CODE) {
      // Another tab or window with this game took our seat. Coming back would throw that one out,
      // it would come back too, and so on for ever: so this page gives way.
      online.connection = "off";
      exitRoom(true);
      showOnlineError("online.err.elsewhere");
    } else if (online.code && !online.resting) {
      // In a room: keep trying, more slowly each time (backoff)
      online.connection = "lost";
      const wait = RECONNECT_DELAYS_MS[Math.min(online.tries, RECONNECT_DELAYS_MS.length - 1)];
      online.tries++;
      setTimeout(() => { if (online.code && !online.resting && !online.socket) connectOnline(); }, wait);
    } else {
      online.connection = "off";
      // A create or join that never got an answer: the server could not be reached
      if ((online.queued || online.asking) && !online.error) online.error = "online.err.noServer";
      online.queued = null;
      online.asking = false;
    }
    render();
  });
}

// Send the create or join that was waiting for the connection
function sendQueued() {
  if (!online.queued) return;
  sendOnline(online.queued);
  online.queued = null;
  online.asking = true;
}

// Open the connection without joining anything yet, so that a sleeping server starts
// waking up while you type your name (ui.js calls this when the online sheet opens)
function warmUpServer() {
  if (!online.socket && !online.code && serverUrl()) connectOnline();
}

// The page is back on the screen (or the device is back online): make sure the connection
// to our room still works. A dropped one is opened again now rather than after the backoff
// wait; an open one is asked for a "pong", and if none comes, it was dead and is replaced.
function checkConnection() {
  if (!online.code || online.resting) return;
  if (!online.socket) { connectOnline(); return; }
  if (online.socket.readyState !== WebSocket.OPEN) return;      // (still connecting)
  const socket = online.socket, asked = Date.now();
  sendOnline({ type: "ping" });
  setTimeout(() => {
    if (online.socket === socket && online.lastPong < asked) {
      online.socket = null;                        // so its "close" event is ignored...
      socket.close();
      connectOnline();                             // ...and a new connection takes over
    }
  }, PONG_WAIT_MS);
}

function sendOnline(message) {
  if (online.socket && online.socket.readyState === WebSocket.OPEN) online.socket.send(JSON.stringify(message));
}

// Ask for our seat back, with the token that proves it is ours
const sendRejoin = () => sendOnline({ type: "rejoin", protocol: PROTOCOL, code: online.code, token: online.token });

// To the title screen in the middle of an online game: let go of the connection but stay in the
// room. For the server this is a dropped connection: it waits 30 seconds, then a CPU plays your
// seat until resumeOnline() takes it back.
function restOnline() {
  const socket = online.socket;
  online.socket = null;                            // (so its "close" event is ignored)
  if (socket) socket.close();
  online.connection = "off";
  online.lobby = null;                             // (it will be out of date by the time you are back)
  online.playing = false;
  online.turnEndsAt = null;
  online.resting = true;
}
function resumeOnline() {
  if (!online.resting) return;
  online.resting = false;
  if (!online.socket) connectOnline();             // (it asks for the seat once it is open)
  else if (online.socket.readyState === WebSocket.OPEN) sendRejoin();   // (one opened for a feedback report)
}

// Create a room (you are its host) or join one with its code. The message goes at once if
// the connection is open, when it opens if it is opening, or else on a new connection.
function createRoom(name, settings) {
  askServer({ type: "create", protocol: PROTOCOL, name, settings });
}
function joinRoom(code, name) {
  askServer({ type: "join", protocol: PROTOCOL, code, name });
}
function askServer(message) {
  online.error = null;
  online.queued = message;
  if (online.socket && online.socket.readyState === WebSocket.OPEN) sendQueued();
  else if (!online.socket) connectOnline();
  render();
}

// Room messages from ui.js: "I'm back", a reaction, pausing, the host's tools and the vote on
// new rules (see server/server.js)
const sendBack      = ()     => sendOnline({ type: "back" });
const sendReaction  = id     => sendOnline({ type: "react", id });
const sendPause     = ()     => sendOnline({ type: "pause" });     // ask to pause, or agree to pause
const sendNoPause   = ()     => sendOnline({ type: "nopause" });   // say no to pausing (or take back your request)
const sendResume    = ()     => sendOnline({ type: "resume" });
const setRoomPlayers = n     => sendOnline({ type: "players", players: n });
const proposeRules  = settings => sendOnline({ type: "rules", settings });   // the host's new rules
const sendRulesYes  = ()     => sendOnline({ type: "rulesyes" });  // agree to the new rules
const sendRulesNo   = ()     => sendOnline({ type: "rulesno" });   // say no to them (or take back your request)
const removePlayer  = seat   => sendOnline({ type: "remove", seat });
const makeHost      = seat   => sendOnline({ type: "host", seat });
const letBackIn     = id     => sendOnline({ type: "letin", id });     // ...a player the host had removed

/* ---------------------------------------------------------
   Hiding and reporting people
   ---------------------------------------------------------
   Anybody can hide another person in the room: this page then shows "Hidden player" for
   their name, and none of their reactions. Nobody else notices. A report goes to the
   developer (the server writes down the name), and hides the person too. People are meant
   by the id they have in online.lobby, because seat numbers change between games.
   --------------------------------------------------------- */
const isHidden = person => Boolean(person) && online.hidden.includes(person.id);
// The id of whoever sits in seat p of the table, counted from you (seat 0). The list in the lobby counts from the room's first seat.
const idInSeat = (lobby, p) => (lobby.people[(p + lobby.you) % state.numPlayers] || {}).id;

function hidePerson(id, hide) {
  online.hidden = hide ? [...new Set([...online.hidden, id])] : online.hidden.filter(other => other !== id);   // (Set: no doubles)
  rememberRoom();
  hideNames();
  render();
}
function reportPerson(id) {
  // Without a connection it would be lost without a word
  const connected = online.socket && online.socket.readyState === WebSocket.OPEN;
  online.error = connected ? null : "online.err.reportFailed";
  if (!connected) { render(); return; }
  sendOnline({ type: "report", id });
  hidePerson(id, true);
}
// Put the nicknames into `state`, with "" for those you have hidden: playerName (i18n.js) says "Hidden player" for that
function hideNames() {
  if (!online.playing) return;
  if (!online.seatIds && online.lobby) online.seatIds = online.names.map((name, p) => idInSeat(online.lobby, p));
  state.names = online.names.map((name, p) => name && online.seatIds && online.hidden.includes(online.seatIds[p]) ? "" : name);
}

// Send a report to the developer: { kind, text, contact, details } (see server/feedback.js).
// It goes at once if the connection is open, or when it opens; with no connection, one is
// opened for it (and closed again by feedbackAnswered).
function sendFeedback(report) {
  const message = { type: "feedback", ...report };      // (...: copy in the report's fields)
  online.feedback = { status: "sending", error: null, waiting: null };
  if (online.socket && online.socket.readyState === WebSocket.OPEN) sendOnline(message);
  else {
    online.feedback.waiting = message;
    if (!online.socket) { connectOnline(); online.feedbackSocket = online.socket; }
  }
  render();
}
// The server answered a report (status "sent" or "failed")
function feedbackAnswered(status, error) {
  online.feedback = { status, error, waiting: null };
  closeFeedbackSocket();
}
// Close the connection opened only for feedback (the feedback sheet opens one as it opens,
// so a sleeping server wakes up while you type), unless the online sheet or a room is
// using it by now, or a report is still on its way
function closeFeedbackSocket() {
  const socket = online.socket;
  if (socket && socket === online.feedbackSocket && online.feedback.status !== "sending" &&
      (!online.code || online.resting) && !online.queued && !online.asking && !state.showOnline) {
    socket.close();                              // (its "close" event sets the connection to "off")
  }
  if (online.feedback.status !== "sending") online.feedbackSocket = null;
}

// Leave the room for good, and go back to the game on this device
function leaveRoom() {
  sendOnline({ type: "leave" });
  if (online.socket) online.socket.close();
  online.socket = null;
  online.connection = "off";
  exitRoom();
  render();
}

// Out of the room (you left, or it is gone): forget it, and if its game was on the table, go back
// to where you came from, your own table or the title screen. Returns true if its game was on the table.
// `keepSaved`: the room stays remembered in localStorage, which all tabs share, because
// another tab is playing in it now (and this one goes back to it if it is reloaded).
function exitRoom(keepSaved = false) {
  const wasPlaying = online.playing;
  if (keepSaved) online.code = online.token = null; else forgetRoom();
  online.hidden = online.reported = [];
  online.lobby = online.invite = null;
  online.playing = online.resting = online.returning = false;
  online.turnEndsAt = null;
  if (wasPlaying) restoreLocalGame();   // (ui_online.js)
  return wasPlaying;
}

// Open the online sheet with a problem on it (null: just the sheet)
function showOnlineError(key) {
  setOnlineOpen(true);                             // (ui_online.js; it clears an old error, so set ours after)
  online.error = key;
  render();
}

// Was this page in a room when it was last closed (a reload, the app killed in the
// background)? Then go back in. Called once at startup by start.js.
// `rest`: you had left its game for the title screen (restOnline), so only remember the seat.
function resumeRoom(rest = false) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(ROOM_STORAGE_KEY)); } catch (err) { /* none */ }
  if (!saved || typeof saved.code !== "string" || typeof saved.token !== "string" || !serverUrl()) return;
  online.code = saved.code;
  online.token = saved.token;
  online.hidden = Array.isArray(saved.hidden) ? saved.hidden.filter(id => typeof id === "string") : [];
  if (rest) { online.resting = true; render(); return; }
  online.returning = true;
  connectOnline();
}

function rememberRoom() {
  try { localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify({ code: online.code, token: online.token, hidden: online.hidden })); } catch (err) { /* fine */ }
}
function forgetRoom() {
  online.code = online.token = null;
  try { localStorage.removeItem(ROOM_STORAGE_KEY); } catch (err) { /* fine */ }
}

// Is the online game on the table paused? (everyone agreed; see server/room.js)
function onlinePaused() {
  return Boolean(online.playing && online.lobby && online.lobby.paused);
}

/* ---------------------------------------------------------
   What the server says
   --------------------------------------------------------- */
function handleServerMessage(m) {
  switch (m.type) {
    case "joined":
      online.code = m.code;
      online.token = m.token;
      online.error = null;
      online.asking = false;
      online.invite = null;                        // (back in our old room: it comes before the link's)
      rememberRoom();
      break;
    case "lobby":
      online.lobby = m;
      hideNames();
      // Straight back in after a reload: a game takes the title screen's place by itself (applyView);
      // with none to play in, show the room
      if (online.returning) {
        online.returning = false;
        if (home.open && !(m.started && m.people[m.you].playing)) setOnlineOpen(true);   // (ui_online.js)
      }
      break;
    case "view":
      // How long you have for this turn, as a time on this device's own clock (the two
      // clocks need not agree, so the server sends "milliseconds from now")
      online.turnEndsAt = m.turnLeft === null || m.turnLeft === undefined ? null : Date.now() + m.turnLeft;
      applyView(m.state);
      return;                                      // (applyView draws the table itself)
    case "react":
      if (online.seatIds && online.hidden.includes(online.seatIds[m.who])) return;
      online.reaction = { who: m.who, id: m.id, n: (online.reaction ? online.reaction.n : 0) + 1 };
      break;
    case "pong":
      online.lastPong = Date.now();
      return;                                      // (nothing to redraw)
    case "feedbackSent":
      feedbackAnswered("sent", null);
      break;
    case "reported":
      online.reported = [...online.reported, m.id];
      break;
    case "error":
      // About a feedback report: for the feedback sheet, not the online one
      if (typeof m.key === "string" && m.key.startsWith("feedback.err.")) {
        feedbackAnswered("failed", m.key);
        break;
      }
      online.error = m.key;
      online.asking = false;
      // Our room or seat is gone (the server restarted, the room was thrown away, the host
      // removed us): stop trying, and go back to the game on this device
      // (and if that ends a game on the table, the online sheet says what happened)
      if (ROOM_GONE_ERRORS.includes(m.key)) {
        const gone = online.code, invite = online.invite;     // (exitRoom clears both)
        const wasPlaying = exitRoom();
        // The page was opened from a link to a room (start.js): now show its join form. That our
        // old room is gone is only worth saying if it is the one the link leads to.
        if (invite) showOnlineError(invite === gone ? m.key : null);
        else if (wasPlaying) showOnlineError(m.key);
      } else if (m.key === "online.err.tooMany" && online.code) {
        // The server would not even look at our rejoin (too many from this address just now), so
        // we have no seat on this connection. Close it: the "close" event tries again, after
        // the longest wait.
        online.tries = RECONNECT_DELAYS_MS.length;
        online.socket.close();
      }
      break;
  }
  render();
}

// Put the server's view of the game into `state` and draw it
function applyView(view) {
  if (!online.playing) {
    // The first view: leave the game on this device (it is saved, see ui.js) for the online one
    online.overTable = !home.open;
    saveGame();                                    // (ui.js; it saves nothing once online.playing is true)
    if (home.open) closeHome();                    // (ui_home.js) ...or the title screen
    clearTimeout(state.timer);                     // no CPU of the local game may move from now on
    state.timer = null;
    online.playing = true;
    state.showOnline = false;                      // the sheet makes way for the table
  }
  const before = { phase: state.phase, deals: state.deals, status: JSON.stringify(state.status) };
  setDeckSize(view.deckSize);
  online.names = view.names;
  online.seatIds = null;                           // (hideNames looks them up again)
  for (const key of Object.keys(state)) {
    if (key in view && !VIEWER_FIELDS.includes(key) && key !== "status") state[key] = view[key];
  }
  // (a server from before games had their own rules sends none: it plays by the defaults, whatever
  // the game on this device was played by)
  state.rules = { ...DEFAULT_RULES, ...view.rules };
  state.seatRules = state.run = null;              // (a run is never online, and online everybody has the same rules)
  if (!view.pots) state.pots = Array(state.numPlayers).fill(0);     // (nor does an older server know of pots: The Pot is a charm)
  if (!view.guarded) state.guarded = Array.from({ length: state.numPlayers }, () => []);       // (...or of guarded discards)
  state.uncounted = false;                         // (there is no Undo online, so an online game always counts)
  hideNames();
  relinkCards();                                   // (game.js) cards that are the same card are the same object

  // The results panel opens when a round ends, as on one device, and otherwise stays the
  // way you left it (a view arrives every time anybody does anything)
  if (state.phase !== "roundOver") state.showResults = false;
  else if (before.phase !== "roundOver" || before.deals !== state.deals) state.showResults = true;
  if (state.currentPlayer !== 0 || state.phase !== "discard") state.closing = false;

  render();
  // setStatus (ui.js) also shows the toast of another player's draw, so only call it for news
  if (JSON.stringify(view.status) !== before.status) setStatus(...view.status);
}
