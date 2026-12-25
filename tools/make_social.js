"use strict";

/* =========================================================
   tools/make_social.js: draw the link-preview picture and Google Play's banner
   ---------------------------------------------------------
   Usage:  node tools/make_social.js
   Opens each page below in a headless browser at the picture's size and takes a screenshot.
   Run it again after changing one of the pages, and commit the PNGs. Needs Playwright.
   ========================================================= */
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
// [page (with what follows the ? in its address), picture, width, height]
const PICTURES = [
  ["social.html",              "icons/social.png",        1200, 630],   // the size chat apps and social sites expect
  ["app/store/banner.html",    "app/store/banner-en.png", 1024, 500],   // Google Play's "feature graphic"
  ["app/store/banner.html?es", "app/store/banner-es.png", 1024, 500],
];

(async () => {
  const browser = await chromium.launch();
  for (const [source, picture, width, height] of PICTURES) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto("file://" + path.join(ROOT, source));
    await page.screenshot({ path: path.join(ROOT, picture) });
    await page.close();
    console.log(`wrote ${picture} (${width}x${height})`);
  }
  await browser.close();
})();
