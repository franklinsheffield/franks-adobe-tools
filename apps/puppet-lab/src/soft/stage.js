// Lights and camera for soft puppets. Works with a clear background (for OBS and Cast Spells) or a small set for clips.
import * as THREE from "/renderer/vendor/three/three.module.min.js";
import { Flat } from "./flat.js";

/** Soft boxes in a dark room: what the glossy eyes reflect, and the fill light. */
function room(renderer, key, a, b) {
  const s = new THREE.Scene(), box = (x, y, z, w, h, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.17, 0.16, 0.2), side: THREE.BackSide }))); box(-5, 6, 7, 5, 4, key, 9); box(8, 2, 4, 2, 7, "#ffffff", 2.2); box(-9, 1, -4, 3, 9, a, 5); box(9, 2, -5, 3, 9, b, 5); box(0, 10, 0, 9, 6, "#ffffff", 1.6);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
}
const FAR = Math.tan((12 * Math.PI) / 180) / Math.tan((3.5 * Math.PI) / 180);
export class Stage {
  constructor(canvas, { alpha = true, shadow = 2048, key = "#fff1dc", rimA = "#b45cff", rimB = "#baff29", power = 1, room: soft = 1, preserve = false } = {}) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, alpha, antialias: true, preserveDrawingBuffer: preserve })); r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene(); this.scene.environment = room(r, key, rimA, rimB); this.scene.environmentIntensity = 0.75 * soft; this.camera = new THREE.PerspectiveCamera(24, 1, 0.5, 80); this.look([0, -0.6, 0], 11.5);
    const L = (this.key = new THREE.DirectionalLight(key, 3.0 * power)); L.position.set(-4.5, 6.5, 8); L.castShadow = true; L.shadow.mapSize.set(shadow, shadow); Object.assign(L.shadow.camera, { left: -5, right: 5, top: 5, bottom: -6, near: 1, far: 26 }); L.shadow.radius = 5; L.shadow.bias = -0.0006; L.shadow.normalBias = 0.03;
    const rim = (c, x, k) => { const q = new THREE.DirectionalLight(c, k); q.position.set(x, 3.5, -6); return q; }; this.rims = [rim(rimA, -6, 2.6), rim(rimB, 6, 2.0)]; this.scene.add(L, ...this.rims, new THREE.HemisphereLight("#cfd6ff", "#2a1c2c", 0.35));
  }
  /** 2D or 3D. In 2D the camera stands far back with a long lens, so nothing looks nearer than the rest. */
  flat(on) { on = !!on; if (on === this.isFlat) return; this.isFlat = on; if (on) this.paper ??= new Flat(this.renderer); const c = this.camera; c.fov = on ? 7 : 24; c.near = on ? 8 : 0.5; c.far = on ? 160 : 80; c.updateProjectionMatrix(); this.look(...this.seen); }
  look(at, dist, side = 0, up = 0.05) { this.seen = [at, dist, side, up]; if (this.isFlat) { dist *= FAR; up *= 0.4; side *= 0.5; } this.dist = dist; this.camera.position.set(at[0] + Math.sin(side) * dist, at[1] + Math.sin(up) * dist, at[2] + Math.cos(side) * Math.cos(up) * dist); this.camera.lookAt(...at); }
  size(w, h, ratio = 1) { this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  /** beat: in 2D, a number that changes when the next drawing is due. */
  draw(beat = 0) { if (this.isFlat) this.paper.draw(this.scene, this.camera, this.dist, beat, this.fine ?? 2); else this.renderer.render(this.scene, this.camera); }
  dispose() { this.paper?.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
