"use strict";
// Puppet Lab (PU-17) desktop app: one control window plus the local page that OBS and Cast Spells open.
const { app, BrowserWindow, ipcMain, session, systemPreferences, clipboard, shell, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
let win = null, server = null, puppets = null, state = {}, ready = false;
const T = process.env.PL_SELFTEST; // container / packaged-build check, see README
// a performer usually has OBS in front: keep tracking at full speed while this window is covered
for (const s of ["disable-renderer-backgrounding", "disable-background-timer-throttling", "disable-backgrounding-occluded-windows"]) app.commandLine.appendSwitch(s);
if (T) { app.commandLine.appendSwitch("enable-unsafe-swiftshader"); app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required"); }

const ours = (url) => { try { return new URL(url).origin === server.url; } catch { return false; } };
const OWN = () => process.env.PL_PUPPETS || path.join(app.getPath("userData"), "puppets"); // the user's own puppets
async function start() {
  const { startServer } = await import("./src/server.js"); puppets = await import("./src/puppets.js");
  server = await startServer({
    own: OWN(),
    port: Number(process.env.PL_PORT) || 4817, status: () => ({ version: app.getVersion(), ready, ...state }),
    onCommand: (c) => { if (c.do === "show") { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } } else if (win && ready) win.webContents.send("command", c); }
  });
  const ses = session.defaultSession, blocked = [];
  // nothing in this app may reach the internet, MediaPipe's usage log included
  ses.webRequest.onBeforeRequest((d, cb) => { const ok = ours(d.url) || /^(blob|data|devtools):/.test(d.url); if (!ok) blocked.push(d.url); cb({ cancel: !ok }); });
  ses.setPermissionRequestHandler((wc, perm, cb, d) => cb(perm === "media" && ours(d.requestingUrl || wc.getURL())));
  ses.setPermissionCheckHandler((wc, perm, origin) => perm === "media" && ours(origin));
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 980, minHeight: 640, backgroundColor: "#000000", title: "Puppet Lab", show: false,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, url) => { if (!ours(url)) e.preventDefault(); });
  if (!process.env.PL_HIDDEN) win.once("ready-to-show", () => win.show()); win.on("closed", () => { win = null; app.quit(); });
  if (T) selftest(blocked);
  await win.loadURL(server.url + "/");
}
const mine = (e) => win && e.sender === win.webContents;
ipcMain.on("frame", (e, f) => { if (mine(e)) server.send(f); });
ipcMain.on("state", (e, s) => { if (mine(e)) { state = s; ready = true; } }); // what Cast Spells' Host dock shows
ipcMain.handle("info", (e) => mine(e) && { url: server.url + "/output", viewers: server.viewers() });
ipcMain.handle("copy", (e) => { if (mine(e)) clipboard.writeText(server.url + "/output"); return true; });
// puppets: every answer is { ok } or { error: a sentence to show }
const answer = (name, fn) => ipcMain.handle(name, async (e, ...a) => { if (!mine(e)) return null; try { return { ok: await fn(...a) }; } catch (err) { return { error: err.message }; } });
answer("puppets", () => puppets.listPuppets(OWN()));
answer("puppet-save", (p) => puppets.savePuppet(OWN(), p || {}));
answer("puppet-open", (text) => puppets.savePuppet(OWN(), puppets.unpackPuppet(String(text))));
answer("puppet-remove", async (id) => { if (!puppets.isOwn(id)) throw new Error("Ready-made puppets stay."); await shell.trashItem(path.join(OWN(), id)); return true; }); // to the Trash, so it can be put back
answer("puppet-share", async (id) => {
  const text = await puppets.packPuppet(OWN(), id), name = `${String(id).replace(/^my-/, "")}.puppet`;
  const r = await dialog.showSaveDialog(win, { title: "Share puppet", defaultPath: path.join(app.getPath("documents"), name), filters: [{ name: "Puppet", extensions: ["puppet"] }] });
  if (r.canceled || !r.filePath) return null; fs.writeFileSync(r.filePath, text); return path.basename(r.filePath);
});
// a clip is written piece by piece into "name.mp4.part" and only takes its own name when it is whole
let clip = null;
const dropClip = () => { if (!clip) return; const c = clip; clip = null; try { fs.closeSync(c.fd); } catch { /* closed */ } fs.rmSync(c.part, { force: true }); };
answer("clip-open", async (name) => {
  dropClip(); const r = process.env.PL_CLIP ? { filePath: process.env.PL_CLIP } : await dialog.showSaveDialog(win, { title: "Save video", defaultPath: path.join(app.getPath("videos"), path.basename(String(name))), filters: [{ name: "MP4 video", extensions: ["mp4"] }] });
  if (r.canceled || !r.filePath) return null; const part = r.filePath + ".part"; clip = { file: r.filePath, part, fd: fs.openSync(part, "w") }; return path.basename(r.filePath);
});
answer("clip-write", (bytes, at) => { if (!clip || !Number.isSafeInteger(at) || at < 0) throw new Error("No video is being saved."); const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength); let n = 0; while (n < b.length) n += fs.writeSync(clip.fd, b, n, b.length - n, at + n); return true; });
answer("clip-close", (whole) => { if (!clip) return null; if (!whole) { dropClip(); return null; } const c = clip; clip = null; fs.closeSync(c.fd); fs.renameSync(c.part, c.file); return path.basename(c.file); });
app.on("will-quit", dropClip);
ipcMain.handle("ask", async (e, kind) => { // macOS asks once per app
  if (!mine(e) || process.platform !== "darwin") return true;
  const ok = await systemPreferences.askForMediaAccess(kind === "mic" ? "microphone" : "camera");
  if (!ok) shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_" + (kind === "mic" ? "Microphone" : "Camera"));
  return ok;
});
async function selftest(blocked) {
  const log = []; win.webContents.on("console-message", (e) => log.push(e.level + " " + e.message));
  win.webContents.once("did-finish-load", async () => {
    let r; try { r = await win.webContents.executeJavaScript("(async()=>{for(let i=0;i<200&&!window.__pl;i++)await new Promise(r=>setTimeout(r,100));return window.__pl.selftest(" + JSON.stringify({ seconds: Number(process.env.PL_SECONDS) || 3, video: process.env.PL_VIDEO ? fs.readFileSync(process.env.PL_VIDEO).toString("base64") : null, source: process.env.PL_SOURCE || null, bench: process.env.PL_BENCH ? fs.readFileSync(process.env.PL_BENCH).toString("base64") : null }) + ")})()"); } catch (err) { r = { error: err.message }; }
    if (!process.env.PL_HIDDEN) fs.writeFileSync(T, (await win.webContents.capturePage()).toPNG());
    fs.writeFileSync(T + ".json", JSON.stringify({ ...r, blocked, viewers: server.viewers(), log }, null, 1)); app.quit();
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
else { app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } }); app.whenReady().then(start); app.on("window-all-closed", () => app.quit()); }
