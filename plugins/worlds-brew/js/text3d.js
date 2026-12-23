"use strict";
// Pixel Scape 3D text and logos: words in any font, or an SVG logo, as a bevelled model for the scene.
//
//   const T = require("./text3d.js");
//   const face = T.readFont(bytes);                                     // .ttf .otf .woff .ttc
//   const r = T.build({ kind: "text", text: "LAB" }, face);             // or T.build({ kind: "logo", svg: "<svg ..." })
//   const o = S.meshObj(r.model, 0, 0, 2 * r.half, "Gold"); T.attach(o, r);   // o.text holds the settings; 2 = metres per font size
//   T.refit(o, T.build(Object.assign({}, o.text, { text: "NEW" }), face));    // change the words: same letter size, same baseline height
//
// r.model is a models.js mesh. model.part has one number per triangle: 0 face, 1 bevel, 2 side, 3 back.
// r.letters (setting letters: true) has every letter as its own model with its place inside the whole, for animation.
const K = require("./skeleton.js"), O = require("./outline.js"), { finishMesh } = require("./models.js");
const BEVELS = ["None", ...Object.keys(K.PROFILES), "Chisel"], PARTS = ["Face", "Bevel", "Side", "Back"];
// sizes are fractions of the font size (text) or of the logo's shorter side
const DEFAULTS = {
  v: 1, kind: "text", text: "LAB", svg: "", name: "", font: null,                  // font: whatever the app needs to find the file again
  align: "Center", tracking: 0, leading: 1.1, arc: 0, kerning: true, weight: 0,    // tracking: 1/1000 of the size; arc: degrees; weight: thicker + / thinner -
  depth: 0.25, bevel: "Round", bevelSize: 0.03, bevelHeight: 0.03, backBevel: false, quality: "Normal",
  colours: { face: null, bevel: null, side: null, back: null },                    // "#rrggbb"; all empty = the object's own material colour
  logoColours: true, raise: 0, skip: [], background: "Auto",                       // logos: keep the file's colours; lift each layer by raise; colours to leave out
  letters: false,
};
const STEPS = { Draft: 3, Normal: 6, High: 10 };
// ready-made edges, for a row of buttons
const LOOKS = {
  Block: { bevel: "None", depth: 0.3 },
  Soft: { bevel: "Round", bevelSize: 0.03, bevelHeight: 0.03, depth: 0.25 },
  "Cut metal": { bevel: "Flat", bevelSize: 0.022, bevelHeight: 0.022, depth: 0.22 },
  Chiselled: { bevel: "Chisel", bevelHeight: 0.12, depth: 0.2 },
  Framed: { bevel: "Rim", bevelSize: 0.05, bevelHeight: 0.035, depth: 0.22 },
  Stepped: { bevel: "Step", bevelSize: 0.04, bevelHeight: 0.05, depth: 0.25 },
  Pillow: { bevel: "Round", bevelSize: 0.09, bevelHeight: 0.07, depth: 0.2, backBevel: true },
  Badge: { bevel: "Cove", bevelSize: 0.03, bevelHeight: 0.03, depth: 0.08 },
};
const num = (v, d, lo, hi) => { v = typeof v === "number" && isFinite(v) ? v : d; return Math.max(lo, Math.min(hi, v)); };
function settings(s) {   // fills gaps and keeps every value in range, so old or hand-made settings are safe
  const D = DEFAULTS, o = Object.assign({}, D, s), c = Object.assign({}, D.colours, o.colours), one = (v, list, d) => (list.includes(v) ? v : d);
  Object.assign(o, { kind: o.kind === "logo" ? "logo" : "text", text: String(o.text == null ? "" : o.text).slice(0, 2000), align: one(o.align, ["Left", "Center", "Right"], D.align), bevel: one(o.bevel, BEVELS, D.bevel), quality: one(o.quality, Object.keys(STEPS), D.quality),
    tracking: num(o.tracking, 0, -300, 2000), leading: num(o.leading, D.leading, 0.3, 5), arc: num(o.arc, 0, -340, 340), weight: num(o.weight, 0, -0.1, 0.2), depth: num(o.depth, D.depth, 0.001, 20), bevelSize: num(o.bevelSize, D.bevelSize, 0, 2), bevelHeight: num(o.bevelHeight, D.bevelHeight, 0, 10), raise: num(o.raise, 0, 0, 2),
    skip: Array.isArray(o.skip) ? o.skip : [], colours: {} });
  for (const k in D.colours) { const q = c[k] ? O.colour(c[k]) : null; o.colours[k] = q && q !== "none" ? q : null; }
  return o;
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), dim = (c, k) => c.map((v) => Math.round(v * k));

// Give points their own copy at hard edges, so smooth shading rounds the curves and keeps the edges crisp.
const CREASE = Math.cos(34 * Math.PI / 180);
function harden(P, T, part) {
  const n = T.length / 3, N = [], edges = new Map(), up = Int32Array.from(T, (_, i) => i), np = P.length;
  const root = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, join = (a, b) => { a = root(a); b = root(b); if (a !== b) up[b] = a; };
  for (let t = 0; t < n; t++) { const a = P[T[t * 3]], b = P[T[t * 3 + 1]], c = P[T[t * 3 + 2]], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z), long = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz); N.push(l > long * 1e-7 ? [x / l, y / l, z / l] : null); }
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) edges.set(T[t * 3 + k] * np + T[t * 3 + (k + 1) % 3], t * 3 + k);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const i = t * 3 + k, j = t * 3 + (k + 1) % 3, e = edges.get(T[j] * np + T[i]); if (e == null || e < i) continue;
    const q = Math.floor(e / 3), a = N[t], b = N[q], pa = part[t], pb = part[q], flat = (p) => p === 0 || p === 3; if (!a || !b) continue;
    if (pa !== pb && (flat(pa) || flat(pb))) continue;
    if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < CREASE) continue;
    const e2 = q * 3 + (e % 3 + 1) % 3; join(i, e2); join(j, e);
  }
  const id = new Map(), out = [], F = new Array(T.length); for (let i = 0; i < T.length; i++) { const r = root(i); let v = id.get(r); if (v == null) { v = out.length / 3; id.set(r, v); const p = P[T[i]]; out.push(p[0], p[1], p[2]); } F[i] = v; }
  return { P: out, F, N };
}
function toModel(name, bits, box) {   // bits: [{ s: solid, colours: [face, bevel, side, back] | null }]
  const P = [], I = [], TC = [], UV = [], part = [], k = 1 / Math.max(box[2] - box[0], box[3] - box[1], 1e-9), tint = bits.some((b) => b.colours);
  for (const b of bits) {
    const h = harden(b.s.P, b.s.T, b.s.part), base = P.length / 3; for (const v of h.P) P.push(v); for (const i of h.F) I.push(base + i);
    for (let t = 0; t < b.s.part.length; t++) {
      const p = b.s.part[t], n = h.N[t] || [0, 0, 1]; part.push(p); if (tint) TC.push(...(b.colours ? b.colours[p] : [200, 200, 200]));
      for (let j = 0; j < 3; j++) { const q = b.s.P[b.s.T[t * 3 + j]]; if (p !== 2) UV.push((q[0] - box[0]) * k, (q[1] - box[1]) * k); else if (Math.abs(n[0]) > Math.abs(n[1])) UV.push(q[2] * k + 0.5, (q[1] - box[1]) * k); else UV.push((q[0] - box[0]) * k, q[2] * k + 0.5); }
    }
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < mn[a]) mn[a] = P[i]; if (P[i] > mx[a]) mx[a] = P[i]; }
  const model = finishMesh(name, P, I, tint ? TC : null, UV); model.part = Uint8Array.from(part);
  return { model, c: [0, 1, 2].map((i) => (mn[i] + mx[i]) / 2), size: [0, 1, 2].map((i) => mx[i] - mn[i]), half: Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1 };
}

// s: settings; face: from readFont (text only)
// -> { model, half, size: [w, h, d], settings, letters, notes: [plain-words messages] }   half: scale the object by this x metres per font size
function build(s, face) {
  const o = settings(s), notes = []; let groups, gap = 0;
  if (o.kind === "logo") {
    const r = O.readSVG(o.svg, o), keep = o.logoColours !== false; notes.push(...r.notes); if (r.apart) gap = 4e-4;   // a hair between neighbours: walls never share a place, and corners that only touch come apart
    const items = O.flattenItems(r.items, !o.raise && !o.letters, o.skip, r.apart); if (!items.length) throw new Error("Every colour in this logo is switched off.");
    groups = items.map((it, i) => ({ ch: "Layer " + (i + 1), line: 0, layer: it.layer, colour: keep ? it.colour : null, paths: it.paths }));
    if (!keep && !o.raise && !o.letters) groups = [{ ch: "Logo", line: 0, layer: 0, colour: null, paths: O.union(groups.flatMap((g) => g.paths)) }];
  } else {
    if (!face) throw new Error("Choose a font first."); if (!o.text.trim()) throw new Error("Type some words first.");
    const r = O.textPaths(face, o); if (r.missing.length) notes.push("This font has no " + r.missing.slice(0, 12).join(" ") + (r.missing.length > 12 ? " ..." : "") + ".");
    if (!r.letters.length) throw new Error("This font has none of these letters.");
    // letters that touch (script fonts, tight spacing) become one piece, unless each letter is wanted on its own
    groups = o.letters ? r.letters.map((l) => ({ ch: l.ch, line: l.line, layer: 0, colour: null, paths: l.paths })) : [{ ch: o.text, line: 0, layer: 0, colour: null, paths: O.union(r.letters.flatMap((l) => l.paths)) }];
  }
  let lost = false; const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const g of groups) { g.shapes = O.shapes(O.grow(g.paths, o.weight - gap)); if (!g.shapes.length) lost = true; for (const sh of g.shapes) for (const p of sh[0]) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); } }
  groups = groups.filter((g) => g.shapes.length); if (!groups.length) throw new Error("Nothing is left at this weight. Make it thicker."); if (lost) notes.push("Some thin parts disappeared at this weight.");
  let slope = 0; if (o.bevel === "Chisel") { let deep = 0; for (const g of groups) for (const sh of g.shapes) deep = Math.max(deep, K.deepest(sh)); slope = deep ? Math.min(o.bevelHeight, o.depth * (o.backBevel ? 0.499 : 0.98)) / deep : 0; }
  let short = false; const c = o.colours, any = c.face || c.bevel || c.side || c.back, grey = [200, 200, 200];
  for (const g of groups) {
    const depth = o.depth * (1 + g.layer * o.raise), lift = (depth - o.depth) / 2, tri = [];
    const own = g.colour ? rgb(g.colour) : null, fc = c.face ? rgb(c.face) : own || grey, colours = any || own ? [fc, c.bevel ? rgb(c.bevel) : fc, c.side ? rgb(c.side) : own ? dim(fc, 0.6) : fc, c.back ? rgb(c.back) : fc] : null;
    for (const sh of g.shapes) { const r = K.solid(sh, { depth, slope, backBevel: !!o.backBevel, bevel: { profile: o.bevel, size: o.bevelSize, height: o.bevelHeight, steps: STEPS[o.quality] } }); if (r.limited) short = true; if (lift) for (const p of r.P) p[2] += lift; tri.push({ s: r, colours }); }
    g.bits = tri;
  }
  if (short) notes.push("The bevel was made smaller on a very detailed part.");
  const name = o.name || (o.kind === "logo" ? "Logo" : o.text.trim().split("\n")[0].slice(0, 40)), all = toModel(name, groups.flatMap((g) => g.bits), box);
  // a letter's x, y, z and s are fractions of the whole: put it at S * (x, y, z) from the object's centre with scale S * s, S being the object's own scale
  const letters = o.letters ? groups.map((g, i) => { const m = toModel(g.ch, g.bits, box); return { ch: g.ch, line: g.line, index: i, model: m.model, x: (m.c[0] - all.c[0]) / all.half, y: (m.c[1] - all.c[1]) / all.half, z: (m.c[2] - all.c[2]) / all.half, s: m.half / all.half }; }) : null;
  return { model: all.model, half: all.half, size: all.size, low: all.c[1] - all.size[1] / 2, settings: o, letters, notes };
}
// keep the settings on the scene object as plain data, next to what refit needs
function attach(obj, r) { obj.text = Object.assign({}, r.settings, { half: r.half, low: r.low }); return obj; }
// swap in a rebuilt model without the letters changing size or the baseline moving
function refit(obj, r) {
  const t = obj.text || {}, unit = obj.s / (t.half || r.half), sy = (obj.sy || 1) * unit, base = obj.y - obj.mesh.hy * obj.s * (obj.sy || 1) - (t.low == null ? r.low : t.low) * sy;
  obj.mesh = r.model; obj.s = unit * r.half; obj.y = base + r.low * sy + r.model.hy * obj.s * (obj.sy || 1); return attach(obj, r);
}
// the colours of a logo, for the switches that leave some out: [{ colour, area }], largest first
function logoColours(svg) { const by = new Map(), r = O.readSVG(svg, { background: "Keep", quality: "Draft" }); for (const it of O.flattenItems(r.items, true, null, r.apart)) { let a = 0; for (const sh of O.shapes(it.paths)) for (const L of sh) a += K.area2(L); by.set(it.colour, a); } return [...by].map(([colour, area]) => ({ colour, area })).sort((p, q) => q.area - p.area); }

module.exports = { DEFAULTS, BEVELS, PARTS, LOOKS, settings, build, attach, refit, logoColours, readFont: O.readFont, fontCount: O.fontCount };
