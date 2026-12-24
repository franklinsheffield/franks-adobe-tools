"use strict";
// Material Lab (ML-14) desktop app: Electron main process. File dialogs, reads / writes and paths go over IPC.
const { app, BrowserWindow, ipcMain, dialog, shell, net, utilityProcess } = require("electron");
const path = require("path");
const fs = require("fs");

const IMAGES = [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }];
const IMG_RE = /\.(png|jpe?g|webp)$/i;
// without a usable graphics card, 3D is drawn in software (Chromium stopped doing that by itself; this window only ever loads our own pages)
app.commandLine.appendSwitch("enable-unsafe-swiftshader");
let win = null;
const Depth = require("./src/depth.js");
// a self-test never shows a window or a Dock icon, so it cannot take the keyboard from whoever is using the computer
const QUIET = !!(process.env.ML_SELFTEST || process.env.LAB_HIDDEN);   // LAB_HIDDEN=1: tests/lab-link-apps.js and shared-looks-apps.js on a computer in use
if (QUIET && process.platform === "darwin") { app.setActivationPolicy("accessory"); app.dock.hide(); }
if (process.env.ML_USERDATA) app.setPath("userData", process.env.ML_USERDATA);   // checks keep their saved looks apart

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 640, backgroundColor: "#000000", title: "Material Lab", show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  if (!QUIET) win.once("ready-to-show", () => win.show());
  // container / packaged-build check: ML_SELFTEST=<out.png> [ML_IMAGE=file] [ML_VIEW=maps|sphere|tile|albedo...] [ML_LOOK=Brick]
  // [ML_EXPORT=dir] [ML_TARGET=unreal] [ML_SET='{"source":{"mix":60}}'] [ML_DOCS=dir (stands in for Documents, for the Pixel Scape send)] saves a screenshot and quits
  if (process.env.ML_SELFTEST) win.webContents.once("did-finish-load", async () => {
    const log = [];
    win.webContents.on("console-message", (e) => log.push(e.level + " " + e.message));
    let ok = "no";
    try {
      ok = await win.webContents.executeJavaScript("window.__ml.selftest(" + JSON.stringify({ image: process.env.ML_IMAGE || "", view: process.env.ML_VIEW || "maps", look: process.env.ML_LOOK || "", exportDir: process.env.ML_EXPORT || "", target: process.env.ML_TARGET || "", docs: process.env.ML_DOCS || "", batchDir: process.env.ML_BATCH || "", state: process.env.ML_STATE || "", max: process.env.ML_MAX || "", set: process.env.ML_SET ? JSON.parse(process.env.ML_SET) : null }) + ")");
    } catch (e) { ok = "error " + e.message; }
    await new Promise((r) => setTimeout(r, 400));
    const img = await win.webContents.capturePage(undefined, { stayHidden: true });
    fs.writeFileSync(process.env.ML_SELFTEST, img.toPNG());
    fs.writeFileSync(process.env.ML_SELFTEST + ".txt", "ui " + ok + "\n" + log.join("\n") + "\n");
    app.quit();
  });
  win.on("closed", () => { win = null; });
}

ipcMain.handle("dlg:open", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: (o && o.title) || "Open photo", properties: ["openFile"], filters: (o && o.filters) || IMAGES });
  return r.canceled ? null : r.filePaths;
});
ipcMain.handle("dlg:save", async (e, o) => {
  const r = await dialog.showSaveDialog(win, { title: o.title || "Save", defaultPath: o.name || "", filters: o.filters });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle("dlg:dir", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: (o && o.title) || "Choose folder", properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("fs:read", (e, file) => fs.readFileSync(file));
ipcMain.handle("fs:write", (e, file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === "string" ? data : Buffer.from(data)); return true; });
ipcMain.handle("fs:images", (e, dir) => fs.readdirSync(dir).filter((f) => IMG_RE.test(f) && !f.startsWith(".")).sort().map((f) => path.join(dir, f)));
ipcMain.handle("app:userData", () => app.getPath("userData"));
ipcMain.handle("app:documents", () => process.env.LAB_DOCS || process.env.ML_USERDATA || app.getPath("documents"));   // checks never write to the real Documents
ipcMain.handle("app:version", () => app.getVersion());
ipcMain.handle("shell:show", (e, p) => { if (!QUIET) shell.showItemInFolder(p); return true; });

// AI depth: weights download once into the app's own data folder; the model runs in a separate process (src/depth-host.js)
let host = null, jobs = new Map(), nextJob = 1, installing = null;
function depthHost() {
  if (host) return host;
  const child = host = utilityProcess.fork(path.join(__dirname, "src", "depth-host.js"), [], { serviceName: "Material Lab AI depth" });
  child.on("message", ({ id, out, error }) => { const j = jobs.get(id); jobs.delete(id); if (j) error ? j.reject(new Error(error)) : j.resolve(out); });
  child.on("exit", () => { host = null; for (const j of jobs.values()) j.reject(new Error("AI depth stopped unexpectedly")); jobs.clear(); });
  return child;
}
ipcMain.handle("depth:run", async (e, input) => {
  const dir = process.env.ML_MODELS || path.join(app.getPath("userData"), "models");
  let last = -1;
  installing = installing || Depth.ensureModel(dir, (p) => { const now = Math.floor(p * 100); if (now !== last && !e.sender.isDestroyed()) { last = now; e.sender.send("depth:progress", p); } }, (url, o) => net.fetch(url, o)).finally(() => { installing = null; });
  const model = await installing;
  return new Promise((resolve, reject) => {
    const id = nextJob++, child = depthHost();
    const watchdog = setTimeout(() => child.kill(), 180000);   // the exit handler then reports it; the app never waits forever
    const done = (fn) => (v) => { clearTimeout(watchdog); fn(v); };
    jobs.set(id, { resolve: done(resolve), reject: done(reject) }); child.postMessage({ id, job: { model, ...input } });
  });
});

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
