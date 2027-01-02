"use strict";

/* =========================================================
   tools/make_landing.js: collect the files of chinchongame.app
   ---------------------------------------------------------
   Usage:  node tools/make_landing.js [folder]      (default: _landing/, git-ignored)
   The small site around the game: its front page, support, privacy and the links to rooms. Render runs this
   after a push and publishes the folder (render.yaml). The game itself is another site (tools/make_site.js).
   Also writes the two files in which the site says which apps may open its links. Apple and Google fetch them
   from https://chinchongame.app/.well-known/, and they must name the same app as app/capacitor.config.json.
   ========================================================= */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "_landing"));
const APP_ID = JSON.parse(fs.readFileSync(path.join(ROOT, "app", "capacitor.config.json"), "utf8")).appId;

// Neither of these is a secret: they can be read from the published apps and from the two files.
// Apple: the ten letters and digits under Membership details at https://developer.apple.com/account
const APPLE_TEAM_ID = "AYV37Y9756";
// Google: the SHA-256 fingerprint of the key that signs the app on players' phones. That is Google's own ("App signing key
// certificate" in Play Console, under App signing), not the upload key. It exists once the first bundle was uploaded.
const ANDROID_FINGERPRINTS = [];

// [where it is in this repo, what it is called on the site]
const SHARED_FILES = [
  ["privacy.html", "privacy.html"],
  ["favicon.svg", "favicon.svg"],
  ["icons/social.png", "social.png"],
  ["docs/screenshots.jpg", "screenshots.jpg"],
];

// Only ever fill a new folder: a wrong argument must not delete anything
if (fs.existsSync(OUT)) throw new Error(`${OUT} exists already: remove it first`);
fs.cpSync(path.join(ROOT, "site"), OUT, { recursive: true });
for (const [from, to] of SHARED_FILES) fs.copyFileSync(path.join(ROOT, from), path.join(OUT, to));

// (a file with something missing in it would be worse than none: both companies remember what they read)
const wellKnown = {};
if (APPLE_TEAM_ID) {
  wellKnown["apple-app-site-association"] = {
    applinks: { details: [{ appIDs: [`${APPLE_TEAM_ID}.${APP_ID}`], components: [{ "/": "/r/*" }] }] },
  };
}
if (ANDROID_FINGERPRINTS.length) {
  wellKnown["assetlinks.json"] = [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: APP_ID, sha256_cert_fingerprints: ANDROID_FINGERPRINTS },
  }];
}
fs.mkdirSync(path.join(OUT, ".well-known"));
for (const [name, content] of Object.entries(wellKnown)) {
  fs.writeFileSync(path.join(OUT, ".well-known", name), JSON.stringify(content, null, 2) + "\n");
}
console.log(`wrote ${OUT}, with the links of: ${Object.keys(wellKnown).join(", ") || "no app yet"}`);
