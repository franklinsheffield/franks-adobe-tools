import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkRig, buildRig, guessRole, folds, slug, cleanName } from "../src/puppetfile.js";
import { listPuppets, savePuppet, packPuppet, unpackPuppet, folderOf, ORDER, SOFT, READY } from "../src/puppets.js";
import { startServer, readCommand } from "../src/server.js";
import { warp, grid } from "../src/warp.js";
import { Animator, alphaOf } from "../src/animator.js";
import { NEUTRAL } from "../src/face/mapping.mjs";

const REST = { ...NEUTRAL, lean: 0, breath: 0 }, rigOf = (id) => JSON.parse(readFileSync(path.join(READY, id, "puppet.json"))), copy = (o) => JSON.parse(JSON.stringify(o));
const settle = (rig, p, o) => { const a = new Animator(rig); a.nextBlink = 99; let F; for (let i = 0; i < 90; i++) F = a.step(1 / 60, { ...NEUTRAL, ...p }, o); return F; };
const png = (w = 4, h = 4) => { const b = Buffer.alloc(60); Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const tmp = () => mkdtempSync(path.join(tmpdir(), "puppets-"));

const marks = { headX: 200, headY: 97, headW: 153, headH: 192, eyeLX: 168, eyeLY: 93, eyeRX: 232, eyeRY: 93, eyeW: 42, eyeH: 30, mouthX: 200, mouthY: 156, mouthW: 51 };
const L = (id, role, box, more = {}) => ({ id, file: id + ".png", role, box, ...more });
const girl = () => buildRig({ name: "Girl", marks, layers: [
  L("hair-back", "head-back", [115, 10, 170, 200]), L("body", "body", [80, 180, 240, 220]), L("head", "head", [124, 1, 153, 192]),
  L("white-l", "white", [147, 78, 42, 30], { eye: 0 }), L("white-r", "white", [211, 78, 42, 30], { eye: 1 }), L("iris-l", "iris", [158, 84, 20, 20], { eye: 0 }), L("iris-r", "iris", [222, 84, 20, 20], { eye: 1 }),
  L("line", "closed", [174, 150, 52, 12]), L("mouth", "open", [174, 150, 52, 32]), L("fringe", "loose", [120, 0, 160, 70]), L("scrap", "skip", [0, 0, 400, 400]),
] });

test("every ready-made puppet is whole, stands still when you do, and never tears", async () => {
  assert.deepEqual(readdirSync(READY).sort(), [...ORDER].sort());
  for (const id of ORDER.filter((x) => !SOFT.includes(x))) {
    const rig = rigOf(id); assert.doesNotThrow(() => checkRig(rig), id); assert.ok(existsSync(path.join(READY, id, "thumb.png")), id + " thumb");
    for (const l of rig.layers) { assert.ok(existsSync(path.join(READY, id, l.file)), `${id} ${l.file}`); const g = grid(l.box, 40); for (let i = 0; i < g.pts.length; i += 2) { const q = warp(rig, l, REST, g.pts[i], g.pts[i + 1]); assert.ok(Math.hypot(q[0] - g.pts[i], q[1] - g.pts[i + 1]) < 2e-3, `${id} ${l.id}`); } }
    assert.equal(folds(rig), 0, id + " tears");
  }
});

test("every ready-made puppet opens its mouth, and shows it shut when quiet", () => {
  for (const id of ORDER.filter((x) => !SOFT.includes(x))) {
    const rig = rigOf(id), at = (part, F) => Math.max(0, ...rig.layers.filter((l) => l.moves?.part === part).map((l) => alphaOf(l, F))), shut = settle(rig, {}), open = settle(rig, { jaw: 0.9 });
    assert.ok(at("mouth", open) > 0.9, id + " open"); assert.ok(at("mouth", shut) < 0.05, id + " shut"); assert.ok(open.mouth.open > 0.6, id);
  }
});

test("layer names from real drawings get the right job", () => {
  const want = { "Eye White L": "white", "eye_white": "white", Iris: "iris", "pupil right": "iris", Eyes: "eye", "eyes closed": "shut", "Blink": "shut", "Mouth closed": "closed", "mouth-line": "closed", "Mouth open": "open", teeth: "open", "Left Eyebrow": "brow", nose: "nose", "Back hair": "head-back", "hair_back": "head-back", Fringe: "loose", "Ear L": "loose", Body: "body", head: "head", "Face": "head", Background: "skip", "witch hat": "head-front", "hat.png": "head-front", tail: "back", desk: "front", "Layer 12": null };
  for (const [name, role] of Object.entries(want)) assert.equal(guessRole(name), role, name);
  assert.equal(guessRole("Layer 3", ["Mouth", "Face"]), "open"); assert.equal(guessRole("Shading", ["Body"]), "body");
});

test("a stack of named layers becomes a puppet that blinks, looks, talks and turns", () => {
  const rig = girl(), by = (id) => rig.layers.find((l) => l.id === id);
  assert.ok(!by("scrap")); assert.equal(by("iris-r").clip, "white-r"); assert.equal(by("fringe").spring, "swing-0"); assert.equal(folds(rig), 0); assert.ok(rig.limits.yaw > 15, "turns " + rig.limits.yaw);
  const open = settle(rig, { jaw: 0.9 }), shut = settle(rig, {}); assert.ok(alphaOf(by("mouth"), open) > 0.9 && alphaOf(by("mouth"), shut) < 0.05 && alphaOf(by("line"), open) < 0.05);
  const p = { ...REST, yaw: 20 }; assert.ok(Math.abs(warp(rig, by("line"), p, 200, 156)[0] - 200) > 3); assert.ok(Math.abs(warp(rig, by("body"), { ...REST, yaw: 20 }, 200, 400)[0] - 200) < 0.01, "the floor stays");
});

test("odd shapes turn less instead of tearing", () => {
  for (const m of [{ headW: 60, headH: 300 }, { headW: 380, headH: 90 }, { headY: 20, headH: 40, headW: 40, eyeW: 4, eyeH: 4, mouthW: 4 }]) { const rig = buildRig({ name: "Odd", marks: { ...marks, ...m }, layers: [L("all", "whole", [0, 0, 400, 400])] }); assert.equal(folds(rig), 0, JSON.stringify(m)); }
});

test("a damaged or hostile puppet file is refused with a plain sentence", () => {
  const bad = [(r) => { r.format = "x"; }, (r) => { r.layers[0].file = "../../secret.png"; }, (r) => { r.layers[0].id = "__proto__"; }, (r) => { r.layers[1].id = r.layers[0].id; }, (r) => { r.layers[0].box = [0, 0, 1e9, 5]; }, (r) => { r.layers[0].box[2] = "7"; }, (r) => { r.layers[3].clip = "nobody"; }, (r) => { r.layers[0].spring = "nobody"; }, (r) => { r.layers[3].moves.part = "run"; }, (r) => { r.eyes = []; }, (r) => { r.layers = Array(500).fill(r.layers[0]); }, (r) => { r.limits.yaw = 900; }, (r) => { delete r.head; }, (r) => { r.cell = 0; }, (r) => { r.marks.headX = null; }, (r) => { r.layers[0].cell = 3; r.layers[0].box = [0, 0, 4000, 4000]; }];
  for (const [i, spoil] of bad.entries()) { const r = copy(girl()); spoil(r); assert.throws(() => checkRig(r), /can't be used: .+\.$/, "case " + i); }
  for (const r of [null, 5, [], "x"]) assert.throws(() => checkRig(r)); assert.ok(!("junk" in checkRig({ ...copy(girl()), junk: 1 }))); assert.equal(cleanName("<b>Hi\u0000</b>"), "bHi/b"); assert.equal(slug("  Élan & Co! "), "elan-co");
});

test("your own puppets are saved, listed, replaced and shared, and stay in their folder", async () => {
  const own = tmp(), other = tmp(), rig = girl(), files = Object.fromEntries([...rig.layers.map((l) => l.file), "thumb.png"].map((n) => [n, png()]));
  try {
    const id = await savePuppet(own, { rig, files }); assert.equal(id, "my-girl"); assert.equal(await savePuppet(own, { rig, files }), "my-girl-2");
    const first = (await listPuppets(own)).find((p) => p.id === id); assert.ok(first.own && first.name === "Girl"); await new Promise((r) => setTimeout(r, 5));
    assert.equal(await savePuppet(own, { id, rig: { ...rig, name: "Ann" }, files }), id); const list = await listPuppets(own); assert.deepEqual(list.map((p) => p.id), [...ORDER, "my-girl", "my-girl-2"]); assert.ok(list.find((p) => p.id === id).rev > first.rev); assert.deepEqual(readdirSync(own).sort(), ["my-girl", "my-girl-2"]);
    const shared = unpackPuppet(await packPuppet(own, id)); assert.equal(await savePuppet(other, shared), "my-ann"); assert.deepEqual(readdirSync(path.join(other, "my-ann")).sort(), readdirSync(path.join(own, id)).sort());
    for (const text of ["", "[]", '{"format":"puppet-lab/1"}', '{"format":"puppet-file/1"}']) assert.throws(() => unpackPuppet(text), /not a Puppet Lab puppet file/);
    await assert.rejects(savePuppet(own, { id: "oracle", rig, files }), /can't be changed/); await assert.rejects(savePuppet(own, { id: "my-../x", rig, files })); await assert.rejects(savePuppet(own, { rig, files: {} }), /missing/); await assert.rejects(savePuppet(own, { rig, files: { ...files, [rig.layers[0].file]: Buffer.from("not a picture") } }), /missing/); await assert.rejects(savePuppet(own, { rig, files: { ...files, [rig.layers[0].file]: png(50000, 9) } }), /too large/);
    mkdirSync(path.join(own, "my-broken")); writeFileSync(path.join(own, "my-broken", "puppet.json"), "{"); assert.ok(!(await listPuppets(own)).some((p) => p.id === "my-broken")); // a damaged one never stops the app
    for (const x of ["my-..", "../etc", "my-a/b", "", null, "A"]) assert.equal(folderOf(own, x), null, String(x));
  } finally { rmSync(own, { recursive: true }); rmSync(other, { recursive: true }); }
});

test("the output server shows ready-made and own puppets, and nothing else from those folders", async () => {
  const own = tmp(), rig = girl(), files = Object.fromEntries(rig.layers.map((l) => [l.file, png()])); await savePuppet(own, { rig, files }); writeFileSync(path.join(own, "my-girl", "notes.txt"), "private"); writeFileSync(path.join(own, "secret.png"), png());
  const s = await startServer({ port: 0, own }), code = async (p) => (await fetch(`http://127.0.0.1:${s.port}${p}`)).status;
  try {
    for (const ok of ["/puppets/oracle/puppet.json", "/puppets/neon/thumb.png", "/puppets/my-girl/puppet.json", "/puppets/my-girl/head.png"]) assert.equal(await code(ok), 200, ok);
    for (const no of ["/puppets/my-girl/notes.txt", "/puppets/secret.png", "/puppets/my-girl/..%2fsecret.png", "/puppets/..%2f..%2fpackage.json", "/puppets/my-none/puppet.json", "/puppets/my-girl/", "/puppets/"]) assert.notEqual(await code(no), 200, no);
  } finally { await s.close(); rmSync(own, { recursive: true }); }
  assert.deepEqual(readCommand('{"do":"puppet","value":"my-girl"}'), { do: "puppet", value: "my-girl" }); for (const v of ['"../x"', "null", "7", '"A b"']) assert.ok(!readCommand(`{"do":"puppet","value":${v}}`), v);
});
