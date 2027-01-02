"use strict";
// Lab Studio (LS-11) desktop app: Electron main process.
// One window; file dialogs, file reads / writes and folder watching for the renderer go over IPC.
const { app, BrowserWindow, Menu, ipcMain, dialog, net, screen, shell, utilityProcess } = require("electron");
const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");
const { watchFolder } = require("./src/folder-watch.js");
const Files = require("./src/files.js"), { template } = require("./src/menu.js");

const IMAGES = [{ name: "Images", extensions: Files.pictures(process.platform) }];
let win = null;
// a self-test never shows a window or a Dock icon, so it cannot take the keyboard from whoever is using the computer
// without a usable graphics card, 3D is drawn in software (Chromium stopped doing that by itself; this window only ever loads our own pages)
app.commandLine.appendSwitch("enable-unsafe-swiftshader");
const QUIET = !!(process.env.LS_SELFTEST || process.env.LAB_HIDDEN);   // LAB_HIDDEN=1: tests/lab-link-apps.js and shared-looks-apps.js on a computer in use
if (QUIET && process.platform === "darwin") { app.setActivationPolicy("accessory"); app.dock.hide(); }
if (process.env.LS_USERDATA) app.setPath("userData", process.env.LS_USERDATA);   // checks keep their saved looks apart

// ---------- small things kept between launches: window place, recent files ----------
const prefsFile = () => path.join(app.getPath("userData"), "window.json");
let prefs = null;
function readPrefs() { try { prefs = JSON.parse(fs.readFileSync(prefsFile(), "utf8")); } catch (e) { /* first launch, or damaged */ } if (!prefs || typeof prefs !== "object") prefs = {}; if (!Array.isArray(prefs.recent)) prefs.recent = []; }
function savePrefs() { try { fs.mkdirSync(app.getPath("userData"), { recursive: true }); fs.writeFileSync(prefsFile(), JSON.stringify(prefs)); } catch (e) { /* not worth stopping for */ } }
// the last window place, if it is still on a screen that is plugged in
function lastPlace() {
  const b = prefs.bounds; if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return {};
  const on = screen.getAllDisplays().some(({ workArea: a }) => b.x + b.width > a.x + 100 && b.x < a.x + a.width - 100 && b.y >= a.y - 10 && b.y < a.y + a.height - 100);
  return on ? b : { width: b.width, height: b.height };
}
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate(template({
    mac: process.platform === "darwin", name: app.name, dev: !app.isPackaged, recent: prefs.recent,
    send: (id) => { if (win) win.webContents.send("menu", id); }, openRecent: openFile, clearRecent: () => { prefs.recent = []; savePrefs(); buildMenu(); }
  })));
}
// a file from the Dock, "Open with", the command line or the recent list
let waiting = null, up = false;
function openFile(file) { if (win && up) { if (!QUIET) { if (win.isMinimized()) win.restore(); win.focus(); } win.webContents.send("open:file", file); } else { waiting = file; if (!win && app.isReady()) createWindow(); } }
const fileArg = (argv) => argv.slice(1).find((a) => !a.startsWith("-") && [].concat(Files.pictures(process.platform), Files.CLIPS, Files.MODELS).includes(Files.ext(a)) && fs.existsSync(a));

// ---------- cut-out and depth models: downloaded once into the app's own data folder, run in their own process (src/ai-host.js) ----------
const Models = require("./src/models.js");
const modelDir = () => process.env.LS_MODELS || path.join(app.getPath("userData"), "models");
let aiHost = null, aiJobs = new Map(), aiNext = 1, aiGetting = new Map();
function aiProcess() {
  if (aiHost) return aiHost;
  const child = aiHost = utilityProcess.fork(path.join(__dirname, "src", "ai-host.js"), [], { serviceName: "Lab Studio target finder" });
  child.on("message", ({ id, out, error }) => { const j = aiJobs.get(id); aiJobs.delete(id); if (j) error ? j.no(new Error(error)) : j.ok(out); });
  child.on("exit", () => { aiHost = null; const open = aiJobs; aiJobs = new Map(); for (const j of open.values()) j.no(new Error("the target finder stopped unexpectedly")); });
  return child;
}
ipcMain.handle("ai:has", (e, ids) => ids.every((id) => Models.has(modelDir(), id)));
ipcMain.handle("ai:run", async (e, { model, inputs, first }) => {
  if (!aiGetting.has(model)) {
    let last = -1; const tell = (p, m) => { const now = Math.floor(p * 100); if (now !== last && !e.sender.isDestroyed()) { last = now; e.sender.send("ai:progress", { name: m.name, percent: now, mb: Math.round(m.bytes / 1e6) }); } };
    aiGetting.set(model, Models.ensure(modelDir(), model, tell, (url, o) => net.fetch(url, o)).finally(() => aiGetting.delete(model)));
  }
  const file = await aiGetting.get(model), id = aiNext++, child = aiProcess();
  return new Promise((ok, no) => {
    const watchdog = setTimeout(() => child.kill(), 300000), done = (fn) => (v) => { clearTimeout(watchdog); fn(v); };   // the window never waits forever
    aiJobs.set(id, { ok: done(ok), no: done(no) }); child.postMessage({ id, job: { file, inputs, first } });
  });
});
ipcMain.handle("app:up", () => { up = true; const f = waiting; waiting = null; return f; });
ipcMain.handle("app:recent", (e, file) => { prefs.recent = [file].concat(prefs.recent.filter((f) => f !== file)).slice(0, 10); savePrefs(); buildMenu(); });
let working = "";   // what would be lost by closing now, set by the window
ipcMain.handle("app:working", (e, what) => { working = what || ""; });

function createWindow() {
  up = false;
  win = new BrowserWindow({
    width: 1440, height: 900, ...lastPlace(), minWidth: 1000, minHeight: 640, backgroundColor: "#000000", title: "Lab Studio", show: false,
    webPreferences: { nodeIntegration: true, nodeIntegrationInWorker: true, contextIsolation: false, sandbox: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  if (!QUIET) win.once("ready-to-show", () => win.show());
  // packaged-build / container check: LS_SELFTEST=<out.png> [LS_IMAGE=<file>] [LS_MODE=print|pixel] [LS_MODEL=<glb>] saves a screenshot and quits
  if (process.env.LS_SELFTEST) win.webContents.once("did-finish-load", async () => {
    const log = [];
    win.webContents.on("console-message", (e) => log.push(e.level + " " + e.message));
    let ok = "no";
    try {
      ok = await win.webContents.executeJavaScript("window.__ls.selftest(" + JSON.stringify({ image: process.env.LS_IMAGE || "", mode: process.env.LS_MODE || "effects", print: process.env.LS_PRINT || "", model: process.env.LS_MODEL || "", m3: process.env.LS_M3 || "", tool: process.env.LS_TOOL || "", look: process.env.LS_LOOK || "", exportDir: process.env.LS_EXPORT || "", batchDir: process.env.LS_BATCH || "", watchDir: process.env.LS_WATCH || "", aiShot: process.env.LS_AI_SHOT || "", clip: process.env.LS_CLIP || "", state: process.env.LS_STATE || "", max: process.env.LS_MAX || "" }) + ")");
    } catch (e) { ok = "error " + e.message; }
    await new Promise((r) => setTimeout(r, 400));
    const img = await win.webContents.capturePage(undefined, { stayHidden: true });
    fs.writeFileSync(process.env.LS_SELFTEST, img.toPNG());
    fs.writeFileSync(process.env.LS_SELFTEST + ".txt", "ui " + ok + "\n" + log.join("\n") + "\n");
    app.quit();
  });
  win.on("close", (e) => {
    if (!QUIET) { prefs.bounds = win.getNormalBounds(); savePrefs(); }
    if (working && !QUIET && dialog.showMessageBoxSync(win, { type: "warning", message: working + " is still running.", detail: "If you close Lab Studio now, it stops before it is finished.", buttons: ["Keep working", "Close anyway"], defaultId: 0, cancelId: 0 }) === 0) e.preventDefault();
  });
  win.on("closed", () => { win = null; working = ""; });
  // a crash of the page would leave an empty window: load it again, the work is kept in session.json
  win.webContents.on("render-process-gone", (e, d) => { if (!QUIET && win && d.reason !== "clean-exit") { up = false; win.reload(); } });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

ipcMain.handle("dlg:open", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: (o && o.title) || "Open image", properties: ["openFile"].concat(o && o.multi ? ["multiSelections"] : []), filters: (o && o.filters) || IMAGES });
  return r.canceled ? null : r.filePaths;
});
ipcMain.handle("dlg:dir", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: (o && o.title) || "Choose folder", properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("dlg:save", async (e, o) => {
  const r = await dialog.showSaveDialog(win, { title: o.title || "Save", defaultPath: o.name || "", filters: o.filters || [{ name: "PNG image", extensions: ["png"] }] });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle("fs:read", (e, file) => fs.readFileSync(file));
// HEIC and PSD: macOS reads them itself. The PNG goes through a temporary folder that is removed again.
ipcMain.handle("mac:toPng", async (e, file) => {
  const dir = fs.mkdtempSync(path.join(app.getPath("temp"), "lab-studio-")), out = path.join(dir, "picture.png");
  try {
    await new Promise((ok, no) => execFile("/usr/bin/sips", ["-s", "format", "png", file, "--out", out], (err) => (err || !fs.existsSync(out) ? no(new Error("macOS could not read this file.")) : ok())));
    return fs.readFileSync(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
ipcMain.handle("fs:write", (e, file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === "string" ? data : Buffer.from(data)); return true; });
ipcMain.handle("fs:images", (e, dir) => fs.readdirSync(dir).filter((f) => Files.isPicture(f) && !f.startsWith(".")).sort().map((f) => path.join(dir, f)));
ipcMain.handle("app:documents", () => process.env.LAB_DOCS || process.env.LS_USERDATA || app.getPath("documents"));   // checks never write to the real Documents
ipcMain.handle("app:version", () => app.getVersion());
ipcMain.handle("shell:show", (e, p) => { if (!QUIET) shell.showItemInFolder(p); return true; });

// watch folder: new or changed images (not our own output subfolder) are sent to the renderer, debounced per file
let watcher = null;
ipcMain.handle("watch:start", (e, dir, skip) => {
  if (watcher) watcher.close();
  watcher = watchFolder(dir, { settle: 700, accept: (n) => Files.isPicture(n) && !n.startsWith(".") && !(skip && n.startsWith(skip)), onFile: (f) => { if (win) win.webContents.send("watch:file", f); } });
  return true;
});
ipcMain.handle("watch:stop", () => { if (watcher) watcher.close(); watcher = null; return true; });

// Proof mode: its own watcher on the artist's working folder. Every save of an image or a working file
// (Procreate, Krita, Affinity, Clip Studio, PSD) becomes a step in the process record.
const WORK_RE = /\.(png|jpe?g|webp|psd|psb|kra|procreate|afphoto|afdesign|clip|tiff?|xcf|ora)$/i;
let proofWatcher = null;
ipcMain.handle("proofwatch:start", (e, dir) => {
  if (proofWatcher) proofWatcher.close();
  proofWatcher = watchFolder(dir, { settle: 900, accept: (n) => WORK_RE.test(n) && !n.startsWith(".") && !n.startsWith("Lab Studio"), onFile: (f) => { if (win) win.webContents.send("proofwatch:file", f); } });
  return true;
});
ipcMain.handle("proofwatch:stop", () => { if (proofWatcher) proofWatcher.close(); proofWatcher = null; return true; });
ipcMain.handle("app:userData", () => app.getPath("userData"));
ipcMain.handle("dlg:openAny", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: (o && o.title) || "Open", properties: ["openFile"], filters: (o && o.filters) || [] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("proof:verifyWindow", () => {
  const v = new BrowserWindow({ width: 1180, height: 900, backgroundColor: "#000000", title: "Proof Lab Verify", webPreferences: { contextIsolation: true, sandbox: true } });
  v.loadFile(path.join(__dirname, "engines", "proof-lab", "proof-lab-verify.html"));
  return true;
});

// one copy at a time: a second launch hands its file to the first. Checks run beside an app that is open.
const first = QUIET || process.env.LS_USERDATA || app.requestSingleInstanceLock();
if (!first) app.quit();
else {
  app.on("open-file", (e, file) => { e.preventDefault(); openFile(file); });
  app.on("second-instance", (e, argv) => { const f = fileArg(argv); if (f) openFile(f); else if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { readPrefs(); if (process.platform !== "darwin") waiting = fileArg(process.argv) || waiting; buildMenu(); createWindow(); });
  app.on("window-all-closed", () => app.quit());
}
