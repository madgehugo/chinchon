// Browser test: the challenges of "Abuela Takes No Prisoners" and what they unlock (needs Playwright; see
// README). When a challenge counts is tested in tests.js; here it is about what is kept, when it helps, and what
// you are told: new and returning players, runs in progress, both Resets, two tabs, and ?unlocks=.
const { chromium } = require('playwright');
const { OUT, makeChecker, GAME_URL } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  // Every visitor is a browser of their own, with nothing stored. (Two pages of one context are two tabs.)
  const visitor = async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', ...options });
    return { context, page: await tab(context) };
  };
  const tab = async (context, url = GAME_URL) => {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(url);
    return page;
  };
  const run = page => page.evaluate(() => state.run);
  const kept = page => page.evaluate(() => JSON.parse(localStorage.getItem('chinchon-challenges')));
  const newRunFromTitle = async page => {
    await page.click('#home-new'); await page.click('#mode-run');
    if (await page.isVisible('#home-run-start')) await page.click('#home-run-start');
  };
  // End the round on the table with a challenge done in it. (`total`, `theirs`: yours and the rival's before it, 60 to lose)
  const endRound = (page, ids = [], total = 0, theirs = 0) => page.evaluate(([ids, total, theirs]) => {
    clearTimeout(state.timer);
    state.totals = [total, theirs];
    // Small hands for both, or a bad deal would end the table. (Each card changes places with the one held there, so the deck stays whole.)
    const suits = { o: 'oros', c: 'copas', e: 'espadas' };
    ['o1 o2 o3 c1 c2 c3 e2', 'o5 o6 o7 c5 c6 c7 e3'].forEach((cards, p) => cards.split(' ').forEach((key, i) => {
      for (const place of [state.drawPile, state.discardPile, ...state.hands]) {
        const at = place.findIndex(card => card.suit === suits[key[0]] && card.value === Number(key.slice(1)));
        if (at >= 0) { [place[at], state.hands[p][i]] = [state.hands[p][i], place[at]]; break; }
      }
    }));
    for (const id of ids) if (!state.run.feats.done.includes(id)) state.run.feats.done.push(id);     // (as noteRound does)
    endRoundStalemate(); clearTimeout(state.timer);
  }, [ids, total, theirs]);
  const STARTERS = 'openDoor,heavyHand,umbrella,luckySeven,secondLook,switcheroo,peephole,rummage,earlyBird,freshHand'.split(',').sort().join();
  const sorted = list => [...list].sort().join();
  const says = async (page, selector, words) => (await page.textContent(selector)).includes(words);
  // Nothing of what a player owns may change while `action` runs
  const everything = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

  // ---- Somebody new: ten charms, no Grudge, no note, two challenges to try ----
  const { context, page } = await visitor();
  await newRunFromTitle(page);
  check(sorted((await run(page)).pool) === STARTERS && (await run(page)).grudges === null && !(await run(page)).grudgeOpen, 'a new player starts with the ten charms and no Grudge');
  check(await page.isHidden('#run-earned') && await page.isHidden('#grudge-choice'), '...and is told nothing about charms that used to be open');
  const tips = await page.textContent('#run-tips-list');
  check(await page.locator('#run-tips-list li').count() === 2 && tips.includes('Reward:'), 'two challenges to try, each with its reward');
  await page.screenshot({ path: `${OUT}/challenges-first.png` });
  await page.evaluate(() => saveGame());
  await page.reload(); await page.click('#home-continue-run');
  check(await page.textContent('#run-tips-list') === tips, '...the same ones after a reload');
  await page.click('#run-go');
  check(await page.isHidden('#run'), 'play');

  // ---- A challenge done: a pop-up, a line in the results, kept at once; this run does not change ----
  await endRound(page, ['pot']);
  check(await says(page, '#unlock-pop', 'No Rush') && await says(page, '#unlock-pop', 'The Pot joins from your next run'), 'a pop-up says which one, and what it brings');
  check(await says(page, '#results-challenges', 'No Rush') && await says(page, '#results-challenges', 'The Pot') && await page.isVisible('#results-challenges'), '...and so do the results');
  await page.screenshot({ path: `${OUT}/challenges-done.png` });
  check(Object.keys((await kept(page)).done).join() === 'pot', 'it is kept at once');
  check(!(await run(page)).pool.includes('pot'), 'this run does not offer The Pot');
  await page.click('#res-next');
  await endRound(page);
  check(await page.isHidden('#results-challenges'), 'the results of the next round say nothing about it');
  const first = (await kept(page)).done.pot;
  await page.evaluate(() => saveGame());
  await page.reload(); await page.click('#home-continue-run');
  check((await kept(page)).done.pot === first && await page.evaluate(() => unlockPops.length === 0), 'after a reload it is not done all over again');

  // ---- While the points are counted, nothing gives it away ----
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => { act('next'); clearTimeout(state.timer); });
  await endRound(page, ['grudge']);
  check(await page.evaluate(() => countingPoints()) && await page.isHidden('#results-challenges') && await page.textContent('#unlock-pop') === '', 'the pop-up and the line wait for the points');
  await page.evaluate(() => { endReveal(); finishCounting(); });       // (what two taps do: open the results, and skip the counting)
  check(await page.isVisible('#results-challenges') && await says(page, '#unlock-pop', "I'll Remember That"), '...and then they come');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(600);                            // (right after the counting a tap does nothing: justCounted)

  // ---- The page is closed before you were told: you are told when you come back, once ----
  const quick = await visitor({ reducedMotion: 'no-preference' });
  await newRunFromTitle(quick.page); await quick.page.click('#run-go');
  await endRound(quick.page, ['handsOff']);
  check(await quick.page.evaluate(() => countingPoints()) && await quick.page.textContent('#unlock-pop') === '', 'a reload while the points are counted, before the pop-up...');
  await quick.page.reload();
  check(await says(quick.page, '#unlock-pop', 'All Present'), '...which comes when the game opens again');
  await quick.page.reload();
  check(await quick.page.textContent('#unlock-pop') === '', '...and only once');
  await quick.context.close();

  // ---- The run is lost: what the next one adds, and it does ----
  await page.evaluate(() => { act('next'); clearTimeout(state.timer); });
  await endRound(page, [], 60);
  await page.click('#res-run');
  check((await run(page)).phase === 'lost' && await says(page, '#run-rewards', 'The Pot') && await says(page, '#run-rewards', 'Grudge'), 'the run is lost, and its last screen says what the next one adds');
  await page.screenshot({ path: `${OUT}/challenges-lost.png` });
  await page.click('#run-go');
  check(sorted((await run(page)).pool) === sorted([...STARTERS.split(','), 'pot']) && (await run(page)).grudges === 0, 'the next run has The Pot and Grudge');
  check(await page.isVisible('#run-grudge #grudge-text'), '...with the switch, explained the first time');
  await page.click('#run-go');
  await endRound(page, ['pot'], 60);                         // (the same challenge once more)
  check((await kept(page)).done.pot === first && await page.isHidden('#results-challenges'), 'a challenge done before is no news');
  await page.click('#res-run');
  check(await page.isHidden('#run-rewards'), '...and the end of that run adds nothing');

  // ---- Neither Reset locks anything ----
  const before = JSON.stringify(await kept(page));
  await page.evaluate(() => { openHome(); setScoresOpen(true); });
  await page.click('#records-tabs [data-mode="run"]');
  await page.click('#run-record-reset'); await page.click('#run-record-yes');
  await page.evaluate(() => { document.getElementById('run-ach-reset').hidden = false; });
  await page.click('#run-ach-reset');
  check(await says(page, '#run-ach-confirm', 'charms stay'), 'the question says that your charms stay');
  await page.click('#run-ach-yes');
  check(JSON.stringify(await kept(page)) === before, 'neither Reset takes a challenge back');
  await page.reload();
  check(JSON.stringify(await kept(page)) === before, '...nor does a reload after it, and nobody is taken for a returning player');

  // ---- The list in the Scores sheet ----
  for (const lang of ['en', 'es']) {
    await page.evaluate(lang => { setLanguage(lang); recordsTab = 'run'; setScoresOpen(true); }, lang);
    check(await page.locator('#challenge-list li').count() === 12 && await page.locator('#challenge-list li:not(.locked)').count() === 2, `twelve challenges are listed, two of them done (${lang})`);
    check(await page.evaluate(() => { const p = document.querySelector('#scores .panel'); return p.scrollWidth <= p.clientWidth && !/\{\w+\}|undefined/.test(p.textContent); }), `...they fit, and no number is missing (${lang})`);
    await page.locator('#run-challenges').screenshot({ path: `${OUT}/challenges-list-${lang}.png` });
  }
  await page.evaluate(() => { setLanguage('en'); setScoresOpen(false); });
  await newRunFromTitle(page); await page.click('#run-go');
  await page.evaluate(() => { state.run.feats.table.low = 2; setScoresOpen(true); });
  check(await says(page, '#challenge-list', '2 of 3') && await says(page, '#challenge-list', '0 of 2'), 'at a table it says how far you are');
  await page.evaluate(() => setScoresOpen(false));

  // ---- Two tabs: what one unlocks, the other one's next run has; nothing is lost ----
  const other = await tab(context);
  await page.evaluate(() => { clearTimeout(state.timer); });
  await endRound(page, ['siesta']);
  await other.evaluate(() => { newRun(5); startTable(); home.open = false; render(); clearTimeout(state.timer); });
  await endRound(other, ['ordago']);
  // (what one tab stores reaches the other a moment later)
  const bothHave = ids => page.waitForFunction(ids => Object.keys(JSON.parse(localStorage.getItem('chinchon-challenges')).done).sort().join() === ids, ids, { timeout: 3000 }).then(() => true, () => false);
  check(await bothHave('grudge,ordago,pot,siesta'), 'two tabs with a challenge each: both are kept');
  // ...even at the very same moment, when neither can see what the other one stores
  const at = Date.now() + 300;
  await Promise.all([[page, 'headStart'], [other, 'cleanSweep']].map(([tab, id]) =>
    tab.evaluate(([id, at]) => { while (Date.now() < at); recordChallenges({ feats: { done: [id] } }); }, [id, at])));
  check(await bothHave('cleanSweep,grudge,headStart,ordago,pot,siesta'), '...also at the very same moment');
  await page.evaluate(() => startRun(0));
  check((await run(page)).pool.includes('ordago') && (await run(page)).pool.includes('siesta'), 'the next run has what the other tab unlocked');

  // ---- A run given up: what was done in it counts, for the run that replaces it too ----
  await page.evaluate(() => { state.run.feats.done.push('tipJar'); keep(RUN_STORAGE_KEY, JSON.stringify({ ...snapshotGame(), savedAt: Date.now() })); state.run = null; openHome(); });
  await newRunFromTitle(page);
  check((await run(page)).pool.includes('tipJar') && 'tipJar' in (await kept(page)).done, 'a run given up for a new one: its challenge counts at once');

  // ---- All of them done: no more to try, and all 21 charms ----
  await page.evaluate(() => { for (const id of Object.keys(CHALLENGES)) challengesDone.done[id] = new Date().toISOString(); saveStore(CHALLENGES_KEY, challengesDone); startRun(0); });
  check((await run(page)).pool.length === 21 && await page.isHidden('#run-tips'), 'everything done: 21 charms, and nothing left to try');
  await context.close();

  // ---- Somebody who played before there were challenges, with a run in progress ----
  const back = await visitor(), old = back.page;
  await old.evaluate(() => {
    newRun(5, 0, { pool: FIRST_CHARMS }); home.open = false; startTable(); clearTimeout(state.timer);
    const save = { ...JSON.parse(JSON.stringify(snapshotGame())), version: 14, savedAt: Date.now() };
    delete save.pots;
    for (const field of ['pool', 'grudgeOpen', 'grudges', 'rerolls', 'feats']) delete save.run[field];
    save.run.charms = ['tipJar', 'ordago']; save.run.table = 3;
    save.seatRules = runRules(save.run.charms, rivalAt({ ...state.run }, 3).rules);
    localStorage.clear();
    localStorage.setItem('chinchon-run', JSON.stringify(save));
    localStorage.setItem('chinchon-run-record', JSON.stringify({ version: 1, seen: [{ id: save.run.id, reached: 3, finished: 2, over: false }], runs: 7, wins: 2, tables: 20, furthest: 6,
                                                                 rivals: { primo: { won: 3, lost: 1, last: 'won' } }, unlocked: 2, level: 1, levelWon: 1 }));
    localStorage.setItem('chinchon-run-achievements', JSON.stringify({ version: 1, seen: [], unlocked: { collector: '2026-11-01T10:00:00.000Z', family: '2026-10-01T10:00:00.000Z' }, wins: 2, tables: 20,
                                                                       charms: FIRST_CHARMS }));
    state.run = null; home.open = true;                      // (so that leaving the page saves nothing over it)
  });
  await old.reload();
  await old.click('#home-continue-run');
  const goesOn = await run(old);
  check(goesOn.table === 3 && goesOn.charms.join() === 'tipJar,ordago' && goesOn.pool.length === 20 && !goesOn.pool.includes('pot') && goesOn.grudges === null, 'a run from before goes on with its charms, its 20 charms and no Grudge');
  const record = await old.evaluate(() => ({ record: runRecord, unlocked: runAchievements.unlocked }));
  check(record.record.wins === 2 && record.record.unlocked === 2 && record.record.rivals.primo.won === 3 && 'collector' in record.unlocked, 'record, levels, gallery and achievements are still there, Collector too');
  await old.evaluate(() => { clearTimeout(state.timer); });
  await endRound(old, ['tipJar'], 60);
  await old.click('#res-run');
  check(await says(old, '#run-rewards', 'Tip Jar') && !(await says(old, '#run-rewards', 'Pot')), 'a challenge counts in it too, and its end says what the next run has');
  check(await old.isHidden('#run-earned'), 'no note yet');
  await old.click('#run-go');
  check(sorted((await run(old)).pool) === sorted([...STARTERS.split(','), 'tipJar']) && (await run(old)).grudges === null, 'the next run has ten charms, and the one just earned');
  check(await old.isVisible('#run-earned') && await says(old, '#run-earned', 'start with 10'), 'the note says that charms are earned now');
  await old.screenshot({ path: `${OUT}/challenges-returning.png` });
  await old.evaluate(() => saveGame());
  await old.reload(); await old.click('#home-continue-run');
  check(await old.isVisible('#run-earned'), '...also after a reload, until you sit down');
  await old.click('#run-go');
  await old.evaluate(() => { clearTimeout(state.timer); startRun(0); });
  check(await old.isHidden('#run-earned') && !(await kept(old)).tellEarned, '...and never again');

  // Whoever has Collector already keeps it; without it, it takes all 21
  await old.evaluate(() => { setScoresOpen(true); });
  check(await old.evaluate(() => !document.querySelectorAll('#run-ach-list li')[RUN_ACHIEVEMENTS.findIndex(a => a.id === 'collector')].classList.contains('locked')), 'Collector stays unlocked with 20 of the 21 charms');
  await old.evaluate(() => { setScoresOpen(false); resetRunAchievements(); runAchievements.charms = [...FIRST_CHARMS]; saveStore(RUN_ACH_KEY, runAchievements); startTable(); clearTimeout(state.timer); render(); });
  check(await old.evaluate(() => !('collector' in runAchievements.unlocked)), '...and 20 charms are not enough any more to earn it');

  // ---- A damaged store does not stop the game ----
  for (const damaged of ['{"version":1,"done":null}', '{"version":1,"done":7,"tellEarned":"x"}', 'nonsense', '{"version":1,"done":{"nobody":"x"}}']) {
    await old.evaluate(text => { localStorage.removeItem('chinchon-run'); state.run = null; home.open = true; localStorage.setItem('chinchon-challenges', text); }, damaged);
    await old.reload();
    await newRunFromTitle(old);
    check(sorted((await run(old)).pool) === STARTERS, `a damaged store: ${damaged}`);
    await old.evaluate(() => { giveUpRun(state.run); state.run = null; openHome(); });
  }
  await old.evaluate(() => { localStorage.removeItem('chinchon-challenges'); localStorage.setItem('chinchon-run-record', '{"version":1,"seen":null}'); });
  await old.reload();
  await newRunFromTitle(old);
  check(sorted((await run(old)).pool) === STARTERS, 'a damaged run record does not stop the game either');
  await back.context.close();

  // ---- ?unlocks=: everything or nothing, and nothing of the real records is touched ----
  const real = await visitor();
  await newRunFromTitle(real.page); await real.page.click('#run-go');
  await endRound(real.page, ['pot']);
  await real.page.evaluate(() => { saveGame(); openHome(); });
  const mine = await everything(real.page);
  for (const [value, size] of [['all', 21], ['none', 10]]) {
    const trying = await tab(real.context, `${GAME_URL}?unlocks=${value}`);
    check(await trying.isHidden('#home-continue-run'), `?unlocks=${value}: your own run is not there`);
    await newRunFromTitle(trying);
    check((await run(trying)).pool.length === size && (await run(trying)).grudgeOpen === (value === 'all') && await trying.isHidden('#run-earned'), `...a run with ${size} charms, ${value === 'all' ? 'with' : 'without'} Grudge`);
    await trying.click('#run-go');
    await endRound(trying, ['ordago', 'handsOff'], 60);
    await trying.click('#res-run'); await trying.click('#run-go');
    check((await run(trying)).pool.length === (value === 'all' ? 21 : 12), '...what you do in it counts there');
    await trying.evaluate(() => { saveGame(); saveSettings(); resetRunRecord(); resetRunAchievements(); newGame(1); act('draw', 'deck'); askUndo(); saveGame(); });
    await trying.reload();
    check(await trying.isVisible('#home-continue-run') && await trying.evaluate(() => isChallengeDone('ordago')), '...also after a reload');
    check(await everything(real.page) === mine, `?unlocks=${value} has changed nothing of yours`);
    await trying.close();
  }
  const odd = await tab(real.context, `${GAME_URL}?unlocks=everything`);
  check(await odd.evaluate(() => TRYING === undefined && Object.keys(challengesDone.done).join() === 'pot'), 'any other value is an ordinary visit');
  await odd.close();
  // The public page and the store app do not know it (`route` answers the requests for a made-up address from the disk)
  const path = require('path');
  const publicPage = async (host, native) => {
    const c = await browser.newContext({ serviceWorkers: 'block' });      // (it would ask for the folder itself, which is no file)
    if (native) await c.addInitScript(() => { window.Capacitor = { PluginHeaders: [], getPlatform: () => 'ios' }; });
    await c.route(`https://${host}/**`, route => route.fulfill({ path: path.join(__dirname, '..', '..', new URL(route.request().url()).pathname) }));
    const p = await c.newPage();
    await p.goto(`https://${host}/index.html?test&unlocks=all`);
    const locked = await p.evaluate(() => TRYING === undefined && challengesLeft().length === 12 && localStorage.getItem('chinchon-challenges') !== null);
    await c.close();
    return locked;
  };
  check(await publicPage('example.com', false), 'on a public page ?unlocks=all unlocks nothing, even with ?test');
  check(await publicPage('localhost', true), '...nor in the store app, which calls itself localhost');
  await real.context.close();

  await browser.close();
  finish();
})();
