"use strict";
// ======================================================================
// ASCII Lab engine (spec "ASCII Lab spec", 2026-12-04). Pure JS, no host calls.
//   Source "photo"  : the Dithers ASCII 3.0 engine (core/ascii3.js, 20 algorithms)
//   Source "phrase" : the typed phrase is set big as the picture, then drawn in ASCII
//   Algorithm "poem": the phrase is written across the picture in reading order
//                     (Photo + phrase); each letter's size or brightness follows tone
// Glyph colour map: every character cell gets one colour from a gradient, picked by a
// driver (tone, depth, radial, across, photo colour, random, phrase order) mixed with a
// second driver. Result: a Paper layer + one Glyphs layer (or one layer per band).
// ======================================================================
const A3 = require("../core/ascii3.js");
const M = require("../core/imgmath.js");
const Depth = require("../core/depth.js");
const Fonts = require("./fonts.js");
const { clamp } = M;

const DRIVERS = [
  { v: "tone", l: "Tone" }, { v: "depth", l: "Depth" }, { v: "radial", l: "Centre" },
  { v: "across", l: "Across" }, { v: "photo", l: "Photo" }, { v: "match", l: "Palette" }, { v: "random", l: "Random" }, { v: "order", l: "Order" }
];
const PAPERS = ["black", "white", "colour", "none", "photo"];

function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + (s | 0) * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---- phrase helpers --------------------------------------------------------
function phraseLines(text) {
  const t = String(text == null ? "" : text).replace(/\r/g, "");
  const lines = t.split("\n").map((l) => l.replace(/\s+$/, ""));
  while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
  return lines.length && lines.some((l) => l.trim()) ? lines : ["ASCII LAB"];
}
function glyphOrUpper(fontId, ch) {
  return A3.glyph(fontId, ch) || A3.glyph(fontId, String(ch).toUpperCase()) || null;
}

// "Phrase only": the phrase set big (pixel font scaled up), as a demand map 0..255 (255 = ink)
function phrasePicture(lines, fontId, W, H, align, soften) {
  const f = A3.FONT_BY_ID[fontId] || A3.FONT_BY_ID.classic;
  const gw = f.w + 1, gh = f.h + 2;
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const k = Math.max(1, Math.min(Math.floor(W * 0.92 / (longest * gw)), Math.floor(H * 0.9 / (lines.length * gh))));
  const out = new Uint8Array(W * H);
  const blockH = lines.length * gh * k, y0 = Math.floor((H - blockH) / 2);
  lines.forEach((line, li) => {
    const lw = line.length * gw * k;
    const x0 = align === "left" ? Math.floor(W * 0.04) : align === "right" ? W - Math.floor(W * 0.04) - lw : Math.floor((W - lw) / 2);
    for (let ci = 0; ci < line.length; ci++) {
      const b = glyphOrUpper(f.id, line[ci]); if (!b) continue;
      const bx = x0 + ci * gw * k, by = y0 + li * gh * k;
      for (let gy = 0; gy < f.h; gy++) for (let gx = 0; gx < f.w; gx++) {
        if (!b[gy * f.w + gx]) continue;
        for (let y = by + gy * k; y < Math.min(H, by + (gy + 1) * k); y++) { if (y < 0) continue; for (let x = bx + gx * k; x < Math.min(W, bx + (gx + 1) * k); x++) if (x >= 0) out[y * W + x] = 255; }
      }
    }
  });
  if (soften > 0) {
    const F = new Float32Array(W * H); for (let i = 0; i < W * H; i++) F[i] = out[i];
    M.boxBlur(F, W, H, Math.max(1, Math.round(k * soften)), 2);
    for (let i = 0; i < W * H; i++) out[i] = clamp(Math.round(F[i]), 0, 255);
  }
  return out;
}

// "Poem": phrase characters written into the cell grid in reading order.
// Returns { mask, cells: { cols, rows, cw, ch }, order: Float32Array per cell (0..1, -1 = empty), tone per cell }
function poemRender(demand, W, H, O) {
  const G = A3.geom(O), fw = G.f.w, fh = G.f.h;
  let lines = phraseLines(O.text);
  let cw = G.cw, ch = G.ch, k = G.k;
  if (!O.repeat) {   // the poem once, as big as fits the frame
    const longest = Math.max(1, ...lines.map((l) => l.length));
    k = Math.max(1, Math.min(Math.floor(W / (longest * (fw + 1))), Math.floor(H / (lines.length * (fh + 1)))));
    cw = (fw + 1) * k; ch = (fh + 1) * k;
  }
  const cols = Math.ceil(W / cw), rows = Math.ceil(H / ch), nc = cols * rows;
  const mask = new Uint8Array(W * H), order = new Float32Array(nc).fill(-1), fade = new Float32Array(nc);
  // reading-order stream of characters; a line break ends the row
  // Repeat: the words flow on like a page of text (line breaks become spaces unless Keep line
  // breaks is on); once: the poem keeps its own lines, centred in the frame
  const breaks = !O.repeat || O.keepBreaks;
  const flat = []; lines.forEach((l, i) => { for (const c of l) flat.push(c); if (breaks) { if (i < lines.length - 1 || !O.repeat) flat.push("\n"); } else flat.push(" "); });
  if (O.repeat && breaks) flat.push(" ");
  const total = flat.filter((c) => c !== "\n").length || 1;
  let p = 0, done = false, count = 0;
  const offX = O.repeat ? 0 : Math.floor((W - Math.max(...lines.map((l) => l.length)) * cw) / 2);
  const offY = O.repeat ? 0 : Math.floor((H - lines.length * ch) / 2);
  for (let cy = 0; cy < rows && !done; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      if (p >= flat.length) { if (O.repeat) p = 0; else { done = true; break; } }
      const c = flat[p];
      if (c === "\n") { p++; break; }
      p++;
      const x0 = offX + cx * cw, y0 = offY + cy * ch, j = cy * cols + cx;
      order[j] = (count++ % total) / Math.max(1, total - 1);
      if (c === " ") continue;
      const b = glyphOrUpper(G.f.id, c); if (!b) continue;
      // cell tone
      let s = 0, n = 0;
      for (let y = Math.max(0, y0); y < Math.min(H, y0 + ch); y += 2) for (let x = Math.max(0, x0); x < Math.min(W, x0 + cw); x += 2) { s += demand[y * W + x]; n++; }
      const t = n ? s / (n * 255) : 0;
      fade[j] = t;
      let bw = cw - 1, bh = ch - 1, ox = x0, oy = y0;
      if (O.fill === "size") {
        if (t < 0.04) continue;
        const f = Math.sqrt(Math.min(1, t * 1.15));
        bw = Math.max(1, Math.round((cw - k) * f)); bh = Math.max(1, Math.round((ch - k) * f));
        ox = x0 + Math.floor((cw - k - bw) / 2); oy = y0 + Math.floor((ch - k - bh) / 2);
      } else { bw = fw * k; bh = fh * k; }
      for (let py = 0; py < bh; py++) {
        const yy = oy + py; if (yy < 0 || yy >= H) continue;
        const gy = Math.min(fh - 1, Math.floor(py / bh * fh));
        for (let px = 0; px < bw; px++) { const xx = ox + px; if (xx < 0 || xx >= W) continue; if (b[gy * fw + Math.min(fw - 1, Math.floor(px / bw * fw))]) mask[yy * W + xx] = 255; }
      }
    }
  }
  return { mask, cells: { cols, rows, cw, ch, ox: offX, oy: offY }, order, fade };
}

// ---- driver value per cell --------------------------------------------------
function cellMeans(src, L, D, W, H, C) {
  const { cols, rows, cw, ch } = C, ox = C.ox || 0, oy = C.oy || 0, nc = cols * rows, c = src.c || 4;
  const tone = new Float32Array(nc), dep = D ? new Float32Array(nc) : null, rgb = new Float32Array(nc * 3);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const x0 = Math.max(0, ox + cx * cw), y0 = Math.max(0, oy + cy * ch), x1 = Math.min(W, ox + (cx + 1) * cw), y1 = Math.min(H, oy + (cy + 1) * ch);
    let s = 0, d = 0, r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * W + x, j = i * c; s += L[i]; if (D) d += D[i];
      r += src.data[j]; g += c >= 3 ? src.data[j + 1] : src.data[j]; b += c >= 3 ? src.data[j + 2] : src.data[j]; n++;
    }
    const k = cy * cols + cx;
    if (n) { tone[k] = s / n; if (dep) dep[k] = d / n; rgb[k * 3] = r / n; rgb[k * 3 + 1] = g / n; rgb[k * 3 + 2] = b / n; }
  }
  return { tone, dep, rgb };
}
function driverValues(id, C, means, order, P, seed) {
  const { cols, rows } = C, nc = cols * rows, v = new Float32Array(nc), m = P.map || {};
  const cxp = (m.cx == null ? 50 : m.cx) / 100, cyp = (m.cy == null ? 50 : m.cy) / 100;
  const ang = ((m.angle || 0) * Math.PI) / 180, ux = Math.cos(ang), uy = Math.sin(ang);
  // across: project onto the angle, normalised over the frame corners
  let lo = Infinity, hi = -Infinity;
  for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = a * ux + b * uy; lo = Math.min(lo, q); hi = Math.max(hi, q); }
  const rmax = Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => Math.hypot(a - cxp, (b - cyp) * rows / Math.max(1, cols) * (C.ch / C.cw))));
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const k = cy * cols + cx, fx = (cx + 0.5) / cols, fy = (cy + 0.5) / rows;
    let t = 0;
    if (id === "tone") t = means.tone[k];
    else if (id === "depth") t = means.dep ? means.dep[k] : 1 - means.tone[k];
    else if (id === "radial") t = Math.hypot(fx - cxp, (fy - cyp) * rows / Math.max(1, cols) * (C.ch / C.cw)) / (rmax || 1);
    else if (id === "across") t = ((fx * ux + fy * uy) - lo) / ((hi - lo) || 1);
    else if (id === "random") t = hash(cx, cy, seed);
    else if (id === "order") t = order && order[k] >= 0 ? order[k] : k / Math.max(1, nc - 1);
    else if (id === "photo" || id === "match") t = means.tone[k];
    v[k] = clamp(t, 0, 1);
  }
  return v;
}

// ---- main ---------------------------------------------------------------------
async function render(src, P, hooks) {
  const yieldFn = (hooks && hooks.yield) || (async () => {});
  const W = src.w, H = src.h, n = W * H, sc = P.scale == null ? 1 : P.scale;
  const a = P.ascii || {}, m = P.map || {};
  const { L, A } = M.luminance(src);
  const phraseOnly = P.source === "phrase";
  const lines = phraseLines(P.phrase && P.phrase.text);
  // demand: 255 = full ink. Glyphs sit on paper: on dark paper bright areas get the dense glyphs.
  const darkPaper = ["black", "colour", "none"].includes(m.paper || "black") && (m.paper !== "colour" || M.luminance({ w: 1, h: 1, c: 3, data: M.hexToRgb(m.paperColor || "#000000") }).L[0] < 0.5);
  let demand = new Uint8Array(n);
  if (phraseOnly) {
    const pic = phrasePicture(lines, Fonts.resolve((P.phrase && P.phrase.bigFont) || "console", 48), W, H, (P.phrase && P.phrase.align) || "center", ((P.phrase && P.phrase.soften) == null ? 40 : P.phrase.soften) / 100);
    const mixPhoto = ((P.phrase && P.phrase.photo) || 0) / 100;
    for (let i = 0; i < n; i++) {
      const ph = (darkPaper ? L[i] : 1 - L[i]) * 255 * mixPhoto;
      demand[i] = Math.max(pic[i], ph);
    }
  } else for (let i = 0; i < n; i++) demand[i] = clamp(Math.round((darkPaper ? L[i] : 1 - L[i]) * 255), 0, 255);
  // contrast on the tone before the glyph pick
  const tc = (a.contrast || 0) / 100;
  if (tc) { const f = 1 + tc * 1.5; for (let i = 0; i < n; i++) demand[i] = clamp(Math.round((demand[i] - 128) * f + 128), 0, 255); }
  // density: lifts (plus) or thins (minus) the midtones, so dark photos still fill with characters
  const dn = (a.density || 0) / 100;
  if (dn) { const g = Math.pow(2, -dn * 1.6), lut = new Uint8Array(256); for (let v = 0; v < 256; v++) lut[v] = Math.round(255 * Math.pow(v / 255, g)); for (let i = 0; i < n; i++) demand[i] = lut[demand[i]]; }
  // headroom: the brightest cells keep a readable character instead of a solid block
  const head = 1 - clamp((a.headroom == null ? 12 : a.headroom) / 100, 0, 0.5);
  if (head < 1) for (let i = 0; i < n; i++) demand[i] = Math.round(demand[i] * head);
  await yieldFn();

  const asc = {
    algo: a.algo || "luma", font: Fonts.resolve(a.font || "classic", Math.max(2, (a.size || 12) * sc)), cell: Math.max(2, (a.size || 12) * sc),
    spacing: (a.spacing || 0) * sc, invert: !!a.invert, seed: a.seed | 0,
    set: a.set || "classic", custom: a.custom, keepOrder: !!a.keepOrder,
    edgeAmt: (a.edge || 0) / 100, text: (P.phrase && P.phrase.text) || "FRANK",
    lum: (() => { const l = new Uint8Array(n); for (let i = 0; i < n; i++) l[i] = 255 - demand[i]; return l; })()
  };
  let mask, C, order = null;
  if (asc.algo === "poem") {
    const r = poemRender(demand, W, H, Object.assign({}, asc, { repeat: !P.phrase || P.phrase.repeat !== false, fill: (P.phrase && P.phrase.fill) || "size", keepBreaks: !!(P.phrase && P.phrase.keepBreaks), text: lines.join("\n") }));
    mask = r.mask; C = r.cells; order = r.order;
    if (asc.invert) for (let i = 0; i < n; i++) mask[i] = 255 - mask[i];
  } else {
    mask = A3.render(demand, W, H, asc);
    const G = A3.geom(asc);
    C = { cols: Math.ceil(W / G.cw), rows: Math.ceil(H / G.ch), cw: G.cw, ch: G.ch };
    if (phraseOnly || asc.algo === "text") {   // reading order of the phrase letters for the Order driver
      const nc = C.cols * C.rows; order = new Float32Array(nc); for (let k = 0; k < nc; k++) order[k] = k / Math.max(1, nc - 1);
    }
  }
  await yieldFn();

  // ---- colour map
  const needDepth = usesDepth(P);
  const D = needDepth ? Depth.build(src, P).D : null;
  const means = cellMeans(src, phraseOnly ? (() => { const l = new Float32Array(n); for (let i = 0; i < n; i++) l[i] = darkPaper ? demand[i] / 255 : 1 - demand[i] / 255; return l; })() : L, D, W, H, C);
  const seed = (m.seed | 0) + 11;
  const v1 = driverValues(m.driver || "tone", C, means, order, P, seed);
  const mix = clamp((m.mix || 0) / 100, 0, 1);
  const v2 = m.driver2 && m.driver2 !== "none" && mix > 0 ? driverValues(m.driver2, C, means, order, P, seed + 3) : null;
  const nc = C.cols * C.rows, val = new Float32Array(nc), raw = new Float32Array(nc);
  const con = (m.contrast || 0) / 100, steps = Math.max(0, Math.round(m.steps || 0));
  for (let k = 0; k < nc; k++) {
    let t = v2 ? v1[k] * (1 - mix) + v2[k] * mix : v1[k];
    if (con) t = clamp((t - 0.5) * (1 + con * 2) + 0.5, 0, 1);
    if (m.reverse) t = 1 - t;
    raw[k] = t;
    if (steps >= 2) t = Math.min(steps - 1, Math.floor(t * steps)) / (steps - 1);
    val[k] = t;
  }
  const lut = M.gradientLUT(m.stops);
  const photoCol = (m.driver === "photo");
  // Palette (from Dithers "Palette match"): each character takes the gradient stop nearest its photo colour
  const matchCol = (m.driver === "match");
  const pal = matchCol ? (m.stops || []).map((x) => M.hexToRgb(x.c)) : null;
  const cellOf = (x, y) => {
    const cx = Math.floor((x - (C.ox || 0)) / C.cw), cy = Math.floor((y - (C.oy || 0)) / C.ch);
    return cx < 0 || cy < 0 || cx >= C.cols || cy >= C.rows ? -1 : cy * C.cols + cx;
  };
  // brightness fill (poem): letters fade towards the paper with the cell's tone
  const fadeOn = asc.algo === "poem" && P.phrase && P.phrase.fill === "bright";
  const fadeTone = fadeOn ? means.tone : null;
  const sat = (m.boost || 0) / 100;
  const colourAt = (k) => {
    let r, g, b;
    if (photoCol) {
      r = means.rgb[k * 3]; g = means.rgb[k * 3 + 1]; b = means.rgb[k * 3 + 2];
      if (sat) { const l = 0.299 * r + 0.587 * g + 0.114 * b, f = 1 + sat * 1.5; r = clamp(l + (r - l) * f, 0, 255); g = clamp(l + (g - l) * f, 0, 255); b = clamp(l + (b - l) * f, 0, 255); }
    } else if (matchCol && pal.length) {
      const pr = means.rgb[k * 3], pg = means.rgb[k * 3 + 1], pb = means.rgb[k * 3 + 2];
      let best = 0, bd = Infinity;
      pal.forEach((c, j) => { const d = (c[0] - pr) ** 2 + (c[1] - pg) ** 2 + (c[2] - pb) ** 2; if (d < bd) { bd = d; best = j; } });
      [r, g, b] = pal[best];
    } else { const i = Math.round(val[k] * 255) * 3; r = lut[i]; g = lut[i + 1]; b = lut[i + 2]; }
    return [r, g, b];
  };
  const layers = [];
  // paper
  const paper = m.paper || "black";
  if (paper !== "none") {
    const rgba = new Uint8Array(n * 4);
    if (paper === "photo") { const c = src.c || 4; for (let i = 0; i < n; i++) { const j = i * c; rgba[i * 4] = src.data[j]; rgba[i * 4 + 1] = c >= 3 ? src.data[j + 1] : src.data[j]; rgba[i * 4 + 2] = c >= 3 ? src.data[j + 2] : src.data[j]; rgba[i * 4 + 3] = A[i]; } }
    else {
      const pc = paper === "white" ? [255, 255, 255] : paper === "colour" ? M.hexToRgb(m.paperColor || "#000000") : [0, 0, 0];
      for (let i = 0; i < n; i++) { rgba[i * 4] = pc[0]; rgba[i * 4 + 1] = pc[1]; rgba[i * 4 + 2] = pc[2]; rgba[i * 4 + 3] = 255; }
    }
    layers.push({ name: "Paper", rgba, blend: "NORMAL" });
  }
  await yieldFn();
  // glyphs: one layer, or one per colour band when Steps is set (bands stay editable in Photoshop)
  const bandCount = steps >= 2 && !photoCol && !matchCol ? steps : 1;
  // Overlap (from Dithers "Gradient bands"): a cell near a band edge also prints on the neighbouring band,
  // and the bands are set to Lighten so the overlaps blend
  const overlap = bandCount > 1 && !!m.overlap;
  const bufs = [];
  for (let b = 0; b < bandCount; b++) bufs.push(new Uint8Array(n * 4));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!mask[i] || !A[i]) continue;
    const k = cellOf(x, y);
    const kk = k < 0 ? 0 : k;
    const [r, g, b] = colourAt(kk);
    const band = bandCount > 1 ? Math.round(val[kk] * (bandCount - 1)) : 0;
    const al = fadeTone ? clamp(Math.round(255 * Math.min(1, 0.08 + fadeTone[kk] * 1.1)), 0, 255) : 255;
    const put = (bi) => { const o = bufs[bi]; o[i * 4] = r; o[i * 4 + 1] = g; o[i * 4 + 2] = b; o[i * 4 + 3] = al; };
    put(band);
    if (overlap) {
      const f = raw[kk] * bandCount - Math.min(bandCount - 1, Math.floor(raw[kk] * bandCount));   // 0..1 inside the band
      if (f < 0.35 && band > 0) put(band - 1);
      if (f > 0.65 && band < bandCount - 1) put(band + 1);
    }
  }
  // background characters: the empty cells get a faint light glyph, like a terminal page
  const fill = clamp((m.fill || 0) / 100, 0, 1);
  if (fill > 0 && asc.algo !== "poem") {
    const has = new Uint8Array(C.cols * C.rows);
    for (let i = 0; i < n; i++) if (mask[i]) { const k = cellOf(i % W, (i / W) | 0); if (k >= 0) has[k] = 1; }
    const lvl = new Uint8Array(n).fill(Math.round(40 + 60 * fill));
    const bm = A3.render(lvl, W, H, Object.assign({}, asc, { algo: "luma", invert: false, edgeAmt: 0, lum: null }));
    const o = new Uint8Array(n * 4), al = Math.round(255 * (0.18 + 0.4 * fill));
    for (let i = 0; i < n; i++) {
      if (!bm[i] || mask[i] || !A[i]) continue;
      const k = cellOf(i % W, (i / W) | 0); if (k < 0 || has[k]) continue;
      const [r, g, b] = colourAt(k); o[i * 4] = r; o[i * 4 + 1] = g; o[i * 4 + 2] = b; o[i * 4 + 3] = al;
    }
    layers.push({ name: "Background glyphs", rgba: o, blend: "NORMAL" });
  }
  if (bandCount > 1) bufs.forEach((o, b) => { let any = false; for (let i = 3; i < o.length; i += 4) if (o[i]) { any = true; break; } if (any) layers.push({ name: "Glyphs band " + (b + 1), rgba: o, blend: overlap ? "LIGHTEN" : "NORMAL" }); });
  else layers.push({ name: "Glyphs", rgba: bufs[0], blend: "NORMAL" });
  // glow: a soft copy of the glyphs screened on top (phosphor bloom)
  const glow = clamp((m.glow || 0) / 100, 0, 1);
  if (glow > 0) {
    const R = new Float32Array(n), Gc = new Float32Array(n), B = new Float32Array(n);
    for (const o of bufs) for (let i = 0; i < n; i++) { const q = o[i * 4 + 3] / 255; if (q) { R[i] += o[i * 4] * q; Gc[i] += o[i * 4 + 1] * q; B[i] += o[i * 4 + 2] * q; } }
    const rad = Math.max(1, Math.round(C.ch * 0.45));
    for (const F of [R, Gc, B]) M.boxBlur(F, W, H, rad, 3);
    const k = 0.6 + glow * 1.4, o = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { o[i * 4] = clamp(R[i] * k, 0, 255); o[i * 4 + 1] = clamp(Gc[i] * k, 0, 255); o[i * 4 + 2] = clamp(B[i] * k, 0, 255); o[i * 4 + 3] = 255; }
    layers.push({ name: "Glow", rgba: o, blend: "SCREEN", opacity: Math.round(45 + 45 * glow) });
  }
  const notes = [];
  if (needDepth && P.depth && P.depth.source !== "brightness" && !(src.subject || src.depthMap || src.depth)) notes.push("Depth from brightness until a subject or depth layer is read.");
  return { w: W, h: H, layers, notes, grid: { cols: C.cols, rows: C.rows } };
}

function usesDepth(P) { const m = P.map || {}; return m.driver === "depth" || (m.driver2 === "depth" && m.mix > 0); }
const needsDepth = (P) => usesDepth(P) && Depth.wanted(P);
module.exports = { render, needsDepth, composite: M.composite, demoImage: M.demoImage, DRIVERS, PAPERS, ALGOS: A3.ALGOS, GROUPS: A3.GROUPS, FONTS: A3.FONTS, A3, _internal: { phraseLines, phrasePicture, poemRender, driverValues } };
