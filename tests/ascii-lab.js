"use strict";
// ASCII Lab 1.0 (spec 2026-12-04): engine, phrase modes, colour map drivers, font sheets, panel.
const path = require("path");
const assert = require("assert");
const ROOT = path.resolve(__dirname, "..");

module.exports = async function (t) {
  const E = require("../plugins/ascii-lab/js/engine.js");
  const S = require("../plugins/ascii-lab/js/state.js");
  const Fonts = require("../plugins/ascii-lab/js/fonts.js");
  const A3 = require("../plugins/ascii-lab/core/ascii3.js");
  const src = E.demoImage(160, 120);
  const ink = (rgba) => { let s = 0; for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) s++; return s; };
  const glyphs = (res) => res.layers.filter((L) => /^Glyphs/.test(L.name));

  await t("ASCII Lab: 14 looks, all render deterministically with a Paper + Glyphs layer", async () => {
    assert.strictEqual(S.PRESETS.length, 14);
    for (const pr of S.PRESETS) {
      const P = S.merge(S.DEFAULTS, pr.p); P.scale = 1;
      const a = await E.render(src, P), b = await E.render(src, P);
      assert.ok(glyphs(a).length >= 1 && glyphs(a).some((L) => ink(L.rgba) > 50), pr.name + " prints glyphs");
      a.layers.forEach((L, i) => assert.deepStrictEqual(Buffer.from(L.rgba), Buffer.from(b.layers[i].rgba), pr.name + " deterministic"));
    }
  });

  await t("ASCII Lab: every glyph is one solid colour per cell; Tone driver follows the gradient ends", async () => {
    const P = S.merge(S.DEFAULTS, { ascii: { size: 10 }, map: { driver: "across", angle: 0, stops: [{ c: "#FF0000", p: 0 }, { c: "#0000FF", p: 100 }] } }); P.scale = 1;
    const res = await E.render(src, P), L = glyphs(res)[0].rgba, W = res.w;
    const G = A3.geom({ font: "classic", cell: 10 });
    const seen = {};
    for (let i = 0; i < L.length / 4; i++) if (L[i * 4 + 3]) {
      const x = i % W, y = (i / W) | 0, k = Math.floor(x / G.cw) + "," + Math.floor(y / G.ch), c = L[i * 4] + "," + L[i * 4 + 2];
      assert.ok(!seen[k] || seen[k] === c, "cell " + k + " has two colours"); seen[k] = c;
    }
    let left = null, right = null;
    for (let i = 0; i < L.length / 4; i++) if (L[i * 4 + 3]) { const x = i % W; if (x < 20 && !left) left = [L[i * 4], L[i * 4 + 2]]; if (x > W - 20 && !right) right = [L[i * 4], L[i * 4 + 2]]; }
    assert.ok(left[0] > left[1] && right[1] > right[0], "Across 0 deg runs red (left) to blue (right)");
  });

  await t("ASCII Lab: Steps splits glyphs into one layer per band; Photo driver uses the photo's colour", async () => {
    const P = S.merge(S.DEFAULTS, { map: { steps: 4 } }); P.scale = 1;
    const res = await E.render(src, P);
    assert.ok(glyphs(res).length >= 3 && glyphs(res).length <= 4, "bands " + glyphs(res).length);
    const Q = S.merge(S.DEFAULTS, { map: { driver: "photo", paper: "none", glow: 0, fill: 0 } }); Q.scale = 1;
    const r2 = await E.render(src, Q);
    assert.strictEqual(r2.layers.length, 1, "Paper none = glyphs only");
    const R = S.merge(S.DEFAULTS, { map: { glow: 60, fill: 50 } }); R.scale = 1;
    const r3 = await E.render(src, R), names = r3.layers.map((L) => L.name);
    assert.deepStrictEqual(names, ["Paper", "Background glyphs", "Glyphs", "Glow"]);
    assert.strictEqual(r3.layers[3].blend, "SCREEN");
  });

  await t("ASCII Lab: Palette driver uses only gradient stop colours; Overlap bands print on both neighbours and blend Lighten (ported from Dithers)", async () => {
    const stops = [{ c: "#FF0000", p: 0 }, { c: "#00FF00", p: 50 }, { c: "#0000FF", p: 100 }];
    const P = S.merge(S.DEFAULTS, { map: { driver: "match", stops, paper: "none", glow: 0, fill: 0 } }); P.scale = 1;
    const L = glyphs(await E.render(src, P))[0].rgba, ok = new Set(["255,0,0", "0,255,0", "0,0,255"]);
    for (let i = 0; i < L.length / 4; i++) if (L[i * 4 + 3]) assert.ok(ok.has(L[i * 4] + "," + L[i * 4 + 1] + "," + L[i * 4 + 2]), "palette colour only");
    const Q = (ov) => { const q = S.merge(S.DEFAULTS, { map: { steps: 3, overlap: ov, paper: "none", glow: 0, fill: 0 } }); q.scale = 1; return q; };
    const a = glyphs(await E.render(src, Q(false))), b = glyphs(await E.render(src, Q(true)));
    const total = (ls) => ls.reduce((s2, l) => s2 + ink(l.rgba), 0);
    assert.ok(total(b) > total(a), "overlap prints more glyph pixels: " + total(b) + " vs " + total(a));
    assert.ok(b.every((l) => l.blend === "LIGHTEN") && a.every((l) => l.blend === "NORMAL"));
  });

  await t("ASCII Lab: Poem writes the phrase in reading order; once mode centres the poem; Phrase source draws big type", async () => {
    const lines = E._internal.phraseLines("AB\nCD\n\n");
    assert.deepStrictEqual(lines, ["AB", "CD"]);
    const n = 200 * 100, demand = new Uint8Array(n).fill(255);
    const r = E._internal.poemRender(demand, 200, 100, { font: "classic", cell: 8, text: "HI", repeat: true, fill: "bright" });
    assert.ok(r.order[0] === 0 && r.order[1] > 0, "order follows the letters");
    const once = E._internal.poemRender(demand, 200, 100, { font: "classic", cell: 8, text: "HI", repeat: false, fill: "bright" });
    let minX = 999, maxX = -1; for (let i = 0; i < n; i++) if (once.mask[i]) { const x = i % 200; minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
    assert.ok(minX > 10 && maxX < 190 && Math.abs((minX + maxX) / 2 - 100) < 30, "poem once is big and centred: " + minX + ".." + maxX);
    const pic = E._internal.phrasePicture(["HI"], "console", 200, 100, "center", 0);
    let on = 0; for (let i = 0; i < n; i++) if (pic[i]) on++;
    assert.ok(on > n * 0.08, "big type covers the frame");
  });

  await t("ASCII Lab fonts: a Photoshop glyph sheet is cut, scaled to the cell size and used by the engine", async () => {
    // fake a sheet: draw each character with the Console 8x8 font, scaled x8, one per line
    const size = 96, lead = Math.round(size * 1.6), asc = Math.round(size * 1.05), desc = Math.round(size * 0.45);
    const W = Math.round(size * 1.4), x0 = Math.round(size * 0.2), y0 = Math.round(size * 1.2), H = y0 + lead * Fonts.CHARS.length + desc + 8;
    const grey = new Uint8Array(W * H);
    Fonts.CHARS.split("").forEach((c, i) => {
      const g = A3.glyph("console", c); if (!g) return;
      const top = y0 + i * lead - 64;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (g[(y >> 3) * 8 + (x >> 3)]) grey[(top + y) * W + x0 + x] = 255;
    });
    const sheet = Fonts.cutSheet(grey, W, H, { x0, y0, lead, asc, desc });
    assert.strictEqual(sheet.h, Fonts.MASTER_H);
    Fonts.addMaster(Object.assign({ id: "ps:FakeMono", name: "Fake Mono", ps: "FakeMono" }, sheet));
    const id = Fonts.resolve("ps:FakeMono", 16);
    const f = A3.FONT_BY_ID[id];
    assert.ok(f && f.h === 15, "font drawn 1 px under the cell");
    assert.ok(A3.glyph(id, "#").some((v) => v) && !A3.glyph(id, " ").some((v) => v), "# has ink, space has none");
    const P = S.merge(S.DEFAULTS, { ascii: { font: "ps:FakeMono", size: 16 } }); P.scale = 1;
    const res = await E.render(src, P);
    assert.ok(ink(glyphs(res)[0].rgba) > 100, "renders with the installed font");
    assert.strictEqual(Fonts.resolve("ps:NotLoaded", 16), "classic", "unloaded fonts fall back to Classic");
    assert.ok(Fonts.isMono("Courier New") && Fonts.isMono("JetBrains Mono") && !Fonts.isMono("Helvetica"));
  });

  await t("ASCII Lab fonts: installed font list rebuilds the panel's Font dropdown (mono first, search)", async () => {
    const { loadPanel } = require("./harness.js");
    const P = await loadPanel(path.join(ROOT, "plugins", "ascii-lab"), { withDoc: false });
    const F = require(path.join(ROOT, "plugins", "ascii-lab", "js", "fonts.js"));
    F._setInstalled([{ id: "ps:CourierNewPSMT", name: "Courier New", ps: "CourierNewPSMT", mono: true }, { id: "ps:Helvetica", name: "Helvetica", ps: "Helvetica", mono: false }]);
    const sel = Array.from(P.document.querySelectorAll("select")).find((s) => Array.from(s.options).some((o) => o.value === "terminal"));
    const vals = Array.from(sel.options).map((o) => o.value);
    assert.ok(vals.includes("ps:CourierNewPSMT") && !vals.includes("ps:Helvetica"), vals.join(","));
  });
};
