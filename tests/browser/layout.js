// Browser test: the table fits the screen (needs Playwright; see README). At phone, tablet and
// desktop sizes, with 1 to 3 CPUs and in both languages: nothing on the table covers anything
// else, the play buttons are inside the window, and nothing scrolls sideways.
const { chromium } = require('playwright');
const path = require('path');
const { GAME_URL, OUT, makeChecker } = require('./helpers');

// [name, width, height, touch screen?]
const SIZES = [
  ['small phone',       360, 640, true],
  ['iPhone SE',         375, 667, true],
  ['phone',             390, 844, true],
  ['big phone',         430, 932, true],
  ['phone sideways',    844, 390, true],
  ['small sideways',    667, 330, true],    // what a browser's own bars leave of a small phone
  ['tablet',            820, 1180, true],
  ['tablet sideways',   1180, 820, true],
  ['big tablet',        1032, 1376, true],
  ['laptop',            1280, 800, false],
  ['short window',      1280, 620, false],
];

// The moments to look at. Each sets `state` by hand, with no CPU move left pending, so the
// same picture is checked every time.
const MOMENTS = {
  draw: () => { state.phase = 'draw'; setStatus(msg('msg.turn', { who: 0 })); },
  discard: () => {                                    // 8 cards in your hand
    state.hands[0].push(state.drawPile.pop());
    state.lastDrawn = state.hands[0][7];
    state.phase = 'discard'; setStatus(msg('msg.drewDeck', { who: 0 }));
  },
  deckDone: () => {                                   // the longest status line, and the warning under the pile
    state.hands[0].pop(); state.phase = 'draw';
    state.discardPile.unshift(...state.drawPile.splice(0));
    state.maxReshuffles = 0;
    setStatus(msg('msg.turnDeckDone', { who: 0 }));
  },
};

// Runs in the page: every pair of things on the table that overlap, and what sticks out
function measure() {
  const boxes = [];
  const add = (name, elements) => {
    const rects = elements.filter(Boolean).map(el => el.getBoundingClientRect()).filter(r => r.width > 1 && r.height > 1);
    if (rects.length === 0) return;
    boxes.push({ name, left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)),
                 top: Math.min(...rects.map(r => r.top)), bottom: Math.max(...rects.map(r => r.bottom)) });
  };
  for (let p = 0; p < state.numPlayers; p++) {
    add(`name ${p}`, [document.querySelector(`#seat-${p} .seat-name`)]);
    add(`hand ${p}`, [...document.querySelectorAll(`#hand-${p} .card`)]);
  }
  add('piles', [...document.querySelectorAll('#draw-slot > *, #discard-slot > *')]);
  add('reshuffles', [document.getElementById('reshuffle-label')].filter(el => el.textContent));
  add('status', [document.getElementById('status')]);
  add('coach', [document.getElementById('coach')]);   // (the tutorial's box, in place of the status line)

  const TOLERANCE = 1;                                // pixels: rounding is not an overlap
  const problems = [];
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
    if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOLERANCE &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOLERANCE) problems.push(`${a.name} over ${b.name}`);
  }));
  const table = document.getElementById('table').getBoundingClientRect();
  for (const b of boxes) {
    if (b.left < table.left || b.right > table.right || b.top < table.top || b.bottom > table.bottom) problems.push(`${b.name} off the table`);
  }
  for (const id of ['sort-btn', 'close-btn', 'undo-btn']) {
    if (document.getElementById(id).hidden) continue;            // (Undo, in the tutorial)
    const r = document.getElementById(id).getBoundingClientRect();
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) problems.push(`${id} off the screen`);
    if (r.left < table.right && r.right > table.left && r.top < table.bottom && r.bottom > table.top) problems.push(`${id} over the table`);
  }
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) problems.push('scrolls sideways');
  // Sort and Close stay where they are when Undo turns on or off
  const undo = document.getElementById('undo-btn'), wasOff = undo.disabled;
  const places = off => { undo.disabled = off; return ['sort-btn', 'close-btn'].map(id => {
    const r = document.getElementById(id).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].join(); }).join(); };
  if (places(true) !== places(false)) problems.push('Undo moves the other buttons');
  undo.disabled = wasOff;
  return problems;
}

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  for (const [name, width, height, touch] of SIZES) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
    await page.goto(GAME_URL);
    await page.evaluate(() => answerTutorialOffer());
    for (const lang of ['en', 'es']) {
      for (const cpus of [1, 2, 3]) {
        await page.evaluate(([l, n]) => {
          setLanguage(l);
          state.maxReshuffles = 2;
          newGame(n);
          clearTimeout(state.timer);                  // no CPU move behind the test's back
          state.currentPlayer = 0;
        }, [lang, cpus]);
        const problems = [];
        for (const [moment, setUp] of Object.entries(MOMENTS)) {
          await page.evaluate(`(${setUp})(); render();`);
          problems.push(...(await page.evaluate(measure)).map(p => `${moment}: ${p}`));
          const file = `layout-${name.replace(/ /g, '-')}-${lang}-${cpus}-${moment}.png`;
          await page.screenshot({ path: path.join(OUT, file) });
        }
        check(problems.length === 0, `${name} (${width}x${height}) ${lang}, ${cpus} CPU(s)${problems.length ? ': ' + problems.join('; ') : ''}`);
      }
      // The tutorial's longest texts take more room than the status line. The page may then scroll
      // on a small screen, so here only the table counts, not where the buttons are.
      await page.evaluate(() => startTutorial());
      const problems = [];
      for (let step = 1; step <= 3; step++) {
        problems.push(...(await page.evaluate(measure)).filter(p => !p.includes('-btn')).map(p => `step ${step}: ${p}`));
        await page.screenshot({ path: path.join(OUT, `layout-${name.replace(/ /g, '-')}-${lang}-tutorial-${step}.png`) });
        await page.evaluate(() => tutorialNext());
      }
      check(problems.length === 0, `${name} (${width}x${height}) ${lang}, tutorial${problems.length ? ': ' + problems.join('; ') : ''}`);
      await page.evaluate(() => endTutorial());
    }
    await context.close();
  }
  await browser.close();
  finish();
})();
