/* =========================================================
   native.js: talking to the phone, in the App Store and Google Play apps
   ---------------------------------------------------------
   The store apps (app/ in this repo) run these same files inside a native shell
   called Capacitor, which defines `window.Capacitor` before any script here runs.
   In a browser it does not exist. (`window.Capacitor` rather than plain `Capacitor`:
   reading a global that was never defined is an error, a missing property is not.)

   What a web page cannot do by itself, such as opening Android's share menu, the
   shell offers as "plugins" (listed in app/package.json). Capacitor has a JavaScript
   library for them, but the functions it puts on window.Capacitor are enough, so the
   game still needs no library. Other files ask hasPlugin() first and have something
   else to do when the answer is no, so that everything works in a browser too.
   ========================================================= */

"use strict";

const NATIVE_APP = Boolean(window.Capacitor);

// Does the app have this plugin? (PluginHeaders lists the ones that are built in)
function hasPlugin(name) {
  return NATIVE_APP && (window.Capacitor.PluginHeaders || []).some(plugin => plugin.name === name);
}

// Call a function of a plugin, e.g. callPlugin("Share", "share", { url }). Returns a promise (a value that
// arrives later), which fails if the phone could not do it.
function callPlugin(plugin, method, options = {}) {
  return window.Capacitor.nativePromise(plugin, method, options);
}
