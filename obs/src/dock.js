"use strict";
// Lab Console for OBS: a Custom Browser Dock that adds the Lab shader filters
// (obs-shaderfilter) to a source and drives their looks and controls through
// obs-websocket v5. Needs window.LAB = { VERSION, TOOLS, LOOKS, SHADERS, ICONS }
// and ObsSocket (obsws.js); tools/build-obs.js puts all of it in one HTML file.
(function () {
  const LAB = window.LAB, TOOLS = LAB.TOOLS, LOOKS = LAB.LOOKS, ORDER = Object.keys(TOOLS);
  const FILTER_KIND = "shader_filter";
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const store = {
    get(k, d) { try { const v = localStorage.getItem("labobs." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("labobs." + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };

  const S = {
    obs: new ObsSocket(), connected: false, version: "", hasShader: true,
    scene: "", items: [], target: store.get("target", ""), follow: store.get("follow", true), cap: store.get("cap", true),
    tool: store.get("tool", "scanline"), cat: {}, filters: {}, values: {}, look: {}
  };
  for (const t of ORDER) S.values[t] = defaults(t);

  function defaults(t) { const o = {}; for (const p of TOOLS[t].params) o[p.key] = p.def; return o; }
  // colour params: "#RRGGBB" in the dock, 0xAABBGGRR int in obs-shaderfilter settings
  function hexToObs(hex) { const n = parseInt(String(hex).slice(1), 16) || 0; return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0; }
  function obsToHex(v) { v = Number(v) >>> 0; const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255; return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase(); }
  function param(t, key) { return TOOLS[t].params.find((p) => p.key === key); }
  function toObs(t, vals) {
    const o = {};
    for (const k of Object.keys(vals)) {
      const p = param(t, k); if (!p) continue;
      o[k] = p.type === "color" ? hexToObs(vals[k]) : p.type === "int" ? Math.round(vals[k]) : Number(vals[k]);
    }
    return o;
  }
  function fromObs(t, settings) {
    const v = defaults(t);
    for (const p of TOOLS[t].params) if (settings && settings[p.key] != null) v[p.key] = p.type === "color" ? obsToHex(settings[p.key]) : Number(settings[p.key]);
    return v;
  }

  // ---------- status ----------
  function led(state, txt) { $("led").className = "led " + state; $("ledtxt").textContent = txt; }
  let stTimer = 0;
  function status(msg, err) {
    const s = $("status"); s.textContent = msg || ""; s.className = "status" + (err ? " err" : "");
    clearTimeout(stTimer); if (msg && !err) stTimer = setTimeout(() => { s.textContent = ""; }, 4000);
    if (err) led("err", "ERROR"); else if (S.connected) led("", "READY");
  }
  function strip() {
    const s = $("strip"); s.innerHTML = "";
    if (!S.connected) { s.textContent = "Not connected to OBS"; return; }
    const add = (label, val) => { s.appendChild(document.createTextNode(label)); const b = el("b", null, val); s.appendChild(b); };
    add("OBS " + S.version + " · Scene ", S.scene || "-");
    if (!S.hasShader) {
      s.appendChild(el("br"));
      const w = el("span", "warn", "obs-shaderfilter is not installed. Install it, restart OBS, then press REFRESH.");
      s.appendChild(w);
    }
  }
  async function busy(fn) {
    led("busy", "BUSY");
    try { const r = await fn(); if (S.connected) led("", "READY"); return r; } catch (e) { status(e.message || String(e), true); return null; }
  }

  // ---------- connection ----------
  function loadConn() {
    const c = store.get("conn", null);
    if (c) { $("host").value = c.host || "localhost"; $("port").value = c.port || 4455; $("pw").value = c.pw || ""; $("remember").checked = c.remember !== false; }
  }
  async function connect() {
    const host = $("host").value.trim() || "localhost", port = parseInt($("port").value, 10) || 4455, pw = $("pw").value;
    store.set("conn", $("remember").checked ? { host, port, pw, remember: true } : { host, port, remember: false });
    led("busy", "LINKING");
    try {
      await S.obs.connect("ws://" + host + ":" + port, pw);
    } catch (e) { S.connected = false; status(e.message, true); led("err", "OFFLINE"); return; }
    S.connected = true;
    const v = await S.obs.call("GetVersion").catch(() => ({}));
    S.version = v.obsVersion || "";
    await checkPlugin();
    $("connBox").classList.add("hidden"); $("main").classList.remove("hidden");
    led("", "READY");
    await loadScene();
    store.set("auto", true);
    status("Connected to OBS " + S.version);
  }
  async function checkPlugin() {
    try { const k = await S.obs.call("GetSourceFilterKindList"); S.hasShader = (k.sourceFilterKinds || []).includes(FILTER_KIND); }
    catch (e) { S.hasShader = true; }  // obs-websocket older than 5.4 can't list kinds: assume it is there
  }
  function disconnect() {
    S.obs.close(); S.connected = false;
    $("main").classList.add("hidden"); $("connBox").classList.remove("hidden");
    led("off", "OFFLINE"); strip();
  }
  S.obs.on("closed", () => { S.connected = false; disconnect(); status("OBS closed the connection.", true); led("off", "OFFLINE"); });

  // ---------- scene + target ----------
  async function loadScene() {
    const sc = await S.obs.call("GetCurrentProgramScene").catch(() => ({}));
    S.scene = sc.currentProgramSceneName || sc.sceneName || "";
    const list = S.scene ? await S.obs.call("GetSceneItemList", { sceneName: S.scene }).catch(() => ({ sceneItems: [] })) : { sceneItems: [] };
    S.items = (list.sceneItems || []).slice().reverse();      // top of the OBS list first
    const sel = $("target"); sel.innerHTML = "";
    const names = [];
    for (const it of S.items) if (!names.includes(it.sourceName)) names.push(it.sourceName);
    for (const n of names) { const o = el("option", null, n); o.value = n; sel.appendChild(o); }
    if (S.scene) { const o = el("option", null, "Whole scene: " + S.scene); o.value = S.scene; sel.appendChild(o); }
    if (!names.includes(S.target) && S.target !== S.scene) S.target = names[0] || S.scene;
    sel.value = S.target;
    strip();
    await loadFilters();
  }
  async function setTarget(name) {
    if (!name || name === S.target) return;
    S.target = name; store.set("target", name); $("target").value = name;
    await loadFilters();
  }

  // ---------- filters on the target ----------
  function labTool(f) {
    if (f.filterKind !== FILTER_KIND) return null;
    const s = f.filterSettings || {};
    if (s.lab_tool && TOOLS[s.lab_tool]) return s.lab_tool;
    for (const t of ORDER) if (String(f.filterName).indexOf(TOOLS[t].name) === 0) return t;
    return null;
  }
  async function loadFilters() {
    S.filters = {};
    if (S.target) {
      const r = await S.obs.call("GetSourceFilterList", { sourceName: S.target }).catch(() => ({ filters: [] }));
      for (const f of r.filters || []) {
        const t = labTool(f);
        if (t && !S.filters[t]) { S.filters[t] = { name: f.filterName, enabled: f.filterEnabled, settings: f.filterSettings || {}, index: f.filterIndex }; S.values[t] = fromObs(t, f.filterSettings); S.look[t] = (f.filterSettings || {}).lab_look || ""; }
      }
    }
    renderTools(); renderLooks(); renderControls();
  }
  function uniqueName(t) { return TOOLS[t].name; }

  // ---------- 1080p work size ----------
  // A filter runs at its source's size, so a 4K camera costs 4x the pixels. When the source is
  // taller than 1080, the Lab filters sit between two OBS Scaling filters: down to 1080p first,
  // back to full size last, so the source keeps its size in every scene.
  const SCALE_KIND = "scale_filter", DOWN = "Lab · 1080p", UP = "Lab · full size";
  async function sourceSize() {
    if (S.target === S.scene) { const v = await S.obs.call("GetVideoSettings"); return { w: v.baseWidth, h: v.baseHeight }; }
    const it = S.items.find((i) => i.sourceName === S.target);
    if (!it) return null;
    const r = await S.obs.call("GetSceneItemTransform", { sceneName: S.scene, sceneItemId: it.sceneItemId });
    return { w: r.sceneItemTransform.sourceWidth, h: r.sceneItemTransform.sourceHeight };
  }
  async function ensureScale() {
    if (!S.target) return;
    const r = await S.obs.call("GetSourceFilterList", { sourceName: S.target }).catch(() => ({ filters: [] }));
    const fl = r.filters || [], has = (n) => fl.some((f) => f.filterName === n);
    const anyLab = fl.some((f) => labTool(f));
    const rm = async (n) => { if (has(n)) await S.obs.call("RemoveSourceFilter", { sourceName: S.target, filterName: n }); };
    if (!anyLab || !S.cap) { await rm(DOWN); await rm(UP); return; }
    const sz = has(DOWN) ? null : await sourceSize().catch(() => null);
    if (!has(DOWN)) {
      if (!sz || sz.h <= 1080) return;
      const w = Math.round(sz.w * 1080 / sz.h / 2) * 2;
      await S.obs.call("CreateSourceFilter", { sourceName: S.target, filterName: DOWN, filterKind: SCALE_KIND, filterSettings: { resolution: w + "x1080", sampling: "bicubic" } });
      await S.obs.call("CreateSourceFilter", { sourceName: S.target, filterName: UP, filterKind: SCALE_KIND, filterSettings: { resolution: sz.w + "x" + sz.h, sampling: "bicubic" } });
    }
    // back up to full size: sharp pixels for the pixel-style effects, smooth for the rest
    const crisp = fl.some((f) => ["dithers", "decompressor", "scanline"].includes(labTool(f)));
    await S.obs.call("SetSourceFilterSettings", { sourceName: S.target, filterName: UP, filterSettings: { sampling: crisp ? "point" : "bicubic" }, overlay: true });
    await S.obs.call("SetSourceFilterIndex", { sourceName: S.target, filterName: DOWN, filterIndex: 0 });
    const n = (await S.obs.call("GetSourceFilterList", { sourceName: S.target })).filters.length;
    await S.obs.call("SetSourceFilterIndex", { sourceName: S.target, filterName: UP, filterIndex: n - 1 });
  }
  async function createFilter(t, vals, look) {
    const settings = Object.assign({ from_file: false, override_entire_effect: false, shader_text: LAB.SHADERS[t], lab_tool: t, lab_ver: LAB.VERSION, lab_look: look || "" }, toObs(t, vals));
    await S.obs.call("CreateSourceFilter", { sourceName: S.target, filterName: uniqueName(t), filterKind: FILTER_KIND, filterSettings: settings });
  }
  async function addTool(t, vals, look) {
    if (!S.target) throw new Error("Pick a source first.");
    if (!S.hasShader) throw new Error("Install obs-shaderfilter first (see the install guide).");
    await createFilter(t, vals || S.values[t], look);
    await ensureScale();
    await loadFilters();
  }
  // an older dock version wrote a different shader: swap it in place, keep its order
  async function upgradeIfOld(t) {
    const f = S.filters[t];
    if (!f || f.settings.lab_ver === LAB.VERSION) return;
    await S.obs.call("RemoveSourceFilter", { sourceName: S.target, filterName: f.name });
    await createFilter(t, S.values[t], S.look[t]);
    await S.obs.call("SetSourceFilterIndex", { sourceName: S.target, filterName: uniqueName(t), filterIndex: f.index }).catch(() => {});
    if (!f.enabled) await S.obs.call("SetSourceFilterEnabled", { sourceName: S.target, filterName: uniqueName(t), filterEnabled: false });
    await ensureScale();
    await loadFilters();
  }

  async function applyLook(t, look) {
    const vals = Object.assign(defaults(t), look.v);
    await busy(async () => {
      S.values[t] = vals; S.look[t] = look.name;
      if (!S.filters[t]) await addTool(t, vals, look.name);
      else {
        await upgradeIfOld(t);
        const f = S.filters[t];
        await S.obs.call("SetSourceFilterSettings", { sourceName: S.target, filterName: f.name, filterSettings: Object.assign(toObs(t, vals), { lab_look: look.name }), overlay: true });
        if (!f.enabled) { await S.obs.call("SetSourceFilterEnabled", { sourceName: S.target, filterName: f.name, filterEnabled: true }); f.enabled = true; }
        f.settings.lab_look = look.name;
      }
      renderTools(); renderLooks(); renderControls();
      status(TOOLS[t].name + ": " + look.name + " on " + S.target);
    });
  }

  // slider changes: send at most every 60 ms, last value always lands
  const queue = {}; let qTimer = 0;
  function sendParam(t, key, val) {
    S.values[t][key] = val;
    if (!S.filters[t]) return;
    queue[t] = Object.assign(queue[t] || {}, { [key]: val });
    if (!qTimer) qTimer = setTimeout(flush, 60);
  }
  async function flush() {
    qTimer = 0;
    for (const t of Object.keys(queue)) {
      const vals = queue[t]; delete queue[t];
      const f = S.filters[t]; if (!f) continue;
      try { await S.obs.call("SetSourceFilterSettings", { sourceName: S.target, filterName: f.name, filterSettings: toObs(t, vals), overlay: true }); }
      catch (e) { status(e.message, true); }
    }
  }

  // ---------- render ----------
  function renderTools() {
    const box = $("tools"); box.innerHTML = "";
    for (const t of ORDER) {
      const T = TOOLS[t], f = S.filters[t];
      const d = el("div", "tool" + (S.tool === t ? " on" : "")); d.style.setProperty("--c", T.glow); d.title = T.blurb;
      if (LAB.ICONS && LAB.ICONS[t]) { const im = el("img"); im.src = LAB.ICONS[t]; im.alt = ""; d.appendChild(im); }
      d.appendChild(el("div", "tn", T.name.toUpperCase()));
      d.appendChild(el("div", "tc", T.code));
      const b = el("div", "badge " + (f ? (f.enabled ? "lit" : "offb") : "none"), f ? (f.enabled ? "ON" : "OFF") : "—");
      d.appendChild(b);
      d.onclick = () => { S.tool = t; store.set("tool", t); renderTools(); renderLooks(); renderControls(); };
      box.appendChild(d);
    }
    const f = S.filters[S.tool];
    $("addBtn").disabled = !!f || !S.target; $("toggleBtn").disabled = !f; $("removeBtn").disabled = !f;
    $("toggleBtn").textContent = f ? (f.enabled ? "TURN OFF" : "TURN ON") : "ON / OFF";
    $("title").style.setProperty("--tool", TOOLS[S.tool].glow);
    document.getElementById("app").style.setProperty("--tool", TOOLS[S.tool].glow);
  }
  function renderLooks() {
    const t = S.tool, looks = LOOKS[t] || [], cats = [];
    for (const l of looks) if (!cats.includes(l.cat)) cats.push(l.cat);
    if (!S.cat[t] || (S.cat[t] !== "All" && !cats.includes(S.cat[t]))) S.cat[t] = "All";
    const cb = $("cats"); cb.innerHTML = ""; cb.style.setProperty("--cols", Math.min(4, cats.length + 1));
    for (const c of ["All"].concat(cats)) {
      const b = el("button", S.cat[t] === c ? "on" : "", c.toUpperCase());
      b.onclick = () => { S.cat[t] = c; renderLooks(); };
      cb.appendChild(b);
    }
    const g = $("looks"); g.innerHTML = "";
    for (const l of looks) {
      if (S.cat[t] !== "All" && l.cat !== S.cat[t]) continue;
      const b = el("button", "lookbtn" + (S.look[t] === l.name && S.filters[t] ? " cur" : ""));
      b.appendChild(el("span", "ln", l.name.toUpperCase()));
      b.appendChild(el("span", "lc", l.cat.toUpperCase()));
      b.onclick = () => { b.classList.add("flash"); setTimeout(() => b.classList.remove("flash"), 250); applyLook(t, l); };
      g.appendChild(b);
    }
  }
  function fmt(p, v) { return p.step < 1 ? Number(v).toFixed(p.step < 0.1 ? 2 : 1) : String(Math.round(v)); }
  function renderControls() {
    const t = S.tool, box = $("controls"); box.innerHTML = "";
    let group = "";
    for (const p of TOOLS[t].params) {
      if (p.hidden) continue;                       // gradient stop positions etc.: set by looks only
      if (p.group !== group) { group = p.group; box.appendChild(el("div", "grp", group.toUpperCase() + (p.live && group !== "Live" ? "  ·  LIVE" : ""))); }
      const row = el("div", "row ctl"); row.appendChild(el("span", "lbl", p.label.toUpperCase()));
      const v = S.values[t][p.key];
      if (p.widget === "select" && p.options.length > 4) {
        const dd = el("select", "dd");
        for (const [val, lab] of p.options) { const o = el("option", null, lab); o.value = val; if (Number(v) === val) o.selected = true; dd.appendChild(o); }
        dd.onchange = () => sendParam(t, p.key, Number(dd.value));
        row.appendChild(dd);
      } else if (p.widget === "select") {
        const seg = el("div", "seg");
        for (const [val, lab] of p.options) {
          const b = el("button", Number(v) === val ? "on" : "", lab.toUpperCase());
          b.onclick = () => { sendParam(t, p.key, val); for (const x of seg.children) x.classList.remove("on"); b.classList.add("on"); };
          seg.appendChild(b);
        }
        row.appendChild(seg);
      } else if (p.type === "color") {
        const c = el("input"); c.type = "color"; c.value = String(v).toLowerCase();
        c.oninput = () => sendParam(t, p.key, c.value.toUpperCase());
        row.appendChild(c);
        const n = el("span", "hex", String(v).toUpperCase()); c.addEventListener("input", () => { n.textContent = c.value.toUpperCase(); });
        row.appendChild(n);
      } else {
        const r = el("input"); r.type = "range"; r.min = p.min; r.max = p.max; r.step = p.step; r.value = v;
        const n = el("input", "num"); n.value = fmt(p, v);
        r.oninput = () => { n.value = fmt(p, r.value); sendParam(t, p.key, Number(r.value)); };
        n.onchange = () => { let x = Number(n.value); if (!isFinite(x)) x = p.def; x = Math.min(p.max, Math.max(p.min, x)); r.value = x; n.value = fmt(p, x); sendParam(t, p.key, x); };
        r.ondblclick = () => { r.value = p.def; n.value = fmt(p, p.def); sendParam(t, p.key, p.def); };
        row.appendChild(r); row.appendChild(n);
      }
      if (!S.filters[t]) row.classList.add("idle");
      box.appendChild(row);
    }
    renderMine();
  }

  // ---------- my looks ----------
  function mine() { return store.get("mylooks", []); }
  function renderMine() {
    const sel = $("mine"); sel.innerHTML = "";
    const list = mine().filter((m) => m.tool === S.tool);
    if (!list.length) { const o = el("option", null, "No saved " + TOOLS[S.tool].name + " looks yet"); o.value = ""; sel.appendChild(o); }
    for (const m of list) { const o = el("option", null, m.name); o.value = m.name; sel.appendChild(o); }
  }

  // ---------- wire up ----------
  function wire() {
    $("ver").textContent = "v" + LAB.VERSION;
    $("connectBtn").onclick = connect;
    $("pw").addEventListener("keydown", (e) => { if (e.key === "Enter") connect(); });
    $("disconnectBtn").onclick = () => { store.set("auto", false); disconnect(); status("Disconnected"); };
    $("refreshBtn").onclick = () => busy(async () => { await checkPlugin(); await loadScene(); status("Refreshed"); });
    $("follow").checked = S.follow;
    $("follow").onchange = () => { S.follow = $("follow").checked; store.set("follow", S.follow); };
    $("cap").checked = S.cap;
    $("cap").onchange = () => busy(async () => { S.cap = $("cap").checked; store.set("cap", S.cap); await ensureScale(); });
    $("target").onchange = () => busy(() => setTarget($("target").value));
    $("addBtn").onclick = () => busy(async () => { await addTool(S.tool, S.values[S.tool], S.look[S.tool]); status(TOOLS[S.tool].name + " added to " + S.target); });
    $("toggleBtn").onclick = () => busy(async () => {
      const f = S.filters[S.tool]; if (!f) return;
      await S.obs.call("SetSourceFilterEnabled", { sourceName: S.target, filterName: f.name, filterEnabled: !f.enabled });
      f.enabled = !f.enabled; renderTools();
    });
    $("removeBtn").onclick = () => busy(async () => {
      const f = S.filters[S.tool]; if (!f) return;
      await S.obs.call("RemoveSourceFilter", { sourceName: S.target, filterName: f.name });
      await ensureScale();
      await loadFilters(); status(TOOLS[S.tool].name + " removed from " + S.target);
    });
    $("resetBtn").onclick = () => applyLook(S.tool, { name: "", v: defaults(S.tool) });
    $("randomBtn").onclick = () => {
      // shuffle: mix two random looks of this tool, half way
      const L = LOOKS[S.tool]; if (!L || L.length < 2) return;
      const a = L[Math.floor(Math.random() * L.length)], b = L[Math.floor(Math.random() * L.length)], v = {};
      for (const p of TOOLS[S.tool].params) {
        const x = a.v[p.key], y = b.v[p.key], k = Math.random();
        v[p.key] = p.type === "float" ? Math.round((x + (y - x) * k) / p.step) * p.step : (k < 0.5 ? x : y);
      }
      applyLook(S.tool, { name: "Shuffle", v });
    };
    $("saveBtn").onclick = () => {
      const name = $("saveName").value.trim(); if (!name) { status("Type a name first", true); return; }
      const list = mine().filter((m) => !(m.tool === S.tool && m.name === name));
      list.push({ tool: S.tool, name, v: Object.assign({}, S.values[S.tool]) });
      store.set("mylooks", list); $("saveName").value = ""; renderMine(); $("mine").value = name; status("Saved " + name);
    };
    $("mineApply").onclick = () => { const m = mine().find((x) => x.tool === S.tool && x.name === $("mine").value); if (m) applyLook(S.tool, m); };
    $("mineDel").onclick = () => { const n = $("mine").value; if (!n) return; store.set("mylooks", mine().filter((m) => !(m.tool === S.tool && m.name === n))); renderMine(); status("Deleted " + n); };

    const O = S.obs;
    O.on("CurrentProgramSceneChanged", () => busy(loadScene));
    for (const ev of ["SceneItemCreated", "SceneItemRemoved", "InputNameChanged", "SceneNameChanged"]) O.on(ev, () => busy(loadScene));
    O.on("SceneItemSelected", (d) => {
      if (!S.follow) return;
      const it = S.items.find((i) => i.sceneItemId === d.sceneItemId && d.sceneName === S.scene);
      if (it) busy(() => setTarget(it.sourceName));
      else O.call("GetSceneItemSource", { sceneName: d.sceneName, sceneItemId: d.sceneItemId }).then((r) => busy(() => setTarget(r.sourceName))).catch(() => {});
    });
    for (const ev of ["SourceFilterCreated", "SourceFilterRemoved", "SourceFilterNameChanged", "SourceFilterEnableStateChanged"]) {
      O.on(ev, (d) => { if (d.sourceName === S.target && !qTimer) busy(loadFilters); });
    }
    loadConn(); renderTools(); renderLooks(); renderControls(); strip();
    if (store.get("auto", false) && store.get("conn", null)) connect();   // reconnect after OBS restarts the dock
  }
  window.LabDock = { S, connect, applyLook, hexToObs, obsToHex, toObs, fromObs, render: () => { renderTools(); renderLooks(); renderControls(); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
