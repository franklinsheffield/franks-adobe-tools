// Figure Lab (FL-12) renderer: Draw (front / side / top views, photo import), Build 3D (Inflate, Turnaround,
// free AI Sculpt), Rig + Motion (auto rig, puppet posing, keyframes, motion library, wireframe looks), export.
import { Viewport, loadGLBMesh } from "./view3d.js";
import { PAGE, samplePip } from "../src/sample.js";
import { fillPolygon, smoothClosed, thin, polygonArea, partsFromDrawing, partsFromColours, toRLE, fromRLE, bbox, makeMask } from "../src/mask.js";
import { inflateCharacter, normals } from "../src/inflate.js";
import { carve, assignParts } from "../src/carve.js";
import { buildRig, skinWeights, humanoidMissing, guessKinds } from "../src/rig.js";
import { evaluate, setKey, reduceKeys, emptyPose, clonePose, aim, ik2, jointPositions, libraryClip, LIBRARY, parentWorldQuat } from "../src/anim.js";
import { allMoves, GROUPS } from "../src/motion/library.js";
import { figureTarget, moveClip, canMove } from "../src/motion/figure.js";
import { writeGLB } from "../src/glb.js";
import { quat, v3 } from "../src/geom.js";
import { PROVIDERS } from "../src/ai.js";
import { guideLines, aPoseGhost, check as checkViews, splitSheet, SHEET_ORDER } from "../src/turnaround.js";
import * as Clean from "../src/clean.js";
import { projectViews } from "../src/project.js";
import { fixHands, addFingerBones, fingerWeights, fixFace } from "../src/fix.js";

const req = window.require;
const { ipcRenderer } = req ? req("electron") : { ipcRenderer: null };
const LAB = req ? req("../src/link/lab-link.cjs") : null; // hands characters to Pixel Scape (shared/lab-link)
const $ = (id) => document.getElementById(id);
const W = PAGE.w, H = PAGE.h;
const PALETTE = ["#f2d0a4", "#5aa9d6", "#2c3e57", "#ff7ac8", "#5effc8", "#ffd23f", "#ff7a6b", "#101418", "#ffffff", "#9b7bff", "#7a5230", "#3fae5a", "#c94b4b", "#e9e3d6", "#8fd8ff"];
const KINDS = ["body", "head", "arm", "leg", "tail", "other"];
const VIEW_HINT = {
  front: "Front view. One closed outline per body part: body first, then head, arms, legs.",
  side: "Side view, facing right. Draw the whole figure's side outline at the same height as the front.",
  back: "Back view, seen from behind. Trace over the faint mirrored front so height and width match.",
  top: "Optional. Seen from above, the figure's front toward the bottom of the page."
};
const ENGINE_HINT = {
  inflate: "Puffs each front-view part into a rounded shape. Instant, keeps the hand-drawn look.",
  turnaround: "Carves the front, side (and top) outlines into one shape. Best for depth: noses, bellies, hats.",
  ai: "Free AI: on this Mac (full quality, no quota) or on Hugging Face. Uses your drawings or up to 4 photos. Rigged here like any drawing."
};

// ---------- state ----------
let uid = 1;
const newView = () => ({ parts: [], details: [], photo: null, usePhoto: false });
let doc = blankDoc();
function blankDoc() { return { name: "Untitled figure", views: { front: newView(), side: newView(), back: newView(), top: newView() }, build: { engine: "inflate", puff: 1, back: 1, gap: 0.06, smooth: 2, res: 96, soften: 2 }, clips: [] }; }
let view = "front", tool = "part", color = PALETTE[1], lineW = 5, selPart = null;
let undo = [], redo = [];
let fig = null; // { mesh, rig, skin, texture, engine }
let ai = { images: [], turns: { y: 0, x: 0 }, glb: null };
let localReady = false;
const LOCAL_LABELS = { hunyuan2mv: "Hunyuan3D-2mv on this Mac (front/side/back)", trellis2: "TRELLIS.2 on this Mac (one image, most detail)" };
let clipIdx = 0, time = 0, playing = false, loop = true, recording = false, lastRec = -1, pose = emptyPose();
let tab = "draw", filePath = null;

function msg(t, err) { const m = $("msg"); m.textContent = t; m.className = err ? "err" : ""; }
function snapshot() { return JSON.stringify(doc.views); }
function pushUndo() { undo.push(snapshot()); if (undo.length > 60) undo.shift(); redo = []; }
function restore(s) { doc.views = JSON.parse(s); maskCache.clear(); renderParts(); draw(); }

// part masks (outline -> filled mask, or a stored mask from a photo)
const maskCache = new Map();
function maskOf(p) {
  const key = p.id + ":" + (p.rev || 0);
  if (maskCache.has(key)) return maskCache.get(key);
  const m = p.outline ? fillPolygon(p.outline, W, H) : p.rle ? fromRLE(p.rle) : makeMask(W, H);
  maskCache.set(key, m); return m;
}
const ordered = (parts) => parts.slice().sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));

// ---------- 2D drawing ----------
const cv = $("draw2d"), ctx = cv.getContext("2d");
let fit = { s: 1, ox: 0, oy: 0 };
function sizeCanvas() {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.max(10, r.width * dpr); cv.height = Math.max(10, r.height * dpr);
  const s = Math.min((r.width - 40) / W, (r.height - 40) / H);
  fit = { s: s * dpr, ox: (r.width * dpr - W * s * dpr) / 2, oy: (r.height * dpr - H * s * dpr) / 2, dpr };
  draw();
}
new ResizeObserver(sizeCanvas).observe($("stage"));
const toPage = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * fit.dpr - fit.ox) / fit.s, ((e.clientY - r.top) * fit.dpr - fit.oy) / fit.s]; };

const imgCache = new Map();
function photoImg(src) { if (!src) return null; if (!imgCache.has(src)) { const im = new Image(); im.onload = () => draw(); im.src = src; imgCache.set(src, im); } const im = imgCache.get(src); return im.complete ? im : null; }
const tinted = new Map();
function maskCanvas(p, col, alpha = 1) {
  const key = p.id + ":" + (p.rev || 0) + col + alpha;
  if (tinted.has(key)) return tinted.get(key);
  const m = maskOf(p), c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), id = g.createImageData(W, H), rgb = hex(col);
  for (let i = 0; i < m.data.length; i++) if (m.data[i]) { id.data[i * 4] = rgb[0]; id.data[i * 4 + 1] = rgb[1]; id.data[i * 4 + 2] = rgb[2]; id.data[i * 4 + 3] = 255 * alpha; }
  g.putImageData(id, 0, 0); if (tinted.size > 200) tinted.clear(); tinted.set(key, c); return c;
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function pathOf(g, pts, close) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); }

let stroke = null;
function draw() {
  if (tab !== "draw") return;
  const g = ctx; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  g.setTransform(fit.s, 0, 0, fit.s, fit.ox, fit.oy);
  g.fillStyle = "#0a0d11"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 1 / fit.s * fit.dpr; g.strokeRect(0, 0, W, H);
  const V = doc.views[view];
  // side / top: the front view as a faint guide, plus height guides
  if (view !== "front") {
    const fparts = doc.views.front.parts; g.globalAlpha = 0.18;
    if (view === "back") { g.save(); g.translate(W, 0); g.scale(-1, 1); } // back: the front, mirrored, to trace over
    for (const p of ordered(fparts)) g.drawImage(maskCanvas(p, "#8fd8ff"), 0, 0);
    if (view === "back") g.restore();
    g.globalAlpha = 1;
    const fb = unionBox(fparts);
    if (fb && view !== "top" && !$("guides").checked) { g.setLineDash([6, 6]); g.strokeStyle = "rgba(143,216,255,0.5)"; g.beginPath(); g.moveTo(0, fb.y0); g.lineTo(W, fb.y0); g.moveTo(0, fb.y1); g.lineTo(W, fb.y1); g.stroke(); g.setLineDash([]); }
  }
  drawGuides(g);
  const im = photoImg(V.photo); if (im) { g.globalAlpha = 0.75; g.drawImage(im, 0, 0, W, H); g.globalAlpha = 1; }
  for (const p of ordered(V.parts)) {
    g.globalAlpha = im ? 0.35 : 0.92; g.drawImage(maskCanvas(p, p.color), 0, 0); g.globalAlpha = 1;
    if (p.outline) { pathOf(g, p.outline, true); g.lineWidth = p === selPart ? 3 : 2; g.strokeStyle = p === selPart ? "#8fd8ff" : "rgba(255,255,255,0.85)"; if (p === selPart) { g.shadowColor = "#8fd8ff"; g.shadowBlur = 10; } g.stroke(); g.shadowBlur = 0; }
  }
  for (const d of V.details) { pathOf(g, d.pts, false); g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = d.width; g.strokeStyle = d.color; g.stroke(); }
  if (stroke && stroke.pts.length > 1) {
    pathOf(g, stroke.pts, false); g.lineCap = "round"; g.lineJoin = "round";
    g.lineWidth = stroke.kind === "part" ? 2 : lineW; g.strokeStyle = stroke.kind === "part" ? "#8fd8ff" : color; g.stroke();
    if (stroke.kind === "part") { const a = stroke.pts[0], b = stroke.pts[stroke.pts.length - 1]; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(a[0], a[1]); g.stroke(); g.setLineDash([]); }
  }
  $("overlay").textContent = view.toUpperCase() + " VIEW  ·  " + V.parts.length + " parts  ·  " + V.details.length + " lines";
}
// height lines shared by every view + an A-pose ghost (Draw for 3D)
function drawGuides(g) {
  if (!$("guides").checked || view === "top") return;
  const fb = unionBox(doc.views.front.parts), top = fb ? fb.y0 : H * 0.06, ground = fb ? fb.y1 : H * 0.94, cx = fb ? (fb.x0 + fb.x1) / 2 : W / 2, style = $("guideStyle").value;
  g.save(); g.lineWidth = 1; g.font = "10px ui-monospace, Menlo, monospace";
  for (const l of guideLines(top, ground, style)) {
    g.setLineDash([5, 5]); g.strokeStyle = "rgba(143,216,255,0.42)"; g.beginPath(); g.moveTo(0, l.y); g.lineTo(W, l.y); g.stroke();
    g.setLineDash([]); g.fillStyle = "rgba(143,216,255,0.7)"; g.fillText(l.name, 4, l.y - 3);
  }
  if (!fb || view !== "front" || !doc.views.front.parts.length) {
    g.strokeStyle = "rgba(94,255,200,0.35)"; g.lineWidth = 2;
    for (const line of aPoseGhost(view, view === "side" ? W / 2 : cx, top, ground, style)) { pathOf(g, line, false); g.stroke(); }
  }
  g.restore();
}
function unionBox(parts) {
  let b = null; for (const p of parts) { const q = bbox(maskOf(p)); if (!q) continue; b = b ? { x0: Math.min(b.x0, q.x0), y0: Math.min(b.y0, q.y0), x1: Math.max(b.x1, q.x1), y1: Math.max(b.y1, q.y1) } : q; }
  return b;
}
function partAt(pt) {
  const V = doc.views[view], x = Math.round(pt[0]), y = Math.round(pt[1]);
  const list = ordered(V.parts).reverse();
  return list.find((p) => { const m = maskOf(p); return x >= 0 && y >= 0 && x < W && y < H && m.data[y * W + x]; }) || null;
}
cv.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return; const pt = toPage(e); cv.setPointerCapture(e.pointerId);
  if (tool === "fill") { const p = partAt(pt); if (p) { pushUndo(); p.color = color; renderParts(); draw(); } else msg("Click inside a part to paint it."); return; }
  if (tool === "erase") { pushUndo(); stroke = { kind: "erase", pts: [pt] }; eraseAt(pt); return; }
  stroke = { kind: tool, pts: [pt] };
});
cv.addEventListener("pointermove", (e) => { if (!stroke) return; const pt = toPage(e); stroke.pts.push(pt); if (stroke.kind === "erase") eraseAt(pt); draw(); });
cv.addEventListener("pointerup", () => {
  if (!stroke) return; const s = stroke; stroke = null; const V = doc.views[view];
  if (s.kind === "part") {
    const pts = thin(s.pts, 2);
    if (pts.length < 6 || polygonArea(pts) < 150) { msg("Too small for a part. Draw a closed outline around the whole part."); draw(); return; }
    pushUndo();
    const n = V.parts.length, kind = view !== "front" ? "other" : guessKind(n);
    const p = { id: uid++, name: view === "front" ? cap(kind) + (["arm", "leg"].includes(kind) ? " " + (V.parts.filter((q) => q.kind === kind).length + 1) : "") : "Outline " + (n + 1), kind, color: kind === "head" ? "#f2d0a4" : color, layer: kind === "arm" ? 0.9 : kind === "leg" ? -0.3 : kind === "head" ? 0.4 : 0, puff: 1, outline: smoothClosed(pts, 2), rev: 0 };
    V.parts.push(p); selPart = p; renderParts(); msg("Added " + p.name + ". Set its kind in Parts if the guess is wrong.");
  } else if (s.kind === "detail") {
    if (s.pts.length < 2) s.pts.push([s.pts[0][0] + 0.5, s.pts[0][1]]);
    pushUndo(); V.details.push({ color, width: lineW, pts: thin(s.pts, 1.5) });
  }
  draw();
});
const cap = (s) => s[0].toUpperCase() + s.slice(1);
function guessKind(n) { return ["body", "head", "arm", "arm", "leg", "leg"][n] || "other"; }
function eraseAt(pt) {
  const V = doc.views[view], r = Math.max(6, lineW);
  V.details = V.details.filter((d) => !d.pts.some((p) => Math.hypot(p[0] - pt[0], p[1] - pt[1]) < r));
  draw();
}

// ---------- parts panel ----------
function renderParts() {
  const V = doc.views[view], box = $("parts"); box.innerHTML = "";
  $("partCount").textContent = V.parts.length ? V.parts.length : "";
  if (!V.parts.length) { box.innerHTML = '<div class="empty">No parts yet. Pick Part and draw a closed outline.</div>'; return; }
  V.parts.forEach((p) => {
    const el = document.createElement("div"); el.className = "part" + (p === selPart ? " sel" : "");
    el.innerHTML = `<div class="head"><span class="dot"></span><input type="text"><select>${(view === "front" ? KINDS : ["other"]).map((k) => `<option>${k}</option>`).join("")}</select><button title="Delete part">×</button></div>
      <label class="field"><span>Layer</span><input type="range" min="-10" max="10" data-k="layer"><output></output></label>
      <label class="field"><span>Puff</span><input type="range" min="30" max="180" data-k="puff"><output></output></label>`;
    el.querySelector(".dot").style.background = p.color;
    const name = el.querySelector("input[type=text]"); name.value = p.name; name.onchange = () => { p.name = name.value; };
    const kind = el.querySelector("select"); kind.value = p.kind; kind.onchange = () => { p.kind = kind.value; };
    el.querySelector("button").onclick = () => { pushUndo(); V.parts.splice(V.parts.indexOf(p), 1); if (selPart === p) selPart = null; renderParts(); draw(); };
    for (const r of el.querySelectorAll("input[type=range]")) {
      const k = r.dataset.k, out = r.nextElementSibling, scale = k === "layer" ? 10 : 100;
      r.value = Math.round((p[k] ?? (k === "puff" ? 1 : 0)) * scale); out.textContent = r.value;
      r.oninput = () => { p[k] = +r.value / scale; out.textContent = r.value; };
    }
    el.onclick = (ev) => { if (ev.target.closest("input,select,button")) return; selPart = p; renderParts(); draw(); };
    box.appendChild(el);
  });
}

// ---------- photo of a drawing ----------
async function readFile(p) { return new Uint8Array(await ipcRenderer.invoke("fs:read", p)); }
function bytesToDataURL(bytes, type = "image/png") { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return "data:" + type + ";base64," + btoa(s); }
function loadImage(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; }); }
async function fitToPage(src) {
  const im = await loadImage(src), c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  const s = Math.min((W - 24) / im.width, (H - 24) / im.height); g.drawImage(im, (W - im.width * s) / 2, (H - im.height * s) / 2, im.width * s, im.height * s);
  return c;
}
async function importPhoto(file) {
  const bytes = await readFile(file), type = /\.png$/i.test(file) ? "image/png" : /\.webp$/i.test(file) ? "image/webp" : "image/jpeg";
  const c = await fitToPage(bytesToDataURL(bytes, type));
  pushUndo(); doc.views[view].photo = c.toDataURL("image/jpeg", 0.92); doc.views[view].usePhoto = true; draw();
  msg("Photo placed. Press Find parts (each closed area) or One shape (whole outline).");
}
async function findParts(mode) {
  const V = doc.views[view]; if (!V.photo) { msg("Import a photo of a drawing first.", true); return; }
  const im = await loadImage(V.photo), c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.drawImage(im, 0, 0, W, H);
  const data = g.getImageData(0, 0, W, H).data, auto = $("thresh").dataset.auto !== "0";
  const r = mode === "colours" || (mode === "silhouette" && V.flat) ? partsFromColours(data, W, H, { mode: mode === "colours" ? "parts" : mode }) : partsFromDrawing(data, W, H, { mode, threshold: auto ? undefined : +$("thresh").value });
  if (r.threshold !== undefined) { $("thresh").value = r.threshold; $("threshOut").textContent = auto ? "auto " + r.threshold : r.threshold; }
  if (!r.parts.length) { msg("No closed shapes found. Try a different ink level, or draw outlines by hand.", true); return; }
  pushUndo();
  const kinds = view === "front" ? (mode === "silhouette" ? ["body"] : guessKinds(r.parts)) : [];
  V.parts = r.parts.map((m, i) => {
    let sr = 0, sg = 0, sb = 0, n = 0; for (let k = 0; k < m.data.length; k += 7) if (m.data[k]) { sr += data[k * 4]; sg += data[k * 4 + 1]; sb += data[k * 4 + 2]; n++; }
    const col = r.colors && r.colors[i] ? r.colors[i] : "#" + [sr, sg, sb].map((v) => Math.round(v / Math.max(1, n)).toString(16).padStart(2, "0")).join("");
    const kind = view === "front" ? kinds[i] || "other" : "other";
    return { id: uid++, name: view === "front" ? cap(kind) + " " + (i + 1) : "Shape " + (i + 1), kind, color: col, layer: 0, puff: 1, rle: toRLE(m), rev: 0 };
  });
  selPart = null; renderParts(); draw(); msg("Found " + V.parts.length + " part" + (V.parts.length > 1 ? "s" : "") + ". Check each one's kind (body, head, arm, leg) in Parts.");
}

// ---------- texture atlas: front | back over side | top ----------
function composeTexture(frame, ink = true) {
  const c = document.createElement("canvas"); c.width = frame.texW; c.height = frame.texH; const g = c.getContext("2d");
  const region = (vname, ox, oy, mirror, plain) => {
    const V = doc.views[vname]; const fparts = vname === "front" || V.parts.length ? V.parts : doc.views.front.parts;
    g.save(); g.translate(ox, oy); if (mirror) { g.translate(W, 0); g.scale(-1, 1); }
    // under-colour: dominant part colour fills the whole region so gaps never show black
    const body = doc.views.front.parts.find((p) => p.kind === "body") || doc.views.front.parts[0];
    g.fillStyle = body ? body.color : "#b9c6d3"; g.fillRect(0, 0, W, H);
    // back to front: each part's fill covers the ink lines of the parts behind it
    for (const p of ordered(vname === "front" || V.parts.length ? fparts : [])) {
      g.drawImage(maskCanvas(p, p.color), 0, 0);
      if (!plain && ink && p.outline) { pathOf(g, p.outline, true); g.lineWidth = 3; g.strokeStyle = "rgba(16,20,24,0.9)"; g.stroke(); }
    }
    const im = V.usePhoto && !plain ? photoImg(V.photo) : null;
    if (im) g.drawImage(im, 0, 0, W, H);
    if (!plain) {
      for (const d of V.details) { pathOf(g, d.pts, false); g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = d.width; g.strokeStyle = d.color; g.stroke(); }
    }
    g.restore();
  };
  region("front", 0, 0, false, false);
  const bk = doc.views.back;
  if (bk.parts.length || (bk.usePhoto && bk.photo)) region("back", W, 0, false, false); // a drawn back view
  else region("front", W, 0, true, true); // no back drawn: mirrored front colours, no face
  if (frame.layout === "turnaround") { region("side", 0, H, false, false); region("top", W, H, false, false); }
  return c;
}

// ---------- build ----------
const AI_FRAME = { s: 1.6 / 560, cx: W / 2, ground: 600, w: W, h: H, texW: 1024, texH: 1024, to3: (x, y, z = 0) => [(x - W / 2) * (1.6 / 560), (600 - y) * (1.6 / 560), z] };
function frontParts() {
  return doc.views.front.parts.map((p) => ({ mask: maskOf(p), kind: p.kind, name: p.name, layer: p.layer ?? 0, puff: p.puff ?? 1, color: p.color }));
}
function unionMask(vname) {
  const V = doc.views[vname]; if (!V.parts.length) return null;
  const m = makeMask(W, H); for (const p of V.parts) { const q = maskOf(p); for (let i = 0; i < m.data.length; i++) if (q.data[i]) m.data[i] = 1; }
  return m;
}
async function build() {
  const B = doc.build, st = $("buildStatus"); st.className = "status"; st.textContent = "Building…";
  await new Promise((r) => setTimeout(r, 20));
  try {
    const parts = frontParts();
    let mesh, texture;
    if (B.engine === "inflate") {
      if (!parts.length) throw new Error("Draw parts in Draw > Front first.");
      mesh = inflateCharacter(parts, { puff: B.puff, back: B.back, layerGap: B.gap, smooth: B.smooth });
      texture = composeTexture(mesh.frame);
    } else if (B.engine === "turnaround") {
      const front = unionMask("front"), side = unionMask("side"), top = unionMask("top");
      if (!front || !side) throw new Error("Turnaround needs Front and Side outlines (Draw > Side).");
      mesh = carve({ front, side, top }, { res: B.res, soften: B.soften });
      assignParts(mesh, parts.length ? parts : [{ mask: front, kind: "body", name: "Body" }]);
      texture = composeTexture(mesh.frame, false); // no outline ink: carved edges don't sit on the drawn lines
    } else {
      if (!ai.glb) throw new Error("Sculpt with AI or open a GLB first.");
      const m = await loadGLBMesh(ai.glb, ai.turns);
      mesh = { ...m, frame: AI_FRAME };
      if (m.image && m.hasUV) { texture = document.createElement("canvas"); texture.width = m.image.width; texture.height = m.image.height; texture.getContext("2d").drawImage(m.image, 0, 0); }
      else { // untextured result: paint it from the drawings, projected from the front / back
        for (let v = 0; v < m.pos.length / 3; v++) { const x = m.pos[v * 3] / AI_FRAME.s + AI_FRAME.cx, y = AI_FRAME.ground - m.pos[v * 3 + 1] / AI_FRAME.s; mesh.uv[v * 2] = (m.nrm[v * 3 + 2] >= 0 ? x : 2 * W - x) / 1024; mesh.uv[v * 2 + 1] = y / 1024; }
        texture = composeTexture(AI_FRAME, false);
      }
      if (!parts.length) await aiGuideFromMesh(mesh);
      assignParts(mesh, parts.length ? parts : frontParts());
    }
    const rigParts = parts.length ? parts : frontParts();
    const rig = rigParts.length ? buildRig(rigParts, mesh.frame, mesh.info) : null;
    const skin = rig ? skinWeights(mesh, rig) : null;
    fig = { mesh, rig, skin, texture, engine: B.engine, from: drawn() }; cleanStack = []; builtMesh = null;
    vp.setFigure(fig); vp.applyPose(pose = emptyPose());
    const tris = mesh.idx.length / 3;
    st.textContent = `Built: ${tris.toLocaleString()} triangles, ${rig ? rig.joints.length + " bones" : "no rig"}.`;
    msg("Built with " + B.engine + ". Next: 3 Rig + Motion.");
    renderRigInfo(); renderLib(); return true;
  } catch (e) { st.className = "status err"; st.textContent = e.message; msg(e.message, true); return false; }
}
// AI result without drawn parts: render its front silhouette into the Front view as a guide + one body part
async function aiGuideFromMesh(mesh) {
  const m = makeMask(W, H), F = AI_FRAME;
  const P = (v) => [mesh.pos[v * 3] / F.s + F.cx, F.ground - mesh.pos[v * 3 + 1] / F.s];
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const tri = [P(mesh.idx[t]), P(mesh.idx[t + 1]), P(mesh.idx[t + 2])];
    const f = fillPolygon(tri, W, H); for (let i = 0; i < f.data.length; i++) if (f.data[i]) m.data[i] = 1;
    if (t > 60000) break; // big meshes: the first part of the silhouette is enough for a guide
  }
  doc.views.front.parts = [{ id: uid++, name: "Body", kind: "body", color: "#b9c6d3", layer: 0, puff: 1, rle: toRLE(m), rev: 0 }];
  msg("AI model built. For arms and legs that bend, trace them as parts in Draw > Front, then Build again.");
}

// ---------- AI Sculpt panel ----------
function renderAI() {
  const sel = $("aiProvider");
  if (!sel.options.length) {
    const g1 = document.createElement("optgroup"); g1.label = "On this computer (free, full quality, private)";
    g1.appendChild(new Option(LOCAL_LABELS.hunyuan2mv, "local:hunyuan2mv")); g1.appendChild(new Option(LOCAL_LABELS.trellis2, "local:trellis2"));
    const g2 = document.createElement("optgroup"); g2.label = "Cloud (free Hugging Face Spaces, daily quota)";
    for (const [k, p] of Object.entries(PROVIDERS)) g2.appendChild(new Option(p.label, k));
    sel.append(g1, g2); sel.value = "local:hunyuan2mv";
    if (ipcRenderer) ipcRenderer.invoke("ai:local-status").then((st) => { localReady = st.installed; renderAI(); }).catch(() => {});
  }
  const isLocal = sel.value.startsWith("local:");
  $("hfRow").hidden = isLocal; $("localRow").hidden = !isLocal;
  $("localHint").textContent = localReady ? "Runs on your Mac: about 5 min (Fast) or 19 min (Best). No quota; drawings stay on this computer." : "Not installed yet: run local-ai/install.sh once (about 15 minutes, 12 GB, no admin password).";
  const P = isLocal ? { views: sel.value === "local:trellis2" ? ["front"] : ["front", "side", "back", "right"] } : PROVIDERS[sel.value]; const box = $("aiSlots"); box.innerHTML = "";
  for (let i = 0; i < 4; i++) {
    const im = ai.images[i], slot = document.createElement("div"); slot.className = "slot";
    slot.innerHTML = im ? `<img><select>${P.views.map((v) => `<option>${v}</option>`).join("")}</select>` : `<span class="plus">+ ${["front", "side", "back", "top"][i]} view</span>`;
    if (im) { slot.querySelector("img").src = im.url; const s = slot.querySelector("select"); if (!P.views.includes(im.view)) im.view = P.views[Math.min(i, P.views.length - 1)]; s.value = im.view; s.onchange = () => { im.view = s.value; }; s.onclick = (e) => e.stopPropagation(); }
    slot.onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Add a view of the character" }); if (f) await addAIImage(f[0], i); };
    slot.ondragover = (e) => { e.preventDefault(); slot.classList.add("drag"); }; slot.ondragleave = () => slot.classList.remove("drag");
    slot.ondrop = async (e) => { e.preventDefault(); slot.classList.remove("drag"); const f = e.dataTransfer.files[0]; if (f) await addAIImage(f.path, i); };
    box.appendChild(slot);
  }
}
async function addAIImage(path, i) {
  const bytes = await readFile(path), type = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
  ai.images[i] = { view: ["front", "side", "back", "top"][i], bytes, url: bytesToDataURL(bytes, type) };
  // the front image also becomes the Front view's photo guide
  if (i === 0 && !doc.views.front.photo) { doc.views.front.photo = (await fitToPage(ai.images[0].url)).toDataURL("image/jpeg", 0.9); }
  renderAI();
}
// No images added: send the Draw tab's front / side / back views (flat colours on white, one shared scale)
async function aiImagesFromDrawings() {
  for (const [i, v] of ["front", "side", "back"].entries()) {
    const V = doc.views[v]; if (!V.parts.length && !V.photo) continue;
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const im = V.photo ? await loadImage(V.photo) : null;
    if (im && V.usePhoto) g.drawImage(im, 0, 0, W, H);
    else { for (const p of ordered(V.parts)) { g.drawImage(maskCanvas(p, p.color), 0, 0); if (p.outline) { pathOf(g, p.outline, true); g.lineWidth = 3; g.strokeStyle = "#101418"; g.stroke(); } } for (const d of V.details) { pathOf(g, d.pts, false); g.lineWidth = d.width; g.strokeStyle = d.color; g.stroke(); } }
    const bytes = await canvasPNG(c); ai.images[i] = { view: v, bytes, url: c.toDataURL() };
  }
  renderAI();
}
async function runAI() {
  if (!ai.images.some(Boolean)) await aiImagesFromDrawings();
  const imgs = ai.images.filter(Boolean); const st = $("aiStatus"); st.className = "status";
  if (!imgs.length) { st.textContent = "Add at least one view."; return; }
  const token = $("hfToken").value.trim(); try { localStorage.setItem("fl.hf", token); } catch {}
  $("aiGo").disabled = true; st.textContent = "Starting…";
  const prov = $("aiProvider").value, images = imgs.map((x) => ({ view: x.view, bytes: x.bytes }));
  const r = prov.startsWith("local:")
    ? await ipcRenderer.invoke("ai:local", { model: prov.slice(6), images, opts: $("localQuality").value === "fast" ? { turbo: true, steps: 10 } : {} })
    : await ipcRenderer.invoke("ai:sculpt", { provider: prov, token: token || undefined, images });
  $("aiGo").disabled = false;
  if (!r.ok) { st.className = "status err"; st.textContent = r.error; return; }
  ai.glb = new Uint8Array(r.glb); st.textContent = "Model received. Building…"; await build();
}
if (ipcRenderer) ipcRenderer.on("ai:status", (e, s) => { $("aiStatus").textContent = s; });

// ---------- motion ----------
const vp = new Viewport($("view3d"));
const clip = () => doc.clips[clipIdx] || null;
function ensureClip() { if (!doc.clips.length) { doc.clips.push({ name: "Take 1", length: 2, loop: true, keys: [] }); clipIdx = 0; renderClips(); } return clip(); }
function renderClips() {
  const s = $("clipSel"); s.innerHTML = ""; doc.clips.forEach((c, i) => s.add(new Option(c.name + " (" + c.keys.length + " keys)", i)));
  s.value = clipIdx; const c = clip(); $("clipLen").value = c ? c.length : 1; renderKeys();
}
function renderKeys() {
  const c = clip(), k = $("keys"); k.innerHTML = ""; if (!c) return;
  for (const key of c.keys) { const d = document.createElement("div"); d.className = "key" + (Math.abs(key.t - time) < 1e-3 ? " cur" : ""); d.style.left = (key.t / c.length) * 100 + "%"; d.title = key.t.toFixed(2) + " s"; d.onclick = (e) => { e.stopPropagation(); seek(key.t); }; k.appendChild(d); }
  $("head").style.left = (c.length ? (time / c.length) * 100 : 0) + "%"; $("timeOut").textContent = time.toFixed(2) + " s";
}
function seek(t) { const c = clip(); time = Math.max(0, Math.min(c ? c.length : 0, t)); if (c && c.keys.length) pose = evaluate(c, time); vp.applyPose(pose); renderKeys(); ghosts(); }
$("track").addEventListener("pointerdown", (e) => {
  const tr = $("track"), c = clip(); if (!c) return;
  const at = (ev) => { const r = tr.getBoundingClientRect(); seek(((ev.clientX - r.left) / r.width) * c.length); };
  at(e); const mv = (ev) => at(ev), up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
  addEventListener("pointermove", mv); addEventListener("pointerup", up);
});
function ghosts() {
  const c = clip(); if (!fig || !fig.rig || !$("onion").checked || !c || c.keys.length < 2 || playing) { vp.setGhosts(null); return; }
  const g = []; for (const [dt, col, o] of [[-0.25, 0xff7ac8, 0.35], [-0.12, 0xff7ac8, 0.5], [0.12, 0x5effc8, 0.5], [0.25, 0x5effc8, 0.35]]) {
    const t = time + dt * c.length / 2; if (!c.loop && (t < 0 || t > c.length)) continue;
    g.push({ pts: jointPositions(fig.rig, evaluate(c, t)), color: col, opacity: o });
  }
  vp.setGhosts(g);
}
let lastT = performance.now();
vp.tick = () => {
  const now = performance.now(), dt = (now - lastT) / 1000; lastT = now;
  if (!playing || !fig || !fig.rig) return;
  const c = clip(); if (!c) return;
  if (recording) {
    time += dt; if (time > c.length) c.length = time;
    if (time - lastRec >= 1 / 15) { setKey(c, time, pose, "linear"); lastRec = time; }
  } else {
    time += dt; if (time > c.length) { if (loop) time %= c.length || 1; else { time = c.length; togglePlay(false); } }
    if (c.keys.length) pose = evaluate(c, time); vp.applyPose(pose);
  }
  renderKeys();
};
function togglePlay(on = !playing) { playing = on; $("playBtn").textContent = playing ? "Pause" : "Play"; $("playBtn").classList.toggle("on", playing); if (!playing) ghosts(); else vp.setGhosts(null); }

// puppet dragging
vp.onDrag = (h, target, shift) => {
  if (!fig || !fig.rig) return; const R = fig.rig;
  if (h.end === undefined && R.joints[h.joint].parent < 0) { pose.root = v3.sub(target, R.joints[h.joint].pos); }
  else if (h.end !== undefined) {
    const j = h.joint, from = v3.sub(R.endPos[h.end], R.joints[j].pos), P = jointPositions(R, pose)[j];
    if (shift && R.joints[j].parent >= 0 && R.joints[R.joints[j].parent].part === R.joints[j].part) ik2(R, pose, R.joints[j].parent, j, endPosNow(h.end), target);
    else aimFrom(R, pose, j, from, v3.sub(target, P));
  } else {
    const j = h.joint, par = R.joints[j].parent, P = jointPositions(R, pose);
    const gp = R.joints[par].parent;
    if (shift && gp >= 0 && R.joints[gp].part === R.joints[j].part) ik2(R, pose, gp, par, P[j], target);
    else aimFrom(R, pose, par, v3.sub(R.joints[j].pos, R.joints[par].pos), v3.sub(target, P[par]));
  }
  vp.applyPose(pose);
  if (!recording) { const c = ensureClip(); if (c.keys.length || true) { setKey(c, time, pose); renderClips(); } }
};
vp.onDragEnd = () => ghosts();
function endPosNow(pi) { const p = vp.endWorld(pi); return [p.x, p.y, p.z]; }
// rotate joint i so that its rest vector `from` points along world `dir`
function aimFrom(R, p, i, from, dir) {
  const w = quat.between(from, dir);
  p.rot[R.joints[i].name] = quat.normalize(quat.mul(quat.conj(parentWorldQuat(R, p, i)), w));
}

// ready-made moves, one group at a time. Wiggle (under Dance) is the one that also works on creatures and props
let libGroup = GROUPS[0];
function addLibraryMove(id) {
  const c = LIBRARY.includes(id) ? { ...libraryClip(fig.rig, id), name: cap(id) } : moveClip(figureTarget(fig.rig, fig.mesh, fig.skin), id);
  doc.clips.push(c); clipIdx = doc.clips.length - 1; loop = c.loop; $("loopBtn").classList.toggle("on", loop); time = 0; renderClips();
}
function renderLib() {
  const tabs = $("libGroups"), box = $("lib"); tabs.innerHTML = ""; box.innerHTML = "";
  for (const g of GROUPS) { const b = document.createElement("button"); b.textContent = g; b.classList.toggle("on", g === libGroup); b.onclick = () => { libGroup = g; renderLib(); }; tabs.appendChild(b); }
  const list = allMoves().filter((m) => m.group === libGroup); if (libGroup === "Dance") list.push(...LIBRARY.map((id) => ({ id, name: cap(id), any: true })));
  for (const m of list) {
    const b = document.createElement("button"), ok = fig && fig.rig && (m.any || canMove(fig.rig, m.id)); b.textContent = m.name; b.disabled = !ok;
    b.title = !fig || !fig.rig ? "Build 3D first" : !ok ? "Needs a body, two arms and two legs. Wiggle, under Dance, works on anything" : `Add ${m.name}` + (m.length ? `: ${m.length.toFixed(1)} s, ${m.loop ? "repeats" : "plays once"}` : "");
    b.onclick = () => { addLibraryMove(m.id + ($("libMirror").checked && !m.any ? ":mirrored" : "")); togglePlay(true); };
    box.appendChild(b);
  }
}
function renderRigInfo() {
  const el = $("rigInfo"); if (!fig || !fig.rig) { el.innerHTML = '<span class="warn">Build 3D first.</span>'; return; }
  const miss = humanoidMissing(fig.rig);
  el.innerHTML = `${fig.rig.joints.length} bones from ${doc.views.front.parts.length} parts<br>` +
    (miss.length ? `<span class="warn">Not humanoid: no ${miss.slice(0, 3).join(", ")}${miss.length > 3 ? "…" : ""}. GLB works; VRM needs two arms, two legs and a head.</span>` : '<span class="ok">Humanoid: GLB and VRM ready.</span>');
}

// ---------- export / save ----------
async function canvasPNG(c) { const b = await new Promise((r) => c.toBlob(r, "image/png")); return new Uint8Array(await b.arrayBuffer()); }
async function exportModel(vrm, outPath) {
  if (!fig && !(await build())) return;
  if (!fig.rig) { msg("Nothing to rig: draw parts in the Front view.", true); return; }
  try {
    const bytes = writeGLB(fig.mesh, fig.rig, fig.skin, { name: doc.name, texture: await canvasPNG(fig.texture), clips: doc.clips, vrm: vrm ? { author: "Figure Lab" } : null, boneNames: !vrm && $("mixamo").checked ? "mixamo" : "figure" });
    const p = outPath || (await ipcRenderer.invoke("dlg:save", { title: vrm ? "Export VRM avatar" : "Export GLB", name: safeName() + (vrm ? ".vrm" : ".glb"), filters: [vrm ? { name: "VRM avatar", extensions: ["vrm"] } : { name: "glTF binary", extensions: ["glb"] }] }));
    if (!p) return;
    await ipcRenderer.invoke("fs:write", p, bytes); msg("Saved " + p + " (" + Math.round(bytes.length / 1024) + " KB, " + doc.clips.length + " clips).");
    return p;
  } catch (e) { msg(e.message, true); }
}
// what a figure was built from, to notice a drawing or build setting changed after it
const drawn = () => JSON.stringify([doc.build, doc.views]);
// Send to Pixel Scape. The document keeps the item's id, so sending it again updates the same character there.
let sending = false;
async function sendPixelScape(docs) {
  if (sending) return; sending = true; $("psBtn").disabled = true;
  try {
    let note = "";
    if (fig && fig.from !== drawn()) { if (fig.cleaned) note = " The drawing changed after Clean: press Build 3D to use the change."; else fig = null; }
    if (!fig && !(await build())) { msg("Not sent. " + $("buildStatus").textContent, true); return; }
    if (!fig.rig) { msg("Nothing to rig: draw parts in the Front view.", true); return; }
    const glb = writeGLB(fig.mesh, fig.rig, fig.skin, { name: doc.name, texture: await canvasPNG(fig.texture), clips: doc.clips, vrm: null, boneNames: "figure" });
    const id = (doc.lab && doc.lab.id) || LAB.newId(), was = doc.lab; doc.lab = { id };
    const r = await LAB.send({
      docs: docs || (await ipcRenderer.invoke("app:documents")), id, kind: "character", name: doc.name, from: { app: "figure-lab", version: await ipcRenderer.invoke("app:version") },
      files: [{ role: "model", name: safeName() + ".glb", data: glb }, { role: "source", name: safeName() + ".figlab", data: serialize() }],
      meta: { triangles: fig.mesh.idx.length / 3, bones: fig.rig.joints.length, clips: doc.clips.map((c) => c.name) }
    }, "pixel-scape").catch((e) => { doc.lab = was; throw e; });
    msg(r.text + note); return r.card;
  } catch (e) { msg("Not sent: " + e.message, true); } finally { sending = false; $("psBtn").disabled = false; }
}
const safeName = () => (doc.name || "figure").replace(/[^\w\- ]+/g, "").trim() || "figure";
function serialize() {
  return JSON.stringify({ app: "Figure Lab", version: 1, doc: { ...doc, views: Object.fromEntries(Object.entries(doc.views).map(([k, V]) => [k, { ...V, parts: V.parts.map((p) => ({ ...p })) }])) } });
}
async function save() {
  const p = filePath || (await ipcRenderer.invoke("dlg:save", { title: "Save figure", name: safeName() + ".figlab", filters: [{ name: "Figure Lab", extensions: ["figlab"] }] }));
  if (!p) return; filePath = p; await ipcRenderer.invoke("fs:write", p, serialize()); msg("Saved " + p);
}
async function open() {
  const f = await ipcRenderer.invoke("dlg:open", { title: "Open figure", filters: [{ name: "Figure Lab", extensions: ["figlab"] }] }); if (!f) return;
  const j = JSON.parse(new TextDecoder().decode(await readFile(f[0]))); load(j.doc); filePath = f[0];
}
function load(d) {
  doc = Object.assign(blankDoc(), d); doc.views = Object.assign(blankDoc().views, doc.views); for (const V of Object.values(doc.views)) for (const p of V.parts) { p.id = uid++; p.rev = 0; }
  maskCache.clear(); tinted.clear(); undo = []; redo = []; selPart = null; fig = null; clipIdx = 0; time = 0; pose = emptyPose();
  syncBuildControls(); renderParts(); renderClips(); draw(); renderRigInfo(); renderLib();
}

// ---------- tabs and controls ----------
function setTab(t) {
  tab = t;
  for (const b of $("tabs").children) b.classList.toggle("on", b.dataset.tab === t);
  for (const s of document.querySelectorAll("[data-panel]")) s.hidden = s.dataset.panel !== t;
  $("draw2d").hidden = t !== "draw"; $("view3d").hidden = t === "draw"; $("timeline").hidden = t !== "motion";
  vp.showHandles = t === "motion"; vp.setLook(t === "motion" ? currentLook : "solid");
  if (t === "draw") { $("overlay").textContent = ""; sizeCanvas(); } else { vp.resize(); $("overlay").textContent = t === "motion" ? "Drag joints to pose · Shift-drag bends the whole limb · right-drag orbits" : "Drag to orbit · scroll to zoom"; }
  if (t !== "draw" && !fig && doc.views.front.parts.length && (doc.build.engine !== "ai" || ai.glb)) build();
  if (t === "motion") { renderClips(); renderRigInfo(); renderLib(); ghosts(); }
  if (t === "clean" && fig) cleanInfo();
}
let currentLook = "solid";
function seg(id, attr, cb) { for (const b of $(id).children) b.onclick = () => { for (const x of $(id).children) x.classList.toggle("on", x === b); cb(b.dataset[attr]); }; }
seg("tabs", "tab", setTab);
seg("views", "view", (v) => { view = v; selPart = null; $("viewHint").textContent = VIEW_HINT[v]; renderParts(); draw(); });
seg("drawTools", "tool", (t) => { tool = t; cv.style.cursor = t === "fill" ? "cell" : "crosshair"; });
seg("engines", "engine", (e) => { doc.build.engine = e; syncBuildControls(); });
seg("looks", "look", (l) => { currentLook = l; vp.setLook(l); });
function syncBuildControls() {
  for (const b of $("engines").children) b.classList.toggle("on", b.dataset.engine === doc.build.engine);
  for (const c of document.querySelectorAll("[data-eng]")) c.hidden = c.dataset.eng !== doc.build.engine;
  $("engineHint").textContent = ENGINE_HINT[doc.build.engine];
  const B = doc.build, set = (id, v) => { $(id).value = v; $(id + "Out").textContent = v; };
  set("puff", Math.round(B.puff * 100)); set("backD", Math.round(B.back * 100)); set("gap", Math.round(B.gap * 100)); set("smoothN", B.smooth); set("res", B.res); set("soften", B.soften);
  if (B.engine === "ai") renderAI();
}
const slider = (id, fn) => { const el = $(id); el.oninput = () => { $(id + "Out").textContent = el.value; fn(+el.value); }; };
slider("lineW", (v) => (lineW = v));
slider("puff", (v) => (doc.build.puff = v / 100)); slider("backD", (v) => (doc.build.back = v / 100)); slider("gap", (v) => (doc.build.gap = v / 100));
slider("smoothN", (v) => (doc.build.smooth = v)); slider("res", (v) => (doc.build.res = v)); slider("soften", (v) => (doc.build.soften = v));
$("thresh").oninput = () => { $("thresh").dataset.auto = "0"; $("threshOut").textContent = $("thresh").value; };
function swatches(id, list, get, set) {
  const box = $(id); box.innerHTML = "";
  for (const c of list) { const b = document.createElement("button"); b.style.background = c; b.title = c; b.classList.toggle("on", c === get()); b.onclick = () => { set(c); swatches(id, list, get, set); }; box.appendChild(b); }
  const pick = document.createElement("input"); pick.type = "color"; pick.value = get(); pick.oninput = () => set(pick.value); box.appendChild(pick);
}
swatches("swatches", PALETTE, () => color, (c) => { color = c; if (selPart && tool === "fill") { selPart.color = c; renderParts(); draw(); } });
let wireCol = "#8fd8ff";
swatches("wireSwatches", ["#8fd8ff", "#5effc8", "#ff7ac8", "#ffd23f", "#ffffff", "#ff7a6b", "#9b7bff"], () => wireCol, (c) => { wireCol = c; vp.setLook(currentLook, c); });
$("undoBtn").onclick = () => { if (!undo.length) return; redo.push(snapshot()); restore(undo.pop()); };
$("redoBtn").onclick = () => { if (!redo.length) return; undo.push(snapshot()); restore(redo.pop()); };
$("clearBtn").onclick = () => { pushUndo(); doc.views[view] = newView(); selPart = null; renderParts(); draw(); };
$("photoBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Photo or scan of a drawing" }); if (f) importPhoto(f[0]); };
$("photoOff").onclick = () => { pushUndo(); doc.views[view].photo = null; doc.views[view].usePhoto = false; draw(); };
$("findParts").onclick = () => findParts("parts"); $("findColours").onclick = () => findParts("colours"); $("findShape").onclick = () => findParts("silhouette");
$("buildBtn").onclick = () => build();
$("aiProvider").onchange = () => renderAI(); $("aiGo").onclick = runAI;
$("aiOpen").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Open a GLB model", filters: [{ name: "glTF binary", extensions: ["glb"] }] }); if (f) { ai.glb = await readFile(f[0]); await build(); } };
$("turnY").onclick = () => { ai.turns.y = (ai.turns.y + 1) % 4; if (ai.glb) build(); };
$("turnX").onclick = () => { ai.turns.x = (ai.turns.x + 1) % 4; if (ai.glb) build(); };
try { $("hfToken").value = localStorage.getItem("fl.hf") || ""; } catch {}
$("playBtn").onclick = () => togglePlay();
$("loopBtn").onclick = () => { loop = !loop; $("loopBtn").classList.toggle("on", loop); const c = clip(); if (c) c.loop = loop; };
$("clipSel").onchange = () => { clipIdx = +$("clipSel").value; const c = clip(); loop = c.loop; $("loopBtn").classList.toggle("on", loop); seek(0); renderClips(); };
$("clipLen").onchange = () => { const c = clip(); if (!c) return; c.length = Math.max(0.2, +$("clipLen").value || 1); c.keys = c.keys.filter((k) => k.t <= c.length); renderKeys(); };
$("keyBtn").onclick = () => { const c = ensureClip(); setKey(c, time, pose); renderClips(); ghosts(); };
$("delKeyBtn").onclick = () => { const c = clip(); if (!c) return; c.keys = c.keys.filter((k) => Math.abs(k.t - time) > 1e-3); renderClips(); ghosts(); };
$("resetPose").onclick = () => { pose = emptyPose(); vp.applyPose(pose); };
$("newClip").onclick = () => { doc.clips.push({ name: "Take " + (doc.clips.length + 1), length: 2, loop: true, keys: [] }); clipIdx = doc.clips.length - 1; time = 0; renderClips(); };
$("recBtn").classList.add("rec");
$("recBtn").onclick = () => {
  recording = !recording; $("recBtn").classList.toggle("on", recording); $("recBtn").textContent = recording ? "Stop take" : "Record take";
  if (recording) { const c = { name: "Take " + (doc.clips.length + 1), length: 0.1, loop: true, keys: [] }; doc.clips.push(c); clipIdx = doc.clips.length - 1; time = 0; lastRec = -1; togglePlay(true); msg("Recording: drag joints now. Press Stop take when done."); }
  else { togglePlay(false); const c = clip(); reduceKeys(c); renderClips(); msg("Take saved: " + c.keys.length + " keys over " + c.length.toFixed(1) + " s."); }
};
$("newBtn").onclick = () => { load(blankDoc()); filePath = null; setTab("draw"); };
$("openBtn").onclick = open; $("saveBtn").onclick = save;
$("glbBtn").onclick = () => exportModel(false); $("vrmBtn").onclick = () => exportModel(true); $("psBtn").onclick = () => sendPixelScape();
addEventListener("keydown", (e) => {
  if (e.target.matches("input,select,textarea")) return;
  if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); (e.shiftKey ? $("redoBtn") : $("undoBtn")).click(); }
  if (tab === "motion" && e.key === " ") { e.preventDefault(); togglePlay(); }
  if (tab === "motion" && (e.key === "k" || e.key === "K")) $("keyBtn").click();
});

// ---------- Draw for 3D: turnaround sheet import + view check ----------
const loadFile = async (file) => loadImage(bytesToDataURL(await readFile(file), /\.png$/i.test(file) ? "image/png" : /\.webp$/i.test(file) ? "image/webp" : "image/jpeg"));
// file: a picture's path, or a canvas
async function importSheet(file) {
  const im = typeof file === "string" ? await loadFile(file) : file, c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
  const g = c.getContext("2d"); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, ink = { w: c.width, h: c.height, data: new Uint8Array(c.width * c.height) };
  const bg = [d[0], d[1], d[2]]; let y0 = c.height, y1 = -1;
  for (let i = 0; i < ink.data.length; i++) {
    if (d[i * 4 + 3] < 40) continue;
    if (Math.abs(d[i * 4] - bg[0]) + Math.abs(d[i * 4 + 1] - bg[1]) + Math.abs(d[i * 4 + 2] - bg[2]) < 60) continue;
    ink.data[i] = 1; const y = (i / c.width) | 0; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const runs = splitSheet(ink);
  if (runs.length < 2) { msg("Couldn't find separate views. Leave a clear gap between front, side and back on the sheet.", true); return 0; }
  // one scale and one vertical crop for every view, so heads and feet stay on the same lines
  const cropH = y1 - y0 + 1, maxW = Math.max(...runs.map((r) => r.x1 - r.x0)), sc = Math.min((W - 24) / maxW, (H - 24) / cropH);
  pushUndo();
  const keep = view;
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i], name = SHEET_ORDER[i], pc = document.createElement("canvas"); pc.width = W; pc.height = H;
    const pg = pc.getContext("2d"); pg.fillStyle = "#fff"; pg.fillRect(0, 0, W, H);
    const w = r.x1 - r.x0; pg.drawImage(c, r.x0, y0, w, cropH, (W - w * sc) / 2, (H - cropH * sc) / 2, w * sc, cropH * sc);
    doc.views[name] = newView(); doc.views[name].photo = pc.toDataURL("image/jpeg", 0.92); doc.views[name].usePhoto = true;
    doc.views[name].flat = true; view = name; await findParts(name === "front" ? "colours" : "silhouette");
  }
  view = keep; selPart = null; renderParts(); draw(); renderChecks();
  msg(`Sheet split into ${runs.slice(0, 4).map((r, i) => SHEET_ORDER[i]).join(", ")}. Check each view's parts, then Build 3D.`);
  return runs.length;
}
function viewColors(v) { return doc.views[v].parts.map((p) => p.color); }
function renderChecks() {
  const list = checkViews({ front: { mask: unionMask("front"), colors: viewColors("front") }, side: { mask: unionMask("side"), colors: viewColors("side") }, back: { mask: unionMask("back"), colors: viewColors("back") } });
  $("checks").innerHTML = list.map((c) => `<li class="${c.level}"></li>`).join("");
  [...$("checks").children].forEach((li, i) => { li.textContent = list[i].text; });
  return list;
}

// ---------- Clean tab ----------
let cleanStack = [], builtMesh = null;
const rawOf = (m) => Clean.weld({ pos: m.pos, idx: m.idx }, 1e-6);
function viewBoxes() { const b = (v) => { const m = unionMask(v); return m ? bbox(m) : null; }; return { front: b("front"), side: b("side"), top: b("top") }; }
function setCleanMesh(raw) {
  const mesh = projectViews(raw, fig.mesh.frame, viewBoxes(), fig.anchors || []);
  const parts = frontParts(); assignParts(mesh, parts.length ? parts : [{ mask: unionMask("front") || makeMask(W, H), kind: "body", name: "Body" }]);
  const skin = fig.rig ? fingerWeights(mesh, fig.rig, skinWeights(mesh, fig.rig)) : null;
  fig = { ...fig, mesh, skin, texture: composeTexture(mesh.frame, false), cleaned: true };
  vp.setFigure(fig); vp.applyPose(pose = emptyPose());
}
function cleanInfo(extra = "") {
  const st = Clean.stats(rawOf(fig.mesh));
  $("cleanStatus").className = "status";
  $("cleanStatus").textContent = `${st.tris.toLocaleString()} triangles · ${st.closed ? "closed" : st.openEdges + " open edges"}${extra ? " · " + extra : ""}`;
}
async function cleanOp(label, fn) {
  if (!fig && !(await build())) return false;
  const st = $("cleanStatus"); st.className = "status"; st.textContent = label + "…";
  await new Promise((r) => setTimeout(r, 20));
  try {
    if (!builtMesh) builtMesh = fig.mesh;
    const prev = { mesh: fig.mesh, rig: fig.rig }, before = rawOf(fig.mesh), t0 = performance.now();
    let out; try { out = fn(before); } catch (e) { fig.rig = prev.rig; throw e; }
    cleanStack.push(prev); if (cleanStack.length > 12) cleanStack.shift();
    setCleanMesh(out); renderRigInfo(); cleanInfo(label + " " + Math.round(performance.now() - t0) + " ms");
    msg(label + " done. Colours come from your drawings (Draw tab).");
    return true;
  } catch (e) { st.className = "status err"; st.textContent = e.message; return false; }
}
const cOpts = () => ({ cells: +$("cDetail").value, target: +$("cTarget").value, smooth: +$("cSmooth").value, symmetry: $("cSym").value || false });
$("cleanGo").onclick = () => cleanOp("Clean up", (m) => Clean.cleanUp(m, cOpts()));
$("cRepair").onclick = () => cleanOp("Repair", (m) => Clean.fillHoles(Clean.floaters(m)));
$("cRemesh").onclick = () => cleanOp("Remesh", (m) => Clean.remesh(m, +$("cDetail").value));
$("cDecimate").onclick = () => cleanOp("Reduce", (m) => Clean.decimate(m, +$("cTarget").value || Math.round(m.idx.length / 6)));
$("cSmoothBtn").onclick = () => cleanOp("Smooth", (m) => Clean.smooth(m, Math.max(1, +$("cSmooth").value)));
$("cMirror").onclick = () => cleanOp("Mirror", (m) => Clean.symmetrize(m, $("cSym").value || "both"));
$("handFix").onclick = () => cleanOp("Fix hands", (m) => {
  if (!fig.rig) throw new Error("Hands need a rig: draw two arms in the Front view.");
  const base = fig.rig.baseCount ? { ...fig.rig, joints: fig.rig.joints.slice(0, fig.rig.baseCount), fingerSegs: null } : fig.rig;
  const r = fixHands(m, base, $("handStyle").value, Math.max(128, +$("cDetail").value));
  fig.rig = addFingerBones(base, r.fingers, fig.mesh.frame); fig.anchors = r.anchors;
  const t = +$("cTarget").value; return t ? Clean.decimate(r.mesh, t) : r.mesh;
});
$("faceFix").onclick = () => cleanOp("Fix face", (m) => { if (!fig.rig) throw new Error("Face fix needs a rig with a head."); return fixFace(m, fig.rig); });
$("cRepaint").onclick = () => cleanOp("Re-paint", (m) => m);
$("cUndo").onclick = () => { if (!cleanStack.length) return; const u = cleanStack.pop(), m = u.mesh; fig = { ...fig, mesh: m, rig: u.rig, skin: u.rig ? fingerWeights(m, u.rig, skinWeights(m, u.rig)) : null, texture: m.frame.layout === "turnaround" ? composeTexture(m.frame, false) : fig.texture }; vp.setFigure(fig); cleanInfo("undone"); };
$("cReset").onclick = async () => { cleanStack = []; builtMesh = null; await build(); cleanInfo(); };
slider("cDetail", () => {}); slider("cSmooth", () => {});
$("sheetBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Turnaround sheet: front, side and back side by side" }); if (f) importSheet(f[0]); };
$("checkBtn").onclick = () => renderChecks();
$("guides").onchange = () => draw(); $("guideStyle").onchange = () => draw();

// ---------- start with the example figure ----------
function loadSample() {
  const s = samplePip(); const d = blankDoc(); d.name = s.name;
  d.views.front.parts = s.parts.map((p) => ({ id: uid++, name: p.name, kind: p.kind, color: p.color, layer: p.layer, puff: 1, outline: smoothClosed(p.outline, 2), rev: 0 }));
  d.views.front.details = s.details.map((x) => ({ ...x }));
  // a side outline so Turnaround works out of the box
  const side = [], top = [];
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, y = 360 + Math.sin(a) * 255, bulge = Math.cos(a) > 0 ? 62 : 52; side.push([256 + Math.cos(a) * bulge * (1 - 0.35 * Math.abs(Math.sin(a)) ** 6), y]); }
  d.views.side.parts = [{ id: uid++, name: "Side outline", kind: "other", color: "#5aa9d6", layer: 0, puff: 1, outline: side, rev: 0 }];
  load(d);
}
loadSample();
$("viewHint").textContent = VIEW_HINT.front; syncBuildControls(); sizeCanvas(); renderLib(); renderRigInfo();

// ---------- jobs from other programs (figure-lab --job=..., see main.cjs) ----------
// separate front, side and back pictures side by side on one sheet, each figure the same height
async function sheetOf(files) {
  const cut = [];
  for (const f of files) {
    const im = await loadFile(f), c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
    const g = c.getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;
    for (let i = 0; i < c.width * c.height; i++) {
      if (d[i * 4 + 3] < 40 || (d[3] >= 40 && Math.abs(d[i * 4] - d[0]) + Math.abs(d[i * 4 + 1] - d[1]) + Math.abs(d[i * 4 + 2] - d[2]) < 60)) continue;
      const x = i % c.width, y = (i / c.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (x1 < 0) throw new Error("There is nothing to see in " + f.split(/[\\/]/).pop());
    cut.push({ c, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  }
  const T = 1200, gap = 160, width = cut.reduce((n, k) => n + (k.w * T) / k.h + gap, gap), s = document.createElement("canvas"); s.width = Math.ceil(width); s.height = T + 80;
  const g = s.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, s.width, s.height);
  let x = gap; for (const k of cut) { const w = (k.w * T) / k.h; g.drawImage(k.c, k.x0, k.y0, k.w, k.h, x, 40, w, T); x += w + gap; }
  return s;
}
async function runJob(o) {
  const fail = (e) => { throw new Error(e || $("msg").textContent); };
  try {
    load(blankDoc()); doc.name = o.name || "Figure";
    const views = ["front", "side", "back"].filter((v) => o[v]);
    if (!o.sheet && !o.front) fail("A front drawing is needed.");
    if (o.sheet || views.length > 1) {
      // a sheet's views are read in order, so a missing side can't be skipped over
      if (!o.sheet && !o.side) fail("Add a side drawing too, or use the front alone.");
      if (!(await importSheet(o.sheet || (await sheetOf(views.map((v) => o[v])))))) fail();
    } else { view = "front"; await importPhoto(o.front); doc.views.front.flat = true; await findParts("colours"); }
    if (!doc.views.front.parts.length) fail();
    let engine = o.engine || "turnaround";
    if (o.model) { ai.glb = await readFile(o.model); engine = "local"; }
    else if (engine === "local") {
      await aiImagesFromDrawings();
      if (!o.sheet) for (const [i, v] of ["front", "side", "back"].entries()) if (o[v]) ai.images[i] = { ...ai.images[i], view: v, bytes: await readFile(o[v]) }; // full size, not the page copy
      const r = await ipcRenderer.invoke("ai:local", { model: "hunyuan2mv", images: ai.images.filter(Boolean).map((x) => ({ view: x.view, bytes: x.bytes })), opts: o.quality === "best" ? {} : { turbo: true, steps: 10 } });
      if (!r.ok) fail(r.error); ai.glb = new Uint8Array(r.glb);
    }
    doc.build.engine = engine === "local" ? "ai" : engine;
    if (!(await build())) fail($("buildStatus").textContent);
    if (o.clean && !(await cleanOp("Clean up", (m) => Clean.cleanUp(m, cOpts())))) fail($("cleanStatus").textContent);
    if (o.hands) { $("handStyle").value = o.hands; await $("handFix").onclick(); }
    if (!fig.rig) fail("No body parts were found, so there is nothing to rig.");
    $("mixamo").checked = true;
    if (!(await exportModel(false, o.out))) fail();
    return { ok: true, out: o.out, bones: fig.rig.joints.length, triangles: fig.mesh.idx.length / 3, missing: humanoidMissing(fig.rig) };
  } catch (e) { return { ok: false, error: e.message }; }
}

// ---------- headless self-test (FL_SELFTEST) ----------
window.__fl = {
  job: runJob,
  async selftest(o) {
    if (o.image) { load(blankDoc()); await importPhoto(o.image); await findParts("parts"); }
    if (o.sheet) { load(blankDoc()); const n = await importSheet(o.sheet); if (!n) return "sheet failed: " + $("msg").textContent; if (o.check) renderChecks(); }
    if (o.view) { view = o.view; for (const b of $("views").children) b.classList.toggle("on", b.dataset.view === o.view); renderParts(); draw(); }
    if (o.engine) doc.build.engine = o.engine;
    if (o.aiglb) { ai.glb = await readFile(o.aiglb); doc.build.engine = "ai"; }
    syncBuildControls();
    if (o.aipanel) { doc.build.engine = "ai"; syncBuildControls(); setTab("build"); await aiImagesFromDrawings(); await new Promise((r) => setTimeout(r, 300)); return "ok aipanel " + $("aiProvider").value + " slots " + ai.images.filter(Boolean).length; }
    if (o.tab && o.tab !== "draw") { const ok = await build(); if (!ok) return "build failed: " + $("buildStatus").textContent; }
    setTab(o.tab || "draw");
    if (o.clean) {
      if (o.cleansym) $("cSym").value = o.cleansym;
      if (!(await cleanOp("Clean up", (m) => Clean.cleanUp(m, cOpts())))) return "clean failed: " + $("cleanStatus").textContent;
      if (o.hands) { $("handStyle").value = o.hands; await $("handFix").onclick(); if (!fig.rig.fingerSegs) return "hand fix failed: " + $("cleanStatus").textContent; }
      if (o.face) { await $("faceFix").onclick(); }
      setTab(o.tab === "motion" ? "motion" : "clean");
    }
    if (o.look) { currentLook = o.look; for (const b of $("looks").children) b.classList.toggle("on", b.dataset.look === o.look); vp.setLook(o.look); }
    if (o.clip) { addLibraryMove(o.clip); seek(+o.time || 0); }
    if (o.puppet) {
      // drag the right hand's end with Shift (two-bone IK) and the head's end: the pose must change and a key appear
      const hs = vp.handles, hand = hs.find((h) => h.end !== undefined && fig.rig.joints[h.joint].role === "rightHand"), head = hs.find((h) => h.end !== undefined && fig.rig.joints[h.joint].role === "head");
      const before = JSON.stringify(pose.rot);
      vp.onDrag(hand, [-0.45, 1.45, 0.25], true); vp.onDrag(head, [0.15, 1.75, 0.1], false); vp.onDragEnd();
      if (JSON.stringify(pose.rot) === before || !clip() || !clip().keys.length) return "puppet failed";
    }
    if (o.export) { const g = await exportModel(false, o.export + "/figure.glb"); const v = await exportModel(true, o.export + "/figure.vrm"); if (!g || !v) return "export failed: " + $("msg").textContent; }
    if (o.docs && !(await sendPixelScape(o.docs))) return "send failed: " + $("msg").textContent;
    await new Promise((r) => setTimeout(r, 300));
    return "ok " + (o.check ? "[" + [...$("checks").children].map((li) => li.textContent).join(" | ") + "] " : "") + (fig ? fig.mesh.idx.length / 3 + " tris, " + (fig.rig ? fig.rig.joints.length : 0) + " bones" : "draw");
  }
};
