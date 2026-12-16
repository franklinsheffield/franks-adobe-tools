#!/usr/bin/env node
"use strict";
// Lab Studio tests (no Electron needed):  npm test   (run npm run sync first)
const assert = require("assert");
const T = require("../src/tools.js"), Schema = require("../src/schema.js"), Raster = require("../src/raster.js");
const Print = require("../src/print.js"), Riso = require("../src/riso.js"), { art } = require("./art.js");
let failed = 0;
async function t(name, fn) { try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + String(e.stack || e).split("\n").slice(0, 4).join("\n     ")); } }

(async () => {
  await t("engines/ matches the plugin engines (npm run sync)", () => assert.deepStrictEqual(require("../tools/sync-engines.js").sync(true), []));

  const src = T.demoImage(72, 48);
  let total = 0;
  for (const tool of T.TOOLS) await t(tool.name + ": every look renders", async () => {
    const looks = T.looks(tool.id);
    assert.ok(looks.length >= 10, "expected 10+ looks, got " + looks.length);
    for (const l of looks) {
      const P = T.settingsFor(tool.id, l.i); P.scale = 0.5; P.fullW = 144; P.fullH = 96;
      const { rgb } = await T.render(tool.id, src, P);
      assert.strictEqual(rgb.length, src.w * src.h * 3, l.name);
      total++;
    }
  });
  await t("202 looks in total (Glow 4.0; ASCII looks moved from Dithers into ASCII Lab)", () => assert.strictEqual(total, 202));

  await t("settings panel: every tool gets controls, and set/get round-trips", () => {
    for (const tool of T.TOOLS) {
      const P = T.settingsFor(tool.id, 0), groups = Schema.build(tool.id, P), items = groups.flatMap((g) => g.items);
      assert.ok(items.length >= 15, tool.name + " has only " + items.length + " controls");
      for (const it of items) {
        if (it.kind === "number") { assert.ok(it.max > it.min, it.label); Schema.set(P, it.path, it.min); assert.strictEqual(Schema.get(P, it.path), it.min); }
        if (it.kind === "choice") assert.ok(it.options.includes(Schema.get(P, it.path)), tool.name + " " + it.label);
      }
      assert.ok(!items.some((i) => ["view", "out"].includes(i.path[0])), "view/out settings are hidden");
    }
  });

  await t("Proof mode: synced Proof Lab engine records, signs and verifies; Verify page is bundled", () => {
    const path = require("path"), fs = require("fs"), E = path.join(__dirname, "..", "engines", "proof-lab");
    const R = require(path.join(E, "record.js")), key = R.newKey(new Uint8Array(32).fill(4));
    const s = R.createSession({ key, title: "LS test" });
    s.step({ name: "Saved a.kra" }); s.step({ name: "Saved a.png" }, { bytes: Uint8Array.from([1, 2]), type: "image/png" });
    s.finish(Uint8Array.from([9]));
    assert.ok(R.verify(s.pack(), Uint8Array.from([9])).ok);
    assert.ok(fs.existsSync(path.join(E, "proof-lab-verify.html")));
  });

  await t("raster: fit, resize and mix", () => {
    const a = art(300, 200), f = Raster.fit(a, 100);
    assert.deepStrictEqual([f.w, f.h], [100, 67]);
    const r = Raster.resize(a, 450, 300); assert.deepStrictEqual([r.w, r.h, r.data.length], [450, 300, 450 * 300 * 4]);
    const rgb = new Uint8Array(300 * 200 * 3).fill(0), m0 = Raster.mix(rgb, a, 0), m100 = Raster.mix(rgb, a, 100);
    assert.strictEqual(m0[0], a.data[0]); assert.strictEqual(m100, rgb);
  });

  await t("riso: names unique, colours valid, sets use real inks", () => {
    assert.strictEqual(new Set(Riso.INKS.map((i) => i.name)).size, Riso.INKS.length);
    for (const i of Riso.INKS.concat(Riso.PAPERS)) assert.ok(/^#[0-9A-F]{6}$/i.test(i.hex), i.name);
    for (const s of Riso.SETS) for (const n of s.inks) assert.ok(Riso.byName(n), s.name + ": " + n);
  });

  const solid = (rgb, n) => { const d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) d.set([rgb[0], rgb[1], rgb[2], 255], i * 4); return { w: n, h: 1, c: 4, data: d }; };
  await t("print: paper gets no ink, an ink's own colour gets only that ink, black gets every ink", () => {
    const inks = ["#FF48B0", "#0078BF"];
    const white = Print.separate(solid([245, 240, 230], 4), inks, "#F5F0E6"), pink = Print.separate(solid([255, 72, 176], 4), inks, "#F5F0E6");
    const black = Print.separate(solid([0, 0, 0], 4), inks, "#F5F0E6");
    assert.ok(white[0][0] < 8 && white[1][0] < 8, "paper " + white[0][0] + "/" + white[1][0]);
    assert.ok(pink[0][0] > 200 && pink[1][0] < 40, "pink " + pink[0][0] + "/" + pink[1][0]);
    assert.ok(black[0][0] > 240 && black[1][0] > 240, "black " + black[0][0] + "/" + black[1][0]);
  });
  await t("print: transparent pixels are bare paper; density scales an ink", () => {
    const s = solid([0, 0, 0], 2); s.data[3] = 0;
    const p = Print.separate(s, ["#000000"], "#FFFFFF", [50]);
    assert.ok(p[0][0] < 5, "transparent " + p[0][0]); assert.ok(Math.abs(p[0][1] - 128) < 6, "density 50% " + p[0][1]);
  });
  await t("print: full job screens every ink and the proof is close to the artwork", async () => {
    const a = art(240, 180), names = ["Yellow", "Fluorescent Pink", "Blue", "Black"];
    const job = { inks: names.map((n, i) => ({ name: n, hex: Riso.byName(n).hex, angle: Print.ANGLES[4][i], density: 100 })), paper: Riso.PAPERS[0], screen: "fs", lpi: 45, dpi: 300 };
    const r = await Print.run(a, job);
    assert.strictEqual(r.masks.length, 4);
    for (const m of r.masks) assert.ok(m.some((v) => v > 0) && m.some((v) => v === 0), "plate has ink and paper");
    // compare 8x8 block averages (dithers are noisy per pixel)
    let err = 0, nb = 0;
    for (let by = 0; by < 180; by += 12) for (let bx = 0; bx < 240; bx += 12) {
      const s = [0, 0, 0], p = [0, 0, 0];
      for (let y = by; y < by + 12; y++) for (let x = bx; x < bx + 12; x++) for (let c = 0; c < 3; c++) { s[c] += a.data[(y * 240 + x) * 4 + c]; p[c] += r.proofRGB[(y * 240 + x) * 3 + c]; }
      for (let c = 0; c < 3; c++) err += Math.abs(s[c] - p[c]) / 144; nb += 3;
    }
    assert.ok(err / nb < 40, "mean block error " + (err / nb).toFixed(1));
  });
  await t("print checks: close angles, too-fine LPI, Riso fill-in, dithers skip angle checks", () => {
    const ink = (a) => ({ name: "I" + a, angle: a });
    assert.strictEqual(Print.check({ inks: [ink(15), ink(75)], screen: "round", lpi: 45, dpi: 600 }).length, 0);
    assert.ok(Print.check({ inks: [ink(15), ink(22)], screen: "round", lpi: 45, dpi: 600 }).some((w) => /moir/.test(w)));
    assert.ok(Print.check({ inks: [ink(0), ink(90)], screen: "round", lpi: 45, dpi: 600 }).some((w) => /moir/.test(w)), "0 and 90 are the same for dots");
    assert.ok(Print.check({ inks: [ink(45)], screen: "round", lpi: 100, dpi: 300 }).some((w) => /pixels per dot/.test(w)));
    assert.ok(Print.check({ inks: [ink(45)], screen: "round", lpi: 100, dpi: 1200 }).some((w) => /fill in/.test(w)));
    assert.strictEqual(Print.check({ inks: [ink(15), ink(15)], screen: "fs", lpi: 45, dpi: 600 }).length, 0);
  });
  await t("print sheet: margin, registration marks, label; PNG carries DPI", () => {
    const mask = new Uint8Array(100 * 80).fill(255), sh = Print.sheet(mask, 100, 80, { dpi: 300, label: "1 BLUE" });
    assert.deepStrictEqual([sh.w, sh.h], [100 + 150, 80 + 150]);
    assert.strictEqual(sh.grey[(75 + 40) * sh.w + 75 + 50], 0, "art area is ink");
    assert.strictEqual(sh.grey[37 * sh.w + 37], 0, "registration mark centre");
    const png = Print.png(sh.grey, sh.w, sh.h, 1, 300), s = Buffer.from(png).toString("latin1");
    const i = s.indexOf("pHYs"); assert.ok(i > 0, "pHYs chunk");
    assert.strictEqual(Buffer.from(png).readUInt32BE(i + 4), Math.round(300 / 0.0254));
  });
  await t("print notes list every ink and its file", () => {
    const n = Print.notes({ w: 1200, h: 900, dpi: 600, paper: Riso.PAPERS[1], screen: "round", lpi: 45, warnings: ["x"], inks: [{ name: "Blue", hex: "#0078BF", angle: 75, density: 100, file: "01-blue.png" }] });
    assert.ok(/Blue #0078BF\s+angle 75/.test(n) && /01-blue\.png/.test(n) && /! x/.test(n));
  });

  console.log(failed ? "\n" + failed + " failed" : "\nall passed");
  process.exit(failed ? 1 : 0);
})();
