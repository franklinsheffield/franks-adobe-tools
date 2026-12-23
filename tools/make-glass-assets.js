#!/usr/bin/env node
"use strict";
// Glass Rack assets: draws the suite's own icon set and the smooth panel lettering, and
// writes them as small 4-bit masks to shared/glass-assets.js. Photoshop panels (UXP) can't
// load web fonts and draw SVG unreliably, so the panel tints these masks into PNGs itself.
//   node tools/make-glass-assets.js <folder with zen-dots.woff2, saira-500.woff2, saira-600.woff2>
// It also draws every plugin's own icons (panel tabs and plugin list) in its two colours.
// Fonts (SIL Open Font License, see CREDITS.md): npm @fontsource/zen-dots, @fontsource/saira.
// Needs Playwright. Run after changing ICONS, then node tools/sync-core.js.
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "shared", "glass-assets.js");
const DIR = process.argv[2];
if (!DIR) { console.error("usage: node tools/make-glass-assets.js <font folder>"); process.exit(1); }

// Every icon: rounded open lines on a 24 grid plus one bead ("b" = [x, y, radius]) in the app's lead colour.
const ICONS = {
  // one per app (shared/glass-apps.js)
  dithers: { d: '<g fill="#fff" stroke="none"><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="1.500"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="1.600"/><circle cx="18" cy="12" r="1.100"/><circle cx="6" cy="18" r="1.500"/><circle cx="12" cy="18" r="1.100"/><circle cx="18" cy="18" r=".7"/></g>', b: [6, 6, 2.5] },
  chroma: { d: '<path d="M12 3c3 4 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 3-7 6-11z"/><path d="M8.700 14c1.500-1 2.500 1 4 0s1.700-.5 2.600 0M9.500 17c1.200-.8 2.200.8 3.500 0"/>', b: [12, 9.5, 1.6] },
  depth: { d: '<ellipse cx="12" cy="12.500" rx="9" ry="6.500"/><ellipse cx="12.600" cy="11.800" rx="5.600" ry="3.900"/>', b: [13.2, 11.2, 1.6] },
  glow: { d: '<circle cx="12" cy="12" r="4.500"/><path d="M12 3v1.800M12 19.200V21M3 12h1.800M19.200 12H21M5.600 5.600l1.300 1.300M17.100 17.100l1.300 1.300M18.400 5.600l-1.300 1.300M6.900 17.100l-1.300 1.300"/>', b: [12, 12, 2] },
  decompressor: { d: '<g fill="#fff" stroke="none"><rect x="7" y="4" width="4" height="4" rx="1"/><rect x="12" y="4" width="4" height="4" rx="1"/><rect x="4" y="9" width="4" height="4" rx="1"/><rect x="18" y="12" width="3" height="3" rx=".8"/><rect x="8" y="14" width="4" height="4" rx="1"/><rect x="13" y="14" width="4" height="4" rx="1"/><rect x="5" y="19" width="4" height="2" rx=".8"/></g>', b: [14, 11, 2] },
  batch: { d: '<path d="M8 6a2.500 2.500 0 0 1 2.500-2.500H18A2.500 2.500 0 0 1 20.500 6v7.500A2.500 2.500 0 0 1 18 16"/><rect x="3.500" y="8" width="12.500" height="12.500" rx="2.500"/><path d="M6.500 17.300l3-3 3.300 3.300"/>', b: [12.3, 11.8, 1.5] },
  paint: { d: '<path d="M20 4c-4 1.500-8 5-10 8.500l2 2C15.500 12.500 18.700 8 20 4z"/><path d="M9.500 13c-3 0-3 3-5.500 5.500 3 1.300 7.500.5 7.800-3.200"/>', b: [18, 18, 2] },
  pixelscape: { d: '<path d="M2.500 18l6-8.500 4 5.500 2.500-3 6.500 6zM4 21h16"/>', b: [16.5, 6.5, 2.5] },
  ascii: { d: '<path d="M4 6l5.500 5.500L4 17M12 18h8"/>', b: [18, 7, 2] },
  proof: { d: '<path d="M6 18.500c-2.500-6 .5-13 6-13s8 5 7 11M9 20c-2-5-.5-11 3-11s4.500 4 4 9"/>', b: [12.2, 14, 1.7] },
  scanline: { d: '<rect x="3.5" y="4.5" width="17" height="12.5" rx="4"/><path d="M7.5 8.500h9M7.5 13.500h9M9 20.500h6"/>', b: [7.5, 11, 1.3], x: '<path d="M10.500 11h6"/>' },
  prev: { d: '<path d="M14.500 5.500L8 12l6.500 6.500"/>', b: [18, 12] },
  next: { d: '<path d="M9.500 5.500L16 12l-6.500 6.500"/>', b: [6, 12] },
  browse: { d: '<circle cx="7.500" cy="7.500" r="3.300"/><circle cx="16.500" cy="7.500" r="3.300"/><circle cx="7.500" cy="16.500" r="3.300"/>', b: [16.5, 16.5, 2.4] },
  fit: { d: '<path d="M4 9V7a3 3 0 0 1 3-3h2M15 4h2a3 3 0 0 1 3 3v2M20 15v2a3 3 0 0 1-3 3h-2M9 20H7a3 3 0 0 1-3-3v-2"/>', b: [12, 12] },
  minus: { d: '<path d="M6.500 12h11"/>' },
  plus: { d: '<path d="M12 6.500v11M6.500 12h11"/>' },
  grid: { d: '<path d="M9 4v16M15 4v16M4 9h16M4 15h16"/>', b: [12, 12] },
  compare: { d: '<path d="M9.500 4.400a8 8 0 0 0 0 15.200M14.500 4.400a8 8 0 0 1 0 15.200M12 2.500v19"/>', b: [12, 12] },
  "bg-black": { d: '<rect x="4" y="4" width="16" height="16" rx="5"/>', b: [12, 12] },
  "bg-white": { d: '<rect x="4" y="4" width="16" height="16" rx="5" fill="#fff"/>', b: [12, 12] },
  "bg-checker": { d: '<rect x="4" y="4" width="16" height="16" rx="5"/><path stroke="none" fill="#fff" d="M4 9a5 5 0 0 1 5-5h3v8H4zM12 12h8v3a5 5 0 0 1-5 5h-3z"/>' },
  refresh: { d: '<path d="M19.500 10a8 8 0 1 0 .3 4M20 4.500V10h-5.500"/>', b: [12, 12] },
  sections: { d: '<path d="M4 7h10M4 12h6M4 17h10"/>', b: [18.5, 12] }
};
const chars = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCharCode(a + i)).join("");
const FONTS = {
  title: { css: '400 30px "Zen Dots"', h: 40, base: 31, set: " " + chars(48, 57) + chars(65, 90) },
  label: { css: '500 23px "Saira"', h: 32, base: 24, set: chars(32, 126) + "°%·–—×é" },
  num: { css: '600 27px "Saira"', h: 32, base: 26, set: " 0123456789.-+%" }
};

(async () => {
  const b64 = (f) => fs.readFileSync(path.join(DIR, f)).toString("base64");
  const { chromium } = require("playwright");
  const br = await chromium.launch(), p = await br.newPage();
  const res = await p.evaluate(async ({ ICONS, FONTS, files }) => {
    for (const [fam, w, b] of files) { const f = new FontFace(fam, "url(data:font/woff2;base64," + b + ")", { weight: w }); await f.load(); document.fonts.add(f); }
    const pack = (cv) => {
      const { width: w, height: h } = cv, d = cv.getContext("2d").getImageData(0, 0, w, h).data, row = Math.ceil(w / 2), o = new Uint8Array(row * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * row + (x >> 1)] |= Math.round(d[(y * w + x) * 4 + 3] / 17) << (x & 1 ? 0 : 4);
      let s = ""; o.forEach((v) => { s += String.fromCharCode(v); });
      return btoa(s);
    };
    const S = 48, icons = {};
    const svg = async (inner) => {
      const im = new Image();
      im.src = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + inner + "</svg>");
      await im.decode();
      const c = document.createElement("canvas"); c.width = c.height = S; c.getContext("2d").drawImage(im, 0, 0, S, S); return pack(c);
    };
    for (const k of Object.keys(ICONS)) {
      const i = ICONS[k];
      icons[k] = [await svg(i.d + (i.x || "")), i.b ? await svg('<circle stroke="none" fill="#fff" cx="' + i.b[0] + '" cy="' + i.b[1] + '" r="' + (i.b[2] || 2) + '"/>') : ""];
    }
    const fonts = {};
    for (const k of Object.keys(FONTS)) {
      const f = FONTS[k], m = document.createElement("canvas").getContext("2d"); m.font = f.css;
      const at = {}; let x = 0;
      for (const ch of f.set) { const w = Math.round(m.measureText(ch).width); at[ch] = [x, w]; x += w + 4; }   // 2 px of room each side
      const c = document.createElement("canvas"); c.width = x + (x & 1); c.height = f.h;
      const g = c.getContext("2d"); g.font = f.css; g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
      for (const ch of f.set) g.fillText(ch, at[ch][0] + 2, f.base);
      fonts[k] = { w: c.width, h: f.h, at, m: pack(c) };
    }
    return { icons, fonts };
  }, { ICONS, FONTS, files: [["Zen Dots", "400", b64("zen-dots.woff2")], ["Saira", "500", b64("saira-500.woff2")], ["Saira", "600", b64("saira-600.woff2")]] });
  // plugin icons: lines in the lead colour + bead in the second (dark UI), grey (light UI), and the hollow sphere for the plugin list
  const { APPS } = require("../shared/glass-apps.js"), T = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "tokens", "brew-tokens.json"), "utf8")).color.glow;
  const shot = async (svg, size, file) => {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent('<body style="margin:0;background:transparent">' + svg.replace("<svg", '<svg style="display:block" width="' + size + '" height="' + size + '"') + "</body>");
    await p.screenshot({ path: file, omitBackground: true });
  };
  const glyph = (i, ink, bead) => '<g fill="none" stroke="' + ink + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (i.d + (i.x || "")).replace(/fill="#fff"/g, 'fill="' + ink + '"') + '</g><circle cx="' + i.b[0] + '" cy="' + i.b[1] + '" r="' + (i.b[2] || 2) + '" fill="' + bead + '"/>';
  const NS = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">';
  for (const id of Object.keys(T)) {
    const a = APPS[T[id].$extensions.brew.code], dir = path.join(__dirname, "..", "plugins", id, "icons");
    if (!a || !fs.existsSync(dir)) continue;
    const [dark, light] = id === "dithers-brew" ? ["icon_D", "icon_N"] : ["icon_C", "icon_CL"], i = ICONS[a.icon];
    const sphere = NS + '<defs><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop stop-color="' + a.lead + '"/><stop offset="1" stop-color="' + a.second + '"/></linearGradient><radialGradient id="s"><stop offset=".55" stop-color="#06070c"/><stop offset="1" stop-color="#06070c" stop-opacity="0"/></radialGradient></defs>'
      + '<circle cx="12" cy="12" r="11.4" fill="url(#r)"/><circle cx="12" cy="12" r="10.4" fill="#06070c" fill-opacity=".55"/><circle cx="12" cy="12" r="10.4" fill="url(#s)"/><g transform="translate(4.600 4.600) scale(.617)">' + glyph(i, "#ffffff", a.lead) + "</g></svg>";
    for (const [size, suf] of [[23, ""], [46, "@2x"]]) {
      await shot(NS + glyph(i, a.lead, a.second) + "</svg>", size, path.join(dir, dark + suf + ".png"));
      await shot(NS + glyph(i, "#323232", "#323232") + "</svg>", size, path.join(dir, light + suf + ".png"));
    }
    for (const [size, suf] of [[48, ""], [96, "@2x"]]) await shot(sphere, size, path.join(dir, "plugin" + suf + ".png"));
  }
  await br.close();
  fs.writeFileSync(OUT, '"use strict";\n// Generated by tools/make-glass-assets.js: do not edit by hand. 4-bit masks, two pixels per byte, base64.\n'
    + "// ICONS[name] = [lines, bead], 48 x 48. FONTS[name] = { w, h, at: { char: [x, width] }, m }; each glyph has 2 px of room on both sides.\n"
    + "// Lettering drawn from Zen Dots and Saira (SIL Open Font License, see CREDITS.md).\n"
    + "module.exports = " + JSON.stringify({ ICONS: res.icons, FONTS: res.fonts }) + ";\n");
  console.log("wrote " + path.relative(process.cwd(), OUT) + " " + Math.round(fs.statSync(OUT).size / 1024) + " KB");
})();
