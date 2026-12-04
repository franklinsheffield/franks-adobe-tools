"use strict";
// Lab Studio (LS-11) desktop app: Electron main process.
// One window; file dialogs, file reads / writes and folder watching for the renderer go over IPC.
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require("electron");
const os = require("os");
const cp = require("child_process");
const path = require("path");
const fs = require("fs");

const IMAGES = [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }];
const IMG_RE = /\.(png|jpe?g|webp)$/i;
let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 640, backgroundColor: "#000000", title: "Lab Studio", show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  win.once("ready-to-show", () => win.show());
  // packaged-build / container check: LS_SELFTEST=<out.png> [LS_IMAGE=<file>] [LS_MODE=print] saves a screenshot and quits
  if (process.env.LS_SELFTEST) win.webContents.once("did-finish-load", async () => {
    const log = [];
    win.webContents.on("console-message", (e, level, message) => log.push(level + " " + (message || (e && e.message))));
    let ok = "no";
    try {
      ok = await win.webContents.executeJavaScript("window.__ls.selftest(" + JSON.stringify({ image: process.env.LS_IMAGE || "", mode: process.env.LS_MODE || "effects", tool: process.env.LS_TOOL || "", look: process.env.LS_LOOK || "", exportDir: process.env.LS_EXPORT || "", batchDir: process.env.LS_BATCH || "", watchDir: process.env.LS_WATCH || "", font: process.env.LS_FONT || "", prompt: process.env.LS_PROMPT || "", variations: !!process.env.LS_VARIATIONS }) + ")");
    } catch (e) { ok = "error " + e.message; }
    await new Promise((r) => setTimeout(r, 400));
    const img = await win.webContents.capturePage();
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
ipcMain.handle("shell:show", (e, p) => { shell.showItemInFolder(p); return true; });

// ---------- Font Remix ----------
// the user's own Anthropic API key, encrypted with the OS keychain (safeStorage) in the app's data folder
const keyFile = () => path.join(app.getPath("userData"), "ai-key.bin");
function readKey() {
  try { const b = fs.readFileSync(keyFile()); return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(b) : b.toString("utf8"); } catch (e) { return ""; }
}
ipcMain.handle("ai:hasKey", () => !!readKey());
ipcMain.handle("ai:setKey", (e, key) => {
  key = String(key || "").trim();
  if (!key) { try { fs.unlinkSync(keyFile()); } catch (err) { /* none saved */ } return false; }
  fs.mkdirSync(path.dirname(keyFile()), { recursive: true });
  fs.writeFileSync(keyFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key) : Buffer.from(key, "utf8"));
  return true;
});
ipcMain.handle("ai:recipes", async (e, body) => {
  const key = readKey(); if (!key) throw new Error("No API key saved");
  const AI = require(path.join(__dirname, "src", "font", "ai.js"));
  const res = await fetch(AI.API, { method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || "AI request failed (" + res.status + ")");
  return json;
});
// install a font for the current user: macOS ~/Library/Fonts, Windows per-user Fonts folder + registry, Linux ~/.local/share/fonts
ipcMain.handle("font:install", (e, file, fullName) => {
  const base = path.basename(file);
  if (process.platform === "darwin") { const d = path.join(os.homedir(), "Library", "Fonts"); fs.copyFileSync(file, path.join(d, base)); return path.join(d, base); }
  if (process.platform === "win32") {
    const d = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Microsoft", "Windows", "Fonts");
    fs.mkdirSync(d, { recursive: true }); const dest = path.join(d, base); fs.copyFileSync(file, dest);
    cp.execFileSync("reg", ["add", "HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts", "/v", fullName + (base.endsWith(".otf") ? " (OpenType)" : " (TrueType)"), "/t", "REG_SZ", "/d", dest, "/f"]);
    return dest;
  }
  const d = path.join(os.homedir(), ".local", "share", "fonts"); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(file, path.join(d, base)); return path.join(d, base);
});

// watch folder: new or changed images (not our own output subfolder) are sent to the renderer, debounced per file
let watcher = null; const pending = new Map();
ipcMain.handle("watch:start", (e, dir, skip) => {
  if (watcher) watcher.close();
  watcher = fs.watch(dir, (ev, name) => {
    if (!name || !IMG_RE.test(name) || name.startsWith(".") || (skip && name.startsWith(skip))) return;
    const full = path.join(dir, name);
    clearTimeout(pending.get(full));
    pending.set(full, setTimeout(() => { pending.delete(full); if (fs.existsSync(full) && win) win.webContents.send("watch:file", full); }, 700));
  });
  return true;
});
ipcMain.handle("watch:stop", () => { if (watcher) watcher.close(); watcher = null; return true; });

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
