"use strict";
// Writes an asset as one .glb file (glTF 2.0): one mesh, one piece for each material slot, in metres, y up.
const { P, X } = require("./kit.js");
const lin = (h) => { const n = parseInt(h.replace("#", ""), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((c) => { c /= 255; return +(c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).toFixed(5); }); };

// parts of one slot -> { pos, nor, uv, idx }: smooth shading inside each part, sharp where its faces bend more than part.smooth degrees
function pieces(parts) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const part of parts) {
    const { model, fit } = P.toModel(part.mesh, { smooth: part.smooth }), V = model.v, I = model.f, base = pos.length / 3, N = new Float64Array(V.length);
    for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((k) => V[b + k] - V[a + k]), w = [0, 1, 2].map((k) => V[c + k] - V[a + k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q + k] += n[k]; }   // big faces count for more
    for (let i = 0; i < V.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]), n = l > 0 ? [N[i] / l, N[i + 1] / l, N[i + 2] / l] : [0, 1, 0], p = [0, 1, 2].map((k) => V[i + k] * fit.half + fit.c[k]);
      pos.push(...p); nor.push(...n); const ax = n.map(Math.abs), m = ax.indexOf(Math.max(...ax)); uv.push(...(m === 0 ? [p[2], -p[1]] : m === 1 ? [p[0], p[2]] : [p[0], -p[1]]).map((x) => x * 4)); }   // texture runs 4 times a metre from the three sides
    for (const i of I) idx.push(i + base);
  }
  return { pos, nor, uv, idx };
}
function material(name, f) {
  const m = { name, pbrMetallicRoughness: { baseColorFactor: [...lin(f.col), 1], metallicFactor: f.met || 0, roughnessFactor: f.rough == null ? 0.5 : f.rough } }, e = {};
  if (f.coat) e.KHR_materials_clearcoat = { clearcoatFactor: f.coat, clearcoatRoughnessFactor: 0.04 };
  if (f.sheen) e.KHR_materials_sheen = { sheenColorFactor: lin(f.col).map((c) => +(c * 0.6 + 0.4).toFixed(4)), sheenRoughnessFactor: 0.4 };
  if (f.glass) { e.KHR_materials_transmission = { transmissionFactor: f.glass }; e.KHR_materials_ior = { ior: f.ior || 1.5 }; }
  if (f.glow) { m.emissiveFactor = lin(f.col); if (f.glow > 1) e.KHR_materials_emissive_strength = { emissiveStrength: f.glow }; }
  if (Object.keys(e).length) m.extensions = e; return m;
}
// parts: Kit parts; look: slot -> finish; info: { id, name, extras }. Returns a Buffer.
function writeGLB(parts, look, info) {
  const chunks = [], views = [], acc = [], materials = [], primitives = []; let at = 0;
  const put = (arr, target, type, ct, mm) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: at, byteLength: b.length, target }); chunks.push(b, Buffer.alloc(pad)); at += b.length + pad;
    acc.push(Object.assign({ bufferView: views.length - 1, componentType: ct, count: arr.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type], type }, mm)); return acc.length - 1; };
  for (const slot of [...new Set(parts.map((p) => p.slot))]) {
    const g = pieces(parts.filter((p) => p.slot === slot)), F = new Float32Array(g.pos), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < F.length; i++) { mn[i % 3] = Math.min(mn[i % 3], F[i]); mx[i % 3] = Math.max(mx[i % 3], F[i]); }
    materials.push(material(slot, look[slot]));
    primitives.push({ attributes: { POSITION: put(F, 34962, "VEC3", 5126, { min: mn, max: mx }), NORMAL: put(new Float32Array(g.nor), 34962, "VEC3", 5126), TEXCOORD_0: put(new Float32Array(g.uv), 34962, "VEC2", 5126) },
      indices: F.length / 3 < 65535 ? put(new Uint16Array(g.idx), 34963, "SCALAR", 5123) : put(new Uint32Array(g.idx), 34963, "SCALAR", 5125), material: materials.length - 1 });
  }
  const used = [...new Set(materials.flatMap((m) => Object.keys(m.extensions || {})))];
  const doc = Object.assign({ asset: { version: "2.0", generator: "Pixel Scape asset recipes", extras: info.extras }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: info.name, mesh: 0 }], meshes: [{ name: info.id, primitives }], materials, accessors: acc, bufferViews: views, buffers: [{ byteLength: at }] }, used.length ? { extensionsUsed: used } : {});
  let json = Buffer.from(JSON.stringify(doc)); json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]); const bin = Buffer.concat(chunks), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + bin.length, 8); head.writeUInt32LE(json.length, 12); head.writeUInt32LE(0x4e4f534a, 16); mid.writeUInt32LE(bin.length, 0); mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, json, mid, bin]);
}
module.exports = { writeGLB, pieces };
