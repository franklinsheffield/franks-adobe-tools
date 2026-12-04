#!/usr/bin/env node
"use strict";
// Font Remix tests (no Electron):  node tests/font-tests.js
// Exports every edit and the starter chips on bundled fonts, as .otf and .ttf, then (when Python fontTools is
// installed) opens every file with fontTools, draws every glyph and checks glyph count + cmap against the source.
const assert = require("assert"), fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
const R = require("../src/font/remix.js"), E = require("../src/font/edits.js"), K = require("../src/font/keywords.js"), S = require("../src/font/sfnt.js");
const FONTS = path.join(__dirname, "..", "fonts"), OUT = path.join(__dirname, "out", "fonts");
let failed = 0;
async function t(name, fn) { try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + String(e.stack || e).split("\n").slice(0, 4).join("\n     ")); } }
const load = (id) => R.open(fs.readFileSync(path.join(FONTS, id + ".ttf")));

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const index = JSON.parse(fs.readFileSync(path.join(FONTS, "index.json"), "utf8")).fonts;
  const written = [];   // [file, sourceId]

  await t("24 bundled fonts open, all OFL, each with its licence file", () => {
    assert.strictEqual(index.length, 24);
    for (const f of index) {
      const F = load(f.id);
      assert.strictEqual(F.licence.kind, "OFL", f.id); assert.ok(F.licence.allowed);
      assert.ok(fs.existsSync(path.join(FONTS, f.licenceFile)), f.licenceFile);
      assert.ok(F.font.charToGlyph("A").path.commands.length > 0, f.id + " has an A");
    }
  });

  await t("licence check flags Restricted and unknown fonts", () => {
    assert.strictEqual(R.licence({ 13: "This Font Software is licensed under the SIL Open Font License, Version 1.1." }, 0).kind, "OFL");
    const r = R.licence({ 0: "Copyright Big Foundry. All rights reserved." }, 0x0002);
    assert.ok(r.restricted && !r.allowed);
    assert.ok(!R.licence({}, 0).allowed);
  });

  await t("recipes normalise: unknown edits dropped, values clamped, defaults filled", () => {
    const r = E.normalize({ edits: [{ op: "weight", amount: 999 }, { op: "nope" }, { op: "shadow" }], strength: 150 });
    assert.strictEqual(r.edits.length, 2); assert.strictEqual(r.edits[0].amount, 100); assert.strictEqual(r.strength, 100);
    assert.strictEqual(r.edits[1].angle, 315);
    assert.strictEqual(E.EDITS.length, 12);
  });

  await t("offline prompt reader", () => {
    const ops = (p) => K.read(p).recipe.edits.map((e) => e.op).join(",");
    assert.strictEqual(ops("rounder, heavier, stencil cuts, a bit rough"), "weight,round,stencil,distress");
    assert.strictEqual(ops("very condensed italic"), "width,slant");
    assert.ok(K.read("very condensed").recipe.edits[0].amount < K.read("condensed").recipe.edits[0].amount);
    assert.strictEqual(ops("not bold, thin"), "weight"); assert.ok(K.read("not bold, thin").recipe.edits[0].amount < 0);
    assert.strictEqual(ops("8-bit arcade"), "pixel");
    assert.strictEqual(ops("hello there"), "");
    for (const [label, p] of K.CHIPS) assert.ok(K.read(p).recipe.edits.length > 0, label);
  });

  // every edit (defaults, strength 100) on three different fonts, both formats
  const TEST_FONTS = ["fredoka", "abrilfatface", "ibmplexmono"];
  for (const ed of E.EDITS) await t("edit " + ed.name + ": exports .otf and .ttf on " + TEST_FONTS.join(", "), () => {
    for (const id of TEST_FONTS) {
      const F = load(id);
      for (const format of ["otf", "ttf"]) {
        const bytes = R.build(F, { edits: [E.defaults(ed.op)] }, { format, family: "Remix " + ed.name });
        const back = S.read(bytes);
        assert.ok(back.tables[format === "otf" ? "CFF " : "glyf"], "outline table");
        assert.ok(back.tables.GSUB || !F.raw.tables.GSUB, "GSUB kept");
        const file = path.join(OUT, `${id}-${ed.op}.${format}`); fs.writeFileSync(file, bytes); written.push([file, id]);
      }
    }
  });

  await t("starter chips + mixed recipe on 3 more fonts, spacing stays sane", () => {
    for (const id of ["bebasneue", "righteous", "cinzel"]) {
      const F = load(id);
      const base = R.remixGlyphs(F, { edits: [] }, { only: new Set([F.font.charToGlyph("H").index]) })[0].adv;
      for (const [label, p] of K.CHIPS) {
        const recipe = K.read(p).recipe, bytes = R.build(F, recipe, { format: "otf", family: "Remix " + label });
        const file = path.join(OUT, `${id}-chip-${label.toLowerCase()}.otf`); fs.writeFileSync(file, bytes); written.push([file, id]);
        const h = R.remixGlyphs(F, recipe, { only: new Set([F.font.charToGlyph("H").index]) })[0];
        assert.ok(h.adv > base * 0.6 && h.adv < base * 1.8, `${id} ${label}: H advance ${h.adv} vs ${base}`);
      }
    }
  });

  await t("AI recipes: request uses a forced tool, answers are checked and clamped", () => {
    const AI = require("../src/font/ai.js");
    const body = AI.request("rounder and heavier", { family: "Lora", style: "Regular", upm: 1000, xh: 500, cap: 700 }, 4);
    assert.strictEqual(body.tool_choice.name, "set_recipes"); assert.ok(/Return 4 recipes/.test(body.messages[0].content));
    const res = { content: [{ type: "tool_use", name: "set_recipes", input: { recipes: [{ title: "Soft heavy", edits: [{ op: "weight", amount: 400 }, { op: "round", radius: 50 }, { op: "melt" }] }, { title: "Empty", edits: [] }] } }] };
    const list = AI.parse(res);
    assert.strictEqual(list.length, 1); assert.strictEqual(list[0].recipe.edits[0].amount, 100); assert.strictEqual(list[0].recipe.edits.length, 2);
    assert.throws(() => AI.parse({ content: [{ type: "text", text: "hi" }] }));
  });

  await t("new family name and OFL licence text are written into the name table", () => {
    const F = load("lora"), bytes = R.build(F, { edits: [{ op: "weight", amount: 30 }] }, { format: "otf", family: "Lora Magic" });
    const n = S.readName(S.read(bytes).tables.name);
    assert.strictEqual(n[1], "Lora Magic"); assert.strictEqual(n[6], "LoraMagic-Regular");
    assert.ok(/Open Font License/.test(n[13])); assert.ok(/Font Remix/.test(n[0]));
  });

  await t("fontTools opens every export, draws every glyph, glyph count and cmap match", () => {
    const py = ["python3", "python"].find((p) => { try { cp.execFileSync(p, ["-c", "import fontTools"], { stdio: "ignore" }); return true; } catch (e) { return false; } });
    if (!py) { console.log("     (skipped: Python fontTools not installed; pip install fonttools)"); return; }
    const list = path.join(os.tmpdir(), "font-remix-check.json");
    fs.writeFileSync(list, JSON.stringify(written.map(([f, id]) => [f, path.join(FONTS, id + ".ttf")])));
    const out = cp.execFileSync(py, [path.join(__dirname, "font-check.py"), list], { encoding: "utf8" });
    assert.ok(/^checked \d+ bad 0/m.test(out), out);
  });

  console.log(failed ? failed + " failed" : "all font tests passed");
  process.exit(failed ? 1 : 0);
})();
