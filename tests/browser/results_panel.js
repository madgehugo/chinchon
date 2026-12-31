// Browser test: results panel paths (elimination + re-entry, Chinchón game over, Escape key)
const { chromium } = require('playwright');
const { OUT, makeChecker, cpu1Closes, openTable } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1000, height: 1100 } });
  const { errors, check, finish } = makeChecker();
  page.on('pageerror', e => errors.push(e.message));
  await openTable(page);
  await page.evaluate(() => newGame(3));   // a full table, as these checks expect (the page starts with 1 CPU)
  // --- 0: on a phone with a notch no panel lies under the status bar or the home bar (62 and 34px, as on an iPhone) ---
  {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true });
    const phone = await context.newPage(), devtools = await context.newCDPSession(phone);
    phone.on('pageerror', e => errors.push(e.message));
    await devtools.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 62, bottom: 34, left: 0, right: 0 } });
    await openTable(phone);
    const place = id => phone.evaluate(id => { const r = document.querySelector(`#${id} .panel`).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; }, id);
    await phone.evaluate(() => { state.showHelp = true; render(); document.querySelectorAll('#help details').forEach(d => { d.open = true; }); });
    const help = await place('help');
    check(help.top >= 62 && help.bottom <= 840 && help.height > 700, '0 a long panel (the help) fills the screen between the two bars');
    await phone.evaluate(() => { state.showHelp = false; newGame(3); });
    await cpu1Closes(phone);
    await phone.evaluate(() => { state.gameOver = true; state.winner = 0; render(); });
    const results = await place('results');
    check(results.top >= 62 && results.bottom <= 840, '0 ...and so do the results at the end of a game');
    await context.close();
  }

  const vis = (id) => page.locator(id).isVisible();
  const read = (fn) => page.evaluate(fn);

  // --- A: the human is eliminated by CPU 1 closing, and gets a re-entry choice ---
  await page.evaluate(() => {
    const c = (value, suit) => ({ value, suit });
    state.totals = [99, 10, 20, 30]; state.inGame = [true, true, true, true];
    state.hands[0] = [c(12,'oros'),c(11,'copas'),c(10,'espadas'),c(12,'bastos'),c(7,'oros'),c(5,'copas'),c(3,'espadas')];
  });
  await cpu1Closes(page);
  check(await read(() => state.reentryPending.includes(0)), 'A eliminated: asked to re-enter');
  check(await vis('#results'), 'A the results panel is open');
  check(await vis('#res-reenter') && await vis('#res-stayout'), 'A Re-enter and Stay out buttons shown');
  check(!(await vis('#res-next')), 'A Next round hidden while the question is open');
  check((await page.locator('.res-row .badge.out').count()) >= 1, 'A you are shown as out');
  // hide -> the small re-entry bar appears instead
  await page.click('#res-hide');
  check(await vis('#reentry'), 'A hiding the panel shows the re-entry bar');
  await page.click('#results-btn');
  await page.click('#res-reenter');
  check(await read(() => state.inGame[0] && state.totals[0] === state.entryScore), 'A re-entered with the entry score');
  check(await vis('#res-next'), 'A Next round shown after answering');
  await page.click('#res-next');

  // --- B: a CPU makes Chinchón -> game over panel ---
  await page.evaluate(() => {
    const c = (value, suit) => ({ value, suit });
    state.hands[2] = [1,2,3,4,5,6,7].map(v => c(v, 'copas')).concat([c(12,'oros')]);
    state.currentPlayer = 2; state.phase = 'discard';
    state.turns = 8;   // past the first lap, when closing is allowed
    closeRound(2, closeOptions(2)[0].index);
  });
  check(await read(() => state.gameOver && state.winner === 2 && state.roundResult.chinchon), 'B Chinchón ends the game, CPU 2 wins');
  check(await vis('#results-banner'), 'B game-over banner shown');
  check(await vis('#res-newgame') && !(await vis('#res-next')), 'B New game shown instead of Next round');
  check((await page.locator('.res-row.closer .res-group.meld .card').count()) === 7, 'B the Chinchón is shown as one group of 7');
  await page.screenshot({ path: OUT + '/gameover.png' });
  await page.click('#res-newgame');
  check(!(await vis('#results')), 'B New game closes the panel');
  check(await read(() => state.round === 1 && state.totals.every(t => t === 0)), 'B New game resets round and totals');

  // --- C: Escape closes the panel ---
  await cpu1Closes(page);
  await page.keyboard.press('Escape');
  check(!(await vis('#results')), 'C Escape hides the panel');

  // --- D: with other rules, a Chinchón ends only the round ---
  await page.evaluate(() => {
    const c = (value, suit) => ({ value, suit });
    newGame(3);
    state.rules = { ...DEFAULT_RULES, chinchonEndsGame: false };
    state.totals = [10, 20, 30, 40];
    state.hands[2] = [1,2,3,4,5,6,7].map(v => c(v, 'copas')).concat([c(12,'oros')]);
    state.currentPlayer = 2; state.phase = 'discard'; state.turns = 8;
    closeRound(2, closeOptions(2)[0].index);
  });
  check(await read(() => !state.gameOver && state.roundResult.chinchon && state.totals[2] === 30), 'D the game goes on, and the Chinchón scores nothing');
  check(await read(() => state.totals[0] === 10 + state.roundResult.points[0]), 'D the others add their points');
  check((await page.locator('.res-total').allTextContents()).every(text => text.trim() !== ''), 'D the totals are shown');
  await page.click('#res-next');
  check(await read(() => state.round === 2 && state.phase !== 'roundOver'), 'D the next round starts');

  // --- E: out of the game, you may skip to the end ---
  const goOut = () => page.evaluate(() => {
    const c = (value, suit) => ({ value, suit });
    newGame(3);
    state.maxReentries = null;
    state.totals = [99, 10, 20, 30];
    state.hands[0] = [c(12,'oros'),c(11,'copas'),c(10,'espadas'),c(12,'bastos'),c(7,'oros'),c(5,'copas'),c(3,'espadas')];
  });
  check(!(await vis('#skip-btn')), 'E no Skip while you are playing');
  await goOut();
  await cpu1Closes(page);
  check(!(await vis('#res-skip')), 'E no Skip while you are asked to re-enter');
  await page.click('#res-stayout');
  check(await vis('#res-skip') && await vis('#res-next'), 'E staying out: Skip to the end beside Next round');
  await page.click('#res-next');
  check(await vis('#skip-btn') && !(await vis('#close-btn')) && !(await vis('#sort-btn')) && !(await vis('#undo-btn')),
        'E while the CPUs play on, Skip takes the place of the other buttons');
  const gamesBefore = await read(() => stats.levels[state.cpuMode].games);
  await page.click('#skip-btn');
  await page.waitForFunction(() => state.gameOver, null, { timeout: 30000 });
  check(await vis('#results-banner') && await vis('#res-newgame') && !(await vis('#res-skip')), 'E the game is played to its end, and its results open');
  check(await read(() => state.winner !== 0 && !state.inGame[0] && state.reentries[0] === 0), 'E you were not brought back');
  check(await read(() => stats.levels[state.cpuMode].games) === gamesBefore + 1, 'E it counts as one game in your record');
  check(await read(() => [...document.querySelectorAll('.standings li')].length === 4 &&
        document.querySelector('.standings li').classList.contains('winner')), 'E the standings are shown');
  check(await read(() => [...document.querySelectorAll('.standings li')].every((li, i) => {
    const p = finalStandings()[i], label = li.querySelector('.out-round');
    return state.outRound[p] === null ? !label : label.textContent === t('res.outRound', { n: state.outRound[p] });
  })), 'E who is out has the round they went out in beside their name');
  await page.screenshot({ path: OUT + '/skipped.png' });
  // A long nickname, at the width of a small phone, in both languages
  await page.setViewportSize({ width: 360, height: 640 });
  for (const lang of ['en', 'es']) {
    const fits = await page.evaluate(lang => {
      state.names[finalStandings()[1]] = 'W'.repeat(16); state.outRound = state.outRound.map(round => round && 12);
      setLanguage(lang);
      const box = document.querySelector('.standings').getBoundingClientRect();
      return [...document.querySelectorAll('.standings li span')].every(el => {
        const r = el.getBoundingClientRect(); return r.left >= box.left && r.right <= box.right; });
    }, lang);
    check(fits, `E the standings fit a small phone (${lang})`);
    await page.screenshot({ path: OUT + `/standings-${lang}.png` });
  }
  await page.evaluate(() => { state.names.fill(null); setLanguage('en'); });
  await page.setViewportSize({ width: 1000, height: 1100 });

  // Straight from the results, and stopped half-way by the title screen: the game waits there as it was
  await goOut();
  await cpu1Closes(page);
  await page.click('#res-stayout');
  await page.evaluate(() => { document.getElementById('res-skip').click(); leaveTable(); });
  const left = await read(() => localStorage.getItem('chinchon-game'));
  await page.waitForTimeout(300);
  check(await read(() => home.open && !state.timer) && await read(() => localStorage.getItem('chinchon-game')) === left, 'E the title screen stops it');
  await page.click('#home-continue');
  check(await vis('#skip-btn'), 'E ...and Continue goes on from there');

  await browser.close();
  finish();
})();
