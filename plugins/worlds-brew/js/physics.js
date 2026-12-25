"use strict";
// Pixel Scape physics (host-free: no Three.js, no window). The front door to the simulations:
//   o.sim      = { kind: "solid" | "break" | "cloth" | "smoke" | "flow" | "liquid", on, start, ...settings }   on any object
//   scene.sea  = { on, height, length, dir, ... }   open water in place of the flat sheet (needs scene.water)
//   scene.physics = { gravity }
// Only these settings are saved. bake() works a scene out from them, frame by frame, and the same settings always give the
// same result, so results are worked out again after loading and never stored in the file.
//   const res = await bake(scene, { rapier, sceneAt }, { progress, stop })   times and lengths come from scene.motion
//   setTime(res, t); then renderer/simview.js draws it, or snapshot(scene, res, t) gives a plain scene of ordinary models
const S = require("./scene.js"), H = require("./simshape.js"), B = require("./simbreak.js"), C = require("./simcloth.js"), W = require("./simsea.js"), K = require("./simsmoke.js"), L = require("./simliquid.js");
const { clamp, qrot } = H;

// ---- settings: [key, name, min, max, step, start value, help]. A list instead of min = a choice; "toggle" = on / off
const START = ["start", "Starts at", 0, 600, 0.1, 0, "Seconds into the film before this begins."];
const BODY = [
  ["dens", "Weight", 20, 8000, 10, 600, "How heavy the material is, in kilos per cubic metre. Below 1000 it floats."],
  ["bounce", "Bounce", 0, 95, 1, 15, "How much it springs back from a hit."], ["grip", "Grip", 0, 150, 1, 60, "How well it holds instead of sliding."],
  ["push", "Throw", 0, 60, 0.5, 0, "Speed it starts with, in metres a second."], ["dir", "Throw direction", 0, 360, 1, 0, "Which way it is thrown, seen from above."],
  ["lift", "Throw angle", -90, 90, 1, 0, "Up or down: 90 is straight up."], ["spin", "Spin", -10, 10, 0.1, 0, "Turns a second as it is thrown."], START];
const KINDS = {
  solid: { name: "Solid", help: "Falls, bounces, rolls, floats and knocks into other things.", params: BODY },
  break: { name: "Breaks", help: "Falls like a solid and shatters into pieces.", params: [
    ["pieces", "Pieces", 2, 300, 1, 40, "How many pieces it is cut into."], ["pattern", "Pattern", B.PATTERNS, 0, 0, "Chunks", "The shape of the pieces."],
    ["when", "Breaks", ["Hit", "Time", "Start"], 0, 0, "Hit", "On a hard hit, at a set time, or straight away."], ["time", "Break time", 0, 600, 0.1, 1, "Seconds into the film when it breaks, if set to Time."],
    ["strength", "Strength", 0, 100, 1, 30, "How hard a hit it can take."], ["spread", "Spread", 5, 100, 1, 100, "How far the cracks run from the hit. At 100 all of it comes apart."], ["blast", "Blast", 0, 40, 0.5, 0, "Pushes the pieces outwards as it breaks."],
    ["anchor", "Fixed at the bottom", "toggle", 0, 0, false, "The bottom row stays put, as in a wall."],
    ["hx", "Break point X", -100, 100, 1, 0, "Where the cracks gather, left to right."], ["hy", "Break point Y", -100, 100, 1, 0, "Where the cracks gather, bottom to top."], ["hz", "Break point Z", -100, 100, 1, 0, "Where the cracks gather, back to front."], ["rough", "Rough breaks", 0, 100, 1, 40, "How uneven the broken faces are. Glass 0 to 5, stone 40, wood 70."], ["chips", "Chips", 0, 1000, 10, 150, "How many small bits fly off the breaks."], ["dust", "Dust", 0, 100, 1, 30, "The cloud of dust that comes out as it breaks. 0 = none."], ["dcol", "Dust colour", "colour", 0, 0, "#B9AEA0", "The colour of the dust."],
    ["seed", "Variation", 1, 99, 1, 1, "Another set of pieces."]].concat(BODY) },
  cloth: { name: "Cloth", help: "Hangs, folds, flaps and drapes over things. Closed models become cushions and balloons.", params: [
    ["pin", "Held at", C.PINS, 0, 0, "Top edge", "The part that stays where it is."], ["release", "Let go at", 0, 600, 0.1, 0, "Seconds into the film when the held part is let go. 0 = never."],
    ["weight", "Weight", 20, 2000, 10, 200, "Grams per square metre: silk 60, cotton 200, leather 900."], ["stretch", "Stretch hold", 0, 100, 1, 90, "How little it stretches. Low values act like rubber."], ["stiff", "Stiffness", 0, 100, 1, 15, "How much it resists folding."],
    ["damp", "Calm", 0, 100, 1, 8, "How quickly movement dies down."], ["wind", "Wind", 0, 30, 0.1, 0, "Wind speed in metres a second."], ["windDir", "Wind direction", 0, 360, 1, 90, "Which way the wind blows, seen from above."], ["gust", "Gusts", 0, 100, 1, 50, "How uneven the wind is."],
    ["air", "Air inside", 0, 250, 1, 0, "For closed models: how full of air it is. 100 keeps its size, 0 is empty."], ["grip", "Grip", 0, 100, 1, 40, "How well it holds on to what it touches."], ["slack", "Slack", 0, 30, 1, 0, "Extra cloth, for deeper folds."],
    ["thick", "Gap", 1, 60, 1, 8, "Millimetres kept between the cloth and other things."], ["self", "Folds touch", "toggle", 0, 0, true, "Stops the cloth passing through itself."], ["quality", "Accuracy", 6, 50, 1, 18, "More steps a frame: firmer cloth, longer wait."], START] },
  smoke: { name: "Smoke and fire", help: "Smoke, steam, dust or flames rising from this object.", params: [
    ["thick", "Density", 5, 100, 1, 70, "How thick the smoke is."], ["fire", "Flames", 0, 100, 1, 0, "How much of it burns."], ["heat", "Heat", 0, 100, 1, 70, "Hot smoke rises faster."], ["rise", "Lift", 0, 100, 1, 50, "How strongly heat makes it rise."], ["heavy", "Sink", 0, 100, 1, 0, "Makes the smoke itself heavy, for ground mist and dust."],
    ["jet", "Jet", 0, 15, 0.1, 0.4, "Upward push at the source."], ["swirl", "Swirl", 0, 100, 1, 45, "Small curls and rolls."], ["fade", "Lasts", 0.3, 30, 0.1, 4, "Seconds before the smoke thins out."], ["blast", "Blast", 0, 30, 0.5, 0, "One hard push outwards at the start."],
    ["wind", "Wind", 0, 10, 0.1, 0, "Wind speed in metres a second."], ["windDir", "Wind direction", 0, 360, 1, 90, "Which way the wind blows, seen from above."], ["stop", "Stops at", 0, 600, 0.1, 0, "Seconds into the film when no more comes out. 0 = never."],
    ["tall", "Height", 0.5, 60, 0.1, 5, "Height of the space the smoke can fill, in metres."], ["wide", "Width", 0.5, 60, 0.1, 3, "Width of that space, in metres."], ["detail", "Detail", 24, 160, 4, 72, "Finer smoke takes longer and uses more memory."],
    ["tint", "Colour", "colour", 0, 0, "#C9CCD2", "Colour of the smoke."], ["seed", "Variation", 1, 99, 1, 1, "Another run of the same smoke."], ["hide", "Hide the source", "toggle", 0, 0, false, "Shows only the smoke."], START] },
  flow: { name: "Running water", help: "A spring, a burst of water or rain that runs downhill and fills hollows.", params: [
    ["mode", "Source", W.MODES, 0, 0, "Spring", "Spring flows from this object, Dam burst lets the object go as water, Rain falls over the area."], ["rate", "Amount", 1, 20000, 1, 200, "Litres a second."], ["area", "Area", 1, 200, 0.5, 12, "Width of the area it can reach, in metres."], ["detail", "Detail", 32, 256, 8, 128, "Finer water takes longer."],
    ["drag", "Drag", 0, 100, 1, 12, "How much the ground slows it."], ["open", "Runs off the edge", "toggle", 0, 0, true, "Water leaves at the border of the area. Off = it piles up there."], ["wcol", "Colour", "colour", 0, 0, "#1E5A66", "Colour of deep water."], ["clear", "Clarity", 0, 100, 1, 60, "How far you can see into it."], ["foam", "Foam", 0, 100, 1, 55, "White water where it runs fast."], ["stop", "Stops at", 0, 600, 0.1, 0, "Seconds into the film when no more comes out. 0 = never."], START] },
  liquid: { name: "Liquid", help: "Real liquid that pours, splashes and breaks into drops. The object turns into it.", params: [
    ["mode", "Source", L.MODES, 0, 0, "Pour", "Pour is a stream as wide as the object, Block turns the object into liquid, Pool only fills the bottom."], ["rate", "Amount", 0.5, 2000, 0.5, 30, "Litres a second."], ["pool", "Pool depth", 0, 20, 0.01, 0, "Liquid already standing at the bottom, in metres."],
    ["area", "Area", 0.3, 60, 0.1, 3, "Width of the space the liquid can fill, in metres."], ["tall", "Height", 0.2, 40, 0.1, 3, "Height of that space, in metres."], ["detail", "Detail", 24, 128, 4, 56, "Finer liquid takes longer and uses more memory."],
    ["walls", "Glass box", "toggle", 0, 0, false, "Invisible walls hold the liquid in. Off = it runs out of the area. A Pool always has them."], ["thick", "Thickness", 0, 100, 1, 0, "Water 0, paint 45, honey 75."], ["push", "Throw", 0, 30, 0.1, 0, "Speed a block of liquid starts with, in metres a second."],
    ["dir", "Direction", 0, 360, 1, 0, "Which way it is poured or thrown, seen from above."], ["tilt", "Pour angle", 0, 180, 1, 0, "0 pours straight down, 90 sideways, 180 is a fountain."],
    ["wcol", "Colour", "colour", 0, 0, "#BFE6EE", "Colour of the liquid."], ["clear", "Clarity", 0, 100, 1, 96, "Clear like water or solid like paint."], ["rough", "Dullness", 0, 100, 1, 2, "Shiny or matt surface."],
    ["stop", "Stops at", 0, 600, 0.1, 0, "Seconds into the film when no more comes out. 0 = never."], ["seed", "Variation", 1, 99, 1, 1, "Another splash of the same kind."], START] }
};
const SEA = [["height", "Wave height", 0, 12, 0.05, 0.6, "Low point to high point of the big waves, in metres."], ["length", "Wave length", 1, 200, 0.5, 14, "Metres from one big crest to the next."], ["dir", "Direction", 0, 360, 1, 30, "Which way the waves travel."], ["spread", "Mix", 0, 100, 1, 45, "Low = neat rows, high = waves from many sides."],
  ["chop", "Sharp crests", 0, 130, 1, 70, "Rounded swell or pointed waves."], ["detail", "Small waves", 0, 150, 1, 60, "How much fine wave there is on top of the swell."], ["foam", "Foam", 0, 100, 1, 40, "White water on the crests."], ["speed", "Speed", 5, 300, 1, 100, "Percent of real speed."], ["loop", "Repeats after", 0, 60, 0.5, 0, "Seconds until the sea is back where it began, for looping clips. 0 = never."],
  ["rings", "Rings and wakes", "toggle", 0, 0, true, "Things that fall in or float make waves of their own."], ["seed", "Variation", 1, 99, 1, 1, "Another sea of the same kind."]];
const LOOKS = {
  solid: { Crate: { dens: 450, bounce: 10, grip: 60 }, "Beach ball": { dens: 40, bounce: 75, grip: 50 }, "Bowling ball": { dens: 1300, bounce: 8, grip: 15 }, Rubber: { dens: 1100, bounce: 80, grip: 110 }, Ice: { dens: 917, bounce: 5, grip: 3 }, Iron: { dens: 7800, bounce: 12, grip: 40 } },
  break: { "Stone wall": { dens: 2400, pieces: 90, pattern: "Chunks", when: "Hit", strength: 12, spread: 22, anchor: true, blast: 0, bounce: 4, grip: 80, rough: 55, chips: 350, dust: 60 }, Window: { dens: 2500, pieces: 110, pattern: "Glass", when: "Hit", strength: 2, spread: 60, anchor: false, blast: 0.6, bounce: 10, grip: 35, rough: 0, chips: 400, dust: 0 }, Explode: { dens: 1800, pieces: 90, pattern: "Impact", when: "Time", time: 1, blast: 9, spread: 100, anchor: false, rough: 60, chips: 500, dust: 80 }, Vase: { dens: 2000, pieces: 45, pattern: "Impact", when: "Hit", strength: 8, spread: 100, anchor: false, blast: 0.5, bounce: 8, hy: -80, rough: 12, chips: 260, dust: 15 }, Timber: { dens: 600, pieces: 40, pattern: "Splinters", when: "Hit", strength: 25, spread: 50, anchor: false, blast: 0, rough: 75, chips: 300, dust: 8, dcol: "#C9A777" } },
  cloth: { Flag: { pin: "Left edge", weight: 110, stretch: 95, stiff: 6, wind: 7, gust: 60, damp: 3, air: 0 }, Curtain: { pin: "Top edge", weight: 400, stretch: 95, stiff: 20, wind: 1.5, gust: 80, slack: 4, air: 0 }, "Silk drop": { pin: "Nothing", weight: 60, stretch: 92, stiff: 2, wind: 0, grip: 20, damp: 6, air: 0 }, Tablecloth: { pin: "Nothing", weight: 260, stretch: 95, stiff: 18, wind: 0, grip: 60, air: 0 }, Leather: { pin: "Nothing", weight: 900, stretch: 98, stiff: 65, wind: 0, grip: 60, air: 0 }, Cushion: { pin: "Nothing", weight: 300, stretch: 85, stiff: 20, air: 85, wind: 0 }, Balloon: { pin: "Nothing", weight: 60, stretch: 60, stiff: 5, air: 130, wind: 1, gust: 60 } },
  smoke: { Campfire: { fire: 85, thick: 35, heat: 90, rise: 60, swirl: 55, jet: 0.5, fade: 1.6, tint: "#4A4A4E", heavy: 0, blast: 0 }, Chimney: { fire: 0, thick: 65, heat: 55, rise: 45, swirl: 40, jet: 1.2, fade: 6, wind: 1.2, tint: "#9A9CA1", heavy: 0, blast: 0 }, Steam: { fire: 0, thick: 30, heat: 80, rise: 60, swirl: 35, jet: 1, fade: 1.2, tint: "#FFFFFF", heavy: 0, blast: 0 }, Explosion: { fire: 100, thick: 100, heat: 100, rise: 75, swirl: 70, jet: 0, fade: 5, blast: 14, stop: 0.25, tint: "#3A3632", heavy: 0 }, "Ground mist": { fire: 0, thick: 45, heat: 0, rise: 0, heavy: 45, swirl: 25, jet: 0, fade: 12, tint: "#DDE4EA", blast: 0 }, "Coloured smoke": { fire: 0, thick: 90, heat: 45, rise: 40, swirl: 65, jet: 2, fade: 7, tint: "#FF3D8B", heavy: 0, blast: 0 } },
  flow: { Spring: { mode: "Spring", rate: 120, drag: 12 }, River: { mode: "Spring", rate: 2500, drag: 8, area: 24 }, "Dam burst": { mode: "Dam burst", drag: 4 }, Downpour: { mode: "Rain", rate: 1500, drag: 15 } },
  liquid: { Water: { mode: "Pour", rate: 30, thick: 0, wcol: "#BFE6EE", clear: 96, rough: 2, tilt: 0 }, "Water block": { mode: "Block", thick: 0, wcol: "#BFE6EE", clear: 96, rough: 2 }, Fountain: { mode: "Pour", rate: 60, thick: 0, tilt: 172, wcol: "#D5EEF2", clear: 96, rough: 2 }, Milk: { mode: "Pour", rate: 20, thick: 12, wcol: "#F6F1E6", clear: 0, rough: 12, tilt: 0 }, Honey: { mode: "Pour", rate: 6, thick: 78, wcol: "#E8930C", clear: 82, rough: 3, tilt: 0 }, Paint: { mode: "Block", thick: 45, wcol: "#D81E5B", clear: 0, rough: 16 } },
  sea: { "Calm lake": { height: 0.08, length: 3, spread: 70, chop: 40, foam: 0, detail: 70 }, Breeze: { height: 0.5, length: 11, spread: 50, chop: 70, foam: 25, detail: 60 }, "Open sea": { height: 1.8, length: 32, spread: 45, chop: 85, foam: 40, detail: 60 }, Storm: { height: 5, length: 60, spread: 35, chop: 105, foam: 75, detail: 80 }, Swell: { height: 1.2, length: 40, spread: 12, chop: 60, foam: 0, detail: 20 } }
};
const table = (list) => { const o = {}; for (const p of list) o[p[0]] = p[5]; return o; };
const DEFAULTS = {}; for (const k in KINDS) DEFAULTS[k] = Object.assign({ kind: k, on: true }, table(KINDS[k].params)); DEFAULTS.sea = Object.assign({ on: true }, table(SEA));
// settings read from a file: fill the gaps, pull everything into range, drop what is not known
function clean(kind, s) {
  const list = kind === "sea" ? SEA : KINDS[kind] && KINDS[kind].params; if (!list) return null; const out = Object.assign({}, DEFAULTS[kind]); if (!s || typeof s !== "object") return out; out.on = s.on !== false;
  for (const [k, , a, b, , d] of list) { const v = s[k]; if (v === undefined) continue; if (Array.isArray(a)) out[k] = a.includes(v) ? v : d; else if (a === "toggle") out[k] = !!v; else if (a === "colour") out[k] = /^#[0-9a-f]{6}$/i.test(v) ? v : d; else out[k] = Number.isFinite(v) ? clamp(v, a, b) : d; } return out;
}
const look = (kind, name, s) => Object.assign(clean(kind, s), (LOOKS[kind] || {})[name] || {});
const gravity = (scene) => { const g = scene.physics && scene.physics.gravity; return Number.isFinite(g) ? clamp(g, 0, 50) : 9.81; };
const simOf = (o) => (o.sim && KINDS[o.sim.kind] && o.sim.on !== false && H.canSim(o) ? clean(o.sim.kind, o.sim) : null);
const seaOf = (scene) => (scene.water && scene.sea && scene.sea.on !== false ? clean("sea", scene.sea) : null);
const has = (scene) => !!seaOf(scene) || scene.objs.some(simOf);

// ---- baking
const kept = new Map();   // finished parts by their settings: changing the smoke does not work the cloth out again
function keep(key, v) { kept.delete(key); kept.set(key, v); while (kept.size > 24) kept.delete(kept.keys().next().value); return v; }
const seas = new Map(); function seaFor(s) { const k = JSON.stringify(s); let v = seas.get(k); if (!v) { if (seas.size > 5) seas.clear(); seas.set(k, v = [new W.Sea(s), new W.Sea(s)]); } return v; }
function plan(scene) { // what will be worked out, and the key that says whether it still fits the scene
  const m = scene.motion || {}, fps = clamp(Number.isFinite(m.fps) ? m.fps : 30, 1, 120), dur = clamp(Number.isFinite(m.dur) ? m.dur : 5, 0.1, 600), frames = Math.round(dur * fps) + 1;
  const tracks = (id) => JSON.stringify((m.tracks || []).filter((t) => t.on === id && !t.off)), list = scene.objs.filter((o) => o.type !== "light").map((o) => { const s = simOf(o); return { o, s, moves: tracks(o.id) !== "[]", key: H.shapeKey(o) + (s ? JSON.stringify(s) : "") + tracks(o.id) }; });
  const sea = seaOf(scene), base = JSON.stringify([fps, frames, gravity(scene), H.floorAt(scene), scene.water ? scene.waterLvl || 0 : null, sea]), solid = list.filter((q) => q.s && (q.s.kind === "solid" || q.s.kind === "break")), wall = list.filter((q) => !q.s || !["flow", "cloth", "liquid"].includes(q.s.kind));
  const still = JSON.stringify(wall.map((q) => [q.o.id, q.key]));   // smoke settings don't move things, but its object is in the way
  return { fps, dur, frames, list, sea, base, solid, keyBodies: "b" + base + JSON.stringify(list.filter((q) => !q.s || q.s.kind === "solid" || q.s.kind === "break").map((q) => [q.o.id, q.key])), still, key: base + JSON.stringify(list.map((q) => [q.o.id, q.key])) };
}
const stale = (scene, res) => !res || plan(scene).key !== res.key;
const pause = () => new Promise((r) => { if (typeof MessageChannel === "undefined" || typeof window === "undefined") return setImmediate(r); const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
/* ctx: { rapier: the started collision engine (only needed for solid and breaking things), sceneAt(t): the scene as its
   keyframes pose it }. hooks: { progress(0..1, what), stop() -> true to cancel }. Gives null when cancelled. */
async function bake(scene, ctx, hooks) {
  ctx = ctx || {}; hooks = hooks || {}; const p = plan(scene), { fps, frames } = p, g = gravity(scene), floor = H.floorAt(scene), res = { key: p.key, fps, frames, dur: p.dur, ids: p.list.map((q) => q.o.id), bodies: null, cloth: new Map(), smoke: new Map(), dust: new Map(), flow: new Map(), liquid: new Map(), sea: p.sea, rings: null, level: scene.waterLvl || 0, warnings: [], bytes: 0 };
  const jobs = [], posed = new Map(), poseScene = (t) => { if (!ctx.sceneAt) return scene; const f = Math.round(t * fps * 4) / 4; let s = posed.get(f); if (!s) { if (posed.size > 12) posed.clear(); posed.set(f, s = ctx.sceneAt(scene, f / fps)); } return s; };
  const at = (q) => (t) => { const o = q.moves ? poseScene(t).objs.find((x) => x.id === q.o.id) || q.o : q.o, P = H.place(o); return [[P.x, P.y, P.z], P.q]; };
  let done = 0; let gap = 40;   // milliseconds of work between two looks at the window; grows when the window is slow to draw
  const run = async (name, count, step) => { let last = Date.now(); for (let f = 0; f < count; f++) { step(f); if (Date.now() - last > gap) { hooks.progress && hooks.progress((done + (f + 1) / count) / jobs.length, name); const t = Date.now(); await pause(); last = Date.now(); gap = clamp((last - t) * 3, 40, 500); if (hooks.stop && hooks.stop()) return false; } } done++; return true; };
  // 1. solid and breaking things, all in one world
  if (p.solid.length) jobs.push(async () => {
    const old = kept.get(p.keyBodies); if (old) { res.bodies = keep(p.keyBodies, old); done++; return true; }
    if (!ctx.rapier) throw new Error("The collision engine is not loaded, so solid and breaking objects can't be worked out.");
    let near = null; if (scene.water) { const pair = p.sea && seaFor(p.sea); let f0 = -1; const L = scene.waterLvl || 0; near = (x, z, t) => { if (!pair) return [L, 0]; const f = Math.max(0, Math.floor(t * fps + 1e-6)); if (f !== f0) { pair[0].set(f / fps); pair[1].set((f + 1) / fps); f0 = f; } const k = t * fps - f, a = pair[0].height(x, z), b = pair[1].height(x, z); return [L + a + (b - a) * k, (b - a) * fps]; }; }
    const w = B.solids(scene, p.solid.map((q) => q.o), { rapier: ctx.rapier, sceneAt: p.list.some((q) => q.moves) ? (t) => poseScene(t) : null, seaAt: near }, { fps, gravity: g, defaults: DEFAULTS }), F = [w.frame()];
    try { if (!await run("Falling and breaking", frames - 1, () => { w.step(); F.push(w.frame()); })) return false; } finally { w.done(); }
    res.bodies = keep(p.keyBodies, { F, count: w.count, warn: w.warn, units: w.units.map((u) => ({ id: u.id, k: u.k, first: u.first, brokeAt: u.brokeAt, flat: u.flat, chips: null, raw: u.pieces ? u : null, pieces: u.pieces && u.pieces.map((q) => ({ c: q.c, vol: Math.abs(q.vol), r: q.r })) })) });
    for (const u of res.bodies.units) if (u.raw) { if (u.brokeAt >= 0) { u.burst = u.raw.burst; u.chips = B.chips(u.raw, F, { fps, gravity: g, floor, solids: block(u.raw.o) }); u.flat = u.raw.flat; } delete u.raw; } return true;
  });
  // where things are while other simulations run
  const block = (skip) => { const out = []; for (const q of p.list) { if (q.o === skip || (q.s && (q.s.kind === "cloth" || q.s.kind === "flow" || q.s.kind === "liquid"))) continue; const body = H.solid(q.o); if (!body) continue; const u = res.bodies && res.bodies.units.find((x) => x.id === q.o.id);
      if (!u) { out.push(q.moves && !body.terrain ? { body, at: at(q) } : { body }); continue; } out.push({ body, at: (t) => { const s = bodyAt(res, u.k, t); return s && [s.slice(0, 3), s.slice(3)]; } });
      if (u.pieces && u.brokeAt >= 0) u.pieces.map((x, i) => [x, i]).sort((a, b) => b[0].vol - a[0].vol).slice(0, 40).forEach(([x, i]) => { const ball = H.solid(S.obj("sphere", 0, 0, 0, Math.cbrt(x.vol * 0.24), "Matte")); out.push({ body: ball, at: (t) => { if (t * fps < u.brokeAt) return null; const s = bodyAt(res, u.first + i, t); return s && [s.slice(0, 3), s.slice(3)]; } }); }); } return out; };
  const env = (q) => ({ fps, gravity: g, floor, poseOf: q.moves ? (t) => { const [pos, r] = at(q)(t); return { pos, q: r }; } : null });
  for (const q of p.list) if (q.s && ["cloth", "smoke", "flow", "liquid"].includes(q.s.kind)) jobs.push(async () => {
    const kind = q.s.kind, key = kind[0] + p.base + q.o.id + q.key + p.still + p.keyBodies, old = kept.get(key); if (old) { res[kind].set(q.o.id, keep(key, old)); done++; return true; } let r;
    if (kind === "cloth") { const c = C.cloth(q.o, q.s, block(q.o), env(q)), F = [c.frame()]; if (!await run("Cloth", frames - 1, () => { c.step(); F.push(c.frame()); })) return false; r = { F, n: c.n, tri: c.tri, uv: c.uv, muv: c.muv, col: c.col, closed: c.closed }; if (!c.pins && q.s.pin !== "Nothing") res.warnings.push("Nothing to hold the cloth by was found at: " + q.s.pin + "."); }
    else if (kind === "smoke") { const cells = q.s.detail * Math.pow(Math.min(160, Math.max(q.s.wide, 0.1) / q.s.tall * q.s.detail), 2), mb = cells * 2 * frames / 1048576; if (mb > 3000) throw new Error("This smoke would need about " + Math.round(mb / 1024) + " GB of memory. Lower Detail or Width, or shorten the film.");
      const k = K.smoke(q.o, q.s, block(q.o), env(q)), F = [new Uint8Array(k.nx * k.ny * k.nz * 2)]; if (!await run("Smoke", frames - 1, () => { F.push(k.step()); })) return false; r = { F, nx: k.nx, ny: k.ny, nz: k.nz, h: k.h, min: k.min }; }
    else if (kind === "liquid") { const l = L.liquid(q.o, q.s, block(q.o), env(q)), F = [l.frame()]; let mb = 0; if (!await run("Liquid", frames - 1, () => { l.step(); const f = l.frame(); F.push(f); mb += (f.n * 15 + f.m * 4) / 1048576; if (mb > 4000) throw new Error("This liquid needs more than 4 GB of memory. Lower Detail or shorten the film."); })) return false; r = { F, R: { min: l.min, h: l.h, nx: l.nx, ny: l.ny, nz: l.nz, floor: floor != null } }; }
    else { const tops = block(q.o).filter((x) => !x.at).map((x) => x.body), out = [0, 0, 0], lowest = (floor == null ? (scene.waterLvl || 0) - 20 : floor), bed = (x, z) => { let y = lowest; for (const b of tops) { if (b.terrain) { y = Math.max(y, b.top(x, z)); continue; } const c = b.pos; if (Math.hypot(x - c[0], z - c[2]) > b.r) continue; for (let h = c[1] + b.r, i = 0; i < 40 && h > c[1] - b.r; i++) { const d = b.hit(x, h, z, out, 0); if (d < b.r * 0.01) { y = Math.max(y, h); break; } h -= d; } } return y; };   // look straight down for the first thing in the way
      const w = W.flow(q.o, Object.assign({}, q.s, { sea: scene.water ? scene.waterLvl || 0 : null }), bed, { fps }), F = [w.step()]; if (!await run("Running water", frames - 1, () => { F.push(w.step()); })) return false; r = { F, R: { N: w.N, h: w.h, x: w.x, z: w.z, bed: w.bed } }; }
    res[kind].set(q.o.id, keep(key, r)); return true;
  });
  // the dust of a break: a short puff from where it came apart, worked out as smoke
  for (const q of p.solid) if (q.s.kind === "break" && q.s.dust > 0) jobs.push(async () => {
    const u = res.bodies.units.find((x) => x.id === q.o.id), key = "d" + p.keyBodies + q.o.id, old = kept.get(key); if (!u || !u.burst) { done++; return true; } if (old) { res.dust.set(q.o.id, keep(key, old)); done++; return true; }
    const { pose, at: hit, reach } = u.burst, o = Object.assign({}, q.o, { x: pose[0], y: pose[1], z: pose[2], sim: null }, H.quatTurn(pose.slice(3))), P = H.place(o), R = Math.max(P.sx, P.sy, P.sz), k = q.s.dust / 100, c = qrot(pose.slice(3), hit[0], hit[1], hit[2], [0, 0, 0]).map((v, i) => v + pose[i]), from = u.brokeAt / fps;
    const s = clean("smoke", { tall: Math.min(40, R * 4), wide: Math.min(40, R * 5), detail: 64, thick: 10 + 45 * k, heat: 6, rise: 6, heavy: 12, swirl: 55, jet: 0, fire: 0, wind: 0, blast: Math.min(20, 1.5 + (q.s.blast || 0) * 0.8 + R), start: from, stop: from + 0.12 + 0.2 * k, fade: 1.2 + 2.5 * k, seed: q.s.seed, tint: q.s.dcol });
    // it comes out in patches, most of it near the hit
    const a = K.smoke(o, s, block(q.o), { fps, gravity: g, floor, poseOf: null, only: (x, y, z) => { const d = Math.hypot(x - c[0], y - c[1], z - c[2]); return d > reach * 1.1 ? 0 : clamp(0.25 + 1.9 * B.noise(x * 2.4 / R + q.s.seed, y * 2.4 / R, z * 2.4 / R) + 0.8 * B.noise(x * 6 / R, y * 6 / R + q.s.seed, z * 6 / R) + 0.5 * Math.exp(-d / R * 3), 0, 1); } }), F = [new Uint8Array(a.nx * a.ny * a.nz * 2)], none = F[0]; if (!await run("Dust", frames - 1, (f) => { const d = a.step(); F.push(f + 1 < u.brokeAt || !d.sum ? none : d); })) return false;
    res.dust.set(q.o.id, keep(key, { F, nx: a.nx, ny: a.ny, nz: a.nz, h: a.h, min: a.min, s })); return true;
  });
  // rings and wakes from whatever touches the sea
  if (p.sea && p.sea.rings && p.solid.length) jobs.push(async () => {
    const key = "r" + p.keyBodies, old = kept.get(key); if (old) { res.rings = keep(key, old); done++; return true; } const L = res.level, sea = seaFor(p.sea)[0], bo = res.bodies, items = []; let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (const u of bo.units) { const o = p.list.find((q) => q.o.id === u.id).o, P = H.place(o), whole = { i: u.k, r: Math.cbrt(P.sx * P.sy * P.sz), vol: 4.2 * P.sx * P.sy * P.sz }; items.push(whole); if (u.pieces) u.pieces.forEach((x, i) => items.push({ i: u.first + i, r: Math.cbrt(x.vol * 0.24), vol: x.vol, from: u.brokeAt < 0 ? 1e9 : u.brokeAt })); }
    for (const F of bo.F) for (const q of items) { const x = F[q.i * 7], y = F[q.i * 7 + 1], z = F[q.i * 7 + 2]; if (x !== x || y > L + p.sea.height + q.r * 2 || y < L - q.r * 6 - 3) continue; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); }
    if (a > b) { done++; return true; } const size = clamp(Math.max(b - a, d - c) + Math.max(8, p.dur * 3), 8, 80), R = W.ripples({ x: (a + b) / 2, z: (c + d) / 2, size }, { fps }), F = [];
    if (!await run("Rings on the water", frames, (f) => { sea.set(f / fps); const B1 = bo.F[f], list = []; for (const q of items) { const x = B1[q.i * 7]; if (x !== x || (q.from != null && f < q.from)) continue; const z = B1[q.i * 7 + 2]; list.push([x, B1[q.i * 7 + 1], z, q.r, q.vol, L + sea.height(x, z)]); } F.push(R.step(list)); })) return false;
    res.rings = keep(key, { F, N: R.N, L: R.L, x: R.x, z: R.z }); return true;
  });
  for (const j of jobs) { if (hooks.stop && hooks.stop()) return null; if (!await j()) return null; }
  if (res.bodies) res.warnings.push(...res.bodies.warn);
  const sum = (F) => F.reduce((s, f) => s + (f.byteLength || (f.D ? f.D.byteLength + f.V.byteLength : f.I ? f.n * 15 + f.m * 4 : 0)), 0); for (const m of [res.cloth, res.smoke, res.dust, res.flow, res.liquid]) for (const r of m.values()) res.bytes += sum(r.F); if (res.bodies) res.bytes += sum(res.bodies.F); if (res.rings) res.bytes += sum(res.rings.F);
  hooks.progress && hooks.progress(1, "Done"); return res;
}

// ---- playing back: any moment, in any order
const spotAt = (res, t) => { const f = clamp(t * res.fps, 0, res.frames - 1), i = Math.min(res.frames - 1, Math.floor(f + 1e-4)), j = Math.min(res.frames - 1, i + 1); return [i, j, clamp(f - i, 0, 1)]; };
function bodyAt(res, i, t, F) { F = F || res.bodies.F; const [a, b, k] = spotAt(res, t), A = F[a], N = F[b], q = i * 7; if (A[q] !== A[q]) return null; const o = [A[q], A[q + 1], A[q + 2], 0, 0, 0, 1]; if (N[q] !== N[q]) { for (let e = 3; e < 7; e++) o[e] = A[q + e]; return o; } for (let e = 0; e < 3; e++) o[e] += (N[q + e] - A[q + e]) * k; const r = H.nlerp(A, q + 3, N, q + 3, k, [0, 0, 0, 1]); o[3] = r[0]; o[4] = r[1]; o[5] = r[2]; o[6] = r[3]; return o; }
/* what an object looks like at time t:
   { pose: [x, y, z, qx, qy, qz, qw] }                     a whole solid, wherever it has got to
   { P, N, uv, muv, col, inner }                           a surface in world space, three corners per triangle (pieces, cloth)
   { water: { P, foam, wet, n } }                          running water, a grid of n x n points
   { liquid: { P, N, I, n, m } }                           liquid: n points, m corners of triangles, in world space
   { smoke: { data, nx, ny, nz, h, min } }                 or null when the object has no simulation */
function objectAt(res, id, t, reuse) {
  const u = res.bodies && res.bodies.units.find((x) => x.id === id);
  if (u) { const w = bodyAt(res, u.k, t); if (w) return { pose: w }; return pieceMesh(res, u, t, reuse); }
  const c = res.cloth.get(id); if (c) return clothMesh(c, spotAt(res, t), reuse);
  const f = res.flow.get(id); if (f) { const [a, b, k] = spotAt(res, t), n = f.R.N, P = reuse && reuse.water ? reuse.water.P : new Float32Array(n * n * 3), foam = reuse && reuse.water ? reuse.water.foam : new Float32Array(n * n); const wet = reuse && reuse.water ? reuse.water.wet : new Uint8Array(n * n); W.flowSurface(f.R, f.F[a], f.F[b], k, P, foam, wet); return { water: { P, foam, wet, n } }; }
  const l = res.liquid.get(id); if (l) { const [a, , k] = spotAt(res, t); return { liquid: L.skin(l.R, l.F[a], k / res.fps, reuse && reuse.liquid) }; }
  const s = res.smoke.get(id); if (s) return { smoke: cloudAt(res, s, t) };
  return null;
}
const cloudAt = (res, s, t) => ({ data: s.F[Math.round(clamp(t * res.fps, 0, res.frames - 1))], nx: s.nx, ny: s.ny, nz: s.nz, h: s.h, min: s.min });
const anyDust = (B) => { if (B.sum === undefined) { let n = 0; for (let q = 0; q < B.length; q += 2) n += B[q]; B.sum = n; } return B.sum > 0; };   // a result that was saved and loaded again has lost its sum
const dustAt = (res, id, t) => { const s = res.dust.get(id), k = s && cloudAt(res, s, t); return k && anyDust(k.data) ? { smoke: k, s: s.s } : null; };   // the dust of a breaking object, drawn like smoke with the settings s
function pieceMesh(res, u, t, re) {
  const { C: Q, piece, col, inner } = u.flat, n = Q.length / 10, P = re && re.P && re.P.length === n * 3 ? re.P : new Float32Array(n * 3), N = re && re.N && re.N.length === n * 3 ? re.N : new Float32Array(n * 3), v = [0, 0, 0], np = u.pieces.length, poses = u.pieces.map((_, i) => bodyAt(res, u.first + i, t)), none = [0, 0, 0]; if (u.chips) for (let i = 0; i < u.chips.n; i++) poses.push(bodyAt(res, i, t, u.chips.F));
  let uv = u.uv, muv = u.muv; if (!uv) { uv = u.uv = new Float32Array(n * 2); muv = u.muv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = Q[i * 10 + 6]; uv[i * 2 + 1] = Q[i * 10 + 7]; muv[i * 2] = Q[i * 10 + 8]; muv[i * 2 + 1] = Q[i * 10 + 9]; } }
  for (let i = 0; i < n; i++) { const k = piece[(i / 3) | 0], s = poses[k], c = k < np ? u.pieces[k].c : none, q = i * 10, o = i * 3; if (!s) { P[o] = poses[0][0]; P[o + 1] = poses[0][1]; P[o + 2] = poses[0][2]; N[o] = N[o + 2] = 0; N[o + 1] = 1; continue; } const r = [s[3], s[4], s[5], s[6]]; qrot(r, Q[q] - c[0], Q[q + 1] - c[1], Q[q + 2] - c[2], v); P[o] = v[0] + s[0]; P[o + 1] = v[1] + s[1]; P[o + 2] = v[2] + s[2]; qrot(r, Q[q + 3], Q[q + 4], Q[q + 5], v); N[o] = v[0]; N[o + 1] = v[1]; N[o + 2] = v[2]; }
  return { P, N, uv, muv, col, inner };
}
// where every point of such a surface was at the start of the film, for the snow that lay on it then: { P, N, inner }. A thing that has yet to
// break was whole; crumbs that came off later had none, so they get no direction
function restAt(res, id) {
  const u = res.bodies && res.bodies.units.find((x) => x.id === id), c = res.cloth.get(id); if (c) return clothMesh(c, spotAt(res, 0)); if (!u || !u.flat) return null; const w = bodyAt(res, u.k, 0) || (u.burst && u.burst.pose); if (!w) return null;
  const { C: Q, piece, inner } = u.flat, n = Q.length / 10, P = new Float32Array(n * 3), N = new Float32Array(n * 3), r = w.slice(3, 7), v = [0, 0, 0];
  for (let i = 0; i < n; i++) { const q = i * 10; qrot(r, Q[q], Q[q + 1], Q[q + 2], v); for (let e = 0; e < 3; e++) P[i * 3 + e] = v[e] + w[e]; if (piece[(i / 3) | 0] >= u.pieces.length) continue; qrot(r, Q[q + 3], Q[q + 4], Q[q + 5], v); N.set(v, i * 3); }
  return { P, N, inner };
}
function clothMesh(c, [a, b, k], re) {
  const fine = c.fine || (c.fine = C.finer(c)), A = c.F[a], Z = c.F[b]; let X = new Float32Array(c.n * 3); for (let i = 0; i < c.n * 3; i++) X[i] = A[i] + (Z[i] - A[i]) * k; X = fine.spread(X);
  const n = fine.n, M = new Float32Array(n * 3), T = fine.tri, m = T.length, P = re && re.P && re.P.length === m * 3 ? re.P : new Float32Array(m * 3), N = re && re.N && re.N.length === m * 3 ? re.N : new Float32Array(m * 3);
  for (let t = 0; t < m; t += 3) { const p = T[t] * 3, q = T[t + 1] * 3, r = T[t + 2] * 3, ux = X[q] - X[p], uy = X[q + 1] - X[p + 1], uz = X[q + 2] - X[p + 2], vx = X[r] - X[p], vy = X[r + 1] - X[p + 1], vz = X[r + 2] - X[p + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const e of [p, q, r]) { M[e] += nx; M[e + 1] += ny; M[e + 2] += nz; } }
  for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(M[i], M[i + 1], M[i + 2]) || 1; M[i] /= l; M[i + 1] /= l; M[i + 2] /= l; }
  for (let i = 0; i < m; i++) { const q = T[i] * 3, o = i * 3; P[o] = X[q]; P[o + 1] = X[q + 1]; P[o + 2] = X[q + 2]; N[o] = M[q]; N[o + 1] = M[q + 1]; N[o + 2] = M[q + 2]; }
  return { P, N, uv: fine.uv, muv: fine.muv, col: fine.col, inner: null };
}
// the sea at time t: shift(x, z, out, far) moves a resting point; out = [dx, height, dz, foam]
function seaAt(res, t) {
  const sea = seaFor(res.sea)[0].set(t), R = res.rings, [a, b, k] = spotAt(res, t);
  return { sea, shift(x, z, out, far) { sea.shift(x, z, out, far); const sq = out[3]; out[3] = far > 220 ? 0 : sea.foamAt(sq); if (R) { const X = x + out[0], Z = z + out[2]; out[1] += W.rippleAt(R, R.F[a], X, Z) * (1 - k) + W.rippleAt(R, R.F[b], X, Z) * k; } return out; } };
}

// ---- what is being shown now. The app sets this before every World.sync, in playback, scrubbing and export
let show = null;
function setTime(res, t) { show = res ? { res, t: Math.max(0, t || 0) } : null; return show; }
const showing = () => show;

// ---- leaving the simulation: a plain scene with ordinary models at time t (Make permanent, exports, the ray tracer)
function snapshot(scene, res, t) {
  const out = Object.assign({}, scene, { objs: [] });
  for (const o of scene.objs) {
    const r = res.ids.includes(o.id) ? objectAt(res, o.id, t) : null; if (!r || r.smoke) { if (!(r && r.smoke && simOf(o) && simOf(o).hide)) out.objs.push(o); continue; }
    if (r.pose) { const n = Object.assign({}, o, { x: r.pose[0], y: r.pose[1], z: r.pose[2] }, H.quatTurn(r.pose.slice(3))); delete n.sim; out.objs.push(n); continue; }
    let g = r, src = o; if (r.water || r.liquid) { const s = simOf(o); g = r.water ? gridMesh(r.water) : corners(r.liquid); if (!g) continue; src = Object.assign({}, o, { mat: "Custom", pcol: s.wcol, prough: r.water ? 0.04 : s.rough / 100, pglass: s.clear / 100, pior: 1.33, pmet: 0, pcoat: 0, psheen: 0, pglow: 0, img: null, layers: null, pat: "None", bump: 0, hue: 0, refl: null, mesh: null }); }
    const n = g.P.length / 3, Q = new Float32Array(n * 10); for (let i = 0; i < n; i++) { Q.set(g.P.subarray(i * 3, i * 3 + 3), i * 10); Q.set(g.N.subarray(i * 3, i * 3 + 3), i * 10 + 3); Q[i * 10 + 6] = g.uv[i * 2]; Q[i * 10 + 7] = g.uv[i * 2 + 1]; if (g.muv) { Q[i * 10 + 8] = g.muv[i * 2]; Q[i * 10 + 9] = g.muv[i * 2 + 1]; } }
    out.objs.push(H.toMesh(o.type === "mesh" ? o.mesh.name : o.type, Q, g.col, src));
  }
  return out;
}
function corners(q) { if (!q.m) return null; const P = new Float32Array(q.m * 3), N = new Float32Array(q.m * 3); for (let i = 0; i < q.m; i++) for (let e = 0; e < 3; e++) { P[i * 3 + e] = q.P[q.I[i] * 3 + e]; N[i * 3 + e] = q.N[q.I[i] * 3 + e]; } return { P, N, uv: new Float32Array(q.m * 2), muv: null, col: null }; }
function gridMesh(w) { // the wet part of running water as triangles
  const { P, n } = w, X = [], N = [], uv = []; const nv = (i, j) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(n - 1, j + 1), h = P[3] - P[0], x = -(P[(j * n + b) * 3 + 1] - P[(j * n + a) * 3 + 1]) / ((b - a) * h), z = -(P[(d * n + i) * 3 + 1] - P[(c * n + i) * 3 + 1]) / ((d - c) * h), l = Math.hypot(x, 1, z); return [x / l, 1 / l, z / l]; };
  const wet = w.wet, add = (i, j) => { const q = (j * n + i) * 3; X.push(P[q], P[q + 1], P[q + 2]); N.push(...nv(i, j)); uv.push(i / n, j / n); };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { if (!(wet[j * n + i] || wet[j * n + i + 1] || wet[(j + 1) * n + i] || wet[(j + 1) * n + i + 1])) continue; add(i, j); add(i, j + 1); add(i + 1, j + 1); add(i, j); add(i + 1, j + 1); add(i + 1, j); }
  return X.length ? { P: Float32Array.from(X), N: Float32Array.from(N), uv: Float32Array.from(uv), muv: null, col: null } : null;
}
/* solid objects as ordinary keyframe tracks (motion.js is passed in): they then show on the timeline and save with the
   scene. Broken objects can't be: their pieces only exist here. Returns how many objects were written. */
function toTracks(scene, res, motion) {
  let n = 0; if (!res.bodies) return n; const m = motion.ensure(scene);
  for (const u of res.bodies.units) { if (u.brokeAt >= 0) continue; const o = scene.objs.find((x) => x.id === u.id); if (!o) continue; const v = [[], [], [], []]; for (const F of res.bodies.F) { const q = u.k * 7; v[0].push(F[q]); v[1].push(F[q + 1]); v[2].push(F[q + 2]); v[3].push(F[q + 3], F[q + 4], F[q + 5], F[q + 6]); }
    ["x", "y", "z", "quat"].forEach((p, i) => motion.bake(m, o.id, p, { t0: 0, fps: res.fps, v: v[i].map((x) => +x.toFixed(5)) })); if (o.sim) o.sim = Object.assign({}, o.sim, { on: false }); n++; }
  return n;
}
module.exports = { KINDS, SEA, LOOKS, DEFAULTS, clean, look, simOf, seaOf, has, plan, stale, bake, objectAt, restAt, dustAt, bodyAt, seaAt, setTime, showing, snapshot, toTracks, sheet: C.sheet, WEIGHT: B.WEIGHT, clearCache: () => { kept.clear(); seas.clear(); } };
