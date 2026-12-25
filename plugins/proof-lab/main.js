"use strict";
// ======================================================================
// Proof Lab (PF-13): a process record of how a piece was made.
// Start recording, work as usual; every history step is noted and a small snapshot is kept (at most one per
// "snapshot gap"). Finish signs the record with the artist's own key and saves a .proof file next to the
// posted image. Anyone can check it on the Verify page. Evidence of the process, not a certificate.
// ======================================================================
const R = require("./js/record.js");
const AI = require("./js/aiuse.js");
const { createRecorder } = require("./js/recorder.js");
const PP = require("./js/ps-proof.js");
const PS = require("./core/ps-io.js");
const PNG = require("./core/png.js");
const { createUI } = require("./core/ui.js");
const { splitLayout } = require("./core/layout.js");
const BRAND = require("./brand.js");
const { SUITE } = require("./core/brand.js");
const HELP = require("./help.js");
const LabLicence = require("./js/licence.js");
const nacl = require("./js/nacl-fast.js");
const Zip = require("./js/zipstore.js");
const TITLE = BRAND.NAME, CODE = "PF-13", GLOW = "#ff7eb6";
PS.configure({ appName: TITLE, presetFile: "settings.json", exportName: "proof-lab-settings.json" });

const DEFAULTS = { gapS: 20, maxPx: 1024, finishWith: "png", saveTo: "ask" };
// the AI-use sheet belongs to one piece: it is never loaded from saved settings and is cleared after Finish
const AI_DEFAULTS = { aiMode: "unset", aiRealistic: false, aiNote: "" };
AI.USES.forEach((u) => (AI_DEFAULTS["ai_" + u.id] = false));
let state = Object.assign({}, DEFAULTS, AI_DEFAULTS), key = null, journal = null, built = false, timer = null, clock = null, startedMs = 0, busy = false;
const refs = {};
// ---- Lab licence (2.0): a Proof Lab key from the Lab Store. Records are evidence, so they are never marked:
// past the trial an unlicensed panel can still finish and verify, but cannot start NEW records.
function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* no storage */ } }
function licDevice() {
  let d = null;
  try { d = LabLicence.deviceFrom(require("os"), nacl); } catch (e) { /* host without os */ }
  d = d || lsGet("proof-lab:device");
  if (!d) { d = Array.from(nacl.randomBytes(16), (b) => b.toString(16).padStart(2, "0")).join(""); lsSet("proof-lab:device", d); }
  return d;
}
const lic = LabLicence.create({ app: "proof", nacl, device: licDevice(), storage: { get: () => lsGet("lab-licence:proof"), set: (v) => lsSet("lab-licence:proof", v) } });
function licState() {
  const s = lic.state();
  if (s.status === "trial") s.text = s.text.replace("Everything is on.", "Records you make stay yours.");
  if (s.limited) s.text = s.text.replace(/exports carry a small 'Lab trial' mark\./, "new records need a licence key. Records you already made still finish and verify.");
  return s;
}
const recorder = createRecorder({ readState: PP.readState, snapshot: () => PP.snapshot(state.maxPx), minGapS: state.gapS });

const ui = createUI({ getState: () => state, onChange: () => { recorder.setGap(state.gapS); PS.saveData("settings.json", state).catch(() => {}); refresh(); },
  brand: "console", arcade: true, glass: "PF-13", glow: GLOW, storeKey: BRAND.LEGACY, helpText: HELP });
const { el, card, selectRow, checkRow, textRow } = ui;

function setStatus(msg, isErr) {
  if (!refs.status) return;
  refs.status.textContent = msg;
  refs.status.className = "status" + (isErr ? " err" : "");
  if (isErr && refs.led) refs.led.set("err");
}
function setLed() {
  if (!refs.led) return;
  const s = recorder.session, txt = refs.led.node.querySelector(".ledtxt"), dot = refs.led.node.querySelector(".led");
  if (s && !s.paused) { refs.led.set("ready"); dot.className = "led rec"; txt.textContent = "REC"; }
  else if (s) { refs.led.set("busy"); txt.textContent = "PAUSED"; }
  else refs.led.set(busy ? "busy" : "ready");
}
function fmtClock(ms) { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return (h ? h + ":" : "") + String(m).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
function refresh() {
  if (!built) return;
  const s = recorder.session, m = s && s.manifest;
  const steps = m ? m.steps.filter((x) => x.kind === "step").length : 0;
  refs.big.textContent = !s ? "Not recording" : s.paused ? "Paused" : "Recording " + fmtClock(Date.now() - startedMs);
  refs.doc.textContent = m ? "“" + m.title + "”  ·  " + steps + " steps  ·  " + Object.keys(s.snaps).length + " snapshots" : "Open your document, then press Start.";
  toggle(refs.start, !s && !busy); toggle(refs.pause, !!s && !busy); toggle(refs.finish, !!s && !busy);
  refs.pause.textContent = s && s.paused ? "Resume" : "Pause";
  refs.idTxt.textContent = key ? R.artistId(key.publicKey) : "...";
  refs.resumeCard.style.display = journal && !s ? "" : "none";
  if (journal) refs.resumeTxt.textContent = "“" + journal.manifest.title + "”, " + journal.manifest.steps.length + " entries, started " + journal.manifest.startedAt.slice(0, 16).replace("T", " ") + " UTC.";
  refreshAI();
  setLed();
}
// what the AI-use card says now: null = not stated
function aiUse() {
  if (state.aiMode === "unset") return null;
  return AI.clean({ uses: state.aiMode === "none" ? [] : AI.USES.map((u) => u.id).filter((id) => state["ai_" + id]), realistic: state.aiRealistic, note: state.aiNote });
}
const aiMissing = () => state.aiMode === "some" && !AI.USES.some((u) => state["ai_" + u.id]);
function refreshAI() {
  const some = state.aiMode === "some", v = aiMissing() ? null : aiUse();
  refs.aiSome.style.display = some ? "" : "none";
  refs.aiNote.style.display = state.aiMode === "unset" ? "none" : "";
  refs.aiText.textContent = v ? AI.wording(v) : some ? "Tick what AI did." : "Optional. Choose an answer to add a signed AI-use sheet to the record.";
  refs.aiList.textContent = v && v.uses.length ? AI.advice(v).map((p) => p.name + ": " + AI.ASK[p.ask].toLowerCase()).join("\n") : "";
  toggle(refs.aiSave, !!v);
}
async function saveAI() {
  const v = aiMissing() ? null : aiUse(); if (!v) return;
  const st = PP.readState(), s = recorder.session, title = s ? s.manifest.title : st ? st.title : "Untitled";
  try { if (await PP.saveBytes(title + "-ai-use.txt", Zip.utf8(AI.sheet(v, title)), ["txt"], state.saveTo === "folder")) setStatus("AI-use sheet saved. Check each platform's page before you post."); }
  catch (e) { setStatus(e.message, true); }
}
function refreshLic(extra) {
  if (!refs.licTxt) return;
  const s = licState();
  refs.licTxt.textContent = (extra ? extra + " " : "") + s.text;
  refs.licRem.style.display = s.licensed ? "" : "none";
}
function toggle(b, on) { if (on) b.removeAttribute("disabled"); else b.setAttribute("disabled", "true"); }
function showSnap(bytes) { if (bytes && refs.snap) refs.snap.setAttribute("src", "data:image/png;base64," + PNG.toBase64(bytes)); }
const onStep = (step, bytes, manifest) => { if (bytes) showSnap(bytes); PP.journalStep(step, bytes, manifest).catch((e) => console.warn("journal: " + e.message)); refresh(); };

function run() {
  clearInterval(timer); clearInterval(clock);
  timer = setInterval(() => recorder.tick().catch(() => {}), 2000);
  clock = setInterval(refresh, 1000);
}
async function start() {
  if (licState().limited) { setStatus("Your Proof Lab trial has ended: enter a licence key in the Licence card to start new records.", true); return; }
  const st = PP.readState();
  if (!st) return setStatus("Open the document you are working on first.", true);
  if (journal) return setStatus("Continue or discard the unfinished record first.", true);
  const s = R.createSession({ key, title: st.title, app: TITLE, appVersion: "2.1.0", host: PP.host(), onStep });
  startedMs = Date.now();
  await recorder.start(s, st);
  run();
  setStatus("Recording. Work as usual; keep this panel open. Pause any time.");
  refresh();
}
async function pause() {
  const s = recorder.session; if (!s) return;
  if (s.paused) { s.resume(); await recorder.tick(true); setStatus("Recording again."); }
  else { await recorder.tick(); s.pause(); setStatus("Paused. Nothing is recorded until you press Resume. The pause shows on the timeline."); }
  refresh();
}
async function finish() {
  const s = recorder.session; if (!s || busy) return;
  if (aiMissing()) return setStatus("Tick what AI did in the AI use card, or set it to Not stated. Still recording.", true);
  busy = true; refresh(); refs.led.set("busy");
  try {
    if (s.paused) s.resume();
    await recorder.tick(true);
    let art;
    if (state.finishWith === "png") {
      setStatus("Exporting the finished image...");
      const full = await PP.fullPNG();
      const where = await PP.saveBytes(s.manifest.title + ".png", full.bytes, ["png"], state.saveTo === "folder");
      if (!where) { setStatus("Finish cancelled: still recording."); return; }
      art = { bytes: full.bytes, w: full.w, h: full.h };
    } else {
      const picked = await PP.pickArtwork();
      if (!picked) { setStatus("Finish cancelled: still recording."); return; }
      art = { bytes: picked.bytes, w: 0, h: 0 };
    }
    s.finish(art.bytes, { w: art.w, h: art.h, aiUse: aiUse() });
    const proof = s.pack();
    const saved = await PP.saveBytes(s.manifest.title + ".proof", proof, ["proof"], state.saveTo === "folder");
    if (!saved) { setStatus("The record is signed but was not saved. Press Finish again to choose where.", true); return; }
    recorder.stop(); clearInterval(timer); clearInterval(clock);
    await PP.journalClear(); journal = null;
    Object.assign(state, AI_DEFAULTS); ui.refreshAll();
    const ok = R.verify(proof, art.bytes).ok;
    setStatus((ok ? "Saved and checked. " : "Saved, but the self-check failed: tell Frank. ") + "Post the image and share the .proof file; anyone can open it on the Proof Lab Verify page.");
  } catch (e) {
    setStatus("Finish failed: " + (e.message || e) + ". Still recording, so nothing is lost.", true);
  } finally { busy = false; refresh(); }
}
async function continueJournal() {
  const st = PP.readState();
  if (!st) return setStatus("Open the document first, then press Continue.", true);
  try {
    const s = R.createSession({ key, restore: journal, onStep });
    journal = null;
    startedMs = Date.now();
    if (s.paused) s.resume();
    await recorder.start(s, st);
    run();
    setStatus("Continuing “" + s.manifest.title + "”. The gap shows on the timeline as a new session.");
  } catch (e) { setStatus("Could not continue: " + e.message, true); }
  refresh();
}
async function discardJournal() { await PP.journalClear(); journal = null; setStatus("Unfinished record discarded."); refresh(); }

function build(root) {
  ui.clear(root);
  const lay = splitLayout(root, el);
  root.classList.add("brand-console", "arcade", "glass");
  refs.led = ui.brand.header({ title: TITLE, code: CODE }); refs.led.node.classList.add("slim");
  lay.pinned.appendChild(refs.led.node);
  refs.big = el("div", { class: "pl-big", text: "Not recording" });
  refs.doc = el("div", { class: "info" });
  refs.snap = el("img", { class: "pl-snap", alt: "" });
  refs.start = el("button", { class: "apply", text: "Start" });
  refs.pause = el("button", { class: "apply", text: "Pause" });
  refs.finish = el("button", { class: "apply", text: "Finish" });
  refs.start.addEventListener("click", start); refs.pause.addEventListener("click", pause); refs.finish.addEventListener("click", finish);
  ui.helpAt(refs.start, { key: "start", name: "Start", kind: "button" }); ui.helpAt(refs.pause, { key: "pause", name: "Pause", kind: "button" }); ui.helpAt(refs.finish, { key: "finish", name: "Finish", kind: "button" });
  refs.status = el("div", { class: "status", text: "Ready." });
  lay.pinned.appendChild(card("Record", [refs.big, refs.doc, refs.snap, el("div", { class: "row even" }, [refs.start, refs.pause, refs.finish]), refs.status], { fold: false }));

  const sc = lay.scroller;
  refs.resumeTxt = el("div", { class: "info" });
  const cont = el("button", { class: "btn small", text: "Continue" }), drop = el("button", { class: "btn small", text: "Discard" });
  cont.addEventListener("click", continueJournal); drop.addEventListener("click", discardJournal);
  refs.resumeCard = card("Unfinished record", [refs.resumeTxt, el("div", { class: "row even" }, [cont, drop])], { fold: false });
  sc.appendChild(refs.resumeCard);

  refs.aiText = el("div", { class: "info" }); refs.aiList = el("div", { class: "info pl-ai" });
  refs.aiSave = el("button", { class: "btn small", text: "Save AI-use sheet" }); refs.aiSave.addEventListener("click", saveAI);
  ui.helpAt(refs.aiSave, { key: "ai.save", name: "Save AI-use sheet", kind: "button" });
  refs.aiSome = el("div", {}, AI.USES.map((u) => checkRow(u.label, "ai_" + u.id)).concat([checkRow("Looks or sounds real", "aiRealistic")]));
  refs.aiNote = textRow("Note", "aiNote", "Tools used, or anything to add");
  sc.appendChild(card("AI use", [
    selectRow("AI in this piece", "aiMode", [{ v: "unset", l: "Not stated" }, { v: "none", l: "No AI used" }, { v: "some", l: "Some AI used" }]),
    refs.aiSome, refs.aiNote, refs.aiText, refs.aiList, el("div", { class: "row even" }, [refs.aiSave]),
    el("div", { class: "pl-limits", text: "Your own statement, signed with the record. Rules read " + AI.RULES_READ + ". " + AI.NOT_ADVICE }),
  ]));

  sc.appendChild(card("Settings", [
    selectRow("Snapshot gap", "gapS", [{ v: 10, l: "10 s" }, { v: 20, l: "20 s" }, { v: 30, l: "30 s" }, { v: 60, l: "1 min" }, { v: 120, l: "2 min" }]),
    selectRow("Snapshot size", "maxPx", [{ v: 512, l: "512 px" }, { v: 768, l: "768 px" }, { v: 1024, l: "1024 px" }]),
    selectRow("Finish with", "finishWith", [{ v: "png", l: "Export a PNG of this document" }, { v: "pick", l: "My own exported file" }]),
    selectRow("Save to", "saveTo", [{ v: "ask", l: "Ask every time" }, { v: "folder", l: "My Proof Lab folder" }]),
    refs.folderRow = el("div", { class: "row even" }, [refs.folderBtn = el("button", { class: "btn small", text: "Choose folder" })]),
  ]));
  refs.folderBtn.addEventListener("click", async () => { try { const p = await PP.chooseFolder(); if (p) setStatus("Records will be saved in " + p + "."); } catch (e) { setStatus(e.message, true); } });
  ui.helpAt(refs.folderBtn, { key: "saveFolder", name: "Choose folder", kind: "button" });

  refs.idTxt = el("div", { class: "pl-id", text: "..." });
  const ex = el("button", { class: "btn small", text: "Back up key" }), im = el("button", { class: "btn small", text: "Use a saved key" });
  ex.addEventListener("click", async () => { try { if (await PP.exportKey(key)) setStatus("Key saved. Keep it private: it signs your records."); } catch (e) { setStatus(e.message, true); } });
  im.addEventListener("click", async () => { if (recorder.session) return setStatus("Finish the current record first.", true); try { const k = await PP.importKey(); if (k) { key = k; setStatus("Using artist key " + R.artistId(k.publicKey) + "."); refresh(); } } catch (e) { setStatus(e.message, true); } });
  ui.helpAt(ex, { key: "key.export", name: "Back up key", kind: "button" }); ui.helpAt(im, { key: "key.import", name: "Use a saved key", kind: "button" });
  sc.appendChild(card("Artist key", [el("div", { class: "info", text: "Your records are signed with this key. Use the same key on every computer so all your records match." }), refs.idTxt, el("div", { class: "row even" }, [ex, im])]));

  refs.licTxt = el("div", { class: "info" });
  refs.licKey = el("input", { type: "text", class: "pl-key", placeholder: "Paste your key (LAB2-...)" });
  const act = el("button", { class: "btn small", text: "Activate" }), buy = el("button", { class: "btn small", text: "Buy" }), rem = el("button", { class: "btn small", text: "Remove" });
  act.addEventListener("click", async () => {
    refs.licTxt.textContent = "Checking...";
    const r = await lic.enter(refs.licKey.value);
    const err = { invalid_key: "That is not a valid Lab key. Copy the whole key from your receipt email.", wrong_app: "That key is for another Lab.", device_limit: "This key is already active on 3 computers.", order_not_active: "That order was refunded or disputed." };
    if (r.ok) refs.licKey.value = "";
    refreshLic(r.ok ? "Thank you!" : err[r.error] || "The store said no (" + r.error + ").");
  });
  buy.addEventListener("click", () => { try { require("uxp").shell.openExternal(lic.buyUrl); } catch (e) { setStatus("Buy Proof Lab at " + lic.buyUrl); } });
  rem.addEventListener("click", async () => { await lic.remove(); refreshLic("Key removed from this computer."); });
  refs.licRem = rem;
  sc.appendChild(card("Licence", [refs.licTxt, refs.licKey, el("div", { class: "row even" }, [act, buy, rem])]));

  sc.appendChild(card("What a record shows", [el("div", { class: "pl-limits", text: "A record shows the steps and snapshots made while you worked, linked in order and signed with your key. " +
    "It is evidence of your process, not a certificate. " + R.LIMITS.join(" ") + " Nothing is uploaded: you choose what to share." })]));
  sc.appendChild(el("div", { class: "sub", text: CODE + "  ·  " + SUITE }));
  ui.evenRows(root);
  built = true;
  refresh();
}

async function init() {
  if (built) return;
  try { const saved = await PS.loadData("settings.json"); if (saved) state = Object.assign({}, DEFAULTS, saved, AI_DEFAULTS); } catch (e) { /* defaults */ }
  recorder.setGap(state.gapS);
  build(document.getElementById("app"));
  try { key = await PP.loadKey(); } catch (e) { setStatus("Could not make an artist key: " + e.message, true); }
  journal = await PP.journalLoad();
  if (journal && journal.manifest && journal.manifest.artistKey !== (key && key.publicKey)) journal = null;
  if (journal) setStatus("An unfinished record was found (Photoshop closed while recording). Continue it or discard it.");
  PP.listen(() => { recorder.tick().catch(() => {}); });
  refresh(); refreshLic();
  lic.refresh().then(() => refreshLic()).catch(() => {});
}

try {
  const { entrypoints } = require("uxp");
  entrypoints.setup({ panels: { proofLabPanel: { create() { init(); }, show() { if (!built) init(); },
    menuItems: [{ id: "verify", label: "About the Verify page" }, { id: "about", label: "About " + TITLE }],
    invokeMenu(id) {
      if (id === "verify") setStatus("Open proof-lab-verify.html (in the Proof Lab download) in any browser and drop a .proof file on it. It works offline.");
      else setStatus(TITLE + "  |  " + CODE + "  |  " + SUITE + ". Hover any control for help.");
    } } } });
} catch (e) { /* older hosts */ }
setTimeout(() => { init(); }, 0);

const _api = { _test: { get state() { return state; }, refs, recorder, start, pause, finish, init, ui, saveAI, aiUse, lic, licState, get key() { return key; } } };
try { window.__proofLab = _api; } catch (e) { /* console access for smoke tests */ }
if (typeof module !== "undefined" && module && module.exports) module.exports = _api;
