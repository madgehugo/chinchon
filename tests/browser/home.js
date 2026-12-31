// Browser test: the title screen (ui_home.js; needs Playwright, see README). What it offers and when,
// a new Classic game with its settings, leaving the table and coming back, and that nothing is played
// or saved behind it.
const { chromium } = require('playwright');
const { GAME_URL, OUT, makeChecker, newGameFromTitle } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const open = async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', hasTouch: true, ...options });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
    return page;
  };
  const page = await open();
  const seen = id => page.isVisible(`#${id}`);
  const saved = () => page.evaluate(() => localStorage.getItem(GAME_STORAGE_KEY));
  const hand = () => page.evaluate(() => state.hands[0].map(cardKey).join(' '));
  const summary = () => page.textContent('#home-summary');
  await page.goto(GAME_URL);

  // ---- A first visit ----
  check(await seen('home') && !(await seen('table')) && !(await seen('settings-btn')), 'the page opens on the title screen, without the table');
  check(!(await seen('home-continue')) && await seen('home-new') && await seen('home-friends') && await seen('home-records') &&
        await seen('home-settings') && await seen('home-help'), 'everything is on offer but Continue');
  check(await seen('tutorial-offer'), 'and the tutorial, this first time');
  await page.click('#tutorial-no');
  check(!(await seen('tutorial-offer')), 'No thanks puts the offer away');
  await page.evaluate(() => { for (const key of ['d', 's', 'u', 'c', '1', 'Enter']) dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); saveGame(); });
  check(await seen('home-title') && await saved() === null, 'game keys do nothing here, and there is no game to save');

  // ---- Settings and records: only what is not about a game ----
  await page.click('#home-settings');
  check(await seen('lang') && !(await seen('settings-game')) && !(await seen('online-open')), 'Settings has the settings of the app, not those of a game');
  await page.keyboard.press('Escape');
  check(!(await seen('settings-sheet')) && await seen('home-title'), 'Escape closes it');
  await page.click('#home-records');
  check(await seen('achievements') && !(await seen('scoreboard')) && (await page.textContent('#scores-title')) === 'Records and achievements',
        'Records and achievements, without the scores of a game');
  await page.keyboard.press('Escape');

  // ---- New game: Classic and its settings ----
  await page.click('#home-new');
  check(await seen('home-modes') && !(await seen('home-title')), 'New game asks which mode');
  await page.click('#mode-classic');
  check(await seen('home-classic') && !(await seen('home-modes')), 'Classic leads to its settings');
  check(await summary() === '1 CPU · Medium · 40 cards', 'which says how it will be played');
  check(!(await seen('home-replaces')) && !(await seen('home-keep')) && !(await seen('game-settings')), 'with no game to replace, and the settings folded');
  await page.click('#home-change');
  check(await seen('game-settings') && !(await seen('new-game')), 'Change unfolds the settings of a game');
  const choose = (id, value) => page.evaluate(([id, value]) => { const s = document.getElementById(id); s.value = value; s.dispatchEvent(new Event('change')); }, [id, value]);
  await choose('cpu-count', '3'); await choose('cpu-mode', 'easy'); await choose('deck-size', '48'); await choose('reentries', '0');
  check(await summary() === '3 CPUs · Easy · 48 cards', 'the line follows them');
  check(!(await seen('deck-confirm')) && await page.evaluate(() => home.open && !state.timer) && await saved() === null, 'nothing is asked, and nothing is dealt');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'it fits at 390px');
  await page.screenshot({ path: `${OUT}/home-options-en-390.png`, fullPage: true });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  check(await seen('home-title'), 'Escape goes back to the menu, a step at a time');
  await page.reload();
  await page.click('#home-new');
  await page.click('#mode-classic');
  check(await summary() === '3 CPUs · Easy · 48 cards', 'the settings are remembered');
  await page.click('#home-start');
  check(await seen('table') && !(await seen('home')) && await page.evaluate(() =>
    state.numPlayers === 4 && DECK_SIZE === 48 && state.maxReentries === 0 && state.cpuLevels[1] === 'easy' && state.round === 1), 'Start deals a game by them');
  await page.click('#settings-btn');
  check(await seen('game-settings') && await seen('new-game'), 'at the table the settings of the game are back in Settings');
  await page.keyboard.press('Escape');

  // ---- Leaving the table and coming back ----
  await page.click('#draw-pile .card');
  await page.waitForFunction(() => state.phase === 'discard');
  const eight = await hand();
  await page.click('#home-btn');
  check(await seen('home-continue') && (await page.textContent('#home-continue')).includes('Classic, round 1'), 'the title screen offers to continue the game');
  await page.click('#home-continue');
  check(await seen('table') && await hand() === eight && await page.evaluate(() => state.phase === 'discard'), 'Continue: the same hand, still to discard from');

  // A CPU's move does not go on behind the title screen, and is made after coming back
  await page.locator('#hand-0 .card').first().click();
  await page.waitForFunction(() => state.currentPlayer === 1);
  await page.click('#home-btn');
  const before = await saved();
  await page.waitForTimeout(3200);
  check(await saved() === before && await page.evaluate(() => state.timer === null && home.open), 'no CPU plays while you are at the title screen');
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  check(await saved() === before, 'and leaving the page from there changes nothing');
  await page.click('#home-continue');
  await page.waitForFunction(() => state.turns >= 2, null, { timeout: 8000 });
  check(true, 'the CPU plays on after Continue');

  // ---- A new game over an unfinished one ----
  await page.click('#home-btn');
  const mine = await saved();
  await page.click('#home-new');
  await page.click('#mode-classic');
  check(await seen('home-replaces') && (await page.textContent('#home-replaces')).includes('round 1'), 'New game says that it replaces the unfinished one');
  await page.click('#home-change');
  await choose('deck-size', '40');
  await page.click('#home-keep');
  check(await seen('home-title') && await saved() === mine, 'Keep goes back and leaves it alone');
  await page.click('#home-continue');
  check(await page.evaluate(() => DECK_SIZE === 48 && document.getElementById('deck-size').value === '48'), 'it goes on with its own deck, whatever was chosen for a next one');
  await page.click('#home-btn');
  await newGameFromTitle(page);
  check(await page.evaluate(() => state.turns === 0 && DECK_SIZE === 40), 'Start replaces it');
  await page.click('#home-btn');
  await page.click('#home-new');
  await page.click('#mode-classic');
  check(!(await seen('home-replaces')), 'a deal nobody has played in can be replaced without a word');
  await page.click('#home-classic .home-back');
  await page.click('#home-modes .home-back');

  // ---- A finished game is not offered ----
  await page.click('#home-continue');
  await page.evaluate(() => { clearTimeout(state.timer); state.totals = state.totals.map((_, p) => p === 0 ? 0 : 300); state.maxReentries = 0; endRoundStalemate(); });
  check(await page.evaluate(() => state.gameOver), '(the game is over)');
  await page.keyboard.press('Escape');                       // (opens the results, which wait a moment; the next one hides them)
  check(await seen('results'), 'Escape does not skip the results of a round that has just ended');
  await page.keyboard.press('Escape');
  await page.click('#home-btn');
  check(!(await seen('home-continue')) && !(await seen('results')), 'a finished game is not one to continue, and its results stay behind');

  // ---- The tutorial from Help on the title screen ends there ----
  await page.click('#home-help');
  await page.click('#tutorial-start');
  check(await seen('coach') && await seen('table'), 'the tutorial starts from the Help of the title screen');
  await page.click('#home-btn');
  check(await seen('home-title') && await page.evaluate(() => !tutorial.active && !state.showHints), 'and the way back to the title screen ends it');

  // ---- The keyboard, and Spanish ----
  await page.click('#home-new');
  await page.click('#mode-classic');
  check(await page.evaluate(() => document.activeElement.id) === 'home-classic-heading', 'the focus moves to the heading of the step');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  check(await seen('home-summary') && await page.evaluate(() => home.optionsOpen), 'Tab and Enter reach Change');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.evaluate(() => setLanguage('es'));
  check((await page.textContent('#home-new')) === 'Nueva partida' && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'in Spanish too, at 390px');
  await page.screenshot({ path: `${OUT}/home-es-390.png` });

  // ---- "Abuela Takes No Prisoners" is there for everybody (run_screens.js plays it) ----
  await page.evaluate(() => setLanguage('en'));
  await page.evaluate(() => { closeHome(); newRun(1); startTable(); leaveTable(); });
  const visibleText = () => page.evaluate(() => document.body.innerText);
  check(await seen('home-continue-run') && (await page.textContent('#home-continue-run')).includes('Abuela'), 'a run has a Continue of its own');
  for (const open of ['#home-records', '#home-help', '#home-new']) {
    await page.click(open);
    check((await visibleText()).includes('Abuela Takes No Prisoners'), `the other mode shows in ${open.slice(1)}`);
    if (open !== '#home-new') await page.keyboard.press('Escape');
  }

  // ---- Without localStorage (blocked site data) the game is kept until the page is closed ----
  const blocked = await open();
  await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
  await blocked.goto(GAME_URL);
  await newGameFromTitle(blocked);
  await blocked.click('#draw-pile .card');
  await blocked.waitForFunction(() => state.phase === 'discard');
  const kept = await blocked.evaluate(() => state.hands[0].map(cardKey).join());
  await blocked.click('#home-btn');
  await blocked.click('#home-continue');
  check(await blocked.evaluate(() => state.hands[0].map(cardKey).join()) === kept, 'with localStorage blocked, Continue still works');

  await browser.close();
  finish();
})();
