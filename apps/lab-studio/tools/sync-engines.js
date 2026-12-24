#!/usr/bin/env node
"use strict";
// Copies the Lab plugin engines (plugins/<tool>/js) into engines/<tool>/ and the shared maths they need
// (shared/imgmath.js etc.) into engines/core/, so Lab Studio renders with exactly the same code as Photoshop.
// Host-only files (Photoshop calls) are left out.
//   node tools/sync-engines.js          copy
//   node tools/sync-engines.js --check  list stale files, exit 1 if any
const fs = require("fs"), path = require("path");
const APP = path.resolve(__dirname, ".."), REPO = path.resolve(APP, "../.."), OUT = path.join(APP, "engines");
const TOOLS = ["dithers-brew", "chrometone", "depthtone", "mobglow", "crt-phaser", "decompressor", "paint-brew", "ascii-lab", "illusion-lab", "proof-lab"];
const CORE = ["imgmath.js", "depth.js", "modal.js", "png.js", "pixfont.js", "ascii.js", "ascii3.js", "blend.js"];
const THREE_ADDONS = ["loaders/GLTFLoader.js", "utils/BufferGeometryUtils.js", "libs/meshopt_decoder.module.js", "environments/RoomEnvironment.js"];
const HOST_ONLY = /^(ps-|paintps|picker)/;   // these call Photoshop
function files() {
  const list = [];
  for (const t of TOOLS) {
    const dir = path.join(REPO, "plugins", t, "js");
    for (const f of fs.readdirSync(dir)) if (f.endsWith(".js") && !HOST_ONLY.test(f)) list.push([path.join(dir, f), path.join(OUT, t, f)]);
  }
  for (const f of CORE) list.push([path.join(REPO, "shared", f), path.join(OUT, "core", f)]);
  // Proof mode opens the same one-file Verify page the Photoshop download ships
  list.push([path.join(REPO, "plugins/proof-lab/verify/proof-lab-verify.html"), path.join(OUT, "proof-lab", "proof-lab-verify.html")]);
  // three.js add-ons for 3D models: electron-builder leaves every folder named "examples" out of node_modules, so a built app needs its own copy
  const jsm = path.join(APP, "node_modules", "three", "examples", "jsm");
  if (fs.existsSync(jsm)) for (const f of THREE_ADDONS) list.push([path.join(jsm, f), path.join(OUT, "three", f)]);
  else console.warn("three is not installed (npm ci): 3D models are left out");
  return list;
}
function sync(check) {
  const stale = [];
  for (const [a, b] of files()) {
    const src = fs.readFileSync(a), same = fs.existsSync(b) && Buffer.compare(src, fs.readFileSync(b)) === 0;
    if (!same) { stale.push(path.relative(OUT, b)); if (!check) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.writeFileSync(b, src); } }
  }
  return stale;
}
if (require.main === module) {
  const check = process.argv.includes("--check"), s = sync(check);
  console.log(check ? (s.length ? "stale: " + s.join(", ") : "engines up to date") : "synced " + s.length + " file(s) into engines/");
  if (check && s.length) process.exit(1);
}
module.exports = { sync, TOOLS };
