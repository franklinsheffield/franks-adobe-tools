"use strict";
// Lab Studio: Font Remix mode. Prompt -> recipe (Claude with the user's key, or the offline keyword reader) ->
// live specimen (before/after split) -> Export .otf/.ttf with licence, specimen and recipe, or Install.
const path = require("path");
const fs = require("fs");
const SRC = path.join(__dirname, "..", "src", "font");
const R = require(path.join(SRC, "remix.js")), E = require(path.join(SRC, "edits.js")), K = require(path.join(SRC, "keywords.js")), AI = require(path.join(SRC, "ai.js"));
const FONT_DIR = path.join(__dirname, "..", "fonts");
const INDEX = JSON.parse(fs.readFileSync(path.join(FONT_DIR, "index.json"), "utf8")).fonts;
const LINES = ["ABCDEFGHIJKLM", "NOPQRSTUVWXYZ", "abcdefghijklm", "nopqrstuvwxyz", "0123456789 &@?!"];

module.exports = function init(api) {
  const { $, status, tick, ipcRenderer } = api;
  const st = { F: null, fontId: "", fontFile: "", recipe: E.normalize({ edits: [] }), sample: "Science is Magic", split: 0, ok: false, hasKey: false, variants: null, preview: null, busy: false, active: false };

  // ---------- font ----------
  function buildFontList() {
    const sel = $("frFont"); sel.innerHTML = "";
    let grp = null, cat = null;
    for (const f of INDEX) {
      if (f.cat !== cat) { cat = f.cat; grp = document.createElement("optgroup"); grp.label = cat; sel.appendChild(grp); }
      const o = document.createElement("option"); o.value = f.id; o.textContent = f.name; grp.appendChild(o);
    }
    sel.onchange = () => loadBundled(sel.value);
  }
  function loadBundled(id) { const f = INDEX.find((x) => x.id === id); return setFont(fs.readFileSync(path.join(FONT_DIR, f.file)), id, f.name, path.join(FONT_DIR, f.licenceFile)); }
  async function openFont(file) {
    try { setFont(await ipcRenderer.invoke("fs:read", file), "", path.basename(file), ""); $("frFont").value = ""; }
    catch (e) { status("Could not open " + path.basename(file) + ": " + e.message, "err"); }
  }
  function setFont(bytes, id, label, licenceFile) {
    let F;
    try { F = R.open(bytes); } catch (e) { return status("Could not open " + label + ": " + e.message, "err"); }
    st.F = F; st.fontId = id; st.licenceFile = licenceFile; st.variants = null;
    const L = F.licence, badge = $("frLicence");
    badge.textContent = (L.allowed ? "✓ " : "! ") + L.kind + (F.variable ? " · variable font (default style used)" : "") + (F.color ? " · colour layers are not kept" : "");
    badge.className = "licence " + (L.allowed ? "ok" : "warn"); badge.title = L.note;
    $("frLicenceNote").textContent = L.note;
    $("frConfirmRow").hidden = L.allowed; $("frConfirm").checked = false;
    st.ok = L.allowed;
    $("frFamily").value = F.family + " Remix";
    status(F.family + " " + F.style + ": " + F.font.glyphs.length + " glyphs, " + L.kind + " licence", L.allowed ? "ok" : "err");
    render();
  }

  // ---------- recipe panel ----------
  function buildRecipe() {
    const box = $("frEdits"); box.innerHTML = "";
    if (!st.recipe.edits.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = "No edits yet. Type a prompt and press Remix, tap a chip, or add an edit."; box.appendChild(p); }
    st.recipe.edits.forEach((e, i) => {
      const def = E.BY[e.op], card = document.createElement("div"); card.className = "edit";
      const head = document.createElement("div"); head.className = "edit-head";
      const name = document.createElement("span"); name.textContent = def.name; name.title = def.help;
      const btns = document.createElement("div"); btns.className = "row mini";
      for (const [label, tip, fn] of [["↑", "Move up", () => move(i, -1)], ["↓", "Move down", () => move(i, 1)], ["×", "Remove this edit", () => { st.recipe.edits.splice(i, 1); changed(); }]]) {
        const b = document.createElement("button"); b.textContent = label; b.title = tip; b.onclick = fn; btns.appendChild(b);
      }
      head.append(name, btns); card.appendChild(head);
      for (const p of def.params) {
        const row = document.createElement("label"); row.className = "field"; row.title = p[5];
        const n = document.createElement("span"); n.textContent = p[1];
        const r = document.createElement("input"); r.type = "range"; r.min = p[2]; r.max = p[3]; r.step = p[3] - p[2] <= 1 ? 1 : 1; r.value = e[p[0]];
        const o = document.createElement("output"); o.textContent = e[p[0]];
        r.addEventListener("wheel", (ev) => ev.preventDefault() || $("side").scrollBy(0, ev.deltaY), { passive: false });   // no wheel on controls (3.0 rule)
        r.oninput = () => { e[p[0]] = +r.value; o.textContent = r.value; render(); };
        row.append(n, r, o); card.appendChild(row);
      }
      box.appendChild(card);
    });
  }
  function move(i, d) { const j = i + d, a = st.recipe.edits; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; changed(); }
  function buildAdd() {
    const sel = $("frAdd"); sel.innerHTML = '<option value="">Add an edit…</option>';
    for (const e of E.EDITS) { const o = document.createElement("option"); o.value = e.op; o.textContent = e.name + " - " + e.help; sel.appendChild(o); }
    sel.onchange = () => { if (!sel.value) return; st.recipe.edits.push(E.defaults(sel.value)); sel.value = ""; changed(); };
  }
  function setRecipe(recipe, note) { st.recipe = E.normalize(Object.assign({}, recipe, { strength: +$("frStrength").value })); st.variants = null; changed(); if (note) status(note, "ok"); }
  function changed() { buildRecipe(); render(); }

  // ---------- prompts ----------
  async function remix(count) {
    if (!st.F) return;
    const prompt = $("frPrompt").value.trim();
    if (!prompt) return status("Type what you want, for example: rounder, heavier, stencil cuts, a bit rough.", "err");
    if (st.hasKey) {
      status(count > 1 ? "Asking Claude for 4 variations..." : "Asking Claude for a recipe...", "busy");
      try {
        const res = await ipcRenderer.invoke("ai:recipes", AI.request(prompt, { family: st.F.family, style: st.F.style, upm: st.F.upm, xh: st.F.xh, cap: st.F.cap }, count));
        const list = AI.parse(res);
        if (count > 1) return showVariants(list, "Claude");
        return setRecipe(list[0].recipe, "Claude: " + list[0].title);
      } catch (e) { status("AI unavailable (" + e.message + "), using the offline reader.", "err"); await tick(); }
    }
    const base = K.read(prompt);
    if (!base.recipe.edits.length) return status("The offline reader didn't recognise those words. Try words like bold, condensed, rounded, stencil, rough, pixel, outline, 3D.", "err");
    if (count > 1) return showVariants(offlineVariants(base.recipe), "offline reader");
    setRecipe(base.recipe, "Recipe from: " + base.words.join(", "));
  }
  function offlineVariants(recipe) {   // four takes: as read, softer, stronger, reseeded with tweaked amounts
    const scale = (k, seed) => E.normalize({ seed, strength: 100, edits: recipe.edits.map((e) => { const o = Object.assign({}, e); for (const p of E.BY[e.op].params) if (p[6]) o[p[0]] = Math.round(o[p[0]] * k); return o; }) });
    return [{ title: "As written", recipe: scale(1, recipe.seed) }, { title: "Softer", recipe: scale(0.6, recipe.seed + 1) }, { title: "Stronger", recipe: scale(1.4, recipe.seed + 2) }, { title: "Remixed", recipe: scale(0.9 + Math.random() * 0.4, recipe.seed + 3 + Math.floor(Math.random() * 999)) }];
  }
  function showVariants(list, from) {
    st.variants = list; status("4 variations from the " + from + ". Click one to use it.", "ok"); render();
  }

  // ---------- specimen ----------
  let pending = false, rendering = false;
  function render() { pending = true; if (!rendering) loop(); }
  async function loop() {
    rendering = true;
    while (pending) {
      pending = false; await tick();
      if (!st.F || !st.active) break;
      try { st.variants ? drawVariants() : drawSpecimen(); } catch (e) { console.error(e); status("Preview failed: " + e.message, "err"); }
    }
    rendering = false;
  }
  function glyphsFor(F, recipe, text) {
    const only = new Set(); for (const ch of text) { const g = F.font.charToGlyph(ch); if (g) only.add(g.index); }
    const map = new Map(); for (const g of R.remixGlyphs(F, recipe, { only })) map.set(g.index, g);
    return map;
  }
  function drawLine(g, F, map, text, x, y, size, color) {
    const k = size / F.upm; g.fillStyle = color;
    for (const ch of text) {
      const gl = F.font.charToGlyph(ch), r = gl && map.get(gl.index); if (!r) continue;
      g.beginPath();
      for (const c of r.cmds) {
        if (c.type === "M") g.moveTo(x + c.x * k, y - c.y * k); else if (c.type === "L") g.lineTo(x + c.x * k, y - c.y * k);
        else if (c.type === "Q") g.quadraticCurveTo(x + c.x1 * k, y - c.y1 * k, x + c.x * k, y - c.y * k);
        else if (c.type === "C") g.bezierCurveTo(x + c.x1 * k, y - c.y1 * k, x + c.x2 * k, y - c.y2 * k, x + c.x * k, y - c.y * k); else g.closePath();
      }
      g.fill("nonzero"); x += r.adv * k;
    }
    return x;
  }
  function specimenText() { return [st.sample || "Aa"].concat(LINES); }
  function paint(cv, F, recipe, w, h) {
    const text = specimenText(), map = glyphsFor(F, recipe, text.join("")), g = cv.getContext("2d");
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    // size each block so its widest line fits the width (remixed advances, so wide effects never spill over)
    const em = (line) => { let a = 0; for (const ch of line) { const gl = F.font.charToGlyph(ch), r = gl && map.get(gl.index); if (r) a += r.adv; } return a / F.upm || 1; };
    const big = Math.min(h * 0.2, w * 0.92 / em(text[0])), small = Math.min(h * 0.095, w * 0.92 / Math.max(...text.slice(1).map(em)));
    let y = big * 1.05;
    drawLine(g, F, map, text[0], w * 0.04, y, big, "#fff"); y += big * 0.45;
    for (const line of text.slice(1)) { y += small * 1.25; drawLine(g, F, map, line, w * 0.04, y, small, "#fff"); }
  }
  function drawSpecimen() {
    const cv = $("view"), box = $("stage").getBoundingClientRect(), w = Math.max(600, Math.floor(box.width - 40)), h = Math.max(420, Math.floor(box.height - 40));
    cv.width = w; cv.height = h;
    const before = new OffscreenCanvas(w, h), after = new OffscreenCanvas(w, h);
    const t0 = performance.now();
    paint(before, st.F, { edits: [] }, w, h);
    paint(after, st.F, Object.assign({}, st.recipe, { strength: +$("frStrength").value }), w, h);
    const g = cv.getContext("2d"), sx = Math.round(w * st.split / 100);
    g.drawImage(after, 0, 0);
    g.save(); g.beginPath(); g.rect(0, 0, sx, h); g.clip(); g.globalAlpha = 1; g.drawImage(before, 0, 0); g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, 0, sx, h); g.restore();
    g.strokeStyle = "#8fd8ff"; g.lineWidth = 1; g.beginPath(); g.moveTo(sx + 0.5, 0); g.lineTo(sx + 0.5, h); g.stroke();
    g.font = "10px ui-monospace, Menlo, monospace"; g.fillStyle = "#8fd8ff"; if (sx > 60) g.fillText("BEFORE", 8, h - 10); if (sx < w - 60) g.fillText("AFTER", w - 52, h - 10);
    st.preview = after;
    if (!st.busy) status(st.F.family + " - " + (st.recipe.edits.length ? st.recipe.edits.map((e) => E.BY[e.op].name).join(" + ") : "no edits") + " · preview " + Math.round(performance.now() - t0) + " ms", "ok");
  }
  function drawVariants() {
    const cv = $("view"), box = $("stage").getBoundingClientRect(), w = Math.max(600, Math.floor(box.width - 40)), h = Math.max(420, Math.floor(box.height - 40));
    cv.width = w; cv.height = h;
    const g = cv.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    const cw = Math.floor(w / 2), ch = Math.floor(h / 2);
    st.variants.forEach((v, i) => {
      const c = new OffscreenCanvas(cw - 8, ch - 8); paint(c, st.F, v.recipe, cw - 8, ch - 8);
      const x = (i % 2) * cw + 4, y = Math.floor(i / 2) * ch + 4;
      g.drawImage(c, x, y); g.strokeStyle = "rgba(255,255,255,0.35)"; g.strokeRect(x + 0.5, y + 0.5, cw - 9, ch - 9);
      g.font = "11px ui-monospace, Menlo, monospace"; g.fillStyle = "#8fd8ff"; g.fillText((i + 1) + ". " + v.title.toUpperCase(), x + 8, y + ch - 16);
    });
  }
  function clickStage(ev) {
    if (!st.active || !st.variants) return;
    const r = $("view").getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    const i = (y < 0.5 ? 0 : 2) + (x < 0.5 ? 0 : 1), v = st.variants[i]; if (!v) return;
    setRecipe(v.recipe, "Using variation " + (i + 1) + ": " + v.title);
  }

  // ---------- export / install ----------
  const slug = (s) => String(s).replace(/[^A-Za-z0-9 _-]+/g, "").trim() || "Font Remix";
  async function buildFont() {
    if (!st.F) throw new Error("Pick a font first");
    if (!st.ok) throw new Error("Tick the licence box first: this font's licence doesn't clearly allow changes");
    const recipe = Object.assign({}, st.recipe, { strength: +$("frStrength").value }), family = slug($("frFamily").value), format = $("frFormat").value;
    st.busy = true;
    try {
      const glyphs = await R.remixGlyphsAsync(st.F, recipe, null, (p) => status("Remixing " + st.F.font.glyphs.length + " glyphs... " + Math.round(p * 100) + "%", "busy"));
      status("Writing ." + format + "...", "busy"); await tick();
      return { bytes: R.build(st.F, recipe, { family, format, glyphs }), family, format, recipe };
    } finally { st.busy = false; }
  }
  async function exportFont(target) {
    try {
      let file = target;
      if (!file) {
        const fmt = $("frFormat").value;
        file = await ipcRenderer.invoke("dlg:save", { title: "Export font", name: slug($("frFamily").value).replace(/\s+/g, "") + "-Regular." + fmt, filters: [{ name: fmt === "otf" ? "OpenType font" : "TrueType font", extensions: [fmt] }] });
        if (!file) return null;
      }
      const out = await buildFont(), base = file.replace(/\.(otf|ttf)$/i, "");
      await ipcRenderer.invoke("fs:write", file, out.bytes);
      const lic = st.licenceFile && fs.existsSync(st.licenceFile) ? fs.readFileSync(st.licenceFile, "utf8") : st.F.licence.text;
      if (lic) await ipcRenderer.invoke("fs:write", base + "-LICENSE.txt", lic + "\n\n---\n" + out.family + " is a modified version of " + st.F.family + ", made with Font Remix (Lab Studio). It keeps the licence above.\n");
      await ipcRenderer.invoke("fs:write", base + "-recipe.json", JSON.stringify({ app: "Lab Studio Font Remix", source: st.F.family + " " + st.F.style, family: out.family, format: out.format, prompt: $("frPrompt").value, recipe: out.recipe }, null, 1));
      if (st.preview) { const blob = await st.preview.convertToBlob({ type: "image/png" }); await ipcRenderer.invoke("fs:write", base + "-specimen.png", new Uint8Array(await blob.arrayBuffer())); }
      status("Saved " + path.basename(file) + " + licence, recipe and specimen", "ok");
      if (!target) ipcRenderer.invoke("shell:show", file);
      return { file, family: out.family };
    } catch (e) { console.error(e); status("Export failed: " + e.message, "err"); return null; }
  }
  async function install() {
    const os = require("os"), dir = path.join(os.tmpdir(), "lab-studio-fonts"), fmt = $("frFormat").value;
    const file = path.join(dir, slug($("frFamily").value).replace(/\s+/g, "") + "-Regular." + fmt);
    fs.mkdirSync(dir, { recursive: true });
    const r = await exportFont(file); if (!r) return;
    try { const dest = await ipcRenderer.invoke("font:install", file, r.family + " Regular"); status("Installed " + r.family + " (" + dest + "). Restart Photoshop to see it in the font list.", "ok"); }
    catch (e) { status("Install failed: " + e.message, "err"); }
  }

  // ---------- AI key ----------
  async function refreshKey() {
    st.hasKey = await ipcRenderer.invoke("ai:hasKey");
    $("frKeyState").textContent = st.hasKey ? "Claude: on (your key is saved, encrypted)" : "Claude: off. Prompts use the offline reader.";
    $("frKeyState").className = "hint " + (st.hasKey ? "ok" : "");
    $("frKeySave").textContent = st.hasKey ? "Remove key" : "Save key";
    $("frKey").hidden = st.hasKey;
  }

  // ---------- wiring ----------
  function wire() {
    buildFontList(); buildAdd();
    $("frOpenFont").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Open a font", filters: [{ name: "Fonts", extensions: ["ttf", "otf"] }] }); if (f) openFont(f[0]); };
    $("frConfirm").onchange = () => { st.ok = $("frConfirm").checked; };
    $("frSample").oninput = () => { st.sample = $("frSample").value; render(); };
    $("frStrength").oninput = () => { $("frStrengthOut").textContent = $("frStrength").value; render(); };
    $("frSplit").oninput = () => { st.split = +$("frSplit").value; render(); };
    $("frRemix").onclick = () => remix(1);
    $("frVariations").onclick = () => remix(4);
    $("frPrompt").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); remix(1); } };
    $("frClear").onclick = () => setRecipe({ edits: [] }, "Recipe cleared");
    $("frExport").onclick = () => exportFont();
    $("frInstall").onclick = install;
    $("frLoadRecipe").onclick = async () => {
      const f = await ipcRenderer.invoke("dlg:open", { title: "Load a recipe", filters: [{ name: "Font Remix recipe", extensions: ["json"] }] }); if (!f) return;
      try { const j = JSON.parse(new TextDecoder().decode(await ipcRenderer.invoke("fs:read", f[0]))); if (j.prompt) $("frPrompt").value = j.prompt; setRecipe(j.recipe || j, "Loaded " + path.basename(f[0])); } catch (e) { status("Not a recipe file: " + e.message, "err"); }
    };
    $("frKeySave").onclick = async () => {
      if (st.hasKey) await ipcRenderer.invoke("ai:setKey", ""); else { const k = $("frKey").value.trim(); if (!/^sk-ant-/.test(k)) return status("That doesn't look like an Anthropic API key (it starts with sk-ant-).", "err"); await ipcRenderer.invoke("ai:setKey", k); $("frKey").value = ""; }
      refreshKey();
    };
    const chips = $("frChips");
    for (const [label, prompt] of K.CHIPS) {
      const b = document.createElement("button"); b.textContent = label; b.title = "Prompt: " + prompt;
      b.onclick = () => { $("frPrompt").value = prompt; const r = K.read(prompt); setRecipe(r.recipe, label + ": " + r.words.join(", ")); };
      chips.appendChild(b);
    }
    $("view").addEventListener("click", clickStage);
    window.addEventListener("resize", () => { if (st.active) render(); });
    refreshKey(); loadBundled("inter"); $("frFont").value = "inter"; buildRecipe();
  }
  wire();

  return {
    st,
    activate(on) { st.active = on; if (on) render(); },
    openFont, exportFont, render,
    whenIdle: async () => { while (rendering || pending) await new Promise((r) => setTimeout(r, 20)); },
    remix, setRecipe, loadBundled
  };
};
