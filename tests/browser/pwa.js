// Browser test: installable app and offline play (needs Playwright; see README)
// Service workers do not run on file://, so unlike the other tests this one serves the
// game from a small web server on localhost (Node's built-in http module).
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { chromium } = require('playwright');
const { makeChecker, newGameFromTitle, asIphoneApp, GAME_URL } = require('./helpers');

const ROOT = path.join(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
                '.png': 'image/png', '.webmanifest': 'application/manifest+json' };   // Content-Type by extension

// Width and height of a PNG: they are stored at bytes 16-23 of the file
function pngSize(file) {
  const bytes = fs.readFileSync(file);
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

(async () => {
  const { errors, check, finish } = makeChecker();

  // 1. The manifest and its icons
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  check(manifest.display === 'standalone' && manifest.start_url === './', 'manifest: full-screen app starting at ./');
  for (const icon of manifest.icons) {
    const file = path.join(ROOT, icon.src);
    check(fs.existsSync(file) && pngSize(file) === icon.sizes, `manifest icon ${icon.src} exists at ${icon.sizes}`);
  }
  check(manifest.icons.some(i => i.purpose === 'maskable'), 'manifest has a maskable icon');
  check(pngSize(path.join(ROOT, 'icons', 'apple-touch-icon.png')) === '180x180', 'iOS icon is 180x180');
  // (what keeps the top of the installed app from being blurred. Only an iPhone or its simulator can show whether it does: docs/APPS.md)
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check(html.includes('name="apple-mobile-web-app-status-bar-style" content="default"') && html.includes('id="status-strip"'), 'iOS: the status bar is not see-through, and there is a strip behind it');

  // 2. Everything index.html loads is in the service worker's list, and every listed file exists.
  // (The list is read out of sw.js and evaluated, since sw.js cannot be require()d.)
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const appFiles = vm.runInNewContext(sw.match(/const APP_FILES = (\[[\s\S]*?\]);/)[1]);
  const loaded = [...html.matchAll(/<(?:link [^>]*href|script src)="([^"]+)"/g)].map(m => m[1]);
  const missing = loaded.filter(f => !appFiles.includes(f));
  check(missing.length === 0, `every file index.html loads is in APP_FILES in sw.js${missing.length ? ' (missing: ' + missing + ')' : ''}`);
  const absent = appFiles.filter(f => f !== './' && !fs.existsSync(path.join(ROOT, f)));
  check(absent.length === 0, `every file in APP_FILES exists${absent.length ? ' (absent: ' + absent + ')' : ''}`);

  // 3. Served over http: the service worker installs; a deploy reaches the page whole; and the game
  // opens on a network that never answers, and with the server gone.
  // Like GitHub Pages, this server lets the browser keep every file for 10 minutes (max-age).
  let deployed = 1;               // the "version" of index.html, game.js and ui.js: each is sent with a mark of it
  let silent = false;             // true: take every request and never answer
  const MARKED = { 'index.html': n => `\n<script>window.htmlVersion = ${n};<` + '/script>',
                   'game.js': n => `\nwindow.gameVersion = ${n};`, 'ui.js': n => `\nwindow.uiVersion = ${n};` };
  const server = http.createServer((req, res) => {
    if (silent) return;
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html');
    const file = path.join(ROOT, path.normalize(name));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
                         'Cache-Control': 'max-age=600' });
    const mark = MARKED[path.basename(file)];
    res.end(mark ? fs.readFileSync(file, 'utf8') + mark(deployed) : fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, 'localhost', resolve));   // port 0 = any free port
  const url = `http://localhost:${server.address().port}/`;

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
  check(true, 'the service worker installed and controls the page');
  const linked = await page.evaluate(() => document.querySelector('link[rel="manifest"]').href);
  check(linked === url + 'manifest.webmanifest', 'the page links the manifest');

  // A deploy: opening the game again must not mix new files with ones the browser kept
  const versions = () => page.evaluate(() => [window.htmlVersion, window.gameVersion, window.uiVersion].join(' '));
  check(await versions() === '1 1 1', '(the page has the first version)');
  deployed = 2;
  await page.goto('about:blank');
  await page.goto(url);
  check(await versions() === '2 2 2', 'after a deploy, the page and its scripts are all the new version');
  await page.waitForTimeout(500);                       // (the copies are saved just after the page has them)

  // A network that never answers (and a deploy meanwhile, to see where the files come from)
  deployed = 3;
  silent = true;
  await page.goto('about:blank');
  const before = Date.now();
  await page.goto(url + '?room=ABCD', { timeout: 20000 });
  const seconds = (Date.now() - before) / 1000;
  check(await page.isVisible('#home-title') && seconds < 10, `on a network that does not answer, the saved copy opens (after ${seconds.toFixed(1)} s)`);
  check(await versions() === '2 2 2', '...all of one version');
  silent = false;
  await page.goto('about:blank');
  await page.goto(url);
  check(await versions() === '3 3 3', '...and once the network is back, the newest one');
  deployed = 4;
  await page.reload();
  check(await versions() === '4 4 4', 'a reload after a deploy gets all of the new version too');
  await page.waitForTimeout(500);

  // Offline: stop the server (and drop its open connections), then open the game again
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await context.setOffline(true);
  await page.reload();
  check(await page.isVisible('#home-new'), 'the game opens offline');
  await newGameFromTitle(page);
  check((await page.locator('#hand-0 .card').count()) >= 7, '...and can be played');
  check(await page.evaluate(() => typeof runSelfTests === 'function' && document.getElementById('topbar') !== null),
        'all scripts and the page came from the offline copy');

  // 4. Installed on an iPhone: the strip that keeps iOS from blurring the top is there on every screen, and nowhere else
  const strip = where => where.evaluate(() => {
    const el = document.getElementById('status-strip'), box = el.getBoundingClientRect(), style = getComputedStyle(el);
    return style.display === 'block' && style.position === 'fixed' && box.top === 0 && box.width === innerWidth && box.height > 10 && /^rgb\(/.test(style.backgroundColor);     // (rgb, not rgba: solid)
  });
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await asIphoneApp(phone);
  await phone.goto(GAME_URL);
  const on = [await strip(phone)];                                              // the title screen,
  await phone.evaluate(() => { answerTutorialOffer(); startRun(0); });
  on.push(await phone.isVisible('#run') && await strip(phone));                 // the introduction of a rival,
  await phone.click('#run-go');
  on.push(await phone.isVisible('#table') && await strip(phone));               // and the table
  check(on.join() === 'true,true,true', `iPhone: a solid strip at the top of the title screen, the run screen and the table (${on})`);
  check(!(await page.isVisible('#status-strip')), '...and none in any other browser');

  await browser.close();
  finish();
})();
