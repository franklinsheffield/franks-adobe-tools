#!/usr/bin/env node
"use strict";
// Applies Lab looks to the stream screen base art (1920x1080 .rgba files from stream-screens.py).
//   node tools/products/stream-fx.js <basedir with *.rgba> <outdir>
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const PNG = require(path.join(ROOT, "shared/png.js"));
const [inDir, out] = process.argv.slice(2);
const STYLES = [
  { slug: "crt", tool: "crt-phaser", look: "Trinitron", extra: { finish: { brightness: 140 } } },
  { slug: "dither", tool: "dithers-brew", look: "RGB split (Bayer 4x4)" },
  { slug: "glow", tool: "mobglow", look: "Neon Bloom" }
];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(inDir).filter((x) => x.endsWith(".rgba"))) {
    const data = new Uint8Array(fs.readFileSync(path.join(inDir, f)));
    for (const st of STYLES) {
      const E = require(path.join(ROOT, "plugins", st.tool, "js/engine.js")), S = require(path.join(ROOT, "plugins", st.tool, "js/state.js"));
      const pr = S.PRESETS.find((p) => p.name === st.look); if (!pr) throw new Error("no look " + st.look);
      const src = { w: 1920, h: 1080, c: 4, data: new Uint8Array(data) };
      const res = await E.render(src, S.merge(S.merge(S.DEFAULTS, pr.p), st.extra || {}), {});
      const rgb = E.composite(res, { type: "black" }, src);
      fs.writeFileSync(path.join(out, f.replace(".rgba", "_" + st.slug + ".png")), PNG.encodePNG(rgb, res.w, res.h, 3));
      process.stdout.write(".");
    }
  }
  console.log(" done");
})().catch((e) => { console.error(e); process.exit(1); });
