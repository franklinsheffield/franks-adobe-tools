"use strict";
// Pixel Scape: camera and light maths shared by every renderer (0.16). Plain numbers in, plain numbers out, no Three.js,
// so the live view, the Cinema path tracer, the CPU ray tracer and other Lab apps (Figure Lab) agree on what a lens or a lamp is.
const D2R = Math.PI / 180;

// sensor height in mm (the app's field of view is vertical)
const SENSORS = { "Full frame": 24, "Super 35": 18.66, "Micro 4/3": 13, "65mm film": 23.01, Phone: 7.3 };
const LENSES = [14, 24, 35, 50, 85, 135];
const sensorH = (name) => SENSORS[name] || SENSORS["Full frame"];
const fovToMM = (fov, sensor) => sensorH(sensor) / 2 / Math.tan(fov * D2R / 2);
const mmToFov = (mm, sensor) => 2 * Math.atan(sensorH(sensor) / 2 / Math.max(1, mm)) / D2R;

// where the lens is focused, in metres from the camera: 0 = automatic, the point the camera aims at
const focusDist = (sc, cam) => Math.max(0.05, sc.camFocus > 0 ? sc.camFocus : cam.dist);
// the width of the lens opening in metres. "Miniature" multiplies it: at 1x a landscape is sharp front to back, as in life
const aperture = (sc, cam) => (sc.camDof ? fovToMM(cam.fov, sc.camSensor) / 1000 / Math.max(0.5, sc.camF || 2.8) * Math.max(0.1, sc.camMini || 1) : 0);
// near and far limits of what looks sharp (circle of confusion = sensor height / 1000); far may be Infinity
function sharpRange(sc, cam) {
  const A = aperture(sc, cam), s = focusDist(sc, cam); if (!A) return { near: 0, far: Infinity };
  const f = fovToMM(cam.fov, sc.camSensor) / 1000, c = sensorH(sc.camSensor) / 1e6, k = c * (s - f) / (A * f);
  return { near: s / (1 + k), far: k >= 1 ? Infinity : s / (1 - k) };
}
const exposure = (sc) => Math.pow(2, sc.camEV || 0);
const LOOKS = ["Natural", "Filmic", "Punchy"];   // Khronos Neutral, AgX, ACES

// colour of a glowing body at a temperature in kelvin (Tanner Helland's fit), as #RRGGBB
function kelvin(K) {
  const t = Math.max(1000, Math.min(20000, K)) / 100, c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return "#" + [r, g, b].map((v) => c(v).toString(16).padStart(2, "0")).join("").toUpperCase();
}
const TEMPS = [["Candle", 1900], ["Tungsten", 3200], ["Golden", 4300], ["Daylight", 5600], ["Overcast", 7000], ["Blue sky", 10000]];

// ---- lamps: Bulb shines every way, Spot is a cone, Area is a softbox. ry turns them, tilt points them down (90 = straight down)
const LIGHT_KINDS = ["Bulb", "Spot", "Area"];
function lightDir(o) { const y = (o.ry || 0) * D2R, t = (o.tilt == null ? 45 : o.tilt) * D2R; return [Math.sin(y) * Math.cos(t), -Math.sin(t), Math.cos(y) * Math.cos(t)]; }
function aimLight(o, x, y, z) {
  const dx = x - o.x, dy = y - o.y, dz = z - o.z, h = Math.hypot(dx, dz);
  if (h > 1e-4) o.ry = Math.round(((Math.atan2(dx, dz) / D2R) + 360) % 360);
  o.tilt = Math.round(Math.max(-90, Math.min(90, Math.atan2(-dy, h) / D2R))); return o;
}
// how much of a lamp reaches a point in direction (dx, dy, dz) from it: 0..1 (the ray tracer's version of the cone / softbox)
function lightCone(o, dx, dy, dz) {
  if (!o.kind || o.kind === "Bulb") return 1;
  const d = lightDir(o), c = d[0] * dx + d[1] * dy + d[2] * dz; if (c <= 0) return 0;
  if (o.kind === "Area") return c;
  const half = Math.max(1, (o.cone || 45) / 2) * D2R, out = Math.cos(half), inn = Math.cos(half * (1 - Math.min(100, o.edge == null ? 30 : o.edge) / 100)), t = Math.max(0, Math.min(1, (c - out) / Math.max(1e-4, inn - out)));
  return t * t * (3 - 2 * t);
}
// a classic three-point set-up around a point, seen from the camera: key, fill, rim. Returns plain numbers for S.light()
function threePoint(cam, at, size) {
  const R = Math.max(1.5, size * 2.6), y = cam.yaw * D2R, p = (a, h, k) => ({ x: +(at.x + Math.sin(y + a * D2R) * R * k).toFixed(2), y: +(at.y + R * h).toFixed(2), z: +(at.z + Math.cos(y + a * D2R) * R * k).toFixed(2) });
  const mk = (pos, col, pow, lw) => aimLight(Object.assign(pos, { kind: "Area", col, pow, range: +R.toFixed(1), lw: +(R * lw).toFixed(2), lh: +(R * lw).toFixed(2) }), at.x, at.y, at.z);
  return [mk(p(45, 0.75, 1), kelvin(5600), 600, 0.5), mk(p(-55, 0.35, 1.1), kelvin(7000), 180, 0.9), mk(p(165, 0.9, 1), kelvin(4300), 700, 0.35)];
}

module.exports = { SENSORS, LENSES, fovToMM, mmToFov, focusDist, aperture, sharpRange, exposure, LOOKS, kelvin, TEMPS, LIGHT_KINDS, lightDir, aimLight, lightCone, threePoint };
