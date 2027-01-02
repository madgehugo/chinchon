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
  // Everything stored that a code moves, as texts
  const stored = page => page.evaluate(() => Object.fromEntries(Object.keys(MOVED).map(key => [key, localStorage.getItem(key)])));
  const paste = async (page, code) => { await page.fill('#move-text', code); await page.click('#move-take'); };
  const arrived = page => page.waitForSelector('#feedback-toast .toast');

  // ---- Nothing that is stored is forgotten ----
  const ROOT = path.join(__dirname, '..', '..');
  const keys = fs.readdirSync(ROOT).filter(file => file.endsWith('.js')).flatMap(file =>
    [...fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/_KEY\s*=\s*"(chinchon-[a-z-]+)"/g)].map(m => m[1]));
  // (what stays behind: your seat in a room, and small things that are asked once or chosen with one tap)
  const STAYS = ['chinchon-room', 'chinchon-name', 'chinchon-lang', 'chinchon-tutorial', 'chinchon-undo-asked', 'chinchon-moved-in',
                 'chinchon-copy-checked', 'chinchon-progress'];           // (the last two: the copy that the store apps make, native_copy.js)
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
    achievements.room = 'WXYZ'; saveAchievements();        // (the room of the last game with friends)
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
  check(!/mySeatToken|WXYZ/.test(Buffer.from(code.split(':')[3], 'base64').toString()), 'your seat in an online room is not in it');
  check(JSON.stringify(await stored(from)) === JSON.stringify(before), 'copying changes nothing');

  // ---- To a new place, with line breaks and words around it ----
  const to = await open();
  await openSheet(to);
  check(await to.isDisabled('#move-take'), 'nothing to bring in yet');
  const around = {
    'a signature after it': `${code}\n\nSent from my iPhone`,
    'as quoted in a mail': `On Friday Ana wrote:\n> ${code.replace(/.{76}/g, '$&\r\n> ')}\n> Ana`,
    'pasted twice': code + code,
    'after half of another one': code.slice(0, 500) + '\n' + code,
    'with a capital': code.replace('chinchon1', 'Chinchon1'),
    'with an invisible character in it': code.slice(0, 300) + '\u200b' + code.slice(300),
  };
  const unread = await to.evaluate(texts => Object.keys(texts).filter(what => !readCode(texts[what]).progress), around);
  check(unread.length === 0, `a code is found with other text around it${unread.length ? ': not ' + unread.join(', ') : ''}`);
  await paste(to, `Here it is:\n${code.replace(/.{76}/g, '$&\r\n')}\n`);
  await arrived(to);
  check((await to.textContent('#feedback-toast')) === 'Your progress is here now.', 'it says so when it is done');
  const after = await stored(to);
  // (the pop-ups that had not been shown in the old place, `untold`, have just been shown in the new one)
  // (and the reset count is one higher, in the challenges and in the run: asLatest. The room's code stays behind.)
  const same = text => JSON.stringify({ ...JSON.parse(text), untold: null, room: null }).replace(/"resets":\d+/, '');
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
  check((await to.textContent('#move-yours')).includes('Unfinished: ') && !(await to.textContent('#move-theirs')).includes('Unfinished'), '...also which unfinished games you would lose');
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
    'fewer than no rounds': await forged(p => { p['chinchon-stats'].levels.medium.rounds = -1; }),
    'a level that does not exist': await forged(p => { p['chinchon-run-record'].level = p['chinchon-run-record'].unlocked = 99; }),
    'a date that is none': await forged(p => { p['chinchon-challenges'].done.pot = 'yesterday'; }),
    'a rival of the wrong shape': await forged(p => { p['chinchon-run-record'].rivals.primo = null; }),
    'another version': await forged(p => { p['chinchon-challenges'].version = 2; }),
    'a card twice': await forged(p => { p['chinchon-game'].hands[0][0] = p['chinchon-game'].hands[0][1]; }),
    'an object for the round': await forged(p => { p['chinchon-game'].round = { toString: 1 }; }),
    'an object for the time of saving': await forged(p => { p['chinchon-run'].savedAt = { toString: 1 }; }),
    'a player who is not there': await forged(p => { p['chinchon-game'].currentPlayer = 3; }),
    'a message that is none': await forged(p => { p['chinchon-run'].status = [null]; }),
    'a level of the CPUs that does not exist': await forged(p => { p['chinchon-game'].cpuMode = 'toString'; }),
    'a message with the name of something else': await forged(p => { p['chinchon-run'].status = [{ key: 'toString', vars: {} }]; }),
    'somebody asked to re-enter in a run': await forged(p => { p['chinchon-run'].reentryPending = [0]; }),
    'a round that you are not in': await forged(p => { p['chinchon-game'].inGame[0] = false; }),
    'far too long': await forged(p => { p['chinchon-stats'].junk = 'x'.repeat(1e6); }),
    'nothing in it': await from.evaluate(() => makeCode({})),
    'a list': await from.evaluate(() => makeCode([])),
  };
  const taken = [];
  for (const [what, text] of Object.entries(bad)) {
    await paste(target, text);
    if (!(await target.isVisible('#move-sheet'))) { taken.push(what); break; }               // (it was taken, and the page has loaded again)
    if (!(await target.isVisible('#move-error')) || JSON.stringify(await stored(target)) !== JSON.stringify(clean)) taken.push(what);
  }
  check(taken.length === 0, `${Object.keys(bad).length} codes that cannot be used are refused, and nothing is stored${taken.length ? ': not ' + taken.join(', ') : ''}`);
  await target.fill('#move-text', 'x');
  check(!(await target.isVisible('#move-error')), 'the message goes when you type');

  await paste(target, await forged(p => { p.saveVersion = SAVE_VERSION + 1; }));
  check((await target.textContent('#move-error')).includes('newer version'), 'a code from a newer version of the game: it says so');

  // What is missing, because the code comes from an older version, gets its starting value
  check(await from.evaluate(() => {
    const old = JSON.parse(JSON.stringify(progressHere()));
    delete old[ACH_STORAGE_KEY].counts.undos; delete old[STATS_STORAGE_KEY].levels.medium.perfect; delete old[RUN_RECORD_KEY].speedKnown;
    const { progress } = readCode(makeCode(old));
    return progress?.[ACH_STORAGE_KEY].counts.undos === 0 && progress[STATS_STORAGE_KEY].levels.medium.perfect === 0 && progress[RUN_RECORD_KEY].speedKnown === false;
  }), 'a code without the newest counters is taken');

  // ---- With the game open in a second tab ----
  // `here`: what was done in the place that the code comes to, `other`: what the second tab has on the table meanwhile
  const secondTab = async (here, other) => {
    const first = await open();
    await first.evaluate(here => { answerTutorialOffer(); (0, eval)(here); }, here);
    const second = await first.context().newPage();
    second.on('pageerror', e => errors.push(e.message));
    await second.goto(GAME_URL);
    await second.evaluate(other => { (0, eval)(other); saveGame(); }, other);
    await openSheet(first);
    await paste(first, code);
    if (await first.isVisible('#move-yes')) await first.click('#move-yes');
    await arrived(first);
    await arrived(second);                                 // (the second tab loads again by itself, and says why)
    const atTitle = await second.evaluate(() => home.open);
    await second.close({ runBeforeUnload: true });
    await first.waitForTimeout(300);
    const now = await first.evaluate(() => ({ done: Object.keys(readChallengesDone().done).sort().join(), run: kept(RUN_STORAGE_KEY).run, tables: readStore(RUN_RECORD_KEY, emptyRunRecord()).tables, hand: kept(GAME_STORAGE_KEY).hands[0].map(cardKey).join() }));
    await first.context().close();
    return { ...now, atTitle };
  };
  const wanted = await from.evaluate(() => ({ done: Object.keys(challengesDone.done).sort().join(), feats: kept(RUN_STORAGE_KEY).run.feats.done.join(), hand: kept(GAME_STORAGE_KEY).hands[0].map(cardKey).join() }));
  const arrivedWhole = got => got.atTitle && got.done === wanted.done && got.run.table === 3 && got.tables === 2 && got.run.feats.done.join() === wanted.feats && got.hand === wanted.hand;
  check(arrivedWhole(await secondTab('resetChallenges()', '')), 'a second tab that knows of a reset does not take the challenges away again');
  check(arrivedWhole(await secondTab('challengesDone.done.siesta = new Date().toISOString(); saveStore(CHALLENGES_KEY, challengesDone)', '')), '...nor add one of its own');
  check(arrivedWhole(await secondTab('', 'startClassic()')), 'a second tab at a Classic game does not save it over the one that came');
  check(arrivedWhole(await secondTab('', 'startRun(0); runGo(); clearTimeout(state.timer); state.totals = [-60, 200]; endRoundStalemate(); finishCounting(); render()')), '...nor one in a run, and the table it has won is not added to the record');

  // ---- Counted, but nothing unlocked: it asks ----
  const counted = await open();
  await counted.evaluate(() => { answerTutorialOffer(); achievements.counts.rounds = 80; saveAchievements(); });
  await openSheet(counted);
  await paste(counted, code);
  check(await counted.isVisible('#move-ask'), 'it also asks when only the counters of the achievements would be lost');
  await counted.context().close();

  // ---- Trying things out (?unlocks=) ----
  const trying = await open();
  await trying.click('#tutorial-no');
  const real = await stored(trying);
  await trying.goto(GAME_URL + '?unlocks=none');
  await openSheet(trying);
  await paste(trying, code);
  await arrived(trying);
  check(await trying.evaluate(() => isChallengeDone('pot')) && JSON.stringify(await stored(trying)) === JSON.stringify(real), 'with ?unlocks= a code does not touch the real records');
  await trying.context().close();

  // ---- A seat in an online room that you had left for the title screen ----
  const resting = await open();
  await resting.evaluate(() => {
    answerTutorialOffer();
    window.serverUrl = () => 'ws://localhost:1';           // (nobody there: it must not even try)
    online.code = 'WXYZ'; online.token = 'mySeatToken'; rememberRoom(); online.resting = true; render();
  });
  await resting.addInitScript(() => { window.WebSocket = class { constructor() { window.dialled = true; } close() {} send() {} }; });
  await openSheet(resting);
  await paste(resting, code);
  await arrived(resting);
  check(await resting.evaluate(() => online.resting && online.code === 'WXYZ' && !window.dialled) && await resting.isVisible('#home-room'), 'you stay out of the online game that you had left, and keep the seat');
  // Another tab, which is not in that room, must not go and take the seat when it loads again
  const other = await resting.context().newPage();
  await other.addInitScript(() => { window.WebSocket = class { constructor() { window.dialled = true; } close() {} send() {} }; });
  await other.goto(GAME_URL + '?room=K7QF');
  await other.evaluate(() => { exitRoom(true); setOnlineOpen(true); document.getElementById('online-name').value = 'Ana'; render(); });
  await openSheet(resting);
  await paste(resting, code);
  await resting.click('#move-yes');
  await arrived(other);
  check(await other.evaluate(() => online.code === null), 'another tab that was not in that game stays out of it too');
  check(await other.evaluate(() => !serverUrl() || state.showOnline && document.getElementById('online-name').value === 'Ana' && document.getElementById('online-code').value === 'K7QF'), '...and a form to join a room that was open is open again');
  await resting.context().close();

  // A store that is full: all or nothing. (First with something in it: that has to come back.)
  await target.evaluate(() => { startClassic(); leaveTable(); });
  await openSheet(target);
  Object.assign(clean, await stored(target));
  await target.evaluate(() => {
    const real = Storage.prototype.setItem; let n = 0;
    window.restoreStore = () => { Storage.prototype.setItem = real; };
    Storage.prototype.setItem = function (key, text) { if (++n === 4) throw new Error('full'); real.call(this, key, text); };
  });
  await paste(target, code);
  await target.click('#move-yes');
  await target.evaluate(() => restoreStore());
  check((await target.textContent('#move-error')).includes('Nothing has changed') && JSON.stringify(await stored(target)) === JSON.stringify(clean), 'if the browser stores only a part, everything goes back to what it was');

  // The same with a store that is really full: what was there is bigger than what comes in some places, and smaller in others
  const full = await open();
  const lost2 = await full.evaluate(code => {
    answerTutorialOffer();
    achievements.seen.local.rounds = Array(10).fill('c5'.repeat(150)); achievements.counts.rounds = 1600; saveAchievements();
    startClassic(); leaveTable();
    const all = () => JSON.stringify(Object.keys(MOVED).map(key => localStorage.getItem(key)));
    const fill = free => {                                 // leave room for `free` more characters
      localStorage.removeItem('filler');
      let size = 0;
      for (let step = 4e6; step >= 1; step = Math.floor(step / 2)) { try { localStorage.setItem('filler', 'x'.repeat(size + step)); size += step; } catch (err) { /* too much */ } }
      localStorage.setItem('filler', 'x'.repeat(size - free));
    };
    const { progress } = readCode(code), before = all(), wrong = [];
    let refused = 0;
    for (const free of [0, 100, 300, 1000, 2000, 3000]) {
      fill(free);
      if (storeProgress(progress)) break;                  // (it fits from here on)
      refused++;
      if (all() !== before || progressReplaced()) wrong.push(free);
    }
    return { refused, wrong };
  }, code);
  check(lost2.refused >= 3 && lost2.wrong.length === 0, `...also when it is really full (${lost2.refused} sizes)${lost2.wrong.length ? ': not with ' + lost2.wrong : ''}`);
  await full.context().close();

  // ---- The clipboard, where there is one ----
  await target.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } }, configurable: true }); });
  await target.click('#move-copy');
  await target.waitForSelector('#move-copied:not([hidden])');
  check(await target.evaluate(() => Boolean(readCode(window.copied).progress)) && !(await target.isVisible('#move-code')) && (await target.textContent('#move-copied')).startsWith('Copied.'), 'the code is on the clipboard, and a first visit has one too');
  await target.focus('#move-copy');
  await target.keyboard.press('h');
  check(!(await target.isVisible('#help')), 'H does not open the help on top of it');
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

  // ---- A round that ended with a Chinchón, which has no points (null) ----
  const lucky = await open();
  await lucky.click('#tutorial-no');
  const carried = await lucky.evaluate(() => {
    const cards = (suit, ...values) => values.map(value => ({ suit, value }));
    const seven = () => cards('oros', 1, 2, 3, 4, 5, 6, 7), other = () => [...cards('copas', 1, 3, 5, 7), ...cards('bastos', 2, 4, 6)];
    const accepted = key => { saveGame(); const { progress, failed } = readCode(makeCode(progressHere())); return progress ? key in progress : failed; };
    const close = who => {
      clearTimeout(state.timer);
      state.hands = state.hands.map((hand, p) => p === who ? [...seven(), ...cards('copas', 12)] : p === 1 - who ? other() : hand);
      // (every card once, or the game would not take the save)
      const dealt = new Set(state.hands.flat().map(cardKey));
      const rest = SUITS.flatMap(suit => VALUES.map(value => ({ suit, value }))).filter(card => !dealt.has(cardKey(card)));
      Object.assign(state, { currentPlayer: who, phase: 'discard', turns: 8, drawPile: rest.slice(1), discardPile: rest.slice(0, 1), lastDrawn: null,
                             known: state.known.map(() => []), guarded: state.guarded.map(() => []) });
      closeRound(who, 7);
      clearTimeout(state.timer); finishCounting();
    };
    const result = {};
    startRun(0); runGo(); close(0);
    result['you, at the table'] = [state.roundResult.chinchon, state.roundResult.points[0], accepted(RUN_STORAGE_KEY)];
    const sound = JSON.parse(JSON.stringify(snapshotGame()));
    const damaged = change => { const save = JSON.parse(JSON.stringify(sound)); change(save); return isSoundSave(save); };
    result.sound = isSoundSave(sound);
    result.damaged = [save => { save.roundResult.points[1] = null; }, save => { save.roundResult.points[0] = 'x'; }, save => { save.roundDetail[1].points = null; },
                      save => { save.roundDetail[0].points = '<b>'; }, save => { save.roundResult.chinchon = false; }].map(damaged);
    if (state.gameOver) { leaveResults(); result['you, choosing a charm'] = [true, null, accepted(RUN_STORAGE_KEY)]; }
    return result;
  });
  for (const [what, [chinchon, points, ok]] of Object.entries(carried).filter(([what]) => what.startsWith('you'))) {
    check(chinchon && points === null && ok === true, `a run with a Chinchón (${what}) can be moved: ${ok}`);
  }
  check(carried.sound && carried.damaged.every(ok => !ok), 'points may be missing there, and nowhere else');

  await browser.close();
  finish();
})();
