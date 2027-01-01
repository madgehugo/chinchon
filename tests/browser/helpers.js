// Shared by the browser tests (needs Playwright; see README)
const path = require('path');
const os = require('os');
const fs = require('fs');

const GAME_URL = 'file://' + path.join(__dirname, '..', '..', 'index.html');   // the game, opened from disk
const OUT = process.argv[2] || os.tmpdir();                                // screenshots go here

// check(ok, label) prints "ok" or "FAIL" with the label; finish() prints a summary and
// exits with code 1 if any check failed or the page threw an error (`errors` collects
// those too: push to it from a page's 'pageerror' handler).
function makeChecker() {
  const errors = [];
  return {
    errors,
    check(ok, label) { console.log(ok ? 'ok  ' : 'FAIL', label); if (!ok) errors.push(label); },
    finish() {
      console.log(errors.length ? 'ERRORS: ' + errors.join('; ') : 'ERRORS: none');
      process.exit(errors.length ? 1 : 0);
    },
  };
}

// Some tests wait for the CPUs to play and hand the turn back to the human. In about 1
// game in 8 a CPU is dealt a hand it can close on its first turn, which ends the round,
// so the wait would time out. This stops the CPUs from closing.
// (`const STRATEGIES` only fixes the name; the objects inside it can still be changed, like a Python dict.)
const noCpuClose = page => page.evaluate(() => { for (const s of Object.values(STRATEGIES)) s.chooseClose = () => null; });

// Make CPU 1 close the round at once with a fixed hand (a run of oros and one of copas,
// leaving 2 + 12 points to choose from). Runs inside the page.
const cpu1Closes = page => page.evaluate(() => {
  const c = (value, suit) => ({ value, suit });
  state.hands[1] = [c(1,'oros'), c(2,'oros'), c(3,'oros'), c(4,'copas'), c(5,'copas'), c(6,'copas'), c(2,'bastos'), c(12,'espadas')];
  state.currentPlayer = 1; state.phase = 'discard';
  state.turns = 8;   // past the first lap, when closing is allowed
  closeRound(1, closeOptions(1)[0].index);
});

// Open the game and sit down at the table, the way a player does: the page opens on the title
// screen (ui_home.js), and New game there, then Classic, leads to a new game.
async function openTable(page, url = GAME_URL) {
  await page.goto(url);
  await newGameFromTitle(page);
}
async function newGameFromTitle(page) {
  await page.click('#home-new');
  await page.click('#mode-classic');
  await page.click('#home-start');
}
// Load the page again and go on with the game that was on the table
async function reloadTable(page) {
  await page.reload();
  await page.click('#home-continue');
}
// The same for a game that is over, which the title screen does not offer to continue: for the
// tests that check that nothing is counted twice when its last round is on the table again
async function reloadFinished(page) {
  await page.reload();
  await page.evaluate(() => { closeHome(); loadGame(); resumeTurn(); });
}

// Show the page as it is when installed on an iPhone with iOS 26 or later: with the strip at its top (#status-strip in
// style.css), which no other browser has. It takes the two conditions out of the style sheet on its way to the page. Call it before page.goto.
const asIphoneApp = page => page.route('**/style.css', route => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'style.css'), 'utf8');
  const open = css.replace('@media (display-mode: standalone)', '@media all').replace('@supports (-webkit-touch-callout: none)', '@supports (display: block)');
  return route.fulfill({ contentType: 'text/css', body: open });
});

// Clear records the way a player does, in the open Scores sheet: tick them in the list that Reset opens.
// `what`: "record", "achievements" or "challenges" (the data-reset of its line in index.html)
async function resetRecords(page, ...what) {
  await page.click('#reset-open');
  for (const one of what) await page.check(`#reset-box [data-reset="${one}"]`);
  await page.click('#reset-yes');
}

module.exports = { asIphoneApp, resetRecords, GAME_URL, OUT, makeChecker, noCpuClose, cpu1Closes, openTable, newGameFromTitle, reloadTable, reloadFinished };
