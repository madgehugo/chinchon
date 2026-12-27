// Browser test: choosing 1, 2 or 3 CPUs (needs Playwright; see README)
const { chromium } = require('playwright');
const path = require('path');
const { GAME_URL, OUT, makeChecker } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  for (const [label, viewport] of [['desktop', { width: 1000, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ reducedMotion: 'reduce', viewport });
    page.on('pageerror', e => errors.push(label + ': ' + e.message));
    await page.goto(GAME_URL);
    await page.click('#settings-btn');            // settings live in a collapsible panel
    await page.evaluate(() => { CPU_PAUSE.draw = 450; CPU_PAUSE.discard = 350; CPU_PAUSE.undo = 0; });   // quicker CPUs
    for (const cpus of [1, 2, 3]) {
      if (!(await page.locator('#settings-sheet').isVisible())) await page.click('#settings-btn');
      await page.selectOption('#cpu-count', String(cpus));   // asks first once a game is under way
      if (await page.locator('#deck-confirm').isVisible()) await page.click('#deck-yes');
      await page.keyboard.press('Escape');                   // close the settings sheet
      check(!(await page.locator('#settings-sheet').isVisible()), `${label} Escape closes the settings sheet`);
      // let the CPUs play until it is your turn (or the round ends)
      await page.waitForFunction(() => state.currentPlayer === 0 || state.phase === 'roundOver', null, { timeout: 15000 });
      const info = await page.evaluate(() => ({
        players: state.numPlayers,
        shownSeats: [...document.querySelectorAll('.seat')].filter(s => !s.hidden).length,
        hands: state.hands.length,
        scoreRows: document.querySelectorAll('#scoreboard tr').length - 1,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        dealt: state.hands.every(h => h.length >= 7),
      }));
      const ok = info.players === cpus + 1 && info.shownSeats === cpus + 1 && info.hands === cpus + 1 &&
                 info.scoreRows === cpus + 1 && !info.overflow && info.dealt;
      check(ok, `${label} ${cpus} CPU(s): ${JSON.stringify(info)}`);
      await page.screenshot({ path: path.join(OUT, `cpus-${label}-${cpus}.png`) });
    }
    await page.close();
  }
  await browser.close();
  finish();
})();
