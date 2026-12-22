"use strict";
// Pixel Scape Terrain Lab: one build's downloads, in order: heights, aerial photo, satellite photo, buildings (plain Node).
// Used by the desktop app (main.js) and the browser version (web/shims/electron.js).
// o = { box, grid, photoPx, season, months, date, buildings, sharpHeights, aerial }. send(0..1, message) reports progress.
const DEM = require("./dem.js"), S2 = require("./sentinel.js"), BL = require("./buildings.js"), AIR = require("./aerial.js");
const MAX_SIDE = 7680;   // the longest side a graphics card surely takes, with room for the base's earth band

async function fetchAll(o, send) {
  const box = o.box, dem = await DEM.heights(box, o.grid || 256, { source: o.sharpHeights ? "sharp" : "aws", progress: (f, m) => send(f * 0.3, m) });
  let photo = null, picks = [], note = null;
  const px = o.photoPx ? Math.round(Math.min(o.photoPx, MAX_SIDE, MAX_SIDE * box.w / box.d)) : 0;
  if (px && o.aerial) {
    const a = await AIR.photo(box, px, { progress: (f, m) => send(0.3 + f * 0.35, m) });
    if (a && a.used.length) photo = Object.assign(a, { source: a.used.join(" + "), dates: [], aerial: 1 - a.missing });
    if (a && a.errors.length) note = "Aerial photo: " + a.errors[0] + (a.used.length ? "" : ". Using the satellite photo.");
  }
  if (px && (!photo || photo.missing > 0.002)) {   // no aerial photo here, or it has gaps: the satellite photo
    const p0 = photo ? 0.65 : 0.3, span = 0.95 - p0;
    try {
      picks = await S2.findScenes(box, { months: o.months || 12, season: o.season || "Any", date: o.date || null, progress: (f, m) => send(p0 + f * span * 0.6, m) });
      const sat = picks.length ? await S2.photo(box, picks.slice(0, 3), px, { progress: (f, m) => send(p0 + f * span, m) }) : null;
      if (sat) Object.assign(sat, { source: "Sentinel-2 L2A true colour", measuredM: 10, aerial: 0 });
      if (sat && photo) under(photo, sat); else if (sat) photo = sat;
    } catch (e) { if (!photo) throw e; note = "The gaps in the aerial photo could not be filled: " + String(e.message || e).slice(0, 90); }
  }
  // buildings (Overture Maps): a failure here never stops the terrain
  let buildings = null, bErr = null;
  if (o.buildings) { try { buildings = await BL.fetch(box, { progress: (f, m) => send(0.95 + f * 0.05, m) }); } catch (err) { bErr = String(err.message || err); } }
  send(1, "Done");
  return { dem, photo, photoNote: note, buildings, buildingsError: bErr, picks: picks.map((p) => ({ date: p.scene.date, name: p.scene.name, tile: p.tile.id, cloud: p.cloud, gap: p.gap, sun: p.sun })) };
}
// lay the satellite photo under the aerial one's gaps
function under(a, sat) {
  let left = 0; for (let i = 3; i < a.d.length; i += 4) if (!a.d[i]) { if (sat.d[i]) { a.d[i - 3] = sat.d[i - 3]; a.d[i - 2] = sat.d[i - 2]; a.d[i - 1] = sat.d[i - 1]; a.d[i] = 255; } else left++; }
  a.missing = left / (a.w * a.h); a.dates = sat.dates; a.source += " + Sentinel-2 L2A true colour"; a.credit += "; " + sat.credit;
}
module.exports = { fetchAll, under, MAX_SIDE };
