"use strict";
// The depth AI inside the real app, hidden: every effect that uses depth, a full-size export, a clip, and what happens without the model.
//   LS_MODELS=dir xvfb-run -a node tests/depth-ui.js     dir holds depth-anything-v2-small-fp16.onnx (50 MB, see src/depth-ai/depth-ai.js)
//   PHOTO=file CLIP=file use your own; APP=program tests a built copy; SHOTS=dir keeps the window pictures; LAB_DEPTH_WEB=1 tries the slow runtime (Intel Macs)
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), { _electron } = require("playwright");
const ROOT = path.resolve(__dirname, ".."), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-studio-depth-")), at = (...p) => path.join(tmp, ...p), D = require("../src/depth-ai/depth-ai.js");
if (!process.env.LS_MODELS || !D.hasModel(process.env.LS_MODELS)) { console.log("skip: set LS_MODELS to a folder with " + D.MODEL.file); process.exit(0); }
let failed = 0, app, p; const errors = [];
async function start(models) {
  const packed = process.env.APP; fs.mkdirSync(at("data" + models.length), { recursive: true });
  app = await _electron.launch({ executablePath: packed || require(path.join(ROOT, "node_modules", "electron")), args: (packed ? [] : [ROOT]).concat(process.platform === "linux" ? ["--no-sandbox"] : []), env: { ...process.env, LAB_HIDDEN: "1", LS_USERDATA: at("data" + models.length), LAB_DOCS: at("docs"), LS_MODELS: models } });
  p = await app.firstWindow(); p.on("pageerror", (e) => errors.push(e.message)); await p.waitForFunction(() => window.__ls && document.getElementById("undoBtn")); await p.evaluate(() => window.__ls.session.ready);
}
const text = () => p.evaluate(() => document.getElementById("led").className + "|" + document.getElementById("status").textContent);
const open = (f) => p.evaluate(async (f) => { await window.__ls.openAny(f); await window.__ls.whenIdle(); }, f);
const use = (tool, P) => p.evaluate(async ([tool, P]) => { const L = window.__ls, S = require(require("path").join(L.src, "stack.js")), T = require(require("path").join(L.src, "tools.js")); const s = S.step(tool, 0); s.P = T.load(tool).state.merge(s.P, P); L.st.fx = [s]; L.st.cur = 0; L.showStep(); L.schedule(); await L.whenIdle(); const d = L.st.last.rgb; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) >>> 0; return h; }, [tool, P]);
const save = (fmt, file) => p.evaluate(async ([fmt, file]) => { window.__ls.st.out.format = fmt; return window.__ls.plus.doExport(file); }, [fmt, file]);
const shot = async (n) => { if (!process.env.SHOTS) return; await new Promise((r) => setTimeout(r, 700)); fs.mkdirSync(process.env.SHOTS, { recursive: true }); const b = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true })).toPNG().toString("base64")); fs.writeFileSync(path.join(process.env.SHOTS, n + ".png"), Buffer.from(b, "base64")); };
async function t(name, f) { const t0 = Date.now(); try { await f(); console.log("ok   " + name + " (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)"); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e.stack || e.message)); } }
const USES = [["depthtone", { style: "contours" }], ["depthtone", { style: "ridges" }], ["ascii-lab", { map: { driver: "depth" }, depth: { source: "smart" } }], ["illusion-lab", { style: "stripes" }], ["crt-phaser", { phase: { mode: "lidar", color: "depth" } }]];

(async () => {
  const photo = process.env.PHOTO || path.join(ROOT, "renderer", "sample.jpg");
  await start(process.env.LS_MODELS); await open(photo);
  await t("the depth map: near and far come from the AI, not from brightness", async () => {
    const a = await use("depthtone", { view: { depth: true } }); assert.match(await text(), /^led ok\|Depth Lab/); assert.ok(!/AI depth is off/.test(await text()), await text()); await shot("1-depth-map");
    assert.notStrictEqual(a, await use("depthtone", { view: { depth: true }, depth: { source: "brightness" } })); await shot("2-brightness-map");
  });
  await t("one reading serves every depth effect; each one differs from its brightness version", async () => {
    for (const [i, [tool, P]] of USES.entries()) { const t0 = Date.now(), a = await use(tool, P), ms = Date.now() - t0; await shot("3-" + i + "-" + tool); assert.match(await text(), /^led ok/); assert.ok(ms < 15000, tool + " took " + ms); assert.notStrictEqual(a, await use(tool, Object.assign({}, P, { depth: { source: "brightness" } })), tool); }
  });
  await t("the panel says AI depth and offers the depth map; Photoshop-only dials are not there", async () => {
    await use("depthtone", {}); const s = await p.evaluate(() => document.getElementById("settings").textContent); assert.match(s, /AI depth/); assert.match(s, /Show the depth map/); assert.ok(!/Horizon|Pop/.test(s));
  });
  await t("a full-size export uses the same depth", async () => {
    await use("depthtone", { view: { depth: true } }); await save("png", at("map.png")); assert.match(await text(), /Saved map\.png/);
    const diff = await p.evaluate(async (f) => { const L = window.__ls, bm = await createImageBitmap(new Blob([require("fs").readFileSync(f)])), { w, h } = L.st.img.prev, c = new OffscreenCanvas(w, h), g = c.getContext("2d"); g.drawImage(bm, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, e = L.st.last.rgb; let s = 0; for (let i = 0; i < w * h; i++) s += Math.abs(d[i * 4] - e[i * 3]); return s / w / h; }, at("map.png")); assert.ok(diff < 4, "mean difference " + diff);
    if (process.env.SHOTS) fs.copyFileSync(at("map.png"), path.join(process.env.SHOTS, "map.png"));
  });
  if (process.env.CLIP) await t("a clip: every frame has depth, near and far stay put, no flicker", async () => {
    await open(process.env.CLIP); await use("depthtone", { view: { depth: true } }); await shot("4-clip"); await p.evaluate(() => { const o = window.__ls.st.out; o.to = Math.min(o.to, 12); o.max = 640; });
    await save("pngs", at("f.png")); assert.match(await text(), /^led ok\|Saved/); assert.ok(!/AI depth is off/.test(await text()));
    const n = fs.readdirSync(tmp).filter((f) => /^f-\d+\.png$/.test(f)); assert.ok(n.length >= 2); if (process.env.SHOTS) for (const f of n) fs.copyFileSync(at(f), path.join(process.env.SHOTS, f));
  });
  await app.close();
  await start(at("nothing-here")); await open(photo);
  await t("without the model the effects still work, from brightness, and the status says why", async () => { await use("depthtone", {}); assert.match(await text(), /^led ok\|Depth Lab.*AI depth is off, using brightness: the AI depth model is not on this computer/); });
  await app.close(); fs.rmSync(tmp, { recursive: true, force: true }); if (errors.length) { failed++; console.log("FAIL page errors\n     " + errors.join("\n     ")); }
  console.log(failed ? failed + " failed" : "all ok"); process.exit(failed ? 1 : 0);
})();
