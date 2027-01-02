"use strict";
// Mist, Spotlight, Keep Darks (Glow) and splatter, dots (Paint), Frank 2027-01-02
const assert = require("assert"), path = require("path"), P = path.join(__dirname, "../plugins");
module.exports = async function (t) {
  const G = require(P + "/mobglow/js/engine.js"), GS = require(P + "/mobglow/js/state.js"), A = require(P + "/mobglow/js/air.js");
  const B = require(P + "/paint-brew/js/engine.js"), BS = require(P + "/paint-brew/js/state.js"), D = require(P + "/paint-brew/js/dots.js");
  const w = 96, h = 64, flat = (v) => { const d = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; } return { w, h, c: 4, data: d }; };
  const glow = (src, p) => G.render(src, Object.assign(GS.merge(GS.DEFAULTS, p), { scale: 1, fullW: w, fullH: h }), {});
  const layer = (r, n) => r.layers.find((x) => x.name === n);

  await t("Glow: mist, spotlight and keep darks are off by default and add no layers", async () => {
    assert.ok(!A.wants(GS.DEFAULTS)); assert.strictEqual(GS.DEFAULTS.glow.darks, 0);
    const r = await glow(flat(90), {});
    assert.ok(!layer(r, "Mist") && !layer(r, "Spotlight shadow"));
  });
  await t("Glow: mist is thin up close and thick far away", async () => {
    const m = layer(await glow(flat(90), { mist: { on: true, amount: 80 } }), "Mist");
    const row = (y) => m.rgba[(y * w + 48) * 4 + 3];
    assert.ok(row(2) > 100, "far " + row(2)); assert.ok(row(h - 2) < 10, "near " + row(h - 2)); assert.ok(row(2) > row(30));
  });
  await t("Glow: mist says when it needs depth, and follows a ready depth field", async () => {
    const need = (p) => G.needsDepth(GS.merge(GS.DEFAULTS, p));
    assert.strictEqual(need({}), false); assert.strictEqual(need({ mist: { on: true } }), true); assert.strictEqual(need({ spot: { on: true } }), true);
    assert.strictEqual(need({ spot: { on: true, depth: 0 } }), false); assert.strictEqual(need({ mist: { on: true }, depth: { source: "brightness" } }), false);
    const src = Object.assign(flat(90), { depth: Float32Array.from({ length: w * h }, (_, i) => (i % w) / (w - 1)) });
    const m = layer(await glow(src, { mist: { on: true, amount: 80 } }), "Mist"), at = (x) => m.rgba[(32 * w + x) * 4 + 3];
    assert.ok(at(2) > 100 && at(w - 3) < 10, "left is far, right is near: " + at(2) + " " + at(w - 3));
  });
  await t("Glow: spotlight darkens the surroundings and leaves the pool lit", async () => {
    const src = flat(120), r = await glow(src, { spot: { on: true, beam: 0, cy: 60 } }), c = G.composite(r, { type: "white" }, src);
    const at = (x, y) => c[(y * w + x) * 3];
    assert.ok(at(48, 38) >= 118, "pool " + at(48, 38)); assert.ok(at(2, 60) < 60, "corner " + at(2, 60));
  });
  await t("Glow: spotlight follows the subject when there is one", () => {
    const s = new Float32Array(w * h); for (let y = 10; y < 40; y++) for (let x = 70; x < 90; x++) s[y * w + x] = 1;
    assert.ok(A.aim({ w, h, subject: s }, { follow: true, cx: 50, cy: 50 }).x > 0.75);
    assert.strictEqual(A.aim({ w, h, subject: s }, { follow: false, cx: 50, cy: 50 }).x, 0.5);
  });
  await t("Glow: keep darks holds light out of dark areas only", () => {
    const k = (v) => A.darksMask(new Float32Array(w * h).fill(v), w, h, 0.9, 1)[2000];
    assert.ok(k(0.02) < 0.05); assert.ok(k(0.7) > 0.95);
  });

  const paint = (src, p) => B.render(src, Object.assign(BS.merge(BS.DEFAULTS, p), { scale: 0.12, fullW: w / 0.12, fullH: h / 0.12 }), {});
  await t("Paint: splatter draws its own paint, repeats exactly, and is off by default", async () => {
    assert.strictEqual(BS.DEFAULTS.spray.splatter, 0);
    const src = B.demoImage(w, h), p = (n) => ({ style: "spray", spray: { splatter: n, drips: 70 } });
    const a = await paint(src, p(80)), b = await paint(src, p(80)), c = await paint(src, p(0));
    const px = (r) => Buffer.from(B.composite(r, { type: "white" }, src));
    assert.ok(px(a).equals(px(b))); assert.ok(!px(a).equals(px(c)));
  });
  await t("Paint: dots keep dark colours off black and stay near the brightness of the photo", () => {
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const mean = (r, g, b) => { const m = [0, 0, 0]; for (let i = 0; i < 600; i++) D.divide(r, g, b, 1, rnd).forEach((v, c) => { assert.ok(v >= 0 && v <= 255); m[c] += v / 600; }); return m; };
    const dark = mean(10, 10, 10), red = mean(190, 40, 30);
    assert.ok(dark[2] > dark[0] && dark[2] > 45, "shadows lean blue: " + dark); assert.ok(red[0] > red[1] + 40 && red[0] > red[2] + 40, "red still reads red: " + red);
  });
  await t("Paint: dots leave the ground showing, and 0 uses the normal strokes", async () => {
    const src = B.demoImage(w, h), r = await paint(src, BS.PRESETS.find((x) => x.name === "Dot Painting").p);
    assert.deepStrictEqual(r.layers.map((l) => l.name), ["Ground", "Large dabs", "Medium dabs", "Fine detail", "Paint relief"]);
    const d = layer(r, "Large dabs").rgba; let open = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 40) open++;
    assert.ok(open > w * h * 0.01 && open < w * h * 0.5, "open " + open);
    assert.ok(!layer(await paint(src, { style: "impressionism" }), "Paint relief"));
  });
};
