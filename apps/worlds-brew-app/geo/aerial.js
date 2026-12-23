"use strict";
// Pixel Scape Terrain Lab: sharp aerial photos where a country gives them away (plain Node).
//   USA          USGS / USDA orthoimagery (NAIP and better), 0.15 to 1 m, public domain
//   Switzerland  SWISSIMAGE (swisstopo), 0.1 to 0.25 m, open data: paid use allowed with the credit
//   France       BD ORTHO (IGN), 0.2 m, Licence Ouverte 2.0: paid use allowed with the credit
// No keys. Pictures are asked for in large squares on the Web Mercator tile grid, so they cache and rebuild offline.
// photo() leaves alpha 0 where there is no aerial picture; fetch.js fills that from Sentinel-2.
const P = require("./proj.js"), NET = require("./net.js"), PNG = require("./png.js");
const PX = 2048, WORLD = 2 * Math.PI * 6378137;   // one 2048 px square = 8 x 8 map tiles (block 3); block 4 = 16 x 16
const wms = (base, layer) => (b) => base + "?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=" + layer + "&STYLES=&CRS=EPSG:3857&BBOX=" + b.join(",") + "&WIDTH=" + PX + "&HEIGHT=" + PX + "&FORMAT=image/jpeg";
const SOURCES = [
  { id: "us", name: "USGS / USDA aerial photo", bestM: 0.3, areas: [[-125, 24.3, -66.8, 49.4], [-160.4, 18.8, -154.7, 22.3]], credit: "Photo: USGS, USDA, The National Map: Orthoimagery (public domain)",
    block: 4, atOnce: 2, quit: 2, ms: 60000,   // slow (20 to 30 s a picture, whatever its size) and often overloaded: few and large, and stop after two failures
    url: (b) => "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox=" + b.join(",") + "&bboxSR=3857&imageSR=3857&size=4000,4000&bandIds=0,1,2&format=jpgpng&interpolation=RSP_BilinearInterpolation&f=image" },
  // the ready-made map of the same photos: fast, but no finer than zoom 16 (about 2 m)
  { id: "usmap", name: "USGS photo map", bestM: 1.8, maxZ: 16, block: 0, atOnce: 8, areas: [[-125, 24.3, -66.8, 49.4], [-160.4, 18.8, -154.7, 22.3]], credit: "Photo: USGS, USDA, The National Map: Orthoimagery (public domain)",
    url: (b, z, x, y) => "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/" + z + "/" + y + "/" + x },
  { id: "ch", name: "SWISSIMAGE aerial photo", bestM: 0.1, areas: [[5.95, 45.81, 10.5, 47.81]], credit: "Photo: SWISSIMAGE (c) swisstopo", white: true,   // the "product" layer stops at the border; the plain one adds a poor picture of the neighbours
    url: wms("https://wms.geo.admin.ch/", "ch.swisstopo.swissimage-product") },
  { id: "fr", name: "BD ORTHO aerial photo", bestM: 0.2, areas: [[-5.2, 41.3, 9.6, 51.1]], credit: "Photo: BD ORTHO (c) IGN France, Licence Ouverte 2.0", white: true, url: wms("https://data.geopf.fr/wms-r", "ORTHOIMAGERY.ORTHOPHOTOS") }
];
// the main process and the browser each have their own fast JPEG reader: fn(bytes) -> { w, h, d (RGBA) }
let readJPEG = null; const setDecoder = (fn) => { readJPEG = fn; };
async function decode(buf) {
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) { const im = PNG.decode(buf); if (im.ch === 4) return im; const d = new Uint8Array(im.w * im.h * 4); for (let i = 0; i < im.w * im.h; i++) { for (let k = 0; k < 3; k++) d[i * 4 + k] = im.d[i * im.ch + (im.ch === 3 ? k : 0)]; d[i * 4 + 3] = 255; } return { w: im.w, h: im.h, d }; }
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error("the photo service sent something that isn't a picture");
  if (!readJPEG) throw new Error("no JPEG reader here"); return readJPEG(buf);
}
const sourcesFor = (box) => { const F = P.boxFrame(box); return SOURCES.filter((s) => s.areas.some((a) => F.east > a[0] && F.west < a[2] && F.north > a[1] && F.south < a[3])); };

// These services paint "no picture" white. Bright snow is white too, but in specks: blank ground is white for 24 px in at
// least one diagonal direction, even right at its edge. JPEG smears that edge a little, so a pale pixel next to it goes too
const white = (im, x, y, min) => { x = Math.max(0, Math.min(im.w - 1, x)); y = Math.max(0, Math.min(im.h - 1, y)); const k = (y * im.w + x) * 4; return im.d[k] > min && im.d[k + 1] > min && im.d[k + 2] > min; };
function blank(im, x, y) {
  if (!white(im, x, y, 205)) return false;
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { let r = 4; while (r <= 24 && white(im, x + a * r, y + b * r, 252)) r += 4; if (r > 24) return true; }
  return false;
}

// out: { w, h, d } RGBA to fill where alpha is 0. Returns how many pixels it filled
async function fill(src, box, out, opt) {
  const BLOCK = src.block == null ? 3 : src.block, PX = 256 << BLOCK, { w: W, h: H, d } = out, F = P.boxFrame(box), step = Math.max(box.w / W, box.d / H), circ = P.tilePixelM(box.lat, 0);
  let z = 3; while (z < (src.maxZ || 21) && circ / 2 ** z > step * 1.25 && circ / 2 ** z > src.bestM) z++;   // pixels about the size of the output's
  const n = 2 ** (z - BLOCK), a = P.tileXY(F.west, F.north, z - BLOCK), b = P.tileXY(F.east, F.south, z - BLOCK), list = [], size = WORLD / n;
  for (let y = Math.floor(a.y); y <= Math.floor(b.y); y++) for (let x = Math.floor(a.x); x <= Math.floor(b.x); x++) list.push([x, y]);
  if (list.length > (BLOCK ? 80 : 1200)) throw new Error("this area needs too many aerial pictures; make the box smaller or the photo detail lower");
  // the box's pixels in square units. The map is almost straight across a box, so a coarse lattice of exact points is enough
  const L = 32, gx = new Float64Array((L + 1) * (L + 1)), gy = new Float64Array(gx.length); for (let j = 0; j <= L; j++) for (let i = 0; i <= L; i++) { const g = F.at(i / L, j / L), t = P.tileXY(g.lon, g.lat, z - BLOCK); gx[j * (L + 1) + i] = t.x * PX; gy[j * (L + 1) + i] = t.y * PX; }
  let done = 0, filled = 0, failed = 0, why = null; const edge = (i, n2) => Math.ceil(i * n2 / L - 0.5);   // the first pixel whose centre is in lattice column i
  await NET.pool(list, src.atOnce || 4, async ([tx, ty]) => {
    const x0 = -WORLD / 2 + tx * size, y1 = WORLD / 2 - ty * size; let im = null; if (failed > 2 && failed === done || src.quit && failed >= src.quit) { failed++; done++; return; }   // the service is down: don't keep trying every square
    try { const buf = await NET.get(src.url([x0, y1 - size, x0 + size, y1].map((v) => +v.toFixed(3)), z - BLOCK, tx, ty), null, { tries: src.quit ? 1 : 2, ms: src.ms }); if (buf) im = await decode(buf); } catch (e) { failed++; why = e; }
    if (im) for (let lj = 0; lj < L; lj++) for (let li = 0; li < L; li++) {
      const p = lj * (L + 1) + li, A = gx[p] - tx * PX, B = gx[p + 1] - tx * PX, C = gx[p + L + 1] - tx * PX, D = gx[p + L + 2] - tx * PX, a2 = gy[p] - ty * PX, b2 = gy[p + 1] - ty * PX, c2 = gy[p + L + 1] - ty * PX, d2 = gy[p + L + 2] - ty * PX;
      if (Math.max(A, B, C, D) < 0 || Math.min(A, B, C, D) >= PX || Math.max(a2, b2, c2, d2) < 0 || Math.min(a2, b2, c2, d2) >= PX) continue;
      const S = im.d;
      for (let y = edge(lj, H); y < edge(lj + 1, H); y++) {
        const fv = (y + 0.5) / H * L - lj, X0 = A + (C - A) * fv, X1 = B + (D - B) * fv, Y0 = a2 + (c2 - a2) * fv, Y1 = b2 + (d2 - b2) * fv;
        for (let x = edge(li, W); x < edge(li + 1, W); x++) {
          const q = (y * W + x) * 4; if (d[q + 3]) continue;
          const fu = (x + 0.5) / W * L - li, X = X0 + (X1 - X0) * fu, Y = Y0 + (Y1 - Y0) * fu; if (X < 0 || Y < 0 || X >= PX || Y >= PX) continue;
          const sx = Math.max(0, Math.min(im.w - 1.001, X * im.w / PX - 0.5)), sy = Math.max(0, Math.min(im.h - 1.001, Y * im.h / PX - 0.5)), ix = sx | 0, iy = sy | 0, ax = sx - ix, ay = sy - iy, k = (iy * im.w + ix) * 4, m = k + im.w * 4;
          if (!S[k + 3] || !S[k + 7] || !S[m + 3] || !S[m + 7]) continue;
          if (src.white && (blank(im, ix, iy) || blank(im, ix + 1, iy + 1))) continue;
          for (let c = 0; c < 3; c++) d[q + c] = (S[k + c] * (1 - ax) + S[k + 4 + c] * ax) * (1 - ay) + (S[m + c] * (1 - ax) + S[m + 4 + c] * ax) * ay + 0.5;
          d[q + 3] = 255; filled++;
        }
      }
    }
    done++; if (opt.progress) opt.progress(done / list.length, src.name + " " + done + " / " + list.length);
  });
  if (why && !filled && failed === done && !src.quit) throw why;
  return { filled, failed, pixelM: Math.max(src.bestM, circ / 2 ** z) };
}
// the sharpest free aerial photo of a box, or null where no country offers one
// -> { w, h, d, missing (0..1), credit, used: [names], measuredM }
async function photo(box, px, opt) {
  opt = opt || {}; const list = sourcesFor(box); if (!list.length) return null;
  const w = Math.max(16, Math.round(px)), h = Math.max(16, Math.round(px * box.d / box.w)), out = { w, h, d: new Uint8Array(w * h * 4) }, N = w * h, used = [], errors = []; let left = N, measuredM = 0;
  if (list[0].id === "us" && P.tilePixelM(box.lat, 16) <= Math.max(box.w / w, box.d / h) * 1.25) list.shift();   // the fast map is sharp enough
  for (const s of list) { if (left < N * 0.002) break; try { const r = await fill(s, box, out, opt);
      if (s.quit && r.failed) { out.d.fill(0); errors.push(s.name + ": the service did not answer"); continue; }   // two photos side by side don't match in colour
      if (r.filled) { used.push(s); left -= r.filled; measuredM = Math.max(measuredM, r.pixelM); } if (r.failed) errors.push(s.name + ": " + r.failed + " pictures failed"); } catch (e) { errors.push(s.name + ": " + String(e.message || e).slice(0, 90)); } }
  if (used.some((s) => s.id === "usmap") && errors.length) errors[0] = "the sharpest US photo service did not answer, so this is the 2 m photo map. Build again later for the sharper one";
  return Object.assign(out, { missing: left / N, used: used.map((s) => s.name), credit: [...new Set(used.map((s) => s.credit))].join("; "), measuredM, errors });
}
module.exports = { photo, sourcesFor, setDecoder, SOURCES, PX };
