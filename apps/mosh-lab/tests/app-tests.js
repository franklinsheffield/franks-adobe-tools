"use strict";
// Mosh Lab app checks without Electron (node tests/app-tests.js). The real app is checked headless with ML_SELFTEST
// (see README).
const assert = require("assert"), fs = require("fs"), path = require("path");
const M = require("../src/mosh.js");
const html = fs.readFileSync(path.join(__dirname, "..", "renderer", "index.html"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "..", "renderer", "app.js"), "utf8");
let pass = 0; const fails = [];
function test(name, fn) { try { fn(); pass++; console.log("ok   " + name); } catch (e) { fails.push(name); console.log("FAIL " + name + "\n     " + e.message); } }

test("every control in the window has hover help", () => {
  // a control is covered when it, or the label / element wrapping it, carries data-help
  const body = html.split("<body>")[1];
  const tags = [...body.matchAll(/<(button|select|input|canvas)\b[^>]*>/g)];
  const missing = [];
  for (const m of tags) {
    if (/data-help=/.test(m[0])) continue;
    const before = body.slice(0, m.index), open = before.lastIndexOf("<label"), close = before.lastIndexOf("</label>");
    if (open > close && /data-help=/.test(before.slice(open, before.indexOf(">", open) + 1))) continue;
    if (m[1] === "canvas" && /id="view"/.test(m[0])) continue;      // the picture itself
    missing.push(m[0]);
  }
  assert.deepStrictEqual(missing, []);
});
test("layer card controls get help text", () => {
  for (const k of ["amount", "residual", "block", "repeat", "decay", "lo", "hi"]) assert(new RegExp('dial\\("' + k + '",[^\\n]*"[^"]{12,}"\\)').test(js), k);
  assert(/toggle\("Liquid",[^\n]*"[^"]{12,}"/.test(js));
});
test("2.0 strength and mask controls carry help text", () => {
  for (const k of ["add", "fin", "fout", "beat", "clear"]) assert(new RegExp("data-k=" + k + " data-help='[^']{12,}'").test(js), k);
  assert(/dial\("lo", "From", 0.45, "[^"]{12,}"\)/.test(js) && /toggle\("Invert",[^\n]*"[^"]{12,}"/.test(js));
  for (const id of Object.keys(M.MASKS)) assert(M.MASKS[id].name, id);
});
test("every effect has a name, help and defaults", () => {
  for (const [id, e] of Object.entries(M.EFFECTS)) { assert(e.name && e.help.length > 15 && e.defaults, id); }
});
test("16 looks with unique ids and known effects", () => {
  assert.strictEqual(M.LOOKS.length, 16);
  assert.strictEqual(new Set(M.LOOKS.map((l) => l.id)).size, 16);
  for (const l of M.LOOKS) for (const x of l.layers) assert(M.EFFECTS[x.fx], l.id + " " + x.fx);
});
test("cut looks without cuts start a third of the way in", () => {
  const L = M.lookLayers(M.LOOKS[0], 90, []);
  assert.strictEqual(L[0].in, 30);
});
test("mosh length scales cut looks", () => {
  const a = M.lookLayers(M.LOOKS[0], 900, [100], { length: 1 })[0], b = M.lookLayers(M.LOOKS[0], 900, [100], { length: 2 })[0];
  assert.strictEqual(b.out - b.in, 2 * (a.out - a.in));
});
test("button rows use the equal-width row style", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "renderer", "app.css"), "utf8");
  assert(/\.row \{[^}]*grid-auto-columns: 1fr/.test(css));
  assert(/\.side \{[^}]*overflow-y: scroll/.test(css), "side panel must scroll vertically");
});

console.log("\n" + pass + " passed, " + fails.length + " failed");
if (fails.length) process.exit(1);
