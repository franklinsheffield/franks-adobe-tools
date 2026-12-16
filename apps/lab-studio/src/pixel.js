"use strict";
// Pixel Lab (PX-12): photos, artwork and 3D renders -> clean pixel art with real game palettes.
// Pure JS, no DOM (so it can become a Photoshop plugin later). Images are { w, h, c: 4, data: RGBA bytes }.
//   pixelate(src, P) -> { w, h, data (RGBA), palette: [[r,g,b]], index: Int16Array (-1 = transparent) }
//  1. downscale to P.width (Average, Dominant colour or Nearest)   2. prepare (brightness, contrast, saturation,
//  background removal, hard alpha)   3. palette (built-in, auto k-means, or loaded file) matched in OKLab
//  4. dither (ordered or error diffusion)   5. clean up (orphans, pixel-perfect corners, outline)

// ---------- colour ----------
const LIN = new Float64Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
function lin(v) { return v <= 0 ? 0 : v >= 255 ? 1 : LIN[Math.round(v)]; }
function toSrgb(l) { l = Math.max(0, Math.min(1, l)); return clamp8(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)); }
// OKLab (Björn Ottosson): perceptual space, so "nearest colour" matches what the eye sees
function oklab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function fromOklab(L, a, b) {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
  return [toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)];
}
function hex(h) { const n = parseInt(String(h).replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function toHex(c) { return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase(); }

// ---------- palettes ----------
// Hardware palettes are the colour lists of the real machines (common emulator values). Community palettes are credited.
const P_ = (id, name, group, colors, credit) => ({ id, name, group, colors: colors.split(/\s+/).filter(Boolean).map((c) => "#" + c.toUpperCase()), credit });
const NES = ("7C7C7C 0000FC 0000BC 4428BC 940084 A80020 A81000 881400 503000 007800 006800 005800 004058 000000 " +
  "BCBCBC 0078F8 0058F8 6844FC D800CC E40058 F83800 E45C10 AC7C00 00B800 00A800 00A844 008888 " +
  "F8F8F8 3CBCFC 6888FC 9878F8 F878F8 F85898 F87858 FCA044 F8B800 B8F818 58D854 58F898 00E8D8 787878 " +
  "FCFCFC A4E4FC B8B8F8 D8B8F8 F8B8F8 F8A4C0 F0D0B0 FCE0A8 F8D878 D8F878 B8F8B8 B8F8D8 00FCFC F8D8F8");
const PALETTES = [
  P_("gb", "Game Boy (DMG green)", "Hardware", "0F380F 306230 8BAC0F 9BBC0F"),
  P_("gbp", "Game Boy Pocket grey", "Hardware", "1F1F1F 4D533C 8B956D C4CFA1"),
  P_("pico8", "PICO-8", "Hardware", "000000 1D2B53 7E2553 008751 AB5236 5F574F C2C3C7 FFF1E8 FF004D FFA300 FFEC27 00E436 29ADFF 83769C FF77A8 FFCCAA"),
  P_("nes", "NES", "Hardware", NES),
  P_("c64", "Commodore 64", "Hardware", "000000 FFFFFF 68372B 70A4B2 6F3D86 588D43 352879 B8C76F 6F4F25 433900 9A6759 444444 6C6C6C 9AD284 6C5EB5 959595"),
  P_("zx", "ZX Spectrum", "Hardware", "000000 0000D7 D70000 D700D7 00D700 00D7D7 D7D700 D7D7D7 0000FF FF0000 FF00FF 00FF00 00FFFF FFFF00 FFFFFF"),
  P_("cga1", "CGA cyan / magenta", "Hardware", "000000 55FFFF FF55FF FFFFFF"),
  P_("cga0", "CGA green / red / yellow", "Hardware", "000000 55FF55 FF5555 FFFF55"),
  P_("cga16", "CGA 16 colours", "Hardware", "000000 0000AA 00AA00 00AAAA AA0000 AA00AA AA5500 AAAAAA 555555 5555FF 55FF55 55FFFF FF5555 FF55FF FFFF55 FFFFFF"),
  P_("msx", "MSX", "Hardware", "000000 3EB849 74D07D 5955E0 8076F1 B95E51 65DBEF DB6559 FF897D CCC35E DED087 3AA241 B766B5 CCCCCC FFFFFF"),
  P_("bw", "1-bit black and white", "Hardware", "000000 FFFFFF"),
  P_("paper", "1-bit ink on paper", "Hardware", "1B1A22 EDE6D6"),
  P_("sweetie16", "Sweetie 16", "Community", "1A1C2C 5D275D B13E53 EF7D57 FFCD75 A7F070 38B764 257179 29366F 3B5DC9 41A6F6 73EFF7 F4F4F4 94B0C2 566C86 333C57", "GrafxKid"),
  P_("endesga32", "Endesga 32", "Community", "BE4A2F D77643 EAD4AA E4A672 B86F50 733E39 3E2731 A22633 E43B44 F77622 FEAE34 FEE761 63C74D 3E8948 265C42 193C3E 124E89 0099DB 2CE8F5 FFFFFF C0CBDC 8B9BB4 5A6988 3A4466 262B44 181425 FF0044 68386C B55088 F6757A E8B796 C28569", "Endesga")
];
function palette(id) { return PALETTES.find((p) => p.id === id); }

// palette files: GIMP .gpl, JASC .pal, .hex (one RRGGBB per line, Lospec) or any text with #RRGGBB
function parsePalette(text) {
  const s = String(text).replace(/\r/g, ""), out = [];
  if (/^GIMP Palette/.test(s)) {
    for (const line of s.split("\n").slice(1)) { const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)/); if (m) out.push(toHex([+m[1], +m[2], +m[3]])); }
  } else if (/^JASC-PAL/.test(s)) {
    for (const line of s.split("\n").slice(3)) { const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/); if (m) out.push(toHex([+m[1], +m[2], +m[3]])); }
  } else {
    for (const m of s.matchAll(/(?:^|[^0-9a-f])#?([0-9a-f]{6})(?![0-9a-f])/gim)) out.push("#" + m[1].toUpperCase());
  }
  return Array.from(new Set(out)).slice(0, 256);
}
// palette from a PNG strip or image: every distinct opaque colour (max 256)
function paletteFromImage(img) {
  const set = new Set();
  for (let i = 0; i < img.w * img.h && set.size <= 256; i++) if (img.data[i * 4 + 3] > 127) set.add(toHex([img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]]));
  return Array.from(set).slice(0, 256);
}
function paletteFile(colors, fmt, name) {
  const cs = colors.map((c) => (typeof c === "string" ? hex(c) : c));
  if (fmt === "gpl") return "GIMP Palette\nName: " + (name || "Pixel Lab") + "\nColumns: 8\n#\n" + cs.map((c) => c.map((v) => String(v).padStart(3)).join(" ") + "\t" + toHex(c)).join("\n") + "\n";
  if (fmt === "pal") return "JASC-PAL\n0100\n" + cs.length + "\n" + cs.map((c) => c.join(" ")).join("\n") + "\n";
  return cs.map((c) => toHex(c).slice(1)).join("\n") + "\n";   // .hex
}
// swatch strip: one pixel per colour, upscaled by k (8 per row)
function swatch(colors, k) {
  const cs = colors.map((c) => (typeof c === "string" ? hex(c) : c)), cols = Math.min(8, cs.length), rows = Math.ceil(cs.length / cols);
  const img = { w: cols, h: rows, c: 4, data: new Uint8Array(cols * rows * 4) };
  cs.forEach((c, i) => img.data.set([c[0], c[1], c[2], 255], i * 4));
  return upscale(img, k || 16);
}

// ---------- k-means palette in OKLab (deterministic) ----------
function autoPalette(img, n) {
  const pts = [], step = Math.max(1, Math.floor(img.w * img.h / 24000));
  for (let i = 0; i < img.w * img.h; i += step) if (img.data[i * 4 + 3] > 127) pts.push(oklab(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]));
  if (!pts.length) return [[0, 0, 0]];
  n = Math.max(1, Math.min(n, pts.length));
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const cent = [pts[Math.floor(rnd() * pts.length)].slice()], best = new Float64Array(pts.length).fill(Infinity);
  while (cent.length < n) {   // k-means++ seeding
    let sum = 0; const c = cent[cent.length - 1];
    for (let i = 0; i < pts.length; i++) { const d = d2(pts[i], c); if (d < best[i]) best[i] = d; sum += best[i]; }
    if (sum <= 0) break;
    let r = rnd() * sum, k = 0; while (k < pts.length - 1 && (r -= best[k]) > 0) k++;
    cent.push(pts[k].slice());
  }
  const lab = new Int32Array(pts.length);
  for (let it = 0; it < 14; it++) {
    const acc = cent.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < pts.length; i++) {
      let bi = 0, bd = Infinity; for (let k = 0; k < cent.length; k++) { const d = d2(pts[i], cent[k]); if (d < bd) { bd = d; bi = k; } }
      lab[i] = bi; const a = acc[bi]; a[0] += pts[i][0]; a[1] += pts[i][1]; a[2] += pts[i][2]; a[3]++;
    }
    acc.forEach((a, k) => { if (a[3]) cent[k] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]; });
  }
  const out = []; const seen = new Set();
  for (const c of cent.sort((a, b) => a[0] - b[0])) { const rgb = fromOklab(c[0], c[1], c[2]), k = rgb.join(); if (!seen.has(k)) { seen.add(k); out.push(rgb); } }
  return out;
}

// ---------- matcher ----------
// mode "tone": match on lightness only, with the image's 0..1 lightness spread over the palette's own range
// (right for Game Boy greens and 1-bit, where hue would pick the wrong shade)
function matcher(pal, mode) {
  const labs = pal.map((c) => oklab(c[0], c[1], c[2])), cache = new Map(), tone = mode === "tone";
  const lo = Math.min(...labs.map((q) => q[0])), hi = Math.max(...labs.map((q) => q[0]));
  return function nearest(r, g, b) {
    r = clamp8(r); g = clamp8(g); b = clamp8(b);
    const key = (r << 16) | (g << 8) | b; let v = cache.get(key);
    if (v !== undefined) return v;
    const L = oklab(r, g, b); let bd = Infinity; v = 0;
    if (tone) { const t = lo + L[0] * (hi - lo); for (let k = 0; k < labs.length; k++) { const d = Math.abs(labs[k][0] - t); if (d < bd) { bd = d; v = k; } } }
    else for (let k = 0; k < labs.length; k++) { const q = labs[k], d = (L[0] - q[0]) ** 2 + (L[1] - q[1]) ** 2 + (L[2] - q[2]) ** 2; if (d < bd) { bd = d; v = k; } }
    if (cache.size < 200000) cache.set(key, v);
    return v;
  };
}

// ---------- steps ----------
function targetSize(src, width) {
  const w = Math.max(1, Math.min(src.w, Math.round(width))), h = Math.max(1, Math.round(w * src.h / src.w));
  return { w, h };
}
function downscale(src, w, h, mode) {
  const out = new Uint8Array(w * h * 4), S = src.data;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * src.h / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * src.h / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * src.w / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * src.w / w)), o = (y * w + x) * 4;
      if (mode === "nearest") { const j = (((y0 + y1) >> 1) * src.w + ((x0 + x1) >> 1)) * 4; out.set(S.subarray(j, j + 4), o); continue; }
      // stride so a block never costs more than ~256 samples
      const sy = Math.max(1, Math.floor((y1 - y0) / 16)), sx = Math.max(1, Math.floor((x1 - x0) / 16));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      const bins = mode === "dominant" ? new Map() : null;
      for (let yy = y0; yy < y1; yy += sy) for (let xx = x0; xx < x1; xx += sx) {
        const j = (yy * src.w + xx) * 4, al = S[j + 3]; n++; a += al;
        if (al < 128) continue;
        if (bins) { const k = ((S[j] >> 4) << 8) | ((S[j + 1] >> 4) << 4) | (S[j + 2] >> 4); let e = bins.get(k); if (!e) bins.set(k, (e = [0, 0, 0, 0])); e[0] += S[j]; e[1] += S[j + 1]; e[2] += S[j + 2]; e[3]++; }
        else { r += S[j] * al; g += S[j + 1] * al; b += S[j + 2] * al; }
      }
      if (bins) {
        let best = null; for (const e of bins.values()) if (!best || e[3] > best[3]) best = e;
        if (best) { out[o] = best[0] / best[3]; out[o + 1] = best[1] / best[3]; out[o + 2] = best[2] / best[3]; }
      } else if (a > 0) {
        let wa = 0; for (let yy = y0; yy < y1; yy += sy) for (let xx = x0; xx < x1; xx += sx) { const al = S[(yy * src.w + xx) * 4 + 3]; if (al >= 128) wa += al; }
        if (wa) { out[o] = r / wa; out[o + 1] = g / wa; out[o + 2] = b / wa; }
      }
      out[o + 3] = n ? a / n : 0;
    }
  }
  return { w, h, c: 4, data: out };
}
// auto tone: stretch lightness so the darkest 1% / brightest 1% of the sprite reach black / white
function autoTone(img) {
  const d = img.data, hist = new Uint32Array(256); let n = 0;
  for (let i = 0; i < img.w * img.h; i++) if (d[i * 4 + 3] >= 128) { hist[Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2])]++; n++; }
  if (n < 4) return img;
  let lo = 0, hi = 255, acc = 0;
  for (; lo < 255 && (acc += hist[lo]) < n * 0.01; lo++);
  acc = 0; for (; hi > 0 && (acc += hist[hi]) < n * 0.01; hi--);
  if (hi - lo < 8 || (lo < 3 && hi > 252)) return img;
  const k = 255 / (hi - lo);
  for (let i = 0; i < img.w * img.h * 4; i++) if ((i & 3) !== 3) d[i] = clamp8((d[i] - lo) * k);
  return img;
}
function adjust(img, P) {
  if (P.autoTone) autoTone(img);
  const br = (P.brightness || 0) * 1.28, ct = 1 + (P.contrast || 0) / 100, sat = 1 + (P.saturation || 0) / 100, d = img.data;
  if (!br && ct === 1 && sat === 1) return img;
  for (let i = 0; i < img.w * img.h; i++) {
    let r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    r = y + (r - y) * sat; g = y + (g - y) * sat; b = y + (b - y) * sat;
    d[i * 4] = clamp8((r - 128) * ct + 128 + br); d[i * 4 + 1] = clamp8((g - 128) * ct + 128 + br); d[i * 4 + 2] = clamp8((b - 128) * ct + 128 + br);
  }
  return img;
}
// background removal: flood-fill from the border through pixels close (OKLab) to the average corner colour
function removeBackground(img, tol) {
  const { w, h, data: d } = img, corners = [0, w - 1, (h - 1) * w, h * w - 1];
  const bg = [0, 1, 2].map((c) => corners.reduce((s, p) => s + d[p * 4 + c], 0) / 4), B = oklab(bg[0], bg[1], bg[2]), lim = (tol / 100) ** 2;
  const near = (p) => { const L = oklab(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]); return (L[0] - B[0]) ** 2 + (L[1] - B[1]) ** 2 + (L[2] - B[2]) ** 2 <= lim; };
  const seen = new Uint8Array(w * h), stack = [];
  const push = (p) => { if (!seen[p]) { seen[p] = 1; if (d[p * 4 + 3] < 128 || near(p)) stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop(), x = p % w, y = (p - x) / w; d[p * 4 + 3] = 0;
    if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (y > 0) push(p - w); if (y < h - 1) push(p + w);
  }
  return img;
}
const BAYER = {
  bayer2: [[0, 2], [3, 1]],
  bayer4: [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]],
  bayer8: (() => { const b4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], add = [[0, 2], [3, 1]], m = [];
    for (let y = 0; y < 8; y++) { m.push([]); for (let x = 0; x < 8; x++) m[y].push(4 * b4[y % 4][x % 4] + add[(y / 4) | 0][(x / 4) | 0]); } return m; })()
};
const DIFFUSE = {
  fs: { div: 16, k: [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]] },
  atkinson: { div: 8, k: [[1, 0, 1], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1], [0, 2, 1]] }
};
// palette spacing: mean distance from each colour to its nearest neighbour (RGB), sets the ordered-dither spread
function spacing(pal) {
  if (pal.length < 2) return 128;
  let s = 0; for (const a of pal) { let m = Infinity; for (const b of pal) if (a !== b) m = Math.min(m, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); s += m; }
  return s / pal.length;
}
function quantize(img, pal, P) {
  const { w, h, data: d } = img, near = matcher(pal, P.match), idx = new Int16Array(w * h).fill(-1), amt = Math.max(0, Math.min(100, P.ditherAmount == null ? 50 : P.ditherAmount)) / 100;
  const mode = P.dither || "none";
  if (BAYER[mode] && amt > 0) {
    const M = BAYER[mode], n = M.length, spread = Math.min(160, spacing(pal) * 1.1) * amt;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x; if (d[p * 4 + 3] < 128) continue;
      const t = ((M[y % n][x % n] + 0.5) / (n * n) - 0.5) * spread;
      idx[p] = near(d[p * 4] + t, d[p * 4 + 1] + t, d[p * 4 + 2] + t);
    }
  } else if (DIFFUSE[mode] && amt > 0) {
    const D = DIFFUSE[mode], buf = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) buf[i * 3 + c] = d[i * 4 + c];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x; if (d[p * 4 + 3] < 128) continue;
      const r = buf[p * 3], g = buf[p * 3 + 1], b = buf[p * 3 + 2], k = near(r, g, b), q = pal[k]; idx[p] = k;
      const er = (r - q[0]) * amt, eg = (g - q[1]) * amt, eb = (b - q[2]) * amt;
      for (const [dx, dy, wt] of D.k) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx; if (d[j * 4 + 3] < 128) continue;
        buf[j * 3] += er * wt / D.div; buf[j * 3 + 1] += eg * wt / D.div; buf[j * 3 + 2] += eb * wt / D.div;
      }
    }
  } else {
    for (let p = 0; p < w * h; p++) if (d[p * 4 + 3] >= 128) idx[p] = near(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
  }
  return idx;
}
// lone pixels: a pixel whose 4 neighbours all share one other colour takes that colour; a lone opaque pixel on
// transparency is dropped
function removeOrphans(idx, w, h) {
  const out = idx.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, v = idx[p], nb = [];
    if (x > 0) nb.push(idx[p - 1]); if (x < w - 1) nb.push(idx[p + 1]); if (y > 0) nb.push(idx[p - w]); if (y < h - 1) nb.push(idx[p + w]);
    if (nb.length < 3) continue;
    if (nb.every((q) => q === nb[0]) && nb[0] !== v) out[p] = nb[0];
  }
  return out;
}
// pixel-perfect lines: drop the corner pixel of an L on a 1 px line (same colour left/right + up/down, diagonal not)
function pixelPerfect(idx, w, h) {
  const out = idx.slice(), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -2 : out[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = out[y * w + x]; if (v < 0) continue;
    const L = at(x - 1, y) === v, R = at(x + 1, y) === v, U = at(x, y - 1) === v, D = at(x, y + 1) === v;
    const n = L + R + U + D; if (n !== 2) continue;
    let dx = 0, dy = 0;
    if (L && U) { dx = -1; dy = -1; } else if (L && D) { dx = -1; dy = 1; } else if (R && U) { dx = 1; dy = -1; } else if (R && D) { dx = 1; dy = 1; } else continue;
    if (at(x + dx, y + dy) === v) continue;                       // a filled 2x2 corner, not a line
    // the two arms must themselves be line ends (continue away from the corner, diagonally), so shapes keep their corners
    if (at(x + dx * 2, y) !== v && at(x + dx, y - dy) !== v && at(x, y + dy * 2) !== v && at(x - dx, y + dy) !== v) continue;
    const other = [at(x - dx, y), at(x, y - dy)].find((q) => q !== v && q !== -2);
    out[y * w + x] = other === undefined ? -1 : other;
  }
  return out;
}
// outline: outer = transparent pixels touching the sprite (image grows 1 px per side), inner = sprite edge pixels.
// colour: "darkest" palette colour, "shade" = a darker palette colour of the touching pixel's hue, or a hex
function outline(idx, w, h, pal, P) {
  if (!P.outline || P.outline === "none") return { idx, w, h, pal };
  let col = P.outlineColor || "darkest", palette = pal.slice();
  const labs = palette.map((c) => oklab(c[0], c[1], c[2]));
  const darkest = labs.reduce((bi, l, i) => (l[0] < labs[bi][0] ? i : bi), 0);
  let fixed = darkest;
  if (/^#/.test(col)) { const c = hex(col), k = palette.findIndex((q) => q.join() === c.join()); if (k >= 0) fixed = k; else { palette.push(c); labs.push(oklab(c[0], c[1], c[2])); fixed = palette.length - 1; } col = "fixed"; }
  const shade = (k) => {   // darker colour with the closest hue/chroma
    const s = labs[k]; let bi = darkest, bd = Infinity;
    for (let j = 0; j < labs.length; j++) { const q = labs[j]; if (q[0] > s[0] - 0.2) continue; const d = (q[1] - s[1]) ** 2 + (q[2] - s[2]) ** 2 + 0.6 * (q[0] - Math.max(0.12, s[0] - 0.4)) ** 2; if (d < bd) { bd = d; bi = j; } }
    return bi;
  };
  const pick = (k) => (col === "shade" ? shade(k) : fixed);
  if (P.outline === "inner") {
    const out = idx.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x; if (idx[p] < 0) continue;
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || idx[p - 1] < 0 || idx[p + 1] < 0 || idx[p - w] < 0 || idx[p + w] < 0;
      if (edge) out[p] = pick(idx[p]);
    }
    return { idx: out, w, h, pal: palette };
  }
  const W = w + 2, H = h + 2, out = new Int16Array(W * H).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[(y + 1) * W + x + 1] = idx[y * w + x];
  const src = out.slice();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; if (src[p] >= 0) continue;
    const nb = [x > 0 ? src[p - 1] : -1, x < W - 1 ? src[p + 1] : -1, y > 0 ? src[p - W] : -1, y < H - 1 ? src[p + W] : -1].filter((q) => q >= 0);
    if (nb.length) out[p] = pick(nb[0]);
  }
  return { idx: out, w: W, h: H, pal: palette };
}
function toRGBA(idx, w, h, pal) {
  const out = new Uint8Array(w * h * 4);
  for (let p = 0; p < w * h; p++) { const k = idx[p]; if (k < 0) continue; const c = pal[k]; out[p * 4] = c[0]; out[p * 4 + 1] = c[1]; out[p * 4 + 2] = c[2]; out[p * 4 + 3] = 255; }
  return out;
}

// ---------- settings ----------
const DEFAULTS = {
  width: 96, downscale: "dominant", brightness: 0, contrast: 0, saturation: 0, autoTone: true, match: "colour", removeBg: false, bgTol: 8, alphaCut: 50,
  palette: "pico8", autoColors: 16, colors: null, dither: "none", ditherAmount: 50,
  orphans: true, pixelPerfect: false, outline: "none", outlineColor: "darkest", exportScale: 8, steady: 40
};
const L_ = (name, cat, p) => ({ name, cat, p });
const LOOKS = [
  L_("Game Boy", "Consoles", { width: 96, palette: "gb", match: "tone", dither: "bayer4", ditherAmount: 45 }),
  L_("Game Boy Pocket", "Consoles", { width: 96, palette: "gbp", match: "tone", dither: "bayer4", ditherAmount: 40 }),
  L_("NES", "Consoles", { width: 128, palette: "nes", dither: "bayer4", ditherAmount: 25, saturation: 10 }),
  L_("PICO-8 sprite", "Consoles", { width: 48, palette: "pico8", removeBg: true, outline: "outer", outlineColor: "darkest", saturation: 15 }),
  L_("PICO-8 scene", "Consoles", { width: 128, palette: "pico8", dither: "bayer2", ditherAmount: 35 }),
  L_("Commodore 64", "Computers", { width: 160, palette: "c64", dither: "bayer4", ditherAmount: 35 }),
  L_("ZX Spectrum", "Computers", { width: 128, palette: "zx", dither: "bayer2", ditherAmount: 50, saturation: 20 }),
  L_("CGA cyan / magenta", "Computers", { width: 160, palette: "cga1", dither: "bayer4", ditherAmount: 60 }),
  L_("CGA 16", "Computers", { width: 160, palette: "cga16", dither: "bayer4", ditherAmount: 40 }),
  L_("MSX", "Computers", { width: 128, palette: "msx", dither: "bayer2", ditherAmount: 40 }),
  L_("1-bit Atkinson", "Computers", { width: 192, palette: "paper", match: "tone", dither: "atkinson", ditherAmount: 100 }),
  L_("Sweetie 16 portrait", "Palettes", { width: 96, palette: "sweetie16", dither: "fs", ditherAmount: 35 }),
  L_("Endesga 32 sprite", "Palettes", { width: 64, palette: "endesga32", removeBg: true, outline: "outer", outlineColor: "shade", pixelPerfect: true }),
  L_("Auto 16 crisp", "Auto palette", { width: 96, palette: "auto", autoColors: 16 }),
  L_("Auto 32 sprite", "Auto palette", { width: 64, palette: "auto", autoColors: 32, removeBg: true, outline: "outer", outlineColor: "shade" }),
  L_("Soft 64", "Auto palette", { width: 160, palette: "auto", autoColors: 64, dither: "fs", ditherAmount: 30, orphans: false }),
  L_("Icon 32", "Auto palette", { width: 32, palette: "auto", autoColors: 12, removeBg: true, outline: "outer", outlineColor: "darkest", saturation: 20, contrast: 10 })
];
function settings(lookIndex) { const l = LOOKS[lookIndex]; return Object.assign({}, DEFAULTS, l ? l.p : {}); }

// ---------- pipeline ----------
// palOverride: shared palette for a set of frames (sprite sheets)
// prev (2.0, animations): the previous frame's result; with P.steady > 0, a pixel whose source colour is still close to the
// colour it had last frame keeps it, so flat areas don't flicker between two palette colours.
function pixelate(src, P, palOverride, prev) {
  P = Object.assign({}, DEFAULTS, P);
  const { w, h } = targetSize(src, P.width);
  const img = adjust(downscale(src, w, h, P.downscale), P);
  if (P.removeBg) removeBackground(img, P.bgTol);
  const cut = P.alphaCut * 2.55; for (let p = 0; p < w * h; p++) img.data[p * 4 + 3] = img.data[p * 4 + 3] >= Math.max(1, cut) ? 255 : 0;
  const pal = palOverride || resolvePalette(img, P);
  let idx = quantize(img, pal, P);
  if (prev && prev.raw && prev.raw.length === idx.length && P.steady > 0 && prev.palette === pal) idx = steady(idx, prev.raw, img, pal, P.steady);
  const raw = idx;
  if (P.orphans) idx = removeOrphans(idx, w, h);
  if (P.pixelPerfect) idx = pixelPerfect(idx, w, h);
  const o = outline(idx, w, h, pal, P);
  return { w: o.w, h: o.h, c: 4, data: toRGBA(o.idx, o.w, o.h, o.pal), palette: o.pal, index: o.idx, used: usedColours(o.idx, o.pal), raw };
}
// keep last frame's colour where the source still sits close to it (OKLab distance, strength 0..100)
function steady(idx, prevIdx, img, pal, strength) {
  const lab = pal.map((c) => oklab(c[0], c[1], c[2])), t = 0.02 + 0.10 * Math.min(100, strength) / 100, d = img.data, out = idx.slice();
  for (let p = 0; p < idx.length; p++) {
    const k = prevIdx[p], n = idx[p]; if (k < 0 || n < 0 || k === n) continue;
    const s = oklab(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]), a = lab[k];
    const dk = Math.hypot(s[0] - a[0], s[1] - a[1], s[2] - a[2]); if (dk < t) out[p] = k;
  }
  return out;
}
// a whole animation: one shared palette, each frame steadied against the one before
function pixelateFrames(frames, P, pal) {
  pal = pal || sharedPalette(frames, P);
  const out = []; let prev = null;
  for (const f of frames) { const r = pixelate(f, P, pal, prev); out.push(r); prev = { raw: r.raw, palette: pal }; }
  return out;
}

// ---------- 2.0: engine exports ----------
// tags: [{ name, from, to }] (frame indices, inclusive) - one per animation / direction row
function asepriteJson(tp, tags, fps, scale) {
  const names = Object.keys(tp.frames), dur = Math.round(1000 / Math.max(1, fps || 12)), s = scale || 1;
  return {
    frames: names.map((n) => { const f = tp.frames[n].frame; return { filename: n, frame: { x: f.x * s, y: f.y * s, w: f.w * s, h: f.h * s }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: f.w * s, h: f.h * s }, sourceSize: { w: f.w * s, h: f.h * s }, duration: dur }; }),
    meta: { app: "Pixel Lab (Lab Studio) 2.0", version: "2.0", image: tp.meta.image, format: "RGBA8888", size: { w: tp.meta.size.w * s, h: tp.meta.size.h * s }, scale: "1",
      frameTags: (tags || []).map((t) => ({ name: t.name, from: t.from, to: t.to, direction: "forward" })), layers: [{ name: "Pixel Lab", opacity: 255, blendMode: "normal" }] }
  };
}
// Godot 4 SpriteFrames resource (.tres): one animation per tag, AtlasTexture regions on the sheet
function godotTres(tp, tags, fps, imageName, scale) {
  const names = Object.keys(tp.frames), s = scale || 1, lines = [];
  const all = tags && tags.length ? tags : [{ name: "default", from: 0, to: names.length - 1 }];
  lines.push('[gd_resource type="SpriteFrames" load_steps=' + (names.length + 2) + ' format=3]', "");
  lines.push('[ext_resource type="Texture2D" path="res://' + imageName + '" id="1_sheet"]', "");
  names.forEach((n, i) => { const f = tp.frames[n].frame; lines.push('[sub_resource type="AtlasTexture" id="a' + i + '"]', 'atlas = ExtResource("1_sheet")', "region = Rect2(" + f.x * s + ", " + f.y * s + ", " + f.w * s + ", " + f.h * s + ")", ""); });
  lines.push("[resource]", "animations = [" + all.map((t) => {
    const fr = []; for (let i = t.from; i <= t.to; i++) fr.push('{\n"duration": 1.0,\n"texture": SubResource("a' + i + '")\n}');
    return '{\n"frames": [' + fr.join(", ") + '],\n"loop": true,\n"name": &"' + String(t.name).replace(/"/g, "") + '",\n"speed": ' + (fps || 12).toFixed(1) + "\n}";
  }).join(", ") + "]", "");
  return lines.join("\n");
}
// animated GIF from indexed frames sharing one palette (<= 255 colours; index -1 = transparent). delay in ms.
function gif(frames, pal, delayMs, scale, mark) {   // mark(px, w, h): optional hook on each scaled palette-index frame (trial mark)
  const k = Math.max(1, Math.round(scale || 1)), w = frames[0].w * k, h = frames[0].h * k;
  const hasT = frames.some((f) => f.index.some((v) => v < 0)), n = pal.length + (hasT ? 1 : 0);
  let bits = 1; while ((1 << bits) < Math.max(2, n)) bits++;
  const size = 1 << bits, T = pal.length, out = [];
  const b = (...v) => { for (const x of v) out.push(x & 255); }, w16 = (v) => b(v, v >> 8);
  b(71, 73, 70, 56, 57, 97); w16(w); w16(h); b(0xf0 | (bits - 1), 0, 0);
  for (let i = 0; i < size; i++) { const c = pal[i] || [0, 0, 0]; b(c[0], c[1], c[2]); }
  b(0x21, 0xff, 11); for (const ch of "NETSCAPE2.0") b(ch.charCodeAt(0)); b(3, 1, 0, 0, 0);   // loop forever
  const cs = Math.round((delayMs || 100) / 10);
  for (const f of frames) {
    b(0x21, 0xf9, 4, hasT ? 0x09 : 0x04, cs, cs >> 8, hasT ? T : 0, 0);
    b(0x2c); w16(0); w16(0); w16(w); w16(h); b(0);
    const px = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f.index[((y / k) | 0) * f.w + ((x / k) | 0)]; px[y * w + x] = v < 0 ? T : v; }
    if (mark) mark(px, w, h);
    lzw(px, Math.max(2, bits), out);
  }
  b(0x3b);
  return Uint8Array.from(out);
}
function lzw(px, minSize, out) {
  out.push(minSize);
  const clear = 1 << minSize, eoi = clear + 1, bytes = [];
  let size = minSize + 1, next = eoi + 1, dict = new Map(), cur = 0, nbits = 0;
  const emit = (code) => { cur |= code << nbits; nbits += size; while (nbits >= 8) { bytes.push(cur & 255); cur >>>= 8; nbits -= 8; } };
  emit(clear);
  let prefix = px[0];
  for (let i = 1; i < px.length; i++) {
    const c = px[i], key = prefix * 4096 + c, hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix);
    if (next < 4096) { dict.set(key, next++); if (next > (1 << size) && size < 12) size++; }
    else { emit(clear); dict = new Map(); size = minSize + 1; next = eoi + 1; }
    prefix = c;
  }
  emit(prefix); emit(eoi);
  if (nbits > 0) bytes.push(cur & 255);
  for (let i = 0; i < bytes.length; i += 255) { const part = bytes.slice(i, i + 255); out.push(part.length, ...part); }
  out.push(0);
}
// the colours a prepared image will use (before dithering): built-in, custom list or k-means
function resolvePalette(img, P) {
  if (P.palette === "auto") return autoPalette(img, P.autoColors || 16);
  if (P.palette === "custom" && P.colors && P.colors.length) return P.colors.map(hex);
  return (palette(P.palette) || PALETTES[2]).colors.map(hex);
}
// shared auto palette for several frames (3D turntables): prepare every frame, k-means over all of them
function sharedPalette(frames, P) {
  P = Object.assign({}, DEFAULTS, P);
  if (P.palette !== "auto") return resolvePalette(null, P);
  const parts = frames.map((src) => {
    const { w, h } = targetSize(src, P.width), img = adjust(downscale(src, w, h, P.downscale), P);
    if (P.removeBg) removeBackground(img, P.bgTol);
    return img;
  });
  const total = parts.reduce((s, p) => s + p.w * p.h, 0), all = { w: total, h: 1, c: 4, data: new Uint8Array(total * 4) };
  let o = 0; for (const p of parts) { all.data.set(p.data, o); o += p.data.length; }
  return autoPalette(all, P.autoColors || 16);
}
function usedColours(idx, pal) { const s = new Set(); for (const k of idx) if (k >= 0) s.add(k); return Array.from(s).sort((a, b) => a - b).map((k) => pal[k]); }
// nearest-neighbour upscale (k = 1..32)
function upscale(img, k) {
  k = Math.max(1, Math.round(k)); if (k === 1) return img;
  const W = img.w * k, H = img.h * k, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) { const sy = (y / k) | 0; for (let x = 0; x < W; x++) { const s = (sy * img.w + ((x / k) | 0)) * 4, o = (y * W + x) * 4; out[o] = img.data[s]; out[o + 1] = img.data[s + 1]; out[o + 2] = img.data[s + 2]; out[o + 3] = img.data[s + 3]; } }
  return { w: W, h: H, c: 4, data: out };
}
// crop every frame to the union of their opaque areas (plus a margin), so sprites fill their cells and stay aligned
function trimFrames(frames, margin) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (const f of frames) for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (f.data[(y * f.w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return frames;
  const m = Math.round((margin || 0) * Math.max(x1 - x0, y1 - y0) / 100);
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(frames[0].w - 1, x1 + m); y1 = Math.min(frames[0].h - 1, y1 + m);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  return frames.map((f) => {
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) data.set(f.data.subarray(((y0 + y) * f.w + x0) * 4, ((y0 + y) * f.w + x1 + 1) * 4), y * w * 4);
    return Object.assign({}, f, { w, h, data });
  });
}
// sprite sheet: frames (same size) in a grid; returns the image and a TexturePacker "hash" JSON (Phaser, Godot importers)
function sheet(frames, cols, names, imageName) {
  const fw = Math.max(...frames.map((f) => f.w)), fh = Math.max(...frames.map((f) => f.h));
  cols = Math.max(1, Math.min(cols || frames.length, frames.length));
  const rows = Math.ceil(frames.length / cols), W = fw * cols, H = fh * rows, data = new Uint8Array(W * H * 4), map = {};
  frames.forEach((f, i) => {
    const cx = (i % cols) * fw, cy = Math.floor(i / cols) * fh, ox = cx + ((fw - f.w) >> 1), oy = cy + (fh - f.h);
    for (let y = 0; y < f.h; y++) data.set(f.data.subarray(y * f.w * 4, (y + 1) * f.w * 4), ((oy + y) * W + ox) * 4);
    map[(names && names[i]) || "frame_" + String(i).padStart(3, "0")] = { frame: { x: cx, y: cy, w: fw, h: fh }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: fw, h: fh }, sourceSize: { w: fw, h: fh } };
  });
  const json = { frames: map, meta: { app: "Pixel Lab (Lab Studio)", version: "1.0", image: imageName || "sheet.png", format: "RGBA8888", size: { w: W, h: H }, scale: "1" } };
  return { img: { w: W, h: H, c: 4, data }, json };
}

module.exports = {
  PALETTES, LOOKS, DEFAULTS, palette, settings, pixelate, pixelateFrames, asepriteJson, godotTres, gif, sharedPalette, resolvePalette, upscale, sheet, trimFrames,
  parsePalette, paletteFromImage, paletteFile, swatch, autoPalette, hex, toHex, oklab, fromOklab,
  _internal: { steady, lzw, downscale, adjust, removeBackground, quantize, removeOrphans, pixelPerfect, outline, matcher, BAYER, targetSize }
};
