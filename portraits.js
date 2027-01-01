/* =========================================================
   portraits.js: the faces of the rivals in "Abuela Takes No Prisoners", as pixel art
   ---------------------------------------------------------
   There are no picture files: every portrait is text. A picture is 24 rows of 24 characters, each
   character is one pixel, and a palette says which colour a letter stands for ("." is see-through).
   Look at one of them below from a little distance and you can see the hat or the hair.

   A portrait is built up in layers, each painted over the one before (section 4):
     1. the background, one colour
     2. BUST       head, neck and shoulders, the same for everybody (but an animal has a `bust` of its own)
     3. under      (optional) what lies under the eyes and the mouth, such as a beard
     4. a face     eyes, brows, nose and mouth, which depend on the mood (FACES)
     5. over       hair, hat, glasses, clothes: what makes this rival this rival
   So a new rival needs only colours and an `over`, and gets all the moods for nothing.

   ui_run.js decides who is shown where, and in which mood. It uses portraitHtml(), at the end.
   ========================================================= */

"use strict";

const PORTRAIT_SIZE = 24;        // pixels, both ways

/* ---------------------------------------------------------
   1. COLOURS
   ---------------------------------------------------------
   These letters mean the same in every portrait. The others belong to the rival (PORTRAITS):
     s d   skin and its shadow          c C   clothes and their second colour
     h H   hair and its highlight       a A   something of their own (a hat, glasses, a flower)
     b     eyebrows
   --------------------------------------------------------- */
const COMMON_COLOURS = {
  k: "#1f1720",      // outlines and eyes: nearly black
  w: "#fffdf5",      // white
  W: "#d9d3c7",      // white in the shade
  g: "#f2c037",      // gold
  r: "#d8343f",      // red
  p: "#f08a8a",      // a blush
  m: "#9c3a3a",      // the mouth
  u: "#7cc4ea",      // water: a drop of sweat, a tear
  v: "#2fa35a",      // green
};

/* ---------------------------------------------------------
   2. WHAT EVERYBODY SHARES
   ---------------------------------------------------------
   A layer is { from, rows }: the rows to paint, the first of them at row number `from` (0 is the top).
   --------------------------------------------------------- */
const BUST = { from: 3, rows: [
  "........kkkkkkkk........",
  "......kksssssssskk......",
  ".....kssssssssssssk.....",
  ".....kssssssssssssk.....",
  ".....kssssssssssssk.....",
  ".....kssssssssssssk.....",
  "....kssssssssssssssk....",
  "....kdssssssssssssdk....",
  "....kssssssssssssssk....",
  ".....kssssssssssssk.....",
  ".....kssssssssssssk.....",
  ".....kdssssssssssdk.....",
  "......kdssssssssdk......",
  ".......kddssssddk.......",
  "........kkddddkk........",
  ".........kddddk.........",
  ".....kkkkcssssckkkk.....",
  "...kkccccccsscccccckk...",
  "..kcccccccccccccccccck..",
  ".kcccccccccccccccccccck.",
  ".kcccccccccccccccccccck.",
] };

// The moods. Any rival can be in any of them.
const FACES = {
  calm: { from: 7, rows: [               // across the table from you
    "........bb....bb........",
    "........................",
    "........kw....kw........",
    "........kk....kk........",
    "...........dd...........",
    "...........dd...........",
    "........................",
    "..........mmmm..........",
  ] },
  sad: { from: 6, rows: [                // you beat them
    ".........b....b..u......",
    "........b......b.u......",
    "........................",
    "........kw....kw........",
    "........kk....kk........",
    "...........dd...........",
    "...........dd...........",
    "..........mmmm..........",
    ".........m....m.........",
  ] },
  happy: { from: 6, rows: [              // they beat you, or they are glad for you
    "........bb....bb........",
    "........................",
    "........................",
    "........kk....kk........",
    ".......k..k..k..k.......",
    "...........dd...........",
    "......pp...dd...pp......",
    ".........mmmmmm.........",
    ".........mwwwwm.........",
    "..........mmmm..........",
  ] },
  asleep: { from: 7, rows: [             // while the charm Siesta works
    "........bb....bb........",
    "........................",
    "........................",
    ".......kkk....kkk.......",
    "...........dd...........",
    "...........dd...........",
    "...........mm...........",
    "...........mm...........",
  ] },
};

/* ---------------------------------------------------------
   3. THE RIVALS
   ---------------------------------------------------------
   `colours`: this rival's letters, and `bg`, the background. `faces`: moods that only they have, or
   that look different on them.
   --------------------------------------------------------- */
const PORTRAITS = {
  // The cousin: a red cap back to front, and a gold chain
  primo: {
    colours: { bg: "#5aa9c9", s: "#e8b58a", d: "#c98d62", h: "#4a2f1d", b: "#4a2f1d", c: "#f4f1e6", C: "#c9c4b4", a: "#d8343f", A: "#f0737a" },
    over: { from: 1, rows: [
      ".......kkkkkkkkkk.......",
      ".....kkaaaaaaaaaakk.....",
      "....kaaAAaaaaaaaaaak....",
      "....kaAAaaaaaaaaaaak....",
      "....kaaaaakkkkaaaaak....",
      "....kaaaakhhhhkaaaak....",
      "....kkkkkhhhhhhkkkkk....",
      ".....hh..........hh.....",
      ".....h............h.....",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      ".........g....g.........",
      ".........g....g.........",
      "..........g..g..........",
      "...........gg...........",
      ".....C.....gg.....C.....",
      ".....C............C.....",
    ] },
  },

  // The neighbour: hair rollers and a dressing gown
  vecina: {
    colours: { bg: "#c9a0dc", s: "#f3cba8", d: "#d49f7c", h: "#a8552e", b: "#7a3b1f", c: "#4fa39b", C: "#bfe6df", a: "#f26fa6", A: "#ffb8d4" },
    over: { from: 1, rows: [
      ".....kkkk.kkkk.kkkk.....",
      "....kaAaakaAaakaAaak....",
      "....kaaaakaaaakaaaak....",
      "....khkkhhkkkkhhkkhk....",
      "...kkhhhhhhhhhhhhhhkk...",
      "..kaakhhh......hhhkaak..",
      "..kAakhh........hhkAak..",
      "..kaakh..........hkaak..",
      "...kk..............kk...",
      "..kaak............kaak..",
      "..kAak............kAak..",
      "...kk..............kk...",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      ".....kkkCCssssCCkkk.....",
      "...kkcccCCCssCCCccckk...",
      "..kccccccCCCCCCcccccck..",
      ".kccccccccCCCCcccccccck.",
      ".kcccccccccCCccccccccck.",
    ] },
  },

  // The waiter: slicked-back hair, a moustache and a bow tie
  camarero: {
    colours: { bg: "#d9a441", s: "#eab98f", d: "#c58f66", h: "#241a1c", H: "#5b4a52", b: "#241a1c", c: "#fffdf5", C: "#33303c", a: "#b3202c", A: "#7d1420" },
    over: { from: 2, rows: [
      ".......kkkkkkkkkk.......",
      ".....kkhhhhhhhhhhkk.....",
      "....khhHHHhhhhhhhhhk....",
      "....khHHhhhhhhhhhhhk....",
      "....khhh..hhhhhhhhhk....",
      "....khh..........hhk....",
      "....kh............hk....",
      ".....h............h.....",
      "........................",
      "........................",
      ".......h........h.......",
      "........hhhhhhhh........",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      ".....kkkcaakkaackkk.....",
      "...kkCCCcaaAAaacCCCkk...",
      "..kcCCCCCccccccCCCCCck..",
      ".kccCCCCCCckkcCCCCCCcck.",
      ".kccCCCCCCCccCCCCCCCcck.",
    ] },
  },

  // The priest: hardly any hair on top, round glasses, the white collar
  cura: {
    colours: { bg: "#8fb0c4", s: "#f0c4a2", d: "#cf9874", h: "#a9a6a3", b: "#8b8784", c: "#2b2833", C: "#45414f", a: "#c08a2a" },
    over: { from: 4, rows: [
      "........................",
      ".........ww.............",
      "....kk............kk....",
      "...khhk..........khhk...",
      "...khhkaaaa..aaaakhhk...",
      "...khhha..aaaa..ahhhk...",
      "....kk.a..a..a..a.kk....",
      ".......aaaa..aaaa.......",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      ".........kwwwwk.........",
      ".....kkkkkwwwwkkkkk.....",
      "...kkcccccCwwCccccckk...",
      "..kcccccccCggCccccccck..",
      ".kccccccccggggcccccccck.",
      ".kcccccccccggccccccccck.",
    ] },
  },

  // The mayor: a red bob, pearls, and the sash of office
  alcaldesa: {
    colours: { bg: "#e3c178", s: "#f5cfae", d: "#d6a27f", h: "#b03a22", H: "#e0694a", b: "#8c2c18", c: "#28406e", C: "#3c5a94", a: "#d8343f" },
    over: { from: 1, rows: [
      "........kkkkkkkk........",
      "......kkhhhhhhhhkk......",
      "....kkhhHHHhhhhhhhkk....",
      "...khhhHHhhhhhhhhhhhk...",
      "...khhhhhhhhhhhhhhhhk...",
      "...khhhhhh....hhhhhhk...",
      "...khhhh........hhhhk...",
      "...khhh..........hhhk...",
      "...khhh..........hhhk...",
      "...khhh..........hhhk...",
      "...khhh..........hhhk...",
      "...khhw..........whhk...",
      "...khhh..........hhhk...",
      "...khhhk........khhhk...",
      "....kkkk........kkkk....",
      "........................",
      "........................",
      ".....kkkkwswswwkrgk.....",
      "...kkcccCCswswCrggrkk...",
      "..kccccccCCssCrggrccck..",
      ".kcccccccCCCrggrcccccck.",
      ".kccccccccCrggrccccccck.",
    ] },
  },

  // The baker: a tall white hat, an apron, and flour on one cheek
  panadera: {
    colours: { bg: "#c98f5a", s: "#e2a878", d: "#bb7f52", h: "#5a3420", b: "#5a3420", c: "#5f8fc0", C: "#fffdf5", a: "#d9a441" },
    over: { from: 0, rows: [
      "......kkkkkkkkkkkk......",
      "....kkwwwwwwwwwwwwkk....",
      "....kwwwWwwwwwwWwwwk....",
      "....kwwwWwwwwwwWwwwk....",
      ".....kwwWwwwwwwWwwk.....",
      ".....kWWWWWWWWWWWWk.....",
      ".....kwwwwwwwwwwwwk.....",
      "....khhkkkkkkkkkkhhk....",
      "...khhh..........hhhk...",
      "...khhh..........hhhk...",
      "...khhh..........hhhk...",
      "...khhk..........khhk...",
      "....kk.........ww.kk....",
      "..............www.......",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      ".....kkkCCssssCCkkk.....",
      "...kkcccCCcsscCCccckk...",
      "..kcccccCCCCCCCCccccck..",
      ".kccccCCCCCaaCCCCCcccck.",
      ".kccccCCCCaCCaCCCCcccck.",
    ] },
  },

  // The taxi driver: a flat cap, a leather jacket, and no time to shave
  taxista: {
    colours: { bg: "#e9c93f", s: "#d9a679", d: "#ad7a50", h: "#3a2a22", b: "#3a2a22", c: "#6b4226", C: "#8a5a36", a: "#6f7480", A: "#9aa0ad", e: "#a8835f" },
    under: { from: 12, rows: [
      ".....eee........eee.....",
      ".....eeee......eeee.....",
      "......eeee....eeee......",
      "......eeeeeeeeeeee......",
      "........eeeeeeee........",
    ] },
    over: { from: 1, rows: [
      ".......kkkkkkkkkk.......",
      ".....kkaaaaaaaaaakk.....",
      "...kkaaAAAAaaaaaaaakk...",
      "..kaaaAAaaaaaaaaaaaaak..",
      "..kaaaaaaaaaaaaaaaaaak..",
      "..kkkkkkkkkkkkkkkkkkkk..",
      ".....khhkkkkkkkkhhk.....",
      ".....h............h.....",
      ".....h............h.....",
      ".....h............h.....",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      ".....kkkkwwsswwkkkk.....",
      "...kkcCCkwwwwwwkCCckk...",
      "..kcccCCCkwwwwkCCCccck..",
      ".kcgkgkcCCkwwkCCcccccck.",
      ".kckgkgccCCkkCCccccccck.",
    ] },
  },

  // The fishmonger: a spotted headscarf, hoops, and the catch of the day
  pescadera: {
    colours: { bg: "#7fc7b9", s: "#edb48c", d: "#c78a62", h: "#2f2430", b: "#2f2430", c: "#fffdf5", C: "#e8873a", a: "#2f6fb5", u: "#a9c9dc", A: "#5b86a6" },
    over: { from: 0, rows: [
      ".........kk..kk.........",
      "........kaakkaak........",
      ".......kkkaaaakkk.......",
      ".....kkaaaakkaaaakk.....",
      "....kaaawaaaaaawaaak....",
      "....kaaaaaawaaaaaaak....",
      "....kawaakkkkkkaawak....",
      "....kaakkhhhhhhkkaak....",
      "....kkhh........hhkk....",
      ".....h............h.....",
      "........................",
      "........................",
      "...gg..............gg...",
      "..g..g............g..g..",
      "...gg..............gg...",
      "........................",
      "........................",
      "........................",
      "........................",
      ".....kkkCCssssCCkkk.....",
      "...kkcccCCCCCCCCccckk...",
      "..kcccCaaaaaCCaCCcccck..",
      ".kccccCakaaaaaaCCCcccck.",
      ".kccccCCuuuuuCaCCCcccck.",
    ] },
  },

  // The pharmacist: long dark hair, glasses, a white coat with the green cross
  farmaceutica: {
    colours: { bg: "#a8dcb5", s: "#b9794e", d: "#8f5735", h: "#241b24", H: "#4a3a4c", b: "#241b24", c: "#fffdf5", C: "#c9d6dc", a: "#4b6fd1" },
    over: { from: 1, rows: [
      "........kkkkkkkk........",
      "......kkhhhhhhhhkk......",
      "....kkhhhhhkkhhhhhkk....",
      "...khhHHhhhkkhhhhhhhk...",
      "...khHHhhhh..hhhhhhhk...",
      "...khhhhh......hhhhhk...",
      "...khhh..........hhhk...",
      "...khhaaaaa..aaaaahhk...",
      "...khhha...aa...ahhhk...",
      "...khh.a...aa...a.hhk...",
      "...khh.aaaa..aaaa.hhk...",
      "...khh............hhk...",
      "...khh............hhk...",
      "...khhh..........hhhk...",
      "...khhhk........khhhk...",
      "...khhhhk......khhhhk...",
      "...khhhhhk....khhhhhk...",
      "...khhhhk......khhhhk...",
      "...kkkkkCssssssCkkkkk...",
      "...kkccCCCssssCCCcckk...",
      "..kccccccCCssCCcvcccck..",
      ".kccccccccCCCCcvvvcccck.",
      ".kcccccccccCCcccvccccck.",
    ] },
  },

  // The hairdresser: an enormous quiff, a goatee, and a comb at the ready
  peluquero: {
    colours: { bg: "#f0a3b5", s: "#f3cdb0", d: "#d3a07f", h: "#2f9fa0", H: "#7fdcd3", b: "#1f6f78", c: "#2d2738", C: "#f26fa6", a: "#e9e2cf" },
    over: { from: 0, rows: [
      "..........kkkkkkkk......",
      ".......kkkhhhHHhhhk.....",
      "......khhhhHHhhhhhhk....",
      "......khhHHhhhHHhhhk....",
      "......khhhhhHHhhhhhk....",
      ".....kkhhhHHhhhhhhkk....",
      ".....kbhhhhhhhhhhbk.....",
      ".....kbbhh.hhh.hhbk.....",
      ".....kb..........bk.....",
      ".....b............b.....",
      "........................",
      "........................",
      "....g...................",
      "........................",
      "........................",
      "........................",
      "..........hhhh..........",
      "..........hhhh..........",
      "...........hh...........",
      "........................",
      "......cC........Cc......",
      ".....C..c.....kkkkkkk...",
      "...cC..Cc..C..kaaaaak...",
      "..C...c...C...kakakak...",
    ] },
  },

  // The postman: a peaked cap with a badge, a bag strap and a letter for you
  cartero: {
    colours: { bg: "#9fc3e8", s: "#f3c9a5", d: "#d59a74", h: "#c9772f", b: "#a85c1f", c: "#2b4a8c", C: "#8a5a36", a: "#2b4a8c", A: "#1d3363" },
    over: { from: 1, rows: [
      "......kkkkkkkkkkkk......",
      "....kkaaaaaaaaaaaakk....",
      "...kaaaaaakggkaaaaaak...",
      "...kaaaaaakggkaaaaaak...",
      "....kaaaaaakkaaaaaak....",
      "....kggggggggggggggk....",
      "...kAAAAAAAAAAAAAAAAk...",
      "....kkkkkkkkkkkkkkkk....",
      ".....hh..........hh.....",
      ".....h............h.....",
      ".......d........d.......",
      "......d.d......d.d......",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      ".....kkkkgssssgkkkk.....",
      "...kkCcccggssggcccckk...",
      "..kcCCcccckkkkkkkkkcck..",
      ".kcccCCccckwkwwwkwkccck.",
      ".kccccCCcckwwkkkwwkccck.",
    ] },
  },

  // The flamenco dancer: a bun with a flower, hoops, and polka dots
  bailaora: {
    colours: { bg: "#f2b84b", s: "#e0a274", d: "#b97a4e", h: "#1f161c", H: "#54404c", b: "#1f161c", c: "#d8343f", C: "#a81f2c", a: "#e8344a", A: "#ff8a94" },
    over: { from: 0, rows: [
      ".........kkkkkk.........",
      "........khhHHhhk........",
      "........khhhhhhk........",
      "......kkkkhhhhkkkkaa....",
      "....kkhhhhhhhhhhhaaaaa..",
      "....khhhHHhhhhhhaaggaa..",
      "....khhhhhhkkhhhaaggaa..",
      "....khhhhk....khhaaaaa..",
      "....khhk........khaak...",
      ".....hh..........hh.....",
      ".....hh..........hh.....",
      ".....h............h.....",
      "...ggg............ggg...",
      "..g...g..........g...g..",
      "..g...g..........g...g..",
      "...ggg............ggg...",
      "........................",
      "........................",
      "........................",
      ".....kkksssssssskkk.....",
      "...kkcccssssssssccckk...",
      "..kcwccccssssssccccwck..",
      ".kcccccwcccwwcccwccccck.",
      ".kccwccccccccccccccwcck.",
    ] },
  },

  // The lottery seller: a cloud of curls, pink glasses, and the ticket with a 7
  lotera: {
    colours: { bg: "#9ad0c2", s: "#f5cdb0", d: "#d8a081", h: "#e08a2c", H: "#f7b95c", b: "#a85c1f", c: "#7a4fa3", C: "#9b72c4", a: "#e0457b" },
    over: { from: 0, rows: [
      ".......kkkk..kkkk.......",
      ".....kkhhHhkkhhHhkk.....",
      "....khhHhhhhhhhhhHhk....",
      "...khHhhhhHhhhHhhhhhk...",
      "..khhhhHhhhhhhhhhHhhhk..",
      "..khHhhhhkkhhkkhhhhHhk..",
      ".khhhhhk........khhhhhk.",
      ".khhHhk..........khHhhk.",
      ".khhhkaa........aakhhhk.",
      "..khhkaa..a..a..aakhhk..",
      ".khHhk.a..aaaa..a.khhhk.",
      ".khhhk.aaaa..aaaa.khHhk.",
      ".khhhhk..........khhhhk.",
      "..khhhk..........khhhk..",
      "...khhk..........khhk...",
      "....kk............kk....",
      "........................",
      "........................",
      "........................",
      ".....kkkkCssssCkkkk.....",
      "...kkcckkkkkkkkkkcckk...",
      "..kccccwwrrrrrrwwcccck..",
      ".kccccckwwwwrrwwkccccck.",
      ".kccccckwwwrrwwwkccccck.",
    ] },
  },

  // The teacher: a grey beard, gold glasses and tweed
  // Gilbert the chihuahua: tongue out, laughing, furious, asleep
  chihuahua: {
    colours: { bg: "#8d9fd6", s: "#fdf6ea", d: "#dccbb6", h: "#b9783f", H: "#d79d62", b: "#6b5044", C: "#efae9b", a: "#b0a69d", A: "#f27c98", T: "#d4587a" },
    bust: { from: 1, rows: [
      ".kkk.....kkkkkk.........",
      "khhhkk.kkssssHHkk.......",
      "khChhhkhssssssHhhkkkkk..",
      "khCChhhhsssaasshhhhhhhk.",
      "khCCChhhsssaassshhhhChhk",
      ".khCChhssssaasssshhhCChk",
      ".khCChhsssssssssshhkkChk",
      "..khhhsssssssssshhk.khk.",
      "...kkssssssssssssssk.k..",
      "....kssssssssssssssk....",
      "....kssssssssssssssk....",
      "....kssssssssssssssk....",
      "....kdssssssssssssdk....",
      ".....kdssssssssssdk.....",
      "......kdssssssssdk......",
      ".......kkddddddkk.......",
      "........kssddssk........",
      ".......kssssssssk.......",
      "......kssssssssssk......",
      "......kssdssssdssk......",
      ".....kssssssssssssk.....",
      ".....kssskssssksssk.....",
      ".....kssskssssksssk.....",
    ] },
    faces: {
      calm: { from: 7, rows: [
        "......bbb......bbb......",
        ".....bkwkb....bkwkb.....",
        ".....bkkkb....bkkkb.....",
        "......kkk......kkk......",
        "..........kkkk..........",
        "......k...kkkk...k......",
        "......kk...kk..kkk......",
        "........kkkkkkkATk......",
        "..............kATAk.....",
        "..............kAAAk.....",
        "...............kkk......",
      ] },
      happy: { from: 7, rows: [
        "......bb........bb......",
        "......kkk......kkk......",
        ".....k...k....k...k.....",
        "........................",
        "......pp..kkkk..pp......",
        "......k...kkkk...k......",
        ".......kkkkkkkkkk.......",
        ".......kwmmmmmmwk.......",
        "........kmATTAmk........",
        ".........kATTAk.........",
        "..........kkkk..........",
      ] },
      sad: { from: 6, rows: [
        ".....kk..........kk.....",
        ".....kkkk......kkkk.....",
        ".....bkkkk....kkkkb.....",
        ".....bkwkb....bkwkb.....",
        ".w....kkk.a..a.kkk....w.",
        "w.w.......kkkk.......w.w",
        ".w........kkkk........w.",
        "w......kkkkkkkkkk......w",
        ".......kwwkwwkwwk.......",
        "........kkkkkkkk........",
      ] },
      asleep: { from: 7, rows: [
        "........................",
        "........................",
        ".....k...k....k...k.....",
        "......kkk......kkk......",
        "..........kkkk..........",
        "..........kkkk..........",
        ".......k...kk...k.......",
        "........kkkkkkkk........",
        ".............AA.........",
      ] },
    },
  },
  // The raccoon, with a stolen card that he has to give back when he loses
  mapache: {
    colours: { bg: "#46558f", s: "#9aa1ab", d: "#6d737e", K: "#39343f", W: "#cfd2d6", C: "#5b5862", e: "#ffd45e", t: "#b4bac2", A: "#f27c98", a: "#c4811c" },
    bust: { from: 1, rows: [
      "....kkk..........kkk....",
      "...kWWWk........kWWWk...",
      "..kWWCCskkkddkkksCCWWk..",
      "..kWCCCssssddssssCCCWk..",
      "..kWCCsssssddsssssCCWk..",
      "...ksssssssddsssssssk...",
      "...kswwwwwsssswwwwwsk...",
      "...kwKKKKKwsswKKKKKwk...",
      "..kwKKKKKKwsswKKKKKKwk..",
      "..kwKKKKKKwwwwKKKKKKwk..",
      "..kwwKKKKwwwwwwKKKKwwk..",
      "...kwwKKwwwwwwwwKKwwk...",
      "....kwwwwwwwwwwwwwwkkk..",
      ".....kwwwwwwwwwwwwkKKKk.",
      "......kkwwwwwwwwkkkKKKKk",
      "........kkddddkk..kttttk",
      "......kksssssssskkkttttk",
      ".....ksssssssssssskKKKKk",
      "....kssssWWWWWWsssskKKKk",
      "....ksssWWWWWWWWsssktttk",
      "...kssssWWWWWWWWsssskttk",
      "...kssssWWWWWWWWsssskKk.",
      "...kssssWWWWWWWWsssskKk.",
    ] },
    faces: {
      calm: { from: 9, rows: [
        "......eke......eke......",
        "......eke......eke......",
        "..........kkkk..........",
        "...........kk...........",
        ".........k.kk.k.........",
        "..........k..k..........",
        "........................",
        "........................",
        "........................",
        "........kkkkkkkk........",
        "........kwwwwwwk........",
        "......KKkwwggwwkKK......",
        "......KKKwgaagwKKK......",
        "......KKKwgaagwKKK......",
        ".......KkwwggwwkK.......",
      ] },
      happy: { from: 8, rows: [
        ".......e........e.......",
        "......e.e......e.e......",
        ".....e...e....e...e.....",
        "..........kkkk..........",
        "...........kk...........",
        "........kkkkkkkk........",
        "........kwmmmmwk........",
        ".........kmAAmk.........",
        "..........kkkk..........",
        "........................",
        "........kkkkkkkk........",
        "........kwwwwwwk........",
        "......KKkwwggwwkKK......",
        "......KKKwgaagwKKK......",
        "......KKKwgaagwKKK......",
        ".......KkwwggwwkK.......",
      ] },
      sad: { from: 7, rows: [
        "........d......d........",
        "......dd........dd......",
        "......eee......eee......",
        "......eke......eke......",
        "..........kkkk....u.....",
        "...........kk.....u.....",
        "..........kkkk..........",
        ".........k....k.........",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "......KK........KK......",
        "......KKK......KKK......",
        "......KKK......KKK......",
        ".......K........K.......",
      ] },
      asleep: { from: 10, rows: [
        "......W.W......W.W......",
        ".......W..kkkk..W.......",
        "...........kk...........",
        ".........k.kk.k.........",
        "..........k..k..........",
        "........................",
        "........................",
        "........................",
        "........kkkkkkkk........",
        "........kwwwwwwk........",
        "......KKkwwggwwkKK......",
        "......KKKwgaagwKKK......",
        "......KKKwgaagwKKK......",
        ".......KkwwggwwkK.......",
      ] },
    },
  },
  maestro: {
    colours: { bg: "#7fa387", s: "#8a5a3c", d: "#6b412a", h: "#c9c6c0", H: "#efece6", b: "#c9c6c0", c: "#8c6b3f", C: "#6e5230", a: "#2f7a4d", m: "#5e2424" },
    under: { from: 11, rows: [
      ".....h............h.....",
      ".....hh..........hh.....",
      ".....hhhhhhhhhhhhhh.....",
      ".....hhhhhhhhhhhhhh.....",
      "......hhhhhhhhhhhh......",
      ".......hhhhhhhhhh.......",
      "........khhhhhhk........",
      ".........khhhhk.........",
    ] },
    over: { from: 1, rows: [
      "........kkkkkkkk........",
      "......kkhhHHHhhhkk......",
      ".....khhHHhhhhhhhhk.....",
      "....khhhhhhhhhhhhhhk....",
      "....khhhhhhhhhhhhhhk....",
      "....khhk........khhk....",
      "....khh..........hhk....",
      "....kh.gggg..gggg.hk....",
      ".......g..gggg..g.......",
      ".......g..g..g..g.......",
      ".......gggg..gggg.......",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      ".....kkkkwwaawwkkkk.....",
      "...kkcCCCkwaawkCCCckk...",
      "..kcccCCCCkaakCCCCccck..",
      ".kccCcccCCkaakCCcccCcck.",
      ".kccccCcccCkkCcccCcccck.",
    ] },
  },

  // The grandfather: a beret, white eyebrows and a white moustache
  abuelo: {
    colours: { bg: "#c2b59b", s: "#efbd9a", d: "#cc8f6c", h: "#f4f1ea", H: "#d5d0c6", b: "#f4f1ea", c: "#4f7350", C: "#6b9169", a: "#2c2c3a", A: "#4d4d62" },
    under: { from: 9, rows: [
      ".......d........d.......",
      "......d..........d......",
      "......dd........dd......",
    ] },
    over: { from: 0, rows: [
      "...........kk...........",
      "......kkkkkkkkkkkk......",
      "....kkaaaaaaaaaaaakk....",
      "...kaaaAAAAaaaaaaaaak...",
      "..kaaaAAaaaaaaaaaaaaak..",
      "..kaaaaaaaaaaaaaaaaaak..",
      "...kkkkkkkkkkkkkkkkkk...",
      ".....hhhhh....hhhhh.....",
      "....hh............hh....",
      "....hh............hh....",
      "....h..............h....",
      "........................",
      "........hhhhhhhh........",
      ".......hhhhHHhhhh.......",
      "......hhh......hhh......",
      "........................",
      "........................",
      "........................",
      "........................",
      ".....kkkkwwsswwkkkk.....",
      "...kkccCCwwwwwwCCcckk...",
      "..kccccCCCwwwwCCCcccck..",
      ".kcccccCCCCkkCCCCccccck.",
      ".kcccccCCCCggCCCCccccck.",
    ] },
  },

  // La Abuela: a white bun, round glasses, pearls and a shawl. She frowns at you until you have won
  // the whole run; only then does anybody see `proud`: a big smile, a tear, and her hands on her cheeks.
  abuela: {
    colours: { bg: "#8d6bb0", s: "#f2c6a4", d: "#d29a78", h: "#ece8e4", H: "#c3bcc4", b: "#6d6472", c: "#3a2b4a", C: "#5b4574", a: "#8a4fb5" },
    faces: {
      calm: { from: 6, rows: [
        "........b......b........",
        ".........bb..bb.........",
        "........................",
        "........kw....kw........",
        "........kk....kk........",
        "...........dd...........",
        "......d....dd....d......",
        "........................",
        ".........mmmmmm.........",
        ".........d....d.........",
      ] },
      proud: { from: 6, rows: [
        "........bb....bb........",
        ".......b........b.......",
        "........................",
        "........kk....kk........",
        ".......k..k..k..k.......",
        "......u....dd...........",
        "......up...dd...pp......",
        "......ppmmmmmmmmpp......",
        "........mwwwwwwm........",
        ".........mrrrrm.........",
        "..........mmmm..........",
      ] },
    },
    over: { from: 0, rows: [
      ".........kkkkkk.........",
      "........khhHHhhk........",
      "........khHhhHhk........",
      "......kkkkhhhhkkkk......",
      "....kkhhhhHhhHhhhhkk....",
      "....khhhHhhkkhhHhhhk....",
      "...khhhhhk....khhhhhk...",
      "...khhhk........khhhk...",
      "...khhkgggg..ggggkhhk...",
      "...khh.g..gggg..g.hhk...",
      "....kk.g..g..g..g.kk....",
      ".......gggg..gggg.......",
      "....w..............w....",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
      "........wkddddkw........",
      ".....kkkkwdwwdwkkkk.....",
      "...kkcCCccwddwccCCckk...",
      "..kccCccCccggccCccCcck..",
      ".kcCccccCCcaacCCccccCck.",
      ".kccccccccCggCcccccccck.",
    ] },
    // Painted last, only when she is proud
    extra: { proud: { from: 12, rows: [
      "...kkk............kkk...",
      "..ksssk..........ksssk..",
      "..kssssk........kssssk..",
      "..kssssk........kssssk..",
      "...ksssk........ksssk...",
      "....kssk........kssk....",
      "....kCCk........kCCk....",
    ] } },
  },
};

// A small heart, for the end of a run you win (12 pixels wide, so its rows are shorter)
const HEART = { from: 0, rows: [
  "..kkk..kkk..",
  ".krrrkkrrrk.",
  "krwwrrrrrrrk",
  "krwrrrrrrrrk",
  "krrrrrrrrrrk",
  ".krrrrrrrrk.",
  "..krrrrrrk..",
  "...krrrrk...",
  "....krrk....",
  ".....kk.....",
] };

/* ---------------------------------------------------------
   4. PAINTING
   --------------------------------------------------------- */

// Paint one layer on a canvas, pixel by pixel. (`ctx` is what you draw on a canvas with.)
function paintLayer(ctx, layer, colours) {
  layer.rows.forEach((row, i) => [...row].forEach((letter, x) => {
    if (letter === ".") return;
    ctx.fillStyle = colours[letter];
    ctx.fillRect(x, layer.from + i, 1, 1);
  }));
}

// A picture of these layers as a data: URL: the file itself written out as text, which an <img> can show.
// It has one pixel for every letter; style.css enlarges it with `image-rendering: pixelated`, so that
// the pixels stay sharp squares.
function paintPicture(width, height, layers, colours) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  for (const layer of layers) paintLayer(ctx, layer, { ...COMMON_COLOURS, ...colours });
  return canvas.toDataURL();
}

// The picture of a rival in a mood. Each is painted once, the first time it is needed, and kept.
const portraitCache = new Map();
function portraitUrl(id, mood) {
  const key = `${id} ${mood}`;
  if (!portraitCache.has(key)) {
    const { colours, bust = BUST, under, over, faces, extra } = PORTRAITS[id];       // (= BUST: if they have none of their own)
    const background = { from: 0, rows: Array(PORTRAIT_SIZE).fill("B".repeat(PORTRAIT_SIZE)) };
    // (a?.b gives undefined if there is no a, a ?? b is b if there is no a, and filter(Boolean) leaves
    // out the layers that this rival does not have)
    const layers = [background, bust, under, faces?.[mood] ?? FACES[mood], over, extra?.[mood]].filter(Boolean);
    // The mood "shadow" is for somebody you have not beaten yet: every letter gets the same dark colour
    const dark = Object.fromEntries(Object.keys({ ...COMMON_COLOURS, ...colours }).map(letter => [letter, "#0b2114"]));
    portraitCache.set(key, paintPicture(PORTRAIT_SIZE, PORTRAIT_SIZE, layers,
      mood === "shadow" ? { ...dark, B: "#3b5a48" } : { ...colours, B: colours.bg }));
  }
  return portraitCache.get(key);
}

// The same as HTML. `label` is for screen readers: leave it out where the name stands beside the picture.
// (decoding="sync": show it at once, so that the face does not blink when the table is drawn again)
const portraitHtml = (id, mood, className = "", label = "") =>
  `<img class="portrait ${className}" src="${portraitUrl(id, mood)}" alt="${label}" data-face="${id} ${mood}" decoding="sync" draggable="false">`;

let heartPicture = null;
const heartUrl = () => heartPicture ??= paintPicture(12, 10, [HEART], {});       // (??= : only if it is still null)
