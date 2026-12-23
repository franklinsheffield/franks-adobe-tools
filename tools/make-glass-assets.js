#!/usr/bin/env node
"use strict";
// Glass Rack assets: draws the suite's own icon set and the smooth panel lettering, and
// writes them as small 4-bit masks to shared/glass-assets.js. Photoshop panels (UXP) can't
// load web fonts and draw SVG unreliably, so the panel tints these masks into PNGs itself.
//   node tools/make-glass-assets.js <folder with zen-dots.woff2, saira-500.woff2, saira-600.woff2>
// Fonts (SIL Open Font License, see CREDITS.md): npm @fontsource/zen-dots, @fontsource/saira.
// Needs Playwright. Run after changing ICONS, then node tools/sync-core.js.
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "shared", "glass-assets.js");
const DIR = process.argv[2];
if (!DIR) { console.error("usage: node tools/make-glass-assets.js <font folder>"); process.exit(1); }

// Every icon: rounded open lines on a 24 grid plus one bead ("b" = [x, y, radius]) in the app's lead colour.
const ICONS = {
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
  await br.close();
  fs.writeFileSync(OUT, '"use strict";\n// Generated by tools/make-glass-assets.js: do not edit by hand. 4-bit masks, two pixels per byte, base64.\n'
    + "// ICONS[name] = [lines, bead], 48 x 48. FONTS[name] = { w, h, at: { char: [x, width] }, m }; each glyph has 2 px of room on both sides.\n"
    + "// Lettering drawn from Zen Dots and Saira (SIL Open Font License, see CREDITS.md).\n"
    + "module.exports = " + JSON.stringify({ ICONS: res.icons, FONTS: res.fonts }) + ";\n");
  console.log("wrote " + path.relative(process.cwd(), OUT) + " " + Math.round(fs.statSync(OUT).size / 1024) + " KB");
})();
