"use strict";
// Motion group (ae/core/motion.h) on real frames: loops without a seam, glides, holds, timed reveals, sweep.
// Usage: node ae/tests/motion.js   (needs g++ or clang++; builds tool_frames and crt_frames in a temp folder)
const fs = require("fs"), os = require("os"), path = require("path"), assert = require("assert"), { execFileSync, spawnSync } = require("child_process");
const root = path.join(__dirname, "..", ".."), toText = require("./params-text.js"), M = require(path.join(root, "shared/imgmath.js"));
const cxx = ["g++", "clang++"].find((c) => spawnSync(c, ["--version"]).status === 0);
const BASE = { mobglow: "ports/halo-3", depthtone: "plugins/depthtone/js", decompressor: "plugins/decompressor/js", "crt-phaser": "plugins/crt-phaser/js" };
const W = 120, H = 80;

function build(dir) {
  const E = (t, f) => path.join(root, "ae/effects", t, f);
  execFileSync(cxx, ["-std=c++17", "-O1", "-o", path.join(dir, "tool"), path.join(root, "ae/tests/tool_frames.cpp"), E("mobglow", "mob_engine.cpp"), E("depthtone", "dt_engine.cpp"), E("decompressor", "dc_engine.cpp")]);
  execFileSync(cxx, ["-std=c++17", "-O1", "-o", path.join(dir, "crt"), path.join(root, "ae/tests/crt_frames.cpp"), E("crt-phaser", "crt_engine.cpp")]);
  fs.writeFileSync(path.join(dir, "in.rgba"), Buffer.from(M.demoImage(W, H).data));
  let n = 0;
  return function frames(tool, motion, count, fps, look) {
    const S = require(path.join(root, BASE[tool], "state.js")), P = S.merge(S.DEFAULTS, S.PRESETS[look || 0].p), pre = path.join(dir, "f" + n++ + "-"), crt = tool === "crt-phaser";
    fs.writeFileSync(path.join(dir, "p.txt"), toText(P) + "\n" + Object.entries(Object.assign({ "mo.animate": 1 }, motion)).map(([k, v]) => k + " " + v).join("\n") + "\n");
    execFileSync(path.join(dir, crt ? "crt" : "tool"), (crt ? [] : [tool]).concat([path.join(dir, "in.rgba"), W, H, path.join(dir, "p.txt"), pre, count, fps].map(String)));
    return Array.from({ length: count }, (_, i) => fs.readFileSync(pre + (crt ? i : String(i).padStart(3, "0")) + ".rgba"));
  };
}
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const steps = (f) => f.slice(1).map((x, i) => diff(f[i], x));

async function run(t) {
  if (!cxx) { console.log("  (no C++ compiler: After Effects motion frames not checked)"); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "motion-"));
  try {
    const F = build(dir), src = fs.readFileSync(path.join(dir, "in.rgba"));
    await t("AE Motion: a slow drift or spin loops without a jump, and never runs backwards", () => {
      for (const [tool, mo, look] of [["depthtone", { "mo.spin": 20 }, 7], ["depthtone", { "mo.driftX": 20 }, 0], ["mobglow", { "mo.spin": 20, "mo.driftX": 30 }, 0], ["crt-phaser", { "mo.spin": 15, "cm.warpFlow": 20 }, 9]]) {
        const loop = F(tool, Object.assign({ "mo.loopFrames": 24 }, mo), 25, 12, look), hard = F(tool, Object.assign({ "mo.loopFrames": 24, "mo.loopBlend": 0 }, mo), 25, 12, look);
        assert.ok(loop[0].equals(loop[24]), tool + " frame 24 is frame 0");
        const s = steps(loop), body = Math.max(...s.slice(0, 16)), seam = s[23];
        assert.ok(body > 0, tool + " moves");
        assert.ok(seam <= body * 1.6 + 0.3, `${tool} ${JSON.stringify(mo)} seam ${seam.toFixed(2)} vs ${body.toFixed(2)}`);
        assert.ok(loop.slice(0, 18).every((f, i) => f.equals(hard[i]) || mo["mo.spin"] || mo["mo.driftX"]), tool);
      }
    });
    await t("AE Motion: what already closes by itself is not melted (same frames with Loop blend on and off)", () => {
      const mo = { "mo.loopFrames": 12, "mo.pulse": 60, "mo.flicker": 40, "mo.jitter": 4, "cm.rollSpeed": 8 }, a = F("crt-phaser", mo, 12, 12), b = F("crt-phaser", Object.assign({ "mo.loopBlend": 0 }, mo), 12, 12);
      a.forEach((f, i) => assert.ok(f.equals(b[i]), "frame " + i));
    });
    await t("AE Motion: Smoothness turns a stepping shake into a glide", () => {
      const mo = { "mo.jitter": 8, "mo.jitterRate": 3 }, hard = steps(F("mobglow", mo, 24, 24)), soft = steps(F("mobglow", Object.assign({ "mo.smooth": 100 }, mo), 24, 24));
      assert.ok(hard.filter((x) => x < 0.01).length > 15, "steps hold still between jumps");
      assert.ok(soft.every((x) => x > 0), "glide never stops"); assert.ok(Math.max(...soft) < Math.max(...hard) * 0.5, "no jump: " + Math.max(...soft) + " / " + Math.max(...hard));
    });
    await t("AE Motion: Frame hold steps the whole motion; Ease in starts from a standstill", () => {
      const held = F("depthtone", { "mo.driftX": 60, "mo.hold": 3 }, 9, 12); assert.ok(held[0].equals(held[2]) && held[3].equals(held[5]) && !held[2].equals(held[3]));
      const e = F("depthtone", { "mo.easeIn": 1, "mo.driftX": 60 }, 25, 12), f = F("depthtone", { "mo.driftX": 60 }, 25, 12);
      assert.ok(e[12].equals(f[6]) && e[24].equals(f[18]), "half a second behind once it is up to speed"); assert.ok(diff(e[0], e[1]) < diff(f[0], f[1]), "starts slower");
    });
    await t("AE Motion: every pulse shape changes the picture; Tempo counts in beats", () => {
      for (let k = 0; k < 6; k++) assert.ok(steps(F("mobglow", { "mo.pulse": 80, "mo.pulseShape": k, "mo.pulseRate": 1 }, 13, 12)).some((x) => x > 0.02), "shape " + k);
      const beat = F("mobglow", { "mo.pulse": 80, "mo.pulseShape": 3, "mo.tempo": 120 }, 7, 12), hz = F("mobglow", { "mo.pulse": 80, "mo.pulseShape": 3, "mo.pulseRate": 2 }, 7, 12); beat.forEach((x, i) => assert.ok(x.equals(hz[i])));
    });
    await t("AE Motion: each reveal goes from the plain picture to the full effect, alone over time and by hand", () => {
      const full = F("depthtone", {}, 1, 12)[0];
      for (let k = 0; k < 8; k++) {
        const f = F("depthtone", { "tm.over": 0, "mo.revealMode": k, "mo.revealTime": 1, "mo.revealSoft": 20 }, 13, 12), to = f.map((x) => diff(x, full));
        assert.ok(f[0].equals(src), "mode " + k + " starts plain"); assert.ok(f[12].equals(full), "mode " + k + " ends full");
        for (let i = 1; i < 13; i++) assert.ok(to[i] <= to[i - 1] + 1e-9, "mode " + k + " only builds up");
        assert.ok(to[6] > 0 && to[6] < to[0], "mode " + k + " is half way");
        assert.ok(F("depthtone", { "mo.revealMode": k, "mo.reveal": 0 }, 1, 12)[0].equals(src), "mode " + k + " at 0 %");
      }
    });
    await t("AE Motion: Sweep carries the effect across in one direction and loops", () => {
      const f = F("depthtone", { "mo.sweep": 100, "mo.sweepWidth": 30, "mo.sweepSpeed": 0.5, "mo.loopFrames": 24 }, 25, 12), full = F("depthtone", {}, 1, 12)[0];
      const centre = (x) => { let a = 0, b = 0; for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) { const i = (y * W + q) * 4, d = Math.abs(x[i] - src[i]) + Math.abs(x[i + 1] - src[i + 1]); const n = Math.abs(full[i] - src[i]) + Math.abs(full[i + 1] - src[i + 1]); if (n > 20) { const s = Math.min(1, d / n), an = q / W * 2 * Math.PI; a += s * Math.cos(an); b += s * Math.sin(an); } } return Math.atan2(b, a) / (2 * Math.PI); };
      assert.ok(f[0].equals(f[24])); let travel = 0;
      for (let i = 1; i <= 24; i++) { let d = centre(f[i]) - centre(f[i - 1]); d -= Math.round(d); assert.ok(d > -0.005, "frame " + i + " goes forward: " + d); travel += d; }
      assert.ok(Math.abs(travel - 1) < 0.01, "one pass per loop: " + travel);
    });
    if (process.platform === "linux") await t("AE Motion: all 7 effects add the same new controls after their 3.0 ids, and both consoles' maps match the real effects", () => {
      const AE = path.join(root, "ae"), sdk = path.join(AE, "sdk/win/AfterEffectsSDK/Examples"), load = (f, k) => { const s = { window: {} }; require("vm").runInNewContext(fs.readFileSync(path.join(AE, "..", f), "utf8"), s); return s.window[k]; };
      const tools = load("ae/console/js/brewmap.js", "BREW").tools, ppro = load("premiere/console/js/ppro-map.js", "LAB_PPRO");
      const last30 = { "crt-phaser": 97, mobglow: 45, depthtone: 69, decompressor: 54, chrometone: 149, "dithers-brew": 154, "paint-brew": 118 };   // last id of Lab 3.0: saved projects depend on it
      for (const tool of tools) {
        const S = path.join(AE, "effects", tool.id), bin = path.join(dir, "glue-" + tool.id);
        execFileSync(cxx, ["-std=c++17", "-O0", "-w", "-fpermissive", "-include", "CoreFoundation/CoreFoundation.h", "-D__MACH__", "-D__LP64__", `-DMAIN="${S}/ae/${tool.pre}_ae.cpp"`,
          ...[path.join(AE, "tests/glue"), sdk + "/Headers", sdk + "/Headers/SP", sdk + "/Util", sdk + "/Resources", path.join(AE, "core"), S, S + "/ae"].map((d) => "-I" + d), path.join(AE, "tests/glue/params.cpp"), `${S}/${tool.pre}_engine.cpp`, "-o", bin]);
        const rows = execFileSync(bin).toString().trimEnd().split("\n").map((l) => l.split("\t")), real = new Map(rows.map((r) => [Number(r[0]), { pos: Number(r[1]), name: r[2] }]));
        const first = Math.min(...[...real].filter(([, v]) => v.name === "Motion timing + sweep").map(([id]) => id));
        assert.strictEqual(first, last30[tool.id] + 1, tool.id + " ids moved");
        assert.strictEqual(real.size, first + 13, tool.id);
        for (const k of ["easein", "hold", "lblend", "tempo", "pshape", "smooth", "rtime", "rdelay", "rsoft", "sweep", "sweeps", "sweepw"]) assert.strictEqual(real.get(tool.motion[k]).name, tool.params[tool.motion[k]], tool.id + " " + k);
        for (const [id, p] of Object.entries(ppro[tool.id].pos)) { assert.strictEqual(real.get(Number(id)).pos, p, tool.id + " place of " + id); const n = ppro[tool.id].names[p]; if (n) assert.strictEqual(real.get(Number(id)).name, n.slice(0, 31), tool.id); }
      }
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
module.exports = run;
if (require.main === module) { let bad = 0; run(async (name, f) => { try { await f(); console.log("ok   " + name); } catch (e) { bad++; console.log("FAIL " + name + "\n     " + e.message); } }).then(() => process.exit(bad ? 1 : 0)); }
