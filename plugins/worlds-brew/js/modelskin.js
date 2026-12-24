"use strict";
// Pixel Scape: the full surface of an imported .glb / .gltf model. A model can use many materials, each with its own colour,
// normal (relief), roughness, metal, shading and glow pictures. Pixel Scape shows a model through surface layers, so this file
// draws all of them into one square sheet ("atlas") and moves the model's texture coordinates onto it:
//   img   colour (alpha 0 where the model has no picture and its own vertex colours should show)
//   pbr   red + alpha = the relief's lean to the right and up (128 = flat), green = roughness, blue = metal
//   glow  a second, smaller picture for the parts that light up, or null
// A layer with such a picture carries L.nrm = true; a painted layer (paint.js) keeps a height in the same place instead.
const lin2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055), clamp1 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

const ONE = [1, 0, 0, 0, 1, 0];
// what a material asks for. tex(info) -> { img, info, sampler } or null
function read(mat, tex) {
  const x = mat.extensions || {}, sg = x.KHR_materials_pbrSpecularGlossiness, p = mat.pbrMetallicRoughness || {}, plain = !!x.KHR_materials_unlit;
  const m = { col: sg ? sg.diffuseFactor : p.baseColorFactor, rough: sg ? 1 - (sg.glossinessFactor == null ? 1 : sg.glossinessFactor) : p.roughnessFactor, metal: sg ? 0 : p.metallicFactor, alpha: mat.alphaMode || "OPAQUE" };
  m.col = m.col || [1, 1, 1, 1]; if (m.rough == null) m.rough = 1; if (m.metal == null) m.metal = 1; if (plain) { m.rough = 1; m.metal = 0; }
  const base = tex(sg ? sg.diffuseTexture : p.baseColorTexture), all = { base, rm: sg || plain ? null : tex(p.metallicRoughnessTexture), nrm: plain ? null : tex(mat.normalTexture), ao: tex(mat.occlusionTexture), emi: tex(mat.emissiveTexture) };
  if (!sg && !plain && p.metallicRoughnessTexture && !all.rm) { m.rough = 0.8; m.metal = 0; }   // a picture this app can't read: cloth, not chrome
  const first = all.base || all.nrm || all.rm || all.emi; m.set = first ? first.info.texCoord || 0 : 0;   // one set of texture coordinates per material: pictures on another set are left out
  m.maps = {}; for (const k in all) if (all[k] && (all[k].info.texCoord || 0) === m.set) m.maps[k] = all[k];
  m.nk = mat.normalTexture && mat.normalTexture.scale != null ? mat.normalTexture.scale : 1; m.ak = mat.occlusionTexture && mat.occlusionTexture.strength != null ? mat.occlusionTexture.strength : 1;
  const es = x.KHR_materials_emissive_strength; m.emi = mat.emissiveFactor || [0, 0, 0]; m.ek = es && es.emissiveStrength != null ? es.emissiveStrength : 1; if (!Math.max(...m.emi)) delete m.maps.emi;
  // KHR_texture_transform: one that all pictures share goes into the coordinates (m.A), different ones stay with their picture (map.A)
  const L = Object.values(m.maps); L.forEach((q) => { q.A = matrix(q.info); }); if (L.length && L.every((q) => q.A.join() === L[0].A.join())) { if (L[0].A.join() !== ONE.join()) m.A = L[0].A; L.forEach((q) => { q.A = ONE; }); } else if (L.length) m.own = true;
  return m;
}
// true when the model needs a sheet: one plain colour picture is shown directly, as before
function wanted(mats) {
  const L = [...mats.values()]; if (!L.some((m) => Object.keys(m.maps).length)) return false;
  const pics = new Set(L.map((m) => (m.maps.base ? m.maps.base.img : null)));
  return pics.size > 1 || L.some((m) => m.maps.nrm || m.maps.rm || m.maps.emi || m.maps.ao || Math.min(m.col[0], m.col[1], m.col[2]) < 0.999);
}
// as [a, b, c, d, e, f]: u = a u + b v + c, v = d u + e v + f
function matrix(info) { const t = info.extensions && info.extensions.KHR_texture_transform; if (!t) return [1, 0, 0, 0, 1, 0]; const [ox, oy] = t.offset || [0, 0], [sx, sy] = t.scale || [1, 1], c = Math.cos(t.rotation || 0), s = Math.sin(t.rotation || 0); return [c * sx, s * sy, ox, -s * sx, c * sy, oy]; }
function half(p) { const w = Math.max(1, p.w >> 1), h = Math.max(1, p.h >> 1), d = new Uint8Array(w * h * 4), s = p.d; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (Math.min(p.h - 1, y * 2) * p.w + Math.min(p.w - 1, x * 2)) * 4, b = p.w > 1 ? 4 : 0, c = p.h > 1 ? p.w * 4 : 0, q = (y * w + x) * 4; for (let k = 0; k < 4; k++) d[q + k] = (s[a + k] + s[a + b + k] + s[a + c + k] + s[a + b + c + k] + 2) >> 2; } return { w, h, d }; }
const WRAP = { 33071: (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i), 33648: (i, n) => { const m = ((i % (2 * n)) + 2 * n) % (2 * n); return m < n ? m : 2 * n - 1 - m; } }, REPEAT = (i, n) => ((i % n) + n) % n;
// draw one picture over a rectangle of the sheet: put(sheet dot, r, g, b, a) with 0..255
function draw(map, R, N, put) {
  const A = map.A, du = (R.u1 - R.u0) / R.w, dv = (R.v1 - R.v0) / R.h, img = map.img; let P = { w: img.w, h: img.h, d: img.rgba || img.d };
  const step = () => Math.max(Math.hypot(A[0] * du * P.w, A[3] * du * P.h), Math.hypot(A[1] * dv * P.w, A[4] * dv * P.h)); while (step() > 1.9 && P.w * P.h > 1) P = half(P);   // shrink first, so fine detail doesn't turn to noise
  const { w, h, d } = P, s = map.sampler || {}, ws = WRAP[s.wrapS] || REPEAT, wt = WRAP[s.wrapT] || REPEAT;
  const x0 = Math.max(0, R.x - R.pad), x1 = Math.min(N, R.x + R.w + R.pad), y0 = Math.max(0, R.y - R.pad), y1 = Math.min(N, R.y + R.h + R.pad);
  for (let y = y0; y < y1; y++) { const v = R.v0 + (y - R.y + 0.5) * dv;
    for (let x = x0; x < x1; x++) { const u = R.u0 + (x - R.x + 0.5) * du, X = (A[0] * u + A[1] * v + A[2]) * w - 0.5, Y = (A[3] * u + A[4] * v + A[5]) * h - 0.5, i = Math.floor(X + 1e-3), j = Math.floor(Y + 1e-3), fx = X - i, fy = Y - j;
      const xa = ws(i, w), ya = wt(j, h), a = (ya * w + xa) * 4, q = y * N + x;
      if (fx < 2e-3 && fy < 2e-3) { put(q, d[a], d[a + 1], d[a + 2], d[a + 3]); continue; }
      const xb = ws(i + 1, w), yb = wt(j + 1, h), b = (ya * w + xb) * 4, c = (yb * w + xa) * 4, e = (yb * w + xb) * 4, k0 = (1 - fx) * (1 - fy), k1 = fx * (1 - fy), k2 = (1 - fx) * fy, k3 = fx * fy;
      put(q, d[a] * k0 + d[b] * k1 + d[c] * k2 + d[e] * k3, d[a + 1] * k0 + d[b + 1] * k1 + d[c + 1] * k2 + d[e + 1] * k3, d[a + 2] * k0 + d[b + 2] * k1 + d[c + 2] * k2 + d[e + 2] * k3, d[a + 3] * k0 + d[b + 3] * k1 + d[c + 3] * k2 + d[e + 3] * k3); } }
}
// shelves of rectangles, tallest first; false when they don't fit
function pack(L, N, k, pad) {
  let x = 0, y = 0, row = 0;
  for (const R of L) { R.w = Math.max(4, Math.min(N - 2 * pad, Math.round(R.W * k))); R.h = Math.max(4, Math.min(N - 2 * pad, Math.round(R.H * k))); if (x + R.w + 2 * pad > N) { x = 0; y += row; row = 0; } if (y + R.h + 2 * pad > N) return false; R.x = x + pad; R.y = y + pad; R.pad = pad; x += R.w + 2 * pad; row = Math.max(row, R.h + 2 * pad); }
  return true;
}
/* parts: [{ mat (index or null), uv (raw coordinates of the material's set, or null), ind, vc (has vertex colours) }] in triangle order
   mats: Map(index -> read()). max: the largest sheet. Returns { uv, img, pbr, glow, glowK, size, materials, shrunk } or null */
function build(parts, mats, max) {
  if (!wanted(mats)) return null; max = max || 4096;
  const total = parts.reduce((n, p) => n + p.ind.length, 0), UV = new Float64Array(total * 2), rects = new Map(); let at = 0;
  for (const p of parts) {
    p.at = at; const m = mats.get(p.mat), any = Object.values(m.maps)[0], s = (any && any.sampler) || {}; let R = rects.get(p.mat); if (!R) rects.set(p.mat, (R = { m, u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, vc: false })); if (p.vc) R.vc = true;
    if (p.uv && any) { for (let i = 0; i < p.ind.length; i++) { const u = p.uv[p.ind[i] * 2], v = p.uv[p.ind[i] * 2 + 1], A = m.A; UV[(at + i) * 2] = A ? A[0] * u + A[1] * v + A[2] : u; UV[(at + i) * 2 + 1] = A ? A[3] * u + A[4] * v + A[5] : v; }
      // pictures that repeat: bring every triangle back to the first copy, so the sheet doesn't have to hold them all
      for (const [k, wrap] of [[0, s.wrapS], [1, s.wrapT]]) { if (wrap === 33071) continue; const per = wrap === 33648 ? 2 : 1; let lo = Infinity, hi = -Infinity; for (let i = at; i < at + p.ind.length; i++) { const q = UV[i * 2 + k]; if (q < lo) lo = q; if (q > hi) hi = q; }
        if (m.own) continue; if (lo > -0.002 && hi < 1.002) continue;
        for (let t = at; t + 2 < at + p.ind.length; t += 3) { const f = Math.floor((Math.min(UV[t * 2 + k], UV[t * 2 + 2 + k], UV[t * 2 + 4 + k]) + 1e-4) / per) * per; if (f) for (let j = 0; j < 3; j++) UV[(t + j) * 2 + k] -= f; } } }
    for (let i = at; i < at + p.ind.length; i++) { const u = UV[i * 2], v = UV[i * 2 + 1]; if (!isFinite(u) || !isFinite(v)) { UV[i * 2] = UV[i * 2 + 1] = 0; continue; } if (u < R.u0) R.u0 = u; if (u > R.u1) R.u1 = u; if (v < R.v0) R.v0 = v; if (v > R.v1) R.v1 = v; }
    at += p.ind.length;
  }
  const L = [...rects.values()];
  for (const R of L) { const M = Object.values(R.m.maps);
    if (R.u0 > -0.002 && R.u1 < 1.002 && R.u1 - R.u0 > 0.5) { R.u0 = 0; R.u1 = 1; } if (R.v0 > -0.002 && R.v1 < 1.002 && R.v1 - R.v0 > 0.5) { R.v0 = 0; R.v1 = 1; }   // the usual case: the whole picture, dot for dot
    if (!(R.u1 - R.u0 > 1e-5)) { R.u0 -= 1e-3; R.u1 = R.u0 + 2e-3; } if (!(R.v1 - R.v0 > 1e-5)) { R.v0 -= 1e-3; R.v1 = R.v0 + 2e-3; }
    R.W = 8; R.H = 8; for (const q of M) { const A = q.A; R.W = Math.max(R.W, Math.min(2 * max, (R.u1 - R.u0) * Math.hypot(A[0] * q.img.w, A[3] * q.img.h))); R.H = Math.max(R.H, Math.min(2 * max, (R.v1 - R.v0) * Math.hypot(A[1] * q.img.w, A[4] * q.img.h))); } }
  let N = 64, k = 1; const whole = L.length === 1 && L[0].u0 === 0 && L[0].u1 === 1 && L[0].v0 === 0 && L[0].v1 === 1;
  if (whole) { const R = L[0]; while (N < Math.min(max, Math.max(R.W, R.H)) - 0.5) N *= 2; Object.assign(R, { x: 0, y: 0, w: N, h: N, pad: 0 }); k = Math.min(1, N / Math.max(R.W, R.H)); }
  else { L.sort((a, b) => b.H - a.H); for (;; N *= 2) { if (pack(L, N, 1, 8)) break; if (N >= max) { while (!pack(L, N, k, 8)) k *= 0.96; break; } } }
  const img = new Uint8Array(N * N * 4), pbr = new Uint8Array(N * N * 4), byte = (v) => (v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0); for (let i = 0; i < pbr.length; i += 4) { pbr[i] = pbr[i + 3] = 128; pbr[i + 1] = 235; }
  const lit = L.some((R) => Math.max(...R.m.emi) > 0.002), G = lit ? new Uint8Array(N * N * 4) : null; let ek = 0;
  for (const R of L) {
    const m = R.m, M = m.maps, f = m.col.slice(0, 3).map((c) => clamp1(lin2s(c))), over = m.alpha === "OPAQUE" ? 0 : 1;
    const fill = (fn) => { for (let y = Math.max(0, R.y - R.pad); y < Math.min(N, R.y + R.h + R.pad); y++) for (let x = Math.max(0, R.x - R.pad); x < Math.min(N, R.x + R.w + R.pad); x++) fn((y * N + x) * 4); };
    if (M.base) draw(M.base, R, N, (q, r, g, b, a) => { q *= 4; img[q] = byte(r * f[0]); img[q + 1] = byte(g * f[1]); img[q + 2] = byte(b * f[2]); img[q + 3] = over ? byte(a) : 255; });
    else fill((q) => { img[q] = byte(f[0] * 255); img[q + 1] = byte(f[1] * 255); img[q + 2] = byte(f[2] * 255); img[q + 3] = R.vc ? 0 : 255; });
    if (M.ao) draw(M.ao, R, N, (q, r) => { q *= 4; const s = 1 - (1 - r / 255) * clamp1(m.ak) * 0.6; for (let j = 0; j < 3; j++) img[q + j] = byte(img[q + j] * s); });   // it only belongs in the soft light: 60 % of it in the colour comes close
    if (M.rm) draw(M.rm, R, N, (q, r, g, b) => { q *= 4; pbr[q + 1] = byte(g * m.rough); pbr[q + 2] = byte(b * m.metal); }); else fill((q) => { pbr[q + 1] = byte(m.rough * 255); pbr[q + 2] = byte(m.metal * 255); });
    if (M.nrm) { const A = M.nrm.A, l = Math.hypot(A[0], A[3]) || 1, c = A[0] / l, s = A[3] / l;   // a turned picture: turn its lean back
      draw(M.nrm, R, N, (q, r, g, b) => { q *= 4; let x = (r / 127.5 - 1) * m.nk, y = (g / 127.5 - 1) * m.nk; const z = Math.max(0.02, b / 127.5 - 1), h = Math.hypot(x, y, z); x /= h; y /= h; pbr[q] = 128 + Math.round((c * x - s * y) * 127); pbr[q + 3] = 128 + Math.round((s * x + c * y) * 127); }); }
    if (Math.max(...m.emi) > 0.002) { const e = m.emi.map((c) => clamp1(lin2s(c))); ek = Math.max(ek, m.ek); if (M.emi) draw(M.emi, R, N, (q, r, g, b) => { q *= 4; G[q] = byte(r * e[0]); G[q + 1] = byte(g * e[1]); G[q + 2] = byte(b * e[2]); }); else fill((q) => { for (let j = 0; j < 3; j++) G[q + j] = byte(e[j] * 255); }); }
  }
  let glow = null; if (G) { let top = 0; for (let i = 0; i < G.length; i += 4) { const v = Math.max(G[i], G[i + 1], G[i + 2]); if (v > top) top = v; G[i + 3] = 255; } if (top > 8) glow = N > 512 ? half({ w: N, h: N, d: G }) : { w: N, h: N, d: G }; }
  const uv = new Float32Array(total * 2);
  for (const p of parts) { const R = rects.get(p.mat), a = R.w / (R.u1 - R.u0) / N, b = R.h / (R.v1 - R.v0) / N; for (let i = p.at; i < p.at + p.ind.length; i++) { uv[i * 2] = R.x / N + (UV[i * 2] - R.u0) * a; uv[i * 2 + 1] = 1 - (R.y / N + (UV[i * 2 + 1] - R.v0) * b); } }
  const has = (k) => L.some((R) => R.m.maps[k]);
  return { uv, img: { w: N, h: N, d: img }, pbr: { w: N, h: N, d: pbr }, glow, glowK: Math.min(5, ek / 1.4), size: N, materials: L.length, shrunk: k < 0.99 ? k : 1, relief: has("nrm"), shine: has("rm") };
}
module.exports = { read, wanted, build };
