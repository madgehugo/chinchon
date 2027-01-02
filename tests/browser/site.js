// Browser test: the small site at chinchongame.app (site/), and links to rooms all the way into the game (needs
// Playwright; see README). Nothing goes over the internet: both addresses are answered from this computer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { OUT, makeChecker } = require('./helpers');

const ROOT = path.join(__dirname, '../..');
const SITE = 'https://chinchongame.app', GAME = 'https://madgehugo.github.io/chinchon/';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/json' };

(async () => {
  const { errors, check, finish } = makeChecker();
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'landing-')), 'site');
  execFileSync('node', [path.join(ROOT, 'tools/make_landing.js'), folder]);

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', serviceWorkers: 'block' });
  const answer = (route, from, name) => {
    const file = path.join(from, name);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'text/plain' });
  };
  await context.route('**/*', route => route.abort());
  await context.route(`${SITE}/**`, route => {
    const name = new URL(route.request().url()).pathname;
    return answer(route, folder, name.startsWith('/r/') ? 'room.html' : name === '/' ? 'index.html' : name);     // (as render.yaml says)
  });
  await context.route(`${GAME}**`, route => answer(route, ROOT, new URL(route.request().url()).pathname.slice('/chinchon/'.length) || 'index.html'));
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));

  // ---- Every page: fits a phone, and its links and pictures exist ----
  for (const name of ['', 'es.html', 'support.html', 'privacy.html', '404.html']) {
    await page.goto(`${SITE}/${name}`);
    const { wide, links, broken } = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth > window.innerWidth,
      links: [...document.querySelectorAll('a[href], link[rel=icon], link[rel=stylesheet]')].map(el => el.href),
      broken: [...document.images].filter(img => !img.naturalWidth).length,
    }));
    const dead = links.filter(link => link.startsWith(SITE)).map(link => new URL(link))
      .filter(({ pathname, hash }) => { const file = path.join(folder, pathname === '/' ? 'index.html' : pathname);
        return !fs.existsSync(file) || (hash && !fs.readFileSync(file, 'utf8').includes(`id="${hash.slice(1)}"`)); });
    check(!wide && !broken && !dead.length, `/${name} fits, and nothing it points to is missing ${dead.join(' ')}`);
    await page.screenshot({ path: `${OUT}/site-${name || 'index.html'}.png`, fullPage: true });
  }

  // ---- A link to a room, without the app: on to the game, with the code in the join form ----
  for (const link of ['/r/K7QF', '/r/k7qf/']) {
    await page.goto(SITE + link);
    await page.waitForURL(`${GAME}?room=K7QF`);
    await page.waitForSelector('#online-code:visible');
    check(await page.inputValue('#online-code') === 'K7QF', `${link} leads to the join form in the browser`);
  }
  check(await page.evaluate(() => { online.code = 'K7QF'; const link = roomLink(); online.code = null; return link; }) === `${SITE}/r/K7QF`, 'the published game shares links of the same kind');
  for (const link of ['/r/', '/r/K7', '/r/K7QF2', '/r/K7QF/x', '/r/%3Cb%3E1', '/r/K7Q%C3%B1']) {
    await page.goto(SITE + link);
    await page.waitForTimeout(100);
    check(page.url().startsWith(SITE) && await page.getAttribute('#go', 'href') === GAME && /not complete/.test(await page.textContent('#text')), `${link} is no link to a room, and says so`);
  }

  // ---- The same facts in different files ----
  const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
  const { appId } = JSON.parse(read('app/capacitor.config.json'));
  const ids = [...read('app/ios/App/App.xcodeproj/project.pbxproj').matchAll(/PRODUCT_BUNDLE_IDENTIFIER = (.*);/g)].map(m => m[1]);
  check(ids.length === 2 && ids.every(id => id === appId) && read('app/android/app/build.gradle').includes(`applicationId "${appId}"`), 'both apps have the id of capacitor.config.json');
  const apple = JSON.parse(fs.readFileSync(path.join(folder, '.well-known/apple-app-site-association'), 'utf8')).applinks.details[0];
  const teams = [...read('app/ios/App/App.xcodeproj/project.pbxproj').matchAll(/DEVELOPMENT_TEAM = (.*);/g)].map(m => m[1]);
  check(teams.length === 2 && teams.every(team => apple.appIDs.join() === `${team}.${appId}`) && apple.components[0]['/'] === '/r/*', 'the site lets the iPhone app of the same team open links to rooms, and nothing else');
  const host = new URL(SITE).host;
  check(read('app/ios/App/App/App.entitlements').includes(`applinks:${host}<`) && read('app/android/app/src/main/AndroidManifest.xml').includes(`android:host="${host}"`) &&
        read('net.js').includes(`LINK_SITE = "${SITE}/"`), 'both apps and the game know the address of the links');
  check(read('site/room.html').includes(`GAME = "${GAME}"`) && read('net.js').includes(`SITE_URL = "${GAME}"`), 'the page for links knows the address of the game');

  await browser.close();
  finish();
})();
