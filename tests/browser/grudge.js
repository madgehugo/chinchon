// Browser test: what you see of The Pot and of Grudge in a run of "Abuela Takes No Prisoners" (needs
// Playwright; see README). The rules themselves are tested in tests.js; here it is about the switch, the
// button that spends a grudge, what is saved when, and the pot under your name.
const { chromium } = require('playwright');
const { makeChecker, noCpuClose, GAME_URL } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(GAME_URL);
  // Before Grudge is unlocked, nothing asks about it (what unlocks it: challenges.js, the test)
  await page.click('#home-new'); await page.click('#mode-run');
  check(await page.isHidden('#grudge-choice') && await page.evaluate(() => state.run.grudges === null && !state.run.grudgeOpen), 'Grudge is locked: no switch, and a run without it');
  await page.evaluate(() => { giveUpRun(state.run); localStorage.clear(); localStorage.setItem(CHALLENGES_KEY, JSON.stringify({ version: 1, done: { grudge: new Date().toISOString() } })); state.run = null; openHome(); });
  await page.reload();
  await noCpuClose(page);

  const run = () => page.evaluate(() => state.run);
  const savedRun = () => page.evaluate(() => JSON.parse(localStorage.getItem(RUN_STORAGE_KEY)).run);
  const record = () => page.evaluate(() => JSON.parse(localStorage.getItem(RUN_RECORD_KEY)));
  const newRunFromTitle = async () => { await page.click('#home-new'); await page.click('#mode-run'); };
  const turnGrudge = value => page.click(`#grudge + .segments [data-value="${value}"]`);
  const reload = async () => { await page.reload(); await noCpuClose(page); await page.click('#home-continue-run'); };
  // End the round with nobody closing, with these points for you (`total`: what you have before it)
  const endRound = (hand, total, theirs = 0) => page.evaluate(([hand, total, theirs]) => {
    const suits = { o: 'oros', c: 'copas', e: 'espadas', b: 'bastos' };
    clearTimeout(state.timer);
    state.totals = [total, theirs];
    // (each card changes places with the one you hold there, so that the deck stays whole: a save is checked for that)
    // The rival holds little, or the round might put them out.
    [hand, 'o5 o6 o7 c5 c6 c7 e3'].forEach((cards, p) => cards.split(' ').forEach((key, i) => {
      for (const place of [state.drawPile, state.discardPile, ...state.hands]) {
        const at = place.findIndex(card => card.suit === suits[key[0]] && card.value === Number(key.slice(1)));
        if (at >= 0) { [place[at], state.hands[p][i]] = [state.hands[p][i], place[at]]; break; }
      }
    }));
    endRoundStalemate(); clearTimeout(state.timer);
  }, [hand, total, theirs]);
  const BIG = 'o10 c10 e1 e2 e4 b2 b4', SMALL = 'o1 o2 o3 o4 c1 c2 c3';             // (33 points, and none)
  // Do these words show anywhere on the page?
  const mentions = async words => (await page.evaluate(() => document.body.innerText)).toLowerCase().includes(words);

  // ---- The first time: on, with an explanation, on the introduction of the first rival ----
  await newRunFromTitle();
  check(await page.isVisible('#run-grudge #grudge-choice') && (await run()).grudges === 0, 'the first run has the switch, and it is on');
  check(await page.isVisible('#grudge-text') && (await page.textContent('#grudge-text')).includes('20'), '...with an explanation');
  await turnGrudge('off');
  check((await run()).grudges === null && (await savedRun()).grudges === null && (await record()).grudge === false, 'off: this run has no grudges, and that is saved');
  await reload();
  check(await page.isVisible('#grudge-choice') && (await run()).grudges === null && await page.getAttribute('#grudge + .segments [data-value="off"]', 'aria-pressed') === 'true', '...also after a reload');
  await turnGrudge('on');
  check((await savedRun()).grudges === 0 && (await record()).grudge, 'on again');
  await turnGrudge('off');
  await page.click('#run-go');

  // ---- Off: nothing about it appears ----
  check((await record()).grudgeKnown, 'you have seen the explanation');
  await endRound(BIG, 0);
  check(!await mentions('grudge'), 'off: the results of a terrible round say nothing');
  await page.click('#res-next');
  await page.click('#seat-0 .seat-name');
  check(await page.isVisible('#run-info') && !await mentions('grudge'), '...nor does the panel about your charms');
  await page.click('#run-info-close');
  await endRound(SMALL, 0, 200);
  await page.click('#res-run');
  check((await run()).phase === 'charm' && !await mentions('grudge'), '...nor the choice of a charm');
  await page.click('#run-offer button'); await page.click('#run-go');
  check(await page.isHidden('#grudge-choice'), 'no switch before the second table');

  // ---- The choice is remembered for the next run, without the explanation ----
  await page.click('#run-title');
  await newRunFromTitle();                          // (an unfinished run: it asks first)
  check(await page.isHidden('#grudge-choice'), 'no level to choose yet: the switch is not on this screen');
  await page.click('#home-run-start');
  check(await page.isVisible('#grudge-choice') && await page.isHidden('#grudge-text') && (await run()).grudges === null, 'the next run is without them too, and explains nothing again');
  await turnGrudge('on');
  await page.click('#run-go');

  // ---- Earning them ----
  await endRound(SMALL, 0);
  check(!await mentions('grudge'), 'a good round earns none');
  await page.click('#res-next');
  await endRound(BIG, 0);
  check((await run()).grudges === 1 && (await page.textContent('#results-notice')).includes('1 of 2'), 'a terrible round: the results say that it earned you a grudge');
  await page.click('#res-next');
  await endRound(BIG, 0);
  await page.click('#res-next');
  await endRound(BIG, 0);
  check((await run()).grudges === 2 && (await page.textContent('#results-notice')).includes('2 of 2'), '...two at most');
  await page.click('#res-next');
  await page.click('#seat-0 .seat-name');
  check((await page.textContent('#run-info-grudge')).includes('You hold 2 of 2'), 'the panel about your charms says how many you hold');
  await page.click('#run-info-close');

  // ---- Spending them ----
  await endRound(SMALL, 0, 200);
  await page.click('#res-run');
  const first = (await run()).offer;
  await page.click('#run-offer button');
  check(await page.isEnabled('#run-go'), 'a charm is picked');
  await page.dblclick('#grudge-spend');
  const second = await run();
  check(second.grudges === 1 && second.offer.length === 3 && !second.offer.some(id => first.includes(id)), 'a double tap spends one grudge, for three other charms');
  check(await page.isDisabled('#run-go') && await page.getAttribute('#run-offer button', 'data-charm') === second.offer[0], '...and nothing is picked any more');
  check((await savedRun()).offer.join() === second.offer.join() && (await savedRun()).grudges === 1, 'it is saved at once');
  await reload();
  check((await run()).offer.join() === second.offer.join() && (await run()).grudges === 1, '...so a reload does not bring back the old charms or the grudge');
  await page.click('#grudge-spend');
  check((await run()).grudges === 0 && await page.isHidden('#grudge-spend'), 'the last one spent: the button is gone');
  check(await page.evaluate(() => document.activeElement.closest('#run-offer') !== null), '...and the keyboard is at the new charms');

  // ---- The second tap of a double tap finds the buttons moved: it must do nothing ----
  await page.evaluate(() => { state.run.grudges = 1; render(); runView.spentAt = -Infinity; });
  await page.evaluate(() => { document.getElementById('grudge-spend').click(); document.getElementById('run-title').click(); });
  check((await run())?.grudges === 0 && await page.isVisible('#run'), 'a second tap right after the last grudge does not leave the screen');

  // ---- With levels to choose, the switch is there ----
  await page.evaluate(() => { runRecord.unlocked = 2; localStorage.setItem(RUN_RECORD_KEY, JSON.stringify(runRecord)); });
  await page.reload();
  await newRunFromTitle();
  check(await page.isVisible('#home-grudge #grudge-choice') && await page.isHidden('#grudge-text'), 'with levels open the switch is beside them');
  const before = JSON.stringify(await savedRun());
  await turnGrudge('off');
  check(!(await record()).grudge && JSON.stringify(await savedRun()) === before, '...and leaves the unfinished run alone');
  await page.click('#home-run-start');
  check(await page.isHidden('#grudge-choice') && (await run()).grudges === null, '...and the first rival does not ask again');

  // ---- On the first rival's introduction the switch says how THIS run is played ----
  await page.evaluate(() => {
    Object.assign(runRecord, { grudge: false, grudgeKnown: false }); localStorage.setItem(RUN_RECORD_KEY, JSON.stringify(runRecord));
    newRun(5, 0, { grudge: true }); render();
  });
  check(await page.getAttribute('#grudge + .segments [data-value="on"]', 'aria-pressed') === 'true', 'the last choice was off, but this run has grudges: the switch says on');
  await turnGrudge('off');
  check((await run()).grudges === null, '...and off works');

  // ---- Another tab changed the choice meanwhile: a new run is what this screen shows ----
  await page.evaluate(() => {
    openHome(); showStep('run');
    Object.assign(runRecord, { grudge: true, grudgeKnown: false }); render();
    localStorage.setItem(RUN_RECORD_KEY, JSON.stringify({ ...runRecord, grudge: false }));
  });
  await page.click('#home-run-start');
  check((await run()).grudges === 0, 'the screen said on, so the run has grudges');
  // ...but with no switch on the screen, what counts is the last choice, wherever it was made
  await page.evaluate(() => {
    Object.assign(runRecord, { grudge: true, grudgeKnown: true });
    localStorage.setItem(RUN_RECORD_KEY, JSON.stringify({ ...runRecord, grudge: false }));
    startRun(0);
  });
  check((await run()).grudges === null, 'New run on the last screen of a run: the choice made in another tab counts');
  await page.evaluate(() => { runRecord.grudge = false; localStorage.setItem(RUN_RECORD_KEY, JSON.stringify(runRecord)); });

  // ---- The run is won in a terrible round: a grudge is no use any more ----
  await page.evaluate(() => { newRun(5, 0, { grudge: true }); state.run.table = 6; dealTable(); startTable(); });
  await endRound(BIG, 0);
  check((await run()).phase === 'playing' && !await mentions('grudge'), 'against La Abuela there is no charm left to choose, so the results speak of no grudge');
  await page.click('#res-next');
  await endRound(BIG, 0, 200);
  check((await run()).phase === 'won' && !await mentions('grudge'), 'after La Abuela is beaten the results speak of no grudge');

  // ---- While the points are counted, the panel about your charms does not tell how many you hold ----
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => { newRun(5, 0, { grudge: true }); startTable(); });
  await endRound(BIG, 0);
  const told = await page.evaluate(() => { setRunInfoOpen(true); return [countingPoints(), document.getElementById('run-info-grudge').textContent]; });
  check(told[0] && !told[1].includes('You hold'), 'the points are still being counted: the panel does not say how many grudges');
  await page.evaluate(() => finishCounting());
  check((await page.textContent('#run-info-grudge')).includes('You hold 1 of 2'), '...and then it does');
  await page.evaluate(() => setRunInfoOpen(false));
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // ---- Reset record keeps the choice; a run from before Grudge has no switch ----
  await page.evaluate(() => resetRunRecord());
  check((await record()).grudge === false && (await record()).grudgeKnown, 'Reset record keeps the choice');
  await page.evaluate(() => {
    runRecord.unlocked = 0; runRecord.grudgeKnown = false;
    newRun(5);
    const old = JSON.parse(JSON.stringify(snapshotGame()));
    old.version = 14; delete old.pots;
    for (const field of ['pool', 'grudgeOpen', 'grudges', 'rerolls', 'feats']) delete old.run[field];
    restoreGame(old); render();
  });
  check((await run()).phase === 'rival' && await page.isHidden('#grudge-choice') && !await mentions('grudge'), 'a run from before Grudge says nothing about it');

  // ---- The Pot, under your name ----
  await noCpuClose(page);
  const pot = () => page.textContent('#seat-0 .pot-count');
  const status = () => page.textContent('#status');
  await page.evaluate(() => {
    newRun(5, 0, { pool: charmIds() });
    state.run.charms = ['pot']; dealTable(); startTable(); clearTimeout(state.timer);
    const suits = { o: 'oros', c: 'copas', b: 'bastos' };
    state.hands[0] = ['o1', 'o2', 'o3', 'c5', 'c6', 'c7', 'b2', 'b12'].map(key => ({ suit: suits[key[0]], value: Number(key.slice(1)) }));
    state.lastDrawn = state.hands[0][7];
    Object.assign(state, { phase: 'discard', currentPlayer: 0, turns: 4 }); setStatus(msg('msg.drewDeck', { who: 0 })); render();
  });
  check(await pot() === '0→3' && (await status()).includes('+3'), 'you could close: playing on would put 3 in the pot, under your name and in the status line');
  await page.click('#close-btn');
  check(await pot() === '0', '...but not while you choose the card to close with');
  await page.click('#close-btn');
  await page.evaluate(() => { state.pots[0] = 12; render(); });
  check(await pot() === '12' && !(await status()).includes('+'), 'a full pot does not grow');
  await page.evaluate(() => { state.pots[0] = 6; render(); });
  await page.click('#hand-0 .card:last-child');
  check(await page.evaluate(() => state.pots[0]) === 9 && await pot() === '9', 'you play on: 9');
  check((await page.getAttribute('#seat-0 .seat-more', 'aria-label')).includes('9 points in the pot'), '...also for a screen reader');
  await page.evaluate(() => { clearTimeout(state.timer); state.run.charms = ['pot', 'umbrella']; state.run.confiscated = 'pot'; render(); });
  check(await page.locator('.pot-count').count() === 0, 'La Abuela has confiscated it: no pot');
  await page.evaluate(() => { newRun(5); startTable(); clearTimeout(state.timer); });
  check(await page.locator('.pot-count').count() === 0, 'without the charm there is no pot');

  await browser.close();
  finish();
})();
