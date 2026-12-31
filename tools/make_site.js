"use strict";

/* =========================================================
   tools/make_site.js: collect the files that the public site serves
   ---------------------------------------------------------
   Usage:  node tools/make_site.js [folder]      (default: _site/, git-ignored)
   GitHub runs this after the tests have passed (.github/workflows/test.yml) and publishes the
   folder on GitHub Pages. Nothing is changed or built: the files are copied as they are. The
   game's files are APP_FILES in sw.js, the list that offline play and the store apps use too,
   so a new game file has to be added in one place only. EXTRA_FILES is what the site needs
   besides them.
   ========================================================= */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "_site"));
const EXTRA_FILES = [
  "sw.js",               // the service worker itself
  "privacy.html",        // the stores link to it
  "icons/social.png",    // the picture of a shared link (og:image in index.html)
];

// The same way to read the list as in app/copy_web.js ("./" means the folder itself)
const found = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8").match(/const APP_FILES = (\[[\s\S]*?\]);/);
if (!found) throw new Error("APP_FILES not found in sw.js");
const files = [...vm.runInNewContext(found[1]).filter(f => f !== "./"), ...EXTRA_FILES];

// Only ever fill a new folder: a wrong argument must not delete anything
if (fs.existsSync(OUT)) throw new Error(`${OUT} exists already: remove it first`);
for (const f of files) {
  fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));      // (stops with an error if a file is missing)
}
console.log(`copied ${files.length} files into ${OUT}`);
