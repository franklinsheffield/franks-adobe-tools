#!/usr/bin/env node
"use strict";
// Builds the one-file Proof Lab Verify page: plugins/proof-lab/verify/proof-lab-verify.html
// (inlines the record code, TweetNaCl and the Orbitron Bold font so the page works offline and can be hosted as-is).
//   node tools/build-proof-verify.js          build
//   node tools/build-proof-verify.js --check  exit 1 if the committed page is out of date
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), PL = path.join(ROOT, "plugins/proof-lab");
const OUT = path.join(PL, "verify/proof-lab-verify.html");
const SCRIPTS = ["js/sha256.js", "js/zipstore.js", "js/nacl-fast.js", "js/aiuse.js", "js/record.js", "js/card.js", "js/replay.js", "verify/verify.js"];

function build() {
  const src = fs.readFileSync(path.join(PL, "verify/verify.src.html"), "utf8");
  const font = fs.readFileSync(path.join(ROOT, "fonts/Orbitron-Bold.ttf")).toString("base64");
  // the plain <script> page has no `module`, so each file falls through to its window global
  const js = SCRIPTS.map((f) => "// ---- " + f + "\n" + fs.readFileSync(path.join(PL, f), "utf8").replace(/<\/script/gi, "<\\/script")).join("\n");
  return src.replace("/*ORBITRON_BOLD*/", font).replace("/*SCRIPTS*/", () => "\n" + js + "\n");
}
if (require.main === module) {
  const html = build();
  if (process.argv.includes("--check")) {
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT, "utf8") === html;
    console.log(same ? "verify page up to date" : "verify page stale: run node tools/build-proof-verify.js");
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(OUT, html);
  console.log("wrote " + path.relative(ROOT, OUT) + " (" + Math.round(html.length / 1024) + " KB)");
}
module.exports = { build, OUT };
