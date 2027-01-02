"use strict";
// The real app, hidden, used like a person would: opening every kind of file, transparency, batch, watch, the Proof tab,
// and going on with the last piece after a restart. Needs Playwright (any version) and, on Linux, a screen:
//   xvfb-run -a node tests/ui-tests.js            APP="/path/to/Lab Studio.app/Contents/MacOS/Lab Studio" tests a built copy
//   SHOTS=dir also saves pictures of the window. ONLY=words runs only the checks with those words in their name.
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const { _electron } = require("playwright");
const ROOT = path.resolve(__dirname, ".."), PNG = require(path.join(ROOT, "src", "print.js")).png, { tiff } = require(path.join(ROOT, "src", "formats.js"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-studio-ui-")), at = (...p) => path.join(tmp, ...p), kept = at("data");
let failed = 0, app, p; const errors = [];

async function start() {
  const packed = process.env.APP, bin = packed || require(path.join(ROOT, "node_modules", "electron"));
  app = await _electron.launch({ executablePath: bin, args: (packed ? [] : [ROOT]).concat(process.platform === "linux" ? ["--no-sandbox"] : []), env: { ...process.env, LAB_HIDDEN: "1", LS_USERDATA: kept, LAB_DOCS: at("docs") } });
  p = await app.firstWindow(); p.on("pageerror", (e) => errors.push(e.message)); await p.waitForFunction(() => window.__ls && document.getElementById("undoBtn")); await p.evaluate(() => window.__ls.session.ready);
}
const text = () => p.evaluate(() => document.getElementById("led").className + "|" + document.getElementById("status").textContent);
const open = async (f) => { await p.evaluate(async (f) => { await window.__ls.openAny(f); await window.__ls.whenIdle(); }, f); return text(); };
const mode = (m) => p.evaluate((m) => window.__ls.setMode(m), m);
const save = (fmt, file) => p.evaluate(async ([fmt, file]) => { window.__ls.st.out.format = fmt; return window.__ls.plus.doExport(file); }, [fmt, file]);
// a pixel of a saved picture, read by the app itself
const pixel = (file, x, y) => p.evaluate(async ([f, x, y]) => { const bm = await createImageBitmap(new Blob([await require("electron").ipcRenderer.invoke("fs:read", f)])), c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext("2d"); g.drawImage(bm, 0, 0); return [...g.getImageData(x, y, 1, 1).data]; }, [file, x, y]);
const shot = async (n) => { if (process.env.SHOTS) { await new Promise((r) => setTimeout(r, 900)); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.invalidate()); await new Promise((r) => setTimeout(r, 200)); fs.mkdirSync(process.env.SHOTS, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOTS, n + ".png"), Buffer.from(await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString("base64")), "base64")); } };
const until = async (f, what) => { for (let i = 0; i < 150; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error("waited too long for " + what); };
async function t(name, f) { if (process.env.ONLY && !name.includes(process.env.ONLY)) return; try { await f(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e.stack || e.message)); } }

// a red disc on nothing
const W = 240, H = 180, disc = new Uint8Array(W * H * 4), flat = new Uint8Array(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, a = Math.max(0, Math.min(1, 70.5 - Math.hypot(x - W / 2, y - H / 2))); disc.set([220, 40, 30, Math.round(a * 255)], i * 4); flat.set([x, y, 90], i * 3); }
fs.mkdirSync(at("batch")); fs.mkdirSync(at("watch")); fs.mkdirSync(kept);
fs.writeFileSync(at("disc.png"), PNG(disc, W, H, 4)); { const on = new Uint8Array(W * H * 3); for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) on[i * 3 + c] = Math.round(disc[i * 4 + c] * disc[i * 4 + 3] / 255 + 200 * (1 - disc[i * 4 + 3] / 255)); fs.writeFileSync(at("flat-disc.png"), PNG(on, W, H, 3)); } fs.writeFileSync(at("flat.tif"), tiff(flat, W, H, 300)); fs.writeFileSync(at("batch", "a.png"), PNG(flat, W, H, 3)); fs.writeFileSync(at("batch", "a.tiff"), tiff(flat, W, H, 300)); fs.writeFileSync(at("batch", "bad.png"), "nope"); fs.writeFileSync(at("note.txt"), "x");
fs.writeFileSync(at("mark.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="red"/></svg>');

(async () => {
  await start(); await shot("1-empty");
  await t("the empty screen offers a sample; nothing to continue yet; no licence button", async () => {
    assert.deepStrictEqual(await p.evaluate(() => [document.getElementById("dropLast").hidden, document.getElementById("licenceBtn").hidden]), [true, true]);
    await p.evaluate(() => document.getElementById("dropSample").click()); await until(async () => /1800 x 1042/.test(await text()), "the sample");
  });
  await t("the menu has no Reload in a built app and its items press the buttons", async () => {
    const m = await app.evaluate(({ Menu, app }) => ({ packed: app.isPackaged, roles: Menu.getApplicationMenu().items.flatMap((i) => i.submenu.items.map((x) => x.role)) }));
    if (m.packed) assert.ok(!m.roles.includes("reload") && !m.roles.includes("toggledevtools"));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send("menu", "mode:print")); await until(() => p.evaluate(() => window.__ls.st.mode === "print"), "Print Lab"); await mode("effects");
  });
  await t("opens TIFF and SVG, and says plainly why something does not open", async () => {
    assert.match(await open(at("flat.tif")), /ok\|.*240 x 180/); assert.match(await open(at("mark.svg")), /ok\|.*2000 x 2000/);
    assert.match(await open(at("note.txt")), /err\|Could not open note\.txt: this type of file/); assert.match(await open(at("batch", "bad.png")), /err\|.*damaged/);
  });
  if (process.platform === "darwin") await t("opens HEIC and PSD on a Mac", async () => {
    const { execFileSync } = require("child_process");
    for (const k of ["heic", "psd"]) { execFileSync("/usr/bin/sips", ["-s", "format", k, at("flat.tif"), "--out", at("flat." + k)], { stdio: "ignore" }); assert.match(await open(at("flat." + k)), /ok\|.*240 x 180/, k); }
  });
  await t("transparent artwork stays transparent in PNG, WebP and TIFF, and can be put on white", async () => {
    await open(at("disc.png")); assert.ok(await p.evaluate(() => document.getElementById("view").classList.contains("clear"))); await shot("2-transparent");
    await save("png", at("o.png")); await save("webp", at("o.webp")); await save("tiff", at("o.tif")); await save("jpg", at("o.jpg"));
    assert.strictEqual((await pixel(at("o.png"), 2, 2))[3], 0); assert.strictEqual((await pixel(at("o.webp"), 2, 2))[3], 0); assert.strictEqual((await pixel(at("o.png"), 120, 90))[3], 255);
    assert.ok((await pixel(at("o.jpg"), 2, 2)).every((v) => v > 250));
    await open(at("o.tif")); assert.ok(await p.evaluate(() => window.__ls.st.img.clear), "the TIFF comes back transparent");
    await open(at("disc.png")); await p.evaluate(() => { window.__ls.st.out.clear = false; }); await save("png", at("w.png")); assert.deepStrictEqual(await pixel(at("w.png"), 2, 2), [255, 255, 255, 255]); await p.evaluate(() => { window.__ls.st.out.clear = true; });
  });
  await t("the background renderer gives the same picture as the window, for every tool", async () => {
    const bad = await p.evaluate(async () => {
      const L = window.__ls, Stack = require("path").resolve(__dirname, "..", "src", "stack.js"), S = require(Stack), T = require(Stack.replace("stack.js", "tools.js")), img = T.demoImage(160, 110), out = [];
      const was = L.st.fx; for (const tool of T.TOOLS) { L.st.fx = [S.step(tool.id, 1)]; const a = await L.renderFull(img), b = await S.render(L.st.fx, img, img, {}); if (Buffer.compare(Buffer.from(a.rgb), Buffer.from(b.rgb))) out.push(tool.name); } L.st.fx = was; return out;
    }); assert.deepStrictEqual(bad, []);
  });
  await t("batch keeps both of two files with one name, and names the file that failed", async () => {
    await p.evaluate(() => { window.__ls.st.out.format = "png"; }); assert.strictEqual(await p.evaluate((d) => window.__ls.doBatch(d), at("batch")), 2);
    assert.deepStrictEqual(fs.readdirSync(at("batch", "Lab Studio")).sort(), ["a-png-dithers-lab.png", "a-tiff-dithers-lab.png"]); assert.match(await text(), /2 of 3 saved.*Not saved: bad\.png/);
  });
  await t("the Proof tab: no batch, a clean stage, and a dropped picture opens in the last tab", async () => {
    await mode("print"); await mode("proof"); await shot("3-proof");
    assert.deepStrictEqual(await p.evaluate(() => ["batchBtn", "watchBtn", "moshBtn"].map((i) => document.getElementById(i).disabled).concat(document.getElementById("view").hidden)), [true, true, true, true]);
    assert.match(await text(), /Not recording/); await open(at("flat.tif")); assert.strictEqual(await p.evaluate(() => window.__ls.st.mode), "print"); await mode("effects");
  });
  await t("Play, then Stop: the frame you stopped on is the one shown and exported", async () => {
    await open(at("flat.tif")); await p.evaluate(async () => { const L = window.__ls; document.getElementById("mixRow").querySelector(".wave").click(); await L.whenIdle(); L.st.motion = { secs: 1, fps: 12 }; L.plus.buildTime(); L.st.out.format = "png"; });
    const r = await p.evaluate(async () => {
      const L = window.__ls, $ = (i) => document.getElementById(i), shot = () => $("view").toDataURL(); const first = shot();
      await L.plus.toggle(); while (+$("pos").value < 4) await new Promise((r) => requestAnimationFrame(r)); L.plus.stop(); await L.whenIdle();
      const pos = +$("pos").value, now = shot(); $("pos").value = pos; $("pos").dispatchEvent(new Event("input")); await L.whenIdle(); return { pos, kept: L.st.pos === pos, same: shot() === now, moved: now !== first };
    });
    assert.ok(r.pos >= 4 && r.kept && r.same && r.moved, JSON.stringify(r)); await p.evaluate(async () => { document.getElementById("mixRow").querySelector(".wave").click(); await window.__ls.whenIdle(); });
  });
  await t("Print Lab: the proof of a wide print with fine dots looks like the exported plates, and small prints stay quick", async () => {
    await p.evaluate(() => document.getElementById("dropSample").click()); await until(async () => /1800 x 1042/.test(await text()), "the sample"); await mode("print");
    const r = await p.evaluate(async () => {
      const L = window.__ls, path = require("path"), src = (f) => require(path.resolve(__dirname, "..", "src", f)), Print = src("print.js"), Raster = src("raster.js"), pr = L.st.print, was = { dpi: pr.dpi, lpi: pr.lpi, widthIn: pr.widthIn }, wide = async (o) => { Object.assign(pr, o); L.schedule(); await L.whenIdle(); return L.st.last; };
      const small = (await wide({ dpi: 600, lpi: 45, widthIn: 3 })).w, a = await wide({ widthIn: 12 }), full = Raster.resize(L.st.img.full, 7200, 4168);
      const b = await Print.run(full, { inks: pr.inks, paper: pr.paper, screen: pr.screen, lpi: 45, dpi: 600, scale: 1 });
      const tone = (rgb, w, h) => Raster.fit({ w, h, data: Raster.rgbToRgba(rgb, w, h) }, 150).data, x = tone(a.print.proofRGB, a.w, a.h), y = tone(b.proofRGB, 7200, 4168); let sum = 0; for (let i = 0; i < x.length; i++) sum += (x[i] - y[i]) ** 2;
      const off = Math.sqrt(sum / x.length); await wide(was); return { small, wide: a.w, off, same: x.length === y.length };
    }); await shot("7-print"); await mode("effects"); assert.ok(r.small <= 1100 && r.wide === 2700 && r.same && r.off < 2, JSON.stringify(r));
  });
  await t("a video gives the same pixels every time it is read, in the window and in the exported film", async () => {
    const bad = await p.evaluate(async (file) => {
      const Clip = require(require("path").resolve(__dirname, "..", "src", "clip.js")), bytes = new Uint8Array(await require("electron").ipcRenderer.invoke("fs:read", file)), c = await Clip.open(bytes, file), out = [];
      const all = async (max) => { const r = []; for await (const f of c.each(0, c.frames, max)) r.push(f); return r; }, first = await all(), same = (a, b) => !Buffer.compare(Buffer.from(a.data), Buffer.from(b.data));
      for (let k = 2; k < 5; k++) (await all()).forEach((f, i) => { if (!same(f, first[i])) out.push("reading " + k + " frame " + i); });
      if (!same(await c.frame(50), first[50])) out.push("one frame alone"); if (first.length !== 96 || first[0].w !== 256 || (await all(100))[0].w !== 100) out.push("size or count"); let n = 0;
      await Clip.save({ clip: c, from: 0, to: c.frames, fps: c.fps, format: "mp4", file: "x", write() {}, render: (img, i) => { n++; if (!same(img, first[i])) out.push("film frame " + i); return new Uint8ClampedArray(img.data); } }); if (n !== 96) out.push(n + " film frames");
      c.close(); return out.slice(0, 8);
    }, path.join(ROOT, "..", "mosh-lab", "tests", "clip.mp4")); assert.deepStrictEqual(bad, []);
  });
  // needs the models on disk (about 270 MB, src/models.js): LS_MODELS=folder
  if (process.env.LS_MODELS) await t("target: the main subject and a clicked object are cut out, and the PNG is transparent around them", async () => {
    await p.evaluate(() => document.getElementById("dropSample").click()); await until(async () => /1800 x 1042/.test(await text()), "the sample"); await open(at("flat-disc.png"));
    const look = (point) => p.evaluate(async (point) => { const L = window.__ls, S = require(require("path").resolve(__dirname, "..", "src", "stack.js")); L.st.fx = [S.step("chrometone", 0)]; L.st.fx[0].mask = { kind: "target", behind: "clear", grow: 0, feather: 0, ...(point ? { point } : {}) }; L.st.cur = 0; L.plus.sync(); L.schedule(); await L.whenIdle(); return document.getElementById("view").classList.contains("clear"); }, point);
    for (const point of [null, { x: 50, y: 50, at: 0 }]) { assert.ok(await look(point)); assert.match(await text(), /^led ok/); await save("png", at("cut.png")); assert.strictEqual((await pixel(at("cut.png"), 4, 4))[3], 0); assert.ok((await pixel(at("cut.png"), 120, 90))[3] > 250); }
    await p.evaluate(() => { const L = window.__ls; L.st.fx = [require(require("path").resolve(__dirname, "..", "src", "stack.js")).step("mobglow", 0)]; L.plus.sync(); });
  });
  await t("a 3D model opens and turns into eight views", async () => {
    await open(path.join(ROOT, "..", "worlds-brew-app", "characters", "pip.glb")); assert.match(await text(), /ok\|Pixel Lab.*8 frame/); await shot("6-model"); await mode("effects");
  });
  await t("watch: files that land together are all rendered", async () => {
    await p.evaluate((d) => window.__ls.toggleWatch(d), at("watch")); for (const n of ["one", "two", "three"]) fs.copyFileSync(at("disc.png"), at("watch", n + ".png"));
    await until(() => fs.existsSync(at("watch", "Lab Studio")) && fs.readdirSync(at("watch", "Lab Studio")).length === 3, "three renders"); await p.evaluate(() => window.__ls.toggleWatch());
  });
  await t("a long export can be stopped, and leaves no file", async () => {
    await p.evaluate(() => document.getElementById("dropSample").click()); await until(async () => /1800 x 1042/.test(await text()), "the sample");
    await p.evaluate(async (f) => { const L = window.__ls; L.st.fx = [require(require("path").resolve(__dirname, "..", "src", "stack.js")).step("paint-brew", 0)]; L.st.out.format = "png"; const run = L.plus.doExport(f); await new Promise((r) => setTimeout(r, 700)); if (!L.plus.exporting) throw new Error("not exporting"); await L.plus.doExport(); await run; }, at("stopped.png"));
    assert.match(await text(), /Export stopped/); assert.ok(!fs.existsSync(at("stopped.png")));
  });
  await t("after a restart, Continue brings back the picture, the stack and its settings", async () => {
    await open(at("disc.png")); const want = await p.evaluate(async () => { const L = window.__ls, S = require(require("path").resolve(__dirname, "..", "src", "stack.js")); L.st.fx = [S.step("crt-phaser", 2), Object.assign(S.step("mobglow", 3), { on: false })]; L.st.fx[0].blend.opacity = 63; L.st.tone.pre = { ...L.st.tone.pre, exposure: 20 }; L.st.print.lpi = 33; L.session.save(); return JSON.stringify([L.st.fx.map((s) => [s.tool, s.look, s.on, s.blend.opacity, s.P]), L.st.tone.pre.exposure, L.st.print.lpi]); });
    await app.close(); await start(); assert.match(await p.evaluate(() => document.getElementById("dropLast").textContent), /Continue disc\.png/); await shot("4-continue");
    await p.evaluate(async () => { await window.__ls.session.resume(); await window.__ls.whenIdle(); });
    assert.strictEqual(await p.evaluate(() => { const L = window.__ls; return JSON.stringify([L.st.fx.map((s) => [s.tool, s.look, s.on, s.blend.opacity, s.P]), L.st.tone.pre.exposure, L.st.print.lpi]); }), want); assert.strictEqual(await p.evaluate(() => window.__ls.st.img.name), "disc"); await shot("5-continued");
  });
  await t("no script errors on the way", () => assert.deepStrictEqual(errors, []));
  await app.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? "\n" + failed + " failed" : "\nall passed"); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); if (app) app.close(); process.exit(1); });
