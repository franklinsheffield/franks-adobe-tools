"use strict";
// Core look of the full-window apps (shared/core-skin): one source, copied into each app by tools/sync-core-skin.js.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const { APPS } = require("../shared/core-skin/apps.js");
const { ICONS, CONSOLE_ICONS, APP_ICONS } = require("../tools/glass-icons.js");
const FOLDERS = { "LS-11": "lab-studio", "ML-14": "material-lab", "FL-12": "figure-lab", "MO-15": "mosh-lab", "MA-19": "match-lab" };

module.exports = async function (t) {
  await t("Core look: the full-window apps carry the current copy", () => {
    assert.deepStrictEqual(require("../tools/sync-core-skin.js").sync(true), [], "run node tools/sync-core-skin.js");
  });

  await t("Core look: every app has its own colours, sphere and mark, none shared with a Photoshop tool", () => {
    const all = Object.values(APPS), glass = Object.values(require("../shared/glass-apps.js").APPS), icons = Object.assign({}, ICONS, CONSOLE_ICONS, APP_ICONS);
    for (const k of ["lead", "second", "mode", "icon"]) assert.strictEqual(new Set(all.map((a) => a[k])).size, all.length, k);
    const pairs = all.concat(glass).map((a) => a.lead + a.second); assert.strictEqual(new Set(pairs).size, pairs.length);
    all.forEach((a) => assert.ok(icons[a.icon], a.name + " mark"));
  });

  await t("Core look: each page starts it with its own code, real buttons and real icons", () => {
    const icons = Object.assign({}, ICONS, CONSOLE_ICONS, APP_ICONS);
    for (const [code, folder] of Object.entries(FOLDERS)) {
      const html = fs.readFileSync(path.join(ROOT, "apps", folder, "renderer", "index.html"), "utf8");
      const call = /LabCore\.start\((\{.*?\})\);<\/script>/.exec(html); assert.ok(call, folder);
      const o = new Function("return " + call[1])(); assert.strictEqual(o.code, code, folder);
      assert.ok(html.indexOf("skin/core.css") > html.indexOf('href="app.css"'), folder + " skin loads after app.css");
      for (const [id, name] of Object.entries(o.icons)) { assert.ok(html.includes('id="' + id + '"'), folder + " has no " + id); assert.ok(icons[name], folder + " icon " + name); }
    }
  });

  await t("Core look: no mouse wheel on controls, stands still when asked, works without WebGL", () => {
    const js = fs.readFileSync(path.join(ROOT, "shared/core-skin/core.js"), "utf8");
    assert.ok(!/wheel/i.test(js)); assert.ok(/prefers-reduced-motion/.test(js)); assert.ok(/classList\.add\("plain"\)/.test(js));
  });
};
