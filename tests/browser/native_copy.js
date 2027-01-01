// Browser test: the safe copy of your progress in the store apps (native_copy.js), and vibration
// (needs Playwright; see README). The phone's own store is a variable of this test, so that it
// survives a reload and an emptied localStorage, as the real one does.
const { chromium } = require('playwright');
const { OUT, makeChecker, newGameFromTitle, GAME_URL } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const phone = { store: {}, broken: false, slow: 0, buzzes: [] };
  async function open() {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.exposeFunction('phoneCall', async (plugin, method, options) => {
      if (plugin === 'Haptics') { phone.buzzes.push(`${method} ${Object.values(options)[0]}`); return {}; }
      if (phone.slow) await new Promise(done => setTimeout(done, phone.slow));
      if (phone.broken) throw new Error('the store of the phone does not answer');
      if (method === 'set') phone.store[options.key] = options.value;
      return phone.answer ?? { value: phone.store[options.key] ?? null };
    });
    await page.addInitScript(() => {
      window.Capacitor = {
        getPlatform: () => 'ios',
        PluginHeaders: ['App', 'Preferences', 'Haptics'].map(name => ({ name, methods: [] })),
        nativePromise: (plugin, method, options) => window.phoneCall(plugin, method, options),
        addListener: (plugin, event, callback) => { if (event === 'pause') window.pauseApp = callback; },
        nativeCallback: () => {},
      };
    });
    await page.goto(GAME_URL);
    return page;
  }
  const ready = page => page.waitForFunction(() => typeof mayCopy !== 'undefined' && mayCopy);
  const copied = page => page.waitForFunction(() => copyTimer === null && lastCopy !== null);
  // What the phone's copy holds
  const inCopy = page => page.evaluate(code => decode(code), phone.store['chinchon-progress'] || '');
  // The phone empties the web view's store, and the app starts again
  async function emptied(page) {
    // (at the title screen: a table saves its game once more when the page goes)
    await page.evaluate(() => { if (!home.open) { saveGame(); openHome(); } localStorage.clear(); });
    await page.reload();
  }
  const achieve = page => page.evaluate(() => {
    achievements.unlocked.chinchon = new Date().toISOString();
    achievements.counts.undos = 7;
    saveStore(ACH_STORAGE_KEY, achievements);
  });
  const hasIt = page => page.evaluate(() => achievements.counts.undos === 7 && 'chinchon' in achievements.unlocked);

  // ---- Copying ----
  const page = await open();
  await ready(page);
  await achieve(page);
  await page.waitForTimeout(2300);
  check((await inCopy(page))['chinchon-achievements'].counts.undos === 7, 'what is stored is copied a moment later');
  await newGameFromTitle(page);
  await page.evaluate(() => pauseApp());
  await copied(page);
  check(Boolean((await inCopy(page))['chinchon-game']), 'going to the background copies the game at once');
  await page.reload();
  await ready(page);
  check(await hasIt(page) && await page.evaluate(() => kept(MOVED_IN_KEY) === null), 'a normal start takes nothing out of the copy');

  // ---- The web view's store was emptied ----
  await emptied(page);
  await ready(page);
  check(await hasIt(page), 'after the store was emptied, the progress comes back by itself');
  check(await page.isVisible('#home-continue'), '...with the unfinished game');
  check(await page.evaluate(() => !tutorialOffered), '...and without the offer of a tutorial');
  await page.reload();
  await ready(page);
  check(await hasIt(page), '...and it stays');

  // ---- A reset must never be undone ----
  await page.evaluate(() => { for (const mode of Object.values(RESETS)) for (const what of Object.values(mode)) what.clear(); forget(GAME_STORAGE_KEY); });
  await page.reload();                                           // (at once, before the copy of it was made)
  await ready(page);
  check(!(await hasIt(page)), 'a reset stays, although the copy was older');
  await copied(page);
  await emptied(page);
  await ready(page);
  check(!(await hasIt(page)), '...also when the store is emptied afterwards');

  // ---- The copy cannot be read now ----
  await achieve(page);
  await page.evaluate(() => copyNow());
  await copied(page);
  const good = phone.store['chinchon-progress'];
  phone.broken = true;
  await emptied(page);
  await page.waitForTimeout(300);
  await page.evaluate(() => { keep(SETTINGS_STORAGE_KEY, '{}'); pauseApp(); });
  await page.waitForTimeout(300);
  check(phone.store['chinchon-progress'] === good && !(await page.evaluate(() => mayCopy)), 'a copy that could not be read is not written over');
  phone.broken = false;
  await page.reload();
  await ready(page);
  check(await hasIt(page), '...and is taken out the next time');

  // ---- ...and you go on playing, so that there is progress on both sides ----
  const play = async () => {
    if (await page.isVisible('#tutorial-no')) await page.click('#tutorial-no');
    await newGameFromTitle(page);
    await page.evaluate(() => pauseApp());
    await page.waitForTimeout(200);
  };
  const handNow = () => page.evaluate(() => JSON.stringify(state.hands[0]));
  const asked = () => page.waitForSelector('#move-ask:visible');
  await page.evaluate(() => copyNow());
  await copied(page);
  const before = phone.store['chinchon-progress'];
  for (const answer of ['move-yes', 'move-no']) {
    phone.store['chinchon-progress'] = before;
    phone.broken = true;
    await emptied(page);
    await play();
    const dealt = await handNow();
    phone.broken = false;
    await page.reload();
    await asked();
    check(phone.store['chinchon-progress'] === before, `with progress on both sides you are asked, and the copy is still there (${answer})`);
    check(!(await page.isVisible('#move-copy')) && await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), '...and the sheet shows only the question');
    await page.screenshot({ path: `${OUT}/copy-question-390.png` });
    await page.click('#move-close');
    await page.reload();
    await asked();
    await page.click(`#${answer}`);
    await ready(page);
    check(await hasIt(page) === (answer === 'move-yes'), '...and it is as you chose');
    if (answer === 'move-no') {
      await page.click('#home-continue');
      check(await handNow() === dealt, '...with the game you had begun');
    }
    await page.reload();
    await ready(page);
    check(!(await page.isVisible('#move-sheet')), '...and not asked again');
  }

  const resetAll = async () => {
    await page.evaluate(() => { openHome(); state.showScores = true; setResetOpen(true); render(); });
    await page.evaluate(() => { for (const tick of resetTicks) tick.checked = canReset(tick); renderReset(); document.getElementById('reset-yes').click(); });
  };
  // ---- A reset while the copy could not be read ----
  phone.store['chinchon-progress'] = before;
  phone.broken = true;
  await emptied(page);
  await achieve(page);
  await resetAll();
  phone.broken = false;
  await page.reload();
  await asked();
  check(!(await hasIt(page)), 'after a reset the old copy does not come back by itself either: you are asked');
  await page.click('#move-no');
  await ready(page);

  // ---- You begin to play before the phone answers ----
  phone.store['chinchon-progress'] = before;
  phone.slow = 1500;
  await emptied(page);
  await play();
  const dealt = await handNow();
  await page.waitForTimeout(1800);
  check(await page.evaluate(cards => !home.open && JSON.stringify(state.hands[0]) === cards, dealt) && phone.store['chinchon-progress'] === before,
        'a game you have begun meanwhile is not taken away, and the copy waits for the next start');
  phone.slow = 0;

  // ---- A reset while the phone is still reading ----
  phone.slow = 1500;
  await emptied(page);
  await achieve(page);
  await resetAll();
  await page.evaluate(() => setScoresOpen(false));
  await asked();
  check(!(await hasIt(page)) && phone.store['chinchon-progress'] === before, 'a reset while the copy is being read is not undone by it: you are asked');

  // ---- Another panel is open when the question comes ----
  await page.reload();
  await page.evaluate(() => setHelpOpen(true));
  await page.waitForTimeout(1800);
  check(!(await page.isVisible('#move-sheet')) && phone.store['chinchon-progress'] === before, 'the question does not open behind Help');
  phone.slow = 0;
  await page.reload();
  await asked();
  check(true, '...and comes at the next start');
  await page.click('#move-no');
  await ready(page);

  // ---- A copy with nothing in it, and a game here ----
  phone.broken = true;
  await emptied(page);
  phone.store['chinchon-progress'] = await page.evaluate(() => makeCode(progressHere()));
  await play();
  const begun = await handNow();
  phone.broken = false;
  await page.reload();
  await ready(page);
  check(!(await page.isVisible('#move-sheet')), 'nobody is asked about a copy with nothing in it');
  await page.click('#home-continue');
  check(await handNow() === begun, '...and the game here stays');
  phone.store['chinchon-progress'] = before;

  // ---- Answers that the plugin should not give ----
  for (const answer of [{}, 'text', { value: '' }, { value: 42 }, { value: {} }]) {
    phone.answer = answer;
    await emptied(page);
    await page.waitForTimeout(200);
    check(phone.store['chinchon-progress'] === before && !(await page.evaluate(() => mayCopy)), `an odd answer (${JSON.stringify(answer)}) leaves the copy alone`);
  }
  phone.answer = undefined;

  // ---- Damaged, newer, and a game that is too old ----
  const withCode = async (code) => { phone.store['chinchon-progress'] = code; await emptied(page); };
  await withCode('chinchon1:abc:5:xxxxx');
  await ready(page);
  check(await page.evaluate(() => !anythingHere(progressHere())), 'a damaged copy is left alone, and the game starts');
  const made = (page, change) => page.evaluate(([code, how]) => makeCode(Object.assign(decode(code), how)), [good, change]);
  const newer = await made(page, { saveVersion: 9999 });
  await withCode(newer);
  await page.waitForTimeout(300);
  check(phone.store['chinchon-progress'] === newer && !(await page.evaluate(() => mayCopy)), 'a copy of a newer version is kept for after an update');
  await withCode(await made(page, { 'chinchon-game': { version: 1 } }));
  await ready(page);
  check(await hasIt(page) && !(await page.isVisible('#home-continue')), 'an unfinished game that is too old does not hold back the rest');

  for (const [what, change] of [['a record of another version', { 'chinchon-stats': { version: 99 } }], ['a text that could do harm', { 'chinchon-settings': { sound: '<b>' } }],
                                ['challenges that are damaged', { 'chinchon-challenges': 7 }]]) {
    await withCode(await made(page, change));
    await ready(page);
    check(await hasIt(page), `${what} is left out, and the rest comes back`);
  }

  // ---- Vibration ----
  await page.evaluate(() => { unlockAudio(); });
  phone.buzzes.length = 0;
  await page.click('#home-settings');
  check(await page.isVisible('#vibration-setting'), 'the apps have a Vibration setting');
  await page.evaluate(() => { playSound('close'); playSound('draw'); playSound('chinchon'); });
  await page.waitForTimeout(100);
  check(phone.buzzes.join() === 'impact MEDIUM,notification SUCCESS', 'closing and a Chinchón buzz, a drawn card does not');
  await page.click('#vibration-setting button >> nth=1');
  phone.buzzes.length = 0;
  await page.evaluate(() => playSound('close'));
  await page.waitForTimeout(100);
  check(phone.buzzes.length === 0, 'switched off, nothing buzzes');
  await page.reload();
  check(await page.evaluate(() => vibrationOn === false), '...also after a reload');

  // ---- A browser has none of this ----
  const plain = await browser.newPage();
  await plain.goto(GAME_URL);
  check(await plain.evaluate(() => document.getElementById('vibration-setting').hidden && !mayCopy && localStorage.getItem(COPY_CHECKED_KEY) === null),
        'in a browser there is no Vibration setting and no copy');

  await browser.close();
  finish();
})().catch(err => { console.error(err); process.exit(1); });
