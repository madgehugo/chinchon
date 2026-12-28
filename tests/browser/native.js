// Browser test: the parts of start.js that only run inside the store app (needs Playwright; see README)
// The real app runs the game inside Capacitor's native shell, which defines window.Capacitor.
// Here a stand-in for it is put on the page before any of the game's scripts run, recording
// what the game asks of it, and the test presses Android's back button by calling the
// listener the game registered.
const { chromium } = require('playwright');
const { makeChecker, newGameFromTitle, GAME_URL } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });

  // addInitScript runs this in the page before the page's own scripts, as Capacitor's bridge does
  await page.addInitScript(() => {
    window.nativeCalls = [];
    window.Capacitor = {
      getPlatform: () => 'android',
      PluginHeaders: [{ name: 'App', methods: [] }],
      addListener: (plugin, event, callback) => {
        nativeCalls.push(`${plugin}.addListener ${event}`);
        if (event === 'backButton') window.pressBack = callback;
        if (event === 'pause') window.pauseApp = callback;
      },
      nativeCallback: (plugin, method) => { nativeCalls.push(`${plugin}.${method}`); },
    };
  });
  await page.goto(GAME_URL);
  check(await page.evaluate(() => NATIVE_APP === true), 'the game knows it runs in the store app');
  check(await page.evaluate(() => typeof pressBack === 'function'), 'it listens for the back button');

  // Going to the background saves the game (the native "pause" event), but the title screen has none to save
  check(await page.evaluate(() => typeof pauseApp === 'function'), 'it listens for the app going to the background');
  await page.evaluate(() => pauseApp());
  check(await page.evaluate(() => localStorage.getItem(GAME_STORAGE_KEY) === null), 'nothing is saved from the title screen');
  await newGameFromTitle(page);
  await page.evaluate(() => { localStorage.removeItem(GAME_STORAGE_KEY); pauseApp(); });
  check(await page.evaluate(() => localStorage.getItem(GAME_STORAGE_KEY) !== null), 'going to the background saves the game');

  // Back with a panel open closes it, and the app stays open
  await page.click('#settings-btn');
  check(await page.evaluate(() => state.showSettings), 'Settings is open');
  await page.evaluate(() => pressBack());
  check(await page.evaluate(() => !state.showSettings), 'back closes Settings');
  check(await page.evaluate(() => !nativeCalls.includes('App.exitApp')), '... without leaving the app');

  // Back with nothing open: from the table to the title screen, saving the game
  await page.evaluate(() => localStorage.removeItem(GAME_STORAGE_KEY));
  await page.evaluate(() => pressBack());
  check(await page.isVisible('#home') && await page.evaluate(() => !nativeCalls.includes('App.exitApp')), 'back with no panel open goes to the title screen');
  check(await page.evaluate(() => localStorage.getItem(GAME_STORAGE_KEY) !== null), '... after saving the game');

  // ...from the steps for a new game to the menu, and from there out of the app
  await page.click('#home-new');
  await page.click('#mode-classic');
  await page.evaluate(() => pressBack());
  check(await page.isVisible('#home-modes'), 'back from Classic goes to the choice of a mode');
  await page.evaluate(() => pressBack());
  check(await page.isVisible('#home-title') && await page.evaluate(() => !nativeCalls.includes('App.exitApp')), 'back from New game goes to the menu');
  await page.evaluate(() => pressBack());
  check(await page.evaluate(() => nativeCalls.includes('App.exitApp')), 'back from the title screen leaves the app');

  // The app is still in memory: coming back to it finds the table as it was
  await page.click('#home-continue');
  const hand = await page.evaluate(() => state.hands[0].map(cardKey).join());
  await page.evaluate(() => pauseApp());
  check(await page.isVisible('#table') && await page.evaluate(() => state.hands[0].map(cardKey).join()) === hand, 'going to the background stays at the table');
  await page.close();

  // In a plain browser none of this happens
  const plain = await browser.newPage();
  plain.on('pageerror', e => errors.push('plain: ' + e.message));
  await plain.goto(GAME_URL);
  check(await plain.evaluate(() => NATIVE_APP === false), 'in a browser the game is not the store app');

  await browser.close();
  finish();
})();
