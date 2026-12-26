"use strict";
// Pixel Scape showcase: ready-made scenes that use everything the app can do: detailed mountains, plants, deep clouds, water,
// weather, moods and a real lens. They are ordinary scenes: every part can be selected, changed and saved.
// make(name) -> scene. Growing the plants takes up to a second, so a scene is only made when somebody opens it.
const S = require("./scene.js"), PL = require("./plants.js"), MOOD = require("./mood.js"), CT = require("./controls.js");

const start = (o, objs) => S.withDefaults(Object.assign({ sky: "Noon", sunAz: 200, sunAlt: 38, haze: 12, fog: 0, fogH: 1, clouds: 50, cloud3d: 1, water: false, ground: true, waterLvl: 0, camLook: "Filmic" }, o, { objs: objs || [] }));
const hill = (x, z, s, h, seed, o) => S.obj("terrain", x, 0, z, s, "Stone", Object.assign({ h, seed, rough: 0.56, erosion: 1, detail: 85, weather: 70 }, o));
// one plant, or a field of them with { count, area }, standing on whatever is already in the scene
function plant(sc, kind, x, z, set, o) {
  const s = PL.settings(Object.assign({ kind, seed: 1 + sc.objs.length * 7 }, set)), p = S.obj("mesh", x, 0, z, 1, "Matte", Object.assign({ vc: true, smooth: false }, o)), r = PL.build(s, PL.groundOf(sc, p, s, 1));
  p.mesh = r.model; p.s = r.half; p.y = +r.mid.toFixed(3); p.plant = Object.assign({}, r.settings, { half: r.half }); p.plant.at = PL.spotOf(p); sc.objs.push(p); return p;
}
const mood = (sc, name, amt, then) => { MOOD.apply(sc, MOOD.MOODS.find((m) => m.name === name), amt, S.SKIES); return Object.assign(sc, then); };
const thing = (type, x, y, z, s, finish, o) => { const q = S.obj(type, x, y, z, s, S.MATS[finish] ? finish : "Matte", o); return S.MATS[finish] ? q : Object.assign(S.finish(q, finish), o); };
// the lens looks from a point at a point: easier to compose with than angles
function look(from, to, fov) { const d = from.map((v, i) => v - to[i]), l = Math.hypot(...d); return { tx: to[0], ty: to[1], tz: to[2], dist: l, pitch: Math.asin(d[1] / l) * 180 / Math.PI, yaw: Math.atan2(d[0], d[2]) * 180 / Math.PI, fov }; }
const above = (sc, x, z, up) => [x, Math.max(0, ...sc.objs.filter((o) => o.type === "terrain").map((o) => CT.terrainY(o, x, z) || 0)) + up, z];

// a street lantern: post, foot, four-sided glass with the flame in it, and a pointed roof
function lantern(sc, x, y, z) {
  const iron = { pcol: "#15171B", prough: 0.4 };
  sc.objs.push(thing("cylinder", x, y + 0.85, z, 0.95, "Steel", { ...iron, sx: 0.045, sz: 0.045 }), thing("cylinder", x, y + 0.04, z, 0.2, "Steel", { ...iron, sy: 0.4 }), thing("cube", x, y + 1.82, z, 0.17, "Steel", { ...iron, sy: 0.12, ry: 20 }),
    thing("cube", x, y + 2.04, z, 0.13, "Lamp", { pcol: "#FFA84A", pglow: 3.2, sy: 1.5, ry: 20 }), thing("cone", x, y + 2.36, z, 0.25, "Steel", { ...iron, sy: 0.5, ry: 20 }), S.light(x, y + 2.04, z + 0.3, "#FF9A3C", 110, 7, { s: 0.004, glow: false }));
}
const SCENES = {
  "Pine Ridge": () => {
    const sc = start({ clouds: 55, haze: 26, fog: 14, fogH: 1.4 }, [hill(0, -46, 34, 22, 33, { snow: 60 }), hill(-40, -34, 24, 13, 12, { snow: 75 }), hill(38, -38, 26, 15, 71, { snow: 70 }), hill(0, 0, 20, 2.2, 5, { rough: 0.35, snow: 100 })]);
    sc.cam = look([1.5, 3.2, 16], [0, 5.2, -14], 46);
    for (const [x, z, k] of [[-6.5, 4, 1.05], [-9.5, 0, 0.9], [7.6, 3, 1], [10.5, -2, 0.85]]) plant(sc, "Pine", x, z, { size: k });
    plant(sc, "Pine", 0, -10, { count: 26, area: 15 }); plant(sc, "Meadow", 1, 9, { count: 2400, area: 7, quality: "High" });
    return Object.assign(sc, { sunCol: "#FFC27A", fog: 4, fogH: 1.2, haze: 7, sunAz: 62, sunAlt: 20, clouds: 42, sunPow: 190, fxContrast: 14, fxSat: 12, fxWarm: 10, camEV: 0.2 });
  },
  "Birch Lake": () => {
    const sc = start({ water: true, ground: false, waveH: 0.02, waveSize: 0.6, ripple: 0.4, clarity: 0 }, [hill(-16, -6, 13, 1.6, 8, { rough: 0.35, snow: 100 }), hill(17, -10, 14, 1.8, 14, { rough: 0.35, snow: 100 }), hill(0, -48, 34, 13, 21, { snow: 90 })]);
    sc.cam = look([0, 1.3, 13], [0, 3, -10], 45);
    plant(sc, "Birch", -13, -5, { count: 14, area: 8, season: "Autumn" }); plant(sc, "Birch", 14, -9, { count: 14, area: 8, season: "Autumn" }); plant(sc, "Pine", 18, -14, { count: 10, area: 7 }); plant(sc, "Reeds", -8, 1.5, { count: 160, area: 3.5 });
    return mood(sc, "Misty morning", 60, { sunAz: 225, sunAlt: 24, sunPow: 150, haze: 14, fog: 6, clouds: 42, fxSat: 12, fxFade: 0, fxContrast: 14, fxGlow: 8, fxRays: 15 });
  },
  "Storm Coast": () => {
    const sc = start({ water: true, ground: false, waveH: 0.55, waveSize: 2.2, ripple: 1.4, foam: 60, wind: 60, rain: 45, wxWind: 70 }, [hill(-15, -12, 15, 11, 52, { rough: 0.62, tlook: "Volcanic", snow: 100 }), hill(6, -4, 3.6, 3.4, 9, { rough: 0.66, tlook: "Volcanic", snow: 100 }), hill(12, -20, 7, 8, 27, { rough: 0.64, tlook: "Volcanic", snow: 100 })]);
    sc.cam = look([3, 2, 14], [-1, 2.6, -8], 48); return mood(sc, "Storm", 70, { clouds: 62, sunAz: 190, sunAlt: 16, sunPow: 170, ambPow: 150, camEV: 1.5, haze: 20, fog: 6, fxGrain: 4, fxSat: -12, fxVig: 24 });
  },
  "Palm Lagoon": () => {
    const sc = start({ water: true, ground: false, waveH: 0.05, ripple: 0.7, clarity: 0, waterCol: "#12A7AC", waterRefl: 55, foam: 20, clouds: 45 }, [hill(-8, -3, 10, 1.7, 5, { rough: 0.24, tlook: "Desert", snow: 100 }), hill(20, -34, 20, 13, 44, { snow: 100 }), hill(-14, -44, 20, 9, 45, { snow: 100 })]);
    sc.cam = look([4, 1.6, 12], [-2.5, 2.6, -4], 48);
    for (const [x, z, k] of [[-4.4, -1.5, 1], [-7.5, -1.5, 1.15], [-10, 0, 0.9], [-5.5, -6, 1.05]]) plant(sc, "Palm", x, z, { size: k, steep: 90 }); plant(sc, "Fern", -8.5, 0, { count: 40, area: 5 }); plant(sc, "Bush", -9, -2, { count: 9, area: 4 });
    return Object.assign(sc, { sunAz: 50, sunAlt: 42, sunPow: 130, haze: 6, fxContrast: 14, fxSat: 14 });
  },
  "Dune Sculpture": () => {
    const sc = start({ clouds: 12, cloud3d: 0, haze: 14, camDof: true, camF: 2, camFocus: 0 }, [hill(-14, -26, 24, 5, 61, { rough: 0.3, tlook: "Desert", snow: 100 }), hill(24, -34, 26, 7, 64, { rough: 0.32, tlook: "Desert", snow: 100 }),
      thing("torus", 0, 2.1, 0, 2, "Gold", { rx: 78, ry: 24 }), thing("sphere", 0, 2.1, 0, 0.85, "Chrome"), thing("sphere", 2.9, 0.55, 1.6, 0.55, "Emerald"), thing("sphere", -2.7, 0.4, 1.9, 0.4, "Copper")]);
    sc.cam = look([-3.4, 1.7, 9.5], [0, 1.9, 0], 40); return Object.assign(sc, { sunCol: "#FFC890", sunAz: 60, sunAlt: 19, sunPow: 170, clouds: 34, cloud3d: 1, haze: 6, fxContrast: 14, fxSat: 8 });
  },
  "Winter Lantern": () => {
    const sc = start({ snow: 55, snowOn: 70, wxWind: 12, clouds: 40 }, [hill(0, 0, 18, 1.4, 5, { rough: 0.3, tlook: "Arctic", snow: 0 }), hill(-6, -40, 30, 15, 33, { tlook: "Arctic", snow: 10 })]);
    sc.cam = look([0.5, 2.3, 11], [0, 2.6, -4], 44);
    for (const [x, z, k] of [[-5, -1, 0.9], [-7.5, -5, 1], [5.6, -2, 0.95], [8.5, -6, 1.05], [1.5, -9, 0.9]]) plant(sc, "Pine", x, z, { size: k });
    for (const [x, z] of [[-1.9, 2.6], [2.1, 0.2], [-1.3, -3.6]]) { const y = above(sc, x, z, 0)[1]; lantern(sc, x, y, z); }
    return mood(sc, "Moonlight", 90, { sunAlt: 26, sunPow: 60, ambPow: 80, camEV: 0.1, fxWarm: -8, fxSat: 6, fxGrain: 0, camBloom: 55, fxGlow: 26 });
  },
  "Meadow Oak": () => {
    const sc = start({ clouds: 48 }, [hill(0, 0, 18, 1.6, 15, { rough: 0.3, snow: 100 }), hill(-30, -40, 24, 8, 12, { snow: 100 }), hill(24, -46, 28, 10, 36, { snow: 100 })]);
    sc.cam = look([2.5, 1.9, 10.5], [-0.6, 3.3, 0], 46); plant(sc, "Oak", -2, -1, { size: 1.05, lush: 100, quality: "High" }); plant(sc, "Meadow", 0, 4, { count: 2600, area: 6, lush: 90, quality: "High" }); plant(sc, "Grass", 0, -6, { count: 3000, area: 9, quality: "High" }); plant(sc, "Bush", 6, -6, { count: 7, area: 5 });
    return Object.assign(sc, { sunAz: 40, sunAlt: 33, haze: 5, sunPow: 140, fxContrast: 14, fxSat: 14, fxWarm: 8 });
  },
  "Glass Orchard": () => {
    const sc = start({ clouds: 38, camDof: true, camF: 4, camLook: "Punchy" }, [thing("cube", 0, -0.02, 1, 6, "Car paint", { pcol: "#0B0D12", prough: 0.05, pmet: 0.1, sy: 0.025, sz: 0.917 }), hill(-16, -44, 26, 11, 33, { snow: 60 }), hill(26, -48, 26, 9, 12, { snow: 60 })]); const list = [["Glass", 0, 0, 1], ["Emerald", 2.3, 0.6, 0.7], ["Gummy", -2.1, 0.9, 0.75], ["Car paint", 1.2, 2.2, 0.45], ["Jade", -0.9, 2.4, 0.4], ["Copper", -3.6, -0.8, 0.9], ["Porcelain", 3.7, -1.2, 0.95], ["Milk", 0.3, -2.8, 0.8], ["Velvet", -1.9, -2.6, 0.7]];
    for (const [f, x, z, r] of list) sc.objs.push(thing("sphere", x, r + 0.13, z, r, f)); sc.cam = look([0.6, 2.2, 9], [0, 0.8, 0], 32); return Object.assign(sc, { sunAz: 115, sunAlt: 28, haze: 6, sunPow: 140, fxContrast: 8 });
  },
};
const NAMES = Object.keys(SCENES);
function make(name) { const f = SCENES[name]; if (!f) throw new Error("No scene called " + name); const s = f(); s.name = name; return s; }
module.exports = { NAMES, make };
