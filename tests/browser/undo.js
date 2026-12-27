// Browser test: Undo in a normal game (one step, quietly) and in Practice mode (needs Playwright; see README)
const { chromium } = require('playwright');
const { GAME_URL, OUT, makeChecker, noCpuClose } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(GAME_URL);

  // The CPU's pauses in these checks: long, unless a check needs a CPU to move
  const pauses = (draw, discard, undo) => page.evaluate(([draw, discard, undo]) => Object.assign(CPU_PAUSE, { draw, discard, undo }), [draw, discard, undo]);
  const newRound = async (cpus = 1) => { await page.evaluate(n => { answerTutorialOffer(); newGame(n); }, cpus); await slidesDone(); };
  // Until no card is sliding any more
  const slidesDone = () => page.waitForFunction(() => document.getAnimations().every(a => a.constructor.name !== 'Animation'));
  const now = () => page.evaluate(() => ({ hand: state.hands[0].map(cardKey).join(' '), phase: state.phase, player: state.currentPlayer,
                                          turns: state.turns, top: state.discardPile.map(cardKey).pop() }));
  const canUndo = () => page.isEnabled('#undo-btn');
  // Sounds played and cards sliding or glowing since the last call. playSound is a function declaration,
  // so it can be replaced by one that writes down what it is asked to play.
  await page.evaluate(() => { window.heard = []; playSound = name => heard.push(name); });
  const noise = () => page.evaluate(() => {
    const moving = document.getAnimations().filter(a => a.constructor.name === 'Animation' && a.effect.target.classList.contains('card')).length;
    return { sounds: heard.splice(0), moving };
  });
  const quiet = n => n.sounds.length === 0 && n.moving === 0;

  await noCpuClose(page);

  // ================= A normal game =================
  await pauses(1e6, 1e6, 0);
  await newRound();
  check(await page.isVisible('#undo-btn') && !(await canUndo()), 'the button is there from the start, greyed out');
  await page.click('#draw-pile .card');
  check(!(await canUndo()), 'nothing to undo after a draw from the deck');
  const eight = await now();
  await page.locator('#hand-0 .card').nth(2).click();
  check((await now()).player === 1 && await canUndo(), 'a discard can be undone');
  await slidesDone(); await noise();
  await page.click('#undo-btn');
  check(JSON.stringify(await now()) === JSON.stringify(eight), 'Undo: the card is back in its place, your discard again');
  check(quiet(await noise()), '...with no card sliding and no sound');
  check(await page.textContent('#status') === await page.evaluate(() => t('msg.drewDeck.you')), '...and the status line asks for a discard');
  check(await page.locator('#hand-0 .card.just-drawn').count() === 1, '...and the card you drew is still marked');
  check(!(await canUndo()), '...and there is no second step');

  // The U key, right after a click on the button (which is greyed out now)
  await page.keyboard.press('1');
  check((await now()).player === 1, 'the keys still work after a click on Undo');
  await page.keyboard.press('u');
  check(JSON.stringify(await now()) === JSON.stringify(eight), 'the U key undoes too');

  // Taking the top discard
  await newRound();
  const before = await now();
  await page.click('#discard-pile .card');
  check((await now()).phase === 'discard' && await canUndo(), 'taking the top discard can be undone');
  await slidesDone(); await noise();
  await page.keyboard.press('u');
  check(JSON.stringify(await now()) === JSON.stringify(before) && quiet(await noise()), '...and is, quietly');

  // A meld that comes back with the card does not glow again
  await page.evaluate(() => {
    newGame(1);
    // three 1s and four loose cards, swapped in from wherever they are
    const places = [state.drawPile, state.discardPile, ...state.hands];
    ['o1', 'c1', 'e1', 'b4', 'o6', 'c11', 'e12'].forEach((key, i) => {
      const from = places.find(cards => cards.some(c => cardKey(c) === key)), j = from.findIndex(c => cardKey(c) === key);
      [from[j], state.hands[0][i]] = [state.hands[0][i], from[j]];
    });
    document.getElementById('hints-btn').click();
    act('draw', 'deck');
    act('discard', 'o1');
  });
  await slidesDone(); await noise();
  await page.keyboard.press('u');
  check(quiet(await noise()), 'a meld that comes back does not glow');
  check(await page.evaluate(() => state.showHints && state.helped), 'Hints are still on, and noted');
  await page.evaluate(() => { state.showHints = false; render(); });

  // No CPU move on a position that was undone, and none once a CPU has drawn
  await pauses(200, 1e6, 200);
  await newRound();
  await page.click('#draw-pile .card');
  await page.locator('#hand-0 .card').nth(0).click();
  await page.waitForTimeout(250);
  check((await now()).phase === 'draw', 'the CPU waits a little longer after your discard (CPU_PAUSE.undo)');
  await page.keyboard.press('u');
  await page.waitForTimeout(700);
  const waiting = await now();
  check(waiting.player === 0 && waiting.phase === 'discard', 'no CPU plays after an undo');
  await page.locator('#hand-0 .card').nth(0).click();
  await page.waitForFunction(() => state.currentPlayer === 1 && state.phase === 'discard');
  check(!(await canUndo()), 'once the CPU has drawn the button is grey');
  const drawn = await now();
  await page.keyboard.press('u');
  check(JSON.stringify(await now()) === JSON.stringify(drawn), '...and the U key does nothing');

  // Not once the round is over, in the tutorial or in an online game
  await page.evaluate(() => { clearTimeout(state.timer); endRoundStalemate(); setResultsOpen(false); });
  check(!(await page.isVisible('#undo-btn')), 'no button once the round is over');
  await page.evaluate(() => { newGame(1); online.playing = true; render(); });
  check(!(await page.isVisible('#undo-btn')), 'nor in an online game');
  await page.evaluate(() => { online.playing = false; act('draw', 'discard'); online.playing = true; render(); });
  const online = await now();
  await page.keyboard.press('u');
  check(JSON.stringify(await now()) === JSON.stringify(online), '...where the U key does nothing');
  await page.evaluate(() => { online.playing = false; startTutorial(); tutorialNext(); tutorialNext(); act('draw', 'discard'); });
  check(await page.evaluate(() => state.phase === 'discard' && undoHistory.length === 0) && !(await page.isVisible('#undo-btn')), 'nor in the tutorial');
  await page.evaluate(() => endTutorial());

  // A phone shows the arrow only, a wider window the word too; both languages
  for (const [lang, word] of [['en', 'Undo'], ['es', 'Deshacer']]) {
    await page.evaluate(l => setLanguage(l), lang);
    check(await page.getAttribute('#undo-btn', 'aria-label') === word && !(await page.isVisible('#undo-btn span')), `phone: the arrow, named "${word}" for screen readers`);
    await page.screenshot({ path: `${OUT}/undo-phone-${lang}.png` });
    await page.setViewportSize({ width: 1000, height: 1100 });
    check(await page.isVisible('#undo-btn span'), `wide window: the word "${word}" too`);
    await page.screenshot({ path: `${OUT}/undo-wide-${lang}.png` });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await page.evaluate(() => setLanguage('en'));

  await browser.close();
  finish();
})();
