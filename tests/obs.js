"use strict";
// Lab Console for OBS: build up to date, shader uniforms match the dock, looks in range, websocket auth
const assert = require("assert"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
module.exports = async function (t) {
  const P = require("../obs/src/params.js"), B = require("../tools/build-obs.js");
  await t("OBS: committed dock + shaders match obs/src (node tools/build-obs.js)", () => {
    const files = B.build();
    for (const [f, s] of Object.entries(files)) assert.strictEqual(fs.readFileSync(f, "utf8"), s, path.relative(ROOT, f) + " is stale");
  });
  await t("OBS: every dock control is a shader uniform, no GLSL keyword names", () => {
    const bad = /^(lines|smooth|sample|filter|input|output|active|common|partition|noise|image|loops|mix|step)$/;
    for (const tool of Object.keys(P.TOOLS)) {
      const sh = B.shaderText(tool);
      for (const p of P.TOOLS[tool].params) {
        assert.ok(new RegExp("uniform (float|int|float4) " + p.key + "<").test(sh), tool + "." + p.key + " missing in shader");
        assert.ok(new RegExp("\\b" + p.key + "\\b").test(sh.split("float4 mainImage")[1] + sh.split("float4 mainImage")[0].replace(/uniform[\s\S]*?;/g, "")), tool + "." + p.key + " never used");
        assert.ok(!bad.test(p.key), p.key);
      }
      assert.ok(/float4 mainImage\(VertData v_in\) : TARGET/.test(sh));
    }
  });
  await t("OBS: looks come from the Photoshop presets and stay inside each control's range", () => {
    const L = P.buildLooks(ROOT);
    assert.strictEqual(L.scanline.length, 8); assert.strictEqual(L.halo.length, 13);
    assert.strictEqual(L.dithers.length, 43); assert.strictEqual(L.ascii.length, 11); assert.strictEqual(L.chroma.length, 11); assert.strictEqual(L.depth.length, 22); assert.strictEqual(L.decompressor.length, 12);
    for (const tool of Object.keys(L)) for (const look of L[tool]) for (const p of P.TOOLS[tool].params) {
      const v = look.v[p.key];
      if (p.type === "float") assert.ok(v >= p.min && v <= p.max, tool + " " + look.name + " " + p.key + "=" + v);
      else if (p.type === "int") assert.ok(p.options.some(([o]) => o === v), look.name + " " + p.key);
      else assert.ok(/^#[0-9A-F]{6}$/i.test(v));
    }
  });
  await t("OBS 1.1: seven tools in Lab order (ASCII Lab its own filter); shaders are Mac-safe (no GEN leftovers, array initialisers, #define)", () => {
    assert.deepStrictEqual(Object.keys(P.TOOLS), ["dithers", "chroma", "depth", "halo", "decompressor", "scanline", "ascii"]);
    for (const tool of Object.keys(P.TOOLS)) {
      const sh = B.shaderText(tool);
      assert.ok(!/@GEN:/.test(sh), tool + " GEN marker left");
      assert.ok(!/\]\s*=\s*\{/.test(sh), tool + " array initialiser");
      assert.ok(!/^\s*#define/m.test(sh), tool + " #define");
    }
    const W = require("../obs/src/tools-wave2.js");
    const st = W.fitStops([{ p: 0, c: "#000000" }, { p: 100, c: "#FFFFFF" }], 4);
    assert.strictEqual(st.length, 4); assert.strictEqual(st[0][0], 0); assert.strictEqual(st[3][0], 100);
    for (let i = 1; i < st.length; i++) assert.ok(st[i][0] >= st[i - 1][0]);
  });
  await t("OBS: SHA-256 and obs-websocket v5 auth string", () => {
    const W = require("../obs/src/obsws.js"), crypto = require("crypto");
    for (const s of ["", "abc", "x".repeat(200)]) assert.strictEqual(Buffer.from(W.sha256(W.utf8(s))).toString("hex"), crypto.createHash("sha256").update(s).digest("hex"));
    const sha = (s) => crypto.createHash("sha256").update(s).digest("base64");
    assert.strictEqual(W.authString("pw", "salt1", "chal2"), sha(sha("pwsalt1") + "chal2"));
  });
};
