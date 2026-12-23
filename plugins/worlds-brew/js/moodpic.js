"use strict";
// Pixel Scape: a mood from a photo or film still. read() measures a picture, guess() turns that into sky, sun and colour settings,
// and closer() compares a small render of the scene with the photo and moves the settings towards it. No Three.js and no window.
const MOOD = require("./mood.js");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mean = (list) => { const s = [0, 0, 0]; for (const p of list) for (let i = 0; i < 3; i++) s[i] += p[i]; return s.map((v) => v / Math.max(1, list.length)); };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const strong = (c, k) => { const l = lum(c); return c.map((v) => clamp(l + (v - l) * k, 0, 1)); };   // more of a colour's own tint
const bright = (c, to) => { const m = Math.max(...c, 1e-3); return c.map((v) => clamp(v / m * to, 0, 1)); };

// pic = { w, h, d: rgba bytes }. Everything is measured on about 100 x 60 averaged blocks, without black bars at the edges
function read(pic) {
  const { w, h, d } = pic, row = (y) => { let m = 0; for (let x = 0; x < w; x += Math.max(1, w >> 6)) { const i = (y * w + x) * 4; m = Math.max(m, d[i], d[i + 1], d[i + 2]); } return m; }, colm = (x, a, b) => { let m = 0; for (let y = a; y < b; y += Math.max(1, h >> 6)) { const i = (y * w + x) * 4; m = Math.max(m, d[i], d[i + 1], d[i + 2]); } return m; };
  let y0 = 0, y1 = h, x0 = 0, x1 = w; while (y0 < h * 0.3 && row(y0) < 22) y0++; while (y1 > h * 0.7 && row(y1 - 1) < 22) y1--; if (y0 >= h * 0.3 || y1 <= h * 0.7) { y0 = 0; y1 = h; }   // a night sky is not a black bar
  while (x0 < w * 0.3 && colm(x0, y0, y1) < 22) x0++; while (x1 > w * 0.7 && colm(x1 - 1, y0, y1) < 22) x1--; if (x0 >= w * 0.3 || x1 <= w * 0.7) { x0 = 0; x1 = w; }
  const W = Math.min(100, x1 - x0), H = Math.min(60, y1 - y0), P = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const xa = x0 + Math.floor(x * (x1 - x0) / W), xb = Math.max(xa + 1, x0 + Math.floor((x + 1) * (x1 - x0) / W)), ya = y0 + Math.floor(y * (y1 - y0) / H), yb = Math.max(ya + 1, y0 + Math.floor((y + 1) * (y1 - y0) / H)), sx = Math.max(1, (xb - xa) >> 2), sy = Math.max(1, (yb - ya) >> 2); let r = 0, g = 0, b = 0, n = 0;
    for (let j = ya; j < yb; j += sy) for (let i = xa; i < xb; i += sx) { const p = (j * w + i) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; n++; } P.push([r / n / 255, g / n / 255, b / n / 255]);
  }
  const L = P.map(lum), order = L.map((v, i) => i).sort((a, b) => L[a] - L[b]), at = (k) => L[order[Math.min(order.length - 1, Math.floor(order.length * k))]], part = (a, b) => mean(order.slice(Math.floor(order.length * a), Math.max(1, Math.ceil(order.length * b))).map((i) => P[i]));
  const all = mean(P), light = L.reduce((s, v) => s + lin(v), 0) / L.length, avg = L.reduce((s, v) => s + v, 0) / L.length, spread = Math.sqrt(L.reduce((s, v) => s + (v - avg) * (v - avg), 0) / L.length), chroma = P.reduce((s, c) => s + Math.max(...c) - Math.min(...c), 0) / P.length;
  const rows = []; for (let y = 0; y < H; y++) rows.push(mean(P.slice(y * W, y * W + W)));
  // the sky as far as a picture can tell: its top, and the brighter half of its brightest row (the sky between things, not the things)
  const zen = mean(rows.slice(0, Math.max(1, Math.ceil(H * 0.14)))); let best = -1, hy = 0; for (let y = Math.floor(H * 0.2); y < H * 0.72; y++) if (lum(rows[y]) > best) { best = lum(rows[y]); hy = y; }
  const hor = mean(P.slice(hy * W, hy * W + W).sort((a, b) => lum(b) - lum(a)).slice(0, Math.ceil(W / 2)));
  return { w: W, h: H, P, L, rows, zen, hor, all, light, avg, spread, chroma, lo: at(0.03), hi: at(0.97), dark: part(0.02, 0.3), mid: part(0.35, 0.65), light3: part(0.75, 0.98), top: part(0.985, 1), brightest: order.slice(-Math.max(3, Math.round(order.length * 0.004))) };
}
// cam = the scene's camera and the shape of its picture ({ fov, pitch, aspect }), so a sun in the photo lands in the same spot
function guess(q, name, cam) {
  const { w: W, h: H, P, zen, hor } = q;
  // a small bright patch in the upper part is the sun, or something like it: put the sun there
  let x = 0, y = 0; q.brightest.forEach((i) => { x += (i % W + 0.5) / W; y += (Math.floor(i / W) + 0.5) / H; }); x /= q.brightest.length; y /= q.brightest.length;
  const far = Math.sqrt(q.brightest.reduce((s, i) => s + Math.pow((i % W + 0.5) / W - x, 2) + Math.pow((Math.floor(i / W) + 0.5) / H - y, 2), 0) / q.brightest.length), seen = far < 0.16 && y < 0.62 && lum(q.top) > 0.6 && lum(q.top) - q.avg > 0.22, night = q.avg < 0.2;
  const up = (cam && cam.fov || 45) * Math.PI / 360, D = 180 / Math.PI, side = Math.atan((x - 0.5) * 2 * Math.tan(up) * (cam && cam.aspect || 1.78)) * D, rise = Math.atan((0.5 - y) * 2 * Math.tan(up)) * D - (cam ? cam.pitch : 5), sunC = bright(mix(q.top, q.light3, 0.5), 1), set = {
    sky: night ? "Night" : "Noon", skyZen: MOOD.hex(zen.map((v, i) => clamp(hor[i] + (v - hor[i]) * 1.45, 0, 1))), skyHor: MOOD.hex(hor), skyAmb: MOOD.hex(bright(mix(q.dark, zen, 0.5), clamp(0.18 + q.avg * 0.7, 0.14, 0.75))),
    sunRel: seen ? 180 - side : 125, sunAlt: seen ? clamp(rise, 2, 45) : clamp(16 + q.avg * 50, 16, 55), sunCol: MOOD.hex(strong(sunC, 1.15)), sunPow: Math.round(clamp(50 + q.spread * 480, 40, 230)), ambPow: Math.round(clamp(125 - q.spread * 220, 55, 130)),
    haze: Math.round(clamp(4 + (0.35 - (q.hi - q.lo)) * 30 + q.lo * 25, 3, 18)), clouds: 20, camLook: "Filmic", camEV: 0, fxVig: Math.round(clamp((q.avg - lum(mean([0, 1, 2, 3].map((k) => P[(k > 1 ? H - 1 : 0) * W + (k % 2 ? W - 1 : 0)])))) * 90, 0, 45)), fxRays: seen ? 20 : 0, fxGlow: seen ? 12 : 6
  };
  set.sunRel = +((set.sunRel % 360 + 360) % 360).toFixed(1); set.sunAlt = +set.sunAlt.toFixed(1);
  // toning: how the darks and the brights differ in colour from the picture as a whole
  const tint = (c) => { const l = lum(c); return c.map((v) => v - l); }, a = tint(q.dark), b = tint(q.light3), apart = Math.hypot(...a.map((v, i) => v - b[i]));
  if (q.chroma > 0.03) { const show = (t) => MOOD.hex(t.map((v) => clamp(0.5 + v * 3.2, 0, 1))); set.fxShadow = show(a); set.fxHigh = show(b); set.fxSplit = Math.round(clamp(14 + apart * 220, 14, 55)); }
  return MOOD.clean({ name: name || "From a photo", set });
}
// sky = the scene's sky is in the picture, so its colours can be compared too
// one step: photo and shot = read() of the two pictures, set = the settings the shot was made with. Returns the new settings and how far apart they still are
function closer(set, photo, shot, k, sky) {
  const o = Object.assign({}, set), v = (n) => (o[n] === undefined ? (MOOD.FX[n] || MOOD.SKY[n]).def : o[n]), move = (n, by) => { const p = MOOD.FX[n] || MOOD.SKY[n]; o[n] = +clamp(v(n) + by * k, p.lo, p.hi).toFixed(p.dp); };
  const ev = Math.log2((photo.light + 0.004) / (shot.light + 0.004)), con = photo.spread - shot.spread, sat = photo.chroma - shot.chroma, cast = (q) => { const l = Math.max(0.05, lum(q.all)); return [(q.all[0] - q.all[2]) / l, (q.all[1] - (q.all[0] + q.all[2]) / 2) / l]; }, p = cast(photo), s = cast(shot), warm = p[0] - s[0], tint = p[1] - s[1];
  move("camEV", clamp(ev, -1.5, 1.5) * 0.8); o.camEV = clamp(o.camEV, -3, 3); move("fxContrast", clamp(con * 260, -30, 30)); if (photo.chroma < 0.012) o.fxSat = -100; else move("fxSat", clamp(sat / Math.max(0.05, shot.chroma) * 60, -30, 30)); o.fxSat = Math.min(80, v("fxSat"));
  move("fxWarm", clamp(warm * 30, -12, 12)); move("fxTint", clamp(-tint * 40, -10, 10)); o.fxWarm = clamp(o.fxWarm, -30, 30); o.fxTint = clamp(o.fxTint, -20, 20);   // more than this would paint over the sky
  if (sky) for (const [n, q] of [["skyZen", "zen"], ["skyHor", "hor"]]) o[n] = MOOD.hex(MOOD.rgb(set[n]).map((c, i) => c + clamp((photo[q][i] - shot[q][i]) * k, -0.2, 0.2)));
  move("fxFade", clamp((photo.lo - shot.lo) * 160, -15, 15)); const far = (q) => Math.hypot(...photo[q].map((c, i) => c - shot[q][i])); return { set: o, off: (sky ? far("zen") + far("hor") : 0) * 0.6 + Math.abs(ev) * 0.25 + Math.abs(con) * 2 + Math.abs(sat) * 2 + Math.abs(warm) * 0.5 + Math.abs(tint) * 0.5 };
}
module.exports = { read, guess, closer };
