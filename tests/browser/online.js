// Browser test: two people play online (needs Playwright, and `cd server && npm install`; see README).
// Starts the game server on a free port, then opens the game from it in two separate browsers:
// Ana in English and Luis in Spanish, at phone width. Ana creates a room, Luis joins it from the
// shared link, they play a few turns, Luis reloads and gets his seat back, opens the game in a
// second tab, and Ana leaves. Then: a shared link when an old room is remembered, and which
// pages may be pointed at another server.
process.env.CPU_DELAY_MS = '60';                 // quick CPUs (read by server/room.js)
const { chromium } = require('playwright');
const { OUT, makeChecker, openTable } = require('./helpers');
let startServer;
try { ({ startServer } = require('../../server/server')); } catch (err) {
  console.error('The server is not installed: run  cd server && npm install  first.');
  process.exit(1);
}

(async () => {
  const server = await startServer(0);
  const url = `http://localhost:${server.port}/`;
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();

  // One player: a separate browser context (its own localStorage, like another phone)
  async function player(locale) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale, hasTouch: true });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${locale}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`${locale} console: ${m.text()}`); });
    return page;
  }
  const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const seatText = (page, p) => page.locator(`#seat-${p} .seat-who`).textContent();

  const ana = await player('en-GB');
  const luis = await player('es-ES');

  // ---- "Play with friends" is on the title screen; the table's top bar has the way back there ----
  await ana.setViewportSize({ width: 1280, height: 800 });
  await ana.goto(url);
  check(await ana.isVisible('#home-friends'), 'the title screen offers "Play with friends"');
  await ana.click('#home-friends');
  check(await ana.isVisible('#online-sheet'), '...which opens the online sheet');
  await ana.click('#online-close');
  await openTable(ana, url);                     // (a game of her own, to come back to)
  check(await ana.isVisible('#home-btn span'), 'a wide screen shows "Title screen" in words in the top bar');
  check(await ana.evaluate(() => { const bar = document.getElementById('topbar'); return bar.scrollWidth <= bar.clientWidth; }),
        '...and the top bar still fits');
  await ana.setViewportSize({ width: 390, height: 844 });
  check(await ana.isVisible('#home-btn .ui-icon') && !(await ana.isVisible('#home-btn span')), 'a phone shows it as an icon');

  // ---- Ana creates a room from Settings ----
  await ana.click('#settings-btn');
  check(await ana.isVisible('#online-open'), 'Settings offers "Play online" (a server is there)');
  await ana.click('#online-open');
  check(await ana.isVisible('#online-sheet') && !(await ana.isVisible('#settings-sheet')), 'the online sheet opens in place of Settings');
  await ana.click('#online-create');
  check(await ana.textContent('#online-error') === await ana.evaluate(() => t('online.err.badName')), 'no name: asks for one');
  await ana.fill('#online-name', 'Ana');
  check(await ana.inputValue('#online-deck-size') === await ana.inputValue('#deck-size') && await ana.inputValue('#online-layoff') === 'auto',
        "the create form's rules start as Ana's own Settings");
  await ana.selectOption('#online-deck-size', '48');   // a rule for this room only
  await ana.selectOption('#online-round-limit', '10');
  await ana.click('#online-create');
  await ana.waitForFunction(() => online.code && online.lobby);
  const code = await ana.evaluate(() => online.code);
  check(/^[A-Z2-9]{4}$/.test(code), `a room code (${code})`);
  check(await ana.isVisible('#online-startgame') && await ana.isVisible('#online-chip'), 'the host sees Start, and the room chip shows');
  await ana.screenshot({ path: `${OUT}/online-lobby-en-390.png` });

  // ---- Luis opens the shared link ----
  await luis.goto(`${url}?room=${code}`);
  check(await luis.isVisible('#online-sheet'), 'a shared link opens the join form');
  check(await luis.inputValue('#online-code') === code, '...with the code filled in');
  check(await noOverflow(luis), 'the join form fits at 390px (Spanish)');
  await luis.screenshot({ path: `${OUT}/online-join-es-390.png` });
  await luis.fill('#online-name', 'Luis');
  await luis.click('#online-join');
  await ana.waitForFunction(() => online.lobby && online.lobby.people.length === 2);
  await luis.waitForFunction(() => online.lobby && online.lobby.people.length === 2);
  check(!(await luis.isVisible('#online-startgame')), 'only the host can start');
  check((await luis.textContent('#online-wait')).includes('Ana'), 'Luis is told who will start the game');
  check((await luis.textContent('#online-rules')).includes('48 cartas') && (await luis.textContent('#online-rules')).includes('10'),
        'the room has the rules Ana chose in the form');
  check(await ana.inputValue('#deck-size') === '40', "...which did not change Ana's own Settings");
  check(await luis.locator('#online-rules dd').count() === 7 && (await luis.textContent('#online-rules')).includes('Sin límite'),
        "the lobby lists the room's rules, in Luis's language (time per turn: no limit by default)");
  check(await ana.locator('#online-people button').count() === 3 && await luis.locator('#online-people button').count() === 1,
        'the host gets Make host and Remove by the other player, besides the "⋯" that Luis gets too');
  check(await ana.isVisible('#online-seats-row') && !(await luis.isVisible('#online-seats-row')), 'only the host can change the seats');
  check(await ana.isVisible('#online-change-rules') && !(await luis.isVisible('#online-change-rules')), '...and the rules');
  await ana.click('#online-change-rules');
  check(await ana.inputValue('#room-round-limit') === '10' && await ana.inputValue('#room-deck-size') === '48',
        "the host's form starts at the room's rules");
  await ana.selectOption('#room-reshuffles', '3');
  await ana.click('#online-rules-send');
  await luis.waitForFunction(() => online.lobby.settings.maxReshuffles === 3);
  check(!(await luis.isVisible('#online-rules-ask')) && !(await ana.isVisible('#online-rules-form')),
        'before the first game, the new rules are the room\'s at once (nobody is asked)');
  check(await noOverflow(ana), "the host's lobby fits at 390px");
  await ana.screenshot({ path: `${OUT}/online-host-en-390.png` });
  check(await noOverflow(luis), 'the online sheet fits at 390px (Spanish)');
  await luis.screenshot({ path: `${OUT}/online-lobby-es-390.png` });

  // ---- Start: each sees the table from their own seat ----
  await ana.click('#online-startgame');
  await ana.waitForFunction(() => online.playing);
  await luis.waitForFunction(() => online.playing);
  check(!(await ana.isVisible('#online-sheet')), 'the sheet makes way for the table');
  check(await seatText(ana, 0) === 'You' && await seatText(ana, 1) === 'Luis', 'Ana: You at the bottom, Luis next');
  check(await seatText(luis, 0) === 'Tú' && await seatText(luis, 3) === 'Ana', 'Luis: Tú at the bottom, Ana before him');
  check(await ana.locator('#hand-1 .card.back').count() === 7 && await ana.locator('#hand-1 .card:not(.back)').count() === 0,
        "Ana cannot see Luis's cards");
  check(await ana.evaluate(() => state.hands[1].every(card => card.hidden)), '...and neither does her page: they never arrived');
  check(await ana.isDisabled('#deck-size') && await ana.isDisabled('#new-game') && !(await ana.isDisabled('#lang')),
        "the room's rules are locked in Settings; the language is not");

  // ---- A few turns each ----
  // Whoever's turn it is draws and taps a card to discard (the CPUs play in between)
  async function playTurn(page) {
    await page.waitForFunction(() => state.currentPlayer === 0 && state.phase === 'draw' && online.connection === 'open', null, { timeout: 20000 });
    await page.click('#draw-pile');
    await page.waitForFunction(() => state.phase === 'discard' && state.hands[0].length === 8);
    await page.locator('#hand-0 .card').nth(0).click();
    await page.waitForFunction(() => state.currentPlayer !== 0 || state.phase === 'roundOver');
  }
  const stopClosing = () => {   // no CPU closes, so the round lasts (the server's CPUs are in the server)
    for (const room of server.rooms.values()) for (const s of Object.values(room.game.STRATEGIES)) s.chooseClose = () => null;
  };
  stopClosing();
  for (let i = 0; i < 2; i++) { await playTurn(ana); await playTurn(luis); }
  check(await ana.evaluate(() => state.turns) >= 6, 'two turns each, with the CPUs in between');
  const anaToast = await ana.evaluate(() => document.querySelector('#toasts .toast')?.textContent || '');
  check(await ana.evaluate(() => state.discardPile.length) === await luis.evaluate(() => state.discardPile.length),
        'both see the same discard pile');
  check(anaToast === '' || !anaToast.includes('You'), 'toasts are about the other players');
  check(await noOverflow(ana) && await noOverflow(luis), 'the online table fits at 390px in both languages');
  await ana.screenshot({ path: `${OUT}/online-table-en-390.png` });
  await luis.screenshot({ path: `${OUT}/online-table-es-390.png` });

  // ---- A reaction: Ana sends one, Luis sees it by her seat ----
  await ana.click('#react-btn');
  check(await ana.isVisible('#react-picker'), 'the smiley button opens the row of emoji');
  check(await noOverflow(ana), '...which fits at 390px');
  await ana.screenshot({ path: `${OUT}/online-react-en-390.png` });
  await ana.locator('#react-picker button').nth(1).click();
  await luis.waitForSelector('#seat-3 .reaction', { timeout: 3000 });
  await luis.waitForTimeout(400);                // (the pop-up animation, for the screenshot)
  await luis.screenshot({ path: `${OUT}/online-reaction-es-390.png` });
  check(await luis.textContent('#seat-3 .reaction') === await luis.evaluate(() => REACTIONS[1]), "Luis sees Ana's reaction by her seat");
  check(!(await ana.isVisible('#react-picker')), '...and Ana\'s row of emoji closes');

  // ---- Pausing: Ana asks in the room panel, Luis agrees under the table, Ana resumes ----
  await ana.click('#online-chip');
  await ana.click('#online-pause');
  check(!(await ana.isVisible('#online-sheet')), 'asking to pause closes the room panel...');
  await ana.waitForSelector('#pause-bar', { state: 'visible' });
  check(!(await ana.isVisible('#pause-yes')) && await ana.isVisible('#pause-no'), '...and Ana waits for the others (and may take it back)');
  await luis.waitForSelector('#pause-bar', { state: 'visible' });
  check((await luis.textContent('#pause-text')).includes('Ana') && await luis.isVisible('#pause-yes'), 'Luis is asked whether to pause');
  check(await noOverflow(luis), '...in a bar that fits at 390px');
  await luis.screenshot({ path: `${OUT}/online-pause-ask-es-390.png` });
  await luis.click('#pause-yes');
  await ana.waitForFunction(() => onlinePaused());
  await luis.waitForFunction(() => onlinePaused());
  check(await ana.isVisible('#pause-resume') && await luis.isVisible('#pause-resume'), 'once he agrees, both see the game paused, with Resume');
  const pausedTurns = await ana.evaluate(() => state.turns);
  await ana.waitForTimeout(1000);
  check(await ana.evaluate(() => state.turns) === pausedTurns, '...and nobody moves, CPUs included');
  await ana.screenshot({ path: `${OUT}/online-paused-en-390.png` });
  await ana.click('#pause-resume');
  await ana.waitForFunction(() => !onlinePaused());
  await luis.waitForFunction(() => !onlinePaused());
  check(!(await ana.isVisible('#pause-bar')) && !(await luis.isVisible('#pause-bar')), 'Resume goes on with the game for both');

  // ---- New rules during the game: Ana asks, Luis agrees under the table, a new game starts ----
  const dealsBeforeRules = await ana.evaluate(() => state.deals);
  await ana.click('#online-chip');
  await ana.click('#online-change-rules');
  await ana.selectOption('#room-round-limit', '5');
  check(await noOverflow(ana), "the host's form for new rules fits at 390px");
  await ana.waitForTimeout(400);                 // (the panel slides in, for the screenshot)
  await ana.locator('#online-rules-send').scrollIntoViewIfNeeded();
  await ana.screenshot({ path: `${OUT}/online-rules-form-en-390.png` });
  await ana.click('#online-rules-send');
  check(!(await ana.isVisible('#online-sheet')), 'asking for new rules closes the room panel...');
  await ana.waitForSelector('#rules-bar', { state: 'visible' });
  check(await ana.locator('#rules-bar button').count() === 1, '...and Ana waits for the others (and may take it back)');
  await luis.waitForSelector('#rules-bar', { state: 'visible' });
  const rulesText = await luis.textContent('#rules-bar');
  check(rulesText.includes('Ana') && rulesText.includes('10 → 5') && await luis.locator('#rules-bar li').count() === 1,
        'Luis is asked, and sees only what would change');
  check(await noOverflow(luis), '...in a bar that fits at 390px');
  await luis.screenshot({ path: `${OUT}/online-rules-ask-es-390.png` });
  await luis.locator('#rules-bar button').first().click();
  await ana.waitForFunction(d => state.deals > d && state.round === 1 && state.roundLimit === 5, dealsBeforeRules);
  await luis.waitForFunction(() => state.roundLimit === 5 && !online.lobby.rulesAsk);
  check(!(await ana.isVisible('#rules-bar')) && !(await luis.isVisible('#rules-bar')),
        'once he agrees, a new game starts with the new rules for both');

  // ---- Luis's time runs out (done by the server here): a bar gives him his seat back ----
  const room = [...server.rooms.values()][0];
  room.game.seatAway(1);
  await luis.waitForSelector('#away-bar', { state: 'visible' });
  await luis.click('#away-back');
  await luis.waitForFunction(() => state.seats[0] === 'human');
  check(!(await luis.isVisible('#away-bar')), '"I\'m back" gives Luis his seat back');

  // ---- Luis reloads: same seat, same hand ----
  const hand = await luis.evaluate(() => state.hands[0].map(cardKey).sort().join(' '));
  await luis.reload();
  await luis.waitForFunction(() => online.playing && online.connection === 'open');
  check(await luis.evaluate(() => state.hands[0].map(cardKey).sort().join(' ')) === hand, 'after a reload: back in the seat, same hand');
  check(await seatText(luis, 3) === 'Ana', '...with the table the same way round');

  // ---- Luis opens the game in a second tab: the seat moves there, and the first tab lets go ----
  const luis2 = await luis.context().newPage();
  await luis2.goto(url);
  await luis2.waitForFunction(() => online.playing);
  await luis.waitForFunction(() => online.error === 'online.err.elsewhere');
  check(await luis.isVisible('#online-error') && await luis.evaluate(() => !online.playing && !online.code),
        'a second tab takes the seat, and the first one says so');
  await luis.waitForTimeout(2000);               // (long enough for a few of the reconnections there must not be)
  check(await luis.evaluate(() => !online.code && !online.playing) && await luis2.evaluate(() => online.connection === 'open' && online.playing),
        '...and the two do not fight over it');
  await luis2.close();
  await luis.reload();
  await luis.waitForFunction(() => online.playing && online.connection === 'open');
  check(await luis.evaluate(() => state.hands[0].map(cardKey).sort().join(' ')) === hand, '...and a reload brings the seat back to the first tab');

  // ---- A rejoin the server refuses for now (too many tries) is tried again, not taken for a seat ----
  await luis.evaluate(() => handleServerMessage({ type: 'error', key: 'online.err.tooMany' }));
  await luis.waitForFunction(() => online.connection === 'lost');
  await luis.evaluate(() => checkConnection());  // (as when the page comes back on screen: no need to wait 8 seconds)
  await luis.waitForFunction(() => online.connection === 'open' && online.error === null);
  check(await luis.evaluate(() => online.playing), 'refused for too many tries: the page connects again later and gets its seat');

  // ---- End of a round: Next round waits for both ----
  await ana.waitForFunction(() => state.currentPlayer === 0 && state.phase === 'draw', null, { timeout: 20000 });
  await ana.click('#draw-pile');
  await ana.waitForFunction(() => state.phase === 'discard');
  room.game.closeRound(0, 0);                    // (the server closes for Ana: no need for a real close here)
  await ana.waitForSelector('#res-next', { state: 'visible' });
  await luis.waitForSelector('#res-next', { state: 'visible' });
  const deals = await ana.evaluate(() => state.deals);
  await ana.click('#res-next');
  await ana.waitForFunction(() => state.ready[0]);
  check((await ana.textContent('#res-next')).includes('Luis') && await ana.isDisabled('#res-next'), 'Ana is told the round waits for Luis');
  await ana.screenshot({ path: `${OUT}/online-waiting-en-390.png` });
  await luis.click('#res-next');
  await ana.waitForFunction(d => state.deals === d + 1, deals);
  check(true, '...and it starts once he presses it too');

  // ---- The rules of the game come with each view, and stay in the room ----
  // A view without them is from a server older than they are, which plays by the defaults
  check(await ana.evaluate(() => {
    state.rules = { ...DEFAULT_RULES, scoreLimit: 50 };
    const { rules, ...view } = JSON.parse(JSON.stringify(state));     // (...view: every field but rules)
    applyView({ ...view, deckSize: DECK_SIZE });
    return state.rules.scoreLimit === 100;
  }), 'a view without rules means the default rules');
  await ana.evaluate(() => { state.rules = { ...DEFAULT_RULES, scoreLimit: 50 }; });   // (a room with a rule of its own; see below)

  // ---- Ana goes to the title screen in the middle of the game: it asks first, and her seat is kept ----
  const anaHand = () => ana.evaluate(() => state.hands[0].map(cardKey).sort().join(' '));
  const ownSave = await ana.evaluate(() => localStorage.getItem(GAME_STORAGE_KEY));
  await ana.click('#home-btn');
  check(await ana.isVisible('#home-ask') && await ana.isVisible('#table'), 'the way to the title screen asks first in an online game');
  check(await noOverflow(ana), '...in a bar that fits at 390px');
  await ana.screenshot({ path: `${OUT}/online-home-ask-en-390.png` });
  await ana.click('#home-no');
  check(!(await ana.isVisible('#home-ask')) && await ana.evaluate(() => online.playing), 'Keep playing stays at the table');
  const heldBefore = await anaHand();
  await ana.click('#home-btn');
  await ana.click('#home-yes');
  check(await ana.isVisible('#home-room') && (await ana.textContent('#home-room')).includes(code) && !(await ana.isVisible('#home-friends')),
        'the title screen offers the way back to the room, in place of Play with friends');
  await luis.waitForFunction(() => online.lobby.people.some(person => !person.connected));
  check(await luis.evaluate(() => state.seats[3] === 'human'), 'Luis sees that she is not connected; her seat waits for her');
  await ana.waitForTimeout(1500);
  await ana.evaluate(() => checkConnection());                      // (as when the page comes back on screen)
  check(await ana.evaluate(() => online.resting && !online.socket && home.open), '...and her page does not connect again by itself');
  await ana.screenshot({ path: `${OUT}/online-home-en-390.png` });
  check(await ana.evaluate(() => localStorage.getItem(GAME_STORAGE_KEY)) === ownSave, 'her own saved game is untouched');
  // A CPU takes over (the server does this after 30 seconds; done by hand here), until she is back
  room.game.seatAway(0);
  await luis.waitForFunction(() => state.seats[3] === 'away');
  await ana.click('#home-room');
  await ana.waitForFunction(() => online.playing && !home.open && state.seats[0] === 'human');
  check(await ana.isVisible('#table') && !(await ana.isVisible('#online-sheet')), 'Back to room puts her at the table again');
  await luis.waitForFunction(() => state.seats[3] === 'human');
  check(heldBefore.length > 0 && (await anaHand()).split(' ').length >= 7, '...with her seat and a hand of her own');
  // A reload goes straight back to the online table as well
  await ana.reload();
  await ana.waitForFunction(() => online.playing && online.connection === 'open');
  check(await ana.isVisible('#table') && !(await ana.isVisible('#home')), 'a reload goes straight back to the online table');
  await ana.evaluate(() => { state.rules = { ...DEFAULT_RULES, scoreLimit: 50 }; });

  // ---- Ana leaves the room. She came to it from the title screen this time (the reload), so back there; ----
  // ---- her own game is still there to continue; Luis sees her seat played by the CPU ----
  await ana.click('#online-chip');
  await ana.click('#online-leave');
  await ana.waitForFunction(() => !online.playing && !online.code);
  check(await ana.isVisible('#home-title') && await ana.isVisible('#home-continue') && !(await ana.isVisible('#home-room')),
        'leaving: Ana is at the title screen, with her own game to continue');
  await ana.click('#home-continue');
  check(await ana.evaluate(() => state.seats.every((s, p) => s === (p === 0 ? 'human' : 'cpu')) && state.names.every(n => n === null)),
        '...which is as she left it');
  check(await ana.evaluate(() => state.rules.scoreLimit === 100), '...by her own rules, not the room\'s');
  check(!(await ana.isDisabled('#deck-size')), '...with her settings unlocked');
  await luis.waitForFunction(() => state.seats[3] === 'away');
  check((await luis.locator('#seat-3 .seat-level').textContent()).includes('CPU'), "Luis sees Ana's seat played by the CPU");

  // ---- A shared link, when the room this device remembers is long gone ----
  const eva = await player('en-GB');
  const visit = async (link) => {                // open the link with an old room (ZZZZ) in localStorage
    await eva.goto(url);
    await eva.evaluate(() => localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify({ code: 'ZZZZ', token: 'old' })));
    await eva.goto(`${url}?room=${link}`);
    await eva.waitForFunction(() => state.showOnline);
  };
  await visit(code);
  check(await eva.isVisible('#online-join') && await eva.inputValue('#online-code') === code && !(await eva.isVisible('#online-error')),
        'a shared link opens its join form although an old room was remembered');
  await visit('ZZZZ');
  check(await eva.textContent('#online-error') === await eva.evaluate(() => t('online.err.noRoom')),
        '...and if the link is to that old room, the form says it is gone');

  // ---- ?server= works while testing, and never on the published game ----
  await eva.goto(`${url}?server=ws://other.example`);
  check(await eva.evaluate(() => serverUrl()) === 'ws://other.example', 'a page on this computer can be pointed at another server');
  // (a stand-in for the published page: requests for this made-up address are answered from the test server)
  const published = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
  await published.route('https://game.example/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: url.slice(0, -1) + pathname }) });
  });
  await published.goto('https://game.example/?server=ws://other.example');
  check(await published.evaluate(() => serverUrl() === SERVER_URL), 'the published game ignores it');

  await browser.close();
  await server.close();
  finish();
})();
