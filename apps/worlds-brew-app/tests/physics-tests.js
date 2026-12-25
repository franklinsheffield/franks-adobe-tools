"use strict";
// Physics in the real app (Electron under Playwright): Rapier starts, results are worked out and drawn, and everything goes
// back to how it was afterwards.   npm run test:physics   (on Linux without a screen: xvfb-run -a npm run test:physics)
const path = require("path"), assert = require("assert"), APP = path.resolve(__dirname, "..");
let failed = 0; const t = async (name, fn) => { if (process.env.ONLY && !name.includes(process.env.ONLY)) return; try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e.stack || e)); } };

(async () => {
  if (process.platform === "linux" && !process.env.DISPLAY) { const r = require("child_process").spawnSync("xvfb-run", ["-a", process.execPath, __filename], { stdio: "inherit" }); process.exit(r.status == null ? 1 : r.status); }
  require("child_process").execFileSync(process.execPath, [path.join(APP, "tools/sync-engine.js")], { stdio: "ignore" });
  const { _electron: electron } = require("playwright"), args = [APP, "--no-sandbox"].concat(process.platform === "linux" ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-watchdog"] : []);
  const app = await electron.launch({ executablePath: require(path.join(APP, "node_modules/electron")), args }), win = await app.firstWindow(), errors = []; win.on("pageerror", (e) => errors.push(e.message));
  await win.waitForFunction(() => !!window.__wb, null, { timeout: 60000 });
  await win.evaluate(async () => {
    const get = (f) => import(new URL(f, document.baseURI).href), V = await get("./view3d.js"), X = await get("./simview.js"), G = await get("./gpurender.js"), S = window.__wb.S, PH = window.require("../engine/physics.js"), was = V.World.prototype.sync;
    V.World.prototype.sync = function (sc, r) { was.call(this, sc, r); X.applySim(this, sc); };   // what view3d.js does itself once it is connected; doing it twice changes nothing
    const scene = (objs, dur, more) => S.withDefaults(Object.assign({ sky: "Noon", sunAz: 215, sunAlt: 40, haze: 5, fog: 0, fogH: 1, clouds: 0, ground: true, water: false, waterLvl: 0, cam: { yaw: 0, pitch: 12, dist: 8, fov: 45, tx: 0, ty: 1, tz: 0 }, motion: { v: 1, fps: 30, dur, tracks: [] }, objs }, more));
    const shot = async (sc, passes) => G.renderGPU(sc, sc.cam, 160, 90, { quality: "draft", passes }, {}), differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n; };
    window.P = { V, X, S, PH, scene, shot, differ, look: (k, n, o) => Object.assign({ kind: k }, PH.LOOKS[k][n], o) };
  });
  const W = (fn) => win.evaluate(fn);

  await t("physics app: a falling vase and a cloth are drawn at each moment, and the scene looks untouched without a result", async () => {
    const r = await W(async () => {
      const { X, S, PH, scene, shot, differ, look } = window.P, sc = scene([S.obj("sphere", -1.5, 2, 0, 0.5, "Matte", { sim: look("break", "Vase") }), S.obj("mesh", 1.2, 1.5, 0, 1, "Matte", { mesh: PH.sheet(2, 1.4, 16), sim: look("cloth", "Flag") })], 1);
      X.setTime(null); const plain = await shot(sc), res = await X.bakeScene(sc, null, {}); X.setTime(res, 0.2); const early = await shot(sc); X.setTime(res, 0.95); const late = await shot(sc, true); X.setTime(res, 0.2); const again = await shot(sc); X.setTime(null); const back = await shot(sc);
      return { broke: res.bodies.units[0].brokeAt, moved: differ(early.rgba, late.rgba), again: differ(early.rgba, again.rgba), back: differ(plain.rgba, back.rgba), ids: [...new Set(late.ids)].sort() };
    });
    assert.ok(r.broke > 10 && r.broke < 25, "breaks when it lands: " + r.broke); assert.ok(r.moved > 100, "pixels that changed: " + r.moved); assert.strictEqual(r.again, 0); assert.strictEqual(r.back, 0); assert.ok(r.ids.includes(0) && r.ids.includes(1), "both are in the object mask: " + r.ids);
  });
  await t("physics app: settled snow falls along with a thing, stays on its pieces but not inside them, and goes along with cloth", async () => {
    const r = await W(async () => {
      const { V, X, S, PH, scene, look } = window.P, G = await import("./gpurender.js"), C = await import("./cinema.js"), bad = [], say = console.error; console.error = (...m) => { if (/shader error/i.test(String(m[0]))) bad.push(m.join(" ").slice(0, 300)); say.apply(console, m); };
      const GL = WebGL2RenderingContext.prototype, link = GL.linkProgram; let most = 0; GL.linkProgram = function (p) { link.call(this, p); let n = 0; for (let i = this.getProgramParameter(p, this.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = this.getActiveUniform(p, i); if (/sampler/i.test(Object.keys(GL).find((k) => /SAMPLER/.test(k) && GL[k] === u.type) || "")) n += u.size; } most = Math.max(most, n); };
      const N = 96, make = (y) => scene([S.obj("cube", 0, y, 0, 0.7, "Matte", { hue: 0, sim: look("break", "Vase") }), S.obj("mesh", 9, 2, 0, 1, "Matte", { mesh: PH.sheet(2, 1.4, 16), sim: look("cloth", "Flag") })], 1, { ground: false, snowOn: 38, haze: 0, sunAz: 200, sunAlt: 60 }), sc = make(4), res = await X.bakeScene(sc, null, {}), id = sc.objs[0].id;
      const alike = (a, b) => { const v = [a, b].map((q) => { const o = []; for (let y = 24; y < 60; y++) for (let x = 30; x < 66; x++) { const i = (y * N + x) * 4; o.push(q.rgba[i + 2] - q.rgba[i]); } const m = o.reduce((s, x) => s + x) / o.length; return o.map((x) => x - m); }), dot = (p, q) => p.reduce((s, x, i) => s + x * q[i], 0); return dot(v[0], v[1]) / Math.sqrt(dot(v[0], v[0]) * dot(v[1], v[1])); };
      const cam = (y) => ({ yaw: 0, pitch: 70, dist: 5, fov: 30, tx: 0, ty: y, tz: 0 }), out = { bad, y: [0, 0.6].map((t) => PH.objectAt(res, id, t).pose[1]) };
      try {
        for (const [k, f] of [["gpu", (s) => G.renderGPU(s, s.cam, N, N, { quality: "draft" }, {})], ["cinema", (s) => C.renderCinema(s, s.cam, N, N, { quality: "draft", samples: 6 }, {})]]) {
          const pic = []; for (const [i, t] of [0, 0.6].entries()) { X.setTime(res, t); pic.push(await f(Object.assign({}, sc, { cam: cam(out.y[i]) }))); } X.setTime(null); const low = make(out.y[1]); low.objs.length = 1; delete low.objs[0].sim; pic.push(await f(Object.assign(low, { cam: cam(out.y[1]) }))); out[k] = [alike(pic[0], pic[1]), alike(pic[0], pic[2])];
        }
        X.setTime(res, 1); const world = new V.World(64); world.sync(sc); const n = world.nodes.get(sc.objs[0]).node, c = world.nodes.get(sc.objs[1]).node, A = n.geometry.attributes, inner = PH.objectAt(res, id, 1).inner; let wrong = 0, inside = 0, carry = 0; for (let i = 0; i < A.position.count; i++) { const none = !A.wbRestN.getX(i) && !A.wbRestN.getY(i) && !A.wbRestN.getZ(i), was = !!(inner && inner[Math.floor(i / 3)]); inside += was; carry += !none; if (was && !none) wrong++; }
        const D = c.geometry.attributes, first = PH.objectAt(res, sc.objs[1].id, 0).P; let off = 0, moved = 0; for (let i = 0; i < first.length; i++) { off = Math.max(off, Math.abs(D.wbRestP.array[i] - first[i])); moved = Math.max(moved, Math.abs(D.position.array[i] - first[i])); } Object.assign(out, { inside, carry, wrong, off, moved }); X.setTime(null); world.sync(sc); out.after = !!n.geometry.attributes.wbRestP || "WB_REST" in (n.material.defines || {}); world.dispose(); out.textures = most; return out;
      } finally { X.setTime(null); console.error = say; GL.linkProgram = link; }
    }), J = JSON.stringify(r);
    assert.ok(r.y[0] - r.y[1] > 0.8, "it falls: " + J); for (const k of ["gpu", "cinema"]) assert.ok(r[k][0] > 0.8 && r[k][1] < 0.6, "the patches fall along: " + J); assert.ok(r.inside > 30 && r.carry > 30 && r.wrong === 0, "clean inside: " + J); assert.ok(r.off < 1e-5 && r.moved > 0.05 && !r.after, "cloth: " + J); assert.ok(r.textures > 8 && r.textures <= 16, "a Mac graphics card takes 16 textures: " + J); assert.deepStrictEqual(r.bad, []);
  });
  await t("physics app: smoke shows in the picture, goes behind things, and stays out of the depth pass", async () => {
    const r = await W(async () => {
      const { X, S, scene, shot, differ, look } = window.P, sc = scene([S.obj("sphere", 0, 0.3, 0, 0.3, "Stone", { sim: look("smoke", "Chimney", { detail: 32, tall: 3, wide: 2, wind: 0 }) })], 1), res = await X.bakeScene(sc, null, {});
      X.setTime(null); const a = await shot(sc, true); X.setTime(res, 0.95); const b = await shot(sc, true); sc.objs.push(S.obj("cube", 0, 1.5, 2, 1.5, "Matte")); X.setTime(null); const c = await shot(sc); X.setTime(res, 0.95); const d = await shot(sc);
      const e = { w: 160, h: 90, rgba: a.rgba.slice(), depth: a.depth }; X.overSmoke(e, sc, sc.cam); X.setTime(null); let depth = 0; for (let i = 0; i < a.depth.length; i++) if (Math.abs(a.depth[i] - b.depth[i]) > 1e-3) depth++;
      return { smoke: differ(a.rgba, b.rgba), depth, hidden: differ(c.rgba, d.rgba), over: differ(a.rgba, e.rgba) };
    });
    assert.ok(r.smoke > 60, "smoke pixels: " + r.smoke); assert.strictEqual(r.depth, 0); assert.ok(r.hidden < r.smoke * 0.1, "behind a block: " + r.hidden); assert.ok(r.over > r.smoke * 0.6, "laid over a finished picture: " + r.over);
  });
  await t("physics app: the sea moves, running water shows, and both let go of the flat water again", async () => {
    const r = await W(async () => {
      const { V, X, S, PH, scene, shot, differ, look } = window.P, sc = scene([S.obj("cube", 0, 1.5, 0, 0.5, "Matte", { sim: look("flow", "Dam burst", { area: 8, sea: 0 }) })], 1, { ground: false, water: true, sea: Object.assign({ on: true }, PH.LOOKS.sea.Breeze) }), res = await X.bakeScene(sc, null, {});
      X.setTime(null); const flat = await shot(sc); X.setTime(res, 0.1); const a = await shot(sc); X.setTime(res, 0.9); const b = await shot(sc); const w = new V.World("quick"); w.sync(sc, null); const own = w.waterGeo; X.setTime(null); w.sync(sc, null); const freed = w.waterGeo !== own && !w.simSea; w.dispose(); const back = await shot(sc);
      return { sea: differ(flat.rgba, a.rgba), moves: differ(a.rgba, b.rgba), freed, back: differ(flat.rgba, back.rgba) };
    });
    assert.ok(r.sea > 300 && r.moves > 300, JSON.stringify(r)); assert.ok(r.freed); assert.strictEqual(r.back, 0);
  });
  await t("physics app: a fire is a lamp for everything near it while it burns, and dust and liquid are drawn", async () => {
    const r = await W(async () => {
      const { V, X, S, scene, shot, differ, look } = window.P, sc = scene([S.obj("sphere", 0, 0.3, 0, 0.3, "Stone", { sim: look("smoke", "Campfire", { detail: 32, tall: 2.5, wide: 2 }) }), S.obj("cube", 1.6, 0.6, 0, 0.6, "Matte")], 1, { sky: "Night" }), res = await X.bakeScene(sc, null, {});
      const w = new V.World("quick"), lamps = () => [...w.nodes.keys()].filter((o) => o.type === "light").length; X.setTime(res, 0.9); w.sync(sc, null); w.sync(sc, null); const burning = lamps(); X.setTime(null); w.sync(sc, null); const out = lamps(); w.dispose();
      const s2 = scene([S.obj("cube", -1.4, 0.6, 0, 0.5, "Matte", { sim: look("break", "Explode", { pieces: 8, time: 0.2, chips: 30, blast: 2 }) }), S.obj("sphere", 1.4, 1.6, 0, 0.15, "Matte", { sim: look("liquid", "Milk", { detail: 24, area: 1.6, tall: 2 }) })], 0.7), r2 = await X.bakeScene(s2, null, {}); X.setTime(null); const a = await shot(s2); X.setTime(r2, 0.6); const w2 = new V.World("quick"); w2.sync(s2, null); const clouds = w2.simSmoke.size, wet = [...w2.nodes.values()].some((n) => n.node.material.userData.simLiquid); w2.dispose(); const b = await shot(s2); X.setTime(null); const c = await shot(s2);
      return { burning, out, objs: sc.objs.length, clouds, wet, drawn: differ(a.rgba, b.rgba), back: differ(a.rgba, c.rgba) };
    });
    assert.ok(r.burning >= 1 && r.burning <= 2, "lamps: " + r.burning); assert.strictEqual(r.out, 0); assert.strictEqual(r.objs, 2); assert.strictEqual(r.clouds, 1); assert.ok(r.wet); assert.ok(r.drawn > 100, "pixels: " + r.drawn); assert.strictEqual(r.back, 0);
  });
  await t("physics app: Cinema: a lamp shines through three sheets of clear water, and bright ground has no black dots", async () => {
    const r = await W(async () => {
      const { X, S, scene, look } = window.P, C = await import(new URL("./cinema.js", document.baseURI).href), sheet = (z) => S.obj("cube", 0, 0.75, z, 0.7, "Matte", { sx: 1.2, sz: 0.2, sim: look("liquid", "Water block", { area: 2.4, tall: 1.8, detail: 24, push: 0 }) });
      const sc = scene([S.obj("sphere", 0, 0.6, -1, 0.6, "Matte"), S.obj("light", 0, 0.8, 3, 0.25, "Matte", { col: "#FFFFFF", pow: 200, range: 14 }), sheet(0), sheet(0.8), sheet(1.6)], 0.1, { sky: "Night", ambPow: 10, cam: { yaw: 0, pitch: 55, dist: 4, fov: 40, tx: 0, ty: 0.6, tz: -1 } }), res = await X.bakeScene(sc, null, {});
      const look2 = async (s) => { const q = await C.renderCinema(s, s.cam, 96, 54, { quality: "draft", samples: 12 }); let v = 0, n = 0; q.ids.forEach((id, i) => { if (id === 0) { v += q.rgba[i * 4 + 1]; n++; } }); let dots = 0; for (let y = 1; y < 53; y++) for (let x = 1; x < 95; x++) { let edge = false; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) if (q.ids[(y + dy) * 96 + x + dx] !== q.ids[y * 96 + x]) edge = true; if (edge) continue;   /* an outline is half ball, half dark ground: dots there are chance */ const g = (dx, dy) => q.rgba[((y + dy) * 96 + x + dx) * 4 + 1], near = []; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) if (dx || dy) near.push(g(dx, dy)); near.sort((c, d) => c - d); if (g(0, 0) < near[2] * 0.4) dots++; } return { ball: Math.round(v / n), n, dots }; };
      X.setTime(res, 0); const wet = await look2(sc); X.setTime(null); const dry = await look2(Object.assign({}, sc, { objs: sc.objs.slice(0, 2) })); for (let k = 0; k < 3; k++) dry.dots += (await look2(Object.assign({}, sc, { objs: sc.objs.slice(0, 2) }))).dots;   // which pixels find no lamp is chance: four pictures together (0 to 2 dots; 30 and more without the fix)
     
      let changed = false; try { C.clearLiquid({ fragmentShader: "void main() {}" }); } catch (e) { changed = /path tracer has changed/.test(e.message); } return { wet, dry, changed };
    });
    console.log("   ", JSON.stringify(r)); assert.ok(r.dry.ball > 30, "lit"); assert.ok(r.wet.ball > r.dry.ball * 0.6, "through water"); assert.ok(r.dry.dots < 8, "black dots on lit ground: " + r.dry.dots); assert.ok(r.changed);
  });
  await t("physics app: Cinema's noise filter fills a pixel that found no lamp yet on ground in full light", async () => {
    const r = await W(async () => {   // the filter alone, on a made-up picture: even ground of brightness 3 with one black pixel. In a real render the dots come and go by chance
      const C = await import(new URL("./cinema.js", document.baseURI).href), T = await import("three"), g = C.renderer(), N = 33, at = (16 * N + 16) * 4, flat = (...c) => { const d = new Float32Array(N * N * 4); for (let i = 0; i < N * N; i++) d.set(c, i * 4); return d; }, tex = (d) => { const x = new T.DataTexture(d, N, N, T.RGBAFormat, T.FloatType); x.needsUpdate = true; return x; };
      const light = flat(3, 3, 3, 1); light.fill(0, at, at + 3); const rt = [0, 1].map(() => C.floatRT(N, N, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }));
      const q = C.pass(C.DENOISE, { src: { value: tex(light) }, guide: { value: tex(flat(5, 1, 0, 0)) }, nrm: { value: tex(flat(0.5, 1, 0.5, 1)) }, msk: { value: tex(flat(1, 0, 0, 1)) }, px: { value: new T.Vector2(1 / N, 1 / N) }, stepW: { value: 1 }, sig: { value: 0.35 } });
      for (let i = 0; i < 4; i++) { const u = q.material.uniforms; u.stepW.value = 1 << i; C.draw(g, q, rt[i % 2]); u.src.value = rt[i % 2].texture; }
      const o = new Float32Array(N * N * 4); g.readRenderTargetPixels(rt[1], 0, 0, N, N, o); rt.forEach((x) => x.dispose()); return { dot: o[at], beside: o[at + 8] };
    });
    console.log("   ", JSON.stringify(r)); assert.ok(r.beside > 2.5, "the ground keeps its brightness"); assert.ok(r.dot > 1.5, "the dot is filled in: " + r.dot);
  });
  await t("physics app: Cinema leaves nothing behind on the graphics card, picture after picture", async () => {
    const r = await W(async () => {
      const { S, scene } = window.P, C = await import(new URL("./cinema.js", document.baseURI).href), G = WebGL2RenderingContext.prototype, make = G.createTexture, drop = G.deleteTexture, live = new Set(), left = [];
      const sc = scene([S.obj("sphere", 0, 0.6, 0, 0.6, "Matte", { pat: "Marble" }), S.obj("light", 0, 2, 2, 0.25, "Matte", { col: "#FFFFFF", pow: 200, range: 14 })], 0.1, { sky: "Night", cam: { yaw: 0, pitch: 20, dist: 4, fov: 40, tx: 0, ty: 0.6, tz: 0 } });
      G.createTexture = function () { const x = make.call(this); live.add(x); return x; }; G.deleteTexture = function (x) { live.delete(x); return drop.call(this, x); };
      try { for (let i = 0; i < 4; i++) { await C.renderCinema(sc, sc.cam, 48, 32, { quality: "draft", samples: 1 }); left.push(live.size); } } finally { G.createTexture = make; G.deleteTexture = drop; } return left;
    });
    console.log("   ", JSON.stringify(r)); assert.ok(r[3] - r[0] <= 3, "textures left after each picture: " + r.join(", "));
  });
  await t("physics app: no script errors", () => assert.deepStrictEqual(errors, []));
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {}); if (failed) console.log("\n" + failed + " failed"); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
