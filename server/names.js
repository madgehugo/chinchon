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
   well-known example is the town of Scunthorpe). So names are looked at word by
   word, never with the words run together (that would refuse "Mari Conchi"), and
   there are two lists:
     - INSIDE: refused wherever they are in a word. Only for what no ordinary name contains.
     - WHOLE: refused only as a whole word ("puta", but not "Diputada").
   What gets through can be reported and hidden by the other players (ui_online.js),
   and the host can remove the player. Words that are also common names or harmless
   somewhere ("Dick", "Negro") are left out on purpose.
   ========================================================= */

const MAX_NAME = 16;                         // characters in a nickname

const INSIDE = ["fuck", "nigger", "nigga", "faggot", "bullshit", "asshole", "bitch", "whore", "hitler", "pedofil", "pedophil",
                "gilipoll", "mierda", "hijoputa", "hijodeputa", "follamadre", "chingatumadre"];
const WHOLE = ["shit", "shits", "shitty", "shithead", "cunt", "cunts", "cock", "cocks", "dickhead", "slut", "sluts", "nazi", "nazis", "kkk",
               "porn", "porno", "rapist", "fag", "fags", "wanker", "wankers", "twat", "twats", "pussy",
               "puta", "putas", "puto", "putos", "putita", "putada", "polla", "pollas", "coño", "verga", "culo", "joder", "zorra", "zorras",
               "maricon", "maricona", "maricones", "mariconazo", "marica", "maricas",       // (not inside words: Mariconchi)
               "cabron", "cabrona", "cabrones", "cabronas", "cabronazo", "cabroncete",      // (not inside words: the surname Cabronero)
               "pendejo", "pendeja", "pendejos", "pendejas", "chinga", "chingada", "sudaca", "sudacas",
               "violador", "subnormal", "follar"];
// Digits that stand for letters ("m1erda"), and Cyrillic letters that look just like ours
const LOOKALIKES = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t",
                     "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "к": "k", "і": "i" };

// A nickname as it may be shown to others: letters (any alphabet), digits, spaces and . _ -
// only, at most MAX_NAME characters. Returns null if nothing is left.
// (\p{L} = any letter, \p{M} = accents written as separate marks, \p{N} = any digit;
// Array.from splits by character, so an emoji or accented letter is never cut in half.)
function cleanName(name) {
  if (typeof name !== "string") return null;
  const clean = name.normalize("NFC").replace(/[^\p{L}\p{M}\p{N} ._-]/gu, "").replace(/\s+/g, " ").trim();
  return Array.from(clean).slice(0, MAX_NAME).join("").trim() || null;
}

// The plain form in which words are compared: small letters without accents ("Cabrón" -> "cabron"), but
// with their ñ, because "cono" is only a cone. NFKD takes an accented letter apart into the letter and its
// mark, and \p{M} then removes the marks. (It also turns full-width and other fancy letters into ordinary ones.)
const plain = text => Array.from(text.normalize("NFC").toLowerCase(),
  letter => letter === "ñ" ? letter : letter.normalize("NFKD").replace(/\p{M}/gu, "")).join("");

// The words of a name, as strings to look up. One word can give several: "pu.ta" gives "pu", "ta" and "puta".
function wordsOf(name) {
  const words = [];
  // Single letters in a row count as one word: "p u t a" (the lookarounds (?<!...) and (?!...) say: no letter next to it)
  const text = plain(name).replace(/(?<![\p{L}\p{N}])[\p{L}\p{N}](?:[ ._-]+[\p{L}\p{N}](?![\p{L}\p{N}]))+/gu,
    run => run.replace(/[ ._-]+/g, ""));
  for (const word of text.split(" ")) words.push(...word.split(/[._-]+/), word.replace(/[._-]+/g, ""));
  return words.filter(Boolean);
}

// Other ways to read a word: digits as letters or as decoration ("m1erda", "puta1"), and letters typed more often than needed
function readings(word) {
  const swap = text => text.replace(/[013457аеорсухкі]/g, sign => LOOKALIKES[sign]);
  const spelled = [swap(word), swap(word.replace(/^\p{N}+|\p{N}+$/gu, ""))];
  return spelled.flatMap(text => [text,
    text.replace(/(.)\1{2,}/gu, "$1$1"),       // "niggger" -> "nigger"
    text.replace(/(.)\1{2,}/gu, "$1"),         // "shittty" -> "shity", "fuuuck" -> "fuck"
    text.replace(/(.)\1+/gu, "$1")]);          // "fuuck" -> "fuck"
}

// Does this (clean) nickname hold a word of the lists?
function isRude(name) {
  const parts = wordsOf(name);
  return parts.some(part => readings(part).some(text =>
    WHOLE.includes(text) || INSIDE.some(word => text.includes(word))));
}

module.exports = { cleanName, isRude, MAX_NAME };
