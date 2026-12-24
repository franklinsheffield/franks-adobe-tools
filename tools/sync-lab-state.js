#!/usr/bin/env node
"use strict";
// Copies the undo + My looks code (shared/lab-state/) into every standalone Lab that uses it.
// Run after editing shared/lab-state/:   node tools/sync-lab-state.js     (tests/lab-state.js fails if a copy is stale)
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), SRC = path.join(ROOT, "shared", "lab-state");
const TARGETS = ["apps/lab-studio/src/state", "apps/material-lab/src/state", "apps/mosh-lab/src/state", "apps/match-lab/src/state"];
function sync(check) {
  const stale = [];
  const LOOKS = path.join(ROOT, "shared", "looks-shared.js"), jobs = [[LOOKS, "ae/console/js"], [LOOKS, "shared/lab-state"]];   // the list work of the shared looks folder
  for (const dir of TARGETS) for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith(".js") && x !== "looks-shared.js")) jobs.push([path.join(SRC, f), dir]);
  for (const dir of TARGETS) jobs.push([LOOKS, dir]);
  for (const [from, dir] of jobs) {
    const f = path.basename(from), src = fs.readFileSync(from), tgt = path.join(ROOT, dir, f);
    if (fs.existsSync(tgt) && Buffer.compare(fs.readFileSync(tgt), src) === 0) continue;
    stale.push(path.join(dir, f));
    if (!check) { fs.mkdirSync(path.dirname(tgt), { recursive: true }); fs.writeFileSync(tgt, src); }
  }
  return stale;
}
if (require.main === module) { const s = sync(false); console.log(s.length ? "updated " + s.join(", ") : "all lab-state copies up to date"); }
module.exports = { sync, TARGETS };
