// Figure Lab "Draw for 3D": turnaround sheet helpers.
//   guides(): shared height lines + an A-pose ghost for the front, side and back views
//   check():  finds the things that make 3D generation go wrong (views that don't line up, missing views,
//             colours that differ between views)
//   splitSheet(): cuts one imported turnaround sheet into its separate views
import { bbox } from "./mask.js";

// Head-heights per style. Lines are fractions of the figure height from the top of the head.
export const STYLES = {
  chibi: { heads: 3, label: "Chibi (3 heads)" },
  stylised: { heads: 6, label: "Stylised (6 heads)" },
  hero: { heads: 8, label: "Realistic (8 heads)" }
};

export function guideLines(top, ground, style = "stylised") {
  const H = ground - top, head = H / (STYLES[style] || STYLES.stylised).heads, at = (f) => top + f;
  const legs = style === "chibi" ? 0.3 : 0.47; // share of the height below the crotch
  const crotch = ground - H * legs;
  return [
    { name: "Top of head", y: top },
    { name: "Chin", y: at(head) },
    { name: "Shoulders", y: at(head * (style === "chibi" ? 1.05 : 1.35)) },
    { name: "Waist", y: at(head) + (crotch - at(head)) * 0.62 },
    { name: "Crotch", y: crotch },
    { name: "Knees", y: crotch + (ground - crotch) * 0.5 },
    { name: "Feet", y: ground }
  ];
}

// A-pose stick figure for a view, as polylines in page px. cx: centre x, width: shoulder half-width.
export function aPoseGhost(view, cx, top, ground, style = "stylised") {
  const L = Object.fromEntries(guideLines(top, ground, style).map((l) => [l.name, l.y]));
  const H = ground - top, head = L.Chin - top, sh = H * (style === "chibi" ? 0.17 : 0.13), hip = sh * 0.62;
  const armLen = (L.Crotch - L.Shoulders) * 1.05, a = (40 * Math.PI) / 180; // arms 40 degrees down from horizontal
  const ring = (x, y, rx, ry) => Array.from({ length: 25 }, (_, i) => [x + Math.cos((i / 24) * Math.PI * 2) * rx, y + Math.sin((i / 24) * Math.PI * 2) * ry]);
  if (view === "side") {
    return [ring(cx, top + head / 2, head * 0.42, head / 2), [[cx, L.Chin], [cx, L.Crotch]], [[cx, L.Shoulders], [cx + armLen * 0.12, L.Shoulders + armLen * 0.95]],
      [[cx, L.Crotch], [cx, L.Knees], [cx, ground]], [[cx - head * 0.15, ground], [cx + head * 0.45, ground]]];
  }
  const lines = [ring(cx, top + head / 2, head * 0.4, head / 2), [[cx, L.Chin], [cx, L.Crotch]], [[cx - sh, L.Shoulders], [cx + sh, L.Shoulders]], [[cx - hip, L.Waist + (L.Crotch - L.Waist) * 0.4], [cx + hip, L.Waist + (L.Crotch - L.Waist) * 0.4]]];
  for (const d of [-1, 1]) {
    lines.push([[cx + d * sh, L.Shoulders], [cx + d * (sh + Math.cos(a) * armLen), L.Shoulders + Math.sin(a) * armLen]]);
    lines.push([[cx + d * hip * 0.7, L.Crotch], [cx + d * hip * 0.75, L.Knees], [cx + d * hip * 0.8, ground]]);
  }
  return lines;
}

const hex = (c) => (c || "#000000").replace("#", "").match(/\w\w/g).map((x) => parseInt(x, 16));
const near = (a, b, tol = 40) => { const A = hex(a), B = hex(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) <= tol; };

// views: { front: { mask, colors: [] }, side: {...}|null, back: {...}|null }. Returns [{ level, text }]
export function check(views) {
  const out = [], F = views.front && views.front.mask ? bbox(views.front.mask) : null;
  if (!F) return [{ level: "error", text: "Draw the front view first." }];
  const fh = F.y1 - F.y0 + 1, fw = F.x1 - F.x0 + 1;
  for (const v of ["side", "back"]) {
    const V = views[v], B = V && V.mask ? bbox(V.mask) : null;
    if (!B) { out.push({ level: "warn", text: `No ${v} view yet. Multi-view input gives a much better shape.` }); continue; }
    const h = B.y1 - B.y0 + 1;
    if (Math.abs(B.y0 - F.y0) > fh * 0.03) out.push({ level: "warn", text: `The ${v} view's head is ${B.y0 < F.y0 ? "higher" : "lower"} than the front. Line it up with the Top of head guide.` });
    if (Math.abs(B.y1 - F.y1) > fh * 0.03) out.push({ level: "warn", text: `The ${v} view's feet are not on the same ground line as the front.` });
    if (Math.abs(h - fh) > fh * 0.04) out.push({ level: "warn", text: `The ${v} view is ${Math.round((h / fh) * 100)}% of the front's height. Views must be the same size.` });
    if (v === "back") { const w = B.x1 - B.x0 + 1; if (Math.abs(w - fw) > fw * 0.08) out.push({ level: "warn", text: `The back view is ${Math.round((w / fw) * 100)}% of the front's width. Front and back should match.` }); }
    if (v === "side") { const d = B.x1 - B.x0 + 1; if (d < fw * 0.15 || d > fw * 1.4) out.push({ level: "warn", text: "The side view's depth looks wrong for this front. Check it's the same figure, seen from its right." }); }
    const fc = views.front.colors || [], vc = V.colors || [];
    const missing = fc.filter((c) => !vc.some((d) => near(c, d))), extra = vc.filter((c) => !fc.some((d) => near(c, d)));
    if (vc.length > 1 && (missing.length || extra.length)) out.push({ level: "info", text: `Colours differ between front and ${v}${extra.length ? " (" + extra.join(", ") + " only in " + v + ")" : ""}. Use the same flat palette in every view.` });
  }
  if (!out.length) out.push({ level: "ok", text: "Views line up. Ready to build." });
  return out;
}

// Split a sheet image into its views. ink: a mask (w, h, data) of non-background pixels.
// Returns the column ranges of the figures found, left to right (at most 4).
export function splitSheet(ink, minGap = 0.02) {
  const { w, h, data } = ink, col = new Int32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[y * w + x]) col[x]++;
  const thresh = Math.max(1, h * 0.004), gap = Math.max(2, Math.round(w * minGap)), runs = [];
  let start = -1, empty = 0;
  for (let x = 0; x <= w; x++) {
    const on = x < w && col[x] >= thresh;
    if (on) { if (start < 0) start = x; empty = 0; }
    else if (start >= 0) { empty++; if (empty >= gap || x === w) { runs.push([start, x - empty + 1]); start = -1; empty = 0; } }
  }
  // drop tiny specks (labels, smudges): under 25% of the widest run's ink
  const inkOf = (r) => { let s = 0; for (let x = r[0]; x < r[1]; x++) s += col[x]; return s; };
  const big = Math.max(0, ...runs.map(inkOf));
  return runs.filter((r) => inkOf(r) >= big * 0.25).slice(0, 4).map(([x0, x1]) => ({ x0, x1 }));
}

export const SHEET_ORDER = ["front", "side", "back", "top"];
