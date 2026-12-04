"use strict";
// Font Remix: the 12 recipe edits. A recipe is { edits: [{ op, ...params }], strength: 0-100, seed }.
// Edits run in list order on one glyph at a time. Affine edits keep the original curves; shape edits work on
// polygons (Clipper) and the result is fitted back to curves at the end.
const G = require("./geom.js");

// params: [key, label, min, max, default, help, scales?]  scales = multiplied by recipe strength
const EDITS = [
  { op: "weight", name: "Weight", help: "Thicker or thinner strokes.", params: [["amount", "Amount", -100, 100, 40, "Plus makes strokes heavier, minus makes them lighter.", true]] },
  { op: "width", name: "Width", help: "Condensed or extended letters.", params: [["amount", "Amount", -50, 100, -20, "Minus condenses, plus extends (percent).", true]] },
  { op: "slant", name: "Slant", help: "Oblique angle.", params: [["angle", "Angle", -20, 20, 10, "Degrees; plus leans right.", true]] },
  { op: "proportions", name: "Proportions", help: "Taller or shorter lowercase.", params: [["xheight", "x-height", -30, 30, 10, "Percent change to the x-height; cap height stays.", true]] },
  { op: "round", name: "Round", help: "Rounds corners, terminals and joins.", params: [["radius", "Radius", 0, 100, 50, "How round the corners get.", true]] },
  { op: "sharpen", name: "Sharpen", help: "Cuts corners into chamfers.", params: [["amount", "Cut", 0, 100, 50, "Size of the corner cuts.", true]] },
  { op: "stencil", name: "Stencil", help: "Bridges cut through each closed letter.", params: [["gap", "Gap", 0, 100, 50, "Width of the bridges.", true]] },
  { op: "inline", name: "Inline", help: "A carved line inside each stroke.", params: [["width", "Line", 0, 100, 40, "Width of the carved line.", true]] },
  { op: "outline", name: "Outline", help: "Hollow letters.", params: [["width", "Line", 0, 100, 40, "Width of the outline.", true]] },
  { op: "shadow", name: "Shadow", help: "A shadow merged into each glyph.", params: [["distance", "Distance", 0, 100, 50, "How far the shadow sits.", true], ["angle", "Angle", 0, 360, 315, "Direction of the shadow, degrees (315 = down right).", false], ["extrude", "Extrude", 0, 1, 0, "0 = drop shadow, 1 = solid 3D extrusion.", false]] },
  { op: "distress", name: "Distress", help: "Rough edges, nicks and wobble.", params: [["amount", "Amount", 0, 100, 50, "How worn the letters look.", true], ["wobble", "Wobble", 0, 100, 30, "Hand-made waviness of the edges.", true]] },
  { op: "pixel", name: "Pixel", help: "Snaps outlines to a pixel grid.", params: [["cells", "Grid", 6, 48, 14, "Pixels from baseline to cap height.", false]] }
];
const BY = Object.fromEntries(EDITS.map((e) => [e.op, e]));

function defaults(op) { const e = BY[op], o = { op }; for (const p of e.params) o[p[0]] = p[4]; return o; }
// clamp + fill defaults; unknown ops dropped
function normalize(recipe) {
  const r = { strength: clamp(num(recipe && recipe.strength, 100), 0, 100), seed: (num(recipe && recipe.seed, 7) | 0) >>> 0, edits: [] };
  for (const e of (recipe && recipe.edits) || []) {
    if (!e || !BY[e.op]) continue;
    const o = defaults(e.op);
    for (const p of BY[e.op].params) o[p[0]] = clamp(num(e[p[0]], p[4]), p[2], p[3]);
    r.edits.push(o);
  }
  return r;
}
const num = (v, d) => (typeof v === "number" && isFinite(v) ? v : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ctx: { upm, xh, cap, index, capLike, half }. Returns { cmds, slant } (slant = total tan, used to keep spacing upright)
// shape state: { cmds } (curves) or { polys } (Clipper polygons); straight = output has only straight lines
function applyGlyph(cmds, recipe, ctx) {
  const s = recipe.strength / 100;
  let st = { cmds, polys: null, straight: false }, slant = 0;
  const U = ctx.upm;
  const polys = () => { if (!st.polys) { st.polys = G.union(G.flatten(st.cmds, U / 2000)); st.cmds = null; } return st.polys; };
  const affine = (f) => {
    if (st.polys) st.polys = st.polys.map((p) => p.map((q) => { const r = f(q.X / G.SCALE, q.Y / G.SCALE); return { X: Math.round(r[0] * G.SCALE), Y: Math.round(r[1] * G.SCALE) }; }));
    else st.cmds = G.mapCommands(st.cmds, f);
  };
  recipe.edits.forEach((e, k) => {
    const v = (key) => { const p = BY[e.op].params.find((x) => x[0] === key); return p[6] ? e[key] * s : e[key]; };
    const rand = rng(recipe.seed * 7919 + ctx.index * 1013 + k * 131);
    switch (e.op) {
      case "width": { const f = 1 + v("amount") / 100; affine((x, y) => [x * f, y]); break; }
      case "slant": { const t = Math.tan(v("angle") * Math.PI / 180); slant += t; affine((x, y) => [x + y * t, y]); break; }
      case "proportions": {
        if (ctx.capLike) break;   // capitals and figures keep their shape; lowercase, punctuation and symbols follow the x-height
        const xh = ctx.xh, cap = Math.max(ctx.cap, xh * 1.05), nx = xh * (1 + v("xheight") / 100);
        affine((x, y) => [x, y <= 0 ? y : y <= xh ? y * nx / xh : y <= cap ? nx + (y - xh) * (cap - nx) / (cap - xh) : y]);
        break;
      }
      case "weight": { const d = v("amount") / 100 * 0.035 * U; if (d) st.polys = G.offset(polys(), d, "round"); break; }
      case "round": {
        const r = v("radius") / 100 * 0.03 * U; if (r < 0.5) break;
        st.polys = G.offset(G.offset(G.offset(polys(), r, "round"), -2 * r, "round"), r, "round"); break;
      }
      case "sharpen": {
        const d = v("amount") / 100 * 0.025 * U; if (d < 0.5) break;
        st.polys = G.offset(G.offset(polys(), -d, "miter"), d, "square"); break;
      }
      case "stencil": {
        const g = (0.012 + v("gap") / 100 * 0.04) * U; if (v("gap") <= 0) break;
        const P = polys(), bb = bboxP(P); if (!bb) break;
        const outerSign = Math.sign(P.reduce((m, p) => (Math.abs(G.area(p)) > Math.abs(m) ? G.area(p) : m), 0));
        const bars = [];
        for (const p of P) if (Math.sign(G.area(p)) === -outerSign) {
          const hb = bboxP([p]), cx = (hb.x0 + hb.x1) / 2;
          bars.push(G.rect(cx - g / 2, bb.y0 - 10, cx + g / 2, bb.y1 + 10));
        }
        if (bars.length) st.polys = G.diff(P, bars); break;
      }
      case "inline": {
        // a carved ring between depth e and e + w from the edge; depths come from the glyph's own typical stroke
        const P = polys(), half = ctx.half || erodeDepth(P, 0.3);   // the font's typical half stroke (one value for every glyph)
        const w = Math.min((0.006 + v("width") / 100 * 0.03) * U, half * 0.45);
        if (w < U * 0.003) break;
        const e = Math.max(half * 0.3, U * 0.004);
        st.polys = G.diff(P, G.diff(G.offset(P, -e, "round"), G.offset(P, -(e + w), "round"))); break;
      }
      case "outline": {
        const w = (0.008 + v("width") / 100 * 0.05) * U, P = polys();
        st.polys = G.diff(P, G.offset(P, -w, "miter")); break;
      }
      case "shadow": {
        const d = v("distance") / 100 * 0.08 * U; if (d < 1) break;
        const a = e.angle * Math.PI / 180, dx = Math.cos(a) * d, dy = Math.sin(a) * d, P = polys(), gap = 0.012 * U;
        let sh;
        if (e.extrude >= 0.5) { const n = Math.max(2, Math.ceil(d / (0.01 * U))), parts = []; for (let i = 1; i <= n; i++) parts.push(...G.translate(P, dx * i / n, dy * i / n)); sh = G.union(parts); }
        else sh = G.translate(P, dx, dy);
        st.polys = G.union(P, G.diff(sh, G.offset(P, gap, "round"))); break;
      }
      case "distress": {
        const amt = v("amount") / 100, wob = v("wobble") / 100; let P = polys();
        if (wob > 0) {
          const amp = wob * 0.012 * U * G.SCALE, fr = 1 / (0.06 * U * G.SCALE), ph = rand() * 1000;
          P = G.union(P.map((p) => densify(p, 0.01 * U * G.SCALE).map((q) => ({
            X: Math.round(q.X + amp * noise(q.X * fr + ph, q.Y * fr)), Y: Math.round(q.Y + amp * noise(q.Y * fr + ph + 50, q.X * fr + 9))
          }))));
        }
        if (amt > 0) {
          const edge = []; for (const p of P) for (const q of p) edge.push(q);
          const count = Math.round(amt * 14), cuts = [];
          for (let i = 0; i < count && edge.length; i++) {
            const q = edge[Math.floor(rand() * edge.length)], r = (0.006 + rand() * 0.018 * amt) * U;
            cuts.push(circle(q.X / G.SCALE + (rand() - 0.5) * r, q.Y / G.SCALE + (rand() - 0.5) * r, r));
          }
          // speckle holes inside the ink
          const bb = bboxP(P);
          if (bb) for (let i = 0; i < Math.round(amt * 10); i++) cuts.push(circle(bb.x0 + rand() * (bb.x1 - bb.x0), bb.y0 + rand() * (bb.y1 - bb.y0), (0.003 + rand() * 0.006) * U));
          P = G.diff(P, cuts);
        }
        st.polys = P; break;
      }
      case "pixel": {
        const P = polys(), cell = Math.max(ctx.cap, 1) / e.cells, bb = bboxP(P); if (!bb) break;
        const rects = [], c = new Set();
        const i0 = Math.floor(bb.x0 / cell), i1 = Math.ceil(bb.x1 / cell), j0 = Math.floor(bb.y0 / cell), j1 = Math.ceil(bb.y1 / cell);
        for (let j = j0; j < j1; j++) {
          let run = null;
          for (let i = i0; i <= i1; i++) {
            const on = i < i1 && inside(P, (i + 0.5) * cell, (j + 0.5) * cell);
            if (on && run === null) run = i;
            if (!on && run !== null) { rects.push(G.rect(run * cell, j * cell, i * cell, (j + 1) * cell)); run = null; }
          }
        }
        void c;
        st.polys = G.union(rects); st.straight = true; break;
      }
    }
  });
  if (st.polys) return { cmds: G.toCommands(st.polys, { tol: U / 1300, straight: st.straight }), slant };
  return { cmds: st.cmds, slant };
}

function bboxP(P) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of P) for (const q of p) { x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); }
  return x0 === Infinity ? null : { x0: x0 / G.SCALE, y0: y0 / G.SCALE, x1: x1 / G.SCALE, y1: y1 / G.SCALE };
}
// erosion depth at which only `keep` of the ink area is left: a robust "typical half stroke"
function erodeDepth(P, keep) {
  const inkArea = (Q) => Math.abs(Q.reduce((s, p) => s + G.area(p), 0));   // outers and holes have opposite signs
  const a0 = inkArea(P); if (!a0) return 0;
  let lo = 0, hi = halfStroke(P) * 3;
  for (let k = 0; k < 7; k++) {
    const mid = (lo + hi) / 2, a = inkArea(G.offset(P, -mid, "round"));
    if (a / a0 > keep) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
function halfStroke(P) {   // average half stroke width ~ area / perimeter
  let a = 0, per = 0;
  for (const p of P) { a += G.area(p); for (let i = 0, j = p.length - 1; i < p.length; j = i++) per += Math.hypot(p[i].X - p[j].X, p[i].Y - p[j].Y) / G.SCALE; }
  return per ? Math.abs(a) / per : 0;   // signed sum = ink area
}
function inside(P, x, y) {   // non-zero winding
  const X = x * G.SCALE, Y = y * G.SCALE; let w = 0;
  for (const p of P) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[j], b = p[i];
    if (a.Y <= Y) { if (b.Y > Y && (b.X - a.X) * (Y - a.Y) - (X - a.X) * (b.Y - a.Y) > 0) w++; }
    else if (b.Y <= Y && (b.X - a.X) * (Y - a.Y) - (X - a.X) * (b.Y - a.Y) < 0) w--;
  }
  return w !== 0;
}
function circle(x, y, r) { const n = 14, out = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; out.push({ X: Math.round((x + Math.cos(a) * r) * G.SCALE), Y: Math.round((y + Math.sin(a) * r) * G.SCALE) }); } return out; }
function densify(p, step) {
  const out = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b.X - a.X, b.Y - a.Y) / step));
    for (let k = 0; k < n; k++) out.push({ X: a.X + (b.X - a.X) * k / n, Y: a.Y + (b.Y - a.Y) * k / n });
  }
  return out;
}
// smooth 2D value noise in -1..1
function hash(i, j) { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 * 2 - 1; }
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// typical half stroke of a font, measured once on a few plain letters
function fontHalfStroke(glyphCmds, upm) {
  const vals = glyphCmds.filter((c) => c && c.length).map((c) => erodeDepth(G.union(G.flatten(c, upm / 2000)), 0.3)).filter((v) => v > 0).sort((a, b) => a - b);
  return vals.length ? vals[Math.floor(vals.length / 2)] : upm * 0.04;
}

module.exports = { EDITS, BY, defaults, normalize, applyGlyph, fontHalfStroke };
