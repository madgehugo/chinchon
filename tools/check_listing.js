"use strict";

/* =========================================================
   tools/check_listing.js: are the store texts short enough?
   ---------------------------------------------------------
   Usage:  node tools/check_listing.js
   Reads app/store/listing.md. A heading such as "### Name (30)" says how many characters the
   text below it may have. Exits with an error code if one is too long or holds a word that
   the stores refuse in a listing.
   ========================================================= */
const fs = require("fs");
const path = require("path");

const text = fs.readFileSync(path.join(__dirname, "..", "app", "store", "listing.md"), "utf8");
const REFUSED = /\b(best|number one|#1|top|sale|discount|mejor|número uno|oferta|descuento)\b/i;
let failed = false;

for (const language of text.split(/^## /m).slice(1)) {
  const name = language.split("\n")[0];
  for (const part of language.split(/^### /m).slice(1)) {
    const [heading, ...lines] = part.split("\n");
    const limit = Number(heading.match(/\((\d+)\)$/)[1]), content = lines.join("\n").trim();
    // Characters (Array.from: an emoji counts as one), but bytes for the keywords, where an accented letter may count as two
    const length = heading.startsWith("Keywords") ? Buffer.byteLength(content) : Array.from(content.normalize("NFC")).length;
    const refused = content.match(REFUSED);
    const ok = length > 0 && length <= limit && !refused;
    if (!ok) failed = true;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${heading} has ${length}${refused ? `, and holds "${refused[0]}"` : ""}`);
  }
}
process.exit(failed ? 1 : 0);
