"use strict";
// Match Lab (MA-19) desktop app: Electron main process. One window; dialogs and file IO for the renderer go over IPC.
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");

const VIDEOS = [{ name: "Video", extensions: ["mp4", "mov", "m4v", "webm", "mkv"] }];
let win = null;
// a self-test never shows a window or a Dock icon, so it cannot take the keyboard from whoever is using the computer
const QUIET = !!process.env.MA_SELFTEST;
if (QUIET && process.platform === "darwin") { app.setActivationPolicy("accessory"); app.dock.hide(); }
if (process.env.MA_USERDATA) app.setPath("userData", process.env.MA_USERDATA);

function createWindow() {
  win = new BrowserWindow({
    width: +process.env.MA_WIDTH || 1440, height: +process.env.MA_HEIGHT || 900, minWidth: 1100, minHeight: 680, backgroundColor: "#000000", title: "Match Lab", show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  if (!QUIET) win.once("ready-to-show", () => win.show());
  // container / packaged-build check: MA_SELFTEST=<out folder> MA_JOB='{"files":[...],"hero":0,...}' (see __ma.selftest in renderer/app.js)
  if (QUIET) win.webContents.once("did-finish-load", async () => {
    const log = [], dir = process.env.MA_SELFTEST; fs.mkdirSync(dir, { recursive: true });
    win.webContents.on("console-message", (e, level, message) => log.push(level + " " + (message || (e && e.message))));
    ipcMain.handle("test:shot", async (e, name) => { win.webContents.invalidate(); await win.webContents.capturePage(undefined, { stayHidden: true }); await new Promise((r) => setTimeout(r, 200)); fs.writeFileSync(path.join(dir, name + ".png"), (await win.webContents.capturePage(undefined, { stayHidden: true })).toPNG()); return true; });
    let ok = "no";
    try { ok = await win.webContents.executeJavaScript("window.__ma.selftest(" + (process.env.MA_JOB || "{}") + ")"); } catch (e) { ok = "error " + e.message; }
    fs.writeFileSync(path.join(dir, "result.txt"), ok + "\n" + log.join("\n") + "\n");
    app.quit();
  });
  win.on("closed", () => { win = null; });
}

ipcMain.handle("dlg:open", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: o.title || "Add clips", properties: o.many ? ["openFile", "multiSelections"] : ["openFile"], filters: o.filters || VIDEOS });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle("dlg:save", async (e, o) => {
  const r = await dialog.showSaveDialog(win, { title: o.title || "Save", defaultPath: o.name || "", filters: o.filters });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle("dlg:dir", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: (o && o.title) || "Choose folder", properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("fs:write", (e, file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === "string" ? data : Buffer.from(data)); return true; });
ipcMain.handle("shell:show", (e, p) => { shell.showItemInFolder(p); return true; });

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
