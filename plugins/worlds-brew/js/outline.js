"use strict";
// Pixel Scape 3D text and logos: reads fonts (.ttf .otf .woff .ttc) and .svg logos into clean flat shapes for skeleton.js.
// opentype.js (MIT) reads the fonts, Clipper (Boost licence) joins, cuts and thickens the outlines.
// Coordinates: y up. Text is in font sizes (1 = the font's own size); logos are scaled so the shorter side is 1.
const opentype = require("opentype.js"), C = require("clipper-lib");
const K = 1e6, TAU = Math.PI * 2;

/* ---------- curves ---------- */
// [largest bend between two straight pieces in degrees, how far a straight piece may miss the curve]: big curves get more pieces, small ones fewer
const TURN = { Draft: [15, 2e-3], Normal: [5, 4e-4], High: [2.5, 1.2e-4] };
function curveSteps(p, turn, unit) {   // p: control points
  let bend = 0, len = 0, pa = null;
  for (let i = 1; i < p.length; i++) { const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1], l = Math.hypot(dx, dy); len += l; if (l < 1e-12) continue; const a = Math.atan2(dy, dx); if (pa != null) { let d = Math.abs(a - pa); if (d > Math.PI) d = TAU - d; bend += d; } pa = a; }
  return Math.max(1, Math.min(96, Math.ceil(Math.min(bend * 180 / Math.PI / turn[0], Math.max(bend * 180 / Math.PI / 20, Math.sqrt(bend * len / unit / 8 / turn[1])), len / unit * 1500))));
}
function bez(p, t) { const u = 1 - t; return p.length === 3 ? [0, 1].map((k) => u * u * p[0][k] + 2 * u * t * p[1][k] + t * t * p[2][k]) : [0, 1].map((k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]); }
// path commands (absolute M L Q C Z) -> [{ pts, closed }]; f maps each point, unit: the size of the whole drawing after mapping
function flatten(cmds, f, turn, unit) {
  const out = []; let cur = null, at = [0, 0], start = [0, 0];
  const curve = (c) => { const p = [at, ...c].map((q) => f(q[0], q[1])), n = curveSteps(p, turn, unit); for (let i = 1; i <= n; i++) cur.pts.push(bez(p, i / n)); at = c[c.length - 1]; };
  const need = () => { if (!cur) { cur = { pts: [f(at[0], at[1])], closed: false }; out.push(cur); } };
  for (const c of cmds) {
    if (c.type === "M") { at = start = [c.x, c.y]; cur = null; }
    else if (c.type === "Z") { if (cur) cur.closed = true; cur = null; at = start; }
    else { need(); if (c.type === "L") { at = [c.x, c.y]; cur.pts.push(f(at[0], at[1])); } else if (c.type === "Q") curve([[c.x1, c.y1], [c.x, c.y]]); else if (c.type === "C") curve([[c.x1, c.y1], [c.x2, c.y2], [c.x, c.y]]); }
  }
  return out;
}

/* ---------- joining and cutting (Clipper works on whole numbers) ---------- */
const FILL = { nonzero: C.PolyFillType.pftNonZero, evenodd: C.PolyFillType.pftEvenOdd };
const toC = (L) => L.map((p) => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) }));
function clip(op, subj, other, rule) {
  const c = new C.Clipper(0, true), out = []; c.StrictlySimple = true;   // true: strictly simple results
  if (subj.length) c.AddPaths(subj, C.PolyType.ptSubject, true); if (other && other.length) c.AddPaths(other, C.PolyType.ptClip, true);
  c.Execute(op, out, FILL[rule || "nonzero"], FILL.nonzero); return out;
}
const union = (paths, rule) => (paths.length ? clip(C.ClipType.ctUnion, paths, null, rule) : []);
const minus = (a, b) => (a.length && b.length ? clip(C.ClipType.ctDifference, a, b) : a);
function offset(paths, by, join, end, mitre) { const o = new C.ClipperOffset(mitre || 4, 0.002 * K), out = []; o.AddPaths(paths, join, end); o.Execute(out, by * K); return out; }
// thicker (+) or thinner (-), in the shape's own units
const grow = (paths, by) => (by ? offset(paths, by, C.JoinType.jtMiter, C.EndType.etClosedPolygon) : paths);
// Clipper paths -> shapes: [[outer, hole, ...], ...], without specks and doubled points
function shapes(paths) {
  const clean = C.Clipper.CleanPolygons(paths, 25).filter((p) => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 1e-6 * K * K);
  const c = new C.Clipper(0, true), tree = new C.PolyTree(), out = []; c.StrictlySimple = true; if (!clean.length) return out;
  c.AddPaths(clean, C.PolyType.ptSubject, true); c.Execute(C.ClipType.ctUnion, tree, FILL.nonzero, FILL.nonzero);
  const conv = (p, ccw) => { const q = C.Clipper.CleanPolygon(p, 25); if (q.length < 3 || Math.abs(C.Clipper.Area(q)) < 1e-7 * K * K) return null; if ((C.Clipper.Area(q) > 0) !== ccw) q.reverse(); return q.map((a) => [a.X / K, a.Y / K]); };
  const visit = (n) => { for (const k of n.Childs()) { const o = conv(k.Contour(), true); if (o) out.push([o, ...k.Childs().map((h) => conv(h.Contour(), false)).filter(Boolean)]); k.Childs().forEach(visit); } };
  visit(tree); return out;
}

/* ---------- fonts ---------- */
const bytesOf = (b) => { const u = b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength); return u; };
const tag = (u, o) => String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
// one font out of a .ttc collection, as a file of its own
function ttcFace(u, index) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = dv.getUint32(8), at = dv.getUint32(12 + Math.min(index, n - 1) * 4), k = dv.getUint16(at + 4), recs = [];
  let len = 12 + k * 16; for (let i = 0; i < k; i++) { const r = at + 12 + i * 16, off = dv.getUint32(r + 8), l = dv.getUint32(r + 12); recs.push([r, off, l, len]); len += (l + 3) & ~3; }
  const out = new Uint8Array(len), od = new DataView(out.buffer); out.set(u.subarray(at, at + 12), 0);
  recs.forEach(([r, off, l, to], i) => { const p = 12 + i * 16; out.set(u.subarray(r, r + 8), p); od.setUint32(p + 8, to); od.setUint32(p + 12, l); out.set(u.subarray(off, off + l), to); });
  return out;
}
function fontCount(data) { const u = bytesOf(data); return tag(u, 0) === "ttcf" ? new DataView(u.buffer, u.byteOffset).getUint32(8) : 1; }
// data: the file's bytes; index: which font of a .ttc collection
function readFont(data, index) {
  let u = bytesOf(data); if (u.length < 12) throw new Error("This file isn't a font.");
  const t = tag(u, 0); if (t === "wOF2") throw new Error("This is a .woff2 web font. Use the .ttf, .otf or .woff version.");
  if (t === "ttcf") u = ttcFace(u, index || 0); else if (!["OTTO", "true", "wOFF", "\x00\x01\x00\x00", "typ1"].includes(t)) throw new Error("This file isn't a font.");
  let f; try { f = opentype.parse(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); } catch (e) { throw new Error("This font can't be read: " + (e.message || e)); }
  const nm = (k) => { for (const src of [f.names, f.names && f.names.macintosh, f.names && f.names.windows]) { const v = src && src[k]; if (v) return v.en || Object.values(v)[0]; } return ""; };
  return { font: f, family: nm("preferredFamily") || nm("fontFamily"), style: nm("preferredSubfamily") || nm("fontSubfamily") };
}
// o: text, align, tracking (1/1000 of the size), leading (line distance), arc (degrees the line bends over; + = up like a rainbow)
// -> { letters: [{ ch, line, paths }], missing: [characters the font doesn't have] }
function textPaths(face, o) {
  const f = face.font, turn = TURN[o.quality] || TURN.Normal, lines = String(o.text == null ? "" : o.text).replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"), rows = [], missing = new Set();
  const size = f.unitsPerEm, opt = { kerning: o.kerning !== false, tracking: o.tracking || 0 }, tr = (o.tracking || 0) / 1000;
  lines.forEach((s, li) => {
    for (const ch of s) if (ch.trim() && !f.charToGlyphIndex(ch)) missing.add(ch);
    const g = []; let w = 0;
    if (s) { const end = f.forEachGlyph(s, 0, 0, size, opt, (gl, x, y) => { g.push({ gl, x: x / size, y: -y / size, adv: (gl.advanceWidth || 0) / size }); }); w = end / size - (g.length ? tr : 0); }
    if (!isFinite(w)) w = 0; rows.push({ g, w, y: -li * (o.leading || 1.1) });
  });
  const wide = Math.max(0, ...rows.map((r) => r.w)), letters = [], arc = Math.max(-340, Math.min(340, o.arc || 0)) * Math.PI / 180, R = arc && wide ? wide / arc : 0;
  rows.forEach((r, li) => {
    const x0 = o.align === "Left" ? -wide / 2 : o.align === "Right" ? wide / 2 - r.w : -r.w / 2;
    for (const q of r.g) {
      const px = x0 + q.x, py = r.y + q.y; let map = (x, y) => [px + x / size, py + y / size];
      if (R) { const mid = px + q.adv / 2, a = mid / R, c = Math.cos(a), s = Math.sin(a), rr = R + py; map = (x, y) => { const u = x / size - q.adv / 2, v = rr + y / size; return [u * c + v * s, -u * s + v * c - R]; }; }
      const path = q.gl.path && q.gl.path.commands ? q.gl.path.commands : q.gl.getPath(0, 0, size).commands.map((c) => { const d = Object.assign({}, c); for (const k of ["y", "y1", "y2"]) if (d[k] != null) d[k] = -d[k]; return d; });
      const loops = flatten(path, map, turn, 1).filter((L) => L.pts.length > 2).map((L) => toC(L.pts));
      if (!loops.length) continue;
      const u = q.gl.unicode; letters.push({ ch: u ? String.fromCodePoint(u) : q.gl.name || "", line: li, paths: union(loops) });
    }
  });
  return { letters, missing: [...missing] };
}

/* ---------- SVG ---------- */
const NAMED = { black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500", purple: "#800080", pink: "#ffc0cb", gray: "#808080", grey: "#808080", silver: "#c0c0c0", gold: "#ffd700", navy: "#000080", teal: "#008080", maroon: "#800000", lime: "#00ff00", aqua: "#00ffff", cyan: "#00ffff", magenta: "#ff00ff", fuchsia: "#ff00ff", olive: "#808000", brown: "#a52a2a", coral: "#ff7f50", crimson: "#dc143c", indigo: "#4b0082", violet: "#ee82ee", tomato: "#ff6347", turquoise: "#40e0d0", darkblue: "#00008b", darkgreen: "#006400", darkred: "#8b0000", lightgray: "#d3d3d3", lightgrey: "#d3d3d3", darkgray: "#a9a9a9", darkgrey: "#a9a9a9", dimgray: "#696969", whitesmoke: "#f5f5f5", beige: "#f5f5dc", ivory: "#fffff0", khaki: "#f0e68c", salmon: "#fa8072", skyblue: "#87ceeb", steelblue: "#4682b4", royalblue: "#4169e1", dodgerblue: "#1e90ff" };
const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
function colour(s) {   // -> "#rrggbb", "none" or null (not understood)
  s = String(s).trim().toLowerCase(); let m;
  if (s === "none" || s === "transparent") return "none"; if (NAMED[s]) return NAMED[s];
  if ((m = /^#([0-9a-f]{3,8})$/.exec(s))) { const h = m[1]; if (h.length === 3 || h.length === 4) return "#" + [0, 1, 2].map((i) => h[i] + h[i]).join(""); if (h.length === 6 || h.length === 8) return "#" + h.slice(0, 6); return null; }
  if ((m = /^rgba?\(([^)]*)\)$/.exec(s))) { const p = m[1].split(/[\s,/]+/).filter(Boolean); if (p.length < 3) return null; if (p[3] != null && parseFloat(p[3]) === 0) return "none"; return "#" + p.slice(0, 3).map((v) => hex2(v.endsWith("%") ? parseFloat(v) * 2.55 : parseFloat(v))).join(""); }
  if ((m = /^hsla?\(([^)]*)\)$/.exec(s))) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat), S = p[1] / 100, L = p[2] / 100, f = (n) => { const k = (n + p[0] / 30) % 12; return L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return "#" + [f(0), f(8), f(4)].map((v) => hex2(v * 255)).join(""); }
  return null;
}
const unescape = (s) => s.replace(/&(#x?[0-9a-f]+|lt|gt|amp|quot|apos);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(Math.min(0x10ffff, e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) || 32) : { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }[e.toLowerCase()]));
function xml(text) {   // a small reader: elements, attributes and the text inside <style>
  text = text.replace(/<!--[\s\S]*?-->/g, "").replace(/<\?[\s\S]*?\?>/g, "");
  const ent = {}; text = text.replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/i, (m) => { m.replace(/<!ENTITY\s+([\w.-]+)\s+"([^"]*)"/g, (_, k, v) => { ent[k] = v; }); return ""; });
  text = text.replace(/&([\w.-]+);/g, (m, k) => (Object.prototype.hasOwnProperty.call(ent, k) ? ent[k] : m));
  const root = { tag: "", at: {}, kids: [], text: "" }, stack = [root], re = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+)/g; let m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[1] != null || m[6] != null) { top.text += m[1] != null ? m[1] : m[6]; continue; }
    const name = m[3].replace(/^svg:/, "");
    if (m[2]) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === name) { stack.length = i; break; } continue; }
    const e = { tag: name, at: {}, kids: [], text: "" }; m[4].replace(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_, k, a, b) => { e.at[k] = unescape(a != null ? a : b); });
    top.kids.push(e); if (!m[5]) stack.push(e);
  }
  return root;
}
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const nums = (s) => (String(s || "").match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
function transform(s) {
  let M = [1, 0, 0, 1, 0, 0]; const re = /(\w+)\s*\(([^)]*)\)/g; let m;
  while ((m = re.exec(s || ""))) { const v = nums(m[2]), r = (v[0] || 0) * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
    if (m[1] === "matrix" && v.length === 6) M = mul(M, v); else if (m[1] === "translate") M = mul(M, [1, 0, 0, 1, v[0] || 0, v[1] || 0]); else if (m[1] === "scale") M = mul(M, [v[0], 0, 0, v[1] == null ? v[0] : v[1], 0, 0]);
    else if (m[1] === "rotate") { const [x, y] = [v[1] || 0, v[2] || 0]; M = mul(mul(mul(M, [1, 0, 0, 1, x, y]), [c, n, -n, c, 0, 0]), [1, 0, 0, 1, -x, -y]); }
    else if (m[1] === "skewX") M = mul(M, [1, 0, Math.tan(r), 1, 0, 0]); else if (m[1] === "skewY") M = mul(M, [1, Math.tan(r), 0, 1, 0, 0]); }
  return M;
}
// an elliptical arc as cubic curves
function arcTo(out, x1, y1, rx, ry, rot, large, sweep, x, y) {
  rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry || (x1 === x && y1 === y)) { out.push({ type: "L", x, y }); return; }
  const f = rot * Math.PI / 180, c = Math.cos(f), s = Math.sin(f), dx = (x1 - x) / 2, dy = (y1 - y) / 2, u = c * dx + s * dy, v = -s * dx + c * dy, l = (u * u) / (rx * rx) + (v * v) / (ry * ry);
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
  const q = rx * rx * v * v + ry * ry * u * u, k = (!!large === !!sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - q) / q)), cu = k * rx * v / ry, cv = -k * ry * u / rx, cx = c * cu - s * cv + (x1 + x) / 2, cy = s * cu + c * cv + (y1 + y) / 2;
  const a0 = Math.atan2((v - cv) / ry, (u - cu) / rx); let da = Math.atan2((-v - cv) / ry, (-u - cu) / rx) - a0; if (sweep && da < 0) da += TAU; if (!sweep && da > 0) da -= TAU;
  const n = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-9)), h = da / n, t = 4 / 3 * Math.tan(h / 4), P = (e, g) => [cx + rx * e * c - ry * g * s, cy + rx * e * s + ry * g * c];
  for (let i = 0; i < n; i++) { const a = a0 + i * h, b = a + h, A = P(Math.cos(a) - t * Math.sin(a), Math.sin(a) + t * Math.cos(a)), B = P(Math.cos(b) + t * Math.sin(b), Math.sin(b) - t * Math.cos(b)), E = i === n - 1 ? [x, y] : P(Math.cos(b), Math.sin(b)); out.push({ type: "C", x1: A[0], y1: A[1], x2: B[0], y2: B[1], x: E[0], y: E[1] }); }
}
function pathData(d) {   // SVG path text -> absolute M L Q C Z
  const out = [], tk = String(d || "").match(/[a-df-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [], N = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, prev = "";
  while (i < tk.length) {
    if (/^[a-z]$/i.test(tk[i])) { cmd = tk[i++]; if (!(cmd.toUpperCase() in N)) break; } else if (!cmd || /z/i.test(cmd)) break;
    const U = cmd.toUpperCase(), rel = cmd !== U, a = [];
    if (U === "A") { for (let k = 0; k < 7 && i < tk.length; k++) { if ((k === 3 || k === 4) && /^[01]./.test(tk[i])) { a.push(+tk[i][0]); tk[i] = tk[i].slice(1); } else a.push(+tk[i++]); } }   // flags may be written without gaps: "0 01.5.5"
    else for (let k = 0; k < N[U] && i < tk.length; k++) a.push(+tk[i++]);
    if (a.length < N[U] || a.some((v) => !isFinite(v))) break;
    const X = rel ? x : 0, Y = rel ? y : 0;
    if (U === "M") { x = sx = X + a[0]; y = sy = Y + a[1]; out.push({ type: "M", x, y }); cmd = rel ? "l" : "L"; }
    else if (U === "L") { x = X + a[0]; y = Y + a[1]; out.push({ type: "L", x, y }); } else if (U === "H") { x = X + a[0]; out.push({ type: "L", x, y }); } else if (U === "V") { y = Y + a[0]; out.push({ type: "L", x, y }); }
    else if (U === "C" || U === "S") { const s = U === "S", x1 = s ? (/[CS]/.test(prev) ? 2 * x - px : x) : X + a[0], y1 = s ? (/[CS]/.test(prev) ? 2 * y - py : y) : Y + a[1], o = s ? 0 : 2; px = X + a[o]; py = Y + a[o + 1]; x = X + a[o + 2]; y = Y + a[o + 3]; out.push({ type: "C", x1, y1, x2: px, y2: py, x, y }); }
    else if (U === "Q" || U === "T") { if (U === "T") { px = /[QT]/.test(prev) ? 2 * x - px : x; py = /[QT]/.test(prev) ? 2 * y - py : y; } else { px = X + a[0]; py = Y + a[1]; } const o = U === "T" ? 0 : 2; x = X + a[o]; y = Y + a[o + 1]; out.push({ type: "Q", x1: px, y1: py, x, y }); }
    else if (U === "A") { const ex = X + a[5], ey = Y + a[6]; arcTo(out, x, y, a[0], a[1], a[2], a[3], a[4], ex, ey); x = ex; y = ey; }
    else { out.push({ type: "Z" }); x = sx; y = sy; }
    prev = U;
  }
  return out;
}
function shapeCmds(e, len) {
  const g = (k, axis) => len(e.at[k], axis), o = [];
  const oval = (cx, cy, rx, ry) => { if (!(rx > 0 && ry > 0)) return []; const c = [{ type: "M", x: cx + rx, y: cy }]; arcTo(c, cx + rx, cy, rx, ry, 0, 0, 1, cx - rx, cy); arcTo(c, cx - rx, cy, rx, ry, 0, 0, 1, cx + rx, cy); c.push({ type: "Z" }); return c; };
  if (e.tag === "path") return pathData(e.at.d);
  if (e.tag === "rect") { const x = g("x", 0), y = g("y", 1), w = g("width", 0), h = g("height", 1); if (!(w > 0 && h > 0)) return []; let rx = e.at.rx != null ? g("rx", 0) : e.at.ry != null ? g("ry", 1) : 0, ry = e.at.ry != null ? g("ry", 1) : rx; rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
    if (!(rx > 0 && ry > 0)) return pathData(`M${x} ${y}h${w}v${h}h${-w}z`); return pathData(`M${x + rx} ${y}h${w - 2 * rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h - 2 * ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${2 * rx - w}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}v${2 * ry - h}a${rx} ${ry} 0 0 1 ${rx} ${-ry}z`); }
  if (e.tag === "circle") return oval(g("cx", 0), g("cy", 1), g("r", 2), g("r", 2));
  if (e.tag === "ellipse") return oval(g("cx", 0), g("cy", 1), g("rx", 0), g("ry", 1));
  if (e.tag === "line") return [{ type: "M", x: g("x1", 0), y: g("y1", 1) }, { type: "L", x: g("x2", 0), y: g("y2", 1) }];
  const p = nums(e.at.points); for (let i = 0; i + 1 < p.length; i += 2) o.push({ type: i ? "L" : "M", x: p[i], y: p[i + 1] }); if (e.tag === "polygon" && o.length) o.push({ type: "Z" }); return o;
}
const DRAWN = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]), INHERIT = ["fill", "stroke", "stroke-width", "stroke-linejoin", "stroke-linecap", "stroke-miterlimit", "fill-rule", "color", "visibility"];
// -> { items: [{ colour, paths }] bottom to top, notes: [plain-words messages] }
// o: quality, background ("Auto" drops a plain backing rectangle, "Keep")
function readSVG(text, o) {
  o = o || {}; const root = xml(String(text)), svg = root.kids.find((e) => e.tag === "svg"); if (!svg) throw new Error("This file isn't an SVG logo.");
  const ids = {}, rules = [], notes = new Set(), items = [];
  (function walk(e) { if (e.at.id && !ids[e.at.id]) ids[e.at.id] = e; if (e.tag === "style") e.text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/([^{}]+)\{([^{}]*)\}/g, (_, sel, body) => { sel.split(",").forEach((s) => { s = s.trim(); if (/^[.#]?[\w-]+$/.test(s)) rules.push([s, decl(body)]); }); }); e.kids.forEach(walk); })(svg);
  function decl(s) { const d = {}; String(s || "").split(";").forEach((p) => { const i = p.indexOf(":"); if (i > 0) d[p.slice(0, i).trim()] = p.slice(i + 1).replace("!important", "").trim(); }); return d; }
  const own = (e) => { const s = Object.assign({}, e.at), cl = (e.at.class || "").split(/\s+/); for (const pre of ["", ".", "#"]) for (const [sel, d] of rules) if (pre ? sel[0] === pre && (pre === "." ? cl.includes(sel.slice(1)) : e.at.id === sel.slice(1)) : sel === e.tag) Object.assign(s, d); return Object.assign(s, decl(e.at.style)); };
  const vb = nums(svg.at.viewBox), page = vb.length === 4 && vb[2] > 0 && vb[3] > 0 ? vb : [0, 0, parseFloat(svg.at.width) || 100, parseFloat(svg.at.height) || 100], diag = Math.hypot(page[2], page[3]) / Math.SQRT2;
  const len = (v, axis) => { const n = parseFloat(v); if (!isFinite(n)) return 0; const u = /[a-z%]+$/i.exec(String(v).trim()); if (!u) return n; return n * ({ "%": (axis === 0 ? page[2] : axis === 1 ? page[3] : diag) / 100, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 4 / 3, pc: 16, em: 16, rem: 16 }[u[0].toLowerCase()] || 1); };
  const paint = (v, st, depth) => { v = String(v == null ? "" : v).trim(); if (/^currentcolor$/i.test(v)) return colour(st.color || "#000000") || "#000000"; const m = /^url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(v);
    if (m) { let g = ids[m[1]], hops = 0; while (g && !g.kids.some((k) => k.tag === "stop") && hops++ < 8) g = ids[String(g.at["xlink:href"] || g.at.href || "").replace("#", "")]; const cs = g ? g.kids.filter((k) => k.tag === "stop").map((k) => colour(own(k)["stop-color"] || "#000000")).filter((c) => c && c !== "none") : [];
      if (!cs.length) { notes.add("A pattern fill was replaced with grey."); return "#808080"; } notes.add("Gradients become one flat colour."); return "#" + [1, 3, 5].map((i) => hex2(cs.reduce((s, c) => s + parseInt(c.slice(i, i + 2), 16), 0) / cs.length)).join(""); }
    const c = colour(v); if (c) return c; notes.add("A colour wasn't recognised, so it was replaced with grey."); return "#808080"; };
  const S0 = 1000 / Math.max(page[2], page[3]), unit0 = 1000, turn = TURN[o.quality] || TURN.Normal; let count = 0;
  const intC = (L) => L.map((p) => ({ X: Math.round(p[0] * 1e4), Y: Math.round(p[1] * 1e4) }));   // 1000 across, four decimals, until the final size is known
  (function draw(e, M, inh, depth) {
    if (depth > 40 || ++count > 60000) return; const s = own(e), st = Object.assign({}, inh); for (const k of INHERIT) if (s[k] != null && s[k] !== "inherit") st[k] = s[k];
    if (s.display === "none" || parseFloat(s.opacity) === 0) return;
    if (["defs", "symbol", "clipPath", "mask", "pattern", "marker", "style", "title", "desc", "metadata", "linearGradient", "radialGradient", "filter", "foreignObject"].includes(e.tag) && !(e.tag === "symbol" && inh._use)) return;
    if (e.tag === "text") { notes.add("Live text in the logo was skipped. Convert it to outlines first."); return; }
    if (e.tag === "image") { notes.add("A picture inside the logo was skipped. Only vector shapes work."); return; }
    if (s["clip-path"] && s["clip-path"] !== "none" || s.mask && s.mask !== "none") notes.add("Clipping masks are ignored, so hidden parts may show.");
    if (s.transform) M = mul(M, transform(s.transform));
    if (e.tag === "use") { const r = ids[String(e.at["xlink:href"] || e.at.href || "").replace("#", "")]; if (r) draw(r, mul(M, [1, 0, 0, 1, len(e.at.x, 0), len(e.at.y, 1)]), Object.assign({}, st, { _use: true }), depth + 1); return; }
    if (!DRAWN.has(e.tag)) { const k = Object.assign({}, st); delete k._use; e.kids.forEach((c) => draw(c, M, k, depth + 1)); return; }
    if (st.visibility === "hidden" || st.visibility === "collapse") return;
    const cmds = shapeCmds(e, len); if (!cmds.length) return;
    const f = (x, y) => [M[0] * x + M[2] * y + M[4], -(M[1] * x + M[3] * y + M[5])], loops = flatten(cmds, f, turn, unit0), fill = st.fill == null ? "#000000" : paint(st.fill, st), stroke = st.stroke == null ? "none" : paint(st.stroke, st);
    if (fill !== "none" && parseFloat(s["fill-opacity"]) !== 0) { const p = union(loops.filter((L) => L.pts.length > 2).map((L) => intC(L.pts)), st["fill-rule"] === "evenodd" ? "evenodd" : "nonzero"); if (p.length) items.push({ colour: fill, paths: p, rect: e.tag === "rect" || p.length === 1 && p[0].length === 4 }); }
    const w = (st["stroke-width"] == null ? 1 : len(st["stroke-width"], 2)) * Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2]));
    if (stroke !== "none" && w > 0 && parseFloat(s["stroke-opacity"]) !== 0) {
      const J = { round: C.JoinType.jtRound, bevel: C.JoinType.jtSquare }[st["stroke-linejoin"]], cap = { round: C.EndType.etOpenRound, square: C.EndType.etOpenSquare }[st["stroke-linecap"]], off = new C.ClipperOffset(parseFloat(st["stroke-miterlimit"]) || 4, 2 * 1e3), out = [];
      for (const L of loops) if (L.pts.length > 1) off.AddPath(intC(L.pts), J == null ? C.JoinType.jtMiter : J, L.closed ? C.EndType.etClosedLine : cap == null ? C.EndType.etOpenButt : cap);
      off.Execute(out, w / 2 * 1e4); if (out.length) items.push({ colour: stroke, paths: union(out) });
    }
    if (st["stroke-dasharray"]) notes.add("Dashed lines become solid lines.");
  })(svg, [S0, 0, 0, S0, -page[0] * S0, -page[1] * S0], {}, 0);
  if (!items.length) throw new Error(notes.size ? [...notes].join(" ") : "There are no shapes in this logo.");
  const box = (list) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const it of list) for (const p of it.paths) for (const q of p) { if (q.X < b[0]) b[0] = q.X; if (q.Y < b[1]) b[1] = q.Y; if (q.X > b[2]) b[2] = q.X; if (q.Y > b[3]) b[3] = q.Y; } return b; };
  if (o.background !== "Keep" && items.length > 1 && items[0].rect) {   // the artboard's own backing
    const b = box([items[0]]), pw = page[2] * S0 * 1e4, ph = page[3] * S0 * 1e4; if (b[0] <= pw * 0.01 && b[2] >= pw * 0.99 && b[3] >= -ph * 0.01 && b[1] <= -ph * 0.99) { items.shift(); notes.add("The backing rectangle was left out."); }
  }
  const b = box(items), k = K / Math.max(1, Math.min(b[2] - b[0], b[3] - b[1])), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  if (Math.max(b[2] - b[0], b[3] - b[1]) * k > 200 * K) throw new Error("This logo is only a thin line, too narrow to build.");
  for (const it of items) { it.paths = it.paths.map((p) => p.map((q) => ({ X: Math.round((q.X - cx) * k), Y: Math.round((q.Y - cy) * k) }))); delete it.rect; }
  return { items, notes: [...notes], apart: svg.at["data-traced"] === "1" };   // apart: a traced picture (trace.js), whose areas never overlap
}
// What you see from the front: upper shapes cut their outline out of the ones below, so nothing overlaps.
// apart: they don't overlap already, so there is nothing to cut
// merge: join visible parts that share a colour; skip: colours to leave out (their area stays open)
function flattenItems(items, merge, skip, apart) {
  const drop = new Set((skip || []).map((c) => colour(c))), out = []; let above = [];
  if (apart) return items.filter((it) => !drop.has(it.colour)).map((it, i) => ({ colour: it.colour, layer: merge ? 0 : i, paths: it.paths }));
  for (let i = items.length - 1; i >= 0; i--) { const it = items[i], seen = minus(it.paths, above); if (seen.length && !drop.has(it.colour)) out.unshift({ colour: it.colour, layer: i, paths: seen }); if (i) above = union(above.concat(it.paths)); }
  if (merge) { const by = new Map(); for (const it of out) { const g = by.get(it.colour); if (g) g.paths = g.paths.concat(it.paths); else by.set(it.colour, it); } return [...by.values()].map((g) => Object.assign(g, { layer: 0, paths: union(g.paths) })); }
  out.forEach((it, i) => { it.layer = i; }); return out;
}

module.exports = { readFont, fontCount, textPaths, readSVG, flattenItems, shapes, union, minus, grow, colour, pathData, TURN };
