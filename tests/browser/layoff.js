// Browser test: New game closes Settings, the striped Hints bar for a card that fits two
// melds, and laying off leftover cards (automatic and manual) on the results screen
const { chromium } = require('playwright');
const { OUT, makeChecker, noCpuClose, openTable } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const { errors, check, finish } = makeChecker();
  page.on('pageerror', e => errors.push(e.message));
  await openTable(page);
  await page.evaluate(() => newGame(2));
  await noCpuClose(page);
  const vis = (id) => page.locator(id).isVisible();
  const read = (fn) => page.evaluate(fn);

  // --- A: New game in the Settings sheet closes the sheet ---
  await page.click('#settings-btn');
  check(await vis('#settings-sheet'), 'A Settings opens');
  await page.click('#new-game');
  check(!(await vis('#settings-sheet')) && !(await read(() => state.showSettings)), 'A New game closes Settings');

  // --- B: Hints: 3-3-3-3 with 4-5-6 of bastos, the 3 of bastos fits either meld ---
  await page.evaluate(() => {
    const c = (value, suit) => ({ value, suit });
    state.hands[0] = [c(3,'oros'), c(3,'copas'), c(3,'espadas'), c(3,'bastos'), c(4,'bastos'), c(5,'bastos'), c(6,'bastos')];
    state.showHints = true;
    render();
  });
  const shared = await page.locator('#hand-0 .card.meld-shared').count();
  check(shared === 1, `B one card has the striped bar (got ${shared})`);
  check(await read(() => document.querySelector('#hand-0 .card.meld-shared').title.startsWith('3')), 'B the striped card is the 3');
  await page.screenshot({ path: OUT + '/hints-shared.png' });
  await page.evaluate(() => { state.showHints = false; render(); });

  // CPU 1 closes on 2 points (runs 1-2-3 oros and 4-5-6 copas, the 2 of bastos left over), you
  // hold the 4 of oros and the 7 and 10 of copas, CPU 2 a group of 7s and the 3 of bastos
  const closeWith = (mode) => page.evaluate((mode) => {
    const c = (value, suit) => ({ value, suit });
    state.layoffMode = mode;
    state.hands[0] = [c(4,'oros'), c(7,'copas'), c(10,'copas'), c(12,'bastos'), c(11,'bastos'), c(5,'espadas'), c(3,'bastos')];
    state.hands[1] = [c(1,'oros'), c(2,'oros'), c(3,'oros'), c(4,'copas'), c(5,'copas'), c(6,'copas'), c(2,'bastos'), c(12,'espadas')];
    state.hands[2] = [c(7,'oros'), c(7,'espadas'), c(7,'bastos'), c(1,'copas'), c(1,'espadas'), c(6,'bastos'), c(10,'oros')];
    state.totals = [0, 0, 0];
    state.currentPlayer = 1; state.phase = 'discard'; state.turns = 9;
    closeRound(1, 7);
  }, mode);

  // --- C: automatic: you lay off 4 of oros, 7 and 10 of copas (21 points) ---
  await closeWith('auto');
  check(await read(() => state.layoff === null && state.roundResult.points[0] === 28), 'C auto: your points drop from 49 to 28');
  check(await page.locator('.res-row .card.laid').count() === 3, 'C auto: three laid-off cards on the melds');
  check(await page.locator('.res-group.laidoff .card').count() === 3, 'C auto: your row shows the cards you laid off');
  check(await vis('#res-next'), 'C auto: Next round straight away');
  await page.screenshot({ path: OUT + '/layoff-auto.png', fullPage: true });
  await page.click('#res-next');

  // --- D: manual: the round waits for you; place 7 then 10 of copas by tapping ---
  await closeWith('manual');
  check(await read(() => awaitingLayoff(0)), 'D manual: waiting for you');
  check(await vis('#res-layoff-done') && !(await vis('#res-next')), 'D manual: Done instead of Next round');
  check(await page.locator('#next-btn').isDisabled(), 'D manual: the Next round button under the table is off');
  const yourLeftover = (n) => page.locator('.res-row').first().locator('.res-group.leftover .card').nth(n);
  const copasRun = page.locator('.res-row').nth(1).locator('.res-group.meld').nth(1);
  // The line above the buttons says what to do next, or why a tap did nothing (compared with the text of a key)
  const says = (key, vars) => page.evaluate(([key, vars]) => document.getElementById('res-layoff-note').textContent === t(key, vars), [key, vars]);
  const noteInView = () => page.evaluate(() => {
    const note = document.getElementById('res-layoff-note').getBoundingClientRect(), panel = document.querySelector('#results .panel').getBoundingClientRect();
    const [done, hide] = ['res-layoff-done', 'res-hide'].map(id => document.getElementById(id).getBoundingClientRect().top);
    return done === hide && note.height > 0 && note.top >= panel.top && note.bottom <= innerHeight && note.left >= panel.left && note.right <= panel.right;
  });
  check(await says('res.layoff.pick') && await noteInView(), 'D manual: the results say how to lay off');
  // your leftovers sorted by rank: 3b 4o 5e 7c 10c 11b 12b
  await yourLeftover(3).click();
  check(await page.locator('.res-group.leftover .card.picked').count() === 1, 'D manual: the picked card is marked');
  check(await page.locator('.res-group.meld.target').count() >= 3, 'D manual: other players\' melds become targets');
  check(await says('res.layoff.place'), 'D manual: with a card picked they ask for the meld');
  await copasRun.click();
  check(await says('res.layoff.more'), 'D manual: with a card laid off they say how to take it back');
  await yourLeftover(3).click();                     // the 10 of copas, now 4th
  await copasRun.locator('.card.laid').click();      // (on the 7: with a card picked, a tap on any card of the meld lays it off)
  check(await read(() => state.roundDetail[0].laidOff.length === 2 && state.roundDetail[0].points === 32), 'D manual: 7 and 10 laid off');
  await yourLeftover(0).click();                     // 3 of bastos fits nowhere
  await copasRun.click();
  const bastos3 = { value: 3, suit: 'bastos' }, copas7 = { value: 7, suit: 'copas' };
  check(await says('msg.layoffNoFit', { card: bastos3 }) && await noteInView(), 'D manual: a card that does not fit is refused, and the results say so');
  check(await page.locator('.res-group.target, .res-group .card.picked').count() === 0, 'D manual: after that no card is picked and no meld waits for one');
  await copasRun.click();                            // (a second tap once gave an error, which finish() reports)
  check(await read(() => state.roundDetail[0].laidOff.length === 2 && awaitingLayoff(0)), 'D manual: a second tap on the meld does nothing');
  await page.evaluate(() => { setLanguage('es'); render(); });
  check(await says('msg.layoffNoFit', { card: bastos3 }), 'D manual: ...in the other language too');
  await page.evaluate(() => { setLanguage('en'); render(); });
  await copasRun.locator('.card.laid').first().click();      // the 7 of copas: the 10 hangs on it
  check(await says('msg.takeBackHeld', { card: copas7 }) && await read(() => state.roundDetail[0].laidOff.length === 2),
        'D manual: a card that another one needs cannot be taken back, and the results say why');
  await yourLeftover(0).click();
  check(await says('res.layoff.place'), 'D manual: the next tap takes the refusal away');
  await yourLeftover(0).click();
  // Online the move is sent and the answer takes a moment: until then the meld must not wait for a card either.
  // You lay off a card and pick another one before the answer: the answer takes the first card out of the row,
  // and the pick must stay on the same card (the last one here: its old position no longer exists)
  await page.evaluate(() => {
    window.realAct = act;
    state.showHints = true;
    act("takeBack", 1, 1, state.roundDetail[1].melds[1].laid.length - 1);      // (the 10 of copas is in your hand again)
    window.late = [];
    act = (...move) => window.late.push(move);
  });
  const pickedKey = () => page.evaluate(() => layoffPick);
  await yourLeftover(3).click();
  await copasRun.click();
  check(await page.locator('.res-group.target').count() === 0, 'D manual: laying off drops the pick at once');
  await yourLeftover(5).click();
  const before = await pickedKey();
  await page.evaluate(() => { act = window.realAct; window.late.forEach(move => act(...move)); });
  check(await read(() => window.late.length === 1 && state.roundDetail[0].laidOff.length === 2), 'D manual: the late answer lays off the first card');
  check(before !== null && await pickedKey() === before, 'D manual: the pick stays on the card you picked');
  check(await page.locator('.res-row').count() === 3, 'D manual: and all three rows are there');
  await yourLeftover(4).click();                     // (drops the pick)
  await page.evaluate(() => { state.showHints = false; render(); });
  // A refusal goes away with the results
  await yourLeftover(0).click();
  await copasRun.click();
  check(await says('msg.layoffNoFit', { card: bastos3 }), 'D manual: refused again');
  const rewrites = await page.evaluate(() => {
    const seen = new MutationObserver(() => {});
    seen.observe(document.getElementById('res-layoff-note'), { childList: true, characterData: true, subtree: true });
    render(); render();
    return seen.takeRecords().length;
  });
  check(rewrites === 0, 'D manual: drawing the page again does not write the same line again (a screen reader would repeat it)');
  await page.click('#res-hide');
  await page.click('#results-btn');
  check(await says('res.layoff.more'), 'D manual: hiding the results takes the refusal away');
  await page.screenshot({ path: OUT + '/layoff-manual.png', fullPage: true });
  await page.click('#res-layoff-done');
  check(await read(() => state.layoff === null && state.totals[0] === 32), 'D manual: Done scores the round');
  check(await vis('#res-next') && !(await vis('#res-layoff-note')), 'D manual: Next round after Done, and the line is gone');

  // The round ends behind hidden results right after a refusal (online: your time ran out)
  await page.click('#res-next');
  await closeWith('manual');
  await yourLeftover(0).click();
  await copasRun.click();
  await page.evaluate(() => { state.showResults = false; humanLayoffDone(0); nextRound(); });
  await closeWith('manual');
  check(await says('res.layoff.pick'), 'D manual: the next lay-off does not begin with an old refusal');
  // Nothing left: only Done, or taking a card back
  await page.evaluate(() => { const d = state.roundDetail[0]; d.laidOff.push(...d.unmatched.splice(0)); render(); });
  check(await says('res.layoff.all'), 'D manual: with everything laid off they say so');
  await page.click('#res-layoff-done');

  // --- E: the setting is in Settings, and a close with -10 allows no lay-off ---
  check(await page.locator('#layoff option').count() === 3, 'E three lay-off options');
  await page.click('#res-next');
  await page.evaluate(() => {
    const c = (value, suit) => ({ value, suit });
    state.layoffMode = 'auto';
    state.hands[0] = [c(4,'oros'), c(7,'copas'), c(10,'copas'), c(12,'bastos'), c(11,'bastos'), c(5,'espadas'), c(3,'bastos')];
    state.hands[1] = [c(1,'oros'), c(2,'oros'), c(3,'oros'), c(4,'copas'), c(5,'copas'), c(6,'copas'), c(7,'copas'), c(12,'espadas')];
    state.currentPlayer = 1; state.phase = 'discard'; state.turns = 9;
    closeRound(1, 7);
  });
  check(await read(() => state.roundResult.points[1] === -10 && state.roundDetail[0].laidOff.length === 0), 'E no lay-off after a -10 close');

  await browser.close();
  finish();
})();
