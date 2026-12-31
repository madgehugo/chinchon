// Browser test: achievements are unlocked once, by the right rounds and games (needs Playwright; see README)
const { chromium } = require('playwright');
const { GAME_URL, OUT, makeChecker, noCpuClose, openTable, reloadTable, reloadFinished } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });

  // A record from before there were achievements: 9 wins, and a Chinchón. (Written by a first visit, and not by
  // page.addInitScript: a script that uses localStorage before the page does now and then makes the browser
  // come back from a reload with an empty localStorage, on a busy computer.)
  await page.goto(GAME_URL);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('chinchon-stats', JSON.stringify({ version: 1, lastRound: null, lastGame: null,
      levels: { easy: { games: 12, wins: 9, rounds: 40, points: 300, best: 1, closes: 8, perfect: 0, chinchons: 1 } } }));
  });
  await openTable(page);
  await page.evaluate(() => { CPU_PAUSE.draw = 300; CPU_PAUSE.discard = 200; CPU_PAUSE.undo = 0; });
  await noCpuClose(page);

  const unlocked = () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('chinchon-achievements')).unlocked).sort().join());
  const counts = () => page.evaluate(() => JSON.parse(localStorage.getItem('chinchon-achievements')).counts);
  const has = async id => (await unlocked()).split(',').includes(id);
  // Start from nothing (but remember which round is on the table)
  const clear = () => page.evaluate(() => document.getElementById('ach-yes').click());

  // End the round at once with nobody closing, so that player `winner` wins the game: everybody
  // else goes over the limit. The totals are set first; the hands stay as they were dealt.
  const endGameWon = (winner = 0) => page.evaluate(winner => {
    clearTimeout(state.timer);
    state.maxReentries = 0;
    state.totals = state.totals.map((_, p) => p === winner ? -500 : 200);
    endRoundStalemate();
  }, winner);
  const newGameAt = (level, cpus = 1) => page.evaluate(([level, cpus]) => {
    const select = document.getElementById('cpu-mode');
    newGame(cpus);
    select.value = level;
    select.dispatchEvent(new Event('change'));               // as if chosen in Settings
  }, [level, cpus]);

  check(await unlocked() === 'chinchon,firstWin', 'the first time, the counters start from the record');
  check(await page.isHidden('#results-achievements'), '...without announcing anything');

  // ---- The tenth win, on Easy ----
  await newGameAt('easy');
  await endGameWon();
  check(await unlocked() === 'chinchon,firstWin,wins10', 'a win on Easy: the tenth win, and nothing about the level');
  check((await page.textContent('#results-achievements')).includes(await page.evaluate(() => t('ach.wins10.name'))), 'the round results say so');
  await page.evaluate(() => { act('order', state.hands[0].map(cardKey).reverse()); });
  check((await counts()).wins === 10, 'rearranging your hand does not count the game again');
  await reloadFinished(page);
  await noCpuClose(page);
  check((await counts()).wins === 10 && (await counts()).streak === 1, 'nor does a reload');

  // ---- Reset record leaves the achievements alone, and the other way round ----
  await page.evaluate(() => document.getElementById('record-yes').click());
  check(await unlocked() === 'chinchon,firstWin,wins10', 'Reset record keeps the achievements');
  await page.evaluate(() => { state.showResults = false; setScoresOpen(true); });
  await page.click('#ach-reset');
  check(await page.isVisible('#ach-confirm'), 'Reset achievements asks first');
  await page.click('#ach-yes');
  check(await unlocked() === '' && (await counts()).wins === 0, '...and clears them');
  await reloadFinished(page);
  await noCpuClose(page);
  check(await unlocked() === '' && (await counts()).wins === 0, 'the finished game does not bring them back after a reload');
  await page.evaluate(() => { state.showScores = false; render(); });

  // ---- CPU levels and Hints ----
  await newGameAt('medium');
  await endGameWon();
  check(await has('medium') && !(await has('hard')), 'a win on Medium');
  await newGameAt('hard');
  await page.evaluate(() => { state.turns = 6; const s = document.getElementById('cpu-mode'); s.value = 'easy'; s.dispatchEvent(new Event('change'));
                              s.value = 'hard'; s.dispatchEvent(new Event('change')); });
  await endGameWon();
  check(!(await has('hard')) && await has('streak3') === false, 'Hard does not count if the level was lower for a while');
  await newGameAt('hard');
  await page.click('#hints-btn'); await page.click('#hints-btn');
  await reloadTable(page);                                       // (what the game remembers must survive this)
  await noCpuClose(page);
  await endGameWon();
  check(await has('hard') && !(await has('noHelp')), 'a win on Hard, but Hints were on for a moment');
  check(await has('streak3'), 'three wins in a row');
  await newGameAt('hard');
  await endGameWon();
  check(await has('noHelp'), 'a win on Hard without Hints');

  // ---- Other ways to win ----
  await newGameAt('easy', 3);
  await endGameWon(2);
  check(!(await has('threeCpus')) && (await counts()).streak === 0, 'a loss unlocks nothing and ends the streak');
  await newGameAt('easy', 3);
  await page.evaluate(() => { state.reentries[0] = 1; });
  await endGameWon();
  check(await has('threeCpus') && await has('comeback'), 'three CPUs beaten, after re-entering');
  check(!(await has('deck48')), 'not with the 48-card deck yet');
  await page.evaluate(() => { setDeckSize(48); newGame(1); });
  await endGameWon();
  check(await has('deck48'), '...and now with it');
  check(!(await unlocked()).includes('online'), 'none of this unlocks an online achievement');

  // ---- Indecisive: 50 undos, also in games that do not count; announced with the next results ----
  await page.evaluate(() => {
    localStorage.setItem('chinchon-undo-asked', 'asked');            // (so Practice mode does not stop to ask)
    setDeckSize(40);
    achievements.counts.undos = 48;
    saveAchievements();
    practiceOn = true;
    newGame(1);
    act('draw', 'deck'); undoMove();
  });
  check((await counts()).undos === 49 && !(await has('indecisive')), '49 undos are not enough');
  await page.evaluate(() => { act('draw', 'deck'); undoMove(); });
  check(await has('indecisive') && await page.isHidden('#results-achievements'), 'the 50th unlocks Indecisive, at once but quietly');
  const says = async () => (await page.textContent('#results-achievements')).includes(await page.evaluate(() => t('ach.indecisive.name')));
  const roundsBefore = (await counts()).rounds;
  await page.evaluate(() => { clearTimeout(state.timer); endRoundStalemate(); });
  check(await says() && (await counts()).rounds === roundsBefore, '...and the round results say so, though this game does not count');
  await page.evaluate(() => { practiceOn = false; act('next'); clearTimeout(state.timer); endRoundStalemate(); });
  check(!(await says()), '...once');

  // ---- Online: views as net.js would put them into `state` (nothing is really connected) ----
  await page.evaluate(() => { setDeckSize(48); newGame(1); });
  await endGameWon();                                               // (a finished game of your own, to come back to)
  await clear();
  await page.evaluate(() => { saveGame(); online.overTable = true; setDeckSize(40); });    // (as applyView does when a room's game takes its place)
  const onlineGame = (seats, { winner = 0, code = 'ABCD' } = {}) => page.evaluate(([seats, winner, code]) => {
    online.playing = true; online.code = code;
    online.lobby = { you: 0, host: 0, started: true, gameOver: false, players: seats.length, settings: {}, cpuWins: 0, paused: false,
                     pauseAsk: null, rulesAsk: null, people: seats.filter(s => s !== 'cpu').map((_, i) =>
                       ({ name: 'P' + i, connected: true, left: false, playing: true, wins: 0 })) };
    newGame(seats.length - 1, { seats, names: seats.map(() => null) });
    clearTimeout(state.timer);
    state.maxReentries = 0;
    state.totals = seats.map((_, p) => p === winner ? -500 : 200);
    endRoundStalemate();
  }, [seats, winner, code]);
  await onlineGame(['human', 'cpu']);
  check(await unlocked() === 'firstWin', 'a win in a room with only CPUs is a win, but not among friends');
  await onlineGame(['away', 'human']);
  check((await counts()).wins === 1, 'a game a CPU finished for you does not count');
  await page.evaluate(() => { state.seats[0] = 'human'; render(); });
  check((await counts()).wins === 1, '...not even once you are back');
  await onlineGame(['human', 'human', 'cpu']);
  check(await has('onlineWin') && !(await has('onlineThree')), 'a win with one friend at the table');
  await onlineGame(['human', 'human'], { code: 'WXYZ' });
  await onlineGame(['human', 'human', 'away', 'human'], { code: 'WXYZ' });
  check(await has('onlineThree') && !(await has('onlineRoom3')), 'three friends beaten; two wins in this room, one in another');
  await onlineGame(['human', 'human'], { code: 'WXYZ' });
  check(await has('onlineRoom3'), 'three wins in one room');
  check(!(await has('threeCpus')) && !(await has('easy')), 'online games do not count as games against the CPUs');

  // ---- Back to your own finished game: it was counted before going online ----
  const before = await counts();
  await page.evaluate(() => { exitRoom(); });
  check(await page.evaluate(() => state.gameOver && DECK_SIZE === 48), 'out of the room, your own finished game is back');
  check(JSON.stringify(await counts()) === JSON.stringify(before), 'your own finished game is not counted again after an online one');

  // ---- What the lists look like, in both languages ----
  await endGameWon();
  for (const lang of ['en', 'es']) {
    await page.evaluate(lang => { setLanguage(lang); state.showResults = false; setScoresOpen(true); }, lang);
    check(await page.locator('#ach-list li').count() === 18, `all 18 are listed (${lang})`);
    check(await page.evaluate(() => { const p = document.querySelector('#scores .panel'); return p.scrollWidth <= p.clientWidth; }),
          `the list fits at 390px (${lang})`);
    await page.locator('#achievements').screenshot({ path: `${OUT}/achievements-${lang}-390.png` });
  }
  await page.evaluate(() => { setScoresOpen(false); newGame(3); });
  await clear();
  await endGameWon();
  await page.waitForSelector('#results:not([hidden])', { timeout: 3000 });      // (first a moment to see everybody's cards)
  check(await page.isVisible('#results-achievements'), 'several at once are announced together');
  await page.waitForTimeout(600);                             // (the panel fades in)
  await page.screenshot({ path: `${OUT}/achievements-results-es-390.png` });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => { setLanguage('en'); state.showResults = false; setScoresOpen(true); });
  await page.locator('#achievements').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/achievements-en-1280.png` });

  // ---- What was stored when only the last round and game were remembered: they are still known ----
  const kept = await page.evaluate(() => {
    const old = { ...achievements, seen: { local: { round: 'r1', game: null }, online: { round: 'r2', game: 'g2' } } };
    localStorage.setItem('chinchon-achievements', JSON.stringify(old));
    const { seen, counts } = readAchievements();
    saveAchievements();
    return JSON.stringify(seen) + (counts.wins === achievements.counts.wins);
  });
  check(kept === '{"local":{"rounds":["r1"],"games":[]},"online":{"rounds":["r2"],"games":["g2"]}}true', 'achievements from before keep their counts and what was counted last');

  // ---- Damaged storage does not stop the game ----
  await page.evaluate(() => localStorage.setItem('chinchon-achievements', '{"version":1,"unlocked":5,"counts":null}'));
  await reloadFinished(page);
  check(await page.evaluate(() => state.hands[0].length >= 0 && Number.isInteger(achievements.counts.wins)), 'a damaged entry is repaired');

  // ---- The tutorial does not count ----
  const played = (await counts()).rounds;
  await page.evaluate(() => { startTutorial(); });
  await page.waitForFunction(() => tutorial.active);
  await page.evaluate(() => { clearTimeout(state.timer); endRoundStalemate(); });
  check((await counts()).rounds === played, 'a tutorial round is not counted');

  await browser.close();
  finish();
})();
