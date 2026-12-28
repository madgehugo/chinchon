// Browser test: Undo in a normal game (one step, quietly) and in Practice mode (needs Playwright; see README)
const { chromium } = require('playwright');
const { OUT, makeChecker, noCpuClose, openTable, reloadTable } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await openTable(page);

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

  // ================= Practice mode =================
  const record = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('chinchon-stats')) || { levels: {} };
    return Object.values(s.levels).reduce((sum, l) => ({ rounds: sum.rounds + l.rounds, games: sum.games + l.games }), { rounds: 0, games: 0 }); });
  const counted = () => page.evaluate(() => JSON.parse(localStorage.getItem('chinchon-achievements')).counts.rounds);
  const endRound = () => page.evaluate(() => { clearTimeout(state.timer); endRoundStalemate(); setResultsOpen(false); });
  // Your whole turn (the first card goes), then the CPU's, played by hand
  const turn = () => page.evaluate(() => { act('draw', 'deck'); act('discard', cardKey(state.hands[0][0])); clearTimeout(state.timer); cpuTurn(); clearTimeout(state.timer); cpuFinishTurn(); });
  const asks = () => page.isVisible('#undo-ask');

  check(await page.evaluate(() => practiceOn === false), 'Practice mode is off by default');
  await pauses(1e6, 1e6, 0);
  await newRound();
  await turn();
  check(!(await canUndo()), 'a normal game does not go back past the CPU');
  await page.evaluate(() => setSettingsOpen(true));
  await page.click('#practice + .segments button[data-value="on"]');
  await page.evaluate(() => setSettingsOpen(false));
  check(await canUndo(), 'with Practice mode on it does, at once');

  // A round before going back counts; a slip put right does not change that, and asks nothing
  await newRound();
  const rounds0 = (await record()).rounds, ach0 = await counted();
  await page.click('#discard-pile .card');
  await page.click('#undo-btn');
  check(!(await asks()) && !(await page.evaluate(() => state.uncounted)), 'Practice: a slip is put right without a question, and the game still counts');
  await endRound();
  check((await record()).rounds === rounds0 + 1 && await counted() === ach0 + 1, '...and so does its round');

  // Going back further asks, the first time ever; the CPU waits for the answer
  await page.evaluate(() => act('next'));
  await slidesDone();
  await page.evaluate(() => { if (state.currentPlayer !== 0) { clearTimeout(state.timer); cpuTurn(); clearTimeout(state.timer); cpuFinishTurn(); } });
  const start = await now();
  await page.evaluate(() => { act('draw', 'deck'); });
  await pauses(100, 1e6, 0);
  await page.evaluate(() => act('discard', cardKey(state.hands[0][0])));
  await page.waitForFunction(() => state.currentPlayer === 1 && state.phase === 'discard');
  await pauses(100, 100, 0);
  await page.evaluate(() => { clearTimeout(state.timer); state.timer = setTimeout(cpuFinishTurn, 300); });   // the CPU is about to discard
  const cpuHolds = await now();
  await page.click('#undo-btn');
  check(await asks(), 'Practice: going back further asks first');
  await page.screenshot({ path: `${OUT}/undo-ask.png` });
  check(!(await canUndo()), '...and meanwhile the button is grey');
  await page.waitForTimeout(600);
  check(JSON.stringify(await now()) === JSON.stringify(cpuHolds), '...and the CPU waits');
  await page.click('#undo-no');
  check(!(await asks()) && !(await page.evaluate(() => state.uncounted)), 'Keep playing: the game still counts');
  await page.waitForFunction(() => state.currentPlayer === 0 && state.phase === 'draw');
  check(true, '...and the CPU carries on');

  await pauses(1e6, 1e6, 0);
  await slidesDone(); await noise();
  await page.keyboard.press('u');
  check(!(await asks()) && JSON.stringify(await now()) === JSON.stringify(start), 'the next time it goes back at once, to the start of your turn');
  check(quiet(await noise()) && await page.locator('#toasts .toast').count() === 0, '...quietly, and without the toast of the CPU');
  check(await page.evaluate(() => state.uncounted), '...and the game no longer counts');
  await page.evaluate(() => setScoresOpen(true));
  check(await page.isVisible('#record-uncounted'), '...which the Scores sheet says');
  await page.evaluate(() => setScoresOpen(false));

  // Several turns back, to the start of the round, and the same cards come again
  const drawnCards = await page.evaluate(() => state.drawPile.slice(-2).map(cardKey).join());
  await turn(); await turn(); await turn();
  for (let i = 0; i < 3; i++) await page.click('#undo-btn');
  check(JSON.stringify(await now()) === JSON.stringify(start) && !(await canUndo()), 'three turns back: the first turn of the round, and no further');
  check(await page.evaluate(() => state.drawPile.slice(-2).map(cardKey).join()) === drawnCards, '...with the deck in the same order');

  // Not counted: this round, after a reload too, nor the end of the game; what was counted stays
  await reloadTable(page);
  await noCpuClose(page);
  check(await page.evaluate(() => state.uncounted && practiceOn), 'after a reload the game still does not count, and Practice mode is still on');
  await endRound();
  check((await record()).rounds === rounds0 + 1 && await counted() === ach0 + 1, 'its round is not counted, and what was counted before stays');
  await page.evaluate(() => { nextRound(); clearTimeout(state.timer); state.maxReentries = 0; state.totals = [-500, 200]; endRoundStalemate(); });
  check(await page.evaluate(() => state.gameOver && state.winner === 0) && (await record()).games === 0, 'nor is a game won that way');

  // The next game counts again, and never asks again
  await newRound();
  check(await page.evaluate(() => !state.uncounted), 'a new game counts');
  await page.evaluate(() => { Object.assign(CPU_PAUSE, { draw: 1e6, discard: 1e6 }); });
  await page.evaluate(() => act('draw', 'deck'));
  await page.click('#undo-btn');
  check(!(await asks()) && await page.evaluate(() => state.uncounted && state.phase === 'draw'), '...and the question does not come back');

  // The question goes away with a "no" when Practice mode is turned off, or with Escape
  for (const [how, act2] of [['Escape', () => page.keyboard.press('Escape')],
                             ['turning Practice mode off', () => page.evaluate(() => document.querySelector('#practice + .segments button[data-value="off"]').click())]]) {
    await page.evaluate(() => { localStorage.removeItem('chinchon-undo-asked'); newGame(1); act('draw', 'deck'); });
    await page.click('#undo-btn');
    const open = await asks();
    await act2();
    check(open && !(await asks()) && (await now()).phase === 'discard' && await page.evaluate(() => !state.uncounted), `${how} answers "Keep playing"`);
  }

  // A small phone: the question is on the screen
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => { localStorage.removeItem('chinchon-undo-asked'); practiceOn = true; setLanguage('es'); newGame(3); clearTimeout(state.timer); act('draw', 'deck'); });
  await page.click('#undo-btn');
  const box = await page.locator('#undo-ask').boundingBox();
  check(box.y >= 0 && box.y + box.height <= 641 && box.x >= 0 && box.x + box.width <= 360, 'the question fits a small phone');
  await page.screenshot({ path: `${OUT}/undo-ask-small.png` });

  await browser.close();
  finish();
})();
