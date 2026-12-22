#!/usr/bin/env node
"use strict";
// Photographs the assets in the real Pixel Scape app (0.18 or newer), without showing a window:
//   xvfb-run -a node tools/assets/render.js <shots.json | sheet | heroes> <out folder> [app=/path/to/apps/worlds-brew-app] [part=1/3]
// A shot: { file, w, h, engine: "gpu" | "cinema", samples, look, items: [{ id, look, at: [x, z], turn, size }], cam: { yaw, pitch, dist, fov, ty } }
const fs = require("fs"), path = require("path"), { P, X, Kit, SLOTS, loadWasm, lift, slab, rect, fillet } = require("./kit.js"), { LOOKS } = require("./looks.js"), { make, finishes, SETS } = require("./build.js");
const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(n + "=")); return a ? a.slice(n.length + 1) : d; };
const APP = path.resolve(arg("app", path.join(__dirname, "../../apps/worlds-brew-app"))), S = require(path.join(APP, "../../plugins/worlds-brew/js/scene.js")), L = require(path.join(APP, "../../plugins/worlds-brew/js/lens.js"));

const finish = (f) => ({ mat: "Custom", vc: false, pcol: f.col, pmet: f.met || 0, prough: f.rough == null ? 0.5 : f.rough, pglass: f.glass || 0, pior: f.ior || 1.5, pcoat: f.coat || 0, psheen: f.sheen || 0, pglow: f.glow || 0 });
const thing = (mesh, f, smooth) => { const { model, fit } = P.toModel(mesh, { smooth: smooth || 38 }), o = S.meshObj(model, 0, 0, fit.half, "Custom", finish(f)); o.x = fit.c[0]; o.y = fit.c[1]; o.z = fit.c[2]; return o; };
// a paper sweep: floor running up into the back wall
function backdrop(col) { const line = fillet([[-14, 0], [9, 0], [9, 16]], 7, { seg: 16, open: true }), n = line.length, v = [], f = [];
  for (const x of [-26, 26]) for (const [z, y] of line) v.push([x, y, -z]); for (let i = 0; i < n - 1; i++) f.push([i, i + 1, n + i + 1, n + i]);
  const m = P.make(v, f); return thing(P.faceNormal(m, 0)[1] < 0 ? P.flip(m) : m, { col, rough: 0.9 }, 80); }
function build(shot, assets) {
  const set = Object.assign({}, LOOKS[shot.look || "natural"].set, shot.set), objs = [backdrop(set.floor)];
  for (const it of shot.items) { const a = assets[it.id], fin = finishes(a, it.look || shot.look || "natural"), k = (it.size || 2.4) / Math.max(...a.size), M = X.times([k, 0, 0, (it.at || [0, 0])[0], 0, k, 0, it.y || 0, 0, 0, k, (it.at || [0, 0])[1]], X.turnMatrix(it.tilt ? [it.tilt[0], it.turn || 0, it.tilt[1]] : [0, it.turn || 0, 0]));
    for (const slot of SLOTS) { const parts = a.parts.filter((p) => p.slot === slot); if (parts.length) objs.push(thing(X.transform(X.join(parts.map((p) => p.mesh)), M), fin[slot], parts[0].smooth)); } }
  const one = shot.items.length === 1 && assets[shot.items[0].id], k1 = one && (shot.items[0].size || 2.4) / Math.max(...one.size), fit = one ? { ty: one.size[1] * k1 / 2, dist: Math.hypot(...one.size) * k1 / 2 / Math.sin(13.5 * Math.PI / 180) * 1.02 } : {};   // a single asset fills the frame
  const lamp = (x, y, z, col, pow, w, h, more) => objs.push(L.aimLight(S.light(x, y, z, col, pow, 8, Object.assign({ kind: "Area", lw: w, lh: h, glow: false }, more)), 0, 1, 0));
  lamp(-4.5, 6.5, 5, set.key, 390, 5, 4); lamp(6, 4, 1.5, set.rim, 210, 2.5, 5, { shadow: false }); lamp(1, 8, -2.5, "#FFFFFF", 120, 6, 2, { shadow: false });
  const cam = Object.assign({ yaw: 24, pitch: 16, dist: 7.4, fov: 27, tx: 0, ty: 1, tz: 0 }, fit, shot.cam);
  return S.withDefaults({ name: shot.file, sky: set.sky, sunAz: 330, sunAlt: 48, sunPow: 14, ambPow: 34, haze: 10, fog: 0, fogH: 1, clouds: 0, water: false, ground: false, waterLvl: 0, camBloom: set.bloom || 0, objs, cam });
}
async function main() {
  const [what, out] = process.argv.slice(2), wasm = await loadWasm(), assets = {}, only = new Set();
  const pick = arg("only"), shots = (fs.existsSync(what) ? JSON.parse(fs.readFileSync(what, "utf8")) : require("./shots.js")[what]()).filter((s) => !pick || pick.split(",").some((p) => s.file.includes(p))).filter((s, i) => { const [p, n] = arg("part", "1/1").split("/").map(Number); return i % n === p - 1; }); shots.forEach((s) => s.items.forEach((i) => only.add(i.id)));
  for (const set of SETS) for (const id in set.assets) if (only.has(id)) assets[id] = make(set, id, wasm);
  const { _electron } = require("playwright"), open = async () => { const app = await _electron.launch({ executablePath: require(path.join(APP, "node_modules/electron")), args: [APP, "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--user-data-dir=" + fs.mkdtempSync(path.join(require("os").tmpdir(), "px-"))] });
    const win = await app.firstWindow(); await win.waitForFunction(() => !!window.__wb, null, { timeout: 60000 }); return { app, win, n: 0 }; };
  const take = (win, s) => win.evaluate(async ({ scene, o }) => { const W = window.__wb; W.vp.paused = true; W.loadScene(W.S.fromJSON(scene)); Object.assign(W.st.out, o); W.refs.lastRender = null; await W.renderNow(); const r = W.refs.lastRender; if (!r) return { error: W.refs.status.textContent };
    let lit = 0; for (let i = 0; i < r.rgba.length; i += 4004) lit += r.rgba[i] + r.rgba[i + 1] + r.rgba[i + 2]; if (!lit) return { error: "the picture came out black" };
    const c = document.createElement("canvas"); c.width = r.w; c.height = r.h; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(r.rgba.buffer, r.rgba.byteOffset, r.w * r.h * 4), r.w, r.h), 0, 0); return { url: c.toDataURL("image/png") }; }, { scene: S.toJSON(build(s, assets)), o: { w: s.w, h: s.h, engine: s.engine || "gpu", quality: "final", samples: s.samples || 0 } });
  let P0 = null; const failed = []; fs.mkdirSync(out, { recursive: true });
  for (const s of shots) { const t0 = Date.now(); let png = null;
    for (let go = 0; go < 3 && !(png && png.url); go++) { if (P0 && (go || P0.n >= 8)) { await P0.app.close(); P0 = null; } if (!P0) P0 = await open(); P0.n++; png = await take(P0.win, s).catch((e) => ({ error: e.message })); }   // software graphics can lose its context after a while: start afresh
    if (!png.url) { failed.push(s.file + ": " + png.error); continue; } const file = path.join(out, s.file + ".png"); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(png.url.split(",")[1], "base64")); console.log(s.file, ((Date.now() - t0) / 1000).toFixed(1) + " s"); }
  if (P0) await P0.app.close(); if (failed.length) throw new Error("Not rendered:\n  " + failed.join("\n  "));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
