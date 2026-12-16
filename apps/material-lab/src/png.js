"use strict";
// PNG writer for Material Lab: grey / RGB / RGBA, 8 or 16 bits per channel (16-bit height maps), Node zlib.
const zlib = require("zlib");
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type, "ascii"), data]), c = Buffer.alloc(4);
  len.writeUInt32BE(data.length); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
}
// values: Float32Array 0..1 with `channels` per pixel
function encode(values, w, h, channels, bits) {
  bits = bits === 16 ? 16 : 8;
  const bpp = channels * (bits / 8), row = w * bpp, raw = Buffer.alloc((row + 1) * h), max = bits === 16 ? 65535 : 255;
  for (let y = 0; y < h; y++) {
    raw[y * (row + 1)] = 0;
    for (let i = 0; i < w * channels; i++) {
      const v = Math.round(Math.min(1, Math.max(0, values[y * w * channels + i])) * max), o = y * (row + 1) + 1 + i * (bits / 8);
      if (bits === 16) { raw[o] = v >> 8; raw[o + 1] = v & 255; } else raw[o] = v;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = bits; ihdr[9] = channels === 1 ? 0 : channels === 3 ? 2 : 6; ihdr[10] = ihdr[11] = ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}
// minimal reader for the tests (8/16-bit, filter 0 only, which is what encode() writes)
function decode(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), bits = buf[24], type = buf[25], ch = type === 0 ? 1 : type === 2 ? 3 : 4;
  let p = 8; const idat = [];
  while (p < buf.length) { const len = buf.readUInt32BE(p), t = buf.toString("ascii", p + 4, p + 8); if (t === "IDAT") idat.push(buf.subarray(p + 8, p + 8 + len)); p += 12 + len; }
  return { w, h, bits, channels: ch, raw: zlib.inflateSync(Buffer.concat(idat)) };
}
module.exports = { encode, decode };
