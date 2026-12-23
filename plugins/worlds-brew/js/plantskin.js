"use strict";
// Pixel Scape plant skins: the leaf and the bark of every kind of plant, drawn from formulas, as one picture and its relief.
// skin(kind) -> { w, h, rgba, normal }     rows run from the bottom up. rgba multiplies the plant's own colours (WHITE = unchanged),
//   its alpha cuts the leaf out of the two folded triangles it is grown from
//   left part   LEAF:  x across the leaf (both sides reach the corners of its triangles), y from the stalk to the tip
//   thin strip  PLAIN: unchanged colour, no relief (stalks, hearts of flowers)
//   right half  BARK:  x once around the stem, y along it. Repeats both ways. For grasses: the blade, x across, y along
// plants.js gives every triangle corner two bytes into this picture (mesh.pu).
const W = 1024, H = 512, WHITE = 0.84, FOLD = 0.42;   // FOLD: how far along a leaf it is widest (see Grow.leaf)
const LEAF = [0, 448], PLAIN = [448, 512], BARK = [512, 1024];
const ROUND = [128 / 255 * W, 254 / 255 * W];   // where the bark closes on itself: whole bytes, so no seam shows
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), fr = (v) => v - Math.floor(v), step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;
function hash(x, y, s) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const mod = (a, n) => ((a % n) + n) % n;
// smooth noise that repeats every nx, ny squares
function noise(x, y, nx, ny, s) { const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), q = (i, j) => hash(mod(X + i, nx), mod(Y + j, ny), s); return (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v; }
function fbm(u, v, nx, ny, s, oct) { let t = 0, a = 0.5, k = 0; for (let i = 0; i < oct; i++) { t += a * noise(u * nx, v * ny, nx, ny, s + i); k += a; a /= 2; nx *= 2; ny *= 2; } return t / k; }
// cracked plates: distance to the nearest border between cells, and the cell's own number
function plates(u, v, nx, ny, s) { const x = u * nx, y = v * ny, X = Math.floor(x), Y = Math.floor(y); let a = 9, b = 9, id = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const cx = mod(X + i, nx), cy = mod(Y + j, ny), d = Math.hypot(X + i + 0.15 + hash(cx, cy, s) * 0.7 - x, Y + j + 0.15 + hash(cx, cy, s + 1) * 0.7 - y); if (d < a) { b = a; a = d; id = hash(cx, cy, s + 2); } else if (d < b) b = d; } return [b - a, id]; }

/* ---------- leaves: edge(v) = half width as part of the room its triangles give ---------- */
const room = (v) => (v < FOLD ? v / FOLD : (1 - v) / (1 - FOLD));
const oval = (v, full) => Math.min(room(v) * 0.985, full * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.47) / 0.5, 2))));
const LEAVES = {
  Oak: { edge: (v) => oval(v, 0.78) * (0.6 + 0.4 * Math.pow(Math.abs(Math.cos((v - 0.04) * Math.PI * 5.4)), 0.55)), veins: 5.4, slant: 0.2 },
  Birch: { edge: (v) => oval(v, 0.64) * (0.9 + 0.1 * fr(v * 17)), veins: 8, slant: 0.24 },
  Bush: { edge: (v) => oval(v, 0.6), veins: 6, slant: 0.2 },
  Fern: { edge: (v) => room(v) * (0.55 + 0.43 * Math.pow(Math.abs(Math.sin(v * Math.PI * 9)), 0.5)), veins: 9, slant: 0.1 },
  Palm: { edge: (v) => room(v) * 0.985, veins: 0, slant: 0 },
  Petal: { edge: (v) => oval(v, 0.82), veins: 0, slant: 0 },
  Pine: { needles: 30 }
};
// one point of a leaf: [height, colour, alpha]
function leafAt(L, x, v, u) {
  const ax = Math.abs(x), wide = 0.985 * room(v), speck = fbm(u, v, 24, 24, 5, 3) - 0.5;
  if (L.needles) {   // a twig with needles pointing forwards on both sides
    const e = x > 0 ? 1 : 2, lean = 0.62, s = (v - ax * lean) * L.needles + (x > 0 ? 0.5 : 0) + (noise(ax * 5, v * 9 + e * 20, 64, 64, 8) - 0.5) * 0.9, i = Math.floor(s), h1 = hash(i, e, 3), len = wide * (0.55 + 0.45 * h1), k = ax / Math.max(len, 0.01);
    const q = Math.abs(fr(s) - 0.35 - 0.3 * hash(i, e, 5)), stem = (1 - step(0.018, 0.04, ax)) * (1 - step(0.9, 0.98, v)), on = v > ax * lean && k < 1, far = on ? q / (1 - k * k * 0.7) : 1, n = 1 - step(0.1, 0.3, far);
    const thick = on ? 0.12 * (1 - step(0.4, 0.46, far)) : 0;   // a faint rim, far below the usual cut: Cinema cuts there (cinema.js), as it traces hair-thin needles that a graphics card fattens in the distance
    return [Math.max(n * 0.7, stem), stem > 0.5 ? 0.55 : WHITE * (0.78 + 0.3 * h1 + 0.12 * k) * (0.75 + 0.25 * n) + speck * 0.08, clamp(Math.max(n * 1.4, stem, thick), 0, 1)];
  }
  const e = L.edge(v), rib = 1 - step(0.006 + 0.016 * (1 - v), 0.028 + 0.022 * (1 - v), ax), stalk = v < 0.09 && ax < 0.03 ? 1 : 0, k = ax / Math.max(e, 0.01); let vein = 0, puff = 0;
  if (L.veins) { const s = fr((v - ax * L.slant * 1.6) * L.veins); vein = (1 - step(0.03, 0.1, Math.min(s, 1 - s))) * step(1.05, 0.7, k); puff = Math.sin(s * Math.PI); } else { const s = fr(x * 7); vein = (1 - step(0.05, 0.2, Math.min(s, 1 - s))) * 0.4; puff = Math.sin(s * Math.PI) * 0.4; }
  const a = clamp((e - ax) * 40 + 0.5, 0, 1); return [0.35 + puff * 0.22 - vein * 0.18 - rib * 0.3 - k * k * 0.12 + speck * 0.12, WHITE * (1 + speck * 0.22 + vein * 0.1 + rib * 0.17 - step(0.8, 1, k) * 0.14), Math.max(a, stalk)];
}

/* ---------- bark: [height, r, g, b] ---------- */
const grey = (h, c) => [h, c, c, c];
const BARKS = {
  Oak(u, v) {   // long ridges that split and join, with deep furrows between and small cracks across
    const w = (fbm(u, v, 7, 4, 11, 4) - 0.5) * 0.17, lift = noise(u * 8, 0.5, 8, 1, 17) * 0.9, [d, id] = plates(u + w, v + w * 0.6 + lift, 11, 3, 12), f = fbm(u, v, 48, 20, 14, 4), wear = fbm(u, v, 20, 9, 15, 3), ridge = step(0.03, 0.3 + 0.35 * wear, d), crack = step(0.0, 0.1, Math.abs(fbm(u + w, v, 9, 26, 16, 2) - 0.5));
    const h = ridge * (0.62 + 0.2 * id) * (0.82 + 0.18 * crack) + f * 0.3, c = WHITE * (0.34 + 0.5 * ridge * (0.85 + 0.15 * crack) + (f - 0.5) * 0.6 + 0.16 * id * ridge); return [h, c * 1.02, c, c * 0.96]; },
  Pine(u, v) {   // tall flaky plates, each made of thin layers, red-brown on top
    const w = (fbm(u, v, 8, 5, 21, 4) - 0.5) * 0.2, lift = noise(u * 6, 0.5, 6, 1, 27) * 0.7, [d, id] = plates(u + w, v + w + lift, 7, 3, 22), f = fbm(u, v, 26, 34, 24, 4), wear = fbm(u, v, 14, 8, 25, 3), p = step(0.02, 0.16 + 0.42 * wear, d), lay = Math.floor((fbm(u + w, v, 10, 7, 26, 3) + id * 0.3) * 7) / 7, top = p * (0.45 + 0.6 * lay);
    const c = WHITE * (0.32 + 0.62 * top + (f - 0.5) * 0.5), red = 0.16 * top; return [top * 0.9 + f * 0.22, c * (1.02 + red), c, c * (0.96 - red)]; },
  Birch(u, v) {   // white paper bark: short dark lines across, a few black scars, thin curls
    let dark = 0; for (let k = 0; k < 3; k++) { const nx = [6, 9, 4][k], ny = [26, 41, 7][k], x = u * nx + hash(0, Math.floor(v * ny), 31 + k) * nx, i = mod(Math.floor(x), nx), j = Math.floor(v * ny), has = hash(i, j, 34 + k) < [0.3, 0.22, 0.13][k], cx = fr(x) - 0.5, cy = fr(v * ny) - 0.5, len = 0.2 + 0.25 * hash(i, j, 38 + k); if (has) dark = Math.max(dark, k < 2 ? step(1, 0.6, Math.hypot(cx / len, cy / 0.26)) * 0.75 : step(1.05, 0.75, Math.abs(cx) / 0.44 + Math.abs(cy) / 0.42 + (fbm(u, v, 30, 30, 41, 2) - 0.5) * 0.7)); }
    const f = fbm(u, v, 5, 24, 42, 4), c = WHITE * (0.94 + (f - 0.5) * 0.3) * (1 - dark * 0.84); return [0.6 + (f - 0.5) * 0.5 - dark * 0.35, c, c * (0.985 - dark * 0.04), c * (0.96 - dark * 0.08)];
  },
  Palm(u, v) { const w = (fbm(u, v, 6, 2, 51, 3) - 0.5) * 0.16, r = fr(v + w), ring = step(0, 0.1, r) * step(1.0, 0.86, r), f = fbm(u, v, 60, 5, 52, 3); return grey(ring * (0.5 + 0.35 * (1 - r)) + f * 0.3, WHITE * (0.5 + 0.42 * ring + (f - 0.5) * 0.5)); },
  Bush(u, v) { const f = fbm(u, v, 26, 6, 61, 4), g = fbm(u, v, 60, 40, 62, 2), s = 1 - step(0.02, 0.07, Math.abs(fbm(u, v, 12, 3, 63, 3) - 0.5)); return grey(f * 0.8 - s * 0.35 + g * 0.2 + 0.2, WHITE * (0.88 + (f - 0.5) * 0.8 + (g - 0.5) * 0.35 - s * 0.3)); },
  // a blade of grass or a reed: fine ribs along it and a fold down the middle
  Blade(u, v) { const x = Math.abs(u - 0.5) * 2, s = fr(u * 9), rib = Math.sin(s * Math.PI), f = fbm(u, v, 30, 6, 71, 3); return grey(0.4 + rib * 0.2 + x * 0.35, WHITE * (0.9 + rib * 0.12 + (f - 0.5) * 0.25 + (1 - step(0.02, 0.12, x)) * 0.12)); }
};
const PARTS = { Grass: ["Petal", "Blade"], Meadow: ["Petal", "Blade"], Reeds: ["Petal", "Blade"], Fern: ["Fern", "Bush"], Bush: ["Bush", "Bush"], Oak: ["Oak", "Oak"], Birch: ["Birch", "Birch"], Pine: ["Pine", "Pine"], Palm: ["Palm", "Palm"] };
const DEEP = { Oak: 7, Pine: 7, Birch: 2, Palm: 4, Bush: 3, Blade: 2 };   // how strong the relief is

const made = new Map();
function skin(kind) {
  if (!PARTS[kind]) return null; const [ln, bn] = PARTS[kind], key = ln + bn; if (made.has(key)) return made.get(key);
  const L = LEAVES[ln], B = BARKS[bn], n = W * H, rgba = new Uint8Array(n * 4), normal = new Uint8Array(n * 4), hgt = new Float32Array(n), byte = (v) => clamp(Math.round(v * 255), 0, 255), lw = LEAF[1] - LEAF[0];
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, q = i * 4; let c;
      if (x < LEAF[1]) { const u = (x + 0.5) / lw, p = leafAt(L, u * 2 - 1, v, u); hgt[i] = p[0]; rgba[q] = rgba[q + 1] = rgba[q + 2] = byte(p[1]); rgba[q + 3] = byte(p[2]); continue; }
      if (x < PLAIN[1]) { hgt[i] = 0.5; c = [0, WHITE, WHITE, WHITE]; } else { c = B(fr((x + 0.5 - ROUND[0]) / (ROUND[1] - ROUND[0])), v); hgt[i] = c[0]; }
      rgba[q] = byte(c[1]); rgba[q + 1] = byte(c[2]); rgba[q + 2] = byte(c[3]); rgba[q + 3] = 255;
    }
  }
  // relief: slopes of the height. The bark goes round, everything else stops at its edge
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, q = i * 4, leaf = x < LEAF[1], bark = x >= BARK[0], up = mod(y + 1, H), dn = mod(y - 1, H), l = Math.max(bark ? BARK[0] : leaf ? 0 : PLAIN[0], x - 1), r = Math.min(bark ? W - 1 : leaf ? LEAF[1] - 1 : PLAIN[1] - 1, x + 1), k = bark ? DEEP[bn] : leaf ? 5 : 0;
    const a = (hgt[y * W + l] - hgt[y * W + r]) * k, b = (hgt[dn * W + x] - hgt[up * W + x]) * k, m = 1 / Math.hypot(a, b, 1); normal[q] = byte(a * m * 0.5 + 0.5); normal[q + 1] = byte(b * m * 0.5 + 0.5); normal[q + 2] = byte(m * 0.5 + 0.5); normal[q + 3] = 255;
  }
  const out = { w: W, h: H, rgba, normal }; made.set(key, out); return out;
}
// where a point of a part lies in the picture, as a byte. A little inside the edge, so neighbours never show
const across = (part, u) => (part === "bark" ? Math.round(128 + clamp(u, 0, 1) * 126) : Math.round((part === "plain" ? (PLAIN[0] + PLAIN[1]) / 2 : 1 + clamp(u, 0, 1) * (LEAF[1] - 2)) / W * 255));
module.exports = { W, H, WHITE, FOLD, LEAF, PLAIN, BARK, KINDS: Object.keys(PARTS), skin, across };
