#!/usr/bin/env node
"use strict";
// Renders a look pack on the owned preview photo and writes the Photoshop import file.
//   node tools/products/render-looks.js <pack module> <photo.rgba> <w> <h> <outdir>
// Writes <outdir>/<file>.json (Library > Import in the plugin: [{ name, p }]) and <outdir>/renders/NN.png
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const PNG = require(path.join(ROOT, "shared/png.js"));
const [mod, raw, w, h, out] = process.argv.slice(2);
const pack = require(path.resolve(mod));
const E = require(path.join(ROOT, "plugins", pack.tool, "js/engine.js"));
const S = require(path.join(ROOT, "plugins", pack.tool, "js/state.js"));
const W = +w, H = +h, data = new Uint8Array(fs.readFileSync(raw));
fs.mkdirSync(path.join(out, "renders"), { recursive: true });
(async () => {
  const names = new Set();
  for (const [i, L] of pack.looks.entries()) {
    if (names.has(L.name)) throw new Error("duplicate name " + L.name); names.add(L.name);
    const P = S.merge(S.DEFAULTS, L.p);
    const src = { w: W, h: H, c: 4, data: new Uint8Array(data) };
    const res = await E.render(src, P, {});
    const rgb = E.composite(res, { type: "white" }, src);
    fs.writeFileSync(path.join(out, "renders", String(i).padStart(2, "0") + ".png"), PNG.encodePNG(rgb, res.w, res.h, 3));
    process.stdout.write(".");
  }
  // import file: the plugin's own "Export all" shape, names prefixed with the pack so they group together
  const file = pack.looks.map((L) => ({ name: pack.pack + " - " + L.name, p: L.p }));
  fs.writeFileSync(path.join(out, pack.file), JSON.stringify(file, null, 2));
  fs.writeFileSync(path.join(out, "looks.txt"), pack.looks.map((L, i) => `${String(i).padStart(2, "0")}\t${L.cat}\t${L.name}`).join("\n") + "\n");
  console.log("\n" + pack.name + ": " + pack.looks.length + " looks");
})().catch((e) => { console.error(e); process.exit(1); });
