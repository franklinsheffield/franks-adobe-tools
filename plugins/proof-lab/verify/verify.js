"use strict";
// Proof Lab Verify page logic. Uses window.ProofRecord / ProofCard (inlined by tools/build-proof-verify.js).
(function () {
  const R = window.ProofRecord, Card = window.ProofCard, AI = window.ProofAI, $ = (id) => document.getElementById(id);
  let proofBytes = null, artBytes = null, res = null, urls = [], playing = null;

  R.LIMITS.forEach((l) => { const li = document.createElement("li"); li.textContent = l; $("limits").appendChild(li); });

  function readFile(file) { return new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(new Uint8Array(fr.result)); fr.onerror = no; fr.readAsArrayBuffer(file); }); }
  function wire(dropId, inputId, onBytes) {
    const d = $(dropId), inp = $(inputId);
    inp.addEventListener("change", async () => { if (inp.files[0]) { await onBytes(await readFile(inp.files[0]), inp.files[0].name); } });
    d.addEventListener("dragover", (e) => { e.preventDefault(); d.classList.add("over"); });
    d.addEventListener("dragleave", () => d.classList.remove("over"));
    d.addEventListener("drop", async (e) => { e.preventDefault(); d.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) await onBytes(await readFile(f), f.name); });
  }
  wire("dropProof", "proofFile", async (b, name) => { proofBytes = b; label("dropProof", name); run(); });
  wire("dropArt", "artFile", async (b, name) => { artBytes = b; label("dropArt", name); if (proofBytes) run(); });
  function label(id, name) { const d = $(id); d.classList.add("loaded"); d.querySelector("span").textContent = name; }

  function run() {
    res = R.verify(proofBytes, artBytes || undefined);
    $("result").hidden = false;
    const led = $("led"); led.className = "led " + (res.ok ? "ok" : "bad"); $("ledText").textContent = res.ok ? "VALID" : "CHECK FAILED";
    const v = $("verdict"); v.className = "verdict " + (res.ok ? "ok" : "bad");
    v.textContent = res.ok ? "Record checks out" : "This record does not check out";
    const ul = $("checks"); ul.innerHTML = "";
    res.checks.forEach((c) => { const li = document.createElement("li"); li.className = c.ok ? "" : "bad"; li.textContent = c.detail; ul.appendChild(li); });
    if (!artBytes && res.manifest) { const li = document.createElement("li"); li.className = "bad"; li.style.opacity = ".6"; li.textContent = "No artwork added, so the final image was not compared."; ul.appendChild(li); }
    $("aiCard").hidden = !(res.manifest && res.manifest.aiUse);
    if (!res.manifest) return;
    if (res.manifest.aiUse) $("aiText").textContent = AI.wording(res.manifest.aiUse) || "This page cannot read the statement.";
    const m = res.manifest, st = res.stats;
    $("stats").innerHTML = "";
    [["Title", m.title], ["Artist key", m.artistId, "id"], ["Steps", st.steps], ["Active time", R.fmtDuration(st.activeSeconds)],
      ["Sessions", st.sessions], ["Most layers", st.maxLayers],
      ["Undos", st.process.undos == null ? "not tracked" : st.process.undos], ["Erases", st.process.erases], ["Paint steps", st.process.paint],
      ["Layer changes", st.process.layerChanges], ["Different steps", st.process.tools], ["Started", m.startedAt.replace("T", " ").slice(0, 16) + " UTC"],
      ["Finished", m.final ? m.final.t.replace("T", " ").slice(0, 16) + " UTC" : "not finished"], ["Recorded in", (m.host || m.app) + " · " + m.app + " " + m.appVersion],
      ["Final size", m.final && m.final.w ? m.final.w + " × " + m.final.h : "-"]]
      .forEach(([k, val, cls]) => { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = val; if (cls) dd.className = cls; $("stats").append(dt, dd); });
    urls.forEach(URL.revokeObjectURL); urls = [];
    const withSnap = m.steps.filter((s) => s.snap && res.files[s.snap]);
    withSnap.forEach((s) => { const type = /\.webp$/.test(s.snap) ? "image/webp" : /\.jpg$/.test(s.snap) ? "image/jpeg" : "image/png"; s._url = URL.createObjectURL(new Blob([res.files[s.snap]], { type })); urls.push(s._url); });
    const sc = $("scrub"); sc.max = Math.max(0, withSnap.length - 1); sc.value = sc.max;
    sc.oninput = () => show(withSnap, +sc.value);
    show(withSnap, +sc.value);
    const tl = $("timeline"); tl.innerHTML = "";
    m.steps.forEach((s) => {
      const li = document.createElement("li"); li.className = s.kind === "step" ? "" : "pause"; li.dataset.i = s.i;
      li.innerHTML = "<span></span><span></span><span></span><span></span>";
      li.children[0].textContent = "#" + (s.i + 1); li.children[1].textContent = s.t.slice(11, 19);
      li.children[2].textContent = s.name; li.children[3].textContent = s.layers ? s.layers + " lyr" : "";
      li.onclick = () => { const k = withSnap.indexOf(s); if (k >= 0) { sc.value = k; show(withSnap, k); } };
      tl.appendChild(li);
    });
  }
  function show(list, k) {
    const s = list[k]; if (!s) { $("snap").removeAttribute("src"); $("scrubOut").textContent = "no snapshots"; return; }
    $("snap").src = s._url; $("scrubOut").textContent = (k + 1) + " / " + list.length;
    $("stepInfo").textContent = "#" + (s.i + 1) + "  " + s.t.replace("T", " ").slice(0, 19) + "  " + s.name + (s.layers ? "  · " + s.layers + " layers" : "");
    document.querySelectorAll("#timeline li").forEach((li) => li.classList.toggle("on", +li.dataset.i === s.i));
  }
  $("playBtn").onclick = () => {
    const sc = $("scrub");
    if (playing) { clearInterval(playing); playing = null; $("playBtn").textContent = "Play"; return; }
    if (+sc.value >= +sc.max) sc.value = 0;
    $("playBtn").textContent = "Stop";
    playing = setInterval(() => { if (+sc.value >= +sc.max) { $("playBtn").click(); return; } sc.value = +sc.value + 1; sc.oninput(); }, 220);
  };
  function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  const slug = () => (res.manifest.title || "record").replace(/[^\w-]+/g, "-").toLowerCase();
  $("cardBtn").onclick = async () => {
    if (!res || !res.manifest) return;
    const steps = res.manifest.steps.filter((s) => s._url);
    const imgs = await Promise.all(Card.pickStages(steps, 8).map((s) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = s._url; })));
    const cv = Card.draw($("cardCanvas"), res.manifest, imgs, res.stats);
    cv.toBlob((b) => save(b, slug() + "-process-card.png"), "image/png");
  };
  $("replayBtn").onclick = async () => {
    if (!res || !res.manifest) return;
    const steps = res.manifest.steps.filter((s) => s._url), btn = $("replayBtn");
    if (!steps.length) return;
    btn.disabled = true;
    try {
      const load = (s) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error("snapshot " + (s.i + 1) + " cannot be shown")); im.src = s._url; });
      const blob = await window.ProofReplay.render($("replayCanvas"), res.manifest, load, { onProgress: (f) => (btn.textContent = "Recording " + Math.round(f * 100) + "%") });
      save(blob, slug() + "-replay.webm");
    } catch (e) { $("stepInfo").textContent = "Replay failed: " + e.message; }
    btn.disabled = false; btn.textContent = "Save replay video";
  };
  $("aiBtn").onclick = () => save(new Blob([AI.sheet(res.manifest.aiUse, res.manifest.title)], { type: "text/plain" }), slug() + "-ai-use.txt");
  $("jsonBtn").onclick = () => {
    if (!res || !res.manifest) return;
    const m = res.manifest, rows = m.steps.map((s) => [s.i + 1, s.t, s.kind, JSON.stringify(s.name), s.layers, s.hash].join(","));
    save(new Blob(["step,time,kind,name,layers,hash\n" + rows.join("\n")], { type: "text/csv" }), slug() + "-steps.csv");
  };
  // ?demo loads a demo record (used by the screenshot test)
  if (window.PROOF_DEMO) { proofBytes = window.PROOF_DEMO.proof; artBytes = window.PROOF_DEMO.art; label("dropProof", "demo.proof"); label("dropArt", "demo.png"); run(); }
})();
