// Browser test: "Move your progress" (ui_move.js; needs Playwright, see README). Progress made in one browser is carried as a
// code to another one, which has a store of its own, as a new icon on an iPhone has. Then codes that are damaged or made to do harm.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { GAME_URL, OUT, makeChecker } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const open = async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', hasTouch: true, reducedMotion: 'reduce', ...options });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(GAME_URL);
    return page;
  };
  const openSheet = async page => { await page.click('#home-settings'); await page.click('#move-open'); };
  // Everything stored, but for the time of day at which a game was saved
  const stored = page => page.evaluate(() => Object.fromEntries(Object.keys(MOVED).map(key => [key, localStorage.getItem(key)])));
  const paste = async (page, code) => { await page.fill('#move-text', code); await page.click('#move-take'); };
  const arrived = page => page.waitForSelector('#feedback-toast .toast');

  // ---- Nothing that is stored is forgotten ----
  const ROOT = path.join(__dirname, '..', '..');
  const keys = fs.readdirSync(ROOT).filter(file => file.endsWith('.js')).flatMap(file =>
    [...fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/_KEY\s*=\s*"(chinchon-[a-z-]+)"/g)].map(m => m[1]));
  // (what stays behind: your seat in a room, and small things that are asked once or chosen with one tap)
  const STAYS = ['chinchon-room', 'chinchon-name', 'chinchon-lang', 'chinchon-tutorial', 'chinchon-undo-asked'];
  const from = await open();
  const moved = await from.evaluate(() => Object.keys(MOVED));
  const lost = keys.filter(key => !moved.includes(key) && !STAYS.includes(key));
  check(keys.length >= 13 && lost.length === 0, `every store is moved, or known to stay${lost.length ? ': not ' + lost : ''}`);

  // ---- Progress of every kind: games and runs played by the game's own functions, and one of each left unfinished ----
  await from.click('#tutorial-no');
  await from.evaluate(() => {
    localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify({ code: 'WXYZ', token: 'mySeatToken' }));
    const finish = totals => { clearTimeout(state.timer); state.totals = totals; endRoundStalemate(); finishCounting(); render(); };
    startClassic();
    finish([20, 200]);                                     // a Classic game won
    newGame(); act('draw', 'deck'); leaveTable();          // ...and one under way
    startRun(0);
    for (let table = 1; table <= 2; table++) {             // two tables of a run won, and the third begun
      runGo();
      state.run.feats.done.push(table === 1 ? 'pot' : 'grudge');
      finish([-60, 200]);
      leaveResults();
      runView.picked = state.run.offer[0];
      runGo();
    }
    runGo();
    act('draw', 'deck');
    setFastRuns(true); saveSettings();
    leaveTable();
    unlockPops.length = 0; render();
  });
  const before = await stored(from);
  check(Object.values(before).every(text => text !== null), 'there is something in every store');
  await openSheet(from);
  check(await from.isVisible('#move-sheet') && !(await from.isVisible('#settings-sheet')), 'the sheet opens in place of Settings');
  check(!(await from.isVisible('#move-icon-note')), 'nothing about a blurred top where there is no old icon');
  await from.click('#move-copy');                          // (a page from disk has no clipboard: the code is shown instead)
  await from.waitForSelector('#move-copied:not([hidden])');
  const code = await from.evaluate(() => makeCode(progressHere()));
  console.log(`     (the code has ${code.length} characters)`);
  check(code === (await from.evaluate(() => document.getElementById('move-code').value)), 'Copy gives the code');
  check(!/mySeatToken|WXYZ/.test(Buffer.from(code.split(':')[2], 'base64').toString()), 'your seat in an online room is not in it');
  check(JSON.stringify(await stored(from)) === JSON.stringify(before), 'copying changes nothing');

  // ---- To a new place, with line breaks and words around it ----
  const to = await open();
  await openSheet(to);
  check(await to.isDisabled('#move-take'), 'nothing to bring in yet');
  await paste(to, `Here it is:\n${code.replace(/.{76}/g, '$&\r\n')}\n`);
  await arrived(to);
  check((await to.textContent('#feedback-toast')) === 'Your progress is here now.', 'it says so when it is done');
  const after = await stored(to);
  // (the pop-ups that had not been shown in the old place, `untold`, have just been shown in the new one)
  const same = text => JSON.stringify({ ...JSON.parse(text), untold: null });
  const differs = Object.keys(before).filter(key => same(before[key]) !== same(after[key]));
  check(differs.length === 0, `every store is the same as in the old place${differs.length ? ': not ' + differs : ''}`);
  check(await to.isVisible('#home-continue') && await to.isVisible('#home-continue-run') && !(await to.isVisible('#tutorial-offer')), 'both unfinished games are there, and no offer of the tutorial');
  check(await to.evaluate(() => fastRuns && isChallengeDone('pot') && isChallengeDone('grudge') && runRecord.tables === 2), '...and what was unlocked, the record and the settings');
  await to.click('#home-continue-run');
  check(await to.evaluate(() => state.run.table === 3 && state.hands[0].length === 8 && state.run.charms.length === 2), 'the run goes on where it was');
  await to.evaluate(() => { clearTimeout(state.timer); leaveTable(); });
  await to.reload();
  check((await to.textContent('#feedback-toast')) === '', 'after another reload it does not say so again');

  // ---- Where there is progress already, it asks ----
  const small = await from.evaluate(() => { const p = progressHere(); delete p[GAME_STORAGE_KEY]; delete p[RUN_STORAGE_KEY]; p[STATS_STORAGE_KEY] = emptyStats(); return makeCode(p); });
  await openSheet(to);
  const held = await stored(to);
  await paste(to, small);
  check(await to.isVisible('#move-ask') && (await to.textContent('#move-theirs')).startsWith('Classic games: 0 ') && (await to.textContent('#move-yours')).startsWith('Classic games: 1 '), 'with progress here it asks first, and shows both');
  await to.screenshot({ path: path.join(OUT, 'move-ask-390.png') });
  await to.click('#move-no');
  check(!(await to.isVisible('#move-ask')) && JSON.stringify(await stored(to)) === JSON.stringify(held), 'Keep what is here: nothing has changed');
  await to.click('#move-take');
  await to.click('#move-yes');
  await arrived(to);
  check(!(await to.isVisible('#home-continue')) && !(await to.isVisible('#home-continue-run')) && await to.evaluate(() => Object.keys(stats.levels).length === 0), 'Replace it: also what the code does not have is gone');

  // ---- Codes that cannot be used ----
  const target = await open();
  await target.click('#tutorial-no');
  await openSheet(target);
  const clean = await stored(target);
  // `edit`: a function that changes the progress of a good code, which then gets a checksum that is right
  const forged = edit => from.evaluate(edit => { const p = JSON.parse(JSON.stringify(progressHere())); (0, eval)(`(${edit})`)(p); return makeCode(p); }, String(edit));
  const bad = {
    'not a code': 'hello',
    'half of it': code.slice(0, code.length / 2),
    'without its first line': code.slice(60),
    'a letter changed': code.slice(0, 200) + (code[200] === 'A' ? 'B' : 'A') + code.slice(201),
    'a piece of HTML in a record': await forged(p => { p['chinchon-stats'].levels.medium.games = '<img src=x onerror=alert(1)>'; }),
    'HTML in a saved game': await forged(p => { p['chinchon-game'].names = ['<img src=x>', null]; }),
    'HTML as the name of a field': await forged(p => { p['chinchon-run-record'].rivals['<b>'] = { won: 1, lost: 0, last: 'won' }; }),
    'a text for a number': await forged(p => { p['chinchon-stats'].levels.medium.games = 'many'; }),
    'no number at all': await forged(p => { delete p['chinchon-stats'].levels.medium.rounds; }),
    'a level that does not exist': await forged(p => { p['chinchon-run-record'].level = p['chinchon-run-record'].unlocked = 99; }),
    'a date that is none': await forged(p => { p['chinchon-challenges'].done.pot = 'yesterday'; }),
    'a rival of the wrong shape': await forged(p => { p['chinchon-run-record'].rivals.primo = null; }),
    'another version': await forged(p => { p['chinchon-challenges'].version = 2; }),
    'a card twice': await forged(p => { p['chinchon-game'].hands[0][0] = p['chinchon-game'].hands[0][1]; }),
    'nothing in it': await from.evaluate(() => makeCode({})),
    'a list': await from.evaluate(() => makeCode([])),
  };
  const taken = [];
  for (const [what, text] of Object.entries(bad)) {
    await paste(target, text);
    if (!(await target.isVisible('#move-error')) || JSON.stringify(await stored(target)) !== JSON.stringify(clean)) taken.push(what);
  }
  check(taken.length === 0, `${Object.keys(bad).length} codes that cannot be used are refused, and nothing is stored${taken.length ? ': not ' + taken.join(', ') : ''}`);
  await target.fill('#move-text', 'x');
  check(!(await target.isVisible('#move-error')), 'the message goes when you type');

  // A store that is full: all or nothing
  await target.evaluate(() => {
    const real = Storage.prototype.setItem; let n = 0;
    window.restoreStore = () => { Storage.prototype.setItem = real; };
    Storage.prototype.setItem = function (key, text) { if (++n === 4) throw new Error('full'); real.call(this, key, text); };
  });
  await paste(target, code);
  await target.evaluate(() => restoreStore());
  check((await target.textContent('#move-error')).includes('Nothing has changed') && JSON.stringify(await stored(target)) === JSON.stringify(clean), 'if the browser stores only a part, everything goes back to what it was');

  // ---- The clipboard, where there is one ----
  await target.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } }, configurable: true }); });
  await target.click('#move-copy');
  await target.waitForSelector('#move-copied:not([hidden])');
  check(await target.evaluate(() => readCode(window.copied) !== null) && !(await target.isVisible('#move-code')) && (await target.textContent('#move-copied')).startsWith('Copied.'), 'the code is on the clipboard, and a first visit has one too');
  await target.keyboard.press('Escape');
  check(!(await target.isVisible('#move-sheet')) && await target.isVisible('#home-title'), 'Escape closes the sheet only');

  // ---- Not at a table ----
  await target.evaluate(() => startClassic());
  await target.click('#settings-btn');
  check(!(await target.isVisible('#move-open')), 'at the table Settings does not offer it');

  // ---- With everything on show it fits, in both languages ----
  const misfits = [];
  for (const [width, height] of [[320, 568], [390, 844], [667, 330], [1280, 800]]) for (const lang of ['en', 'es']) {
    const page = await open({ viewport: { width, height } });
    await page.evaluate(lang => {
      setLanguage(lang); answerTutorialOffer();
      const strip = document.getElementById('status-strip'); strip.style.cssText = 'display: block !important; height: 62px';      // (as on an old icon)
      setMoveOpen(true); move.copied = 'byHand'; document.getElementById('move-code').value = makeCode(progressHere());
      move.waiting = progressHere(); render();
      strip.style.cssText = '';
    }, lang);
    const fits = await page.evaluate(() => {
      const panel = document.querySelector('#move-sheet .panel'), box = panel.getBoundingClientRect();
      const wide = [...panel.querySelectorAll('button, p, textarea, h3')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.left < box.left || r.right > box.right || el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1); });
      return wide.length === 0 && panel.scrollWidth <= panel.clientWidth && box.top >= 0 && box.bottom <= innerHeight && !document.getElementById('move-icon-note').hidden;
    });
    if (!fits) misfits.push(`${width}x${height} ${lang}`);
    await page.screenshot({ path: path.join(OUT, `move-${width}-${lang}.png`) });
    await page.context().close();
  }
  check(misfits.length === 0, `the sheet fits at every size${misfits.length ? ': not ' + misfits.join(', ') : ''}`);

  await browser.close();
  finish();
})();
