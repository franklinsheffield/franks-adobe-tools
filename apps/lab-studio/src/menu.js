"use strict";
// The app menu. Electron's own one has Reload (which throws the work away) and links to Electron's website.
// send(name) tells the window what was picked; it does the same as the button with that name.
function template({ mac, name, dev, send, recent, openRecent, clearRecent }) {
  const act = (label, accelerator, id) => ({ label, accelerator, click: () => send(id) }), sep = { type: "separator" };
  const files = recent.length ? recent.map((f) => ({ label: f.replace(/^.*[/\\]/, ""), toolTip: f, click: () => openRecent(f) })).concat(sep, { label: "Clear list", click: clearRecent }) : [{ label: "Nothing yet", enabled: false }];
  return [].concat(
    mac ? [{ label: name, submenu: [{ role: "about" }, sep, { role: "services" }, sep, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, sep, { role: "quit" }] }] : [],
    { label: "File", submenu: [act("Open...", "CmdOrCtrl+O", "open"), { label: "Open recent", submenu: files }, sep, act("Export...", "CmdOrCtrl+E", "export"), act("Batch folder...", "CmdOrCtrl+B", "batch"), sep, mac ? { role: "close" } : { role: "quit" }] },
    { label: "Edit", submenu: [act("Undo", "CmdOrCtrl+Z", "undo"), act("Redo", "Shift+CmdOrCtrl+Z", "redo"), sep, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: "View", submenu: [act("Home", "CmdOrCtrl+0", "mode:home"), act("Effects", "CmdOrCtrl+1", "mode:effects"), act("Print Lab", "CmdOrCtrl+2", "mode:print"), act("Pixel Lab", "CmdOrCtrl+3", "mode:pixel"), act("Proof", "CmdOrCtrl+4", "mode:proof"), sep, { role: "togglefullscreen" }].concat(dev ? [sep, { role: "reload" }, { role: "toggleDevTools" }] : []) },
    { label: "Window", submenu: [{ role: "minimize" }, { role: "zoom" }].concat(mac ? [sep, { role: "front" }] : []) },
    mac ? [] : { label: "Help", submenu: [{ role: "about" }] }
  );
}
module.exports = { template };
