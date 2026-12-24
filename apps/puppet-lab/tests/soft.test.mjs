import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SHAPES, COATS, HAIR, NOSES, EXTRAS, DIALS, COLOURS, READY, KINDS, STYLES, FIRST, checkDesign, plan, palette, wear, surprise, toHsl, toRgb } from "../src/soft/design.js";
import { head, body, arm, BONES } from "../src/soft/shape.js";
import { spread, ranks, lay, FORMS } from "../src/soft/plates.js";
import { carveHead, carveBody, teeth, tentacle, EYES } from "../src/soft/creature.js";
import { cover, isBackdrop } from "../src/soft/backdrop.js";
import { Acting } from "../src/soft/act.js";
import { phrases, direct, shot, captions } from "../src/soft/direct.js";
import { toPose, RIG } from "../src/soft/pose.js";
import { Animator } from "../src/animator.js";
import { NEUTRAL } from "../src/face/mapping.mjs";
import { listPuppets, savePuppet, packPuppet, unpackPuppet, SOFT, READY as SHELF } from "../src/puppets.js";

const PNG = (() => { const b = Buffer.alloc(60); Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b); b.writeUInt32BE(4, 16); b.writeUInt32BE(4, 20); return b; })(), tmp = () => mkdtempSync(path.join(tmpdir(), "soft-"));
/** Speech-like sound: bursts at 5 a second, talking from..to. */
const talk = (spans, seconds, rate = 16000) => Float32Array.from({ length: seconds * rate }, (_, i) => { const t = i / rate; return spans.some(([a, b]) => t >= a && t < b) ? 0.5 * Math.sin(2 * Math.PI * 400 * t) * Math.max(0, Math.sin(2 * Math.PI * 5 * t)) ** 0.5 : 0.0002 * Math.sin(i); });

test("the ready-made soft puppets on the shelf are exactly the designs in the code", () => {
  assert.deepEqual(SOFT, Object.keys(READY)); for (const id of SOFT) { assert.deepEqual(JSON.parse(readFileSync(path.join(SHELF, id, "puppet.json"))), checkDesign(READY[id]), id + ": run scripts/make-soft.mjs"); assert.ok(existsSync(path.join(SHELF, id, "thumb.png"))); }
});
test("a design from somebody else is cleaned", () => {
  assert.throws(() => checkDesign(null)); assert.throws(() => checkDesign({ format: "puppet-lab/1" }));
  const d = checkDesign({ format: "puppet-soft/1", name: "<b>Bob\u0000</b>", shape: "constructor", coat: 5, hair: "toString", size: 99, eye: "big", pupil: NaN, extras: ["horns", "bomb", "horns"], shirt: "yes", picture: "https://example.com/x.png", colours: { fur: "red; }", tip: "#ABCDEF" }, evil: 1 });
  assert.equal(d.name, "bBob/b"); assert.equal(d.shape, "round"); assert.equal(d.coat, "shaggy"); assert.equal(d.hair, "none"); assert.equal(d.size, DIALS.size[2]); assert.deepEqual(d.extras, ["horns"]); assert.equal(d.shirt, false); assert.equal(d.picture, ""); assert.equal(d.colours.tip, "#abcdef"); assert.match(d.colours.fur, /^#[0-9a-f]{6}$/); assert.equal(d.evil, undefined); assert.ok(Number.isFinite(d.eye) && Number.isFinite(d.pupil)); assert.deepEqual(checkDesign(d), d);
});
test("every choice makes a whole body: no holes in the numbers, every corner tied to its bones", () => {
  for (const shape of Object.keys(SHAPES)) for (const size of [DIALS.size[1], DIALS.size[2]]) for (const end of [1, 2]) {
    const d = checkDesign({ ...READY["soft-moxie"], shape, size, mouth: DIALS.mouth[end], smile: DIALS.smile[end], jaw: DIALS.jaw[end] }), h = plan(d).head, H = head(h), top = -h.h * 0.62, limbs = [-1, 1].map((s) => arm(s, { thick: 0.3, shoulder: [0.9, top - 1.05, 0.05], elbow: [1.8, top - 2.2, 0.35], hand: [1.3, top - 1.7, 1.35], palm: [-0.3, 0.2, 1], finger: 0.17 }));
    for (const [name, p] of Object.entries({ skin: H.skin, lining: H.lining, tongue: H.tongue, body: body({ w: 1.05, belly: 0.4, neck: 0.62, top }), sleeve: limbs[0].sleeve, hand: limbs[1].hand })) { const at = `${shape} ${size} ${end} ${name}`; assert.ok(p.v.every(Number.isFinite), at + " points"); assert.ok(p.n.every(Number.isFinite), at + " normals"); assert.ok(p.f.every((i) => i < p.v.length / 3), at + " faces"); for (let i = 0; i < p.w.length; i += 4) { assert.ok(Math.abs(p.w[i + 1] + p.w[i + 3] - 1) < 1e-4, at + " weights"); assert.ok(p.w[i] < BONES.length && p.w[i + 2] < BONES.length); } }
  }
  for (const coat of KINDS.puppet.coats) for (const hair of KINDS.puppet.hair) for (const noseKind of KINDS.puppet.noses) { const p = plan(checkDesign({ ...READY["soft-dot"], coat, hair, noseKind, extras: Object.keys(EXTRAS) })); assert.ok(Number.isFinite(p.fur.dials.furLen)); assert.equal(!!p.hair, hair !== "none"); }
});
test("Surprise me: the same number gives the same puppet, and 300 of them are all valid and varied", () => {
  assert.deepEqual(surprise(5), surprise(5)); const all = Array.from({ length: 300 }, (_, i) => surprise(i + 1)); for (const d of all) assert.deepEqual(checkDesign(d), d); for (const k of ["shape", "coat", "hair", "lids"]) assert.ok(new Set(all.map((d) => d[k])).size >= 4, k); assert.ok(new Set(all.map((d) => d.colours.fur)).size > 200);
});
test("three sections: each has its own coats and extras, Surprise me stays inside one, and older designs are puppets", () => {
  assert.deepEqual(Object.keys(KINDS), ["puppet", "creature", "cute"]); const { kind, ...old } = READY["soft-gus"]; assert.equal(kind, "puppet"); assert.equal(checkDesign(old).kind, "puppet");
  for (const [kind, K] of Object.entries(KINDS)) {
    for (const k of K.coats) assert.ok(COATS[k], k); for (const k of K.noses) assert.ok(NOSES[k], k); for (const k of K.hair) assert.ok(HAIR[k], k); for (const k of K.extras) assert.ok(EXTRAS[k], k); assert.equal(READY[FIRST[kind]].kind, kind);
    const all = Array.from({ length: 200 }, (_, i) => surprise(i + 1, kind)); for (const d of all) { assert.deepEqual(checkDesign(d), d); assert.equal(d.kind, kind); } assert.equal(new Set(all.map((d) => d.coat)).size, K.coats.length - (kind === "creature" ? 1 : 0), kind); assert.ok(new Set(all.map((d) => d.name)).size > 8, kind);
    for (const coat of K.coats) assert.equal(plan(checkDesign({ ...READY[FIRST[kind]], coat })).kind, kind); // crossing over never leaves something the section doesn't have
    const odd = checkDesign({ ...READY[FIRST[kind]], coat: "none", extras: Object.keys(EXTRAS), shirt: true }); assert.equal(odd.coat, K.coats[0]); assert.deepEqual(odd.extras, K.extras); assert.equal(odd.shirt, kind === "puppet");
  }
});
test("feathers and scales: spread evenly, never on top of each other, tied to the bones", () => {
  const H = head(plan(READY["soft-rex"]).head), at = spread(H.skin, (p) => (p[2] < 0 ? 0 : 0.12)); assert.ok(at.length > 200, String(at.length)); assert.ok(at.every((e) => e.p[2] > -0.2)); for (let i = 0; i < 80; i++) for (let j = i + 1; j < at.length; j++) assert.ok(Math.hypot(...at[i].p.map((v, k) => v - at[j].p[k])) > 0.119 || at[i].n.reduce((s, v, k) => s + v * at[j].n[k], 0) <= 0);
  for (const form of Object.keys(FORMS)) { const g = lay(H.skin, at, { form, flow: () => [0, -1, 0], colour: () => [1, 0, 0] }); assert.equal(g.count, at.length); assert.ok(g.pos.every(Number.isFinite) && g.nor.every(Number.isFinite), form); assert.ok(g.idx.every((i) => i < g.pos.length / 3)); for (let i = 0; i < g.sw.length; i += 4) assert.ok(Math.abs(g.sw[i] + g.sw[i + 1] - 1) < 1e-4); } assert.deepEqual(spread(H.skin, () => 0), []);
});
test("2D or 3D: any design takes either, older ones are 3D, and nothing else changes", () => {
  assert.deepEqual(Object.keys(STYLES), ["3d", "2d"]); const old = { ...READY["soft-moxie"] }; delete old.style; assert.equal(checkDesign(old).style, "3d"); assert.equal(checkDesign({ ...old, style: "constructor" }).style, "3d");
  for (const d of Object.values(READY)) { const a = checkDesign({ ...d, style: "3d" }), b = checkDesign({ ...d, style: "2d" }), [p, q] = [plan(a), plan(b)]; assert.equal(q.style, "2d"); assert.deepEqual({ ...p, style: 0 }, { ...q, style: 0 }); }
});
test("a hand has four fingers and a thumb", () => {
  for (const side of [-1, 1]) { const a = arm(side, { thick: 0.3, shoulder: [side, 0, 0], elbow: [side * 1.8, -1, 0.3], hand: [side * 1.3, -0.6, 1.3], palm: [-0.3 * side, 0.2, 1], finger: 0.175 }); assert.equal(a.tips.length, 5); for (const [i, t] of a.tips.entries()) for (const o of a.tips.slice(i + 1)) assert.ok(Math.hypot(...t.p.map((v, k) => v - o.p[k])) > 0.175, "fingertips stay apart"); }
});
test("scales in rows: every one sits on the skin, and every second row is shifted", () => {
  const T = body({ w: 1.05, belly: 0.4, neck: 0.62, top: -0.6 }, { cols: 64, rows: 60 }), R = ranks(T, 64, 60, 0.125, {}); assert.ok(R.length > 1000); const g = lay(T, R, { form: "snake", flow: () => [0, -1, 0], colour: () => [1, 1, 1] }); for (const v of [...g.pos, ...g.nor]) assert.ok(Number.isFinite(v)); assert.ok(R.every((e) => Math.abs(e.w[0] + e.w[1] + e.w[2] - 1) < 1e-6 && e.w.every((k) => k > -1e-6)));
});
test("your own background fills the frame whatever its shape", () => {
  for (const [w, h] of [[1920, 1080], [1080, 1920], [500, 500], [3000, 400]]) { const [x, y, W, H] = cover(w, h, 1080, 1920); assert.ok(x <= 1e-6 && y <= 1e-6 && x + W >= 1080 - 1e-6 && y + H >= 1920 - 1e-6); assert.ok(Math.abs(W / H - w / h) < 1e-9); } assert.ok(isBackdrop({ type: "video/quicktime" })); assert.ok(!isBackdrop({ type: "text/html" }));
});
test("creatures: carving the skin and every kind of teeth keep the numbers whole", () => {
  for (const id of ["soft-grub", "soft-viper", "soft-lumen", "soft-nox"]) { const P = plan(READY[id]), H = head(P.head, { cols: 60, rows: 90 }), before = H.skin.v.slice(), r = carveHead(H.skin, { cols: 60, rows: 90, w: P.head.w, h: P.head.h, eyes: [{ p: [0.4, 0.6, 0.8], r: 0.3 }], nose: { p: [0, 0.1, 1], n: [0, 0, 1] }, rough: 1 }); assert.ok(H.skin.v.every(Number.isFinite) && H.skin.n.every(Number.isFinite) && r.shade.every((v) => v >= 0 && v <= 1), id); let far = 0; for (let i = 0; i < before.length; i++) far = Math.max(far, Math.abs(before[i] - H.skin.v[i])); assert.ok(far > 0.03 && far < 0.5, id + far); for (const k of ["small", "fangs", "needles", "flat"]) { const t = teeth(H.S, k); assert.ok(t.length >= 20 && t.every((q) => [...q.p, ...q.d, q.l, q.r].every(Number.isFinite)), k); } assert.deepEqual(teeth(H.S, "none"), []); }
  const b = body({ w: 1.05, belly: 0.4, neck: 0.62, top: -0.6 }); carveBody(b, { rough: 1, neck: -0.6 }); assert.ok(b.v.every(Number.isFinite)); const t = tentacle([0, 0, 0], [0, -1, 0], 1, 0.1, 3, 4); assert.equal(t.sway.length, (t.v.length / 3) * 2); assert.equal(EYES.many.length, 8);
});
test("a logo gives its own colours, not its background", () => {
  const w = 100, h = 100, px = new Uint8ClampedArray(w * h * 4).fill(255); for (let y = 20; y < 80; y++) for (let x = 20; x < 80; x++) px.set(x < 60 ? [232, 80, 47, 255] : [18, 53, 91, 255], (y * w + x) * 4);
  const c = palette(px, w, h); assert.equal(c.length, 2); assert.equal(c[0].colour, "#e8502f"); assert.equal(c[1].colour, "#12355b"); const d = wear(READY["soft-gus"], c), [hue] = toHsl(toRgb(d.colours.fur)); assert.ok(hue < 25 || hue > 345); assert.equal(d.colours.hair, "#12355b"); assert.equal(d.shape, "tall");
  assert.deepEqual(palette(new Uint8ClampedArray(400), 10, 10), []); assert.equal(palette(new Uint8ClampedArray(400).fill(255), 10, 10)[0].colour, "#ffffff"); assert.ok(wear(READY["soft-dot"], [{ colour: "#000000", share: 1 }]));
});
test("the camera, voice and expressions drive a soft puppet like a drawn one", () => {
  const run = (p, o) => { const a = new Animator(RIG); a.nextBlink = 99; let F; for (let i = 0; i < 90; i++) F = a.step(1 / 60, p && { ...NEUTRAL, ...p }, o); return toPose(F); };
  const q = run({ yaw: 30, jaw: 0.8, blinkL: 1, gazeX: 0.6 }); assert.ok(q.yaw > 20 && q.jaw > 0.7 && q.blinkL > 0.9 && q.blinkR < 0.1 && q.gazeX > 0.4); assert.ok(run({ jaw: 1 }, { mode: "voice" }).armL.up > run(null).armL.up); assert.ok(run({}, { expression: "wow" }).wide > 0.5); assert.ok(run({}, { expression: "sleepy" }).blinkL > 0.4); const flat = (o) => Object.values(o).flatMap((v) => (typeof v === "object" ? flat(v) : [v])); assert.ok(flat(q).every(Number.isFinite));
});
test("a recording: the phrases are found and the mouth moves only while there is talking", () => {
  const spans = [[0.5, 2], [2.6, 4], [5, 7]], x = talk(spans, 8), ph = phrases(x, 16000); assert.equal(ph.length, 3); ph.forEach(([a, b], i) => { assert.ok(Math.abs(a - spans[i][0]) < 0.12 && Math.abs(b - spans[i][1]) < 0.15, String(ph[i])); });
  const act = new Acting(x, 16000, { cues: direct(ph, 2), seed: 2 }); let open = 0; for (let t = 0; t < 8; t += 1 / 30) { const p = act.at(t); if (ph.some(([a, b]) => t > a && t < b)) open = Math.max(open, p.jaw); else if (!ph.some(([a, b]) => t > a - 0.15 && t < b + 0.3)) assert.ok(p.jaw < 0.08, `shut at ${t}`); assert.ok([p.jaw, p.yaw, p.lift, p.armL.up, p.armR.up].every(Number.isFinite)); } assert.ok(open > 0.6); assert.ok(act.at(0).lift < -4, "starts under the desk"); assert.ok(Math.abs(act.at(1).lift) < 0.5);
  assert.deepEqual(phrases(new Float32Array(16000), 16000), []); assert.deepEqual(direct([]), []); assert.ok(new Acting(new Float32Array(16000), 16000).at(0.5)); assert.ok(shot([], 0.5, 1).d > 5);
});
test("captions: in order, never over each other, and one line per phrase starts with its phrase", () => {
  const ph = [[0.5, 2], [2.6, 4], [5, 7]], ok = (c) => c.forEach((q, i) => { assert.ok(q.to > q.from, q.text); if (i) assert.ok(q.from >= c[i - 1].to - 1e-9, q.text); });
  const c = captions("Hello there my friends!\nThis is phrase two.\nGoodbye, everybody.", ph); ok(c); assert.equal(c.map((q) => q.text).join(" "), "Hello there my friends! This is phrase two. Goodbye, everybody."); for (const [a] of ph) assert.ok(c.some((q) => Math.abs(q.from - a) < 1e-6)); assert.ok(c.every((q) => q.text.length <= 16));
  const free = captions("one long line that has many words in it and no line breaks at all, spread over everything", ph); ok(free); assert.ok(free[0].from === 0.5 && free.at(-1).to >= 7); for (const q of free) assert.ok(ph.some(([a, b]) => q.from >= a - 1e-6 && q.from <= b + 1e-6)); assert.deepEqual(captions("", ph), []); assert.deepEqual(captions("hi", []), []);
});
test("saving, listing, sharing and adding back a soft puppet", async () => {
  const own = tmp(), id = await savePuppet(own, { rig: { ...surprise(9), name: "Biff Two" }, files: { "thumb.png": PNG } }); assert.equal(id, "my-biff-two"); const me = (await listPuppets(own)).find((p) => p.id === id); assert.deepEqual([me.name, me.own, me.soft], ["Biff Two", true, true]); assert.equal((await listPuppets(own)).find((p) => p.id === "oracle").soft, false);
  const back = unpackPuppet(await packPuppet(own, id)), two = await savePuppet(own, back); assert.equal(two, "my-biff-two-2"); const read = (i) => { const d = JSON.parse(readFileSync(path.join(own, i, "puppet.json"))); delete d.rev; return d; }; assert.deepEqual(read(two), read(id)); assert.ok(existsSync(path.join(own, two, "thumb.png"))); await assert.rejects(savePuppet(own, { id: "soft-moxie", rig: surprise(1), files: {} })); assert.ok(Object.keys(COLOURS).every((k) => read(id).colours[k]));
});

test("every Pixel Scape scene in the place list has its loop, a ground to stand on and two colours", () => {
  const code = readFileSync(new URL("../src/soft/places.js", import.meta.url), "utf8"), rows = [...code.matchAll(/^  (\w+): \{ name: "([^"]+)", kind: "scape", scene: "(\w+)", colours: \["(#\w{6})", "(#\w{6})"\], front: (\w+)/gm)]; assert.equal(rows.length, 6);
  for (const [, key, , scene, , , front] of rows) { const file = new URL(`../renderer/scenes/${scene}.webm`, import.meta.url); assert.ok(existsSync(file), key); const b = readFileSync(file); assert.equal(b.readUInt32BE(0), 0x1a45dfa3, key + " is a WebM"); assert.ok(b.length > 100e3 && b.length < 6e6, `${key}: ${b.length} bytes`); assert.ok(code.includes(`function ${front}(`), front); }
});
test("the upper fangs hang over the lip and the lower ones stay behind it", () => {
  const S = head({}).S, T = teeth(S, "fangs"), long = T.filter((t) => t.l > 0.25);
  assert.ok(long.filter((t) => t.top).length >= 2 && long.some((t) => !t.top)); for (const t of long) assert.ok(t.top ? t.d[2] > 0.1 : t.d[2] < 0, "a fang points the wrong way");
});
