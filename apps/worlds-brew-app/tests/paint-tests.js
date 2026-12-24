#!/usr/bin/env node
"use strict";
// Pixel Scape: painting on models, in the real app (Electron). node tests/paint-tests.js   (Linux: runs under xvfb-run when there is no display)
// Halves can run side by side: PART=1 and PART=2. ONLY="part of a name" runs the matching tests alone.
// The paint engine itself is tested in the repo root: TEST_ONLY="Texture painting" node tests/run.js
const path = require("path"), fs = require("fs"), os = require("os"), assert = require("assert");
const APP = path.resolve(__dirname, "..");
if (!/createTexPaint/.test(fs.readFileSync(path.join(APP, "renderer/app.js"), "utf8"))) { console.log("skip painting in the app: app.js doesn't use renderer/texpaint.js yet"); process.exit(0); }
if (process.platform === "linux" && !process.env.DISPLAY) process.exit(require("child_process").spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1300x900x24", process.execPath, __filename], { stdio: "inherit" }).status || 0);
let failed = 0, at = 0; const { ONLY, PART } = process.env;
const t = async (name, fn) => { const half = at++ < 4 ? "1" : "2"; if ((ONLY && !name.includes(ONLY)) || (PART && PART !== half)) return; try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + String(e.stack || e)); } };

(async () => {
  const app = await require("playwright")._electron.launch({ executablePath: require(path.join(APP, "node_modules/electron")), args: [APP, "--no-sandbox"].concat(process.platform === "linux" ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []) });
  const win = await app.firstWindow(), errors = [], W = (fn, a) => win.evaluate(fn, a);
  win.on("pageerror", (e) => errors.push(e.message)); win.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1100, 760));
  await win.waitForFunction(() => !!window.__wb && !!window.__wb.TP(), null, { timeout: 60000 });
  await W(() => {
    const w = window.__wb, c = document.getElementById("vp"); c.setPointerCapture = () => {}; w.newSphere = () => { w.loadScene(w.S.loadPreset("Chrome Garden")); w.st.scene.objs = []; w.addThing("shape:sphere", { x: 1, y: 0, z: -1 }); w.st.sel.ry = 40; w.CT.frame(w.st.scene, w.st.sel); w.TP().tp.px = 512; w.TP().tp.tool = "paint"; w.TP().tp.flow = 100; w.changed("val"); w.TP().enter(); };
    w.ev = (type, x, y, o) => { const r = c.getBoundingClientRect(); return c.dispatchEvent(new PointerEvent(type, Object.assign({ clientX: x, clientY: y, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true }, o))); };
    w.mid = (o) => { w.vp.draw(); return w.vp.project(o.x, o.y, o.z); };
    w.drag = (dx, dy, o) => { const p = w.mid(w.st.sel); w.ev("pointerdown", p.x - dx, p.y - dy, o); for (let i = -4; i <= 5; i++) w.ev("pointermove", p.x + dx * i / 5, p.y + dy * i / 5, o); w.ev("pointerup", p.x + dx, p.y + dy, o); };
    w.painted = () => { const L = w.TP().layerOf(); if (!L) return 0; let n = 0; for (let i = 3; i < L.img.d.length; i += 4) if (L.img.d[i] > 20) n++; return n; };
    w.pixel = (x, y) => { const v = w.vp, g = v.renderer.getContext(), r = c.getBoundingClientRect(), p = new Uint8Array(4); v.draw(); g.readPixels(Math.round((x - r.left) / r.width * c.width), Math.round((1 - (y - r.top) / r.height) * c.height), 1, 1, g.RGBA, g.UNSIGNED_BYTE, p); return [...p]; };
  });

  await t("the first stroke unwraps the shape, adds a paint layer and shows under the pointer; one undo takes it all back, redo returns it", async () => {
    const r = await W(() => { const w = window.__wb; w.newSphere(); w.TP().tp.colour = "#20E040"; w.TP().tp.flow = 100; const p = w.mid(w.st.sel), a = w.pixel(p.x, p.y); w.st.view.camLock = false; const yaw = w.st.scene.cam.yaw; w.drag(40, 10);
      const o = w.st.sel, b = w.pixel(p.x, p.y), n = w.painted(), out = { a, b, n, type: o.type, wrap: o.layers[0].wrap, yaw: w.st.scene.cam.yaw - yaw, gizmo: !!w.vp.tc.object }; w.undoT = document; return out; });
    assert.strictEqual(r.type, "mesh"); assert.strictEqual(r.wrap, "UV"); assert.ok(r.n > 1000, "painted dots " + r.n); assert.strictEqual(r.yaw, 0, "the camera stays"); assert.ok(!r.gizmo, "no move handles while painting");
    assert.ok(r.b[1] - r.b[0] > r.a[1] - r.a[0] + 40, "greener under the brush: " + r.a + " -> " + r.b);
    await win.locator("#top [role=button]", { hasText: "Undo" }).click(); assert.strictEqual(await W(() => window.__wb.st.scene.objs[0].type), "sphere");
    await win.locator("#top [role=button]", { hasText: "Redo" }).click(); assert.strictEqual(await W(() => window.__wb.painted()), r.n);
  });
  await t("a second stroke undoes on its own, in the picture and on the screen", async () => {
    const r = await W(() => { const w = window.__wb, L0 = w.TP().layerOf().img.d.slice(), p = w.mid(w.st.sel), a = w.pixel(p.x, p.y - 45); w.TP().tp.colour = "#E020E0"; const c0 = p; w.ev("pointerdown", c0.x, c0.y - 45); w.ev("pointerup", c0.x, c0.y - 45); const b = w.pixel(p.x, p.y - 45);
      [...document.querySelectorAll("#top [role=button]")].find((n) => /undo/i.test(n.textContent) || /Undo/.test(n.__pxStr || "")).click(); const c = w.pixel(p.x, p.y - 45), d = w.TP().layerOf().img.d; return { a, b, c, same: d.every((x, i) => x === L0[i]) }; });
    assert.ok(Math.abs(r.b[0] - r.a[0]) + Math.abs(r.b[1] - r.a[1]) > 30, "the stroke shows " + r.a + " -> " + r.b); assert.ok(r.same, "the picture is back"); assert.deepStrictEqual(r.c, r.a, "the screen is back");
  });
  await t("a stroke shows before the button is released (only the changed square goes to the graphics card)", async () => {
    const r = await W(async () => { const w = window.__wb; w.newSphere(); w.TP().tp.colour = "#20E040"; w.drag(30, 0); w.vp.draw(); const p = w.mid(w.st.sel), a = w.pixel(p.x, p.y + 50); w.ev("pointerdown", p.x - 5, p.y + 50); w.ev("pointermove", p.x + 5, p.y + 50); await new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))); const b = w.pixel(p.x, p.y + 50); w.ev("pointerup", p.x + 5, p.y + 50); return { a, b, c: w.pixel(p.x, p.y + 50) }; });
    assert.ok(r.b[1] - r.b[0] > r.a[1] - r.a[0] + 40, r.a + " -> " + r.b); r.b.forEach((x, i) => assert.ok(Math.abs(x - r.c[i]) <= 3, "same after the full upload: " + r.b + " / " + r.c));
  });
  await t("fill, erase, raise, pick and the logo stamp work from the view", async () => {
    const r = await W(() => { const w = window.__wb, T = w.TP(), tp = T.tp, out = {}; w.newSphere(); const p = w.mid(w.st.sel), click = (dx, dy) => { w.ev("pointerdown", p.x + dx, p.y + dy); w.ev("pointerup", p.x + dx, p.y + dy); };
      tp.colour = "#3060C0"; tp.metal = 1; tp.rough = 0.2; tp.tool = "fill"; tp.region = "all"; click(0, 0); out.fill = w.painted() / (512 * 512);
      tp.tool = "erase"; click(0, 0); out.erased = w.painted() / (512 * 512); tp.tool = "raise"; tp.amount = 60; const E = T.layerOf().pbr.d, sum = () => { let s = 0; for (let i = 0; i < E.length; i += 4) if (E[i] > 129) s++; return s; }; click(22, 0); out.raised = sum();
      tp.colour = "#FFFFFF"; tp.tool = "pick"; click(0, -30); out.picked = tp.colour; out.metal = tp.metal; out.tool = tp.tool;
      const d = new Uint8Array(32 * 16 * 4); for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 3] = 255; } const rev = T.layerOf().rev; T.setLogo({ w: 32, h: 16, d, name: "Red" }); w.ev("pointermove", p.x, p.y, { buttons: 0 }); out.ghost = document.querySelector(".wbstamp").style.display; click(0, 0); const D = T.layerOf().img.d; let n = 0; for (let i = 0; i < D.length; i += 4) if (D[i] > 250 && D[i + 1] < 10 && D[i + 3] > 200) n++; out.logo = n; out.rev = T.layerOf().rev !== rev; tp.tool = "paint"; return out; });
    assert.ok(r.fill > 0.3, "filled " + r.fill); assert.ok(r.erased < r.fill - 0.0005, "erased " + r.erased); assert.ok(r.raised > 50, "raised " + r.raised);
    assert.strictEqual(r.picked, "#3060C0"); assert.strictEqual(r.metal, 1); assert.strictEqual(r.tool, "paint"); assert.strictEqual(r.ghost, "block"); assert.ok(r.logo > 300, "logo dots " + r.logo); assert.ok(r.rev);
  });
  await t("a duplicate keeps its own paint, a saved scene and a saved surface preset bring the paint back", async () => {
    const r = await W(() => { const w = window.__wb; w.newSphere(); w.drag(30, -20); const a = w.st.sel, b = w.ED.duplicate(w.st.scene, a); b.x += 8; w.st.sel = b; w.changed("sel"); const n0 = w.painted(), before = a.layers[0].img.d.slice(); w.CT.frame(w.st.scene, b); w.TP().tp.colour = "#FFFF00"; w.drag(30, 5);
      const j = w.S.fromJSON(w.S.toJSON(w.st.scene)), A = b.layers[0], B = j.objs[j.objs.length - 1].layers[0], eq = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]), u = w.S.unpackLayer(JSON.parse(JSON.stringify(w.S.packLayer(A))));
      return { own: b.layers[0].img !== a.layers[0].img, kept: eq(before, a.layers[0].img.d), saved: eq(A.img.d, B.img.d) && eq(A.pbr.d, B.pbr.d), preset: eq(u.img.d, A.img.d) && eq(u.pbr.d, A.pbr.d), n0 }; });
    assert.ok(r.n0 > 0); assert.ok(r.own, "own pictures"); assert.ok(r.kept, "the first one is untouched"); assert.ok(r.saved, "scene file"); assert.ok(r.preset, "preset");
  });
  await t("Alt-drag still orbits, P and Esc switch painting on and off, [ ] change the size", async () => {
    const r = await W(() => { const w = window.__wb; w.newSphere(); w.drag(20, 0); const k = (key) => document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })), y = w.st.scene.cam.yaw, rev = w.TP().layerOf().rev; w.drag(40, 0, { altKey: true }); const out = { turned: w.st.scene.cam.yaw !== y, same: w.TP().layerOf().rev === rev }; const s = w.TP().tp.size; k("]"); out.bigger = w.TP().tp.size > s; k("Escape"); out.off = w.st.view.gizmo; out.sel = !!w.st.sel.layers; k("p"); out.on = w.st.view.gizmo; return out; });
    assert.deepStrictEqual(r, { turned: true, same: true, bigger: true, off: "move", sel: true, on: "paint" });
  });
  await t("built-in materials paint; the four pictures export", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "paint-"));
    const r = await W(async (dir) => { const w = window.__wb, T = w.TP(), id = [...document.querySelectorAll("[data-key='tp.mat'] option")].map((o) => o.value).find((v) => v.startsWith("b:")); await T.useMat(id); w.newSphere(); w.drag(40, 0); const D = T.layerOf().img.d, set = new Set(); for (let i = 0; i < D.length; i += 4) if (D[i + 3] > 200) set.add(D[i] * 65536 + D[i + 1] * 256 + D[i + 2]); const f = await T.exportTo(dir); await T.useMat(""); return { colours: set.size, f, id }; }, dir);
    assert.ok(r.colours > 20, r.id + " colours " + r.colours); assert.strictEqual(r.f.length, 4); r.f.forEach((f) => assert.ok(fs.statSync(f).size > 200, f));
    fs.rmSync(dir, { recursive: true });
  });
  await t("GPU render and Cinema render show the paint, and every paint control has help text", async () => {
    const r = await W(async () => { const w = window.__wb, T = w.TP(); w.newSphere(); const red = (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > d[i] * 1.5 && d[i + 1] > d[i + 2] * 1.5 && d[i + 1] > 50) n++; return n / (d.length / 4); };
      const shot = async (engine) => { w.st.out.engine = engine; w.st.out.quality = "draft"; w.st.out.samples = 4; w.st.out.w = 96; w.st.out.h = 54; await w.commands().find((c) => c.label === "Render PNG").run(); const im = document.getElementById("shotimg"); await im.decode().catch(() => {}); const c = document.createElement("canvas"); c.width = 96; c.height = 54; c.getContext("2d").drawImage(im, 0, 0, 96, 54); document.getElementById("shot").hidden = true; return red(c); };
      const g0 = await shot("gpu"); T.tp.colour = "#10F020"; T.tp.metal = 0; T.tp.rough = 0.9; T.tp.tool = "fill"; T.tp.region = "all"; const p = w.mid(w.st.sel); w.ev("pointerdown", p.x, p.y); w.ev("pointerup", p.x, p.y); T.tp.tool = "paint"; const g1 = await shot("gpu"), c1 = await shot("cinema"); w.st.out.engine = "gpu";
      return { g0, g1, c1, miss: T.ui.help.missing().map((m) => m.key), s: document.querySelector(".status").textContent }; });
    assert.ok(r.g1 > r.g0 + 0.01, "GPU " + r.g0 + " -> " + r.g1); assert.ok(r.c1 > r.g0 + 0.01, "Cinema " + r.c1 + " " + r.s); assert.deepStrictEqual(r.miss, []);
  });
  assert.deepStrictEqual(errors, [], "script errors"); console.log(failed ? failed + " failed" : "all passed");
  app.process().kill("SIGKILL"); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
