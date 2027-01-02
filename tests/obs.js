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
  // ---- 1.3 Motion ----
  await t("OBS Motion: every shader has the Motion uniforms and wraps its body (motion.hlsl)", () => {
    const M = require("../obs/src/motion.js");
    assert.strictEqual(M.MOTION.length, 27);
    for (const tool of Object.keys(P.TOOLS)) {
      const sh = B.shaderText(tool);
      for (const p of M.MOTION) assert.ok(new RegExp("uniform (float|int) " + p.key + "<").test(sh), tool + "." + p.key);
      const body = sh.split("// ---- Lab Motion")[1];
      assert.ok(/float4 lab_effect\(VertData v_in\)/.test(body), tool + " lab_effect");
      assert.strictEqual((sh.match(/float4 mainImage\(/g) || []).length, 1, tool + " one mainImage");
      assert.ok(/float lab_hash\(float2 p\)\n\{\n    p \+= lab_seed_off\(\);/.test(sh), tool + " seeded hash");
      // in the effect body every picture read goes through lab_img and every clock read through lab_time
      const eff = body.split("//@ENTRY@")[0].split("float4 lab_img(float2 uv)")[1].replace(/^[\s\S]*?\n\}\n/, "");
      const effOnly = eff.split("// Jitter shakes the effect")[0];
      assert.ok(!/image\.Sample/.test(effOnly), tool + " raw image.Sample in body");
      assert.ok(!/elapsed_time/.test(effOnly), tool + " raw elapsed_time in body");
    }
  });
  await t("OBS Motion: controls match the After Effects Motion group (ranges, defaults, boil steps, reveal modes)", () => {
    const M = require("../obs/src/motion.js"), ae = fs.readFileSync(path.join(ROOT, "ae/core/brew_ae.h"), "utf8");
    const fs3 = (name) => { const m = ae.match(new RegExp('BREW_FS\\("' + name.replace(/[()%]/g, (c) => "\\" + c) + '", (-?[\\d.]+), (-?[\\d.]+), -?[\\d.]+, -?[\\d.]+, (-?[\\d.]+)')); assert.ok(m, name); return m.slice(1, 4).map(Number); };
    const by = (k) => M.MOTION.find((p) => p.key === k);
    const pairs = { mo_speed: "Speed (%)", mo_loop: "Loop (frames, 0 = endless)", mo_pulse: "Pulse (%)", mo_pulse_rate: "Pulse rate (Hz)", mo_flicker: "Flicker (%)", mo_flicker_rate: "Flicker rate (Hz)", mo_jitter: "Jitter (px)", mo_jitter_rate: "Jitter rate (Hz)", mo_reveal: "Reveal (%)" };
    for (const [k, n] of Object.entries(pairs)) { const [lo, hi, d] = fs3(n), p = by(k); assert.deepStrictEqual([p.min, p.max, p.def], [lo, hi, d], k); }
    assert.deepStrictEqual(by("mo_boil").options.map((o) => o[0]), [0, 1, 2, 3, 4, 6, 12]);
    assert.ok(/BOIL_N\[\] = \{ 0, 1, 2, 3, 4, 6, 12 \}/.test(ae));
    assert.deepStrictEqual(by("mo_reveal_mode").options.map((o) => o[1]), ["Fade", "Wipe", "Dissolve", "Scan", "Iris", "Brights", "Clouds", "Blocks"]);
  });
  await t("OBS Motion 1.4: new controls match ae/core/motion2_ae.h; every shown control and preset has help; tap tempo", () => {
    const M = require("../obs/src/motion.js"), ae = fs.readFileSync(path.join(ROOT, "ae/core/motion2_ae.h"), "utf8"), by = (k) => M.MOTION.find((p) => p.key === k);
    for (const [k, n] of Object.entries({ mo_tempo: "Tempo (BPM, 0 = Hz)", mo_smooth: "Shake smoothness (%)", mo_reveal_soft: "Reveal softness (%)", mo_sweep: "Sweep (%)", mo_sweep_speed: "Sweep speed (passes/s)", mo_sweep_width: "Sweep width (%)" })) {
      const i = ae.indexOf('M2_FS("' + n + '", '), v = ae.slice(i + n.length + 10).split(",").map(Number), p = by(k); assert.ok(i > 0, n); assert.deepStrictEqual([p.min, p.max, p.def], [v[0], v[1], v[4]], k);
    }
    assert.deepStrictEqual(by("mo_hold").options.map((o) => o[0]), [1, 2, 3, 4, 6, 12]); assert.strictEqual(by("mo_pulse_shape").options.length, 6);
    for (const p of M.MOTION) assert.ok(p.hidden || p.help, p.key + " help"); for (const p of M.MOTION_PRESETS) assert.ok(p.tip, p.name);
    assert.strictEqual(M.tapTempo([0]), 0); assert.strictEqual(M.tapTempo([0, 500, 1000, 1500]), 120); assert.strictEqual(M.tapTempo([0, 500, 9000, 9600, 10200]), 100);
    const c = M.clock(Object.assign(M.motionDefaults(), { motion_on: 1, mo_fps: 30, mo_hold: 3 }), 5 / 30); assert.ok(Math.abs(c.te - 0.1) < 1e-9, "held at frame 3");
  });
  await t("OBS Motion: clock = ae/core/motion.h (Speed, Loop wrap, whole cycles per loop, off = still)", () => {
    const M = require("../obs/src/motion.js"), m = Object.assign(M.motionDefaults(), { motion_on: 1, mo_fps: 30, mo_speed: 200, mo_loop: 60 });
    let c = M.clock(m, 2.5);                       // 2.5 s wraps to 0.5 s of a 2 s loop
    assert.ok(Math.abs(c.te - 1.0) < 1e-9 && c.loopSec === 4 && c.frame === 15);
    const a = M.cycles(M.clock(m, 0), 1.1), b = M.cycles(M.clock(m, 2 - 1e-9), 1.1);
    assert.ok(Math.abs(b - a - 4) < 1e-6, "loop end lands on a whole cycle: " + (b - a));   // 1.1 Hz x 4 s rounds to 4 cycles
    assert.strictEqual(M.cycles(M.clock(Object.assign({}, m, { motion_on: 0 }), 3), 2), 0);
    assert.strictEqual(M.cycles(M.clock(Object.assign({}, m, { mo_loop: 0 }), 3), 2), 12);
  });
  await t("OBS Motion: Look B morph blends numbers and colours, switches menus at 50%, leaves motion alone", () => {
    const M = require("../obs/src/motion.js");
    const ps = [{ key: "a", type: "float" }, { key: "c", type: "color" }, { key: "s", type: "int", widget: "select" }].concat(M.MOTION);
    const A = { a: 0, c: "#000000", s: 1, mo_pulse: 10 }, Bv = { a: 10, c: "#FF8000", s: 3, mo_pulse: 90 };
    assert.deepStrictEqual(M.morphValues(ps, A, Bv, 0.25), { a: 2.5, c: "#402000", s: 1 });
    assert.deepStrictEqual(M.morphValues(ps, A, Bv, 0.5), { a: 5, c: "#804000", s: 3 });
    assert.deepStrictEqual(M.morphValues(ps, A, Bv, 2), { a: 10, c: "#FF8000", s: 3 });
  });
  await t("OBS Motion: twelve presets, every value inside its control's range", () => {
    const M = require("../obs/src/motion.js");
    assert.deepStrictEqual(M.MOTION_PRESETS.map((p) => p.name), ["Still", "Gentle drift", "VHS shake", "Heartbeat", "Strobe", "Slow reveal", "Float", "Sweep", "Handheld", "On the beat", "Stop motion", "Clouds in"]);
    for (const pr of M.MOTION_PRESETS) {
      const v = M.presetValues(pr, 48);
      assert.strictEqual(v.mo_fps, 48);
      for (const k of Object.keys(pr.v)) assert.ok(M.MOTION_KEYS.includes(k), pr.name + " " + k);
      for (const p of M.MOTION) {
        if (p.type === "float") assert.ok(v[p.key] >= p.min && v[p.key] <= p.max, pr.name + " " + p.key);
        else assert.ok(p.options.some(([o]) => o === v[p.key]), pr.name + " " + p.key);
      }
    }
  });
};
