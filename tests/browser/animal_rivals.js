// Browser test: the rivals who guard their discards and who steal, on the page (needs Playwright; see README).
// The rules themselves are tested in tests.js; here it is about what only the page does.
const { chromium } = require('playwright');
const { makeChecker, noCpuClose, openTable, reloadTable } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await openTable(page);
  await noCpuClose(page);

  const hand = () => page.evaluate(() => state.hands[0].map(cardKey));
  const theft = () => page.evaluate(() => state.run.theft && { took: cardKey(state.run.theft.took), left: cardKey(state.run.theft.left) });
  // Sit down against somebody who steals in the first round, just before the turn on which they do it.
  // (Timers are stopped: `steals` below plays that beat.)
  const beforeTheft = () => page.evaluate(() => {
    const seed = Array.from({ length: 100 }, (_, i) => i).find(seed => theftPlan({ seed, table: 1 }).round === 1);
    newRun(seed); home.open = false; startTable();
    state.seatRules[1].theftsPerTable = 1;
    playHere('draw', ['deck']); playHere('discard', [cardKey(state.hands[0][0])]); clearTimeout(state.timer);
    cpuTurn(); clearTimeout(state.timer); cpuFinishTurn(); clearTimeout(state.timer);
    playHere('draw', ['deck']); playHere('discard', [cardKey(state.hands[0][0])]); clearTimeout(state.timer);
  });
  const steals = () => page.evaluate(() => { cpuTurn(); clearTimeout(state.timer); });

  // ---- A theft while you are moving a card: your hand is not drawn again until you let go ----
  const dragged = async (index) => {
    await beforeTheft();
    const before = await hand(), boxes = await page.locator('#hand-0 .card').evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    // (the card that he is going to take, or another one)
    const loot = await page.evaluate(() => { const keys = state.hands[0].map(cardKey); return keys.indexOf([...keys].sort()[Math.floor(theftPlan(state.run).luck * 7)]); });
    const from = index === 'loot' ? loot : loot === 6 ? 5 : 6, to = from === 0 ? 6 : 0;
    await page.mouse.move(...boxes[from]);
    await page.mouse.down();
    await page.mouse.move(boxes[from][0] + 20, boxes[from][1], { steps: 3 });
    await page.mouse.move(...boxes[to], { steps: 5 });
    await steals();
    await page.mouse.up();
    return { before, after: await hand(), card: before[from], ...await theft() };
  };
  const other = await dragged('other');
  check(other.after[0] === other.card && other.after.length === 7 && !other.after.includes(other.took) && other.after.at(-1) === other.left,
        `a theft while you drag a card: that card still goes where you put it (${JSON.stringify(other)})`);
  const same = await dragged('loot');
  check(same.card === same.took && !same.after.includes(same.took) && same.after.join() === [...same.before.filter(key => key !== same.took), same.left].join(),
        '...and if it is the card he takes, the others stay as they were');

  // ---- A reload while the theft is on show ----
  await beforeTheft();
  await steals();
  const stolen = await theft(), left = await hand();
  await page.evaluate(() => saveGame());
  await reloadTable(page);
  await noCpuClose(page);
  await page.evaluate(() => { loadGame(RUN_STORAGE_KEY); resumeTurn(); });
  await page.waitForFunction(() => state.currentPlayer === 0, null, { timeout: 15000 });
  check(JSON.stringify(await theft()) === JSON.stringify(stolen) && (await hand()).join() === left.join(), 'after a reload he plays on, and does not steal again');

  await browser.close();
  finish();
})();
