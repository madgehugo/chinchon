// Browser test: a run of "Abuela Takes No Prisoners" is saved apart from the Classic game, and counted
// once in its own record and achievements (needs Playwright; see README). It calls the functions of
// run.js directly; the screens have a test of their own (run_screens.js).
const { chromium } = require('playwright');
const { makeChecker, noCpuClose, openTable, reloadTable } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await openTable(page);
  await noCpuClose(page);

  const stored = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const record = async () => { const r = await stored('chinchon-run-record'); return [r.runs, r.wins, r.tables, r.furthest].join(); };
  const unlocked = async () => Object.keys((await stored('chinchon-run-achievements')).unlocked).sort().join();
  const handKeys = () => page.evaluate(() => state.hands[0].map(cardKey).join(' '));
  const run = () => page.evaluate(() => state.run);
  // Leave the page and come back, then continue the run
  const reloadRun = async () => {
    await reloadTable(page);
    await noCpuClose(page);
    return page.evaluate(() => { const ok = loadGame(RUN_STORAGE_KEY); if (ok) resumeTurn(); return ok; });
  };
  // End the table: a round nobody closes, which leaves you with this total and the rival out
  const winTable = (total = 20) => page.evaluate(total => {
    clearTimeout(state.timer);
    state.totals = [total - evaluateHand(state.hands[0], rulesFor(0)).points, 200];
    endRoundStalemate();
  }, total);
  const loseTable = () => page.evaluate(() => { clearTimeout(state.timer); state.totals = [200, 0]; endRoundStalemate(); });
  // (which rivals turn up does not matter here, except where a test says so)
  const next = charm => page.evaluate(charm => { chooseCharm(charm ?? state.run.offer[0]); startTable(); }, charm);

  // ---- A Classic game in progress, with a record of its own ----
  await page.evaluate(() => { state.showHints = false; newGame(2); saveGame(); });
  const classicHand = await handKeys();
  const classicStats = JSON.stringify(await stored('chinchon-stats'));
  const classicAchievements = JSON.stringify(await stored('chinchon-achievements'));

  // ---- Starting a run leaves it alone ----
  await page.evaluate(() => newRun(3));
  check((await stored('chinchon-game')).hands[0].length === 7 && (await stored('chinchon-game')).run === null, 'the Classic game is still saved');
  check((await stored('chinchon-run')).run.phase === 'rival', '...and the run is saved in its own place');
  check(await record() === '0,0,0,1', 'table 1 is reached, nothing is won yet');
  const hand = await handKeys();
  await page.evaluate(() => act('draw', 'deck'));
  check(await handKeys() === hand && await page.isHidden('#table'), 'nothing can be played before you sit down');
  await page.evaluate(() => startTable());
  await page.click('#draw-pile .card');
  check(await page.evaluate(() => state.hands[0].length) === 8, '...and then you can');
  check(await page.isHidden('#undo-btn'), 'no Undo button in a run');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the table fits');

  // ---- The Pot: whatever says what a close scores counts it, and it never leaves the run ----
  const pots = await page.evaluate(() => {
    const saved = JSON.stringify(snapshotGame()), view = { ...snapshotGame(), run: null, seatRules: null, status: [], cpuLevels: [null, 'hard'] };
    const suits = { o: 'oros', c: 'copas', b: 'bastos' };
    const texts = () => { render(); return document.getElementById('close-btn').textContent + ' ' + document.getElementById('analysis').textContent; };
    Object.assign(state.seatRules[0], CHARMS.pot);
    state.hands[0] = ['o1', 'o2', 'o3', 'c5', 'c6', 'c7', 'b2', 'b12'].map(key => ({ suit: suits[key[0]], value: Number(key.slice(1)) }));
    Object.assign(state, { phase: 'discard', currentPlayer: 0, turns: 4, pots: [6, 0], showHints: true });
    const eight = texts();
    // An online game on a server that knows no pots yet sends a view without them
    delete view.pots;
    const playing = online.playing;
    online.playing = true; applyView(view);
    const left = state.pots.join();
    online.playing = playing; restoreGame(JSON.parse(saved)); state.showHints = false; resumeTurn();
    return { eight, left };
  });
  check((pots.eight.match(/[-\u2212]4/g) ?? []).length === 2, 'The Pot: the Close button and the Hints panel both say -4: ' + pots.eight);
  check(pots.left === '0,0', 'no pot goes along into an online game');

  // ---- Reload during the table ----
  const held = await handKeys();
  await reloadTable(page);
  await noCpuClose(page);
  check(await handKeys() === classicHand && await page.evaluate(() => state.run === null && state.seatRules === null && state.numPlayers === 3),
        'after a reload the Classic game is back as it was');
  check(await page.evaluate(() => { const ok = loadGame(RUN_STORAGE_KEY); resumeTurn(); return ok; }) && await handKeys() === held, '...and so is the run');

  // ---- Reload at the choice of a charm ----
  await winTable();
  check(await record() === '0,0,1,1' && (await run()).phase === 'charm', 'a table won is counted');
  const { offer } = await run();
  check(await reloadRun() && (await run()).offer.join() === offer.join() && offer.length === 3, 'the same three charms after a reload');
  check(await record() === '0,0,1,1', '...and the table is not counted again');
  check(await page.evaluate(() => !chooseCharm('nonsense') && state.run.phase === 'charm'), 'a charm that is not on offer is refused');

  // ---- A save from before the table was won: played again, but not counted again ----
  const beforeWin = await page.evaluate(() => { chooseCharm(state.run.offer[0]); startTable(); saveGame(); return localStorage.getItem(RUN_STORAGE_KEY); });
  await winTable();
  check(await record() === '0,0,2,2', 'table 2 is won');
  await page.evaluate(save => { localStorage.setItem(RUN_STORAGE_KEY, save); loadGame(RUN_STORAGE_KEY); }, beforeWin);
  await winTable();
  check(await record() === '0,0,2,2', '...and winning it again from an older save counts nothing');

  // ---- The tutorial in the middle of a run comes back to the run ----
  await next();
  const inRun = await handKeys();
  await page.evaluate(() => startTutorial());
  check(await page.evaluate(() => state.run === null), 'the tutorial is not part of the run');
  await page.evaluate(() => endTutorial());
  check(await handKeys() === inRun && (await run()).table === 3, '...and afterwards the run goes on');

  // ---- Table 3 with a total of 0, then on to the end ----
  check(await unlocked() === '', 'no achievements yet');
  await winTable(0);
  check(await unlocked() === 'cleanSlate', 'Clean Slate: a table won with a total of 0');
  for (const table of [4, 5, 6]) {
    await next();
    check((await run()).table === table, `table ${table}`);
    await winTable();
  }
  check((await run()).phase === 'won' && await record() === '1,1,6,6', 'all six tables: the run is won');
  check(await unlocked() === 'cleanSlate,family,noHelp', 'Part of the Family, and No Help Needed with Hints off');
  check(await page.evaluate(() => runJustUnlocked.join()) === 'family,noHelp', '...known to the screen that will show them');
  check(await reloadRun() && await record() === '1,1,6,6' && (await run()).phase === 'won', 'a reload counts nothing again');

  // ---- A second run: Hints on, a Chinchón round the corner, and lost at the end ----
  await page.evaluate(() => { newRun(4); startTable(); state.showHints = true; noteHints(); render(); });
  await winTable();
  await page.evaluate(() => {
    state.run.offer = ['roundTrip', ...state.run.offer.filter(id => id !== 'roundTrip')].slice(0, 3);
    chooseCharm('roundTrip');
    startTable();
    const keys = ['o10', 'o11', 'o12', 'o1', 'o2', 'o3', 'o4', 'b12'];
    const want = keys.map(key => createDeck().find(card => cardKey(card) === key));
    state.hands[0] = want; state.phase = 'discard'; state.turns = 4;
    closeRound(0, 7);
  });
  check((await unlocked()).includes('fullCircle') && (await run()).phase === 'charm', 'Full Circle: a Chinchón from 10 round to 4');
  await next();
  await loseTable();
  check(await record() === '2,1,8,6' && (await run()).phase === 'lost', 'a table lost: the run is over and counted');
  check(await page.evaluate(() => state.run.helped), '...and the run knows Hints were on');

  // ---- Giving up, from the table and from a saved run ----
  await page.evaluate(() => { newRun(5); startTable(); giveUpRun(state.run); });
  check(await record() === '3,1,8,6' && await page.evaluate(() => localStorage.getItem(RUN_STORAGE_KEY)) === null, 'giving up counts as a run lost, and its save goes');
  await winTable();
  check(await record() === '3,1,8,6' && (await run()).phase === 'lost', '...for good');
  await page.evaluate(() => { newRun(6); startTable(); saveGame(); newGameAway = readSavedGame(RUN_STORAGE_KEY).run; giveUpRun(newGameAway); });
  check(await record() === '4,1,8,6', 'an unfinished run in storage can be given up too');

  // ---- Regular and Collector: counted over all runs ----
  await page.evaluate(() => {
    runAchievements.charms = charmIds().slice(1);
    localStorage.setItem(RUN_ACH_KEY, JSON.stringify(runAchievements));
    newRun(7); startTable();
  });
  await winTable();
  await page.evaluate(() => { state.run.offer = charmIds().slice(0, 3); chooseCharm(charmIds()[0]); startTable(); });
  check((await unlocked()).includes('collector') && !(await unlocked()).includes('regular'), 'Collector: the last of the charms');
  await winTable();
  check((await unlocked()).includes('regular') && await record() === '4,1,10,6', 'Regular: the tenth table');

  // ---- What the rivals remember of you ----
  const met = () => page.evaluate(() => runRecord.rivals);
  const meet = (id, phase = 'rival') => page.evaluate(([id, phase]) => {       // sit across from this rival at table 1 of a new run
    newRun(8); state.run.rivals = [id, ...Object.keys(RIVALS).filter(other => other !== id).slice(0, 4), BOSS];
    dealTable(); state.run.phase = phase; render();
    return meeting(currentRival()).line === t(`rival.${id}.intro`) ? 'intro' : meeting(currentRival()).line === t(`rival.${id}.again`) ? 'again' : 'sulk';
  }, [id, phase]);
  await page.evaluate(() => { runRecord.rivals = {}; localStorage.setItem(RUN_RECORD_KEY, JSON.stringify(runRecord)); });
  check(await meet('cura') === 'intro', 'a rival you have never met says the usual line');
  await meet('cura', 'playing');
  await loseTable();
  check((await met()).cura.last === 'lost' && await meet('cura') === 'again', 'whoever beat you says so when you meet again');
  await meet('cura', 'playing');
  await winTable();
  check(JSON.stringify((await met()).cura) === '{"won":1,"lost":1,"last":"won"}' && await meet('cura') === 'sulk', '...and sulks once you have beaten them');
  await page.evaluate(() => { giveUpRun(state.run); });
  check((await met()).cura.lost === 1, 'a run you give up is no victory of theirs');

  // ---- The levels: a win opens the next one, once ----
  const levels = () => page.evaluate(() => [runRecord.unlocked, runRecord.level, runRecord.levelWon].join());
  const winRun = level => page.evaluate(level => {
    newRun(9, level); render();
    Object.assign(state.run, { table: 6, phase: 'won', charms: [] }); state.roundResult = { closer: null, chinchon: false }; render();
  }, level);
  await page.evaluate(() => { localStorage.setItem(RUN_RECORD_KEY, JSON.stringify({ ...runRecord, unlocked: undefined, level: undefined, levelWon: undefined })); });
  await reloadTable(page);
  await noCpuClose(page);
  check(await levels() === '1,0,0', 'whoever won a run before there were levels has the first one open');
  await winRun(0);
  check(await levels() === '1,0,0', 'winning the usual game again opens nothing more');
  await winRun(1);
  check(await levels() === '2,2,1', 'winning level 1 opens level 2, and suggests it');
  await page.evaluate(() => { chooseLevel(3); });
  check(await levels() === '2,2,1', 'a level that is not open cannot be chosen');
  await page.evaluate(() => { chooseLevel(1); });
  await winRun(1);
  check(await levels() === '2,1,1', 'winning a level again changes nothing');
  await page.evaluate(() => { runRecord.unlocked = 5; localStorage.setItem(RUN_RECORD_KEY, JSON.stringify(runRecord)); });
  await winRun(5);
  check(await levels() === '5,1,5', 'level 5 is the last');

  // ---- None of this touched Classic, and each reset clears one thing only ----
  check(JSON.stringify(await stored('chinchon-stats')) === classicStats && JSON.stringify(await stored('chinchon-achievements')) === classicAchievements,
        'the Classic record and achievements are as they were');
  await page.evaluate(() => resetRunRecord());
  check(await record() === '0,0,0,0' && (await unlocked()).includes('regular'), 'resetting the record keeps the achievements');
  check(await levels() === '5,1,0', '...and the levels that are open');
  await page.evaluate(() => render());
  check(await record() === '0,0,0,0', '...and does not count the table in progress again');
  await page.evaluate(() => resetRunAchievements());
  check(await unlocked() === '' && JSON.stringify(await stored('chinchon-stats')) === classicStats, 'resetting the achievements keeps the rest');

  // ---- Back to Classic ----
  await reloadTable(page);
  check(await handKeys() === classicHand, 'the Classic game is still there');

  await browser.close();
  finish();
})();
