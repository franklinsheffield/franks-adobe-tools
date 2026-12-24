"use strict";
// ======================================================================
// Glass Rack: the curved sci-fi skin for plugin panels (Frank picked "Mix: each where it
// fits", 2026-12-23). Opt-in per tool, on top of the 3.0 layout:
//   createToolPanel({ ui3: true, code: "CRT-06", glass: true })
// The app's second colour, sphere pattern and icon come from shared/glass-apps.js by its
// code; the lead colour is still cfg.glow. The rest of the look is CSS under #app.glass (panel.css). Same controls, keys and help as every 3.0 panel.
//
// Photoshop panels can't run live 3D or load fonts, so this file draws PNGs and caches them:
//   knob(frac, o)   hollow sphere in a lit ring. o.base = the look's own value (a white
//                   notch), o.zero = where the arc starts (0 for a normal knob, the middle
//                   for one that runs from minus to plus)
//   compass(deg)    angle dial with a two-colour needle
//   orb(icon)       the app's sphere for the header
//   icon(name)      the suite's own icon set, white lines + a bead in the lead colour
//   face(button, icon)  swaps a button's words for an icon (words stay, hidden)
//   text(str, o)    smooth lettering, same call and result as pixfont.text
// ======================================================================
const PNG = require("./png.js");
const A = require("./glass-assets.js");

function hexRGB(h) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h || "").trim());
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// What is drawn on the sphere, one pattern per app: (x, y, z) on the unit sphere ->
// [strength 0..1, colour 0 (second) .. 1 (lead)]
const fract = (v) => v - Math.floor(v), tall = (y) => clamp(0.5 - y * 0.5);
const hash = (a, b) => fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a, low = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return top + (low - top) * b;
}
const lat = (y) => Math.asin(y < -1 ? -1 : y > 1 ? 1 : y), PI = Math.PI;
const PATTERNS = {
  // Scanline: beam lines
  scan: (x, y) => [smooth(0.25, 0.75, 0.5 + 0.5 * Math.sin(y * 24)), clamp(0.5 - y * 0.6 + x * 0.3)],
  // Dithers: halftone dots, big at the bottom
  dots: (x, y, z) => {
    const la = lat(y) / PI + 0.5, row = Math.floor(la * 9), n = Math.max(3, Math.floor(18 * Math.sin((row + 0.5) / 9 * PI)));
    const d = Math.hypot(fract((Math.atan2(x, z) / (2 * PI) + 0.5) * n) - 0.5, fract(la * 9) - 0.5), s = 0.2 + 0.26 * clamp(0.5 + y * 0.5);
    return [1 - smooth(s - 0.12, s + 0.04, d), tall(y)];
  },
  // Chroma: liquid metal bands
  bands: (x, y, z) => { const la = lat(y), lo = Math.atan2(x, z); return [Math.pow(0.5 + 0.5 * Math.sin(la * 7 + Math.sin(lo * 2 + la * 3) * 1.6), 2.4), 0.5 + 0.5 * Math.sin(la * 3.5 + lo)]; },
  // Depth: contour lines
  contours: (x, y, z) => { const e = lat(y) * 4.5 + (noise(x * 2 + 4, z * 2 + 4) * 0.7 + noise(x * 4.2, z * 4.2) * 0.3) * 3; return [smooth(0.55, 0.95, 0.5 + 0.5 * Math.sin(e * PI)), tall(y)]; },
  // Glow: a burning horizon with rays
  horizon: (x, y, z) => { const la = lat(y), lo = Math.atan2(x, z); return [Math.min(1.2, Math.exp(-la * la * 26) * 1.2 + 0.4 * Math.pow(0.5 + 0.5 * Math.sin(lo * 8), 8) * Math.cos(la)), 0.5 + 0.5 * Math.sin(lo)]; },
  // Decompressor: broken blocks
  blocks: (x, y, z) => {
    const u = (Math.atan2(x, z) / (2 * PI) + 0.5) * 11, v = (lat(y) / PI + 0.5) * 7, r = hash(Math.floor(u), Math.floor(v) + 7);
    return [r > 0.4 && Math.max(Math.abs(fract(u) - 0.5), Math.abs(fract(v) - 0.5)) < 0.4 ? 0.35 + r * 0.6 : 0, r < 0.75 ? 1 : 0];
  },
  // Batch Mock: a card on every side of a cube
  cards: (x, y, z) => {
    const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), p = a > b && a > c ? [y / a, z / a] : b > c ? [x / b, z / b] : [x / c, y / c];
    const m = Math.max(Math.abs(fract(p[0] * 1.5 + 0.5) - 0.5), Math.abs(fract(p[1] * 1.5 + 0.5) - 0.5)), edge = smooth(0.3, 0.36, m) * (1 - smooth(0.42, 0.47, m));
    return [m < 0.33 ? 0.28 : edge, m < 0.33 ? 0 : 1];
  },
  // Paint: brush strokes
  strokes: (x, y, z) => { const la = lat(y), lo = Math.atan2(x, z); return [smooth(0.42, 0.85, noise(lo * 1.6 + la * 2 + 9, la * 9 + 9)), noise(lo + 5, la * 3 + 5) > 0.5 ? 1 : 0.1]; },
  // Pixel Scape: a ridge line over layered ground
  terrain: (x, y, z) => { const g = 0.12 - (noise(Math.atan2(x, z) * 2.4 + 9, 1) - 0.4) * 0.8, d = y - g; return [(1 - smooth(0, 0.07, Math.abs(d))) * 1.2 + (d > 0 ? smooth(0.6, 1, Math.sin(d * 26)) * 0.6 : 0), d > 0.04 ? 0.05 : 1]; },
  // ASCII: + - . marks
  marks: (x, y, z) => {
    const u = Math.atan2(x, z) * 2.7, v = lat(y) * 3.6, r = hash(Math.floor(u) + 3, Math.floor(v) + 11), a = Math.abs(fract(u) - 0.5), b = Math.abs(fract(v) - 0.5);
    const h = b < 0.1 && a < 0.32, w = a < 0.09 && b < 0.32;
    return [r < 0.35 ? +h : r < 0.65 ? +(h || w) : r < 0.88 ? +(Math.hypot(a, b) < 0.17) : 0, r > 0.55 ? 0 : 1];
  },
  // Proof: a fingerprint
  whorl: (x, y) => { const d = Math.hypot(x, y * 0.8) + noise(x * 2.5 + 5, y * 2.5 + 5) * 0.16; return [smooth(0.3, 0.8, 0.5 + 0.5 * Math.sin(d * 24)), tall(y)]; },
  // Illusion: a checkerboard wound into a spiral
  swirl: (x, y) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x), c = Math.sin(a * 6 + r * 5) * Math.sin(Math.sqrt(r) * 15 - a);
    return [smooth(-0.08, 0.08, c) * smooth(0.02, 0.14, r), smooth(0.1, 0.95, r)];
  }
};

// base64 -> one value 0..15 per pixel
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function unpack(b64, w, h) {
  const T = new Uint8Array(128); for (let i = 0; i < 64; i++) T[B64.charCodeAt(i)] = i;
  const row = Math.ceil(w / 2), bytes = new Uint8Array(row * h), out = new Uint8Array(w * h);
  let n = 0;
  for (let i = 0; i < b64.length; i += 4) {
    const q = (T[b64.charCodeAt(i)] << 18) | (T[b64.charCodeAt(i + 1)] << 12) | (T[b64.charCodeAt(i + 2)] << 6) | T[b64.charCodeAt(i + 3)];
    bytes[n++] = (q >> 16) & 255; if (n < bytes.length) bytes[n++] = (q >> 8) & 255; if (n < bytes.length) bytes[n++] = q & 255;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = bytes[y * row + (x >> 1)]; out[y * w + x] = x & 1 ? v & 15 : v >> 4; }
  return out;
}

// newest-first cache: knobs make one picture per step, so old ones are dropped
function memo(max) {
  const m = new Map();
  return (key, make) => {
    let v = m.get(key);
    if (v !== undefined) { m.delete(key); m.set(key, v); return v; }
    v = make(); m.set(key, v);
    if (m.size > max) m.delete(m.keys().next().value);
    return v;
  };
}

const KNOB_PX = 128, STEPS = 120, FROM = -140, SWEEP = 280;   // degrees, 0 = up, clockwise

function createGlass(o) {
  const lead = hexRGB(o.lead), second = hexRGB(o.second), white = [255, 255, 255];
  const pattern = PATTERNS[o.pattern] || PATTERNS.scan;
  const pics = memo(360), texts = memo(1500), sheets = {}, marks = {};

  // light adds up on a see-through picture: draw(add, x, y, i) adds colour, then alpha = brightest channel
  function paint(S, draw) {
    const out = new Uint8Array(S * S * 4), c = [0, 0, 0];
    let back = 0;
    const add = (k, t) => { if (t > 0) { c[0] += k[0] * t; c[1] += k[1] * t; c[2] += k[2] * t; } };
    const shade = (a) => { back = Math.max(back, a); };
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      c[0] = c[1] = c[2] = 0; back = 0;
      draw(add, x + 0.5 - S / 2, y + 0.5 - S / 2, shade);
      const r = Math.min(255, c[0]), g = Math.min(255, c[1]), b = Math.min(255, c[2]), al = Math.max(back, Math.max(r, g, b) / 255);
      if (al < 0.004) continue;
      out[i * 4] = Math.min(255, r / al); out[i * 4 + 1] = Math.min(255, g / al); out[i * 4 + 2] = Math.min(255, b / al); out[i * 4 + 3] = al * 255;
    }
    return PNG.dataURL(out, S, S, 4);
  }

  // hollow sphere of radius R px, its pattern turned by `turn` radians
  function sphere(add, shade, dx, dy, R, turn, strength) {
    const x = dx / R, y = dy / R, r2 = x * x + y * y, r = Math.sqrt(r2);
    if (r > 1.25) return;
    const edge = clamp((1 - r) * R + 0.5), rim = mix3(second, lead, smooth(-0.8, 0.8, -y * 0.8 - x * 0.5));
    if (r > 1) { add(rim, Math.exp(-(r - 1) * 20) * 0.5); }
    if (edge <= 0) return;
    const z = Math.sqrt(Math.max(0, 1 - r2)), ct = Math.cos(turn), st = Math.sin(turn);
    const px = x * ct + y * st, py = -x * st + y * ct, ed = smooth(0, 0.28, z);
    shade(0.7 * edge);
    // far side seen through the front, then the front
    const f = pattern(px, py * 0.94 + z * 0.34, z), b = pattern(-px, py * 0.94 - z * 0.34, -z);
    add(mix3(second, lead, b[1]), b[0] * 0.16 * ed * edge * strength);
    add(mix3(second, lead, f[1]), f[0] * (0.24 + 0.55 * Math.pow(1 - z, 1.2)) * ed * edge * strength);
    add(rim, Math.pow(1 - z, 3.2) * 1.4 * edge);
    add(white, Math.pow(1 - z, 14) * 0.6 * edge);
    add(second, Math.pow(Math.max(0, x * 0.35 + y * 0.9 + z * 0.2), 5) * 0.4 * edge);
    // window light at the top left
    const hx = x + 0.3, hy = y + 0.52;
    add(white, Math.exp(-(hx * hx + hy * hy * 2.2) * 26) * 0.5 * edge);
  }

  function knob(frac, k) {
    k = k || {};
    const q = Math.round(clamp(frac || 0) * STEPS), z0 = clamp(k.zero || 0), nb = k.base == null ? -1 : Math.round(clamp(k.base) * STEPS);
    return pics("k|" + q + "|" + z0.toFixed(3) + "|" + nb + (k.sel ? "|s" : ""), () => {
      const S = KNOB_PX, RS = S * 0.29, RR = S * 0.4;
      const at = FROM + SWEEP * q / STEPS, zero = FROM + SWEEP * z0, lo = Math.min(at, zero), hi = Math.max(at, zero);
      const rad = (d) => (d - 90) * Math.PI / 180;
      const bx = Math.cos(rad(at)) * RR, by = Math.sin(rad(at)) * RR, turn = at * Math.PI / 180;
      const base = FROM + SWEEP * nb / STEPS;
      return paint(S, (add, dx, dy, shade) => {
        const r = Math.hypot(dx, dy);
        sphere(add, shade, dx, dy, RS, turn, k.sel ? 1.3 : 1);
        if (k.sel && r > RS) add(white, 0.5 * Math.exp(-(r - RS) / 3));
        if (r > RR - 14 && r < S / 2) {
          let a = Math.atan2(dy, dx) * 180 / Math.PI + 90; if (a > 180) a -= 360;
          const off = Math.abs(r - RR);
          if (a >= FROM && a <= FROM + SWEEP) {
            const lit = a >= lo && a <= hi, col = mix3(second, lead, (a - FROM) / SWEEP);
            if (lit) { add(col, clamp(2.6 - off)); add(col, 0.42 * Math.exp(-off / 3.4)); }
            else add(white, 0.2 * clamp(1.6 - off));
            // scale marks just outside the ring, every tenth of the travel
            const step = SWEEP / 10, near = Math.abs(((a - FROM + step / 2) % step) - step / 2) * Math.PI / 180 * r;
            if (r > RR + 6 && r < RR + 10) add(lit ? col : white, (lit ? 0.75 : 0.26) * clamp(1.4 - near));
            // the look's own value
            if (nb >= 0 && r > RR - 9 && r < RR - 3) add(white, 0.95 * clamp(1.7 - Math.abs(a - base) * Math.PI / 180 * r));
          }
          const d = Math.hypot(dx - bx, dy - by);
          add(white, clamp(5 - d)); add(lead, 0.55 * Math.exp(-Math.max(0, d - 4) / 3));
        }
      });
    });
  }

  function compass(deg, sel) {
    const q = Math.round(((deg % 360) + 360) % 360);
    return pics("a|" + q + (sel ? "|s" : ""), () => {
      const S = KNOB_PX, R = S * 0.4, t = -q * Math.PI / 180, ux = Math.cos(t), uy = Math.sin(t), L = R - 8;
      return paint(S, (add, dx, dy, shade) => {
        const r = Math.hypot(dx, dy), off = Math.abs(r - R);
        if (r < R) { shade(0.6); add(second, 0.1 * (r / R) * (r / R)); }
        add(sel ? white : mix3(second, lead, clamp(0.5 - dy / R / 2)), clamp(1.8 - off)); add(sel ? white : lead, 0.28 * Math.exp(-off / 3.5));
        const a = Math.atan2(dy, dx) * 180 / Math.PI + 360, gap = (s) => Math.abs(((a + s / 2) % s) - s / 2) * Math.PI / 180 * r;
        if (r > R + 5 && r < R + 10) add(white, 0.7 * clamp(1.7 - gap(45)));
        else if (r > R + 5 && r < R + 8) add(white, 0.25 * clamp(1.2 - gap(15)));
        const along = dx * ux + dy * uy, side = Math.abs(dx * uy - dy * ux), w = 6.5 * (1 - Math.abs(along) / L), d = side - w;
        if (Math.abs(along) < L) { const col = along > 0 ? lead : second; add(col, clamp(0.5 - d) * (along > 0 ? 1 : 0.75)); add(col, 0.3 * Math.exp(-Math.max(0, d) / 4)); }
        add(white, clamp(4.5 - r));
      });
    });
  }

  function mask(name) {
    if (!marks[name]) { const s = A.ICONS[name]; if (!s) throw new Error("no icon called " + name); marks[name] = s.map((m) => (m ? unpack(m, 48, 48) : null)); }
    return marks[name];
  }
  function orb(name) {
    return pics("o|" + name, () => {
      const S = 96, m = name ? mask(name) : null, pick = (layer, dx, dy) => { const x = Math.floor(dx + 24), y = Math.floor(dy + 24); return layer && x >= 0 && y >= 0 && x < 48 && y < 48 ? layer[y * 48 + x] / 15 : 0; };
      return paint(S, (add, dx, dy, shade) => {
        sphere(add, shade, dx, dy, S * 0.4, -0.35, m ? 0.55 : 1);
        if (m) { add(white, pick(m[0], dx, dy)); add(lead, pick(m[1], dx, dy) * 1.2); }
      });
    });
  }
  // white lines + bead, as a 4-bit PNG: 0 clear, 1-8 lines, 9-15 bead
  function icon(name) {
    return texts("i|" + name, () => {
      const [a, b] = mask(name), n = 48 * 48, idx = new Uint8Array(n);
      for (let i = 0; i < n; i++) { const l = a[i], d = b ? b[i] : 0; idx[i] = d > 1 && d >= l ? 8 + Math.ceil(d * 7 / 15) : Math.ceil(l * 8 / 15); }
      const pal = [[255, 255, 255, 0]];
      for (let i = 1; i <= 8; i++) pal.push([255, 255, 255, Math.round(i * 255 / 8)]);
      for (let i = 1; i <= 7; i++) pal.push([lead[0], lead[1], lead[2], Math.round(i * 255 / 7)]);
      return PNG.dataURL(idx, 48, 48, 1, pal);
    });
  }

  function line(str, name) {
    const F = A.FONTS[name], s = sheets[name] || (sheets[name] = unpack(F.m, F.w, F.h));
    const chars = Array.from(String(str)).map((ch) => F.at[ch] || F.at[ch.toUpperCase()] || F.at["?"] || F.at[" "]);
    const W = Math.max(2, chars.reduce((w, c) => w + c[1], 0) + 4), m = new Uint8Array(W * F.h);
    let x0 = 0;
    chars.forEach(([sx, w]) => {
      for (let y = 0; y < F.h; y++) for (let x = 0; x < w + 4; x++) { const v = s[y * F.w + sx + x], i = y * W + x0 + x; if (v > m[i]) m[i] = v; }
      x0 += w;
    });
    return { m, W, H: F.h };
  }
  function text(str, t) {
    t = t || {};
    const name = t.font === "pixel" && t.glow ? "title" : t.font === "lcd" ? "num" : "label", color = t.color || "#ffffff";
    return texts([name, color, str].join("|"), () => {
      const { m, W, H } = line(str, name), rgb = hexRGB(color);
      if (name !== "title") {
        const pal = Array.from({ length: 16 }, (_, i) => [rgb[0], rgb[1], rgb[2], i * 17]);
        return { url: PNG.dataURL(m, W, H, 1, pal), w: W / 2, h: H / 2 };
      }
      // wordmark: white through the lead into the second colour, with a soft glow under it
      const g = new Float32Array(W * H), tmp = new Float32Array(W * H), out = new Uint8Array(W * H * 4), R = 5;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let d = -R; d <= R; d++) if (x + d >= 0 && x + d < W) s += m[y * W + x + d]; tmp[y * W + x] = s / (R * 2 + 1); }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let d = -R; d <= R; d++) if (y + d >= 0 && y + d < H) s += tmp[(y + d) * W + x]; g[y * W + x] = s / (R * 2 + 1) / 15; }
      for (let i = 0; i < W * H; i++) {
        const x = (i % W) / W, a = m[i] / 15, halo = Math.min(0.55, g[i] * 0.9) * (1 - a), al = a + halo; if (al <= 0) continue;
        const hue = mix3(lead, second, smooth(0.35, 1, x)), ink = mix3(white, hue, 0.35 + 0.35 * x);
        for (let k = 0; k < 3; k++) out[i * 4 + k] = (ink[k] * a + hue[k] * halo) / al;
        out[i * 4 + 3] = al * 255;
      }
      const fit = Math.min(1, 156 / (W / 2));   // long names shrink to leave room for the lights
      return { url: PNG.dataURL(out, W, H, 4), w: W / 2 * fit, h: H / 2 * fit };
    });
  }

  // an icon in place of the words on a button; the words stay in the page, hidden
  function face(btn, name) {
    const words = btn.textContent;
    while (btn.firstChild) btn.removeChild(btn.firstChild);
    const img = document.createElement("img"), txt = document.createElement("span");
    img.className = "gicon"; img.src = icon(name); img.setAttribute("alt", "");
    txt.className = "pxhide"; txt.textContent = words;
    btn.appendChild(img); btn.appendChild(txt);
    return btn;
  }

  return { lead: o.lead, second: o.second, knob, compass, orb, icon, text, face };
}

module.exports = { createGlass, PATTERNS, ICON_NAMES: Object.keys(A.ICONS) };
