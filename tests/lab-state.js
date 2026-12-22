"use strict";
// Undo, My looks storage and copy freshness for the standalone Labs (shared/lab-state).
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function (t) {
  const { createHistory } = require("../shared/lab-state/history.js"), Looks = require("../shared/lab-state/looks.js");
  const rig = (state, o) => { const s = { v: state }; return { s, h: createHistory(Object.assign({ get: () => s.v, set: (v) => (s.v = v), wait: 15 }, o)) }; };

  await t("Lab state: every app's copy matches shared/lab-state", () => {
    assert.deepStrictEqual(require("../tools/sync-lab-state.js").sync(true), [], "run node tools/sync-lab-state.js");
  });
  await t("Lab undo: quick changes and one drag make one step; undo, redo and a new change after undo", async () => {
    let held = false; const { s, h } = rig({ a: 0 }, { held: () => held });
    for (const a of [1, 2, 3]) { s.v.a = a; h.touch(); }
    await wait(40); assert.strictEqual(h.steps, 2);
    held = true; s.v.a = 4; h.touch(); await wait(40); s.v.a = 5; h.touch(); await wait(40);
    assert.strictEqual(h.steps, 2, "no step while dragging");
    held = false; await wait(40); assert.strictEqual(h.steps, 3);
    assert.ok(h.undo()); assert.strictEqual(s.v.a, 3); assert.ok(h.undo()); assert.strictEqual(s.v.a, 0);
    assert.ok(!h.undo()); assert.ok(h.redo()); assert.strictEqual(s.v.a, 3);
    s.v.a = 9; h.commit(); assert.ok(!h.canRedo(), "a new change drops the redo steps"); h.undo(); assert.strictEqual(s.v.a, 3);
  });
  await t("Lab undo: undo straight after a change does not wait for the timer; no change is no step", () => {
    const { s, h } = rig({ a: 0 }, { wait: 5000 });
    s.v.a = 1; h.touch(); assert.ok(h.canUndo()); h.undo(); assert.strictEqual(s.v.a, 0); assert.ok(h.canRedo());
    assert.ok(!h.commit()); assert.ok(h.canRedo(), "an empty commit keeps redo");
  });
  await t("Lab undo: ignored keys, absorb, reset, the step limit and shared picture data", () => {
    const pic = new Float32Array(4), { s, h } = rig({ a: 0, tab: 1, pic }, { ignore: ["tab"], limit: 3 });
    s.v.tab = 2; assert.ok(!h.commit()); assert.ok(!h.canUndo());
    s.v.a = 1; h.commit(); h.undo(); assert.strictEqual(s.v.tab, 2); assert.strictEqual(s.v.pic, pic, "pictures are shared, not copied"); h.redo();
    s.v.pic = new Float32Array(4); assert.ok(h.commit(), "another picture is a change");
    s.v.a = 7; h.absorb(); assert.strictEqual(h.steps, 3); h.undo(); h.redo(); assert.strictEqual(s.v.a, 7);
    for (let i = 10; i < 20; i++) { s.v.a = i; h.commit(); } assert.strictEqual(h.steps, 4);
    h.reset(); assert.ok(!h.canUndo() && !h.canRedo()); assert.strictEqual(s.v.a, 19);
  });
  await t("Lab looks: saved to disk, replaced by name and tool, deleted, reloaded", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "looks-")), file = path.join(dir, "sub", "looks.json");
    const a = Looks.createStore(file); assert.strictEqual(a.load(), "");
    assert.strictEqual(a.put([{ name: "One", tool: "x", p: { v: 1 } }, { name: "One", tool: "y", p: { v: 2 } }]), 0);
    assert.strictEqual(a.put([{ name: "One", tool: "x", p: { v: 3 } }]), 1);
    const b = Looks.createStore(file); b.load(); assert.deepStrictEqual(b.list.map((e) => e.p.v), [3, 2]);
    b.remove(b.list[0]); const c = Looks.createStore(file); c.load(); assert.deepStrictEqual(c.list.map((e) => e.tool), ["y"]);
    fs.rmSync(dir, { recursive: true });
  });
  await t("Lab looks: a damaged file is kept aside, and a failed write leaves the list as it was", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "looks-")), file = path.join(dir, "looks.json");
    fs.writeFileSync(file, "{half"); const a = Looks.createStore(file); assert.ok(/damaged/.test(a.load()));
    const kept = fs.readdirSync(dir).filter((f) => f.endsWith(".damaged")); assert.strictEqual(kept.length, 1); assert.strictEqual(fs.readFileSync(path.join(dir, kept[0]), "utf8"), "{half");
    const b = Looks.createStore(path.join(dir, kept[0], "looks.json"));   // its folder is a file, so it can't be written
    assert.throws(() => b.put([{ name: "n", p: {} }])); assert.strictEqual(b.list.length, 0);
    fs.rmSync(dir, { recursive: true });
  });
  await t("Lab looks: files are checked: names, shapes, wrong types and unsafe keys", () => {
    assert.throws(() => Looks.parse('{"a":1}')); assert.throws(() => Looks.parse("nope"));
    assert.deepStrictEqual(Looks.parse(JSON.stringify([null, 3, { name: "", p: {} }, { name: "no p" }, { name: " ok ", p: { a: 1 } }, { name: "stack", steps: [] }])).map((e) => e.name), ["ok", "stack"]);
    const D = { n: 1, s: "a", o: { x: 1 }, l: [1] };
    assert.deepStrictEqual(Looks.fit(D, { n: "2", s: "b", o: { x: 5, y: null }, l: { 0: 1 } }), { s: "b", o: { x: 5 } });
    const bad = Looks.fit(D, JSON.parse('{"__proto__":{"hit":1},"n":3}')); assert.deepStrictEqual(Object.keys(bad), ["n"]); assert.strictEqual({}.hit, undefined);
  });
};
