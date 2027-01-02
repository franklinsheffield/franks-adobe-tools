#!/usr/bin/env node
"use strict";
// Pixel Scape app tests:  npm test   (Linux CI: runs under xvfb-run when there is no display)
//   1. host-free: engine copy is current, scaling tools, width / height / depth stretch in the ray tracer
//   2. the real app in Electron: drag-and-drop from the Library, click-select and drag-move, Scale card,
//      camera pad, undo / redo, save and open a .wbscene, render to PNG; screenshots go to tests/out/
const path = require("path"), fs = require("fs"), os = require("os"), assert = require("assert");
const APP = path.resolve(__dirname, ".."), OUT = path.join(__dirname, "out");
let failed = 0;
const ONLY = process.env.ONLY;   // ONLY="part of a name" runs the matching tests alone; "one|two" runs both
const [PART, PARTS] = (process.env.PART || "1/1").split("/").map(Number), TOTAL = fs.readFileSync(__filename, "utf8").match(/^ +await t\(/gm).length; let count = 0;   // PART=2/3 runs the middle third (neighbours stay together: some tests carry on from the one before)
async function t(name, fn) { const part = Math.floor(count++ * PARTS / TOTAL) + 1; if ((ONLY && !ONLY.split("|").some((s) => name.includes(s))) || (part !== PART && !/script errors/.test(name))) return; try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + String(e && e.stack || e).split("\n").slice(0, 8).join("\n     ")); } }
const hash = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); } return h >>> 0; };
const WEBP_8X8 = "UklGRi4AAABXRUJQVlA4TCIAAAAvB8ABALkyRPQ/dhHR/wBhtlFJzh90ryMYjwmICYB6sP8A";
const { writeTIFF, writePNG, checker } = require("./pictures.js");   // tiny GeoTIFF / PNG writers for the My photo tests

(async () => {
  await t("engine/ matches plugins/worlds-brew/js and shared/ (run npm run sync)", () => { assert.deepStrictEqual(require("../tools/sync-engine.js").sync(true), []); });

  const S = require("../engine/scene.js"), E = require("../engine/engine.js"), ED = require("../engine/editor.js"), PK = require("../engine/packs.js"), SC = require("../renderer/scaletools.js");
  await t("scaling tools: real size, set height, x2, stretch with and without the proportion lock, match, reset", () => {
    const sc = S.loadPreset("Chrome Garden"), cube = S.obj("cube", 0, 1, 0, 1, "Gold"); sc.objs.push(cube); ED.dropToGround(sc, cube);
    assert.deepStrictEqual(SC.dims(cube), { w: 2, h: 2, d: 2 });
    assert.ok(/2\.00 x 2\.00 x 2\.00 m/.test(SC.sizeText(cube)) && /6\.6 x 6\.6 x 6\.6 ft/.test(SC.sizeText(cube)));
    SC.setHeight(sc, cube, 1.8, true); assert.strictEqual(SC.dims(cube).h, 1.8); assert.ok(Math.abs(cube.y - 0.9) < 0.01, "rests on the ground after resizing");
    SC.mul(sc, cube, 2, true); assert.strictEqual(SC.dims(cube).h, 3.6);
    SC.stretch(sc, cube, "w", 2, false, true); assert.deepStrictEqual([cube.sx, cube.sy, cube.sz], [2, 1, 1]);
    SC.stretch(sc, cube, "h", 2, true, true); assert.deepStrictEqual([cube.sx, cube.sy, cube.sz], [4, 2, 2], "locked: all three follow");
    assert.ok(Math.abs(cube.y - SC.dims(cube).h / 2) < 0.01, "a taller cube still stands on the ground");
    const prev = { sx: cube.sx, sy: cube.sy, sz: cube.sz }; cube.sz = 4; assert.ok(SC.applyLock(cube, prev)); assert.deepStrictEqual([cube.sx, cube.sy, cube.sz], [8, 4, 4]);
    SC.resetStretch(sc, cube, true); assert.deepStrictEqual([cube.sx, cube.sy, cube.sz], [1, 1, 1]);
    const pine = PK.put("fantasy/pine", 3, 0, 1); sc.objs.push(pine); SC.match(sc, cube, pine, true); assert.ok(Math.abs(SC.dims(cube).h - SC.dims(pine).h) < 0.01, "matched heights");
    const ter = S.obj("terrain", 0, 0, -8, 6, "Stone", { h: 3 }); assert.strictEqual(SC.dims(ter).w, 12); SC.mul(sc, ter, 2, true); assert.strictEqual(ter.s, 12); assert.strictEqual(ter.h, 6);
    assert.deepStrictEqual(SC.dims(S.light(0, 1, 0)), { w: 0, h: 0, d: 0 });
  });
  await t("ray tracer: width / height / depth stretch reshapes spheres, cubes and cylinders (and leaves unstretched ones alone)", async () => {
    for (const type of ["sphere", "cube", "cylinder", "cone", "torus"]) {
      const base = S.loadPreset("Chrome Garden"); base.objs = [S.obj(type, 0, 1, 0, 1, "Matte")]; base.cam = { yaw: 0, pitch: 5, dist: 8, fov: 45, tx: 0, ty: 1, tz: 0 };
      const a = await E.render(base, base.cam, 48, 27); base.objs[0].sx = 1; const b = await E.render(base, base.cam, 48, 27);
      assert.strictEqual(hash(a.rgba), hash(b.rgba), type + ": scale 1 is unchanged");
      base.objs[0].sx = 2.2; const c = await E.render(base, base.cam, 48, 27); assert.notStrictEqual(hash(a.rgba), hash(c.rgba), type + ": wider");
    }
    const sc = S.loadPreset("Chrome Garden"), tall = S.obj("sphere", 0, 0, 0, 1, "Matte", { sy: 3 }); ED.dropToGround(sc, tall); assert.strictEqual(tall.y, 3, "drop to ground uses the height stretch");
  });
  await t("surface layers: shared maths (place, masks, blends), presets, the ray tracer draws them, layers save and load", async () => {
    const SF = require("../engine/surface.js");
    assert.deepStrictEqual(SF.place({ tile: 2 }, 0.75, 0.5), [1, 0.5], "tile doubles around the centre");
    const rp = SF.place({ rot: 90 }, 1, 0.5); assert.ok(Math.abs(rp[0] - 0.5) < 1e-9 && Math.abs(rp[1] - 1) < 1e-9, "turn 90 degrees");
    assert.strictEqual(SF.band({ lo: 0.5, soft: 0.01 }, 0.9), 1); assert.strictEqual(SF.band({ lo: 0.5, soft: 0.01 }, 0.1), 0); assert.strictEqual(SF.band({ hi: 0.3, soft: 0.01 }, 0.9), 0);
    assert.strictEqual(SF.blendCh("Multiply", 0.5, 0.5), 0.25); assert.strictEqual(SF.blendCh("Screen", 0.5, 0.5), 0.75); assert.strictEqual(SF.blendCh("Add", 0.8, 0.5), 1);
    assert.ok(SF.presetNames().length >= 9 && SF.presetNames().every((n) => SF.preset(n).every((L) => L.img && L.img.d.length === L.img.w * L.img.h * 4)));
    const mk = () => { const sc = S.loadPreset("Chrome Garden"); sc.objs = [S.obj("cube", 0, 1, 0, 1, "Matte")]; sc.cam = { yaw: 30, pitch: 15, dist: 5, fov: 45, tx: 0, ty: 1, tz: 0 }; return sc; };
    const a = await E.render(mk(), mk().cam, 64, 36), lay = mk(); lay.objs[0].layers = SF.preset("Red bricks");
    const b = await E.render(lay, lay.cam, 64, 36); assert.notStrictEqual(hash(a.rgba), hash(b.rgba), "a layer changes the picture");
    lay.objs[0].layers[0].on = false; const c = await E.render(lay, lay.cam, 64, 36); assert.strictEqual(hash(a.rgba), hash(c.rgba), "a hidden layer changes nothing");
    lay.objs[0].layers[0].on = true; const back = S.fromJSON(JSON.parse(JSON.stringify(S.toJSON(lay))));
    const L0 = back.objs[0].layers[0]; assert.strictEqual(L0.bump, 1); assert.strictEqual(hash(L0.img.d), hash(lay.objs[0].layers[0].img.d), "the picture survives save and open");
    const d = await E.render(back, back.cam, 64, 36); assert.strictEqual(hash(b.rgba), hash(d.rgba));
  });
  await t("0.16 lens and lamps: millimetres, focus range, aiming, cones, colour temperature; Custom finishes; old scenes get the new settings", () => {
    const L = require("../engine/lens.js");
    assert.ok(Math.abs(L.fovToMM(L.mmToFov(50, "Full frame"), "Full frame") - 50) < 1e-6); assert.ok(Math.abs(L.mmToFov(50, "Full frame") - 26.99) < 0.02, "50 mm full frame = 27 degrees tall"); assert.ok(L.mmToFov(50, "Super 35") < L.mmToFov(50, "Full frame"), "a smaller sensor crops");
    const cam = { yaw: 0, pitch: 0, dist: 5, fov: 27, tx: 0, ty: 0, tz: 0 }, sc = S.withDefaults({ objs: [] }); assert.strictEqual(L.aperture(sc, cam), 0, "lens blur is off by default");
    sc.camDof = true; const a = L.sharpRange(sc, cam); sc.camF = 11; const b = L.sharpRange(sc, cam); assert.ok(a.near < 5 && a.far > 5 && b.near < a.near && b.far > a.far, "a smaller opening is sharp for longer"); sc.camFocus = 2; assert.strictEqual(L.focusDist(sc, cam), 2);
    const o = L.aimLight({ x: 0, y: 5, z: 5, kind: "Spot", cone: 40, edge: 20 }, 0, 0, 0), d = L.lightDir(o); assert.strictEqual(o.tilt, 45); assert.ok(Math.abs(d[1] + Math.SQRT1_2) < 1e-6 && Math.abs(d[2] + Math.SQRT1_2) < 1e-6, "points at the target"); assert.strictEqual(L.lightCone(o, ...d), 1); assert.strictEqual(L.lightCone(o, -d[0], -d[1], -d[2]), 0, "dark behind a spot");
    assert.strictEqual(L.kelvin(6600), "#FFFFFF"); assert.ok(parseInt(L.kelvin(1900).slice(5), 16) < 40, "candle light is orange"); assert.strictEqual(L.threePoint(cam, { x: 0, y: 1, z: 0 }, 1).length, 3);
    const g = S.finish(S.obj("sphere", 0, 1, 0, 1, "Matte"), "Copper"); assert.strictEqual(g.mat, "Custom"); assert.ok(S.matOf(g).refl > 0.5 && g.pmet === 1);
    const old = S.fromJSON(JSON.stringify({ objs: [{ type: "light", x: 0, y: 1, z: 0, s: 0.2 }, { type: "terrain", x: 0, y: 0, z: 0, s: 5, h: 2, seed: 3, rough: 0.5, erosion: 1 }], cam })); assert.strictEqual(old.objs[0].kind, "Bulb"); assert.strictEqual(old.objs[1].detail, 70); assert.strictEqual(old.camLook, "Natural");
  });
  await t("0.16 mountains: 512 and 1024 grids grown from the 96 grid, repeatable, true to the sculpted shape, finer map detail, craters stay open", () => {
    const H = require("../engine/terrainhd.js"), mk = (x) => S.obj("terrain", 0, 0, 0, 9, "Stone", Object.assign({ h: 4, seed: 21, rough: 0.55 }, x));
    const o = mk(), r = H.make(o, 512); assert.strictEqual(r.h.length, 512 * 512); assert.ok(!r.h.some(Number.isNaN)); assert.strictEqual(H.make(o, 512), r, "kept, not worked out twice");
    const bumps = (q, n) => { let s = 0; for (let j = 100; j < 400; j++) for (let i = 100; i < 400; i++) { const p = j * n + i; s += Math.abs(4 * q[p] - q[p - 1] - q[p + 1] - q[p - n] - q[p + n]); } return s; };
    const plain = H.make(mk({ detail: 0, weather: 0 }), 512); assert.ok(bumps(r.h, 512) > bumps(plain.h, 512) * 4, "ridges and gullies add detail");
    let far = 0; for (let k = 0; k < 96 * 96; k++) far = Math.max(far, Math.abs(H.at(plain, (k % 96) / 95, Math.floor(k / 96) / 95) - S.heightmap(o)[k])); assert.ok(far < 0.2, "with the dials at 0 it is the basic shape: " + far);
    const twin = JSON.parse(S.toJSON({ objs: [o] })), again = H.make(S.fromJSON(JSON.stringify(twin)).objs[0], 512); assert.ok(again.h.every((v, i) => v === r.h[i]), "a saved scene opens to the same mountain");
    const cr = H.make(mk({ crater: true }), 512); assert.ok(H.at(cr, 0.5, 0.5) < 0.35 && H.at(cr, 0.75, 0.5) > 0.6, "the bowl is not filled in");
    const sc = mk(); ED.sculpt(sc, "raise", 0.5, 0.5, 0.2, 1); ED.sculpt(sc, "raise", 0.5, 0.5, 0.2, 1); assert.ok(H.at(H.quick(sc), 0.5, 0.5) > H.at(H.quick(o), 0.5, 0.5) + 0.05, "the brush shows at once");
    const px = new Uint16Array(600 * 600); for (let i = 0; i < px.length; i++) px[i] = 20000 + (i % 600) * 40 + ((i % 600) % 20 < 10 ? 6000 : 0); const map = S.heightFromPic({ w: 600, h: 600, gray16: px }, "steps"); assert.strictEqual(map.hi.n, 512);
    const m = mk({ hmap: map, detail: 0, weather: 0 }), back = S.fromJSON(S.toJSON({ objs: [m] })).objs[0]; assert.deepStrictEqual(back.hmap.hi, map.hi, "the fine map is saved"); const f = H.make(m, 512); let flips = 0; for (let i = 100; i < 400; i++) if ((f.h[256 * 512 + i + 1] - f.h[256 * 512 + i]) < -0.02) flips++; assert.ok(flips >= 10, "steps finer than the 96 grid survive: " + flips);
  });
  await t("design tokens: renderer/tokens.css comes from tokens/brew-tokens.json and the app's mint is the suite's worlds-brew glow", () => {
    const tok = require("../../../tokens/brew-tokens.json"), hex = tok.color.glow["worlds-brew"].$value.hex.toLowerCase();
    assert.ok(new RegExp('GLOW = "' + hex + '"', "i").test(fs.readFileSync(path.join(APP, "renderer/app.js"), "utf8")), "app.js GLOW matches the token");
    const css = fs.readFileSync(path.join(APP, "renderer/tokens.css"), "utf8"); assert.ok(css.includes("--tk-glow-hex: " + hex) && /--mint-l: 0\.90\d; --mint-c: 0\.15\d; --mint-h: 16\d\.\d/.test(css));
    assert.ok(/href="tokens.css"[\s\S]*href="app.css"/.test(fs.readFileSync(path.join(APP, "renderer/index.html"), "utf8")), "tokens load before app.css");
  });
  await t("the starter pack doubled: 52 models and 10 maps", () => {
    assert.strictEqual(PK.assets("Fantasy").length + PK.assets("Alien").length, 52);
    assert.strictEqual(PK.PACKS.reduce((n, p) => n + Object.keys(PK.MAPS[p]).length, 0), 10);
  });

  await t("Terrain Lab maths: lon/lat to tiles and UTM, Sentinel-2 tile names, scene names", () => {
    const P = require("../geo/proj.js"), SN = require("../geo/sentinel.js");
    assert.deepStrictEqual([P.mgrsTile(-112.13, 36.075), P.mgrsTile(151.21, -33.87), P.mgrsTile(2.35, 48.86)].map((x) => x.id), ["12SUE", "56HLH", "31UDQ"]);
    const u = P.toUTM(-112.13, 36.075, 12, false), back = P.fromUTM(u.e, u.n, 12, false); assert.ok(Math.abs(back.lon + 112.13) < 1e-6 && Math.abs(back.lat - 36.075) < 1e-6, "UTM round trip");
    const t = P.tileXY(-112.13, 36.075, 12), ll = P.tileLonLat(t.x, t.y, 12); assert.ok(Math.abs(ll.lon + 112.13) < 1e-9 && Math.abs(ll.lat - 36.075) < 1e-9, "web tiles round trip");
    const F = P.boxFrame({ lat: 36.075, lon: -112.13, w: 10000, d: 8000, turn: 0 }), c = F.at(0.5, 0.5);
    assert.ok(Math.abs(c.lon + 112.13) < 1e-6 && Math.abs(c.lat - 36.075) < 1e-6 && F.north > F.south && F.east > F.west, "box frame centred, north up");
    assert.strictEqual(SN.tilesFor({ lat: 36.075, lon: -112.13, w: 12600, d: 10000, turn: 0 })[0].id, "12SUE");
    assert.deepStrictEqual(SN.parseScene("S2C_12SUE_20260819_1_L2A"), { name: "S2C_12SUE_20260819_1_L2A", sat: "S2C", tile: "12SUE", year: 2026, month: 8, day: 19, date: "2026-08-19", seq: 1 });
    assert.strictEqual(SN.sceneURL(SN.parseScene("S2A_09UXA_20250601_0_L2A"), "TCI.tif"), "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/9/U/XA/2025/6/S2A_09UXA_20250601_0_L2A/TCI.tif");
  });
  await t("Terrain Lab heights + mesh: terrarium tiles decode to metres, the mesh is real scale with an earth-layer base, the .glb and heightmap are valid", async () => {
    const NET = require("../geo/net.js"), DEM = require("../geo/dem.js"), B = require("../geo/build.js"), PNGX = require("../geo/png.js"), M = require("../engine/models.js");
    // fake terrarium tiles: height = 1000 m + 2 m per pixel eastwards (no network)
    const get0 = NET.get; NET.get = async (url) => { const d = new Uint8Array(256 * 256 * 4); for (let i = 0; i < 65536; i++) { const v = 1000 + (i & 255) * 2 + 32768; d[i * 4] = v >> 8; d[i * 4 + 1] = v & 255; d[i * 4 + 2] = 0; d[i * 4 + 3] = 255; } return PNGX.encodeRGBA(256, 256, d); };
    try {
      const box = { lat: 36.075, lon: -112.13, w: 3000, d: 3000, turn: 0 }, dem = await DEM.heights(box, 33);
      assert.ok(dem.min >= 1000 && dem.max <= 1510 && dem.max > dem.min, "heights in metres: " + dem.min + ".." + dem.max);
      const m = B.grid(dem, box, { n: 33, exag: 1, smooth: 0, water: null, base: "skirt" });
      assert.strictEqual(m.w, 3000); assert.ok(m.idx.every((i) => i < m.pos.length / 3), "indices in range"); assert.ok(m.tris > 32 * 32 * 2, "top + walls + floor: " + m.tris);
      let lo = Infinity, hi = -Infinity; for (let i = 1; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]); hi = Math.max(hi, m.pos[i]); } assert.ok(hi - lo > dem.max - dem.min, "the base goes below the lowest ground");
      const pic = { w: 32, h: 32, d: new Uint8Array(32 * 32 * 4).fill(200) }, banded = B.addBand(pic); assert.strictEqual(banded.w, 32); assert.ok(banded.h > 32 && banded.d.length === 32 * banded.h * 4, "earth band rows added");
      const flat = B.grid(dem, box, { n: 33, exag: 1, base: "none" }); assert.ok(flat.tris === 32 * 32 * 2, "no base: just the ground");
      const jpg = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64");
      const g = B.glb(m, { bytes: new Uint8Array(jpg), mime: "image/jpeg" }, "Test"), ab = g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength), back = M.parseGLB(ab, "Test.glb");
      assert.strictEqual(back.tris, m.tris, "the .glb reads back"); assert.deepStrictEqual(M.gltfImages("Test.glb", ab).map((x) => x.mime), ["image/jpeg"], "the photo is inside");
      const hp = require("../engine/pngdec.js").decodePNG(PNGX.encodeGray16(dem.n, dem.n, B.heightValues(dem))); assert.ok(hp.gray16 && hp.gray16[dem.n - 1] === 65535 && hp.gray16[0] === 0, "16-bit heightmap, white = highest");
    } finally { NET.get = get0; }
  });
  await t("sharper real places: lossless WebP tiles decode exactly, the finest survey is used, gaps fall back a zoom, Japan and failures use the standard heights", async () => {
    const WEBP = require("../geo/webp.js"), MH = require("../geo/mapterhorn.js"), NET = require("../geo/net.js"), DEM = require("../geo/dem.js"), PNGX = require("../geo/png.js"), P = require("../geo/proj.js");
    // a real 8 x 8 lossless WebP (written by libwebp): red = x * 30, green = y * 30, blue = x * y
    const im = WEBP.decode(Buffer.from(WEBP_8X8, "base64")); assert.deepStrictEqual([im.w, im.h, im.ch], [8, 8, 4]);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) assert.deepStrictEqual([...im.d.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4)], [x * 30, y * 30, x * y, 255], "pixel " + x + "," + y);
    assert.throws(() => WEBP.decode(Buffer.from("not a picture, just some text")), /not a WebP/);
    assert.deepStrictEqual([MH.allowed(35.36, 138.73), MH.allowed(43.1, 141.3), MH.allowed(37.5, 127), MH.allowed(36, -112), MH.allowed(45.97, 7.65)], [false, false, true, true, true], "Japan is left out");
    assert.ok(MH.pixelM(36, 16) < 1 && MH.zoomFor(36, 1) === 16, "1 m data sits at zoom 16");
    const get0 = NET.get, box = { lat: 36.075, lon: -112.13, w: 3000, d: 3000, turn: 0 };
    try {
      NET.get = async (url) => { if (url.includes("mapterhorn")) throw new Error("no connection"); return PNGX.encodeRGBA(256, 256, new Uint8Array(262144).map((_, i) => [131, 232, 0, 255][i % 4])); };   // 1000 m everywhere
      MH.reset(); const a = await DEM.heights(box, 33, { source: "sharp" }); assert.ok(Math.abs(a.min - 1000) < 1 && a.source === "AWS Terrain Tiles" && /standard ones/.test(a.note), "falls back and says so"); assert.strictEqual(a.measuredM, a.pixelM);
      const j = await DEM.heights({ lat: 35.36, lon: 138.73, w: 3000, d: 3000, turn: 0 }, 33, { source: "sharp" }); assert.ok(/Japan/.test(j.note)); assert.ok(j.measuredM >= 30);
    } finally { NET.get = get0; MH.reset(); }
  });
  await t("sharper real places: aerial photos land in the right place, blank and missing parts stay empty, only the free countries are asked", async () => {
    const AIR = require("../geo/aerial.js"), NET = require("../geo/net.js"), PNGX = require("../geo/png.js"), P = require("../geo/proj.js"), F = require("../geo/fetch.js"), W2 = 2 * Math.PI * 6378137;
    const ids = (lat, lon) => AIR.sourcesFor({ lat, lon, w: 3000, d: 3000, turn: 0 }).map((s) => s.id); assert.deepStrictEqual([ids(36, -112), ids(45.976, 7.658), ids(43.6, 1.44), ids(27.98, 86.92)], [["us", "usmap"], ["ch", "fr"], ["fr"], []]);
    let busy = false; const get0 = NET.get, asked = []; const box = { lat: 36.075, lon: -112.13, w: 4000, d: 3000, turn: 20 };
    // a fake service: red = longitude, green = latitude (0..255 across 0.1 degrees), and nothing west of the box's middle
    const boxOf = (url) => { const m = /tile\/(\d+)\/(\d+)\/(\d+)/.exec(url); if (!m) return /bbox=([^&]*)/.exec(url)[1].split(",").map(Number); const k = W2 / 2 ** m[1], x = m[3] * k - W2 / 2, y = W2 / 2 - m[2] * k; return [x, y - k, x + k, y]; };
    NET.get = async (url) => { asked.push(url); if (busy && url.includes("imagery.")) throw new Error("download failed (504)"); const b = boxOf(url), n = 64, d = new Uint8Array(n * n * 4);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = b[0] + (x + 0.5) / n * (b[2] - b[0]), Y = b[3] - (y + 0.5) / n * (b[3] - b[1]), g = P.tileLonLat(X / W2 + 0.5, 0.5 - Y / W2, 0), q = (y * n + x) * 4; d[q] = Math.round((g.lon + 112.18) * 2550); d[q + 1] = Math.round((g.lat - 36.025) * 2550); d[q + 3] = g.lon < -112.13 ? 0 : 255; } return PNGX.encodeRGBA(n, n, d); };
    try {
      const p = await AIR.photo(box, 400), fr = P.boxFrame(box); assert.deepStrictEqual([p.w, p.h, p.used], [400, 300, ["USGS photo map"]], "the fast map when it is sharp enough"); assert.ok(asked.length > 0 && asked.length < 60 && asked.every((u) => u.startsWith("https://basemap.nationalmap.gov/")));
      assert.ok(p.missing > 0.4 && p.missing < 0.6, "half the box has no picture: " + p.missing.toFixed(2));
      let seen = 0; for (let y = 5; y < 300; y += 29) for (let x = 5; x < 400; x += 31) {
        const g = fr.at((x + 0.5) / 400, (y + 0.5) / 300), q = (y * 400 + x) * 4; if (Math.abs(g.lon + 112.13) < 0.005) continue; assert.strictEqual(p.d[q + 3], g.lon > -112.13 ? 255 : 0, "empty exactly where there is no picture"); if (!p.d[q + 3]) continue; seen++;
        assert.ok(Math.abs(p.d[q] - (g.lon + 112.18) * 2550) < 3 && Math.abs(p.d[q + 1] - (g.lat - 36.025) * 2550) < 3, "pixel " + x + "," + y + " shows its own spot on the map"); }
      assert.ok(seen > 40);
      const near = { lat: 36.075, lon: -112.1, w: 1000, d: 1000, turn: 0 }; asked.length = 0; const s1 = await AIR.photo(near, 1200); assert.deepStrictEqual([s1.used, s1.missing], [["USGS / USDA aerial photo"], 0], "the sharp photo close up");
      busy = true; asked.length = 0; const s2 = await AIR.photo(near, 1200); assert.deepStrictEqual([s2.used, s2.missing], [["USGS photo map"], 0], "the map when the sharp service is overloaded"); assert.ok(s2.measuredM > 1.5 && asked.filter((u) => u.includes("imagery.")).length <= 3, "and it stops asking"); assert.ok(/2 m photo map/.test(s2.errors[0]), "and says so");
      const sat = { w: 400, h: 300, d: new Uint8Array(480000).fill(77), dates: ["2026-08-19"], credit: "S2" }; p.source = "Air"; F.under(p, sat); assert.strictEqual(p.missing, 0); assert.strictEqual(p.d[0], 77, "the satellite photo fills the gap"); assert.ok(/Sentinel-2/.test(p.source) && /S2/.test(p.credit), "both are credited");
    } finally { NET.get = get0; }
  });
  await t("close-up detail: only added below the real spacing, follows the ground's roughness, keeps the colours, never when Off", () => {
    const DT = require("../geo/detail.js"), B = require("../geo/build.js"), n = 257, h = new Float32Array(n * n), box = { w: 2560, d: 2560 };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = i < 128 ? 500 : 500 + 60 * Math.sin(i / 9) * Math.cos(j / 11);   // a flat lake, then rough hills
    const dem = { n, h, min: 440, max: 560, measuredM: 30 };
    assert.strictEqual(DT.ground(dem, box, "off"), dem); assert.strictEqual(DT.ground(Object.assign({}, dem, { measuredM: 1 }), box, "strong").h, h, "a survey finer than the grid is left alone");
    const g = DT.ground(dem, box, "natural", 5), rms = (a, b) => { let s = 0, c = 0; for (let j = 0; j < n; j++) for (let i = a; i < b; i++) { s += (g.h[j * n + i] - h[j * n + i]) ** 2; c++; } return Math.sqrt(s / c); };
    assert.ok(rms(0, 110) < 0.01 && rms(150, n) > 0.3 && rms(150, n) < 15, "flat water stays flat, hills get bumps: " + rms(0, 110).toFixed(3) + " / " + rms(150, n).toFixed(2) + " m"); assert.deepStrictEqual(g.invented, { belowM: 30, level: "natural" });
    assert.deepStrictEqual(DT.ground(dem, box, "natural", 5).h, g.h, "the same place always gets the same detail"); assert.strictEqual(dem.h, h, "the measured heights are kept");
    const pic = { w: 256, h: 256, d: new Uint8Array(262144) }; for (let i = 0; i < 65536; i++) { const v = (((i % 256) / 16 | 0) + (i / 4096 | 0)) % 2 ? 60 : 0; pic.d.set([90 + v, 60 + v * 2 / 3, 30 + v / 3, 255], i * 4); }
    const q = DT.photo(pic, 256, 10, "natural", 3); assert.notDeepStrictEqual(q.d, pic.d); assert.strictEqual(DT.photo(pic, 25600, 10, "natural"), pic, "no grain when the photo is as fine as its pixels");
    for (let i = 0; i < 65536; i += 997) { const a = q.d[i * 4] / q.d[i * 4 + 1], b = pic.d[i * 4] / pic.d[i * 4 + 1]; assert.ok(Math.abs(a - b) < 0.12, "brightness changes, colour doesn't"); }
    const r = DT.relief(dem, box, 65, B.resample, { band: 0.06 }); assert.ok(r.w === 257 && r.h > 257 && r.rangeM > 0.5, "the scene mesh's missing heights as a picture"); assert.strictEqual(DT.relief(dem, box, 257, B.resample), null, "nothing left out");
    const t2 = DT.tile(64, 1, 7); let jump = 0, step = 0; for (let y = 0; y < 64; y++) { jump += Math.abs(t2.d[(y * 64 + 63) * 4] - t2.d[y * 64 * 4]); step += Math.abs(t2.d[(y * 64 + 31) * 4] - t2.d[(y * 64 + 32) * 4]); } assert.ok(jump < step * 2 + 200, "the texture repeats without a seam");
  });
  await t("Terrain Lab heights: bad source pixels (spikes and garbage patches) are repaired, real slopes are left alone", () => {
    const DEM = require("../geo/dem.js"), n = 64, h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 10 + i * 0.5;   // a gentle slope
    const ok = Float32Array.from(h);
    h[10 * n + 10] = -9000; h[20 * n + 30] = 4000; h[21 * n + 31] = -700;   // spikes
    for (let j = 50; j < n; j++) for (let i = 40; i < n; i++) h[j * n + i] = -13000 + i;   // a garbage corner
    const fixed = DEM.fillHoles(h, n, 50) + DEM.despike(h, n, 50);
    let worst = 0; for (let i = 0; i < h.length; i++) worst = Math.max(worst, Math.abs(h[i] - ok[i]));
    assert.ok(fixed > 300 && worst < 15, "repaired: " + fixed + " samples, worst error " + worst.toFixed(1) + " m");
    const cliff = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cliff[j * n + i] = i < 32 ? 0 : 30;
    const c2 = Float32Array.from(cliff); assert.strictEqual(DEM.fillHoles(c2, n, 50) + DEM.despike(c2, n, 50), 0, "a real 30 m step is kept");
  });
  await t("Terrain Lab buildings: a PMTiles archive + vector tile decode to outlines with heights, meshes sit on the ground, roofs face up, the .glb carries them", async () => {
    const NET = require("../geo/net.js"), PM = require("../geo/pmtiles.js"), BL = require("../geo/buildings.js"), P = require("../geo/proj.js"), B = require("../geo/build.js"), M = require("../engine/models.js");
    // a tiny vector tile: layer "building" with one 40 x 40 unit square (height 30 m) and one 20 x 20 square with 5 floors
    const vi = (n) => { const o = []; do { let b = n & 0x7f; n = Math.floor(n / 128); if (n) b |= 0x80; o.push(b); } while (n); return o; };
    const fld = (f, bytes) => [...vi((f << 3) | 2), ...vi(bytes.length), ...bytes], str = (f, s) => fld(f, [...Buffer.from(s)]), zz = (n) => (n << 1) ^ (n >> 31);
    const box = { lat: 33.4484, lon: -112.074, w: 400, d: 400, turn: 0 }, z = 14, c = P.tileXY(box.lon, box.lat, z), tx = Math.floor(c.x), ty = Math.floor(c.y);
    const cx = Math.round((c.x - tx) * 4096), cy = Math.round((c.y - ty) * 4096);
    const square = (x0, y0, s) => { const pts = [[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]]; let px = 0, py = 0; const g = [1 | (1 << 3)];   // plain command / parameter integers (feat() writes them as varints)
      pts.forEach((p, i) => { if (i === 1) g.push(2 | (3 << 3)); g.push(zz(p[0] - px), zz(p[1] - py)); px = p[0]; py = p[1]; }); g.push(7 | (1 << 3)); return g; };
    const feat = (tags, geom) => fld(2, [...fld(2, tags.flatMap(vi)), 3 << 3, 3, ...fld(4, geom.flatMap(vi))]);
    const layer = [15 << 3 | 0, 2, ...str(1, "building"), ...feat([0, 0, 1, 1], square(cx - 20, cy - 20, 40)), ...feat([2, 2], square(cx + 60, cy, 20)),
      ...str(3, "height"), ...str(3, "roof_color"), ...str(3, "num_floors"), ...fld(4, [3 << 3 | 1, ...new Uint8Array(new Float64Array([30]).buffer)]), ...fld(4, str(1, "#ff0000")), ...fld(4, [4 << 3, 5]), 5 << 3, ...vi(4096)];
    const tile = Buffer.from(fld(3, layer));
    // the archive: header, root directory (one entry), the tile; no compression
    const id = PM.zxyToId(z, tx, ty), dir = Buffer.from([...vi(1), ...vi(id), ...vi(1), ...vi(tile.length), ...vi(1)]), hdr = Buffer.alloc(127);
    hdr.write("PMTiles", 0, "latin1"); hdr[7] = 3; const w64 = (o, v) => hdr.writeBigUInt64LE(BigInt(v), o);
    w64(8, 127); w64(16, dir.length); w64(24, 127 + dir.length); w64(32, 0); w64(40, 127 + dir.length); w64(48, 0); w64(56, 127 + dir.length); w64(64, tile.length); hdr[97] = 1; hdr[98] = 1; hdr[99] = 1; hdr[100] = 0; hdr[101] = 14;
    const arc = Buffer.concat([hdr, dir, tile]), get0 = NET.get; NET.get = async (url, r) => arc.subarray(r[0], Math.min(arc.length, r[1] + 1));
    try {
      const L = PM.decodeMVT(tile); assert.strictEqual(L.building.length, 2); assert.deepStrictEqual(L.building[0].props, { height: 30, roof_color: "#ff0000" }); assert.strictEqual(L.building[0].rings[0].length, 5, "closed ring");
      const r = await BL.fetch(box, { url: "test://b.pmtiles" });
      assert.strictEqual(r.list.length, 2, "both buildings inside the box"); const [a, b] = r.list;
      assert.ok(a.foot > 300 && a.foot < 600, "about 20 x 20 m: " + a.foot); assert.deepStrictEqual([a.height, a.known, a.roof], [30, "height", [255, 0, 0]]); assert.deepStrictEqual([b.height, b.known], [5 * 3.2 + 1, "floors"]);
      assert.strictEqual(BL.heightOf({ class: "garage" }, 20).known, "guess"); assert.deepStrictEqual(BL.colour("#abc"), [170, 187, 204]);
      // on a slope: 100 m at the west edge up to 140 m at the east
      const n = 9, h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 100 + 40 * i / (n - 1);
      const dem = { n, h, min: 100, max: 140, z, pixelM: 50 }, m = BL.mesh(r.list, dem, box, { lo: 100, exag: 1 }, {});
      assert.strictEqual(m.count, 2); assert.ok(m.idx.every((i) => i < m.pos.length / 3));
      let top = -1e9, up = 0, down = 0; for (let i = 1; i < m.pos.length; i += 3) top = Math.max(top, m.pos[i]);
      for (let k = 0; k < m.idx.length; k += 3) { const ny = m.nrm[m.idx[k] * 3 + 1]; if (ny > 0.99) up++; if (ny < -0.99) down++; }
      assert.ok(up > 0 && down === 0, "roofs face up, nothing faces down: " + up + "/" + down); assert.ok(top > 30 && top < 30 + 40, "the 30 m tower sits on the slope: " + top);
      const g = B.glb(B.grid(dem, box, { n, base: "none" }), null, "T", { buildings: m }), back = M.parseGLB(g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength), "T.glb");
      assert.strictEqual(back.tris, (n - 1) * (n - 1) * 2 + m.tris, "terrain + buildings in the .glb");
    } finally { NET.get = get0; }
  });
  await t(".glb with a JPEG texture: decoded pictures are used, and one texture over the model is handed back", () => {
    const B = require("../geo/build.js"), M = require("../engine/models.js");
    const dem = { n: 3, h: new Float32Array(9), min: 0, max: 0, z: 1, pixelM: 1 }, m = B.grid(dem, { w: 10, d: 10 }, { n: 3, base: "none" });
    const g = B.glb(m, { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), mime: "image/jpeg" }, "J"), ab = g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength);
    const red = { w: 2, h: 2, rgba: new Uint8Array([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]) };
    const a = M.parseGLB(ab, "J.glb"), b = M.parseGLB(ab, "J.glb", { decoded: { 0: red } });
    assert.ok(!a.texture, "undecodable JPEG: no texture"); assert.ok(b.texture && b.texture.w === 2 && b.texture.d[0] === 255, "decoded JPEG becomes the texture");
    assert.ok(b.tc && b.tc[0] === 255 && b.tc[1] === 0, "triangle colours come from the decoded picture");
  });

  await t("My photo (0.13): GeoTIFFs (plain / LZW / deflate + predictor / tiled) decode and land at their map position; world files, .prj, pins and drone GPS place photos", () => {
    const MP = require("../geo/myphoto.js"), P = require("../geo/proj.js"), w = 60, h = 40, rgb = checker(w, h, 10);
    const geo = { sx: 2, sy: 2, x0: 399000, y0: 3993000, epsg: 32612 };   // UTM 12N, 2 m pixels, near the Grand Canyon
    for (const o of [{ comp: 1 }, { comp: 5 }, { comp: 8, pred: 2 }, { comp: 8, tile: 16 }, { comp: 5, pred: 2, tile: 32 }]) {
      const r = MP.decodeTIFF(writeTIFF(Object.assign({ w, h, rgb, geo }, o)));
      assert.deepStrictEqual([r.w, r.h, r.geo.epsg], [w, h, 32612], JSON.stringify(o));
      let bad = 0; for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) if (r.d[i * 4 + c] !== rgb[i * 3 + c]) bad++;
      assert.strictEqual(bad, 0, "every pixel right: " + JSON.stringify(o)); assert.deepStrictEqual(r.geo.wf, [2, 0, 0, -2, 399001, 3992999], "world file points at pixel centres");
    }
    // where it lands: the photo's corner is the tiepoint, pixels go both ways
    const r = MP.decodeTIFF(writeTIFF({ w, h, rgb, comp: 8, geo })), pl = MP.placement({ kind: "world", wf: r.geo.wf, crs: MP.crsFromEPSG(r.geo.epsg) }, r.w, r.h);
    const c0 = pl.pxToLonLat(0, 0), u = P.toUTM(c0.lon, c0.lat, 12, false); assert.ok(Math.abs(u.e - 399000) < 0.01 && Math.abs(u.n - 3993000) < 0.01, "top-left corner at the tiepoint");
    const g = pl.pxToLonLat(25.5, 10.5), back = pl.lonlatToPx(g.lon, g.lat); assert.ok(Math.abs(back[0] - 25.5) < 1e-4 && Math.abs(back[1] - 10.5) < 1e-4, "round trip (to 0.2 mm)");
    assert.ok(Math.abs(pl.mpp - 2) < 0.01, "2 m pixels: " + pl.mpp);
    // shrunk on loading: every 2nd pixel, still in the same place
    const s = MP.decodeTIFF(writeTIFF({ w, h, rgb, comp: 1, geo }), 30), ps = MP.placement({ kind: "world", wf: s.geo.wf, crs: MP.crsFromEPSG(32612) }, s.w, s.h);
    assert.deepStrictEqual([s.w, s.h, s.shrink], [30, 20, 2]); const a = ps.pxToLonLat(7.5, 4.5), b = pl.pxToLonLat(14.5, 8.5); assert.ok(Math.abs(a.lon - b.lon) < 1e-9 && Math.abs(a.lat - b.lat) < 1e-9, "shrunk pixel 7 = source pixel 14");
    // world files and projections
    assert.deepStrictEqual(MP.worldFile("2.0\n0\n0\n-2.0\n399001\n3992999\n"), [2, 0, 0, -2, 399001, 3992999]); assert.strictEqual(MP.worldFile("hello"), null);
    assert.deepStrictEqual(MP.crsFromPrj('PROJCS["WGS 84 / UTM zone 12N",GEOGCS["WGS 84"],UNIT["metre",1],AUTHORITY["EPSG","32612"]]'), { kind: "utm", zone: 12, south: false, epsg: 32612 });
    assert.strictEqual(MP.crsFromPrj('PROJCS["WGS_1984_Web_Mercator_Auxiliary_Sphere",GEOGCS["GCS_WGS_1984"]]').kind, "merc"); assert.strictEqual(MP.crsFromPrj('GEOGCS["GCS_WGS_1984"]').kind, "ll");
    assert.deepStrictEqual([MP.guessCRS(-112.1, 36.07).kind, MP.guessCRS(399000, 3993000, -112.1, 36.07).zone, MP.guessCRS(-12480000, 4310000).kind], ["ll", 12, "merc"]);
    for (const crs of [{ kind: "merc" }, { kind: "ll" }, { kind: "utm", zone: 12, south: false }]) { const [X, Y] = MP.toCRS(-112.115, 36.0728, crs), q = MP.fromCRS(X, Y, crs); assert.ok(Math.abs(q.lon + 112.115) < 1e-7 && Math.abs(q.lat - 36.0728) < 1e-7, crs.kind); }
    // pins: 2 = move / turn / size, 3 = stretch too, 4+ = perspective; a known map is found again, and the miss is reported once there are spare pins
    const pin = (u, v) => { const q = pl.pxToLonLat(u, v); return { u, v, lon: q.lon, lat: q.lat }; }, P5 = [pin(3, 4), pin(55, 6), pin(50, 35), pin(6, 33), pin(30, 20)];
    for (const [k, kind] of [[2, "similar"], [3, "affine"], [4, "perspective"], [5, "perspective"]]) {
      const q = MP.placement({ kind: "pins", pins: P5.slice(0, k) }, w, h), t2 = pl.pxToLonLat(40, 12), uv = q.lonlatToPx(t2.lon, t2.lat);
      assert.strictEqual(q.kind, kind); assert.ok(Math.hypot(uv[0] - 40, uv[1] - 12) < 0.05, kind + " finds the map again: " + uv); assert.ok(Math.abs(q.mpp - 2) < 0.02, kind + " 2 m pixels");
      assert.ok(k === 5 ? q.rms < 0.01 : q.rms === null, "miss reported only with spare pins");
    }
    // the photo over a box: alpha 0 outside, the photo's own colours inside, coverage about right (120 x 80 m of a 400 x 400 m box = 6%)
    const ctr = pl.pxToLonLat(30, 20), box = { lat: ctr.lat, lon: ctr.lon, w: 400, d: 400, turn: 0 }, out = MP.render(pl, box, 200, 200, r);
    assert.ok(Math.abs(out.cover - 0.06) < 0.01, "cover " + out.cover); assert.strictEqual(out.d[3], 0, "outside the photo stays see-through");
    const mid = (100 * 200 + 100) * 4; assert.ok(out.d[mid + 3] === 255, "inside is solid");
    // drone photo: DJI-style JPEG with GPS in EXIF and height / gimbal in XMP; 100 m up with a 24 mm lens sees 150 m across
    const T = Buffer.alloc(128); T.write("II*\0", 0, "latin1"); T.writeUInt32LE(8, 4); T.writeUInt16LE(1, 8); T.writeUInt16LE(0x8825, 10); T.writeUInt16LE(4, 12); T.writeUInt32LE(1, 14); T.writeUInt32LE(26, 18);
    const ge = (i, tag, type, n, v) => { const o = 28 + i * 12; T.writeUInt16LE(tag, o); T.writeUInt16LE(type, o + 2); T.writeUInt32LE(n, o + 4); if (typeof v === "string") T.write(v, o + 8, "latin1"); else T.writeUInt32LE(v, o + 8); };
    T.writeUInt16LE(4, 26); ge(0, 1, 2, 2, "N\0"); ge(1, 2, 5, 3, 80); ge(2, 3, 2, 2, "W\0"); ge(3, 4, 5, 3, 104);
    [[36, 1], [4, 1], [2208, 100], [112, 1], [6, 1], [5400, 100]].forEach(([n, d], i) => { T.writeUInt32LE(n, 80 + i * 8); T.writeUInt32LE(d, 84 + i * 8); });   // 36 4' 22.08" N, 112 6' 54" W
    const app1 = (body) => { const b = Buffer.alloc(4); b[0] = 0xff; b[1] = 0xe1; b.writeUInt16BE(body.length + 2, 2); return Buffer.concat([b, body]); };
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), app1(Buffer.concat([Buffer.from("Exif\0\0", "latin1"), T])),
      app1(Buffer.from('http://ns.adobe.com/xap/1.0/\0<x drone-dji:GimbalPitchDegree="-90.0" drone-dji:RelativeAltitude="+100.00" drone-dji:GimbalYawDegree="+30.0"/>', "latin1")), Buffer.from([0xff, 0xd9])]);
    const ex = MP.readEXIF(jpg); assert.ok(Math.abs(ex.lat - 36.0728) < 1e-6 && Math.abs(ex.lon + 112.115) < 1e-6, "GPS read"); assert.deepStrictEqual([ex.pitch, ex.relAlt, ex.yaw], [-90, 100, 30]);
    const cs = MP.droneCorners(ex, 400, 300), across = (p, q) => { const r2 = P.radii(p.lat); return Math.hypot((q.lon - p.lon) * P.D2R * r2.N * Math.cos(p.lat * P.D2R), (q.lat - p.lat) * P.D2R * r2.M); };
    assert.ok(Math.abs(across(cs[0], cs[1]) - 150) < 0.5 && Math.abs(across(cs[1], cs[2]) - 112.5) < 0.5, "150 x 112.5 m on the ground");
    assert.ok(cs[1].lat < cs[0].lat, "turned 30 degrees: the top edge runs south-east"); assert.strictEqual(MP.droneCorners(Object.assign({}, ex, { pitch: -45 }), 400, 300), null, "angled shots need pins");
  });
  // ---- the app itself
  if (process.env.WB_SKIP_UI) { console.log("skip UI tests (WB_SKIP_UI)"); return done(); }
  if (process.platform === "linux" && !process.env.DISPLAY) {   // re-run under a virtual display
    const r = require("child_process").spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1600x1000x24", process.execPath, __filename, "--ui-only"], { stdio: "inherit" });
    failed += r.status ? 1 : 0; return done();
  }
  await uiTests();
  done();
})();
function done() { console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0); }

// four square tiles facing the camera, each its own material: relief leaning up, down, right, and right on a mirrored texture; the last one also glows a little
function skinGLB(edit) {
  const PNG = require("../engine/kit/png.js"), pic = (r, g, b) => { const d = new Uint8Array(16 * 16 * 4); for (let i = 0; i < d.length; i += 4) d.set([r, g, b, 255], i); return Buffer.from(PNG.encodePNG(d, 16, 16, 4)); };
  const bin = [], views = [], put = (b) => { const at = bin.reduce((n, x) => n + x.length, 0); bin.push(b, Buffer.alloc((4 - b.length % 4) % 4)); views.push({ buffer: 0, byteOffset: at, byteLength: b.length }); return views.length - 1; }, f32 = (a) => Buffer.from(new Float32Array(a).buffer);
  const J = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [] }], materials: [], textures: [], images: [], accessors: [], bufferViews: views }, tex = (b) => { J.images.push({ bufferView: put(b), mimeType: "image/png" }); J.textures.push({ source: J.images.length - 1 }); return { index: J.textures.length - 1 }; }, acc = (b, type, count, componentType, more) => { J.accessors.push(Object.assign({ bufferView: put(b), type, count, componentType }, more)); return J.accessors.length - 1; };
  const grey = tex(pic(150, 150, 150)), rm = tex(pic(0, 230, 10)), lean = { up: tex(pic(128, 210, 220)), down: tex(pic(128, 46, 220)), right: tex(pic(210, 128, 220)) };
  [["up", -1, 0], ["down", 0, 0], ["right", -1, -1], ["right", 0, -1, true]].forEach(([k, x, y, flip], i) => {
    const u = flip ? [1, 0, 0, 1] : [0, 1, 1, 0]; J.materials.push({ pbrMetallicRoughness: { baseColorTexture: grey, metallicRoughnessTexture: rm }, normalTexture: lean[k], emissiveFactor: i === 3 ? [0.02, 0.02, 0.02] : [0, 0, 0] });
    J.meshes[0].primitives.push({ material: i, attributes: { POSITION: acc(f32([x, y, 0, x + 1, y, 0, x + 1, y + 1, 0, x, y + 1, 0]), "VEC3", 4, 5126, { min: [x, y, 0], max: [x + 1, y + 1, 0] }), TEXCOORD_0: acc(f32([u[0], 1, u[1], 1, u[2], 0, u[3], 0]), "VEC2", 4, 5126) }, indices: acc(Buffer.from(new Uint16Array([0, 1, 2, 0, 2, 3]).buffer), "SCALAR", 6, 5123) });
  });
  if (edit) edit(J); const B = Buffer.concat(bin); J.buffers = [{ byteLength: B.length }]; let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]); const H = Buffer.alloc(12), c1 = Buffer.alloc(8), c2 = Buffer.alloc(8);
  H.writeUInt32LE(0x46546C67, 0); H.writeUInt32LE(2, 4); H.writeUInt32LE(28 + js.length + B.length, 8); c1.writeUInt32LE(js.length, 0); c1.writeUInt32LE(0x4E4F534A, 4); c2.writeUInt32LE(B.length, 0); c2.writeUInt32LE(0x004E4942, 4); return Buffer.concat([H, c1, js, c2, B]);
}
async function uiTests() {
  if (process.argv.includes("--ui-only")) failed = 0;
  const { _electron: electron } = require("playwright");
  fs.mkdirSync(OUT, { recursive: true });
  // software 3D needs up to a minute to build the ray tracer's program, and Chromium would take that for a hang
  const args = [APP, "--no-sandbox"].concat(process.platform === "linux" ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-watchdog"] : []);
  const app = await electron.launch({ executablePath: require(path.join(APP, "node_modules/electron")), args });
  const win = await app.firstWindow(), errors = [];
  win.on("pageerror", (e) => errors.push(e.message)); win.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1500, 940));
  await win.waitForFunction(() => !!window.__wb, null, { timeout: 60000 }); await win.waitForTimeout(800);
  const W = (fn, arg) => win.evaluate(fn, arg);
  const centre = () => W(() => { const r = document.getElementById("vp").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });

  await t("app: window, live viewport, Library, Inspector and render bar are up, with no script errors", async () => {
    assert.ok(await W(() => !!document.querySelector("#vp") && document.querySelectorAll(".wbtile:not(.wblibitem):not(.wbkititem)").length === 9 + 52), "9 shapes + 52 models in the Add card");
    assert.ok(await W(() => document.querySelectorAll(".wbcell").length === 30), "8 showcase scenes and 22 older ones");
    const px = await W(() => { const c = document.getElementById("vp"); window.__wb.vp.draw(); const g = c.getContext("webgl2", { preserveDrawingBuffer: true }); const p = new Uint8Array(4); g.readPixels(c.width >> 1, c.height >> 1, 1, 1, g.RGBA, g.UNSIGNED_BYTE, p); return Array.from(p); });
    assert.ok(px[0] + px[1] + px[2] > 30, "the GPU view draws something: " + px);
    await win.screenshot({ path: path.join(OUT, "app-start.png") });
    assert.deepStrictEqual(errors, []);
  });
  await t("app: drag a model from the Library into the view; it lands where it is dropped, standing on the ground", async () => {
    await W(() => { const w = window.__wb; w.loadScene(w.S.loadPreset("Chrome Garden")); w.st.view.addPack = "Fantasy"; w.changed("val"); });
    const n0 = await W(() => window.__wb.st.scene.objs.length);
    const target = await W(() => { const w = window.__wb; w.vp.draw(); return w.vp.project(-3, 0, 2.5); });
    await W(({ x, y }) => { const tile = [...document.querySelectorAll(".wbtile")].find((t) => t.__key === "asset:fantasy/knight"), dt = new DataTransfer(), wrap = document.getElementById("vpwrap");
      tile.dispatchEvent(new DragEvent("dragstart", { dataTransfer: dt, bubbles: true }));
      wrap.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      wrap.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, target);
    const o = await W(() => { const s = window.__wb.st.sel; return { n: window.__wb.st.scene.objs.length, asset: s.asset, x: s.x, z: s.z, h: window.__wb.SC.dims(s).h, y: s.y }; });
    assert.strictEqual(o.n, n0 + 1); assert.strictEqual(o.asset, "fantasy/knight");
    assert.ok(Math.hypot(o.x + 3, o.z - 2.5) < 0.2, "landed at the drop point: " + o.x + ", " + o.z);
    await win.screenshot({ path: path.join(OUT, "app-dropped-knight.png") });
  });
  await t("app: click an object to select it, then drag it across the ground", async () => {
    await W(() => { const w = window.__wb; w.st.view.gizmo = "move"; w.changed("view"); });
    const p = await W(() => { const w = window.__wb, o = w.st.scene.objs.find((q) => q.type === "cube"); w.select(null); w.vp.draw(); return Object.assign(w.vp.project(o.x, o.y, o.z), { x0: o.x, z0: o.z, id: o.id }); });
    await win.mouse.move(p.x, p.y); await win.mouse.down();
    for (let i = 1; i <= 10; i++) { await win.mouse.move(p.x - i * 12, p.y + i * 4); await win.waitForTimeout(16); }
    await win.mouse.up();
    const o = await W((id) => { const w = window.__wb, q = w.st.scene.objs.find((x) => x.id === id); return { sel: w.st.sel === q, x: q.x, z: q.z, y: q.y, s: q.s }; }, p.id);
    assert.ok(o.sel, "selected"); assert.ok(Math.hypot(o.x - p.x0, o.z - p.z0) > 0.5, "moved"); assert.ok(Math.abs(o.y - o.s) < 0.02, "still on the ground");
  });
  await t("app: Sculpt tool: strokes on a model, its own undo, detail and remesh, looking around, Esc puts the model back in one app undo step", async () => {
    const r = await W(() => {
      const w = window.__wb, sc = w.S.loadPreset("Chrome Garden"), was = w.vp.paused; w.vp.paused = true;
      sc.objs = [w.S.meshObj(sc.objs.find((o) => o.type === "mesh").mesh, 0, 0, 1.5, "Stone", { ry: 30, sx: 1.4 })]; sc.cam = { yaw: 20, pitch: 10, dist: 7, fov: 40, tx: 0, ty: 1.5, tz: 0 };
      w.loadScene(sc); w.select(sc.objs[0]); w.commit(); w.st.view.gizmo = "sculpt"; w.st.sculpt.mirrorX = true; w.changed("val"); w.vp.draw();
      const c = w.vp.canvas, p = w.vp.project(0, 1.2, 0), h0 = w.hist.i, out = { active: w.sculpt.active, tris: w.sculpt.tris }, S = w.sculpt.engine;
      const ev = (k, x, y, o) => c.dispatchEvent(new PointerEvent(k, Object.assign({ pointerId: 1, button: 0, buttons: 1, bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: "mouse" }, o)));
      const stroke = (x0, y0, x1, y1, o) => { ev("pointerdown", x0, y0, o); for (let i = 1; i <= 8; i++) ev("pointermove", x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8, o); ev("pointerup", x1, y1, o); };
      stroke(p.x, p.y, p.x + 10, p.y - 40); out.stroke = [S.edited, S.stroking]; w.undo(); out.undo = S.edited; w.redo(); out.redo = S.edited;
      stroke(p.x, p.y, p.x + 5, p.y - 20, { shiftKey: true }); out.detail = w.sculpt.addDetail(); out.remesh = w.sculpt.remesh();
      const yaw = w.st.scene.cam.yaw, r = c.getBoundingClientRect(); stroke(r.left + 8, r.bottom - 8, r.left + 60, r.bottom - 8); out.orbit = w.st.scene.cam.yaw !== yaw && w.sculpt.active;
      const key = (k) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); key("Delete"); out.kept = w.st.scene.objs.length; out.histDuring = w.hist.i - h0;
      const before = w.st.sel.mesh.tris; key("Escape"); out.after = [w.sculpt.active, w.st.sel.mesh.tris === out.remesh, w.st.sel.sx, w.hist.i - h0, w.st.view.gizmo]; w.undo(); out.back = [w.st.scene.objs[0].mesh.tris === before, w.st.scene.objs[0].sx];
      w.st.sculpt.mirrorX = false; w.vp.paused = was; return out;
    });
    assert.ok(r.active && r.tris > 10000 && r.detail === r.tris * 4 && r.remesh > 20000, JSON.stringify(r)); assert.deepStrictEqual([r.stroke, r.undo, r.redo], [[true, false], false, true]);
    assert.ok(r.orbit, "dragging beside the model orbits"); assert.deepStrictEqual([r.kept, r.histDuring], [1, 0]); assert.deepStrictEqual(r.after, [false, true, 1, 1, "move"]); assert.deepStrictEqual(r.back, [true, 1.4]);
  });
  await t("app: Scale card (x2, real height, Person, lock) and the R handles", async () => {
    await W(() => { const w = window.__wb; if (!w.st.scene.objs.includes(w.st.sel)) w.select(w.st.scene.objs.find((o) => o.type !== "terrain" && o.type !== "light")); w.refs.tabs.__tabs.choose("Scale"); });   // also when this test runs first
    const s0 = await W(() => window.__wb.st.sel.s);
    await win.locator("#insp [role=button]", { hasText: "x2" }).click();
    assert.strictEqual(await W(() => window.__wb.st.sel.s), +(s0 * 2).toFixed(3));
    await win.locator("#insp [role=button]", { hasText: "Person" }).click();
    assert.strictEqual(await W(() => window.__wb.SC.dims(window.__wb.st.sel).h), 1.8);
    await win.screenshot({ path: path.join(OUT, "app-scale-card.png") });
    await win.keyboard.press("r"); assert.strictEqual(await W(() => window.__wb.st.view.gizmo), "scale");
    assert.ok(await W(() => window.__wb.vp.tc.mode === "scale" && !!window.__wb.vp.tc.object), "scale handles on the selection");
    await win.keyboard.press("w");
  });
  await t("app: camera pad and view buttons move the camera; Lock camera stops them", async () => {
    const y0 = await W(() => window.__wb.st.scene.cam.yaw);
    assert.ok(!(await win.locator("#pad").isVisible()), "the pads wait until asked for");
    await W(() => [...document.querySelectorAll("#toolbar [role=button]")].find((n) => n.textContent === "Nudge pads").click());
    await W(() => new Promise((q) => requestAnimationFrame(() => setTimeout(q, 0))));   // the view gives up its room for the pads in the next frame
    const covered = await W(() => [...document.querySelectorAll("#pad [role=button]")].filter((n) => { const r = n.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !e || !n.contains(e); }).map((n) => n.textContent));
    assert.deepStrictEqual(covered, [], "every pad button is in reach without scrolling"); const press = (l, box) => W(([l, box]) => [...document.querySelectorAll(box + " [role=button]")].filter((n) => n.textContent.includes(l)).slice(0, 1).forEach((n) => { for (const k of ["pointerdown", "pointerup"]) n.dispatchEvent(new PointerEvent(k, { bubbles: true, cancelable: true, pointerId: 1 })); n.click(); }), [l, box || "#pad"]);
    await press(">", ".wbpad:nth-of-type(2)");
    assert.notStrictEqual(await W(() => window.__wb.st.scene.cam.yaw), y0);
    await press("Top"); assert.strictEqual(await W(() => window.__wb.st.scene.cam.pitch), 89);
    await press("Frame all");
    const c = await centre(); const d0 = await W(() => window.__wb.st.scene.cam.dist); await win.mouse.move(c.x, c.y); await win.mouse.wheel(0, -400); await win.waitForTimeout(100);
    assert.ok(await W(() => window.__wb.st.scene.cam.dist) < d0, "wheel zooms in");
    await W(() => { window.__wb.st.view.camLock = true; }); const y1 = await W(() => window.__wb.st.scene.cam.yaw);
    await press(">", ".wbpad:nth-of-type(2)");
    assert.strictEqual(await W(() => window.__wb.st.scene.cam.yaw), y1); await W(() => { window.__wb.st.view.camLock = false; });
    await W(() => window.__wb.CT.camView(window.__wb.st.scene.cam, "three")); await W(() => window.__wb.changed("view")); await W(() => window.__wb.space.showPads(false));
  });
  await t("app: seven steps: every card has one, the step stays when the selection changes, tools switch it, Find reaches every control", async () => {
    const r = await W(async () => {
      const w = window.__wb, sp = w.space, out = {}, wait = (ms) => new Promise((q) => setTimeout(q, ms)), seen = (n) => !!n.offsetParent;
      w.loadScene(w.S.loadPreset("Chrome Garden")); const o = w.st.scene.objs.find((q) => q.type === "sphere"); w.select(o);
      out.lost = sp.lost; out.steps = [...document.querySelectorAll(".wsstep")].map((b) => b.textContent);
      out.bare = out.steps.filter((s) => { sp.go(s); return !sp.items.some((it) => it.step === s && seen(it.card) && it.card.__card.isOpen()); });
      sp.go("Light"); w.select(null); w.select(o); w.select(w.st.scene.objs.find((q) => q !== o)); out.stays = sp.step; w.select(o);
      const key = (k, x) => document.body.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: k, bubbles: true, cancelable: true }, x)));
      key("2", { ctrlKey: true }); out.keys = sp.step; key("p"); await wait(50); out.paint = [w.st.view.gizmo, sp.step]; sp.go("Scene"); out.left = w.st.view.gizmo;
      sp.go("Animate"); out.line = [w.mot.open]; sp.go("Scene"); out.line.push(w.mot.open);
      const all = new Set(w.commands().map((c) => c.label)); out.unfound = [];
      sp.items.forEach((it) => it.card.querySelectorAll("[data-help]").forEach((n) => { const h = n.__help; if (h && h.name && h.name.length > 1 && !/^card:|^help\./.test(h.key) && !n.closest(".wsdup") && !all.has(h.name + "  (" + it.title + ")")) out.unfound.push(h.key); }));
      w.commands().find((c) => /^Bloom/.test(c.label)).run(); out.find = [sp.step, !!document.querySelector(".wsfound")];
      sp.go("Surface"); [...document.querySelectorAll("#lib .btn")].find((b) => b.textContent === "Copper").click(); out.finish = o.mat; w.select(null);
      [...document.querySelectorAll("#lib .btn")].find((b) => b.textContent === "Steel").click(); out.none = document.querySelector("#bar .status").textContent; sp.go("Scene"); return out;
    });
    assert.deepStrictEqual(r.lost, [], "a card has no step: add it to STEPS in workspace.js"); assert.deepStrictEqual(r.steps, ["Scene", "Build", "Surface", "Light", "Animate", "Render", "Play"]); assert.deepStrictEqual(r.bare, [], "steps with nothing open");
    assert.strictEqual(r.stays, "Light"); assert.strictEqual(r.keys, "Build"); assert.deepStrictEqual(r.paint, ["paint", "Surface"]); assert.strictEqual(r.left, "move"); assert.deepStrictEqual(r.line, [true, false]);
    assert.deepStrictEqual(r.unfound, []); assert.deepStrictEqual(r.find, ["Render", true]); assert.ok(r.finish, "a finish"); assert.match(r.none, /Select an object/);
  });
  await t("app: undo / redo", async () => {
    const n = await W(() => window.__wb.st.scene.objs.length);
    await W(() => window.__wb.addThing("shape:torus"));
    assert.strictEqual(await W(() => window.__wb.st.scene.objs.length), n + 1);
    await W(() => window.__wb.undo()); assert.strictEqual(await W(() => window.__wb.st.scene.objs.length), n);
    await W(() => window.__wb.redo()); assert.strictEqual(await W(() => window.__wb.st.scene.objs.length), n + 1);
  });
  const file = path.join(os.tmpdir(), "wb-test-" + process.pid + ".wbscene");
  await t("app: save a .wbscene and open it again (models, sizes and the camera come back)", async () => {
    await W((f) => { window.__wb.filePath = f; return window.__wb.save(false); }, file);
    assert.ok(fs.existsSync(file) && fs.statSync(file).size > 1000);
    const before = await W(() => window.__wb.st.scene.objs.map((o) => [o.type, o.asset || "", +o.s.toFixed(3), +o.x.toFixed(2)]).join(";"));
    await W(() => { const w = window.__wb; w.loadScene(w.S.loadPreset("Snow Peaks")); });
    await W((f) => window.__wb.openScene(f), file);
    assert.strictEqual(await W(() => window.__wb.st.scene.objs.map((o) => [o.type, o.asset || "", +o.s.toFixed(3), +o.x.toFixed(2)]).join(";")), before);
    assert.strictEqual(await W(() => window.__wb.dirty), false);
    fs.unlinkSync(file);
  });
  await t("app: Render PNG (draft) shows the result and keeps a valid PNG", async () => {
    await W(() => { const w = window.__wb; w.st.out.w = 240; w.st.out.h = 135; w.st.out.quality = "draft"; });
    await W(() => window.__wb.renderNow());
    await win.waitForFunction(() => !document.getElementById("shot").hidden, null, { timeout: 60000 });
    await win.screenshot({ path: path.join(OUT, "app-render-result.png") });
    await win.keyboard.press("Escape");
    const sig = await W(() => Array.from(document.getElementById("shotimg").src.slice(0, 22)).join(""));
    assert.strictEqual(sig, "data:image/png;base64,");
  });
  await t("app: Ctrl+K command palette finds and runs actions (search 'top view', 'add knight')", async () => {
    await win.locator("#vp").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await win.keyboard.press("Control+k");
    assert.ok(await W(() => window.__wb.pal.isOpen), "palette opens");
    assert.ok(await W(() => window.__wb.commands().length) > 120, "covers files, tools, views, tabs, sky, water, every asset and scene");
    await win.keyboard.type("top view");
    assert.strictEqual(await win.locator(".palrow.on .pall").textContent(), "Top view");
    await win.screenshot({ path: path.join(OUT, "app-palette.png") });
    await win.keyboard.press("Enter");
    assert.ok(!(await W(() => window.__wb.pal.isOpen)), "closes after running");
    assert.strictEqual(await W(() => window.__wb.st.scene.cam.pitch), 89);
    const n = await W(() => window.__wb.st.scene.objs.length);
    await win.keyboard.press("Control+k"); await win.keyboard.type("knight"); await win.keyboard.press("Enter");
    assert.strictEqual(await W(() => window.__wb.st.scene.objs.length), n + 1);
    assert.strictEqual(await W(() => window.__wb.st.sel.asset), "fantasy/knight");
    await win.keyboard.press("Control+k"); await win.keyboard.press("Escape"); assert.ok(!(await W(() => window.__wb.pal.isOpen)), "Esc closes");
  });
  await t("app: view ball: smooth axis snaps, same axis again = opposite, drag orbits, ZOOM / PAN / FRAME / HOME, camera lock; key hints", async () => {
    await W(() => { const w = window.__wb; w.loadScene(w.S.loadPreset("Chrome Garden")); });   // its own scene, whichever tests ran before
    await W(() => { const w = window.__wb; w.st.scene.cam.yaw = 30; w.st.scene.cam.pitch = 20; w.changed("view"); });
    assert.strictEqual(await win.locator(".axisgizmo .agaxis").count(), 6);
    const cam = () => W(() => { const c = window.__wb.st.scene.cam; return [c.yaw, c.pitch, c.dist, c.tx, c.ty, c.tz]; });
    const click = async (sel) => { const n = win.locator(sel); await n.dispatchEvent("pointerdown", { clientX: 5, clientY: 5 }); await n.dispatchEvent("pointerup", { clientX: 5, clientY: 5 }); };
    const settle = async () => { await win.waitForTimeout(450); let a = "", same = 0; for (let i = 0; i < 40 && same < 3; i++) { const b = (await cam()).join(); same = a === b ? same + 1 : 0; a = b; await win.waitForTimeout(100); } };   // a slow machine draws the snap late
    await click('.axisgizmo .agaxis[data-axis="+X"]');
    const mid = await cam(); assert.ok(mid[0] !== 90 || mid[1] !== 6, "snap is animated, not instant");
    await settle(); assert.deepStrictEqual((await cam()).slice(0, 2), [90, 6]);
    await click('.axisgizmo .agaxis[data-axis="+X"]'); await settle(); assert.deepStrictEqual((await cam()).slice(0, 2), [270, 6], "same end again: opposite view");
    await click('.axisgizmo .agaxis[data-axis="+Y"]'); await settle(); assert.strictEqual((await cam())[1], 89);
    await click('.axisgizmo .agaxis[data-axis="+Z"]'); await settle(); assert.deepStrictEqual((await cam()).slice(0, 2), [0, 6]);
    // drag the ball: orbit
    const ball = win.locator(".axisgizmo");
    await ball.dispatchEvent("pointerdown", { clientX: 100, clientY: 100 });
    for (let i = 1; i <= 5; i++) { await ball.dispatchEvent("pointermove", { clientX: 100 + i * 6, clientY: 100 + i * 2 }); }
    await win.waitForTimeout(200); await ball.dispatchEvent("pointerup", { clientX: 130, clientY: 110 }); await win.waitForTimeout(600);
    const o = await cam(); assert.ok(Math.abs(((o[0] + 540) % 360) - 180) > 40 && o[1] > 6, "dragging the ball orbits: " + o);
    // ZOOM drag + click, PAN drag, FRAME, HOME
    const zb = win.locator('.agb[data-nav="zoom"]'), d0 = (await cam())[2];
    await zb.dispatchEvent("pointerdown", { clientX: 50, clientY: 50 }); await zb.dispatchEvent("pointermove", { clientX: 50, clientY: 10 }); await zb.dispatchEvent("pointerup", { clientX: 50, clientY: 10 });
    assert.ok((await cam())[2] < d0 * 0.8, "drag up zooms in");
    const d1 = (await cam())[2]; await click('.agb[data-nav="zoom"]'); assert.ok(Math.abs((await cam())[2] - d1 * 0.85) < 0.02, "click zooms one step");
    const pb = win.locator('.agb[data-nav="pan"]'), t0 = await cam();
    await pb.dispatchEvent("pointerdown", { clientX: 50, clientY: 50 }); await pb.dispatchEvent("pointermove", { clientX: 90, clientY: 50 }); await pb.dispatchEvent("pointerup", { clientX: 90, clientY: 50 });
    const t1 = await cam(); assert.ok(Math.hypot(t1[3] - t0[3], t1[5] - t0[5]) > 0.01 && t1[0] === t0[0], "pan slides the target, no turn");
    await W(() => { const w = window.__wb; w.select(w.st.scene.objs.find((x) => x.type === "cube")); });
    await click('.agb[data-nav="frame"]'); const fr = await W(() => { const w = window.__wb, c = w.st.scene.cam, s = w.st.sel; return Math.hypot(c.tx - s.x, c.tz - s.z); }); assert.ok(fr < 0.01, "frame centres the selection");
    await click('.agb[data-nav="home"]'); assert.ok(await W(() => { const w = window.__wb, c = w.st.scene.cam, h = w.homeCam; return ["yaw", "pitch", "dist", "tx", "ty", "tz"].every((k) => c[k] === h[k]); }), "HOME restores the opening view");
    await W(() => window.__wb.select(null));
    // camera lock: the ball can't move the camera
    await W(() => { window.__wb.st.view.camLock = true; }); const lk = await cam();
    await click('.axisgizmo .agaxis[data-axis="-Z"]'); await settle(); await click('.agb[data-nav="zoom"]'); assert.deepStrictEqual(await cam(), lk, "camera lock holds");
    await W(() => { window.__wb.st.view.camLock = false; });
    await W(() => { const w = window.__wb; w.CT.camView(w.st.scene.cam, "three"); w.select(w.st.scene.objs.find((o) => o.type === "cube")); });
    const k1 = await win.locator(".keyhints").textContent(); assert.ok(/nudge/.test(k1) && /Del/.test(k1), "selection hints: " + k1);
    await W(() => window.__wb.select(null)); const k2 = await win.locator(".keyhints").textContent(); assert.ok(/select next/.test(k2) && !/nudge/.test(k2), "no-selection hints: " + k2);
    await W(() => { const w = window.__wb; w.st.view.gizmo = "sculpt"; w.changed("view"); }); assert.ok(/sculpt terrain/.test(await win.locator(".keyhints").textContent()));
    await W(() => { const w = window.__wb; w.st.view.gizmo = "move"; w.select(w.st.scene.objs.find((o) => o.type === "cube")); w.changed("view"); });
    await win.screenshot({ path: path.join(OUT, "app-view-ball.png") });
  });
  await t("app: Surfaces card: presets add layers, the live GPU view shows them, undo takes them off", async () => {
    const px = () => W(() => { const w = window.__wb, c = document.getElementById("vp"); w.vp.draw(); const g = c.getContext("webgl2", { preserveDrawingBuffer: true }), p = new Uint8Array(4); g.readPixels((c.width >> 1) + 16, (c.height >> 1) + 16 /* beside the move handle, not on it */, 1, 1, g.RGBA, g.UNSIGNED_BYTE, p); return Array.from(p); });
    await W(() => { const w = window.__wb, S = w.S; w.loadScene(S.loadPreset("Chrome Garden")); const sc = w.st.scene; sc.objs = []; const cube = S.obj("cube", 0, 1, 0, 1.2, "Matte"); sc.objs.push(cube); w.select(cube); sc.cam = { yaw: 0, pitch: 8, dist: 5, fov: 45, tx: 0, ty: 1.2, tz: 0 }; w.changed("view"); w.commit(); });
    const before = await px();
    await W(() => { window.__wb.commands().find((c) => c.label === "Surfaces card").run(); window.__wb.commands().find((c) => c.label === "Add preset: Neon grid").run(); });
    assert.strictEqual(await W(() => window.__wb.st.sel.layers.length), 1);
    assert.ok(await W(() => document.querySelectorAll(".wblayers .wbobj").length === 1), "the layer is listed");
    await W(() => { window.__wb.st.sel.layers[0].opacity = 100; window.__wb.st.sel.layers[0].blend = "Normal"; window.__wb.st.sel.layers[0].tile = 0.13; window.__wb.changed("val"); });   // big grid: the centre is a dark cell
    const after = await px(); assert.ok(Math.abs(after[0] - before[0]) + Math.abs(after[1] - before[1]) + Math.abs(after[2] - before[2]) > 40, "the view shows the layer: " + before + " -> " + after);
    await win.screenshot({ path: path.join(OUT, "app-surfaces.png") });
    await W(() => window.__wb.undo()); assert.ok(!(await W(() => (window.__wb.st.sel.layers || []).length)), "undo takes the layer off");
  });
  await t("app: surface layers cover a mountain too: the live view and a GPU render show the material, a new picture replaces it, hiding it brings the ground back", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, SF = window.require("../engine/surface.js"), flat = (r, g, b) => { const d = new Uint8Array(8 * 8 * 4); for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; } return { w: 8, h: 8, d }; };
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, clouds: 0, haze: 0, fog: 0, cam: { yaw: 0, pitch: 35, dist: 14, fov: 45, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("terrain", 0, 0, 0, 8, "Stone", { h: 2 })] }));
      const o = w.st.scene.objs[0]; Object.assign(w.st.out, { engine: "gpu", quality: "draft", w: 160, h: 90 });
      const mean = (p, W, H) => { const m = [0, 0, 0]; let n = 0; for (let y = H * 0.4 | 0; y < H * 0.6; y++) for (let x = W * 0.4 | 0; x < W * 0.6; x++) { const i = (y * W + x) * 4; for (let k = 0; k < 3; k++) m[k] += p[i + k]; n++; } return m.map((v) => v / n); };
      const live = () => { w.vp.draw(); const c = document.getElementById("vp"), g = c.getContext("webgl2"), p = new Uint8Array(c.width * c.height * 4); g.readPixels(0, 0, c.width, c.height, g.RGBA, g.UNSIGNED_BYTE, p); return mean(p, c.width, c.height); };
      const both = async () => { w.changed("val"); const a = live(); await w.renderNow(); const R = w.refs.lastRender; document.getElementById("shot").hidden = true; return [a, mean(R.rgba, R.w, R.h)]; };
      const cells = () => w.vp.world.nodes.get(o).node.geometry.getAttribute("position").count; w.changed("val"); w.vp.draw(); for (let k = 0; k < 600 && cells() !== 512 * 512; k++) await new Promise((q) => setTimeout(q, 100));   // the mountain sharpens first, so before and after show the same ground
      const plain = await both(), L = SF.layer({ img: flat(220, 30, 20) }); o.layers = [L]; const red = await both(); L.img = flat(20, 40, 220); const blue = await both(); L.on = false; const off = await both(); w.loadScene(S.loadPreset("Chrome Garden")); return { plain, red, blue, off };
    });
    for (const k of [0, 1]) { const at = (k ? "GPU render" : "live view") + " " + JSON.stringify(r); assert.ok(r.red[k][0] > r.red[k][2] * 2, at); assert.ok(r.blue[k][2] > r.blue[k][0] * 2, at); assert.ok(r.off[k].every((v, i) => Math.abs(v - r.plain[k][i]) < 6), at); }
  });
  await t("app: GPU render (Draft and Final) with Depth, Object mask and Sky mask passes; ray tracer still works", async () => {
    for (const [engine, quality] of [["gpu", "draft"], ["gpu", "final"], ["ray", "draft"]]) {
      await W(([e, q]) => { const w = window.__wb; Object.assign(w.st.out, { engine: e, quality: q, w: e === "gpu" ? 320 : 96, h: e === "gpu" ? 180 : 54 }); return w.renderNow(); }, [engine, quality]);
      const info = await W(() => { const r = window.__wb.refs.lastRender; const ids = new Set(r.ids); return { w: r.w, h: r.h, n: r.rgba.length, objs: Array.from(ids).filter((i) => i >= 0).length, sky: Array.from(ids).includes(-1), tabs: Array.from(document.querySelectorAll("#shot .shotrow > *")).map((b) => b.textContent.trim()) }; });
      assert.strictEqual(info.n, info.w * info.h * 4, engine + " " + quality + " picture size");
      assert.ok(info.objs >= 1 && info.sky, engine + " " + quality + " passes see the object and the sky");
      assert.deepStrictEqual(info.tabs.slice(1, 5), ["Render", "Depth", "Object mask", "Sky mask"]);
    }
    await win.screenshot({ path: path.join(OUT, "app-gpu-render.png") });
    await win.keyboard.press("Escape"); await W(() => { document.getElementById("shot").hidden = true; });
  });
  await t("app: Photoshop bridge: Send to Photoshop writes the render + passes; Match document size and Send layer from the panel reach the app", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "wbl-"));
    try {
      await W((r) => { const w = window.__wb; w.refs.bridgeWatch && w.refs.bridgeWatch.stop(); w.BR.setRoot(r); w.refs.bridgeWatch = w.BR.watch({ every: 200, docSize: (j) => { w.st.out.w = j.w; w.st.out.h = j.h; }, picture: (p) => { w.refs.psPic = p; } }); }, root);
      await W(() => { const w = window.__wb; w.refs.lastPics = null; Object.assign(w.st.out, { engine: "gpu", quality: "draft", w: 160, h: 90 }); return w.sendToPhotoshop(); });
      const base = path.join(root, "Pixel Scape"), latest = JSON.parse(fs.readFileSync(path.join(base, "Renders/latest.json"), "utf8")), dir = path.join(base, "Renders", latest.folder);
      assert.deepStrictEqual(["depth.png", "info.json", "mask.png", "render.png", "sky.png"], fs.readdirSync(dir).sort());
      const info = JSON.parse(fs.readFileSync(path.join(dir, "info.json"), "utf8")); assert.deepStrictEqual([info.w, info.h, info.engine], [160, 90, "gpu"]);
      await W(() => { document.getElementById("shot").hidden = true; });
      await new Promise((r) => setTimeout(r, 400));
      fs.mkdirSync(path.join(base, "Bridge/Pictures"), { recursive: true });
      fs.writeFileSync(path.join(base, "Bridge/doc-size.json"), JSON.stringify({ worldsBrewBridge: 1, w: 3000, h: 2000, doc: "poster.psd", time: Date.now() }));
      const PNG = require("../engine/kit/png.js"); fs.writeFileSync(path.join(base, "Bridge/Pictures/brick.png"), PNG.encodePNG(new Uint8Array(8 * 8 * 4).fill(180), 8, 8, 4));
      fs.writeFileSync(path.join(base, "Bridge/picture.json"), JSON.stringify({ worldsBrewBridge: 1, file: "brick.png", name: "Brick wall", w: 8, h: 8, time: Date.now() }));
      await win.waitForFunction(() => window.__wb.st.out.w === 3000 && !!window.__wb.refs.psPic, null, { timeout: 20000 });
      assert.strictEqual(await W(() => window.__wb.st.out.h), 2000);
      const n = await W(async () => { const w = window.__wb, S = w.S, c = S.obj("cube", 0, 1, 0, 1, "Matte"); w.st.scene.objs.push(c); w.select(c); await w.commands().find((x) => x.label === "Add the picture from Photoshop").run(); await new Promise((r) => setTimeout(r, 100)); return [c.layers.length, c.layers[0].img.name, c.layers[0].img.w]; });
      assert.deepStrictEqual(n, [1, "Brick wall", 8]);
    } finally { await W(() => { const w = window.__wb; w.refs.bridgeWatch && w.refs.bridgeWatch.stop(); }); fs.rmSync(root, { recursive: true, force: true }); }
  });
  await t("app: My library: import texture / heightmap / shader files and folders, GLSL bakes the same everywhere, PBR folder, 16-bit heightmap, save terrain", async () => {
    const zlib = require("zlib"), PNGE = require("../engine/kit/png.js");
    const crc = (b) => PNGE.crc32(b, 0, b.length), chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td) >>> 0); return Buffer.concat([len, td, c]); };
    const png16 = (w, h, f) => { const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 16; ih[9] = 0; const raw = Buffer.alloc(h * (w * 2 + 1));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.writeUInt16BE(f(x, y), y * (w * 2 + 1) + 1 + x * 2);
      return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]); };
    const png8 = (w, h, f) => { const px = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(f(x, y).concat([255]), (y * w + x) * 4); return Buffer.from(PNGE.encodePNG(px, w, h, 4)); };
    const docs = fs.mkdtempSync(path.join(os.tmpdir(), "wblib-")), src = fs.mkdtempSync(path.join(os.tmpdir(), "wbsrc-"));
    fs.mkdirSync(path.join(src, "pics", "more"), { recursive: true });
    fs.writeFileSync(path.join(src, "pics", "red.png"), png8(8, 8, () => [255, 0, 0]));
    fs.writeFileSync(path.join(src, "pics", "more", "checker.png"), png8(8, 8, (x, y) => ((x + y) & 1 ? [255, 255, 255] : [0, 0, 0])));
    fs.writeFileSync(path.join(src, "pics", "notes.txt"), "not a picture");
    fs.writeFileSync(path.join(src, "dune16.png"), png16(64, 64, (x, y) => Math.round(65535 * Math.sin(x / 63 * Math.PI) * Math.sin(y / 63 * Math.PI))));
    fs.writeFileSync(path.join(src, "gradient.frag"), "void mainImage(out vec4 fragColor, in vec2 fragCoord) { vec2 uv = fragCoord / iResolution.xy; fragColor = vec4(uv.x, 0.25 + 0.5 * sin(iTime), 0.8, 1.0); }\n");
    fs.writeFileSync(path.join(src, "sandbox.glsl"), "uniform float time; uniform vec2 resolution; void main() { gl_FragColor = vec4(gl_FragCoord.y / resolution.y, 0.0, 0.0, 1.0); }\n");
    fs.writeFileSync(path.join(src, "broken.glsl"), "void mainImage(out vec4 c, in vec2 p) { c = nothingHere; }\n");
    fs.mkdirSync(path.join(src, "Brick set"));
    fs.writeFileSync(path.join(src, "Brick set", "brick_basecolor.png"), png8(16, 16, () => [180, 70, 50]));
    fs.writeFileSync(path.join(src, "Brick set", "brick_height.png"), png8(16, 16, (x, y) => (y % 4 === 0 ? [0, 0, 0] : [255, 255, 255])));
    fs.writeFileSync(path.join(src, "Brick set", "brick_roughness.png"), png8(16, 16, () => [204, 204, 204]));
    fs.writeFileSync(path.join(src, "Brick set", "brick_normal.png"), png8(16, 16, () => [128, 128, 255]));
    await W((d) => { const w = window.__wb; w.LIB.setRoot(d); }, docs);
    await W(() => { const w = window.__wb; w.loadScene(w.S.loadPreset("Chrome Garden")); });
    const lib = path.join(docs, "Pixel Scape", "Library");
    assert.ok(["Textures", "Terrains", "Shaders"].every((k) => fs.existsSync(path.join(lib, k))), "library folders made");
    // import: a folder of pictures (sub-folder flattened, text file skipped), shaders (files + a material folder), a heightmap
    const r1 = await W((p) => window.__wb.importPathsToLibrary("Textures", [p]), path.join(src, "pics"));
    assert.deepStrictEqual(r1.added.sort(), ["checker", "red"]); assert.deepStrictEqual(r1.skipped, []);
    const r2 = await W((ps) => window.__wb.importPathsToLibrary("Shaders", ps), [path.join(src, "gradient.frag"), path.join(src, "sandbox.glsl"), path.join(src, "broken.glsl"), path.join(src, "Brick set")]);
    assert.strictEqual(r2.added.length, 4);
    const r3 = await W((p) => window.__wb.importPathsToLibrary("Terrains", [p]), path.join(src, "dune16.png")); assert.deepStrictEqual(r3.added, ["dune16"]);
    const again = await W((p) => window.__wb.importPathsToLibrary("Textures", [p]), path.join(src, "pics", "red.png")); assert.deepStrictEqual(again.added, ["red 2"], "never overwrites");
    // the grid shows them; a shader that doesn't compile is marked
    await W(() => { const w = window.__wb; w.st.view.myKind = "Shaders"; w.uis.forEach((u) => u.refreshAll()); return w.refs.drawMyLib(); });
    await win.waitForFunction(() => document.querySelectorAll(".wbmylib .wblibitem.bad").length > 0, null, { timeout: 15000 }); // the shaders compile one by one: slow on a busy computer
    assert.strictEqual(await win.locator(".wbmylib .wblibitem").count(), 4);
    assert.strictEqual(await win.locator(".wbmylib .wblibitem.bad").count(), 1, "broken shader marked: " + JSON.stringify(await W(() => Array.from(document.querySelectorAll(".wbmylib .wblibitem.bad")).map((n) => n.dataset.lib + " " + n.dataset.err))));
    // a texture on the selected sphere (a surface layer)
    const it = (kind, name) => W(([k, n]) => window.__wb.LIB.list(k).find((x) => x.name === n), [kind, name]);
    await W(() => { const w = window.__wb; w.select(w.st.scene.objs.find((o) => o.type === "sphere")); });
    const tex = await it("Textures", "red"); await W(async (x) => { await window.__wb.applyLibItem(x, null, null); }, tex);
    assert.deepStrictEqual(await W(() => { const L = window.__wb.st.lay; return [L.name, L.img.w, L.img.d[0], L.img.d[1]]; }), ["red", 8, 255, 0]);
    // GLSL (Shadertoy): baked to a picture, red runs left to right; Time re-bakes; undo keeps the code
    const gl = await it("Shaders", "gradient"); await W(async (x) => { await window.__wb.applyLibItem(x, null, null); }, gl);
    const px = await W(() => { const L = window.__wb.st.lay, d = L.img.d, w = L.img.w; return [L.img.w, !!L.shader, d[0], d[(w - 1) * 4], d[1]]; });
    assert.strictEqual(px[0], 512); assert.ok(px[1], "code kept on the layer"); assert.ok(px[2] < 8 && px[3] > 247, "red ramps left to right: " + px);
    assert.ok(Math.abs(px[4] - 64) < 4, "iTime 0: green 0.25");
    await W(() => { const w = window.__wb; w.st.lay.shader.t = 1.5708; w.uis.forEach((u) => u.refreshAll()); });
    await W(() => { const w = window.__wb; w.rebakeShader(); });
    assert.ok(Math.abs(await W(() => window.__wb.st.lay.img.d[1]) - 191) < 4, "iTime pi/2: green 0.75");
    // GLSL-sandbox style
    const sb = await it("Shaders", "sandbox"); await W(async (x) => { await window.__wb.applyLibItem(x, null, null); }, sb);
    const sbp = await W(() => { const L = window.__wb.st.lay, d = L.img.d, w = L.img.w, h = L.img.h; return [d[0], d[((h - 1) * w) * 4]]; }); assert.ok(sbp[0] > 247 && sbp[1] < 8, "top row bright, bottom row dark: " + sbp);
    // a broken shader: nothing added, the error is in the status bar
    const nL = await W(() => window.__wb.st.sel.layers.length);
    const bad = await it("Shaders", "broken"); await W(async (x) => { await window.__wb.applyLibItem(x, null, null); }, bad);
    assert.strictEqual(await W(() => window.__wb.st.sel.layers.length), nL); assert.ok(/Shader error/.test(await win.locator(".status").textContent()));
    // PBR folder: colour layer with shine from the roughness map + a Relief layer from the height map
    const pbr = await it("Shaders", "Brick set"); await W(async (x) => { await window.__wb.applyLibItem(x, null, null); }, pbr);
    const pl = await W(() => window.__wb.st.sel.layers.slice(-2).map((L) => [L.blend, L.shine, L.rough, L.bump]));
    assert.deepStrictEqual(pl, [["Normal", true, 0.8, 0], ["Relief", false, 0.5, 1]]);
    // Relief leaves colour alone (ray tracer maths)
    const SFm = require("../engine/surface.js"); assert.strictEqual(SFm.BLENDS.includes("Relief"), true);
    // 16-bit heightmap on the selected terrain: smooth steps survive
    await W(() => { const w = window.__wb; w.select(w.st.scene.objs.find((o) => o.type === "terrain")); });
    const dune = await it("Terrains", "dune16"); await W(async (x) => { await window.__wb.applyLibItem(x, null, null); }, dune);
    const hm = await W(() => { const o = window.__wb.st.sel, d = o.hmap.d, set = new Set(); for (const v of d) set.add(Math.round(v * 65535)); return [o.hmap.name, set.size, window.__wb.S.heightmap(o).top > 0.3]; });
    assert.strictEqual(hm[0], "dune16"); assert.ok(hm[1] > 300, "more than 256 levels: " + hm[1]); assert.ok(hm[2], "it has height");
    // save it (scene file keeps the map), and to the library
    const back = await W(() => { const w = window.__wb, sc = w.S.fromJSON(w.S.toJSON(w.st.scene)), t = sc.objs.find((o) => o.hmap); return t && t.hmap.d.length; }); assert.strictEqual(back, 96 * 96);
    await W(async () => { const w = window.__wb; const n = await w.LIB.saveTerrain(w.st.sel, "My dune"); return n; });
    assert.ok(fs.existsSync(path.join(lib, "Terrains", "My dune.wbterrain")));
    const saved = await it("Terrains", "My dune"); await W(async (x) => { await window.__wb.applyLibItem(x, null, { x: 6, y: 0, z: 2 }); }, saved);
    assert.deepStrictEqual(await W(() => { const o = window.__wb.st.sel; return [o.type, o.hmap.name, o.x, o.z]; }), ["terrain", "My dune", 6, 2], "a new terrain where it was dropped");
    await W(() => { const w = window.__wb; w.st.view.myKind = "Textures"; w.uis.forEach((u) => u.refreshAll()); return w.refs.drawMyLib(); });
    await W(() => { const w = window.__wb; w.select(w.st.scene.objs.find((o) => o.type === "sphere")); w.CT.frame(w.st.scene, w.st.sel); w.changed("view"); });
    await win.waitForTimeout(400); await win.screenshot({ path: path.join(OUT, "app-my-library.png") });
  });
  await t("app: Terrain Lab (TL-11) opens, builds a terrain from heights, saves it to My library / Terrains, adds it to the scene and rebuilds it from the library", async () => {
    await W(() => { const w = window.__wb; w.loadScene(w.S.loadPreset("Chrome Garden")); w.openTerrainLab(); });
    await win.waitForTimeout(400);
    assert.ok(await W(() => window.__wb.TL().isOpen && !!document.querySelector("#tlab canvas")), "the Terrain Lab screen is up");
    // a made-up place (no network in tests): a 4 x 3 km dome, 200 m to 900 m
    const r = await W(async () => {
      const T = window.__wb.TL(), n = 65, h = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / (n - 1) - 0.5, y = j / (n - 1) - 0.5; h[j * n + i] = 200 + 700 * Math.max(0, 1 - 3 * (x * x + y * y)); }
      T.tl.name = "Test Dome"; T.tl.base = "skirt"; T.tl.bld = "on"; T.tl.bMin = 8;
      // two made-up buildings near the top of the dome: a 60 m tower and a shed (left out by "Smallest")
      const sq = (x, z, s) => [[[x - s, z - s], [x + s, z - s], [x + s, z + s], [x - s, z + s]]];
      const buildings = { release: "test", credit: "Buildings: test", list: [{ id: "a", rings: sq(0, 0, 50), seams: null, foot: 10000, height: 60, base: 0, known: "height", roof: null, wall: null, part: false },
        { id: "b", rings: sq(300, 0, 1), seams: null, foot: 4, height: 3, base: 0, known: "guess", roof: null, wall: null, part: false }] };
      T.st.data = { dem: { n, h, min: 200, max: 900, z: 12, pixelM: 30, source: "test", credit: "test" }, photo: null, picks: [], box: { lat: 36, lon: -112, w: 4000, d: 3000, turn: 0 }, full: true, key: "test", buildings };
      T.remesh(); const folder = await T.saveToLibrary(); T.st.folder = folder; const n0 = window.__wb.st.scene.objs.length; T.addToScene(); T.close();
      const o = window.__wb.st.sel, bo = window.__wb.st.scene.objs[window.__wb.st.scene.objs.length - 1];
      return { added: window.__wb.st.scene.objs.length - n0, bname: bo.mesh && bo.mesh.name, bcount: T.st.bmesh && T.st.bmesh.count, folder, tris: T.st.mesh.tris, type: o && o.type, layer: o && o.layers && o.layers[0] && o.layers[0].name, layerH: o && o.layers[0].img.h, s: o && o.s };
    });
    assert.deepStrictEqual([r.added, r.bname, r.bcount], [2, "Test Dome buildings", 1], "terrain + its buildings (the shed is below Smallest)");
    for (const f of ["terrain.glb", "height16.png", "photo.jpg", "thumb.jpg", "terrain.json", "buildings.json"]) assert.ok(fs.existsSync(path.join(r.folder, f)), f + " saved");
    const j = JSON.parse(fs.readFileSync(path.join(r.folder, "terrain.json"), "utf8")); assert.deepStrictEqual([j.sizeM, j.heightM, j.mesh.base], [{ w: 4000, d: 3000 }, { min: 200, max: 900 }, "skirt"]);
    assert.strictEqual(j.buildings.count, 1); assert.ok(j.credits.includes("Buildings: test"), "buildings credited");
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(r.folder, "buildings.json"), "utf8")).list.length, 1, "buildings.json keeps what is shown");
    assert.strictEqual(r.type, "mesh"); assert.strictEqual(r.layer, "Satellite photo"); assert.strictEqual(r.s, 20, "shown 40 m wide"); assert.ok(r.tris > 64 * 64 * 2);
    const item = await W(() => window.__wb.LIB.list("Terrains").find((x) => x.type === "geo" && x.name === "Test Dome")); assert.ok(item, "listed in My library / Terrains");
    const n0 = await W(() => window.__wb.st.scene.objs.length); await W(async (x) => { await window.__wb.applyLibItem(x, null, { x: 5, y: 0, z: 5 }); }, item);
    assert.deepStrictEqual(await W(() => { const w = window.__wb, o = w.st.sel; return [w.st.scene.objs.length, o.type, o.layers[0].name, o.layers[0].img.h > o.layers[0].img.w * 3 / 4]; }), [n0 + 2, "mesh", "Satellite photo", true], "rebuilt from the library with the earth band under the photo, and its buildings");
    await win.waitForTimeout(400); await win.screenshot({ path: path.join(OUT, "app-terrain-lab.png") });
  });
  await t("app: My photo (0.13): a GeoTIFF lands by itself, so does a PNG with its world file and .prj, the pin aligner pins it, and the photo goes on the terrain and into terrain.json", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "px-myphoto-")), w = 60, h = 40, rgb = checker(w, h, 10);
    fs.writeFileSync(path.join(dir, "gc.tif"), writeTIFF({ w, h, rgb, comp: 5, geo: { sx: 2, sy: 2, x0: 399000, y0: 3993000, epsg: 32612 } }));
    fs.writeFileSync(path.join(dir, "fine.tif"), writeTIFF({ w, h, rgb, comp: 8, geo: { sx: 0.25, sy: 0.25, x0: 399055, y0: 3992965, epsg: 32612 } }));
    fs.writeFileSync(path.join(dir, "gc.png"), writePNG(w, h, rgb)); fs.writeFileSync(path.join(dir, "gc.pgw"), "2\n0\n0\n-2\n399001\n3992999\n");
    fs.writeFileSync(path.join(dir, "gc.prj"), 'PROJCS["WGS 84 / UTM zone 12N",GEOGCS["WGS 84"],AUTHORITY["EPSG","32612"]]');
    const c = require("../geo/myphoto.js").fromCRS(399060, 3992960, { kind: "utm", zone: 12, south: false });   // the photo's middle
    const r = await W(async ({ dir, c }) => {
      const w = window.__wb; w.openTerrainLab(); const T = w.TL(), n = 33, wait = () => new Promise((ok) => setTimeout(ok, 250));
      Object.assign(T.tl, { lat: c.lat, lon: c.lon, wKm: 0.4, dKm: 0.4, turn: 0, photo: "sat", bld: "off", name: "My photo test" });
      T.st.data = { dem: { n, h: new Float32Array(n * n).fill(2000), min: 2000, max: 2000, z: 15, pixelM: 12, source: "test", credit: "test" }, photo: null, picks: [], box: T.box(), full: true, key: T.dataKey(), buildings: null };
      T.remesh();
      // a spot 11 m east and 9 m north of the middle is photo pixel (35, 15): a blue square of the checker
      const at = () => { const p = T.st.pic, x = Math.floor(p.w / 2 + 11 / 400 * p.w), y = Math.floor(p.h / 2 - 9 / 400 * p.h), o = (y * p.w + x) * 4; return [p.d[o], p.d[o + 1], p.d[o + 2]]; };
      const out = { before: at() };
      await T.myp.load([dir + "/gc.tif"]); await wait();
      out.tif = { desc: T.myp.describe(), photo: T.tl.photo, cover: T.st.my.cover, px: at(), data: !!T.st.data };
      await T.myp.load([dir + "/gc.png"]); await wait();
      out.png = { desc: T.myp.describe(), px: at() };
      const pl = T.st.my.place, pin = T.myp.openPins(); out.overlay = !!document.querySelector(".tlpin canvas");
      for (const [u, v] of [[5, 5], [55, 8], [30, 36]]) { const g = pl.pxToLonLat(u, v); pin.add(u, v, g.lon, g.lat); }
      out.pinInfo = document.querySelector(".tlpininfo").textContent; pin.finish(true); await wait();
      out.pinned = { desc: T.myp.describe(), px: at(), overlayGone: !document.querySelector(".tlpin") };
      const f = await T.files("x"); out.info = f.info.myPhoto; out.credit = f.info.credits[0];
      // 0.14: a sharper photo makes a sharper texture (25 cm pixels over 400 m = 1600 px, not the 256 px picture under it)
      out.w0 = T.st.pic.w; await T.myp.load([dir + "/fine.tif"]); await wait(); out.fine = { w: T.st.pic.w, h: T.st.pic.h, desc: T.myp.describe() };
      return out;
    }, { dir, c });
    const blue = (p) => p[0] < 70 && p[1] < 80 && p[2] > 170;
    assert.ok(!blue(r.before), "height colours before the photo: " + r.before);
    assert.ok(/placed from its map position \(EPSG 32612\), 2\.0 m pixels/.test(r.tif.desc), r.tif.desc); assert.strictEqual(r.tif.photo, "my"); assert.ok(r.tif.data, "no new download needed");
    assert.ok(Math.abs(r.tif.cover - 0.06) < 0.01, "120 x 80 m of a 400 m box: " + r.tif.cover); assert.ok(blue(r.tif.px), "the photo is on the terrain: " + r.tif.px);
    assert.ok(/gc\.pgw/.test(r.png.desc) && !/guessed/.test(r.png.desc), "PNG placed by its world file + .prj: " + r.png.desc); assert.ok(blue(r.png.px), "PNG on the terrain: " + r.png.px);
    assert.ok(r.overlay && /3 pins: stretch/.test(r.pinInfo), r.pinInfo); assert.ok(/pinned \(3 pins, stretch\)/.test(r.pinned.desc) && r.pinned.overlayGone, r.pinned.desc); assert.ok(blue(r.pinned.px), "pinned photo on the terrain");
    assert.deepStrictEqual([r.info.file, r.info.placed], ["gc.png", "affine pins"]); assert.ok(Math.abs(parseFloat(r.info.coversBox) - 6) < 1, r.info.coversBox); assert.ok(/^Photo: gc\.png \(your own picture\)/.test(r.credit), r.credit);
    assert.ok(r.w0 <= 512 && r.fine.w === 1600 && r.fine.h === 1600, "texture follows the photo's sharpness: " + r.w0 + " -> " + r.fine.w + " x " + r.fine.h + " (" + r.fine.desc + ")");
    await win.waitForTimeout(300); await win.screenshot({ path: path.join(OUT, "app-my-photo.png") });
    assert.strictEqual(await W(() => { const T = window.__wb.TL(); T.tl.photo = "tint"; T.changed(); const i = T.myp.info(); T.close(); return i; }), null, "Heights leaves the photo out");
  });
  await t("app: the centre (XYZ) scale handle sizes smoothly from the pointer (it used to blow models up)", async () => {
    const r = await W(() => {
      const w = window.__wb, o = w.st.scene.objs.find((q) => q.type === "sphere"), node = w.vp.world.nodes.get(o).node, s0 = o.s, mv = (y) => window.dispatchEvent(new PointerEvent("pointermove", { clientY: y }));
      mv(500); w.vp.hooks.onGizmoDrag(true, o); w.vp.tc.axis = "XYZ"; mv(499); w.vp.hooks.onGizmoChange(o, node, "scale"); const tiny = o.s;
      mv(350); w.vp.hooks.onGizmoChange(o, node, "scale"); const up = o.s; mv(650); w.vp.hooks.onGizmoChange(o, node, "scale"); const down = o.s;
      w.vp.tc.axis = null; w.vp.hooks.onGizmoDrag(false, o); return { s0, tiny, up, down };
    });
    assert.ok(Math.abs(r.tiny / r.s0 - 1) < 0.02, "1 px is a tiny change: " + JSON.stringify(r)); assert.ok(Math.abs(r.up / r.s0 - 2) < 0.01, "150 px up doubles"); assert.ok(Math.abs(r.down / r.s0 - 0.5) < 0.01, "150 px down halves");
  });
  await t("app: a model's whole surface: relief leans the right way (mirrored textures too), roughness, metal, glow and several materials arrive, save and stay when the model is unwrapped for paint", async () => {
    const glb = skinGLB(); await W(() => { const w = window.__wb; w.loadScene(w.S.withDefaults({ sky: "Noon", ground: false, water: false, clouds: 0, haze: 0, fog: 0, sunAlt: 35, sunAz: 60, cam: { yaw: 0, pitch: 0, dist: 4, fov: 40, tx: 0, ty: 0, tz: 0 }, objs: [] })); });
    const r = await W(async (b) => {
      const w = window.__wb, S = w.S, sc = w.st.scene, o = await w.importModelData("Skin.glb", new Uint8Array(b).buffer); Object.assign(o, { x: 0, y: 0, z: 0, s: 1 }); w.select(null); Object.assign(w.st.out, { engine: "gpu", quality: "draft", w: 120, h: 120 });
      const quads = async () => { w.changed("val"); w.changed("view"); await w.renderNow(); const R = w.refs.lastRender, at = (x, y) => { let s = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const q = ((y + j) * R.w + x + i) * 4; s += R.rgba[q] + R.rgba[q + 1] + R.rgba[q + 2]; } return s / 243; }; document.getElementById("shot").hidden = true; const a = 45, c = 75; return { up: at(a, a), down: at(c, a), right: at(a, c), mirrored: at(c, c), sun: w.vp.world.sun.position.x }; };
      const out = { msg: w.refs.status.textContent, layers: o.layers.map((L) => [L.name, L.img.w, !!L.nrm, L.bump, L.glow]), one: null, two: null }; const side = (s) => { for (let az = 0; az < 360; az += 15) { sc.sunAz = az; w.changed("val"); w.vp.draw(); const p = w.vp.world.sun.position.clone().normalize(); if (p.x * s > 0.4 && p.z > 0.4) return; } throw new Error("no sun there"); };   // the sun in front, on this side
      side(1); out.one = await quads(); side(-1); out.two = await quads();
      const back = S.fromJSON(JSON.parse(JSON.stringify(S.toJSON(sc)))).objs[0].layers; out.same = back[0].nrm === true && back[0].pbr.d.every((v, i) => v === o.layers[0].pbr.d[i]) && back[0].img.d.every((v, i) => v === o.layers[0].img.d[i]);
      const P = window.require("../engine/paint.js"), a = await quads(); P.prepare(o, { force: true, size: 512 }); w.commit(); out.before = a; out.after = await quads(); return out;
    }, Array.from(glb));
    const j = JSON.stringify(r); assert.ok(/4 materials/.test(r.msg), j); assert.deepStrictEqual(r.layers.map((l) => l[0]), ["Model texture", "Model glow"], j); assert.ok(r.layers[0][2] && r.layers[0][3] === 1 && r.layers[1][4] > 0.5, j); assert.ok(r.same, "saved and opened the same");
    for (const q of [r.one, r.two, r.after]) { assert.ok(q.up > q.down * 1.1, "leans up = brighter under a high sun: " + j); assert.ok(q.sun > 0 ? q.right > q.mirrored * 1.1 : q.mirrored > q.right * 1.1, "leans to the sun = brighter: " + j); }
    assert.ok(r.one.sun * r.two.sun < 0, "the sun was on both sides: " + j); for (const k of ["up", "down", "right", "mirrored"]) assert.ok(Math.abs(r.before[k] - r.after[k]) < 12, k + " keeps its look after unwrapping: " + j);
  });
  await t("app: a .glb with a JPEG texture imports with its picture; a folder of several PBR sets imports each set", async () => {
    const r = await W(async () => {
      const w = window.__wb, B = window.require("../geo/build.js"), c = document.createElement("canvas"); c.width = c.height = 8; const g = c.getContext("2d"); g.fillStyle = "#ff0000"; g.fillRect(0, 0, 8, 4); g.fillStyle = "#0000ff"; g.fillRect(0, 4, 8, 4);
      const jpg = new Uint8Array(await (await new Promise((res) => c.toBlob(res, "image/jpeg", 0.95))).arrayBuffer());
      const dem = { n: 5, h: new Float32Array(25), min: 0, max: 0, z: 1, pixelM: 1 }, m = B.grid(dem, { w: 10, d: 10 }, { n: 5, base: "none" }), glb = B.glb(m, { bytes: jpg, mime: "image/jpeg" }, "Jpeg test");
      await w.importModelData("Jpeg test.glb", glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength)); const o = w.st.sel, tc = o.mesh.tc;
      let red = 0, blue = 0; for (let i = 0; i < tc.length; i += 3) { if (tc[i] > 200 && tc[i + 2] < 60) red++; if (tc[i + 2] > 200 && tc[i] < 60) blue++; }
      return { name: o.mesh.name, layer: o.layers && o.layers[0] && o.layers[0].name, w: o.layers && o.layers[0].img.w, red, blue };
    });
    assert.strictEqual(r.layer, "Model texture"); assert.strictEqual(r.w, 8); assert.ok(r.red > 0 && r.blue > 0, "the texture colours reach the mesh: " + JSON.stringify(r));
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "wbpbr-")), PNGE = require("../engine/kit/png.js");
    for (const s of ["Rock A", "Rock B", "Moss"]) { fs.mkdirSync(path.join(parent, "sets", s), { recursive: true }); const px = new Uint8Array(4 * 4 * 4).fill(120);
      fs.writeFileSync(path.join(parent, "sets", s, s.replace(" ", "_") + "_basecolor.png"), Buffer.from(PNGE.encodePNG(px, 4, 4, 4))); fs.writeFileSync(path.join(parent, "sets", s, s.replace(" ", "_") + "_height.png"), Buffer.from(PNGE.encodePNG(px, 4, 4, 4))); }
    await W((d) => window.__wb.LIB.setRoot(d), fs.mkdtempSync(path.join(os.tmpdir(), "wblib-")));   // its own library, also when the tests run in parts
    const imp = await W((p) => window.__wb.importPathsToLibrary("Shaders", [p]), path.join(parent, "sets"));
    assert.deepStrictEqual(imp.added.slice().sort(), ["Moss", "Rock A", "Rock B"]); assert.deepStrictEqual(imp.skipped, []);
  });
  await t("app: light in the air, lens kit, moods along the film, music and a mood from a photo", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, fs = window.require("fs"), P = window.require("path"), L = window.require("../engine/lens.js"), MU = window.require("../engine/music.js"), out = {}, was = w.vp.paused; w.vp.paused = true;
      const G = await import(new URL("./gpurender.js", location.href)), C = await import(new URL("./cinema.js", location.href)), E = window.require("../engine/engine.js"), X = 128, Y = 72;
      const spot = L.aimLight(S.light(0, 5, 0, "#FF3030", 300, 6, { kind: "Spot", cone: 24 }), 0, 0, 0.01), make = () => S.withDefaults({ sky: "Night", sunAz: 200, sunAlt: 30, sunPow: 0, ambPow: 30, haze: 0, clouds: 0, fog: 0, fogH: 1, ground: true, water: false, waterLvl: 0, cam: { yaw: 0, pitch: 4, dist: 9, fov: 45, tx: 0, ty: 2, tz: 0 }, name: "Air", objs: [S.obj("cube", 0, 0.5, 0, 0.5, "Matte"), Object.assign({}, spot)] });
      const red = (q, x, y) => { let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += q.rgba[((Math.round(y * Y) + j) * X + Math.round(x * X) + i) * 4]; return s / 25; }, diff = (a, b) => { let s = 0; for (let i = 0; i < a.rgba.length; i++) s += Math.abs(a.rgba[i] - b.rgba[i]); return s / a.rgba.length; };
      const s = make(), gpu = () => G.renderGPU(s, s.cam, X, Y, { quality: "draft" }), plain = await gpu(); s.fxBeams = 70; const g = await gpu(), c = await C.renderCinema(s, s.cam, X, Y, { samples: 2 }), y = w.mood.over(await E.render(s, s.cam, X, Y, { aa: 1, passes: true, slice: 400 }, {}), s, s.cam, 0);
      out.beam = [g, c, y].map((q) => Math.round(red(q, 0.5, 0.45) - red(plain, 0.5, 0.45))); out.beside = [g, c, y].map((q) => Math.round(red(q, 0.15, 0.3) - red(plain, 0.15, 0.3))); s.fxBeams = 0;
      s.objs.push(S.light(2, 3, -6, "#FFFFFF", 50, 1, { s: 0.15, shadow: false })); const dot = await gpu(); out.lens = {}; for (const k of ["fxFlare", "fxStar", "fxWide", "fxBokeh"]) { s[k] = 80; out.lens[k] = +diff(await gpu(), dot).toFixed(2); s[k] = 0; }
      // a track, moods along the film, and the film with sound
      const R = 48000, wav = new Uint8Array(44 + R * 2), v = new DataView(wav.buffer), str = (at, q) => { for (let i = 0; i < q.length; i++) wav[at + i] = q.charCodeAt(i); }; str(0, "RIFF"); v.setUint32(4, 36 + R * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, R, true); v.setUint32(28, R * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, R * 2, true); for (let i = 0; i < R; i++) v.setInt16(44 + i * 2, 22000 * Math.sin(i / R * 377) * Math.exp(-((i / R) % 0.5) * 9), true);
      const lib = fs.mkdtempSync(P.join(window.require("os").tmpdir(), "px-music-")), root = w.LIB.root(); w.LIB.setRoot(lib); w.mood.scan(); w.loadScene(make()); await w.music.add("beat.wav", wav); const m = w.st.scene.motion.music; out.music = [m.name, m.n, MU.level(m, "Beat", 0.05) > 0.5, w.st.scene.musGlow, fs.existsSync(P.join(w.LIB.root(), "Music", "beat.wav"))];
      w.music.fit(); out.fit = w.st.scene.motion.dur; w.select(w.st.scene.objs[1]); w.music.lamp(); out.lamp = w.st.sel.fl; w.select(null);
      const drop = (name, x) => { const d = new DataTransfer(); d.setData("text/wb-mood", name); const b = document.querySelector(".mbody"), q = b.getBoundingClientRect(); for (const k of ["dragover", "drop"]) b.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: d, clientX: q.left + x, clientY: q.top + 5 })); }; w.mot.show(true);
      drop("Golden hour", w.mot.X(0)); drop("Noir", w.mot.X(0.5)); out.cues = w.st.scene.motion.moods.map((q) => [q.name, +q.t.toFixed(1)]); w.st.mot.fade = 0.2; w.commit(); w.mot.seek(0.1); out.early = w.st.scene.moodName; w.mot.seek(0.9); out.late = [w.st.scene.moodName, w.st.scene.fxSat]; w.undo(); w.undo(); out.undone = w.st.scene.motion.moods.length; w.redo();
      const size = Object.assign({}, w.st.out), film = w.st.film; w.st.scene.motion.dur = 0.1; Object.assign(w.st.out, { w: 64, h: 36, engine: "gpu", quality: "draft" }); w.st.film = { format: "mp4", blur: false }; const f = await w.renderFilm(P.join(lib, "song.mp4")); out.film = [f && f.frames, f && f.sound]; w.st.film = { format: "png", blur: false }; const p = await w.renderFilm(P.join(lib, "song.png")); out.wav = fs.readdirSync(p.file).includes("song.wav"); Object.assign(w.st.out, size); w.st.film = film; document.getElementById("shot").hidden = true;
      w.music.clear(); out.cleared = !w.st.scene.motion.music;
      // a photo: orange above, dark below
      w.loadScene(make()); const cv = document.createElement("canvas"); cv.width = 96; cv.height = 54; const x = cv.getContext("2d"); x.fillStyle = "#E08040"; x.fillRect(0, 0, 96, 34); x.fillStyle = "#302028"; x.fillRect(0, 34, 96, 20); const bin = atob(cv.toDataURL("image/png").split(",")[1]), pic = Uint8Array.from(bin, (q) => q.charCodeAt(0)), mood = await w.mood.photo("dusk.png", pic); out.photo = [mood && mood.name, w.st.scene.moodName, w.mood.mine.length]; const shot = await G.renderGPU(w.st.scene, w.st.scene.cam, X, Y, { quality: "draft" }), px = (Math.round(Y * 0.2) * X + 20) * 4; out.sky = Array.from(shot.rgba.slice(px, px + 3)); out.bad = await w.mood.photo("x.png", new Uint8Array([1, 2, 3]));
      ["Mood", "Music"].forEach((k) => w.refs.tabs.__tabs.choose(k)); out.miss = w.uis.flatMap((u) => u.help.missing().map((q) => q.key)); w.LIB.setRoot(P.dirname(P.dirname(root))); w.mood.scan(); w.vp.paused = was; w.loadScene(S.loadPreset("Chrome Garden")); return out;
    });
    r.beam.forEach((v, i) => assert.ok(v > 25, "the beam shows in renderer " + i + ": " + r.beam)); r.beside.forEach((v) => assert.ok(Math.abs(v) < 25, "dark beside it: " + r.beside)); for (const k in r.lens) assert.ok(r.lens[k] > 0.05, k + " " + r.lens[k]);
    assert.deepStrictEqual(r.music, ["beat", 60, true, 45, true]); assert.strictEqual(r.fit, 1); assert.strictEqual(r.lamp, "Music"); assert.deepStrictEqual(r.cues, [["Golden hour", 0], ["Noir", 0.5]]); assert.strictEqual(r.early, "Golden hour"); assert.deepStrictEqual(r.late, ["Noir", -100]); assert.strictEqual(r.undone, 1);
    assert.strictEqual(r.film[0], 3); assert.ok(["aac", "opus"].includes(r.film[1]), "the film has sound: " + r.film); assert.ok(r.wav && r.cleared); assert.deepStrictEqual(r.photo, ["dusk", "dusk", 1]); assert.ok(r.sky[0] > r.sky[2] + 40, "an orange sky: " + r.sky); assert.strictEqual(r.bad, null); assert.deepStrictEqual(r.miss, []);
  });
  await t("app: moods and light effects: one click, strength, undo, own moods, shapers, flickering lamps, the same in every renderer", async () => {
    const r = await win.evaluate(async () => {
      const w = window.__wb, S = w.S, M = window.require("../engine/mood.js"), fs = window.require("fs"), P = window.require("path"), out = {}, was = w.vp.paused, chip = (n) => [...document.querySelectorAll(".moodchip")].find((b) => b.__mood === n); w.vp.paused = true;
      const make = () => S.withDefaults({ sky: "Noon", sunAz: 300, sunAlt: 32, haze: 8, clouds: 20, fog: 0, fogH: 1, ground: true, water: false, waterLvl: 0, cam: { yaw: 40, pitch: 8, dist: 9, fov: 45, tx: 0, ty: 1, tz: 0 }, name: "Moods", objs: [S.obj("cube", 0, 1, 0, 1, "Matte"), S.light(0, 2, 3, "#FF9040", 200, 5)] });
      w.loadScene(make()); w.refs.tabs.__tabs.choose("Mood"); const sc = () => w.st.scene, h0 = w.hist.i;
      chip("Noir").click(); out.noir = [sc().moodName, sc().fxSat, sc().sunAz, w.hist.i - h0, chip("Noir").classList.contains("on")];
      sc().moodAmt = 50; w.changed("drag"); w.commit(); out.half = [sc().fxSat, sc().moodName]; w.undo(); out.back = [sc().fxSat, sc().moodAmt]; w.undo(); out.off = [sc().fxSat, sc().moodName, sc().sunAz]; w.redo(); w.mood.none(); out.none = [sc().fxSat, sc().sunPow, sc().sunAz, "moodBase" in sc()];
      out.miss = w.uis.flatMap((u) => u.help.missing().map((m) => m.key));
      // own moods: saved in the library, usable in another scene, shared as a file
      chip("Old film").click(); sc().fxGrain = 7; const lib = fs.mkdtempSync(P.join(window.require("os").tmpdir(), "px-moods-")), root = w.LIB.root(); w.LIB.setRoot(lib); w.mood.scan(); const m = await w.mood.save("Attic / film"); out.saved = [m.name, w.mood.mine.length, sc().moodName];
      const file = P.join(lib, "shared.pxmood"); await w.mood.share(file); w.loadScene(make()); const m2 = await w.mood.open(file); out.shared = [m2.name, sc().fxGrain, sc().fxLeak, w.mood.mine.length]; fs.writeFileSync(file, "{}"); out.bad = await w.mood.open(file); await w.mood.drop(); out.dropped = w.mood.mine.length; w.LIB.setRoot(P.dirname(P.dirname(root))); w.mood.scan();
      // light shapers: one at a time
      w.loadScene(make()); w.mood.shape("Blinds"); w.mood.shape("Window"); out.shaper = sc().objs.filter((o) => o.shaper).map((o) => o.shaper); w.mood.clearShape(); out.shapers = sc().objs.length;
      // the same black-and-white picture from every renderer, and a lamp that flickers the same way each time
      const G = await import("./gpurender.js"), C = await import("./cinema.js"), E = window.require("../engine/engine.js"), W = 96, H = 54, grey = (p) => { let d = 0; for (let i = 0; i < p.length; i += 4) d = Math.max(d, Math.abs(p[i] - p[i + 1]), Math.abs(p[i] - p[i + 2])); return d; }, mean = (p) => { let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i + 1]; return s / p.length * 4; };
      const n = make(); M.apply(n, M.MOODS.find((q) => q.name === "Noir"), 100, S.SKIES); const g = await G.renderGPU(n, n.cam, W, H, { quality: "draft" }), c = await C.renderCinema(n, n.cam, W, H, { samples: 2 }), y = w.mood.over(await E.render(n, n.cam, W, H, { aa: 1, passes: true, slice: 400 }, {}), n, n.cam, 0); out.grey = [g, c, y].map((q) => grey(q.rgba)); out.light = [g, c, y].map((q) => Math.round(mean(q.rgba)));
      const f = make(); f.sunPow = 0; f.ambPow = 5; f.objs[1].fl = "Strobe"; const gp = G.openGPU(W, H, { quality: "draft" }), at = (t) => { gp.frame(f, f.cam, t); return mean(gp.pixels()); }; out.lamp = [at(0.05), at(0.3), at(0.55)]; f.fxWarm = 60; f.fxRays = 50; gp.blurred(3, (i) => ({ data: f, cam: f.cam, t: 0.05 + i * 0.01 })); out.blur = mean(gp.pixels()); gp.close();
      const ray = w.mood.lampsAt(f, 0.3).objs[1].pow; out.ray = [ray, f.objs[1].pow];
      w.vp.paused = was; w.loadScene(S.loadPreset("Chrome Garden")); return out;
    });
    assert.deepStrictEqual(r.noir, ["Noir", -100, 115, 1, true]); assert.deepStrictEqual(r.half, [-50, "Noir"]); assert.deepStrictEqual(r.back, [-100, 100]); assert.deepStrictEqual(r.off, [0, "", 300]); assert.deepStrictEqual(r.none, [0, 100, 300, false]); assert.deepStrictEqual(r.miss, []);
    assert.deepStrictEqual(r.saved, ["Attic film", 1, "Attic film"]); assert.deepStrictEqual(r.shared, ["Attic film 2", 7, 75, 2]); assert.strictEqual(r.bad, null); assert.strictEqual(r.dropped, 1); assert.deepStrictEqual(r.shaper, ["Window"]); assert.strictEqual(r.shapers, 2);
    r.grey.forEach((d, i) => assert.ok(d <= 3, ["GPU", "Cinema", "Ray"][i] + " is black and white: " + d)); r.light.forEach((v) => assert.ok(v > 4 && v < 200, "brightness " + r.light));
    assert.ok(r.lamp[0] > r.lamp[1] + 10, "the strobe is off: " + r.lamp); assert.ok(Math.abs(r.lamp[0] - r.lamp[2]) < 0.5, "and on again: " + r.lamp); assert.ok(r.blur > 1); assert.deepStrictEqual(r.ray, [0, 200]);
  });
  await t("app: 3.0 interface like the plugins: curved glass, own lettering and icons, value boxes, one HELP switch, help text on every control", async () => {
    const r = await W(async () => {
      const w = window.__wb, root = document.getElementById("app");
      for (const tb of [...document.querySelectorAll("#insp .tabbtn")]) { tb.click(); await new Promise((q) => setTimeout(q, 120)); }
      w.sweepAll(); await new Promise((q) => setTimeout(q, 200));
      const miss = {}; w.uis.forEach((u) => u.help.missing().forEach((m) => { miss[m.key] = m.name; }));
      const sw = document.querySelector("#top .assist"), was = w.uis[0].help.on; sw.click(); const off = w.uis.map((u) => u.help.on); sw.click();
      return { cls: ["arcade", "ui3", "glass"].every((c) => root.classList.contains(c)), bg: getComputedStyle(root).backgroundColor, icons: document.querySelectorAll("#top .gicon, #motion .gicon").length, sprites: document.querySelectorAll("#app .pxt").length,
        lcd: document.querySelectorAll("#insp .vbox .lcd").length, helped: w.uis.reduce((n, u) => n + u.help.nodes().length, 0), miss, was, off, back: w.uis.map((u) => u.help.on) };
    });
    assert.ok(r.cls, "#app has the arcade / ui3 / glass classes"); assert.strictEqual(r.bg, "rgb(5, 6, 10)"); assert.ok(r.icons >= 6, "our own icons on the arrow, Save, Undo and Redo buttons: " + r.icons);
    assert.ok(r.sprites > 10, "drawn headings: " + r.sprites); assert.ok(r.lcd > 0, "LCD value boxes in the Inspector");
    assert.ok(r.helped > 150, "controls with hover help: " + r.helped); assert.deepStrictEqual(r.miss, {}, "controls without help text");
    assert.deepStrictEqual([r.was, r.off, r.back], [true, r.off.map(() => false), r.off.map(() => true)], "one HELP switch turns every bubble off and on"); assert.ok(r.off.length >= 3, "the Terrain Lab panel follows the switch too");
  });
  await t("app 0.16: the mountain sharpens after the dials rest, objects rest on it, lens + studio lights + finishes, Cinema renders with passes and can be finished early or cancelled", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, H = window.require("../engine/terrainhd.js"), wait = (ms) => new Promise((q) => setTimeout(q, ms));
      w.loadScene(S.loadPreset("Snow Peaks")); const ter = w.st.scene.objs.find((o) => o.type === "terrain"), cells = () => w.vp.world.nodes.get(ter).node.geometry.getAttribute("position").count;
      const first = cells(); for (let k = 0; k < 150 && cells() !== 512 * 512; k++) await wait(100); const sharp = cells();
      const hit = w.vp.ray; w.vp.ray.set(hit.ray.origin.clone().set(ter.x, 50, ter.z), hit.ray.direction.clone().set(0, -1, 0)); const top = w.vp.ray.intersectObject(w.vp.world.nodes.get(ter).node)[0].point.y, want = ter.y + H.at(H.ready(ter), 0.5, 0.5) * ter.h, rest = window.require("../engine/controls.js").terrainY(ter, ter.x, ter.z);
      const click = (l) => { const c = w.commands().find((x) => x.label.startsWith(l)); if (!c) throw new Error("no command " + l); c.run(); };
      click("85 mm"); const mm = w.st.lens.mm; const n0 = w.st.scene.objs.length; click("Studio lights"); const lamps = w.st.scene.objs.slice(n0).map((o) => o.kind);
      const ball = S.obj("sphere", 0, 8, 6, 1, "Matte"); w.st.scene.objs.push(ball); w.select(ball); click("Copper"); const fin = [ball.mat, ball.pmet]; w.st.scene.camDof = true;
      Object.assign(w.st.out, { engine: "cinema", quality: "draft", w: 96, h: 54, samples: 2 }); await w.renderNow(); const R = w.refs.lastRender, meta = Object.assign({}, w.refs.lastMeta), px = R.rgba, u = new Set(); for (let i = 0; i < px.length; i += 4) u.add(px[i] << 16 | px[i + 1] << 8 | px[i + 2]);
      const passes = w.refs.lastPics.map((p) => p.name); w.st.out.samples = 60; const go = w.renderNow(); let tries = 0; while (!document.querySelector("#shot .cineleft") && tries++ < 600) await wait(50); document.querySelector("#shot .cinecancel").click(); const before = w.refs.lastRender; await go; const cancelled = w.refs.lastRender === before && document.getElementById("shot").hidden;
      Object.assign(w.st.out, { engine: "gpu", samples: 0 });
      return { first, sharp, top, want, rest, mm, lamps, fin, samples: R.samples, meta, colours: u.size, ids: [...new Set(R.ids)].length, passes, cancelled };
    });
    assert.ok(r.first <= 256 * 256 && r.sharp === 512 * 512, "quick shape first, then 512 x 512: " + r.first + " " + r.sharp); assert.ok(Math.abs(r.top - r.want) < 0.03 && Math.abs(r.rest - r.want) < 0.03, "pointer and drop-to-ground use the detailed surface");
    assert.strictEqual(r.mm, 85); assert.deepStrictEqual(r.lamps, ["Area", "Area", "Area"]); assert.deepStrictEqual(r.fin, ["Custom", 1]);
    assert.strictEqual(r.samples, 2); assert.strictEqual(r.meta.engine, "cinema"); assert.ok(r.colours > 200, "a real picture: " + r.colours + " colours"); assert.ok(r.ids >= 3); assert.ok(r.passes.includes("Depth") && r.passes.length === 4, r.passes.join()); assert.ok(r.cancelled, "Cancel leaves the last render alone");
  });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pxfilm-"));
  await t("app 0.17: camera moves play, looking around leaves the film alone, moving an animated object keys it, undo and save keep the motion", async () => {
    const f = path.join(tmp, "motion.wbscene");
    const r = await W(async (file) => {
      const w = window.__wb, S = w.S, M = w.MO, wait = (ms) => new Promise((q) => setTimeout(q, ms)), near = (a, b, e) => Math.abs(a - b) < (e || 1e-3), sc = () => w.st.scene;
      const blank = w.S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 32, haze: 0, fog: 0, fogH: 1, clouds: 0, water: false, ground: true, waterLvl: 0, cam: { yaw: 30, pitch: 16, dist: 12, fov: 45, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("cube", 0, 1, 0, 1, "Gold")], name: "Film" });
      w.loadScene(blank); const none = !("motion" in sc()), id = sc().objs[0].id; w.mot.camMove("Orbit"); await wait(700); const ran = w.mot.playing && w.mot.time > 0.1; w.mot.stop();
      w.mot.seek(2.5); const half = near(sc().cam.yaw, 210); const keys = () => sc().motion.tracks.reduce((n, q) => n + (q.k || []).length, 0), k0 = keys(); sc().cam.yaw = 5; w.changed("view"); w.vp.draw(); const at = w.vp.camera.position, freed = near(Math.atan2(at.x, at.z) * 180 / Math.PI, 5, 0.01) && keys() === k0; w.mot.seek(0);
      const o = sc().objs[0]; w.select(o); w.mot.key("position"); w.mot.seek(2); o.x = 4; w.commit(); w.changed("val"); const auto = M.track(sc().motion, id, "x").k.length; w.mot.seek(1); const mid = o.x, node = w.vp.world.nodes.get(o).node.position.x;
      w.mot.rec = true; w.mot.seek(3); sc().sunAlt = 60; o.rz = 45; w.commit(); w.mot.rec = false; const sun = M.track(sc().motion, "scene", "sunAlt").k.map((k) => [k.t, k.v]), tilt = w.vp.world.nodes.get(o); w.changed("val"); const rolled = tilt.node.rotation.z;
      w.undo(); const undone = M.track(sc().motion, "scene", "sunAlt"); w.redo(); const redone = !!M.track(sc().motion, "scene", "sunAlt");
      w.filePath = file; await w.save(false); w.loadScene(S.fromJSON(window.require("fs").readFileSync(file, "utf8"))); w.mot.seek(1); return { none, ran, half, freed, auto, mid, node, sun, rolled, undone, redone, back: sc().objs[0].x, shown: w.mot.time };
    }, f);
    assert.ok(r.none, "a still scene has no motion data"); assert.ok(r.ran && r.half && r.freed, JSON.stringify(r)); assert.strictEqual(r.auto, 2); assert.ok(Math.abs(r.mid - 2) < 1e-6 && Math.abs(r.node - 2) < 1e-6, "halfway: " + r.mid);
    assert.deepStrictEqual(r.sun, [[0, 32], [3, 60]]); assert.ok(Math.abs(r.rolled - Math.PI / 4) < 1e-6); assert.ok(!r.undone && r.redone); assert.ok(Math.abs(r.back - 2) < 1e-6, "motion survives save and open");
  });
  await t("app: camera path: views become points, dragging moves only that point, double-click adds, Delete removes, one undo each, the view stays put", async () => {
    const r = await W(async () => {
      const w = window.__wb, c = w.cpath, out = {}, cv = w.vp.canvas, was = w.vp.paused, before = w.st.scene, near = (a, b, e) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < (e || 1e-3); w.loadScene(w.S.loadPreset("Chrome Garden")); w.vp.paused = true; w.space.go("Animate"); w.space.tabs.choose("Camera path");
      const cam = () => w.st.scene.cam, fly = (o) => { Object.assign(cam(), o); w.changed("view"); c.addView(); }, copy = () => JSON.parse(JSON.stringify(c.points)), draw = () => { w.vp.draw(); return copy(); };
      fly({ yaw: 20, pitch: 14, dist: 12 }); fly({ yaw: 80, pitch: 30, dist: 16 }); fly({ yaw: 140, pitch: 10, dist: 9 }); w.vp.draw(); out.inside = [c.visible, !!w.vp.tc2.object]; c.clear(); c.overview(); const p0 = draw(); out.shown = [c.visible, p0.length, w.st.scene.motion.dur >= 4]; const view = JSON.stringify(cam());
      const ev = (k, x, y, o) => cv.dispatchEvent(new PointerEvent(k, Object.assign({ pointerId: 1, button: 0, buttons: 1, bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: "mouse" }, o))), h0 = w.hist.i;
      const pull = (p, dx, dy) => { const s = w.vp.project(p.x, p.y, p.z); ev("pointerdown", s.x + 2, s.y + 1); for (let i = 1; i <= 5; i++) { ev("pointermove", s.x + 2 + dx * i / 5, s.y + 1 + dy * i / 5); w.vp.draw(); } ev("pointerup", s.x + 2 + dx, s.y + 1 + dy); return { x: s.x + dx, y: s.y + dy }; };
      const goal = pull(p0[1].pos, 40, -50), p1 = draw(), s1 = w.vp.project(p1[1].pos.x, p1[1].pos.y, p1[1].pos.z); out.drag = [Math.hypot(s1.x - goal.x, s1.y - goal.y) < 1, near(p1[0].pos, p0[0].pos), near(p1[2].pos, p0[2].pos), near(p1[1].aim, p0[1].aim), w.hist.i - h0, JSON.stringify(cam()) === view];
      pull(p1[1].aim, 30, 0); const p2 = draw(); out.aim = [near(p2[1].pos, p1[1].pos), !near(p2[1].aim, p1[1].aim, 0.05)]; w.undo(); w.undo(); const pu = draw(); out.undo = [near(pu[1].pos, p0[1].pos), near(pu[1].aim, p0[1].aim), JSON.stringify(cam()) === view]; w.redo();
      { const T = w.vp.tc2, k = draw()[1], p = k.pos; c.pick(k.t); w.vp.draw(); out.arrows = [!!T.object, T.getHelper().visible, w.vp.overGizmo()]; T.axis = "Y"; out.arrows.push(w.vp.overGizmo()); T.dragging = true; T.object.position.y += 2; T.dispatchEvent({ type: "objectChange" }); T.dragging = false; T.axis = null; out.arrows.push(near(draw()[1].pos, { x: p.x, y: p.y + 2, z: p.z })); w.undo(); out.arrows.push(near(draw()[1].pos, p)); }
      const mid = w.CP.posOf(w.CP.camAt(w.st.scene, 1)); w.vp.draw(); const m = w.vp.project(mid.x, mid.y, mid.z); cv.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, clientX: m.x, clientY: m.y })); const p3 = draw(); out.added = [p3.length, near(p3[1].pos, mid, 0.5), c.at > 0.5 && c.at < 1.5];
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true })); out.removed = [draw().length, w.st.scene.objs.length > 0]; w.undo(); out.back = draw().length;
      c.close(); const p4 = draw(); out.loop = near(p4[p4.length - 1].pos, p4[0].pos); c.even(); w.select(w.st.scene.objs[0]); out.cleared = c.at; w.space.go("Scene"); w.vp.draw(); out.elsewhere = c.visible; w.space.go("Animate"); w.mot.play(); w.vp.draw(); out.playing = [w.mot.playing, c.visible]; w.mot.stop();
      c.pick(0); c.through(); w.vp.draw(); const e = w.vp.camera.position, a = c.points[0].pos; out.through = [near(e, a, 0.01), c.visible]; w.space.go("Scene"); w.loadScene(before); w.vp.paused = was; return out;
    });
    assert.deepStrictEqual(r.inside, [true, false], "standing on a new point: the route shows, its arrows don't"); assert.deepStrictEqual(r.shown, [true, 3, true]); assert.deepStrictEqual(r.drag, [true, true, true, true, 1, true]); assert.deepStrictEqual(r.aim, [true, true]); assert.deepStrictEqual(r.undo, [true, true, true]);
    assert.deepStrictEqual(r.arrows, [true, true, false, true, true, true], "the arrows show on a picked point and move it"); assert.deepStrictEqual(r.added, [4, true, true]); assert.deepStrictEqual(r.removed, [3, true]); assert.strictEqual(r.back, 4); assert.ok(r.loop); assert.strictEqual(r.cleared, null); assert.strictEqual(r.elsewhere, false); assert.deepStrictEqual(r.playing, [true, false]); assert.deepStrictEqual(r.through, [true, false], "Look through shows what the point sees, without its own path");
  });
  await t("app 0.17: the timeline: drag a key with the pointer, the keyboard, folding, delete", async () => {
    const box = await W(async () => { const w = window.__wb, S = w.S; w.loadScene(S.withDefaults({ sky: "Noon", ground: true, clouds: 0, cam: { yaw: 30, pitch: 16, dist: 12, fov: 45, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("cube", 0, 1, 0, 1, "Gold")], name: "Film" }));
      const o = w.st.scene.objs[0]; w.select(o); w.mot.seek(0); w.mot.key("position"); w.mot.seek(2); o.x = 4; w.commit(); w.changed("val"); w.mot.show(true); w.mot.seek(0); await new Promise((q) => setTimeout(q, 200)); const i = w.mot.rows().findIndex((q) => q.name.startsWith("Cube")), b = document.querySelector(".mbody").getBoundingClientRect(); document.querySelector(".mscroll").scrollTop = 0; return { x: b.left + w.mot.X(2), to: b.left + w.mot.X(4), y: b.top + i * 18 + 9 }; });
    await win.mouse.move(box.x, box.y); await win.mouse.down(); await win.mouse.move((box.x + box.to) / 2, box.y); await win.mouse.move(box.to, box.y); await win.mouse.up();
    const a = await W(() => { const w = window.__wb, x = w.MO.track(w.st.scene.motion, w.st.scene.objs[0].id, "x"); return { t: x.k.map((k) => k.t), picked: w.mot.picked.length, ease: !!document.querySelector("#insp") }; });
    assert.strictEqual(a.t.length, 2); assert.ok(Math.abs(a.t[1] - 4) < 0.06, "the key moved to " + a.t[1]); assert.ok(a.picked >= 1);
    await win.screenshot({ path: path.join(OUT, "20-motion.png") });
    const b = await W(async () => { const w = window.__wb, key = (k) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k })); const x = () => w.MO.track(w.st.scene.motion, w.st.scene.objs[0].id, "x").k.length; const n = x(); key("Delete"); const after = x(), objs = w.st.scene.objs.length; key(" "); const on = w.mot.playing; key(" "); const off = !w.mot.playing; w.mot.seek(1); key("."); return { n, after, objs, on, off, t: w.mot.time }; });
    assert.deepStrictEqual([b.n, b.after, b.objs, b.on, b.off], [2, 1, 1, true, true], "Delete takes the key, not the object"); assert.ok(Math.abs(b.t - (1 + 1 / 30)) < 1e-6);
  });
  await t("app 0.17: films: an MP4 with the right size, length and colours; motion blur keeps still things unchanged; frames; cancel leaves nothing", async () => {
    const r = await W(async (dir) => {
      const w = window.__wb, S = w.S, fs = window.require("fs"), P = window.require("path");
      w.loadScene(S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 50, haze: 0, fog: 0, fogH: 1, clouds: 0, water: false, ground: true, waterLvl: 0, cam: { yaw: 0, pitch: 10, dist: 9, fov: 45, tx: 0, ty: 1, tz: 0 }, name: "Film",
        objs: [S.obj("cube", -1.6, 1, 0, 1, "Custom", { pcol: "#D02020" }), S.obj("cube", 1.6, 1, 0, 1, "Custom", { pcol: "#2040D0" }), S.obj("sphere", -8, 3.4, -1, 0.6, "Custom", { pcol: "#10FF10", pglow: 0.6 })] }));
      const id = w.st.scene.objs[2].id, m = w.MO.ensure(w.st.scene); m.dur = 0.5; m.fps = 12; w.MO.setKey(m, id, "x", 0, -8, "linear"); w.MO.setKey(m, id, "x", 0.5, 8, "linear"); w.commit();
      Object.assign(w.st.out, { w: 161, h: 90, engine: "gpu", quality: "draft" }); w.mot.seek(0); const live = JSON.stringify([w.st.scene.cam, w.st.scene.objs[2].x]);
      const grab = async (blur, name) => { w.st.film = { format: "mp4", blur }; const f = await w.renderFilm(P.join(dir, name)); const v = document.createElement("video"); v.muted = true; v.src = window.require("url").pathToFileURL(f.file).href; await new Promise((y, n) => { v.onloadeddata = y; v.onerror = () => n(new Error("can't play " + name)); });
        v.currentTime = 0.26; await new Promise((y) => { v.onseeked = y; }); const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext("2d", { willReadFrequently: true }); let d; for (let i = 0; i < 100; i++) { g.drawImage(v, 0, 0); d = g.getImageData(0, 0, c.width, c.height).data; if (d.some((x, j) => j % 4 < 3 && x > 40)) break; await new Promise((y) => setTimeout(y, 50)); }   // a busy player shows its picture a little after "seeked"
         return { f, w: v.videoWidth, h: v.videoHeight, dur: v.duration, d }; };
      const a = await grab(false, "plain.mp4"), b = await grab(true, "blur.mp4"); w.mot.seek(0.25); await w.renderNow(); const still = w.refs.lastRender.rgba, at = (d, W, x, y) => { const p = (y * W + x) * 4; return [d[p], d[p + 1], d[p + 2]]; };
      const spots = [[61, 44], [99, 44], [80, 80]].map(([x, y]) => [at(still, 161, x, y), at(a.d, a.w, x, y), at(b.d, b.w, x, y)]); const bright = (q) => { let n = 0; for (let y = 5; y < 40; y++) for (let x = 0; x < q.w; x++) { const c = at(q.d, q.w, x, y); if (c[1] > c[0] + 90 && c[1] > c[2] + 90) n++; } return n; };
      w.st.film = { format: "png", blur: false }; const p = await w.renderFilm(P.join(dir, "seq.png")), files = fs.readdirSync(p.file).sort();
      w.st.film = { format: "mp4", blur: true }; const go = w.renderFilm(P.join(dir, "gone.mp4")); while (!document.querySelector("#shot .cinecancel")) await new Promise((q) => setTimeout(q, 5)); document.querySelector("#shot .cinecancel").click(); const gone = await go;
      return { size: [a.w, a.h], dur: a.dur, frames: a.f.frames, codec: a.f.codec, spots, white: [bright(a), bright(b)], files, gone, left: fs.readdirSync(dir).filter((x) => /gone|part/.test(x)), live: (w.mot.seek(0), live === JSON.stringify([w.st.scene.cam, w.st.scene.objs[2].x])) };
    }, tmp);
    if (process.env.KEEP) fs.cpSync(tmp, process.env.KEEP, { recursive: true });
    assert.deepStrictEqual(r.size, [162, 90], "even sides"); assert.ok(Math.abs(r.dur - 0.5) < 0.02, "length " + r.dur); assert.strictEqual(r.frames, 6); assert.strictEqual(r.codec, "avc");
    r.spots.forEach(([s, a, b], i) => { for (let c = 0; c < 3; c++) { assert.ok(Math.abs(s[c] - a[c]) <= 12, "spot " + i + " film " + a + " / still " + s); assert.ok(Math.abs(a[c] - b[c]) <= 8, "spot " + i + " blurred " + b + " / plain " + a); } });
    assert.deepStrictEqual(r.files, ["seq_0001.png", "seq_0002.png", "seq_0003.png", "seq_0004.png", "seq_0005.png", "seq_0006.png"]); assert.strictEqual(r.gone, null); assert.deepStrictEqual(r.left, []); assert.ok(r.live, "the open scene is as it was");
    assert.ok(r.white[0] > 25 && r.white[1] < r.white[0] * 0.8, "the fast ball is sharp without motion blur and smeared with it: " + r.white);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  await t("app 0.17: the Rotate tool leans and rolls objects, they stay on the ground, mountains only turn", async () => {
    const r = await W(() => {
      const w = window.__wb, S = w.S, sc = S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 40, haze: 0, fog: 0, fogH: 1, clouds: 0, cam: { yaw: 20, pitch: 15, dist: 12, fov: 45, tx: 0, ty: 1, tz: 0 }, ground: true, water: false, waterLvl: 0, objs: [S.obj("cube", 0, 1, 0, 1, "Gold"), S.obj("terrain", 20, 0, 0, 4, "Rock")], name: "Tilt" }); w.loadScene(sc); const [o, m] = sc.objs; w.st.view.gizmo = "rotate"; w.st.view.stick = true;
      const y0 = o.y; w.select(o); w.changed("view"); const tc = w.vp.tc, rings = [tc.showX, tc.showY, tc.showZ]; tc.dispatchEvent({ type: "dragging-changed", value: true });
      tc.object.rotation.set(0, 0, Math.PI / 4); tc.dispatchEvent({ type: "objectChange" }); tc.dispatchEvent({ type: "dragging-changed", value: false }); const a = [o.rx || 0, o.ry || 0, o.rz], rise = o.y - y0;
      const lean = !!document.querySelector("#insp") && /Lean/i.test(document.getElementById("insp").textContent); w.select(m); w.changed("view"); const flat = [tc.showX, tc.showY, tc.showZ]; w.st.view.gizmo = "move"; w.changed("view"); return { rings, a, rise, lean, flat };
    });
    assert.deepStrictEqual(r.rings, [true, true, true]); assert.deepStrictEqual(r.a, [0, 0, 45]); assert.ok(Math.abs(r.rise - (Math.SQRT2 - 1)) < 0.01, "lifted by " + r.rise); assert.ok(r.lean); assert.deepStrictEqual(r.flat, [false, true, false]);
  });
  await t("app 0.17: a film stops with a message when the graphics card gives up, and the next one works", async () => {
    const r = await W(async () => {
      const w = window.__wb, G = await import("./gpurender.js"), g = G.openGPU(64, 36, { quality: "draft" }), sc = w.st.scene; g.frame(sc, sc.cam, 0);
      G.loseForTest(); let msg = ""; try { g.frame(sc, sc.cam, 0); } catch (e) { msg = e.message; } g.close();
      const h = G.openGPU(64, 36, { quality: "draft" }); h.frame(sc, sc.cam, 0); const px = h.pixels(); h.close(); return { msg, varied: new Set(px).size };
    });
    assert.ok(/graphics card stopped/.test(r.msg), r.msg); assert.ok(r.varied > 5, "the next render is a picture");
  });
  await t("app: a graphics card that gives up between two renders is replaced; missing dials read 0; Cinema keeps the colours of fur and coloured models; previews come from the public library", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, G = await import(new URL("./gpurender.js", location.href)), C = await import(new URL("./cinema.js", location.href)), out = {}, was = w.vp.paused; w.vp.paused = true;
      const sc = S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 20, pitch: 6, dist: 5, fov: 45, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("sphere", 0, 1, 0, 1, "Matte")] });
      await G.renderGPU(sc, sc.cam, 64, 36, { quality: "draft" }); G.loseForTest(); await new Promise((ok) => setTimeout(ok, 50)); out.again = new Set((await G.renderGPU(sc, sc.cam, 64, 36, { quality: "draft" })).rgba).size;
      w.loadScene(sc); w.select(w.st.scene.objs[0]); out.dial = ["sel.rx", "sel.rz"].map((k) => { const n = w.uis.flatMap((u) => [...document.querySelectorAll("*")].filter((e) => e.__ctl && e.__ctl.path === k))[0]; return [n && n.__dial.value, w.st.sel[k.slice(4)]]; });
      const M = S.obj("sphere", 0, 1, 0, 1, "Matte"); w.loadScene(S.withDefaults({ ...sc, objs: [M] })); w.select(w.st.scene.objs[0]); w.fur.useLook("Shaggy"); Object.assign(w.st.sel, { furRoot: "#D01010", furTip: "#D01010" }); out.keys = Object.keys(w.st.sel).filter((k) => /^fur/.test(k));
      const furry = await C.renderCinema(w.st.scene, w.st.scene.cam, 96, 54, { samples: 3 }), bald = JSON.parse(JSON.stringify(S.toJSON(w.st.scene))), b2 = S.fromJSON(bald); b2.objs.forEach((o) => Object.keys(o).forEach((k) => { if (/^fur/.test(k)) delete o[k]; }));
      const plain = await C.renderCinema(b2, b2.cam, 96, 54, { samples: 3 }); let n = 0; for (let i = 0; i < furry.rgba.length; i += 4) if (Math.abs(furry.rgba[i] - plain.rgba[i]) + Math.abs(furry.rgba[i + 1] - plain.rgba[i + 1]) + Math.abs(furry.rgba[i + 2] - plain.rgba[i + 2]) > 60) n++; out.fur = n / (96 * 54);
      await w.KIT.load().then(() => { out.thumb = w.KIT.thumbURL({ thumb: "/library/thumbs/models/a.webp" }); }, () => { out.thumb = null; }); w.vp.paused = was; w.loadScene(S.loadPreset("Chrome Garden")); return out;
    });
    console.log("   ", JSON.stringify(r)); assert.ok(r.again > 5, "the next render is a picture"); assert.deepStrictEqual(r.dial, [[0, r.dial[0][1]], [0, r.dial[1][1]]]); assert.ok(r.fur > 0.1, "fur covers part of the picture: " + r.fur);
    if (r.thumb) assert.strictEqual(r.thumb, "https://raw.githubusercontent.com/franklinsheffield/web-pipeline-assets/main/library/thumbs/models/a.webp");
  });
  await t("app: studio formats: a scene saves as .usdz, .usda and .fbx and comes back object by object with colours and pictures; EXR holds linear light, depth and masks", async () => {
    const r = await W(async () => {
      const S = window.__wb.S, SF = window.require("../engine/surface.js"), A = await import("./studio-app.js"), sc = S.loadPreset("Chrome Garden"); sc.name = "Studio"; sc.water = false;
      sc.objs = [S.obj("cube", -1.5, 1, 0, 1, "Matte", { ry: 30, sx: 1.5 }), S.obj("sphere", 2, 1, 0, 1, "Custom", { pcol: "#FF0000", prough: 0.4 }), S.light(0, 4, 3, "#FFFFFF", 200, 6)]; sc.objs[0].layers = SF.preset("Red bricks"); sc.cam = { yaw: 0, pitch: 10, dist: 9, fov: 40, tx: 0, ty: 1, tz: 0 };
      const out = {}, bytes = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      for (const ext of ["usdz", "usda", "fbx"]) {
        const files = await A.exportScene(sc, "studio." + ext, { pictures: 256 }); out[ext] = { files: files.map((f) => f.name) }; if (ext === "usda") continue;
        const back = await A.importStudio("studio." + ext, bytes(files[0].bytes)), w = window.__wb, keep = w.st.scene.objs.length; out[ext].notes = back.notes; out[ext].models = [];
        for (const m of back.models) { const n = w.st.scene.objs.length; await w.importModelData(m.name, m.buf); const o = w.st.scene.objs[n]; Object.assign(o, m.at); out[ext].models.push({ name: m.name, tris: o.mesh.tris, pic: !!(o.layers && o.layers.length), uv: [0, 1].map((c) => { let a = Infinity, b = -Infinity, bad = 0; for (let i = c; i < o.mesh.uv.length; i += 2) { const v = o.mesh.uv[i]; if (!Number.isFinite(v)) bad++; a = Math.min(a, v); b = Math.max(b, v); } return bad ? -1 : b - a; }), at: [o.x, o.y, o.z] }); }
        w.st.scene.objs.length = keep;
      }
      const x = await A.renderEXR(sc, sc.cam, 96, 54, { engine: "gpu", quality: "draft" }), text = String.fromCharCode(...x.bytes.slice(0, 1500)); let near = 1e9; for (const z of x.res.z) near = Math.min(near, z);
      let ray = ""; try { await A.renderEXR(sc, sc.cam, 8, 8, { engine: "ray" }); } catch (e) { ray = e.message; }
      out.exr = { magic: [...x.bytes.slice(0, 4)], channels: ["CryptoObject00.R", "matte.objects", "matte.sky", "Z"].filter((c) => text.includes(c + "\0")), near, far: x.res.z[0], linear: x.res.linear.length, ray }; return out;
    });
    assert.deepStrictEqual(r.usdz.files, ["studio.usdz"]); assert.deepStrictEqual(r.fbx.files, ["studio.fbx"]); assert.ok(r.usda.files[0] === "studio.usda" && r.usda.files.length > 1 && r.usda.files.slice(1).every((f) => f.startsWith("studio_textures/")), r.usda.files.join());
    for (const e of ["usdz", "fbx"]) { const m = r[e].models, box = m.find((q) => q.name.startsWith("Cube")), ball = m.find((q) => q.name.startsWith("Sphere")); assert.deepStrictEqual(r[e].notes, []); assert.ok(box && box.pic, e + ": the bricks came back " + JSON.stringify(m)); assert.ok(box.uv.every((v) => v > 0.5), e + ": the picture is spread over the box, not one flat colour " + box.uv); assert.ok(ball && Math.abs(ball.at[0] - 2) < 0.01 && Math.abs(ball.at[1] - 1) < 0.01, e + ": the ball is where it was " + JSON.stringify(ball)); }
    assert.deepStrictEqual(r.exr.magic, [0x76, 0x2f, 0x31, 0x01]); assert.strictEqual(r.exr.channels.length, 4, r.exr.channels.join()); assert.ok(r.exr.near > 4 && r.exr.near < 9, "depth in metres: " + r.exr.near); assert.ok(r.exr.far > 1e9, "sky is far away"); assert.strictEqual(r.exr.linear, 96 * 54 * 4); assert.ok(/ray tracer/i.test(r.exr.ray));
  });
  await t("app: games: a scene saves as .glb with lamps, movement and every object's role, and undo takes a role back", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pxglb-"));
    const r = await W(async (dir) => {
      const w = window.__wb, S = w.S, P = w.play, fs = window.require("fs"), out = {};
      w.loadScene(S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 50, haze: 0, ground: true, water: false, cam: { yaw: 0, pitch: 10, dist: 9, fov: 45, tx: 0, ty: 1, tz: 0 }, name: "Game", objs: [S.obj("cube", -1.5, 1, 0, 1, "Matte"), S.light(0, 4, 3, "#FFFFFF", 200, 6)] }));
      const o = w.st.scene.objs[0]; w.MO.ensure(w.st.scene); w.MO.setKey(w.st.scene.motion, o.id, "y", 0, 1); w.MO.setKey(w.st.scene.motion, o.id, "y", 2, 3); w.select(o); w.commit(); P.useRole("Collect"); out.role = [P.game.role, w.st.scene.objs[0].game.role]; w.undo(); out.undone = !w.st.scene.objs[0].game; w.redo(); out.redone = w.st.scene.objs[0].game.role;
      w.select(w.st.scene.objs[1]); P.useRole("Goal"); out.lamp = !w.st.scene.objs[1].game; await w.exportScene(dir + "/a.glb"); out.status = w.refs.status.textContent; return out;
    }, dir);
    assert.deepStrictEqual(r.role, ["Collect", "Collect"]); assert.ok(r.undone); assert.strictEqual(r.redone, "Collect"); assert.ok(r.lamp, "a lamp has no role"); assert.match(r.status, /^Exported a\.glb/);
    const b = fs.readFileSync(path.join(dir, "a.glb")), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()); assert.strictEqual(b.toString("latin1", 0, 4), "glTF"); assert.strictEqual(b.readUInt32LE(8), b.length); assert.strictEqual(j.asset.version, "2.0");
    assert.ok(j.nodes.some((q) => q.extras && q.extras.pixelScape && q.extras.pixelScape.role === "Collect"), "the role travels with the object: " + JSON.stringify(j.nodes.map((q) => q.extras))); assert.ok(j.animations && j.animations.length, "movement"); assert.ok(j.extensionsUsed.includes("KHR_lights_punctual") && j.cameras.length, "lamps and camera"); fs.rmSync(dir, { recursive: true });
  });
  await t("app: games: Play opens the scene, and the saved .html plays by the rules: walk, jump, gate, sign, danger, ride, collect, win", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pxgame-"));
    const r = await W(async (dir) => {
      const w = window.__wb, S = w.S, P = w.play, out = {}, wait = (ms) => new Promise((q) => setTimeout(q, ms));
      w.loadScene(S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 50, haze: 0, ground: true, water: false, cam: { yaw: 0, pitch: 10, dist: 9, fov: 45, tx: 0, ty: 1, tz: 0 }, name: "Course", objs: [] })); const sc = w.st.scene;
      const put = (n, x, z) => { const o = P.piece(n); o.x = x; o.z = z; return o; }; put("Coin", 0, -4); put("Gate", 6, -4); put("Spikes", -6, -4); put("Sign", 12, -4); put("Trampoline", -12, -4); put("Checkpoint", 0, 12); put("Finish", 20, -4);
      const lift = put("Crate", -18, 0); lift.name = "Lift"; lift.game = { role: "Solid" }; w.MO.ensure(sc).dur = 4; w.MO.setKey(sc.motion, lift.id, "y", 0, 0.45, "linear"); w.MO.setKey(sc.motion, lift.id, "y", 4, 2.45, "linear"); w.MO.setKey(sc.motion, lift.id, "x", 0, -18, "linear"); w.MO.setKey(sc.motion, lift.id, "x", 4, -14, "linear");
      P.game.goal = "Reach the goal"; P.game.start = { x: 0, y: 1, z: 2, yaw: 0 }; w.commit(); w.changed("scene"); out.saved = w.S.fromJSON(JSON.parse(JSON.stringify(w.S.toJSON(sc)))).game.goal;
      await P.saveGame(dir + "/course"); out.status = w.refs.status.textContent; out.playing = await P.play({ quiet: true, mute: true, still: true }); out.paused = w.vp.paused; return out;
    }, dir);
    assert.strictEqual(r.saved, "Reach the goal", "the rules are saved with the scene"); assert.match(r.status, /^Saved course\.html/); assert.ok(r.playing && r.paused);
    const html = fs.readFileSync(path.join(dir, "course.html"), "latin1"); assert.ok(html.startsWith("<!DOCTYPE html>") && /<title>Course<\/title>/.test(html)); assert.ok(!/<(script|link|img)[^>]+(src|href)=/i.test(html.replace(/<script>[\s\S]*?<\/script>/g, "")), "one file, nothing fetched"); fs.rmSync(dir, { recursive: true });
    const frame = win.frames().find((f) => /play\/index\.html/.test(f.url()));
    const g = await frame.evaluate(() => {
      const g = window.__game, s = g.state, o = { node: typeof window.require }, T = (r) => g.things.find((t) => t.role === r), mid = (t) => ({ x: (t.box.min.x + t.box.max.x) / 2, z: (t.box.min.z + t.box.max.z) / 2 }), go = (r, sec, far) => { const m = mid(T(r)); g.place(m.x, 0.05, m.z + (far || 3)); g.step(0.3); s.yaw = 0; g.keys.f = true; g.step(sec); g.keys.f = false; };
      g.begin(); g.step(0.5); o.stands = [s.pos.x, s.pos.y, s.pos.z].map((v) => Math.round(v * 100) / 100 + 0); o.grounded = s.grounded; g.keys.f = true; g.step(0.5); g.keys.f = false; o.walked = 2 - s.pos.z;
      g.keys.jump = true; g.keys.jump = false; o.top = 0; for (let i = 0; i < 60; i++) { g.step(1 / 60); o.top = Math.max(o.top, s.pos.y); }   // a tap shorter than one picture
      go("Gate", 2, 1.5); o.gate = s.pos.z - mid(T("Gate")).z; go("Message", 0.1, 1.5); o.text = s.text; const f = s.falls; go("Danger", 1, 1.5); o.danger = s.falls - f;
      const m = mid(T("Bounce")); g.place(m.x, 1.5, m.z); o.bounce = 0; for (let i = 0; i < 90; i++) { g.step(1 / 60); if (i > 30) o.bounce = Math.max(o.bounce, s.pos.y); }
      const L = g.things.find((t) => /Lift/.test(t.node.name)); g.place(L.node.position.x, L.node.position.y + 0.6, L.node.position.z); g.step(0.5); const dx = s.pos.x - L.node.position.x, x0 = s.pos.x; let off = 0, far = 0; for (let i = 0; i < 40; i++) { g.step(0.1); off = Math.max(off, Math.abs(s.pos.x - L.node.position.x - dx)); far = Math.max(far, Math.abs(s.pos.x - x0)); } o.ride = [off, far];
      go("Collect", 1.2); o.got = [s.got, s.all, T("Gate").on, !!s.won]; go("Goal", 1.5); o.won = !!s.won; return o;
    });
    const after = await W(async () => { const w = window.__wb; w.play.stop(); return [w.play.playing, w.vp.paused, !!document.querySelector(".gameplay")]; }); console.log("   ", JSON.stringify(g));
    assert.strictEqual(g.node, "undefined", "a game cannot reach the computer"); assert.deepStrictEqual(g.stands, [0, 0, 2]); assert.ok(g.grounded && g.walked > 1 && g.walked < 3, "walks"); assert.ok(g.top > 1 && g.top < 1.4, "jumps 1.2 m: " + g.top); assert.ok(g.gate > 0.2, "a closed gate stops you: " + g.gate); assert.strictEqual(g.text, "Write something here"); assert.strictEqual(g.danger, 1); assert.ok(g.bounce > 3, "thrown up: " + g.bounce);
    assert.ok(g.ride[0] < 0.05 && g.ride[1] > 2, "a moving platform carries you, exactly once: " + g.ride); assert.deepStrictEqual(g.got, [1, 1, false, false], "the last coin opens the gate"); assert.ok(g.won); assert.deepStrictEqual(after, [false, false, false]);
  });
  await t("app 0.25: games: a ball touches its own shadow in the game too, and the title keeps its spaces", async () => {
    const ok = await W(async () => { const w = window.__wb, S = w.S; w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, haze: 0, clouds: 0, cloud3d: 0, name: "Red Ball", sunAlt: 38, sunAz: 180, cam: { yaw: 0, pitch: 4, dist: 7, fov: 30, tx: 0, ty: 0.7, tz: 0 }, objs: [S.obj("sphere", 0, 1, 0, 1, "Matte")] })); return w.play.play({ quiet: true, mute: true, still: true }); });
    assert.ok(ok); const frame = win.frames().find((f) => /play\/index\.html/.test(f.url()));
    const r = await frame.evaluate(() => {
      const g = window.__game, gl = g.renderer.getContext(), c = g.camera.clone(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight; g.draw(); c.fov = 30; c.aspect = W / H; c.position.set(0, 1.2, 7); c.lookAt(0, 0.7, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
      g.renderer.setRenderTarget(null); g.renderer.render(g.scene, c); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const at = (x, y) => { const i = ((H - 1 - Math.round(y * H)) * W + Math.round(x * W)) * 4; return px[i] + px[i + 1] + px[i + 2]; }, foot = []; for (let i = 0; i < 200; i++) foot.push(at(0.5, 0.45 + 0.54 * i / 200)); return { foot, lit: at(0.03, 0.95), title: document.querySelector("h1").textContent };
    });
    await W(() => window.__wb.play.stop()); assert.strictEqual(r.title, "Red Ball");
    const dark = r.foot.findIndex((v) => v < r.lit * 0.75), end = r.foot.findIndex((v, i) => i > dark && v > r.lit * 0.9);
    const ring = r.foot.slice(60, end).filter((v) => v > r.lit * 0.95).length; if (dark < 60 || end - dark < 20 || ring) throw new Error(JSON.stringify({ dark, end, ring, ...r }));
  });
  await t("app: games: creatures move, are solid along their bones and can be played, and particles run", async () => {
    const m = require("../../../tests/creature.js").beast(), r = await W(async (d) => {
      const w = window.__wb, S = w.S, P = w.play, M = window.require("../engine/models.js"), PT = window.require("../engine/particles.js"), CR = window.require("../engine/creature.js"), out = {};
      w.loadScene(S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 50, haze: 0, ground: true, water: false, cam: { yaw: 0, pitch: 10, dist: 9, fov: 45, tx: 0, ty: 1, tz: 0 }, name: "Zoo", objs: [] })); const sc = w.st.scene;
      const beast = (n, x, z) => { const o = S.obj("mesh", x, 0.9, z, 1, "Clay", { mesh: M.finishMesh("Beast", d.v, d.f, null, null) }); o.name = n; o.rig = { creature: CR.guess(o.mesh, {}) }; sc.objs.push(o); return o; }, a = beast("Walker", 0, -5), b = beast("Roarer", 5, -5), c = beast("Me", 0, 3); c.game = { role: "Player" };
      w.MO.ensure(sc).dur = 4; for (const [o, id] of [[a, "walk"], [b, "roar"]]) w.MO.setStrips(sc.motion, o.id, [{ clip: "creature:" + id, start: 0, length: 4, from: 0, speed: 1, blend: 0 }]); b.emit = PT.make("Fire breath", { limb: b.rig.creature.limbs.findIndex((q) => q.role === "neck") });
      const cube = S.obj("cube", -4, 0.45, -4, 0.45, "Matte"); cube.name = "Fire"; cube.emit = PT.make("Campfire"); const lamp = S.light(-4, 2.5, -3, "#FFAA66", 120, 6); lamp.emit = PT.make("Sparks"); sc.objs.push(cube, lamp); w.commit(); w.changed("scene"); w.mot.stop(); w.mot.seek(1.7);
      const K = CR.creatureOf(a.mesh, a.rig.creature), p = K.poseAt(w.MO.strips(sc.motion, a.id), 2), box = [9, 9, 9, -9, -9, -9]; for (let i = 0; i < p.positions.length; i++) { const k = i % 3, v = p.positions[i] + [p.travel.x + a.x, a.y, p.travel.z + a.z][k]; box[k] = Math.min(box[k], v); box[k + 3] = Math.max(box[k + 3], v); } out.box = box; out.play = await P.play({ quiet: true, mute: true, still: true }); return out;
    }, { v: Array.from(m.v), f: Array.from(m.f) }); assert.ok(r.play);
    const frame = win.frames().find((f) => /play\/index\.html/.test(f.url())), g = await frame.evaluate(() => {
      const g = window.__game, s = g.state, o = {}, T = (n) => g.things.find((t) => t.node.name === n), a = T("Walker"), b = T("Roarer"); g.begin(); g.place(-9, 0.05, 6); g.step(2); const box = a.box.clone().setFromObject(a.node, true); o.box = [...box.min.toArray(), ...box.max.toArray()]; g.draw(); o.bits = g.emitters.map((e) => [e.e.kind, e.draw.userData.sys.n > 20]);
      const f = g.emitters.find((e) => e.e.kind === "Fire breath"), h = f.on.getWorldPosition(g.scene.position.clone()); o.mouth = [h.x, h.y, h.z]; o.limbs = b.limbs.length > 8; g.place(5, 3, -5); g.step(1.5); o.on = s.pos.y; g.place(5, 0.05, 0); g.step(0.2); s.yaw = 0; g.keys.f = true; o.aside = 0; o.inside = false; for (let i = 0; i < 90; i++) { g.step(1 / 30); o.aside = Math.max(o.aside, Math.abs(s.pos.x - 5)); if (Math.abs(s.pos.x - 5) < 0.25 && s.pos.z < -4.5 && s.pos.z > -5.5) o.inside = true; } g.keys.f = false; o.moves = Object.keys(g.acts).sort(); g.place(-9, 0.05, 6); s.yaw = 0; g.keys.f = true; g.step(0.6); o.gait = Math.max(g.acts.walk.w, g.acts.run.w); g.keys.f = false; return o;
    });
    await W(() => window.__wb.play.stop()); console.log("   ", JSON.stringify(g)); g.box.forEach((v, k) => assert.ok(Math.abs(v - r.box[k]) < 0.03, "stands as in the editor, side " + k + ": " + v + " / " + r.box[k]));
    assert.deepStrictEqual(g.bits.map((q) => q[0]).sort(), ["Campfire", "Fire breath", "Sparks"]); assert.ok(g.bits.every((q) => q[1]), "they all burn"); assert.ok(Math.abs(g.mouth[0] - 5) < 0.6 && g.mouth[1] > 1 && g.mouth[2] > -4.8, "fire comes from the head"); assert.ok(g.limbs); assert.ok(g.on > 0.6 && g.on < 1.7, "you can stand on its back: " + g.on); assert.ok(!g.inside && g.aside > 0.4, "you go round it, not through it: " + g.aside); assert.deepStrictEqual(g.moves, ["idle", "run", "walk"]); assert.ok(g.gait > 0.8);
  });
  await t("app: games: the arena: a Fighter hits, blocks, rolls and is hurt, the guard and the beast notice, chase and go down, and the last one wins", async () => {
    const r = await W(async () => { const w = window.__wb, S = w.S, P = w.play; w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 0, pitch: 10, dist: 16, fov: 45, tx: 0, ty: 1, tz: 0 }, name: "Ring", objs: [] })); await P.arena(); const s = S.fromJSON(JSON.parse(JSON.stringify(S.toJSON(w.st.scene)))); return { notes: P.notes(), set: P.GM.settings(s.game).set, foes: s.objs.filter((o) => P.GM.role(o) === "Enemy").map((o) => P.GM.foe(o)), play: await P.play({ quiet: true, mute: true, still: true }) }; });
    assert.ok(r.play); assert.deepStrictEqual(r.notes, []); assert.strictEqual(r.set, "Fighter"); assert.strictEqual(r.foes.length, 2, "saved with the scene"); assert.deepStrictEqual(r.foes.map((f) => [f.health, f.arms]), [[10, "Fists"], [5, "Sword"]]);
    const g = await win.frames().find((f) => /play\/index\.html/.test(f.url())).evaluate(() => {
      const g = window.__game, s = g.state, F = g.fight, h = F.hero, o = {}, tap = (k, sec) => { g.keys[k] = true; g.step(0.05); g.keys[k] = false; g.step(sec || 0); }, B = F.foes.find((f) => f.beast), M = F.foes.find((f) => !f.beast), away = (f) => { f.home.set(0, 0.06, -80); F.reset(true); }, put = (f, x, z, yaw) => { f.pos.set(x, 0.07, z); f.home.copy(f.pos); f.yaw = f.face = yaw || 0; f.mode = "rest"; f.goal = null; f.way = "Stands guard"; }, hb = B.home.clone(), hm = M.home.clone();
      g.begin(); g.step(0.3); o.moves = ["jab", "cross", "kick", "sword", "block", "roll", "sprint", "swim", "out"].every((m) => g.acts[m]); o.beast = Object.keys(B.doll.acts).sort(); o.sword = !!M.sword && !!F.blade;
      // left alone, they see you, come and hit; you lose, and start again with all your health
      const seen = new Set(); let least = 9; g.keys.f = true; for (let i = 0; i < 600 && !s.falls; i++) { g.step(0.05); if (i === 30) g.keys.f = false; F.foes.forEach((f) => seen.add(f.mode)); least = Math.min(least, h.hp); } o.seen = ["notice", "chase", "wait", "blow"].every((m) => seen.has(m)); o.lost = [s.falls, least, h.hp]; g.step(0.2); o.back = s.pos.z > 4.5;
      // alone with the guard: a blow from the front, a block that holds, a roll that gets away
      B.home.set(0, 0.06, -80); F.reset(true); put(M, 0, 0, 0); g.place(0, 0.07, 2); s.yaw = 0; g.step(0.1); h.hp = 6; h.safe = 0; g.keys.block = true; let n = 0; for (let i = 0; i < 400 && !(s.blocked > 0); i++) { g.step(0.05); n++; } o.block = [s.blocked, h.hp]; g.keys.block = false; g.step(0.3); s.yaw = Math.PI; const z = s.pos.z; g.keys.f = true; tap("roll", 0.8); g.keys.f = false; o.roll = s.pos.z - z;
      F.reset(true); put(M, 0, 0, Math.PI); g.place(0, 0.07, 1.5); s.yaw = 0; g.step(0.02); const full = M.hp; tap("hit", 0.3); o.hit = full - M.hp; h.max = h.hp = 20; for (let i = 0; i < 60 && M.on; i++) { h.hp = 20; tap("hit", 0.3); } o.guard = [M.on, F.left(), !!s.won]; g.step(1);
      put(B, 0, 0, 0); g.place(0, 0.07, 4); tap("swap", 0.1); o.drawn = h.drawn && F.blade.visible; for (let i = 0; i < 200 && B.on; i++) { h.hp = 20; s.yaw = Math.atan2(-(B.pos.x - s.pos.x), -(B.pos.z - s.pos.z)); g.keys.f = true; tap("hit", 0.4); } g.keys.f = false; o.end = [B.on, F.left(), !!s.won]; g.restart(); o.again = [F.left(), !!s.won, B.hp, h.drawn]; return o;
    });
    await W(() => window.__wb.play.stop()); console.log("   ", JSON.stringify(g)); assert.ok(g.moves && g.sword); assert.deepStrictEqual(g.beast, ["idle", "rise", "roar", "run", "stomp", "strike", "walk"]); assert.ok(g.seen, "they notice, chase, wait and strike"); assert.strictEqual(g.lost[0], 1); assert.ok(g.lost[1] <= 0 && g.lost[2] === 6 && g.back);
    assert.deepStrictEqual(g.block, [1, 6], "a block takes the blow"); assert.ok(g.roll > 2 && g.roll < 7, "a roll carries you: " + g.roll); assert.ok(g.hit >= 1, "a punch counts"); assert.deepStrictEqual(g.guard, [false, 1, false]); assert.ok(g.drawn); assert.deepStrictEqual(g.end, [false, 0, true], "the last one down wins"); assert.deepStrictEqual(g.again, [2, false, 10, false]);
  });
  await t("app: games: a Sneaker gets close unseen and needs one hit, walls hide you, an enemy stays off edges, opens the Gate when beaten, and Explorers swim, sneak and roll", async () => {
    const play = (set, water) => W(async ([set, water]) => {
      const w = window.__wb, S = w.S, P = w.play; w.loadScene(S.withDefaults({ sky: "Noon", ground: !water, water: !!water, waterLvl: 0, cam: { yaw: 0, pitch: 10, dist: 9, fov: 45, tx: 0, ty: 1, tz: 0 }, name: "Quiet", objs: [] })); const sc = w.st.scene;
      if (!water) { await P.enemy(); const e = w.st.sel; e.x = 0; e.z = -6; e.ry = 180; const wall = S.obj("cube", 0, 1.5, 6, 1.5, "Matte"); Object.assign(wall, { sx: 3, sz: 0.1, name: "Wall" }); sc.objs.push(wall); P.piece("Gate").x = -30; const box = S.obj("cube", 30, 2, 0, 2, "Matte"); Object.assign(box, { name: "Tower" }); sc.objs.push(box); const c = S.obj("cube", 29, 4.4, 0, 0.4, "Matte"); c.name = "Dumb"; c.game = { role: "Enemy", way: "Hunts you" }; sc.objs.push(c); }
      P.useSet(set); P.game.start = { x: 0, y: 1, z: 3, yaw: 0 }; w.commit(); w.changed("scene"); return P.play({ quiet: true, mute: true, still: true });
    }, [set, water]), frame = () => win.frames().find((f) => /play\/index\.html/.test(f.url()));
    assert.ok(await play("Sneaker")); const g = await frame().evaluate(() => {
      const g = window.__game, s = g.state, F = g.fight, o = {}, E = F.foes.find((f) => !/Dumb/.test(f.node.name)), D = F.foes.find((f) => f !== E); g.begin(); g.step(0.3); o.can = [!!g.acts.sneak, !!g.acts.sword, !!F.blade];
      E.pos.set(0, 0.03, -2); E.home.copy(E.pos); E.yaw = E.face = 0; g.place(0, 0.05, 8); g.step(1.5); o.wall = E.mode; g.place(0, 0.05, 3); g.step(0.3); o.open = E.mode; F.reset(true); E.home.set(0, 0.03, -6); E.yaw = E.face = Math.PI; E.pos.copy(E.home); g.place(0, 0.05, 1); s.yaw = 0;
      g.keys.sneak = g.keys.f = true; for (let i = 0; i < 200 && s.pos.z > E.pos.z + 1.3; i++) g.step(0.05); g.keys.f = false; o.near = [s.pos.z - E.pos.z, E.mode, g.acts.sneak.w > 0.3]; g.keys.hit = true; g.step(0.4); g.keys.hit = g.keys.sneak = false; o.one = E.on; const G = g.things.find((t) => t.role === "Gate"); o.gate = [G.on];
      g.place(10, 0.05, 0); g.step(4); o.tower = [D.pos.x > 27.5, D.pos.y > 3.5, D.on]; g.place(28.4, 4.1, 0); s.yaw = -Math.PI / 2; for (let i = 0; i < 60 && D.on; i++) { F.hero.hp = 5; g.keys.hit = true; g.step(0.05); g.keys.hit = false; g.step(0.35); } o.gate.push(D.on, G.on); return o;
    }); await W(() => window.__wb.play.stop()); console.log("   ", JSON.stringify(g));
    assert.deepStrictEqual(g.can, [true, false, false]); assert.strictEqual(g.wall, "rest", "not through a wall"); assert.notStrictEqual(g.open, "rest", "seen in the open"); assert.ok(g.near[0] < 1.35 && g.near[1] === "rest" && g.near[2], "sneaks up: " + g.near); assert.strictEqual(g.one, false, "one hit"); assert.deepStrictEqual(g.tower, [true, true, true], "it stays on its tower"); assert.deepStrictEqual(g.gate, [true, false, false], "the gate opens with the last one");
    assert.ok(await play("Explorer", true)); const e = await frame().evaluate(() => { const g = window.__game, s = g.state, o = {}; g.begin(); g.step(1.5); o.tread = [s.swimming, g.acts.tread.w > 0.8]; g.keys.f = true; g.step(1.5); o.swim = g.acts.swim.w > 0.8; g.keys.f = false; o.can = [!!g.acts.roll, !!g.acts.sneak, !!g.acts.jab]; const n = g.state.hits; g.keys.hit = true; g.step(0.3); o.none = g.fight.hero.busy === null; return o; }); await W(() => window.__wb.play.stop());
    assert.deepStrictEqual(e, { tread: [true, true], swim: true, can: [true, true, false], none: true });
  });
  await t("app 0.18: Export scene writes the files, FBX and USD come back in place as one undo step, Save EXR writes the shot, sculpting ends first", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pxstudio-"));
    const r = await W(async (dir) => {
      const w = window.__wb, S = w.S, fs = window.require("fs"), P = window.require("path"), out = {};
      w.loadScene(S.withDefaults({ sky: "Noon", sunAz: 200, sunAlt: 50, haze: 0, fog: 0, fogH: 1, clouds: 0, water: false, ground: true, waterLvl: 0, cam: { yaw: 0, pitch: 10, dist: 9, fov: 45, tx: 0, ty: 1, tz: 0 }, name: "Studio", objs: [S.obj("cube", -1.5, 1, 0, 1, "Gold"), S.obj("sphere", 2, 1, -1, 1, "Matte")] }));
      await w.exportScene(P.join(dir, "a.fbx")); await w.exportScene(P.join(dir, "b.usda")); out.files = fs.readdirSync(dir).sort(); out.status = w.refs.status.textContent;
      const b = fs.readFileSync(P.join(dir, "a.fbx")), h = w.hist.i, n = w.st.scene.objs.length, got = await w.importStudioFile("a.fbx", b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), dir, null);
      out.names = got.filter((o) => Math.abs(o.x + 1.5) < 0.02 || Math.abs(o.x - 2) < 0.02).length; out.steps = w.hist.i - h; out.more = w.st.scene.objs.length > n; w.undo(); out.undone = w.st.scene.objs.length === n;
      const bad = await w.importStudioFile("x.fbx", new ArrayBuffer(8), dir, null); out.bad = [bad, w.st.scene.objs.length === n];
      Object.assign(w.st.out, { w: 64, h: 36, engine: "gpu", quality: "draft" }); w.select(w.st.scene.objs[0]); w.st.view.gizmo = "sculpt"; w.changed("val"); const was = w.sculpt.active; await w.saveEXR(P.join(dir, "shot.exr")); out.sculpt = [was, w.sculpt.active];
      out.exr = [...fs.readFileSync(P.join(dir, "shot.exr")).subarray(0, 4)]; w.st.out.engine = "ray"; out.ray = await w.saveEXR(P.join(dir, "no.exr")); w.st.out.engine = "gpu"; return out;
    }, dir);
    assert.ok(r.files.includes("a.fbx") && r.files.includes("b.usda"), r.files.join()); assert.ok(/^Exported b\.usda/.test(r.status), r.status); assert.ok(r.names >= 2, "both objects are back in place");
    assert.deepStrictEqual([r.steps, r.more, r.undone], [1, true, true]); assert.deepStrictEqual(r.bad, [null, true]); assert.deepStrictEqual(r.sculpt, [true, false]); assert.deepStrictEqual(r.exr, [0x76, 0x2f, 0x31, 1]); assert.strictEqual(r.ray, null); fs.rmSync(dir, { recursive: true, force: true });
  });
  await t("app 0.18: model editing: click a face, Extrude and its dial, undo, live cuts that follow the second shape, saving, keyframes, hidden shapes stay out of renders", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, m = w.medit, out = {}, was = w.vp.paused; w.vp.paused = true;
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 35, pitch: 22, dist: 9, fov: 40, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("cube", 0, 1, 0, 1, "Gold", { ry: 20 }), S.obj("cylinder", 0.3, 1.2, 0, 0.5, "Chrome", { sy: 4 })] }));
      let A = w.st.scene.objs[0], B = w.st.scene.objs[1]; w.select(A); w.st.view.gizmo = "edit"; w.changed("val"); w.vp.draw(); out.active = m.active;
      const ev = (k, x, y) => w.vp.canvas.dispatchEvent(new PointerEvent(k, { pointerId: 1, button: 0, buttons: 1, bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: "mouse" })), p = m.screen([-0.7, 1, 0.7]);
      ev("pointerdown", p[0], p[1]); ev("pointerup", p[0], p[1]); await new Promise((f) => setTimeout(f, 60)); out.pick = [w.st.sel === A, m.sel.kind, m.sel.list.length, m.mesh.f[m.sel.list[0]].v.every((i) => m.mesh.v[i][1] === 1)];
      const h = w.hist.i; m.op("extrude"); out.tall = [w.SC.dims(A).h, w.hist.i - h]; w.st.medit.dist = 1; w.changed("drag"); out.dial = w.SC.dims(A).h; w.commit(); w.undo(); w.undo(); out.back = [A.type, w.SC.dims(A).h]; w.redo();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); out.left = [m.active, w.st.view.gizmo];
      m.addMod("boolean"); await m.engine(); out.cut = [m.errors.length, A.edit.mods[0].with === B.id, B.hide, A.mesh.tris > 60]; let id = A.mesh.id; B.x += 0.1; w.commit(); out.follows = A.mesh.id !== id;
      w.loadScene(S.fromJSON(S.toJSON(w.st.scene))); [A, B] = w.st.scene.objs; id = A.mesh.id; w.commit(); out.opened = [m.OE.valid(A), A.edit.mods[0].with === B.id, A.mesh.id === id]; B.x -= 0.1; w.commit(); out.alive = A.mesh.id !== id;
      w.select(A); m.stackOps.apply(); out.applied = [A.edit.mods.length, A.edit.base.f.length > 6]; m.addMod("array"); w.st.mod.count = 4; w.changed("drag"); w.commit(); out.wide = w.SC.dims(A).w / A.sx; m.stackOps.remove();
      w.st.scene.motion = null; delete w.st.scene.motion; w.mot.key("position"); const y = w.MO.track(w.st.scene.motion, A.id, "y").k[0].v, y0 = A.y; w.st.view.gizmo = "edit"; w.changed("val"); m.setSel("faces", [0]); w.st.medit.dist = 0.4; m.setSel("points", [0]); m.tc.getHelper(); m.setSel("faces", [0]); m.op("extrude"); out.keys = Math.abs((w.MO.track(w.st.scene.motion, A.id, "y").k[0].v - y) - (A.y - y0)) < 1e-6;
      w.st.view.gizmo = "move"; w.changed("val"); w.mot.show(false); w.vp.paused = was; w.vp.draw(); out.live = w.vp.world.nodes.has(B) && w.vp.world.nodes.get(B).node.material.wireframe === true; return out;
    });
    assert.ok(r.active, "the cage opened"); assert.deepStrictEqual(r.pick, [true, "faces", 1, true]); assert.deepStrictEqual(r.tall, [2.4, 1]); assert.strictEqual(r.dial, 3); assert.deepStrictEqual(r.back, ["cube", 2]); assert.deepStrictEqual(r.left, [false, "move"]);
    assert.deepStrictEqual(r.cut, [0, true, true, true]); assert.ok(r.follows && r.alive, "the cut follows its second shape, also after opening the file"); assert.deepStrictEqual(r.opened, [true, true, true]); assert.deepStrictEqual(r.applied, [0, true]); assert.ok(r.wide > 7, "four copies: " + r.wide); assert.ok(r.keys, "keyframes move with the model's centre"); assert.ok(r.live, "the second shape shows as wires");
  });
  await t("app: the ground has relief by day, and none on the night grid", async () => {
    const r = await W(() => {
      const w = window.__wb, S = w.S, g = w.vp.world.ground.material, see = (sky) => { w.loadScene(S.withDefaults({ sky, ground: true, objs: [], cam: { yaw: 10, pitch: 18, dist: 14, fov: 45, tx: 0, ty: 1, tz: 0 } })); w.vp.draw(); return g.normalMap ? [g.normalMap.repeat.x, g.normalMap.image.width === g.map.image.width / 2] : null; };
      return [see("Noon"), see("Night"), see("Noon")];
    });
    assert.deepStrictEqual(r, [[218, true], null, [218, true]]);
  });
  await t("app: deep clouds change the picture, drift with the film, and stay off in scenes saved before them", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, u = () => w.vp.world.skyMat.uniforms, was = Object.assign({}, w.st.out), out = {}, cam = { yaw: 200, pitch: -14, dist: 10, fov: 65, tx: 0, ty: 3, tz: 0 };
      const load = (e) => w.loadScene(S.withDefaults(Object.assign({ sky: "Noon", ground: true, clouds: 50, sunAz: 200, sunAlt: 40, objs: [], cam }, e)));
      Object.assign(w.st.out, { engine: "gpu", quality: "draft", w: 160, h: 90 });
      load({}); w.vp.draw(); out.old = u().steps.value; await w.renderNow(); const flat = Array.from(w.refs.lastPng).join();
      load({ cloud3d: 1, cloudGo: 50, wind: 0 }); w.vp.draw(); out.on = [u().steps.value]; for (let i = 0; i < 100 && u().steps.value === 8; i++) await new Promise((q) => setTimeout(q, 100)); out.on.push(u().steps.value); await w.renderNow(); out.differs = Array.from(w.refs.lastPng).join() !== flat;
      const wd = w.vp.world; wd.waveT = 2; wd.syncEnv(w.st.scene, null); const a = u().drift.value.x; wd.waveT = 4; wd.syncEnv(w.st.scene, null); out.speed = !!document.querySelector('#insp [data-help="scene.cloudGo"]'); out.drift = [a !== 0, Math.abs(u().drift.value.x - a * 2) < 1e-9]; Object.assign(w.st.out, was); return out;
    });
    assert.deepStrictEqual(r, { old: 0, on: [8, 24], differs: true, speed: true, drift: [true, true] });
  });
  await t("app 0.20: weather: a look from the Light step shows in the view, renders with every engine's drops, saves, undoes, and keeps the view moving", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, out = {}, was = Object.assign({}, w.st.out), wd = w.vp.world, load = () => w.loadScene(S.withDefaults({ sky: "Noon", ground: true, clouds: 0, objs: [], cam: { yaw: 20, pitch: 6, dist: 12, fov: 50, tx: 0, ty: 1.5, tz: 0 } }));
      const pic = async (engine) => { Object.assign(w.st.out, { engine, quality: "draft", w: 160, h: 90 }); await w.renderNow(); return Array.from(w.refs.lastPng).join(); };
      load(); out.calm = [!!(wd.weather && wd.weather.some((m) => m.visible)), wd.moving(w.st.scene)]; const dry = { gpu: await pic("gpu"), ray: await pic("ray") }, rough = wd.ground.material.roughness;
      w.space.go("Light"); [...document.querySelectorAll("#lib .btn")].find((b) => b.textContent === "Downpour").click(); out.set = [w.st.scene.rain, w.st.scene.snow, w.st.scene.wet]; out.on = [wd.weather.filter((m) => m.visible).map((m) => m.userData.kindOf), wd.moving(w.st.scene)]; out.wet = wd.ground.material.roughness < rough * 0.5;
      out.differs = [await pic("gpu") !== dry.gpu, await pic("ray") !== dry.ray]; out.saved = S.fromJSON(S.toJSON(w.st.scene)).rain; out.controls = ["rain", "snow", "wxWind", "wind", "wet"].map((k) => !!document.querySelector('#insp [data-help="scene.' + k + '"]'));
      w.undo(); out.undone = [w.st.scene.rain, wd.weather.some((m) => m.visible)]; w.space.go("Scene"); Object.assign(w.st.out, was); return out;
    });
    assert.deepStrictEqual(r, { calm: [false, false], set: [100, 0, 100], on: [["rain", "rain"], true], wet: true, differs: [true, true], saved: 100, controls: [true, true, true, true, true], undone: [0, false] });
  });
  await t("app 0.20: reflections in a Final picture: the drops are left out, a hidden metal object stays hidden", async () => {
    const r = await W(async () => {
      const S = window.__wb.S, G = await import("./gpurender.js"), g = G.openGPU(96, 54, { quality: "final" }), out = {};
      try {
        const sc = S.withDefaults({ sky: "Noon", ground: true, clouds: 0, rain: 100, cam: { yaw: 20, pitch: 6, dist: 9, fov: 50, tx: 0, ty: 1.5, tz: 0 }, objs: [S.obj("sphere", -1, 1, 0, 1, "Chrome"), S.obj("cube", 2, 1, 0, 1, "Gold", { hide: true })] });
        g.frame(sc, sc.cam, 1); const seen = g.world.weather.filter((m) => m.visible).map((m) => { const was = m.onBeforeRender, q = { n: 0 }; m.onBeforeRender = function () { q.n++; return was.apply(this, arguments); }; return q; });
        g.frame(sc, sc.cam, 1); out.drawn = seen.map((q) => q.n); out.shown = sc.objs.map((o) => { const n = g.world.nodes.get(o); return !!(n && n.node.visible); });
      } finally { g.close(); } return out;
    });
    assert.deepStrictEqual(r, { drawn: [1, 1], shown: [true, false] });
  });
  await t("app 0.20: plants: a field stands on a mountain, dials grow it again, the wind moves it in the view, renders and films, undo and Make a model", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, P = w.plants, out = {}, wd = w.vp.world, was = Object.assign({}, w.st.out), pts = (o) => wd.nodes.get(o).node.geometry.attributes.position.array;
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, clouds: 0, cam: { yaw: 20, pitch: 10, dist: 14, fov: 45, tx: 0, ty: 1.5, tz: 0 }, objs: [S.obj("terrain", 0, 0, 0, 8, "Stone", { h: 3 })] })); w.space.go("Scene");
      [...document.querySelectorAll("#lib .btn")].find((b) => b.textContent === "Bush field").click(); const o = w.st.sel; out.added = [P.is(o), o.plant.count, w.st.pl.count, w.st.pl.kind]; out.high = o.y + o.s * o.mesh.hy > 1;   // up on the mountain
      const m0 = o.mesh, x = o.x, z = o.z; w.st.pl.season = "Autumn"; w.st.pl.count = 6; w.changed("drag"); out.draft = o.mesh !== m0; P.tune(true); w.commit(); w.changed("val"); out.grown = [o.plant.count, o.plant.season, o.plant.quality, o.x === x && o.z === z];
      const m1 = o.mesh; w.st.pl.sway = 80; P.tune(true); w.commit(); w.changed("val"); out.windOnly = [o.mesh === m1, o.plant.sway];
      wd.waveT = 1; wd.sync(w.st.scene, null); const a = Array.from(pts(o).slice(0, 6000)); wd.waveT = 2; wd.sync(w.st.scene, null); out.blows = [wd.moving(w.st.scene), a.some((v, i) => Math.abs(v - pts(o)[i]) > 1e-4)];
      const still = P.forStill(w.st.scene).objs.find((q) => q.id === o.id); out.still = [still !== o, still.mesh.v.length === o.mesh.v.length, still.mesh.f === o.mesh.f];
      const pic = async (t) => { Object.assign(w.st.out, { engine: "gpu", quality: "draft", w: 160, h: 90 }); w.mot.seek(t); await w.renderNow(); return Array.from(w.refs.lastPng).join(); }; const p1 = await pic(0.5), p2 = await pic(1.5), p3 = await pic(0.5); out.film = [p1 !== p2, p1 === p3]; w.mot.seek(0);
      o.x += 2; w.commit(); w.changed("val"); out.moved = P.moved(); P.replant(); out.fits = !P.moved(); const n = w.st.scene.objs.length;
      P.fixed(); out.fixed = [!o.plant, wd.moving(w.st.scene)]; w.undo(); const u = w.st.scene.objs.find((q) => q.id === o.id); out.undone = P.is(u); for (let i = 0; i < 5; i++) w.undo(); out.back = [n, w.st.scene.objs.length]; Object.assign(w.st.out, was); return out;
    });
    assert.deepStrictEqual(r, { added: [true, 24, 24, "Bush"], high: true, draft: true, grown: [6, "Autumn", "Normal", true], windOnly: [true, 80], blows: [true, true], still: [true, true, true], film: [true, true], moved: true, fits: true, fixed: [true, false], undone: true, back: [2, 1] });
  });
  await t("app 0.27: settled snow: patches first, then a closed cover, the same in the live view, GPU and Cinema; water, walls and other windows stay clear", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, G = await import("./gpurender.js"), C = await import("./cinema.js"), L = await import("./lying.js"), was = w.vp.paused, out = { bad: [] }, say = console.error; w.vp.paused = true; console.error = (...m) => { if (/shader error/i.test(String(m[0]))) out.bad.push(m.join(" ").slice(0, 300)); say.apply(console, m); };
      const sc = (snowOn, e) => S.withDefaults(Object.assign({ sky: "Noon", ground: true, snowOn, haze: 0, clouds: 0, cloud3d: 0, sunAz: 200, sunAlt: 50, cam: { yaw: 0, pitch: 25, dist: 7, fov: 40, tx: 0, ty: 0.8, tz: 0 } }, e, { objs: [S.obj("cube", 0, 0.8, 0, 0.8, "Matte", { hue: 0 })] }));
      const N = 96, mean = (x, i, j) => { let a = [0, 0, 0]; for (let y = j - 2; y <= j + 2; y++) for (let k = i - 2; k <= i + 2; k++) for (let c = 0; c < 3; c++) a[c] += x.rgba[(y * N + k) * 4 + c] / 25; return a.map(Math.round); };
      const spots = (x) => ({ ground: mean(x, 12, 80), top: mean(x, 48, 32), wall: mean(x, 48, 52) }), gpu = (s) => G.renderGPU(s, s.cam, N, N, { quality: "draft" }, {});
      // how much of the ground is white: the share of pixels in the lower rows that are not sand coloured
      const share = (x) => { let n = 0, m = 0; for (let y = 60; y < 94; y++) for (let k = 0; k < N; k++) { const i = (y * N + k) * 4; m++; if (x.rgba[i + 2] >= x.rgba[i] - 6) n++; } return n / m; };
      try {
        const a = await gpu(sc(0)), c = await gpu(sc(100)); Object.assign(out, { none: spots(a), full: spots(c), share: [] });
        for (const k of [0, 15, 30, 60, 100]) { const s = sc(k); s.objs = []; s.cam.dist = 30; out.share.push(share(await gpu(s))); }   // from further away: many patches at once
        out.cinema = spots(await C.renderCinema(sc(100), sc(100).cam, N, N, { quality: "draft", samples: 12 }, {}));
        const wa = { ground: false, water: true, waterLvl: 0 }; out.water = [spots(await gpu(sc(0, wa))).ground, spots(await gpu(sc(100, wa))).ground, spots(await gpu(sc(100, { ground: false }))).ground];   // the last one: only the sky
        out.back = spots(await gpu(sc(0))).ground;   // nothing is left over from the picture before
        try { L.snowRays({ fragmentShader: "void main() {}" }, 1); } catch (e) { out.changed = /path tracer has changed/.test(e.message); } return out;
      } finally { w.vp.paused = was; console.error = say; }
    });
    const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))), J = JSON.stringify(r);
    assert.ok(far(r.none.ground, r.full.ground) > 40 && Math.min(...r.full.ground) > 170 && Math.min(...r.full.top) > 170, "it lies on the ground and on top: " + J); assert.ok(far(r.none.wall, r.full.wall) < 30, "not on a wall: " + J);
    assert.ok(r.share[0] < 0.05 && r.share[1] > 0.02 && r.share[1] < r.share[2] - 0.1 && r.share[2] < 0.95 && r.share[4] > 0.97, "patches, then closed: " + J); assert.ok(far(r.cinema.ground, r.full.ground) < 45 && far(r.cinema.top, r.full.top) < 45, "Cinema has it too: " + J);
    assert.ok(far(r.water[0], r.water[1]) < 12 && far(r.water[0], r.water[2]) > 25, "there is water, and it stays clear: " + J); assert.deepStrictEqual(r.bad, [], "every shader compiles"); assert.ok(far(r.back, r.none.ground) < 3 && r.changed, J);
  });
  await t("app 0.27: snow over every kind of surface, beside mirroring water: every shader compiles", async () => {
    const bad = await W(async () => {
      const w = window.__wb, S = w.S, G = await import("./gpurender.js"), was = w.vp.paused, bad = [], say = console.error; w.vp.paused = true; console.error = (...m) => { if (/shader error/i.test(String(m[0]))) bad.push(m.join(" ").slice(0, 400)); say.apply(console, m); };
      try {
        const SF = window.require("../engine/surface.js"), all = S.withDefaults({ sky: "Noon", ground: true, snowOn: 60, water: true, waterLvl: -0.2, waveH: 0.1, foam: 30, wet: 30, cloud3d: 0, sunAz: 200, sunAlt: 50, cam: { yaw: 0, pitch: 15, dist: 9, fov: 50, tx: 0, ty: 1, tz: 0 }, objs: [] }), put = (o, x) => { o.x = x; all.objs.push(o); return o; };
        put(S.obj("cube", 0, 1, 0, 0.5, "Matte"), 1).layers = SF.preset("Red bricks"); put(S.obj("terrain", 0, 0, -5, 3, "Stone"), 2).layers = SF.preset("Snowy peaks"); put(S.obj("sphere", 0, 1, 0, 0.5, "Glossy"), 3);
        for (const [i, f] of ["Jade", "Glass", "Car paint", "Velvet"].entries()) S.finish(put(S.obj("sphere", 0, 2, 0, 0.5, "Matte"), i), f); { const o = put(S.obj("cube", 0, 3, 0, 0.4, "Matte"), 0); S.finish(o, "Jade"); o.layers = SF.preset("Lava"); }
        await G.renderGPU(all, all.cam, 64, 64, { quality: "draft" }, {}); return bad;
      } finally { w.vp.paused = was; console.error = say; }
    });
    assert.deepStrictEqual(bad, []);
  });
  await t("app 0.28: settled snow stays on what moves and slides off what tips over, in GPU pictures and Cinema", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, MO = w.MO, G = await import("./gpurender.js"), C = await import("./cinema.js"), was = w.vp.paused, out = { bad: [] }, say = console.error; w.vp.paused = true; console.error = (...m) => { if (/shader error/i.test(String(m[0]))) out.bad.push(m.join(" ").slice(0, 300)); say.apply(console, m); };
      const N = 96, make = (type, at, to, p) => { const o = S.obj(type, p === "x" ? at : 0, 0.8, 0, 0.8, "Matte", { hue: 0 }), s = S.withDefaults({ sky: "Noon", ground: false, snowOn: 38, haze: 0, clouds: 0, cloud3d: 0, sunAz: 200, sunAlt: 60, cam: { yaw: 0, pitch: 70, dist: 5, fov: 30, tx: p === "x" ? at : 0, ty: 0.8, tz: 0 }, objs: [o] }); if (to != null) { MO.ensure(s).dur = 2; MO.setKey(s.motion, o.id, p, 0, at, "linear"); MO.setKey(s.motion, o.id, p, 2, to, "linear"); } return s; };
      const later = (s, tx) => { const q = MO.sceneAt(s, 2); if (tx != null) q.cam.tx = tx; return q; }, diff = (a, b) => { let d = 0, n = 0; for (let y = 10; y < 68; y++) for (let x = 20; x < 76; x++, n++) d += Math.abs(a.rgba[(y * N + x) * 4] - b.rgba[(y * N + x) * 4]); return d / n; }; const alike = (a, b) => { const v = [a, b].map((q) => { const o = []; for (let y = 10; y < 68; y++) for (let x = 20; x < 76; x++) { const i = (y * N + x) * 4; o.push(q.rgba[i + 2] - q.rgba[i]); } const m = o.reduce((s, x) => s + x) / o.length; return o.map((x) => x - m); }), dot = (p, q) => p.reduce((s, x, i) => s + x * q[i], 0); return dot(v[0], v[1]) / Math.sqrt(dot(v[0], v[0]) * dot(v[1], v[1])); };   // is it the same pattern? 1 = yes. Few samples change the brightness, not the pattern
      const gpu = (s) => G.renderGPU(s, s.cam, N, N, { quality: "draft" }, {}), cin = (s) => C.renderCinema(s, s.cam, N, N, { quality: "draft", samples: 6 }, {});
      try {
        for (const [k, f] of [["gpu", gpu], ["cinema", cin]]) { const film = make("cube", 0, 3.3, "x"), a = await f(MO.sceneAt(film, 0)), b = await f(later(film, 3.3)), c = await f(make("cube", 3.3, null, "x")); out[k] = [alike(a, b), alike(a, c)]; }   // the same thing 3.3 m further on, and one that was always there
        const tip = later(make("cube", 0, 90, "rz")), clean = Object.assign({}, tip, { snowOn: 0 }), stood = MO.sceneAt(make("cube", 0, 90, "rz"), 0); out.tipped = [diff(await gpu(tip), await gpu(clean)), diff(await gpu(stood), await gpu(Object.assign({}, stood, { snowOn: 0 })))]; return out;
      } finally { w.vp.paused = was; console.error = say; }
    }), J = JSON.stringify(r);
    for (const k of ["gpu", "cinema"]) assert.ok(r[k][0] > 0.85 && r[k][1] < 0.5, "the patches travel along: " + J); assert.ok(r.tipped[0] < 0.2 && r.tipped[1] > 1, "a side that was not up has none: " + J); assert.deepStrictEqual(r.bad, []);
  });
  await t("app 0.28: files for other programs carry the settled snow: shapes on objects and leaves, pictures on mountains and the ground", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, MO = w.MO, B = (await import("./studioscene.js")).buildScene, PL = window.require("../engine/plants.js"), p = PL.build({ kind: "Birch", seed: 3 }), out = {};
      const make = (snowOn) => { const o = S.obj("cube", 0, 1, 0, 1, "Matte"), s = S.withDefaults({ sky: "Noon", ground: true, water: true, waterLvl: -1, snowOn, cam: { yaw: 0, pitch: 20, dist: 9, fov: 45, tx: 0, ty: 1, tz: 0 }, objs: [o, S.obj("mesh", 4, p.mid, 0, p.half, "Matte", { mesh: p.model, vc: true, smooth: false, plant: p.settings }), S.obj("terrain", 0, 0, -12, 6, "Matte", { h: 2 })] }); MO.ensure(s).dur = 1; MO.setKey(s.motion, o.id, "x", 0, 0); MO.setKey(s.motion, o.id, "x", 1, 2); return s; };
      const light = async (pic) => { const b = await createImageBitmap(new Blob([pic.bytes])), c = new OffscreenCanvas(b.width, b.height), g = c.getContext("2d"); g.drawImage(b, 0, 0); return { w: b.width, h: b.height, d: g.getImageData(0, 0, b.width, b.height).data }; }, mean = (q) => { let n = 0; for (let i = 2; i < q.d.length; i += 4) n += q.d[i]; return n / (q.d.length / 4); };
      for (const [name, opt, k] of [["none", { gltf: true }, 0], ["glb", { gltf: true }, 40], ["usd", {}, 40], ["fbx", { repeat: false }, 40], ["all", {}, 100]]) {
        const x = await B(make(k), null, Object.assign({ sky: false, lights: false, mountains: 256, pictures: 512 }, opt)), at = (n) => x.meshes.find((m) => m.name === n), mat = (n) => x.materials[at(n).mat], q = out[name] = { names: x.meshes.map((m) => m.name) }, gm = mat("Ground"), top = at("Cube_snow");
        q.hill = mean(await light(x.pictures[mat("Mountain").maps.base])); q.ground = [gm.maps.base != null, gm.base.map((v) => +v.toFixed(2))]; if (!top) continue;
        let lo = 9, hi = -9, area = 0; const P = top.points, S1 = top.s || [1, 1, 1], I = top.index, n = I ? I.length : P.length / 3, V = (i) => { const e = (I ? I[i] : i) * 3; return [P[e] * S1[0], P[e + 1] * S1[1], P[e + 2] * S1[2]]; }; for (let i = 0; i < n; i += 3) { const [a, b, c] = [V(i), V(i + 1), V(i + 2)]; for (const v of [a, b, c]) { lo = Math.min(lo, v[1]); hi = Math.max(hi, v[1]); } area += Math.max(0, (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) / 2; }
        Object.assign(q, { lo, hi, area, moves: !!top.anim && JSON.stringify(Array.from(top.anim.t).slice(-3)), cut: mat("Birch_snow").cut, leaf: mat("Birch_snow").maps.base != null, tris: n / 3 });
        if (gm.maps.base != null) { const g = await light(x.pictures[gm.maps.base]); let white = 0, seam = 0, step = 0; for (let y = 0; y < g.h; y++) { const e = (k) => g.d[(y * g.w + k) * 4 + 2]; for (let k = 0; k < g.w; k += 8) white += e(k) > 215; seam += Math.abs(e(0) - e(g.w - 1)); step += Math.abs(e(100) - e(101)); } q.patches = white / (g.h * Math.ceil(g.w / 8)); q.seam = [seam / g.h, step / g.h]; }
      } return out;
    }), J = JSON.stringify(r);
    assert.ok(!r.none.names.some((n) => /snow/.test(n)), J); for (const k of ["glb", "usd", "fbx", "all"]) { const q = r[k]; assert.ok(q.names.includes("Cube_snow") && q.names.includes("Birch_snow") && !q.names.some((n) => /(Water|Mountain|Ground)_snow/.test(n)), J); assert.ok(q.lo > 0.99 && q.hi > 1.01 && q.hi < 1.05, "a thin layer on top: " + J); assert.ok(q.moves && +JSON.parse(q.moves)[0].toFixed(2) === 2, "it moves along: " + J); assert.ok(q.cut > 0 && q.leaf, "leaves keep their outline: " + J); assert.ok(q.hill > r.none.hill + 8, "the mountain is whiter: " + J); }
    for (const k of ["glb", "usd", "fbx"]) assert.ok(r[k].area > 0.4 && r[k].area < 3.9 && r[k].patches > 0.1 && r[k].patches < 0.95 && r[k].seam[0] < r[k].seam[1] * 2.5 + 3, "patches, without a seam: " + J); assert.ok(r.all.area > 3.95 && !r.all.ground[0] && r.all.ground[1][2] === 0.93, "closed: " + J);
  });
  await t("app 0.29: settled snow goes along with a creature's limbs, in the live view and in files, tied to the same bones; the lamps of Winter Lantern have no ball in front", async () => {
    const m = require("../../../tests/creature.js").beast(), r = await W(async (d) => {
      const w = window.__wb, S = w.S, MO = w.MO, V = await import("./view3d.js"), THREE = await import("three"), M = window.require("../engine/models.js"), CR = window.require("../engine/creature.js"), GB = window.require("../engine/glb.js"), SHOW = window.require("../engine/showcase.js"), G = await import("./gpurender.js"), SS = await import("./studioscene.js"), was = w.vp.paused, out = { bad: [] }, say = console.error; w.vp.paused = true; console.error = (...a) => { if (/shader error/i.test(String(a[0]))) out.bad.push(a.join(" ").slice(0, 300)); say.apply(console, a); };
      try {
        const o = S.obj("mesh", 0.4, 0.9, 0, 1, "Clay", { mesh: M.finishMesh("Beast", d.v, d.f, null, null) }); o.rig = { creature: CR.guess(o.mesh, {}) };
        const sc = S.withDefaults({ sky: "Noon", ground: false, snowOn: 60, haze: 0, clouds: 0, cloud3d: 0, cam: { yaw: 0, pitch: 50, dist: 6, fov: 40, tx: 0.4, ty: 1, tz: 0 }, objs: [o] }); w.loadScene(sc); const s = w.st.scene, me = s.objs[0]; MO.ensure(s).dur = 2; MO.setStrips(s.motion, me.id, [{ clip: "creature:walk", start: 0, length: 2, from: 0, speed: 1, blend: 0 }]); w.commit(); w.changed("scene"); w.mot.stop();
        const world = new V.World(256), at = (t) => { w.mot.seek(t); const q = MO.sceneAt(s, t); world.sync(q); const n = world.nodes.get(q.objs[0]).node; return { q, n, P: n.geometry.attributes.position.array.slice(), R: n.geometry.attributes.wbRestP.array.slice() }; }, most = (a, b) => { let k = 0; for (let i = 0; i < a.length; i++) k = Math.max(k, Math.abs(a[i] - b[i])); return k; };
        const a = at(0), b = at(0.4); out.start = most(a.P, a.R); out.same = most(a.R, b.R); out.moved = most(b.P, b.R); out.on = "WB_REST" in b.n.material.defines; const pic = await G.renderGPU(b.q, b.q.cam, 160, 90, { quality: "draft" }, {}), bare = await G.renderGPU(Object.assign({}, b.q, { snowOn: 0 }), b.q.cam, 160, 90, { quality: "draft" }, {}); out.white = 0; for (let i = 0; i < pic.rgba.length; i += 4) if (pic.rgba[i + 2] - bare.rgba[i + 2] > 25) out.white++; world.dispose();
        // the file: every point of the snow stays next to the skin at every moment
        const x = await SS.buildScene(s, s.cam, { gltf: true, sky: false, lights: false }), u = GB.glb(x), { GLTFLoader } = await import("../node_modules/three/examples/jsm/loaders/GLTFLoader.js"), g = await new GLTFLoader().parseAsync(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), ""), mix = new THREE.AnimationMixer(g.scene); g.animations.forEach((c) => mix.clipAction(c).play()); let skin, snow; g.scene.traverse((q) => { if (q.isSkinnedMesh) { if (/_snow/.test(q.name)) snow = q; else skin = q; } });
        out.tris = snow ? snow.geometry.index.count / 3 : 0; out.bones = !!snow && snow.skeleton.bones[0] === skin.skeleton.bones[0]; out.far = []; const tri = new THREE.Triangle(), p = new THREE.Vector3(), near = new THREE.Vector3(); for (const t of [0, 0.5, 1.2]) {
          mix.setTime(t); g.scene.updateMatrixWorld(true); const I = skin.geometry.index, all = Array.from({ length: skin.geometry.attributes.position.count }, (_, i) => skin.getVertexPosition(i, new THREE.Vector3())); let far = 0; for (let i = 0; i < snow.geometry.attributes.position.count; i += 97) { snow.getVertexPosition(i, p); let least = 9; for (let f = 0; f < I.count; f += 3) { tri.set(all[I.getX(f)], all[I.getX(f + 1)], all[I.getX(f + 2)]); least = Math.min(least, tri.closestPointToPoint(p, near).distanceTo(p)); } far = Math.max(far, least); } out.far.push(far); }
        out.balls = SHOW.make("Winter Lantern").objs.filter((q) => q.type === "light" && q.glow !== false && q.s < 0.05).length; return out;
      } finally { w.vp.paused = was; console.error = say; }
    }, { v: Array.from(m.v), f: Array.from(m.f) }), J = JSON.stringify(r);
    assert.ok(r.on && r.start < 1e-5 && r.same < 1e-5 && r.moved > 0.05, "each point knows where it was: " + J); assert.ok(r.white > 60, "snow in the picture: " + J); assert.ok(r.tris > 100 && r.bones, "snow in the file: " + J); assert.ok(Math.max(...r.far) < 0.05, "it stays on the skin: " + J); assert.strictEqual(r.balls, 0); assert.deepStrictEqual(r.bad, []);
  });
  await t("app 0.30: footprints in settled snow are real relief: in the live view, GPU renders, what Cinema traces and files, where each appears when the foot lands", async () => {
    const m = require("../../../tests/creature.js").beast(), r = await W(async (d) => {
      const w = window.__wb, S = w.S, MO = w.MO, V = await import("./view3d.js"), F3 = await import("./footsteps3d.js"), M = window.require("../engine/models.js"), CR = window.require("../engine/creature.js"), FS = window.require("../engine/footsteps.js"), GB = window.require("../engine/glb.js"), G = await import("./gpurender.js"), SS = await import("./studioscene.js"), was = w.vp.paused, out = { bad: [] }, say = console.error; w.vp.paused = true; console.error = (...a) => { if (/shader error/i.test(String(a[0]))) out.bad.push(a.join(" ").slice(0, 300)); say.apply(console, a); };
      try {
        const o = S.obj("mesh", 0, 0.9, 0, 1, "Clay", { mesh: M.finishMesh("Beast", d.v, d.f, null, null) }); o.rig = { creature: CR.guess(o.mesh, {}) }; o.steps = FS.make({ dust: 0, size: 2 });
        w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, snowOn: 100, haze: 0, clouds: 0, cloud3d: 0, sunAlt: 25, cam: { yaw: 40, pitch: 60, dist: 6, fov: 40, tx: 0, ty: 0, tz: 0 }, objs: [o] })); const s = w.st.scene, me = s.objs[0]; MO.ensure(s).dur = 2; MO.setStrips(s.motion, me.id, [{ clip: "creature:walk", start: 0, length: 2, from: 0, speed: 1, blend: 0 }]); w.commit(); w.changed("scene"); w.mot.stop();
        const world = new V.World(256), at = (t, k) => { w.mot.seek(t); const q = Object.assign(MO.sceneAt(s, t), k); world.sync(q); const n = world.trails && world.trails.get(me.id); return n ? n.geometry.drawRange.count : 0; };
        out.count = [at(0.02), at(1.8)]; const P = world.trails.get(me.id).geometry.attributes.position.array; out.high = 0; for (let i = 1; i < P.length; i += 3) out.high = Math.max(out.high, P[i]); out.cinema = F3.printMeshes(world).map((q) => q.geometry.index.count); out.bare = [at(1.8, { snowOn: 0 }), F3.printMeshes(world).length]; at(1.8); out.gone = [at(1.8, { objs: [] }), world.trails.size]; world.dispose();
        const q = MO.sceneAt(s, 1.8), pic = async (k) => (await G.renderGPU(Object.assign({}, q, k), q.cam, 320, 180, { quality: "draft" }, {})).rgba, none = await pic({ objs: q.objs.map((x) => Object.assign({}, x, { steps: undefined })) }), snow = await pic({}); out.change = out.dark = 0; for (let i = 0; i < snow.length; i += 4) { const v = snow[i + 1] - none[i + 1]; if (Math.abs(v) > 4) out.change++; if (v < -90) out.dark++; }
        const x = await SS.buildScene(s, s.cam, { gltf: true, sky: false, lights: false }), L = x.meshes.filter((n) => /_step/.test(n.name)); out.file = [L.length, L.filter((n) => n.anim).length, L.every((n) => !n.anim || (n.anim.s[0] < 0.01 && n.anim.s[n.anim.s.length - 1] === 1 && n.anim.s.length === x.frames * 3))]; out.bytes = GB.glb(x).length > 1000;
        out.still = (await SS.buildScene(q, q.cam, { sky: false, lights: false, motion: false })).meshes.filter((n) => /_step/.test(n.name)).length; return out;
      } finally { w.vp.paused = was; console.error = say; }
    }, { v: Array.from(m.v), f: Array.from(m.f) }), J = JSON.stringify(r);
    assert.ok(r.count[0] > 0 && r.count[1] > r.count[0], "more and more steps: " + J); assert.ok(r.high > 0.01, "relief: " + J); assert.strictEqual(r.cinema.length, 2, J); assert.ok(r.cinema.includes(r.count[1]), J); assert.deepStrictEqual(r.bare, [0, 1], "without snow only the marks in the soil: " + J); assert.deepStrictEqual(r.gone, [0, 0]);
    assert.ok(r.change > 60 && r.dark < r.change * 0.05, "seen, and no dark holes in the snow: " + J); assert.ok(r.file[0] > 6 && r.file[1] >= r.file[0] - 4 && r.file[2] && r.bytes, "in the file: " + J); assert.ok(r.still > 4 && r.still <= r.file[0], J); assert.deepStrictEqual(r.bad, []);
  });
  await t("app 0.28: games: settled snow lies in the game as in the app, and stays on a ball that rolls away", async () => {
    const play = async (snowOn) => {
      const ok = await W(async (snowOn) => { const w = window.__wb, S = w.S; w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, haze: 0, clouds: 0, cloud3d: 0, snowOn, sunAlt: 50, sunAz: 200, cam: { yaw: 0, pitch: 10, dist: 7, fov: 40, tx: 0, ty: 0.7, tz: 0 }, objs: [S.obj("sphere", 0, 1, 0, 1, "Matte", { game: { role: "Push", power: 10 } })] })); return w.play.play({ quiet: true, mute: true, still: true }); }, snowOn); assert.ok(ok);
      const r = await win.frames().find((f) => /play\/index\.html/.test(f.url())).evaluate(() => {
        const g = window.__game, gl = g.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, c = g.camera.clone(), bad = []; g.renderer.debug.onShaderError = (...a) => bad.push(gl.getProgramInfoLog(a[1])); g.draw(); c.fov = 40; c.aspect = W / H; c.position.set(0, 6, 6); c.lookAt(0, 0.9, 0); c.updateProjectionMatrix(); c.updateMatrixWorld(); g.renderer.setRenderTarget(null); g.renderer.render(g.scene, c);
        const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); const at = (x, y) => Array.from(px.slice(((H - 1 - Math.round(y * H)) * W + Math.round(x * W)) * 4).slice(0, 3)); let mesh = null; const b = g.things.find((t) => t.role === "Push"); b.node.traverse((o) => { if (o.isMesh) mesh = o; });
        const before = !!mesh.userData.wbHome; b.body.setTranslation({ x: 2, y: 1, z: 0 }, true); g.begin(); g.step(0.1); g.draw(); const h = mesh.userData.wbHome; return { bad, ground: at(0.1, 0.85), before, home: h ? h.elements[12] + 0 : null, x: b.node.position.x };
      }); await W(() => window.__wb.play.stop()); return r;
    };
    const a = await play(0), b = await play(100), J = JSON.stringify([a, b]); assert.ok(b.ground[2] - a.ground[2] > 30, "white ground: " + J); assert.ok(!a.home && !b.before && b.x > 1 && b.home < -0.5, "its snow is taken from where it lay: " + J); assert.deepStrictEqual(b.bad, []);
  });
  await t("app 0.29: games: settled snow goes along with the limbs of a creature", async () => {
    const m = require("../../../tests/creature.js").beast(), ok = await W(async (d) => {
      const w = window.__wb, S = w.S, M = window.require("../engine/models.js"), CR = window.require("../engine/creature.js"), o = S.obj("mesh", 1, 0.9, 0, 1, "Clay", { mesh: M.finishMesh("Beast", d.v, d.f, null, null) }); o.name = "Walker"; o.rig = { creature: CR.guess(o.mesh, {}) };
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, haze: 0, cloud3d: 0, snowOn: 100, cam: { yaw: 0, pitch: 10, dist: 7, fov: 40, tx: 0, ty: 0.7, tz: 0 }, objs: [o] })); const s = w.st.scene; w.MO.ensure(s).dur = 2; w.MO.setStrips(s.motion, s.objs[0].id, [{ clip: "creature:walk", start: 0, length: 2, from: 0, speed: 1, blend: 0 }]); w.commit(); return w.play.play({ quiet: true, mute: true, still: true });
    }, { v: Array.from(m.v), f: Array.from(m.f) }); assert.ok(ok);
    const r = await win.frames().find((f) => /play\/index\.html/.test(f.url())).evaluate(() => {
      const g = window.__game, gl = g.renderer.getContext(), bad = [], out = { bad }; g.renderer.debug.onShaderError = (...a) => bad.push(gl.getProgramInfoLog(a[1])); let q = null; g.things.find((t) => t.node.name === "Walker").node.traverse((o) => { if (o.isSkinnedMesh) q = o; });
      const R = q.geometry.getAttribute("wbRestP"), p = g.scene.position.clone(), far = () => { g.scene.updateMatrixWorld(true); q.skeleton.update(); let k = 0; for (let i = 0; i < R.count; i += 7) { q.getVertexPosition(i, p).applyMatrix4(q.matrixWorld); k = Math.max(k, Math.hypot(p.x - R.getX(i), p.y - R.getY(i), p.z - R.getZ(i))); } return k; };
      out.on = "WB_REST" in q.material.defines; out.start = far(); g.begin(); g.step(0.7); g.draw(); out.later = far(); out.home = !!q.userData.wbHome; return out;
    }); await W(() => window.__wb.play.stop()); const J = JSON.stringify(r); assert.ok(r.on && !r.home && r.start < 0.25 && r.later > 0.05, J); assert.deepStrictEqual(r.bad, []);
  });
  await t("app 0.27: a terrain with height colours has no black patches on its sunny tops; the table in Glass Orchard fills the bottom of the picture", async () => {
    const r = await W(async () => {
      const w = window.__wb, T = w.TL(), was = w.vp.paused, out = {}; w.vp.paused = true;
      try {
        const n = 65, h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / (n - 1) - 0.5, y = j / (n - 1) - 0.5; h[j * n + i] = 200 + 900 * Math.max(0, 1 - 5 * (x * x + y * y)); }
        const old = [T.st.data, T.tl.photo]; T.tl.photo = "tint"; T.st.data = { dem: { n, h, min: 140, max: 1100, z: 12, pixelM: 16, source: "check", credit: "check" }, photo: null, picks: [], box: { lat: 36, lon: -112, w: 1500, d: 1500, turn: 0 }, full: true, key: "check", buildings: null };
        T.remesh(); const p = T.st.pic; let low = 255; for (let y = Math.floor(p.h * 0.42); y < p.h * 0.58; y++) for (let x = Math.floor(p.w * 0.42); x < p.w * 0.58; x++) for (let c = 0; c < 3; c++) low = Math.min(low, p.d[(y * p.w + x) * 4 + c]); out.low = low; T.close(); [T.st.data, T.tl.photo] = old;
        const sc = window.require("../engine/showcase.js").make("Glass Orchard"), V = await import("./view3d.js"), cam = w.vp.camera.clone(), t = sc.objs[0], y = t.y + t.s * t.sy; V.placeCamera(cam, sc.cam, 16 / 9); cam.updateMatrixWorld();
        // where the bottom of the picture meets the height of the table top: always on the table
        out.edge = [-1, -0.5, 0, 0.5, 1].map((x) => { const d = cam.position.clone().set(x, -1, 0.5).unproject(cam).sub(cam.position), k = (y - cam.position.y) / d.y; return Math.abs(cam.position.x + d.x * k - t.x) < t.s * (t.sx || 1) && Math.abs(cam.position.z + d.z * k - t.z) < t.s * t.sz; }); return out;
      } finally { w.vp.paused = was; }
    });
    assert.ok(r.low > 45, "darkest colour on the top: " + r.low); assert.ok(r.edge.every(Boolean), JSON.stringify(r));
  });
  await t("app 0.26: metals look the same while you work as in a Final picture: they mirror the ground and the water, not only the sky", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, G = await import("./gpurender.js"), was = w.vp.paused, out = {}; w.vp.paused = true;
      const sc = (e) => S.withDefaults(Object.assign({ sky: "Noon", ground: true, water: false, haze: 0, clouds: 0, cloud3d: 0, sunAz: 200, sunAlt: 38, name: "Gold", cam: { yaw: 0, pitch: 2, dist: 7, fov: 30, tx: 0, ty: 0.8, tz: 0 } }, e, { objs: [S.obj("cube", 0, 0.8, 0, 0.8, "Gold")] }));
      const at = async (s, quality) => { const x = await G.renderGPU(s, s.cam, 120, 120, { quality }, {}), i = (66 * 120 + 60) * 4; return Array.from(x.rgba.slice(i, i + 3)); };
      try {
        for (const [k, e] of [["day", {}], ["sea", { water: true, ground: false }]]) out[k] = [await at(sc(e), "draft"), await at(sc(e), "final")];
        // in the live view: one mirror for all metals, drawn again only when the surroundings change, and gone with the metal
        w.loadScene(sc({})); const W1 = w.vp.world, o = w.st.scene.objs[0], mat = () => W1.nodes.get(o).node.material, one = W1.metalRT; out.live = !!one && mat().envMap === one.texture;
        o.x = 1; w.changed("scene"); out.kept = W1.metalRT === one; w.st.scene.sunAlt = 10; w.changed("scene"); out.again = W1.metalRT !== one && mat().envMap === W1.metalRT.texture;
        o.mat = "Matte"; w.changed("scene"); out.gone = mat().envMap === null; return out;
      } finally { w.vp.paused = was; }
    });
    for (const k of ["day", "sea"]) r[k][0].forEach((v, i) => assert.ok(Math.abs(v - r[k][1][i]) < 12, k + ": " + JSON.stringify(r[k])));   // 40 apart with the sky alone
    assert.deepStrictEqual([r.live, r.kept, r.again, r.gone], [true, true, true, true], JSON.stringify(r));
  });
  await t("app 0.24: a ball on the ground touches its own shadow, and a surface in full sun stays clean", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, G = await import("./gpurender.js"), was = w.vp.paused; w.vp.paused = true;
      const shot = async (sun, cam) => { const sc = S.withDefaults({ sky: "Noon", ground: true, water: false, haze: 0, clouds: 0, cloud3d: 0, name: "Ball", sunAlt: 38, sunAz: sun, cam: { yaw: 0, pitch: 4, dist: 7, fov: 30, tx: 0, ty: 0.7, tz: 0, ...cam }, objs: [S.obj("sphere", 0, 1, 0, 1, "Matte")] }); const x = await G.renderGPU(sc, sc.cam, 200, 200, { quality: "draft" }, {}); return (px, py) => { const i = (py * 200 + px) * 4; return x.rgba[i] + x.rgba[i + 1] + x.rgba[i + 2]; }; };
      try {
        // the sun behind the ball: straight below it the ground goes from the ball right into the shadow
        const back = await shot(180), front = await shot(0), far = await shot(0, { dist: 60, fov: 3.6 }), foot = []; for (let y = 90; y < 199; y++) foot.push(back(100, y));
        const grain = (at) => { let worst = 0; for (let y = 70; y < 100; y++) for (let x = 85; x < 115; x++) worst = Math.max(worst, Math.abs(at(x, y) - at(x + 1, y))); return worst; };
        return { foot, lit: back(8, 190), front: grain(front), far: grain(far), sunny: front(100, 80), shady: back(100, 80) };
      } finally { w.vp.paused = was; }
    });
    const dark = r.foot.findIndex((v, i) => i > 20 && v < r.lit * 0.75), end = r.foot.findIndex((v, i) => i > dark && v > r.lit * 0.9);
    // without the fix five rows of sunlit ground lie between the ball and its shadow
    const ring = r.foot.slice(30, end).filter((v) => v > r.lit * 0.93).length;
    if (dark < 30 || end - dark < 20 || ring || r.front > 6 || r.far > 6 || r.sunny < r.shady * 1.3) throw new Error(JSON.stringify({ dark, end, ring, ...r }));
  });
  await t("app 0.23: the Showcase scenes come first, open with a click and survive saving; water mirrors what stands over it; flakes catch lamp light", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, G = await import(new URL("./gpurender.js", location.href)), X = window.require("../engine/showcase.js"), WX = window.require("../engine/weather.js"), out = {}, was = w.vp.paused; w.vp.paused = true;
      const cells = [...document.querySelectorAll(".wbcell")].filter((c) => c.__pk === "Showcase"), img = await Promise.all(cells.map((c) => c.__img.decode().then(() => c.__img.naturalWidth, () => 0))); out.cells = cells.map((c) => c.__name); out.names = X.NAMES; out.img = Math.min(...img);
      const c = w.commands().filter((q) => q.group === "Showcase"); out.commands = c.length;
      out.scenes = X.NAMES.map((n) => { const a = X.make(n), b = S.fromJSON(JSON.parse(JSON.stringify(S.toJSON(a)))), bad = a.objs.filter((o) => ["x", "y", "z", "s"].some((k) => !Number.isFinite(o[k]))).length; return [n, a.objs.length === b.objs.length && b.objs.filter((o) => o.plant).length === a.objs.filter((o) => o.plant).length, bad, a.name]; });
      const cam = { yaw: 0, pitch: 8, dist: 9, fov: 40, tx: 0, ty: 0.6, tz: 0 }, sea = (e, objs) => S.withDefaults(Object.assign({ sky: "Noon", water: true, ground: false, ripple: 0, clouds: 0, haze: 0, sunAz: 40, sunAlt: 40, cam }, e, { objs })), box = () => S.obj("cube", 0, 1.2, -20, 1.5, "Custom", { pcol: "#FF1008", prough: 1, pglow: 4 });
      const shot = async (y) => (await G.renderGPU(sea({}, [Object.assign(box(), { y })]), cam, 160, 90, { quality: "draft" })).rgba, sky = (await G.renderGPU(sea({}, []), cam, 160, 90, { quality: "draft" })).rgba, a = await shot(10);   // the box itself is above the picture, only its reflection can be in it
      let n = 0, over = 0; for (let i = 0; i < a.length; i += 4) if (a[i] - a[i + 2] > sky[i] - sky[i + 2] + 40) { if (i < a.length / 3) over++; else n++; } out.red = [n, over];
      const dark = S.withDefaults({ sky: "Night", snow: 50, cam, objs: [] }), lit = S.withDefaults({ sky: "Night", snow: 50, cam, objs: [S.light(0, 2, 0, "#FF9A3C", 110, 7)] }); out.flake = [WX.light(dark)[0], WX.light(lit)[0]];
      w.vp.paused = was; return out;
    });
    console.log("   ", JSON.stringify(r)); assert.deepStrictEqual(r.cells, r.names); assert.strictEqual(r.names.length, 8); assert.strictEqual(r.commands, 8); assert.ok(r.img >= 480, "shelf pictures"); r.scenes.forEach(([n, same, bad, name]) => assert.ok(same && !bad && name === n, n));
    assert.ok(r.red[0] > 60 && r.red[1] === 0, "the box shows in the water only: " + r.red); assert.ok(r.flake[1] > r.flake[0] + 0.2);
  });
  await t("app 0.22: Cinema: light shines through leaves, and the sun in chrome stays a round spot after the noise filter", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, C = await import(new URL("./cinema.js", location.href)), PL = window.require("../engine/plants.js"), out = {}, was = w.vp.paused; w.vp.paused = true;
      // one scene for both, because building the tracer's program is the slow part
      const g = PL.build({ kind: "Bush", seed: 2 }), cam = { yaw: 0, pitch: 12, dist: 5, fov: 38, tx: 0, ty: 0.8, tz: 0 };
      const sc = S.withDefaults({ sky: "Noon", ground: true, clouds: 0, sunAlt: 45, sunAz: 200, cam, objs: [S.obj("sphere", -1.1, 1, 0, 1, "Chrome"), S.obj("mesh", 1.1, g.mid, 0, g.half, "Matte", { mesh: g.model, vc: true, smooth: false, plant: g.settings })] });
      const reach = (q) => { const p = []; q.ids.forEach((id, i) => { if (id === 0 && Math.min(q.rgba[i * 4], q.rgba[i * 4 + 1], q.rgba[i * 4 + 2]) > 235) p.push([i % 160, Math.floor(i / 160)]); }); const m = [0, 1].map((k) => p.reduce((t, v) => t + v[k], 0) / p.length); return [p.length, +Math.sqrt(p.reduce((t, v) => t + (v[0] - m[0]) ** 2 + (v[1] - m[1]) ** 2, 0) / p.length).toFixed(2)]; };   // white pixels, and how far they spread from their middle
      const at = { yaw: 0, pitch: 18, dist: 3.2, fov: 36, tx: -1.1, ty: 0.8, tz: 0 }, front = S.withDefaults({ ...sc, sunAz: 30, cam: at }), c = [0, 0, 0]; let n = 0;
      const done = await C.renderCinema(sc, cam, 120, 75, { samples: 6 }), ball = await C.renderCinema(front, at, 160, 120, { samples: 8 });
      done.ids.forEach((id, i) => { if (id === 1) { n++; for (let k = 0; k < 3; k++) c[k] += done.rgba[i * 4 + k]; } }); out.leaf = c.map((v) => Math.round(v / n)); out.n = n; out.ball = reach(ball);
      try { C.thinLeaves({ fragmentShader: "void main() {}" }); } catch (e) { out.changed = /path tracer has changed/.test(e.message); } w.vp.paused = was; return out;
    });
    console.log("   ", JSON.stringify(r)); assert.ok(r.n > 200 && r.leaf[1] > r.leaf[0] * 1.3 && r.leaf[1] > r.leaf[2] * 1.2 && r.leaf[1] > 45, "green leaves against the sun"); assert.ok(r.ball[0] > 4 && r.ball[1] < 2.7, "a round sun: " + r.ball); assert.ok(r.changed);
  });
  await t("app 0.21: plants: leaf and bark pictures in the view, off under a pattern, old plants as before, cut out in the object pass, and in the USD file", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, PL = window.require("../engine/plants.js"), out = {}, g = PL.build({ kind: "Fern", seed: 2 }), plant = (mesh, x) => S.obj("mesh", x, g.mid, 0, g.half, "Matte", { mesh, vc: true, smooth: false, plant: g.settings }), old = Object.assign({}, g.model, { id: 990001 }); delete old.pu; delete old.skin;
      w.loadScene(S.withDefaults({ sky: "Noon", ground: false, clouds: 0, sunAz: 40, sunAlt: 38, cam: { yaw: 0, pitch: 5, dist: 5, fov: 40, tx: 0, ty: 0.7, tz: 0 }, objs: [plant(g.model, -0.9), plant(old, 0.9)] })); const [a, b] = w.st.scene.objs, mat = (o) => w.vp.world.nodes.get(o).node.material, uv = (o) => w.vp.world.nodes.get(o).node.geometry.attributes.uv.array; w.vp.sync(w.st.scene, null, "all");
      out.now = [!!mat(a).map, !!mat(a).normalMap, mat(a).alphaTest > 0, Math.max(...uv(a).slice(0, 3000)) <= 1]; out.old = [!!mat(b).map, !!mat(b).normalMap, mat(b).alphaTest];
      const G = await import("./gpurender.js"), ids = async (mesh) => { const sc = S.withDefaults({ sky: "Noon", sunAz: 40, sunAlt: 38, ground: false, clouds: 0, objs: [plant(mesh, 0)] }); return (await G.renderGPU(sc, { yaw: 0, pitch: 25, dist: 2, fov: 40, tx: 0, ty: 0.3, tz: 0 }, 480, 288, { quality: "draft", passes: true })).ids; };
      const cut = await ids(g.model), full = await ids(old), n = [0, 0, 0]; for (let i = 0; i < cut.length; i++) { if (full[i] === 0) n[0]++; if (full[i] === 0 && cut[i] !== 0) n[1]++; if (full[i] !== 0 && cut[i] === 0) n[2]++; } out.holes = n[0] > 5000 && n[1] > 200 && n[2] === 0; if (!out.holes) out.n = n;   // the same plant in the same place: its picture only takes pixels away
      const M = await import("./studioscene.js"), sc = await M.buildScene(w.st.scene, w.st.scene.cam, { sky: false, ground: false, pictures: 512 }), U = window.require("../engine/usd.js").usda(sc); out.usd = [sc.materials.map((m) => [!!m.cut, m.maps.normal != null]), /opacity\.connect = <[^>]*baseMap\.outputs:a>/.test(U), /opacityThreshold = 0\.35/.test(U), /UsdTransform2d/.test(U)]; const q = sc.meshes[0].uvs; out.uv = q.every((v) => v >= 0 && v <= 1);
      a.pat = "Marble"; w.vp.sync(w.st.scene, null, "all"); out.pattern = [!!mat(a).normalMap, mat(a).alphaTest]; return out;
    });
    assert.deepStrictEqual(r, { now: [true, true, true, true], old: [false, false, 0], holes: true, usd: [[[true, true], [false, false]], true, true, true], uv: true, pattern: [false, 0] });
  });
  await t("app 0.20: Blender bridge: the scene goes out whole, a model that came from it is updated in place, others are added, old numbers and old files are left alone", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "px-blender-")), r = await W(async (tmp) => {
      const w = window.__wb, S = w.S, out = {}, fs = window.require("fs"), path = window.require("path"), was = Object.assign({}, w.st.out), root = w.BR.root(), wait = (ms) => new Promise((f) => setTimeout(f, ms));
      const box = (x, y, z) => { const P = [], I = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]; for (let i = 0; i < 8; i++) P.push(i & 1 ? x : -x, i & 2 ? y : -y, i & 4 ? z : -z);
        const bin = new Uint8Array(96 + 72); bin.set(new Uint8Array(new Float32Array(P).buffer)); bin.set(new Uint8Array(new Uint16Array(I).buffer), 96); let j = JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: 168 }], bufferViews: [{ buffer: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }], accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-x, -y, -z], max: [x, y, z] }, { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" }] }); while (j.length % 4) j += " ";
        const u = new Uint8Array(28 + j.length + 168), d = new DataView(u.buffer); [0x46546C67, 2, u.length, j.length, 0x4E4F534A].forEach((v, i) => d.setUint32(i * 4, v, true)); u.set(new TextEncoder().encode(j), 20); d.setUint32(20 + j.length, 168, true); d.setUint32(24 + j.length, 0x004E4942, true); u.set(bin, 28 + j.length); return u; };
      try {
        w.BR.setRoot(tmp); const dir = path.join(w.blender.root(), "Scene"), back = path.join(w.blender.root(), "Models"); w.refs.blenderWatch.stop(); await w.blender.look();
        w.loadScene(S.withDefaults({ sky: "Noon", ground: false, clouds: 0, camLook: "Filmic", camEV: 1, cam: { yaw: 0, pitch: 5, dist: 8, fov: 45, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("cube", -1, 1, 0, 1, "Gold"), S.obj("sphere", 2, 1, 0, 1, "Chrome")] })); const [cube, ball] = w.st.scene.objs; Object.assign(w.st.out, { w: 320, h: 200 });
        await w.blender.send(); const note = JSON.parse(fs.readFileSync(path.join(dir, "scene.json"), "utf8")); out.note = [note.format, note.file, note.width, note.height, note.frames, note.looks, +note.exposure.toFixed(3), Object.values(note.objects).sort().join() === [cube.id, ball.id].sort().join()]; out.usd = /def Mesh "Cube"/.test(fs.readFileSync(path.join(dir, note.file), "utf8")) && fs.existsSync(path.join(dir, "scene_textures", "sky.exr"));
        const reply = (stamp, models) => { fs.mkdirSync(back, { recursive: true }); models.forEach((m) => fs.writeFileSync(path.join(back, m.file), box(...m.box))); fs.writeFileSync(path.join(back, "models.json"), JSON.stringify({ format: 1, stamp, models })); }, turn = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
        reply(1, [{ file: "a.glb", name: "Cube", id: cube.id, sent: String(note.stamp), at: [-1, 2, 0], turn, half: 2, box: [1, 2, 0.5] }, { file: "b.glb", name: "Tower", id: 0, sent: "", at: [4, 3, 1], turn: [0, 0, 0, 1], half: 3, box: [1, 3, 1] }]);
        await w.blender.look(); const n = w.st.scene.objs, h = w.hist.i; out.came = [n.length, n[0] === cube, cube.type, cube.mat, cube.ry, cube.s, cube.y]; const t = n[2]; out.tower = [t.mesh.name.replace(/\.glb$/, ""), t.x, t.y, t.z, t.s]; out.gone = fs.existsSync(path.join(back, "a.glb")); w.vp.sync(w.st.scene, null, "move"); const g = w.vp.world.nodes.get(cube).node; g.updateMatrixWorld(true); const b = g.geometry.boundingBox.clone().applyMatrix4(g.matrixWorld); out.box = [b.min, b.max].map((q) => [q.x, q.y, q.z].map((v) => +v.toFixed(3) + 0));
        await w.blender.look(); out.once = w.st.scene.objs.length; w.undo(); out.undone = [w.st.scene.objs.length, w.st.scene.objs[0].type]; reply(2, [{ file: "c.glb", name: "Cube", id: ball.id, sent: "12345", at: [0, 0, 0], turn, half: 1, box: [1, 1, 1] }]); await w.blender.look(); out.strange = [w.st.scene.objs.length, w.st.scene.objs[1].type]; out.step = w.hist.i - h;
        w.mot.camMove("Orbit"); w.mot.stop(); w.MO.ensure(w.st.scene).dur = 1; await w.blender.send(); const usd = fs.readFileSync(path.join(dir, note.file), "utf8"), film = JSON.parse(fs.readFileSync(path.join(dir, "scene.json"), "utf8")); out.film = [film.frames === film.fps + 1, /translate\.timeSamples = \{ 0: /.test(usd.slice(usd.indexOf('def Camera')))];
      } finally { w.BR.setRoot(path.dirname(root)); Object.assign(w.st.out, was); } return out;
    }, tmp);
    fs.rmSync(tmp, { recursive: true, force: true });
    assert.deepStrictEqual(r, { note: [1, "scene.usda", 320, 200, 1, ["AgX"], 1, true], usd: true, came: [3, true, "mesh", "Gold", 90, 2, 2], tower: ["Tower", 4, 3, 1, 3], gone: false, box: [[-1.5, 0, -1], [-0.5, 4, 1]], once: 3, undone: [2, "cube"], strange: [3, "sphere"], step: 0, film: [true, true] });
  });
  await t("app 0.18: an object set to Breaks falls when it is off the ground and stays fixed when it stands on it", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S;
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 20, pitch: 12, dist: 10, fov: 40, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("cube", -2, 4, 0, 0.7, "Stone"), S.obj("cube", 2, 0.7, 0, 0.7, "Stone")] }));
      return w.st.scene.objs.slice().map((o) => { w.select(o); w.st.sim.kind = "break"; w.commit(); w.changed("val"); return w.st.scene.objs.find((q) => q.id === o.id).sim.anchor; });
    });
    assert.deepStrictEqual(r, [false, true]);
  });
  await t("app 0.18: physics: a look on an object, worked out before playing, shown at any moment, edits show the scene again, Make permanent and undo, sea and settings save", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, P = w.phys, out = {}, wait = (ms) => new Promise((f) => setTimeout(f, ms)), at = (o) => w.vp.world.nodes.get(o).node.position.y;
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 20, pitch: 12, dist: 10, fov: 40, tx: 0, ty: 1, tz: 0 }, objs: [S.obj("sphere", -1.5, 3, 0, 0.6, "Chrome"), S.obj("cube", 1, 2.5, 0, 0.7, "Stone")] }));
      const [a, b] = w.st.scene.objs; w.select(a); w.st.sim.kind = "solid"; w.commit(); w.changed("val"); w.select(b); P.useLook("break", "Vase"); w.st.sim.break.pieces = 12; P.tune(); w.commit(); w.changed("val"); out.kinds = [a.sim.kind, b.sim.pieces]; w.st.scene.motion.dur = 1.2;
      w.mot.play(); out.waits = [w.mot.playing, P.baking]; for (let i = 0; i < 300 && P.baking; i++) await wait(50); await wait(100); out.plays = w.mot.playing; w.mot.stop(); w.mot.seek(1.1); out.down = at(a); out.kept = a.y;
      const was = P.result; await P.bake(); out.same = P.result === was; a.x += 0.5; w.commit(); w.changed("val"); out.edited = [P.shown, at(a)]; out.again = await P.bake(); w.mot.seek(1.1);
      const h = w.hist.i; P.permanent(); out.perm = [a.sim === undefined, a.y < 1, b.type, w.hist.i - h]; w.undo(); out.undone = [!!w.st.scene.objs[0].sim, w.st.scene.objs[1].type];
      w.st.sim.seaOn = true; w.commit(); w.changed("val"); const j = S.fromJSON(S.toJSON(w.st.scene)); out.saved = [j.sea.height, j.objs[1].sim.pieces, j.water, j.ground]; w.loadScene(S.withDefaults({ objs: [], water: true, sea: j.sea, motion: j.motion, cam: j.cam })); w.commit(); w.changed("val"); for (let i = 0; i < 100 && !P.shown; i++) await wait(20); w.vp.draw(); out.sea = [P.shown, !!w.vp.world.simSea];
      w.loadScene(S.loadPreset("Chrome Garden")); out.gone = [P.shown, !!w.vp.world.simSea]; w.mot.show(false); return out;
    });
    assert.deepStrictEqual(r.kinds, ["solid", 12]); assert.deepStrictEqual(r.waits, [false, true]); assert.ok(r.plays, "plays once it is worked out"); assert.ok(r.down < 1 && r.kept === 3, "falls in the picture, not in the scene: " + r.down); assert.ok(r.same, "nothing changed, nothing to do");
    assert.deepStrictEqual(r.edited, [false, 3]); assert.ok(r.again); assert.deepStrictEqual(r.perm, [true, true, "mesh", 1]); assert.deepStrictEqual(r.undone, [true, "cube"]); assert.deepStrictEqual(r.saved, [0.5, 12, true, false]); assert.deepStrictEqual(r.sea, [true, true]); assert.deepStrictEqual(r.gone, [false, false]);
  });
  await t("app: fur: looks, dials, combing and shaving in the view, undo; moving layers and light through; help text on every control", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, SF = window.require("../engine/surface.js"), out = {}, was = w.vp.paused, wait = (ms) => new Promise((q) => setTimeout(q, ms)), click = (k) => document.querySelector('#insp [data-help="' + k + '"]').click(); w.vp.paused = true;
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 0, pitch: 8, dist: 6, fov: 34, tx: 0, ty: 1.2, tz: 0 }, objs: [S.obj("sphere", 0, 1.2, 0, 1, "Matte")] })); w.select(w.st.scene.objs[0]);
      const fur = () => w.vp.world.nodes.get(w.st.scene.objs[0]).node.userData.fur; out.bald = !fur(); click("furlook.Soft fur"); out.grown = [w.st.sel.fur, fur().geometry.index.count > 0]; const len = fur().geometry.userData.len; w.st.sel.furLen = 40; w.changed("drag"); out.longer = fur().geometry.userData.len > len;
      w.commit(); click("btn:Brush the fur"); out.active = w.fur.active(); w.vp.world.scene.updateMatrixWorld(true); w.vp.rayAt(0, 0); w.vp.camera.updateMatrixWorld(true);
      const cv = w.vp.renderer.domElement, cap = cv.setPointerCapture; cv.setPointerCapture = () => {}; const ev = (type, x, y) => { const p = w.vp.project(x, y, 1); cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0, buttons: type === "pointerup" ? 0 : 1, pointerId: 1 })); };
      const stroke = (y) => { ev("pointerdown", -0.5, y); for (let i = 1; i <= 6; i++) ev("pointermove", -0.5 + i / 6, y); ev("pointerup", 0.5, y); }; const h0 = w.hist.i, cam = w.st.scene.cam.yaw; w.st.furb.tool = "comb"; w.st.furb.power = 90; stroke(1.2); const m = w.st.sel.furMap; w.st.furb.tool = "shave"; stroke(0.9); cv.setPointerCapture = cap;
      out.strokes = [w.hist.i - h0, !!m && w.st.sel.furMap !== m, w.st.scene.cam.yaw === cam, w.st.sel.x]; w.undo(); out.undone = w.st.sel.furMap === m; w.undo(); out.undone2 = !w.st.sel.furMap; w.fur.leave(); out.left = w.st.view.gizmo;
      const o = w.st.sel; o.fur = false; S.finish(o, "Jade"); o.layers = SF.preset("Lava"); w.st.view.layI = 0; w.commit(); w.changed("val"); out.shaved = !fur(); out.film = [w.MO.alive(w.st.scene)]; w.mot.play(); await wait(50); out.film.push(w.mot.playing); w.mot.stop();
      out.miss = w.uis.flatMap((u) => u.help.missing().map((q) => q.key)); w.vp.paused = was; w.loadScene(S.loadPreset("Chrome Garden")); return out;
    });
    assert.ok(r.bald && r.longer && r.active && r.undone && r.undone2 && r.shaved, JSON.stringify(r)); assert.deepStrictEqual(r.grown, [true, true]); assert.deepStrictEqual(r.strokes, [2, true, true, 0]); assert.strictEqual(r.left, "move"); assert.deepStrictEqual(r.film, [true, true]); assert.deepStrictEqual(r.miss, []);
  });
  await t("app 0.18: 3D text and logos: add, type, fonts, dials with a rough model while dragging, part colours, undo, saving, separate letters, SVG colours", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, X = w.txt, out = {}, was = w.vp.paused, set = (k, v) => { const n = document.querySelector('[data-key="' + k + '"]'); n.value = v; n.dispatchEvent(new Event("change")); }, foot = (o) => { let y = 1e9; const v = o.mesh.v; for (let i = 1; i < v.length; i += 3) y = Math.min(y, v[i]); return o.y + y * o.s; }; w.vp.paused = true;
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 25, pitch: 12, dist: 9, fov: 40, tx: 0, ty: 1, tz: 0 }, objs: [] })); document.querySelector('#lib [data-help="btn:Add 3D text"]').click();
      const one = w.st.sel; out.added = [one.type, one.text.text, one.ry, w.refs.tabs.__tabs.current, Math.abs(foot(one)) < 0.02];
      const h0 = w.hist.i; set("txt.text", "LAB\nPX"); out.typed = [w.st.sel.text.text, w.st.sel.mesh.name, w.hist.i - h0, Math.abs(foot(w.st.sel)) < 0.02]; const wide = w.st.sel.mesh; set("txt.font", "1"); out.font = [w.st.sel.text.font.file, w.st.sel.mesh !== wide];
      const full = w.st.sel.mesh.tris; w.st.txt.depth = 0.5; w.changed("drag"); out.rough = w.st.sel.mesh.tris < full; X.tune(true); w.commit(); w.changed("val"); out.fine = [w.st.sel.mesh.tris === full, w.st.sel.text.depth, w.st.sel.text.quality];
      X.useLook("Framed"); X.change((m) => { m.colours = Object.assign({}, m.colours, { side: "#c02040" }); }); out.colour = [w.st.sel.vc, w.st.sel.mesh.tc.length === w.st.sel.mesh.tris * 3, w.st.sel.text.colours.face]; w.undo(); out.undone = [!!w.st.sel.mesh.tc, w.st.txt.bevel, w.st.txt.colours.side]; w.redo();
      const j = S.fromJSON(S.toJSON(w.st.scene)).objs[0]; out.saved = [j.text.text, j.mesh.part.length === j.mesh.tris, j.text.font.file]; const bad = w.st.sel.mesh; set("txt.text", "  "); out.empty = [w.st.sel.mesh === bad, w.st.sel.text.text];
      const c = w.st.sel, L = X.apart(); out.apart = [L.length, w.st.scene.objs.length, L.every((o) => !o.text), L.every((o) => Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < c.s * 1.8)]; w.undo(); out.joined = [w.st.scene.objs.length, w.st.scene.objs[0].text.text];
      X.addLogo("Lab.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#103050"/><path d="M30 20h15v45h25v15H30z" fill="#5effc8"/></svg>'); const n = w.st.sel.mesh.tris; out.logo = [w.st.sel.text.kind, w.st.sel.vc, X.colours().map((q) => q.colour)]; X.skip("#5effc8"); out.less = w.st.sel.mesh.tris !== n; X.fixed(); out.plain = !w.st.sel.text;
      out.miss = w.uis.flatMap((u) => u.help.missing().map((m) => m.key)); w.vp.paused = was; w.loadScene(S.loadPreset("Chrome Garden")); return out;
    });
    assert.deepStrictEqual(r.added, ["mesh", "PIXEL", 25, "Text", true]); assert.deepStrictEqual(r.typed, ["LAB\nPX", "LAB", 1, true]); assert.deepStrictEqual(r.font, ["ArchivoBlack.woff", true]); assert.ok(r.rough, "rough while dragging"); assert.deepStrictEqual(r.fine, [true, 0.5, "Normal"]);
    assert.deepStrictEqual(r.colour, [true, true, null]); assert.deepStrictEqual(r.undone, [false, "Rim", null]); assert.deepStrictEqual(r.saved, ["LAB\nPX", true, "ArchivoBlack.woff"]); assert.deepStrictEqual(r.empty, [true, "LAB\nPX"]);
    assert.deepStrictEqual(r.apart, [5, 5, true, true]); assert.deepStrictEqual(r.joined, [1, "LAB\nPX"]); assert.deepStrictEqual(r.logo, ["logo", true, ["#103050", "#5effc8"]]); assert.ok(r.less); assert.ok(r.plain); assert.deepStrictEqual(r.miss, []);
  });
  await t("app 0.18: pictures to 3D: hard lines and shaded depth, switching, sizes, edges in the Text tab, colours off, undo, saving, a dropped picture", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, X = w.pics, out = {}, was = w.vp.paused, o = () => w.st.sel, foot = (q) => { let y = 1e9; const v = q.mesh.v; for (let i = 1; i < v.length; i += 3) y = Math.min(y, v[i]); return Math.abs(q.y + y * q.s) < 0.02; }, wide = (q) => { let a = 0; const v = q.mesh.v; for (let i = 0; i < v.length; i += 3) a = Math.max(a, v[i]); return a * q.s; }, set = (path, v) => { const k = path.split("."), last = k.pop(); k.reduce((q, n) => q[n], w.st)[last] = v; X.tune(); w.commit(); w.changed("val"); }; w.vp.paused = true;
      const c = document.createElement("canvas"); c.width = c.height = 240; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 240, 240); g.fillStyle = "#c02840"; g.beginPath(); g.arc(120, 120, 100, 0, 7); g.fill(); g.fillStyle = "#1c3c90"; g.fillRect(90, 90, 60, 60); const png = await (await new Promise((ok) => c.toBlob(ok))).arrayBuffer();
      w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 25, pitch: 12, dist: 9, fov: 40, tx: 0, ty: 1, tz: 0 }, objs: [] })); await X.add("Badge.png", png, null, { x: 2, z: 1 });
      out.added = [o().pic.mode, o().text.kind, o().mesh.name, o().x, o().z, foot(o()), w.txt.colours().length]; const size = wide(o()), h0 = w.hist.i, lines = o().mesh;
      w.txt.useLook("Framed"); const framed = o().text.bevel; set("pic.lines.smooth", 0.8); out.edges = [framed, o().text.bevel, o().pic.lines.smooth, Math.abs(wide(o()) - size) < 0.02]; set("pic.lines.style", "Cut-out"); out.cut = w.txt.colours().length;
      set("pic.mode", "Shaded depth"); out.deep = [o().pic.used, !!o().text, o().layers.length, o().layers[0].wrap, Math.abs(wide(o()) - size) < 0.03, foot(o()), w.hist.i - h0]; const flat = o().mesh; set("pic.depth.height", 0.6); out.high = [o().mesh !== flat, o().pic.depth.height]; set("pic.paint", false); out.bare = !o().layers;
      w.undo(); w.undo(); out.undone = [o().pic.depth.height, w.st.pic.depth.height, o().layers.length, o().mesh === flat]; const j = S.fromJSON(JSON.parse(JSON.stringify(S.toJSON(w.st.scene)))); w.loadScene(j); w.select(j.objs[0]); set("pic.depth.back", "Both sides"); await new Promise((ok) => { const n = Date.now(), look = () => (o().pic.depth.back === "Both sides" || Date.now() - n > 8000 ? ok() : setTimeout(look, 50)); look(); }); out.saved = [o().pic.depth.back, o().pic.mode, foot(o())];
      set("pic.mode", "Hard lines"); out.back = [o().text.kind, !o().layers, o().mesh.tris > 100]; X.fixed(); out.plain = [!!o().pic, !!o().text]; out.miss = w.uis.flatMap((u) => u.help.missing().map((m) => m.key)); w.vp.paused = was; w.loadScene(S.loadPreset("Chrome Garden")); return out;
    });
    assert.deepStrictEqual(r.added, ["Hard lines", "logo", "Badge", 2, 1, true, 2]); assert.deepStrictEqual(r.edges, ["Rim", "Rim", 0.8, true]); assert.strictEqual(r.cut, 1); assert.deepStrictEqual(r.deep, ["Shape", false, 1, "UV", true, true, 4]); assert.deepStrictEqual(r.high, [true, 0.6]); assert.ok(r.bare);
    assert.deepStrictEqual(r.undone, [0.3, 0.3, 1, true]); assert.deepStrictEqual(r.saved, ["Both sides", "Shaded depth", true]); assert.deepStrictEqual(r.back, ["logo", true, true]); assert.deepStrictEqual(r.plain, [false, false]); assert.deepStrictEqual(r.miss, []);
  });
  await t("app 0.18: character moves: the sample character, moves at the playhead, walking forward or on the spot, dials, mirror, the timeline bar, undo, saving, stills and the ray tracer", async () => {
    const r = await W(async () => {
      const w = window.__wb, S = w.S, C = w.chars, out = {}, was = w.vp.paused; w.vp.paused = true; w.loadScene(Object.assign(S.loadPreset("Chrome Garden"), { objs: [], cam: { yaw: 0, pitch: 10, dist: 8, fov: 40, tx: 0, ty: 1, tz: 0 }, motion: null }));
      await C.sample(); const o = w.st.sel, node = () => w.vp.world.nodes.get(w.st.scene.objs[0]).node, still = node().geometry; out.added = [C.is(o), o.smooth, w.refs.tabs.__tabs.current, w.uis.flatMap((u) => u.help.missing().map((m) => m.key))];
      document.querySelector('#insp [data-help="move.walk"]').click(); out.plays = w.mot.playing; w.mot.stop(); w.mot.seek(1); const g = node().geometry; out.posed = [g !== still, node().position.z > o.z + 0.3, o.z === w.st.scene.objs[0].z]; o.stay = true; w.changed("val"); out.spot = Math.abs(node().position.z - o.z) < 1e-6; o.stay = false;
      w.mot.seek(2); C.add("wave"); w.mot.stop(); const L = () => C.list(C.me()); out.two = L().map((q) => [q.clip, q.start, q.blend]); w.st.strip.speed = 0.5; w.changed("drag"); w.commit(); w.changed("val"); out.dial = [L()[1].speed, C.pick]; C.mirror(); out.mirror = L()[1].clip; w.undo(); out.undone = L()[1].clip; w.redo();
      const c = document.querySelector(".mbody"), b = c.getBoundingClientRect(), ev = (k, x) => c.dispatchEvent(new PointerEvent(k, { pointerId: 1, button: 0, buttons: 1, bubbles: true, clientX: b.left + x, clientY: b.top + 10 })), cap = c.setPointerCapture; c.setPointerCapture = () => {}; ev("pointerdown", w.mot.X(2.5)); ev("pointermove", w.mot.X(3.5)); ev("pointerup", w.mot.X(3.5)); c.setPointerCapture = cap; out.dragged = L()[1].start;
      const j = S.fromJSON(S.toJSON(w.st.scene)); out.saved = [j.objs[0].rig.glb.length === o.rig.glb.length, j.motion.tracks[0].on === j.objs[0].id, j.motion.tracks[0].strips.length];
      w.mot.seek(1); const q = C.forStill(w.st.scene).objs[0]; out.ray = [q.z > o.z + 0.3, q.mesh !== o.mesh, q.mesh.v.length === o.mesh.v.length]; w.st.out.w = 320; w.st.out.h = 180; const shot = async () => { await w.renderNow(); return Array.from(new Uint8Array(w.refs.lastPng)).join(); }, a = await shot(); w.mot.seek(1.4); out.stills = a !== (await shot());
      C.clear(); out.rest = [node().geometry === still, L().length]; w.vp.paused = was; w.loadScene(S.loadPreset("Chrome Garden")); w.mot.show(false); return out;
    });
    assert.deepStrictEqual(r.added, [true, true, "Moves", []]); assert.ok(r.plays); assert.deepStrictEqual(r.posed, [true, true, true]); assert.ok(r.spot, "stays on the spot"); assert.deepStrictEqual(r.two, [["walk", 0, 0], ["wave", 2, 0.3]]);
    assert.deepStrictEqual(r.dial, [0.5, 1]); assert.strictEqual(r.mirror, "wave:mirrored"); assert.strictEqual(r.undone, "wave"); assert.ok(Math.abs(r.dragged - 3) < 0.05, "bar dragged to " + r.dragged); assert.deepStrictEqual(r.saved, [true, true, 2]); assert.deepStrictEqual(r.ray, [true, true, true]); assert.ok(r.stills, "renders follow the playhead"); assert.deepStrictEqual(r.rest, [true, 0]);
  });
  await t("app 0.23: creatures, particles and footprints: find the bones, moves, a limb by hand, joints, fire from an effect button, steps in the ground, undo, saving, stills and Cinema's paint", async () => {
    const m = require("../../../tests/creature.js").beast(), r = await W(async (data) => {
      const w = window.__wb, S = w.S, C = w.beasts, out = {}, was = w.vp.paused, M = window.require("../engine/models.js"), PT = window.require("../engine/particles.js"), press = (k) => { const n = [...document.querySelectorAll("#insp .btn")].find((b) => (b.getAttribute("data-help") || "btn:" + b.textContent.trim()) === k); if (!n) throw new Error("no button " + k); n.click(); }, miss = () => w.uis.flatMap((u) => u.help.missing().map((q) => q.key)); w.vp.paused = true;
      w.loadScene(Object.assign(S.loadPreset("Chrome Garden"), { ground: true, water: false, objs: [], cam: { yaw: 40, pitch: 12, dist: 7, fov: 40, tx: 0, ty: 0.8, tz: 0.8 }, motion: null })); const o = S.obj("mesh", 0, 0.9, 0, 1, "Clay", { mesh: M.finishMesh("Beast", data.v, data.f, null, null) }); w.st.scene.objs.push(o); w.select(o); w.commit(); w.changed("scene");
      const me = () => w.st.sel, node = () => w.vp.world.nodes.get(me()).node, show = () => w.vp.world.sync(w.st.scene, null); press("btn:Find the bones"); out.found = [me().rig.creature.limbs.filter((q) => q.role === "leg").length, w.vp.world.bones && w.vp.world.bones.visible, miss()]; w.undo(); out.undone = !me().rig; w.redo();
      press("move.creature:walk"); w.mot.stop(); w.mot.seek(1.5); out.walks = node().position.z - me().z > 0.05; const h0 = w.hist.i, z0 = me().rig.creature.limbs[0].pts[1][2]; w.st.cr.dial.joint = 2; w.st.cr.dial.z += 0.1; w.changed("drag"); C.tune(true); w.commit(); w.changed("val"); out.joint = [Math.abs(me().rig.creature.limbs[0].pts[1][2] - z0 - 0.1) < 1e-3, w.hist.i - h0];
      const n = me().rig.creature.limbs.length; C.start("tail"); C.placing.pts.push([0, 0, -0.4], [0, 0.05, -0.7], [0, 0.1, -0.94]); C.done(); out.placed = [me().rig.creature.limbs.length - n, C.limb().role, !C.placing]; C.remove(); out.removed = me().rig.creature.limbs.length - n;
      press("btn:Leave footprints"); show(); const P = () => w.vp.world.prints && w.vp.world.prints.get(me().id), seen = () => P().geometry.drawRange.count; w.mot.seek(0.02); show(); const few = seen(); w.mot.seek(2.5); show(); out.prints = [few > 0, seen() > few, miss()]; w.st.steps.depth = 2; w.changed("drag"); w.commit(); w.changed("val"); out.depth = me().steps.depth;
      press("bit.Campfire"); show(); out.fire = [me().emit.kind, w.vp.world.bits.has(me().id), w.vp.world.bits.size > 0]; w.st.em.count = 33; w.changed("drag"); w.commit(); w.changed("val"); out.count = me().emit.count;
      const q = S.fromJSON(S.toJSON(w.st.scene)).objs[0]; out.saved = [q.rig.creature.limbs.length === n, q.emit.count, q.steps.depth]; const pic = new Uint8Array(160 * 90 * 4).fill(9); PT.paint(pic, 160, 90, w.st.scene, w.st.scene.cam, 2.5, null, null); out.painted = pic.some((x) => x !== 9);
      w.st.out.w = 320; w.st.out.h = 180; const shot = async () => { await w.renderNow(); return Array.from(new Uint8Array(w.refs.lastPng)).join(); }, a = await shot(); w.mot.seek(1.2); out.stills = a !== (await shot());
      press("btn:Remove particles"); press("btn:Remove footprints"); press("btn:Remove bones"); show(); out.rest = [!me().emit, !me().steps, !me().rig, w.vp.world.prints.size, w.vp.world.bits.size, node().position.z === me().z]; w.vp.paused = was; w.mot.show(false); w.loadScene(S.loadPreset("Chrome Garden")); return out;
    }, { v: Array.from(m.v), f: Array.from(m.f) });
    assert.deepStrictEqual(r.found, [4, true, []]); assert.ok(r.undone && r.walks && r.stills && r.painted, JSON.stringify(r)); assert.deepStrictEqual(r.joint, [true, 1]); assert.deepStrictEqual(r.placed, [1, "tail", true]); assert.strictEqual(r.removed, 0); assert.deepStrictEqual(r.prints, [true, true, []]); assert.strictEqual(r.depth, 2);
    assert.deepStrictEqual(r.fire, ["Campfire", true, true]); assert.strictEqual(r.count, 33); assert.deepStrictEqual(r.saved, [true, 33, 2]); assert.deepStrictEqual(r.rest, [true, true, true, 0, 0, true]);
  });
  await t("app: no script errors during the session", () => { assert.deepStrictEqual(errors, []); });
  await t("app: Quit with unsaved changes asks first; Don't Save ends the app (macOS used to keep it running)", async () => {
    await W(() => { window.__wb.dirty = true; });
    const proc = app.process(), exited = new Promise((r) => proc.once("exit", () => r(true)));
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }); });   // answer "Don't Save"
    await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 10); });
    assert.ok(await Promise.race([exited, new Promise((r) => setTimeout(() => r(false), 10000))]), "the app process ended");
  });
}
