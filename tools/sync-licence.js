#!/usr/bin/env node
"use strict";
// Copies the Lab licence client (shared/lab-licence/) and TweetNaCl into every Lab that sells with a key.
// Run after editing shared/lab-licence/:   node tools/sync-licence.js     (tests/lab-licence.js fails if a copy is stale)
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), SRC = path.join(ROOT, "shared", "lab-licence"), NACL = path.join(ROOT, "plugins", "proof-lab", "js", "nacl-fast.js");
const TARGETS = [
  ["apps/lab-studio/src/licence", ["licence.js", "licence-ui.js", "nacl-fast.js"]],
  ["apps/material-lab/src/licence", ["licence.js", "licence-ui.js", "nacl-fast.js"]],
  ["apps/mosh-lab/src/licence", ["licence.js", "licence-ui.js", "nacl-fast.js"]],
  ["plugins/proof-lab/js", ["licence.js"]]   // the panel has its own UI and already carries nacl-fast.js
].concat(["ascii-lab", "batch-mock-brew", "chrometone", "crt-phaser", "decompressor", "depthtone", "dithers-brew", "mobglow", "paint-brew"]
  .map((p) => ["plugins/" + p + "/licence", ["licence.js", "gate.js", "nacl-fast.js"]]));
function sync(check) {
  const stale = [];
  for (const [dir, files] of TARGETS) {
    if (!check) fs.mkdirSync(path.join(ROOT, dir), { recursive: true });
    for (const f of files) {
      const src = fs.readFileSync(f === "nacl-fast.js" ? NACL : path.join(SRC, f)), tgt = path.join(ROOT, dir, f);
      if (!(fs.existsSync(tgt) && Buffer.compare(fs.readFileSync(tgt), src) === 0)) { stale.push(path.join(dir, f)); if (!check) fs.writeFileSync(tgt, src); }
    }
  }
  return stale;
}
if (require.main === module) { const s = sync(false); console.log(s.length ? "updated " + s.join(", ") : "all licence copies up to date"); }
module.exports = { sync, TARGETS };
