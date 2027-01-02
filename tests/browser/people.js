// Browser test: hiding, reporting and removing people in an online room (needs Playwright, and
// `cd server && npm install`; see README). Ana makes a room and Luis joins; each has a browser of
// their own. A stand-in for GitHub catches the report.
process.env.CPU_DELAY_MS = '60';                 // quick CPUs (read by server/room.js)
const { chromium } = require('playwright');
const { OUT, makeChecker } = require('./helpers');
let startServer;
const forwarded = [];
try {
  require('../../server/feedback').forward = async (report) => { forwarded.push(report); };   // (before server.js loads)
  ({ startServer } = require('../../server/server'));
} catch (err) {
  console.error('The server is not installed: run  cd server && npm install  first.');
  process.exit(1);
}

(async () => {
  const server = await startServer(0);
  const url = `http://localhost:${server.port}/`;
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  async function player(locale) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale, hasTouch: true });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${locale}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`${locale} console: ${m.text()}`); });
    return page;
  }
  const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth &&
    document.querySelector('#online-sheet .panel').scrollWidth <= document.querySelector('#online-sheet .panel').clientWidth);
  const text = (page, key, vars) => page.evaluate(([k, v]) => t(k, v), [key, vars || {}]);
  const ana = await player('en-GB'), luis = await player('es-ES');

  // ---- An offensive name ----
  await ana.goto(url);
  await ana.click('#home-friends');
  await ana.fill('#online-name', 'P.U.T.A');
  await ana.click('#online-create');
  await ana.waitForFunction(() => online.error);
  check(await ana.textContent('#online-error') === await text(ana, 'online.err.rudeName'), 'an offensive name is refused, and the page says so');
  await ana.fill('#online-name', 'Ana');
  await ana.click('#online-create');
  await ana.waitForFunction(() => online.lobby);
  const code = await ana.evaluate(() => online.code);
  await luis.goto(`${url}?room=${code}`);
  await luis.fill('#online-name', 'Luis');
  await luis.click('#online-join');
  await luis.waitForFunction(() => online.lobby && online.lobby.people.length === 2);

  // ---- Hiding somebody ----
  const more = '#online-people [aria-expanded]';
  check(await luis.locator(more).count() === 1, 'there is a "⋯" by the other person, and none by your own name');
  await luis.click(more);
  check(await luis.locator('.person-tools button').count() === 2, '...which unfolds Hide and Report');
  await luis.screenshot({ path: `${OUT}/people-tools-es-390.png` });
  await luis.click('.person-tools button >> nth=0');
  const hiddenName = await text(luis, 'player.hidden');
  check((await luis.textContent('#online-people')).includes(hiddenName) && !(await luis.textContent('#online-sheet')).includes('Ana'),
        'a hidden person\'s name is nowhere in the sheet');
  check((await ana.textContent('#online-people')).includes('Luis'), '...and only for whoever hid them');

  // ---- With a keyboard: the list is built anew at each press, and the focus stays by the same person ----
  const focus = () => luis.evaluate(() => [document.activeElement.closest('li')?.dataset.person, document.activeElement.dataset.key].join(' '));
  const anaId = await luis.evaluate(() => online.lobby.people[0].id);
  await luis.focus(more);
  const steps = [];
  for (const key of ['Enter', 'Enter', 'Tab', 'Tab', 'Enter', 'Tab', 'Tab', 'Enter']) { await luis.keyboard.press(key); steps.push(await focus()); }
  check(steps.every(step => step.startsWith(`${anaId} online.`)) && steps[0].endsWith('online.more') && steps[4].endsWith('online.more') && steps[6].endsWith('online.rulesCancel'),
        `the keyboard focus stays by the person: ${steps.map(step => step.split(' ')[1]).join(', ')}`);
  await luis.evaluate(() => { personOpen = null; reportAsked = false; render(); });

  // ---- At the table: no name, no reactions, also after a reload ----
  await ana.click('#online-startgame');
  await luis.waitForFunction(() => online.playing);
  await ana.waitForFunction(() => online.playing);
  const seat = p => luis.locator(`#seat-${p} .seat-who`).textContent();
  check(await seat(3) === hiddenName, 'the table says "hidden player" too');
  await ana.evaluate(() => sendReaction(0));
  await luis.evaluate(() => sendReaction(1));
  await luis.waitForSelector('#seat-0 .reaction');               // (their own, sent later, has arrived)
  check(await luis.locator('#seat-3 .reaction').count() === 0, 'their reactions do not show');
  await ana.waitForSelector('#seat-1 .reaction');
  check(true, "...while Ana sees Luis's");
  await luis.reload();
  await luis.waitForFunction(() => online.playing && online.lobby);
  check(await seat(3) === hiddenName, 'they stay hidden after a reload');
  await luis.evaluate(() => setOnlineOpen(true));
  await luis.click(more);
  await luis.click('.person-tools button >> nth=0');
  check(await seat(3) === 'Ana' && (await luis.textContent('#online-people')).includes('Ana'), 'Show again brings the name back');

  // A new list of people can arrive before its view: until then the names keep to the people they belonged to
  check(await luis.evaluate(() => {
    hidePerson(online.lobby.people[0].id, true);
    const before = [...state.names], lobby = online.lobby;
    handleServerMessage({ ...lobby, people: [{ ...lobby.people[0], id: 'new', name: 'New' }, ...lobby.people], you: 2 });
    const during = [...state.names];
    handleServerMessage(lobby);
    hidePerson(lobby.people[0].id, false);
    return before.includes('') && JSON.stringify(before) === JSON.stringify(during);
  }), 'no name of somebody hidden shows while the seats change');
  check(await luis.evaluate(() => {
    const socket = online.socket;
    online.socket = null;
    reportPerson(online.lobby.people[0].id);
    const error = online.error;
    online.socket = socket;
    online.error = null;
    render();
    return error === 'online.err.reportFailed' && online.hidden.length === 0;
  }), 'a report without a connection says that it was not sent');

  // ---- Reporting ----
  await luis.click('.person-tools button >> nth=1');
  check((await luis.textContent('.person-tools')).includes('Ana') && forwarded.length === 0, 'Report asks first');
  check(await noOverflow(luis), '...and the question fits at 390px');
  await luis.screenshot({ path: `${OUT}/people-report-es-390.png` });
  await luis.click('.person-tools button >> nth=1');
  check(forwarded.length === 0 && await luis.locator('.person-tools p').count() === 0, 'Cancel sends nothing');
  await luis.click('.person-tools button >> nth=1');
  await luis.click('.person-tools button >> nth=0');
  await luis.waitForFunction(() => online.reported.length === 1);
  check(forwarded.length === 1 && forwarded[0].text.endsWith('Ana') && forwarded[0].details.room === code, 'the report arrives, with the name and the room');
  check(await luis.isDisabled('.person-tools button >> nth=1') && await seat(3) === hiddenName, '...the button says so, and the person is hidden');

  // ---- The host removes somebody, and lets them back in ----
  await ana.evaluate(() => setOnlineOpen(true));
  await ana.click('#online-people li >> nth=1 >> button >> nth=1');
  await luis.waitForFunction(() => !online.code);
  check(await luis.textContent('#online-error') === await text(luis, 'online.err.removed'), 'a removed player is told');
  await luis.fill('#online-code', code);
  await luis.click('#online-join');
  await luis.waitForFunction(() => !online.asking && !online.queued && online.error);
  check(await luis.evaluate(() => online.error === 'online.err.keptOut' && !online.code), '...and cannot join again');
  check((await ana.textContent('#online-removed')).includes('Luis'), 'the host sees who was removed');
  check(await noOverflow(ana), '...and it fits at 390px');
  await ana.screenshot({ path: `${OUT}/people-removed-en-390.png` });
  await ana.click('#online-removed button >> nth=0');
  await ana.waitForFunction(() => online.lobby.removed.length === 0);
  check(!(await ana.isVisible('#online-removed')), '...until they are let back in');
  await luis.click('#online-join');
  await luis.waitForFunction(() => online.code);
  check(true, '...and then they can join');

  // ---- A server that is newer than this page (an app nobody updated) ----
  check(await ana.evaluate(() => tm(msg('msg.fromTheFuture', { who: 1 })) === t('msg.unknown')), 'a message this page has no text for shows a general one');
  await ana.evaluate(() => { online.error = 'online.err.fromTheFuture'; render(); });
  check(await ana.textContent('#online-error') === await text(ana, 'online.err.unknown'), '...and so does an error');
  await ana.evaluate(() => handleServerMessage({ type: 'error', key: 'online.err.update' }));
  check(await ana.evaluate(() => !online.code && !online.playing) && await ana.textContent('#online-error') === await text(ana, 'online.err.update'),
        'told to update: out of the room, and the sheet says why');

  await browser.close();
  await server.close();
  finish();
})().catch(err => { console.error(err); process.exit(1); });
