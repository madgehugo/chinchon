/* =========================================================
   i18n.js: English and Spanish text ("internationalisation", i18n for short)
   ---------------------------------------------------------
   Every sentence the player can see lives in STRINGS below, once per language.
   The rest of the code asks for text by KEY: t("btn.sort") gives "Sort hand" or
   "Ordenar mano", depending on the current language.

   The key rule for the whole project: `state` (game.js) never stores a finished
   sentence, only a key plus its data (see msg() below). The sentence is built when the
   page is drawn, so switching language and calling render() redraws everything,
   even a status line that was written a minute ago.

   This file never touches the page. ui.js does that (see applyStaticText there).
   It loads right after rules.js and may be used by every file after it.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   1. THE TEXT
   ---------------------------------------------------------
   Keys are "area.name". {braces} are placeholders filled in by t(). A key that
   exists in two forms, key.one and key.other, is a plural (see plural() below).
   Both languages must have exactly the same keys and placeholders;
   runTestsI18n() in tests.js checks that on every page load.
   --------------------------------------------------------- */
const STRINGS = {
  en: {
    "app.title": "Chinchón",
    "lang.label": "Language",

    // ---- Buttons ----
    "btn.sort": "Sort hand",
    "btn.close": "Close round",
    "btn.closeCancel": "Cancel closing",
    "btn.closeBest": "Close round ({n}\u00a0pts)",
    "btn.closeChinchon": "Close: CHINCHÓN!",
    "btn.next": "Next round",
    "btn.results": "Round results",
    "btn.hints": "Hints",
    "btn.scores": "Scores",
    "btn.sound": "Sound",
    "btn.settings": "Settings",
    "btn.newGame": "New game",
    "btn.reenter": "Re-enter",
    "btn.stayOut": "Stay out",
    "btn.hide": "Hide",
    "btn.layoffDone": "Done",

    // ---- Settings panel ----
    "set.group.game": "Game",
    "set.group.rules": "Rules",
    "set.group.app": "App",
    "set.sound.on": "On",
    "set.sound.off": "Off",
    "set.sortBy": "Sort by",
    "set.sort.number": "Number",
    "set.sort.suit": "Suit",
    "set.cpus": "CPUs",
    "set.level": "CPU level",
    "set.deck": "Deck",
    "set.deck.40": "40 cards",
    "set.deck.48": "48 cards",
    "set.reshuffles": "Reshuffles per round",
    "set.rounds": "Rounds per game",
    "set.reentries": "Re-entries per player",
    "set.noLimit": "No limit",
    "set.layoff": "Lay off leftovers",
    "set.layoff.auto": "Automatic",
    "set.layoff.manual": "Manual",
    "set.layoff.none": "Off",
    "set.deckTip": "With 4 players the 40-card deck runs out quickly. The 48-card deck means fewer reshuffles.",
    "set.deckTipBtn": "Use 48 cards",
    "set.info": "What does this mean?",
    "set.info.sort": "What the Sort hand button does: put your cards in order of number (handy for spotting groups) or by suit (handy for spotting runs). You can also drag cards to arrange them yourself.",
    "set.info.cpus": "How many CPU players sit at the table with you, 1 to 3. With more players the draw pile runs out sooner. Starts a new game.",
    "set.info.level": "How well the CPUs play. Easy often takes the wrong card or throws away a useful one, Medium sometimes does, Hard plays its best every turn. Mixed seats one CPU of each level. Takes effect at once.",
    "set.info.deck": "The Spanish deck has 40 cards: 1 to 7 and the figures 10, 11 and 12 in four suits. The 48-card deck adds the 8s and 9s, so there are more cards to go round with 3 or 4 players. Starts a new game.",
    "set.info.reshuffles": "When the draw pile is empty, the discard pile (all but its top card) is shuffled into a new one. This limits how often that may happen in one round. After the last one, drawing from the empty pile ends the round: nobody closes, and everyone scores their unmatched cards. Starts a new game.",
    "set.info.reentries": "Over 100 points you are out of the game. A re-entry lets you come back in, with the same total as the highest player still in. This is how many times each player may do that in one game. Starts a new game.",
    "set.info.rounds": "No limit: play until only one player is left. With a number: after that many rounds the lowest total wins (a tie plays one more round). Starts a new game.",
    "set.info.layoff": "After someone closes, the other players may put leftover cards onto the melds on the table (a fourth 5 on three 5s, a 7 on 4-5-6 of the same suit), so they no longer count. Automatic does this for you as well as possible, Manual lets you choose in the round results, Off turns the rule off. Starts a new game.",
    "set.keys": "Keys: 1-8 discard · D draw pile · T take discard · C close · S sort · Enter next round · H help",
    "level.easy": "Easy",
    "level.medium": "Medium",
    "level.hard": "Hard",
    "level.mixed": "Mixed",
    "level.tutorial": "Tutorial",

    // ---- Tutorial (tutorial.js): the coach's steps, the first-visit offer ----
    "tut.offer": "New to Chinchón? Learn the game in one short round.",
    "tut.start": "Start the tutorial",
    "tut.noThanks": "No thanks",
    "tut.helpButton": "Learn by playing: start the tutorial",
    "tut.step": "Tutorial · step {n} of {total}",
    "tut.next": "Next",
    "tut.skip": "Skip tutorial",
    "tut.playGame": "Start playing",
    "tut.backToGame": "Back to my game",
    "tut.welcome": "Welcome! In Chinchón you try to keep as few points in your hand as possible. Cards that form melds don't count, so each turn you draw one card and throw one away to build them.",
    "tut.hand": "These are your cards. Each counts its number in points; the figures 10, 11 and 12 count 10. Your 3, 4 and 5 of bastos are a run: 3 or more cards in a row of one suit. The coloured bar under them marks a meld.",
    "tut.take": "Your turn starts with a draw. The 7 on the discard pile goes with your two 7s: three cards of the same number are a group. Click the discard pile to take it.",
    "tut.take.touch": "Your turn starts with a draw. The 7 on the discard pile goes with your two 7s: three cards of the same number are a group. Tap the discard pile to take it.",
    "tut.discard": "Now you have 8 cards, so throw one away. Get rid of high cards that are in no meld: click the 12, worth 10 points.",
    "tut.discard.touch": "Now you have 8 cards, so throw one away. Get rid of high cards that are in no meld: tap the 12, worth 10 points.",
    "tut.cpu": "Now the CPU plays: it draws a card and throws one away. Watch the discard pile.",
    "tut.draw": "The CPU threw away an 11, which does not help you. When the discard is no use, draw from the face-down pile instead: click it.",
    "tut.draw.touch": "The CPU threw away an 11, which does not help you. When the discard is no use, draw from the face-down pile instead: tap it.",
    "tut.closeBtn": "You drew a 1. Only the 2 and the 1 are outside your melds: 3 points. With at least one meld and no more than 7 points left over, you may close the round. Press Close round.",
    "tut.closeWith": "To close you still throw away one card. Throw away the 2, so only the 1 is left: 1 point. (Closing with no cards left over at all scores −10.)",
    "tut.closeWith.touch": "To close you still throw away one card. Tap the 2, so only the 1 is left: 1 point. (Closing with no cards left over at all scores −10.)",
    "tut.results": "Round over! You score {you} and the CPU scores {cpu}: everyone adds the points of their leftover cards to their total. Over 100 you are out, and the last player in wins. Seven cards in one run, a Chinchón, wins at once. The Help (?) has every rule.",

    // ---- Table ----
    "player.you": "You",
    "player.cpu": "CPU {n}",
    "seat.away": "away (CPU playing)",

    // ---- Online play (net.js, the online sheet in ui.js; online.err.* come from the server) ----
    "online.open": "Play online with friends",
    "online.top": "Play with friends",              // the top-bar button (its words on wide screens, its name on phones)
    "online.title": "Play online",
    "online.intro": "Play with friends on their own phones or computers. One of you creates a room and shares its code. Empty seats are played by CPUs.",
    "online.name": "Your name",
    "online.createH": "Create a room",
    "online.players": "Players at the table",
    "online.rulesNote": "The rules start as your own Settings. Changes here are for this room only.",
    "online.create": "Create room",
    "online.joinH": "Join a room",
    "online.code": "Room code",
    "online.join": "Join",
    "online.share": "Share the link",
    "online.shared": "Link copied: {url}",
    "online.shareText": "Join my Chinchón game! Room {code}",
    "online.codeLine": "Room code: {code}",
    "online.chip": "Online · {code}",
    "online.you": "you",
    "online.host": "host",
    "online.offline": "not connected",
    "online.cpuSeat": "CPU (empty seat)",
    "online.waitHost": "Waiting for {name} to start the game.",
    "online.youStart": "Start when everyone is here. Empty seats are played by CPUs.",
    "online.inGame": "The game is on. Close this panel to play.",
    "online.connecting": "Connecting...",
    "online.lost": "Connection lost. Reconnecting...",
    "online.start": "Start game",
    "online.leave": "Leave room",
    "online.err.noServer": "Cannot reach the game server. Check your connection and try again.",
    "online.err.badMessage": "The server did not understand that.",
    "online.err.noRoom": "There is no room with that code (it may have ended).",
    "online.err.badName": "Type a name first (letters and numbers).",
    "online.err.badCode": "Type the 4-letter room code.",
    "online.err.notInRoom": "You are not in a room.",
    "online.err.inRoom": "You are already in a room. Leave it first.",
    "online.err.busy": "The server is full right now. Try again later.",
    "online.err.full": "That room is full.",
    "online.err.noSeat": "Your seat in that room is gone.",
    "online.err.notHost": "Only the player who created the room can start it.",
    "online.err.notStarted": "The game has not started yet.",
    "online.err.badMove": "That move was not understood.",
    "online.err.notOver": "The game is not over yet.",
    "online.err.server": "Something went wrong on the server.",
    "online.err.restart": "The game server restarted, so the online game ended.",
    "online.err.tooMany": "Too many tries. Wait a minute and try again.",
    "online.err.removed": "The host removed you from the room.",
    "online.err.elsewhere": "Your online game is now open in another tab or window. To play it here instead, reload this page.",
    "online.err.seatsTaken": "There are more people in the room than that.",
    "online.err.notNow": "That cannot be changed during a game.",
    "online.waking": "The game server is waking up. This can take up to a minute.",
    "online.turnLimit": "Time per turn",
    "online.turn.none": "No limit",
    "online.turn.30": "30 seconds",
    "online.turn.60": "1 minute",
    "online.turn.120": "2 minutes",
    "online.rulesH": "This room's rules",
    "online.nextGame": "plays from the next game",
    "online.waitNext": "A game is on. You will play from the next game, when someone presses New game.",
    "online.gameOver": "The game is over. Press New game on the results panel to play again.",
    "online.wins.one": "{n} win",
    "online.wins.other": "{n} wins",
    "online.remove": "Remove",
    "online.makeHost": "Make host",
    "online.tally": "Games won in this room: {tally}",
    "online.tallyCpus": "CPUs",
    "online.titleTurn": "● Your turn · Chinchón",
    "online.awayBar": "A CPU is playing for you.",
    "online.back": "I'm back",
    "online.turnLeft": "{n} s left, then a CPU plays for you",
    "online.react": "Send a reaction",
    "online.pause": "Pause the game",
    "online.pauseAsk": "{name} wants to pause the game.",
    "online.pauseWait": "Waiting for everyone to agree to pause...",
    "online.pauseYes": "Pause",
    "online.pauseNo": "Keep playing",
    "online.paused": "The game is paused.",
    "online.resume": "Resume",
    "online.changeRules": "Change the rules",
    "online.rulesCancel": "Cancel",
    "online.rulesApply": "Use these rules",
    "online.rulesPropose": "Ask the others",
    "online.rulesNoteLobby": "The game will start with these rules.",
    "online.rulesNoteGame": "Everyone in the room must agree. Then the game in progress ends and a new one starts with these rules.",
    "online.rulesNoteNext": "Everyone in the room must agree. Then the next game uses these rules.",
    "online.rulesAsk": "{name} wants to change the rules:",
    "online.rulesWait": "Waiting for everyone to agree to the new rules...",
    "online.ruleChange": "{rule}: {from} → {to}",
    "online.rulesRestart": "If everyone agrees, this game ends and a new one starts.",
    "online.rulesNext": "If everyone agrees, the next game uses them.",
    "online.rulesYes": "Agree",
    "online.rulesNo": "Keep the old rules",
    "online.rulesTakeBack": "Take it back",
    "fb.open": "Report a bug or send an idea",
    "fb.title": "Feedback",
    "fb.intro": "Found a bug, or have an idea for the game? Tell the developer here.",
    "fb.kind": "About",
    "fb.kind.bug": "A bug",
    "fb.kind.idea": "An idea",
    "fb.kind.other": "Something else",
    "fb.text": "What happened, or what would you like?",
    "fb.contact": "Your email, if you would like an answer (optional)",
    "fb.details": "Also sent with a bug report",
    "fb.detailsNote": "Your device, browser and screen size, the language, the game's settings and where the game is. No cards and no names.",
    "fb.send": "Send",
    "fb.sending": "Sending...",
    "fb.thanks": "Thank you! Your message has been sent.",
    "fb.count": "{n} / {max}",
    "feedback.err.bad": "That message could not be sent. Write something (at most 1000 characters) and try again.",
    "feedback.err.tooMany": "You have sent several messages already. Try again in an hour.",
    "feedback.err.failed": "The message could not be delivered. Try again later.",
    "res.waitingFor": "Waiting for {names}",
    "pile.draw": "Draw pile",
    "pile.discard": "Discard pile",
    "pile.count.one": "{n} card",
    "pile.count.other": "{n} cards",
    "pile.reshuffles": "Reshuffles left: {n}",
    "pile.endsRound": "Drawing here ends the round",
    "seat.score": "{name} · {n} pts",

    // ---- Cards ----
    "suit.oros": "oros",
    "suit.copas": "copas",
    "suit.espadas": "espadas",
    "suit.bastos": "bastos",
    "card.fig.10": "Sota",
    "card.fig.11": "Caballo",
    "card.fig.12": "Rey",
    "card.title": "{value} of {suit}{fig}",
    "card.closeChinchon": " - close with CHINCHÓN!",
    "card.closeScore": " - close and score {n}",
    "card.laidBy": " - laid off by {who}",
    "meld.run": "Run",
    "meld.group": "Group",

    // ---- Scoreboard ----
    "board.round": "Round {n} (out above {limit} points)",
    // the short round label in the top bar
    "top.round": "Round {n}",
    "top.roundOf": "Round {n} of {max}",
    "top.tieBreak": "Round {n} · tie-break",
    "board.roundOf": "Round {n} of {max} (out above {limit} points)",
    "board.tieBreak": "Round {n}: tie-break (out above {limit} points)",
    "board.player": "Player",
    "board.total": "Total",
    "board.last": "Last round",
    "board.status": "Status",
    "board.in": "in",
    "board.out": "OUT",
    "stats.title": "Your record",
    "stats.none": "Nothing yet. Your finished rounds and games against the CPUs on this device will show here.",
    "stats.level": "CPUs",
    "stats.won": "Games won",
    "stats.rounds": "Rounds",
    "stats.avg": "Avg pts",
    "stats.best": "Best",
    "stats.closes": "Rounds you closed: {n} (with −10: {perfect}; Chinchón: {chinchons})",
    "stats.reset": "Reset record",
    "stats.resetAsk": "Clear your record on this device?",
    "stats.resetYes": "Clear",
    "stats.resetNo": "Keep",

    // ---- Status line ----
    // Messages with .you / .cpu forms name a player ({who}): the .you form is what that player
    // reads, the .cpu form what everyone else reads (another human online, or a CPU). The form is
    // picked when the message is shown (messageKey below), so game.js only stores who it is about.
    // .touch: the same prompts for touch screens ("tap" instead of "click"; see statusText in ui.js)
    "msg.turn.you": "Your turn: draw a card.",
    "msg.turn.cpu": "{who} is playing...",
    "msg.turnDeckDone.you": "The draw pile is used up: take the discard, or click the empty pile to end the round.",
    "msg.turnDeckDone.cpu": "{who} is playing...",
    "msg.tookDiscard.you": "Discard a card.",
    "msg.tookDiscard.cpu": "{who} took {card} from the discard pile...",
    "msg.drewDeck.you": "Discard a card.",
    "msg.drewDeck.cpu": "{who} drew from the draw pile...",
    "msg.discardOrClose": "Discard a card or close.",
    "msg.closing": "Choose the card to close with.",
    "msg.turnDeckDone.you.touch": "The draw pile is used up: take the discard, or tap the empty pile to end the round.",
    "msg.mayReenter.you": "You may re-enter below.",
    "msg.mayReenter.cpu": "{who} is out and may re-enter: waiting for their answer.",
    "msg.layoff.you": "Lay off: in the round results, click one of your leftover cards, then the meld to put it on (click a card you laid off to take it back). Press Done when you have finished.",
    "msg.layoff.you.touch": "Lay off: in the round results, tap one of your leftover cards, then the meld to put it on (tap a card you laid off to take it back). Press Done when you have finished.",
    "msg.layoff.cpu": "Waiting for {who} to lay off their cards...",
    "msg.layoffNoFit": "{card} does not fit on that meld.",
    "msg.pressNext": "Press Next round.",
    "msg.gameOver": "Game over! {winner} ({reason}).",

    // ---- How a round ended (the .you / .cpu variants fix the verb for "You" vs "CPU 1") ----
    "sum.stalemate": "Stalemate: the deck ran out too many times and nobody closed.",
    "sum.closed.you": "You closed the round.",
    "sum.closed.cpu": "{who} closed the round.",
    "sum.chinchon.you": "You made CHINCHÓN!",
    "sum.chinchon.cpu": "{who} made CHINCHÓN!",
    "sum.points": "Round points: {list}.",
    "sum.chinchonWord": "Chinchón",
    "notice.out": "Out (over {limit}): {names}.",
    "notice.reentered": "Re-entered at {score}: {names}.",
    "notice.tieBreak": "Tied for the lowest total ({score}): {names}. One more round decides.",
    "win.you": "You win",
    "win.cpu": "{who} wins",
    "reason.chinchon": "Chinchón!",
    "reason.allOut": "everyone went over the limit, lowest total wins",
    "reason.lastStanding": "last player standing",
    "reason.roundLimit": "lowest total after the last round",

    // ---- Confirmation bars ----
    "confirm.deck": "Switch to the {n}-card deck? This starts a new game.",
    "confirm.rules": "Change this rule? This starts a new game.",
    "confirm.cpus.one": "Play against {n} CPU? This starts a new game.",
    "confirm.cpus.other": "Play against {n} CPUs? This starts a new game.",
    "confirm.yes": "Start new game",
    "confirm.no": "Keep playing",
    "reentry.text.one": "You are out of the game. Re-enter with {n} point?",
    "reentry.text.other": "You are out of the game. Re-enter with {n} points?",
    "reentry.left": "(Re-entries left: {n}.)",

    // ---- Hints panel ----
    "hint.title": "Your hand analysis",
    "hint.canClose": "Can close",
    "hint.no": "No",
    "hint.notYet": "Not yet (everyone plays one turn first)",
    "hint.notPlaying": "You are not playing this round.",
    "hint.yes": "Yes (would score {n})",
    "hint.yesChinchon": "Yes: CHINCHÓN!",
    "hint.yesDiscard": "Yes: discard {discard} (would score {n})",
    "hint.yesDiscardChinchon": "Yes: discard {discard} for CHINCHÓN!",

    // ---- Suggest a move, in the Hints panel (suggestMove in ai.js); {pick} and {other} are cards ----
    "advice.btn": "Suggest a move",
    "advice.takeChinchon": "Take the {pick}: it gives you a CHINCHÓN!",
    "advice.take": "Take the {pick}. It leaves you with {n}\u00a0pts; a card from the draw pile would leave you with about {avg}.",
    "advice.deck": "Draw from the pile. On average it leaves you with about {avg}\u00a0pts; the {pick} would leave you with {n}.",
    "advice.deckChinchon": "Draw from the pile: the right card would give you a CHINCHÓN.",
    "advice.lastTake": "Take the {pick}. It leaves you with {n}\u00a0pts, and drawing from the empty pile would end the round.",
    "advice.lastStop": "End the round by drawing from the empty pile: the {pick} would not lower your points.",
    "advice.throw": "Discard the {pick}. It leaves you with {n}\u00a0pts, and about {avg} after your next draw.",
    "advice.throwNotOther": "Discard the {pick}. Without the {other} you would have fewer points now, but more on average after your next draw.",
    "advice.throwChinchon": "Discard the {pick}: you are then one card away from a CHINCHÓN.",
    "advice.throwLast": "Discard the {pick}. The draw pile is running out, so keep as few points as you can ({n}\u00a0pts).",
    "advice.close": "Close with the {pick}: you score {n}. Waiting gives the others time to improve their hands.",
    "advice.closePerfect": "Close with the {pick}: no cards are left over, so you score {n}.",
    "advice.closeChinchon": "Close with the {pick}: CHINCHÓN!",
    "advice.overLimit": "(You could close, but it would put you over {limit} points.)",

    // ---- Round results panel ----
    "res.title": "Round {n}: {headline}",
    "res.head.stalemate": "Stalemate: nobody closed",
    "res.head.closed.you": "You closed the round",
    "res.head.closed.cpu": "{who} closed the round",
    "res.head.chinchon.you": "You made CHINCHÓN!",
    "res.head.chinchon.cpu": "{who} made CHINCHÓN!",
    "res.badgeClosed": "closed",
    "res.badgeOut": "out",
    "res.total": "total {n}",
    "res.chinchon": "Chinchón!",
    "res.leftover": "Left over: {n} pts",
    "res.laidOff": "Laid off: {n} pts",
    "res.noticeWin.you": "You win the game!",
    "res.noticeWin.cpu": "{who} wins the game!",
    "res.gameOver": "Game over",
    "res.standings": "Final standings",

    // ---- Help panel (the ? button) ----
    "btn.help": "Help",
    "btn.closeHelp": "Close",
    "help.title": "How to play",
    "help.aim.h": "The aim",
    "help.aim.p": "Chinchón is played in rounds. In each round you try to arrange your cards into melds and get rid of the cards that do not fit. When a round ends, every player adds the points of their unmatched cards to their total. Go over 100 points and you are out. The last player still in wins (or, with a round limit, the lowest total).",
    "help.cards.h": "The cards",
    "help.cards.p1": "The Spanish deck has four suits: oros (coins), copas (cups), espadas (swords) and bastos (clubs). Each suit has the numbers 1-7 and the figures 10 (sota), 11 (caballo) and 12 (rey): 40 cards. The 48-card deck adds the 8s and 9s.",
    "help.cards.p2": "Points: a card counts its number, and the figures count 10. Low points are good.",
    "help.turn.h": "Your turn",
    "help.turn.li1": "Take one card: the top of the draw pile (face down) or the top of the discard pile (face up). The pile you can take from pulses.",
    "help.turn.li2": "Then discard one card by tapping or clicking it, or close the round (see Closing).",
    "help.turn.li3": "Drag a card to move it within your hand. Sort hand orders the hand by number or by suit.",
    "help.turn.li4": "Each player starts with seven cards. The CPUs play in turn after you: watch what they take and what they throw away.",
    "help.melds.h": "Melds",
    "help.melds.li1": "Group: 3 or 4 cards of the same number, such as three 5s.",
    "help.melds.li2": "Run: 3 or more cards in a row of one suit, such as 4-5-6 of copas. Runs follow the deck: with 40 cards, 7-10-11 is a run (there are no 8s or 9s); with 48 cards, 7-8-9 is. The 12 does not connect back to the 1.",
    "help.melds.li3": "A card can be part of only one meld. There are no jokers.",
    "help.close.h": "Closing",
    "help.close.p": "Instead of a normal discard you may close the round, if the cards you keep have at least one meld and no more than 7 points in unmatched cards.",
    "help.close.li1": "Press Close round, then choose the highlighted card to discard. Press the button again to cancel.",
    "help.close.li2": "Nobody may close in the first lap of a round: every player still in must have played one turn first.",
    "help.close.li3": "When someone closes, every player scores the points of their unmatched cards, the closer too.",
    "help.close.li4": "Close with no unmatched cards at all and you score -10 for the round.",
    "help.close.li5": "Laying off (a setting): after a close, the other players take turns, clockwise from the closer, to add leftover cards to anyone's melds: the 4th card of a group, or the next card at either end of a run. Laid-off cards no longer count. Not after a close with -10.",
    "help.chinchon.h": "Chinchón",
    "help.chinchon.p": "A Chinchón is all seven of your cards in one run of a single suit, such as 1 to 7 of oros. Closing with a Chinchón wins the whole game at once.",
    "help.scores.h": "Scores, elimination and re-entry",
    "help.scores.li1": "Totals carry over from round to round. A player whose total goes over 100 is out.",
    "help.scores.li2": "A player who is out may re-enter with the highest total among the players still in. The re-entries setting limits how often.",
    "help.scores.li3": "The game ends with a Chinchón, when only one player is left in, or after the last round when there is a round limit (the lowest total wins; a tie means one more round).",
    "help.scores.li4": "The Scores panel also keeps your record against the CPUs on this device: games won, rounds, average and best round points, by CPU level. Online games and the tutorial do not count.",
    "help.deck.h": "When the draw pile runs out",
    "help.deck.p": "The discard pile, all but its top card, is shuffled into a new draw pile. The reshuffles setting limits how often this can happen in a round, and the number left is shown under the pile. Once none are left, drawing from the empty pile ends the round with no closer and everyone scores their unmatched cards. Taking the top discard instead keeps the round going.",
    "help.settings.h": "Settings (the sliders button at the top)",
    "help.settings.li1": "Sort by: whether Sort hand orders your cards by number or by suit.",
    "help.settings.li2": "CPUs: play against 1, 2 or 3 CPU players. Starts a new game.",
    "help.settings.li3": "CPU level: Easy makes many mistakes, Medium a few, Hard none. Mixed gives one CPU of each level. Takes effect straight away.",
    "help.settings.li5": "Deck: 40 cards, or 48 with the 8s and 9s (handy with more players). Starts a new game.",
    "help.settings.li6": "Reshuffles per round: how many times the draw pile may be refilled in a round. Starts a new game.",
    "help.settings.li7": "Re-entries per player: how many times each player may come back after going out. Starts a new game.",
    "help.settings.li8": "Rounds per game: with no limit you play until one player is left; otherwise the lowest total after the last round wins. Starts a new game.",
    "help.settings.li9": "Language: English or Spanish. On your first visit it follows your browser's language.",
    "help.settings.li10": "Lay off leftovers: Automatic places your leftover cards on the table's melds as well as possible, Manual lets you place them yourself in the round results, Off turns the rule off. The CPUs always lay off when it is on. Starts a new game.",
    "help.settings.p": "Your settings and language are remembered on this device. Report a bug or send an idea, in Settings and at the bottom of this help, sends the developer a message (it needs an internet connection).",
    "help.online.h": "Playing online",
    "help.online.p1": "Press Play with friends at the top (on a phone, the button with two people), or Play online with friends in Settings. One player creates a room and shares its code or link, and the others join with it. That player chooses the room's rules (deck, CPUs and so on) when creating it, and CPUs play any empty seats.",
    "help.online.p2": "If your connection drops, the game waits 30 seconds for you, then a CPU plays your seat until you are back: open the game again and you return to your seat. If the room has a time per turn and yours runs out, a CPU plays for you until you press I'm back. The next round starts once everyone has pressed Next round. The smiley button sends the table a quick reaction. To take a break, press Pause the game in the room panel: the game stops once everyone at the table agrees, and anyone can resume it. Leave room takes you back to your own game on this device.",
    "help.screen.h": "Hints, results and other help",
    "help.screen.li1": "Hints (the light-bulb button at the top): shows the melds in your hand, your unmatched points and whether you can close (and with which discard). Your melds get coloured bars (a striped bar marks a card that fits either meld) and the Close button shows your best score. Suggest a move, in the same panel, tells you what the Hard CPU would do in your place, and why (not in online games). Leave Hints off for the full challenge.",
    "help.screen.li2": "Round results: after each round, every hand is shown split into melds and leftover cards. Hide it to look at the table; the Round results button opens it again.",
    "help.screen.li3": "Turn cues: the player whose turn it is has a gold name, and dots show while a CPU is thinking. The card you just drew has a small gold dot.",
    "help.screen.li4": "New game, in Settings, starts over at any time. When you are out, a bar under the table asks whether you want to re-enter.",
    "help.screen.li5": "Scores (the podium button at the top): every total, the points of the last round, and who is still in.",
    "help.screen.li6": "Sound (the speaker button at the top, or Settings on a phone): turns the card sounds and jingles on or off. They start after your first tap or click.",
    "help.keys": "Keyboard: 1-8 discard that card · D draw pile · T take the discard · C close · S sort · Enter next round · H help · Escape close this panel.",
  },

  es: {
    "app.title": "Chinchón",
    "lang.label": "Idioma",

    // ---- Buttons ----
    "btn.sort": "Ordenar mano",
    "btn.close": "Cerrar ronda",
    "btn.closeCancel": "Cancelar cierre",
    "btn.closeBest": "Cerrar ronda ({n}\u00a0pts)",
    "btn.closeChinchon": "Cerrar: ¡CHINCHÓN!",
    "btn.next": "Siguiente ronda",
    "btn.results": "Resultados de la ronda",
    "btn.hints": "Pistas",
    "btn.scores": "Puntuaciones",
    "btn.sound": "Sonido",
    "btn.settings": "Ajustes",
    "btn.newGame": "Nueva partida",
    "btn.reenter": "Volver a entrar",
    "btn.stayOut": "Seguir fuera",
    "btn.hide": "Ocultar",
    "btn.layoffDone": "Listo",

    // ---- Settings panel ----
    "set.group.game": "Partida",
    "set.group.rules": "Reglas",
    "set.group.app": "Aplicación",
    "set.sound.on": "Sí",
    "set.sound.off": "No",
    "set.sortBy": "Ordenar por",
    "set.sort.number": "Número",
    "set.sort.suit": "Palo",
    "set.cpus": "CPU",
    "set.level": "Dificultad",
    "set.deck": "Baraja",
    "set.deck.40": "40 cartas",
    "set.deck.48": "48 cartas",
    "set.reshuffles": "Barajadas por ronda",
    "set.rounds": "Rondas por partida",
    "set.reentries": "Reenganches por jugador",
    "set.noLimit": "Sin límite",
    "set.layoff": "Colocar sueltas",
    "set.layoff.auto": "Automático",
    "set.layoff.manual": "Manual",
    "set.layoff.none": "No",
    "set.deckTip": "Con 4 jugadores la baraja de 40 cartas se agota enseguida. Con la de 48 hay que barajar menos veces.",
    "set.deckTipBtn": "Usar 48 cartas",
    "set.info": "¿Qué significa?",
    "set.info.sort": "Lo que hace el botón Ordenar mano: pone tus cartas por orden de número (útil para ver grupos) o por palo (útil para ver escaleras). También puedes arrastrar las cartas para colocarlas a tu gusto.",
    "set.info.cpus": "Cuántos jugadores de la CPU se sientan contigo a la mesa, de 1 a 3. Con más jugadores el mazo se acaba antes. Empieza una partida nueva.",
    "set.info.level": "Lo bien que juegan las CPU. Fácil a menudo coge la carta equivocada o tira una que le servía, Medio a veces, Difícil juega lo mejor que sabe en cada turno. Mixto pone una CPU de cada nivel. Se aplica al momento.",
    "set.info.deck": "La baraja española tiene 40 cartas: del 1 al 7 y las figuras 10, 11 y 12 en cuatro palos. La de 48 cartas añade los 8 y los 9, así que hay más cartas para 3 o 4 jugadores. Empieza una partida nueva.",
    "set.info.reshuffles": "Cuando el mazo se acaba, los descartes (menos la carta de arriba) se barajan para formar uno nuevo. Esto limita cuántas veces puede pasar en una ronda. Después de la última, robar del mazo vacío termina la ronda: nadie cierra y cada uno anota sus cartas sueltas. Empieza una partida nueva.",
    "set.info.reentries": "Con más de 100 puntos quedas fuera de la partida. Un reenganche te deja volver a entrar, con el mismo total que el jugador más alto que sigue dentro. Es cuántas veces puede hacerlo cada jugador en una partida. Empieza una partida nueva.",
    "set.info.rounds": "Sin límite: se juega hasta que queda un solo jugador. Con un número: tras esas rondas gana el total más bajo (si hay empate, se juega una ronda más). Empieza una partida nueva.",
    "set.info.layoff": "Cuando alguien cierra, los demás pueden colocar sus cartas sueltas en las combinaciones de la mesa (un cuarto 5 en tres 5, un 7 en 4-5-6 del mismo palo), y así dejan de contar. Automático lo hace por ti lo mejor posible, Manual te deja elegir en los resultados de la ronda, No desactiva la regla. Empieza una partida nueva.",
    "set.keys": "Teclado: 1-8 descartar · D mazo · T coger descarte · C cerrar · S ordenar · Intro siguiente ronda · H ayuda",
    "level.easy": "Fácil",
    "level.medium": "Medio",
    "level.hard": "Difícil",
    "level.mixed": "Mixto",
    "level.tutorial": "Tutorial",

    // ---- Tutorial (tutorial.js): the coach's steps, the first-visit offer ----
    "tut.offer": "¿Nuevo en el Chinchón? Aprende a jugar en una ronda corta.",
    "tut.start": "Empezar el tutorial",
    "tut.noThanks": "No, gracias",
    "tut.helpButton": "Aprende jugando: empieza el tutorial",
    "tut.step": "Tutorial · paso {n} de {total}",
    "tut.next": "Siguiente",
    "tut.skip": "Saltar el tutorial",
    "tut.playGame": "Empezar a jugar",
    "tut.backToGame": "Volver a mi partida",
    "tut.welcome": "¡Hola! En el Chinchón intentas quedarte con los menos puntos posibles en la mano. Las cartas que forman combinaciones no cuentan, así que en cada turno robas una carta y tiras otra para formarlas.",
    "tut.hand": "Estas son tus cartas. Cada una vale su número en puntos; las figuras 10, 11 y 12 valen 10. Tu 3, 4 y 5 de bastos son una escalera: 3 o más cartas seguidas del mismo palo. La barra de color debajo marca una combinación.",
    "tut.take": "Tu turno empieza robando. El 7 del montón de descartes va con tus dos 7: tres cartas del mismo número son un grupo. Haz clic en el montón de descartes para cogerlo.",
    "tut.take.touch": "Tu turno empieza robando. El 7 del montón de descartes va con tus dos 7: tres cartas del mismo número son un grupo. Toca el montón de descartes para cogerlo.",
    "tut.discard": "Ahora tienes 8 cartas, así que tira una. Deshazte de las cartas altas que no están en ninguna combinación: haz clic en el 12, que vale 10 puntos.",
    "tut.discard.touch": "Ahora tienes 8 cartas, así que tira una. Deshazte de las cartas altas que no están en ninguna combinación: toca el 12, que vale 10 puntos.",
    "tut.cpu": "Ahora juega la CPU: roba una carta y tira otra. Fíjate en el montón de descartes.",
    "tut.draw": "La CPU ha tirado un 11, que no te sirve. Cuando el descarte no te sirve, roba del mazo boca abajo: haz clic en él.",
    "tut.draw.touch": "La CPU ha tirado un 11, que no te sirve. Cuando el descarte no te sirve, roba del mazo boca abajo: tócalo.",
    "tut.closeBtn": "Has robado un 1. Solo el 2 y el 1 quedan fuera de tus combinaciones: 3 puntos. Con al menos una combinación y no más de 7 puntos sueltos, puedes cerrar la ronda. Pulsa Cerrar ronda.",
    "tut.closeWith": "Para cerrar también tiras una carta. Tira el 2, para que solo quede el 1: 1 punto. (Cerrar sin ninguna carta suelta vale −10.)",
    "tut.closeWith.touch": "Para cerrar también tiras una carta. Toca el 2, para que solo quede el 1: 1 punto. (Cerrar sin ninguna carta suelta vale −10.)",
    "tut.results": "¡Fin de la ronda! Tú sumas {you} y la CPU suma {cpu}: cada uno añade a su total los puntos de sus cartas sueltas. Con más de 100 quedas fuera, y gana el último que queda. Siete cartas en una sola escalera, un Chinchón, gana al momento. La Ayuda (?) tiene todas las reglas.",

    // ---- Table ----
    "player.you": "Tú",
    "player.cpu": "CPU {n}",
    "seat.away": "ausente (juega la CPU)",

    // ---- Jugar en línea ----
    "online.open": "Jugar en línea con amigos",
    "online.top": "Jugar con amigos",
    "online.title": "Jugar en línea",
    "online.intro": "Juega con amigos, cada uno en su teléfono u ordenador. Uno crea una sala y comparte su código. Los asientos libres los juega la CPU.",
    "online.name": "Tu nombre",
    "online.createH": "Crear una sala",
    "online.players": "Jugadores en la mesa",
    "online.rulesNote": "Las reglas empiezan como tus Ajustes. Lo que cambies aquí es solo para esta sala.",
    "online.create": "Crear sala",
    "online.joinH": "Unirse a una sala",
    "online.code": "Código de la sala",
    "online.join": "Unirse",
    "online.share": "Compartir el enlace",
    "online.shared": "Enlace copiado: {url}",
    "online.shareText": "¡Únete a mi partida de Chinchón! Sala {code}",
    "online.codeLine": "Código de la sala: {code}",
    "online.chip": "En línea · {code}",
    "online.you": "tú",
    "online.host": "creó la sala",
    "online.offline": "sin conexión",
    "online.cpuSeat": "CPU (asiento libre)",
    "online.waitHost": "Esperando a que {name} empiece la partida.",
    "online.youStart": "Empieza cuando estén todos. Los asientos libres los juega la CPU.",
    "online.inGame": "La partida está en marcha. Cierra este panel para jugar.",
    "online.connecting": "Conectando...",
    "online.lost": "Se perdió la conexión. Reconectando...",
    "online.start": "Empezar partida",
    "online.leave": "Salir de la sala",
    "online.err.noServer": "No se puede conectar con el servidor del juego. Revisa tu conexión e inténtalo de nuevo.",
    "online.err.badMessage": "El servidor no entendió el mensaje.",
    "online.err.noRoom": "No hay ninguna sala con ese código (quizá ya terminó).",
    "online.err.badName": "Escribe primero un nombre (letras y números).",
    "online.err.badCode": "Escribe el código de 4 letras de la sala.",
    "online.err.notInRoom": "No estás en ninguna sala.",
    "online.err.inRoom": "Ya estás en una sala. Sal de ella primero.",
    "online.err.busy": "El servidor está lleno ahora mismo. Inténtalo más tarde.",
    "online.err.full": "Esa sala está llena.",
    "online.err.noSeat": "Tu asiento en esa sala ya no existe.",
    "online.err.notHost": "Solo quien creó la sala puede empezar la partida.",
    "online.err.notStarted": "La partida aún no ha empezado.",
    "online.err.badMove": "No se entendió esa jugada.",
    "online.err.notOver": "La partida aún no ha terminado.",
    "online.err.server": "Algo falló en el servidor.",
    "online.err.restart": "El servidor del juego se reinició, así que la partida en línea terminó.",
    "online.err.tooMany": "Demasiados intentos. Espera un minuto y vuelve a probar.",
    "online.err.removed": "Quien creó la sala te ha sacado de ella.",
    "online.err.elsewhere": "Tu partida en línea está abierta ahora en otra pestaña o ventana. Para jugarla aquí, recarga esta página.",
    "online.err.seatsTaken": "Ya hay más personas que eso en la sala.",
    "online.err.notNow": "Eso no se puede cambiar durante una partida.",
    "online.waking": "El servidor del juego se está despertando. Puede tardar hasta un minuto.",
    "online.turnLimit": "Tiempo por turno",
    "online.turn.none": "Sin límite",
    "online.turn.30": "30 segundos",
    "online.turn.60": "1 minuto",
    "online.turn.120": "2 minutos",
    "online.rulesH": "Reglas de esta sala",
    "online.nextGame": "juega desde la próxima partida",
    "online.waitNext": "Hay una partida en marcha. Jugarás desde la próxima, cuando alguien pulse Nueva partida.",
    "online.gameOver": "La partida terminó. Pulsa Nueva partida en el panel de resultados para jugar otra.",
    "online.wins.one": "{n} victoria",
    "online.wins.other": "{n} victorias",
    "online.remove": "Sacar",
    "online.makeHost": "Pasarle la sala",
    "online.tally": "Partidas ganadas en esta sala: {tally}",
    "online.tallyCpus": "CPU",
    "online.titleTurn": "● Tu turno · Chinchón",
    "online.awayBar": "La CPU está jugando por ti.",
    "online.back": "Ya estoy",
    "online.turnLeft": "Quedan {n} s; luego la CPU juega por ti",
    "online.react": "Enviar una reacción",
    "online.pause": "Pausar la partida",
    "online.pauseAsk": "{name} quiere pausar la partida.",
    "online.pauseWait": "Esperando a que todos acepten la pausa...",
    "online.pauseYes": "Pausar",
    "online.pauseNo": "Seguir jugando",
    "online.paused": "La partida está en pausa.",
    "online.resume": "Continuar",
    "online.changeRules": "Cambiar las reglas",
    "online.rulesCancel": "Cancelar",
    "online.rulesApply": "Usar estas reglas",
    "online.rulesPropose": "Preguntar a los demás",
    "online.rulesNoteLobby": "La partida empezará con estas reglas.",
    "online.rulesNoteGame": "Todos los de la sala tienen que aceptar. Entonces la partida en curso termina y empieza otra con estas reglas.",
    "online.rulesNoteNext": "Todos los de la sala tienen que aceptar. Entonces la próxima partida usará estas reglas.",
    "online.rulesAsk": "{name} quiere cambiar las reglas:",
    "online.rulesWait": "Esperando a que todos acepten las nuevas reglas...",
    "online.ruleChange": "{rule}: {from} → {to}",
    "online.rulesRestart": "Si todos aceptan, esta partida termina y empieza otra.",
    "online.rulesNext": "Si todos aceptan, la próxima partida las usará.",
    "online.rulesYes": "Aceptar",
    "online.rulesNo": "Mantener las reglas",
    "online.rulesTakeBack": "Retirar",
    "fb.open": "Informar de un error o enviar una idea",
    "fb.title": "Comentarios",
    "fb.intro": "¿Has encontrado un error o tienes una idea para el juego? Cuéntaselo aquí al desarrollador.",
    "fb.kind": "Tema",
    "fb.kind.bug": "Un error",
    "fb.kind.idea": "Una idea",
    "fb.kind.other": "Otra cosa",
    "fb.text": "¿Qué ha pasado, o qué te gustaría?",
    "fb.contact": "Tu correo, si quieres una respuesta (opcional)",
    "fb.details": "También se envía con un informe de error",
    "fb.detailsNote": "Tu dispositivo, navegador y tamaño de pantalla, el idioma, los ajustes de la partida y en qué punto está. Ni cartas ni nombres.",
    "fb.send": "Enviar",
    "fb.sending": "Enviando...",
    "fb.thanks": "¡Gracias! Tu mensaje se ha enviado.",
    "fb.count": "{n} / {max}",
    "feedback.err.bad": "No se pudo enviar ese mensaje. Escribe algo (como mucho 1000 caracteres) y vuelve a intentarlo.",
    "feedback.err.tooMany": "Ya has enviado varios mensajes. Vuelve a intentarlo dentro de una hora.",
    "feedback.err.failed": "No se pudo entregar el mensaje. Inténtalo más tarde.",
    "res.waitingFor": "Esperando a {names}",
    "pile.draw": "Mazo",
    "pile.discard": "Descartes",
    "pile.count.one": "{n} carta",
    "pile.count.other": "{n} cartas",
    "pile.reshuffles": "Barajadas restantes: {n}",
    "pile.endsRound": "Robar aquí termina la ronda",
    "seat.score": "{name} · {n} pts",

    // ---- Cards ----
    "suit.oros": "oros",
    "suit.copas": "copas",
    "suit.espadas": "espadas",
    "suit.bastos": "bastos",
    "card.fig.10": "Sota",
    "card.fig.11": "Caballo",
    "card.fig.12": "Rey",
    "card.title": "{value} de {suit}{fig}",
    "card.closeChinchon": " - cerrar con CHINCHÓN",
    "card.closeScore": " - cerrar y anotar {n}",
    "card.laidBy": " - colocada por {who}",
    "meld.run": "Escalera",
    "meld.group": "Grupo",

    // ---- Scoreboard ----
    "board.round": "Ronda {n} (eliminado al superar {limit} puntos)",
    "top.round": "Ronda {n}",
    "top.roundOf": "Ronda {n} de {max}",
    "top.tieBreak": "Ronda {n} · desempate",
    "board.roundOf": "Ronda {n} de {max} (eliminado al superar {limit} puntos)",
    "board.tieBreak": "Ronda {n}: desempate (eliminado al superar {limit} puntos)",
    "board.player": "Jugador",
    "board.total": "Total",
    "board.last": "Última ronda",
    "board.status": "Estado",
    "board.in": "en juego",
    "board.out": "ELIMINADO",
    "stats.title": "Tu historial",
    "stats.none": "Aún nada. Aquí aparecerán tus rondas y partidas terminadas contra la CPU en este dispositivo.",
    "stats.level": "CPU",
    "stats.won": "Ganadas",
    "stats.rounds": "Rondas",
    "stats.avg": "Media",
    "stats.best": "Mejor",
    "stats.closes": "Rondas que cerraste: {n} (con −10: {perfect}; Chinchón: {chinchons})",
    "stats.reset": "Borrar historial",
    "stats.resetAsk": "¿Borrar tu historial en este dispositivo?",
    "stats.resetYes": "Borrar",
    "stats.resetNo": "Conservar",

    // ---- Status line ----
    "msg.turn.you": "Tu turno: coge una carta.",
    "msg.turn.cpu": "{who} está jugando...",
    "msg.turnDeckDone.you": "El mazo se agotó: coge el descarte, o haz clic en el mazo vacío para terminar la ronda.",
    "msg.turnDeckDone.cpu": "{who} está jugando...",
    "msg.tookDiscard.you": "Descarta una carta.",
    "msg.tookDiscard.cpu": "{who} tomó {card} de los descartes...",
    "msg.drewDeck.you": "Descarta una carta.",
    "msg.drewDeck.cpu": "{who} tomó una carta del mazo...",
    "msg.discardOrClose": "Descarta una carta o cierra.",
    "msg.closing": "Elige la carta con la que cierras.",
    "msg.turnDeckDone.you.touch": "El mazo se agotó: coge el descarte, o toca el mazo vacío para terminar la ronda.",
    "msg.mayReenter.you": "Puedes volver a entrar más abajo.",
    "msg.mayReenter.cpu": "{who} quedó fuera y puede volver a entrar: esperando su respuesta.",
    "msg.layoff.you": "Colocar: en los resultados de la ronda, haz clic en una de tus cartas sueltas y luego en la combinación donde ponerla (haz clic en una carta que colocaste para recuperarla). Pulsa Listo cuando termines.",
    "msg.layoff.you.touch": "Colocar: en los resultados de la ronda, toca una de tus cartas sueltas y luego la combinación donde ponerla (toca una carta que colocaste para recuperarla). Pulsa Listo cuando termines.",
    "msg.layoff.cpu": "Esperando a que {who} coloque sus cartas...",
    "msg.layoffNoFit": "{card} no encaja en esa combinación.",
    "msg.pressNext": "Presiona Siguiente ronda.",
    "msg.gameOver": "¡Fin de la partida! {winner} ({reason}).",

    // ---- How a round ended ----
    "sum.stalemate": "Ronda bloqueada: el mazo se agotó demasiadas veces y nadie cerró.",
    "sum.closed.you": "Cerraste la ronda.",
    "sum.closed.cpu": "{who} cerró la ronda.",
    "sum.chinchon.you": "¡Hiciste CHINCHÓN!",
    "sum.chinchon.cpu": "¡{who} hizo CHINCHÓN!",
    "sum.points": "Puntos de la ronda: {list}.",
    "sum.chinchonWord": "Chinchón",
    "notice.out": "Eliminados (más de {limit}): {names}.",
    "notice.reentered": "Volvieron a entrar con {score}: {names}.",
    "notice.tieBreak": "Empate en el total más bajo ({score}): {names}. Una ronda más decide.",
    "win.you": "Ganaste",
    "win.cpu": "{who} ganó",
    "reason.chinchon": "¡Chinchón!",
    "reason.allOut": "todos superaron el límite; gana el total más bajo",
    "reason.lastStanding": "último jugador en pie",
    "reason.roundLimit": "total más bajo tras la última ronda",

    // ---- Confirmation bars ----
    "confirm.deck": "¿Cambiar a la baraja de {n} cartas? Esto inicia una nueva partida.",
    "confirm.rules": "¿Cambiar esta regla? Esto inicia una nueva partida.",
    "confirm.cpus.one": "¿Jugar contra {n} CPU? Esto inicia una nueva partida.",
    "confirm.cpus.other": "¿Jugar contra {n} CPU? Esto inicia una nueva partida.",
    "confirm.yes": "Iniciar nueva partida",
    "confirm.no": "Seguir jugando",
    "reentry.text.one": "Estás eliminado. ¿Volver a entrar con {n} punto?",
    "reentry.text.other": "Estás eliminado. ¿Volver a entrar con {n} puntos?",
    "reentry.left": "(Reenganches restantes: {n}.)",

    // ---- Hints panel ----
    "hint.title": "Análisis de tu mano",
    "hint.canClose": "Puedes cerrar",
    "hint.no": "No",
    "hint.notYet": "Todavía no (primero todos juegan un turno)",
    "hint.notPlaying": "No juegas esta ronda.",
    "hint.yes": "Sí (anotarías {n})",
    "hint.yesChinchon": "Sí: ¡CHINCHÓN!",
    "hint.yesDiscard": "Sí: descarta {discard} (anotarías {n})",
    "hint.yesDiscardChinchon": "Sí: descarta {discard} para hacer ¡CHINCHÓN!",

    // ---- Suggest a move, in the Hints panel ----
    "advice.btn": "Sugerir jugada",
    "advice.takeChinchon": "Coge el {pick}: ¡te da CHINCHÓN!",
    "advice.take": "Coge el {pick}. Te deja con {n}\u00a0pts; una carta del mazo te dejaría con unos {avg}.",
    "advice.deck": "Roba del mazo. De media te deja con unos {avg}\u00a0pts; el {pick} te dejaría con {n}.",
    "advice.deckChinchon": "Roba del mazo: con la carta justa harías CHINCHÓN.",
    "advice.lastTake": "Coge el {pick}. Te deja con {n}\u00a0pts, y robar del mazo vacío terminaría la ronda.",
    "advice.lastStop": "Termina la ronda robando del mazo vacío: el {pick} no te bajaría los puntos.",
    "advice.throw": "Descarta el {pick}. Te deja con {n}\u00a0pts, y con unos {avg} tras tu próximo robo.",
    "advice.throwNotOther": "Descarta el {pick}. Sin el {other} tendrías menos puntos ahora, pero más de media tras tu próximo robo.",
    "advice.throwChinchon": "Descarta el {pick}: te quedas a una carta de CHINCHÓN.",
    "advice.throwLast": "Descarta el {pick}. El mazo se está acabando, así que quédate con los menos puntos posibles ({n}\u00a0pts).",
    "advice.close": "Cierra con el {pick}: anotas {n}. Si esperas, los demás pueden mejorar su mano.",
    "advice.closePerfect": "Cierra con el {pick}: no te sobra ninguna carta, así que anotas {n}.",
    "advice.closeChinchon": "Cierra con el {pick}: ¡CHINCHÓN!",
    "advice.overLimit": "(Podrías cerrar, pero pasarías de {limit} puntos.)",

    // ---- Round results panel ----
    "res.title": "Ronda {n}: {headline}",
    "res.head.stalemate": "Ronda bloqueada: nadie cerró",
    "res.head.closed.you": "Cerraste la ronda",
    "res.head.closed.cpu": "{who} cerró la ronda",
    "res.head.chinchon.you": "¡Hiciste CHINCHÓN!",
    "res.head.chinchon.cpu": "¡{who} hizo CHINCHÓN!",
    "res.badgeClosed": "cerró",
    "res.badgeOut": "eliminado",
    "res.total": "total {n}",
    "res.chinchon": "¡Chinchón!",
    "res.leftover": "Sueltas: {n} pts",
    "res.laidOff": "Colocadas: {n} pts",
    "res.noticeWin.you": "¡Ganaste la partida!",
    "res.noticeWin.cpu": "¡{who} ganó la partida!",
    "res.gameOver": "Partida terminada",
    "res.standings": "Clasificación final",

    // ---- Help panel (the ? button) ----
    "btn.help": "Ayuda",
    "btn.closeHelp": "Cerrar",
    "help.title": "Cómo se juega",
    "help.aim.h": "El objetivo",
    "help.aim.p": "El Chinchón se juega por rondas. En cada ronda intentas combinar tus cartas y deshacerte de las que no encajan. Al terminar la ronda, cada jugador suma a su total los puntos de sus cartas sueltas. Quien supera los 100 puntos queda eliminado. Gana el último jugador que sigue en juego (o, con un límite de rondas, el total más bajo).",
    "help.cards.h": "Las cartas",
    "help.cards.p1": "La baraja española tiene cuatro palos: oros, copas, espadas y bastos. Cada palo tiene los números del 1 al 7 y las figuras 10 (sota), 11 (caballo) y 12 (rey): 40 cartas. La baraja de 48 cartas añade los 8 y los 9.",
    "help.cards.p2": "Puntos: cada carta vale su número y las figuras valen 10. Cuantos menos puntos, mejor.",
    "help.turn.h": "Tu turno",
    "help.turn.li1": "Coge una carta: la de arriba del mazo (boca abajo) o la de arriba de los descartes (boca arriba). El montón del que puedes coger se ilumina.",
    "help.turn.li2": "Después descarta una carta tocándola o haciendo clic en ella, o cierra la ronda (ver Cerrar).",
    "help.turn.li3": "Arrastra una carta para moverla dentro de tu mano. Ordenar mano ordena las cartas por número o por palo.",
    "help.turn.li4": "Cada jugador empieza con siete cartas. Las CPU juegan por turnos después de ti: fíjate en lo que cogen y en lo que descartan.",
    "help.melds.h": "Combinaciones",
    "help.melds.li1": "Grupo: 3 o 4 cartas del mismo número, por ejemplo tres 5.",
    "help.melds.li2": "Escalera: 3 o más cartas seguidas del mismo palo, por ejemplo 4-5-6 de copas. Las escaleras siguen la baraja: con 40 cartas, 7-10-11 es escalera (no hay 8 ni 9); con 48 cartas, lo es 7-8-9. El 12 no enlaza con el 1.",
    "help.melds.li3": "Cada carta solo puede formar parte de una combinación. No hay comodines.",
    "help.close.h": "Cerrar",
    "help.close.p": "En lugar de un descarte normal puedes cerrar la ronda, si las cartas que te quedan tienen al menos una combinación y no más de 7 puntos en cartas sueltas.",
    "help.close.li1": "Pulsa Cerrar ronda y elige la carta resaltada que quieres descartar. Pulsa el botón otra vez para cancelar.",
    "help.close.li2": "Nadie puede cerrar en la primera vuelta de una ronda: todos los jugadores en juego deben haber jugado un turno antes.",
    "help.close.li3": "Cuando alguien cierra, cada jugador anota los puntos de sus cartas sueltas, también quien cierra.",
    "help.close.li4": "Si cierras sin ninguna carta suelta, anotas -10 en esa ronda.",
    "help.close.li5": "Colocar cartas (una opción): tras un cierre, los demás jugadores, por turnos desde quien cerró, pueden añadir sus cartas sueltas a las combinaciones de cualquiera: la 4ª carta de un grupo, o la siguiente carta en un extremo de una escalera. Las cartas colocadas ya no cuentan. No se puede si se cerró con -10.",
    "help.chinchon.h": "Chinchón",
    "help.chinchon.p": "Un Chinchón son tus siete cartas en una sola escalera del mismo palo, por ejemplo del 1 al 7 de oros. Cerrar con Chinchón gana la partida entera de golpe.",
    "help.scores.h": "Puntuación, eliminación y reenganche",
    "help.scores.li1": "Los totales se acumulan de una ronda a otra. Quien supera los 100 puntos queda eliminado.",
    "help.scores.li2": "Un jugador eliminado puede volver a entrar con el total más alto de los jugadores que siguen en juego. La opción de reenganches limita cuántas veces.",
    "help.scores.li3": "La partida termina con un Chinchón, cuando solo queda un jugador en juego o, si hay límite de rondas, tras la última ronda (gana el total más bajo; si hay empate, se juega una ronda más).",
    "help.scores.li4": "El panel de puntuación también guarda tu historial contra la CPU en este dispositivo: partidas ganadas, rondas y la media y la mejor puntuación por ronda, por nivel de la CPU. Las partidas en línea y el tutorial no cuentan.",
    "help.deck.h": "Cuando se acaba el mazo",
    "help.deck.p": "Los descartes, menos la carta de arriba, se barajan para formar un mazo nuevo. La opción de barajadas limita cuántas veces puede pasar en una ronda, y las que quedan se muestran bajo el mazo. Cuando no quedan, robar del mazo vacío termina la ronda sin que nadie cierre y cada uno anota sus cartas sueltas. Coger la carta de arriba de los descartes mantiene la ronda en marcha.",
    "help.settings.h": "Ajustes (el botón de controles, arriba)",
    "help.settings.li1": "Ordenar por: si Ordenar mano ordena tus cartas por número o por palo.",
    "help.settings.li2": "CPU: juega contra 1, 2 o 3 jugadores de la CPU. Empieza una partida nueva.",
    "help.settings.li3": "Dificultad: Fácil comete muchos errores, Medio algunos y Difícil ninguno. Mixto pone una CPU de cada nivel. Se aplica al momento.",
    "help.settings.li5": "Baraja: 40 cartas, o 48 con los 8 y los 9 (útil con más jugadores). Empieza una partida nueva.",
    "help.settings.li6": "Barajadas por ronda: cuántas veces se puede rehacer el mazo en una ronda. Empieza una partida nueva.",
    "help.settings.li7": "Reenganches por jugador: cuántas veces puede volver cada jugador tras ser eliminado. Empieza una partida nueva.",
    "help.settings.li8": "Rondas por partida: sin límite se juega hasta que queda un solo jugador; si no, gana el total más bajo tras la última ronda. Empieza una partida nueva.",
    "help.settings.li9": "Idioma: inglés o español. En tu primera visita se usa el idioma de tu navegador.",
    "help.settings.li10": "Colocar sueltas: Automático coloca tus cartas sueltas en las combinaciones de la mesa lo mejor posible, Manual te deja colocarlas tú en los resultados de la ronda, No desactiva la regla. Si está activada, las CPU siempre colocan. Empieza una partida nueva.",
    "help.settings.p": "Tus ajustes y tu idioma se guardan en este dispositivo. Informar de un error o enviar una idea, en Ajustes y al final de esta ayuda, envía un mensaje al desarrollador (necesita conexión a internet).",
    "help.online.h": "Jugar en línea",
    "help.online.p1": "Pulsa Jugar con amigos, arriba (en un teléfono, el botón con dos personas), o Jugar en línea con amigos en Ajustes. Un jugador crea una sala y comparte su código o enlace, y los demás se unen con él. Ese jugador elige las reglas de la sala (mazo, CPU, etc.) al crearla, y la CPU juega los asientos libres.",
    "help.online.p2": "Si se corta tu conexión, la partida te espera 30 segundos y luego la CPU juega por ti hasta que vuelvas: abre el juego otra vez y vuelves a tu asiento. Si la sala tiene tiempo por turno y se te acaba, la CPU juega por ti hasta que pulses Ya estoy. La siguiente ronda empieza cuando todos han pulsado Siguiente ronda. El botón de la carita envía a la mesa una reacción rápida. Para hacer un descanso, pulsa Pausar la partida en el panel de la sala: la partida se detiene cuando todos en la mesa están de acuerdo, y cualquiera puede continuarla. Salir de la sala te devuelve a tu propia partida en este dispositivo.",
    "help.screen.h": "Pistas, resultados y otras ayudas",
    "help.screen.li1": "Pistas (el botón de la bombilla, arriba): muestra las combinaciones de tu mano, tus puntos sueltos y si puedes cerrar (y con qué descarte). Tus combinaciones llevan barras de color (una barra a rayas marca una carta que sirve para las dos combinaciones) y el botón Cerrar muestra tu mejor puntuación. Sugerir jugada, en el mismo panel, te dice qué haría la CPU difícil en tu lugar, y por qué (no en partidas en línea). Deja las Pistas apagadas para el reto completo.",
    "help.screen.li2": "Resultados de la ronda: tras cada ronda se muestra cada mano separada en combinaciones y cartas sueltas. Ocúltalos para ver la mesa; el botón Resultados de la ronda los vuelve a abrir.",
    "help.screen.li3": "Avisos de turno: el jugador al que le toca tiene el nombre en dorado, y unos puntos aparecen mientras una CPU piensa. La carta que acabas de robar lleva un puntito dorado.",
    "help.screen.li4": "Nueva partida, en Ajustes, empieza de nuevo en cualquier momento. Cuando estás eliminado, una barra bajo la mesa te pregunta si quieres volver a entrar.",
    "help.screen.li5": "Puntuaciones (el botón del podio, arriba): todos los totales, los puntos de la última ronda y quién sigue en juego.",
    "help.screen.li6": "Sonido (el botón del altavoz, arriba, o Ajustes en un teléfono): activa o quita los sonidos de las cartas y las melodías. Empiezan tras tu primer toque o clic.",
    "help.keys": "Teclado: 1-8 descartar esa carta · D mazo · T coger descarte · C cerrar · S ordenar · Intro siguiente ronda · H ayuda · Esc cerrar este panel.",
  },
};

// The reactions players can send each other in an online game (the smiley button). Emoji
// are the same in every language, so a reaction never needs translating, and since nobody
// can type their own there is nothing to check. Over the network a reaction is just its
// position in this list (server/room.js checks the number).
const REACTIONS = ["😭", "👏", "😂", "😱", "👀", "🔥", "😜", "😴"];

const LANGUAGES  = Object.keys(STRINGS);   // ["en", "es"]
const LANG_STORAGE_KEY = "chinchon-lang";  // where the choice is remembered (localStorage)

/* ---------------------------------------------------------
   2. THE CURRENT LANGUAGE
   --------------------------------------------------------- */

// Saved choice first, else the browser's language, else English.
// localStorage can throw (private windows, blocked site data, file:// in some
// browsers) and does not exist in Node, so every use sits inside try/catch.
function detectLanguage() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (LANGUAGES.includes(saved)) return saved;
  } catch (err) { /* no storage: fall through */ }
  const browser = (typeof navigator !== "undefined" && navigator.language) || "en";
  const code = browser.slice(0, 2).toLowerCase();    // "es-MX" -> "es"
  return LANGUAGES.includes(code) ? code : "en";
}

let currentLang = detectLanguage();

// Switch language, remember it, and redraw. render() (ui.js) also updates the
// static HTML text and <html lang>, so this function never touches the page itself.
function setLanguage(code) {
  if (!LANGUAGES.includes(code)) return;
  currentLang = code;
  try { localStorage.setItem(LANG_STORAGE_KEY, code); } catch (err) { /* not remembered; fine */ }
  render();
}

/* ---------------------------------------------------------
   3. LOOKING TEXT UP
   --------------------------------------------------------- */

// Some placeholders hold DATA (a player number, a card) rather than text. Their
// NAME says how to turn them into words, so state can keep the data.
const FORMATTERS = {
  who:    p => playerName(p),                               // player number -> "You" / "CPU 2"
  names:  ps => ps.map(playerName).join(", "),              // [1, 3] -> "CPU 1, CPU 3"
  card:   c => `${c.value}${SUIT_SYMBOL[c.suit]}`,          // {value, suit} -> "12🪙"
  suit:   s => t(`suit.${s}`),
  fig:    v => FIGURE_VALUES.includes(v) ? ` (${t(`card.fig.${v}`)})` : "",   // 12 -> " (Rey)", 5 -> ""
  winner: p => t(whoKey("win", p), { who: p }),             // 0 -> "You win", 2 -> "CPU 2 wins"
  reason: key => t(key),                                    // a "reason.*" key
  // The round's points as "You: 5 | CPU 1: Chinchón": [{ p, pts, chinchon }, ...]
  list:   rows => rows.map(r =>
            `${playerName(r.p)}: ${r.chinchon ? t("sum.chinchonWord") : r.pts}`).join(" | "),
};
const FIGURE_VALUES = [10, 11, 12];   // the cards that show a figure and have a name

// Text for `key` in the current language, with {placeholders} filled from `vars`
// (a plain object). Falls back to English, then to the key itself, so a missing
// translation shows up as something visible instead of crashing the page.
function t(key, vars = {}) {
  const template = STRINGS[currentLang][key] ?? STRINGS.en[key];
  if (template === undefined) {
    console.warn("Missing text key:", key);
    return key;
  }
  // Each {name} is replaced by vars.name (through its formatter, if it has one).
  return template.replace(/\{(\w+)\}/g, (whole, name) => {
    if (!(name in vars)) return whole;                      // leave it visible: a bug to notice
    const format = FORMATTERS[name];
    return String(format ? format(vars[name]) : vars[name]);
  });
}

// Text that depends on a count. Looks up key.one or key.other (chosen by the
// language's own plural rules, which Intl.PluralRules knows) and fills in {n}.
// Languages with more forms (Polish, Arabic...) would just add key.few and so on.
function plural(key, n, vars = {}) {
  const form = new Intl.PluralRules(currentLang).select(n);   // "one" or "other"
  const known = `${key}.${form}` in STRINGS[currentLang];
  return t(`${key}.${known ? form : "other"}`, { n, ...vars });
}

/* ---------------------------------------------------------
   4. MESSAGES KEPT IN STATE
   ---------------------------------------------------------
   A message is { key, vars }: which sentence, and its data. game.js stores these
   (state.status, state.summary, state.notice) instead of finished sentences.
   --------------------------------------------------------- */
const msg = (key, vars = {}) => ({ key, vars });
const tm  = m => t(messageKey(m), m.vars);                  // one message -> text
const tms = ms => ms.map(tm).join(" ");                     // several messages -> one line of text

// "You" and "CPU 1" need different verbs ("You win" / "CPU 1 wins", "Ganaste" / "CPU 1 ganó"),
// so those messages come in two versions, key.you and key.cpu. (The .cpu form is the one
// for anybody but you: a CPU, or another person in an online game.)
const whoKey = (key, p) => `${key}.${p === 0 ? "you" : "cpu"}`;

// The key to look up for a message: for a message about a player (vars.who) whose key has
// .you / .cpu forms, the form for whoever is reading it. game.js stores msg("msg.turn",
// { who: 2 }) and it reads "Your turn..." to player 2 and "Ana is playing..." to the others.
// (On this device you are always player 0; the online server renumbers the seats for each
// player, so that is true there too.)
const messageKey = m => ("who" in m.vars && `${m.key}.you` in STRINGS.en) ? whoKey(m.key, m.vars.who) : m.key;

// Display name of a player: seat 0 is you; another seat is its online nickname if it has
// one (state.names), else CPU 1, 2, 3. A nickname is what that person typed, so it is
// used as it is, never translated (and ui.js escapes it before putting it into HTML).
const playerName = p => p === 0 ? t("player.you")
                      : (state.names && state.names[p]) || t("player.cpu", { n: p });
