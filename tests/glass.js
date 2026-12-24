"use strict";
// Glass Rack skin (shared/glass.js; Frank picked "Mix: each where it fits" 2026-12-23).
// Scanline Lab was the pilot; every plugin has it now: same controls and rules as every 3.0 panel, drawn as curved glass.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const GLASS = ["ascii-lab", "chrometone", "crt-phaser", "decompressor", "depthtone", "illusion-lab", "mobglow", "paint-brew"];   // built by toolpanel.js

module.exports = async function (t) {
  const { loadPanel } = require("./harness.js");
  const ready = async (P) => { for (let i = 0; i < 200 && !/^Preview /.test((P.document.querySelector(".status") || {}).textContent || ""); i++) await P.settle(50); };

  await t("Glass: every plugin wears it, with its own colours, sphere pattern and icon", async () => {
    const { APPS } = require("../shared/glass-apps.js"), { PATTERNS, ICON_NAMES } = require("../shared/glass.js");
    const all = Object.values(APPS), uniq = (k) => assert.strictEqual(new Set(all.map(k)).size, all.length, "every app its own: " + k);
    uniq((a) => a.pattern); uniq((a) => a.icon); uniq((a) => a.lead); uniq((a) => a.second);
    all.forEach((a) => assert.ok(PATTERNS[a.pattern] && ICON_NAMES.includes(a.icon), a.name + " pattern and icon exist"));
    for (const tool of fs.readdirSync(path.join(ROOT, "plugins"))) {
      const P = await loadPanel(path.join(ROOT, "plugins", tool), { withDoc: false });
      await P.settle(300);
      const app = P.document.getElementById("app") || P.document.querySelector(".glass");
      assert.ok(app && app.classList.contains("glass"), tool + " is glass");
      assert.ok(/^data:image\/png/.test(P.document.querySelector(".rack .gorb").getAttribute("src")), tool + " header sphere");
    }
  });

  await t("Glass: sphere, icons with hidden words, value boxes and help on every control", async () => {
    for (const tool of GLASS) {
      const P = await loadPanel(path.join(ROOT, "plugins", tool), { withDoc: false });
      await ready(P);
      const D = P.document, T = P.mod._test;
      assert.ok(D.getElementById("app").classList.contains("glass"));
      assert.ok(/^data:image\/png/.test(D.querySelector(".rack .gorb").getAttribute("src")), tool + " header sphere");
      const icons = Array.from(D.querySelectorAll(".gicon"));
      assert.ok(icons.length >= 11, tool + " icons: " + icons.length);
      icons.forEach((i) => assert.ok(i.parentNode.textContent.trim(), "an icon button keeps its words for screen readers"));
      D.querySelectorAll("#app .dial").forEach((d) => assert.ok(d.querySelector("img.knob, img.adial") && d.querySelector(".dialval"), tool + " knob has a typed value box"));
      assert.deepStrictEqual(T.ui.help.missing().map((m) => m.key), []);
      // the background button shows its state as its icon and still cycles
      const bg = D.querySelector(".bgbtn"), before = bg.textContent;
      bg.dispatchEvent(new P.window.MouseEvent("click", { bubbles: true }));
      assert.ok(/^BG (Chk|Wht|Blk)$/.test(bg.textContent) && bg.textContent !== before, "background: " + before + " then " + bg.textContent);
      assert.strictEqual(bg.querySelectorAll(".gicon").length, 1, "one icon after repainting");
      assert.ok(D.querySelector(".ptools .gobtn") && !D.querySelector(".fxbar .gobtn"), "section menu sits with the preview tools; effect buttons keep their own bar");
    }
  });

  await t("Glass: knob pictures follow the value, mark the look's own value, and start from zero on plus/minus knobs", () => {
    const { createGlass } = require("../shared/glass.js");
    const g = createGlass({ lead: "#bc71fe", second: "#2ff3e0", pattern: "scan" });
    const a = g.knob(0.5, { base: 0.5 });
    assert.ok(/^data:image\/png;base64,/.test(a));
    assert.strictEqual(g.knob(0.5, { base: 0.5 }), a, "cached");
    const all = [a, g.knob(0.6, { base: 0.5 }), g.knob(0.5, { base: 0.2 }), g.knob(0.5, { base: 0.5, zero: 0.25 }), g.knob(0.5, { base: 0.5, sel: true }), g.compass(0), g.compass(90)];
    assert.strictEqual(new Set(all).size, all.length, "each state has its own picture");
    assert.ok(/^data:/.test(g.knob(NaN)) && /^data:/.test(g.knob(5)), "odd values still draw");
    const w = g.text("SCANLINE LAB", { font: "pixel", glow: 1 }), n = g.text("120", { font: "lcd" });
    assert.ok(w.w > 80 && w.w < 160 && n.w < 40, "wordmark " + w.w + " px, number " + n.w + " px");
    assert.throws(() => g.icon("nope"), /no icon/);
  });

  await t("Glass: the After Effects, Premiere and OBS consoles use the same colours, with a wordmark and icons per effect", () => {
    const { APPS } = require("../shared/glass-apps.js"), rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
    const sb = { window: {} }; require("vm").runInNewContext(rd("ae/console/js/glass-art.js"), sb);
    const art = sb.window.LAB_ART, bm = { window: {} }; require("vm").runInNewContext(rd("ae/console/js/brewmap.js"), bm);
    for (const c of Object.keys(art)) assert.deepStrictEqual([art[c].lead, art[c].second], [APPS[c].lead, APPS[c].second], c + " (run tools/make-glass-assets.js)");
    const obs = require("../obs/src/params.js").TOOLS;
    bm.window.BREW.tools.map((x) => [x.code, x.title]).concat(Object.values(obs).map((x) => [x.code, x.name]))
      .forEach(([code, name]) => assert.ok(art[code] && art[code].names[name.toUpperCase()], name + " wordmark"));
    const used = new Set((rd("ae/console/js/main.js") + rd("obs/src/dock.js")).match(/FACES = \{[^}]*\}/g).join().match(/"[a-z]+"/g).map((q) => q.slice(1, -1)));
    used.forEach((n) => Object.keys(art).forEach((c) => assert.ok(art[c].icons[n], c + " icon " + n)));
    assert.ok(!fs.existsSync(path.join(ROOT, "dist/premiere-console/css/fonts.css")), "UXP build leaves the web font out");
  });

  // the Pixel Scape deploy bundles the kit: one missing file stops it
  await t("Glass: Pixel Scape's copy of the UI kit has every file the kit asks for", () => {
    const src = fs.readFileSync(path.join(ROOT, "apps/worlds-brew-app/tools/sync-engine.js"), "utf8");
    const kit = JSON.parse(/const KIT = (\[[^\]]*\])/.exec(src)[1]);
    kit.filter((f) => /\.js$/.test(f)).forEach((f) => (fs.readFileSync(path.join(ROOT, "shared", f), "utf8").match(/require\("\.\/[^"]+"\)/g) || [])
      .forEach((r) => { const need = r.slice(11, -2).replace(/(\.js)?$/, ".js"); assert.ok(kit.includes(need), f + " needs " + need + ": add it to KIT in sync-engine.js"); }));
  });
};
