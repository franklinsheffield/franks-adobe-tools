"use strict";
// Pixel Scape studio formats: the USD, FBX and EXR writers. Each file is read back here by a small reader written for the test.
const path = require("path"), zlib = require("zlib"), assert = require("assert");
const J = path.join(path.resolve(__dirname, ".."), "plugins/worlds-brew/js");

function readEXR(u) {
  const b = Buffer.from(u), A = {}; let p = 8; const z = () => { const e = b.indexOf(0, p), s = b.toString("utf8", p, e); p = e + 1; return s; };
  assert.strictEqual(b.readInt32LE(0), 20000630); while (b[p]) { const n = z(), type = z(), len = b.readInt32LE(p); p += 4; A[n] = { type, u: b.subarray(p, p + len) }; p += len; } p++;
  const ch = []; for (let q = 0, c = A.channels.u; c[q];) { const e = c.indexOf(0, q); ch.push({ name: c.toString("utf8", q, e), float: c.readInt32LE(e + 1) === 2 }); q = e + 17; }
  const w = A.dataWindow.u.readInt32LE(8) + 1, h = A.dataWindow.u.readInt32LE(12) + 1, row = ch.reduce((n, c) => n + w * (c.float ? 4 : 2), 0), out = {}; ch.forEach((c) => { out[c.name] = new Float32Array(w * h); });
  const half = (v) => { const s = v & 0x8000 ? -1 : 1, e = (v >> 10) & 31, m = v & 1023; return s * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
  for (let k = 0; k < Math.ceil(h / 16); k++) {
    let q = Number(b.readBigUInt64LE(p + k * 8)); const y0 = b.readInt32LE(q), n = b.readInt32LE(q + 4), rows = Math.min(16, h - y0); let d = b.subarray(q + 8, q + 8 + n);
    if (n < row * rows) { const t = Buffer.from(zlib.inflateSync(d)); for (let i = 1; i < t.length; i++) t[i] = (t[i - 1] + t[i] - 128) & 255; d = Buffer.alloc(t.length); const mid = (t.length + 1) >> 1; for (let i = 0; i < t.length; i++) d[i] = t[(i & 1 ? mid : 0) + (i >> 1)]; }
    assert.strictEqual(d.length, row * rows); q = 0; for (let y = y0; y < y0 + rows; y++) for (const c of ch) for (let x = 0; x < w; x++) { out[c.name][y * w + x] = c.float ? d.readFloatLE(q) : half(d.readUInt16LE(q)); q += c.float ? 4 : 2; }
  }
  return { w, h, order: ch.map((c) => c.name), attrs: A, px: out };
}
function readFBX(u) {
  const b = Buffer.from(u); assert.strictEqual(b.toString("latin1", 0, 21), "Kaydara FBX Binary  \0"); assert.strictEqual(b.readUInt32LE(23), 7400);
  const rec = (p) => {
    const end = b.readUInt32LE(p), n = b.readUInt32LE(p + 4), len = b[p + 12]; if (!end) return null; const name = b.toString("latin1", p + 13, p + 13 + len), props = [], kids = []; let q = p + 13 + len; const first = q;
    for (let i = 0; i < n; i++) {
      const t = String.fromCharCode(b[q++]);
      if (t === "I") { props.push(b.readInt32LE(q)); q += 4; } else if (t === "L") { props.push(Number(b.readBigInt64LE(q))); q += 8; } else if (t === "D") { props.push(b.readDoubleLE(q)); q += 8; } else if (t === "C") { props.push(b[q++]); }
      else if (t === "S" || t === "R") { const L = b.readUInt32LE(q); props.push(t === "S" ? b.toString("utf8", q + 4, q + 4 + L) : b.subarray(q + 4, q + 4 + L)); q += 4 + L; }
      else { const c = b.readUInt32LE(q), packed = b.readUInt32LE(q + 4), L = b.readUInt32LE(q + 8); let d = b.subarray(q + 12, q + 12 + L); if (packed) d = zlib.inflateSync(d); q += 12 + L; const w = t === "d" || t === "l" ? 8 : 4; assert.strictEqual(d.length, c * w); props.push(Array.from({ length: c }, (_, k) => (t === "d" ? d.readDoubleLE(k * 8) : t === "f" ? d.readFloatLE(k * 4) : t === "l" ? Number(d.readBigInt64LE(k * 8)) : d.readInt32LE(k * 4)))); }
    }
    assert.strictEqual(q - first, b.readUInt32LE(p + 8), name + ": property size"); while (q < end) { const k = rec(q); if (!k) { q += 13; break; } kids.push(k); q = k.end; } assert.strictEqual(q, end, name + ": ends where it says"); return { name, props, kids, end };
  };
  const top = []; let p = 27; for (let r; (r = rec(p)); p = r.end) top.push(r); return { top, get: (n) => top.find((x) => x.name === n) };
}
const kid = (n, name) => n.kids.find((k) => k.name === name), p70 = (n, name) => kid(n, "Properties70").kids.find((k) => k.props[0] === name).props.slice(4);

const scene = (more) => Object.assign({ name: "Test scene", app: "Pixel Scape",
  meshes: [{ name: "Red box", t: [1, 2, 3], q: [0, Math.SQRT1_2, 0, Math.SQRT1_2], mat: 0, points: Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0), index: Uint32Array.of(0, 1, 2, 0, 2, 3), normals: new Float32Array(18).map((_, i) => (i % 3 === 2 ? 1 : 0)), uvs: Float32Array.of(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1) }],
  materials: [{ name: "Red paint", base: [1, 0, 0], metal: 0, rough: 0.5, maps: { base: 0 } }], pictures: [{ name: "red.png", srgb: true, bytes: Uint8Array.of(1, 2, 3, 4, 5) }],
  lights: [{ name: "Key", kind: "Spot", t: [0, 4, 0], q: [0, 0, 0, 1], color: [1, 1, 1], power: 10, radius: 0.1, angle: 40, soft: 0.2 }],
  camera: { name: "Camera", t: [0, 1, 5], q: [0, 0, 0, 1], mm: 50, filmW: 36, filmH: 20.25, near: 0.1, far: 1000, fStop: 2.8, focus: 5 } }, more);
const film = () => { const sc = scene({ fps: 24, frames: 3 }); sc.meshes[0].anim = { t: Float32Array.of(1, 2, 3, 2, 2, 3, 3, 2, 3), q: Float32Array.of(0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, -1) }; sc.camera.anim = { mm: Float32Array.of(50, 60, 70) }; return sc; };

module.exports = async function (t) {
  const E = require(J + "/exr.js"), X = require(J + "/exchange.js"), U = require(J + "/usd.js"), F = require(J + "/fbx.js");

  await t("Studio formats: EXR keeps half and float channels, more than one block, names in order", () => {
    assert.deepStrictEqual([0, 1, -2, 0.5, 65504, 1e9, 2 ** -24, NaN].map(E.toHalf), [0, 0x3c00, 0xc000, 0x3800, 0x7bff, 0x7bff, 1, 0]);
    const w = 5, h = 35, rgb = new Float32Array(w * h * 4).map((_, i) => i / 8), z = new Float32Array(w * h).map((_, i) => (i === 7 ? 1e10 : i + 0.123));
    const r = readEXR(E.encode(w, h, [{ name: "Z", type: "float", data: z }, ...["R", "G", "B", "A"].map((name, off) => ({ name, type: "half", data: rgb, step: 4, off }))], { software: "Pixel Scape" }));
    assert.deepStrictEqual([r.w, r.h, r.order.join(), r.attrs.software.u.toString()], [5, 35, "A,B,G,R,Z", "Pixel Scape"]); assert.deepStrictEqual(r.px.Z, z);
    for (let p = 0; p < w * h; p++) assert.strictEqual(r.px.G[p], rgb[p * 4 + 1]);
    assert.throws(() => E.encode(2, 2, [{ name: "R", type: "half", data: [1] }]), /too short/); assert.throws(() => E.encode(1, 1, [{ name: "R", data: [1] }, { name: "R", data: [1] }]), /two channels/);
  });

  await t("Studio formats: Cryptomatte numbers match the published hash and the manifest names every object", () => {
    assert.strictEqual(E.murmur3("hello"), 0x248bfa47); assert.strictEqual(E.murmur3(""), 0);
    const c = E.cryptomatte("CryptoObject", ["Cube", "Ground"], { ranks: 2, ids: Int16Array.of(0, 1, 1, -1), amount: Float32Array.of(0.75, 0.25, 1, 0) }), r = readEXR(E.encode(2, 1, c.channels, c.attrs)), key = Object.keys(c.attrs).find((k) => k.endsWith("manifest")), man = JSON.parse(r.attrs[key].u.toString());
    assert.deepStrictEqual(r.order, ["CryptoObject00.A", "CryptoObject00.B", "CryptoObject00.G", "CryptoObject00.R"]); const id = (s) => Buffer.from(man[s], "hex").readFloatBE(0);
    assert.deepStrictEqual(Array.from(r.px["CryptoObject00.R"]), [id("Cube"), id("Ground")]); assert.deepStrictEqual(Array.from(r.px["CryptoObject00.G"]), [0.75, 1]); assert.deepStrictEqual(Array.from(r.px["CryptoObject00.B"]), [id("Ground"), 0]);
  });

  await t("Studio formats: shared helpers join corners, drop empty triangles, keep names unique", () => {
    const w = X.weld([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 5, 5, 5, 5, 5, 5, 6, 6, 6], new Float32Array(27).fill(1), null, null); assert.strictEqual(w.index.length, 6); assert.deepStrictEqual(Array.from(w.index), [0, 1, 2, 1, 3, 2]);
    const used = new Set(); assert.deepStrictEqual(["Box", "Box", "2 été", ""].map((s) => X.unique(s, used, true)), ["Box", "Box_2", "_2_ete", "Object"]); assert.strictEqual(X.crc32(Buffer.from("123456789")), 0xcbf43926);
    assert.deepStrictEqual(X.eulerXYZ([0, 0, Math.SQRT1_2, Math.SQRT1_2]).map(Math.round), [0, 0, 90]);
  });

  await t("Studio formats: .usda holds metres, the model, its material and picture, lamp and lens; .usdz lines files up on 64 bytes", () => {
    const s = U.usda(scene(), { dir: "pics/" }); for (const q of ["#usda 1.0", "metersPerUnit = 1", 'upAxis = "Y"', 'def Mesh "Red_box"', "double3 xformOp:translate = (1, 2, 3)", "rel material:binding = </Test_scene/Materials/Red_paint>", "@pics/red.png@", 'def SphereLight "Key"', "float focalLength = 0.5"]) assert.ok(s.includes(q), q);
    assert.ok(!/["\]] \([^\n]*=/.test(s), "names and settings on their own lines: simpler readers (three.js) lose the material or the picture's place otherwise"); assert.ok(!s.includes("timeSamples")); assert.ok(!/NaN|undefined|Infinity/.test(s));
    const b = Buffer.from(U.usdz(scene())), names = []; let p = 0; while (b.readUInt32LE(p) === 0x04034b50) { const n = b.readUInt32LE(p + 18), at = p + 30 + b.readUInt16LE(p + 26) + b.readUInt16LE(p + 28); assert.strictEqual(at % 64, 0); assert.strictEqual(b.readUInt16LE(p + 8), 0, "not compressed"); assert.strictEqual(X.crc32(b.subarray(at, at + n)), b.readUInt32LE(p + 14)); names.push(b.toString("utf8", p + 30, p + 30 + b.readUInt16LE(p + 26))); p = at + n; }
    assert.deepStrictEqual(names, ["scene.usda", "textures/red.png"]);
  });

  await t("Studio formats: .fbx reads back: centimetres, faces, picture inside, everything connected", () => {
    const f = readFBX(F.fbx(scene())), O = f.get("Objects").kids, box = O.find((o) => o.name === "Model" && o.props[1].startsWith("Red box")), g = O.find((o) => o.name === "Geometry");
    p70(box, "Lcl Translation").forEach((v, i) => assert.ok(Math.abs(v - [100, 200, 300][i]) < 1e-9)); p70(box, "Lcl Rotation").forEach((v, i) => assert.ok(Math.abs(v - [0, 90, 0][i]) < 1e-3, "turned " + v));
    assert.deepStrictEqual(kid(g, "PolygonVertexIndex").props[0], [0, 1, -3, 0, 2, -4]); assert.strictEqual(Math.max(...kid(g, "Vertices").props[0]), 100); assert.deepStrictEqual([...kid(O.find((o) => o.name === "Video"), "Content").props[0]], [1, 2, 3, 4, 5]);
    const ids = new Set([0, ...O.map((o) => o.props[0])]), C = f.get("Connections").kids; assert.strictEqual(ids.size, O.length + 1, "ids are unique"); C.forEach((c) => assert.ok(ids.has(c.props[1]) && ids.has(c.props[2]))); for (const o of O) assert.ok(C.some((c) => c.props[1] === o.props[0]), o.props[1] + " is connected");
    assert.ok(!O.some((o) => /^Animation/.test(o.name)));
  });

  await t("Studio formats: movement: a value per frame in USD, a curve per axis in FBX, turns that never jump", () => {
    const s = U.usda(film()); for (const q of ["endTimeCode = 2", "timeCodesPerSecond = 24", "xformOp:translate.timeSamples = { 0: (1, 2, 3), 1: (2, 2, 3), 2: (3, 2, 3) }", "focalLength.timeSamples = { 0: 0.5, 1: 0.6, 2: 0.7 }"]) assert.ok(s.includes(q), q);
    const f = readFBX(F.fbx(film())), O = f.get("Objects").kids, by = new Map(O.map((o) => [o.props[0], o])), C = f.get("Connections").kids, into = (id, p) => C.filter((c) => c.props[2] === id && (!p || c.props[3] === p)).map((c) => by.get(c.props[1])), box = O.find((o) => o.name === "Model" && o.props[1].startsWith("Red box"));
    const curve = (prop, ax) => into(into(box.props[0], prop)[0].props[0], "d|" + ax)[0]; assert.deepStrictEqual(kid(curve("Lcl Translation", "X"), "KeyValueFloat").props[0], [100, 200, 300]); assert.deepStrictEqual(kid(curve("Lcl Translation", "X"), "KeyTime").props[0], [0, 1924423250, 3848846500]);
    const turn = ["X", "Y", "Z"].map((a) => kid(curve("Lcl Rotation", a), "KeyValueFloat").props[0]); for (const v of turn) for (let i = 1; i < v.length; i++) assert.ok(Math.abs(v[i] - v[i - 1]) <= 180.001, "no jump: " + v);
  });
};
