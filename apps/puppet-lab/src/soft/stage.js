// Lights and camera for soft puppets. Works with a clear background (for OBS and Cast Spells) or a small set for clips.
import * as THREE from "/renderer/vendor/three/three.module.min.js";

/** Soft boxes in a dark room: what the glossy eyes reflect, and the fill light. */
function room(renderer, key, a, b) {
  const s = new THREE.Scene(), box = (x, y, z, w, h, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.17, 0.16, 0.2), side: THREE.BackSide }))); box(-5, 6, 7, 5, 4, key, 9); box(8, 2, 4, 2, 7, "#ffffff", 2.2); box(-9, 1, -4, 3, 9, a, 5); box(9, 2, -5, 3, 9, b, 5); box(0, 10, 0, 9, 6, "#ffffff", 1.6);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
}
export class Stage {
  constructor(canvas, { alpha = true, shadow = 2048, key = "#fff1dc", rimA = "#b45cff", rimB = "#baff29", preserve = false } = {}) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, alpha, antialias: true, preserveDrawingBuffer: preserve })); r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene(); this.scene.environment = room(r, key, rimA, rimB); this.scene.environmentIntensity = 0.75; this.camera = new THREE.PerspectiveCamera(24, 1, 0.5, 80); this.look([0, -0.6, 0], 11.5);
    const L = (this.key = new THREE.DirectionalLight(key, 3.0)); L.position.set(-4.5, 6.5, 8); L.castShadow = true; L.shadow.mapSize.set(shadow, shadow); Object.assign(L.shadow.camera, { left: -5, right: 5, top: 5, bottom: -6, near: 1, far: 26 }); L.shadow.radius = 5; L.shadow.bias = -0.0006; L.shadow.normalBias = 0.03;
    const rim = (c, x, k) => { const q = new THREE.DirectionalLight(c, k); q.position.set(x, 3.5, -6); return q; }; this.rims = [rim(rimA, -6, 2.6), rim(rimB, 6, 2.0)]; this.scene.add(L, ...this.rims, new THREE.HemisphereLight("#cfd6ff", "#2a1c2c", 0.35));
  }
  look(at, dist, side = 0, up = 0.05) { this.camera.position.set(at[0] + Math.sin(side) * dist, at[1] + Math.sin(up) * dist, at[2] + Math.cos(side) * Math.cos(up) * dist); this.camera.lookAt(...at); }
  size(w, h, ratio = 1) { this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  draw() { this.renderer.render(this.scene, this.camera); }
}
