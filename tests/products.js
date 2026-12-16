"use strict";
// Digital product look packs (tools/products/looks): every look renders, and the import file loads
// through each plugin's own Library > Import into the Mine list and applies without an error.
const assert = require("assert");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const PACKS = ["dithers-lab", "glow", "ascii-lab", "chroma-lab"].map((f) => require(path.join(ROOT, "tools/products/looks", f + ".js")));

module.exports = async function (t) {
  await t("Products: look packs have unique names and every look renders", async () => {
    for (const pack of PACKS) {
      const E = require(path.join(ROOT, "plugins", pack.tool, "js/engine.js")), S = require(path.join(ROOT, "plugins", pack.tool, "js/state.js"));
      const names = new Set(), builtin = new Set(S.PRESETS.map((p) => p.name));
      for (const L of pack.looks) {
        assert.ok(!names.has(L.name), pack.name + ": duplicate " + L.name); names.add(L.name);
        assert.ok(!builtin.has(L.name), pack.name + ": clashes with built-in look " + L.name);
        const src = E.demoImage(96, 64);
        const res = await E.render(src, S.merge(S.DEFAULTS, L.p), {});
        const rgb = E.composite(res, { type: "white" }, src);
        assert.strictEqual(rgb.length, res.w * res.h * 3, pack.name + " / " + L.name);
      }
    }
  });

  await t("Products: each look pack imports through the plugin's Library and applies", async () => {
    const { loadPanel } = require("./harness.js");
    for (const pack of PACKS) {
      const file = JSON.stringify(pack.looks.map((L) => ({ name: pack.pack + " - " + L.name, p: L.p })));
      const P = await loadPanel(path.join(ROOT, "plugins", pack.tool), {
        withDoc: false,
        extend(host) { host.uxp.storage.localFileSystem.getFileForOpening = async () => ({ async read() { return file; } }); }
      });
      await P.settle(300);
      const D = P.document;
      // the Library card: the one holding the "My saved looks..." list (Colour Deck has its own Import)
      const mineSel = Array.from(D.querySelectorAll("select")).find((s) => s.options[0] && s.options[0].textContent === "My saved looks...");
      assert.ok(mineSel, pack.name + ": Library card");
      let cardEl = mineSel; while (cardEl && !Array.from(cardEl.querySelectorAll ? cardEl.querySelectorAll("button, .btn") : []).some((b) => b.textContent.trim() === "Import")) cardEl = cardEl.parentElement;
      const imp = cardEl && Array.from(cardEl.querySelectorAll("button, .btn")).find((b) => b.textContent.trim() === "Import");
      assert.ok(imp, pack.name + ": Import button");
      imp.dispatchEvent(new P.window.MouseEvent("click", { bubbles: true })); await P.settle(200);
      const mine = Array.from(D.querySelectorAll("select")).find((s) => Array.from(s.options).some((o) => o.textContent.startsWith(pack.pack + " - ")));
      assert.ok(mine, pack.name + ": imported looks listed");
      const opts = Array.from(mine.options).filter((o) => o.textContent.startsWith(pack.pack + " - "));
      assert.strictEqual(opts.length, pack.looks.length, pack.name + ": all looks imported");
      const writes = P.host.calls.filter((c) => c[0] === "fileWrite");
      assert.ok(writes.length, pack.name + ": imported looks saved");
      mine.value = opts[opts.length - 1].value; mine.dispatchEvent(new P.window.Event("change")); await P.settle(300);
      const st = D.querySelector(".status");
      assert.ok(!st || !st.className.includes("err"), pack.name + ": status after apply: " + (st && st.textContent));
    }
  });
};
