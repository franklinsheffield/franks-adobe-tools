"use strict";
// Asset recipes (tools/assets): every prop is made of closed solids, fits its limits, wears every look, and exports a sound .glb.
const assert = require("assert"), path = require("path"), D = path.join(__dirname, "../tools/assets");

module.exports = async function (t) {
  const { P, Kit, SLOTS, loadWasm, rbox, lathe, sweep, plate, rect } = require(D + "/kit.js"), { make, finishes, SETS } = require(D + "/build.js"), { LOOKS, THIN } = require(D + "/looks.js"), { writeGLB } = require(D + "/glb.js"), shots = require(D + "/shots.js");
  const wasm = await loadWasm(), assets = {};
  // built when first needed: with TEST_PART or TEST_ONLY any one of these tests may run without the others
  const all = () => { if (!Object.keys(assets).length) for (const set of SETS) for (const id in set.assets) assets[id] = make(set, id, wasm); return assets; };

  await t("Assets: the building blocks are closed, have the size asked for, and face outwards", () => {
    const b = P.bounds(rbox(0.2, 0.1, 0.3, 0.02)); assert.ok([0.2, 0.1, 0.3].every((x, k) => Math.abs(b.mx[k] - b.mn[k] - x) < 1e-9)); assert.strictEqual(b.mn[1], 0, "stands on the floor");
    for (const m of [rbox(1, 1, 1, 0.1), lathe([[0, 0], [1, 0], [1, 1], [0, 1]]), sweep([[0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.1), plate(rect(1, 2, 0.1), 0.2)]) { const c = P.check(m); assert.ok(c.closed && c.volume > 0, JSON.stringify(c)); }
    assert.throws(() => new Kit(wasm).add("wood", rbox(1, 1, 1, 0.1)), /no material slot/);
  });
  await t("Assets: all props build from closed solids, stand on the floor, are centred and stay under the triangle limit", () => {
    all(); for (const id in assets) { const a = assets[id]; assert.deepStrictEqual(a.problems, [], id); assert.ok(a.size.every((x) => x > 0.005 && x < 3), id + " has a real-life size: " + a.size); assert.ok(a.name && a.vibes.length && a.tags.length >= 3, id); }
    assert.strictEqual(Object.keys(assets).length, 24); assert.strictEqual(SETS.length, 6);
  });
  await t("Assets: every look dresses every slot, and the pictures only use assets and looks that exist", () => {
    all(); for (const k in LOOKS) for (const s of SLOTS) assert.ok(/^#[0-9A-F]{6}$/i.test(LOOKS[k][s].col), k + " " + s);
    assert.ok(THIN.every((k) => LOOKS[k])); for (const s of [...shots.heroes(), ...shots.all()]) for (const i of s.items) assert.ok(assets[i.id] && LOOKS[s.look], s.file);
  });
  await t("Assets: a recipe can keep a part's colour in one vibe, so a tooth is never dark", () => {
    all(); for (const k in LOOKS) { const [r, g, b] = finishes(assets.tooth, k).body.col.match(/\w\w/g).map((h) => parseInt(h, 16)); assert.ok(r * 0.3 + g * 0.6 + b * 0.1 > 140, k); }
    assert.strictEqual(finishes(assets["dental-chair"], "art-deco").body, LOOKS["art-deco"].body);
  });
  await t("Assets: the .glb files have the right header, lengths, materials and bounds", () => {
    all(); for (const id in assets) { const a = assets[id], g = writeGLB(a.parts, finishes(a, "y2k"), { id, name: a.name }); assert.strictEqual(g.toString("latin1", 0, 4), "glTF"); assert.strictEqual(g.readUInt32LE(8), g.length);
      const n = g.readUInt32LE(12), doc = JSON.parse(g.toString("utf8", 20, 20 + n)); assert.strictEqual(doc.buffers[0].byteLength, g.length - 28 - n); assert.strictEqual(doc.meshes[0].primitives.length, new Set(a.parts.map((p) => p.slot)).size);
      const pos = doc.meshes[0].primitives.map((p) => doc.accessors[p.attributes.POSITION]), top = Math.max(...pos.map((p) => p.max[1])), low = Math.min(...pos.map((p) => p.min[1])); assert.ok(Math.abs(low) < 1e-6 && Math.abs(top - a.size[1]) < 1e-3, id + " " + low + " " + top);
      assert.strictEqual(doc.meshes[0].primitives.reduce((s, p) => s + doc.accessors[p.indices].count / 3, 0), a.tris, id + " triangles"); }
  });
};
