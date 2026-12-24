"use strict";
// Still picture files: PNG, JPEG, WebP and TIFF, with print size (DPI) where the format can hold it.
// JPEG and WebP use the app's canvas encoder; the rest is plain bytes.
const Print = require("./print.js"), Raster = require("./raster.js");
const STILL = [["png", "PNG"], ["jpg", "JPEG"], ["webp", "WebP"], ["tiff", "TIFF"]];

// baseline TIFF: one uncompressed strip, RGB or (ch = 4) RGB with transparency
function tiff(px, w, h, dpi, ch = 3) {
  const n = w * h * ch, tags = ch === 4 ? 13 : 12, ifd = 8, extra = ifd + 2 + tags * 12 + 4, res = extra + 8, data = res + 16, b = Buffer.alloc(data + n);
  b.write("II", 0, "latin1"); b.writeUInt16LE(42, 2); b.writeUInt32LE(ifd, 4); b.writeUInt16LE(tags, ifd);
  const rows = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, ch, extra], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, data], [277, 3, 1, ch], [278, 4, 1, h], [279, 4, 1, n], [282, 5, 1, res], [283, 5, 1, res + 8], [296, 3, 1, 2]];
  if (ch === 4) rows.push([338, 3, 1, 2]);   // the fourth channel is transparency
  rows.forEach(([tag, type, count, v], i) => { const o = ifd + 2 + i * 12; b.writeUInt16LE(tag, o); b.writeUInt16LE(type, o + 2); b.writeUInt32LE(count, o + 4); if (type === 3 && count === 1) b.writeUInt16LE(v, o + 8); else b.writeUInt32LE(v, o + 8); });
  for (let i = 0; i < ch; i++) b.writeUInt16LE(8, extra + i * 2);
  for (const o of [res, res + 8]) { b.writeUInt32LE(Math.round(dpi || 72), o); b.writeUInt32LE(1, o + 4); }
  Buffer.from(px.buffer, px.byteOffset, n).copy(b, data);
  return b;
}
// writes the DPI into a JPEG's JFIF header (left alone when there is none)
function jpegDpi(bytes, dpi) {
  if (dpi && bytes[2] === 0xff && bytes[3] === 0xe0 && bytes[6] === 0x4a && bytes[7] === 0x46) { bytes[13] = 1; bytes[14] = bytes[16] = (dpi >> 8) & 255; bytes[15] = bytes[17] = dpi & 255; }
  return bytes;
}
// o.cut: the image whose transparency the file keeps (never for JPEG, which has none)
async function encode(rgb, w, h, o) {
  const f = o.format, clear = o.cut && f !== "jpg" ? Raster.cutOut(rgb, o.cut) : null;
  if (f === "tiff") return clear ? tiff(clear, w, h, o.dpi, 4) : tiff(rgb, w, h, o.dpi);
  if (f !== "jpg" && f !== "webp") return Print.png(clear || rgb, w, h, clear ? 4 : 3, o.dpi || undefined);
  const cv = new OffscreenCanvas(w, h); cv.getContext("2d").putImageData(new ImageData(clear || Raster.rgbToRgba(rgb, w, h), w, h), 0, 0);
  const type = f === "jpg" ? "image/jpeg" : "image/webp", blob = await cv.convertToBlob({ type, quality: (o.quality || 92) / 100 });
  if (blob.type !== type) throw new Error("this picture is too large for " + f.toUpperCase());
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return f === "jpg" ? jpegDpi(bytes, o.dpi) : bytes;
}
module.exports = { STILL, encode, tiff, jpegDpi };
