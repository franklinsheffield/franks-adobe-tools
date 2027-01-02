"use strict";
// Illusion Lab: the illusions that make a still photo seem to move, or show things that are not there.
// One rule runs through all of them: the ILLUSION lives in the hard edges, the PHOTO lives in the local
// average. So full black and full white stay in every piece of the pattern, and the photo is drawn by
// how WIDE each step is and by the colour of the two middle steps. Dimming the pattern to show the photo
// (what 1.0 did) kills the illusion, because its strength follows contrast.
//   drift    steps of black > deep colour > white > pale colour (Fraser-Wilcox / "Rotating Snakes", order of
//            Backus & Oruc 2005, widths 1:2:1:2 from Chi, Lee, Qu & Wong 2008). The subject runs the other way.
//   hole     a soft black hole behind the subject that seems to grow (Laeng, Nabil & Kitaoka 2022),
//            or a fade to white that seems to shine (Asahi brightness illusion)
//   loom     rings of tilted boxes with two white and two black edges: they turn as you lean in (Pinna & Brelstaff 2000)
//   sparkle  white discs on grey lanes over a dark photo: black spots flash where you do not look (Schrauf et al. 1997)
const M = require("../core/imgmath.js");
const { clamp, boxBlur } = M;
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const step01 = (d) => clamp(d + 0.5, 0, 1);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ---------- light and colour (averages are taken in linear light, as the eye does from a distance) ----------
const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const v = i / 255; LIN[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
const ENC = new Float32Array(4097); for (let i = 0; i <= 4096; i++) { const v = i / 4096; ENC[i] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); }
const enc = (v) => { const t = clamp(v, 0, 1) * 4096, a = Math.min(4095, t | 0); return ENC[a] + (ENC[a + 1] - ENC[a]) * (t - a); };
const lumL = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const starToY = (L) => { const f = (L + 16) / 116; return f > 6 / 29 ? f * f * f : (f - 4 / 29) * 3 * (6 / 29) * (6 / 29); };
const Y_OF = new Float32Array(101); for (let i = 0; i <= 100; i++) Y_OF[i] = starToY(i);
const yOf = (L) => { L = clamp(L, 0, 100); const a = Math.min(99, L | 0); return Y_OF[a] + (Y_OF[a + 1] - Y_OF[a]) * (L - a); };
// the colour (r,g,b linear) moved to lightness Y, hue kept, as colourful as the screen allows up to `boost`
function tintTo(o, at, r, g, b, Y, boost) {
  const y = Math.max(0.004, lumL(r, g, b)), k = Y / y * boost * smooth(y / 0.02), dr = (r - y) * k, dg = (g - y) * k, db = (b - y) * k;
  let q = 1;
  for (const d of [dr, dg, db]) { if (Y + d > 1) q = Math.min(q, (1 - Y) / d); if (Y + d < 0) q = Math.min(q, -Y / d); }
  o[at] = Y + dr * q; o[at + 1] = Y + dg * q; o[at + 2] = Y + db * q;
}

// Photo tone 0..1 that uses the whole range, also for a dark or flat photo: half level stretch, half equalised
function toneMap(L) {
  const n = L.length, H = new Uint32Array(1024); for (let i = 0; i < n; i++) H[Math.min(1023, (L[i] * 1023) | 0)]++;
  const at = (q) => { let a = 0; for (let k = 0; k < 1024; k++) { a += H[k]; if (a >= q * n) return k / 1023; } return 1; };
  const lo = at(0.01), hi = Math.max(lo + 0.06, at(0.99)), lut = new Float32Array(1024); let a = 0;
  for (let k = 0; k < 1024; k++) { a += H[k]; lut[k] = 0.55 * clamp((k / 1023 - lo) / (hi - lo), 0, 1) + 0.45 * ((a - H[k] / 2) / n); }
  const flat = clamp((at(0.99) - lo) / 0.06, 0, 1), o = new Float32Array(n);      // an even colour stays even
  for (let i = 0; i < n; i++) { const v = L[i] * 1023, k = Math.min(1022, v | 0); o[i] = lerp(L[i], lerp(lut[k], lut[k + 1], v - k), flat); }
  return o;
}

// middle and size of the mask, in pixels
function massOf(S, w, h) {
  let m = 0, sx = 0, sy = 0; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const s = S[y * w + x]; m += s; sx += s * x; sy += s * y; }
  if (m < w * h / 4 * 0.004) return null;
  return { x: sx / m, y: sy / m, r: Math.sqrt(m * 4 / Math.PI) };
}

// ---------- drift ----------
// u = place along the lane in repeats, v = place across it. `dir` +1 turns black > deep > white > pale towards +u.
function drift(cx, C) {
  const { w, h, n, P, ox, oy, short, lin, tone, S, ink } = cx, R = P.drift, waves = R.layout === "waves", one = !waves && R.wheels <= 1, photo = P.photo / 100;
  const cell = one ? Math.hypot(w, h) * 1.1 : short / Math.max(1, R.wheels), seg = Math.max(6, Math.round(R.steps)), rad = one ? cell : cell * 0.5, ringK = TAU / seg * 0.82;
  const m = !waves && R.centre && S ? massOf(S, w, h) : null, px = m ? m.x : R.x / 100 * (w - 1), py = m ? m.y : R.y / 100 * (h - 1), side = R.flip && S ? boxBlur(Float32Array.from(S), w, h, Math.max(1, short / 48), 2) : null, lane = short / Math.max(6, R.lanes), len = lane * 2.1, sway = lane * 1.5, wl = short * 0.62;
  const r = Math.max(1, (waves ? lane : one ? short / 14 : cell / 9) * 0.1), soft = lin.map((p) => boxBlur(Float32Array.from(p), w, h, r, 2)), tn = boxBlur(Float32Array.from(tone), w, h, r * 4.5, 2);   // widths follow a softer photo than the colours, so edges stay clean
  const inks = [ink.dark, ink.c1, ink.light, ink.c2].map((c) => c.map((v) => LIN[clamp(Math.round(v), 0, 255)])), SS = w * h < 7e5 ? 3 : 2, q = 1 / (SS * SS), pal = new Float32Array(12), rowOff = cell * Math.sqrt(3) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, t = tn[i], s = lerp(0.5, t, photo);
    // widths: a darker photo widens black and deep, a lighter one widens white and pale; none ever goes away
    const e0 = lerp(0.27, 0.075, s), e1 = e0 + lerp(0.42, 0.25, s), e2 = e1 + lerp(0.08, 0.3, s);
    const det = (tone[i] - tn[i]) * 46 * photo;
    for (let k = 0; k < 3; k++) { pal[k] = lerp(inks[0][k], 0.002, photo); pal[6 + k] = lerp(inks[2][k], 0.96, photo); }
    tintTo(pal, 3, soft[0][i], soft[1][i], soft[2][i], yOf(lerp(17, 37, s) + det * 0.5), 1.9);
    tintTo(pal, 9, soft[0][i], soft[1][i], soft[2][i], yOf(lerp(60, 84, s) + det), 1.7);
    if (photo < 1) for (let k = 0; k < 3; k++) { pal[3 + k] = lerp(inks[1][k], pal[3 + k], photo); pal[9 + k] = lerp(inks[3][k], pal[9 + k], photo); }
    const flip = side && side[i] > 0.5 ? -1 : 1; let a0 = 0, a1 = 0, a2 = 0;
    for (let z = 0; z < SS * SS; z++) {
      const X = x + ((z % SS) + 0.5) / SS - 0.5, Y = y + (((z / SS) | 0) + 0.5) / SS - 0.5; let u, c = -1;
      if (waves) {
        const v = (Y - oy + sway * Math.sin((X - ox) / wl * TAU)) / lane, row = Math.floor(v), dir = (Math.floor(row / 3) & 1) ? -1 : 1;
        u = ((X - ox) / len + (row & 1) * 0.5) * dir * flip;
      } else {
        let dx = X - px, dy = Y - py, turn = flip;
        if (!one) {                                         // wheels packed like honeycomb, neighbours turn opposite ways
          const row = Math.round(dy / rowOff), X0 = dx, Y0 = dy; let best = 1e18, br = 0, bc = 0;
          for (let j = row - 1; j <= row + 1; j++) { const sh = (j & 1) * 0.5, m = Math.round(X0 / cell - sh), ex = X0 - (m + sh) * cell, ey = Y0 - j * rowOff, d2 = ex * ex + ey * ey; if (d2 < best) { best = d2; dx = ex; dy = ey; br = j; bc = m; } }
          turn *= (br + bc) & 1 ? -1 : 1;
        }
        const d = Math.hypot(dx, dy);
        if (d > rad * 0.985 && !one) c = 3; else if (d < rad * (one ? 0.008 : 0.07)) c = 0;
        else u = (Math.atan2(dy, dx) / TAU * seg + (Math.floor(Math.log(rad / d) / ringK) & 1) * 0.5) * turn;
      }
      if (c < 0) { const f = u - Math.floor(u); c = f < e0 ? 0 : f < e1 ? 1 : f < e2 ? 2 : 3; }
      a0 += pal[c * 3]; a1 += pal[c * 3 + 1]; a2 += pal[c * 3 + 2];
    }
    C[i * 3] = enc(a0 * q); C[i * 3 + 1] = enc(a1 * q); C[i * 3 + 2] = enc(a2 * q);
  }
}

// ---------- expanding hole, and its opposite, the glow ----------
function hole(cx, C) {
  const { w, h, n, P, short, lin, S } = cx, H = P.hole, glow = H.kind === "glow", m = H.behind && S ? massOf(S, w, h) : null;
  const px = m ? m.x : H.x / 100 * (w - 1), py = m ? m.y : H.y / 100 * (h - 1), R = Math.max(H.size / 100 * short * 0.95, m ? Math.min(m.r * 2.5, Math.hypot(w, h) * 0.55) : 0), sq = 0.84, cell = short / Math.max(6, H.count), boost = 1 + P.photo / 100 * 0.4;
  const dot = H.dot / 100 * 0.5, o = new Float32Array(3), rowOff = cell * 0.5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, r = lin[0][i], g = lin[1][i], b = lin[2][i], Y = lumL(r, g, b), front = m ? S[i] : 0;
    // the ground: the photo lifted to a bright, even, strong colour, because the hole needs light around it
    const star = Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y, d = Math.hypot((x - px) / 1, (y - py) / sq) / R;
    let Yg = glow ? yOf(lerp(star * 0.72, 97, Math.pow(clamp(1 - (d - 0.2) / 1.15, 0, 1), 1.6))) : yOf(lerp(star, 52 + star * 0.42, 0.85));
    tintTo(o, 0, r, g, b, Yg, glow ? lerp(1.5, 0.2, clamp(1.2 - d, 0, 1)) : boost);
    // small dark ovals, evenly spread; they sink into the hole
    const row = Math.round((y - py) / rowOff), sh = (row & 1) * 0.5, ex = (x - px) / cell - sh, fx = (ex - Math.round(ex)) * cell, fy = (y - py) - row * rowOff;
    const oval = (glow || dot <= 0) ? 0 : step01((1 - Math.hypot(fx / (cell * dot), fy / (cell * dot * 0.62))) * cell * dot * 0.62);
    const dark = glow ? 0 : 1 - smooth((d - 0.34) / 0.66), k = 1 - Math.max(dark, oval * 0.97);
    for (let c = 0; c < 3; c++) { const v = glow ? lerp(o[c], 1, smooth(1.28 - d * 2.4)) : o[c] * k; C[i * 3 + c] = enc(lerp(v, lin[c][i], front)); }
  }
}

// ---------- lean-in rings ----------
function loom(cx, C) {
  const { w, h, n, P, short, lin, tone, S } = cx, T = P.loom, m = T.centre && S ? massOf(S, w, h) : null, px = m ? m.x : T.x / 100 * (w - 1), py = m ? m.y : T.y / 100 * (h - 1), rings = Math.max(2, Math.round(T.rings)), gap = short * 0.5 * 0.94 / (rings + 0.9), box = gap * 0.66, tilt = T.tilt * Math.PI / 180, edge = Math.max(1, box * 0.085);
  // the photo at an even mid grey level, so black and white edges stand out the same everywhere
  const o = new Float32Array(3), keep = P.photo / 100, far = Math.ceil(Math.hypot(w, h) / gap);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, base = 50 + (tone[i] - 0.5) * 46 * keep; tintTo(o, 0, lin[0][i], lin[1][i], lin[2][i], yOf(base), keep * 1.35);
    const dx = x - px, dy = y - py, d = Math.hypot(dx, dy), k = Math.round(d / gap - 0.55); let wht = 0, blk = 0;
    if (k >= 1 && k <= far) {
      const rr = (k + 0.55) * gap, many = Math.max(6, Math.round(TAU * rr / (box * 1.42))), an = Math.atan2(dy, dx), a0 = Math.round(an / TAU * many) / many * TAU, turn = k & 1 ? 1 : -1;
      const ex = dx - rr * Math.cos(a0), ey = dy - rr * Math.sin(a0), ro = a0 + turn * tilt, a = ex * Math.cos(ro) + ey * Math.sin(ro), b = -ex * Math.sin(ro) + ey * Math.cos(ro), hh = box * 0.5;
      const inside = step01(hh - Math.max(Math.abs(a), Math.abs(b))), ring = inside - step01(hh - edge - Math.max(Math.abs(a), Math.abs(b)));
      if (ring > 0) { const white = step01((a * turn + b) * 0.7); wht = ring * white; blk = ring * (1 - white); }      // outer and leading edges white, the two others black
    }
    const r0 = short * 0.011, d1 = step01(r0 * 1.7 - d), d2 = step01(r0 - d);
    for (let c = 0; c < 3; c++) { let v = lerp(lerp(o[c], 1, wht), 0, blk); v = lerp(lerp(v, 1, d1), 0, d2); C[i * 3 + c] = enc(v); }
  }
}

// ---------- sparkling grid ----------
function sparkle(cx, C) {
  const { w, h, n, P, ox, oy, short, lin, tone } = cx, T = P.sparkle, cell = short / Math.max(4, T.count), lane = cell * T.lane / 100, rad = lane * 0.72, o = new Float32Array(3), show = P.photo / 100;
  const soft = lin.map((p) => boxBlur(Float32Array.from(p), w, h, Math.max(1, lane * 0.25), 2)), tn = boxBlur(Float32Array.from(tone), w, h, Math.max(1, lane * 0.25), 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, u = (x - ox) / cell, v = (y - oy) / cell, fx = Math.abs(u - Math.round(u)) * cell, fy = Math.abs(v - Math.round(v)) * cell;
    const bar = Math.max(step01(lane / 2 - fx), step01(lane / 2 - fy)), disc = step01(rad - Math.hypot(fx, fy));
    tintTo(o, 0, lin[0][i], lin[1][i], lin[2][i], yOf(lerp(2, 3 + tone[i] * 36, show)), 1.5); const a0 = o[0], a1 = o[1], a2 = o[2];
    tintTo(o, 0, soft[0][i], soft[1][i], soft[2][i], yOf(lerp(46, 43 + tn[i] * 13, show)), 1.6 * show);
    C[i * 3] = enc(lerp(lerp(a0, o[0], bar), 1, disc)); C[i * 3 + 1] = enc(lerp(lerp(a1, o[1], bar), 1, disc)); C[i * 3 + 2] = enc(lerp(lerp(a2, o[2], bar), 1, disc));
  }
}

module.exports = { drift, hole, loom, sparkle, massOf, toneMap, LIN, enc, lumL };
