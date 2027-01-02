"use strict";
// CRT Phaser 1.1: Phase FX engine + editable stack + Re-edit
const assert = require("assert");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");

module.exports = async function (t) {
  const E = require("../plugins/crt-phaser/js/engine.js"), S = require("../plugins/crt-phaser/js/state.js");

  await t("crt-phaser 3.0: 20 Phase looks, 5 per mode (Lidar replaced Flux Dots), all different", async () => {
    const ph = S.PRESETS.filter((p) => p.p.phase && p.p.phase.mode);
    assert.strictEqual(ph.length, 20);
    for (const m of ["waveform", "linear", "flux", "lidar"]) assert.strictEqual(ph.filter((p) => p.p.phase.mode === m).length, 5, m);
    assert.strictEqual(S.DEFAULTS.phase.mode, "off", "Phase off by default keeps 1.0 looks");
    const src = E.demoImage(80, 60), seen = new Set();
    for (const pr of ph) {
      const P = S.merge(S.DEFAULTS, pr.p); P.scale = 0.5; P.fullH = 120;
      const r = await E.render(src, P);
      seen.add(Buffer.from(r.layers[0].rgba).toString("base64"));
    }
    assert.strictEqual(seen.size, 20);
  });

  await t("crt-phaser 1.1: Angle turns Waveform and Flux lines; 0 deg matches the default", async () => {
    const src = E.demoImage(80, 60);
    const run = async (name, angle) => {
      const pr = S.PRESETS.find((p) => p.name === name);
      const P = S.merge(S.DEFAULTS, pr.p); P.scale = 0.5; P.fullH = 120;
      if (angle != null) P.phase.angle = angle;
      return Buffer.from((await E.render(src, P)).layers[0].rgba).toString("base64");
    };
    for (const name of ["Ember Trace", "Thermal Flux"]) {
      const base = await run(name, null);
      assert.strictEqual(await run(name, 0), base, name + " at 0 deg is unchanged");
      const seen = new Set([base]);
      for (const a of [45, 90, 135]) seen.add(await run(name, a));
      assert.strictEqual(seen.size, 4, name + ": each angle gives a different render");
    }
  });

  await t("crt-phaser 1.1: editable stack has Base, Lines, Glow, Dot Grid, Flare with the right blends", async () => {
    const pr = S.PRESETS.find((p) => p.name === "Cyan Flux");
    const P = S.merge(S.DEFAULTS, pr.p); P.scale = 1; P.out.layers = "split";
    const r = await E.render(E.demoImage(64, 48), P);
    assert.deepStrictEqual(r.layers.map((L) => L.name + ":" + L.blend), ["Base:NORMAL", "Phase Lines:NORMAL", "Glow:SCREEN", "Dot Grid:MULTIPLY", "Prism Flare:SCREEN"]);
    r.layers.forEach((L) => assert.strictEqual(L.rgba.length, 64 * 48 * 4));
    const lines = r.layers[1].rgba; let clear = 0, lit = 0;
    for (let i = 3; i < lines.length; i += 4) { if (lines[i] === 0) clear++; else lit++; }
    assert.ok(clear > 0 && lit > 0, "lines layer is transparent between the beams");
  });

  await t("crt-phaser 1.1: Re-edit loads a group's saved settings, hides the old group and shows the original again", async () => {
    const { loadPanel } = require("./harness.js");
    const P = await loadPanel(path.join(ROOT, "plugins", "crt-phaser"), { withDoc: true });
    const T = P.mod._test, d = P.document;
    const pick = d.querySelector("select[data-key=\"lib.builtin\"]"), idx = [...pick.options].findIndex((o) => /Thermal Flux/.test(o.text));
    pick.selectedIndex = idx; pick.value = pick.options[idx].value; pick.dispatchEvent(new P.window.Event("change"));
    await P.settle(300);
    const bg = { id: 1, name: "Background", visible: true, kind: "pixel" };
    P.host.doc.layers.unshift(bg);
    P.host.calls.length = 0;
    await T.applyNow();
    assert.strictEqual(bg.visible, false, "source hidden after apply");
    const g = P.host.calls.find((c) => c[0] === "createLayerGroup");
    assert.ok(/Thermal Flux #[A-Z0-9]{4}$/.test(g[1]), g[1]);
    // change the look, then select the group and re-edit
    T.state = S.merge(S.DEFAULTS, {}); T.touch();
    const group = { name: g[1], visible: true };
    P.host.doc.activeLayers = [group];
    await T.reEditNow();
    assert.strictEqual(T.state.phase.mode, "flux");
    assert.strictEqual(T.state.phase.ramp.length, 7, "heat ramp restored");
    assert.ok(/Loaded #/.test(d.querySelector(".status").textContent));
    assert.strictEqual(group.visible, false, "old group hidden, not deleted");
    assert.strictEqual(bg.visible, true, "original artwork shown again so preview and Apply read it");
    P.host.doc.activeLayers = [];
    await T.applyNow();
    assert.strictEqual(bg.visible, false, "next Apply hides the source again");
  });

  await t("crt-phaser 1.1: Re-edit on a layer without a tag explains what to select", async () => {
    const { loadPanel } = require("./harness.js");
    const P = await loadPanel(path.join(ROOT, "plugins", "crt-phaser"), { withDoc: true });
    P.host.doc.activeLayers = [{ name: "Background" }];
    await P.mod._test.reEditNow();
    assert.ok(/Select a group made by/.test(P.document.querySelector(".status").textContent));
  });

  await t("crt-phaser 3.0: Unstable 0 changes nothing; Unstable wobbles the lines; Lidar renders dots and uses a depth map when given", async () => {
    const src = E.demoImage(120, 90);
    const run = async (patch) => { const P = S.merge(S.DEFAULTS, S.merge(S.PRESETS.find((p) => p.name === "Ember Trace").p, patch)); P.scale = 1; P.fullH = 90; const r = await E.render(src, P); return Buffer.from(r.layers[0].rgba).toString("base64"); };
    assert.strictEqual(await run({ phase: { unstable: 0, chaos: 90 } }), await run({}), "Unstable 0 = the 1.1 render");
    assert.notStrictEqual(await run({ phase: { unstable: 60 } }), await run({}), "Unstable 60 differs");
    const lid = S.PRESETS.find((p) => p.name === "Lidar Ice").p;
    const P = S.merge(S.DEFAULTS, lid); P.scale = 1; P.fullH = 90;
    const a = await E.render(src, P);
    const dep = new Float32Array(120 * 90).map((_, i) => (i % 120) / 120);
    const P2 = S.merge(S.DEFAULTS, lid); P2.scale = 1; P2.fullH = 90;
    const b = await E.render(Object.assign({ depth: dep }, src), P2);
    assert.notStrictEqual(Buffer.from(a.layers[0].rgba).toString("base64"), Buffer.from(b.layers[0].rgba).toString("base64"), "depth map changes the scan");
  });
  await t("crt-phaser 3.0: Photo mix, Background calm and Flare at Highlights change the render; 0 / Random keep it as before", async () => {
    const src = E.demoImage(160, 120);
    const run = async (patch) => { const P = S.merge(S.DEFAULTS, S.merge(S.PRESETS.find((p) => p.name === "Ember Trace").p, patch)); P.scale = 1; P.fullH = 120; const r = await E.render(src, P); return Buffer.from(r.layers[0].rgba); };
    const base = await run({});
    assert.ok(base.equals(await run({ phase: { photo: 0, calm: 0, flareAt: "random" } })), "defaults unchanged");
    const lum = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s += b[i] + b[i + 1] + b[i + 2]; return s; };
    assert.ok(lum(await run({ phase: { photo: 60 } })) > lum(base) * 1.05, "Photo mix brightens the dark areas");
    assert.ok(lum(await run({ phase: { calm: 100 } })) < lum(base), "Background calm thins lines");
    assert.ok(!(await run({ phase: { flare: 80, flareAt: "bright" } })).equals(await run({ phase: { flare: 80 } })), "flares move to the highlights");
  });
};
