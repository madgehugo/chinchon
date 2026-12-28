"use strict";

/* =========================================================
   tools/train/abuela_bench.js: do hand values worked out for La Abuela's own rules play better?
   ---------------------------------------------------------
   It is runbench.js with more strategies to choose from: every folder data/v_* that holds an
   abuela_values.js becomes a strategy of that name. "+w" after a name: closes only when the values
   say that this beats playing on ("planner+w" too). How each was made, from tools/train:

     data/solve40 2 1 0.15 3 data/v_charms/abuela40_2 --abuela charms       (v_plain: --abuela plain;
     python3 fit.py data/v_charms data/v_charms/abuela_values.js --abuela    v_charms_o2: 2 2 0.15 3;
                                                                             ...--waits: add --waits)
     node abuela_bench.js 4000 --seed 1 --last planner,v_charms,v_plain,finish --jobs 8

   (Loading runbench.js after changing loadGame works because `require` gives every file the same copy
   of harness.js, like a Python module that is imported twice. The --jobs processes run this file again.)
   ========================================================= */
const fs = require("fs"), path = require("path");
const harness = require("../harness");

const DATA = path.join(__dirname, "data");
// The files are plain scripts that define a constant; run one and hand the constant back
const constantFrom = (file, name) => new Function(fs.readFileSync(file, "utf8") + `;return ${name}`)();

const loadUsual = harness.loadGame;
harness.loadGame = () => {
  const g = loadUsual();
  const add = (name, models) => {
    g.STRATEGIES[name] ??= g.makePlanner(models);
    g.STRATEGIES[name + "+w"] = g.makePlanner(models, { mayWait: true });
  };
  add("planner", constantFrom(path.join(__dirname, "../../hand_values.js"), "HAND_MODEL"));
  for (const folder of fs.existsSync(DATA) ? fs.readdirSync(DATA) : []) {
    const file = path.join(DATA, folder, "abuela_values.js");
    if (folder.startsWith("v_") && fs.existsSync(file)) add(folder, constantFrom(file, "ABUELA_MODEL"));
  }
  return g;
};
require("../runbench.js");
