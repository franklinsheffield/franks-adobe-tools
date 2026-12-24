"use strict";
// Pixel Scape: weather. Falling rain and snow for the live view, stills and film. No Three.js and no window here.
//
// SCENE SETTINGS (all optional; a scene without them has no weather)
//   rain, snow   0..100, how much falls
//   wxWind       0..100, how hard the wind pushes it (default 30). The direction is the scene's own `wind`, as for the waves
//   wet          0..100, how wet the ground plane looks (drawn by the GPU engine, the live view and Cinema)
//
// HOW IT WORKS
//   The drops live in boxes that wrap around the camera. A drop keeps its place in the world while the camera moves past it, and
//   leaves on one side only to come back on the other, so a few thousand drops look endless. Everything follows from the time t:
//   the same scene, camera and t always give the same picture, which is what a film export needs.
//
//   drops(scene, cam, t)                         where every drop is, for the live view
//   paint(rgba, W, H, scene, cam, t, depth)      draws the weather over a finished picture; `depth` hides drops behind things
const { camBasis, skyOf } = require("./scene.js");

const D2R = Math.PI / 180, WRAP_FADE = 0.8, NEAR = 0.05;   // NEAR: fraction of the smallest box, closer drops are left out
// REACH: the drops have a size of their own, in scene units, so a zoom or a dolly moves past them and never makes them jump
const REACH = 14;
// n at 100 %, size: box edges (across, up) as a share of REACH
const LAYERS = {
  rain: [{ n: 9000, size: [2.6, 1.5] }, { n: 2600, size: [0.9, 0.6] }],
  snow: [{ n: 15000, size: [3.0, 1.7] }, { n: 4000, size: [1.0, 0.7] }],
};
const FALL = { rain: 0.85, snow: 0.11 }, WIDTH = { rain: 0.0004, snow: 0.0018 }, SHUTTER = { rain: 1 / 44, snow: 1 / 400 };

const amount = (scene, kind) => Math.max(0, Math.min(100, +scene[kind] || 0)) / 100;
const active = (scene) => amount(scene, "rain") > 0 || amount(scene, "snow") > 0;

// the same five numbers for the same drop every time (mulberry32)
function randoms(n, seed) {
  const out = new Float32Array(n * 5); let a = seed >>> 0;
  for (let i = 0; i < out.length; i++) { a = (a + 0x6D2B79F5) >>> 0; let q = Math.imul(a ^ (a >>> 15), 1 | a); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; out[i] = ((q ^ (q >>> 14)) >>> 0) / 4294967296; }
  return out;
}
const cache = new Map();
function seeds(kind, layer) { const key = kind + layer; if (!cache.has(key)) cache.set(key, randoms(LAYERS[kind][layer].n, (kind === "rain" ? 11 : 71) + layer * 7)); return cache.get(key); }

const wrap = (v, lo, size) => v - Math.floor((v - lo) / size) * size;

// which way the wind blows and how hard
function wind(scene) { const wa = (scene.wind == null ? 30 : scene.wind) * D2R; return { x: Math.cos(wa), z: Math.sin(wa), push: (scene.wxWind == null ? 30 : scene.wxWind) / 100 }; }
// drops take the light of the sky, bright by day and dim at night, and of the lamps in the scene: without those, flakes in front of
// lamplit snow would be black specks. 0..1 as shown on screen
function light(scene) {
  const sky = skyOf(scene), lamp = [0, 0, 0];
  for (const o of scene.objs || []) if (o.type === "light" && !o.hide) { const n = parseInt(String(o.col || "#FFE2B0").slice(1), 16) || 0, k = Math.min(0.6, (o.pow == null ? 100 : o.pow) / 200); [n >> 16, (n >> 8) & 255, n & 255].forEach((v, j) => { lamp[j] = Math.max(lamp[j], (0.35 + 0.65 * v / 255) * k); }); }
  return [0, 1, 2].map((j) => Math.min(1, Math.pow(sky.hor[j] * 0.45 + sky.amb[j] * 0.7 + sky.sun[j] * 0.12, 1 / 1.6) + lamp[j]));
}

/* Every drop of both kinds: a list of { kind, n, width, pos, fade }.
   pos: 6 numbers a drop (the drop, then where it was a moment ago), width: in scene units, fade: 0..1 towards the edge of the box. */
function drops(scene, cam, t) {
  const B = camBasis(cam, 1), D = REACH, out = [];
  const { x: wx, z: wz, push } = wind(scene);
  for (const kind of ["rain", "snow"]) {
    const amt = amount(scene, kind); if (!amt) continue;
    LAYERS[kind].forEach((L, li) => {
      const n = Math.round(L.n * amt), R = seeds(kind, li), across = L.size[0] * D, up = L.size[1] * D, pos = new Float32Array(n * 6), fade = new Float32Array(n);
      const x0 = B.ex - across / 2, y0 = B.ey - up / 2, z0 = B.ez - across / 2, sway = D * 0.014;
      for (let i = 0; i < n; i++) {
        const r = i * 5, own = 0.75 + 0.5 * R[r + 3], fall = FALL[kind] * D * own, drift = push * D * (kind === "rain" ? 0.3 : 0.12) * own, ph = R[r + 4] * 6.283;
        const at = (q, k) => {
          let x = R[r] * across + wx * drift * q, y = R[r + 1] * up - fall * q, z = R[r + 2] * across + wz * drift * q;
          if (kind === "snow") { x += Math.sin(q * 1.3 + ph) * sway; z += Math.cos(q * 1.1 + ph * 2) * sway; y += Math.sin(q * 1.7 + ph * 3) * sway * 0.3; }
          pos[i * 6 + k] = x; pos[i * 6 + k + 1] = y; pos[i * 6 + k + 2] = z;
        };
        at(t, 0); at(t - SHUTTER[kind], 3);
        // move the drop into the box, and its earlier place by the same amount
        const b = i * 6, mx = wrap(pos[b], x0, across) - pos[b], my = wrap(pos[b + 1], y0, up) - pos[b + 1], mz = wrap(pos[b + 2], z0, across) - pos[b + 2];
        pos[b] += mx; pos[b + 3] += mx; pos[b + 1] += my; pos[b + 4] += my; pos[b + 2] += mz; pos[b + 5] += mz;
        const e = Math.max(Math.abs(pos[b] - B.ex) / (across / 2), Math.abs(pos[b + 1] - B.ey) / (up / 2), Math.abs(pos[b + 2] - B.ez) / (across / 2));
        fade[i] = 1 - Math.max(0, Math.min(1, (e - WRAP_FADE) / (1 - WRAP_FADE)));
      }
      out.push({ kind, n, width: WIDTH[kind] * D, pos, fade });
    });
  }
  return out;
}

// a soft stroke or disc into a 0..1 cover map; the strongest drop wins, so crossing streaks do not add up to white
function stroke(cover, W, H, x0, y0, x1, y1, rad, al) {
  const pad = rad + 1, ax = Math.max(0, Math.floor(Math.min(x0, x1) - pad)), bx = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + pad)), ay = Math.max(0, Math.floor(Math.min(y0, y1) - pad)), by = Math.min(H - 1, Math.ceil(Math.max(y0, y1) + pad));
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1e-9, soft = Math.max(1, rad * 0.8);
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
    const px = x + 0.5 - x0, py = y + 0.5 - y0, u = Math.max(0, Math.min(1, (px * dx + py * dy) / l2)), d = Math.hypot(px - u * dx, py - u * dy), v = al * Math.max(0, Math.min(1, (rad + soft / 2 - d) / soft));
    if (v > cover[y * W + x]) cover[y * W + x] = v;
  }
}

/* Draws the weather over an RGBA picture, in place. depth: one distance per pixel along the view ray, negative for sky (what
   engine.render gives with passes on); leave it out and nothing hides the drops. Returns the picture. */
function paint(rgba, W, H, scene, cam, t, depth) {
  if (!active(scene)) return rgba;
  const B = camBasis(cam, W / H), F = H / 2 / B.tan, near = NEAR * REACH, focus = REACH * 0.12, lit = light(scene).map((v) => 255 * v);
  for (const g of drops(scene, cam, t)) {
    const cover = new Float32Array(W * H), rain = g.kind === "rain";
    const see = (k) => { const x = g.pos[k] - B.ex, y = g.pos[k + 1] - B.ey, z = g.pos[k + 2] - B.ez; return [x * B.rx + z * B.rz, x * B.ux + y * B.uy + z * B.uz, x * B.fx + y * B.fy + z * B.fz]; };
    for (let i = 0; i < g.n; i++) {
      const a = see(i * 6), b = see(i * 6 + 3); if (a[2] < near || b[2] < near || !g.fade[i]) continue;
      const x0 = W / 2 + a[0] / a[2] * F, y0 = H / 2 - a[1] / a[2] * F, x1 = W / 2 + b[0] / b[2] * F, y1 = H / 2 - b[1] / b[2] * F;
      if (Math.max(x0, x1) < -9 || Math.min(x0, x1) > W + 9 || Math.max(y0, y1) < -9 || Math.min(y0, y1) > H + 9) continue;
      if (depth) { const p = Math.max(0, Math.min(H - 1, y0 | 0)) * W + Math.max(0, Math.min(W - 1, x0 | 0)), d = depth[p]; if (d >= 0 && d < Math.hypot(a[0], a[1], a[2])) continue; }
      const size = g.width / a[2] * F / 2, blur = Math.max(0, focus - a[2]) / focus * H * 0.004, rad = Math.max(0.5, size + blur);   // near drops are out of focus: larger and fainter
      stroke(cover, W, H, x0, y0, x1, y1, rad, g.fade[i] * Math.min(1, size * 2) * Math.pow(size / Math.max(size, size + blur), 1.3) * (rain ? 0.45 : 0.95));
    }
    for (let p = 0; p < cover.length; p++) { const v = cover[p]; if (v > 0) for (let j = 0; j < 3; j++) rgba[p * 4 + j] += (lit[j] - rgba[p * 4 + j]) * v; }
  }
  return rgba;
}
// ready-made weather for the buttons
const LOOKS = {
  Drizzle: { rain: 25, snow: 0, wxWind: 10, wet: 35, snowOn: 0 }, Rain: { rain: 60, snow: 0, wxWind: 30, wet: 70, snowOn: 0 }, Downpour: { rain: 100, snow: 0, wxWind: 75, wet: 100, snowOn: 0 },
  Flurry: { rain: 0, snow: 20, wxWind: 20, wet: 0, snowOn: 25 }, Snowfall: { rain: 0, snow: 60, wxWind: 25, wet: 0, snowOn: 60 }, Blizzard: { rain: 0, snow: 100, wxWind: 100, wet: 0, snowOn: 100 }, Clear: { rain: 0, snow: 0, wxWind: 30, wet: 0, snowOn: 0 }
};
module.exports = { active, amount, drops, paint, wind, light, seeds, LAYERS, LOOKS, REACH, NEAR, FALL, WIDTH, SHUTTER };
