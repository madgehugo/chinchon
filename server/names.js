"use strict";

/* =========================================================
   server/names.js: nicknames that other people can be shown
   ---------------------------------------------------------
   A nickname is the only text a player can show to others online, so this is
   the one place that looks at what it says. cleanName() decides which
   characters it may have, and isRude() whether it holds a word that is an insult
   or obscene in English or Spanish. The app stores ask for such a filter in any
   app where people can type something that others read.

   No list catches everything, and a strict one refuses innocent names (the
   well-known example is the town of Scunthorpe). So there are two lists:
     - ANYWHERE: refused wherever they are, also inside a longer word. Only words
       that no ordinary name or word contains.
     - WHOLE: refused only as a word of their own ("puta", but not "Diputada").
   What gets through can be reported and hidden by the other players (ui_online.js),
   and the host can remove the player. Words that are also common names or harmless
   somewhere ("Dick", "Negro") are left out on purpose.
   ========================================================= */

const MAX_NAME = 16;                         // characters in a nickname

const ANYWHERE = ["fuck", "nigger", "nigga", "faggot", "bullshit", "asshole", "bitch", "whore", "hitler", "pedofil", "pedophil",
                  "gilipoll", "mierda", "hijoputa", "hijodeputa", "maricon", "cabron", "follamadre", "chingatumadre"];
const WHOLE = ["shit", "cunt", "cock", "slut", "nazi", "nazis", "kkk", "porn", "porno", "rapist", "fag", "fags", "wanker", "twat", "pussy",
               "puta", "putas", "puto", "putos", "putita", "putada", "polla", "pollas", "coño", "verga", "culo", "joder", "zorra", "pendejo", "pendeja",
               "chinga", "chingada", "marica", "maricas", "sudaca", "sudacas", "violador", "subnormal", "follar"];
// Digits and signs that stand for letters ("m1erda")
const LOOKALIKES = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t" };

// A nickname as it may be shown to others: letters (any alphabet), digits, spaces and . _ -
// only, at most MAX_NAME characters. Returns null if nothing is left.
// (\p{L} = any letter, \p{M} = accents written as separate marks, \p{N} = any digit;
// Array.from splits by character, so an emoji or accented letter is never cut in half.)
function cleanName(name) {
  if (typeof name !== "string") return null;
  const clean = name.normalize("NFC").replace(/[^\p{L}\p{M}\p{N} ._-]/gu, "").replace(/\s+/g, " ").trim();
  return Array.from(clean).slice(0, MAX_NAME).join("").trim() || null;
}

// The plain form in which words are compared: small letters without accents ("Cabrón" -> "cabron").
// NFKD takes an accented letter apart into the letter and its mark, and \p{M} then removes the marks.
// (It also turns full-width and other fancy letters into ordinary ones.) The same goes for the lists,
// so "coño" becomes "cono" there: see isRude for why that one is compared with its ñ.
const plain = text => text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

// Does this (clean) nickname hold a word of the lists?
function isRude(name) {
  // "coño" is the one word that needs its ñ: without it, it is a cone ("cono"), or ice cream
  if (/(^|[^\p{L}])coño([^\p{L}]|$)/iu.test(name.normalize("NFC"))) return true;
  const spelled = plain(name).replace(/[013457]/g, digit => LOOKALIKES[digit])
    .replace(/(.)\1{2,}/gu, "$1");                            // "fuuuuck" -> "fuck" (three or more of the same)
  const words = spelled.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // Letters with something between them, "p.u.t.a": single letters in a row count as one word
  const joined = spelled.replace(/(?<![\p{L}\p{N}])[\p{L}\p{N}](?:[ ._-]+[\p{L}\p{N}](?![\p{L}\p{N}]))+/gu,
    run => run.replace(/[ ._-]+/g, "")).split(/[^\p{L}\p{N}]+/u);
  const together = words.join("");                            // "hijo de puta" -> "hijodeputa"
  return ANYWHERE.some(word => together.includes(word)) ||
         WHOLE.some(word => word !== "coño" && (words.includes(word) || joined.includes(word)));
}

module.exports = { cleanName, isRude, MAX_NAME };
