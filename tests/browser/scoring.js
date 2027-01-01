// Browser test: the points of a round in a run, counted step by step (ui_score.js), the Speed setting that
// goes with them, a charm that lights up, and the pop-up of an achievement (needs Playwright, see README).
// The points themselves are tested in tests.js.
const { chromium } = require('playwright');
const { GAME_URL, OUT, makeChecker, openTable, cpu1Closes } = require('./helpers');

// Runs in the page: a table of a run at which you close with a loose 12, and many rules have their say
const closeWithCharms = () => {
  newRun(7);
  Object.assign(state.run, { rivals: ['primo', 'vecina', 'camarero', 'farmaceutica', 'alcaldesa', 'abuela'], table: 6, learned: ['farmaceutica', 'camarero'], mastered: [], strong: [],
                             charms: ['lightFigures', 'openDoor', 'tipJar', 'heavyHand', 'ordago'] });
  dealTable();
  state.run.phase = 'playing';
  showTable();
  clearTimeout(state.timer);
  const want = keys => keys.split(' ').map(key => createDeck().find(card => cardKey(card) === key));
  state.hands = [want('o1 o2 o3 c5 c6 c7 e12 b11'), want('b1 e1 b4 e4 b6 c2 e3')];
  const held = new Set(state.hands.flat().map(cardKey)), rest = createDeck().filter(card => !held.has(cardKey(card)));
  state.discardPile = [rest.pop()]; state.drawPile = rest;               // (every card once, or the save is refused)
  Object.assign(state, { currentPlayer: 0, phase: 'discard', turns: 8, stakes: 2 });
  closeRound(0, 7);
  endReveal();                                  // (the results open at once, as after a tap; phone.js tests the wait before them)
};
const YOU = 4, RIVAL = 4;          // how many steps that makes: cards, Dance Floor, Tip Jar, Órdago; cards, Heavy Hand, their shield, Órdago

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const open = async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', ...options });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(GAME_URL);
    // (which sounds are played, by name; and showTable: what the button Sit down does, without the screen before it)
    await page.evaluate(() => {
      window.sounds = [];
      const real = playSound;
      playSound = name => { sounds.push(name); real(name); };
      // The counting stands still here, and the test takes the steps itself (stepTo): on a busy computer a step could
      // come before the test has looked. `holding = false` lets the timer run.
      window.holding = true;
      const schedule = scheduleStep;
      scheduleStep = () => { if (holding) scoreCount.timer = 1e9; else schedule(); };
      window.stepTo = n => { while (scoreCount.shown < n) nextStep(); };
      window.showTable = () => { home.open = false; runView.movedOn = false; render(); };
    });
    return page;
  };
  const page = await open();
  const text = id => page.innerText(`#${id}`);
  const steps = (where = page) => where.locator('.res-steps li').evaluateAll(list => list.filter(el => getComputedStyle(el).visibility === 'visible').length);
  const totals = async () => [await page.innerText('#seat-0 .score-badge'), await page.innerText('#seat-1 .score-badge')];
  const counted = (where = page) => where.waitForFunction(() => !countingPoints() && !justCounted());
  const heard = name => page.evaluate(name => sounds.filter(s => s === name).length, name);

  // ---- Step by step ----
  await page.evaluate(closeWithCharms);
  check(await page.isVisible('#results') && await steps() === 0, 'the results open before anything is counted');
  const height = () => page.evaluate(() => document.getElementById('results-body').offsetHeight);
  const before = await height();
  check((await totals()).join() === '0,0' && !(await text('results')).includes('total'), 'neither the table nor the panel gives the new totals away');
  await page.evaluate(() => stepTo(2));
  check(await steps() === 2 && await page.locator('.res-steps .now').innerText().then(s => /Dance Floor\s*−5/.test(s)), 'the second step is lit up: the pair, and what it did');
  check((await page.locator('.res-pts').first().innerText()) === '+5', '...and the points are those so far');
  await page.screenshot({ path: `${OUT}/scoring-halfway-390.png` });
  await page.evaluate(() => { render(); render(); });
  check(await steps() === 2 && await height() === before, 'redrawing changes nothing, and the list has its full height from the start');
  await page.evaluate(() => { holding = false; nextStep(); });
  await counted();
  await page.evaluate(() => { holding = true; });
  check(await steps() === YOU + RIVAL && await page.locator('.res-steps .now').count() === 0, 'all steps in the end');
  const ends = await page.locator('.res-pts').allInnerTexts();
  check(ends.join() === await page.evaluate(() => state.roundPoints.map(n => n > 0 ? `+${n}` : String(n)).join()), 'the last step comes to the points scored');
  check((await totals()).join() === await page.evaluate(() => state.totals.join()) && (await text('results')).includes('total 48'), 'now the totals are there');
  check(await heard('stepCards') === 2 && await heard('stepDown') + await heard('stepUp') === 6, 'a sound for every step');
  await page.screenshot({ path: `${OUT}/scoring-done-390.png` });
  await page.evaluate(() => render());
  check(!(await page.evaluate(() => countingPoints())), 'the same round is not counted twice');

  // ---- A click that takes a moment, with a step in between ----
  await page.evaluate(closeWithCharms);
  await page.evaluate(() => stepTo(1));
  const row = await page.locator('.res-row').first().boundingBox();
  await page.mouse.move(row.x + 60, row.y + 60);
  await page.mouse.down();
  await page.evaluate(() => stepTo(3));
  await page.mouse.up();
  check(!(await page.evaluate(() => countingPoints())), 'a click ends the counting, also if a step comes while the button is down');

  // ---- The end of a table: the banner opens little by little, and does not push the points down in one go ----
  await page.evaluate(closeWithCharms);
  const opening = await page.evaluate(() => {
    state.round = 5; state.totals = [-60, 95]; state.phase = 'draw'; endRoundStalemate();
    finishCounting();
    const banner = document.getElementById('results-banner'), [move] = banner.getAnimations();
    if (!move) return null;
    move.pause();
    const at = ms => { move.currentTime = ms; return banner.offsetHeight; };
    const heights = [at(0), at(OPEN_MS / 2)];
    move.finish();
    return [...heights, banner.offsetHeight];
  });
  check(opening && opening[0] <= 2 && opening[1] > 20 && opening[2] > opening[1] + 5, `the banner of a table that is over grows to its height (${opening})`);

  // ---- Scrolling yourself, on a small screen ----
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(closeWithCharms);
  const scrolled = () => page.evaluate(() => document.querySelector('#results .panel').scrollTop);
  await page.evaluate(() => stepTo(8));
  check(await scrolled() > 0, 'a small screen follows the steps');
  await page.evaluate(closeWithCharms);
  check(await scrolled() === 0, '...the next round starts at the top again');
  await page.evaluate(() => stepTo(8));
  check(await scrolled() > 0, '...and is followed too');
  await page.evaluate(closeWithCharms);
  await page.evaluate(() => stepTo(6));
  await page.evaluate(() => { document.querySelector('#results .panel').scrollTop = 0; });
  await page.evaluate(() => stepTo(8));
  check(await scrolled() === 0, '...but not once you have scrolled yourself');

  // ---- The last round of a table: a double tap must not skip how it ended ----
  for (const [width, height] of [[360, 640], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(closeWithCharms);
    await page.evaluate(() => { state.round = 5; state.totals = [-60, 95]; state.phase = 'draw'; endRoundStalemate(); });
    await page.dblclick('#res-next');
    check(await page.isVisible('#results-banner') && !(await page.isVisible('#run')), `${width}x${height}: a double click on Next round shows how the table ended`);
    await counted();
    await page.click('#res-run');
    check(await page.isVisible('#run'), '...and then the button goes on');
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // ---- The keyboard, and the panel with the scores ----
  await page.evaluate(closeWithCharms);
  await page.evaluate(() => document.getElementById('sort-btn').focus());
  await page.keyboard.press('Enter');
  check(await page.evaluate(() => state.round === 2), 'Enter goes on, also when a button of the table still has the focus');
  // The same at the end of a table: first how it ended, then on
  await page.evaluate(closeWithCharms);
  await page.evaluate(() => { state.round = 5; state.totals = [-60, 95]; state.phase = 'draw'; endRoundStalemate(); document.getElementById('sort-btn').focus(); });
  await page.keyboard.press('Enter');
  check(await page.isVisible('#results-banner'), '...at the end of a table it first shows how it ended');
  await counted();
  await page.keyboard.press('Enter');
  check(await page.isVisible('#run'), '...and Enter again goes on');
  // Fireworks belong to the table (La Abuela's victory lights its own)
  await page.evaluate(closeWithCharms);
  await page.evaluate(() => { state.round = 6; state.totals = [-60, 95]; state.phase = 'draw'; endRoundStalemate(); finishCounting(); launchFireworks(); scoreCount.endedAt = -Infinity; leaveResults(); });
  check(await page.evaluate(() => fireworks === null), 'the fireworks of a Chinchón stay behind at the table');
  await page.evaluate(closeWithCharms);
  await page.evaluate(() => setScoresOpen(true));
  check(!(await page.evaluate(() => countingPoints())), 'opening Scores ends the counting, because they are in it');
  await page.evaluate(() => setScoresOpen(false));
  await page.evaluate(closeWithCharms.toString().replace('closeRound(0, 7);', 'state.showScores = true; render(); closeRound(0, 7);').replace(/^/, '(').replace(/$/, ')()'));
  check(!(await page.evaluate(() => countingPoints())) && await steps() === YOU + RIVAL, '...and nothing is counted while they are open');
  await page.evaluate(() => setScoresOpen(false));

  // ---- The button under the table ----
  await page.evaluate(() => { clearTimeout(state.timer); state.totals = [-60, 95]; state.round = 6; endRoundStalemate(); finishCounting(); });
  await page.evaluate(closeWithCharms);
  await page.click('#res-hide');
  check(await text('next-btn') === 'Next round', 'the button under the table does not keep the words of an earlier table');

  // ---- Closing with a finger ----
  // The tap on the card opens the results, and then its click lands on whatever is under the finger there. It must
  // not end the counting, nor press a button of the panel, wherever the card is.
  const phone = await open({ hasTouch: true, isMobile: true });
  const upToTheClose = closeWithCharms.toString().replace(/closeRound\(0, 7\);/, `state.showResults = false; state.closing = true;
    state.hands[0].push(...state.hands[0].splice(0, CARD)); render();`);
  const tapped = [];
  for (let card = 0; card < 8; card++) {
    await phone.evaluate(source => { clearTimeout(scoreCount.timer); eval(`(${source})()`); }, upToTheClose.replace('CARD', String(card)));
    await phone.waitForFunction(() => [...document.querySelectorAll('#hand-0 .card')].every(el => el.getAnimations().length === 0));     // (dealt)
    const place = (7 - card + 8) % 8;                                        // where the jack that you close with is now
    const spot = await phone.locator('#hand-0 .card').nth(place).boundingBox();
    await phone.touchscreen.tap(spot.x + 12, spot.y + spot.height / 2);
    await phone.waitForTimeout(100);
    tapped.push(await phone.evaluate(() => state.round === 1 && state.showResults && countingPoints()));
  }
  check(tapped.length === 8 && tapped.every(Boolean), `closing with a finger counts the points too, wherever the card is (${tapped.join()})`);
  // ...and a click that starts on a card is ignored by the buttons of the panel
  const ghost = await phone.evaluate(() => {
    const at = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, detail: type === 'click' ? 1 : 0 }));
    at(document.querySelector('#hand-0 .card'), 'pointerdown');
    at(document.getElementById('res-next'), 'click');
    const ignored = state.round === 1 && countingPoints();
    at(document.getElementById('res-next'), 'pointerdown');
    at(document.getElementById('res-next'), 'click');
    return ignored && state.round === 2;
  });
  check(ghost, '...and that tap presses no button, but a real one does');

  // ---- A tap skips to the end; Next round works at once ----
  await page.evaluate(closeWithCharms);
  await page.click('#results-body');
  check(await steps() === YOU + RIVAL && !(await page.evaluate(() => countingPoints())), 'a tap shows the finished list');
  await page.evaluate(closeWithCharms);
  await page.click('#res-next');
  check(await page.evaluate(() => state.round === 2 && state.phase !== 'roundOver'), 'Next round works at once');
  check((await totals()).join() === await page.evaluate(() => state.totals.join()), '...and the table shows the real totals');

  // ---- A table that ends: everything that tells how waits ----
  await page.evaluate(() => { sounds.length = 0; });
  const lastRound = () => page.evaluate(() => { clearTimeout(state.timer); state.totals = [-60, 95]; endRoundStalemate(); endReveal(); });
  await page.evaluate(() => { clearUnlockPops('runAch'); render(); runAchievements.unlocked = {}; localStorage.setItem(RUN_ACH_KEY, JSON.stringify(runAchievements)); });
  await lastRound();
  const face = () => page.getAttribute('#seat-1 .portrait', 'data-face');
  check(await page.textContent('#status') === await page.evaluate(() => t('sum.stalemate')), 'the status line says that nobody closed, but not how it ended');
  check(await page.isVisible('#res-next') && await page.isEnabled('#res-next'), 'the panel has the buttons of any other round');
  check(!(await page.isVisible('#results-banner')) && !(await page.isVisible('#res-run')) && await face() === 'abuela calm' && await page.locator('.seat-out').count() === 0,
        'no banner, no button to go on, nobody out');
  check(await heard('win') === 0 && await page.locator('#unlock-pop .toast').count() === 0 && !(await page.isVisible('#results-achievements')), '...no sound of a win, and no achievement');
  await page.keyboard.press('Escape');
  check(await heard('win') === 1 && !(await page.isVisible('#results')), 'Escape puts the results away and ends the counting');
  check(await page.locator('#unlock-pop .toast').count() === 1, '...and the pop-up comes');
  await page.screenshot({ path: `${OUT}/scoring-popup-390.png` });
  await page.click('#results-btn');
  check(await page.isVisible('#results-banner') && await page.isVisible('#res-run') && await steps() > 0 && !(await page.evaluate(() => countingPoints())), 'open again: the finished list, not counted once more');
  check(await page.evaluate(() => getComputedStyle(document.getElementById('unlock-pop')).pointerEvents) === 'none', 'taps go through the pop-up');

  // ---- A reload in the results shows them finished ----
  await page.evaluate(closeWithCharms);
  await page.evaluate(() => finishCounting());
  await page.reload();
  await page.click('#home-continue-run');
  check(await page.isVisible('#results') && await steps() === YOU + RIVAL && !(await page.evaluate(() => countingPoints())), 'after a reload the list is there at once');
  // ...and a save from before there were steps shows the points alone
  await page.evaluate(() => { state.roundDetail.forEach(d => { delete d.steps; }); scoreCount.round = ''; render(); });
  check(await page.locator('.res-steps').count() === 0 && (await page.locator('.res-pts').allInnerTexts()).join() === ends.join(), 'an older save: no list, but the points');

  // ---- Reduced motion ----
  const calm = await open({ reducedMotion: 'reduce' });
  await calm.evaluate(closeWithCharms);
  check(await steps(calm) === YOU + RIVAL && !(await calm.evaluate(() => countingPoints())), 'reduced motion: the finished list at once');

  // ---- A charm that is a move lights up ----
  const glowing = await page.evaluate(() => {
    newRun(8);
    Object.assign(state.run, { charms: ['siesta', 'freshHand'] });
    dealTable(); state.run.phase = 'playing'; home.open = false; runView.movedOn = false;
    clearTimeout(state.timer);
    state.currentPlayer = 0; state.phase = 'draw';
    render();
    act('siesta');
    const lit = [document.getElementById('siesta-btn'), ...document.querySelectorAll('.charm-mini')].map(el => el.getAnimations().length > 0);
    return lit.join();
  });
  check(glowing === 'true,true,false', 'Siesta lights up on its button and under your name, and nothing else does');

  // ---- Speed ----
  const speeds = await open();
  check(await speeds.evaluate(() => !fastRuns), 'Normal to begin with');
  await speeds.click('#home-settings');
  check(await speeds.isVisible('#run-speed-setting'), 'the setting is on the title screen');
  await speeds.locator('#run-speed-setting .segments button').nth(1).click();
  await speeds.screenshot({ path: `${OUT}/speed-setting-390.png` });
  await speeds.reload();
  check(await speeds.evaluate(() => fastRuns && document.getElementById('run-speed').value === 'fast'), 'Fast is remembered');
  await speeds.evaluate(closeWithCharms.toString().replace('() =>', 'window.play = () =>').replace('showTable();', 'home.open = false; runView.movedOn = false; render();'));
  const waits = await speeds.evaluate(() => {
    const real = setTimeout, waits = [];
    play();
    setTimeout = (fn, ms) => { waits.push(ms); return 1e9; };           // (only write down how long it would wait)
    scheduleStep(); setFastRuns(false); scheduleStep(); setFastRuns(true);
    setTimeout = real;
    return waits.join();
  });
  check(waits === '240,350', `Fast counts faster (${waits})`);
  await speeds.evaluate(() => finishCounting());
  await speeds.evaluate(() => { state.showResults = false; render(); });
  await speeds.click('#settings-btn');
  check(await speeds.isVisible('#run-speed-setting') && !(await speeds.isVisible('#settings-game')), '...and during a run, without the settings of a Classic game');
  await speeds.locator('#run-speed-setting .segments button').nth(0).click();
  await speeds.reload();
  check(await speeds.evaluate(() => !fastRuns), 'changed during a run, it is remembered too');
  check(await speeds.evaluate(() => JSON.parse(localStorage.getItem(RUN_RECORD_KEY)).speedKnown), 'whoever has used the setting needs no tip about it');

  // ---- The tip that there is such a setting: once, on the introduction of a rival, after a few tables ----
  const tip = await open({ reducedMotion: 'reduce' });
  // The introduction of table `table`, after `played` tables in all
  const meet = (table, played) => tip.evaluate(([table, played]) => {
    if (!state.run) newRun(1);
    runRecord.rivals = { primo: { won: played - 1, lost: 1, last: 'won' } };
    saveStore(RUN_RECORD_KEY, runRecord);
    Object.assign(state.run, { table, phase: 'rival' });
    dealTable(); clearTimeout(state.timer);
    state.run.phase = 'rival'; showTable();
  }, [table, played]);
  const tipShows = () => tip.isVisible('#run-speed-tip');
  await meet(2, 3);
  check(await tip.isVisible('#run') && !(await tipShows()), 'no tip about the speed after three tables');
  await meet(1, 4);
  check(!(await tipShows()), '...nor with the first rival of a run');
  await meet(6, 4);
  check(!(await tipShows()), '...nor with La Abuela');
  await meet(2, 4);
  check(await tipShows(), 'after four tables there is one');
  await tip.screenshot({ path: `${OUT}/speed-tip-390.png` });
  await tip.locator('#run-speed-tip .segments button').nth(1).click();
  check(await tip.evaluate(() => fastRuns) && await tipShows() && await tip.getAttribute('#run-speed-tip .segments button:nth-child(2)', 'aria-pressed') === 'true',
        'Fast, chosen there, counts at once, and the tip stays until you sit down');
  check(await tip.evaluate(() => document.getElementById('run-speed').value === 'fast' && JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY))['run-speed'] === 'fast'),
        '...and Settings says the same');
  check(await tip.evaluate(() => JSON.parse(localStorage.getItem(RUN_RECORD_KEY)).speedKnown), '...and it will not come again, even if the page is closed now');
  await tip.click('#run-go');
  await tip.evaluate(() => { clearTimeout(state.timer); setFastRuns(false); });
  await meet(3, 5);
  check(!(await tipShows()) && await tip.evaluate(() => { resetRunRecord(); return runRecord.speedKnown; }), 'it comes only once, also after a reset');
  const classic = await open();
  await openTable(classic);
  await classic.click('#settings-btn');
  check(!(await classic.isVisible('#run-speed-setting')), 'a Classic game does not show it');
  await classic.keyboard.press('Escape');

  // ---- Classic: no steps, but the pop-up ----
  await classic.evaluate(() => { achievements.unlocked = {}; achievements.counts.wins = 1; localStorage.setItem(ACH_STORAGE_KEY, JSON.stringify(achievements)); });
  await cpu1Closes(classic);
  check(await classic.innerText('#unlock-pop') === '', 'an achievement waits until the results are open');
  await classic.waitForSelector('#results:not([hidden])', { timeout: 3000 });
  check(await classic.locator('.res-steps').count() === 0 && !(await classic.evaluate(() => countingPoints())), 'Classic results are as they were');
  check(/First win/.test(await classic.innerText('#unlock-pop')), '...and pops up together with them');
  // (the page itself writes down what is shown, one after the other, until nothing is)
  const story = await classic.evaluate(async () => {
    popUnlocked(ACHIEVEMENTS.slice(1, 2));
    const seen = [], now = () => document.querySelector('#unlock-pop .toast');
    for (let el = now(); ; el = now()) {
      if (seen.at(-1)?.el !== el) seen.push({ el, text: el?.textContent });
      if (!el) return seen.map(x => x.text ?? 'nothing').join(' / ');
      render();                                     // (redrawing must not make it anew)
      await new Promise(done => setTimeout(done, 100));
    }
  });
  check(/^🏆Achievement unlockedFirst win \/ .*Achievement unlocked.+ \/ nothing$/u.test(story), `two at once follow each other, each once, and then they go away (${story})`);

  // ---- The pop-up over the other screens, and with other things ----
  const pops = await open();
  const visible = id => pops.evaluate(id => Boolean(document.querySelector(`#${id} .toast`)?.checkVisibility()), id);
  await pops.evaluate(() => { popUnlocked(ACHIEVEMENTS); render(); });          // (enough to last for all of this)
  check(await visible('unlock-pop'), 'it shows on the title screen');
  await pops.evaluate(() => { showThanks(); });
  const apart = await pops.evaluate(() => document.querySelector('#feedback-toast .toast').getBoundingClientRect().top >= document.querySelector('#unlock-pop .toast').getBoundingClientRect().bottom);
  check(await visible('feedback-toast') && apart, '...and the thanks for a report under it, not behind it');
  await pops.evaluate(() => { newRun(9); home.open = false; render(); });
  check(await pops.isVisible('#run') && await visible('unlock-pop'), 'it shows on the screen between two tables');
  check(await pops.evaluate(() => document.getElementById('unlock-pop').getAttribute('aria-live') === 'polite' &&
                                 ['results-achievements', 'run-unlocked'].every(id => !document.getElementById(id).hasAttribute('role'))), 'a screen reader hears of it from the pop-up only, not twice');
  await pops.evaluate(() => { popUnlocked(RUN_ACHIEVEMENTS.slice(0, 1), 'runAch'); clearUnlockPops('ach'); render(); });
  check(await visible('unlock-pop') && await pops.evaluate(() => unlockPops.length === 1), 'Reset takes away what was still to be shown, but only of its own mode');
  await pops.evaluate(() => { resetRunAchievements(); render(); });
  check(!(await visible('unlock-pop')) && await pops.evaluate(() => unlockPops.length === 0), '...and the other Reset the rest');

  // ---- It all fits, on small screens and in both languages ----
  for (const [width, height] of [[320, 568], [360, 640], [390, 844], [844, 390], [768, 1024]]) {
    for (const lang of ['en', 'es']) {
      await calm.setViewportSize({ width, height });
      await calm.evaluate(lang => { setLanguage(lang); popUnlocked(RUN_ACHIEVEMENTS.slice(0, 1), 'runAch'); render(); }, lang);
      const wrong = await calm.evaluate(() => {
        const panel = document.querySelector('#results .panel').getBoundingClientRect();
        const inside = [...document.querySelectorAll('.res-steps li')].every(li => {
          const box = li.getBoundingClientRect();
          return box.left >= panel.left && box.right <= panel.right && li.scrollWidth <= li.clientWidth + 1;
        });
        const pop = document.querySelector('#unlock-pop .toast').getBoundingClientRect();
        return [inside ? '' : 'a step sticks out', pop.left < 0 || pop.right > innerWidth ? 'the pop-up sticks out' : '',
                document.documentElement.scrollWidth > innerWidth ? 'scrolls sideways' : ''].filter(Boolean).join();
      });
      check(!wrong, `${width}x${height} ${lang}: the steps and the pop-up fit ${wrong}`);
      await calm.screenshot({ path: `${OUT}/scoring-${width}x${height}-${lang}.png` });
    }
  }

  await browser.close();
  finish();
})();
