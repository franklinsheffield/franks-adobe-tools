// "Add your own": a Photoshop file, a set of PNG layers or one picture -> a puppet. Everything happens on this computer.
import { PuppetView } from "/src/engine.js";
import { Animator } from "/src/animator.js";
import { NEUTRAL } from "/src/face/mapping.mjs";
import { buildRig, guessRole, slug, cleanName, ROLES, MAX_LAYERS } from "/src/puppetfile.js";

const PX = 3, EYES = ["white", "iris", "eye", "shut"], PAIRED = [...EYES, "brow"]; // PX: picture dots per puppet unit; the drawing is 400 units high
const canvasOf = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const readable = (c) => c.getContext("2d", { willReadFrequently: true });
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));

/** The part of a canvas that has paint on it, [x, y, w, h], or null. */
function bounds(c) {
  const { data } = readable(c).getImageData(0, 0, c.width, c.height); let a = 1e9, b = 1e9, r = -1, d = -1;
  for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) if (data[i] > 6) { if (x < a) a = x; if (x > r) r = x; if (y < b) b = y; d = y; }
  return r < 0 ? null : [a, b, r - a + 1, d - b + 1];
}

// ---------- reading files ----------
const BLEND = { multiply: "multiply", screen: "screen", overlay: "overlay", darken: "darken", lighten: "lighten", "color dodge": "color-dodge", "color burn": "color-burn", "hard light": "hard-light", "soft light": "soft-light", "linear dodge": "lighter" };
let psdReader = null;
const loadPsd = () => (psdReader ??= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/renderer/vendor/ag-psd/ag-psd.js"; s.onload = () => ok(window.agPsd); s.onerror = () => { psdReader = null; no(new Error("The Photoshop reader is missing from this copy of the app.")); }; document.head.append(s); }));

async function fromPsd(file) {
  const { readPsd } = await loadPsd(); let psd;
  try { psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true, skipCompositeImageData: true, skipLinkedFilesData: true }); } catch (e) { throw new Error(`${file.name} could not be read (${e.message}). Save it as an 8-bit RGB Photoshop file and try again.`); }
  const out = [];
  const walk = (list, folders, seen, alpha) => {
    let base = null;
    for (const l of list || []) {
      const shown = seen && !l.hidden, o = alpha * (l.opacity ?? 1);
      if (l.children) { walk(l.children, [l.name, ...folders], shown, o); base = null; continue; }
      if (!l.canvas || !l.canvas.width || !l.canvas.height) continue;
      const role = guessRole(l.name, folders), keep = shown || role === "shut" || role === "open" || role === "closed"; // artists hide the closed eye and the open mouth
      if (!keep) { if (!l.clipping) base = null; continue; }
      if (l.clipping && base) { const g = base.canvas.getContext("2d"); g.save(); g.globalAlpha = o; g.globalCompositeOperation = "source-atop"; g.drawImage(l.canvas, (l.left || 0) - base.x, (l.top || 0) - base.y); g.restore(); continue; }
      const c = canvasOf(l.canvas.width, l.canvas.height), g = c.getContext("2d"); g.globalAlpha = o || 1; g.drawImage(l.canvas, 0, 0);
      if (l.mask?.canvas && !l.mask.disabled) { const m = canvasOf(c.width, c.height), k = readable(m); k.fillStyle = l.mask.defaultColor ? "#fff" : "#000"; k.fillRect(0, 0, m.width, m.height); k.drawImage(l.mask.canvas, (l.mask.left || 0) - (l.left || 0), (l.mask.top || 0) - (l.top || 0)); const mk = k.getImageData(0, 0, m.width, m.height), px = readable(c).getImageData(0, 0, c.width, c.height); for (let i = 0; i < px.data.length; i += 4) px.data[i + 3] = (px.data[i + 3] * mk.data[i]) / 255; g.putImageData(px, 0, 0); }
      const x = l.left || 0, y = l.top || 0, below = out.at(-1), mode = BLEND[l.blendMode];
      if (mode && below) { const h = below.canvas.getContext("2d"), t = canvasOf(below.canvas.width, below.canvas.height), tg = t.getContext("2d"); h.save(); tg.drawImage(c, x - below.x, y - below.y); tg.globalCompositeOperation = "destination-in"; tg.drawImage(below.canvas, 0, 0); h.globalCompositeOperation = mode; h.drawImage(t, 0, 0); h.restore(); continue; } // shading: baked into the layer under it
      base = { name: l.name || "Layer", canvas: c, x, y, role }; out.push(base);
    }
  };
  walk(psd.children, [], true, 1);
  if (!out.length) throw new Error(`${file.name} has no picture layers.`);
  return out;
}

const RANK = ["back", "head-back", "body", "whole", "head", "white", "iris", "eye", "shut", "nose", "closed", "open", "brow", null, "head-front", "loose", "front", "skip"];
async function fromPictures(files) {
  const list = [];
  for (const f of files) { let b; try { b = await createImageBitmap(f); } catch { throw new Error(`${f.name} is not a picture this app can read. Use PNG, WebP or JPG.`); } const c = canvasOf(b.width, b.height); readable(c).drawImage(b, 0, 0); b.close(); list.push({ name: f.name.replace(/\.[^.]+$/, ""), canvas: c, x: 0, y: 0, role: guessRole(f.name) }); }
  const numbered = list.every((l) => /^\d+/.test(l.name));
  list.sort((a, b) => (numbered ? parseInt(a.name) - parseInt(b.name) : RANK.indexOf(a.role) - RANK.indexOf(b.role)) || a.name.localeCompare(b.name));
  const w = Math.max(...list.map((l) => l.canvas.width)), h = Math.max(...list.map((l) => l.canvas.height)), odd = list.filter((l) => l.canvas.width !== w || l.canvas.height !== h);
  for (const l of odd) { l.x = (w - l.canvas.width) / 2; l.y = (h - l.canvas.height) / 2; }
  return { list, note: odd.length ? "These pictures have different sizes, so some may sit in the wrong place. Export every layer at the full size of the drawing." : "" };
}
/** A flat background round the drawing -> transparent. Returns false when the edge isn't one plain colour. */
export function clearBackground(c) {
  const g = readable(c), { width: w, height: h } = c, img = g.getImageData(0, 0, w, h), d = img.data, at = (x, y) => (y * w + x) * 4;
  const edge = []; for (let i = 0; i < 40; i++) { const t = i / 39; edge.push(at(Math.round(t * (w - 1)), 0), at(0, Math.round(t * (h - 1) * 0.6)), at(w - 1, Math.round(t * (h - 1) * 0.6))); }
  if (edge.some((i) => d[i + 3] < 250)) return null; // already cut out
  const mid = [0, 1, 2].map((k) => edge.map((i) => d[i + k]).sort((a, b) => a - b)[edge.length >> 1]), far = (i) => Math.max(Math.abs(d[i] - mid[0]), Math.abs(d[i + 1] - mid[1]), Math.abs(d[i + 2] - mid[2]));
  if (edge.filter((i) => far(i) > 24).length > edge.length * 0.2) return false;
  const seen = new Uint8Array(w * h), stack = []; const push = (x, y) => { const n = y * w + x; if (!seen[n] && far(n * 4) < 40) { seen[n] = 1; stack.push(n); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); } for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) { const n = stack.pop(), x = n % w, y = (n - x) / w; d[n * 4 + 3] = Math.max(0, Math.min(255, (far(n * 4) - 18) * 11)); if (x) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y) push(x, y - 1); if (y < h - 1) push(x, y + 1); }
  g.putImageData(img, 0, 0); return true;
}

/** Drawing dots -> puppet units: the whole drawing stands on y = 400, centred on x = 200, cropped layer by layer. */
function normalise(list) {
  const kept = []; let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const l of list) { const q = bounds(l.canvas); if (!q) continue; l.crop = q; kept.push(l); if (l.role === "skip") continue; a = Math.min(a, l.x + q[0]); b = Math.min(b, l.y + q[1]); c = Math.max(c, l.x + q[0] + q[2]); d = Math.max(d, l.y + q[1] + q[3]); }
  if (!kept.length || c < a) throw new Error("There is nothing drawn in this file.");
  const k = 400 / (d - b), s = Math.min(1, k * PX), left = 200 - ((c - a) * k) / 2;
  if ((c - a) * k > 1300) throw new Error("This drawing is too wide for a puppet. Crop it to one character and try again.");
  return kept.map((l) => {
    const [x, y, w, h] = l.crop, m = 2, cv = canvasOf(w * s + 2 * m, h * s + 2 * m), g = readable(cv); g.imageSmoothingQuality = "high"; g.drawImage(l.canvas, x, y, w, h, m, m, w * s, h * s); // an empty edge keeps the outline smooth
    return { name: l.name, role: l.role, canvas: cv, box: [left + (l.x + x - a) * k - (m * k) / s, (l.y + y - b) * k - (m * k) / s, (cv.width * k) / s, (cv.height * k) / s] };
  });
}

// ---------- first guess at the points ----------
const together = (ls, bg) => { const c = canvasOf(1320, 1320), g = readable(c); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, 1320, 1320); } g.setTransform(PX, 0, 0, PX, 60, 60); for (const l of ls) g.drawImage(l.canvas, ...l.box); return c; }; // units = (dot - 60) / 3
const union = (ls) => { const x = Math.min(...ls.map((l) => l.box[0])), y = Math.min(...ls.map((l) => l.box[1])); return [x, y, Math.max(...ls.map((l) => l.box[0] + l.box[2])) - x, Math.max(...ls.map((l) => l.box[1] + l.box[3])) - y]; };

async function guessMarks(ls, findFace) {
  const of = (...roles) => ls.filter((l) => roles.includes(l.role)), seen = ls.filter((l) => !["skip", "shut", "open"].includes(l.role));
  const head = of("head"); let H, face = null;
  try { face = findFace && (await findFace(together(seen, "#8a8f98"))); } catch { face = null; }
  const pt = (i) => ({ x: (face[i].x * 1320 - 60) / PX, y: (face[i].y * 1320 - 60) / PX });
  if (head.length) { const b = union(head); H = [b[0] + b[2] / 2, b[1] + b[3] / 2, b[2], b[3]]; }
  else if (face) { const t = pt(10), c = pt(152), l = pt(234), r = pt(454), h = Math.abs(c.y - t.y) * 1.3; H = [(l.x + r.x) / 2, c.y - h / 2, Math.abs(r.x - l.x) * 1.2, h]; }
  else { // no face found: the top of the outline
    const c = together(seen), { data } = readable(c).getImageData(0, 0, 1320, 1320), wide = []; let lo = 1e9, hi = -1;
    for (let y = 60; y < 60 + 180 * PX; y += 6) { let a = -1, b = -1; for (let x = 0; x < 1320; x += 3) if (data[(y * 1320 + x) * 4 + 3] > 40) { if (a < 0) a = x; b = x; } if (a >= 0) { wide.push(b - a); lo = Math.min(lo, a); hi = Math.max(hi, b); } }
    const w = wide.length ? wide.sort((p, q) => p - q)[Math.floor(wide.length * 0.6)] / PX : 160; H = [hi < 0 ? 200 : ((lo + hi) / 2 - 60) / PX, 92, clampN(w, 60, 260), 176];
  }
  const [hx, hy, hw, hh] = H, m = { headX: hx, headY: hy, headW: hw, headH: hh, eyeLX: hx - hw * 0.2, eyeLY: hy + hh * 0.04, eyeRX: hx + hw * 0.2, eyeRY: hy + hh * 0.04, eyeW: hw * 0.22, eyeH: hw * 0.17, mouthX: hx, mouthY: hy + hh * 0.26, mouthW: hw * 0.26 };
  if (face) { const e = [[33, 133, 159, 145], [362, 263, 386, 374]].map((i) => i.map(pt)).map(([a, b, t, u]) => ({ x: (a.x + b.x) / 2, y: (t.y + u.y) / 2, w: Math.abs(b.x - a.x) * 1.12, h: Math.abs(u.y - t.y) * 1.5 })).sort((a, b) => a.x - b.x), a = pt(78), b = pt(308), t = pt(13); Object.assign(m, { eyeLX: e[0].x, eyeLY: e[0].y, eyeRX: e[1].x, eyeRY: e[1].y, eyeW: Math.max(e[0].w, e[1].w), eyeH: Math.max(e[0].h, e[1].h, e[0].w * 0.45), mouthX: (a.x + b.x) / 2, mouthY: t.y, mouthW: Math.abs(b.x - a.x) }); }
  const whites = of("white"), eyes = whites.length ? whites : of("eye").length ? of("eye") : of("iris");
  if (eyes.length) { const b = union(eyes), single = b[2] < hw * 0.35, w = single ? b[2] : Math.max(...eyes.map((l) => (l.box[2] > b[2] * 0.7 ? b[2] * 0.4 : l.box[2]))); Object.assign(m, single ? { eyeW: w, eyeH: b[3], eyeLX: b[0] + w / 2, eyeLY: b[1] + b[3] / 2 } : { eyeW: w, eyeH: b[3], eyeLX: b[0] + w / 2, eyeRX: b[0] + b[2] - w / 2, eyeLY: b[1] + b[3] / 2, eyeRY: b[1] + b[3] / 2 }); }
  const mouth = of("closed").length ? of("closed") : of("open"); if (mouth.length) { const b = union(mouth); Object.assign(m, { mouthX: b[0] + b[2] / 2, mouthY: b[1] + b[3] * (of("closed").length ? 0.5 : 0.1), mouthW: b[2] }); }
  return { marks: m, found: !!face || (eyes.length > 0 && mouth.length > 0) };
}

// ---------- parts the drawing doesn't have ----------
/** The drawing's colour in a ring round a point: the middle value, so a line or a lash doesn't matter. */
function skinNear(sheet, x, y, rx, ry, from = 0, to = 2) {
  const g = readable(sheet), px = []; for (let i = 0; i < 28; i++) { const a = (from + ((to - from) * i) / 27) * Math.PI, X = Math.round((x + Math.cos(a) * rx) * PX + 60), Y = Math.round((y + Math.sin(a) * ry) * PX + 60); if (X < 0 || Y < 0 || X > 1319 || Y > 1319) continue; const d = g.getImageData(X, Y, 1, 1).data; if (d[3] > 200) px.push([...d]); }
  if (!px.length) return [214, 170, 140]; px.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]); return px[Math.floor(px.length * 0.6)].slice(0, 3);
}
const css = (c, k = 1) => `rgb(${c.map((v) => Math.round(clampN(v * k, 0, 255))).join(",")})`;
/** A picture drawn in puppet units inside a box. */
function sketch(box, draw) { const c = canvasOf(box[2] * PX, box[3] * PX), g = c.getContext("2d"); g.scale(PX, PX); g.translate(-box[0], -box[1]); g.lineJoin = g.lineCap = "round"; draw(g); return { canvas: c, box }; }

function madeEye(sheet, m, eye) {
  const x = eye ? m.eyeRX : m.eyeLX, y = eye ? m.eyeRY : m.eyeLY, rx = m.eyeW / 2, ry = m.eyeH / 2, sag = ry * 0.55, X = rx + 4, rest = y - ry - sag - 2, low = y + ry + 2;
  const up = skinNear(sheet, x, y, rx * 1.35, ry * 1.6, 1.1, 1.9), down = skinNear(sheet, x, y, rx * 1.35, ry * 1.6, 0.1, 0.9), line = css(up, 0.35), w = Math.max(1, rx * 0.09), P = 4;
  return [
    { id: "made-eye-" + eye, role: "lid-mask", eye, ...sketch([x - rx - P, y - ry - P, 2 * rx + 2 * P, 2 * ry + 2 * P], (g) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fillStyle = "#fff"; g.fill(); }) },
    { id: "made-low-" + eye, role: "lid-low", eye, ...sketch([x - X - P, low - sag - P, 2 * X + 2 * P, ry * 2 + sag + 2 * P], (g) => { g.beginPath(); g.moveTo(x - X, low + ry * 1.8); g.lineTo(x - X, low - sag * 0.4); g.quadraticCurveTo(x, low + sag * 0.7, x + X, low - sag * 0.4); g.lineTo(x + X, low + ry * 1.8); g.closePath(); g.fillStyle = css(down); g.fill(); }) },
    { id: "made-lid-" + eye, role: "lid-top", eye, ...sketch([x - X - P, rest - ry * 2.4 - P, 2 * X + 2 * P, ry * 2.4 + sag + 2 * P], (g) => { const f = g.createLinearGradient(0, rest - ry * 1.6, 0, rest + sag); f.addColorStop(0, css(up)); f.addColorStop(1, css(up, 0.9)); g.beginPath(); g.moveTo(x - X, rest - ry * 2.4); g.lineTo(x - X, rest); g.ellipse(x, rest, X, sag, 0, Math.PI, 0, true); g.lineTo(x + X, rest - ry * 2.4); g.closePath(); g.fillStyle = f; g.fill(); g.beginPath(); g.ellipse(x, rest, X, sag, 0, Math.PI, 0, true); g.strokeStyle = line; g.lineWidth = w; g.stroke(); }) },
  ];
}
function madeMouth(sheet, m) {
  const w = m.mouthW, x = m.mouthX, y = m.mouthY - w * 0.05, h = w * 0.62, skin = skinNear(sheet, x, m.mouthY, w * 0.8, w * 0.5), P = 4;
  const path = (g) => { g.beginPath(); g.moveTo(x - w / 2, y); g.quadraticCurveTo(x - w / 4, y - w * 0.07, x, y - w * 0.02); g.quadraticCurveTo(x + w / 4, y - w * 0.07, x + w / 2, y); g.bezierCurveTo(x + w * 0.42, y + h * 0.8, x + w * 0.2, y + h, x, y + h); g.bezierCurveTo(x - w * 0.2, y + h, x - w * 0.42, y + h * 0.8, x - w / 2, y); g.closePath(); };
  return { id: "made-mouth", role: "open", ...sketch([x - w / 2 - P, y - w * 0.08 - P, w + 2 * P, h + w * 0.08 + 2 * P], (g) => { path(g); const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, "#1c0509"); f.addColorStop(1, "#7a1d2c"); g.fillStyle = f; g.fill(); g.save(); g.clip(); g.fillStyle = "#fff8f0"; g.beginPath(); g.ellipse(x, y - h * 0.1, w * 0.4, h * 0.3, 0, 0, 7); g.fill(); g.fillStyle = "#e0697c"; g.beginPath(); g.ellipse(x, y + h * 1.02, w * 0.28, h * 0.36, 0, 0, 7); g.fill(); g.restore(); path(g); g.strokeStyle = css(skin, 0.38); g.lineWidth = Math.max(1.2, w * 0.045); g.stroke(); }) };
}

/** Layers + points -> { rig, parts: [{ file, canvas }] }. */
function assemble({ name, credit, layers, marks }) {
  const out = [], ids = new Set(), add = (l, base) => { let id = base, n = 2; while (ids.has(id)) id = `${base}-${n++}`; ids.add(id); out.push({ ...l, id, file: id + ".png" }); };
  const use = layers.filter((l) => l.role !== "skip"); if (!use.length) throw new Error("Every layer is left out. Pick at least the head.");
  const sheet = together(use.filter((l) => !["shut", "open"].includes(l.role))), base = Math.max(use.findLastIndex((l) => l.role === "whole" || l.role === "head"), -1), drawn = [], eyeAt = [false, false];
  const sides = (l) => { // one layer may hold both eyes: cut it down the middle of the face
    if (!PAIRED.includes(l.role)) return [l]; const [x, y, w, h] = l.box, t = (marks.headX - x) / w; if (t < 0.25 || t > 0.75) return [{ ...l, eye: x + w / 2 > marks.headX ? 1 : 0 }];
    const cut = Math.round(l.canvas.width * t); return [0, 1].map((eye) => { const from = eye ? cut : 0, n = eye ? l.canvas.width - cut : cut, c = canvasOf(n, l.canvas.height); c.getContext("2d").drawImage(l.canvas, -from, 0); return { ...l, eye, canvas: c, box: [x + (w * from) / l.canvas.width, y, (w * n) / l.canvas.width, h] }; });
  };
  const split = use.map(sides); for (const l of split.flat()) if (["white", "iris", "eye"].includes(l.role)) eyeAt[l.eye] = true;
  for (const eye of [0, 1]) if (!eyeAt[eye]) drawn.push(...madeEye(sheet, marks, eye)); if (!use.some((l) => l.role === "open")) drawn.push(madeMouth(sheet, marks));
  const place = () => drawn.forEach((l) => add({ ...l, made: true }, l.id));
  if (base < 0) { split.flat().forEach((l) => add(l, slug(l.name))); place(); } else split.forEach((ls, i) => { ls.forEach((l) => add(l, slug(l.name))); if (i === base) place(); });
  if (out.length > MAX_LAYERS) throw new Error(`This drawing has ${out.length} parts and the most is ${MAX_LAYERS}. Merge some layers, or set some to Leave out.`);
  return { rig: buildRig({ name, credit, layers: out.map(({ id, file, box, role, eye, made }) => ({ id, file, box, role, eye, made })), marks }), parts: out.map(({ file, canvas }) => ({ file, canvas })) };
}

// ---------- the window ----------
/** o: { lab, findFace(canvas) -> points, livePose() -> pose or null, say(text), saved(id) } */
export function createMaker(o) {
  const $ = (id) => document.getElementById(id), box = $("maker"), S = { layers: null, marks: null, id: undefined, credit: "", built: null, source: null, cleared: null }; let view = null, anim = null, timer = 0, run = 0, busy = false, back = null;
  const msg = (t, bad = false) => { $("mkMsg").textContent = t; $("mkMsg").classList.toggle("bad", bad); };
  const setup = $("mkSetup"), draw2d = () => {
    if (!S.layers) return; const r = $("mkPane").getBoundingClientRect(), dpr = devicePixelRatio; setup.width = Math.max(1, r.width * dpr); setup.height = Math.max(1, r.height * dpr); const [bx, by, bw, bh] = union(S.layers), k = Math.min((r.width - 40) / bw, (r.height - 40) / bh); S.fit = { k, x: r.width / 2 - (bx + bw / 2) * k, y: r.height / 2 - (by + bh / 2) * k };
    const g = setup.getContext("2d"), m = S.marks, F = S.fit; g.setTransform(dpr * k, 0, 0, dpr * k, F.x * dpr, F.y * dpr); for (const l of S.layers) if (!["skip", "shut", "open"].includes(l.role)) g.drawImage(l.canvas, ...l.box);
    const ring = (x, y, w, h, c) => { for (const [col, lw] of [["#000", 4], [c, 2]]) { g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, 7); g.strokeStyle = col; g.lineWidth = lw / k; g.stroke(); } };
    ring(m.headX, m.headY, m.headW, m.headH, "#b45cff"); ring(m.eyeLX, m.eyeLY, m.eyeW, m.eyeH, "#baff29"); ring(m.eyeRX, m.eyeRY, m.eyeW, m.eyeH, "#baff29"); ring(m.mouthX, m.mouthY + m.mouthW * 0.1, m.mouthW, m.mouthW * 0.35, "#5cf2ff");
    const out = { head: -m.headH / 2, eyeL: m.eyeH / 2, eyeR: m.eyeH / 2, mouth: m.mouthW * 0.28 }; // the labels sit just outside their rings, so they never cover the drawing
    for (const h of box.querySelectorAll(".mk-dot")) { const p = h.dataset.p; h.style.left = m[p + "X"] * k + F.x + "px"; h.style.top = Math.max(14, (m[p + "Y"] + out[p]) * k + F.y + (p === "head" ? -14 : 14)) + "px"; }
  };
  const build = () => {
    const mine = ++run; draw2d();
    clearTimeout(timer); timer = setTimeout(async () => {
      try {
        const name = cleanName($("mkName").value) || "My puppet", b = assemble({ name, credit: S.credit, layers: S.layers, marks: S.marks }), images = await Promise.all(b.parts.map((p) => createImageBitmap(p.canvas, { premultiplyAlpha: "premultiply" })));
        if (mine !== run || box.hidden) return images.forEach((i) => i.close()); S.built = b; if (view) view.load({ rig: b.rig, images }); else view = new PuppetView($("mkView"), { rig: b.rig, images }); images.forEach((i) => i.close());
        const t = anim?.t || 0; anim = new Animator(b.rig); anim.t = t; $("mkSave").disabled = false; if ($("mkMsg").classList.contains("bad")) msg("");
      } catch (e) { S.built = null; $("mkSave").disabled = true; msg(e.message, true); }
    }, 70);
  };
  // a small show of everything the puppet can do, or your own face when the camera is on
  const demo = (t) => { const talk = Math.max(0, Math.sin(t * 1.1)) > 0.25, b = t % 3.1 < 0.16 ? 1 : 0; return { ...NEUTRAL, yaw: 24 * Math.sin(t * 0.8), pitch: 7 * Math.sin(t * 0.55), roll: 7 * Math.sin(t * 0.43), gazeX: 0.7 * Math.sin(t * 0.8 + 0.5), blinkL: b, blinkR: b, brow: 0.5 * Math.sin(t * 0.7), smile: 0.4 * Math.sin(t * 0.3), jaw: talk ? 0.45 + 0.45 * Math.sin(t * 13) * Math.sin(t * 3.7) : 0 }; };
  let last = 0; const loop = (now) => { if (box.hidden) return; if (view && anim) { const c = $("mkView"), r = c.parentElement.getBoundingClientRect(), w = Math.round(r.width * devicePixelRatio), h = Math.round(r.height * devicePixelRatio); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } view.draw(anim.step((now - last) / 1000, o.livePose() || demo(now / 1000))); } last = now; requestAnimationFrame(loop); };
  new ResizeObserver(() => { if (!box.hidden) draw2d(); }).observe($("mkPane"));

  const SLIDERS = [["mkHeadW", "headW"], ["mkHeadH", "headH"], ["mkEyeW", "eyeW"], ["mkEyeH", "eyeH"], ["mkMouthW", "mouthW"]];
  const fill = () => { for (const [id, k] of SLIDERS) { const r = $(id); r.max = k.startsWith("head") ? 420 : 160; r.value = S.marks[k]; r.parentElement.querySelector("output").textContent = Math.round(S.marks[k]); r.style.setProperty("--p", ((r.value - r.min) / (r.max - r.min)) * 100 + "%"); } };
  for (const [id, k] of SLIDERS) { const r = $(id); r.oninput = () => { S.marks[k] = +r.value; fill(); build(); }; r.addEventListener("wheel", () => r.blur(), { passive: true }); }
  const move = (p, dx, dy) => { const m = S.marks, x = clampN(m[p + "X"] + dx, -400, 800), y = clampN(m[p + "Y"] + dy, -50, 420); if (p === "head") for (const q of ["eyeL", "eyeR", "mouth"]) if (!S.placed.has(q)) { m[q + "X"] += x - m.headX; m[q + "Y"] += y - m.headY; } m[p + "X"] = x; m[p + "Y"] = y; S.placed.add(p); build(); };
  const drag = (el, p, e) => { el.setPointerCapture(e.pointerId); e.preventDefault(); let X = e.clientX, Y = e.clientY; el.onpointermove = (v) => { move(p, (v.clientX - X) / S.fit.k, (v.clientY - Y) / S.fit.k); X = v.clientX; Y = v.clientY; }; el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; }; };
  const dots = [...box.querySelectorAll(".mk-dot")]; for (const h of dots) {
    const p = h.dataset.p; h.onpointerdown = (e) => { h.focus(); drag(h, p, e); };
    h.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); const n = e.shiftKey ? 5 : 1; move(p, d[0] * n, d[1] * n); } };
  }
  /** Which ring is under the pointer: the small ones first, then the head. */
  const ringAt = (e) => { if (!S.layers) return null; const r = setup.getBoundingClientRect(), m = S.marks, { k, x, y } = S.fit, X = (e.clientX - r.left - x) / k, Y = (e.clientY - r.top - y) / k, pad = 6 / k, into = (cx, cy, w, h) => Math.hypot((X - cx) / (w / 2 + pad), (Y - cy) / (h / 2 + pad)) <= 1; return into(m.eyeLX, m.eyeLY, m.eyeW, m.eyeH) ? "eyeL" : into(m.eyeRX, m.eyeRY, m.eyeW, m.eyeH) ? "eyeR" : into(m.mouthX, m.mouthY + m.mouthW * 0.1, m.mouthW, m.mouthW * 0.35) ? "mouth" : into(m.headX, m.headY, m.headW, m.headH) ? "head" : null; };
  setup.onpointerdown = (e) => { const p = ringAt(e); if (p) { dots.find((h) => h.dataset.p === p).focus(); drag(setup, p, e); } }; setup.addEventListener("pointermove", (e) => { if (!e.buttons) setup.style.cursor = ringAt(e) ? "grab" : ""; });
  const listLayers = () => {
    $("mkLayersCard").hidden = S.layers.length < 2;
    $("mkLayers").replaceChildren(...[...S.layers].reverse().map((l) => { // top layer first, as in Photoshop
      const row = document.createElement("div"); row.className = "mk-layer"; const pic = canvasOf(56, 56), k = Math.min(52 / l.canvas.width, 52 / l.canvas.height); pic.getContext("2d").drawImage(l.canvas, 28 - (l.canvas.width * k) / 2, 28 - (l.canvas.height * k) / 2, l.canvas.width * k, l.canvas.height * k);
      const name = document.createElement("span"); name.textContent = l.name; name.title = l.name; const sel = document.createElement("select"); sel.setAttribute("aria-label", "What is " + l.name); sel.append(...Object.entries(ROLES).map(([v, t]) => new Option(t, v))); sel.value = l.role; sel.onchange = () => { l.role = sel.value; build(); };
      const step = (d, t) => { const b = document.createElement("button"); b.textContent = d > 0 ? "\u25b2" : "\u25bc"; b.setAttribute("aria-label", `Move ${l.name} ${t}`); b.onclick = () => { const i = S.layers.indexOf(l), j = i + d; if (j < 0 || j >= S.layers.length) return; S.layers.splice(i, 1); S.layers.splice(j, 0, l); listLayers(); build(); }; return b; };
      const wrap = document.createElement("div"); wrap.className = "mk-what"; wrap.append(name, sel); const ud = document.createElement("div"); ud.className = "mk-ud"; ud.append(step(1, "forward"), step(-1, "back")); row.append(pic, wrap, ud); return row;
    }));
  };
  const show = (loaded) => { box.classList.toggle("loaded", loaded); $("mkDrop").hidden = loaded; for (const id of ["mkSave", "mkAgain"]) $(id).disabled = !loaded; };
  const settle = async (list, { name, note = "", marks, credit = "", id }) => {
    for (const l of list) l.role ??= list.length === 1 ? "whole" : null;
    const unknown = list.filter((l) => !l.role); if (!list.some((l) => l.role === "head" || l.role === "whole") && unknown.length) unknown.sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0].role = "whole"; for (const l of list) l.role ??= l.box[1] + l.box[3] / 2 > 230 ? "body" : "head-front";
    if (list.length === 1 && !marks) list[0].role = "whole";
    let found = true; if (!marks) { msg("Looking for the face..."); ({ marks, found } = await guessMarks(list, o.findFace)); }
    Object.assign(S, { layers: list, marks, id, credit, placed: new Set() }); $("mkName").value = name; show(true); fill(); listLayers(); build();
    msg(note || (id ? "" : found ? "Found the face. Check the rings, then save." : "No face found. Drag the rings onto the head, eyes and mouth."));
  };
  const flat = async (keepBackground) => { // one picture; its plain background goes unless you want it
    const { file } = S.source, { list } = await fromPictures([file]); let cleared = null; if (!keepBackground) cleared = clearBackground(list[0].canvas); S.cleared = cleared; list[0].role = "whole";
    $("mkBgRow").hidden = !(cleared || keepBackground); $("mkBg").checked = !keepBackground;
    return settle(normalise(list), { name: cleanName(list[0].name.replace(/[_-]+/g, " ")), note: cleared === false ? "This picture has a background that will show on stream. A picture with a transparent background works best." : "" });
  };
  async function take(files) {
    files = [...files]; if (!files.length || busy) return; busy = true; open(); msg("Reading..."); $("mkBgRow").hidden = true;
    try {
      const f = files[0], ext = (n) => n.toLowerCase().split(".").pop();
      if (files.some((x) => x.size > 400e6)) throw new Error("That file is over 400 MB. Make the drawing smaller and try again.");
      if (ext(f.name) === "puppet") { const r = await o.lab?.openPuppet(await f.text()); if (!r || r.error) throw new Error(r?.error || "Puppets can only be added in the app."); close(); return o.saved(r.ok); }
      if (ext(f.name) === "psd" || ext(f.name) === "psb") await settle(normalise(await fromPsd(f)), { name: cleanName(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")) });
      else if (files.length === 1) { S.source = { file: f }; await flat(false); }
      else { const { list, note } = await fromPictures(files); await settle(normalise(list), { name: "My puppet", note }); }
    } catch (e) { msg(e.message, true); if (!S.layers) show(false); } finally { busy = false; }
  }
  /** Change one that was made here. */
  async function edit(id, { rig, images }) {
    open(); try { await settle(rig.layers.map((L, i) => ({ L, img: images[i] })).filter(({ L }) => !L.made).map(({ L, img }) => { const c = canvasOf(img.width, img.height); readable(c).drawImage(img, 0, 0); return { name: L.id, role: L.role, canvas: c, box: L.box }; }), { name: rig.name, marks: { ...rig.marks }, credit: rig.credit, id }); } catch (e) { msg(e.message, true); }
  }
  function open() { if (box.hidden) { back = document.activeElement; box.hidden = false; document.body.classList.add("making"); show(false); S.layers = null; $("mkBgRow").hidden = true; msg(""); requestAnimationFrame(loop); $("mkPick").focus(); } }
  function close() { box.hidden = true; document.body.classList.remove("making"); run++; S.layers = S.built = S.source = null; back?.focus?.(); }
  const bytes = async (c) => new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/png"))).arrayBuffer());
  async function save() {
    if (!S.built || busy) return; busy = true; $("mkSave").disabled = true; msg("Saving...");
    try {
      const { rig, parts } = S.built, files = {}; rig.name = cleanName($("mkName").value) || "My puppet"; for (const p of parts) files[p.file] = await bytes(p.canvas);
      const t = canvasOf(220, 210), images = await Promise.all(parts.map((p) => createImageBitmap(p.canvas, { premultiplyAlpha: "premultiply" }))), v = new PuppetView(t, { rig, images }), a = new Animator(rig); a.nextBlink = 9; v.draw(a.step(0.016, { ...NEUTRAL })); files["thumb.png"] = await bytes(t); v.gl.getExtension("WEBGL_lose_context")?.loseContext();
      const r = await o.lab?.savePuppet({ id: S.id, rig, files }); if (!r || r.error) throw new Error(r?.error || "Puppets can only be saved in the app."); close(); o.saved(r.ok);
    } catch (e) { msg(e.message, true); $("mkSave").disabled = false; } finally { busy = false; }
  }
  $("mkPick").onclick = $("mkAgain").onclick = () => $("mkFiles").click(); $("mkFiles").onchange = () => { const f = [...$("mkFiles").files]; $("mkFiles").value = ""; take(f); };
  $("mkSave").onclick = save; $("mkCancel").onclick = close; $("mkBg").onchange = () => flat(!$("mkBg").checked).catch((e) => msg(e.message, true));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden) close(); });
  const files = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  addEventListener("dragover", (e) => { if (files(e)) { e.preventDefault(); document.body.classList.add("dragging"); } }); addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
  addEventListener("drop", (e) => { document.body.classList.remove("dragging"); if (files(e)) { e.preventDefault(); if (o.dropped?.(e.dataTransfer.files)) return; take(e.dataTransfer.files); } });
  return { open, close, take, edit, save, state: S, isOpen: () => !box.hidden };
}
