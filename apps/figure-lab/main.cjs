"use strict";
// Figure Lab (FL-12) desktop app: Electron main process.
// One window. File dialogs, file reads / writes and the free AI Sculpt calls (Hugging Face Spaces) run here.
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");

// Another program can ask for a finished character without a window: figure-lab --job=<job.json>
// The job: { front, side, back } or { sheet } (picture files), engine "local" | "turnaround" | "inflate" (or model: a .glb already
// sculpted from the pictures), quality "fast" | "best", clean, hands, name, out (.glb to write). Progress goes to stdout, one JSON
// line each: { status }, then { ok: true, out, bones, triangles } or { ok: false, error }. The Blender add-on in blender/ uses this.
const jobFile = (process.argv.find((a) => a.startsWith("--job=")) || "").slice(6);
if (jobFile && process.platform === "darwin") app.setActivationPolicy("prohibited"); // no Dock icon, and the focus stays where it is
if (jobFile) app.setPath("userData", path.join(path.dirname(path.resolve(jobFile)), "figure-lab-data")); // its own data next to the job, so it can run beside an open Figure Lab
const say = (o) => { if (jobFile) process.stdout.write(JSON.stringify(o) + "\n"); };
async function runJob() {
  let r;
  try {
    const job = JSON.parse(fs.readFileSync(jobFile, "utf8"));
    say({ status: "Reading the drawings" });
    r = await win.webContents.executeJavaScript("window.__fl.job(" + JSON.stringify(job) + ")");
  } catch (e) { r = { ok: false, error: e.message }; }
  say(r); app.exit(r.ok ? 0 : 1);
}

let win = null;
// LAB_HIDDEN=1 (checks on a computer in use): no window, no Dock icon, the keyboard stays with the person
const QUIET = !!process.env.LAB_HIDDEN;
if (QUIET && !jobFile && process.platform === "darwin") { app.setActivationPolicy("accessory"); app.dock.hide(); }
function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 680, backgroundColor: "#000000", title: "Figure Lab", show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  if (jobFile) win.webContents.once("did-finish-load", runJob);
  else if (!QUIET) win.once("ready-to-show", () => win.show());
  // container / packaged-build check: FL_SELFTEST=<out.png> [FL_TAB=draw|build|motion] [FL_ENGINE=inflate|turnaround]
  // [FL_LOOK=solid|glow|bones|hidden] [FL_CLIP=walk] [FL_TIME=0.3] [FL_EXPORT=<dir>] [FL_DOCS=<Documents folder to send to Pixel Scape in>] [FL_IMAGE=<photo>] [FL_SHEET=<sheet> FL_CHECK=1] [FL_CLEAN=1 FL_CLEANSYM=both] saves a screenshot and quits
  if (process.env.FL_SELFTEST) win.webContents.once("did-finish-load", async () => {
    const log = [];
    win.webContents.on("console-message", (e, level, message) => log.push(level + " " + (message || (e && e.message))));
    let ok = "no";
    const o = {}; for (const k of ["TAB", "ENGINE", "LOOK", "CLIP", "TIME", "EXPORT", "IMAGE", "VIEW", "PUPPET", "AIGLB", "SHEET", "CHECK", "CLEAN", "CLEANSYM", "AIPANEL", "HANDS", "FACE", "DOCS"]) o[k.toLowerCase()] = process.env["FL_" + k] || "";
    try { ok = await win.webContents.executeJavaScript("window.__fl.selftest(" + JSON.stringify(o) + ")"); } catch (e) { ok = "error " + e.message; }
    await new Promise((r) => setTimeout(r, 500));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(process.env.FL_SELFTEST, img.toPNG());
    fs.writeFileSync(process.env.FL_SELFTEST + ".txt", "ui " + ok + "\n" + log.join("\n") + "\n");
    app.quit();
  });
  win.on("closed", () => { win = null; });
}

const IMAGES = [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }];
ipcMain.handle("dlg:open", async (e, o = {}) => {
  const r = await dialog.showOpenDialog(win, { title: o.title || "Open", properties: ["openFile"].concat(o.multi ? ["multiSelections"] : []), filters: o.filters || IMAGES });
  return r.canceled ? null : r.filePaths;
});
ipcMain.handle("dlg:save", async (e, o = {}) => {
  const r = await dialog.showSaveDialog(win, { title: o.title || "Save", defaultPath: o.name || "", filters: o.filters || [] });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle("fs:read", (e, file) => fs.readFileSync(file));
ipcMain.handle("fs:write", (e, file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === "string" ? data : Buffer.from(data)); return true; });
ipcMain.handle("app:documents", () => process.env.LAB_DOCS || app.getPath("documents"));
ipcMain.handle("app:version", () => app.getVersion());
ipcMain.handle("shell:show", (e, p) => { if (!QUIET) shell.showItemInFolder(p); return true; });
ipcMain.handle("shell:open", (e, url) => { if (!QUIET && /^https:\/\//.test(url)) shell.openExternal(url); return true; });

// free AI Sculpt: images -> GLB bytes, with status messages back to the page
ipcMain.handle("ai:sculpt", async (e, req) => {
  const ai = await import(pathToFileURL(path.join(__dirname, "src", "ai.js")).href);
  try {
    const r = await ai.sculpt({ ...req, images: req.images.map((im) => ({ view: im.view, bytes: new Uint8Array(im.bytes) })), onStatus: (s) => { e.sender.send("ai:status", s); say({ status: s }); } });
    return { ok: true, glb: r.glb };
  } catch (err) { return { ok: false, error: ai.explain(err) }; }
});

// Local AI: free models on this computer (local-ai/sculpt.py, installed by local-ai/install.sh)
const localScript = () => { const p = path.join(__dirname, "local-ai", "sculpt.py"); return fs.existsSync(p) ? p : path.join(process.resourcesPath || "", "local-ai", "sculpt.py"); };
ipcMain.handle("ai:local-status", async () => (await import(pathToFileURL(path.join(__dirname, "src", "local.js")).href)).status());
ipcMain.handle("ai:local", async (e, req) => {
  const L = await import(pathToFileURL(path.join(__dirname, "src", "local.js")).href);
  try {
    const r = await L.sculptLocal({ model: req.model, opts: req.opts || {}, script: localScript(), images: req.images.map((im) => ({ view: im.view, bytes: new Uint8Array(im.bytes) })), onStatus: (s) => { e.sender.send("ai:status", s); say({ status: s }); } });
    return { ok: true, glb: r.glb, seconds: r.seconds };
  } catch (err) { return { ok: false, error: err.message }; }
});

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
