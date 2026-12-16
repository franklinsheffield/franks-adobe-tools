"use strict";
// Proof Lab: minimal ZIP writer/reader (stored entries only, no compression). Snapshots are already
// PNG/WebP, so compression would gain little. The .proof file is a normal zip any OS can open.
(function (root) {
  let TABLE = null;
  function crc32(b) {
    if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function utf8(s) { return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s) : Uint8Array.from(unescape(encodeURIComponent(s)), (c) => c.charCodeAt(0)); }
  function fromUtf8(b) { return typeof TextDecoder !== "undefined" ? new TextDecoder().decode(b) : decodeURIComponent(escape(String.fromCharCode.apply(null, b))); }

  // files: [{ name, data: Uint8Array|string }] -> Uint8Array
  function write(files) {
    const parts = [], central = [];
    let off = 0;
    // fixed DOS time 1 Jan 2020: the zip's own timestamps are not evidence (the manifest holds the times)
    const DT = 0, DD = ((2020 - 1980) << 9) | (1 << 5) | 1;
    for (const f of files) {
      const name = utf8(f.name), data = typeof f.data === "string" ? utf8(f.data) : f.data, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, DT, true); h.setUint16(12, DD, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, DT, true); c.setUint16(14, DD, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    }
    let csize = 0; central.forEach((p) => (csize += p.length));
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, csize, true); e.setUint32(16, off, true);
    const all = parts.concat(central, [new Uint8Array(e.buffer)]);
    let n = 0; all.forEach((p) => (n += p.length));
    const out = new Uint8Array(n); let p = 0;
    for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  // Uint8Array -> { name: Uint8Array }. Throws on anything but stored entries or a bad CRC.
  function read(buf) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let e = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("not a zip file");
    const count = dv.getUint16(e + 10, true);
    let p = dv.getUint32(e + 16, true);
    const out = {};
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("broken zip directory");
      const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), size = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = fromUtf8(buf.subarray(p + 46, p + 46 + nl));
      if (method !== 0) throw new Error("compressed entry " + name + " (re-zipped by another app?)");
      const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      const data = buf.subarray(ds, ds + size);
      if (crc32(data) !== crc) throw new Error("damaged entry " + name);
      out[name] = data;
      p += 46 + nl + xl + cl;
    }
    return out;
  }

  const api = { write, read, crc32, utf8, fromUtf8 };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ProofZip = api;
})(typeof self !== "undefined" ? self : this);
