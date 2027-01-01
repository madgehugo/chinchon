// Browser test: "Your record" in the Scores sheet counts each round and game once (needs Playwright; see README)
const { chromium } = require('playwright');
const { makeChecker, noCpuClose, cpu1Closes, openTable, reloadTable, reloadFinished, resetRecords } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await openTable(page);

  // (the title screen does not offer to continue a finished game)
  const reload = async () => { await (await page.evaluate(() => state.gameOver) ? reloadFinished : reloadTable)(page); await noCpuClose(page); };
  const record = () => page.evaluate(() => JSON.parse(localStorage.getItem('chinchon-stats')));
  const hard = async () => ((await record()) || { levels: {} }).levels.hard;

  // Player p gets these cards (by key) and closes with the last one, at once. The cards are
  // swapped in from wherever they are, so the deck stays whole and the game can be saved.
  const closeWith = (p, keys) => page.evaluate(([p, keys]) => {
    if (state.hands[p].length === 7) state.hands[p].push(state.drawPile.pop());   // a player about to discard holds 8
    const places = [state.drawPile, state.discardPile, ...state.hands];
    keys.forEach((key, i) => {
      const from = places.find(cards => cards.some(c => cardKey(c) === key));
      const j = from.findIndex(c => cardKey(c) === key);
      [from[j], state.hands[p][i]] = [state.hands[p][i], from[j]];
    });
    state.currentPlayer = p; state.phase = 'discard';
    state.turns = 8;                                       // past the first lap, when closing is allowed
    closeRound(p, 7);
  }, [p, keys]);

  await page.evaluate(() => { CPU_PAUSE.draw = 300; CPU_PAUSE.discard = 200; CPU_PAUSE.undo = 0; state.cpuMode = 'hard'; newGame(1); });
  await noCpuClose(page);
  check(await record() === null, 'nothing is recorded before a round ends');

  // CPU 1 closes: one round for you, not a close of yours
  await closeWith(1, ['o1', 'o2', 'o3', 'c4', 'c5', 'c6', 'b2', 'e12']);
  let s = await hard();
  check(s && s.rounds === 1 && s.closes === 0 && s.games === 0, 'a round the CPU closed counts once');
  await reload();
  check((await hard()).rounds === 1, 'a reload of the finished round does not count it again');
  await page.evaluate(() => {
    state.showResults = false;
    act('order', state.hands[0].map(cardKey).reverse());
    document.getElementById('sort-btn').click();
  });
  check((await hard()).rounds === 1, '...nor does rearranging or sorting your hand after it');

  // Next round: you close with no unmatched cards (-10)
  await page.evaluate(() => act('next'));
  await closeWith(0, ['o1', 'o2', 'o3', 'c4', 'c5', 'c6', 'c7', 'e12']);
  s = await hard();
  check(s.rounds === 2 && s.closes === 1 && s.perfect === 1 && s.best === -10, 'your -10 close is counted');

  // Next round: CPU 1 makes a Chinchón, which ends the game (lost)
  await page.evaluate(() => act('next'));
  await closeWith(1, ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'e12']);
  s = await hard();
  check(await page.evaluate(() => state.gameOver) && s.games === 1 && s.wins === 0 && s.rounds === 3,
        'the game over is counted, as a loss');
  await reload();
  s = await hard();
  check(s.games === 1 && s.rounds === 3, 'a reload of the finished game does not count it again');

  // Your own Chinchón scores no points (null): it wins the game, and leaves the best and average alone
  const pointsBefore = s.points;
  // (a best of 3 for this: null counts as 0 in JS, so it would beat a 3 but not the -10)
  await page.evaluate(() => { stats.levels.hard.best = 3; saveStats(); newGame(1); });
  await closeWith(0, ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'e12']);
  s = await hard();
  check(s.chinchons === 1 && s.wins === 1 && s.games === 2 && s.rounds === 4, 'your Chinchón is counted, as a win');
  check(s.best === 3 && s.points === pointsBefore, '...and does not touch your best round or your points');
  await page.evaluate(() => { state.showResults = false; setScoresOpen(true); });
  check(await page.locator('#record-body td').nth(3).textContent() === (pointsBefore / 3).toFixed(1), '...nor your average');

  // The Scores sheet shows it, in both languages, without overflowing a phone screen
  await page.evaluate(() => { state.showResults = false; setScoresOpen(true); });
  check((await page.locator('#record-body tr').count()) === 2, 'the record table has a header and one level');
  for (const lang of ['en', 'es']) {
    await page.evaluate(lang => setLanguage(lang), lang);
    const wide = await page.evaluate(() => document.querySelector('#scores .panel').scrollWidth >
                                           document.querySelector('#scores .panel').clientWidth);
    check(!wide, `the record fits at 390px (${lang})`);
  }

  // Reset asks first, then clears; the round on the table is still not counted again
  await page.click('#reset-open');
  check(await page.isVisible('#reset-box') && await page.isHidden('#reset-open') && await page.isDisabled('#reset-yes'), 'Reset asks first what to clear, with nothing ticked');
  check(await page.isVisible('#reset-box [data-reset="record"]') && await page.isHidden('#reset-box [data-reset="challenges"]'), '...and offers what this mode has');
  await page.check('#reset-box [data-reset="record"]');
  await page.evaluate(() => render());
  check(await page.isChecked('#reset-box [data-reset="record"]') && await page.isEnabled('#reset-yes'), 'what you tick stays ticked while the game goes on');
  await page.click('#reset-no');
  check(Object.keys((await record()).levels).length === 1 && await page.isHidden('#reset-box'), 'Cancel clears nothing');
  await page.click('#reset-open');
  check(!(await page.isChecked('#reset-box [data-reset="record"]')), '...and the next time nothing is ticked');
  await page.check('#reset-box [data-reset="record"]');
  await page.click('#reset-yes');
  check(await page.textContent('#reset-done') === 'Borrado: Historial' && await page.isHidden('#reset-box'), 'it says what was cleared (in Spanish, as chosen above)');
  check(Object.keys((await record()).levels).length === 0, 'the record is cleared');
  await reload();
  check(Object.keys((await record()).levels).length === 0, 'and the finished game is not counted again after a reload');

  // Undos: each one adds one, in Practice mode too; a record from before there was Undo keeps its numbers
  const undoOnce = () => page.evaluate(() => { newGame(1); clearTimeout(state.timer); act('draw', 'discard'); undoMove(); });
  await undoOnce(); await undoOnce();
  await page.evaluate(() => { localStorage.setItem('chinchon-undo-asked', 'asked'); practiceOn = true; act('draw', 'deck'); undoMove(); undoMove(); practiceOn = false; });
  check((await record()).undos === 3 && await page.evaluate(() => state.uncounted), 'three undos are counted, the Practice one too, and not a fourth with nothing to undo');
  await page.evaluate(() => { newGame(1); setScoresOpen(true); });
  check((await page.textContent('#record-undos')).includes('3') && await page.isVisible('#reset-open'), 'the record shows them, with no round in it yet');
  await resetRecords(page, 'record');
  check(!(await page.isVisible('#record-undos')) && (await record()).undos === 0, 'Reset record clears them');
  check(await page.evaluate(() => achievements.counts.undos) === 3, '...but not the counter of the achievement');
  await page.evaluate(() => {
    const { undos, ...old } = stats;                       // (...old: every field but undos)
    old.levels = { hard: { ...emptyLevelStats(), games: 2, rounds: 9, points: 90 } };
    localStorage.setItem('chinchon-stats', JSON.stringify(old));
  });
  await reload();
  check(await page.evaluate(() => stats.undos === 0 && stats.levels.hard.rounds === 9 && stats.levels.hard.games === 2), 'an older record starts at no undos and loses nothing');
  await page.evaluate(() => { stats = emptyStats(); saveStats(); });

  // A game counts for the easiest level it was played at, not for the one at its end
  await page.evaluate(() => {
    state.cpuMode = 'easy'; newGame(1); clearTimeout(state.timer);
    state.turns = 8;                                       // (the level is changed in the middle of the game)
    state.cpuMode = 'hard'; noteCpuMode();
  });
  await closeWith(0, ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'e12']);
  let levels = (await record()).levels;
  check(levels.easy && levels.easy.games === 1 && levels.easy.wins === 1 && !levels.hard,
        'a game begun on Easy and ended on Hard counts as an Easy one');

  // Two tabs share the record: neither may write over what the other has counted
  await page.evaluate(() => { stats = emptyStats(); saveStats(); state.cpuMode = 'hard'; newGame(1); });
  await closeWith(1, ['o1', 'o2', 'o3', 'c4', 'c5', 'c6', 'b2', 'e12']);
  const other = await context.newPage();            // (a second tab: the same storage)
  other.on('pageerror', e => errors.push(e.message));
  await openTable(other);
  await other.evaluate(() => { CPU_PAUSE.draw = 300; CPU_PAUSE.discard = 200; state.cpuMode = 'hard'; newGame(1); });
  await noCpuClose(other);
  await page.evaluate(() => act('next'));
  await closeWith(1, ['o1', 'o2', 'o3', 'c4', 'c5', 'c6', 'b2', 'e12']);
  await cpu1Closes(other);
  check((await hard()).rounds === 3, 'rounds played in two tabs are all counted');
  await page.evaluate(() => render());
  await page.evaluate(() => { stats = readStats(); render(); });
  check((await hard()).rounds === 3, '...and none of them twice, also after the first tab reads the record again');
  await other.close();

  // A record from before several rounds were remembered: its last round is still known
  const migrated = await page.evaluate(() => {
    const { seen, ...old } = stats;
    localStorage.setItem('chinchon-stats', JSON.stringify({ ...old, lastRound: 'a mark', lastGame: null }));
    return readStats();
  });
  check(migrated.seen.rounds.join() === 'a mark' && migrated.seen.games.length === 0 && migrated.levels.hard.rounds === 3 && !('lastRound' in migrated),
        'an older record keeps its numbers and the round it counted last');
  await page.evaluate(() => { state.showResults = false; stats = emptyStats(); saveStats(); });

  // The tutorial does not count
  await page.evaluate(() => { state.showScores = false; startTutorial(); });
  await page.waitForFunction(() => tutorial.active);
  await closeWith(1, ['o1', 'o2', 'o3', 'c4', 'c5', 'c6', 'b2', 'e12']);
  check(Object.keys((await record()).levels).length === 0, 'a tutorial round is not counted');

  await browser.close();
  finish();
})();
