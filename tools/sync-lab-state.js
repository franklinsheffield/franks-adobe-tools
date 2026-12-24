#!/usr/bin/env node
"use strict";
// Copies the undo + My looks code (shared/lab-state/) into every standalone Lab that uses it.
// Run after editing shared/lab-state/:   node tools/sync-lab-state.js     (tests/lab-state.js fails if a copy is stale)
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), SRC = path.join(ROOT, "shared", "lab-state");
const TARGETS = ["apps/lab-studio/src/state", "apps/material-lab/src/state", "apps/mosh-lab/src/state", "apps/match-lab/src/state"];
function sync(check) {
  const stale = [];
  for (const dir of TARGETS) for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith(".js"))) {
    const src = fs.readFileSync(path.join(SRC, f)), tgt = path.join(ROOT, dir, f);
    if (fs.existsSync(tgt) && Buffer.compare(fs.readFileSync(tgt), src) === 0) continue;
    stale.push(path.join(dir, f));
    if (!check) { fs.mkdirSync(path.dirname(tgt), { recursive: true }); fs.writeFileSync(tgt, src); }
  }
  return stale;
}
if (require.main === module) { const s = sync(false); console.log(s.length ? "updated " + s.join(", ") : "all lab-state copies up to date"); }
module.exports = { sync, TARGETS };
