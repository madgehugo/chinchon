// Browser test: the default CPU level, and "Suggest a move" in the Hints panel (needs Playwright; see README)
const { chromium } = require('playwright');
const path = require('path');
const { OUT, makeChecker, noCpuClose, openTable } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  // Reduced motion: the rounds at the end are played in one go, without a moment for the browser to finish an animation.
  // They would pile up, and make every round slower than the one before (100 seconds instead of 7).
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await openTable(page);
  check(await page.evaluate(() => state.cpuMode === 'medium' && state.cpuLevels[1] === 'medium'
                                  && document.getElementById('cpu-mode').value === 'medium'), 'a first visit plays against a medium CPU');

  // Your turn, with these cards (by key), `top` on the discard pile and `turns` turns played
  const table = (keys, phase, top, turns = 8) => page.evaluate(([keys, phase, top, turns]) => {
    answerTutorialOffer();
    newGame(1);
    const byKey = key => createDeck().find(card => cardKey(card) === key);
    const used = [...keys, top];
    const rest = createDeck().filter(card => !used.includes(cardKey(card)));
    state.hands = [keys.map(byKey), rest.splice(0, 7)];
    state.discardPile = [byKey(top)];
    state.drawPile = rest;
    state.phase = phase; state.turns = turns;
    render();
  }, [keys, phase, top, turns]);
  const advised = () => page.evaluate(() => [...document.querySelectorAll('.advised')].map(el =>
    el.id || cardKey(state.hands[0][[...el.parentNode.children].indexOf(el)])).join(' '));
  const shown = id => page.isVisible(id);
  const text = () => page.textContent('#advice-text');

  // Drawing: the 7 on the pile makes a group
  await table(['o7', 'b7', 'o1', 'c2', 'e4', 'b11', 'c12'], 'draw', 'c7');
  check(!(await shown('#advice-btn')), 'no button while Hints is off');
  await page.tap('#hints-btn');
  await page.evaluate(() => { document.getElementById('analysis').open = true; });
  check(await shown('#advice-btn') && (await advised()) === '', 'Hints on: the button shows, and nothing is marked yet');
  await page.tap('#advice-btn');
  check((await advised()) === 'discard-pile' && (await text()).startsWith('Take the 7'), 'it suggests taking the 7, and marks the discard pile');
  check(!(await shown('#advice-btn')), 'the advice takes the place of the button');
  check(await page.evaluate(() => document.querySelectorAll('.can-pick').length) === 0, 'only the suggested pile glows');
  await page.screenshot({ path: path.join(OUT, 'advice-draw.png') });
  await page.evaluate(() => setLanguage('es'));
  check((await text()).startsWith('Coge el 7'), 'the advice follows the language');
  await page.evaluate(() => setLanguage('en'));

  // The advice is for one moment: after the draw it is gone, and can be asked for again
  await page.tap('#discard-pile');
  check((await advised()) === '' && (await text()) === '' && await shown('#advice-btn'), 'after drawing, the old advice is gone');

  // Throwing a card away, in the first lap (no closing)
  await table(['o7', 'b7', 'c7', 'o1', 'o2', 'e4', 'b11', 'c12'], 'discard', 'e10', 1);
  await page.tap('#advice-btn');
  const card = await advised();
  check(['b11', 'c12'].includes(card) && (await text()).startsWith('Discard the'), 'it suggests throwing a high loose card (' + card + ')');
  await page.screenshot({ path: path.join(OUT, 'advice-throw.png') });

  // Closing: the button first, the card only in closing mode (a tap would otherwise just discard it)
  await table(['o1', 'o2', 'o3', 'c4', 'c5', 'c6', 'b2', 'e12'], 'discard', 'e10');
  await page.tap('#advice-btn');
  check((await advised()) === 'close-btn', 'a close marks the Close button, not the card');
  await page.tap('#close-btn');
  check((await advised()) === 'e12', '...and in closing mode the card to close with');
  await page.screenshot({ path: path.join(OUT, 'advice-close.png') });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)), 'no sideways scrolling');
  await page.tap('#hand-0 .card.advised');
  check(await page.evaluate(() => state.roundResult && state.roundResult.closer === 0 && state.roundResult.points[0] === 2), 'following it closes with 2 points');

  // Not on a CPU's turn, in the tutorial or in an online game
  await table(['o7', 'b7', 'o1', 'c2', 'e4', 'b11', 'c12'], 'draw', 'c7');
  await page.evaluate(() => { state.currentPlayer = 1; render(); });
  check(await page.isDisabled('#advice-btn'), 'disabled while a CPU plays');
  await page.evaluate(() => { state.currentPlayer = 0; online.playing = true; render(); });
  check(!(await shown('#advice-btn')), 'not in an online game');
  await page.evaluate(() => { online.playing = false; startTutorial(); document.getElementById('analysis').open = true; });
  check(!(await shown('#advice-btn')), 'not in the tutorial');
  await page.evaluate(() => endTutorial());

  // Follow the advice for whole rounds: it must always be a move the game accepts
  await noCpuClose(page);
  const stuck = await page.evaluate(() => {
    CPU_PAUSE.draw = CPU_PAUSE.discard = 1e9;                 // the CPU's beats are played by hand below
    let bad = 0, rounds = 0;
    for (let r = 0; r < 15; r++) {
      newGame(1);
      for (let i = 0; i < 400 && state.phase !== 'roundOver'; i++) {
        if (state.currentPlayer === 1) { (state.phase === 'draw' ? cpuTurn : cpuFinishTurn)(); continue; }
        const before = thisMoment(), s = suggestMove(0);
        s.reason.forEach(m => { if (/[{}]|undefined|NaN/.test(adviceHtml(m))) bad++; });
        if (s.move === 'deck') act('draw', 'deck');
        else if (s.move === 'discard') act('draw', 'discard');
        else act(s.move === 'close' ? 'close' : 'discard', cardKey(s.card));
        if (thisMoment() === before) { bad++; break; }
      }
      if (state.phase === 'roundOver') rounds++;
    }
    clearTimeout(state.timer);
    return { bad, rounds };
  });
  check(stuck.bad === 0 && stuck.rounds === 15, `15 rounds played by the advice alone (${JSON.stringify(stuck)})`);

  await browser.close();
  finish();
})();
