"use strict";
// Writes one .glb file: a shape with the finished material on it (glTF 2.0 metallic-roughness, PNG textures inside). Pure JS.
const PNG = require("./png.js");
// -> { pos, nor, uv, idx }; `tiles` = how often the texture repeats
function shape(kind, tiles) {
  const pos = [], nor = [], uv = [], idx = [];
  const grid = (nx, ny, f) => { const b = pos.length / 3; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) { const v = f(x / nx, y / ny); pos.push(...v.p); nor.push(...v.n); uv.push(...v.t); } for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = b + y * (nx + 1) + x, c = a + nx + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); } };
  if (kind === "cube") for (const [n, r, u] of [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]]) grid(1, 1, (x, y) => ({ p: [0, 1, 2].map((c) => (n[c] + r[c] * (x * 2 - 1) + u[c] * (1 - y * 2)) / 2), n, t: [x * tiles, y * tiles] }));
  else if (kind === "plane") grid(1, 1, (x, y) => ({ p: [x - 0.5, 0, y - 0.5], n: [0, 1, 0], t: [x * tiles, y * tiles] }));
  else if (kind === "cylinder") {
    grid(64, 1, (x, y) => { const a = x * Math.PI * 2, n = [Math.sin(a), 0, Math.cos(a)]; return { p: [n[0] * 0.5, 0.5 - y, n[2] * 0.5], n, t: [x * tiles * 3, y * tiles] }; });
    for (const s of [1, -1]) grid(64, 1, (x, y) => { const a = x * Math.PI * 2 * s, r = y * 0.5, p = [Math.sin(a) * r, 0.5 * s, Math.cos(a) * r]; return { p, n: [0, s, 0], t: [(p[0] + 0.5) * tiles, (0.5 + p[2] * s) * tiles] }; });
  } else grid(96, 48, (x, y) => { const a = (x - 0.5) * Math.PI * 2, b = y * Math.PI, n = [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)]; return { p: n.map((v) => v / 2), n, t: [x * tiles * 2, y * tiles] }; });
  return { pos, nor, uv, idx };
}
function encode(m, name, o) {
  const { w, h } = m, n = w * h, S = shape(o.shape, o.tiles || 1), parts = [], views = [], pad = (b) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - b.length % 4)]) : b); let at = 0;
  const add = (b, target) => { b = pad(Buffer.from(b.buffer || b, b.byteOffset || 0, b.byteLength || b.length)); views.push(Object.assign({ buffer: 0, byteOffset: at, byteLength: b.length }, target ? { target } : {})); parts.push(b); at += b.length; return views.length - 1; };
  const solid = !m.cut.some((v) => v < 1), glow = m.emit.some((v) => v > 0), base = new Float32Array(n * (solid ? 3 : 4)), mr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = solid ? 3 : 4; for (let c = 0; c < 3; c++) base[i * k + c] = m.albedo[i * 3 + c]; if (!solid) base[i * 4 + 3] = m.cut[i]; mr[i * 3] = m.ao[i]; mr[i * 3 + 1] = m.rough[i]; mr[i * 3 + 2] = m.metal[i]; }
  let lo = [9, 9, 9], hi = [-9, -9, -9]; S.pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], Math.fround(v)); hi[i % 3] = Math.max(hi[i % 3], Math.fround(v)); });
  const acc = [[S.pos, 5126, "VEC3", 3, 34962], [S.nor, 5126, "VEC3", 3, 34962], [S.uv, 5126, "VEC2", 2, 34962], [S.idx, 5125, "SCALAR", 1, 34963]].map(([d, type, kind, k, target], i) => Object.assign({ bufferView: add(type === 5126 ? new Float32Array(d) : new Uint32Array(d), target), componentType: type, count: d.length / k, type: kind }, i ? {} : { min: lo, max: hi }));
  const images = [[base, solid ? 3 : 4], [mr, 3], [m.normal, 3]].concat(glow ? [[m.emit, 3]] : []).map(([d, ch]) => ({ bufferView: add(PNG.encode(d, w, h, ch, 8)), mimeType: "image/png" }));
  const mat = { name, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 }, metallicFactor: 1, roughnessFactor: 1 }, occlusionTexture: { index: 1 }, normalTexture: { index: 2 }, doubleSided: o.shape === "plane" || !solid };
  if (glow) Object.assign(mat, { emissiveTexture: { index: 3 }, emissiveFactor: [1, 1, 1] });
  if (!solid) Object.assign(mat, { alphaMode: "MASK", alphaCutoff: 0.5 });
  const json = pad(Buffer.from(JSON.stringify({ asset: { version: "2.0", generator: "Material Lab" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }], meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }], materials: [mat], textures: images.map((_, i) => ({ source: i, sampler: 0 })), samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], images, accessors: acc, bufferViews: views, buffers: [{ byteLength: at }] }).replace(/$/, "")));
  for (let i = json.length - 1; i >= 0 && json[i] === 0; i--) json[i] = 0x20;   // JSON is padded with spaces
  const head = Buffer.alloc(20), bin = Buffer.alloc(8); head.write("glTF", 0, "latin1"); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + at, 8); head.writeUInt32LE(json.length, 12); head.write("JSON", 16, "latin1"); bin.writeUInt32LE(at, 0); bin.write("BIN\0", 4, "latin1");
  return Buffer.concat([head, json, bin, ...parts]);
}
module.exports = { encode, shape };
