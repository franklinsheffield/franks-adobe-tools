#!/usr/bin/env node
"use strict";
// Glass Rack assets: draws the suite's own icon set and the smooth panel lettering, and
// writes them as small 4-bit masks to shared/glass-assets.js. Photoshop panels (UXP) can't
// load web fonts and draw SVG unreliably, so the panel tints these masks into PNGs itself.
//   node tools/make-glass-assets.js <folder with zen-dots.woff2, saira-500.woff2, saira-600.woff2>
// It also writes the consoles' share (After Effects, Premiere Pro, OBS): ae/console/icons/*.png,
// ae/console/js/glass-art.js and ae/console/css/fonts.css. Then run node tools/build-obs.js.
// It also draws every plugin's own icons (panel tabs and plugin list) in its two colours.
// Fonts (SIL Open Font License, see CREDITS.md): npm @fontsource/zen-dots, @fontsource/saira.
// Needs Playwright. Run after changing ICONS, then node tools/sync-core.js.
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "shared", "glass-assets.js");
const DIR = process.argv[2];
if (!DIR) { console.error("usage: node tools/make-glass-assets.js <font folder>"); process.exit(1); }

// Every icon: rounded open lines on a 24 grid plus one bead ("b" = [x, y, radius]) in the app's lead colour.
const { ICONS, CONSOLE_ICONS } = require("./glass-icons.js");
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
  const glyph = (i, ink, bead) => '<g fill="none" stroke="' + ink + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (i.d + (i.x || "")).replace(/fill="#fff"/g, 'fill="' + ink + '"') + "</g>" + (i.b ? '<circle cx="' + i.b[0] + '" cy="' + i.b[1] + '" r="' + (i.b[2] || 2) + '" fill="' + bead + '"/>' : "");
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
  // consoles: hollow spheres (128 px), wordmarks (2x), button icons (2x) with the bead in each tool's lead colour
  {
    const { createGlass } = require("../shared/glass.js"), CON = path.join(__dirname, "..", "ae", "console"), art = {};
    const pic = async (src, w, h) => {
      await p.setViewportSize({ width: w, height: h });
      await p.setContent('<body style="margin:0;background:transparent"><img style="display:block" width="' + w + '" height="' + h + '" src="' + src + '"></body>');
      return p.screenshot({ omitBackground: true });
    };
    const uri = (b) => "data:image/png;base64," + b.toString("base64");
    for (const f of fs.readdirSync(path.join(CON, "icons"))) {
      const id = f.replace(".png", ""); if (id === "panel") continue;
      const code = T[id].$extensions.brew.code, a = APPS[code], g = createGlass(a), names = id === "mobglow" ? ["HALO LAB"] : [a.name.toUpperCase()];
      fs.writeFileSync(path.join(CON, "icons", f), await pic(g.orb(a.icon), 96, 96));
      const e = art[code] = { lead: a.lead, second: a.second, names: {}, icons: {} };
      for (const n of names) { const t = g.text(n, { font: "pixel", glow: 1 }), w = Math.ceil(t.w * 2), h = Math.ceil(t.h * 2); e.names[n] = { src: uri(await pic(t.url, w, h)), w: w / 2, h: h / 2 }; }
      const file = path.join(__dirname, ".tmp-icon.png");
      for (const [n, i] of Object.entries(Object.assign({ refresh: ICONS.refresh, plus: ICONS.plus, save: ICONS.save }, CONSOLE_ICONS))) { await shot(NS + glyph(i, "#ffffff", a.lead) + "</svg>", 36, file); e.icons[n] = uri(fs.readFileSync(file)); }
      fs.unlinkSync(file);
    }
    fs.writeFileSync(path.join(CON, "js", "glass-art.js"), "// GENERATED by tools/make-glass-assets.js - do not edit.\nwindow.LAB_ART = " + JSON.stringify(art, null, 1) + ";\n");
    const face = (w) => '@font-face { font-family: "Lab Saira"; font-weight: ' + w + '; src: url(data:font/woff2;base64,' + b64("saira-" + w + ".woff2") + ') format("woff2"); }\n';
    fs.writeFileSync(path.join(CON, "css", "fonts.css"), "/* GENERATED by tools/make-glass-assets.js. Saira (SIL Open Font License: fonts/OFL-Saira.txt). */\n" + face(500) + face(600));
    console.log("wrote ae/console icons, glass-art.js and fonts.css");
  }
  await br.close();
  fs.writeFileSync(OUT, '"use strict";\n// Generated by tools/make-glass-assets.js: do not edit by hand. 4-bit masks, two pixels per byte, base64.\n'
    + "// ICONS[name] = [lines, bead], 48 x 48. FONTS[name] = { w, h, at: { char: [x, width] }, m }; each glyph has 2 px of room on both sides.\n"
    + "// Lettering drawn from Zen Dots and Saira (SIL Open Font License, see CREDITS.md).\n"
    + "module.exports = " + JSON.stringify({ ICONS: res.icons, FONTS: res.fonts }) + ";\n");
  console.log("wrote " + path.relative(process.cwd(), OUT) + " " + Math.round(fs.statSync(OUT).size / 1024) + " KB");
})();
