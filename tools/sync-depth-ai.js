#!/usr/bin/env node
"use strict";
// Copies the depth AI (shared/depth-ai/) into every app that uses it.
// Run after editing shared/depth-ai/:   node tools/sync-depth-ai.js     (tests/depth-ai.js fails if a copy is stale)
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), SRC = path.join(ROOT, "shared", "depth-ai");
const TARGETS = ["apps/lab-studio/src/depth-ai", "apps/material-lab/src/depth-ai", "apps/worlds-brew-app/depth"];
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
if (require.main === module) { const s = sync(false); console.log(s.length ? "updated " + s.join(", ") : "all depth-ai copies up to date"); }
module.exports = { sync, TARGETS };
