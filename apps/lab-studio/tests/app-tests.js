#!/usr/bin/env node
"use strict";
// Lab Studio tests (no Electron needed):  npm test   (run npm run sync first)
const assert = require("assert");
const T = require("../src/tools.js"), Schema = require("../src/schema.js"), Raster = require("../src/raster.js");
const Pixel = require("../src/pixel.js"), Print = require("../src/print.js"), Riso = require("../src/riso.js"), { art } = require("./art.js");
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

  await t("watch folder: a save the system never reports is still found, once; old files are left alone", async () => {
    const fs = require("fs"), path = require("path"), { watchFolder } = require("../src/folder-watch.js"), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "ls-watch-")), f = (n) => path.join(dir, n), got = []; let event;
    fs.writeFileSync(f("old.kra"), "before");
    const w = watchFolder(dir, { settle: 60, every: 40, accept: (n) => n.endsWith(".kra"), onFile: (p) => got.push(path.basename(p)), watch: (d, cb) => { event = cb; return { close() {} }; } });
    try {
      event("change", "old.kra");                                   // late news of a save made before the start
      fs.writeFileSync(f("new.kra"), "1"); fs.writeFileSync(f("notes.txt"), "x"); await wait(400);
      assert.deepStrictEqual(got, ["new.kra"]);
      fs.writeFileSync(f("new.kra"), "22"); event("change", "new.kra"); event("change", "new.kra"); await wait(400);
      assert.deepStrictEqual(got, ["new.kra", "new.kra"]);
      for (let i = 0; i < 6; i++) { fs.appendFileSync(f("old.kra"), "part"); await wait(25); } await wait(400);
      assert.deepStrictEqual(got, ["new.kra", "new.kra", "old.kra"], "a file written in parts is one save");
    } finally { w.close(); }
    fs.writeFileSync(f("new.kra"), "after close"); await wait(200); assert.strictEqual(got.length, 3);
    fs.rmSync(dir, { recursive: true });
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

  // ---------- 2.1: effect stack and My looks ----------
  const Stack = require("../src/stack.js"), full = { w: 144, h: 96 };
  const bytes = (r) => Buffer.from(r.rgb), differ = (a, b) => Buffer.compare(bytes(a), bytes(b)) !== 0;
  await t("stack: one step gives exactly the picture the tool gives on its own", async () => {
    for (const tool of T.TOOLS) {
      const s = Stack.step(tool.id, 1), P = T.settingsFor(tool.id, 1); P.scale = 0.5; P.fullW = full.w; P.fullH = full.h; if (tool.id === "dithers-brew") P.ppi = P.ppi || 300;
      assert.ok(!differ(await Stack.render([s], src, full), await T.render(tool.id, src, P)), tool.name);
    }
  });
  await t("stack: order matters, switched-off steps are skipped, an empty stack is the picture", async () => {
    const [x, y] = [Stack.step(T.TOOLS[0].id, 0), Stack.step(T.TOOLS[1].id, 0)];
    const xy = await Stack.render([x, y], src, full), yx = await Stack.render([y, x], src, full), only = await Stack.render([x], src, full);
    assert.ok(differ(xy, yx)); assert.ok(differ(xy, only));
    y.on = false; assert.ok(!differ(await Stack.render([x, y], src, full), only));
    x.on = false; const none = await Stack.render([x, y], src, full);
    assert.strictEqual(none.rgb[0], src.data[0]); assert.strictEqual(none.rgb.length, src.w * src.h * 3);
  });
  await t("stack: strength 0 leaves the picture alone and Multiply only darkens", async () => {
    const s = Stack.step("dithers-brew", 0); s.blend.opacity = 0;
    const plain = await Stack.render([], src, full); assert.ok(!differ(await Stack.render([s], src, full), plain));
    s.blend = { mode: "MULTIPLY", opacity: 100 }; const m = await Stack.render([s], src, full); assert.ok(differ(m, plain));
    for (let i = 0; i < m.rgb.length; i++) assert.ok(m.rgb[i] <= plain.rgb[i] + 1, "brighter at " + i);
  });
  await t("stack: the cache gives the same picture and renders only what changed", async () => {
    const steps = [0, 1, 2].map((i) => Stack.step(T.TOOLS[i].id, 2)), cache = []; let ran = [];
    const go = () => { ran = []; return Stack.render(steps, src, full, { cache, onStep: (i) => ran.push(i) }); };
    await go(); assert.deepStrictEqual(ran, [0, 1, 2]); await go(); assert.deepStrictEqual(ran, []);
    steps[2].blend.opacity = 40; await go(); assert.deepStrictEqual(ran, [], "blending the last step needs no effect render");
    steps[1].blend.opacity = 40; const r = await go(); assert.deepStrictEqual(ran, [2]);
    assert.ok(!differ(r, await Stack.render(steps, src, full)), "cached and fresh pictures match");
  });
  await t("looks: every built-in look survives save, file and load, and renders the same", async () => {
    for (const tool of T.TOOLS) for (const l of T.looks(tool.id)) {
      const s = Stack.step(tool.id, l.i), e = JSON.parse(JSON.stringify(Stack.saveStep("mine", s))), back = Stack.loadStep(e);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(Stack.saveStep("mine", back))), e, tool.name + " / " + l.name);
    }
    const s = Stack.step(T.TOOLS[3].id, 4); s.blend = { mode: "SCREEN", opacity: 60 };
    assert.ok(!differ(await Stack.render([Stack.loadStep(JSON.parse(JSON.stringify(Stack.saveStep("n", s))))], src, full), await Stack.render([s], src, full)));
  });
  await t("looks: Photoshop panel looks have no tool name; the settings say which tool they are for", () => {
    for (const tool of T.TOOLS) for (const l of T.looks(tool.id)) assert.strictEqual(Stack.toolOf({ name: l.name, p: T.settingsFor(tool.id, l.i) }), tool.id, tool.name + " / " + l.name);
    assert.strictEqual(Stack.toolOf({ name: "x", p: { nothing: 1 } }), null);
  });
  await t("looks: a stack keeps order, off steps and blending; unknown tools and extra steps are left out", () => {
    const steps = [Stack.step(T.TOOLS[0].id, 1), Stack.step(T.TOOLS[2].id, 3)]; steps[1].on = false; steps[1].blend.mode = "SCREEN";
    const e = JSON.parse(JSON.stringify(Stack.saveStack("s", steps))); e.steps.push({ tool: "nope", p: {} }, null);
    const back = Stack.loadStack(e); assert.deepStrictEqual(back.map((s) => [s.tool, s.on, s.blend.mode]), steps.map((s) => [s.tool, s.on, s.blend.mode]));
    e.steps = Array(20).fill(e.steps[0]); assert.strictEqual(Stack.loadStack(e).length, Stack.MAX);
  });

  console.log(failed ? "\n" + failed + " failed" : "\nall passed");
  process.exit(failed ? 1 : 0);
})();
