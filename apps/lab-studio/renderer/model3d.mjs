// Pixel Lab 3D: GLB / glTF model -> turntable frames (transparent RGBA) for the pixel pipeline.
// Loaded as a module (index.html import map) and exposed as window.PX3D for app.js.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";   // 2.0: meshopt-compressed GLBs (Kenney, Quaternius packs)

const CAMERAS = {
  side: { elev: 0, yaw: 0, name: "Side" },
  "three-quarter": { elev: 20, yaw: 0, name: "Three-quarter" },
  iso: { elev: 30, yaw: 45, name: "Isometric (2:1)" },
  top: { elev: 89.9, yaw: 0, name: "Top-down" }
};
let renderer = null, model = null;

function gl(size) {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  renderer.setPixelRatio(1); renderer.setSize(size, size, false);
  return renderer;
}

// parse a .glb / .gltf (embedded) file; returns { clips: [names], triangles }
async function load(bytes) {
  const buf = bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes;
  const gltf = await new Promise((res, rej) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(buf, "", res, rej));
  const root = gltf.scene;
  // centre on x/z, stand on y = 0, measure once at rest so every frame and direction uses the same framing
  const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3());
  root.position.set(-c.x, -box.min.y, -c.z);
  const pivot = new THREE.Group(); pivot.add(root);
  const sphere = new THREE.Box3().setFromObject(pivot).getBoundingSphere(new THREE.Sphere());
  let tris = 0; root.traverse((o) => { if (o.isMesh) { const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; o.frustumCulled = false; } });
  model = { pivot, root, sphere, clips: gltf.animations || [], originals: new Map() };
  root.traverse((o) => { if (o.isMesh) model.originals.set(o, o.material); });
  return { clips: model.clips.map((a) => a.name || "Clip"), triangles: Math.round(tris), size: sphere.radius };
}

function toonize(steps) {
  model.root.traverse((o) => {
    if (!o.isMesh) return;
    const orig = model.originals.get(o);
    if (!steps) { o.material = orig; return; }
    const g = new Uint8Array(steps); for (let i = 0; i < steps; i++) g[i] = Math.round(40 + 215 * i / Math.max(1, steps - 1));
    const grad = new THREE.DataTexture(g, steps, 1, THREE.RedFormat); grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
    const mk = (m) => new THREE.MeshToonMaterial({ color: m.color ? m.color.clone() : 0xffffff, map: m.map || null, gradientMap: grad, vertexColors: !!m.vertexColors, transparent: !!m.transparent, opacity: m.opacity == null ? 1 : m.opacity, alphaTest: m.alphaTest || 0, side: m.side });
    o.material = Array.isArray(orig) ? orig.map(mk) : mk(orig);
  });
}

// o: { size, directions, camera, light (deg), toon (0 = keep materials), clip (-1 = none), frames }
// returns frames in row order: direction 0 frames 0..n-1, direction 1 ...; each { w, h, c: 4, data, name }
async function render(o) {
  if (!model) throw new Error("Open a 3D model first");
  const size = Math.max(64, Math.min(2048, Math.round(o.size || 256))), r = gl(size), cam = CAMERAS[o.camera] || CAMERAS["three-quarter"];
  const scene = new THREE.Scene(); scene.add(model.pivot);
  scene.add(new THREE.AmbientLight(0xffffff, o.toon ? 0.55 : 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, o.toon ? 2.2 : 2.6), la = (o.light == null ? 45 : o.light) * Math.PI / 180;
  scene.add(sun);
  toonize(o.toon || 0);
  const R = model.sphere.radius * 1.08, ctr = model.sphere.center;
  const camera = new THREE.OrthographicCamera(-R, R, R, -R, 0.01, R * 20);
  const dirs = Math.max(1, o.directions || 1), clip = model.clips[o.clip], frames = clip ? Math.max(1, o.frames || 1) : 1;
  const mixer = clip ? new THREE.AnimationMixer(model.root) : null;
  if (mixer) mixer.clipAction(clip).play();
  const c2 = document.createElement("canvas"); c2.width = c2.height = size; const g2 = c2.getContext("2d", { willReadFrequently: true });
  const out = [], el = cam.elev * Math.PI / 180;
  for (let d = 0; d < dirs; d++) {
    const az = (cam.yaw + d * 360 / dirs) * Math.PI / 180;
    camera.position.set(ctr.x + Math.sin(az) * Math.cos(el) * R * 6, ctr.y + Math.sin(el) * R * 6, ctr.z + Math.cos(az) * Math.cos(el) * R * 6);
    camera.up.set(0, 1, 0); if (cam.elev > 89) camera.up.set(-Math.sin(az), 0, -Math.cos(az));
    camera.lookAt(ctr); camera.updateProjectionMatrix();
    // light keeps its angle relative to the camera, so every direction reads the same
    sun.position.set(camera.position.x + Math.cos(az + la) * R * 4, camera.position.y + R * 5, camera.position.z - Math.sin(az + la) * R * 4);
    for (let f = 0; f < frames; f++) {
      if (mixer) { mixer.setTime(clip.duration * f / frames); model.root.updateMatrixWorld(true); }
      r.render(scene, camera);
      g2.clearRect(0, 0, size, size); g2.drawImage(r.domElement, 0, 0);
      const id = g2.getImageData(0, 0, size, size);
      out.push({ w: size, h: size, c: 4, data: new Uint8Array(id.data.buffer), name: "dir" + String(Math.round(d * 360 / dirs)).padStart(3, "0") + (frames > 1 ? "_f" + String(f).padStart(2, "0") : "") });
    }
  }
  if (mixer) { mixer.stopAllAction(); mixer.uncacheRoot(model.root); }
  scene.remove(model.pivot);
  return out;
}

window.PX3D = { load, render, CAMERAS, loaded: () => !!model };
window.dispatchEvent(new Event("px3d-ready"));
