"use strict";
// Lab Studio (LS-11) desktop app: Electron main process.
// One window; file dialogs, file reads / writes and folder watching for the renderer go over IPC.
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const { watchFolder } = require("./src/folder-watch.js");

const IMAGES = [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }];
const IMG_RE = /\.(png|jpe?g|webp)$/i;
let win = null;
// a self-test never shows a window or a Dock icon, so it cannot take the keyboard from whoever is using the computer
const QUIET = !!(process.env.LS_SELFTEST || process.env.LAB_HIDDEN);   // LAB_HIDDEN=1: tests/lab-link-apps.js and shared-looks-apps.js on a computer in use
if (QUIET && process.platform === "darwin") { app.setActivationPolicy("accessory"); app.dock.hide(); }
if (process.env.LS_USERDATA) app.setPath("userData", process.env.LS_USERDATA);   // checks keep their saved looks apart

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 640, backgroundColor: "#000000", title: "Lab Studio", show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  if (!QUIET) win.once("ready-to-show", () => win.show());
  // packaged-build / container check: LS_SELFTEST=<out.png> [LS_IMAGE=<file>] [LS_MODE=print|pixel] [LS_MODEL=<glb>] saves a screenshot and quits
  if (process.env.LS_SELFTEST) win.webContents.once("did-finish-load", async () => {
    const log = [];
    win.webContents.on("console-message", (e, level, message) => log.push(level + " " + (message || (e && e.message))));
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
  win.on("closed", () => { win = null; });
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
ipcMain.handle("fs:write", (e, file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === "string" ? data : Buffer.from(data)); return true; });
ipcMain.handle("fs:images", (e, dir) => fs.readdirSync(dir).filter((f) => IMG_RE.test(f) && !f.startsWith(".")).sort().map((f) => path.join(dir, f)));
ipcMain.handle("app:documents", () => process.env.LAB_DOCS || process.env.LS_USERDATA || app.getPath("documents"));   // checks never write to the real Documents
ipcMain.handle("app:version", () => app.getVersion());
ipcMain.handle("shell:show", (e, p) => { if (!QUIET) shell.showItemInFolder(p); return true; });

// watch folder: new or changed images (not our own output subfolder) are sent to the renderer, debounced per file
let watcher = null;
ipcMain.handle("watch:start", (e, dir, skip) => {
  if (watcher) watcher.close();
  watcher = watchFolder(dir, { settle: 700, accept: (n) => IMG_RE.test(n) && !n.startsWith(".") && !(skip && n.startsWith(skip)), onFile: (f) => { if (win) win.webContents.send("watch:file", f); } });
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

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
