// Browser test: what makes the game feel at home on a phone (needs Playwright; see README): the felt from edge to edge and
// text that can be read, dragging a card to the discard pile, the moment before the results, and Android's back button.
const { chromium } = require('playwright');
const { OUT, makeChecker, cpu1Closes, openTable, GAME_URL } = require('./helpers');

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

// Your turn to discard, with a hand that may close (1-2-3 of oros, three 5s, a 2 and a 12), and no CPU about to move
const yourDiscard = page => page.evaluate(() => {
  const c = (value, suit) => ({ value, suit });
  clearTimeout(state.timer);
  state.hands[0] = [c(1,'oros'), c(2,'oros'), c(3,'oros'), c(5,'copas'), c(5,'bastos'), c(5,'espadas'), c(2,'bastos'), c(12,'espadas')];
  state.lastDrawn = null; state.currentPlayer = 0; state.phase = 'discard'; state.turns = 8;
  settleTable(); render();
});
const hand = page => page.evaluate(() => state.hands[0].map(c => c.value + c.suit[0]).join(' '));
const middle = async locator => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  const open = async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, ...options });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    return page;
  };

  // --- The table: from edge to edge, bigger cards, and nothing to read under 12px ---
  const page = await open();
  await openTable(page);
  await yourDiscard(page);
  const size = await page.evaluate(() => {
    const table = document.getElementById('table').getBoundingClientRect(), cards = [...document.querySelectorAll('#hand-0 .card')].map(el => el.getBoundingClientRect());
    return { left: table.left, right: screen.width - table.right, card: cards[0].width, strip: cards[1].left - cards[0].left, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  check(size.left === 0 && size.right === 0 && !size.sideways, `the table reaches both edges, without scrolling sideways (${JSON.stringify(size)})`);
  check(size.card >= 58 && size.strip >= 44, 'your cards are bigger, and of each of 8 at least 44px is free for a finger');
  const tooSmall = () => page.evaluate(() => [...document.querySelectorAll('body *')].filter(el => el.offsetParent && !el.closest('.card, .sr-only') &&
    [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12).map(el => el.id || el.className));
  for (const [what, show] of [['table', () => newGame(3)], ['settings', () => setSettingsOpen(true)], ['scores', () => { setSettingsOpen(false); setScoresOpen(true); }]]) {
    await page.evaluate(show);
    const small = await tooSmall();
    check(small.length === 0, `no text under 12px: ${what} ${small.join(', ')}`);
  }
  await page.evaluate(() => { setScoresOpen(false); newGame(1); });
  // (the table is a layer of its own; what stands under it must be painted after it, or its shadow falls on the gold buttons)
  check(await page.evaluate(() => getComputedStyle(document.getElementById('actions')).zIndex === '1' && getComputedStyle(document.getElementById('actions')).position === 'relative'),
        'the play buttons lie over the shadow of the table');

  // A longer label on a button does not move your cards: Close with its points (Hints), and the buttons after a round
  await yourDiscard(page);
  const handTop = () => page.evaluate(() => document.getElementById('hand-0').getBoundingClientRect().top);
  await page.evaluate(() => { state.showHints = true; state.phase = 'draw'; render(); });
  const quiet = await handTop();
  await page.evaluate(() => { state.phase = 'discard'; render(); });
  check(await handTop() === quiet, 'Close with its points on it does not move the table');
  await page.evaluate(() => { state.showHints = false; render(); });

  // --- Dragging ---
  const devtools = await page.context().newCDPSession(page);
  const touch = (type, at) => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  const dragTo = async (from, to) => {
    await touch('touchStart', from);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', { x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8 }); await page.waitForTimeout(16); }
  };
  const card = i => page.locator('#hand-0 .card').nth(i), pile = page.locator('#discard-slot .card');
  const leftEdge = async i => { const b = await card(i).boundingBox(); return { x: b.x + 15, y: b.y + 40 }; };       // (the part no other card covers)

  await yourDiscard(page);
  const before = (await card(3).boundingBox()).x;
  await dragTo(await leftEdge(1), await leftEdge(4));
  await page.waitForTimeout(250);
  check((await card(3).boundingBox()).x < before - 30, 'the cards move aside for the one you hold');
  check(await page.locator('#discard-slot.may-drop:not(.drop-here)').count() === 1, 'the discard pile shows that you may drop it there');
  await page.screenshot({ path: OUT + '/phone_drag.png' });
  await touch('touchEnd');
  check(await hand(page) === '1o 3o 5c 5b 2o 5e 2b 12e' && await page.evaluate(() => state.phase === 'discard'), `dropped in your hand it only moves (${await hand(page)})`);

  await yourDiscard(page);
  await dragTo(await leftEdge(6), await middle(pile));
  check(await page.locator('#discard-slot.drop-here').count() === 1, 'over the pile it lights up');
  await page.screenshot({ path: OUT + '/phone_drop.png' });
  await touch('touchEnd');
  check(await page.evaluate(() => state.hands[0].length === 7 && cardKey(topDiscard()) === cardKey({ value: 2, suit: 'bastos' })), 'dropped on the pile it is discarded');
  check(await page.locator('.card.ghost, .drop-here, .may-drop').count() === 0, '...and nothing of the drag stays behind');
  check(await page.evaluate(() => undoStep(false) !== null), '...and Undo takes it back, as after a tap');

  // Not your turn to discard: the pile takes nothing
  await page.evaluate(() => { clearTimeout(state.timer); state.currentPlayer = 0; state.phase = 'draw'; settleTable(); render(); });
  const held = await page.evaluate(() => [state.hands[0].length, state.discardPile.length].join());
  await dragTo(await leftEdge(2), await middle(pile));
  check(await page.locator('.may-drop').count() === 0, 'before you have drawn, the pile does not offer itself');
  await touch('touchEnd');
  check(await page.evaluate(() => [state.hands[0].length, state.discardPile.length].join()) === held, '...and takes no card');

  // A second finger on another card does not disturb the first
  await yourDiscard(page);
  await dragTo(await leftEdge(1), await leftEdge(4));
  const first = await leftEdge(4), second = await leftEdge(6);
  await devtools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...first, id: 0 }, { ...second, id: 1 }] });
  await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ ...first, id: 0 }] });
  await touch('touchEnd');
  check(await page.locator('.card.ghost').count() === 0 && await page.evaluate(() => state.hands[0].length === 8), 'a second finger leaves no card floating');

  // While the cards are still being dealt, the places are those where they will lie
  await page.evaluate(() => { newGame(3); clearTimeout(state.timer); });
  const dealt = await page.evaluate(() => {
    const el = document.querySelector('#hand-0 .card'), box = el.getBoundingClientRect(), flying = [...document.querySelectorAll('#hand-0 .card')].filter(c => c.getAnimations().length).length;
    const send = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y }));
    send('pointerdown', box.x + 5, box.y + 5); send('pointermove', box.x + 30, box.y + 5);
    const measured = [...drag.centres];
    document.getAnimations().forEach(a => { try { a.finish(); } catch { /* one that never ends */ } });
    send('pointercancel', 0, 0);
    document.getAnimations().forEach(a => { try { a.finish(); } catch { /* one that never ends */ } });
    const real = handCards().map(c => { const r = c.getBoundingClientRect(); return r.left + r.width / 2; });
    return { flying, off: Math.max(...real.map((x, i) => Math.abs(x - measured[i]))) };
  });
  check(dealt.flying > 0 && dealt.off <= 1.5, `picked up while the cards are dealt, it knows their places (${JSON.stringify(dealt)})`);

  // In closing mode it closes with a card that may close, and does nothing with another
  await yourDiscard(page);
  await page.click('#close-btn');
  await dragTo(await leftEdge(0), await middle(pile));
  await touch('touchEnd');
  check(await page.evaluate(() => state.phase === 'discard' && state.hands[0].length === 8), 'closing: a card you cannot close with stays in your hand');
  await dragTo(await middle(card(7)), await middle(pile));
  const topBefore = await handTop();
  await touch('touchEnd');
  check(await handTop() === topBefore, 'the buttons after a round do not move the table either');
  check(await page.evaluate(() => state.phase === 'roundOver' && state.roundResult.closer === 0), 'closing: dropped on the pile, the card closes the round');

  // --- The moment before the results ---
  const waiting = () => page.evaluate(() => revealing() && document.getElementById('results').hidden && state.showResults);
  check(await waiting(), 'the results wait a moment');
  check(await page.evaluate(() => document.getElementById('status').textContent === tm(msg('sum.closed', { who: 0 }))), '...while the status line says who closed');
  const turning = await page.locator('#hand-1 .card.back').count();
  check(turning > 0, `...and the cards of the CPU turn over (${turning} to go)`);
  await page.screenshot({ path: OUT + '/phone_reveal.png' });
  await page.waitForSelector('#results:not([hidden])', { timeout: 3000 });
  check(await page.locator('#hand-1 .card.back').count() === 0, 'then they open, with all cards face up');

  // Meanwhile the table does not tell what the round came to: not the totals, nor who is out, nor that the game is over
  const tells = () => page.evaluate(() => ({ totals: [0, 1].map(p => document.querySelector(`#seat-${p} .score-badge`).textContent).join(), out: document.querySelectorAll('.seat-out').length,
    next: document.getElementById('next-btn').disabled, skip: !document.getElementById('skip-btn').hidden, won: wins }));
  await page.evaluate(() => {
    window.wins = 0; const real = playSound; playSound = name => { if (name === 'win') wins++; real(name); };
    newGame(1); clearTimeout(state.timer); state.totals = [30, 99]; state.maxReentries = 0; settleTable(); render();
  });
  await yourDiscard(page);
  await page.evaluate(() => { state.hands[1] = ['c12', 'b11', 'o10', 'c7', 'b6', 'o7', 'e4'].map(key => createDeck().find(c => cardKey(c) === key)); act('close', cardKey({ value: 12, suit: 'espadas' })); });
  const early = await tells();
  check(await waiting() && await page.evaluate(() => state.gameOver) && early.totals === '30,99' && !early.out && !early.next && !early.skip && !early.won, `the table gives nothing away yet (${JSON.stringify(early)})`);
  await page.waitForSelector('#results:not([hidden])', { timeout: 3000 });
  const late = await tells();
  check(late.totals === await page.evaluate(() => state.totals.slice(0, 2).join()) && late.out === 1 && late.next && late.won === 1, `...and all of it once they are open (${JSON.stringify(late)})`);

  // With the table drawn only once (online, or laying off by hand) the last card flies as well
  await page.evaluate(() => { newGame(1); clearTimeout(state.timer); state.layoffMode = 'manual'; settleTable(); render(); });
  const flight = await page.evaluate(async () => {
    const c = (value, suit) => ({ value, suit });
    state.hands[0] = [c(1,'oros'), c(2,'oros'), c(3,'oros'), c(5,'copas'), c(5,'bastos'), c(5,'espadas'), c(2,'bastos'), c(12,'espadas')];
    state.currentPlayer = 0; state.phase = 'discard'; state.turns = 8; settleTable(); render();
    const draw = render;                                          // (as with a view from the server: the whole move, then drawn once)
    render = () => {}; act('close', 'e12'); render = draw; render();
    await Promise.resolve();
    const el = document.querySelector('#discard-slot .card'), [move] = el.getAnimations(), to = el.offsetTop;
    if (!move) return null;
    move.pause(); move.currentTime = 0;
    const start = el.getBoundingClientRect().top; move.finish();
    return { count: el.getAnimations().length, from: Math.round(start - el.getBoundingClientRect().top), to };
  });
  check(flight && Math.abs(flight.from) > 60, `drawn only once, the last card still flies to the pile (${JSON.stringify(flight)})`);
  await page.evaluate(() => { endReveal(); state.layoffMode = 'auto'; newGame(1); clearTimeout(state.timer); });

  // A tap opens them at once, and does nothing else: not even on the button that is under it in the results
  await page.evaluate(() => { nextRound(); clearTimeout(state.timer); });
  await cpu1Closes(page);
  const round = await page.evaluate(() => state.round);
  const next = await page.evaluate(() => { document.getElementById('results').hidden = false; const r = document.getElementById('res-next').getBoundingClientRect(); document.getElementById('results').hidden = true; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  check(await waiting(), 'a CPU closes: the results wait too');
  await page.touchscreen.tap(next.x, next.y);
  check(await page.isVisible('#results') && await page.evaluate(() => state.round) === round, 'a tap opens the results at once, and presses nothing in them');
  // Not again for the same round, nor when a game is loaded with its round over
  await page.click('#res-hide'); await page.click('#results-btn');
  check(await page.isVisible('#results'), 'opened again they are there at once');
  // In a run the counting begins after it
  await page.evaluate(() => { leaveTable(); closeHome(); newRun(1); startTable(); clearTimeout(state.timer); render(); });
  await cpu1Closes(page);
  check(await page.evaluate(() => revealing() && countingPoints() && scoreCount.shown === 0), 'in a run the points are not counted before the results are open');
  await page.waitForSelector('#results:not([hidden])', { timeout: 3000 });
  check(await page.evaluate(() => scoreCount.shown <= 1), '...but from there');
  await page.context().close();

  const calm = await open({ reducedMotion: 'reduce' });
  await openTable(calm);
  await cpu1Closes(calm);
  check(await calm.isVisible('#results'), 'reduced motion: the results are there at once');
  await calm.context().close();

  // --- Labels that must stay on the screen, and the pile beside your hand on a phone held sideways ---
  for (const width of [360, 390, 430]) {
    const narrow = await open({ viewport: { width, height: 740 }, reducedMotion: 'reduce' });
    await openTable(narrow);
    for (const lang of ['en', 'es']) {
      const cut = await narrow.evaluate(lang => {
        setLanguage(lang); newGame(3); clearTimeout(state.timer);
        state.inGame = [true, false, true, false]; state.names = [null, 'Maximilianissimo', 'WWWWWWWWWWWWWWWW', 'AbuelitaCarmen12']; render();
        // (screen.width: innerWidth grows along with a page that is too wide)
        return [...document.querySelectorAll('.seat-name, .seat-name *, #hand-0 .card')].map(el => el.getBoundingClientRect()).filter(r => r.left < 0 || r.right > screen.width).length +
               (document.documentElement.scrollWidth > screen.width ? 100 : 0);
      }, lang);
      check(cut === 0, `${width}px ${lang}: the labels and your cards are on the screen, also with long names and OUT (${cut})`);
      await narrow.screenshot({ path: `${OUT}/phone_sides_${width}_${lang}.png` });
      // The round beside the buttons at the top, also with a font as wide as those of Android (WIDE_FONT in layout.js): it never lies under
      // them, and what it says last is always there in full
      for (const font of ['', 'Verdana, "DejaVu Sans", sans-serif']) {
        const misses = await narrow.evaluate(font => {
          document.documentElement.style.setProperty('--font', font || null);
          const wrong = [], look = what => {
            render();
            const chip = document.getElementById('round-chip').getBoundingClientRect(), last = document.querySelector('#round-chip span:last-child').getBoundingClientRect();
            const room = document.getElementById('home-btn').getBoundingClientRect().left - chip.right;
            if (room < 0 || last.left < chip.left || last.right > chip.right || last.top < chip.top - 1 || last.bottom > chip.bottom + 1) wrong.push(`${what}: ${Math.round(room)}`);
          };
          newRun(3); startTable(); clearTimeout(state.timer);
          for (const round of [4, 12]) for (const stakes of [1, 2]) { Object.assign(state, { round, stakes }); look(`run ${round} x${stakes}`); }
          state.run = null; state.seatRules = null; state.stakes = 1;
          newGame(1); clearTimeout(state.timer); state.roundLimit = 10;
          for (const round of [1, 10, 12]) { state.round = round; look(`round ${round} of 10`); }
          state.roundLimit = null;
          document.documentElement.style.removeProperty('--font');
          return wrong;
        }, font);
        check(misses.length === 0, `${width}px ${lang}${font && ', wide font'}: the round fits beside the buttons, in a run and in a tie-break too ${misses.join('; ')}`);
      }
    }
    await narrow.context().close();
  }
  const sideways = await open({ viewport: { width: 667, height: 375 } });
  await openTable(sideways);
  await yourDiscard(sideways);
  const near = await sideways.evaluate(() => {
    const el = handCards()[2], box = el.getBoundingClientRect(), pile = document.getElementById('discard-slot').getBoundingClientRect(), top = document.getElementById('hand-0').getBoundingClientRect().top;
    const send = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y }));
    send('pointerdown', box.x + 10, box.bottom - 4);                          // (held by its lower edge)
    send('pointermove', pile.x + pile.width / 2, top - 14); const along = drag.overPile;
    send('pointermove', pile.x + pile.width / 2, pile.bottom - 5); const on = drag.overPile;
    send('pointercancel', 0, 0);
    return { along, on };
  });
  check(!near.along && near.on, `held sideways: moving a card just above your hand is not dropping it on the pile (${JSON.stringify(near)})`);
  await sideways.context().close();

  // --- Android's back button in a browser ---
  // The browser's own Back, not history.back(): only that one skips entries that a page added without a tap. For the same reason the page is
  // only looked at through `look`, because page.evaluate() counts as a tap. (`channel`: the headless shell has no such button)
  const real = await chromium.launch({ channel: 'chromium' });
  const phone = async () => {
    const context = await real.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, userAgent: ANDROID });
    const page = await context.newPage(), tools = await context.newCDPSession(page);
    page.on('pageerror', e => errors.push(e.message));
    const look = async expression => (await tools.send('Runtime.evaluate', { expression, userGesture: false, returnByValue: true })).result.value;
    const until = async (expression, ms = 3000) => { for (let i = 0; i < ms / 50; i++) { if (await look(expression)) return true; await page.waitForTimeout(50); } return false; };
    const go = async url => { await tools.send('Page.navigate', { url }); await until("document.readyState === 'complete'"); };
    await go('data:text/html,<title>before</title>');
    await go(GAME_URL);
    return { page, look, until, context,
      back: async () => { await tools.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 660, button: 'back', buttons: 0, clickCount: 1 }); await page.waitForTimeout(350); },
      tap: async selector => {
        const at = await look(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        await tools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }); await tools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(200);
      } };
  };
  const LEFT = "document.title === 'before'", TABLE = "typeof home !== 'undefined' && !home.open && openPanels().length === 0", TITLE = "typeof home !== 'undefined' && home.open && home.step === 'title'";
  const RESULTS = "typeof home !== 'undefined' && !document.getElementById('results').hidden";
  const CLOSES = `(() => { const c = (value, suit) => ({ value, suit }); clearTimeout(state.timer);
    state.hands[1] = [c(1,'oros'), c(2,'oros'), c(3,'oros'), c(4,'copas'), c(5,'copas'), c(6,'copas'), c(2,'bastos'), c(12,'espadas')];
    state.currentPlayer = 1; state.phase = 'discard'; state.turns = 8; closeRound(1, closeOptions(1)[0].index); })()`;
  const sit = async p => { await p.tap('#home-new'); await p.tap('#mode-classic'); await p.tap('#home-start'); };

  let a = await phone();
  check(await a.look('entryNow() === 0'), 'BACK the title screen adds nothing to the history');
  await a.back();
  check(await a.look(LEFT), 'BACK ...so from there you leave the game');
  await a.context.close();

  a = await phone();
  await a.tap('#home-new'); await a.tap('#mode-classic');
  await a.back();
  check(await a.look("home.open && home.step === 'modes'"), 'BACK from Classic to the choice of a mode');
  await a.tap('#mode-classic'); await a.tap('#home-start'); await a.tap('#settings-btn');
  await a.back();
  check(await a.look(TABLE), 'BACK closes Settings, and stays at the table');
  await a.look(CLOSES);                                            // (no tap since that Back)
  check(await a.until(RESULTS), '(a CPU closes)');
  await a.back();
  check(await a.look(TABLE), 'BACK hides results that opened by themselves');
  await a.look("newGame(1); clearTimeout(state.timer); act('draw', 'deck'); true");         // (a real game: one with made-up hands is not saved)
  await a.back();
  check(await a.look(TITLE) && await a.look('gameToContinue() !== null'), 'BACK from the table to the title screen, with the game saved');
  check(await a.until('entryNow() === 0'), 'BACK ...where no entries are left');
  await a.back();
  check(await a.look(LEFT), 'BACK ...and the next one leaves the game');
  await a.context.close();

  a = await phone();
  await sit(a); await a.tap('#sort-btn'); await a.look(CLOSES);
  await a.back();
  check(await a.look(RESULTS), 'BACK while the results wait opens them');
  await a.back();
  check(await a.look(TABLE), 'BACK ...and then hides them');
  await a.tap('#sort-btn'); await a.tap('#settings-btn'); await a.tap('#settings-close');
  await a.page.reload();
  check(await a.until(`${TITLE} && entryNow() === 0`), 'BACK after a reload on the title screen no entries are left over');
  await a.back();
  check(await a.look(LEFT), 'BACK ...and one press leaves the game');
  await a.context.close();

  // What Back itself opens is closed by the next one: the question whether to leave an online game
  a = await phone();
  await sit(a); await a.tap('#sort-btn'); await a.look('clearTimeout(state.timer); online.playing = true; render(); true');
  await a.back();
  check(await a.look('leaveAsked'), 'BACK in an online game asks first');
  await a.back();
  check(await a.look(TABLE), 'BACK ...and again closes the question, without leaving the game');
  await a.context.close();
  await real.close();

  const iphone = await open();
  await openTable(iphone);
  check(await iphone.evaluate(() => entryNow() === 0), 'BACK on other devices the history is left alone');

  await browser.close();
  finish();
})();
