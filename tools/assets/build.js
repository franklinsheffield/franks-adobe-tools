#!/usr/bin/env node
"use strict";
// Builds the assets:  node tools/assets/build.js <out folder> [only=id,id] [looks=natural,y2k]
//   <out>/models/<id>.glb and <out>/vibes/<look>/<id>.glb, plus catalog.json. Stops with a list if an asset fails a check.
const fs = require("fs"), path = require("path"), { P, X, Kit, loadWasm } = require("./kit.js"), { LOOKS } = require("./looks.js"), { writeGLB } = require("./glb.js");
const MAX_TRIS = 60000, SETS = fs.readdirSync(path.join(__dirname, "recipes")).filter((f) => f.endsWith(".js")).sort().map((f) => require("./recipes/" + f));

// one asset -> { id, industry, name, vibes, tags, parts, size, tris, problems }
function make(set, id, wasm) {
  const a = set.assets[id], k = new Kit(wasm), problems = []; a.build(k); let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], tris = 0;
  k.parts.forEach((p, i) => { const c = P.check(p.mesh); if (c.open || c.bad || !(c.volume > 0)) problems.push("part " + i + " (" + p.slot + ") is not a closed solid: " + JSON.stringify(c)); const b = P.bounds(p.mesh); mn = mn.map((x, j) => Math.min(x, b.mn[j])); mx = mx.map((x, j) => Math.max(x, b.mx[j])); tris += p.mesh.f.reduce((s, f) => s + f.v.length - 2, 0); });
  if (tris > MAX_TRIS) problems.push(tris + " triangles, the limit is " + MAX_TRIS); const move = [1, 0, 0, -(mn[0] + mx[0]) / 2, 0, 1, 0, -mn[1], 0, 0, 1, -(mn[2] + mx[2]) / 2];   // centred, standing on the floor
  k.parts.forEach((p) => { p.mesh = X.transform(p.mesh, move); });
  return { id, industry: set.industry, name: a.name, vibes: a.vibes, tags: a.tags, parts: k.parts, look: a.look || {}, inVibe: a.inVibe || {}, size: mx.map((x, j) => +(x - mn[j]).toFixed(4)), tris, problems };
}
// the finishes an asset wears: the natural look takes the recipe's own colours, a vibe replaces them, except where the recipe says otherwise (inVibe)
const finishes = (asset, look) => (look === "natural" ? Object.assign({}, LOOKS.natural, asset.look) : Object.assign({}, LOOKS[look], asset.inVibe[look]));

async function main(out, opt) {
  const wasm = await loadWasm(), list = [], bad = [];
  for (const set of SETS) for (const id of Object.keys(set.assets)) { if (opt.only && !opt.only.includes(id)) continue; let a; try { a = make(set, id, wasm); } catch (e) { bad.push(id + ": " + e.message); continue; }
    a.problems.forEach((p) => bad.push(id + ": " + p)); const files = {};
    for (const look of opt.looks || Object.keys(LOOKS)) { const file = look === "natural" ? "models/" + id + ".glb" : "vibes/" + look + "/" + id + ".glb", buf = writeGLB(a.parts, finishes(a, look), { id, name: a.name, extras: { industry: a.industry, look } }); fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true }); fs.writeFileSync(path.join(out, file), buf); files[look] = { file, bytes: buf.length }; }
    list.push({ id, name: a.name, industries: [a.industry], vibes: a.vibes, tags: a.tags, size: a.size, tris: a.tris, style: "stylised", license: "own work", files }); console.log(id.padEnd(22), String(a.tris).padStart(6) + " triangles", a.size.join(" x ") + " m", (Object.values(files)[0].bytes / 1024).toFixed(0) + " KB"); }
  if (!opt.only) fs.writeFileSync(path.join(out, "catalog.json"), JSON.stringify({ count: list.length, looks: Object.keys(LOOKS), items: list }, null, 1));
  if (bad.length) { console.error("\nNot right yet:\n  " + bad.join("\n  ")); process.exitCode = 1; } return list;
}
if (require.main === module) { const arg = (n) => { const a = process.argv.find((x) => x.startsWith(n + "=")); return a && a.slice(n.length + 1).split(","); }; main(path.resolve(process.argv[2] || "asset-out"), { only: arg("only"), looks: arg("looks") }); }
module.exports = { make, finishes, main, SETS };
