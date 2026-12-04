"use strict";
// Font Remix: minimal sfnt (TrueType / OpenType) container reader and writer.
// read(bytes) -> { flavor, tables: { tag: Uint8Array } };  write(flavor, tables) -> Uint8Array with checksums
// and head.checkSumAdjustment set. Tables we don't touch are copied byte for byte, so GSUB/GPOS/GDEF stay intact.

// always a plain Uint8Array copy (a Node Buffer's slice() is a view into a shared pool)
function u8(b) { return Uint8Array.from(b instanceof Uint8Array ? b : new Uint8Array(b)); }

function read(bytes) {
  const b = u8(bytes), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const flavor = dv.getUint32(0);
  if (flavor === 0x774f4646 || flavor === 0x774f4632) throw new Error("WOFF fonts are not supported; use the .ttf or .otf");
  if (flavor === 0x74746366) throw new Error("Font collections (.ttc) are not supported; pick a single .ttf or .otf");
  if (flavor !== 0x00010000 && flavor !== 0x4f54544f && flavor !== 0x74727565) throw new Error("Not a TrueType or OpenType font");
  const n = dv.getUint16(4), tables = {};
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    const tag = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    const off = dv.getUint32(o + 8), len = dv.getUint32(o + 12);
    tables[tag] = Uint8Array.prototype.slice.call(b, off, off + len);
  }
  return { flavor, tables };
}

function checksum(t) {
  let sum = 0;
  const n = t.length, padded = (n + 3) & ~3;
  for (let i = 0; i < padded; i += 4) {
    const v = ((t[i] || 0) << 24) | ((i + 1 < n ? t[i + 1] : 0) << 16) | ((i + 2 < n ? t[i + 2] : 0) << 8) | (i + 3 < n ? t[i + 3] : 0);
    sum = (sum + (v >>> 0)) >>> 0;
  }
  return sum;
}

// flavor: "ttf" | "otf"
function write(flavor, tables) {
  const tags = Object.keys(tables).sort();
  const n = tags.length;
  let es = 0; while ((1 << (es + 1)) <= n) es++;
  const searchRange = (1 << es) * 16;
  let size = 12 + n * 16;
  const offs = {};
  for (const t of tags) { offs[t] = size; size += (tables[t].length + 3) & ~3; }
  const out = new Uint8Array(size), dv = new DataView(out.buffer);
  dv.setUint32(0, flavor === "otf" ? 0x4f54544f : 0x00010000);
  dv.setUint16(4, n); dv.setUint16(6, searchRange); dv.setUint16(8, es); dv.setUint16(10, n * 16 - searchRange);
  tags.forEach((t, i) => {
    const data = t === "head" ? zeroAdj(tables[t]) : tables[t], o = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[o + k] = t.charCodeAt(k);
    dv.setUint32(o + 4, checksum(data)); dv.setUint32(o + 8, offs[t]); dv.setUint32(o + 12, data.length);
    out.set(data, offs[t]);
  });
  if (tables.head) dv.setUint32(offs.head + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}
function zeroAdj(head) { const h = head.slice(); h[8] = h[9] = h[10] = h[11] = 0; return h; }

// tiny big-endian writer
class W {
  constructor() { this.a = []; }
  u8(v) { this.a.push(v & 255); return this; }
  u16(v) { this.a.push((v >> 8) & 255, v & 255); return this; }
  i16(v) { return this.u16(v < 0 ? v + 65536 : v); }
  u32(v) { this.a.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); return this; }
  bytes(b) { for (const x of b) this.a.push(x); return this; }
  pad4() { while (this.a.length % 4) this.a.push(0); return this; }
  get length() { return this.a.length; }
  done() { return Uint8Array.from(this.a); }
}

// name table, format 0, Windows/Unicode (3,1,0x409) + Mac Roman (1,0,0) records
function makeName(records) {
  const ids = Object.keys(records).map(Number).sort((a, b) => a - b);
  const recs = [], store = new W();
  const add = (pid, eid, lid, id, bytes) => { recs.push([pid, eid, lid, id, bytes.length, store.length]); store.bytes(bytes); };
  for (const id of ids) {
    const s = String(records[id]);
    const mac = []; for (const ch of s) { const c = ch.charCodeAt(0); mac.push(c < 128 ? c : 63); }
    add(1, 0, 0, id, mac);
  }
  for (const id of ids) {
    const s = String(records[id]), win = [];
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); win.push(c >> 8, c & 255); }
    add(3, 1, 0x409, id, win);
  }
  const w = new W().u16(0).u16(recs.length).u16(6 + recs.length * 12);
  for (const r of recs) for (const v of r) w.u16(v);
  return w.bytes(store.done()).done();
}

// read name records (prefers Windows English, falls back to Mac Roman)
function readName(t) {
  if (!t) return {};
  const dv = new DataView(t.buffer, t.byteOffset, t.byteLength), n = dv.getUint16(2), so = dv.getUint16(4), out = {}, rank = {};
  for (let i = 0; i < n; i++) {
    const o = 6 + i * 12, pid = dv.getUint16(o), eid = dv.getUint16(o + 2), lid = dv.getUint16(o + 4), id = dv.getUint16(o + 6), len = dv.getUint16(o + 8), off = dv.getUint16(o + 10);
    let s = "", r = 0;
    if (pid === 3 && (eid === 1 || eid === 0 || eid === 10)) { for (let k = 0; k < len; k += 2) s += String.fromCharCode((t[so + off + k] << 8) | t[so + off + k + 1]); r = lid === 0x409 ? 3 : 2; }
    else if (pid === 1 && eid === 0) { for (let k = 0; k < len; k++) s += String.fromCharCode(t[so + off + k]); r = 1; }
    else if (pid === 0) { for (let k = 0; k < len; k += 2) s += String.fromCharCode((t[so + off + k] << 8) | t[so + off + k + 1]); r = 1; }
    if (r > (rank[id] || 0)) { out[id] = s; rank[id] = r; }
  }
  return out;
}

module.exports = { read, write, checksum, makeName, readName, W };
