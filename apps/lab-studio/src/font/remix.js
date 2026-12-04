"use strict";
// Font Remix core: open a font, check its licence, run a recipe over every glyph, keep spacing sensible, and
// write a new .ttf (TrueType outlines) or .otf (CFF outlines). Glyph order never changes, so the source's
// cmap, GSUB, GPOS (kerning) and GDEF tables are copied as they are.
const opentype = require("opentype.js");
const S = require("./sfnt.js"), G = require("./geom.js"), E = require("./edits.js");

const DROP = ["glyf", "loca", "CFF ", "CFF2", "VORG", "fpgm", "prep", "cvt ", "hdmx", "LTSH", "VDMX", "fvar", "gvar", "avar", "cvar",
  "HVAR", "MVAR", "VVAR", "STAT", "DSIG", "hmtx", "hhea", "maxp", "head", "name", "post", "sbix", "CBDT", "CBLC", "EBDT", "EBLC", "EBSC", "COLR", "CPAL", "SVG "];

function open(bytes) {
  const b = Uint8Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const raw = S.read(b);
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const font = opentype.parse(ab);
  const names = S.readName(raw.tables.name);
  const os2 = raw.tables["OS/2"];
  const fsType = os2 ? (os2[8] << 8) | os2[9] : 0;
  const upm = font.unitsPerEm;
  const measure = (ch) => { const g = font.charToGlyph(ch); const bb = g && g.path && G.bbox(g.path.commands); return bb ? bb.y1 : 0; };
  const t = font.tables.os2 || {};
  const xh = t.sxHeight > 0 ? t.sxHeight : measure("x") || upm * 0.5;
  const cap = t.sCapHeight > 0 ? t.sCapHeight : measure("H") || upm * 0.7;
  return { bytes: b, raw, font, names, upm, xh, cap, licence: licence(names, fsType), family: names[16] || names[1] || "Font", style: names[17] || names[2] || "Regular",
    color: !!(raw.tables.COLR || raw.tables["SVG "] || raw.tables.sbix || raw.tables.CBDT), variable: !!raw.tables.fvar };
}

function licence(names, fsType) {
  const text = [names[13], names[14], names[0]].filter(Boolean).join(" \n ");
  let kind = "Unknown";
  if (/open font licen[cs]e|\bOFL\b|scripts\.sil\.org/i.test(text)) kind = "OFL";
  else if (/apache licen[cs]e|apache\.org\/licenses/i.test(text)) kind = "Apache";
  else if (/ubuntu font licen[cs]e/i.test(text)) kind = "UFL";
  else if (/\bCC0\b|public domain/i.test(text)) kind = "Public domain";
  else if (/bitstream vera|dejavu|liberation/i.test(text) && /permission is hereby granted/i.test(text)) kind = "Permissive";
  const restricted = (fsType & 0x000f) === 0x0002;
  const allowed = ["OFL", "Apache", "UFL", "Public domain", "Permissive"].includes(kind);
  const rfn = /reserved font name/i.test(text);
  const note = allowed ? (kind === "OFL" ? "Open Font License: you may modify it. The new font must keep the OFL and use a new name." : kind + " licence: modifying is allowed.")
    : restricted ? "This font's maker marked it Restricted: it must not be modified or shared. Tick to confirm you have the rights." : "Licence not recognised. Only continue if you have the rights to modify this font.";
  return { kind, allowed, restricted, rfn, note, text: names[13] || "", url: names[14] || "" };
}

// remix glyphs. opts.only = Set of glyph indexes (preview). Returns [{ index, cmds, adv, unicode, name }]
function remixGlyphs(F, recipe, opts) {
  const it = remixIter(F, recipe, opts); let r; do { r = it.next(); } while (!r.done); return r.value;
}
// same, but yields every 40 glyphs (with progress 0-1) so an app can stay responsive and show progress
async function remixGlyphsAsync(F, recipe, opts, onProgress) {
  const it = remixIter(F, recipe, opts); let r;
  for (;;) { r = it.next(); if (r.done) return r.value; if (onProgress) onProgress(r.value); await new Promise((res) => setTimeout(res, 0)); }
}
function* remixIter(F, recipe, opts) {
  recipe = E.normalize(recipe);
  const only = opts && opts.only, out = [];
  const fw = recipe.edits.filter((e) => e.op === "width").reduce((f, e) => f * (1 + e.amount * recipe.strength / 100 / 100), 1);
  const n = F.font.glyphs.length;
  if (F.half === undefined) F.half = E.fontHalfStroke(["H", "n", "o", "e", "I"].map((ch) => { const g = F.font.charToGlyph(ch); return g && g.path && g.path.commands; }), F.upm);
  for (let i = 0; i < n; i++) {
    if (only && !only.has(i)) continue;
    const g = F.font.glyphs.get(i), src = (g.path && g.path.commands) || [], adv = g.advanceWidth || 0;
    const bb = G.curveBox(src);
    if (!bb || !src.length) { out.push({ index: i, cmds: [], adv: Math.round(adv * (adv ? fw : 1)), unicode: g.unicode, name: g.name }); continue; }
    let r;
    const ch = g.unicode !== undefined ? String.fromCodePoint(g.unicode) : "";
    const capLike = ch ? /[\p{Lu}\p{Lt}\p{Nd}]/u.test(ch) : bb.y1 > F.cap * 0.97;
    try { r = E.applyGlyph(src, recipe, { upm: F.upm, xh: F.xh, cap: F.cap, index: i, capLike, half: F.half }); }
    catch (e) { r = { cmds: src, slant: 0 }; }   // never lose a glyph to a geometry error
    let cmds = r.cmds;
    // measure spacing on the upright shape, so a slant doesn't add its overhang to the advance
    const t = r.slant || 0, nb = G.curveBox(t ? G.mapCommands(cmds, (x, y) => [x - y * t, y]) : cmds);
    if (!nb) { out.push({ index: i, cmds: [], adv: Math.round(adv * fw), unicode: g.unicode, name: g.name }); continue; }
    let newAdv = adv;
    if (adv > 0) {
      const lsb = bb.x0 * fw, rsb = (adv - bb.x1) * fw, shift = lsb - nb.x0;
      if (Math.abs(shift) > 0.01) cmds = G.mapCommands(cmds, (x, y) => [x + shift, y]);
      newAdv = Math.max(1, Math.round(lsb + (nb.x1 - nb.x0) + rsb));
    }
    out.push({ index: i, cmds: roundCmds(cmds), adv: newAdv, unicode: g.unicode, name: g.name });
    if (out.length % 40 === 0) yield out.length / (only ? only.size : n);
  }
  return out;
}
function roundCmds(c) { return G.mapCommands(c, (x, y) => [Math.round(x), Math.round(y)]); }

// ---------- table builders ----------
function glyphBox(cmds) { const b = G.bbox(cmds); return b ? { x0: Math.floor(b.x0), y0: Math.floor(b.y0), x1: Math.ceil(b.x1), y1: Math.ceil(b.y1) } : null; }

function hmtxHhea(F, glyphs) {
  const w = new S.W(); let advMax = 0, minL = 32767, minR = 32767, maxExt = -32768;
  for (const g of glyphs) {
    const b = glyphBox(g.cmds), lsb = b ? b.x0 : 0;
    w.u16(g.adv).i16(lsb); advMax = Math.max(advMax, g.adv);
    if (b) { minL = Math.min(minL, b.x0); minR = Math.min(minR, g.adv - b.x1); maxExt = Math.max(maxExt, b.x1); }
  }
  const h = F.raw.tables.hhea.slice(), dv = new DataView(h.buffer);
  dv.setUint16(10, advMax); dv.setInt16(12, minL === 32767 ? 0 : minL); dv.setInt16(14, minR === 32767 ? 0 : minR); dv.setInt16(16, maxExt === -32768 ? 0 : maxExt);
  dv.setUint16(34, glyphs.length);
  return { hmtx: w.done(), hhea: h };
}
function headTable(F, glyphs, locLong) {
  const h = F.raw.tables.head.slice(), dv = new DataView(h.buffer);
  let x0 = 32767, y0 = 32767, x1 = -32768, y1 = -32768;
  for (const g of glyphs) { const b = glyphBox(g.cmds); if (b) { x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); } }
  if (x0 === 32767) x0 = y0 = x1 = y1 = 0;
  dv.setInt16(36, x0); dv.setInt16(38, y0); dv.setInt16(40, x1); dv.setInt16(42, y1);
  dv.setUint16(44, 0);                       // macStyle: plain (the remix is its own Regular)
  dv.setInt16(50, locLong ? 1 : 0); dv.setInt16(52, 0);
  const now = BigInt(Math.floor(Date.now() / 1000) + 2082844800);
  dv.setBigUint64(28, now);                  // modified
  return h;
}
function os2Table(F) {
  const t = F.raw.tables["OS/2"]; if (!t) return null;
  const o = t.slice(), dv = new DataView(o.buffer);
  if (o.length >= 64) { let fs = dv.getUint16(62); fs &= ~0x0021; fs |= 0x0040; dv.setUint16(62, fs); }   // Regular
  return o;
}
function nameTable(F, family) {
  const ps = family.replace(/[^A-Za-z0-9-]/g, "").slice(0, 55) || "FontRemix";
  const ver = (F.names[5] || "Version 1.000").split(";")[0];
  const rec = {
    0: ((F.names[0] || "").trim() + " Modified with Font Remix (Lab Studio).").trim(),
    1: family, 2: "Regular", 3: ver.replace(/^Version\s*/i, "") + ";FontRemix;" + ps + "-Regular", 4: family + " Regular",
    5: ver, 6: ps + "-Regular"
  };
  if (F.names[13]) rec[13] = F.names[13];
  if (F.names[14]) rec[14] = F.names[14];
  return S.makeName(rec);
}

// TrueType glyf + loca from quadratic commands
function glyfLoca(glyphs, upm) {
  const glyf = new S.W(), offs = [0]; let maxPts = 0, maxCont = 0;
  for (const g of glyphs) {
    const q = G.toQuadratic(g.cmds, upm / 2000);
    const contours = []; let cur = null;
    for (const c of q) {
      if (c.type === "M") { cur = [{ x: c.x, y: c.y, on: true }]; contours.push(cur); }
      else if (c.type === "L") cur.push({ x: c.x, y: c.y, on: true });
      else if (c.type === "Q") { cur.push({ x: Math.round(c.x1), y: Math.round(c.y1), on: false }); cur.push({ x: Math.round(c.x), y: Math.round(c.y), on: true }); }
    }
    const cs = contours.map((p) => { const a = p[0], b = p[p.length - 1]; if (p.length > 1 && b.on && a.x === b.x && a.y === b.y) p.pop(); return p; }).filter((p) => p.length >= 2);
    if (!cs.length) { offs.push(glyf.length); continue; }
    const pts = cs.flat(), b = glyphBox(g.cmds);
    glyf.i16(cs.length).i16(b.x0).i16(b.y0).i16(b.x1).i16(b.y1);
    let end = -1; for (const p of cs) { end += p.length; glyf.u16(end); }
    glyf.u16(0);   // no instructions
    const flags = [], xs = new S.W(), ys = new S.W(); let px = 0, py = 0;
    for (const p of pts) {
      let f = p.on ? 1 : 0; const dx = Math.round(p.x) - px, dy = Math.round(p.y) - py;
      if (dx === 0) f |= 0x10; else if (Math.abs(dx) < 256) { f |= 0x02 | (dx > 0 ? 0x10 : 0); xs.u8(Math.abs(dx)); } else xs.i16(dx);
      if (dy === 0) f |= 0x20; else if (Math.abs(dy) < 256) { f |= 0x04 | (dy > 0 ? 0x20 : 0); ys.u8(Math.abs(dy)); } else ys.i16(dy);
      flags.push(f); px += dx; py += dy;
    }
    for (const f of flags) glyf.u8(f);
    glyf.bytes(xs.done()).bytes(ys.done()).pad4();
    offs.push(glyf.length);
    maxPts = Math.max(maxPts, pts.length); maxCont = Math.max(maxCont, cs.length);
  }
  const loca = new S.W(); for (const o of offs) loca.u32(o);
  return { glyf: glyf.done(), loca: loca.done(), maxPts, maxCont };
}
function maxpV1(n, maxPts, maxCont) {
  const w = new S.W().u32(0x00010000).u16(n).u16(maxPts).u16(maxCont).u16(0).u16(0).u16(2);
  for (let i = 0; i < 8; i++) w.u16(0);
  return w.done();
}

// main export. opts: { family, format: "ttf"|"otf" }
function build(F, recipe, opts) {
  const family = (opts && opts.family) || F.family + " Remix";
  const format = (opts && opts.format) || "otf";
  const glyphs = (opts && opts.glyphs) || remixGlyphs(F, recipe);   // opts.glyphs: from remixGlyphsAsync
  const keep = {};
  for (const [t, d] of Object.entries(F.raw.tables)) if (!DROP.includes(t)) keep[t] = d;
  const { hmtx, hhea } = hmtxHhea(F, glyphs);
  keep.hmtx = hmtx; keep.hhea = hhea; keep.name = nameTable(F, family);
  const os2 = os2Table(F); if (os2) keep["OS/2"] = os2;
  if (format === "ttf") {
    const gl = glyfLoca(glyphs, F.upm);
    keep.glyf = gl.glyf; keep.loca = gl.loca; keep.maxp = maxpV1(glyphs.length, gl.maxPts, gl.maxCont);
    keep.head = headTable(F, glyphs, true);
    keep.post = postV3(F);
    return S.write("ttf", keep);
  }
  // CFF via opentype.js (same glyph order), then take its CFF table
  const otGlyphs = glyphs.map((g, i) => {
    const p = new opentype.Path(); p.commands = g.cmds;
    return new opentype.Glyph({ name: i === 0 ? ".notdef" : safeName(g.name, i), unicode: g.unicode, advanceWidth: g.adv, path: p });
  });
  const tmp = new opentype.Font({ familyName: family, styleName: "Regular", unitsPerEm: F.upm, ascender: F.font.ascender, descender: F.font.descender, glyphs: otGlyphs });
  const cff = S.read(new Uint8Array(tmp.toArrayBuffer())).tables["CFF "];
  keep["CFF "] = cff;
  keep.maxp = new S.W().u32(0x00005000).u16(glyphs.length).done();
  keep.head = headTable(F, glyphs, false);
  keep.post = postV3(F);
  return S.write("otf", keep);
}
const seen = new Set();
function safeName(n, i) { const s = (n && /^[A-Za-z0-9._]+$/.test(n) ? n : "glyph" + i).slice(0, 60); return s; }
function postV3(F) {   // version 3: no glyph names, keeps italic angle / underline from the source
  const src = F.raw.tables.post, w = new S.W().u32(0x00030000);
  if (src && src.length >= 32) w.bytes(src.slice(4, 32)); else for (let i = 0; i < 28; i++) w.u8(0);
  return w.done();
}
void seen;

module.exports = { open, licence, remixGlyphs, remixGlyphsAsync, build };
