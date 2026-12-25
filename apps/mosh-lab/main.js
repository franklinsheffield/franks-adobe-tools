"use strict";
// Mosh Lab (MO-15) desktop app: Electron main process. One window; dialogs and file IO for the renderer go over IPC.
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");

const VIDEOS = [{ name: "Video or GIF", extensions: ["mp4", "mov", "m4v", "webm", "mkv", "gif"] }];
// without a usable graphics card, 3D is drawn in software (Chromium stopped doing that by itself; this window only ever loads our own pages)
app.commandLine.appendSwitch("enable-unsafe-swiftshader");
let win = null;
// a self-test never shows a window or a Dock icon, so it cannot take the keyboard from whoever is using the computer
const QUIET = !!(process.env.ML_SELFTEST || process.env.LAB_HIDDEN);   // LAB_HIDDEN=1: tests/lab-link-apps.js and shared-looks-apps.js on a computer in use
if (QUIET && process.platform === "darwin") { app.setActivationPolicy("accessory"); app.dock.hide(); }
require("./src/stems-main.js").mount(() => win);
if (process.env.ML_USERDATA) app.setPath("userData", process.env.ML_USERDATA);   // checks keep their saved looks apart

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 680, backgroundColor: "#000000", title: "Mosh Lab", show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  if (!QUIET) win.once("ready-to-show", () => win.show());
  // container / packaged-build check: ML_SELFTEST=<out.png> [ML_VIDEO=<file>] [ML_LOOK=<id>] [ML_EXPORT=<file or dir>] [ML_PROJECT=<file.moshlab to write and reopen>]
  if (process.env.ML_SELFTEST) win.webContents.once("did-finish-load", async () => {
    const log = [];
    win.webContents.on("console-message", (e) => log.push(e.level + " " + e.message));
    let ok = "no";
    try {
      ok = await win.webContents.executeJavaScript("window.__ml.selftest(" + JSON.stringify({
        video: process.env.ML_VIDEO || "", swap: process.env.ML_SWAP || "", look: process.env.ML_LOOK || "",
        exportTo: process.env.ML_EXPORT || "", format: process.env.ML_FORMAT || "", frame: +(process.env.ML_FRAME || -1), v2: process.env.ML_V2 || "", project: process.env.ML_PROJECT || "", stems: process.env.ML_STEMS || "", max: process.env.ML_MAX || ""
      }) + ")");
    } catch (e) { ok = "error " + e.message; }
    await new Promise((r) => setTimeout(r, 500));
    const img = await win.webContents.capturePage(undefined, { stayHidden: true });
    fs.writeFileSync(process.env.ML_SELFTEST, img.toPNG());
    fs.writeFileSync(process.env.ML_SELFTEST + ".txt", "ui " + ok + "\n" + log.join("\n") + "\n");
    app.quit();
  });
  win.on("closed", () => { win = null; });
}

ipcMain.handle("dlg:open", async (e, o) => {
  const filters = o && o.image ? [{ name: "Pictures", extensions: ["png", "jpg", "jpeg", "webp"] }] : (o && o.filters) || VIDEOS;
  const r = await dialog.showOpenDialog(win, { title: (o && o.title) || "Open video", properties: ["openFile"], filters });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("dlg:save", async (e, o) => {
  const r = await dialog.showSaveDialog(win, { title: o.title || "Export", defaultPath: o.name || "", filters: o.filters });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle("dlg:dir", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: (o && o.title) || "Choose folder", properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("fs:read", (e, file) => fs.readFileSync(file));
ipcMain.handle("fs:write", (e, file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === "string" ? data : Buffer.from(data)); return true; });
ipcMain.handle("app:documents", () => process.env.LAB_DOCS || process.env.ML_USERDATA || app.getPath("documents"));   // checks never write to the real Documents
ipcMain.handle("app:userData", () => app.getPath("userData"));
ipcMain.handle("shell:show", (e, p) => { if (!QUIET) shell.showItemInFolder(p); return true; });

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
