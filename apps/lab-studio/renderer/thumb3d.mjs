// Pictures for Home: a character from its .glb, a material on a ball. One small renderer, one picture at a time; home.js keeps the results.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const W = 640, H = 400;
let r = null, room = null;
function setup() {
  if (r) return; r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, H, false); r.setClearColor(0, 0); r.toneMapping = THREE.ACESFilmicToneMapping;
  const pm = new THREE.PMREMGenerator(r); room = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
}
function shoot(o, centre, radius, yaw) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, W / H, radius / 50, radius * 50), a = yaw * Math.PI / 180, d = radius / Math.sin(14 * Math.PI / 180);
  scene.environment = room; scene.environmentIntensity = 0.55; scene.add(o);
  const light = (hex, k, x, y, z) => { const l = new THREE.DirectionalLight(hex, k); l.position.set(centre.x + x * radius, centre.y + y * radius, centre.z + z * radius); l.target.position.copy(centre); scene.add(l, l.target); };
  light(0xfff1dc, 2.6, 3, 4, 4); light(0xff5c8a, 3, -4, 1, -3); light(0xffd23f, 1.6, 4, 2, -4);   // key, and a rim in each of the app's colours
  cam.position.set(centre.x + Math.sin(a) * d, centre.y + radius * 0.25, centre.z + Math.cos(a) * d); cam.lookAt(centre); r.render(scene, cam);
  const url = r.domElement.toDataURL("image/webp", 0.9);
  scene.traverse((x) => { if (x.geometry) x.geometry.dispose(); for (const m of [].concat(x.material || [])) { for (const v of Object.values(m)) if (v && v.isTexture) v.dispose(); m.dispose(); } });
  return url;
}
async function model(bytes) {
  setup(); const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), g = await new Promise((ok, no) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(buf, "", ok, no));
  const clip = g.animations[0]; if (clip) { const m = new THREE.AnimationMixer(g.scene); m.clipAction(clip).play(); m.setTime(clip.duration * 0.2); }
  g.scene.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(g.scene), size = box.getSize(new THREE.Vector3());
  return shoot(g.scene, box.getCenter(new THREE.Vector3()), Math.max(size.y, size.x * H / W, size.z * H / W) / 2 * 1.12, 28);
}
// maps: { colour, normal, rough, metal } as file addresses, any may be missing
async function material(maps) {
  setup(); const load = new THREE.TextureLoader(), t = {};
  for (const k of ["colour", "normal", "rough", "metal"]) if (maps[k]) { const x = t[k] = await load.loadAsync(maps[k]); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(2, 1); x.anisotropy = 4; if (k === "colour") x.colorSpace = THREE.SRGBColorSpace; }
  const m = new THREE.MeshStandardMaterial({ map: t.colour || null, normalMap: t.normal || null, roughnessMap: t.rough || null, metalnessMap: t.metal || null, roughness: t.rough ? 1 : 0.7, metalness: t.metal ? 1 : 0 });
  return shoot(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), m), new THREE.Vector3(), 1.12, 0);
}
window.LabThumb = { model, material };
window.dispatchEvent(new Event("labthumb-ready"));
