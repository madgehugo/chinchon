// Browser test: the parts of start.js that only run inside the store app (needs Playwright; see README)
// The real app runs the game inside Capacitor's native shell, which defines window.Capacitor.
// Here a stand-in for it is put on the page before any of the game's scripts run, recording
// what the game asks of it, and the test presses Android's back button by calling the
// listener the game registered.
const fs = require('fs');
const path = require('path');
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
      PluginHeaders: [{ name: 'App', methods: [] }, { name: 'Share', methods: [] }],
      nativePromise: async (plugin, method, options) => { nativeCalls.push(`${plugin}.${method} ${JSON.stringify(options)}`); },
      addListener: (plugin, event, callback) => {
        nativeCalls.push(`${plugin}.addListener ${event}`);
        if (event === 'backButton') window.pressBack = callback;
        if (event === 'pause') window.pauseApp = callback;
        if (event === 'appUrlOpen') window.openLink = url => callback({ url });
      },
      nativeCallback: (plugin, method) => { nativeCalls.push(`${plugin}.${method}`); },
    };
  });
  await page.goto(GAME_URL);
  check(await page.evaluate(() => NATIVE_APP === true), 'the game knows it runs in the store app');
  check(await page.evaluate(() => typeof pressBack === 'function'), 'it listens for the back button');
  check(await page.evaluate(() => DEVELOPING === false), "the self-tests do not run on players' phones");

  // What the app stores want inside the app: the privacy policy, and the licence of what it is built with
  await page.click('#home-settings');
  check(await page.isVisible('#settings-sheet .privacy-link') && await page.evaluate(() =>
    [...document.querySelectorAll('.privacy-link')].every(link => link.href === LINK_SITE + 'privacy.html' && link.target === '_blank')),
        'Settings has a link to the privacy policy, at the address where it is published');
  await page.keyboard.press('Escape');
  await page.click('#home-help');
  check(await page.isVisible('#help .privacy-link') && await page.isVisible('#help-licences'), '...and so has Help, with the licences');
  // (from disk a page may not read a file, so this stands in for the app's own web server)
  await page.evaluate(text => { window.fetch = async name => ({ text: async () => name === 'licences.txt' ? text : '' }); },
                      fs.readFileSync(path.join(__dirname, '../../app/licences.txt'), 'utf8'));
  await page.click('#help-licences summary');
  await page.waitForFunction(() => /MIT License[\s\S]*Apache License/.test(document.querySelector('#help-licences pre').textContent));
  check(true, '...in the full text, once they are unfolded');
  await page.keyboard.press('Escape');

  // Sharing a room: through the phone's own menu, with a link to the web page (the app's address is no use to others)
  const shared = await page.evaluate(() => {
    online.code = 'K7QF';
    document.getElementById('online-share').click();
    online.code = null;
    return nativeCalls.find(call => call.startsWith('Share.share'));
  });
  check(shared && JSON.parse(shared.slice('Share.share '.length)).url === 'https://chinchongame.app/r/K7QF', 'Share gives the phone a link that works anywhere');

  // Opened with a link to a room
  const form = () => page.evaluate(() => state.showOnline && !online.code ? document.getElementById('online-code').value : null);
  const LINK = 'https://chinchongame.app/r/';
  for (const link of ['', 'nonsense', 'https://chinchongame.app/', LINK, LINK + 'K7', LINK + 'K7QF9', LINK + 'K7QF/x', LINK + '<b>1', 'https://example.com/r/K7QF', 'http://chinchongame.app/r/K7QF', 'javascript:alert(1)']) {
    await page.evaluate(link => openLink(link), link);
    if (await form() !== null) check(false, `"${link}" is no link to a room`);
  }
  await page.click('#home-help');
  await page.evaluate(link => openLink(link), LINK + 'k7qf');
  check(await form() === 'K7QF' && !(await page.isVisible('#help')) && await page.isVisible('#online-code'), 'a link to a room opens the join form with its code, with nothing on top');
  await page.evaluate(() => setOnlineOpen(false));
  await page.evaluate(link => { online.code = 'ABCD'; online.lobby = null; openLink(link); }, LINK + 'K7QF');
  check(await page.evaluate(() => online.code === 'ABCD' && state.showOnline && online.error === 'online.err.inRoom'), 'in another room it says that you have to leave that first');
  await page.evaluate(link => { setOnlineOpen(false); online.playing = true; openLink(link); }, LINK + 'ABCD');
  check(await page.evaluate(() => !state.showOnline), 'a link to the room you are playing in changes nothing');
  await page.evaluate(link => { online.playing = false; online.returning = true; openLink(link); }, LINK + 'K7QF');
  check(await page.evaluate(() => !state.showOnline && online.invite === 'K7QF'), 'while the app is going back to your old room, the link waits');
  await page.evaluate(() => { online.code = online.invite = null; online.returning = false; render(); });

  // ...with the game of another room left for the title screen: it says so, and does not go back in
  await page.evaluate(link => { online.code = 'ABCD'; online.resting = true; openLink(link); }, LINK + 'K7QF');
  check(await page.evaluate(() => online.resting && !state.showOnline && home.open) && await page.isVisible('#feedback-toast .toast'), 'with a seat kept in another room it says so, and leaves you where you are');
  await page.evaluate(() => { online.code = null; online.resting = false; render(); });
  // ...with the results of a round on the table, which lie on top of everything: in Classic and in a run, open or still on their way
  for (const [what, start] of [['Classic', () => { closeHome(); newGame(1); }], ['a run', () => { startRun(0); runGo(); }]]) {
    for (const motion of ['reduce', 'no-preference']) {
      await page.emulateMedia({ reducedMotion: motion });
      await page.evaluate(start => { eval(`(${start})()`); clearTimeout(state.timer); state.totals = [0, 0]; endRoundStalemate(); render(); }, String(start));
      const onTheWay = await page.evaluate(() => revealing());
      await page.evaluate(link => openLink(link), LINK + 'K7QF');
      const onTop = await page.evaluate(() => { const box = document.getElementById('online-code').getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.id; });
      await page.waitForTimeout(motion === 'reduce' ? 0 : 1500);
      check(onTop === 'online-code' && !(await page.isVisible('#results')) && await form() === 'K7QF', `after a round of ${what} the form is on top (results ${onTheWay ? 'on their way' : 'open'})`);
      await page.evaluate(() => setOnlineOpen(false));
      check(await page.evaluate(() => { setResultsOpen(true); const ok = state.showResults && state.phase === 'roundOver'; setResultsOpen(false); return ok; }), '...and the results are still there afterwards');
      await page.evaluate(() => { clearTimeout(state.timer); openHome(); });
    }
  }
  await page.emulateMedia({ reducedMotion: null });
  await page.evaluate(() => { localStorage.removeItem(GAME_STORAGE_KEY); localStorage.removeItem(RUN_STORAGE_KEY); render(); });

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
  check(await plain.evaluate(() => document.getElementById('help-licences').hidden), '...and Help has no licences of it');

  await browser.close();
  finish();
})();
