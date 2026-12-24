"use strict";
// Pixel Scape (PX-10) desktop app: Electron main process.
// One window; file dialogs and file reads / writes for the renderer go over IPC.
const { app, BrowserWindow, ipcMain, dialog, Menu, shell, nativeImage, net, utilityProcess } = require("electron");
const path = require("path");
const fs = require("fs");

const SCENE_FILTER = [{ name: "Pixel Scape scene", extensions: ["wbscene", "json"] }];
// Hidden check on a real computer: WB_SELFTEST_DIR=<folder> renders in every engine, times it and pictures the window, then quits (renderer/selftest.js).
// Nothing shows, the keyboard stays with the person, and settings and documents live in the given folder
const CHECK = process.env.WB_SELFTEST_DIR ? path.resolve(process.env.WB_SELFTEST_DIR) : "";
if (CHECK) {
  for (const n of ["userData", "documents"]) { const d = path.join(CHECK, "app", n); fs.mkdirSync(d, { recursive: true }); app.setPath(n, d); }
  if (process.platform === "darwin") { app.setActivationPolicy("accessory"); app.dock.hide(); }
  ipcMain.handle("selftest:shot", async (e, name) => { fs.writeFileSync(path.join(CHECK, path.basename(name)), (await win.webContents.capturePage()).toPNG()); });
}
const QUIET = !!(CHECK || process.env.LAB_HIDDEN);   // LAB_HIDDEN=1: the same quiet for checks that drive the app from outside
if (QUIET && !CHECK && process.platform === "darwin") { app.setActivationPolicy("accessory"); app.dock.hide(); }
app.commandLine.appendSwitch("enable-unsafe-swiftshader");   // computers without a usable graphics card: Chromium no longer draws 3D in software unless asked
let win = null;
let quitting = false;   // Quit (Cmd+Q) was chosen: once the renderer says it may close, the app ends too (macOS would keep it running)
app.on("before-quit", () => { quitting = true; });

function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 1100, minHeight: 700, backgroundColor: "#000000", title: "Pixel Scape",
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  if (!QUIET) win.once("ready-to-show", () => win.show());
  if (CHECK) {
    const log = [], end = (note) => { try { fs.writeFileSync(path.join(CHECK, "log.txt"), note + "\n" + log.join("\n") + "\n"); } catch (err) { console.error(err); } win.__closeOk = true; app.exit(note === "true" ? 0 : 1); };
    win.webContents.on("console-message", (e) => { if (e.level === "error" || e.level === "warning") log.push(e.level + " " + e.message); });
    win.webContents.on("render-process-gone", (e, d) => end("the window stopped: " + d.reason)); setTimeout(() => end("stopped after 10 minutes"), 600000);
    win.webContents.once("did-finish-load", () => setTimeout(() => win.webContents.executeJavaScript("import('./selftest.js').then((m) => m.run(" + JSON.stringify(CHECK) + "))").then((ok) => end(String(ok)), (err) => end("failed: " + err.message)), 4000));
  }
  // packaged-build check: WB_SELFTEST=<file.png> opens, waits for the UI, saves a screenshot and quits
  const log = []; if (process.env.WB_SELFTEST) win.webContents.on("console-message", (e) => log.push(e.level + " " + e.message + " " + e.sourceId + ":" + e.lineNumber));
  if (process.env.WB_SELFTEST) win.webContents.once("did-finish-load", () => setTimeout(async () => {
    let ok = "no";
    try { ok = await win.webContents.executeJavaScript("String(!!window.__wb && window.__wb.st.scene.objs.length)"); } catch (e) { ok = "error " + e.message; }
    if (ok === "false") try { ok += " / " + await win.webContents.executeJavaScript("import('./app.js').then(() => 'imported', (e) => 'import failed: ' + e.message + ' ' + e.stack)"); } catch (e) { ok += " / " + e.message; }
    const img = await win.webContents.capturePage(); fs.writeFileSync(process.env.WB_SELFTEST, img.toPNG());
    fs.writeFileSync(process.env.WB_SELFTEST + ".txt", "ui " + ok + "\n" + log.join("\n") + "\n"); win.__closeOk = true; app.quit();
  }, 6000));
  win.on("close", (e) => {   // ask the renderer whether there are unsaved changes
    if (win.__closeOk) return;
    e.preventDefault();
    win.webContents.send("app:close-request");
  });
  win.on("closed", () => { win = null; });
}

// renderer -> main
ipcMain.handle("dlg:save", async (e, o) => {
  const r = await dialog.showSaveDialog(win, { title: o.title || "Save", defaultPath: o.name || "", filters: o.filters || SCENE_FILTER });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle("dlg:open", async (e, o) => {
  const r = await dialog.showOpenDialog(win, { title: o.title || "Open", properties: (o.dirs ? ["openDirectory"] : ["openFile"]).concat(o.multi ? ["multiSelections"] : []), filters: o.filters || SCENE_FILTER });
  return r.canceled ? null : r.filePaths;
});
ipcMain.handle("dlg:ask", async (e, o) => {
  const r = await dialog.showMessageBox(win, { type: "question", message: o.message, detail: o.detail || "", buttons: o.buttons, defaultId: 0, cancelId: o.buttons.length - 1 });
  return r.response;
});
ipcMain.handle("fs:write", async (e, file, data) => { fs.writeFileSync(file, typeof data === "string" ? data : Buffer.from(data)); return true; });
ipcMain.handle("fs:read", async (e, file) => fs.readFileSync(file));
// saved surface layer stacks: userData/surface-presets/<name>.json
const presetDir = () => { const d = path.join(app.getPath("userData"), "surface-presets"); fs.mkdirSync(d, { recursive: true }); return d; };
ipcMain.handle("surf:list", () => fs.readdirSync(presetDir()).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort());
ipcMain.handle("surf:save", (e, name, json) => { const n = String(name).replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "Preset"; fs.writeFileSync(path.join(presetDir(), n + ".json"), json); return n; });
ipcMain.handle("surf:load", (e, name) => fs.readFileSync(path.join(presetDir(), String(name).replace(/[^\w\- ]+/g, "") + ".json"), "utf8"));
// 0.11 rename (Frank 2026-11-26): Worlds Lab -> Pixel Scape. The shared folder moves once, on first launch, with
// everything in it (Library, Renders, Bridge); if the move fails the old folder is copied instead, so nothing is lost.
function moveOldFolder(docs) {
  const oldDir = path.join(docs, "Worlds Lab"), newDir = path.join(docs, "Pixel Scape");
  try {
    if (!fs.existsSync(oldDir) || fs.existsSync(newDir)) return null;
    try { fs.renameSync(oldDir, newDir); } catch (e) { fs.cpSync(oldDir, newDir, { recursive: true }); }
    return newDir;
  } catch (e) { return null; }
}
ipcMain.handle("app:info", () => { const docs = process.env.LAB_DOCS || app.getPath("documents"); return { version: app.getVersion(), docs, moved: moveOldFolder(docs), userData: app.getPath("userData") }; });
ipcMain.handle("app:reveal", (e, file) => { if (!QUIET) shell.showItemInFolder(file); return true; });
ipcMain.on("app:close-ok", () => { if (win) { win.__closeOk = true; win.close(); } if (quitting) app.quit(); });
ipcMain.on("app:title", (e, t) => { if (win) win.setTitle(t); });

// ---- pictures to 3D: AI depth. The model downloads once into the app's own data folder and runs in a separate process (depth/host.js)
const Depth = require("./depth/depth.js"), depthDir = () => process.env.PX_MODELS || path.join(app.getPath("userData"), "models");
let depthChild = null, depthJobs = new Map(), nextDepth = 1, installing = null;
function depthHost() {
  if (depthChild) return depthChild;
  const child = depthChild = utilityProcess.fork(path.join(__dirname, "depth", "host.js"), [], { serviceName: "Pixel Scape AI depth" });
  child.on("message", ({ id, out, error }) => { const j = depthJobs.get(id); depthJobs.delete(id); if (j) error ? j.reject(new Error(error)) : j.resolve(out); });
  child.on("exit", () => { depthChild = null; for (const j of depthJobs.values()) j.reject(new Error("AI depth stopped unexpectedly. Try again.")); depthJobs.clear(); });
  return child;
}
ipcMain.handle("depth:has", () => Depth.hasModel(depthDir()));
ipcMain.handle("depth:run", async (e, img) => {
  let last = -1; installing = installing || Depth.ensureModel(depthDir(), (p) => { const now = Math.floor(p * 100); if (now !== last && !e.sender.isDestroyed()) { last = now; e.sender.send("depth:progress", p); } }, (url, o) => net.fetch(url, o)).finally(() => { installing = null; });
  const model = await installing, input = Depth.prepareInput(img);
  return new Promise((resolve, reject) => {
    const id = nextDepth++, child = depthHost(), watchdog = setTimeout(() => child.kill(), 180000), done = (fn) => (v) => { clearTimeout(watchdog); fn(v); };   // a stuck model is stopped; the exit handler then reports it
    depthJobs.set(id, { resolve: done(resolve), reject: done(reject) }); child.postMessage({ id, job: Object.assign({ model }, input) });
  });
});

// ---- Terrain Lab (0.11): real elevation + Sentinel-2 photos, downloaded here (no browser security limits, one cache)
const GEO = { NET: require("./geo/net.js"), DEM: require("./geo/dem.js"), F: require("./geo/fetch.js"), AIR: require("./geo/aerial.js") };
GEO.AIR.setDecoder((buf) => {   // JPEG -> RGBA with Electron's own reader (it answers in blue, green, red order)
  const im = nativeImage.createFromBuffer(buf), z = im.getSize(1); if (im.isEmpty()) throw new Error("the photo could not be read");
  const d = im.toBitmap({ scaleFactor: 1 }); for (let i = 0; i < d.length; i += 4) { const b = d[i]; d[i] = d[i + 2]; d[i + 2] = b; d[i + 3] = 255; } return { w: z.width, h: z.height, d };
});
const geoCache = () => GEO.NET.setCache(process.env.PX_GEO_CACHE || path.join(app.getPath("userData"), "terrain-cache"));
if (process.env.PX_GEO_OFFLINE) GEO.NET.setOffline(true);
let geoJob = 0;
// { box, grid, photoPx, season, ... } -> { dem, photo, buildings, picks } (geo/fetch.js); progress goes to "geo:progress"
ipcMain.handle("geo:fetch", (e, o) => {
  geoCache(); const job = ++geoJob;
  return GEO.F.fetchAll(o, (f, msg) => { if (job === geoJob && win) win.webContents.send("geo:progress", { f, msg }); });
});
ipcMain.handle("geo:tile", async (e, z, x, y) => { geoCache(); return GEO.NET.get(GEO.DEM.TERRARIUM(z, x, y)); });
// place names: OpenStreetMap Nominatim (free, light use: one search per press, with the app named)
ipcMain.handle("geo:search", async (e, q) => {
  geoCache();
  const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&q=" + encodeURIComponent(q), { headers: { "User-Agent": "PixelScape/" + app.getVersion() + " (Terrain Lab desktop app)", "Accept-Language": "en" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("Place search failed (" + r.status + ")");
  return (await r.json()).map((p) => ({ name: p.display_name, lat: +p.lat, lon: +p.lon, bbox: p.boundingbox ? p.boundingbox.map(Number) : null }));
});
ipcMain.handle("geo:cacheInfo", () => { const d = geoCache(); let bytes = 0; const walk = (p) => { for (const f of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, f.name); if (f.isDirectory()) walk(q); else bytes += fs.statSync(q).size; } }; try { walk(d); } catch (err) { /* empty */ } return { dir: d, bytes }; });
ipcMain.handle("fs:mkdir", (e, d) => { fs.mkdirSync(d, { recursive: true }); return d; });

function menu() {
  const send = (cmd) => () => { if (win) win.webContents.send("menu", cmd); };
  const mac = process.platform === "darwin";
  const tpl = [
    ...(mac ? [{ role: "appMenu" }] : []),
    { label: "File", submenu: [
      { label: "New Scene", accelerator: "CmdOrCtrl+N", click: send("new") },
      { label: "Open Scene...", accelerator: "CmdOrCtrl+O", click: send("open") },
      { type: "separator" },
      { label: "Save", accelerator: "CmdOrCtrl+S", click: send("save") },
      { label: "Save As...", accelerator: "CmdOrCtrl+Shift+S", click: send("saveAs") },
      { type: "separator" },
      { label: "Import Model...", accelerator: "CmdOrCtrl+I", click: send("importModel") },
      { label: "Terrain Lab...", accelerator: "CmdOrCtrl+T", click: send("terrainLab") },
      { label: "Render to PNG...", accelerator: "CmdOrCtrl+R", click: send("render") },
      ...(mac ? [] : [{ type: "separator" }, { role: "quit" }])
    ] },
    { label: "Edit", submenu: [
      { label: "Undo", accelerator: "CmdOrCtrl+Z", click: send("undo") },
      { label: "Redo", accelerator: "CmdOrCtrl+Shift+Z", click: send("redo") },
      { type: "separator" },
      { role: "cut" }, { role: "copy" }, { role: "paste" },
      { label: "Duplicate", accelerator: "CmdOrCtrl+D", click: send("duplicate") },
      { type: "separator" },
      { label: "Command Palette...", accelerator: "CmdOrCtrl+K", click: send("palette") }
    ] },
    { label: "View", submenu: [
      { label: "Frame All", click: send("frameAll") },
      { label: "Home View", click: send("home") },
      { type: "separator" },
      { role: "togglefullscreen" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" },
      { type: "separator" }, { role: "toggleDevTools" }
    ] },
    { role: "windowMenu" }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

app.whenReady().then(() => { menu(); createWindow(); app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); }); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
