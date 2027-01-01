// Browser test: the table fits the screen (needs Playwright; see README). At phone, tablet and
// desktop sizes, with 1 to 3 CPUs and in both languages: nothing on the table covers anything
// else, the play buttons are inside the window, and nothing scrolls sideways. The same for the title screen
// and for the screens of a run ("Abuela Takes No Prisoners") at their fullest.
// `node tests/browser/layout.js <dir>` also saves a picture of every case in <dir>. Without <dir> it takes none:
// there are about a thousand, and they take twenty times as long as the checks themselves.
const { chromium } = require('playwright');
const path = require('path');
const { OUT, makeChecker, GAME_URL, asIphoneApp } = require('./helpers');

const picture = async (page, file) => { if (process.argv[2]) await page.screenshot({ path: path.join(OUT, file) }); };

// [name, width, height, touch screen?, installed on an iPhone?]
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
  ['installed iPhone SE', 375, 647, true, true],     // (true: with the strip that only the installed app on an iPhone has)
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
  const charmButtons = [...document.querySelectorAll('#charm-btns button')].map(el => el.id);
  for (const id of ['sort-btn', 'close-btn', 'undo-btn', ...charmButtons, 'next-btn', 'results-btn', 'skip-btn']) {
    const r = document.getElementById(id).getBoundingClientRect();
    if (r.width === 0) continue;       // hidden (Undo in the tutorial and in a run, the charms anywhere else, Skip until you are out)
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) problems.push(`${id} off the screen`);
    if (r.left < table.right && r.right > table.left && r.top < table.bottom && r.bottom > table.top) problems.push(`${id} over the table`);
  }
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) problems.push('scrolls sideways');
  // Sort and Close stay where they are when Undo (in a run: the button of a charm) turns on or off
  const undo = document.querySelector(state.run ? '#charm-btns button:not([hidden])' : '#undo-btn'), wasOff = undo.disabled;
  const places = off => { undo.disabled = off; return ['sort-btn', 'close-btn'].map(id => {
    const r = document.getElementById(id).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].join(); }).join(); };
  if (places(true) !== places(false)) problems.push(`${undo.id} moves the other buttons`);
  undo.disabled = wasOff;
  return problems;
}

// Runs in the page: what overlaps or sticks out on the title screen (`step`: "title", or a later step),
// or on the screen of a run (`step`: "runScreen")
function measureHome(step) {
  const root = step === 'runScreen' ? '#run' : '#home';
  const problems = [];
  const boxes = [...document.querySelectorAll(`${root} :is(button, h1, h2, h3, p, .home-chosen), #tutorial-offer`)]
    .filter(el => el.offsetParent !== null)                       // (null: it is hidden)
    .map(el => ({ el, name: el.id || el.className || el.tagName, box: el.getBoundingClientRect() }));
  const home = document.querySelector(root).getBoundingClientRect();
  boxes.forEach((a, i) => {
    if (a.box.left < home.left || a.box.right > home.right || a.box.top < home.top || a.box.bottom > home.bottom) problems.push(`${a.name} off the felt`);
    if (a.box.top < 0 || a.box.bottom > innerHeight) problems.push(`${a.name} off the screen`);
    if (a.el.tagName === 'BUTTON' && a.el.scrollWidth > a.el.clientWidth + 1) problems.push(`${a.name}: words too wide`);
    boxes.slice(i + 1).forEach(b => {
      if (a.el.contains(b.el)) return;
      if (Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 &&
          Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1) problems.push(`${a.name} over ${b.name}`);
    });
  });
  const fan = [...document.querySelectorAll('#home-fan .card')].map(el => el.getBoundingClientRect()).filter(r => r.width > 0);
  if (step === 'title' && (fan.length !== 4 || fan.some(r => r.left < home.left || r.right > home.right || r.top < home.top))) problems.push('the fan of cards does not fit');
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) problems.push('scrolls sideways');
  return problems;
}

(async () => {
  const browser = await chromium.launch();
  const { errors, check, finish } = makeChecker();
  for (const [name, width, height, touch, installed] of SIZES) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
    const page = await context.newPage();
    // WIDE_FONT=1 node tests/browser/layout.js: with a font as wide as those of Android and Linux (as on GitHub's
    // computers), where everything takes more lines than on a Mac. An init script runs before the page's own.
    if (process.env.WIDE_FONT) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.setProperty('--font', 'Verdana, "DejaVu Sans", sans-serif');
      document.documentElement.style.setProperty('--font-serif', '"DejaVu Serif", Georgia, serif');
    }));
    page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
    if (installed) await asIphoneApp(page);
    await page.goto(GAME_URL);
    // The title screen at its fullest: on a first visit, with a game to continue, and from an online room
    const homeProblems = async (lang, moment, step = 'title') => {
      await page.evaluate(l => setLanguage(l), lang);
      await picture(page, `layout-${name.replace(/ /g, '-')}-${lang}-home-${moment}.png`);
      return (await page.evaluate(measureHome, step)).map(p => `${moment}: ${p}`);
    };
    const report = (lang, problems) =>
      check(problems.length === 0, `${name} (${width}x${height}) ${lang}, title screen${problems.length ? ': ' + problems.join('; ') : ''}`);
    const found = { en: [], es: [] };
    for (const lang of ['en', 'es']) found[lang].push(...await homeProblems(lang, 'first'));
    await page.evaluate(() => { answerTutorialOffer(); closeHome(); newGame(1); act('draw', 'deck'); leaveTable(); });
    for (const lang of ['en', 'es']) {
      found[lang].push(...await homeProblems(lang, 'back'));
      await page.evaluate(() => { online.code = 'WXYZ'; online.resting = true; render(); });      // (nothing is really connected)
      found[lang].push(...await homeProblems(lang, 'room'));
      await page.evaluate(() => { online.code = null; online.resting = false; home.optionsOpen = false; showStep('classic'); });
      found[lang].push(...await homeProblems(lang, 'classic', 'classic'));
      await page.evaluate(() => { homeBack(); homeBack(); });
      report(lang, found[lang]);
    }
    await page.evaluate(() => startClassic());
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
          await picture(page, file);
        }
        if (cpus > 1) {                               // you are out, and the CPUs play on: Skip to the end
          await page.evaluate(() => {
            state.inGame[0] = false; state.outRound[0] = 1; state.totals[0] = 104;
            startRound(); clearTimeout(state.timer);
          });
          problems.push(...(await page.evaluate(measure)).map(p => `out: ${p}`));
          if (!(await page.isVisible('#skip-btn'))) problems.push('out: no Skip button');
          await picture(page, `layout-${name.replace(/ /g, '-')}-${lang}-${cpus}-out.png`);
          await page.evaluate(() => { state.phase = 'roundOver'; render(); });       // (after a round, with its results hidden)
          problems.push(...(await page.evaluate(measure)).map(p => `out, round over: ${p}`));
          await picture(page, `layout-${name.replace(/ /g, '-')}-${lang}-${cpus}-outover.png`);
        }
        check(problems.length === 0, `${name} (${width}x${height}) ${lang}, ${cpus} CPU(s)${problems.length ? ': ' + problems.join('; ') : ''}`);
      }
      // The tutorial's longest texts take more room than the status line. The page may then scroll
      // on a small screen, so here only the table counts, not where the buttons are.
      await page.evaluate(() => startTutorial());
      const problems = [];
      for (let step = 1; step <= 3; step++) {
        problems.push(...(await page.evaluate(measure)).filter(p => !p.includes('-btn')).map(p => `step ${step}: ${p}`));
        await picture(page, `layout-${name.replace(/ /g, '-')}-${lang}-tutorial-${step}.png`);
        await page.evaluate(() => tutorialNext());
      }
      check(problems.length === 0, `${name} (${width}x${height}) ${lang}, tutorial${problems.length ? ': ' + problems.join('; ') : ''}`);
      await page.evaluate(() => endTutorial());
    }
    // A run at its fullest: five charms, one of them Second Look with its button, against La Abuela, with the two
    // rules that have the longest texts
    await page.evaluate(() => {
      state.showHints = false;
      newRun(1);
      state.run.table = 6;
      state.run.learned = ['cura', 'maestro'];
      state.run.charms = ['luckySeven', 'earlyBird', 'lightFigures', 'cleanSweep', 'secondLook'];
      dealTable();
      clearTimeout(state.timer);
    });
    for (const lang of ['en', 'es']) {
      const problems = [];
      const look = async (moment, step, setUp) => {
        await page.evaluate(`setLanguage('${lang}'); (${setUp})(); render();`);
        problems.push(...(await page.evaluate(step ? measureHome : measure, step)).map(p => `${moment}: ${p}`));
        await picture(page, `layout-${name.replace(/ /g, '-')}-${lang}-run-${moment}.png`);
      };
      await look('rival', 'runScreen', () => { state.run.phase = 'rival'; });
      // (the first rival, with the switch for Grudge and its explanation; a rule of two rivals takes the most room)
      // Under it the two challenges to try with the longest texts.
      await look('first', 'runScreen', () => {
        runRecord.grudgeKnown = false;
        challengesDone.done = Object.fromEntries(Object.keys(CHALLENGES).filter(id => !['pot', 'stickyFingers'].includes(id)).map(id => [id, '2026-12-31']));
        Object.assign(state.run, { table: 1, grudgeOpen: true, grudges: 0, second: ['cura', 'cura', 'cura', 'cura', 'cura'], charmsWere: state.run.charms, charms: [] });
      });
      // (the same for whoever played before charms had to be earned: a note about that, and no Grudge yet)
      await look('returning', 'runScreen', () => { challengesDone.tellEarned = true; Object.assign(state.run, { grudgeOpen: false, grudges: null, poolWas: state.run.pool, pool: STARTING_CHARMS }); });
      if (!(await page.isVisible('#run-earned')) || await page.locator('#run-tips-list li').count() !== 2) problems.push('no note, or no challenges to try');
      await page.evaluate(() => {
        challengesDone.tellEarned = false; challengesDone.done = {};
        Object.assign(state.run, { table: 6, second: null, charms: state.run.charmsWere, pool: state.run.poolWas }); delete state.run.charmsWere; delete state.run.poolWas;
      });
      for (const [moment, setUp] of Object.entries(MOMENTS).slice(0, 2)) {
        await look(moment, null, `() => { state.run.phase = 'playing'; (${setUp})(); }`);
      }
      await page.evaluate(() => { state.hands[0].length = 7; state.lastDrawn = null; });      // (as before MOMENTS.discard)
      // The charms that are moves: two of them, and five with the longest names; and the panel of Rummage
      for (const charms of [['freshHand', 'stickyFingers'], ['stickyFingers', 'switcheroo', 'rummage', 'secondLook', 'peephole']]) {
        await look(`moves${charms.length}`, null, `() => {
          const own = state.seatRules[0], had = state.run.charms;
          state.run.charms = ${JSON.stringify(charms)};
          state.seatRules = runRules(state.run.charms, currentRival().rules);
          state.phase = 'draw'; state.stakes = 2; state.skipNext = true;
          setStatus(msg('msg.asleep', { who: 1 }), msg('msg.turn', { who: 0 }));
        }`);
      }
      // The Pot, which is about to grow from 9 to 12, with four charms that are moves (the most room under your name)
      await look('pot', null, `() => {
        state.run.charms = ['pot', 'stickyFingers', 'switcheroo', 'rummage', 'secondLook'];
        state.seatRules = runRules(state.run.charms, currentRival().rules);
        state.handWas = state.hands[0];
        state.hands[0] = [1, 2, 3].map(value => ({ value, suit: 'oros' })).concat([4, 5, 6].map(value => ({ value, suit: 'copas' })), { value: 2, suit: 'bastos' }, { value: 12, suit: 'espadas' });
        state.phase = 'discard'; state.stakes = 1; state.turns = 8; state.pots[0] = 9;
        setStatus(msg('msg.drewDeck', { who: 0 }));
      }`);
      if (!(await page.textContent('#seat-0 .pot-count')).includes('9→12')) problems.push('no pot under your name');
      await page.evaluate(() => { state.hands[0] = state.handWas; delete state.handWas; state.pots[0] = 0; state.phase = 'draw'; });
      await page.evaluate(() => {
        state.discardPile.push(...state.drawPile.splice(0, 6)); runView.digging = true; render();
      });
      problems.push(...await page.evaluate(() => {
        const panel = document.querySelector('#dig .panel').getBoundingClientRect();
        return panel.top < 0 || panel.bottom > innerHeight || panel.left < 0 || panel.right > innerWidth ? ['the Rummage panel does not fit'] : [];
      }));
      await picture(page, `layout-${name.replace(/ /g, '-')}-${lang}-run-dig.png`);
      await page.evaluate(() => {
        runView.digging = false; state.drawPile.push(...state.discardPile.splice(1)); state.stakes = 1; state.skipNext = false;
        state.run.charms = ['luckySeven', 'earlyBird', 'lightFigures', 'cleanSweep', 'secondLook'];
        state.seatRules = runRules(state.run.charms, currentRival().rules);
      });
      // La Abuela at her strictest, with one charm less for you and three rules
      const strictest = `state.run.level = 5; state.run.learned = ['cura', 'maestro', 'farmaceutica']; state.run.second = ['cura', 'cura', 'cura', 'cura', 'maestro'];`;
      const usual = `state.run.level = 0; state.run.learned = ['cura', 'maestro']; state.run.second = state.run.confiscated = null;`;
      await look('strict-rival', 'runScreen', `() => { ${strictest} state.run.confiscated = 'secondLook'; state.run.phase = 'rival'; }`);
      await look('strict-table', null, `() => { state.run.phase = 'playing'; }`);
      // The tip about the speed, with a tough rival, four charms and the longest rule
      await look('speed', 'runScreen', `() => {
        runRecord.rivals = { primo: { won: 4, lost: 0, last: 'won' } }; saveStore(RUN_RECORD_KEY, runRecord);      // (render() reads it again)
        state.run.confiscatedWas = state.run.confiscated; state.run.charmsWere = state.run.charms; state.run.learned = [];
        Object.assign(state.run, { table: 5, charms: state.run.charms.slice(0, 4), confiscated: null, phase: 'rival' });
      }`);
      if (!(await page.isVisible('#run-speed-tip'))) problems.push('no tip about the speed');
      await page.evaluate(() => {
        runRecord.rivals = {}; saveStore(RUN_RECORD_KEY, runRecord);
        Object.assign(state.run, { table: 6, charms: state.run.charmsWere, confiscated: state.run.confiscatedWas }); delete state.run.charmsWere; delete state.run.confiscatedWas;
      });
      // ...with the rules of the two animals: their texts, a theft on show, and a guarded discard
      await look('animals-rival', 'runScreen', `() => { ${strictest} state.run.learned = ['chihuahua', 'mapache', 'cura']; state.run.phase = 'rival'; }`);
      await look('animals-theft', null, `() => {
        state.run.phase = 'playing'; state.was = { player: state.currentPlayer, rules: state.seatRules };
        state.seatRules = runRules(state.run.charms, currentRival().rules);
        state.currentPlayer = 1; state.phase = 'draw'; stealCard(1); showTheft(); clearTimeout(state.timer);
      }`);
      if (!(await page.isVisible('#theft'))) problems.push('no theft on show');
      problems.push(...await page.evaluate(() => {
        const box = document.getElementById('theft').getBoundingClientRect();
        return [...document.querySelectorAll('#theft .card, #theft span')].some(el => { const r = el.getBoundingClientRect(); return r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom; }) ? ['the theft does not fit in its box'] : [];
      }));
      await look('animals-guard', null, `() => {
        state.currentPlayer = 0; state.guarded[1] = [cardKey(topDiscard())]; setStatus(msg('msg.guarded', { who: 1 }));
      }`);
      if (!(await page.isVisible('#discard-slot .paw'))) problems.push('no paw on the guarded card');
      await page.evaluate(() => { state.currentPlayer = state.was.player; state.seatRules = state.was.rules; delete state.was; state.guarded[1] = []; state.run.theft = null; });
      await page.evaluate(`${usual} state.run.phase = 'playing';`);
      // (table 5 has the fullest choice: four charms owned, three on offer)
      await look('charm', 'runScreen', () => {
        Object.assign(state.run, { phase: 'charm', table: 5, charms: state.run.charms.slice(0, 4), offer: ['stickyFingers', 'freshHand', 'pot'] });      // (the longest texts)
        state.roundResult = { closer: null, chinchon: false };     // (how the last round ended: the achievements look at it)
        state.run.grudges = 2;                                     // (with a button to spend one)
        runView.movedOn = true;
      });
      // ...and with two charms that each complete a pair
      await look('pairs', 'runScreen', () => {
        Object.assign(state.run, { charms: ['luckySeven', 'earlyBird', 'lightFigures', 'cleanSweep'], offer: ['freshHand', 'openDoor', 'pot'] });
      });
      await look('strict-pairs', 'runScreen', `() => { ${strictest} state.run.offer = ['freshHand', 'openDoor']; }`);
      await page.evaluate(usual);
      // (at the end, three rewards for the next run)
      await look('lost', 'runScreen', () => {
        challengesDone.done = { grudge: '2026-12-31', littleChinchon: '2026-12-31', stickyFingers: '2026-12-31' };
        state.run.grudgeOpen = false; state.run.pool = [...STARTING_CHARMS, 'lightFigures', 'cleanSweep'];
        challengesDone.done.lightFigures = challengesDone.done.cleanSweep = '2026-12-31';
        Object.assign(state.run, { phase: 'lost', table: 6, charms: [...state.run.charms.slice(0, 4), 'secondLook'], offer: null });
      });

      await page.evaluate(() => { state.run.phase = 'won'; state.run.grudges = null; runRecord.wins = 1; });
      await look('won', 'runScreen', () => {});
      if (!(await page.isVisible('#run-rewards'))) problems.push('no rewards at the end of the run');
      await page.evaluate(() => { runView.movedOn = false; state.run.phase = 'rival'; state.roundResult = null; state.run.pool = charmIds(); challengesDone.done = {}; });
      check(problems.length === 0, `${name} (${width}x${height}) ${lang}, a run${problems.length ? ': ' + problems.join('; ') : ''}`);
    }
    // ...and the title screen with a run to continue, and its other steps
    await page.goto(GAME_URL);
    for (const lang of ['en', 'es']) {
      const problems = [];
      await page.evaluate(() => { closeHome(); newRun(1); startTable(); leaveTable(); });
      for (const step of ['title', 'modes', 'run']) {
        await page.evaluate(step => showStep(step), step);
        problems.push(...await homeProblems(lang, `runs-${step}`, step));
      }
      // (all levels open, the strictest chosen: the longest list)
      await page.evaluate(() => { runRecord.unlocked = runRecord.level = 5; runRecord.grudgeKnown = false; challengesDone.done.grudge = '2026-12-31'; localStorage.setItem(RUN_RECORD_KEY, JSON.stringify(runRecord)); });
      problems.push(...await homeProblems(lang, 'runs-levels', 'run'));
      await page.evaluate(() => { runRecord.unlocked = runRecord.level = 0; localStorage.setItem(RUN_RECORD_KEY, JSON.stringify(runRecord)); });
      check(problems.length === 0, `${name} (${width}x${height}) ${lang}, title screen with a run${problems.length ? ': ' + problems.join('; ') : ''}`);
    }
    await context.close();
  }
  await browser.close();
  finish();
})();
