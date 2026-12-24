// The wall of water, staged for a phone held upright: a tall block wall, a fire in an iron bowl on each side, a wet stone floor
const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// smooth noise that repeats every n cells, several layers of it
const noise = (x, y, n) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), m = (q) => ((q % n) + n) % n, h = (i, j) => hash(m(a + i), m(b + j)); return (h(0, 0) * (1 - s) + h(1, 0) * s) * (1 - t) + (h(0, 1) * (1 - s) + h(1, 1) * s) * t; };
const layers = (x, y, n, k) => { let v = 0, a = 0.5, f = 1; for (let i = 0; i < k; i++) { v += a * noise(x * n * f, y * n * f, n * f); a *= 0.55; f *= 2; } return v; };
const picture = (w, h, fn) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn(x / w, y / h), i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } return { w, h, d }; };
// one picture for the whole wall face (2.7 x 4 m), so nothing repeats: nine courses of cut stone with worn edges
const blocks = () => picture(1024, 1536, (u, v) => {
  const wob = (layers(u, v, 9, 3) - 0.45) * 0.012, Y = (v + wob) * 9, r = Math.floor(Y), X = (u + wob) * 3.2 + (r & 1 ? 0.5 : 0) + hash(r, 7) * 0.25, c = Math.floor(X), ex = Math.min(X - c, c + 1 - X) * 0.85, ey = Math.min(Y - r, r + 1 - Y) * 0.44;
  const edge = Math.min(1, Math.max(0, (Math.min(ex, ey) - 0.006) / 0.03)), tone = 0.66 + hash(c + 31, r) * 0.6, grain = 0.62 + layers(u, v, 14, 6) * 0.8, pit = layers(u + 0.3, v, 60, 2) > 0.62 ? 0.72 : 1, k = 92 * tone * grain * pit * (0.3 + 0.7 * edge), warm = hash(c, r + 90) * 0.08;
  return [k * (1.02 + warm), k, k * (0.95 - warm)];
});
const wet = () => picture(1024, 1024, (u, v) => { const n = layers(u, v, 6, 7), k = 20 + n * 38 + (hash(Math.floor(u * 1024), Math.floor(v * 1024)) - 0.5) * 7; return [k * 0.95, k, k * 1.08]; });

module.exports = (S, X, PH) => {
  const L = (k, n, o) => ({ kind: k, ...PH.LOOKS[k][n], ...o }), fire = (seed) => L("smoke", "Campfire", { tall: 3.4, wide: 2, detail: 60, seed });
  const coal = { pcol: "#1C1512", prough: 0.9 }, iron = { sy: 0.38, pcol: "#33343A", pmet: 0.85, prough: 0.42 };
  return { sky: "Night", sunAz: 215, sunAlt: 34, haze: 20, fog: 4, fogH: 1, clouds: 40, ground: true, water: false, waterLvl: 0, cam: { yaw: 24, pitch: 5, dist: 11, fov: 40, tx: 0, ty: 2.3, tz: 0 }, motion: { v: 1, fps: 40, dur: 4.2, tracks: [] }, objs: [
    S.obj("cube", 0, 2, -1.2, 2, "Stone", { sx: 0.68, sz: 0.075, sim: L("break", "Stone wall", { pieces: 90, rough: 60, spread: 45, chips: 500, dust: 45, dcol: "#CFC4B4" }) }),
    S.obj("sphere", 0.1, 1.9, -7.2, 0.42, "Chrome", { sim: { kind: "solid", dens: 7800, push: 10, dir: 0, lift: 8, start: 1 } }),
    S.obj("cube", 0, 1.95, -2.45, 1.9, "Matte", { sx: 0.65, sz: 0.5, sim: L("liquid", "Water block", { area: 7.4, tall: 5.4, detail: 92, push: 6, dir: 0, start: 1.72, seed: 2 }) }),
    S.obj("sphere", -1.62, 0.5, 0.5, 0.32, "Custom", { ...coal, sim: fire(1) }), S.obj("cylinder", -1.62, 0.1, 0.5, 0.46, "Custom", iron),
    S.obj("sphere", 1.66, 0.5, 0.1, 0.32, "Custom", { ...coal, sim: fire(7) }), S.obj("cylinder", 1.66, 0.1, 0.1, 0.46, "Custom", iron),
    S.obj("cylinder", -1.5, 2.8, -1.65, 2.8, "Gold", { sx: 0.018, sz: 0.018 }),
    S.obj("mesh", -0.55, 5, -1.65, 1, "Custom", { mesh: PH.sheet(1.6, 1, 46), pcol: "#B3161F", prough: 0.7, psheen: 0.6, sim: L("cloth", "Flag", { wind: 6 }) })] };
};
// the looks go on after the movement is worked out, so they can change without waiting for it again: cut stone on the wall, and a wet
// floor in place of the plain ground
module.exports.dress = (sc, S) => { Object.assign(sc.objs[0], { img: blocks(), ts: 0.5 }); sc.ground = false; sc.objs.push(S.obj("cube", 0, -0.05, 0, 150, "Custom", { sy: 0.05 / 150, img: wet(), ts: 0.45, prough: 0.26 })); };
