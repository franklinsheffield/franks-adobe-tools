#!/usr/bin/env node
"use strict";
// Lab Studio tests (no Electron needed):  npm test   (run npm run sync first)
const assert = require("assert");
const T = require("../src/tools.js"), Schema = require("../src/schema.js"), Raster = require("../src/raster.js");
const Pixel = require("../src/pixel.js"), Print = require("../src/print.js"), Riso = require("../src/riso.js"), Garment = require("../src/garment.js"), { art } = require("./art.js");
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

  await t("raster: transparent edges keep their colour when resized", () => {
    const d = new Uint8Array(8 * 8 * 4); for (let p = 0; p < 64; p++) if (p % 8 >= 4) d.set([255, 255, 255, 255], p * 4);
    for (const r of [Raster.resize({ w: 8, h: 8, c: 4, data: d }, 21, 21), Raster.fit({ w: 8, h: 8, c: 4, data: d }, 3)]) {
      let soft = 0; for (let p = 0; p < r.w * r.h; p++) { const a = r.data[p * 4 + 3]; if (a) assert.strictEqual(r.data[p * 4], 255, "white stays white"); if (a && a < 255) soft++; }
      assert.ok(soft > 0);
    }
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


  // ---------- Print Lab on shirts ----------
  const RYB = Garment.SETS[0].inks.map((n, i) => ({ name: n, hex: Riso.byName(n).hex, angle: Print.ANGLES[3][i], density: 100 }));
  const shirt = (o) => Object.assign({ on: "shirt", garment: { name: "Black", hex: "#1A1A1A" }, inks: RYB, base: { density: 100, angle: null }, choke: 0, trap: 0, knock: 28, screen: "round", lpi: 45, dpi: 300, scale: 1 }, o);
  // picture from a function (x, y) -> [r, g, b] or null (transparent)
  const pic = (w, h, fn) => { const d = new Uint8Array(w * h * 4); for (let p = 0; p < w * h; p++) { const c = fn(p % w, (p / w) | 0); if (c) d.set([c[0], c[1], c[2], 255], p * 4); } return { w, h, c: 4, data: d }; };
  const RED = [241, 80, 96], WHITE = [255, 255, 255];
  await t("shirt: garments, ink sets and base angles are valid", () => {
    for (const g of Garment.GARMENTS) assert.ok(/^#[0-9A-F]{6}$/.test(g.hex), g.name);
    for (const s of Garment.SETS) for (const n of s.inks) assert.ok(Riso.byName(n), n);
    for (let n = 1; n <= 4; n++) {
      const inks = Print.ANGLES[n].map((angle, i) => ({ name: "I" + i, hex: "#FF0000", angle }));
      assert.deepStrictEqual(Garment.check(shirt({ inks, choke: 0.5, dpi: 600 })), [], n + " inks are warning-free with the default base angle");
    }
  });
  await t("shirt: base goes under colour and white, never under shirt-coloured, black or transparent art", () => {
    const s = Garment.separate(pic(5, 1, (x) => [[26, 26, 26], [0, 0, 0], null, RED, WHITE][x]), shirt());
    assert.deepStrictEqual(Array.from(s.base.subarray(0, 3)), [0, 0, 0]);
    for (const pl of s.planes) assert.deepStrictEqual(Array.from(pl.subarray(0, 3)), [0, 0, 0], "no ink on bare shirt");
    assert.deepStrictEqual([s.base[3], s.planes[0][3]], [255, 255], "an ink's own colour = solid ink on solid white");
    assert.strictEqual(s.base[4], 255); assert.ok(s.planes.every((pl) => pl[4] < 8), "white art = base only");
  });
  await t("shirt: neutral greys on black use white only, so white lettering has no stray colour dots", () => {
    const s = Garment.separate(pic(256, 1, (x) => [x, x, x]), shirt());
    for (const pl of s.planes) for (let x = 0; x < 256; x++) assert.ok(pl[x] < 6, "grey " + x + " gets ink " + pl[x]);
  });
  await t("shirt: black on a red shirt prints straight on the shirt; knock out drops near-shirt darks", () => {
    const inks = RYB.concat({ name: "Black", hex: "#000000", angle: 0, density: 100 }), red = { name: "Red", hex: "#B3202C" };
    const s = Garment.separate(pic(2, 1, (x) => (x ? [179, 32, 44] : [0, 0, 0])), shirt({ garment: red, inks }));
    assert.strictEqual(s.base[0], 0); assert.ok(s.planes[3][0] > 200, "black " + s.planes[3][0]); assert.ok(s.planes.every((pl) => pl[1] === 0));
    const navy = { name: "Navy", hex: "#1B2440" }, k = (knock) => Garment.separate(pic(1, 1, () => [0, 0, 0]), shirt({ garment: navy, inks, knock })).planes.some((pl) => pl[0] > 60);
    assert.ok(k(28)); assert.ok(!k(70));
  });
  await t("shirt: the unscreened plates rebuild in-gamut colours on every shirt (linear light)", () => {
    const cols = [WHITE, RED, [255, 232, 0], [50, 85, 164], [128, 128, 128], [200, 60, 60]];
    for (const garment of Garment.GARMENTS) {
      const inks = RYB.concat({ name: "Black", hex: "#000000", angle: 0, density: 100 }), s = Garment.separate(pic(6, 1, (x) => cols[x]), shirt({ garment, inks, knock: 8 }));
      const out = Garment.proof(s.base, s.planes, inks.map((k) => k.hex), garment.hex, 6, 1);
      cols.forEach((c, x) => { for (let i = 0; i < 3; i++) assert.ok(Math.abs(Math.pow(out[x * 3 + i] / 255, 2.2) - Math.pow(c[i] / 255, 2.2)) < 0.06, garment.name + " " + c + " -> " + Array.from(out.subarray(x * 3, x * 3 + 3))); });
    }
  });
  const box = (c) => pic(80, 80, (x, y) => (x >= 20 && x < 60 && y >= 20 && y < 60 ? c : null));
  const width = (m, w, y) => { let n = 0; for (let x = 0; x < w; x++) if (m[y * w + x] >= 128) n++; return n; };
  const pt = (px) => px * 72 / 300;   // points for a pixel count at 300 DPI
  await t("shirt: choke pulls the base in by the asked amount, only under ink; colour keeps its size", async () => {
    const r = await Garment.run(box(RED), shirt({ choke: pt(4), screen: "b4" })), c = Garment._internal.choke;
    const w = Garment.separate(box(WHITE), shirt()).base, before = Uint8Array.from(w); c(w, 80, 80, 4, (p) => before[p] > 10, () => 0);
    assert.deepStrictEqual(w, before, "plain white keeps its shape");
    const b = Uint8Array.from(before), lost = c(b, 80, 80, 4, (p) => before[p] > 10, () => 1);
    assert.strictEqual(width(b, 80, 40), 32); assert.ok(Math.abs(lost - (1 - 32 * 32 / 1600)) < 0.01, "lost " + lost);
    assert.strictEqual(r.plates[0].name, "White underbase"); assert.strictEqual(r.plates[0].mask[40 * 80 + 22], 0, "bare edge"); assert.ok(width(r.plates[1].mask, 80, 40) >= 36);
    const edge = new Uint8Array(400).fill(255); c(edge, 20, 20, 2, () => true, () => 1);
    assert.strictEqual(width(edge, 20, 10), 16, "art that runs off the picture is choked there too");
  });
  await t("shirt: with a choke, a base shifted by less than the choke never shows outside the colour", () => {
    const s = Garment.separate(box(RED), shirt()), top = s.planes[0], c = Uint8Array.from(s.base);
    const peek = (m, dx, dy) => { let n = 0; for (let y = 4; y < 76; y++) for (let x = 4; x < 76; x++) if (m[(y - dy) * 80 + x - dx] > 128 && top[y * 80 + x] < 128) n++; return n; };
    Garment._internal.choke(c, 80, 80, 4, (p) => s.base[p] > 10, () => 1);
    assert.ok(peek(s.base, 3, 0) > 0, "unchoked base peeks out");
    for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [3, 3], [-4, 4]]) assert.strictEqual(peek(c, dx, dy), 0, dx + "," + dy);
  });
  await t("shirt: trap spreads the lighter ink under the darker one only, not onto shirt or white", () => {
    const Y = RYB[1], B = RYB[2], w = 60, y = new Uint8Array(w * 9), b = new Uint8Array(w * 9);
    for (let p = 0; p < y.length; p++) { const x = p % w; if (x >= 10 && x < 30) y[p] = 255; if (x >= 30 && x < 50) b[p] = 255; }
    const [y2, b2] = Garment._internal.trap([y, b], [Y, B], w, 9, 3);
    assert.deepStrictEqual([width(y2, w, 4), y2[4 * w + 32], y2[4 * w + 33], y2[4 * w + 9]], [23, 255, 0, 0]);
    assert.deepStrictEqual(b2, b);
  });
  await t("shirt: full job order, white only, white shirt, strength 0, blank art", async () => {
    const a = art(160, 120), names = async (o, img) => { const r = await Garment.run(img || a, shirt(o)); return [r.plates.map((k) => k.name), r]; };
    assert.deepStrictEqual((await names({}))[0], ["White underbase", "Bright Red", "Yellow", "Medium Blue"]);
    const [wo, r] = await names({ inks: [] }); assert.deepStrictEqual(wo, ["White underbase"]);
    for (let p = 0; p < 160 * 120; p++) assert.ok(r.proofRGB[p * 3] === r.proofRGB[p * 3 + 2], "white on black is neutral");
    for (const m of r.plates) assert.ok(m.mask.every((v) => v === 0 || v === 255), "film has no greys");
    assert.ok(!(await names({ garment: { name: "White", hex: "#FFFFFF" } }))[0].includes("White underbase"));
    const [off, r0] = await names({ base: { density: 0, angle: null } }); assert.strictEqual(off.length, 3); assert.ok(r0.warnings.some((w) => /Underbase is off/.test(w)));
    const [, blank] = await names({}, pic(20, 20, () => [20, 20, 20])); assert.ok(blank.warnings.some((w) => /Nothing to print/.test(w)));
  });
  await t("dtf: hard transparency, choked white stays inside the art, knocked-out shirt colour", async () => {
    const src = pic(80, 80, (x, y) => (x >= 20 && x < 60 && y >= 20 && y < 60 ? (x < 40 ? RED : WHITE) : [26, 26, 26]));
    for (const screen of ["solid", "round"]) {
      const r = await Garment.run(src, shirt({ on: "dtf", screen, lpi: 25, choke: pt(3) })), al = (x, y) => r.colour[(y * 80 + x) * 4 + 3], wh = r.plates[0].mask;
      for (let p = 0; p < 6400; p++) { const v = r.colour[p * 4 + 3]; assert.ok(v === 0 || v === 255); if (wh[p]) assert.strictEqual(v, 255, "white outside the art"); }
      assert.strictEqual(al(5, 5), 0); assert.strictEqual(al(50, 40), 255);
      assert.strictEqual(wh[40 * 80 + 59], 255, "plain white is not choked");
      if (screen === "solid") { assert.deepStrictEqual(Array.from(r.colour.subarray((40 * 80 + 30) * 4, (40 * 80 + 30) * 4 + 4)), RED.concat(255)); assert.strictEqual(wh[40 * 80 + 21], 0); assert.strictEqual(wh[40 * 80 + 24], 255); }
    }
    const soft = pic(4, 1, () => RED); soft.data[3] = 60; soft.data[7] = 200;
    const r = await Garment.run(soft, shirt({ on: "dtf", screen: "solid" })); assert.deepStrictEqual([0, 1, 2].map((p) => r.colour[p * 4 + 3]), [0, 255, 255]);
    assert.deepStrictEqual(Array.from(r.colour.subarray(4, 7)), RED, "soft edge keeps the art colour");
  });
  await t("dtf and shirt checks, notes", () => {
    const has = (o, re) => Garment.check(shirt(Object.assign({ choke: 0.5, dpi: 600 }, o))).some((w) => re.test(w));
    assert.ok(has({ on: "dtf", lpi: 45 }, /0\.5 mm/)); assert.ok(!has({ on: "dtf", lpi: 25 }, /0\.5 mm/)); assert.ok(!has({ on: "dtf", screen: "solid" }, /0\.5 mm/)); assert.ok(has({ on: "dtf", screen: "fs" }, /Solid/));
    assert.ok(has({ choke: 0 }, /No choke/)); assert.ok(has({ choke: 0.1 }, /under one pixel/)); assert.ok(has({ lpi: 80, dpi: 1200 }, /65 LPI/)); assert.ok(!has({ lpi: 90, dpi: 1200 }, /Riso/));
    const n = Garment.notes({ w: 3000, h: 3000, job: shirt(), warnings: [], plates: [{ name: "White underbase", hex: "#FFFFFF", white: true, angle: 0, density: 100, file: "01-white-underbase.png" }, { name: "Yellow", hex: "#FFE800", angle: 75, density: 100, file: "02-yellow.png" }] });
    assert.ok(/1\. White underbase.*flash/.test(n) && /02-yellow\.png/.test(n) && /180-225/.test(n));
  });

  // ---------- Pixel Lab ----------
  await t("pixel: palettes are valid, unique ids, community palettes credited", () => {
    assert.strictEqual(new Set(Pixel.PALETTES.map((p) => p.id)).size, Pixel.PALETTES.length);
    for (const p of Pixel.PALETTES) { assert.ok(p.colors.length >= 2, p.id); for (const c of p.colors) assert.ok(/^#[0-9A-F]{6}$/.test(c), p.id + " " + c); if (p.group === "Community") assert.ok(p.credit, p.id); }
    assert.strictEqual(Pixel.palette("pico8").colors.length, 16); assert.strictEqual(Pixel.palette("gb").colors.length, 4);
  });
  await t("pixel: every look renders at its width using only palette colours", () => {
    const a = art(400, 300);
    Pixel.LOOKS.forEach((l, i) => {
      const P = Pixel.settings(i), r = Pixel.pixelate(a, P), pad = P.outline === "outer" ? 2 : 0;
      assert.strictEqual(r.w, Math.min(400, P.width) + pad, l.name + " width");
      const pal = new Set(r.palette.map((c) => c.join()));
      for (let p = 0; p < r.w * r.h; p++) if (r.data[p * 4 + 3]) assert.ok(pal.has([r.data[p * 4], r.data[p * 4 + 1], r.data[p * 4 + 2]].join()), l.name + " off-palette pixel");
      if (P.palette !== "auto") assert.ok(r.used.length <= Pixel.palette(P.palette).colors.length + (/^#/.test(P.outlineColor) ? 1 : 0), l.name);
    });
    assert.ok(Pixel.LOOKS.length >= 16);
  });
  await t("pixel: OKLab round-trips and the matcher picks the exact palette colour", () => {
    for (const c of [[0, 0, 0], [255, 255, 255], [255, 0, 77], [41, 173, 255]]) assert.deepStrictEqual(Pixel.fromOklab(...Pixel.oklab(...c)), c);
    const pal = Pixel.palette("pico8").colors.map(Pixel.hex), near = Pixel._internal.matcher(pal);
    pal.forEach((c, k) => assert.strictEqual(near(c[0], c[1], c[2]), k));
  });
  await t("pixel: auto palette finds the colours of a flat image", () => {
    const img = { w: 30, h: 10, c: 4, data: new Uint8Array(300 * 4) }, cols = [[255, 0, 0], [0, 128, 255], [250, 240, 40]];
    for (let i = 0; i < 300; i++) img.data.set(cols[Math.floor((i % 30) / 10)].concat(255), i * 4);
    const pal = Pixel.autoPalette(img, 3);
    for (const c of cols) assert.ok(pal.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < 6), "missing " + c);
  });
  await t("pixel: dominant downscale keeps hard edges; dithers mix two colours on mid grey", () => {
    const img = { w: 8, h: 8, c: 4, data: new Uint8Array(256) };
    for (let p = 0; p < 64; p++) { const v = (p % 8) < 3 ? 0 : 255; img.data.set([v, v, v, 255], p * 4); }
    const d = Pixel._internal.downscale(img, 1, 1, "dominant"); assert.strictEqual(d.data[0], 255, "majority colour, not the average");
    const grey = { w: 16, h: 16, c: 4, data: new Uint8Array(1024).fill(128) };
    for (const dither of ["bayer4", "fs", "atkinson"]) {
      const r = Pixel.pixelate(grey, { width: 16, palette: "bw", autoTone: false, orphans: false, dither, ditherAmount: 100 });
      assert.strictEqual(r.used.length, 2, dither);
    }
    assert.strictEqual(Pixel.pixelate(grey, { width: 16, palette: "bw", autoTone: false }).used.length, 1, "no dither = flat");
  });
  await t("pixel: background removal, outer outline, inner outline, lone pixels", () => {
    const img = { w: 20, h: 20, c: 4, data: new Uint8Array(1600) };
    for (let p = 0; p < 400; p++) { const x = p % 20, y = (p / 20) | 0, inside = x >= 6 && x < 14 && y >= 6 && y < 14; img.data.set(inside ? [255, 0, 77, 255] : [255, 241, 232, 255], p * 4); }
    img.data.set([0, 0, 0, 255], (2 * 20 + 2) * 4);    // a speck in the background
    const r = Pixel.pixelate(img, { width: 20, palette: "pico8", removeBg: true, outline: "outer", outlineColor: "darkest", autoTone: false });
    assert.deepStrictEqual([r.w, r.h], [22, 22]);
    const at = (x, y) => Array.from(r.data.subarray((y * 22 + x) * 4, (y * 22 + x) * 4 + 4));
    assert.strictEqual(at(0, 0)[3], 0, "background removed");
    assert.deepStrictEqual(at(6, 10), [0, 0, 0, 255], "outline left of the square");
    assert.deepStrictEqual(at(10, 10), [255, 0, 77, 255], "fill kept");
    assert.strictEqual(at(3, 3)[3], 0, "speck dropped");
    const inner = Pixel.pixelate(img, { width: 20, palette: "pico8", removeBg: true, outline: "inner", autoTone: false });
    assert.deepStrictEqual([inner.w, inner.h], [20, 20]);
    assert.deepStrictEqual(Array.from(inner.data.subarray((10 * 20 + 6) * 4, (10 * 20 + 6) * 4 + 4)), [0, 0, 0, 255], "inner edge");
  });
  await t("pixel: pixel-perfect removes the corner of a 1 px stair line only", () => {
    const w = 6, idx = new Int16Array(36).fill(-1);
    [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]].forEach(([x, y]) => (idx[y * w + x] = 1));
    const out = Pixel._internal.pixelPerfect(idx, w, 6);
    assert.ok(out[1 * w + 1] === -1 || out[1] === -1, "an L corner is removed");
    const sq = new Int16Array(36).fill(-1); [[1, 1], [2, 1], [1, 2], [2, 2]].forEach(([x, y]) => (sq[y * w + x] = 1));
    assert.deepStrictEqual(Array.from(Pixel._internal.pixelPerfect(sq, w, 6)), Array.from(sq), "2x2 block untouched");
  });
  await t("pixel: palette files round-trip (.gpl, .hex, .pal) and PNG strips", () => {
    const cols = Pixel.palette("sweetie16").colors;
    for (const f of ["gpl", "hex", "pal"]) assert.deepStrictEqual(Pixel.parsePalette(Pixel.paletteFile(cols, f, "S")), cols, f);
    const sw = Pixel.swatch(cols, 4); assert.deepStrictEqual([sw.w, sw.h], [32, 8]);
    assert.deepStrictEqual(Pixel.paletteFromImage(sw), cols);
  });
  await t("pixel: upscale, trim and sprite sheet + TexturePacker JSON", () => {
    const f = (x) => { const img = { w: 10, h: 10, c: 4, data: new Uint8Array(400) }; img.data.set([255, 0, 0, 255], (5 * 10 + x) * 4); return img; };
    const tr = Pixel.trimFrames([f(2), f(7)], 0); assert.deepStrictEqual([tr[0].w, tr[0].h], [6, 1], "union of opaque areas");
    const u = Pixel.upscale(f(2), 3); assert.deepStrictEqual([u.w, u.h], [30, 30]); assert.strictEqual(u.data[(16 * 30 + 7) * 4], 255);
    const sh = Pixel.sheet([f(1), f(2), f(3), f(4), f(5)], 2, null, "s.png");
    assert.deepStrictEqual([sh.img.w, sh.img.h], [20, 30]);
    assert.deepStrictEqual(sh.json.frames.frame_003.frame, { x: 10, y: 10, w: 10, h: 10 });
    assert.strictEqual(sh.json.meta.image, "s.png");
  });
  await t("pixel: shared palette is the same for every frame of a sheet", () => {
    const frames = [art(120, 90), art(90, 120)], P = Object.assign(Pixel.settings(14), { width: 32 });
    const pal = Pixel.sharedPalette(frames, P), a = Pixel.pixelate(frames[0], P, pal), b = Pixel.pixelate(frames[1], P, pal);
    assert.deepStrictEqual(a.palette.slice(0, pal.length), pal); assert.deepStrictEqual(b.palette.slice(0, pal.length), pal);
  });

  await t("pixel 2.0: Steady colours cuts frame-to-frame flicker on a noisy clip", () => {
    const base = art(96, 64), frames = [];
    for (let k = 0; k < 6; k++) { const f = { w: base.w, h: base.h, c: 4, data: Uint8Array.from(base.data) }; for (let i = 0; i < f.data.length; i += 4) for (let c = 0; c < 3; c++) f.data[i + c] = Math.max(0, Math.min(255, f.data[i + c] + ((i * 31 + k * 17 + c * 7) % 13) - 6)); frames.push(f); }
    const changes = (res) => { let n = 0; for (let k = 1; k < res.length; k++) for (let i = 0; i < res[k].index.length; i++) if (res[k].index[i] !== res[k - 1].index[i]) n++; return n; };
    const P0 = Object.assign({}, Pixel.DEFAULTS, { width: 48, palette: "sweetie16", steady: 0, orphans: false }), P1 = Object.assign({}, P0, { steady: 80 });
    const a = changes(Pixel.pixelateFrames(frames, P0)), b = changes(Pixel.pixelateFrames(frames, P1));
    assert.ok(b < a * 0.6, "steady " + b + " vs plain " + a);
  });
  await t("pixel 2.0: animated GIF round-trips, Aseprite JSON has tags, Godot .tres lists every frame", () => {
    const frames = [art(64, 48), art(64, 48), art(64, 48)], P = Object.assign({}, Pixel.DEFAULTS, { width: 24, palette: "pico8" });
    const res = Pixel.pixelateFrames(frames, P), g = Pixel.gif(res, res[0].palette, 125, 2);
    assert.strictEqual(String.fromCharCode(...g.slice(0, 6)), "GIF89a"); assert.strictEqual(g[g.length - 1], 0x3b);
    assert.strictEqual(g[6] | (g[7] << 8), res[0].w * 2);
    const sh = Pixel.sheet(res, 3, ["a", "b", "c"], "s.png"), tags = [{ name: "walk", from: 0, to: 2 }];
    const ase = Pixel.asepriteJson(sh.json, tags, 8, 2);
    assert.strictEqual(ase.frames.length, 3); assert.strictEqual(ase.frames[0].duration, 125); assert.deepStrictEqual(ase.meta.frameTags[0], { name: "walk", from: 0, to: 2, direction: "forward" });
    const tres = Pixel.godotTres(sh.json, tags, 8, "s.png", 2);
    assert.ok(/type="SpriteFrames"/.test(tres) && (tres.match(/AtlasTexture/g) || []).length === 3 && /&"walk"/.test(tres) && /speed": 8.0/.test(tres));
  });

  console.log(failed ? "\n" + failed + " failed" : "\nall passed");
  process.exit(failed ? 1 : 0);
})();
