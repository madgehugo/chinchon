"use strict";

/* =========================================================
   app/version.js: one place for the version of both apps
   ---------------------------------------------------------
   Usage:  node version.js      (npm run sync also does it)
   Writes "version" and "build" from package.json into the Xcode project and into
   Android's build.gradle. The version is what players see (1.0.0). The build is a
   counter that the stores use: every upload needs a higher one than the last, also
   when the version stays the same, and a number once uploaded can never be used again.
   ========================================================= */
const fs = require("fs");
const path = require("path");

const { version, build } = require("./package.json");
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`"version" in package.json must look like 1.0.0, not ${version}`);
if (!Number.isInteger(build) || build < 1) throw new Error(`"build" in package.json must be a whole number, not ${build}`);

// Replace every match of `pattern` in a file. A file where it is not found has changed shape: better to
// stop than to upload an app with the wrong number.
function put(file, changes) {
  const where = path.join(__dirname, file);
  let text = fs.readFileSync(where, "utf8");
  for (const [pattern, line] of changes) {
    if (!text.match(pattern)) throw new Error(`${pattern} not found in ${file}`);
    text = text.replace(pattern, line);
  }
  fs.writeFileSync(where, text);
}

// (the g in /.../g: every match, not only the first. The Xcode project has one for Debug and one for Release.)
put("ios/App/App.xcodeproj/project.pbxproj", [
  [/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`],
  [/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`],
]);
put("android/app/build.gradle", [
  [/versionName ".*"/g, `versionName "${version}"`],
  [/versionCode \d+/g, `versionCode ${build}`],
]);
console.log(`version ${version}, build ${build}, in both apps`);
