"use strict";
// Pixel Scape Terrain Lab: reads lossless WebP pictures (VP8L) in plain JavaScript, for the 1-metre elevation tiles.
// Heights are stored as colours there, so every byte has to come out exactly; a browser canvas can shift them.
// decode(bytes) -> { w, h, ch: 4, d } (RGBA). Lossy WebP is refused. Format: RFC 9649, section 3.
const ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];   // the order code-length codes are stored in
const NEAR = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, 2], [2, 0], [1, 2], [-1, 2], [2, 1], [-2, 1], [2, 2], [-2, 2], [0, 3], [3, 0], [1, 3], [-1, 3], [3, 1], [-3, 1], [2, 3], [-2, 3], [3, 2], [-3, 2], [0, 4], [4, 0], [1, 4], [-1, 4], [4, 1], [-4, 1], [3, 3], [-3, 3], [2, 4], [-2, 4], [4, 2], [-4, 2], [0, 5], [3, 4], [-3, 4], [4, 3], [-4, 3], [5, 0], [1, 5], [-1, 5], [5, 1], [-5, 1], [2, 5], [-2, 5], [5, 2], [-5, 2], [4, 4], [-4, 4], [3, 5], [-3, 5], [5, 3], [-5, 3], [0, 6], [6, 0], [1, 6], [-1, 6], [6, 1], [-6, 1], [2, 6], [-2, 6], [6, 2], [-6, 2], [4, 5], [-4, 5], [5, 4], [-5, 4], [3, 6], [-3, 6], [6, 3], [-6, 3], [0, 7], [7, 0], [1, 7], [-1, 7], [5, 5], [-5, 5], [7, 1], [-7, 1], [4, 6], [-4, 6], [6, 4], [-6, 4], [2, 7], [-2, 7], [7, 2], [-7, 2], [3, 7], [-3, 7], [7, 3], [-7, 3], [5, 6], [-5, 6], [6, 5], [-6, 5], [8, 0], [4, 7], [-4, 7], [7, 4], [-7, 4], [8, 1], [8, 2], [6, 6], [-6, 6], [8, 3], [5, 7], [-5, 7], [7, 5], [-7, 5], [8, 4], [6, 7], [-6, 7], [7, 6], [-7, 6], [8, 5], [7, 7], [-7, 7], [8, 6], [8, 7]];

function chunk(b) {
  const u32 = (o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0, tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (b.length < 20 || tag(0) !== "RIFF" || tag(8) !== "WEBP") throw new Error("not a WebP picture");
  for (let o = 12; o + 8 <= b.length;) { const len = u32(o + 4), t = tag(o); if (t === "VP8L") return b.subarray(o + 8, o + 8 + len); if (t === "VP8 ") throw new Error("lossy WebP is not supported here"); o += 8 + len + (len & 1); }
  throw new Error("no picture in this WebP file");
}

function decode(buf) {
  const b = chunk(buf); let pos = 8;   // in bits
  if (b[0] !== 0x2f) throw new Error("not a lossless WebP picture");
  const end = b.length * 8 + 64;
  const peek = () => { const i = pos >> 3; return ((b[i] | b[i + 1] << 8 | b[i + 2] << 16) >>> (pos & 7) | (pos & 7 ? (b[i + 3] || 0) << (24 - (pos & 7)) : 0)) & 0xffffff; };   // the next 24 bits
  const bits = (n) => { if (!n) return 0; const v = peek() & ((1 << n) - 1); pos += n; if (pos > end) throw new Error("the WebP picture is cut short"); return v; };

  // prefix codes: canonical, bits read from the first; a table for the first 8 bits, then one bit at a time
  function code(len) {
    const count = new Uint16Array(16); let used = 0, only = 0; for (let i = 0; i < len.length; i++) if (len[i]) { count[len[i]]++; used++; only = i; }
    if (used <= 1) return { one: only };
    const first = new Int32Array(17), at = new Int32Array(17), next = new Int32Array(17); let c = 0, s = 0;
    for (let l = 1; l < 16; l++) { c = (c + count[l - 1]) << 1; first[l] = c; at[l] = s; s += count[l]; }
    const sym = new Uint16Array(s), fast = new Int32Array(256).fill(-1);
    for (let i = 0; i < len.length; i++) { const l = len[i]; if (!l) continue; const k = next[l]++; sym[at[l] + k] = i;
      if (l <= 8) { let v = first[l] + k, r = 0; for (let q = 0; q < l; q++) { r = r << 1 | v & 1; v >>= 1; } for (; r < 256; r += 1 << l) fast[r] = i << 4 | l; } }
    return { one: -1, count, first, at, sym, fast };
  }
  function read(t) {
    if (t.one >= 0) return t.one;
    let v = peek(); const f = t.fast[v & 255]; if (f >= 0) { pos += f & 15; return f >> 4; }
    let c = 0; for (let l = 1; l < 16; l++) { c = c << 1 | v & 1; v >>= 1; const k = c - t.first[l]; if (k >= 0 && k < t.count[l]) { pos += l; if (pos > end) throw new Error("the WebP picture is cut short"); return t.sym[t.at[l] + k]; } }
    throw new Error("the WebP picture is damaged");
  }
  function readCode(size) {
    const len = new Uint8Array(size);
    if (bits(1)) { const n = bits(1) + 1, a = bits(bits(1) ? 8 : 1); len[a] = 1; if (n === 2) len[bits(8)] = 1; return code(len); }
    const cl = new Uint8Array(19), n = bits(4) + 4; for (let i = 0; i < n; i++) cl[ORDER[i]] = bits(3);
    const t = code(cl); let max = size, prev = 8; if (bits(1)) max = 2 + bits(2 + 2 * bits(3));
    for (let i = 0; i < size && max-- > 0;) { const s = read(t); if (s < 16) { len[i++] = s; if (s) prev = s; } else { let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); const v = s === 16 ? prev : 0; while (r-- > 0 && i < size) len[i++] = v; } }
    return code(len);
  }
  const extra = (s) => { if (s < 4) return s + 1; const e = (s - 2) >> 1; return ((2 + (s & 1)) << e) + bits(e) + 1; };

  // one entropy-coded picture of w x h ARGB values
  function image(w, h, main) {
    const cb = bits(1) ? bits(4) : 0; let meta = null, mb = 0, mw = 0, groups = 1;
    if (main && bits(1)) { mb = bits(3) + 2; mw = Math.ceil(w / (1 << mb)); meta = image(mw, Math.ceil(h / (1 << mb))); for (let i = 0; i < meta.length; i++) { meta[i] = meta[i] >>> 8 & 0xffff; if (meta[i] >= groups) groups = meta[i] + 1; } }
    const G = []; for (let i = 0; i < groups; i++) G.push([readCode(280 + (cb ? 1 << cb : 0)), readCode(256), readCode(256), readCode(256), readCode(40)]);
    const out = new Uint32Array(w * h), N = w * h, cache = cb ? new Uint32Array(1 << cb) : null, keep = (v) => { cache[Math.imul(v, 0x1e35a7bd) >>> (32 - cb)] = v; };
    for (let p = 0; p < N;) {
      const g = meta ? G[meta[(Math.floor(p / w) >> mb) * mw + (p % w >> mb)]] : G[0], s = read(g[0]);
      if (s < 256) { const r = read(g[1]), bl = read(g[2]), a = read(g[3]), v = (a << 24 | r << 16 | s << 8 | bl) >>> 0; out[p++] = v; if (cb) keep(v); }
      else if (s < 280) {
        let len = extra(s - 256), d = extra(read(g[4])); if (d > 120) d -= 120; else { const q = NEAR[d - 1]; d = Math.max(1, q[0] + q[1] * w); }
        if (d > p) throw new Error("the WebP picture is damaged"); while (len-- > 0 && p < N) { const v = out[p] = out[p - d]; p++; if (cb) keep(v); }
      } else { const v = cache[s - 280]; out[p++] = v; }
    }
    return out;
  }

  const head = b[1] | b[2] << 8 | b[3] << 16 | b[4] << 24, W = (head & 0x3fff) + 1, H = (head >>> 14 & 0x3fff) + 1; pos = 40;
  let w = W; const todo = [];
  while (bits(1)) {
    const type = bits(2);
    if (type < 2) { const sb = bits(3) + 2, tw = Math.ceil(w / (1 << sb)); todo.push({ type, sb, tw, w, d: image(tw, Math.ceil(H / (1 << sb))) }); }
    else if (type === 2) todo.push({ type, w });
    else { const n = bits(8) + 1, pal = image(n, 1); for (let i = 1; i < n; i++) pal[i] = add(pal[i], pal[i - 1]); const wb = n <= 2 ? 3 : n <= 4 ? 2 : n <= 16 ? 1 : 0; todo.push({ type, wb, w, d: pal }); w = Math.ceil(w / (1 << wb)); }
  }
  let px = image(w, H, true);
  for (const t of todo.reverse()) {
    if (t.type === 0) predict(px, t.w, H, t); else if (t.type === 1) cross(px, t.w, H, t);
    else if (t.type === 2) for (let i = 0; i < px.length; i++) { const v = px[i], g = v >>> 8 & 255; px[i] = (v & 0xff00ff00 | ((v >>> 16 & 255) + g & 255) << 16 | (v & 255) + g & 255) >>> 0; }
    else { const out = new Uint32Array(t.w * H), sw = Math.ceil(t.w / (1 << t.wb)), bp = 8 >> t.wb, m = (1 << bp) - 1, k = (1 << t.wb) - 1; for (let y = 0; y < H; y++) for (let x = 0; x < t.w; x++) out[y * t.w + x] = t.d[px[y * sw + (x >> t.wb)] >>> 8 + (x & k) * bp & m] || 0; px = out; }
  }
  const d = new Uint8Array(W * H * 4); for (let i = 0; i < px.length; i++) { const v = px[i], q = i * 4; d[q] = v >>> 16; d[q + 1] = v >>> 8; d[q + 2] = v; d[q + 3] = v >>> 24; }
  return { w: W, h: H, ch: 4, d };
}

// two colours added channel by channel, each wrapping at 256
const add = (a, b) => (((a & 0xff00ff00) >>> 0) + ((b & 0xff00ff00) >>> 0) & 0xff00ff00 | (a & 0x00ff00ff) + (b & 0x00ff00ff) & 0x00ff00ff) >>> 0;
const avg = (a, b) => (((a ^ b) & 0xfefefefe) >>> 1) + (a & b) >>> 0;
const ch = (v, s) => v >>> s & 255, cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
function select(L, T, TL) { let a = 0; for (let s = 0; s < 32; s += 8) a += Math.abs(ch(T, s) - ch(TL, s)) - Math.abs(ch(L, s) - ch(TL, s)); return a < 0 ? L : T; }
function full(a, b, c) { let o = 0; for (let s = 0; s < 32; s += 8) o |= cl(ch(a, s) + ch(b, s) - ch(c, s)) << s; return o >>> 0; }
function half(a, b) { let o = 0; for (let s = 0; s < 32; s += 8) { const x = ch(a, s), d = x - ch(b, s); o |= cl(x + (d < 0 ? Math.ceil(d / 2) : d >> 1)) << s; } return o >>> 0; }
function predict(px, w, h, t) {
  px[0] = add(px[0], 0xff000000); for (let x = 1; x < w; x++) px[x] = add(px[x], px[x - 1]);
  for (let y = 1; y < h; y++) {
    const r = y * w; px[r] = add(px[r], px[r - w]);
    for (let x = 1; x < w; x++) {
      const p = r + x, L = px[p - 1], T = px[p - w], TL = px[p - w - 1], TR = px[p - w + 1]; let v;   // at the right edge TR is this row's first pixel, as the format says
      switch (t.d[(y >> t.sb) * t.tw + (x >> t.sb)] >>> 8 & 15) {
        case 1: v = L; break; case 2: v = T; break; case 3: v = TR; break; case 4: v = TL; break; case 5: v = avg(avg(L, TR), T); break; case 6: v = avg(L, TL); break; case 7: v = avg(L, T); break;
        case 8: v = avg(TL, T); break; case 9: v = avg(T, TR); break; case 10: v = avg(avg(L, TL), avg(T, TR)); break; case 11: v = select(L, T, TL); break; case 12: v = full(L, T, TL); break; case 13: v = half(avg(L, T), TL); break; default: v = 0xff000000;
      }
      px[p] = add(px[p], v);
    }
  }
}
function cross(px, w, h, t) {
  const s8 = (v) => v << 24 >> 24;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const m = t.d[(y >> t.sb) * t.tw + (x >> t.sb)], p = y * w + x, v = px[p], g = s8(v >>> 8);
    const r = (v >>> 16) + (s8(m) * g >> 5) & 255, bl = (v & 255) + (s8(m >>> 8) * g >> 5) + (s8(m >>> 16) * s8(r) >> 5) & 255;
    px[p] = (v & 0xff00ff00 | r << 16 | bl) >>> 0;
  }
}
module.exports = { decode };
