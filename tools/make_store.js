"use strict";

/* =========================================================
   tools/make_store.js: the screenshots for the App Store and Google Play
   ---------------------------------------------------------
   Usage:  node tools/make_store.js [folder]
   Opens the game in a headless browser, sets up a few moments with fixed cards, takes a
   picture of each and puts it under a short caption on a green background. Writes JPEGs
   (the stores refuse transparency, which JPEG cannot have) to app/store/screenshots/, or to
   the folder given: one folder per device, one per language in it. They are not kept in git,
   because this makes them again at any time. Needs Playwright.

   The charms are emoji, and those look different on every system: a Mac draws Apple's, which Apple does not
   allow in pictures for another store. So on a Mac only the iPhone and iPad pictures are made. The Android ones
   come from a computer with Linux: GitHub's, with the workflow "store pictures" (docs/APPS.md).
   ========================================================= */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const OUT = process.argv[2] || path.join(ROOT, "app", "store", "screenshots");
const GAME_URL = "file://" + path.join(ROOT, "index.html");
const JPEG_QUALITY = 92;

// One set per kind of device: `width` x `height` is its screen as the page sees it, and each
// of those pixels becomes `scale` pixels in the picture. The pictures must have exactly the
// sizes the stores list (width * scale, height * scale), checked in December 2026:
//   https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
//   https://support.google.com/googleplay/android-developer/answer/9866151
// Google: the long side at most twice the short one, 9:16 to be recommended in the store, and
// no added text on tablet pictures.
const DEVICES = {
  "iphone-large":   { width: 440,  height: 956,  scale: 3 },        // 1320 x 2868
  "iphone-medium":  { width: 402,  height: 874,  scale: 3 },        // 1206 x 2622
  "ipad-13":        { width: 1032, height: 1376, scale: 2 },        // 2064 x 2752
  "android-phone":  { width: 405,  height: 720,  scale: 8 / 3 },    // 1080 x 1920
  "android-tablet": { width: 810,  height: 1440, scale: 16 / 9, caption: false },   // 1440 x 2560
};
const LANGUAGES = ["en", "es"];
const forApple = device => !device.startsWith("android");
const devicesHere = Object.entries(DEVICES).filter(([name]) => forApple(name) === (process.platform === "darwin"));

// The moments: a file name, the caption in both languages, and a function that sets `state`
// up. That function runs inside the page, so it can use the game's own names but nothing from
// this file; `card("3 oros")` and `quiet()` are given to it by HELPERS below. Google allows
// no "best", "new" or "play now" in the pictures, and at most eight of them. Apple shows the first three in its
// search results, and wants to see what sets the game apart from others: hence La Abuela so early.
const MOMENTS = [
  {
    name: "1-your-turn",
    caption: { en: "The Spanish card game, at your table", es: "El juego de cartas español, en tu mesa" },
    setUp() {
      newGame(1); quiet();
      state.round = 3; state.totals = [21, 34]; state.turns = 6;
      state.hands[0] = cards("5 oros, 6 oros, 7 oros, 12 copas, 12 espadas, 3 bastos, 1 copas");
      state.discardPile = cards("4 copas, 11 bastos, 2 espadas, 12 bastos");
      setStatus(msg("msg.turn", { who: 0 }));
    },
  },
  {
    name: "2-abuela",
    caption: { en: "Beat six rivals in a row. La Abuela waits at the end", es: "Gana a seis rivales seguidos. Al final espera La Abuela" },
    setUp() {
      newRun(7); atTable(6, ["openDoor", "pot", "switcheroo", "peephole", "umbrella"]);
    },
  },
  {
    name: "3-charm",
    caption: { en: "Win a table, choose a charm, bend the rules", es: "Gana una mesa, elige un amuleto y cambia las reglas" },
    setUp() {
      newRun(7); atTable(1, []); startTable(); quiet();
      // Win the first table with a close, and leave its results
      state.totals = [18, 92]; state.turns = 8; state.phase = "discard";
      state.hands[0] = cards("5 oros, 6 oros, 7 oros, 12 copas, 12 espadas, 12 bastos, 1 copas, 11 espadas");
      state.hands[1] = cards("2 copas, 3 copas, 4 copas, 7 bastos, 10 oros, 6 espadas, 1 oros");
      closeRound(0, 7);
      finishCounting(); leaveResults();
    },
  },
  {
    name: "4-run-table",
    caption: { en: "Every rival plays by a rule of their own", es: "Cada rival juega con una regla propia" },
    setUp() {
      newRun(7); atTable(4, ["openDoor", "pot", "switcheroo"]); startTable(); quiet();
      state.round = 2; state.totals = [14, 23]; state.turns = 6;
      state.hands[0] = cards("3 copas, 4 copas, 5 copas, 10 oros, 10 bastos, 1 espadas, 2 oros");
      state.discardPile = cards("7 copas, 12 espadas, 10 copas");
      setStatus(msg("msg.turn", { who: 0 }));
    },
  },
  {
    name: "5-close",
    caption: { en: "Few points left? Close the round", es: "¿Te quedan pocos puntos? Cierra la ronda" },
    setUp() {
      newGame(1); quiet();
      state.round = 3; state.totals = [21, 34]; state.turns = 8; state.phase = "discard";
      state.hands[0] = cards("5 oros, 6 oros, 7 oros, 12 copas, 12 espadas, 12 bastos, 1 copas, 11 espadas");
      state.hands[1] = cards("2 copas, 3 copas, 4 copas, 7 bastos, 10 oros, 6 espadas, 1 oros");
      closeRound(0, 7);
    },
  },
  {
    name: "6-three-cpus",
    caption: { en: "One, two or three computer opponents", es: "Contra una, dos o tres CPU" },
    setUp() {
      newGame(3); quiet();
      state.round = 5; state.totals = [38, 52, 17, 71]; state.turns = 9; state.phase = "discard";
      state.cpuLevels = [...CPU_MODES.mixed];
      state.hands[0] = cards("3 copas, 4 copas, 5 copas, 7 oros, 7 espadas, 7 bastos, 2 oros, 10 copas");
      state.lastDrawn = state.hands[0][5];
      state.discardPile = cards("1 bastos, 12 oros, 6 copas, 11 oros");
      state.showHints = true;
      setStatus(msg("msg.drewDeck", { who: 0 }));
    },
  },
  {
    name: "7-friends",
    caption: { en: "Online, with up to three friends", es: "En línea, con hasta tres amigos" },
    // What the server would send for a room of three; nothing is connected
    setUp() {
      newGame(2); quiet();
      state.seats = ["human", "human", "human"]; state.names = ["Ana", "Luis", "Marta"];
      state.round = 2; state.totals = [12, 9, 25]; state.turns = 7;
      state.hands[0] = cards("1 espadas, 2 espadas, 3 espadas, 10 oros, 11 oros, 4 bastos, 4 copas");
      state.discardPile = cards("7 copas, 6 bastos, 12 oros");
      Object.assign(online, { playing: true, connection: "open", code: "K7QF", reaction: { who: 1, id: 1, n: 1 } });
      setStatus(msg("msg.turn", { who: 0 }));
    },
  },
  {
    name: "8-win",
    caption: { en: "Stay under 100 points and win", es: "No pases de 100 puntos y gana" },
    setUp() {
      newGame(2); quiet();
      state.round = 8; state.totals = [47, 88, 93]; state.turns = 12; state.phase = "discard";
      state.maxReentries = 0;
      state.hands[0] = cards("1 bastos, 2 bastos, 3 bastos, 4 bastos, 6 oros, 6 copas, 6 espadas, 12 oros");
      state.hands[1] = cards("7 oros, 10 copas, 11 bastos, 2 copas, 5 espadas, 12 copas, 4 oros");
      state.hands[2] = cards("11 oros, 11 copas, 11 espadas, 7 espadas, 10 bastos, 5 copas, 3 oros");
      closeRound(0, 7);
    },
  },
];

// Run in the page before each moment
function helpers() {
  // "5 oros, 12 copas" -> card objects
  window.cards = text => text.split(", ").map(c => { const [value, suit] = c.split(" "); return { value: Number(value), suit }; });
  window.atTable = (table, charms) => {
    // A run that has come this far: the table before it is won, and you hold these charms
    Object.assign(state.run, { table, charms, phase: "rival", offer: null });
    dealTable();
  };
  // Your turn, with no CPU move left pending
  window.quiet = () => { clearTimeout(state.timer); state.currentPlayer = 0; state.phase = "draw"; };
}

// The finished picture: the caption over the screenshot, as a page of the device's size
function framePage(device, caption, shot) {
  return `<style>
    html, body { margin: 0; height: 100%; }
    body { display: flex; flex-direction: column; align-items: center; overflow: hidden;
           background: radial-gradient(ellipse at 50% 30%, #2b8150, #144d29 80%); }
    h1 { flex: 1; display: flex; align-items: center; margin: 0; padding: 0 7%; text-align: center; text-wrap: balance;
         font: 700 ${Math.min(device.width * 0.068, device.height * 0.042)}px/1.2 Georgia, "Times New Roman", serif; color: #fffaf0; }
    img { flex: none; height: 83%; margin-bottom: ${device.height * 0.025}px; border-radius: ${device.width * 0.045}px;
          box-shadow: 0 0 0 ${device.width * 0.012}px #08170e, 0 ${device.width * 0.03}px ${device.width * 0.08}px rgba(0, 0, 0, .5); }
  </style><h1>${caption}</h1><img src="data:image/png;base64,${shot.toString("base64")}">`;
}

(async () => {
  const browser = await chromium.launch();
  for (const [deviceName, device] of devicesHere) {
    const viewport = { width: device.width, height: device.height };
    for (const lang of LANGUAGES) {
      const folder = path.join(OUT, deviceName, lang);
      fs.mkdirSync(folder, { recursive: true });
      for (const moment of MOMENTS) {
        // A new context each time: empty storage, so no moment leaves anything to the next one.
        // reducedMotion: no card is caught halfway.
        const context = await browser.newContext({ viewport, deviceScaleFactor: device.scale, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
        const page = await context.newPage();
        page.on("pageerror", e => { console.error(`${moment.name}: ${e.message}`); process.exitCode = 1; });
        await page.goto(GAME_URL);
        await page.evaluate(helpers);
        await page.evaluate(l => { answerTutorialOffer(); setLanguage(l); setRandom(makeSeededRandom(1)); closeHome(); }, lang);   // (closeHome: from the title screen to the table, where setUp deals)
        // (a method written as setUp() {...} needs "function" in front to stand on its own)
        await page.evaluate(`(function ${moment.setUp})(); render();`);
        const file = path.join(folder, `${moment.name}.jpg`);
        const jpeg = { path: file, type: "jpeg", quality: JPEG_QUALITY };
        if (device.caption === false) {
          await page.screenshot(jpeg);
        } else {
          const shot = await page.screenshot();
          // (not isMobile: a phone's browser would lay this small page out for a wide screen and shrink it)
          const frame = await browser.newPage({ viewport, deviceScaleFactor: device.scale });
          await frame.setContent(framePage(device, moment.caption[lang], shot));
          await frame.waitForFunction(() => document.images[0].complete);
          await frame.screenshot(jpeg);
          await frame.close();
        }
        await context.close();
      }
      console.log(`wrote ${path.relative(ROOT, folder)}/ (${MOMENTS.length} pictures, ${Math.round(device.width * device.scale)}x${Math.round(device.height * device.scale)})`);
    }
  }
  await browser.close();
})();
