// Browser test: the screens of "Abuela Takes No Prisoners" (ui_run.js; needs Playwright, see README).
// A whole run by pressing what a player presses, with reloads on the way, then a lost one, and the way
// between the two modes on the title screen. (What a run counts for is tested in run.js.)
const { chromium } = require('playwright');
const { GAME_URL, OUT, makeChecker, noCpuClose } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  const seen = id => page.isVisible(`#${id}`);
  const text = id => page.innerText(`#${id}`);
  const hand = () => page.evaluate(() => state.hands[0].map(cardKey).join(' '));
  const run = () => page.evaluate(() => state.run);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const goHome = async () => { await page.reload(); await noCpuClose(page); };
  // End the table with a round nobody closes: the loser is far over the limit
  const endTable = won => page.evaluate(won => {
    clearTimeout(state.timer);
    state.totals = won ? [-60, 200] : [200, 0];
    endRoundStalemate();
  }, won);

  await page.goto(GAME_URL);
  await noCpuClose(page);
  await page.click('#tutorial-no');

  // ---- A Classic game first, to come back to ----
  await page.click('#home-new');
  check(await seen('home-modes') && (await text('mode-run')).startsWith('Abuela Takes No Prisoners'), 'New game asks which of the two');
  await page.click('#mode-classic');
  check(await seen('home-classic'), 'Classic leads to its settings');
  await page.keyboard.press('Escape');
  check(await seen('home-modes'), 'Escape goes one step back');
  await page.click('#mode-classic');
  await page.click('#home-start');
  const classicHand = await hand();
  await page.click('#home-btn');

  // ---- A new run ----
  await page.click('#home-new');
  await page.click('#mode-run');
  check(await seen('run') && !(await seen('table')) && !(await seen('home')), 'a run starts at once, on its own screen');
  check(await text('run-table') === 'Table 1 of 6' && await text('run-heading') === 'El Primo' && await text('run-rule') === 'Plays by the usual rules.',
        'which table, who, and by which rules');
  check((await text('run-quote')).includes('Drinks are on you today.'), 'the rival says something when you meet');
  check(!(await seen('run-charms')), 'no charms yet');
  await page.click('#run-go');
  check(await seen('table') && !(await seen('run')) && (await text('round-chip')) === 'Table 1 · Round 1', 'Sit down: the table');
  check((await page.innerText('#seat-1 .seat-name')).includes('El Primo'), 'the rival is called by name');
  check(!(await seen('undo-btn')) && !(await seen('charm-btns')), 'no Undo, and no buttons for charms you do not have');

  // ---- What is not there in a run ----
  await page.click('#settings-btn');
  check(await seen('lang') && !(await seen('settings-game')), 'Settings has nothing about the game');
  await page.evaluate(() => { const s = document.getElementById('sort-mode'); s.value = 'suit'; s.dispatchEvent(new Event('change')); });
  await page.keyboard.press('Escape');
  await page.click('#hints-btn');
  check(await page.evaluate(() => state.showHints) && !(await seen('advice')), 'Hints work, but no move is suggested');
  await page.click('#hints-btn');

  // ---- Win it: the results, then the choice of a charm ----
  await endTable(true);
  check(await seen('results') && (await text('results')).includes('You beat El Primo!') && (await text('results')).includes('I was just warming up.') && !(await seen('res-newgame')), 'a table won: the results say so, and so does the rival');
  await page.click('#res-run');
  check(await seen('run-offer') && !(await seen('results')) && await page.locator('#run-offer .charm').count() === 3 && await page.isDisabled('#run-go'),
        'three charms, and nothing to take before you pick one');
  const { offer } = await run();
  await goHome();
  check((await text('home-continue-run')).includes('Abuela Takes No Prisoners, table 1 of 6') && await seen('home-continue'), 'after a reload the title screen offers both games');
  check(await page.evaluate(() => document.getElementById('home-continue-run').nextElementSibling.id === 'home-continue'), '...the latest first');
  await page.click('#home-continue-run');
  const shown = () => page.locator('#run-offer .charm').evaluateAll(list => list.map(el => el.dataset.charm).join());
  check(await seen('run-offer') && await shown() === offer.join(), 'Continue goes straight to the same three charms');
  await page.locator('#run-offer .charm').nth(0).click();
  await page.locator('#run-offer .charm').nth(1).click();
  check(await page.locator('#run-offer .charm[aria-pressed="true"]').count() === 1 && await fits(), 'you can change your mind');
  await page.click('#run-go');
  check((await run()).charms.join() === offer[1] && await text('run-heading') === 'La Vecina' && await page.locator('#run-chips button').count() === 1,
        'Take it: the charm is yours, and the next rival waits');
  await page.click('#run-chips button');
  check(await seen('run-info') && await seen('run-info-close'), 'a tap on a charm explains it');
  await page.keyboard.press('Escape');
  check(!(await seen('run-info')) && await seen('run'), 'Escape closes that only');

  // ---- The rest of the tables, with Second Look among the charms ----
  for (const table of [2, 3, 4, 5]) {
    await page.click('#run-go');
    if (table === 3) {
      check((await page.innerText('#seat-1 .seat-name')).includes('Closes: you pay +3'), "El Camarero's rule is under their name");
      await page.click('#seat-1 .seat-name');
      check((await text('run-info')).includes('you pay 3 extra points') && await page.locator('#run-info-charms li').count() === 2, 'a tap on it explains it, and your charms');
      await page.click('#run-info-close');
      // They close: the results say where the extra points come from
      await page.evaluate(() => {
        clearTimeout(state.timer);
        const want = keys => keys.map(key => createDeck().find(card => cardKey(card) === key));
        state.hands[1] = want(['o1', 'o2', 'o3', 'c4', 'c5', 'c6', 'b2', 'e12']);
        state.hands[0] = want(['b3', 'e10', 'c1', 'o7', 'b5', 'e3', 'c11']);
        state.currentPlayer = 1; state.phase = 'discard'; state.turns = 8;
        closeRound(1, 7);
      });
      check((await text('results')).includes('+3 because El Camarero closed'), 'the results show the three extra points');
      await page.keyboard.press('Enter');
      check(await page.evaluate(() => state.round === 2 && !state.gameOver), 'Enter: the next round of the same table');
    }
    await endTable(true);
    // (Enter does the same as the button in the results, once they are put away)
    if (table === 4) {
      await page.click('#res-hide');
      await page.waitForFunction(() => document.activeElement === document.body);      // (the browser lets go of the hidden button)
      await page.keyboard.press('Enter');
    } else await page.click('#res-run');
    // Make sure of Second Look at the last choice
    if (table === 5) await page.evaluate(() => {
      if (!state.run.charms.includes('secondLook')) { state.run.offer[0] = 'secondLook'; render(); }
    });
    await page.locator('#run-offer .charm').nth(0).click();
    await page.click('#run-go');
  }
  check(await text('run-heading') === 'La Abuela' && await page.locator('#run-chips button').count() === 5, 'table 6: La Abuela, and five charms');
  await page.screenshot({ path: `${OUT}/run-abuela-390.png` });
  await page.click('#run-go');

  // ---- Second Look ----
  check(await seen('redraw-btn') && await page.isDisabled('#redraw-btn'), 'Second Look has a button, off before you draw');
  await page.waitForFunction(() => state.currentPlayer === 0 && state.phase === 'draw');
  await page.click('#draw-pile .card');
  await page.waitForFunction(() => state.phase === 'discard');
  const drawn = await page.evaluate(() => cardKey(state.lastDrawn));
  check(await page.isEnabled('#redraw-btn'), 'on after a draw from the pile');
  await page.waitForTimeout(400);
  const moving = await page.evaluate(() => {
    document.getElementById('redraw-btn').click();
    return document.getAnimations().filter(a => a.effect.target.closest?.('#hand-0') && a.constructor.name === 'Animation').length;
  });
  check(moving > 0, 'the new card slides in');
  check(await page.evaluate(drawn => state.hands[0].length === 8 && cardKey(state.lastDrawn) !== drawn && cardKey(state.drawPile[0]) === drawn, drawn),
        'another card, and the first is at the bottom of the pile');
  check(await page.isDisabled('#redraw-btn'), 'once per round');
  await page.screenshot({ path: `${OUT}/run-table-390.png` });
  check(await fits(), 'the fullest table fits');

  // ---- The other charms that are moves: each at a fresh table where it can be used ----
  const buttons = () => page.locator('#charm-btns button:visible').count();
  const sit = charms => page.evaluate(charms => {
    state.run.charms = charms;
    dealTable();
    clearTimeout(state.timer);
    state.run.phase = 'playing';
    const want = keys => keys.split(' ').map(key => createDeck().find(card => cardKey(card) === key));
    state.hands = [want('o1 c2 e4 b6 o7 c10 e12'), want('o2 c4 e6 b7 o10 c11 b12')];
    const held = new Set(state.hands.flat().map(cardKey));
    const rest = createDeck().filter(card => !held.has(cardKey(card)));
    state.discardPile = rest.splice(0, 6);
    state.drawPile = rest;
    render();
  }, charms);
  const top = pile => page.evaluate(pile => cardKey(state[pile].at(-1)), pile);

  await sit(['peephole', 'switcheroo', 'rummage', 'stickyFingers', 'siesta']);
  check(await buttons() === 5 && await fits(), 'five charms that are moves: five buttons');
  await page.click('#peek-btn');
  check(await page.locator('#draw-pile .card:not(.back)').count() === 1 && await page.isDisabled('#peek-btn'), 'Peephole turns the next card up');
  await page.screenshot({ path: `${OUT}/run-moves-390.png` });

  const swapped = await top('discardPile');
  await page.click('#swap-btn');
  check((await text('status')) === 'Choose the card to give away.' && await page.getAttribute('#swap-btn', 'aria-pressed') === 'true', 'The Switcheroo asks for a card');
  await page.keyboard.press('Escape');
  check(await page.getAttribute('#swap-btn', 'aria-pressed') === 'false' && await hand() === 'o1 c2 e4 b6 o7 c10 e12', 'Escape: no swap after all');
  await page.click('#swap-btn');
  await page.locator('#hand-0 .card').last().click();
  check((await hand()).split(' ').includes(swapped) && await top('discardPile') === 'e12' && await page.isDisabled('#swap-btn'), '...and a tap gives it for the top discard');

  await page.click('#steal-btn');
  await page.locator('#hand-0 .card').first().click();
  check(await page.evaluate(() => state.hands[1].some(card => cardKey(card) === 'o1') && state.hands[0].length === 7 && state.phase === 'draw'), 'Sticky Fingers: your card is with the rival');

  await page.click('#siesta-btn');
  check((await page.innerText('#seat-1 .seat-name')).includes('💤'), 'Siesta shows beside the name of the rival');

  await page.click('#dig-btn');
  check(await seen('dig') && await page.locator('#dig-cards button').count() === 5, 'Rummage shows the last five discards');
  await page.screenshot({ path: `${OUT}/run-dig-390.png` });
  await page.click('#dig-cancel');
  check(!(await seen('dig')) && await page.isEnabled('#dig-btn'), 'Cancel leaves the charm for later');
  await page.click('#dig-btn');
  await page.locator('#dig-cards button').first().click();
  check(!(await seen('dig')) && await page.evaluate(() => state.phase === 'discard' && state.hands[0].length === 8 && state.discardPile.length === 5), 'one of them is your draw');
  await page.locator('#hand-0 .card').first().click();
  await page.waitForFunction(() => state.currentPlayer === 0 && state.phase === 'draw' && state.turns === 2);
  check((await text('status')).includes('El Primo is asleep.') || (await text('status')).includes('La Abuela is asleep.'), 'the sleeping rival misses the turn');

  await sit(['freshHand', 'ordago']);
  check(await buttons() === 2 && await fits(), 'two charms: two buttons');
  await page.screenshot({ path: `${OUT}/run-two-moves-390.png` });
  await page.click('#newHand-btn');
  check(await hand() !== 'o1 c2 e4 b6 o7 c10 e12' && await page.isDisabled('#newHand-btn'), 'Fresh Hand: seven other cards');
  await page.click('#ordago-btn');
  check((await text('round-chip')).includes('×2') && (await text('status')).startsWith('Órdago'), 'Órdago: the top bar keeps saying that the round counts double');
  await page.evaluate(() => { state.totals = [-200, 0]; endRoundStalemate(); });
  check((await text('results')).includes('×2: Órdago'), '...and so do the results');
  await page.click('#res-hide');

  // ---- Reload during a table, then the end of the run ----
  await sit(['secondLook']);
  const held = await hand();
  await goHome();
  await page.click('#home-continue-run');
  check(await seen('table') && await hand() === held, 'a reload during a table: Continue goes on there');
  await endTable(true);
  await page.click('#res-run');
  check(await text('run-heading') === 'You beat La Abuela!' && await text('run-go') === 'New run', 'the end of a run won');
  await page.click('#run-title');
  check(!(await seen('home-continue-run')) && await seen('home-continue'), 'a finished run is not offered to continue');

  // ---- The records of both modes ----
  await page.click('#home-records');
  const sheet = await text('scores');
  check(await seen('record') && await seen('run-record') && await seen('run-achievements') && sheet.includes('6 / 6') && sheet.includes('Part of the Family'),
        'the title screen has the records of both modes');
  await page.click('#run-record-reset');
  await page.click('#run-record-yes');
  check(!(await text('run-record')).includes('6 / 6') && await page.evaluate(() => 'family' in runAchievements.unlocked), 'its record can be reset by itself');
  await page.keyboard.press('Escape');

  // ---- Losing, and a new run from there ----
  await page.click('#home-new');
  await page.click('#mode-run');
  await page.click('#run-go');
  await page.click('#scores-btn');
  check(await seen('run-record') && !(await seen('record')) && !(await seen('achievements')), 'at a table, only the records of its own mode');
  await page.keyboard.press('Escape');
  await endTable(false);
  check((await text('results')).includes('El Primo wins the table') && (await text('results')).includes("I'll teach you one day."), 'a table lost, and what the rival says to that');
  await page.click('#res-run');
  check(await text('run-line') === 'El Primo beat you at table 1 of 6. The run is over.', 'how far you got');
  const lostId = (await run()).id;
  await page.click('#run-go');
  check((await run()).id !== lostId && await text('run-heading') === 'El Primo' && !(await seen('home')), 'New run starts another');

  // ---- A new run over an unfinished one asks first ----
  const kept = (await run()).id;
  await page.click('#run-title');
  await page.click('#home-new');
  await page.click('#mode-run');
  check(await seen('home-run') && (await text('home-run-replaces')).includes('table 1 of 6'), 'an unfinished run is not replaced without asking');
  await page.click('#home-run-keep');
  await page.click('#home-continue-run');
  check((await run()).id === kept, 'Keep my run keeps it');
  await page.click('#run-title');
  const before = await page.evaluate(() => runRecord.runs);
  await page.click('#home-new');
  await page.click('#mode-run');
  await page.click('#home-run-start');
  check((await run()).id !== kept && await page.evaluate(() => runRecord.runs) === before + 1, 'New run: the old one counts as lost');

  // ---- Spanish, the tutorial from a run, and back to Classic ----
  await page.click('#run-go');
  await page.evaluate(() => setLanguage('es'));
  check((await text('round-chip')) === 'Mesa 1 · Ronda 1', 'Spanish');
  await page.evaluate(() => setLanguage('en'));
  const inRun = await hand();
  await page.evaluate(() => startTutorial());
  await page.click('#settings-btn');
  check(!(await seen('settings-game')), 'the tutorial from a run has no settings of a game either');
  await page.keyboard.press('Escape');
  await page.evaluate(() => endTutorial());
  check(await hand() === inRun && await seen('table'), '...and goes back to the run');
  await page.click('#home-btn');
  await page.click('#home-continue');
  check(await hand() === classicHand && await seen('undo-btn') && await page.evaluate(() => state.run === null && state.sortMode === 'suit' && rulesFor(0).scoreLimit === 100),
        'Classic is as it was, with its own rules, and with the sort order chosen during the run');
  await page.click('#settings-btn');
  check(await seen('settings-game'), '...and its settings are back');

  await browser.close();
  finish();
})();
