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

  // ---- The theft is on show: the two cards over the piles, the new one marked in your hand, and it says so ----
  const text = id => page.evaluate(id => document.getElementById(id).textContent, id);
  const nameOf = key => page.evaluate(key => { const card = [...state.hands[0], ...state.hands[1]].find(c => cardKey(c) === key); return FORMATTERS.took(card); }, key);
  await beforeTheft();
  check(await page.locator('#theft').isHidden(), 'no theft: nothing over the piles');
  await steals();
  const { took, left: gave } = await theft();
  const status = await text('status');
  check(await page.locator('#theft .card').count() === 2 && await page.locator('#theft').isVisible() && status.includes(`takes your ${await nameOf(took)}`) && status.includes(`leaves you ${await nameOf(gave)}`),
        `a theft shows both cards and says which (${status})`);
  check(await page.locator('#hand-0 .card.just-left').count() === 1, '...and marks the card he left in your hand');
  await page.evaluate(() => { saveGame(); setLanguage('es'); });
  check((await text('status')).includes('te quita') && (await text('theft')).includes('Robada'), '...in Spanish too');
  await page.evaluate(() => setLanguage('en'));
  await reloadTable(page);
  await noCpuClose(page);
  await page.evaluate(() => { loadGame(RUN_STORAGE_KEY); home.open = false; resumeTurn(); clearTimeout(state.timer); });
  check(await page.locator('#theft').isVisible() && (await text('status')).includes('takes your'), 'after a reload the same theft is still on show');
  await page.evaluate(() => { cpuTurn(); clearTimeout(state.timer); });
  check(await page.locator('#theft').isHidden() && await page.locator('.just-left').count() === 0, '...until he draws');

  // ---- A guarded discard: it looks guarded, and a tap or the T key says why you cannot take it ----
  await page.evaluate(() => {
    newRun(1); Object.assign(state.run, { table: 4 }); state.run.rivals[3] = 'chihuahua'; state.run.strong[0] = 'chihuahua';
    state.run.charms = ['rummage']; dealTable(); state.run.phase = 'playing'; clearTimeout(state.timer);
    state.currentPlayer = 1; state.phase = 'discard'; state.hands[1].push(state.drawPile.pop());
    playOn(1, 0); clearTimeout(state.timer); render();
  });
  const pile = page.locator('#discard-pile'), cards = () => page.evaluate(() => [state.hands[0].length, state.phase, state.discardPile.length].join());
  const was = await cards();
  check(await page.locator('#discard-slot .guarded .paw').isVisible() && !(await pile.evaluate(el => el.classList.contains('can-pick'))) &&
        await page.locator('#draw-pile').evaluate(el => el.classList.contains('can-pick')), 'a guarded discard has a paw on it, and only the draw pile glows');
  await pile.click();
  check(await cards() === was && (await text('status')).startsWith('Gilbert is guarding'), 'a tap on it takes nothing and says why');
  await page.evaluate(() => setStatus(msg('msg.turn', { who: 0 })));
  await page.keyboard.press('t');
  check(await cards() === was && (await text('status')).startsWith('Gilbert is guarding'), '...and so does the T key');
  // (also while you choose a card for Sticky Fingers; and with Siesta the card is free, and nothing says otherwise)
  await page.evaluate(() => { state.seatRules[0].steals = 1; state.seatRules[0].siestas = 1; state.run.charms.push('stickyFingers', 'siesta'); render(); pressCharm('steal'); });
  check(await page.evaluate(() => givingFor()) === 'steal', '(choosing a card to give away)');
  await pile.click();
  check(await cards() === was && (await text('status')).startsWith('Gilbert is guarding') && await page.evaluate(() => givingFor()) === null, '...also while you choose a card for a charm');
  await page.evaluate(() => act('siesta'));
  check(await page.locator('.paw').count() === 0 && await pile.evaluate(el => el.classList.contains('can-pick')) && (await text('status')).startsWith('Your turn'), 'while he sleeps nothing looks guarded');
  await page.evaluate(() => { state.skipNext = false; render(); });
  // Rummage: his card is in the panel, but cannot be taken. A free one can.
  await page.evaluate(() => { state.discardPile.unshift(state.drawPile.pop(), state.drawPile.pop()); setDigOpen(true); });
  const dug = page.locator('.dig-card');
  check(await dug.count() === 4 && await dug.locator('.paw').count() === 1, 'the Rummage panel marks it too');
  await page.locator('.dig-card[aria-disabled="true"]').click({ force: true });      // (force: Playwright would wait until it is enabled)
  check(await page.locator('#dig').isVisible() && (await text('dig-why')).startsWith('Gilbert is guarding') && (await cards()).startsWith('7,draw'), '...and says why you cannot take it');
  await page.locator('.dig-card[aria-disabled="false"]').first().click();
  check(await page.locator('#dig').isHidden() && (await cards()).startsWith('8,discard'), '...but lets you take a free one');

  // ---- The words: a rule fits whoever has it, and what a bark means is smaller ----
  const words = await page.evaluate(() => {
    const texts = lang => { setLanguage(lang); return [ruleTexts(STRONGER.chihuahua), ruleTexts(RIVALS.chihuahua, '.learned'), ruleTexts(STRONGER.chihuahua, '.short'), ruleTexts(RIVALS.mapache), ruleTexts(RIVALS.mapache, '.learned'), ruleTexts(RIVALS.mapache, '.short')].flat(); };
    const all = [texts('es'), texts('en')];
    return { es: all[0], en: all[1], bark: spoken(t('rival.chihuahua.intro')), plain: spoken(t('rival.mapache.intro')) };
  });
  check(words.en.join('|') === "You can't take his first two discards of a round.|You can't take their first discard of a round.|Guards 2 discards|" +
        'Once per table, he swaps one of his cards for a random one of yours.|Once per table, they swap one of their cards for a random one of yours.|1 theft', 'the rules in English');
  check(words.es.join('|') === 'No puedes llevarte sus dos primeros descartes de cada ronda.|No puedes llevarte su primer descarte de cada ronda.|Vigila 2 descartes|' +
        'Una vez por mesa, te cambia una carta suya por una tuya al azar.|Una vez por mesa, te cambia una carta suya por una tuya al azar.|1 robo', '...and in Spanish');
  check(words.bark.startsWith('Grrrr. <span class="meaning">(') && !words.plain.includes('meaning'), 'what a bark means is set apart');

  await browser.close();
  finish();
})();
