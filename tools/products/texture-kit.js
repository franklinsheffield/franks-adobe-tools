"use strict";
// Lab Texture Kit Vol. 1 (from asset pack prototype 01): halftone textures, CRT overlays, grain tiles, LUTs.
//   node tools/products/texture-kit.js <outdir>
// Everything is rendered by the Lab engines in this repo, so no third-party licences apply.
const fs = require("fs"), path = require("path");
const R = path.resolve(__dirname, "..", ".."), OUT = process.argv[2];
const PNG = require(R + "/shared/png.js");
const DE = require(R + "/plugins/dithers-brew/js/engine.js");
const CRT = require(R + "/plugins/crt-phaser/js/engine.js");
const CRTS = require(R + "/plugins/crt-phaser/js/state.js");
const CHS = require(R + "/plugins/chrometone/js/state.js");
const CHE = require(R + "/plugins/chrometone/js/engine.js");
const mk = (d) => fs.mkdirSync(d, { recursive: true });
const save = (f, data, w, h, ch) => fs.writeFileSync(f, PNG.encodePNG(data, w, h, ch));
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s, P) { // tileable value noise, period P
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, m = (v) => ((v % P) + P) % P;
  const a = hash(m(x0), m(y0), s), b = hash(m(x0 + 1), m(y0), s), c = hash(m(x0), m(y0 + 1), s), d = hash(m(x0 + 1), m(y0 + 1), s);
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
(async () => {
  // 1. Halftone textures (2048 px, black ink on transparent) from the Dithers Lab screen engine
  const W = 2048, H = 2048; mk(OUT + "/halftone-textures");
  const fields = {
    "gradient": (x, y) => 255 * (x / W),
    "radial": (x, y) => { const dx = x / W - 0.5, dy = y / H - 0.5; return 255 * Math.max(0, 1 - Math.hypot(dx, dy) * 1.7); },
    "clouds": (x, y) => { let v = 0, a = 0.5, f = 4; for (let o = 0; o < 4; o++, a *= 0.5, f *= 2) v += a * vnoise(x / W * f, y / H * f, o + 1, f); return 255 * Math.min(1, Math.max(0, (v - 0.2) * 1.6)); },
    "marble": (x, y) => { let v = 0, a = 0.5, f = 3; for (let o = 0; o < 4; o++, a *= 0.5, f *= 2) v += a * vnoise(x / W * f, y / H * f, o + 21, f); return 255 * (0.5 + 0.5 * Math.sin((x / W + y / H) * 9 + v * 9)); },
    "vignette": (x, y) => { const dx = x / W - 0.5, dy = y / H - 0.5; return 255 * Math.min(1, Math.hypot(dx, dy) * 1.5); },
  };
  const screens = [["round", 24, 45], ["line", 18, 30], ["diamond", 22, 15], ["hex", 20, 0], ["ellipse", 22, 60], ["cross", 20, 45], ["rings", 26, 0], ["wave", 20, 0]];
  for (const [fname, fn] of Object.entries(fields)) {
    const dem = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dem[y * W + x] = fn(x, y);
    for (const [kind, cell, ang] of screens) {
      const ink = DE._internal.screenInk(dem, W, H, kind, cell, ang, true, null);
      const rgba = new Uint8Array(W * H * 4);
      for (let i = 0; i < W * H; i++) rgba[i * 4 + 3] = ink[i];
      save(`${OUT}/halftone-textures/dithers-lab_${kind}_${fname}.png`, rgba, W, H, 4);
    }
  }
  // 2. CRT overlays (1920x1080) from Scanline Lab presets, rendered on flat 50% grey: use with Overlay or Soft Light
  mk(OUT + "/crt-overlays"); const OW = 1920, OH = 1080;
  const grey = { w: OW, h: OH, c: 4, data: new Uint8Array(OW * OH * 4).fill(128) };
  for (let i = 0; i < OW * OH; i++) grey.data[i * 4 + 3] = 255;
  for (const pr of CRTS.PRESETS.filter((p) => !p.p.phase && !/Waveform|Linear|Flux/.test(p.cat))) {
    const P = CRTS.merge(CRTS.clone(CRTS.DEFAULTS), pr.p); P.signal = Object.assign({}, P.signal, { rollStrength: 0 }); P.tube = Object.assign({}, P.tube, { curve: 0, corner: 0, vignette: 0 });
    const res = await CRT.render(grey, P);
    const slug = pr.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    save(`${OUT}/crt-overlays/scanline-lab_${slug}.png`, res.layers[0].rgba, OW, OH, 4);
  }
  // 3. Seamless grain tiles (1024 px, grey 128 centred, use Overlay)
  mk(OUT + "/grain-tiles"); const G = 1024;
  for (const [name, amt, size] of [["fine", 12, 1], ["medium", 16, 2], ["coarse", 20, 3]]) {
    const g = new Float32Array(G * G);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { let s = 0; for (let k = 0; k < 3; k++) s += hash(x, y, k + 11); g[y * G + x] = s / 3 - 0.5; }
    let cur = g; for (let r = 1; r < size; r++) { const nx = new Float32Array(G * G); // wrap blur keeps it seamless
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += cur[((y + dy + G) % G) * G + ((x + dx + G) % G)]; nx[y * G + x] = s / 9; } cur = nx; }
    let sd = 0; for (const v of cur) sd += v * v; sd = Math.sqrt(sd / cur.length);
    const out = new Uint8Array(G * G * 3); for (let i = 0; i < G * G; i++) out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(128 + cur[i] / sd * amt)));
    save(`${OUT}/grain-tiles/grain-lab_${name}.png`, out, G, G, 3);
  }
  // colour grain: three independent channels (film-like chroma noise), also seamless
  for (const [name, amt, size] of [["colour-fine", 10, 1], ["colour-medium", 14, 2], ["colour-coarse", 18, 3]]) {
    const out = new Uint8Array(G * G * 3);
    for (let ch = 0; ch < 3; ch++) {
      let cur = new Float32Array(G * G);
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { let s2 = 0; for (let k = 0; k < 3; k++) s2 += hash(x, y, k + 31 + ch * 7); cur[y * G + x] = s2 / 3 - 0.5; }
      for (let r = 1; r < size; r++) { const nx = new Float32Array(G * G);
        for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { let s2 = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s2 += cur[((y + dy + G) % G) * G + ((x + dx + G) % G)]; nx[y * G + x] = s2 / 9; } cur = nx; }
      let sd = 0; for (const v of cur) sd += v * v; sd = Math.sqrt(sd / cur.length);
      for (let i = 0; i < G * G; i++) out[i * 3 + ch] = Math.max(0, Math.min(255, Math.round(128 + cur[i] / sd * amt)));
    }
    save(`${OUT}/grain-tiles/grain-lab_${name}.png`, out, G, G, 3);
  }
  // 4. Chroma Lab gradient-map LUTs (.cube, 33^3) from the Chrome and Colour presets
  mk(OUT + "/luts"); const N = 33;
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  function cube(title, stops, file) {
    const lut = CHE.gradientLUT(stops);
    let s = `TITLE "${title}"\nLUT_3D_SIZE ${N}\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n`;
    for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
      const l = Math.round((0.299 * r + 0.587 * g + 0.114 * b) / (N - 1) * 255), o = l * 3;
      s += `${(lut[o] / 255).toFixed(6)} ${(lut[o + 1] / 255).toFixed(6)} ${(lut[o + 2] / 255).toFixed(6)}\n`;
    }
    fs.writeFileSync(`${OUT}/luts/${file}.cube`, s);
  }
  for (const pr of CHS.PRESETS.filter((p) => p.cat === "Chrome" || p.cat === "Colour"))
    cube("Chroma Lab - " + pr.name, (pr.p.look && pr.p.look.stops) || CHS.DEFAULTS.look.stops, "chroma-lab_" + slug(pr.name));
  // the gradient metals from the Metal Shop look pack
  for (const L of require("./looks/chroma-lab.js").looks.filter((x) => x.p.look && !x.p.surface))
    cube("Chroma Lab - " + L.name, L.p.look.stops, "chroma-lab_" + slug(L.name));
  // tonal ink sets from Dithers Lab as smooth gradient maps (paper = highlights, darkest ink = shadows)
  const TM = require(R + "/plugins/dithers-brew/js/palettes.js").TONEMAPS.filter((t) => t.paper);
  for (const t of TM) {
    const cols = [t.paper].concat(t.inks.slice().sort((a, b) => lum(b) - lum(a))).reverse();
    cube("Dithers Lab tone - " + t.name, cols.map((c, i) => ({ p: Math.round(i / (cols.length - 1) * 100), c })), "dithers-tone_" + slug(t.name));
  }
  function lum(h) { const n = parseInt(h.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); }
  console.log("done");
})().catch((e) => { console.error(e); process.exit(1); });
