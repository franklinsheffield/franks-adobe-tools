"use strict";
// Pixel Scape: small lossless picture packing for painted layers (the public-domain "QOI" format, https://qoiformat.org).
// A painted layer is mostly empty, so a 2048 picture that takes 16 MB in memory packs into a few hundred KB in the scene file.
const HEAD = 14, TAIL = [0, 0, 0, 0, 0, 0, 0, 1];
function encode(d, w, h) {   // RGBA bytes -> Uint8Array
  const n = w * h; let out = new Uint8Array(Math.max(1024, n >> 1) + HEAD), p = HEAD, run = 0, r = 0, g = 0, b = 0, a = 255; const idx = new Uint32Array(64), dv = new DataView(out.buffer);
  out.set([113, 111, 105, 102]); dv.setUint32(4, w); dv.setUint32(8, h); out[12] = 4; out[13] = 0;
  for (let i = 0; i < n; i++) {
    if (p + 16 > out.length) { const q = new Uint8Array(out.length * 2); q.set(out); out = q; }
    const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2], A = d[i * 4 + 3];
    if (R === r && G === g && B === b && A === a) { if (++run === 62) { out[p++] = 0xc0 | 61; run = 0; } continue; }
    if (run) { out[p++] = 0xc0 | (run - 1); run = 0; }
    const k = (R * 3 + G * 5 + B * 7 + A * 11) & 63, v = ((R << 24) | (G << 16) | (B << 8) | A) >>> 0;
    if (idx[k] === v) out[p++] = k;
    else { idx[k] = v;
      if (A === a) { const x = ((R - r) << 24) >> 24, y = ((G - g) << 24) >> 24, z = ((B - b) << 24) >> 24, xy = x - y, zy = z - y;
        if (x > -3 && x < 2 && y > -3 && y < 2 && z > -3 && z < 2) out[p++] = 0x40 | ((x + 2) << 4) | ((y + 2) << 2) | (z + 2);
        else if (xy > -9 && xy < 8 && y > -33 && y < 32 && zy > -9 && zy < 8) { out[p++] = 0x80 | (y + 32); out[p++] = ((xy + 8) << 4) | (zy + 8); }
        else { out[p++] = 0xfe; out[p++] = R; out[p++] = G; out[p++] = B; } }
      else { out[p++] = 0xff; out[p++] = R; out[p++] = G; out[p++] = B; out[p++] = A; } }
    r = R; g = G; b = B; a = A;
  }
  if (run) out[p++] = 0xc0 | (run - 1);
  const end = new Uint8Array(p + 8); end.set(out.subarray(0, p)); end.set(TAIL, p); return end;
}
function decode(u) {   // -> { w, h, d }
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength); if (u.length < HEAD + 8 || dv.getUint32(0) !== 0x716f6966) throw new Error("not a packed picture");
  const w = dv.getUint32(4), h = dv.getUint32(8), n = w * h; if (!n || w > 16384 || h > 16384) throw new Error("damaged picture"); const d = new Uint8Array(n * 4), idx = new Uint8Array(256); let p = HEAD, r = 0, g = 0, b = 0, a = 255, run = 0;
  for (let i = 0; i < n; i++) {
    if (run) run--;
    else { const c = u[p++];
      if (c === 0xfe) { r = u[p++]; g = u[p++]; b = u[p++]; } else if (c === 0xff) { r = u[p++]; g = u[p++]; b = u[p++]; a = u[p++]; }
      else if (c < 64) { const k = c * 4; r = idx[k]; g = idx[k + 1]; b = idx[k + 2]; a = idx[k + 3]; }
      else if (c < 128) { r = (r + ((c >> 4) & 3) - 2) & 255; g = (g + ((c >> 2) & 3) - 2) & 255; b = (b + (c & 3) - 2) & 255; }
      else if (c < 192) { const y = (c & 63) - 32, q = u[p++]; r = (r + y - 8 + (q >> 4)) & 255; g = (g + y) & 255; b = (b + y - 8 + (q & 15)) & 255; }
      else run = c & 63;
      const k = ((r * 3 + g * 5 + b * 7 + a * 11) & 63) * 4; idx[k] = r; idx[k + 1] = g; idx[k + 2] = b; idx[k + 3] = a; }
    const o = i * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a;
  }
  return { w, h, d };
}
module.exports = { encode, decode };
