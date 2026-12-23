"use strict";
// Glass Rack skin (shared/glass.js; Frank picked "Mix: each where it fits" 2026-12-23).
// Scanline Lab is the pilot: same controls and rules as every 3.0 panel, drawn as curved glass.
const assert = require("assert");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const GLASS = ["crt-phaser"];

module.exports = async function (t) {
  const { loadPanel } = require("./harness.js");
  const ready = async (P) => { for (let i = 0; i < 200 && !/^Preview /.test((P.document.querySelector(".status") || {}).textContent || ""); i++) await P.settle(50); };

  await t("Glass: opt-in only; other 3.0 panels keep pixel lettering and their own knobs", async () => {
    const P = await loadPanel(path.join(ROOT, "plugins", "mobglow"), { withDoc: false });
    await ready(P);
    assert.ok(!P.document.getElementById("app").classList.contains("glass"), "Glow is not glass");
    assert.strictEqual(P.document.querySelectorAll(".gicon, .gorb").length, 0, "no glass icons");
    assert.strictEqual(P.mod._test.refs.fitBtn.textContent, "Fit");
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
};
