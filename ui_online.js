/* =========================================================
   ui_online.js: the screens for playing online with friends
   ---------------------------------------------------------
   Moved out of ui.js to keep that file shorter. It loads after ui.js because
   the wiring below uses ui.js's helpers (wirePanel, escapeHtml...) as soon as
   the file runs; render() in ui.js calls renderOnline(), renderReactions() and
   renderTitle() from here, but only later, once start.js has run.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   PLAYING ONLINE: the online sheet (create or join a room, the players in it)
   ---------------------------------------------------------
   The connection itself is in net.js (`online`, createRoom, joinRoom, leaveRoom);
   this part draws `online` and passes the clicks on. Once the host starts, views
   of the game arrive and the table shows the online game (applyView in net.js),
   while the game on this device waits, saved, until you leave the room.
   --------------------------------------------------------- */
const NAME_STORAGE_KEY = "chinchon-name";   // localStorage: your online nickname
// Settings that belong to the room in an online game, so they are locked while you play one
// (and Practice mode, which online games do not have)
const ROOM_SETTING_IDS = ["cpu-count", "cpu-mode", "deck-size", "deck-tip-btn",
                          "reshuffles", "reentries", "round-limit", "layoff", "practice", "new-game"];
const TURN_WARN_MS = 15000;      // the turn bar shows in the last this-many milliseconds of your time
const TURN_TICK_MS = 250;        // how often the turn bar's countdown is redrawn
const TURN_BUZZ_MS = 200;        // the buzz when your turn comes while the game is in the background
const REACTION_RISE = 32;        // how far above the sender's name a reaction starts, in pixels
const REACTION_SHOW_MS = 2500;   // how long a reaction stays by the seat of whoever sent it
// The room's rules: [setting, label key, how its value reads, its dropdown in Settings].
// The online sheet lists them in the lobby, and the create form and the host's form for
// changing them have a copy of each Settings dropdown (made by makeRulePicks); the time per
// turn has its own dropdown in the create form (#online-turn), since it is not one of your
// Settings. (`??` = "if null or undefined, use this instead")
const showLimit = v => v === null ? t("set.noLimit") : String(v);
const ROOM_RULES = [
  ["deckSize",      "set.deck",         v => t(`set.deck.${v}`),         "deck-size"],
  ["cpuMode",       "set.level",        v => t(`level.${v}`),            "cpu-mode"],
  ["maxReshuffles", "set.reshuffles",   showLimit,                       "reshuffles"],
  ["maxReentries",  "set.reentries",    showLimit,                       "reentries"],
  ["roundLimit",    "set.rounds",       showLimit,                       "round-limit"],
  ["layoffMode",    "set.layoff",       v => t(`set.layoff.${v}`),       "layoff"],
  ["turnLimit",     "online.turnLimit", v => t(`online.turn.${v ?? "none"}`), null],
];
// A dropdown's value as a setting: "none" is no limit (null), digits are a number ("40" -> 40),
// anything else stays text ("hard")
const optionValue = value => value === "none" ? null : /^\d+$/.test(value) ? Number(value) : value;

// Copies of the Settings dropdowns for a form, made once at startup. cloneNode(true)
// copies an element with everything inside it (the label, the dropdown and its options,
// with their data-i18n keys, so they switch language with the rest of the page). Each copy
// gets the id `prefix` + the original's ("online-deck-size"), so they never mix. The time
// per turn is copied from the create form's own dropdown, as `prefix` + "turn".
function makeRulePicks(boxId, prefix) {
  const box = document.getElementById(boxId);
  for (const [, , , id] of ROOM_RULES) {
    if (!id && prefix === "online-") continue;            // (the create form's own dropdown)
    const label = document.getElementById(id || "online-turn").closest("label").cloneNode(true);
    label.querySelector("select").id = rulePickId(prefix, id);
    label.htmlFor = rulePickId(prefix, id);               // (the `for` attribute)
    box.append(label);
    if (!id) continue;
    // ...and its explanation line, which the copy's (i) button opens
    const info = document.getElementById(`info-${id}`).cloneNode(true);
    info.id = `${prefix}info-${id}`;
    info.hidden = true;
    label.querySelector(".info-btn").setAttribute("aria-controls", info.id);
    label.querySelector(".info-btn").setAttribute("aria-expanded", "false");
    box.append(info);
  }
}
// The id of a form's dropdown for a rule (id: its dropdown in Settings; null for the time per turn)
const rulePickId = (prefix, id) => prefix + (id || "turn");
makeRulePicks("online-rule-picks", "online-");      // the create form
makeRulePicks("room-rule-picks", "room-");          // the host's form for changing the room's rules

// Set the create form's rules to your own Settings (each time the online sheet opens)
function fillRulePicks() {
  for (const [, , , id] of ROOM_RULES) {
    if (id) document.getElementById(`online-${id}`).value = document.getElementById(id).value;
  }
  syncSegments();                                     // (ui.js) the buttons drawn for some of them
}

// The rules chosen in a form, as the room's settings (the server checks each value)
function readRulePicks(prefix) {
  const settings = {};
  for (const [key, , , id] of ROOM_RULES) {
    settings[key] = optionValue(document.getElementById(rulePickId(prefix, id)).value);
  }
  return settings;
}

function setOnlineOpen(open) {
  if (open) {
    endTutorial();                            // (tutorial.js) going online starts from your own game
    if (online.resting) resumeOnline();       // (net.js) back to the room you left for the title screen
  }
  state.showOnline = open;
  if (!open) rulesFormOpen = false;           // (the host's form for new rules starts closed next time)
  if (open) {
    online.error = online.code ? online.error : null;   // a fresh start shows no old problem
    if (!online.code) fillRulePicks();
    warmUpServer();                                     // (net.js) a sleeping server starts waking up now
  }
  render();
}

function renderOnline() {
  const inRoom = Boolean(online.code);
  const chip = document.getElementById("online-chip");
  chip.hidden = !inRoom;
  if (inRoom) chip.textContent = t("online.chip", { code: online.code });
  document.getElementById("online-open").hidden = !serverUrl() || home.open;   // (the title screen has its own button)
  document.getElementById("conn-bar").hidden = online.connection !== "lost";
  // Your seat is played by a CPU while you are connected: your time for a turn ran out
  document.getElementById("away-bar").hidden = !(online.playing && state.seats[0] === "away");
  renderTurnBar();
  renderPauseBar();
  renderRulesAsk();
  for (const id of ROOM_SETTING_IDS) document.getElementById(id).disabled = online.playing;
  if (online.playing) {
    syncSettingDropdowns();                          // show the room's rules in the (locked) dropdowns
    document.getElementById("deck-tip").hidden = true;   // (its button is locked too)
  }

  document.getElementById("online-sheet").hidden = !state.showOnline;
  if (!state.showOnline) return;
  const error = document.getElementById("online-error");
  error.hidden = !online.error;
  error.textContent = online.error ? errorText(online.error) : "";
  document.getElementById("online-waking").hidden = !online.waking;
  document.getElementById("online-start").hidden = inRoom;
  document.getElementById("online-room").hidden = !inRoom;
  const busy = Boolean(online.queued || online.asking);   // a create or join is on its way
  document.getElementById("online-create").disabled = busy;
  document.getElementById("online-join").disabled = busy;
  if (!inRoom) return;

  const lobby = online.lobby;
  const isHost = Boolean(lobby) && lobby.you === lobby.host;
  document.getElementById("online-code-line").textContent = t("online.codeLine", { code: online.code });
  renderPeople(lobby, isHost);

  // The number of seats: the host may change it between games
  const between = lobby && (!lobby.started || lobby.gameOver);
  document.getElementById("online-seats-row").hidden = !(isHost && between);
  if (lobby) document.getElementById("online-seats").value = String(lobby.players);

  // What happens next
  const me = lobby && lobby.people[lobby.you];
  const host = lobby && lobby.people[lobby.host];
  document.getElementById("online-wait").textContent =
    !lobby || online.connection !== "open" ? t("online.connecting")
    : !lobby.started ? (isHost ? t("online.youStart") : t("online.waitHost", { name: personName(host) }))
    : !me.playing    ? t("online.waitNext")
    : lobby.gameOver ? t("online.gameOver")
    : lobby.paused   ? t("online.paused")
    :                  t("online.inGame");
  document.getElementById("online-startgame").hidden = !(isHost && !lobby.started);
  // Pause: during a game you play in, while nobody has asked yet (a request is answered in #pause-bar)
  document.getElementById("online-pause").hidden =
    !(lobby && lobby.started && !lobby.gameOver && me.playing && !lobby.paused && !lobby.pauseAsk);

  // The room's rules (a <dl>: pairs of <dt> name and <dd> value)
  const rules = document.getElementById("online-rules");
  rules.innerHTML = "";
  if (lobby) {
    for (const [key, label, show] of ROOM_RULES) {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = t(label);
      dd.textContent = show(lobby.settings[key]);
      rules.append(dt, dd);
    }
  }
  renderRulesForm(lobby, isHost);
}

/* ---------------------------------------------------------
   CHANGING THE RULES (see the top of server/room.js)
   ---------------------------------------------------------
   The host opens a form in the online sheet with the room's rules. Before the first
   game, what they choose is the room's at once. After that it is a request: everyone
   in the room sees it (with what would change) in #rules-bar under the table and in
   the sheet, and once all who are connected agree, the server deals a new game with
   the new rules (or, after a game, keeps them for the next one).
   --------------------------------------------------------- */
let rulesFormOpen = false;         // is the host's form open? (only this screen; not part of `state`)

function renderRulesForm(lobby, isHost) {
  // (no changes while a request is waiting for answers: the host may take it back first)
  const canChange = isHost && !lobby.rulesAsk;
  if (!canChange) rulesFormOpen = false;
  document.getElementById("online-change-rules").hidden = !canChange || rulesFormOpen;
  document.getElementById("online-rules-form").hidden = !rulesFormOpen;
  if (!rulesFormOpen) return;
  document.getElementById("online-rules-note").textContent =
    t(!lobby.started ? "online.rulesNoteLobby" : lobby.gameOver ? "online.rulesNoteNext" : "online.rulesNoteGame");
  document.getElementById("online-rules-send").textContent = t(lobby.started ? "online.rulesPropose" : "online.rulesApply");
}
// Opening the form sets its dropdowns to the room's rules (only then: redrawing must not
// undo what the host is choosing)
document.getElementById("online-change-rules").addEventListener("click", () => {
  for (const [key, , , id] of ROOM_RULES) {
    document.getElementById(rulePickId("room-", id)).value = limitToOption(online.lobby.settings[key]);
  }
  rulesFormOpen = true;
  render();
});
document.getElementById("online-rules-cancel").addEventListener("click", () => {
  rulesFormOpen = false;
  render();
});
// Sending closes the form; during a game the sheet too, so the host sees the request's bar
document.getElementById("online-rules-send").addEventListener("click", () => {
  proposeRules(readRulePicks("room-"));               // (net.js)
  rulesFormOpen = false;
  if (online.lobby && online.lobby.started) setOnlineOpen(false); else render();
});

// The request, in both of its boxes. Redrawn only when it changed, like the list of people
// (a view arrives every time anybody moves, and a rebuilt button would lose your tap).
function renderRulesAsk() {
  const lobby = online.lobby;
  const ask = online.code && lobby ? lobby.rulesAsk : null;
  for (const id of ["rules-bar", "online-rules-ask"]) {
    const box = document.getElementById(id);
    box.hidden = !ask;
    // (dataset.drawn is the element's data-drawn attribute: a handy place to keep a string)
    const drawn = ask ? JSON.stringify([ask, lobby.settings, lobby.gameOver, lobby.you, lobby.people, online.hidden, currentLang]) : "";
    if (box.dataset.drawn === drawn) continue;
    box.dataset.drawn = drawn;
    if (ask) fillRulesAsk(box, lobby);
  }
}

// What a box says: who asks (or that you wait for the others), each rule that would change,
// what happens then, and the buttons. Names are what people typed: textContent, never innerHTML.
function fillRulesAsk(box, lobby) {
  const ask = lobby.rulesAsk;
  const asker = lobby.people[ask.by];
  const agreed = ask.agreed.includes(lobby.you);
  const text = document.createElement("p");
  text.textContent = agreed ? t("online.rulesWait") : t("online.rulesAsk", { name: personName(asker) });
  const list = document.createElement("ul");
  for (const [key, label, show] of ROOM_RULES) {
    if (ask.settings[key] === lobby.settings[key]) continue;
    const li = document.createElement("li");
    li.textContent = t("online.ruleChange", { rule: t(label), from: show(lobby.settings[key]), to: show(ask.settings[key]) });
    list.appendChild(li);
  }
  const note = document.createElement("p");
  note.textContent = t(lobby.gameOver ? "online.rulesNext" : "online.rulesRestart");
  box.replaceChildren(text, list, note);              // (replaceChildren: empty the box, then add these)
  if (!agreed) box.appendChild(rulesButton("online.rulesYes", "", sendRulesYes));
  box.appendChild(rulesButton(ask.by === lobby.you ? "online.rulesTakeBack" : "online.rulesNo", "secondary", sendRulesNo));
}
function rulesButton(key, className, onClick) {
  const button = document.createElement("button");
  button.className = className;
  button.textContent = t(key);
  button.addEventListener("click", onClick);
  return button;
}

// The players in the room (names are what people typed, so textContent, never innerHTML),
// then the empty seats the CPUs take. The host gets Make host and Remove by the others, and below
// them whoever they removed, to let them back in. Everybody gets a "⋯" by the others, which
// unfolds Hide and Report.
// Redrawn only when something in it changed: views arrive all through a game, and a
// button rebuilt under your finger would lose your tap.
let peopleDrawn = null;            // what the list shows now (as JSON), to spot a change
let personOpen = null;             // the id of the person whose Hide and Report are unfolded, or null...
let reportAsked = false;           // ...and whether the question before a report shows there
// A person's name as you see it: what they typed, unless you have hidden them (net.js)
const personName = person => !person ? "" : isHidden(person) ? t("player.hidden") : person.name;
function renderPeople(lobby, isHost) {
  const drawn = JSON.stringify([lobby, currentLang, personOpen, reportAsked, online.hidden, online.reported]);
  if (drawn === peopleDrawn) return;
  peopleDrawn = drawn;
  const list = document.getElementById("online-people"), removed = document.getElementById("online-removed");
  const focused = focusedPersonButton(list, removed);
  list.innerHTML = "";
  if (!lobby) return;
  let present = 0;
  lobby.people.forEach((person, i) => {
    if (person.left) return;       // left for good: a CPU plays their seat until the next game
    present++;
    const tags = [i === lobby.you && t("online.you"), i === lobby.host && t("online.host"),
                  !person.connected && t("online.offline"),
                  lobby.started && !person.playing && t("online.nextGame"),
                  person.wins > 0 && plural("online.wins", person.wins)].filter(Boolean);
    const li = document.createElement("li");
    li.dataset.person = person.id;
    li.classList.toggle("offline", !person.connected);
    const name = document.createElement("span");
    name.textContent = personName(person) + (tags.length ? ` (${tags.join(", ")})` : "");
    li.appendChild(name);
    if (isHost && i !== lobby.you) {
      li.append(personButton("online.makeHost", () => makeHost(i)),
                personButton("online.remove", () => removePlayer(i)));
    }
    if (i !== lobby.you && person.id) addPersonTools(li, person);      // (an older server sends no ids)
    list.appendChild(li);
  });
  for (let i = present; i < lobby.players; i++) {
    const li = document.createElement("li");
    li.className = "cpu";
    li.textContent = t("online.cpuSeat");
    list.appendChild(li);
  }
  removed.hidden = !(lobby.removed && lobby.removed.length);
  removed.replaceChildren(...(lobby.removed || []).map(person => {     // (only the host is sent any)
    const li = document.createElement("li");
    li.dataset.person = person.id;
    li.append(t("online.wasRemoved", { name: personName(person) }), personButton("online.letIn", () => letBackIn(person.id)));
    addPersonTools(li, person);                                        // (to report them after removing them)
    return li;
  }));
  if (focused) focusPersonButton(focused, list, removed);
}

// The lists are built anew, and the button that had the keyboard's focus with them: whoever plays with a keyboard or a screen reader
// would start again at the top of the page. So note which button it was, and give the focus to the same one in the new list, or if that
// is gone (Report makes place for a question), to the "⋯" of the same person.
function focusedPersonButton(...lists) {
  const button = document.activeElement;
  if (!lists.some(list => list.contains(button)) || !button.dataset.key) return null;
  return { person: button.closest("li").dataset.person, key: button.dataset.key };
}
function focusPersonButton({ person, key }, ...lists) {
  const buttons = lists.flatMap(list => [...list.querySelectorAll("li")]).filter(li => li.dataset.person === person)
    .flatMap(li => [...li.querySelectorAll("button:enabled")]);
  (buttons.find(button => button.dataset.key === key) ?? buttons.find(button => button.dataset.key === "online.more"))?.focus();
}

// The "⋯" by another person's name and, when it is open, their Hide and Report under it
function addPersonTools(li, person) {
  const open = personOpen === person.id;
  const more = personButton("online.more", () => {
    personOpen = open ? null : person.id;
    reportAsked = false;
    render();
  });
  more.textContent = "⋯";
  more.setAttribute("aria-label", t("online.more", { name: personName(person) }));
  more.setAttribute("aria-expanded", String(open));
  li.append(more);
  if (!open) return;
  const tools = document.createElement("div");
  tools.className = "person-tools";
  const hidden = isHidden(person), reported = online.reported.includes(person.id);
  if (reportAsked && !reported) {
    const question = document.createElement("p");
    question.className = "online-note";
    question.textContent = t("online.reportAsk", { name: personName(person) });
    tools.append(question,
      personButton("online.reportSend", () => { reportAsked = false; reportPerson(person.id); }),       // (net.js)
      personButton("online.rulesCancel", () => { reportAsked = false; render(); }));
  } else {
    const report = personButton(reported ? "online.reported" : "online.report", () => { reportAsked = true; render(); });
    report.disabled = reported;
    tools.append(personButton(hidden ? "online.unhide" : "online.hide", () => hidePerson(person.id, !hidden)), report);
  }
  li.append(tools);
}
function personButton(key, onClick) {
  const button = document.createElement("button");
  button.className = "secondary small";
  button.dataset.key = key;                        // (which button it is, in every language: see focusedPersonButton)
  button.textContent = t(key);
  button.addEventListener("click", onClick);
  return button;
}

// "Ana 2 · Luis 1 · CPUs 0": the games won in this room, for the game-over banner
// (online only; "" otherwise). The CPUs are only listed if they play or have won.
function roomTally() {
  const lobby = online.lobby;
  if (!online.playing || !lobby) return "";
  const people = lobby.people.filter(person => person.playing && !person.left);
  const parts = people.map(person => `${personName(person)} ${person.wins}`);
  if (lobby.players > people.length || lobby.cpuWins > 0) parts.push(`${t("online.tallyCpus")} ${lobby.cpuWins}`);
  return parts.join(" · ");
}

// The bar under the table in the last seconds of your time for a turn
function renderTurnBar() {
  const left = online.playing && online.turnEndsAt !== null ? online.turnEndsAt - Date.now() : null;
  const bar = document.getElementById("turn-bar");
  bar.hidden = left === null || left > TURN_WARN_MS;
  if (!bar.hidden) bar.textContent = t("online.turnLeft", { n: Math.max(0, Math.ceil(left / 1000)) });
}
setInterval(renderTurnBar, TURN_TICK_MS);   // the countdown moves between renders too

// The bar under the table about pausing: a request from someone else (agree or say no),
// your own request or your yes waiting for the others (you can take it back), or the paused
// game (anyone may resume). Seat numbers in the lobby are the room's, like lobby.you.
function renderPauseBar() {
  const lobby = online.lobby;
  const me = lobby && lobby.people[lobby.you];
  const ask = online.playing && me && me.playing ? lobby.pauseAsk : null;
  const paused = onlinePaused() && me && me.playing;
  document.getElementById("pause-bar").hidden = !ask && !paused;
  if (!ask && !paused) return;
  const agreed = Boolean(ask) && ask.agreed.includes(lobby.you);
  const asker = ask && lobby.people[ask.by];
  // (textContent: the name is what that player typed, so it must never become HTML)
  document.getElementById("pause-text").textContent =
    paused ? t("online.paused")
    : agreed ? t("online.pauseWait")
    :          t("online.pauseAsk", { name: personName(asker) });
  document.getElementById("pause-yes").hidden = paused || agreed;
  document.getElementById("pause-no").hidden = paused;
  document.getElementById("pause-resume").hidden = !paused;
}
document.getElementById("pause-yes").addEventListener("click", () => sendPause());
document.getElementById("pause-no").addEventListener("click", () => sendNoPause());
document.getElementById("pause-resume").addEventListener("click", () => sendResume());
// Asking from the online sheet closes it, so you see the request's bar under the table
document.getElementById("online-pause").addEventListener("click", () => {
  sendPause();
  setOnlineOpen(false);
});

// ---- Reactions: the smiley button and the emoji by the seats ----
// A reaction shows by the seat of whoever sent it, then fades. Each seat shows one at
// a time (a new one replaces the last), so it never becomes a list.
let reactPickerOpen = false;       // is the row of emoji open?
let reactionShown = 0;             // online.reaction.n of the last reaction put on the table
function renderReactions() {
  const btn = document.getElementById("react-btn");
  btn.hidden = !online.playing;
  if (!online.playing) reactPickerOpen = false;
  btn.setAttribute("aria-expanded", String(reactPickerOpen));
  document.getElementById("react-picker").hidden = !reactPickerOpen;

  const r = online.reaction;
  if (!r || r.n === reactionShown) return;
  reactionShown = r.n;
  if (!online.playing || r.who >= state.numPlayers) return;
  const seat = document.getElementById(`seat-${r.who}`);
  const old = seat.querySelector(".reaction");
  if (old) old.remove();
  const bubble = document.createElement("div");
  bubble.className = "reaction";
  bubble.textContent = REACTIONS[r.id] || "";
  // Just above the name: a side seat is as tall as the table's middle, so its own top edge
  // can be far from the name. The seat across the table has no room above its name, so there
  // the reaction overlaps it instead of leaving the table.
  bubble.style.top = `${Math.max(-14, seat.querySelector(".seat-name").offsetTop - REACTION_RISE)}px`;
  seat.appendChild(bubble);
  setTimeout(() => bubble.remove(), REACTION_SHOW_MS);
}
// The emoji buttons, made once from REACTIONS (i18n.js)
REACTIONS.forEach((emoji, id) => {
  const button = document.createElement("button");
  button.className = "secondary icon";
  button.textContent = emoji;
  button.addEventListener("click", () => {
    sendReaction(id);                                  // (net.js)
    reactPickerOpen = false;
    render();
  });
  document.getElementById("react-picker").appendChild(button);
});
document.getElementById("react-btn").addEventListener("click", () => {
  reactPickerOpen = !reactPickerOpen;
  render();
});
document.getElementById("away-back").addEventListener("click", () => sendBack());
document.getElementById("online-seats").addEventListener("change", (e) => setRoomPlayers(Number(e.target.value)));

// The tab's title. Online, while the game is in the background and it is your move, it
// says so, so that you see it from another tab (and on the phone's list of open apps).
function renderTitle() {
  const yourMove = online.playing && !onlinePaused() && document.hidden && state.phase !== "roundOver" &&
                   state.currentPlayer === 0 && isHuman(0);
  document.title = yourMove ? t("online.titleTurn") : t("app.title");
}

// An error from the server as text. One that this page does not know (a newer server, an older app) gets a general text.
const errorText = key => t(key in STRINGS.en ? key : "online.err.unknown");                   // (i18n.js)

// The nickname typed in the sheet (remembered for next time), or null after saying what is wrong
function onlineName() {
  const name = document.getElementById("online-name").value.trim();
  try { localStorage.setItem(NAME_STORAGE_KEY, name); } catch (err) { /* fine */ }
  if (!name) { online.error = "online.err.badName"; render(); return null; }
  return name;
}

// The address that opens this game straight at the join form of the room, or null when the
// page was opened from a file (a file:// address means nothing on another device). From a store
// app and from the published game it is a link that the apps know too (LINK_SITE in net.js).
function roomLink() {
  if (NATIVE_APP || location.href.startsWith(SITE_URL)) return `${LINK_SITE}r/${online.code}`;
  if (location.protocol !== "http:" && location.protocol !== "https:") return null;
  const params = new URLSearchParams({ room: online.code });
  const server = askedServer();                        // (net.js) null except while testing
  if (server) params.set("server", server);
  return `${location.origin}${location.pathname}?${params}`;
}

// The room code in such a link, or null if it is none. (A link is text from anybody: take nothing from it but four letters.)
function roomInLink(url) {
  let link;
  try { link = new URL(url); } catch (err) { return null; }
  const found = link.origin === new URL(LINK_SITE).origin && link.pathname.match(/^\/r\/([a-z0-9]{4})\/?$/i);
  return found ? found[1].toUpperCase() : null;
}

// The store app was opened with a link (start.js): show the join form with its code. On a web page start.js does this with ?room=
function followLink(url) {
  const code = roomInLink(url);
  if (!code) return;
  if (code === online.code && (online.returning || (online.playing && !online.resting))) return;     // (you are there, or on your way)
  tutorialOffered = false;                                // (tutorial.js) first to your friends
  if (code !== online.code) document.getElementById("online-code").value = code;
  if (online.returning) { online.invite = code; return; }   // (the app has just started: first the room you were in, as on a web page)
  // You left the game of another room for the title screen, and your seat there is kept: opening the form would take you back to it
  if (online.resting && code !== online.code) { showThanks("online.err.inRoom"); return; }           // (ui_feedback.js)
  for (const [isOpen, close] of PANELS) if (isOpen()) close();                // (ui.js) nothing may cover the form
  if (state.showResults) {                                // ...nor the results of a round ("Round results" brings them back)
    if (revealing()) endReveal();                         // (effects.js) they were about to open
    setResultsOpen(false);                                // (ui.js)
  }
  showOnlineError(online.code && online.code !== code ? "online.err.inRoom" : null);                 // (net.js)
}

// "Play online" in Settings opens the online sheet (and closes Settings); so do "Play with
// friends" on the title screen and the room chip
function openOnlineSheet() {
  state.showSettings = false;
  setOnlineOpen(true);
}
document.getElementById("online-open").addEventListener("click", openOnlineSheet);
wirePanel("online-chip", "online-close", "online-sheet", setOnlineOpen, () => state.showOnline);

document.getElementById("online-create").addEventListener("click", () => {
  const name = onlineName();
  if (!name) return;
  // The rules chosen in the form (the server checks each value)
  // (...: copy in the fields of the rules read from the form)
  const settings = { players: Number(document.getElementById("online-players").value), ...readRulePicks("online-") };
  createRoom(name, settings);
});
document.getElementById("online-join").addEventListener("click", () => {
  const name = onlineName();
  if (!name) return;
  const code = document.getElementById("online-code").value.trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) { online.error = "online.err.badCode"; render(); return; }
  joinRoom(code, name);
});
// Enter in the code box joins
document.getElementById("online-code").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("online-join").click();
});
document.getElementById("online-startgame").addEventListener("click", () => sendOnline({ type: "start" }));
document.getElementById("online-leave").addEventListener("click", () => leaveRoom());

// Share the room: the phone's own share menu where there is one (navigator.share; Android's web view
// has none, so the store app asks the phone, see native.js), else copy the link. Both are promises (they finish later); .catch: the player closed the menu, fine.
document.getElementById("online-share").addEventListener("click", () => {
  const url = roomLink();
  const text = t("online.shareText", { code: online.code });
  const note = document.getElementById("online-shared");
  if (hasPlugin("Share")) {
    callPlugin("Share", "share", { title: t("app.title"), text, url }).catch(() => {});
  } else if (navigator.share) {
    navigator.share({ title: t("app.title"), text, url: url || undefined }).catch(() => {});
  } else if (url && navigator.clipboard) {
    navigator.clipboard.writeText(url)
      .then(() => { note.textContent = t("online.shared", { url }); note.hidden = false; })
      .catch(() => { note.textContent = url; note.hidden = false; });
  } else {
    note.textContent = url || text;        // nothing to share with: show it, to copy by hand
    note.hidden = false;
  }
});

// After an online game (exitRoom in net.js calls this): back to the game at your own table, if you
// went online from there, or else to the title screen
function restoreLocalGame() {
  if (online.overTable && loadGame()) {
    resumeTurn();
    syncSettingDropdowns();
  } else {
    openHome();                                        // (ui_home.js)
  }
}
