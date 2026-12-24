"use strict";
// Picture files -> RGBA. Chromium reads the common ones; TIFF, SVG and (on a Mac) HEIC and PSD need help.
const path = require("path"), { ipcRenderer } = require("electron");
const Files = require(path.join(__dirname, "..", "src", "files.js"));
const SVG_MIN = 2000;   // drawings without a real size open at least this big

function read(source, w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d"); g.drawImage(source, 0, 0, w, h);
  return { w, h, c: 4, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer) };
}
async function plain(bytes) { const bm = await createImageBitmap(new Blob([bytes])); try { return read(bm, bm.width, bm.height); } finally { bm.close(); } }
function tiff(bytes) {
  const UTIF = require("utif2"), buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  // the first page that is a picture; a smaller preview saved in the same file is not it
  const pages = UTIF.decode(buf).filter((p) => p.t256 && p.t257), page = pages.sort((a, b) => b.t256[0] * b.t257[0] - a.t256[0] * a.t257[0])[0];
  if (!page) throw new Error("there is no picture in it");
  UTIF.decodeImage(buf, page); const data = UTIF.toRGBA8(page);
  if (!page.width || data.length !== page.width * page.height * 4) throw new Error("this kind of TIFF is not supported");
  return { w: page.width, h: page.height, c: 4, data };
}
async function svg(bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "image/svg+xml" })), im = new Image();
  try {
    im.src = url; await im.decode();
    const w = im.naturalWidth || 1, h = im.naturalHeight || 1, k = Math.max(1, SVG_MIN / Math.max(w, h));
    return read(im, Math.round(w * k), Math.round(h * k));
  } finally { URL.revokeObjectURL(url); }
}
// bytes may be left out: they are read from the file. Throws an Error a person can act on.
async function decodeFile(file, bytes) {
  const kind = Files.ext(file);
  if (Files.MAC_ONLY.includes(kind)) {
    if (process.platform !== "darwin") throw new Error(kind.toUpperCase() + " files only open on a Mac. Save it as PNG, JPEG or TIFF first.");
    return plain(await ipcRenderer.invoke("mac:toPng", file));
  }
  if (!Files.isPicture(file) && kind !== "gif") throw new Error("this type of file can't be opened here.");
  if (!bytes) bytes = new Uint8Array(await ipcRenderer.invoke("fs:read", file));
  try { return Files.TIFF.includes(kind) ? tiff(bytes) : kind === "svg" ? await svg(bytes) : await plain(bytes); }
  catch (e) { console.warn(file + ": " + e.message); throw new Error("the file is damaged or isn't really a " + kind.toUpperCase() + "."); }
}
module.exports = { decodeFile };
