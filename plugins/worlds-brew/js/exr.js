"use strict";
// Pixel Scape: OpenEXR writer (studio formats). Scanline file, ZIP compression, any number of named half / float channels,
// plus Cryptomatte object masks, which Nuke, Fusion, Blender and After Effects pick up by name. Written from the published
// OpenEXR file layout and Cryptomatte specification. No Three.js, so it also runs in plain Node.
const HALF = 1, FLOAT = 2;
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
// float -> 16-bit half, rounded to nearest; too large becomes the largest half (65504), not infinity
function toHalf(v) {
  if (v !== v) return 0; f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, a = x & 0x7fffffff;
  if (a >= 0x477ff000) return s | 0x7bff;
  if (a < 0x38800000) return s | Math.round(Math.abs(v) * 16777216);   // below 2^-14: plain steps of 2^-24
  const m = a - 0x38000000; return s | ((m + 0xfff + ((m >>> 13) & 1)) >>> 13);
}
const utf8 = (s) => new TextEncoder().encode(s);
class Bytes {
  constructor() { this.a = []; this.n = 0; }
  raw(u) { this.a.push(u); this.n += u.length; return this; }
  i32(...v) { return this.raw(new Uint8Array(Int32Array.from(v).buffer)); }
  f32(...v) { return this.raw(new Uint8Array(Float32Array.from(v).buffer)); }
  z(s) { return this.raw(utf8(s + "\0")); }
  done() { const out = new Uint8Array(this.n); let p = 0; for (const u of this.a) { out.set(u, p); p += u.length; } return out; }
}
// what EXR's ZIP does before deflate: even bytes first, then odd bytes, then each byte as the step from the one before
function shuffle(src) {
  const n = src.length, t = new Uint8Array(n), h = (n + 1) >> 1; for (let i = 0; i < n; i++) t[(i & 1 ? h : 0) + (i >> 1)] = src[i];
  let p = t[0]; for (let i = 1; i < n; i++) { const c = t[i]; t[i] = (c - p + 128) & 255; p = c; } return t;
}
/* channels = [{ name, type: "half" | "float", data, step = 1, off = 0 }]: value of pixel p (top row first) = data[p * step + off]
   attrs = { name: "text" }. Returns the file as bytes. */
function encode(w, h, channels, attrs, deflate) {
  if (!(w > 0 && h > 0) || !channels.length) throw new Error("EXR: nothing to write");
  deflate = deflate || ((u) => require("zlib").deflateSync(u, { level: 4 }));
  const list = channels.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));   // the format wants them in byte order
  list.forEach((c, i) => { if (i && list[i - 1].name === c.name) throw new Error("EXR: two channels are called " + c.name); if ((h * w - 1) * (c.step || 1) + (c.off || 0) >= c.data.length) throw new Error("EXR: channel " + c.name + " is too short"); });
  const long = list.some((c) => utf8(c.name).length > 31) || Object.keys(attrs || {}).some((k) => utf8(k).length > 31);
  const H = new Bytes(), attr = (name, type, u) => H.z(name).z(type).i32(u.length).raw(u), B = () => new Bytes();
  H.i32(20000630, 2 | (long ? 0x400 : 0));
  const ch = B(); for (const c of list) ch.z(c.name).i32(c.type === "float" ? FLOAT : HALF, 0, 1, 1); attr("channels", "chlist", ch.raw(new Uint8Array(1)).done());
  attr("chromaticities", "chromaticities", B().f32(0.64, 0.33, 0.3, 0.6, 0.15, 0.06, 0.3127, 0.329).done());   // Rec. 709 / sRGB primaries, linear light
  attr("compression", "compression", Uint8Array.of(3));
  for (const k of ["dataWindow", "displayWindow"]) attr(k, "box2i", B().i32(0, 0, w - 1, h - 1).done());
  attr("lineOrder", "lineOrder", Uint8Array.of(0)); attr("pixelAspectRatio", "float", B().f32(1).done()); attr("screenWindowCenter", "v2f", B().f32(0, 0).done()); attr("screenWindowWidth", "float", B().f32(1).done());
  for (const k in attrs || {}) attr(k, "string", utf8(String(attrs[k])));
  H.raw(new Uint8Array(1));
  const blocks = Math.ceil(h / 16), table = new BigUint64Array(blocks), body = [], rowBytes = list.reduce((n, c) => n + w * (c.type === "float" ? 4 : 2), 0); let pos = H.n + blocks * 8;
  for (let b = 0; b < blocks; b++) {
    const y0 = b * 16, rows = Math.min(16, h - y0), raw = new Uint8Array(rowBytes * rows), dv = new DataView(raw.buffer); let q = 0;
    for (let y = y0; y < y0 + rows; y++) for (const c of list) {
      const d = c.data, st = c.step || 1; let i = y * w * st + (c.off || 0);
      if (c.type === "float") for (let x = 0; x < w; x++, i += st, q += 4) dv.setFloat32(q, d[i], true);
      else for (let x = 0; x < w; x++, i += st, q += 2) dv.setUint16(q, toHalf(d[i]), true);
    }
    let z = deflate(shuffle(raw)); if (z.length >= raw.length) z = raw;   // a block that doesn't shrink is stored as it is
    table[b] = BigInt(pos); body.push(new Uint8Array(Int32Array.of(y0, z.length).buffer), z); pos += 8 + z.length;
  }
  H.raw(new Uint8Array(table.buffer)); for (const u of body) H.raw(u); return H.done();
}

// ---- Cryptomatte: every object gets a number made from its name; each pixel lists its objects and how much of it they cover
function murmur3(str) {
  const d = utf8(str), n = d.length & ~3, rot = (x, r) => (x << r) | (x >>> (32 - r)), mix = (k) => Math.imul(rot(Math.imul(k, 0xcc9e2d51), 15), 0x1b873593); let h = 0, k = 0;
  for (let i = 0; i < n; i += 4) h = (Math.imul(rot(h ^ mix(d[i] | (d[i + 1] << 8) | (d[i + 2] << 16) | (d[i + 3] << 24)), 13), 5) + 0xe6546b64) | 0;
  for (let i = d.length - 1; i >= n; i--) k = (k << 8) | d[i]; if (d.length & 3) h ^= mix(k);
  h ^= d.length; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0;
}
// the number as float bits; an exponent of all 0s or all 1s (tiny, infinite or not-a-number) gets one bit flipped, as the spec says
function cryptoId(name) { let h = murmur3(name); const e = (h >>> 23) & 255; if (e === 0 || e === 255) h = (h ^ (1 << 23)) >>> 0; u32[0] = h; return { hex: h.toString(16).padStart(8, "0"), value: f32[0] }; }
/* names = one unique name per object; cover = { ranks, ids: Int16Array, amount: Float32Array }, with `ranks` entries per pixel,
   largest first, id -1 = nothing. Returns { channels, attrs } for encode(). */
function cryptomatte(layer, names, cover) {
  const list = names.map(cryptoId), n = cover.ids.length, val = new Float32Array(n); for (let i = 0; i < n; i++) val[i] = cover.ids[i] >= 0 ? list[cover.ids[i]].value : 0;
  const channels = [], key = "cryptomatte/" + murmur3(layer).toString(16).padStart(8, "0").slice(0, 7) + "/", man = {}; names.forEach((s, i) => { man[s] = list[i].hex; });
  for (let k = 0; k < cover.ranks; k++) { const L = layer + String(k >> 1).padStart(2, "0") + "."; channels.push({ name: L + (k & 1 ? "B" : "R"), type: "float", data: val, step: cover.ranks, off: k }, { name: L + (k & 1 ? "A" : "G"), type: "float", data: cover.amount, step: cover.ranks, off: k }); }
  return { channels, attrs: { [key + "name"]: layer, [key + "hash"]: "MurmurHash3_32", [key + "conversion"]: "uint32_to_float32", [key + "manifest"]: JSON.stringify(man) } };
}
module.exports = { encode, toHalf, murmur3, cryptoId, cryptomatte };
