"use strict";
// Lab licence for the Photoshop effect panels: the free week, the Licence card, and the check in front of Apply.
//   const licence = require("./licence/gate.js").create("glow");
//   if (!licence.allow(setStatus)) return;              // first line of Apply: false once the week is over and no key is in
//   licence.cards(ui).forEach((c) => root.appendChild(c));   // [] while licensing is off, so nothing changes in private builds
// After the week the panel still opens, previews and saves looks; it only stops writing into documents.
// Canonical copy: shared/lab-licence/. Copies are made by tools/sync-licence.js.
const LabLicence = require("./licence.js");
const nacl = require("./nacl-fast.js");

const ERR = {
  invalid_key: "That is not a valid Lab key. Copy the whole key from your receipt email.", wrong_app: "That key is for another Lab.",
  device_limit: "This key is already active on 3 computers. Press Remove on one of them first.", order_not_active: "That order was refunded or disputed, so its key is off."
};
function read(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* no storage */ } }
function device() {
  let d = "";
  try { d = LabLicence.deviceFrom(require("os"), nacl); } catch (e) { /* host without os */ }
  if (!d) d = read("lab-licence:device");
  if (!d) { d = Array.from(nacl.randomBytes(16), (b) => b.toString(16).padStart(2, "0")).join(""); write("lab-licence:device", d); }
  return d;
}

// o is for tests: { pem, storage, device, fetch, now, open }
function create(app, o) {
  o = o || {};
  const lic = LabLicence.create({
    app, nacl, pem: o.pem, now: o.now, fetch: o.fetch, device: o.device || device(), policy: { mode: "trial-lock" },
    storage: o.storage || { get: () => read("lab-licence:" + app), set: (v) => write("lab-licence:" + app, v) }
  });
  const refs = {};
  function render(extra) {
    if (!refs.text) return;
    const s = lic.state();
    refs.text.textContent = (extra ? extra + " " : "") + s.text;
    refs.remove.style.display = s.licensed ? "" : "none";
  }
  async function activate() {
    refs.text.textContent = "Checking...";
    const r = await lic.enter(refs.key.value);
    if (r.ok) refs.key.value = "";
    render(r.ok ? "Thank you!" : (ERR[r.error] || "The store said no (" + r.error + ").") + (r.apps ? " It unlocks: " + r.apps.join(", ") + "." : ""));
    return r;
  }
  function buy() {
    const sorry = () => render("Buy a key at " + lic.buyUrl + ".");
    try { const r = o.open ? o.open(lic.buyUrl) : require("uxp").shell.openExternal(lic.buyUrl); if (r && r.catch) r.catch(sorry); } catch (e) { sorry(); }
  }
  function cards(ui) {
    if (!lic.state().on) return [];
    const el = ui.el, button = (text, title, fn) => { const b = el("button", { class: "btn small", text, title }); b.addEventListener("click", fn); return b; };
    refs.text = el("div", { class: "info lic-text" });
    refs.key = el("input", { type: "text", class: "lic-key", placeholder: "Paste your key (LAB2-...)" });
    refs.remove = button("Remove", "Take the key off this computer so you can use it on another", async () => { await lic.remove(); render("Key removed from this computer."); });
    const card = ui.card("Licence", [refs.text, refs.key, el("div", { class: "row even" }, [
      button("Activate", "Check this key and unlock the Lab", activate), button("Buy a key", "Opens the Lab Store in your browser", buy), refs.remove])]);
    render();
    lic.refresh().then(() => render()).catch(() => {});
    return [card];
  }
  function allow(setStatus) {
    const s = lic.state();
    if (!s.locked) return true;
    setStatus(s.text, true);
    return false;
  }
  return { allow, cards, activate, state: () => lic.state(), lic, refs };
}
module.exports = { create };
