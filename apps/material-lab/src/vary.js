"use strict";
// Surprise me and variations: other settings for the same photo. The same seed gives the same result. Pure JS.
const { CARDS } = require("./schema.js");
const LAYERS = ["cracks", "scratch", "wear", "rust", "dirt", "moss", "snow", "water"], KEEP = new Set(["straight", "source", "emit", "cut", "metal"]);
const LIMIT = { hue: 25, tintAmount: 0, aoBake: 0, strength: 60 };   // dials where the full range is too far
function rng(seed) { let a = (seed * 7919 + 17) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// o: { amount 0..100, weather: true may add or change cracks, dirt, moss, snow... }
function vary(P, seed, o) {
  const r = rng(seed), out = JSON.parse(JSON.stringify(P)), k = o.amount / 100;
  const layers = new Set(o.weather === false ? [] : LAYERS.filter(() => r() < 0.12 + k * 0.25).slice(0, 3));
  for (const c of CARDS) {
    if (KEEP.has(c.id)) continue;
    const layer = LAYERS.includes(c.id); if (layer && !layers.has(c.id)) continue;
    for (const it of c.items) {
      const a = r(), b = r(); if (it.kind !== "num") continue;
      if (it.k === "seed") { out[c.id].seed = it.min + Math.floor(a * (it.max - it.min + 1)); continue; }
      if (layer && (it.k === "amount" || it.k === "level")) { out[c.id][it.k] = Math.round(15 + a * (20 + 55 * k)); continue; }
      const span = Math.min(it.max - it.min, 2 * (LIMIT[it.k] === undefined ? 1e9 : LIMIT[it.k])), v = out[c.id][it.k] + (a - 0.5) * span * k * (0.4 + b * 0.8); if (!["low", "high"].includes(it.k)) out[c.id][it.k] = Math.round(Math.max(it.min, Math.min(it.max, v)));
    }
  }
  return out;
}
module.exports = { vary };
