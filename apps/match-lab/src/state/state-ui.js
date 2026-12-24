// Undo / Redo bar and "My looks" card for the standalone Labs. Renderer side, nodeIntegration on.
// Uses each app's own .card / .row / button styles.
// Canonical copy: shared/lab-state/. Copies are made by tools/sync-lab-state.js.
"use strict";
const path = require("path");
const { createHistory } = require(path.join(__dirname, "history.js"));
const Looks = require(path.join(__dirname, "looks.js"));

function button(id, text, help) { const b = document.createElement("button"); b.id = id; b.textContent = text; b.title = help; b.dataset.help = help; return b; }

// o: createHistory options + { parent, enabled() }. Cmd/Ctrl+Z undoes; Shift+Cmd/Ctrl+Z or Ctrl+Y redoes.
function mountHistory(o) {
  let down = false;
  addEventListener("pointerdown", () => { down = true; }, true);
  for (const e of ["pointerup", "pointercancel", "blur"]) addEventListener(e, () => { down = false; }, true);
  const bar = document.createElement("div"); bar.className = "row history";
  const u = button("undoBtn", "Undo", "Undo the last change (Cmd+Z, or Ctrl+Z on Windows)."), r = button("redoBtn", "Redo", "Redo the change you undid (Shift+Cmd+Z, or Ctrl+Y on Windows).");
  bar.append(u, r); o.parent.prepend(bar);
  const ok = () => !o.enabled || o.enabled();
  const paint = (h) => { u.disabled = !ok() || !h.canUndo(); r.disabled = !ok() || !h.canRedo(); };
  const h = createHistory(Object.assign({}, o, { held: () => down, onChange: paint }));
  const step = (f, word) => { if (!ok()) return; const did = h[f](); paint(h); if (o.status) o.status(did ? word : "Nothing to " + f + "."); };
  u.onclick = () => step("undo", "Undone."); r.onclick = () => step("redo", "Redone.");
  addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase(); if (k !== "z" && !(k === "y" && e.ctrlKey)) return;
    if (e.target.matches && e.target.matches("input[type=text], input[type=password], textarea")) return;   // typing keeps its own undo
    e.preventDefault(); step(k === "y" || e.shiftKey ? "redo" : "undo", k === "y" || e.shiftKey ? "Redone." : "Undone.");
  });
  const touch = h.touch;
  h.touch = () => { touch(); paint(h); };
  h.refresh = () => paint(h);
  paint(h);
  return h;
}

// o: { parent, file, shared: { dir, app, files, fileOf, check } (looks.js, optional), status(msg, kind), show(entry), group(entry), current(name) -> entry or [entries], apply(entry),
//      doExport(list), doImport() -> entries or null }
function mountLooks(o) {
  const store = o.shared ? Looks.createShared(Object.assign({ own: o.file }, o.shared)) : Looks.createStore(o.file), card = document.createElement("details"); card.className = "card"; card.id = "myLooks";
  const h = document.createElement("summary"); h.title = h.dataset.help = "Save the settings you have now and use them again later. Click to open or fold.";
  card.open = localStorage.getItem("lab-state:looks-open") === "1";   // folded to start, so the controls stay near the top
  card.ontoggle = () => localStorage.setItem("lab-state:looks-open", card.open ? "1" : "0");
  const sel = document.createElement("select"); sel.id = "myLook"; sel.title = sel.dataset.help = "Looks you saved. Pick one to use it.";
  const name = document.createElement("input"); name.type = "text"; name.id = "myName"; name.maxLength = 80; name.placeholder = "Name this look";
  name.title = name.dataset.help = "Name for the settings you have now. Saving under a name you already used replaces that look.";
  const row = (...b) => { const d = document.createElement("div"); d.className = "row"; d.append(...b); return d; };
  const save = button("mySave", "Save look", "Save the settings you have now under this name."), del = button("myDelete", "Delete", "Delete the picked look. Press twice to confirm.");
  const exp = button("myExport", "Export", "Save your looks as a file to share or back up."), imp = button("myImport", "Import", "Add looks from a file.");
  const body = document.createElement("div"); body.style.cssText = "display:grid;gap:7px";   // <details> content ignores the card's own grid gap
  body.append(sel, name, row(save, del), row(exp, imp)); card.append(h, body); o.parent.appendChild(card);
  let shown = [], armed = 0;
  const disarm = () => { clearTimeout(armed); armed = 0; del.textContent = "Delete"; };
  function refresh(keep) {
    disarm(); shown = store.list.filter((e) => !o.show || o.show(e));
    h.textContent = "My looks" + (shown.length ? " (" + shown.length + ")" : "");
    sel.innerHTML = ""; sel.appendChild(new Option(shown.length ? "Pick a saved look..." : "No saved looks yet", ""));
    const groups = new Map();
    shown.forEach((e, i) => {
      const g = o.group ? o.group(e) : ""; let to = sel;
      if (g) { if (!groups.has(g)) { const og = document.createElement("optgroup"); og.label = g; sel.appendChild(og); groups.set(g, og); } to = groups.get(g); }
      to.appendChild(new Option(e.name, i));
    });
    const k = keep ? shown.indexOf(keep) : -1; sel.value = k >= 0 ? k : "";
    sel.disabled = !shown.length; del.disabled = k < 0; exp.disabled = !store.list.length;
  }
  const picked = () => (sel.value === "" ? null : shown[+sel.value]);
  const guard = (label, f) => async () => { try { await f(); } catch (e) { console.error(e); o.status(label + ": " + e.message, "err"); } };
  sel.onchange = guard("Could not use that look", async () => { disarm(); const e = picked(); del.disabled = !e; if (!e) return; name.value = e.name; await o.apply(e); });
  save.onclick = guard("Could not save", () => {
    const n = name.value.trim(); if (!n) { name.focus(); return o.status("Type a name for your look first.", "err"); }
    const e = o.current(n), again = store.put([e]); refresh(e); o.status((again ? "Replaced look: " : "Saved look: ") + n, "ok");
  });
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") save.onclick(); });
  del.onclick = guard("Could not delete", () => {
    const e = picked(); if (!e) return;
    if (!armed) { del.textContent = "Sure?"; armed = setTimeout(disarm, 3000); return; }
    store.remove(e); refresh(); o.status("Deleted look: " + e.name + (store.shared ? ", in every Lab that shares your looks." : ""), "ok");
  });
  exp.onclick = guard("Export failed", async () => { const msg = await o.doExport(store.list); if (msg) o.status(msg, "ok"); });
  imp.onclick = guard("Import failed", async () => {
    const r = await o.doImport(); if (!r) return;
    if (!r.looks.length) return o.status("No looks for this app in that file.", "err");
    const again = store.put(r.looks); refresh(r.looks.length === 1 ? store.list.find((x) => x === r.looks[0]) : null);
    o.status("Imported " + r.looks.length + " look(s)" + (again ? ", " + again + " replaced one of the same name" : "") + "." + (r.note ? " " + r.note : ""), "ok");
  });
  let warn = ""; try { warn = store.load(); } catch (e) { warn = "Could not read your saved looks: " + e.message; }
  if (warn) setTimeout(() => o.status(warn, /^\d+ saved/.test(warn) ? "ok" : "err"), 0);
  refresh();
  // looks saved in another Lab turn up by themselves; the name stays picked
  if (store.poll) { const look = () => { const e = picked(); if (!store.poll()) return; refresh(e && store.list.find((x) => Looks.same(x, e))); }; addEventListener("focus", look); setInterval(look, 2000).unref?.(); }
  return { refresh: () => refresh(picked()), store, card };
}
module.exports = { mountHistory, mountLooks, Looks };
