"use strict";

/* =========================================================
   server/protocol.js: would this change break apps that are already installed?
   ---------------------------------------------------------
   Usage:  node server/protocol.js            what changed since the list was last accepted
           node server/protocol.js --accept   it has been thought about: write the new list

   The web page and the server always go live together. An app from a store does not:
   its game files are as old as the version that somebody installed, and it plays on
   the newest server all the same. So what the two say to each other may grow, but what
   an old app relies on must not change or go.

   protocol.json lists what goes over the network: the messages and what the server reads in
   them, the moves and their arguments, every field of a view and of the list of people with its
   type, the allowed settings, and the texts the server refers to by key. The server
   tests (test.js) compare it with the code, and fail when something is different. Then decide:

     - An old app can live with it (a new text, which it shows as "The game goes on"; a new
       field that it does not know; a new move that it never makes): only --accept.
     - An old app would go wrong (a field or move that is gone, renamed or means something
       else; rules that it would work out differently): also raise PROTOCOL in net.js. Once
       the new version is in both stores, raise MIN_PROTOCOL in server.js to the same number:
       from then on older apps are told to update, and can still play on their own.

   The list cannot see a change of MEANING (the same field, used in another way), nor
   different results from rules.js, which a page also uses to show which closes are possible.
   ========================================================= */
const fs = require("fs");
const path = require("path");
const { loadGame } = require("../tools/harness");
const { viewFor } = require("./view");
const { Room, SETTING_CHOICES } = require("./room");

const LIST = path.join(__dirname, "protocol.json");
const ROOT = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");
// Every text in `source` that fits the pattern's first group, once each and in order
const findAll = (source, pattern) => [...new Set([...source.matchAll(pattern)].map(m => m[1]))].sort();
// Every field inside `value` with its type, as lines like "state.hands[][].suit: string". The items of a list
// count as one, and a field that is sometimes null gives two lines.
function shapeOf(value, name = "", lines = new Set()) {
  if (Array.isArray(value)) {
    if (!value.length) lines.add(`${name}[]`);
    for (const item of value) shapeOf(item, `${name}[]`, lines);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) shapeOf(item, name ? `${name}.${key}` : key, lines);
  } else {
    lines.add(`${name}: ${value === null ? "null" : typeof value}`);
  }
  return [...lines].sort();
}
// A piece of code on one line, without comments, to see whether it has changed
const oneLine = code => code.replace(/\/\/.*$/gm, "").replace(/\s+/g, " ").trim();

// What goes over the network now
function currentList() {
  const engine = ["rules.js", "game.js"].map(read).join("\n");            // (not run.js: a run is never online)
  const texts = new Set(findAll(read("i18n.js"), /^ {4}"([\w.]+)":/gm));
  const server = ["server/server.js", "server/room.js"].map(read).join("\n");

  // A view after a round that somebody closed with cards to lay off, so that every part of it is there
  const g = loadGame();
  g.setRandom(g.makeSeededRandom(1));
  g.state.layoffMode = "manual";
  let view = null;
  for (let tries = 0; !view && tries < 50; tries++) {
    g.newGame(1, { seats: ["human", "human"], names: ["A", "B"] });
    for (let move = 0; move < 400 && g.state.phase !== "roundOver"; move++) {
      const p = g.state.currentPlayer;
      g.runAction(p, "draw", ["deck"]);
      const [close] = g.closeOptions(p);
      const hand = g.state.hands[p];
      if (close) g.runAction(p, "close", [g.cardKey(hand[close.index])]);
      else g.runAction(p, "discard", [g.cardKey(hand.at(-1))]);
    }
    if (g.state.layoff && g.state.roundDetail) view = viewFor(g.state, 0, 40);
  }
  if (!view) throw new Error("no round ended with a lay-off: currentList() in server/protocol.js needs another seed");

  // What the host's page gets in a room, with every part of the list of people there at some moment:
  // somebody removed, and a question about pausing and one about the rules
  const lobbies = [];
  const socket = handler => ({ readyState: 1, send: handler, close() {} });
  const room = new Room("TEST", {});
  room.join("A", socket(text => { const m = JSON.parse(text); if (m.type === "lobby") lobbies.push(m); }), "a");
  room.join("B", socket(() => {}), "b");
  room.join("C", socket(() => {}), "c");
  room.remove(0, 2);
  room.start(0);
  room.pause(0);
  room.noPause(0);
  room.proposeRules(0, { ...room.settings, deckSize: 48 });
  room.close();

  // What the server reads in each message: the m.something in its `case` (server.js) or its line of ROOM_MESSAGES
  const source = read("server/server.js");
  const reads = {};
  const note = (type, code) => { reads[type] = findAll(code, /\bm\.(\w+)/g).filter(field => field !== "type").join(", "); };
  const switchCode = source.slice(source.indexOf("switch (m.type)"));
  for (const block of switchCode.split(/^ {8}(?=case ")/m).slice(1)) note(block.match(/"(\w+)"/)[1], block.split(/^ {6}\}/m)[0]);
  for (const line of source.match(/const ROOM_MESSAGES = \{([\s\S]*?)\n {2}\};/)[1].trim().split("\n")) note(line.match(/(\w+):/)[1], line);

  return {
    "page to server": reads,
    // (as they are written in the code; the two big ones, view and lobby, follow field by field)
    "server to page": [...server.matchAll(/\{ type: "\w+"[^}]*\}/g)].map(m => oneLine(m[0])).filter((text, i, all) => all.indexOf(text) === i).sort(),
    "close codes": findAll(server, /\.close\((\d{4}, "[^"]*")\)/g),
    moves: Object.fromEntries(Object.entries(g.ACTIONS).map(([name, action]) => [name, action.args.join(", ")])),
    view: shapeOf(view),
    lobby: shapeOf(lobbies).map(line => line.slice(3)),
    "allowed settings": Object.fromEntries(Object.entries(SETTING_CHOICES).map(([name, values]) => [name, values.map(String).join(", ")])),
    // (every text key that the engine mentions; those about a player have a .you and a .cpu form)
    texts: findAll(engine, /"(\w+(?:\.\w+)+)"/g).filter(key => texts.has(key) || texts.has(`${key}.you`)),
    "texts with data": [...engine.matchAll(/msg\("[\w.]+", \{[^}]*\}/g)].map(m => oneLine(m[0])).filter((text, i, all) => all.indexOf(text) === i).sort(),
    errors: findAll(server, /"((?:online|feedback)\.err\.\w+)"/g),
    reactions: g.REACTIONS,
  };
}

// The differences between the accepted list and the code, as lines to read ([] if there are none)
function changes(now = currentList(), before = JSON.parse(fs.readFileSync(LIST, "utf8"))) {
  const lines = [];
  for (const part of new Set([...Object.keys(before), ...Object.keys(now)])) {
    const entries = list => Array.isArray(list) ? list : Object.entries(list || {}).map(([name, args]) => `${name}(${args})`);
    const old = entries(before[part]), current = entries(now[part]);
    for (const entry of old) if (!current.includes(entry)) lines.push(`${part}: ${entry} is gone`);
    for (const entry of current) if (!old.includes(entry)) lines.push(`${part}: ${entry} is new`);
    // (a reaction goes over the network as its place in the list, so the order counts there)
    if (part === "reactions" && old.some((entry, i) => current[i] !== entry)) lines.push("reactions: in another order");
  }
  return lines;
}

if (require.main === module) {
  if (process.argv.includes("--accept")) {
    fs.writeFileSync(LIST, JSON.stringify(currentList(), null, 2) + "\n");
    console.log("wrote server/protocol.json");
  } else {
    console.log(changes().join("\n") || "nothing changed");
  }
}

module.exports = { changes, currentList };
