// Browser test: the game in progress is saved and continues after a reload (needs Playwright; see README)
const { chromium } = require('playwright');
const { makeChecker, noCpuClose, openTable, newGameFromTitle, reloadTable } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const page = await browser.newPage({ viewport: { width: 1000, height: 1100 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await openTable(page);

  // A reload replaces the page, so the test's changes to the CPUs must be made again each time
  const reload = async () => { await reloadTable(page); await noCpuClose(page); };
  const handKeys = () => page.evaluate(() => state.hands[0].map(cardKey).join(' '));
  // Card animations running in the hands (the deal animation would show here)
  const handAnimations = () => page.evaluate(() => document.getAnimations()
    .filter(a => a.effect && a.effect.target && a.effect.target.closest('[id^="hand-"]')).length);

  await page.evaluate(() => { CPU_PAUSE.draw = 450; CPU_PAUSE.discard = 350; CPU_PAUSE.undo = 0; newGame(2); });
  await noCpuClose(page);
  await page.waitForFunction(() => state.currentPlayer === 0 && state.phase === 'draw', null, { timeout: 15000 });

  // Your turn, card drawn: after a reload it is the same hand, still your discard, drawn card still marked
  await page.click('#draw-pile .card');
  const hand = await handKeys();
  const totals = await page.evaluate(() => state.totals.join(' '));
  await reload();
  check(await handKeys() === hand, 'same hand after a reload');
  check(await page.evaluate(() => state.currentPlayer === 0 && state.phase === 'discard'), 'still your turn to discard');
  check(await page.evaluate(() => state.hands[0].includes(state.lastDrawn)), 'the drawn card is the very card in your hand');
  check((await page.locator('#hand-0 .card.just-drawn').count()) === 1, 'the drawn card is still marked');
  check(await handAnimations() === 0, 'no deal animation when a game is continued');
  check(await page.evaluate(() => state.status.length === 1 && state.status[0].key === 'msg.drewDeck'), 'the status line asks for a discard, not for a draw');

  // Reload while a CPU is between drawing and discarding: it finishes its turn and play comes back to you
  await page.locator('#hand-0 .card').nth(0).click();
  await page.waitForFunction(() => state.currentPlayer !== 0 && state.phase === 'discard', null, { timeout: 15000 });
  await reload();
  check(await page.evaluate(() => state.currentPlayer !== 0), 'a CPU is still on the move after the reload');
  await page.waitForFunction(() => state.currentPlayer === 0 && state.phase === 'draw', null, { timeout: 15000 });
  check(await page.evaluate(() => state.hands.every(h => h.length === 7)), 'the CPUs finished their turns after the reload');

  // Round over with the results open: still open after a reload, with the same scores.
  // CPU 1 closes with the hand cpu1Closes (helpers.js) uses, but built by swapping in the
  // real cards from wherever they are: a save with a card twice would be refused.
  await page.evaluate(() => {
    const want = ['o1', 'o2', 'o3', 'c4', 'c5', 'c6', 'b2', 'e12'];
    drawCard(1, 'deck');                                   // a CPU about to discard holds 8 cards
    const places = [state.drawPile, state.discardPile, ...state.hands];
    want.forEach((key, i) => {
      const from = places.find(cards => cards.some(c => cardKey(c) === key));
      const j = from.findIndex(c => cardKey(c) === key);
      [from[j], state.hands[1][i]] = [state.hands[1][i], from[j]];   // swap the two cards
    });
    state.currentPlayer = 1; state.phase = 'discard';
    state.turns = 8;                                       // past the first lap, when closing is allowed
    closeRound(1, closeOptions(1)[0].index);
  });
  const scored = await page.evaluate(() => state.totals.join(' '));
  check(scored !== totals, 'the round was scored');
  await reload();
  check(await page.evaluate(() => state.phase === 'roundOver' && state.showResults), 'the round is still over, results open');
  check(await page.isVisible('#results'), 'the results panel is showing');
  check(await page.evaluate(() => state.totals.join(' ')) === scored, 'same scores after a reload');
  check((await page.locator('.score-pop').count()) === 0, 'no score pop-ups replayed');

  // New game starts afresh, and the next reload continues that one
  await page.evaluate(() => newGame());
  const fresh = await handKeys();
  await reload();
  check(await page.evaluate(() => state.round === 1 && state.totals.every(t => t === 0)), 'New game started a fresh game');
  check(await handKeys() === fresh, 'and that game is the one continued');

  // Changing what is saved by hand: leaving the page must not save the game over it. (Leaving calls saveGame
  // twice: as "pagehide", which has the function itself, and as "visibilitychange", which looks it up by name.)
  const letSaveBe = () => page.evaluate(() => {
    window.keepSave = () => { removeEventListener('pagehide', saveGame); window.saveGame = () => {}; };
  });
  await letSaveBe();

  // A save from version 5, before games had their own rules: the game goes on, by the default ones
  await page.evaluate(() => {
    saveGame();
    keepSave();
    const { rules, ...old } = JSON.parse(localStorage.getItem('chinchon-game'));   // (...old: every field but rules)
    localStorage.setItem('chinchon-game', JSON.stringify({ ...old, version: 5 }));
  });
  await reload();
  check(await handKeys() === fresh, 'a version 5 save is continued');
  check(await page.evaluate(() => JSON.stringify(state.rules) === JSON.stringify(DEFAULT_RULES)), '...by the default rules');

  // A damaged save is ignored: there is nothing to continue, and a new game starts
  await letSaveBe();
  await page.evaluate(() => {
    keepSave();
    localStorage.setItem('chinchon-game', '{"version": 1, "hands": "nonsense"}');
  });
  await page.reload();
  check(await page.isHidden('#home-continue') && await page.isVisible('#home-new'), 'a damaged save is not offered to continue');
  await newGameFromTitle(page);
  check(await page.evaluate(() => state.round === 1 && state.hands[0].length === 7), '...and a new game starts');

  // One that looks right but is damaged inside: every list of it in turn replaced by nothing
  const accepted = await page.evaluate(() => {
    const good = snapshotGame(), lists = Object.keys(good).filter(key => Array.isArray(good[key])
      && !['charmsUsed', 'outRound', 'pots', 'guarded'].includes(key));       // (missing in older saves, so upgradeSave fills these in)
    const bad = [...lists.map(key => ({ ...good, [key]: null })), { ...good, known: [null, null] }, { ...good, run: { table: 'x' } },
                 { ...good, version: 9, redrawsUsed: undefined, charmsUsed: undefined, numPlayers: -1 }];
    return [checkedSave(good) ? '' : 'the good one was refused', ...bad.map((save, i) => checkedSave(save) ? `damage ${i} (${lists[i]})` : '')].filter(Boolean).join('; ');
  });
  check(accepted === '', `a save damaged inside is not used, and stops nothing ${accepted}`);
  await letSaveBe();
  await page.evaluate(() => { keepSave(); localStorage.setItem('chinchon-game', JSON.stringify({ ...snapshotGame(), drawPile: null })); });
  await page.reload();
  check(await page.isHidden('#home-continue') && await page.evaluate(() => typeof NATIVE_APP === 'boolean'), '...and the page starts up to the end');

  await browser.close();
  finish();
})();
