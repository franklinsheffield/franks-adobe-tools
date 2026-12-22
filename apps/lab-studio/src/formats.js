"use strict";
// Still picture files: PNG, JPEG, WebP and TIFF, with print size (DPI) where the format can hold it.
// JPEG and WebP use the app's canvas encoder; the rest is plain bytes.
const Print = require("./print.js"), Raster = require("./raster.js");
const STILL = [["png", "PNG"], ["jpg", "JPEG"], ["webp", "WebP"], ["tiff", "TIFF"]];

// baseline TIFF: one uncompressed RGB strip
function tiff(rgb, w, h, dpi) {
  const n = w * h * 3, tags = 12, ifd = 8, extra = ifd + 2 + tags * 12 + 4, data = extra + 6 + 8 + 8, b = Buffer.alloc(data + n);
  b.write("II", 0, "latin1"); b.writeUInt16LE(42, 2); b.writeUInt32LE(ifd, 4); b.writeUInt16LE(tags, ifd);
  const rows = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 3, extra], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, data], [277, 3, 1, 3], [278, 4, 1, h], [279, 4, 1, n], [282, 5, 1, extra + 6], [283, 5, 1, extra + 14], [296, 3, 1, 2]];
  rows.forEach(([tag, type, count, v], i) => { const o = ifd + 2 + i * 12; b.writeUInt16LE(tag, o); b.writeUInt16LE(type, o + 2); b.writeUInt32LE(count, o + 4); if (type === 3 && count === 1) b.writeUInt16LE(v, o + 8); else b.writeUInt32LE(v, o + 8); });
  for (let i = 0; i < 3; i++) b.writeUInt16LE(8, extra + i * 2);
  for (const o of [extra + 6, extra + 14]) { b.writeUInt32LE(Math.round(dpi || 72), o); b.writeUInt32LE(1, o + 4); }
  Buffer.from(rgb.buffer, rgb.byteOffset, n).copy(b, data);
  return b;
}
// writes the DPI into a JPEG's JFIF header (left alone when there is none)
function jpegDpi(bytes, dpi) {
  if (dpi && bytes[2] === 0xff && bytes[3] === 0xe0 && bytes[6] === 0x4a && bytes[7] === 0x46) { bytes[13] = 1; bytes[14] = bytes[16] = (dpi >> 8) & 255; bytes[15] = bytes[17] = dpi & 255; }
  return bytes;
}
async function encode(rgb, w, h, o) {
  const f = o.format;
  if (f === "tiff") return tiff(rgb, w, h, o.dpi);
  if (f !== "jpg" && f !== "webp") return Print.png(rgb, w, h, 3, o.dpi || undefined);
  const cv = new OffscreenCanvas(w, h); cv.getContext("2d").putImageData(new ImageData(Raster.rgbToRgba(rgb, w, h), w, h), 0, 0);
  const type = f === "jpg" ? "image/jpeg" : "image/webp", blob = await cv.convertToBlob({ type, quality: (o.quality || 92) / 100 });
  if (blob.type !== type) throw new Error("this picture is too large for " + f.toUpperCase());
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return f === "jpg" ? jpegDpi(bytes, o.dpi) : bytes;
}
module.exports = { STILL, encode, tiff, jpegDpi };
