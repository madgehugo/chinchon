"use strict";

/* =========================================================
   sw.js: the service worker, which lets the installed app open offline
   ---------------------------------------------------------
   A service worker is a script the browser runs apart from the page. Once
   start.js has registered it, every file the page asks for goes through the
   "fetch" handler below, which can answer from the network or from a cache
   (a store of saved responses the browser keeps for this site).

   Strategy: network first, cache as fallback. When online you always get the
   newest version of every file (so a new deploy shows up straight away, with
   no version number to bump); each good answer is also saved in the cache,
   and with no network the saved copy is used. The files are small, so asking
   the network first costs almost nothing.

   Two things that would spoil this:
     - The browser has a cache of its own (the "HTTP cache"), and the host may let it
       keep files for some minutes. After a deploy it could then mix a new index.html
       with old scripts, which may not work together. NEWEST below makes it ask the
       host each time whether its copy is still good (usually a short "yes").
     - A network that is there but does not answer (a train, a hotel's Wi-Fi) is no
       error, only silence. After NETWORK_WAIT_MS the saved copy is used. If that
       happens to the page itself, its scripts come from the saved copy too, so that
       all of them are of the same version.

   This file is not one of the page's <script> tags: it runs in its own
   separate scope, where `self` is the service worker (there is no `window`
   or `document` here).
   ========================================================= */

const CACHE_NAME = "chinchon";   // name of this site's cache
const NEWEST = { cache: "no-cache" };   // for fetch: check with the host before using the HTTP cache (despite its name, it may use it)
const NETWORK_WAIT_MS = 4000;    // how long the network may take to start answering before the saved copy is used
// Everything the page needs, saved as soon as the service worker is installed,
// so the game works offline even before every file has been fetched once.
// A new file that index.html loads must be added here too (tests/browser/pwa.js checks).
const APP_FILES = [
  "./",
  "index.html",
  "style.css",
  "rules.js", "i18n.js", "hand_values.js", "ai.js", "game.js", "run.js", "challenges.js", "native.js", "net.js", "tests.js", "sound.js", "tutorial.js", "ui.js", "record.js",
  "effects.js", "ui_score.js", "ui_online.js", "ui_feedback.js", "ui_home.js", "portraits.js", "ui_run.js", "achievements.js", "run_record.js", "ui_move.js", "native_copy.js", "start.js",
  "favicon.svg",
  "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
];

// Installed (the first visit, or sw.js changed): fill the cache.
// event.waitUntil(promise) tells the browser "not finished until this promise is";
// a promise is a value that arrives later, like a future in R or Python.
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_FILES.map(file => new Request(file, NEWEST)))));
  self.skipWaiting();            // take over now instead of after every tab is closed
});

// Active: remove caches with any other name (from an older version of this file),
// and start handling the pages that are already open.
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// The open pages that were started from the saved copy (their ids). It lives in memory only: if the
// browser stops this worker meanwhile, such a page just asks the network again.
const savedPages = new Set();

// The saved copy of a file. (ignoreSearch: "index.html?x" still finds "index.html")
const savedCopy = request => caches.match(request, { ignoreSearch: true });

// Save an answer, under its address without the "?..." part: a page opened from a room link
// (?room=K7QF) is the same page, and must replace the copy instead of adding another.
function saveCopy(request, response) {
  if (!response.ok) return;
  const copy = response.clone();       // a response can be read only once: one for the page, one for the cache
  caches.open(CACHE_NAME).then(cache => cache.put(request.url.split("?")[0], copy));
}

// Answer one request. (`async` functions return a promise; `await` waits for one inside them.)
async function answer(event) {
  const request = event.request;
  const isPage = request.mode === "navigate";      // the page itself, not a file it loads
  if (!isPage && savedPages.has(event.clientId)) {
    const saved = await savedCopy(request);
    if (saved) return saved;
  }

  const stop = new AbortController();              // (stop.abort() gives up on the request)
  const network = fetch(request.url, { ...NEWEST, signal: stop.signal }).then(response => {
    saveCopy(request, response);
    return response;
  });
  const waited = new Promise(done => setTimeout(done, NETWORK_WAIT_MS));   // resolves to undefined: no response
  try {
    const response = await Promise.race([network, waited]);                // whichever comes first
    if (response) return response;
  } catch (err) { /* no network: the saved copy, below */ }

  const saved = await savedCopy(request);
  if (!saved) return network;                      // nothing saved: wait for the network after all
  network.catch(() => { /* it failed after all; the page has its copy */ });
  if (isPage) {
    // Its scripts come from the saved copy too, so a newer page must not be saved next to them any more.
    // (A script that comes late is welcome: it is saved for next time.)
    stop.abort();
    if (event.resultingClientId) savedPages.add(event.resultingClientId);
  }
  return saved;
}

// The same answer, but with a label that says "ask again next time". Without it the browser also keeps
// scripts in the memory of a tab, for as long as the host allows, and would not even ask this worker.
function askAgain(response) {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-cache");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// Every request from the page. Only plain reads (GET) of this site's own files
// are handled; anything else goes to the network as usual.
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(answer(event).then(askAgain));
});
