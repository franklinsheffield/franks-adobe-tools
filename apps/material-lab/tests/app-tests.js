#!/usr/bin/env node
"use strict";
// Material Lab tests (no Electron needed):  npm test
const assert = require("assert"), fs = require("fs"), path = require("path"), os = require("os");
const M = require("../src/material.js"), T = require("../src/targets.js"), PNG = require("../src/png.js"), S = require("../src/sphere.js"), D = require("../src/depth.js");
const { CARDS } = require("../src/schema.js"), { bricks } = require("./art.js");
let failed = 0;
function t(name, fn) { try { fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + String(e.stack || e).split("\n").slice(0, 4).join("\n     ")); } }
const corr = (a, b) => { const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; sa += x * x; sb += y * y; } return s / Math.sqrt(sa * sb); };
const inRange = (f) => { for (let i = 0; i < f.length; i++) if (!(f[i] >= 0 && f[i] <= 1)) return false; return true; };

const photo = bricks(240, 200);
const lit = bricks(240, 240, { light: 0.6, seed: 3 });

t("12 looks, each renders every map of the right size, values 0..1", () => {
  assert.strictEqual(M.LOOKS.length, 12);
  for (let i = 0; i < M.LOOKS.length; i++) {
    const m = M.make(photo, M.lookSettings(i), 96);
    assert.strictEqual(m.w, 96); assert.strictEqual(m.h, 96);
    for (const d of M.MAPS) { assert.strictEqual(m[d.id].length, 96 * 96 * d.ch, M.LOOKS[i][0] + " " + d.id); assert.ok(inRange(m[d.id]), M.LOOKS[i][0] + " " + d.id + " out of range"); }
  }
});

t("height follows the bricks: raised bricks high, mortar low", () => {
  const P = M.lookSettings(1); P.source.tile = 0; P.source.square = false;
  const m = M.make(photo, P, 240), ref = bricks(240, 200).height;
  assert.ok(corr(m.height, ref) > 0.5, "corr " + corr(m.height, ref));
  P.height.invert = true; assert.ok(corr(M.make(photo, P, 240).height, ref) < -0.5, "invert flips it");
});

t("normal map: unit vectors, flat height gives straight-up normals, OpenGL green = up", () => {
  const w = 32, h = 32, flat = new Float32Array(w * h).fill(0.5), n = M.normalMap(flat, w, h, { strength: 100 }, true);
  for (let i = 0; i < w * h; i++) { assert.ok(Math.abs(n[i * 3] - 0.5) < 1e-6 && Math.abs(n[i * 3 + 2] - 1) < 1e-6); }
  // a ramp rising towards the top of the image (y = 0) must tilt the normal up: green > 0.5 in OpenGL, < 0.5 in DirectX
  const ramp = new Float32Array(w * h).map((_, i) => 1 - Math.floor(i / w) / h);
  const gl = M.normalMap(ramp, w, h, { strength: 100 }, false), dx = M.normalMap(ramp, w, h, { strength: 100, directx: true }, false), c = (16 * w + 16) * 3;
  assert.ok(gl[c + 1] < 0.4999, "surface rising towards the top faces down: OpenGL green < 0.5, got " + gl[c + 1]);
  assert.ok((gl[c + 1] - 0.5) * (dx[c + 1] - 0.5) < 0, "DirectX flips green");
  for (let i = 0; i < w * h; i++) { const x = gl[i * 3] * 2 - 1, y = gl[i * 3 + 1] * 2 - 1, z = gl[i * 3 + 2] * 2 - 1; assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-4); }
});

t("make tileable: the wrap-around seam is no bigger than normal neighbour differences", () => {
  const P = M.lookSettings(0); P.source.tile = 40; P.source.delight = 0;
  const m = M.make(lit, P, 128), a = m.albedo, w = 128;
  // across the wrap the tiled map shows the photo's own centre (continuous), so the seam step must match the
  // untiled photo's step between its two centre columns, and be much smaller than the untiled wrap step
  let seam = 0, centre = 0, rawSeam = 0;
  P.source.tile = 0; const raw = M.make(lit, P, 128).albedo;
  for (let y = 0; y < w; y++) for (let c = 0; c < 3; c++) {
    seam += Math.abs(a[(y * w + w - 1) * 3 + c] - a[(y * w) * 3 + c]);
    centre += Math.abs(raw[(y * w + 64) * 3 + c] - raw[(y * w + 63) * 3 + c]);
    rawSeam += Math.abs(raw[(y * w + w - 1) * 3 + c] - raw[(y * w) * 3 + c]);
  }
  assert.ok(seam <= centre * 1.1 + 1, "seam " + seam.toFixed(1) + " vs photo centre step " + centre.toFixed(1));
  assert.ok(seam < rawSeam * 0.5, "seam " + seam.toFixed(1) + " vs untiled " + rawSeam.toFixed(1));
});

t("remove lighting evens out the brightness gradient", () => {
  const P = M.lookSettings(0); P.source.tile = 0; P.source.square = false;
  const spread = (m) => { const w = m.w, h = m.h; let l = 0, r = 0; for (let y = 0; y < h; y++) for (let x = 0; x < 30; x++) { l += M.lum(...m.albedo.slice((y * w + x) * 3, (y * w + x) * 3 + 3)); r += M.lum(...m.albedo.slice((y * w + w - 1 - x) * 3, (y * w + w - 1 - x) * 3 + 3)); } return Math.abs(l - r) / (l + r); };
  P.source.delight = 0; const before = spread(M.make(photo, P, 240));
  P.source.delight = 100; const after = spread(M.make(photo, P, 240));
  assert.ok(after < before * 0.5, "before " + before.toFixed(3) + " after " + after.toFixed(3));
});

t("roughness, metallic and AO respond to their dials", () => {
  const P = M.lookSettings(0), m0 = M.make(photo, P, 64), mean = (f) => f.reduce((a, b) => a + b, 0) / f.length;
  P.rough.level = 20; assert.ok(mean(M.make(photo, P, 64).rough) < mean(m0.rough) - 0.3);
  assert.strictEqual(mean(m0.metal), 0, "Off = no metal");
  P.metal.mode = "Flat"; P.metal.level = 80; assert.ok(Math.abs(mean(M.make(photo, P, 64).metal) - 0.8) < 1e-6);
  P.metal.mode = "Bright areas"; P.metal.threshold = 40; const mm = mean(M.make(photo, P, 64).metal); assert.ok(mm > 0 && mm < 0.8, "mask " + mm);
  P.ao.strength = 0; assert.strictEqual(Math.min(...M.make(photo, P, 64).ao), 1, "strength 0 = white AO");
  P.ao.strength = 100; assert.ok(Math.min(...M.make(photo, P, 64).ao) < 0.8, "AO darkens the mortar");
});

t("non-square source: Crop to square off keeps the aspect", () => {
  const P = M.lookSettings(0); P.source.square = false; const m = M.make(photo, P, 120);
  assert.strictEqual(m.w, 120); assert.strictEqual(m.h, 100);
});

t("PNG: 8 and 16-bit grey, RGB, RGBA round-trip", () => {
  const w = 5, h = 3, g = new Float32Array(w * h).map((_, i) => i / (w * h - 1));
  for (const bits of [8, 16]) for (const ch of [1, 3, 4]) {
    const v = new Float32Array(w * h * ch).map((_, i) => (i % 17) / 16), d = PNG.decode(PNG.encode(v, w, h, ch, bits));
    assert.deepStrictEqual([d.w, d.h, d.bits, d.channels], [w, h, bits, ch]);
    const max = bits === 16 ? 65535 : 255, row = w * ch * bits / 8;
    for (let y = 0; y < h; y++) for (let i = 0; i < w * ch; i++) {
      const o = y * (row + 1) + 1 + i * bits / 8, got = bits === 16 ? (d.raw[o] << 8) | d.raw[o + 1] : d.raw[o];
      assert.strictEqual(got, Math.round(v[y * w * ch + i] * max));
    }
  }
  assert.ok(g);
});

t("export targets: names, packing, Unreal DirectX green, Unity smoothness, 16-bit height", () => {
  const m = M.make(photo, M.lookSettings(10), 32), n = 32 * 32;
  for (const [k, tg] of Object.entries(T.TARGETS)) {
    assert.ok(tg.files.length >= 4, k);
    for (const [suffix, ch, bits, fn] of tg.files) { const v = fn(m, n); assert.strictEqual(v.length, n * ch, k + " " + suffix); if (/height/i.test(suffix)) assert.strictEqual(bits, 16); }
  }
  const un = Object.fromEntries(T.TARGETS.unreal.files.map((f) => [f[0], f[3](m, n)]));
  for (let i = 0; i < n; i++) { assert.ok(Math.abs(un.Normal[i * 3 + 1] - (1 - m.normal[i * 3 + 1])) < 1e-6); assert.strictEqual(un.ORM[i * 3], m.ao[i]); assert.strictEqual(un.ORM[i * 3 + 1], m.rough[i]); assert.strictEqual(un.ORM[i * 3 + 2], m.metal[i]); }
  const ms = T.TARGETS.unity.files.find((f) => f[0] === "MetallicSmoothness")[3](m, n);
  for (let i = 0; i < n; i++) assert.ok(Math.abs(ms[i * 4 + 3] - (1 - m.rough[i])) < 1e-6);
  assert.strictEqual(T.fileName("unreal", "Old Brick!", "ORM"), "Old-Brick_ORM.png");
});

t("Pixel Scape: folder and plain file names its library reads as a PBR material", () => {
  const docs = path.join(os.tmpdir(), "ml-docs"), dir = T.pixelScapeDir(docs, "Metal plate");
  assert.strictEqual(dir, path.join(docs, "Pixel Scape", "Library", "Shaders", "Metal-plate"));
  // the same patterns as apps/worlds-brew-app/renderer/library-app.js pbrMaps()
  const src = fs.readFileSync(path.join(__dirname, "../../worlds-brew-app/renderer/library-app.js"), "utf8");
  const keys = eval("(" + src.match(/const PBR_KEYS = (\{[^\n]+\});/)[1] + ")");
  const files = T.TARGETS.pixelscape.files.map((f) => T.fileName("pixelscape", "Metal plate", f[0])).sort(), found = {};
  for (const f of files) for (const [k, re] of Object.entries(keys)) if (!found[k] && re.test(f) && !(k === "colour" && /(normal|rough|metal|height|disp)/i.test(f))) { found[k] = f; break; }
  assert.deepStrictEqual(found, { colour: "albedo.png", height: "height.png", metal: "metallic.png", normal: "normal.png", rough: "roughness.png" });
});

t("lit sphere preview renders, and the lit side is brighter than the far side", () => {
  const m = M.make(photo, M.lookSettings(1), 64), px = S.shade(m, 80, { light: { x: -0.8, y: 0 } });
  assert.strictEqual(px.length, 80 * 80 * 4);
  let l = 0, r = 0; for (let y = 30; y < 50; y++) { l += px[(y * 80 + 20) * 4]; r += px[(y * 80 + 60) * 4]; }
  assert.ok(l > r * 1.3, "left " + l + " right " + r);
  assert.strictEqual(S.shade(m, 40, { shape: "flat" }).length, 40 * 40 * 4);
});

t("every control has a label, help text, a valid range and a matching setting", () => {
  const P = M.defaults();
  for (const c of CARDS) for (const it of c.items) {
    assert.ok(it.label && it.help && it.help.length > 15, c.id + "." + it.k + " needs help text");
    assert.ok(it.k in P[c.id], c.id + "." + it.k + " is not a setting");
    if (it.kind === "num") assert.ok(it.max > it.min && P[c.id][it.k] >= it.min && P[c.id][it.k] <= it.max, c.id + "." + it.k);
    if (it.kind === "choice") assert.ok(it.options.includes(P[c.id][it.k]));
  }
  for (let i = 0; i < M.LOOKS.length; i++) { const L = M.lookSettings(i); for (const c of CARDS) for (const it of c.items) if (it.kind === "num") assert.ok(L[c.id][it.k] >= it.min && L[c.id][it.k] <= it.max, M.LOOKS[i][0] + " " + it.k); }
});

// ---------- 2.0 ----------
const flat = (w, h, fn) => { const rgb = new Float32Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = fn(x, y); rgb.set(v, (y * w + x) * 3); } return { w, h, rgb }; };

t("2.0 remove shine: glare hotspots pulled down, the rest left alone", () => {
  const img = flat(96, 96, (x, y) => (Math.hypot(x - 48, y - 48) < 6 ? [1, 1, 1] : [0.4, 0.3, 0.25]));
  const out = M.highlights(img, 100, true), c = (48 * 96 + 48) * 3, e = (10 * 96 + 10) * 3;
  assert.ok(out.rgb[c] < 0.7, "hotspot " + out.rgb[c]);
  assert.ok(Math.abs(out.rgb[e] - 0.4) < 1e-6, "base untouched");
  assert.strictEqual(M.highlights(img, 0, true), img, "0 = off");
});

t("2.0 even out colour: a big tint blotch is removed, small detail kept", () => {
  const img = flat(96, 96, (x, y) => [0.5 + (x < 48 ? 0.2 : 0) + ((x + y) % 2 ? 0.05 : -0.05), 0.4, 0.3]);
  const out = M.evenColour(img, 100, true), side = (o, x0) => { let s = 0; for (let y = 0; y < 96; y++) for (let x = x0; x < x0 + 20; x++) s += o.rgb[(y * 96 + x) * 3]; return s / 1920; };
  assert.ok(Math.abs(side(out, 14) - side(out, 62)) < 0.6 * Math.abs(side(img, 14) - side(img, 62)), "blotch " + side(out, 14).toFixed(3) + " vs " + side(out, 62).toFixed(3));
  const i = (40 * 96 + 40) * 3; assert.ok(Math.abs(Math.abs(out.rgb[i] - out.rgb[i + 3]) - 0.1) < 0.02, "checker detail kept");
});

t("2.0 break up repeats: changes the texture but it still tiles (seam score stays low)", () => {
  const P = M.lookSettings(0); P.source.tile = 40;
  const a = M.make(lit, P, 128); P.source.mix = 80; P.source.seed = 5; const b = M.make(lit, P, 128);
  let diff = 0; for (let i = 0; i < a.albedo.length; i++) diff += Math.abs(a.albedo[i] - b.albedo[i]);
  assert.ok(diff / a.albedo.length > 0.005, "mix changes the colour map");
  const sa = M.seamScore({ w: 128, h: 128, rgb: a.albedo }), sb = M.seamScore({ w: 128, h: 128, rgb: b.albedo });
  assert.ok(sb < sa * 1.3 + 0.1, "seam " + sa.toFixed(2) + " -> " + sb.toFixed(2));
  P.source.seed = 6; const c = M.make(lit, P, 128); let d2 = 0; for (let i = 0; i < c.albedo.length; i++) d2 += Math.abs(c.albedo[i] - b.albedo[i]);
  assert.ok(d2 > 0, "another pattern number gives another mix");
  P.source.tile = 0; P.source.square = false; const raw = M.make(lit, P, 128);
  assert.ok(M.seamScore({ w: raw.w, h: raw.h, rgb: raw.albedo }) > sb, "untiled seam is worse");
});

t("2.0 curvature: brick edges lighter than brick middles and mortar, flat = mid grey", () => {
  const P = M.lookSettings(1); P.source.tile = 0; P.source.square = false;
  const m = M.make(photo, P, 240); assert.ok(inRange(m.curv));
  const f = M.curvatureMap(new Float32Array(64).fill(0.3), 8, 8, { radius: 10, strength: 100 }, true);
  for (const v of f) assert.ok(Math.abs(v - 0.5) < 1e-6);
  const ref = photo.height; let edge = 0, ne = 0, mid = 0, nm = 0;
  for (let y = 2; y < 198; y++) for (let x = 2; x < 238; x++) {
    const i = y * 240 + x, isEdge = ref[i] === 1 && (ref[i - 2] === 0 || ref[i + 2] === 0 || ref[i - 480] === 0 || ref[i + 480] === 0);
    if (isEdge) { edge += m.curv[i]; ne++; } else if (ref[i] === 0) { mid += m.curv[i]; nm++; }
  }
  assert.ok(edge / ne > mid / nm + 0.05, "edges " + (edge / ne).toFixed(3) + " mortar " + (mid / nm).toFixed(3));
});

t("2.0 Unity HDRP mask map: R metallic, G AO, B detail 1, A smoothness; curvature in every engine target", () => {
  const m = M.make(photo, M.lookSettings(10), 32), n = 32 * 32;
  const mk = T.TARGETS.unityhdrp.files.find((f) => f[0] === "MaskMap")[3](m, n);
  for (let i = 0; i < n; i++) { assert.strictEqual(mk[i * 4], m.metal[i]); assert.strictEqual(mk[i * 4 + 1], m.ao[i]); assert.strictEqual(mk[i * 4 + 2], 1); assert.ok(Math.abs(mk[i * 4 + 3] - (1 - m.rough[i])) < 1e-6); }
  for (const k of ["blender", "unity", "unityhdrp", "unreal", "godot"]) assert.ok(T.TARGETS[k].files.some((f) => /curv/i.test(f[0])), k);
  assert.ok(!T.TARGETS.pixelscape.files.some((f) => /curv/i.test(f[0])), "Pixel Scape folder unchanged");
});

// ---------- AI depth (the model itself is not needed: these use a stand-in depth map) ----------
const square = bricks(240, 240, { seed: 9 });
const fakeDepth = () => D.finish(Float32Array.from(square.height, (v, i) => v * 0.5 + (i % 240) / 240 * 3 + 7), 240, 240);   // the true relief, on a strong camera tilt

t("AI depth input: multiples of 14, same crop as the maps, ImageNet scaling", () => {
  const a = D.prepareInput(photo, true); assert.deepStrictEqual([a.w, a.h, a.data.length], [518, 518, 518 * 518 * 3]);
  const b = D.prepareInput(photo, false); assert.strictEqual(b.w % 14 + b.h % 14, 0); assert.ok(Math.abs(b.w / b.h - 240 / 200) < 0.02);
  const long = D.prepareInput(bricks(400, 40), false); assert.ok(long.w <= 1036 && long.h >= 518, "very wide photos stay within the model's limits");
  const white = D.prepareInput({ w: 20, h: 20, data: new Uint8Array(1600).fill(255) }, true); assert.ok(Math.abs(white.data[0] - (1 - 0.485) / 0.229) < 1e-4);
});

t("AI depth clean-up: camera tilt removed, relief kept", () => { assert.ok(corr(fakeDepth().data, square.height) > 0.99); });

t("AI depth: bricks come out raised even when they are darker than the mortar; Invert only flips the fine detail", () => {
  const neg = { w: 240, h: 240, data: Uint8Array.from(square.data, (v, i) => (i % 4 === 3 ? 255 : 255 - v)) };
  const P = M.lookSettings(1); P.source.tile = 0;
  assert.ok(corr(M.make(neg, P, 240).height, square.height) < -0.4, "brightness alone gets it upside down");
  P.height.from = "AI depth"; assert.ok(corr(M.make(neg, P, 240, fakeDepth()).height, square.height) > 0.6);
  P.height.invert = true; assert.ok(corr(M.make(neg, P, 240, fakeDepth()).height, square.height) > 0.6);
});

t("AI depth: height still tiles, and Brightness results ignore the depth map", () => {
  const P = M.lookSettings(1), plain = M.make(square, P, 128).height; assert.deepStrictEqual(M.make(square, P, 128, fakeDepth()).height, plain);
  // the model's typical false slope (left low, right high) under a real relief must not leave a line anywhere: not at the wrap edge, not mid-tile
  const worst = (bend) => {
    const d = { w: 128, h: 128, data: new Float32Array(16384).map((_, i) => ((i % 128) / 127) ** 2 * bend + Math.sin((i % 128) / 5) + Math.sin(Math.floor(i / 128) / 5)) }, hm = M.make(square, P, 128, d).height, col = new Float32Array(128);
    assert.ok(inRange(hm)); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) col[x] += Math.abs(hm[y * 128 + (x + 1) % 128] - hm[y * 128 + x]) / 128;
    return Math.max(...col);
  };
  P.height.from = "AI depth"; P.height.fine = P.height.medium = 0; const level = worst(0), sloped = worst(6);
  assert.ok(sloped < level * 1.25, "worst step " + sloped.toFixed(3) + " with the false slope, " + level.toFixed(3) + " without");
  assert.throws(() => M.make(square, P, 128), /not ready/);
});

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ml-depth-"));
  let msg = ""; const body = (async function* () { yield Buffer.from("not the model"); })();
  await D.ensureModel(dir, () => {}, async () => ({ ok: true, body })).catch((e) => { msg = e.message; });
  t("AI depth download: a wrong or cut-off file is refused and nothing is left behind", () => { assert.ok(/incomplete or changed/.test(msg), msg); assert.deepStrictEqual(fs.readdirSync(dir), []); assert.ok(/^[0-9a-f]{64}$/.test(D.MODEL.sha256), "checksum is pinned"); });
  msg = ""; await D.ensureModel(dir, () => {}, () => new Promise(() => {}), 50).catch((e) => { msg = e.message; });
  t("AI depth download: a dead connection gives up with a clear message instead of hanging", () => { assert.ok(/no answer/.test(msg), msg); assert.deepStrictEqual(fs.readdirSync(dir), []); });
  fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? failed + " test(s) failed" : "all tests passed");
process.exit(failed ? 1 : 0);
})();
