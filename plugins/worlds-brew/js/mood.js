"use strict";
// Pixel Scape: moods and light effects. Plain numbers in, plain numbers out, no Three.js and no window.
// A mood is a named set of the scene's own sky, sun and camera settings plus the finishing effects below (all "fx..." settings).
// Every setting is a plain value on the scene, so dials, undo, saving, sharing and motion keys work on it as on any other.
//   mood file (.pxmood) = { kind: "pixel-scape-mood", v: 1, name, set: { setting: value } }   settings left out are neutral
// While a mood is on, the scene remembers what was there before (moodBase) and what the mood asks for (moodSet), so the
// strength dial can go up and down without losing either.
const MUSIC = require("./music.js");
const num = (def, lo, hi, dp) => ({ def, lo, hi, dp: dp == null ? 0 : dp }), col = () => ({ def: "", col: true }), pick = (def, of) => ({ def, of });
const SKY = {
  sky: pick("Noon", ["Noon", "Dawn", "Dusk", "Alien", "Night"]), skyZen: col(), skyHor: col(), skyAmb: col(),
  sunAz: num(200, -36000, 36000, 1), sunAlt: num(32, -90, 90, 1), sunCol: col(), sunPow: num(100, 0, 1000), ambPow: num(100, 0, 1000), sunSoft: num(1, 0, 12, 1),
  haze: num(12, 0, 100, 1), fog: num(0, 0, 100, 1), fogH: num(1, 0.2, 100, 1), clouds: num(30, 0, 100, 1),
  camEV: num(0, -10, 10, 2), camLook: pick("Natural", ["Natural", "Filmic", "Punchy"]), camBloom: num(0, 0, 100)
};
// the finishing effects, drawn over the finished picture by renderer/moodfx.js
const FX = {
  fxWarm: num(0, -100, 100), fxTint: num(0, -100, 100), fxContrast: num(0, -100, 100), fxSat: num(0, -100, 100), fxFade: num(0, 0, 100),
  fxShadow: col(), fxHigh: col(), fxSplit: num(0, 0, 100),
  fxRays: num(0, 0, 100), fxGlow: num(0, 0, 100), fxHalo: num(0, 0, 100), fxLeak: num(0, 0, 100), fxVig: num(0, 0, 100), fxGrain: num(0, 0, 100), fxFringe: num(0, 0, 100),
  // the lens kit, and light you can see in the air
  fxFlare: num(0, 0, 100), fxStar: num(0, 0, 100), fxWide: num(0, 0, 100), fxBokeh: num(0, 0, 100), fxBokShape: pick("Round", ["Round", "Hexagon", "Oval", "Star", "Heart"]), fxBeams: num(0, 0, 100), fxShafts: num(0, 0, 100)
};
// how far the picture follows the music. Not part of a mood, so changing the mood keeps them
const PULSE = { musGlow: num(0, 0, 100), musLight: num(0, 0, 100), musCol: num(0, 0, 100), musBand: pick("Beat", MUSIC.BANDS) };
const ALL = Object.assign({}, SKY, FX), KEYS = Object.keys(ALL), KEEP = ["sunAz", "sunAlt", "fogH"];   // KEEP: left as they are when a mood doesn't mention them
// what scene.js adds to every scene. moodAmt = the strength dial, moodWas = the strength last worked out
const DEFAULTS = Object.assign({ skyZen: "", skyHor: "", skyAmb: "", moodName: "", moodAmt: 100 }, Object.fromEntries(Object.entries(FX).concat(Object.entries(PULSE)).map(([k, p]) => [k, p.def])));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const hex = (c) => "#" + c.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
const round = (v, dp) => +v.toFixed(dp);

// the sky's colours with the scene's own colours in place of the preset's. own = the horizon was chosen, so clouds take its colour
function skyOf(sc, SKIES) {
  const sk = SKIES[sc.sky] || SKIES.Noon, c = (h, d) => (isHex(h) ? rgb(h) : d);
  return isHex(sc.skyZen) || isHex(sc.skyHor) || isHex(sc.skyAmb) ? { zen: c(sc.skyZen, sk.zen), hor: c(sc.skyHor, sk.hor), sun: sk.sun, amb: c(sc.skyAmb, sk.amb), own: isHex(sc.skyHor) } : sk;
}
// a colour setting as it looks now, also when it is empty and the sky decides
function shown(set, k, SKIES) {
  if (isHex(set[k])) return set[k]; const sk = SKIES[set.sky] || SKIES.Noon;
  if (k === "sunCol") { const m = Math.max(...sk.sun); return hex(sk.sun.map((v) => v / m)); }
  return k === "skyZen" ? hex(sk.zen) : k === "skyHor" ? hex(sk.hor) : k === "skyAmb" ? hex(sk.amb) : "";
}
const turn = (a, b) => ((b - a) % 360 + 540) % 360 - 180;   // the short way round

// the settings between a and b, k = 0..1. The two ends come back exactly as they are
function between(a, b, k, SKIES) {
  if (k <= 0) return Object.assign({}, a); if (k >= 1) return Object.assign({}, b);
  const out = {};
  for (const n of KEYS) {
    const p = ALL[n];
    if (p.of) out[n] = k < 0.5 ? a[n] : b[n];
    else if (!p.col) out[n] = n === "sunAz" ? round(a[n] + turn(a[n], b[n]) * k, p.dp) : round(a[n] + (b[n] - a[n]) * k, p.dp);
    else if (a[n] === b[n] && (a[n] || a.sky === b.sky)) out[n] = a[n];
    else { const x = shown(a, n, SKIES) || b[n], y = shown(b, n, SKIES) || a[n], p1 = rgb(x), p2 = rgb(y); out[n] = hex(p1.map((v, i) => v + (p2[i] - v) * k)); }
  }
  return out;
}
const read = (sc) => Object.fromEntries(KEYS.map((k) => [k, sc[k] === undefined ? ALL[k].def : sc[k]]));
// a setting moved by hand while a mood is on belongs to the person: it counts as part of the scene and of the mood from then on
function adopt(sc, SKIES) {
  if (!sc.moodBase || !sc.moodSet) return null;
  const base = Object.assign(read(sc), sc.moodBase), set = Object.assign(read(sc), sc.moodSet), was = between(base, set, (sc.moodWas == null ? 100 : sc.moodWas) / 100, SKIES), now = read(sc);
  for (const k of KEYS) if (now[k] !== was[k]) base[k] = set[k] = now[k];
  return { base, set };
}
function put(sc, name, base, set, amt, SKIES) {
  Object.assign(sc, between(base, set, amt / 100, SKIES), { moodName: name, moodAmt: amt, moodWas: amt, moodBase: base, moodSet: set }); return sc;
}
/* turns a mood on. sunRel in a mood = the sun's direction as seen from the camera (0 behind it, 180 straight ahead),
   so backlight stays backlight whichever way the scene faces */
function apply(sc, mood, amt, SKIES) {
  const a = adopt(sc, SKIES), base = a ? a.base : read(sc), m = clean(mood), set = {};
  for (const k of KEYS) set[k] = m.set[k] !== undefined ? m.set[k] : KEEP.includes(k) ? base[k] : ALL[k].def;
  if (m.set.sunRel !== undefined) set.sunAz = round((((sc.cam ? sc.cam.yaw : 0) + m.set.sunRel) % 360 + 360) % 360, 1);
  return put(sc, m.name, base, set, clamp(amt == null ? 100 : amt, 0, 100), SKIES);
}
// after the strength dial moved. Returns true when something changed
function tune(sc, SKIES) {
  if (!sc.moodBase || sc.moodAmt === sc.moodWas) return false; const a = adopt(sc, SKIES); put(sc, sc.moodName, a.base, a.set, clamp(sc.moodAmt, 0, 100), SKIES); return true;
}
// the scene as it was before the mood, with everything moved by hand since kept
function remove(sc, SKIES) {
  const a = adopt(sc, SKIES); if (a) Object.assign(sc, a.base); else Object.keys(FX).forEach((k) => { sc[k] = FX[k].def; });
  delete sc.moodBase; delete sc.moodSet; delete sc.moodWas; sc.moodName = ""; sc.moodAmt = 100; return sc;
}
// the scene's light and look now, as a mood of its own
function capture(sc, name) {
  const set = read(sc); set.sunRel = round(((sc.sunAz - (sc.cam ? sc.cam.yaw : 0)) % 360 + 360) % 360, 1); delete set.sunAz; return clean({ name, set });
}
// a mood from a file or another person: only known settings, inside their limits
function clean(m) {
  const set = {}, src = m && typeof m.set === "object" && m.set || {};
  for (const [k, p] of Object.entries(ALL)) { const v = src[k]; if (v === undefined || k === "sunAz") continue;
    if (p.of) { if (p.of.includes(v)) set[k] = v; } else if (p.col) { if (v === "" || isHex(v)) set[k] = v.toUpperCase(); } else if (typeof v === "number" && isFinite(v)) set[k] = clamp(v, p.lo, p.hi); }
  if (typeof src.sunRel === "number" && isFinite(src.sunRel)) set.sunRel = (src.sunRel % 360 + 360) % 360;
  return { kind: "pixel-scape-mood", v: 1, name: String(m && m.name || "Mood").replace(/[^\p{L}\p{N}\-_ &'.()]+/gu, "").replace(/ +/g, " ").trim().slice(0, 40) || "Mood", set };
}
const toFile = (m) => JSON.stringify(clean(m), null, 1);
function fromFile(text) {
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error("This is not a Pixel Scape mood file."); }
  if (!j || j.kind !== "pixel-scape-mood") throw new Error("This is not a Pixel Scape mood file."); if (j.v > 1) throw new Error("This mood was made with a newer Pixel Scape."); return clean(j);
}
const DIALS = Object.keys(FX).filter((k) => FX[k].hi != null && k !== "fxSplit"), track = (sc) => sc.motion && sc.motion.music || null, pulses = (sc) => !!(track(sc) && (sc.musGlow || sc.musLight || sc.musCol));
const active = (sc) => DIALS.some((k) => sc[k]) || !!(sc.fxSplit && (sc.fxShadow || sc.fxHigh)) || pulses(sc);
// the scene's effects with the music at t in them (a copy; the scene is left alone). gain = how much brighter the picture is, 1 = as it was
function heard(sc, t) {
  if (!pulses(sc)) return sc; const v = MUSIC.level(track(sc), sc.musBand, t), g = (sc.musLight || 0) / 100, c = (sc.musCol || 0) / 100;
  return Object.assign({}, sc, { fxGlow: clamp((sc.fxGlow || 0) + (sc.musGlow || 0) * v, 0, 100), fxSat: clamp((sc.fxSat || 0) + 70 * c * (v - 0.35), -100, 100), gain: 1 + g * (v * 0.9 - 0.3), hue: c * v * 0.06 });
}

// ---- moods along a film: cues = [{ t, fade, name, set }], in time order. From t on, the look travels to the cue's in "fade" seconds.
// The sky's kind and the film look are the first cue's all the way: they can't be mixed, and would jump halfway through a fade
function onSky(set, first, SKIES) {
  const out = Object.assign({}, set, { camLook: first.camLook, sky: first.sky }); if (set.sky === first.sky) return out;
  for (const k of ["skyZen", "skyHor", "skyAmb", "sunCol"]) out[k] = shown(set, k, SKIES); const lv = (n) => Math.max(...(SKIES[n] || SKIES.Noon).sun);
  out.sunPow = clamp(round(set.sunPow * lv(set.sky) / lv(first.sky), 0), 0, 1000); return out;
}
const cueOf = (cues, t) => { let i = 0; while (i + 1 < cues.length && cues[i + 1].t <= t + 1e-4) i++; return i; };
function cuesAt(cues, t, SKIES) {
  const i = cueOf(cues, t), c = cues[i], to = onSky(c.set, cues[0].set, SKIES); if (!i || t >= c.t + c.fade) return to;
  const u = clamp((t - c.t) / Math.max(1e-3, c.fade), 0, 1), from = cuesAt(cues.slice(0, i), c.t, SKIES); return between(from, to, u * u * (3 - 2 * u), SKIES);   // a fade that was cut short goes on from where it had got to
}
// a full set of settings for a cue: everything the mood says, the rest neutral. Without a mood: the scene as it looks now
const GEAR = ["fxFlare", "fxStar", "fxWide", "fxBokeh", "fxBokShape", "fxBeams", "fxShafts"];   // the lens and the air: a mood that says nothing about them leaves them on along the film
function cueSet(sc, mood, SKIES) { const set = read(mood ? apply(Object.assign({}, sc, { moodBase: null, moodSet: null }), mood, 100, SKIES) : sc); if (mood) for (const k of GEAR) if (mood.set[k] === undefined && sc[k] !== undefined) set[k] = sc[k]; return set; }
function cleanCues(list) {
  const out = []; for (const c of Array.isArray(list) ? list : []) { if (!c || typeof c.t !== "number" || !isFinite(c.t) || c.t < 0) continue; const m = clean(c), az = c.set && c.set.sunAz, set = {}; for (const k of KEYS) set[k] = m.set[k] !== undefined ? m.set[k] : ALL[k].def; if (typeof az === "number" && isFinite(az)) set.sunAz = clamp(az, SKY.sunAz.lo, SKY.sunAz.hi);
    out.push({ t: c.t, fade: clamp(typeof c.fade === "number" && isFinite(c.fade) ? c.fade : 2, 0, 60), name: m.name, set }); } return out.sort((a, b) => a.t - b.t).filter((c, i, a) => !i || c.t - a[i - 1].t > 1e-3).slice(0, 200);
}

const M = (name, set) => ({ name, set });
const MOODS = [
  M("Golden hour", { sky: "Dawn", skyZen: "#6A86B8", skyHor: "#FFC98A", skyAmb: "#7A6A78", sunRel: 168, sunAlt: 9, sunCol: "#FFB066", sunPow: 150, ambPow: 90, haze: 12, clouds: 45, camLook: "Filmic", camEV: 0.15, camBloom: 25, fxWarm: 22, fxContrast: 10, fxSat: 12, fxRays: 70, fxGlow: 24, fxHalo: 18, fxVig: 28, fxGrain: 8 }),
  M("Blue hour", { sky: "Dusk", skyZen: "#16275C", skyHor: "#8C7FB0", skyAmb: "#3C4C86", sunRel: 120, sunAlt: 4, sunCol: "#B8A8FF", sunPow: 35, ambPow: 130, haze: 26, clouds: 30, camLook: "Filmic", camEV: 0.5, fxWarm: -22, fxSat: 8, fxContrast: 8, fxGlow: 22, fxVig: 26, fxGrain: 10 }),
  M("Misty morning", { sky: "Dawn", skyZen: "#A9BBCB", skyHor: "#E9E2D6", skyAmb: "#8C97A3", sunRel: 172, sunAlt: 13, sunCol: "#FFE3BE", sunPow: 85, ambPow: 120, sunSoft: 5, haze: 38, fog: 14, fogH: 1.6, clouds: 40, camEV: -0.2, fxRays: 75, fxGlow: 30, fxFade: 16, fxSat: -22, fxContrast: -8 }),
  M("Overcast", { sky: "Noon", skyZen: "#98A4AE", skyHor: "#C9CFD3", skyAmb: "#8E989F", sunAlt: 60, sunCol: "#E8EEF2", sunPow: 28, ambPow: 165, sunSoft: 12, haze: 28, clouds: 100, fxSat: -28, fxFade: 10, fxWarm: -6 }),
  M("Storm", { sky: "Night", skyZen: "#20282F", skyHor: "#5E6B70", skyAmb: "#46525A", sunRel: 70, sunAlt: 28, sunCol: "#B9CCD6", sunPow: 45, ambPow: 110, sunSoft: 8, haze: 44, fog: 14, fogH: 2, clouds: 100, camLook: "Punchy", camEV: 0.6, fxSat: -38, fxWarm: -14, fxContrast: 22, fxVig: 42, fxGrain: 16 }),
  M("Desert heat", { sky: "Noon", skyZen: "#4C8FC4", skyHor: "#FFE2AE", skyAmb: "#9A8468", sunRel: 60, sunAlt: 52, sunCol: "#FFE0A0", sunPow: 190, ambPow: 80, haze: 14, clouds: 4, camLook: "Filmic", camEV: 0.25, fxWarm: 34, fxSat: 6, fxFade: 12, fxGlow: 18, fxGrain: 8 }),
  M("Moonlight", { sky: "Night", skyZen: "#050A1C", skyHor: "#1C2C52", skyAmb: "#1D2B52", sunRel: 140, sunAlt: 38, sunCol: "#A9C4FF", sunPow: 150, ambPow: 110, haze: 20, clouds: 40, camLook: "Filmic", camEV: 0.8, fxWarm: -26, fxSat: -18, fxRays: 25, fxGlow: 24, fxVig: 38, fxGrain: 10 }),
  M("Noir", { sky: "Night", skyZen: "#0A0A0C", skyHor: "#3A3A3E", skyAmb: "#2A2A2E", sunRel: 75, sunAlt: 24, sunCol: "#FFFFFF", sunPow: 260, ambPow: 60, haze: 22, clouds: 20, camEV: 0.7, fxSat: -100, fxContrast: 48, fxGlow: 16, fxVig: 58, fxGrain: 38 }),
  M("Neon night", { sky: "Night", skyZen: "#0B0524", skyHor: "#7A1F8C", skyAmb: "#3A2A7E", sunRel: 130, sunAlt: 20, sunCol: "#FF4FD0", sunPow: 130, ambPow: 150, haze: 30, clouds: 10, camEV: 0.6, camBloom: 45, fxShadow: "#0A3CFF", fxHigh: "#FF5CC8", fxSplit: 45, fxSat: 24, fxContrast: 16, fxGlow: 48, fxFringe: 26, fxVig: 34 }),
  M("Teal and orange", { sky: "Dusk", skyZen: "#0F4458", skyHor: "#E39A66", skyAmb: "#3F6470", sunRel: 115, sunAlt: 18, sunCol: "#FFA860", sunPow: 160, ambPow: 100, haze: 18, clouds: 30, camLook: "Filmic", camEV: 0.35, fxShadow: "#0F6E80", fxHigh: "#FFA552", fxSplit: 55, fxContrast: 24, fxSat: 8, fxVig: 28, fxGrain: 12 }),
  M("Horror", { sky: "Night", skyZen: "#07100A", skyHor: "#3E4A2C", skyAmb: "#26331F", sunRel: 172, sunAlt: 14, sunCol: "#C9DB8A", sunPow: 100, ambPow: 80, haze: 24, fog: 10, fogH: 1.4, clouds: 60, camLook: "Filmic", camEV: 0.1, fxTint: -22, fxSat: -40, fxContrast: 34, fxRays: 32, fxVig: 68, fxGrain: 26, fxFringe: 14 }),
  M("Dream", { sky: "Dawn", skyZen: "#B9A6E8", skyHor: "#FFD9EC", skyAmb: "#B79FCB", sunRel: 145, sunAlt: 28, sunCol: "#FFE4F2", sunPow: 110, ambPow: 110, sunSoft: 6, haze: 16, clouds: 60, camEV: 0.15, fxGlow: 60, fxFade: 24, fxSat: -6, fxTint: 10, fxRays: 30, fxHalo: 16 }),
  M("Underwater", { sky: "Alien", skyZen: "#2FA3B8", skyHor: "#0C5E78", skyAmb: "#1F6F80", sunRel: 170, sunAlt: 58, sunCol: "#9FF2EA", sunPow: 120, ambPow: 120, sunSoft: 8, haze: 50, fog: 14, fogH: 4, clouds: 60, fxShadow: "#003A5C", fxHigh: "#8FF0E0", fxSplit: 40, fxRays: 80, fxGlow: 40, fxWarm: -30, fxVig: 44 }),
  M("Sci-fi", { sky: "Alien", skyZen: "#04141C", skyHor: "#1FA79C", skyAmb: "#1E5A66", sunRel: 160, sunAlt: 14, sunCol: "#B0FFF0", sunPow: 80, ambPow: 115, haze: 16, clouds: 20, camLook: "Punchy", camEV: 0.4, camBloom: 35, fxShadow: "#00313C", fxHigh: "#7CFFE6", fxSplit: 30, fxContrast: 18, fxGlow: 24, fxRays: 45, fxFringe: 18, fxVig: 30 }),
  M("Mars", { sky: "Dusk", skyZen: "#8A5A44", skyHor: "#E8A878", skyAmb: "#7A4E3C", sunRel: 95, sunAlt: 22, sunCol: "#FFD9B8", sunPow: 130, ambPow: 80, haze: 34, clouds: 8, camLook: "Filmic", camEV: 0.3, fxShadow: "#5C1E12", fxHigh: "#FFC08A", fxSplit: 40, fxContrast: 12, fxVig: 24, fxGrain: 12 }),
  M("Old film", { sky: "Noon", skyZen: "#8FA0A0", skyHor: "#E8DCC0", skyAmb: "#8A8272", sunAlt: 34, sunCol: "#FFEBC4", sunPow: 120, ambPow: 90, haze: 8, clouds: 40, camLook: "Filmic", camEV: 0.1, fxSat: -48, fxWarm: 38, fxFade: 30, fxContrast: 24, fxHalo: 34, fxLeak: 75, fxVig: 46, fxGrain: 34 }),
  M("Vaporwave", { sky: "Dusk", skyZen: "#3B1C8C", skyHor: "#FF7AC6", skyAmb: "#6A55C8", sunRel: 180, sunAlt: 9, sunCol: "#FFB0D8", sunPow: 140, ambPow: 140, haze: 22, clouds: 0, camEV: 0.25, camBloom: 40, fxShadow: "#2A2CFF", fxHigh: "#FF9AD8", fxSplit: 50, fxFade: 20, fxGlow: 46, fxFringe: 40, fxSat: 14 }),
  M("Studio clean", { sky: "Noon", skyZen: "#E8ECF0", skyHor: "#FFFFFF", skyAmb: "#B8BCC2", sunRel: 45, sunAlt: 48, sunCol: "#FFFFFF", sunPow: 100, ambPow: 130, sunSoft: 10, haze: 0, clouds: 0, fxContrast: 6, fxSat: 4 })
];

// ---- lamps that change over time
const LAMPS = { Steady: "Always the same.", Candle: "A small flame that wavers.", Fire: "A campfire: larger, quicker jumps.", Pulse: "Slowly breathes up and down.", "Neon buzz": "A worn neon sign that drops out now and then.", TV: "The changing glow of a screen in a dark room.", Strobe: "On and off flashes, twice a second at speed 1.", Lightning: "Dark, with sudden double flashes.", Party: "Runs through every colour.", Music: "Follows the track in the Music tab." };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const noise = (x, s) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i + s * 57) * (1 - u) + hash(i + 1 + s * 57) * u; };
const idOf = (o) => { let h = 7; for (const c of String(o.id == null ? 1 : o.id)) h = (h * 31 + c.charCodeAt(0)) % 9973; return h; };   // lamps side by side don't waver together
// how bright a lamp is at t seconds (1 = its own setting) and how far its colour is turned, 0..1. music = the scene's track, at = where the film is when t is not. The same t always gives the same light
function lampAt(o, t, music, at) {
  const kind = o.fl; if (kind === "Music") return { k: music ? 1 + (0.04 + 1.4 * MUSIC.level(music, o.flBand, at == null ? t : at) - 1) * clamp((o.flAmt == null ? 100 : o.flAmt) / 100, 0, 1) : 1, hue: 0 };
  if (!kind || kind === "Steady" || !LAMPS[kind]) return { k: 1, hue: 0 };
  const s = idOf(o), x = t * (o.flSpd == null ? 1 : o.flSpd), amt = clamp((o.flAmt == null ? 100 : o.flAmt) / 100, 0, 1); let k = 1, hue = 0;
  if (kind === "Candle") k = 0.72 + 0.4 * noise(x * 5, s) + 0.16 * noise(x * 13, s + 3) - (noise(x * 1.1, s + 7) > 0.82 ? 0.25 : 0);
  else if (kind === "Fire") k = 0.45 + 0.7 * noise(x * 7, s) + 0.45 * noise(x * 17, s + 3);
  else if (kind === "Pulse") k = 0.5 - 0.5 * Math.cos(x * Math.PI);
  else if (kind === "Neon buzz") k = noise(x * 0.9, s) > 0.72 ? (hash(Math.floor(x * 18) + s) > 0.5 ? 1 : 0.08) : 0.94 + 0.06 * hash(Math.floor(x * 30) + s);
  else if (kind === "TV") { const c = Math.floor(x * 1.6 + s * 0.37); k = 0.35 + 0.85 * hash(c + s) + 0.12 * noise(x * 11, s); }
  else if (kind === "Strobe") k = (x * 2 + 1e-6) % 1 < 0.35 ? 1 : 0;
  else if (kind === "Lightning") { const cell = Math.floor(x / 2.2), at = 0.2 + 1.4 * hash(cell + s), d = x - cell * 2.2 - at, f = (e) => (e < 0 ? 0 : Math.exp(-e * 9)); k = hash(cell * 3 + s) > 0.35 ? Math.max(f(d), 0.75 * f(d - 0.16)) : 0; }
  else if (kind === "Party") hue = (x * 0.25 + s * 0.13) % 1 * amt;
  return { k: Math.max(0, 1 + (k - 1) * amt), hue };
}
// "#RRGGBB" turned round the colour wheel; pale lamps get colour first, or nothing would show
function turnHue(c, h) {
  if (!h) return c; const [r, g, b] = isHex(c) ? rgb(c) : [1, 0.9, 0.7], v = Math.max(r, g, b), m = Math.min(r, g, b), d = v - m, s = Math.max(0.75, v ? d / v : 0);
  const q = ((d ? (v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d) / 6 : 0) + h + 1) % 1, f = (n) => { const k = (n + q * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return hex([f(5), f(3), f(1)]);
}
const flickers = (sc) => sc.objs.some((o) => o.type === "light" && o.fl && o.fl !== "Steady");
// the scene with its lamps as they are at t, for the ray tracer (a copy; the scene is left alone)
const lampsAt = (sc, t) => (flickers(sc) ? Object.assign({}, sc, { objs: sc.objs.map((o) => { if (o.type !== "light" || !o.fl || o.fl === "Steady") return o; const q = lampAt(o, t, track(sc)); return Object.assign({}, o, { pow: (o.pow == null ? 100 : o.pow) * q.k, col: turnHue(o.col, q.hue) }); }) }) : sc);

// ---- light shapers: a flat cut-out held between the sun and the view centre, so its shadow falls across the subject.
// Ordinary models: move, turn, export and render them like any other. Sheets in the unit square, returned as points and triangles
const SHAPERS = { Window: "A tall window with six panes.", Blinds: "Thin strips of light through blinds.", Leaves: "Dappled light through a tree.", Bars: "Upright bars.", Slit: "One bright line across the subject." };
function shaper(kind) {
  const P = [], I = [], quad = (pts) => { const n = P.length / 3; pts.forEach(([x, y]) => P.push(x, y, 0)); I.push(n, n + 1, n + 2, n, n + 2, n + 3); }, box = (x0, y0, x1, y1) => quad([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  if (kind === "Blinds") { for (let i = 0; i < 15; i++) { const y = -1 + i * 2 / 15; box(-1, y, 1, y + 0.078); } box(-0.03, -1, 0.03, 1); }
  else if (kind === "Bars") { for (let i = 0; i < 9; i++) { const x = -1 + i * 2 / 9 + 0.05; box(x, -1, x + 0.075, 1); } box(-1, 0.55, 1, 0.62); box(-1, -0.62, 1, -0.55); }
  else if (kind === "Slit") { box(-1, 0.09, 1, 1); box(-1, -1, 1, -0.09); }
  else if (kind === "Leaves") { for (let i = 0; i < 420; i++) { const x = hash(i + 0.3) * 2 - 1, y = hash(i + 700.7) * 2 - 1, a = hash(i + 1400.1) * 6.2832, l = 0.05 + 0.06 * hash(i + 2100.9), w = l * 0.42, c = Math.cos(a), s = Math.sin(a); if (noise(x * 2.4 + 9, 1) * 0.5 + noise(y * 2.4 + 9, 2) * 0.5 < 0.4) continue; quad([[x - c * l, y - s * l], [x + s * w, y - c * w], [x + c * l, y + s * l], [x - s * w, y + c * w]]); } box(-1, -1, -0.99, -0.99); box(0.99, 0.99, 1, 1); }
  else { const x0 = 0.42, y0 = 0.68; box(-1, -1, -x0, 1); box(x0, -1, 1, 1); box(-x0, -1, x0, -y0); box(-x0, y0, x0, 1); box(-0.025, -y0, 0.025, y0); box(-x0, -y0 / 3 - 0.022, x0, -y0 / 3 + 0.022); box(-x0, y0 / 3 - 0.022, x0, y0 / 3 + 0.022); }
  return { P, I };
}
// where a shaper goes: far enough towards the sun to stay out of the picture where it can, square to the light, as wide as the view
function shaperAt(sc) {
  const c = sc.cam, D = Math.PI / 180, al = Math.max(8, sc.sunAlt) * D, az = sc.sunAz * D, d = c.dist * 0.85, L = [Math.cos(al) * Math.sin(az), Math.sin(al), Math.cos(al) * Math.cos(az)], s = c.dist * Math.tan(Math.min(100, c.fov) / 2 * D) * 1.5;
  return { x: round(c.tx + L[0] * d, 2), y: round(c.ty + L[1] * d, 2), z: round(c.tz + L[2] * d, 2), s: round(Math.max(0.2, s), 2), ry: round((sc.sunAz % 360 + 360) % 360, 1), rx: round(-al / D, 1) };
}

module.exports = { SKY, FX, PULSE, KEYS, track, heard, cuesAt, cueOf, cueSet, cleanCues, DEFAULTS, MOODS, LAMPS, SHAPERS, skyOf, between, apply, tune, remove, capture, clean, toFile, fromFile, active, lampAt, turnHue, flickers, lampsAt, shaper, shaperAt, rgb, hex, isHex };
