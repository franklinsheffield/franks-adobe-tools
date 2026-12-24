#!/usr/bin/env node
"use strict";
// Copies Lab Link (shared/lab-link/), the code that hands work from one Lab app to another, into every app that uses it.
// Run after editing shared/lab-link/:   node tools/sync-lab-link.js     (tests/lab-link.js fails if a copy is stale)
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), SRC = path.join(ROOT, "shared", "lab-link");
// Figure Lab is an ES module package, so its copies end in .cjs
const TARGETS = [["apps/worlds-brew-app/renderer/lablink", ".js"], ["apps/lab-studio/src/link", ".js"], ["apps/material-lab/src/link", ".js"], ["apps/mosh-lab/src/link", ".js"], ["apps/figure-lab/src/link", ".cjs"]];
function sync(check) {
  const stale = [];
  for (const [dir, ext] of TARGETS) for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith(".js") && (x !== "lab-projects.js" || dir.startsWith("apps/lab-studio/")))) {   // projects live in Lab Studio's Home
    const src = fs.readFileSync(path.join(SRC, f)), name = f.replace(/\.js$/, ext), tgt = path.join(ROOT, dir, name);
    if (fs.existsSync(tgt) && Buffer.compare(fs.readFileSync(tgt), src) === 0) continue;
    stale.push(path.join(dir, name));
    if (!check) { fs.mkdirSync(path.dirname(tgt), { recursive: true }); fs.writeFileSync(tgt, src); }
  }
  return stale;
}
if (require.main === module) { const s = sync(false); console.log(s.length ? "updated " + s.join(", ") : "all lab-link copies up to date"); }
module.exports = { sync, TARGETS };
