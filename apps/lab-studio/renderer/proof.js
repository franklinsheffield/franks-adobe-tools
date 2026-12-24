"use strict";
// Lab Studio Proof mode (Proof Lab PF-13): a process record for artists who work outside Photoshop.
// Point it at the folder your drawing app saves to. Every save (image or working file) becomes a signed step;
// image saves also keep a small snapshot. Finish signs the record and saves a .proof file next to the artwork.
// Evidence of the process, not a certificate. Engines come from plugins/proof-lab/js via npm run sync.
const { ipcRenderer } = require("electron");
const path = require("path");
const fs = require("fs");
const ENG = path.join(__dirname, "..", "engines", "proof-lab");
const R = require(path.join(ENG, "record.js"));
const SHA = require(path.join(ENG, "sha256.js"));
const Card = require(path.join(ENG, "card.js"));
const AI = require(path.join(ENG, "aiuse.js"));
const Replay = require(path.join(ENG, "replay.js"));
const IMG = /\.(png|jpe?g|webp)$/i;
const $ = (id) => document.getElementById(id);

function createProofMode(env) {
  // env: { status(msg, kind), drawSnapshot(canvasSource) }
  const st = { key: null, dir: null, session: null, last: null, maxPx: 1024, startedMs: 0, journal: null, finished: null };
  let base = null;

  async function root() { if (!base) base = path.join(await ipcRenderer.invoke("app:userData"), "proof-lab"); fs.mkdirSync(path.join(base, "journal"), { recursive: true }); return base; }
  async function loadKey() {
    const f = path.join(await root(), "artist-key.json");
    if (fs.existsSync(f)) { const k = JSON.parse(fs.readFileSync(f, "utf8")); if (k.publicKey && k.secretKey) return k; }
    const k = R.newKey();
    fs.writeFileSync(f, JSON.stringify(k));
    return k;
  }
  async function journalStep(step, bytes, manifest) {
    const j = path.join(await root(), "journal");
    if (bytes) fs.writeFileSync(path.join(j, path.basename(step.snap)), Buffer.from(bytes));
    fs.writeFileSync(path.join(j, "manifest.json"), JSON.stringify({ manifest, dir: st.dir }));
  }
  async function journalLoad() {
    try {
      const j = path.join(await root(), "journal"), saved = JSON.parse(fs.readFileSync(path.join(j, "manifest.json"), "utf8")), snaps = {};
      for (const s of saved.manifest.steps) if (s.snap && fs.existsSync(path.join(j, path.basename(s.snap)))) snaps[s.snap] = new Uint8Array(fs.readFileSync(path.join(j, path.basename(s.snap))));
      return { manifest: saved.manifest, snaps, dir: saved.dir };
    } catch (e) { return null; }
  }
  async function journalClear() { const j = path.join(await root(), "journal"); for (const f of fs.readdirSync(j)) fs.unlinkSync(path.join(j, f)); }

  // small PNG snapshot of an image file (never the full-size artwork)
  async function snapOf(bytes) {
    const bm = await createImageBitmap(new Blob([bytes]));
    const s = Math.min(1, st.maxPx / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * s)), h = Math.max(1, Math.round(bm.height * s));
    const c = new OffscreenCanvas(w, h); c.getContext("2d").drawImage(bm, 0, 0, w, h);
    const blob = await c.convertToBlob({ type: "image/png" });
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/png", w: bm.width, h: bm.height, bitmap: bm };
  }
  const onStep = (step, bytes, manifest) => { journalStep(step, bytes, manifest).catch((e) => console.warn("journal: " + e.message)); };

  async function onFile(file) {
    const s = st.session;
    if (!s || s.paused) return;
    let bytes;
    try { bytes = new Uint8Array(fs.readFileSync(file)); } catch (e) { return; }
    const name = "Saved " + path.basename(file) + " · " + SHA.sha256hex(bytes).slice(0, 8);
    let snap = null;
    if (IMG.test(file)) { try { snap = await snapOf(bytes); } catch (e) { /* unreadable mid-write: step without snapshot */ } }
    s.step({ name, w: snap ? snap.w : 0, h: snap ? snap.h : 0 }, snap ? { bytes: snap.bytes, type: snap.type } : undefined);
    if (snap) env.drawSnapshot(snap.bitmap);
    refresh();
  }
  ipcRenderer.on("proofwatch:file", (e, file) => onFile(file).catch((err) => env.status("Proof: " + err.message, "err")));

  async function start(dir) {
    if (st.journal) return env.status("Continue or discard the unfinished record first.", "err");
    dir = typeof dir === "string" ? dir : await ipcRenderer.invoke("dlg:dir", { title: "Choose the folder your drawing app saves this piece to" });
    if (!dir) return;
    st.dir = dir; st.finished = null;
    st.session = R.createSession({ key: st.key, title: $("proofTitle").value.trim() || path.basename(dir), app: "Lab Studio Proof", appVersion: "2.1.0", host: "Lab Studio " + process.platform, onStep });
    st.session.step({ name: "Started watching " + path.basename(dir) });
    st.startedMs = Date.now();
    await ipcRenderer.invoke("proofwatch:start", dir);
    env.status("Recording: every save in " + dir + " becomes a step. Keep Lab Studio open.", "ok");
    refresh();
  }
  function pause() {
    const s = st.session; if (!s) return;
    if (s.paused) { s.resume(); env.status("Recording again.", "ok"); } else { s.pause(); env.status("Paused. Saves are not recorded until you press Resume.", "busy"); }
    refresh();
  }
  async function finish(artFile, outFile) {
    const s = st.session; if (!s) return null;
    if (aiMissing()) { env.status("Tick what AI did in the AI use card, or set it to Not stated. Still recording.", "err"); return null; }
    artFile = typeof artFile === "string" ? artFile : await ipcRenderer.invoke("dlg:openAny", { title: "Pick the finished image you will post", filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "tif", "tiff", "gif"] }] });
    if (!artFile) return null;
    const art = new Uint8Array(fs.readFileSync(artFile));
    let w = 0, h = 0;
    try { const bm = await createImageBitmap(new Blob([art])); w = bm.width; h = bm.height; } catch (e) { /* tiff etc. */ }
    if (s.paused) s.resume();
    s.finish(art, { w, h, aiUse: aiUse() });
    const proof = s.pack();
    outFile = typeof outFile === "string" ? outFile : await ipcRenderer.invoke("dlg:save", { title: "Save the process record", name: path.basename(artFile).replace(/\.[^.]+$/, "") + ".proof", filters: [{ name: "Proof Lab record", extensions: ["proof"] }] });
    if (!outFile) { env.status("The record is signed but not saved: press Finish again to choose where.", "err"); return null; }
    fs.writeFileSync(outFile, Buffer.from(proof));
    await ipcRenderer.invoke("proofwatch:stop");
    await journalClear();
    const res = R.verify(proof, art);
    st.finished = { proof, res, outFile };
    st.session = null; clearAI();
    env.status((res.ok ? "Saved and checked: " : "Saved, but the self-check failed: ") + path.basename(outFile) + ". Share it with the image; anyone can check it on the Verify page.", res.ok ? "ok" : "err");
    refresh();
    return res;
  }
  // 2.1: the AI-use sheet, for one piece at a time (cleared after Finish)
  function aiUse() {
    const mode = $("proofAiMode").value; if (mode === "unset") return null;
    const on = (id) => $("proofAi_" + id).checked;
    return AI.clean({ uses: mode === "none" ? [] : AI.USES.map((u) => u.id).filter(on), realistic: on("realistic"), note: $("proofAiNote").value });
  }
  const aiMissing = () => $("proofAiMode").value === "some" && !AI.USES.some((u) => $("proofAi_" + u.id).checked);
  function refreshAI() {
    const mode = $("proofAiMode").value, v = aiMissing() ? null : aiUse();
    $("proofAiSome").hidden = mode !== "some"; $("proofAiNoteRow").hidden = mode === "unset";
    $("proofAiText").textContent = v ? AI.wording(v) : mode === "some" ? "Tick what AI did." : "Optional. Choose an answer to add a signed AI-use sheet to the record.";
    $("proofAiList").textContent = v && v.uses.length ? AI.advice(v).map((p) => p.name + ": " + AI.ASK[p.ask].toLowerCase()).join("\n") : "";
    $("proofAiSave").disabled = !v;
  }
  function clearAI() { $("proofAiMode").value = "unset"; $("proofAiNote").value = ""; $("proofAiSome").querySelectorAll("input").forEach((i) => (i.checked = false)); refreshAI(); }
  async function saveAI(outFile) {
    const v = aiMissing() ? null : aiUse(); if (!v) return;
    const title = st.session ? st.session.manifest.title : $("proofTitle").value.trim();
    outFile = typeof outFile === "string" ? outFile : await ipcRenderer.invoke("dlg:save", { title: "Save AI-use sheet", name: (title || "piece").replace(/[\\/:*?"<>|]+/g, "-") + "-ai-use.txt", filters: [{ name: "Text", extensions: ["txt"] }] });
    if (!outFile) return;
    fs.writeFileSync(outFile, AI.sheet(v, title));
    env.status("Saved " + path.basename(outFile) + ". Check each platform's page before you post.", "ok");
    return outFile;
  }
  async function saveCard(outFile) {
    if (!st.finished) return env.status("Finish a record first.", "err");
    const { res } = st.finished, steps = res.manifest.steps.filter((s) => s.snap && res.files[s.snap]);
    const imgs = await Promise.all(Card.pickStages(steps, 8).map((s) => createImageBitmap(new Blob([res.files[s.snap]]))));
    const cv = Card.draw(document.createElement("canvas"), res.manifest, imgs, res.stats);
    const blob = await new Promise((ok) => cv.toBlob(ok, "image/png"));
    outFile = typeof outFile === "string" ? outFile : await ipcRenderer.invoke("dlg:save", { title: "Save process card", name: st.finished.outFile.replace(/\.proof$/, "") .split(path.sep).pop() + "-process-card.png" });
    if (!outFile) return;
    fs.writeFileSync(outFile, Buffer.from(await blob.arrayBuffer()));
    env.status("Saved process card " + path.basename(outFile), "ok");
    return outFile;
  }
  // 2.0: signed replay video (every frame stamped with its step code, end card with the record's hashes)
  async function saveReplay(outFile) {
    if (!st.finished) return env.status("Finish a record first.", "err");
    const { res } = st.finished;
    outFile = typeof outFile === "string" ? outFile : await ipcRenderer.invoke("dlg:save", { title: "Save replay video", name: st.finished.outFile.split(path.sep).pop().replace(/\.proof$/, "") + "-replay.webm", filters: [{ name: "WebM video", extensions: ["webm"] }] });
    if (!outFile) return;
    const btn = $("proofReplay"); btn.disabled = true;
    try {
      const blob = await Replay.render(document.createElement("canvas"), res.manifest, (s) => createImageBitmap(new Blob([res.files[s.snap]])),
        { onProgress: (f) => env.status("Recording replay " + Math.round(f * 100) + "%", "busy") });
      fs.writeFileSync(outFile, Buffer.from(await blob.arrayBuffer()));
      env.status("Saved replay " + path.basename(outFile) + ". Every frame carries its step code from the .proof record.", "ok");
      return outFile;
    } catch (e) { env.status("Replay failed: " + e.message, "err"); }
    finally { btn.disabled = false; }
  }
  async function continueJournal() {
    const j = st.journal; if (!j) return;
    try {
      st.session = R.createSession({ key: st.key, restore: j, onStep });
      st.journal = null; st.dir = j.dir; st.startedMs = Date.now();
      if (st.session.paused) st.session.resume();
      if (st.dir && fs.existsSync(st.dir)) await ipcRenderer.invoke("proofwatch:start", st.dir);
      env.status("Continuing “" + st.session.manifest.title + "”.", "ok");
    } catch (e) { env.status("Could not continue: " + e.message, "err"); }
    refresh();
  }
  async function discardJournal() { await journalClear(); st.journal = null; env.status("Unfinished record discarded.", ""); refresh(); }

  function fmt(ms) { const s = Math.floor(ms / 1000); return Math.floor(s / 3600) + ":" + String(Math.floor((s % 3600) / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
  function refresh() {
    const s = st.session, m = s && s.manifest;
    $("proofState").textContent = !s ? (st.finished ? "Record saved" : "Not recording") : s.paused ? "Paused" : "Recording " + fmt(Date.now() - st.startedMs);
    $("proofInfo").textContent = m ? (st.dir || "") + "  ·  " + m.steps.filter((x) => x.kind === "step").length + " steps, " + Object.keys(s.snaps).length + " snapshots" : "Choose the folder your drawing app saves to, then press Start.";
    $("proofStart").disabled = !!s; $("proofPause").disabled = !s; $("proofFinish").disabled = !s;
    $("proofPause").textContent = s && s.paused ? "Resume" : "Pause";
    $("proofCard").disabled = !st.finished; $("proofReplay").disabled = !st.finished;
    $("proofId").textContent = st.key ? R.artistId(st.key.publicKey) : "...";
    $("proofResume").hidden = !(st.journal && !s);
    if (st.journal) $("proofResumeTxt").textContent = "“" + st.journal.manifest.title + "”, " + st.journal.manifest.steps.length + " entries, started " + st.journal.manifest.startedAt.slice(0, 16).replace("T", " ") + " UTC.";
  }

  async function init() {
    $("proofLimits").textContent = "A record shows each save and snapshot made while you worked, linked in order and signed with your key. It is evidence of your process, not a certificate. " + R.LIMITS.join(" ") + " Nothing is uploaded.";
    $("proofStart").onclick = () => start(); $("proofPause").onclick = pause; $("proofFinish").onclick = () => finish();
    $("proofCard").onclick = () => saveCard(); $("proofReplay").onclick = () => saveReplay(); $("proofVerify").onclick = () => ipcRenderer.invoke("proof:verifyWindow");
    $("proofContinue").onclick = continueJournal; $("proofDiscard").onclick = discardJournal;
    for (const u of AI.USES.concat([{ id: "realistic", label: "Looks or sounds real", help: "Turn on when someone could mistake the AI part for a real photo, video or recording. Most platforms ask for a label only then." }])) {
      const l = document.createElement("label"), i = document.createElement("input"); l.className = "proof-tick"; l.title = u.help; i.type = "checkbox"; i.id = "proofAi_" + u.id;
      l.append(i, u.label); $("proofAiSome").appendChild(l);
    }
    $("proofAiFine").textContent = "Your own statement, signed with the record. Rules read " + AI.RULES_READ + ". " + AI.NOT_ADVICE;
    ["proofAiMode", "proofAiSome", "proofAiNote"].forEach((id) => $(id).addEventListener("input", refreshAI)); $("proofAiSave").onclick = () => saveAI(); refreshAI();
    $("proofSize").onchange = () => { st.maxPx = +$("proofSize").value; };
    $("proofKeyOut").onclick = async () => {
      const f = await ipcRenderer.invoke("dlg:save", { title: "Back up artist key", name: "proof-lab-artist-key-" + R.artistId(st.key.publicKey) + ".json", filters: [{ name: "Key", extensions: ["json"] }] });
      if (f) { fs.writeFileSync(f, JSON.stringify(st.key)); env.status("Key saved. Keep it private: it signs your records.", "ok"); }
    };
    $("proofKeyIn").onclick = async () => {
      if (st.session) return env.status("Finish the current record first.", "err");
      const f = await ipcRenderer.invoke("dlg:openAny", { title: "Use a saved artist key", filters: [{ name: "Key", extensions: ["json"] }] });
      if (!f) return;
      try { const k = JSON.parse(fs.readFileSync(f, "utf8")); if (!k.publicKey || !k.secretKey) throw new Error("not a Proof Lab key file"); st.key = k; fs.writeFileSync(path.join(await root(), "artist-key.json"), JSON.stringify(k)); env.status("Using artist key " + R.artistId(k.publicKey), "ok"); refresh(); }
      catch (e) { env.status("Could not use that key: " + e.message, "err"); }
    };
    try { st.key = await loadKey(); } catch (e) { env.status("Proof: could not make an artist key: " + e.message, "err"); }
    st.journal = await journalLoad();
    if (st.journal && st.key && st.journal.manifest.artistKey !== st.key.publicKey) st.journal = null;
    setInterval(() => { if (st.session && !st.session.paused) refresh(); }, 1000);
    refresh();
  }
  return { st, init, start, pause, finish, saveCard, saveReplay, saveAI, aiUse, refreshAI, onFile, refresh };
}
module.exports = { createProofMode };
