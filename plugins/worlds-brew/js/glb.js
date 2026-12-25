"use strict";
// Pixel Scape: .glb writer (glTF 2.0, the format three.js, Unity, Godot, Unreal and Blender read). Written from the Khronos specification.
// Input: the exchange scene of exchange.js as renderer/studioscene.js builds it with { gltf: true }. What differs from the USD / FBX one:
//   meshes:     points, normals, uvs, colors are per corner (or per point with `index`); s = size, kept apart from the points; extras = anything
//               skin = { joints, weights (4 per point), bones: [{ name, up, t }], mounts: [{ name, bone, t, q, extras }] } gives a mesh bones; clip as below
//   materials:  maps.orm = roughness in green and metal in blue; glass 0..1, double = seen from both sides, normalScale
//   pictures:   mime (PNG when it is not given)
//   lights:     power is candela (Sun: lux), the units glTF uses
//   characters: [{ name, t, q, s, glb, centre, half, clip, extras, wear }]   a rigged file put in whole, with its bones; clip = { times, bones: [{ node, t, q }] }
//   clips:      [{ name, character, times, bones, move }]   more moves for a character, each its own animation
//   env:        { fog: { color, density }, sky: picture number, ... }   what glTF has no words for; goes to scenes[0].extras.pixelScape
// glb(scene, { short: true = rounded numbers, a file that packs smaller }) -> bytes
const X = require("./exchange.js");
const FLOAT = 5126, UINT = 5125, USHORT = 5123, KM = "KHR_materials_";
const fix = (v) => Math.round(v * 1e6) / 1e6, near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-7);
const hash = (u8) => { let h = 2166136261 ^ u8.length; const n = u8.byteLength >> 2, w = new Uint32Array(u8.buffer, u8.byteOffset, n); for (let i = 0; i < n; i++) h = Math.imul(h ^ w[i], 16777619) ^ (h >>> 13); return h >>> 0; };

// equal corners become one point: the surface looks the same and the file is several times smaller. Triangles with no area are left out
function pack(m) {
  const I = m.index, n = I ? I.length : m.points.length / 3, w = 6 + (m.uvs ? 2 : 0) + (m.colors ? 3 : 0) + (m.skin ? 8 : 0), row = new Float32Array(w), bits = new Uint32Array(row.buffer), size = 1 << Math.ceil(Math.log2(Math.max(16, n * 2))), table = new Int32Array(size).fill(-1);
  let rows = new Float32Array(Math.max(64, Math.ceil(n / 2)) * w), rb = new Uint32Array(rows.buffer), count = 0, q = 0; const index = new Uint32Array(n), at = [0, 0, 0];
  const corner = (i) => {
    for (let c = 0; c < 3; c++) { row[c] = m.points[i * 3 + c] + 0; row[3 + c] = m.normals[i * 3 + c] + 0; } let k = 6; if (m.uvs) { row[k++] = m.uvs[i * 2] + 0; row[k++] = 1 - m.uvs[i * 2 + 1]; } if (m.colors) for (let c = 0; c < 3; c++) row[k++] = m.colors[i * 3 + c]; if (m.skin) for (let c = 0; c < 4; c++) { row[k++] = m.skin.joints[i * 4 + c]; row[k++] = m.skin.weights[i * 4 + c]; }
    let h = 17; for (let c = 0; c < w; c++) h = Math.imul(h ^ bits[c], 0x9e3779b1) ^ (h >>> 15); h &= size - 1;
    for (; table[h] >= 0; h = (h + 1) & (size - 1)) { const o = table[h] * w; let same = true; for (let c = 0; c < w && same; c++) same = rb[o + c] === bits[c]; if (same) return table[h]; }
    if ((count + 1) * w > rows.length) { const more = new Float32Array(rows.length * 2); more.set(rows); rows = more; rb = new Uint32Array(rows.buffer); } rows.set(row, count * w); table[h] = count; return count++;
  };
  const same = (a, b) => rows[a * w] === rows[b * w] && rows[a * w + 1] === rows[b * w + 1] && rows[a * w + 2] === rows[b * w + 2];
  for (let t = 0; t + 2 < n; t += 3) { for (let j = 0; j < 3; j++) at[j] = corner(I ? I[t + j] : t + j); if (same(at[0], at[1]) || same(at[1], at[2]) || same(at[0], at[2])) continue; index[q++] = at[0]; index[q++] = at[1]; index[q++] = at[2]; }
  const take = (from, k) => { const out = new Float32Array(count * k); for (let i = 0; i < count; i++) for (let c = 0; c < k; c++) out[i * k + c] = rows[i * w + from + c]; return out; };
  const N = take(3, 3); for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]); if (l > 1e-9) { if (!m.short) for (let c = 0; c < 3; c++) N[i + c] /= l; } else N[i + 1] = 1; }
  let C = null; if (m.colors) { const f = take(6 + (m.uvs ? 2 : 0), 3); C = new Uint16Array(count * 4); for (let i = 0; i < count; i++) { for (let c = 0; c < 3; c++) C[i * 4 + c] = Math.round(65535 * Math.min(1, Math.max(0, f[i * 3 + c]))); C[i * 4 + 3] = 65535; } }
  let B = null, W = null; if (m.skin) { const f = take(w - 8, 8); B = new Uint16Array(count * 4); W = new Uint16Array(count * 4); for (let i = 0; i < count; i++) { let left = 65535, top = 0; for (let c = 0; c < 4; c++) { const v = f[i * 8 + c * 2 + 1]; W[i * 4 + c] = Math.min(left, Math.round(v * 65535)); left -= W[i * 4 + c]; B[i * 4 + c] = v > 0 ? f[i * 8 + c * 2] : 0; if (W[i * 4 + c] > W[i * 4 + top]) top = c; } W[i * 4 + top] += left; } }   // the four shares of a point add up to exactly one
  return { count, B, W, P: take(0, 3), N, U: m.uvs ? take(6, 2) : null, C, I: count < 65535 ? Uint16Array.from(index.subarray(0, q)) : index.slice(0, q) };
}
// keys that a straight line between their neighbours already gives are left out
function thin(times, v, w, eps) {
  const n = times.length, keep = [0]; let a = 0;
  const line = (b) => { for (let i = a + 1; i < b; i++) { const u = (times[i] - times[a]) / (times[b] - times[a]); for (let c = 0; c < w; c++) if (Math.abs(v[a * w + c] + (v[b * w + c] - v[a * w + c]) * u - v[i * w + c]) > eps) return false; } return true; };
  for (let b = 2; b < n; b++) if (b - a > 120 || !line(b)) { a = b - 1; keep.push(a); } if (n > 1) keep.push(n - 1);
  const T = new Float32Array(keep.length), V = new Float32Array(keep.length * w); keep.forEach((k, i) => { T[i] = times[k]; for (let c = 0; c < w; c++) V[i * w + c] = v[k * w + c]; }); return { T, V };
}
function open(bytes) {   // a .glb -> { json, bin }
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); if (d.getUint32(0, true) !== 0x46546c67) throw new Error("Not a .glb file"); let json = null, bin = new Uint8Array(0);
  for (let p = 12; p + 8 <= bytes.length;) { const n = d.getUint32(p, true), k = d.getUint32(p + 4, true), b = bytes.subarray(p + 8, p + 8 + n); if (k === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(b)); else if (k === 0x004e4942) bin = b; p += 8 + n; } return { json, bin };
}

// numbers nobody can tell apart, but which pack three times smaller: for a game, where the file is sent around
function short(m) {
  const by = (a, step) => a && Float32Array.from(a, (v) => Math.round(v / step) * step); let top = 0; for (const v of m.points) top = Math.max(top, Math.abs(v)); const C = m.colors && Float32Array.from(m.colors, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255);
  return Object.assign({}, m, { short: true, points: by(m.points, Math.pow(2, Math.ceil(Math.log2(top || 1)) - 16)), normals: by(m.normals, 1 / 512), uvs: by(m.uvs, 1 / 8192), colors: C });
}

function glb(sc, opt) {
  const J = { asset: { version: "2.0", generator: sc.app || "Pixel Scape" }, scene: 0, scenes: [{ name: sc.name || "Scene", nodes: [] }], nodes: [], meshes: [], materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors: [], bufferViews: [], animations: [] };
  const parts = [], used = new Set(); let size = 0; const top = J.scenes[0].nodes;
  const view = (u, target) => { const pad = (4 - size % 4) % 4; if (pad) { parts.push(new Uint8Array(pad)); size += pad; } const v = { buffer: 0, byteOffset: size, byteLength: u.byteLength }; if (target) v.target = target; parts.push(new Uint8Array(u.buffer, u.byteOffset, u.byteLength)); size += u.byteLength; J.bufferViews.push(v); return J.bufferViews.length - 1; };
  const acc = (a, type, w, o, target) => { J.accessors.push(Object.assign({ bufferView: view(a, target), componentType: a instanceof Float32Array ? FLOAT : a instanceof Uint32Array ? UINT : USHORT, count: a.length / w, type }, o)); return J.accessors.length - 1; };
  const range = (a, w) => { const min = Array(w).fill(Infinity), max = Array(w).fill(-Infinity); for (let i = 0; i < a.length; i++) { const c = i % w; if (a[i] < min[c]) min[c] = a[i]; if (a[i] > max[c]) max[c] = a[i]; } return { min, max }; };
  const ext = (o, name, v) => { (o.extensions = o.extensions || {})[name] = v; used.add(name); };
  const node = (x, more) => { const n = Object.assign({ name: x.name }, more); if (x.t && !near(x.t, [0, 0, 0])) n.translation = Array.from(x.t); if (x.q && !near(x.q, [0, 0, 0, 1])) { const l = Math.hypot(...x.q); n.rotation = Array.from(x.q, (v) => v / l); } if (x.s && !near(x.s, [1, 1, 1])) n.scale = Array.from(x.s); if (x.extras) n.extras = { pixelScape: x.extras }; J.nodes.push(n); return J.nodes.length - 1; };

  // pictures and materials
  sc.pictures.forEach((p) => { J.images.push({ name: p.name.replace(/\.\w+$/, ""), mimeType: p.mime || "image/png", bufferView: view(p.bytes) }); J.textures.push({ sampler: 0, source: J.images.length - 1 }); });
  sc.materials.forEach((m) => {
    const M = m.maps || {}, tex = (i, more) => Object.assign({ index: i }, more), glow = (m.emissive || [0, 0, 0]).map((v) => v * (m.glow == null ? 1 : m.glow)), peak = Math.max(...glow), out = { name: m.name, pbrMetallicRoughness: { baseColorFactor: m.base.map((v) => fix(Math.min(1, Math.max(0, v)))).concat(fix(m.opacity == null ? 1 : m.opacity)), metallicFactor: fix(m.metal), roughnessFactor: fix(m.rough) } }, P = out.pbrMetallicRoughness;
    if (M.base != null) P.baseColorTexture = tex(M.base); if (M.orm != null) { P.metallicRoughnessTexture = tex(M.orm); P.metallicFactor = P.roughnessFactor = 1; }
    if (M.normal != null) { out.normalTexture = tex(M.normal, m.normalScale != null && m.normalScale !== 1 ? { scale: m.normalScale } : null); if (m.reliefTile && m.reliefTile !== 1) ext(out.normalTexture, "KHR_texture_transform", { scale: [m.reliefTile, m.reliefTile] }); }
    if (peak > 0) { out.emissiveFactor = glow.map((v) => fix(v / Math.max(1, peak))); if (peak > 1) ext(out, KM + "emissive_strength", { emissiveStrength: fix(peak) }); if (M.emissive != null) out.emissiveTexture = tex(M.emissive); }
    if (m.cut) { out.alphaMode = "MASK"; out.alphaCutoff = m.cut; } else if (m.opacity < 1) out.alphaMode = "BLEND"; if (m.double) out.doubleSided = true;
    if (m.coat > 0) ext(out, KM + "clearcoat", { clearcoatFactor: fix(m.coat), clearcoatRoughnessFactor: fix(m.coatRough || 0) });
    if (m.glass > 0) { ext(out, KM + "transmission", { transmissionFactor: fix(m.glass) }); ext(out, KM + "volume", { thicknessFactor: m.thickness || 0.5 }); } if (m.ior && Math.abs(m.ior - 1.5) > 0.001) ext(out, KM + "ior", { ior: fix(m.ior) });
    J.materials.push(out);
  });

  // things. Copies of one shape share their points
  const shapes = new Map(), nodes = new Map(), people = new Map();
  const shapeOf = (m) => {   // -> its place in J.meshes, or -1 when it has no surface
    const g = pack(opt && opt.short ? short(m) : m); if (!g.I.length) return -1; const all = [g.P, g.N, g.U, g.C, g.I, g.B, g.W].filter(Boolean).map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)), key = all.map(hash).join() + "/" + g.count + "/" + g.I.length;
    let s = shapes.get(key); if (!s) { const A = { POSITION: acc(g.P, "VEC3", 3, range(g.P, 3), 34962), NORMAL: acc(g.N, "VEC3", 3, null, 34962) }; if (g.U) A.TEXCOORD_0 = acc(g.U, "VEC2", 2, null, 34962); if (g.C) A.COLOR_0 = acc(g.C, "VEC4", 4, { normalized: true }, 34962); if (g.B) { A.JOINTS_0 = acc(g.B, "VEC4", 4, null, 34962); A.WEIGHTS_0 = acc(g.W, "VEC4", 4, { normalized: true }, 34962); } shapes.set(key, s = { A, I: acc(g.I, "SCALAR", 1, null, 34963), by: new Map() }); }
    if (!s.by.has(m.mat)) { J.meshes.push({ name: m.name, primitives: [{ attributes: s.A, indices: s.I, material: m.mat }] }); s.by.set(m.mat, J.meshes.length - 1); } return s.by.get(m.mat);
  };
  // snow on a character: { name, points, normals, mat, skin: { joints, weights } }, tied to the same bones as the skin under it
  const worn = (w, skin) => { const i = w ? shapeOf(w) : -1; return i < 0 ? [] : [node({ name: w.name }, { mesh: i, skin })]; };
  for (const m of sc.meshes) {
    const i = shapeOf(m); if (i < 0) continue; const n = m.skin ? bony(m, i) : node(m, { mesh: i }); top.push(n); nodes.set(m, n);
  }
  // a mesh with bones of its own: a holder that carries it about, and inside it the skin next to its bones
  function bony(m, shape) {
    const K = m.skin, first = J.nodes.length, bind = new Float32Array(K.bones.length * 16), at = []; K.bones.forEach((b, k) => { node({ name: b.name, t: b.t }); const o = J.nodes[first + k]; o.translation = Array.from(b.t); });
    const rest = (k) => at[k] || (at[k] = K.bones[k].up < 0 ? K.bones[k].t : rest(K.bones[k].up).map((v, c) => v + K.bones[k].t[c])); let root = first; K.bones.forEach((b, k) => { if (b.up < 0) root = first + k; else { const u = J.nodes[first + b.up]; (u.children = u.children || []).push(first + k); } bind.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...rest(k).map((v) => -v), 1], k * 16); });
    for (const q of K.mounts || []) { const i = node(q), u = J.nodes[first + q.bone]; (u.children = u.children || []).push(i); }
    J.skins = J.skins || []; J.skins.push({ joints: K.bones.map((_, k) => first + k), inverseBindMatrices: acc(bind, "MAT4", 16), skeleton: root }); people.set(m, { off: first }); const skin = node({ name: m.name + " skin" }, { mesh: shape, skin: J.skins.length - 1 });
    return node(m, { children: [node({ name: m.name + " bones" }, { children: [skin, ...worn(m.wear, J.skins.length - 1), root] })] });
  }
  // lamps
  const lamps = sc.lights.map((l) => { const o = { name: l.name, type: l.kind === "Sun" ? "directional" : l.kind === "Bulb" ? "point" : "spot", color: l.color.map(fix), intensity: fix(l.power) }; if (l.range && o.type !== "directional") o.range = fix(l.range); if (o.type === "spot") { const a = Math.min(Math.PI / 2, l.angle * Math.PI / 360); o.spot = { outerConeAngle: a, innerConeAngle: Math.min(a * (1 - (l.soft || 0)), a - 1e-4) }; } return o; });
  if (lamps.length) ext(J, "KHR_lights_punctual", { lights: lamps }); sc.lights.forEach((l, i) => { const o = {}; ext(o, "KHR_lights_punctual", { light: i }); const n = node(Object.assign({}, l, { extras: Object.assign({ light: l.kind, shadow: l.shadow !== false }, l.extras) }), o); top.push(n); nodes.set(l, n); });
  if (sc.camera) { const c = sc.camera; J.cameras = [{ type: "perspective", perspective: { yfov: 2 * Math.atan(c.filmH / 2 / c.mm), aspectRatio: c.filmW / c.filmH, znear: c.near, zfar: c.far } }]; const n = node(c, { camera: 0 }); top.push(n); nodes.set(c, n); }

  // rigged characters, bones and all: their file goes in whole, inside a node that fits it into Pixel Scape's -1..1 box
  for (const c of sc.characters || []) {
    const { json: O, bin } = open(c.glb); view(bin); const at = J.bufferViews.pop().byteOffset, off = {};
    for (const k of ["bufferViews", "accessors", "samplers", "images", "textures", "materials", "meshes", "skins", "nodes"]) { J[k] = J[k] || []; off[k] = J[k].length; }
    const add = (k, fn) => (O[k] || []).forEach((x) => { x = JSON.parse(JSON.stringify(x)); fn(x); J[k].push(x); }), up = (o, key, k) => { if (o && o[key] != null) o[key] += off[k]; };
    add("bufferViews", (v) => { v.buffer = 0; v.byteOffset = (v.byteOffset || 0) + at; });
    add("accessors", (a) => { up(a, "bufferView", "bufferViews"); if (a.sparse) { up(a.sparse.indices, "bufferView", "bufferViews"); up(a.sparse.values, "bufferView", "bufferViews"); } });
    add("samplers", () => {}); add("images", (i) => up(i, "bufferView", "bufferViews")); add("textures", (t) => { up(t, "sampler", "samplers"); up(t, "source", "images"); Object.entries(t.extensions || {}).forEach(([k, e]) => { up(e, "source", "images"); used.add(k); }); });
    const deep = (o) => { for (const k in o) { const v = o[k]; if (!v || typeof v !== "object") continue; if (/Texture$/.test(k) && Number.isInteger(v.index)) v.index += off.textures; if (k === "extensions") Object.keys(v).forEach((e) => { if (/^KHR_/.test(e)) used.add(e); else delete v[e]; }); deep(v); } };
    add("materials", deep);
    add("meshes", (m) => m.primitives.forEach((p) => { for (const k in p.attributes) p.attributes[k] += off.accessors; (p.targets || []).forEach((t) => { for (const k in t) t[k] += off.accessors; }); up(p, "indices", "accessors"); up(p, "material", "materials"); delete p.extensions; }));
    add("skins", (s) => { up(s, "inverseBindMatrices", "accessors"); up(s, "skeleton", "nodes"); s.joints = s.joints.map((j) => j + off.nodes); });
    add("nodes", (n) => { up(n, "mesh", "meshes"); up(n, "skin", "skins"); if (n.children) n.children = n.children.map((k) => k + off.nodes); delete n.camera; delete n.extensions; });
    const roots = O.scenes[O.scene || 0].nodes.map((k) => k + off.nodes), k = 1 / c.half, fit = node({ name: c.name + " size", t: c.centre.map((v) => -v * k), s: [k, k, k] }, { children: roots.concat(worn(c.wear, c.wear ? off.skins + c.wear.of : 0)) }), n = node(c, { children: [fit] }); top.push(n); nodes.set(c, n); people.set(c, { off: off.nodes, fit });
  }

  // movement
  const channel = (A, n, path, times, v, w, eps) => { const k = thin(times, v, w, eps), t = acc(k.T, "SCALAR", 1, range(k.T, 1)), key = Array.from(k.T).join(); A.times = A.times || new Map(); const had = A.times.get(key); let input = t; if (had != null) { J.accessors.pop(); J.bufferViews.pop(); const p = parts.pop(); size -= p.length; input = had; } else A.times.set(key, t); A.samplers.push({ input, output: acc(k.V, w === 4 ? "VEC4" : "VEC3", w), interpolation: "LINEAR" }); A.channels.push({ sampler: A.samplers.length - 1, target: { node: n, path } }); };
  const done = (A) => { delete A.times; if (A.channels.length) J.animations.push(A); }, still = (v, w) => { for (let i = w; i < v.length; i++) if (Math.abs(v[i] - v[i % w]) > 1e-6) return false; return true; };
  const bones = (A, c, clip) => { const p = people.get(c); for (const b of clip.bones) { const n = p.off + b.node, N = J.nodes[n]; if (N.matrix) { delete N.matrix; N.translation = Array.from(b.t.slice(0, 3)); N.rotation = Array.from(b.q.slice(0, 4)); N.scale = Array.from(b.s); } channel(A, n, "rotation", clip.times, b.q, 4, 2e-4); if (!still(b.t, 3) || !near(Array.from(b.t.slice(0, 3)), N.translation || [0, 0, 0])) channel(A, n, "translation", clip.times, b.t, 3, 1e-4); } };
  if (sc.frames > 1) {
    const times = Float64Array.from({ length: sc.frames }, (_, i) => i / sc.fps), A = { name: "Motion", samplers: [], channels: [] };
    for (const [x, n] of nodes) { const a = x.anim; if (!a) continue; if (a.t) channel(A, n, "translation", times, a.t, 3, 1e-4); if (a.q) channel(A, n, "rotation", times, a.q, 4, 1e-4); if (a.s) channel(A, n, "scale", times, a.s.map((v, i) => v * (x.s ? x.s[i % 3] : 1)), 3, 1e-4); } done(A);
    const B = { name: "Characters", samplers: [], channels: [] }; for (const c of people.keys()) if (c.clip) bones(B, c, c.clip); done(B);
  }
  for (const c of sc.clips || []) { const A = { name: c.name, samplers: [], channels: [] }; bones(A, c.character, c); if (c.extras) A.extras = { pixelScape: c.extras }; done(A); }

  if (sc.env) J.scenes[0].extras = { pixelScape: sc.env }; if (used.size) J.extensionsUsed = [...used];
  for (const k of Object.keys(J)) if (Array.isArray(J[k]) && !J[k].length) delete J[k];
  if (size) J.buffers = [{ byteLength: size }];
  let js = new TextEncoder().encode(JSON.stringify(J)); const pad = (4 - js.length % 4) % 4, tail = (4 - size % 4) % 4, total = 12 + 8 + js.length + pad + (size ? 8 + size + tail : 0); if (total > 0xffffffff) throw new Error("This scene is too large for a .glb file (4 GB).");
  const out = new Uint8Array(total), d = new DataView(out.buffer); d.setUint32(0, 0x46546c67, true); d.setUint32(4, 2, true); d.setUint32(8, total, true); d.setUint32(12, js.length + pad, true); d.setUint32(16, 0x4e4f534a, true); out.set(js, 20); out.fill(32, 20 + js.length, 20 + js.length + pad);
  if (size) { let p = 20 + js.length + pad; d.setUint32(p, size + tail, true); d.setUint32(p + 4, 0x004e4942, true); p += 8; for (const u of parts) { out.set(u, p); p += u.length; } } return out;
}
// a character's moves as bone keys. strips: see motion.js; the travel of a walk is given back per frame, for the node that carries it
function bake(c, strips, length, fps) {
  const n = Math.max(2, Math.round(length * fps) + 1), times = Float64Array.from({ length: n }, (_, i) => i / fps), travel = new Float64Array(n), side = new Float64Array(n); let list = null;
  for (let f = 0; f < n; f++) {
    const r = c.bonesAt(strips, times[f]); travel[f] = (r.travel.z == null ? r.travel : r.travel.z) / c.half; side[f] = (r.travel.x || 0) / c.half; if (!list) list = r.bones.map((b) => ({ node: b.node, t: new Float64Array(n * 3), q: new Float64Array(n * 4), s: [1, 1, 1] }));
    r.bones.forEach((b, i) => { const L = trs(b.parent ? times4(inverse(b.parent), b.m) : b.m), o = list[i]; o.t.set(L.t, f * 3); let d = 0; if (f) for (let k = 0; k < 4; k++) d += L.q[k] * o.q[(f - 1) * 4 + k]; o.q.set(d < 0 ? L.q.map((v) => -v) : L.q, f * 4); o.s = L.s; });
  }
  return { times, bones: list, travel, side };
}
// a move made to repeat without a jump: baked a little too long, its end fades into its beginning
function round(k, length) {
  const n = k.times.findIndex((t) => t >= length - 1e-6) + 1, over = k.times.length - n; if (n < 2) return k;
  for (const b of k.bones) for (let f = 0; f < Math.min(over, n - 1); f++) { const u = (f + 1) / (over + 1), g = n - 1 + f; for (let c = 0; c < 3; c++) b.t[f * 3 + c] = b.t[g * 3 + c] * (1 - u) + b.t[f * 3 + c] * u; let d = 0, l = 0; const q = [0, 0, 0, 0]; for (let c = 0; c < 4; c++) d += b.q[f * 4 + c] * b.q[g * 4 + c]; for (let c = 0; c < 4; c++) { q[c] = b.q[g * 4 + c] * (1 - u) + (d < 0 ? -1 : 1) * b.q[f * 4 + c] * u; l += q[c] * q[c]; } for (let c = 0; c < 4; c++) b.q[f * 4 + c] = q[c] / Math.sqrt(l); }
  for (const b of k.bones) { b.t.copyWithin((n - 1) * 3, 0, 3); b.q.copyWithin((n - 1) * 4, 0, 4); }
  return { times: k.times.slice(0, n), bones: k.bones.map((b) => Object.assign({}, b, { t: b.t.slice(0, n * 3), q: b.q.slice(0, n * 4) })), travel: k.travel.slice(0, n), side: k.side.slice(0, n) };
}
const times4 = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function inverse(m) {   // of a matrix that moves, turns and scales
  const [a, b, c, , d, e, f, , g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = 1 / (a * A + b * B + c * C || 1e-12), r = [A * D, (c * h - b * i) * D, (b * f - c * e) * D, 0, B * D, (a * i - c * g) * D, (c * d - a * f) * D, 0, C * D, (b * g - a * h) * D, (a * e - b * d) * D, 0, 0, 0, 0, 1];
  for (let k = 0; k < 3; k++) r[12 + k] = -(r[k] * m[12] + r[4 + k] * m[13] + r[8 + k] * m[14]); return r;
}
function trs(m) {
  const s = [0, 4, 8].map((k) => Math.hypot(m[k], m[k + 1], m[k + 2]) || 1), R = (r, c) => m[c * 4 + r] / s[c], w = R(0, 0) + R(1, 1) + R(2, 2); let q;
  if (w > 0) { const k = 0.5 / Math.sqrt(w + 1); q = [(R(2, 1) - R(1, 2)) * k, (R(0, 2) - R(2, 0)) * k, (R(1, 0) - R(0, 1)) * k, 0.25 / k]; }
  else { const i = R(0, 0) > R(1, 1) && R(0, 0) > R(2, 2) ? 0 : R(1, 1) > R(2, 2) ? 1 : 2, j = (i + 1) % 3, l = (i + 2) % 3, k = 2 * Math.sqrt(Math.max(1e-12, 1 + R(i, i) - R(j, j) - R(l, l))); q = [0, 0, 0, (R(l, j) - R(j, l)) / k]; q[i] = k / 4; q[j] = (R(j, i) + R(i, j)) / k; q[l] = (R(l, i) + R(i, l)) / k; }
  const n = Math.hypot(...q); return { t: [m[12], m[13], m[14]], q: q.map((v) => v / n), s };
}
module.exports = { glb, open, bake, round, trs, unique: X.unique };
