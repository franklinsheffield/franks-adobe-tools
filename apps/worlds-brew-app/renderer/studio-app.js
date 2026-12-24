// Pixel Scape app: studio file formats, the part the window talks to. Loaded only when used.
//   exportScene(scene, "x.glb" | "x.usdz" | "x.usda" | "x.fbx", opt, hooks)   -> [{ name, bytes }] to write next to each other
//   importStudio("x.fbx" | "x.usd" ..., buffer, folder, { join })   -> { models: [{ name: "Chair.glb", buf, at: { x, y, z, s } }], notes }
//        one model per object in the file (join = all in one). Give name + buf to the app's normal model import, then copy `at`
//        onto the new object: it lands where it was in the file, at its real size in metres
//   renderEXR(scene, cam, W, H, { engine, quality, samples }, hooks) -> { bytes, res }, or null when cancelled
import * as THREE from "three";
const req = window.require, LENS = req("../engine/lens.js");
export const EXPORTS = [{ name: "GLB for games and the web (.glb)", extensions: ["glb"] }, { name: "USD, one file (.usdz)", extensions: ["usdz"] }, { name: "USD text with a pictures folder (.usda)", extensions: ["usda"] }, { name: "FBX (.fbx)", extensions: ["fbx"] }], IMPORTS = ["fbx", "usd", "usda", "usdc", "usdz"];
// the file readers come from a newer Three.js, which can put downloads in order of importance. Nothing is downloaded here, so that is a no-op
for (const k of ["setPriority", "setCache"]) if (!THREE.Loader.prototype[k]) THREE.Loader.prototype[k] = function () { return this; };
const extOf = (f) => String(f).split(".").pop().toLowerCase(), baseOf = (f) => String(f).split(/[\\/]/).pop().replace(/\.\w+$/, "");

export async function exportScene(data, file, opt, hooks) {
  const ext = extOf(file), base = baseOf(file); if (!["glb", "usdz", "usda", "fbx"].includes(ext)) throw new Error("Pixel Scape saves scenes as .glb, .usdz, .usda or .fbx");
  const sc = await (await import("./studioscene.js")).buildScene(data, data.cam, Object.assign({}, opt, ext === "fbx" ? { sky: false, repeat: false } : ext === "glb" ? Object.assign({ mountains: 256 }, opt, { gltf: true }) : null), hooks); if (!sc) return null; if (hooks && hooks.scene) hooks.scene(sc);
  hooks && hooks.status && hooks.status("Writing ." + ext + "..."); await new Promise((r) => setTimeout(r, 0));
  if (ext === "fbx") return [{ name: base + ".fbx", bytes: req("../engine/fbx.js").fbx(sc) }];
  if (ext === "glb") return [{ name: base + ".glb", bytes: window.require("../engine/glb.js").glb(sc) }];
  const U = req("../engine/usd.js"); if (ext === "usdz") return [{ name: base + ".usdz", bytes: U.usdz(sc) }];
  const dir = base.replace(/[^\w\-]+/g, "_") + "_textures/"; return [{ name: base + ".usda", bytes: new TextEncoder().encode(U.usda(sc, { dir })) }].concat(sc.pictures.map((p) => ({ name: dir + p.name, bytes: p.bytes })));
}

// FBX / USD -> .glb files in memory, so colours, pictures, sizes and placing work exactly like any other imported model
export async function importStudio(file, buf, folder, opt) {
  opt = opt || {};
  const ext = extOf(file), { FBXLoader, USDLoader, GLTFExporter } = await import("./vendor/studio-loaders.js"), man = new THREE.LoadingManager(), missing = new Set(), notes = [];
  if (!IMPORTS.includes(ext)) throw new Error("Not an FBX or USD file");
  const fs = folder ? req("fs") : null, path = folder ? req("path") : null, blobs = [];
  // pictures kept next to the model: look beside it and in the usual sub-folders, by file name only
  man.setURLModifier((url) => { if (/^(blob:|data:)/.test(url)) return url; const n = decodeURIComponent(url).split(/[\\/]/).pop();
    if (fs) for (const d of ["", "textures", "Textures", "tex", "maps", "images", baseOf(file) + ".fbm", baseOf(file) + "_textures"]) { const p = path.join(folder, d, n); if (n && fs.existsSync(p) && fs.statSync(p).isFile()) { const u = URL.createObjectURL(new Blob([fs.readFileSync(p)])); blobs.push(u); return u; } }
    missing.add(n); return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII="; });
  let busy = false, done; const loaded = new Promise((r) => { done = r; }); man.onStart = () => { busy = true; }; man.onLoad = () => { busy = false; done(); };
  let root; try { root = ext === "fbx" ? new FBXLoader(man).parse(buf, "") : new USDLoader(man).parse(buf, ""); } catch (e) { throw new Error("Could not read " + file + ": " + (e.message || e)); }
  await new Promise((r) => setTimeout(r, 0)); if (busy) await Promise.race([loaded, new Promise((r) => setTimeout(r, 20000))]);
  let meshes = 0; const drop = [];
  root.traverse((o) => {
    if (o.isLight || o.isCamera || o.isLine || o.isPoints || o.isBone) { if (!o.children.length) drop.push(o); return; } if (!o.isMesh) return; meshes++; if (!o.geometry.getAttribute("normal")) o.geometry.computeVertexNormals();
    const fix = (m) => { const map = m.map, im = map && map.image, ok = im && (im.width || im.videoWidth) > 0 && im.complete !== false, k = new THREE.MeshStandardMaterial({ name: m.name, color: m.color ? m.color.clone() : 0xffffff, map: ok ? map : null, roughness: m.roughness == null ? 0.6 : m.roughness, metalness: m.metalness || 0, vertexColors: !!m.vertexColors, side: THREE.DoubleSide }); if (ok) map.colorSpace = THREE.SRGBColorSpace; return k; };
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
  });
  drop.forEach((o) => o.removeFromParent()); if (!meshes) throw new Error("No models found in " + file);
  if (ext === "fbx") root.scale.multiplyScalar((root.userData.unitScaleFactor || 1) / 100);   // FBX counts in centimetres, Pixel Scape in metres
  root.updateMatrixWorld(true); if (missing.size) notes.push(missing.size + (missing.size === 1 ? " picture was" : " pictures were") + " not found next to the file: " + [...missing].slice(0, 3).join(", "));
  const glb = (o) => new GLTFExporter().parseAsync(o, { binary: true, onlyVisible: true }), models = [];
  try {
    const list = opt.join ? [] : pieces(root);
    if (list.length < 2 || list.length > MOST) { if (list.length > MOST) notes.push("The file has " + list.length + " parts, so it came in as one model"); models.push(Object.assign({ name: baseOf(file) + ".glb", buf: await glb(root) }, fit(new THREE.Box3().setFromObject(root, true)))); }
    else for (const m of list) models.push(Object.assign({ name: m.name + ".glb", buf: await glb(m) }, fit(new THREE.Box3().setFromObject(m, true))));
    return { models, notes };
  } finally { blobs.forEach((u) => URL.revokeObjectURL(u)); }
}
const MOST = 150;
// where the model reader's -1..1 box has to go so the part ends up where it was in the file
function fit(box) { const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()); return { at: { x: c.x, y: c.y, z: c.z, s: Math.max(s.x, s.y, s.z) / 2 || 1 } }; }
// one mesh per object and material, in world space: each keeps its own picture (a Pixel Scape model holds one)
function pieces(root) {
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return; const g = o.geometry, mats = Array.isArray(o.material) ? o.material : [o.material], groups = mats.length > 1 && g.groups.length ? g.groups : [{ start: 0, count: Infinity, materialIndex: 0 }], by = new Map(), I = g.index, total = I ? I.count : g.getAttribute("position").count, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    for (const q of groups) { const L = by.get(q.materialIndex) || []; for (let i = q.start; i < Math.min(total, q.start + q.count); i++) L.push(I ? I.getX(i) : i); by.set(q.materialIndex, L); }
    const flip = o.matrixWorld.determinant() < 0, base = o.name || (o.parent && o.parent.name) || "Model";
    for (const [mi, L] of by) {
      if (!L.length) continue; const at = new Map(), used = [], idx = new Uint32Array(L.length); L.forEach((k, i) => { let j = at.get(k); if (j == null) { j = used.length; at.set(k, j); used.push(k); } idx[i] = j; });
      if (flip) for (let i = 0; i + 2 < idx.length; i += 3) { const a = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = a; }   // mirrored objects: keep the outside outside
      const P = new Float32Array(used.length * 3), N = new Float32Array(used.length * 3), ng = new THREE.BufferGeometry(), nA = g.getAttribute("normal"), uA = g.getAttribute("uv"), cA = g.getAttribute("color");
      used.forEach((k, j) => { o.getVertexPosition(k, v); v.applyMatrix4(o.matrixWorld).toArray(P, j * 3); v.fromBufferAttribute(nA, k).applyMatrix3(nm).normalize().toArray(N, j * 3); });
      ng.setAttribute("position", new THREE.BufferAttribute(P, 3)); ng.setAttribute("normal", new THREE.BufferAttribute(N, 3)); ng.setIndex(new THREE.BufferAttribute(idx, 1));
      if (uA) { const U = new Float32Array(used.length * 2); used.forEach((k, j) => { U[j * 2] = uA.getX(k); U[j * 2 + 1] = uA.getY(k); }); ng.setAttribute("uv", new THREE.BufferAttribute(U, 2)); }
      if (cA) { const C = new Float32Array(used.length * 3); used.forEach((k, j) => { C[j * 3] = cA.getX(k); C[j * 3 + 1] = cA.getY(k); C[j * 3 + 2] = cA.getZ(k); }); ng.setAttribute("color", new THREE.BufferAttribute(C, 3)); }
      const m = new THREE.Mesh(ng, mats[mi] || mats[0]); m.name = by.size > 1 ? base + " " + ((mats[mi] && mats[mi].name) || mi + 1) : base; out.push(m);
    }
  });
  return out;
}

// a render -> EXR: linear light with the exposure dial in it but no film look, depth, mattes, and one Cryptomatte entry per object
export async function packEXR(data, res) {
  const E = req("../engine/exr.js"), { objectNames } = await import("./studioscene.js"), N = res.w * res.h, names = objectNames(data), list = data.objs.filter((o) => o.type !== "light").map((o) => names.get(o)).concat("Ground", "Water");
  const k = LENS.exposure(data), rgb = k === 1 ? res.linear : res.linear.map((v, i) => (i % 4 === 3 ? v : v * k)), C = res.cover, matte = new Float32Array(N * 3);
  for (let p = 0; p < N; p++) { let a = 0, b = 0; for (let i = p * C.ranks; i < (p + 1) * C.ranks; i++) if (C.ids[i] >= 0) { if (C.ids[i] < C.objects) a += C.amount[i]; else b += C.amount[i]; } matte[p * 3] = Math.min(1, a); matte[p * 3 + 1] = Math.min(1, b); matte[p * 3 + 2] = Math.max(0, 1 - a - b); }
  const crypto = E.cryptomatte("CryptoObject", list, C), ch = ["R", "G", "B", "A"].map((name, off) => ({ name, type: "half", data: rgb, step: 4, off })).concat({ name: "Z", type: "float", data: res.z }, ["objects", "ground", "sky"].map((s, off) => ({ name: "matte." + s, type: "half", data: matte, step: 3, off })), crypto.channels);
  return E.encode(res.w, res.h, ch, Object.assign({ software: "Pixel Scape" }, crypto.attrs));
}
export async function renderEXR(data, cam, W, H, opt, hooks) {
  opt = opt || {}; if (opt.engine === "ray") throw new Error("The ray tracer has no linear light to save. Pick GPU or Cinema for EXR.");
  const o = { quality: opt.quality, samples: opt.samples, t: opt.t, passes: true, linear: true }, res = opt.engine === "cinema" ? await (await import("./cinema.js")).renderCinema(data, cam, W, H, o, hooks) : await (await import("./gpurender.js")).renderGPU(data, cam, W, H, o, hooks);
  if (!res) return null; hooks && hooks.status && hooks.status("Writing .exr..."); await new Promise((r) => setTimeout(r, 0)); return { bytes: await packEXR(data, res), res };
}
