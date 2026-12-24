// The wall of water, staged for a phone held upright: a tall wall, the fires close beside it
module.exports = (S, X, PH) => {
  const L = (k, n, o) => ({ kind: k, ...PH.LOOKS[k][n], ...o }), fire = (seed) => L("smoke", "Campfire", { tall: 3.4, wide: 2, detail: 60, seed });
  return { sky: "Night", sunAz: 215, sunAlt: 34, haze: 20, fog: 4, fogH: 1, clouds: 40, ground: true, water: false, waterLvl: 0, cam: { yaw: 24, pitch: 5, dist: 11, fov: 40, tx: 0, ty: 2.3, tz: 0 }, motion: { v: 1, fps: 24, dur: 5.8, tracks: [] }, objs: [
    S.obj("cube", 0, 2, -1.2, 2, "Stone", { sx: 0.68, sz: 0.075, sim: L("break", "Stone wall", { pieces: 90, rough: 60, spread: 45, chips: 500, dust: 45, dcol: "#CFC4B4" }) }),
    S.obj("sphere", 0.1, 1.9, -7.2, 0.42, "Chrome", { sim: { kind: "solid", dens: 7800, push: 10, dir: 0, lift: 8, start: 1 } }),
    S.obj("cube", 0, 1.95, -2.45, 1.9, "Matte", { sx: 0.65, sz: 0.5, sim: L("liquid", "Water block", { area: 7.4, tall: 5.4, detail: 92, push: 6, dir: 0, start: 1.72, seed: 2 }) }),
    S.obj("sphere", -1.85, 0.5, 0.5, 0.32, "Stone", { sim: fire(1) }), S.obj("cylinder", -1.85, 0.1, 0.5, 0.46, "Stone", { sy: 0.38 }),
    S.obj("sphere", 1.95, 0.5, 0.1, 0.32, "Stone", { sim: fire(7) }), S.obj("cylinder", 1.95, 0.1, 0.1, 0.46, "Stone", { sy: 0.38 }),
    S.obj("cylinder", -1.5, 2.8, -1.65, 2.8, "Gold", { sx: 0.018, sz: 0.018 }),
    S.obj("mesh", -0.7, 5, -1.65, 1, "Custom", { mesh: PH.sheet(1.6, 1, 46), pcol: "#B3161F", prough: 0.7, psheen: 0.6, sim: L("cloth", "Flag", { wind: 6 }) })] };
};
