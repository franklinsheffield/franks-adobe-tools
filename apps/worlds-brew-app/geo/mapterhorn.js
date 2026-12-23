"use strict";
// Pixel Scape Terrain Lab: the sharper real heights (plain Node).
// Source: Mapterhorn (mapterhorn.com), one open archive built from national surveys: laser scans at about 1 m in most of
// the USA, the Alps, New Zealand, Britain, France, Germany, the Nordics and more, 2 to 10 m in others, and Copernicus GLO-30
// (30 m) for the rest of the world. Every source in it allows paid use; most ask for a credit. Read as byte ranges from the
// Source Cooperative copy on AWS: zoom 12 and below in planet.pmtiles, deeper zooms in one archive per zoom-6 tile.
// Tiles are 512 px lossless WebP; height in metres = R * 256 + G + B / 256 - 32768.
const P = require("./proj.js"), NET = require("./net.js"), PM = require("./pmtiles.js"), WEBP = require("./webp.js");

const ROOT = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/", MAX = 18, SIZE = 512;
const CREDIT = "Elevation: Mapterhorn (national surveys, sources and licences at mapterhorn.com/attribution); Copernicus GLO-30 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved";
const pixelM = (lat, z) => P.tilePixelM(lat, z) / 2;   // 512 px tiles: half the size of a 256 px tile's pixel
// Japan's survey data is in the archive under an approval given to Mapterhorn itself, so Pixel Scape doesn't use it there
const allowed = (lat, lon) => !(lat > 24 && lat < 46 && lon > 122.8 && lon < 146.5 && !(lon < 129.4 && lat > 33.2) && !(lon < 135 && lat > 39));

const archives = new Map();
async function archive(z, x, y) {
  const name = z <= 12 ? "planet" : "6-" + (x >> (z - 6)) + "-" + (y >> (z - 6));
  if (!archives.has(name)) archives.set(name, (async () => { const a = PM.open(ROOT + name + ".pmtiles"); try { await a.header(); return a; } catch (e) { if (e.status === 404) return null; throw e; } })());
  try { return await archives.get(name); } catch (e) { archives.delete(name); throw e; }   // a lost connection may work next time
}
async function tile(z, x, y) {
  const n = 2 ** z; x = ((x % n) + n) % n; if (y < 0 || y >= n) return null;
  const a = await archive(z, x, y), b = a ? await a.tile(z, x, y) : null; if (!b) return null;
  const im = WEBP.decode(b), f = new Float32Array(im.w * im.h); for (let i = 0; i < f.length; i++) { const q = i * 4; f[i] = im.d[q] * 256 + im.d[q + 1] + im.d[q + 2] / 256 - 32768; }
  return f;
}
// the tile zoom whose pixels are no bigger than `step` metres
function zoomFor(lat, step) { let z = 5; while (z < MAX && pixelM(lat, z) > step) z++; return z; }

// -> { finer (the survey has more than this grid asks for), at(lon, lat) metres, measuredM (the real spacing of the data here), z, tiles }. Where the deepest zoom has no tile
// (the survey there is coarser), the next one up that has one is used.
async function open(box, step, opt) {
  opt = opt || {};
  const F = P.boxFrame(box), z = Math.min(zoomFor(box.lat, step), opt.z || MAX), a = P.tileXY(F.west, F.north, z), b = P.tileXY(F.east, F.south, z), pad = 2 / SIZE, list = [];
  for (let y = Math.floor(a.y - pad); y <= Math.floor(b.y + pad); y++) for (let x = Math.floor(a.x - pad); x <= Math.floor(b.x + pad); x++) list.push([x, y]);
  if (list.length > 260) throw new Error("This area needs too many elevation tiles; make the box smaller or the detail lower.");
  const loaded = new Map(), get = (zz, x, y) => { const k = zz + "/" + x + "/" + y; if (!loaded.has(k)) loaded.set(k, tile(zz, x, y)); return loaded.get(k); }, cells = new Map(); let done = 0; const area = {};
  await NET.pool(list, 8, async ([x, y]) => {
    for (let up = 0; z - up >= Math.min(z, 5); up++) { const f = await get(z - up, x >> up, y >> up); if (f) { cells.set(x + ":" + y, { f, up, x0: (x >> up) * SIZE, y0: (y >> up) * SIZE }); area[up] = (area[up] || 0) + 1; break; } if (z - up <= 5) break; }
    done++; if (opt.progress) opt.progress(done / list.length, "Elevation tiles " + done + " / " + list.length);
  });
  if (cells.size < list.length) throw new Error("some elevation tiles are missing");
  // pixel centres; a sample next to a tile's edge takes its neighbour's pixels, so there are no seams
  const px = (gx, gy, up) => { const s = 1 << up, tx = Math.floor(gx * s / SIZE), ty = Math.floor(gy * s / SIZE), c = cells.get(tx + ":" + ty); if (!c || c.up !== up) return NaN; return c.f[(gy - c.y0) * SIZE + gx - c.x0]; };
  function at(lon, lat) {
    const t = P.tileXY(lon, lat, z), c = cells.get(Math.floor(t.x) + ":" + Math.floor(t.y)); if (!c) return NaN;
    const k = SIZE / (1 << c.up), fx = t.x * k - 0.5, fy = t.y * k - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy;
    const mid = c.f[Math.min(SIZE - 1, Math.max(0, Math.floor(t.y * k) - c.y0)) * SIZE + Math.min(SIZE - 1, Math.max(0, Math.floor(t.x * k) - c.x0))], v = (x, y) => { const q = px(x, y, c.up); return q === q ? q : mid; };
    return (v(ix, iy) * (1 - ax) + v(ix + 1, iy) * ax) * (1 - ay) + (v(ix, iy + 1) * (1 - ax) + v(ix + 1, iy + 1) * ax) * ay;
  }
  // the spacing that covers at least half the box. The world's 30 m data is stored at zoom 12 (finer pixels than it has)
  let sum = 0, up = 0; for (const k of Object.keys(area).map(Number).sort((p, q) => p - q)) { sum += area[k]; up = k; if (sum >= list.length / 2) break; }
  const real = pixelM(box.lat, z - up), measuredM = up > 0 && z - up === 12 ? Math.max(30, real) : real;
  let finer = false; if (!up && z < (opt.z || MAX)) { const c = P.tileXY(box.lon, box.lat, z + 1); try { const a1 = await archive(z + 1, c.x | 0, c.y | 0); finer = !!(a1 && await a1.tile(z + 1, c.x | 0, c.y | 0)); } catch (e) { /* only a hint for the screen */ } }
  return { finer, at, z: z - up, measuredM, tiles: list.length, coarser: list.length - (area[0] || 0) };
}
module.exports = { open, allowed, zoomFor, pixelM, tile, CREDIT, ROOT, reset: () => archives.clear() };
