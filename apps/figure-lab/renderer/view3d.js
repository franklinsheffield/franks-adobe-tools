// Figure Lab 3D viewport: the rigged figure, its looks (solid, glow wire, bones, hidden line), joint handles,
// onion-skin ghosts and puppet dragging. Pure three.js; the rig maths lives in ../src.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export class Viewport {
  constructor(el) {
    this.el = el;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // studio light: soft image-based fill, a shadow-casting key, filmic tone mapping that keeps colours true
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x000000);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100); this.camera.position.set(1.2, 1.25, 3.6);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.8, 0); this.controls.enableDamping = true; this.controls.update();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.55;
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x101418, 0.55));
    const key = new THREE.DirectionalLight(0xfff4e8, 2.4); key.position.set(1.6, 3.2, 2.4); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = key.shadow.camera.bottom = -1.6; key.shadow.camera.right = key.shadow.camera.top = 1.6;
    key.shadow.camera.near = 0.5; key.shadow.camera.far = 9; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 4; this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fd8ff, 1.4); rim.position.set(-2, 1.8, -2.2); this.scene.add(rim);
    // a soft-edged stage disc that catches the figure's shadow
    const fade = document.createElement("canvas"); fade.width = fade.height = 256; const fg = fade.getContext("2d"), rg = fg.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, "#fff"); rg.addColorStop(0.55, "#bbb"); rg.addColorStop(1, "#000"); fg.fillStyle = rg; fg.fillRect(0, 0, 256, 256);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 96).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a4652, roughness: 0.92, metalness: 0, transparent: true, alphaMap: new THREE.CanvasTexture(fade), depthWrite: false }));
    this.floor.receiveShadow = true; this.floor.position.y = -0.001; this.scene.add(this.floor);
    const grid = new THREE.GridHelper(6, 24, 0x8fd8ff, 0xffffff); grid.material.transparent = true; grid.material.opacity = 0.13; this.scene.add(grid);
    this.grid = grid;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.9, 0.35, 0.02); this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.look = "solid"; this.wireColor = new THREE.Color(0x8fd8ff);
    this.overlay = new THREE.Group(); this.scene.add(this.overlay);
    this.ghosts = new THREE.Group(); this.scene.add(this.ghosts);
    this.showHandles = false; this.handles = []; this.onDrag = null; this.onDragEnd = null;
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    this.initPointer();
    const loop = () => { requestAnimationFrame(loop); if (this.tick) this.tick(); this.controls.update(); this.render(); };
    loop();
  }
  resize() {
    const w = Math.max(10, this.el.clientWidth), h = Math.max(10, this.el.clientHeight);
    this.renderer.setSize(w, h, false); this.renderer.domElement.style.width = w + "px"; this.renderer.domElement.style.height = h + "px";
    this.composer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  render() {
    this.updateOverlay();
    if (this.look === "glow") this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }

  // figure = { mesh: {pos,nrm,uv,idx}, skin: {joints,weights}|null, rig|null, texture: HTMLCanvasElement|null }
  setFigure(fig) {
    if (this.group) { this.scene.remove(this.group); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    this.fig = fig; const g = new THREE.BufferGeometry(), M = fig.mesh;
    g.setAttribute("position", new THREE.BufferAttribute(M.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(M.nrm, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(M.uv, 2));
    g.setIndex(new THREE.BufferAttribute(M.idx, 1));
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.tex = null;
    if (fig.texture) { this.tex = new THREE.CanvasTexture(fig.texture); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.flipY = false; this.tex.anisotropy = 4; }
    this.mats = {
      solid: new THREE.MeshStandardMaterial({ map: this.tex, color: this.tex ? 0xffffff : 0xb9c6d3, roughness: 0.62, metalness: 0 }),
      wire: new THREE.MeshBasicMaterial({ color: this.wireColor, wireframe: true, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }),
      core: new THREE.MeshBasicMaterial({ color: 0x000000, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
      ghost: new THREE.MeshBasicMaterial({ color: this.wireColor, wireframe: true, transparent: true, opacity: 0.09, depthWrite: false }),
      black: new THREE.MeshBasicMaterial({ color: 0x000000, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
      line: new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.8 })
    };
    this.bones = []; this.skeleton = null;
    if (fig.rig && fig.skin) {
      const R = fig.rig;
      R.joints.forEach((j) => { const b = new THREE.Bone(); b.name = j.name; this.bones.push(b); });
      R.joints.forEach((j, i) => {
        const b = this.bones[i];
        if (j.parent >= 0) { this.bones[j.parent].add(b); b.position.set(j.pos[0] - R.joints[j.parent].pos[0], j.pos[1] - R.joints[j.parent].pos[1], j.pos[2] - R.joints[j.parent].pos[2]); }
        else { b.position.set(...j.pos); this.rootBone = b; this.rootRest = new THREE.Vector3(...j.pos); }
      });
      g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(fig.skin.joints, 4));
      g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(fig.skin.weights, 4));
      this.skeleton = new THREE.Skeleton(this.bones);
    }
    const make = (mat) => {
      let m;
      if (this.skeleton) { m = new THREE.SkinnedMesh(g, mat); m.add(this.rootBone); m.bind(this.skeleton); }
      else m = new THREE.Mesh(g, mat);
      m.frustumCulled = false; return m;
    };
    // one skinned mesh per layer of the look, sharing geometry and skeleton
    this.meshMain = make(this.mats.solid); this.meshMain.castShadow = true; this.group.add(this.meshMain);
    this.meshOver = this.skeleton ? new THREE.SkinnedMesh(g, this.mats.line) : new THREE.Mesh(g, this.mats.line);
    if (this.skeleton) this.meshOver.bind(this.skeleton, this.meshMain.bindMatrix);
    this.meshOver.frustumCulled = false; this.group.add(this.meshOver);
    this.buildOverlay();
    this.setLook(this.look);
  }
  setLook(name, color) {
    this.look = name; if (color) { this.wireColor.set(color); }
    if (!this.mats) return;
    this.mats.wire.color.copy(this.wireColor); this.mats.ghost.color.copy(this.wireColor);
    const L = { solid: [this.mats.solid, null], glow: [this.mats.core, this.mats.wire], bones: [this.mats.ghost, null], hidden: [this.mats.black, this.mats.line] }[name] || [this.mats.solid, null];
    this.meshMain.material = L[0]; this.meshOver.visible = !!L[1]; if (L[1]) this.meshOver.material = L[1];
    this.skelLines && (this.skelLines.material.color.copy(name === "bones" || name === "glow" ? this.wireColor : new THREE.Color(0x5effc8)));
    this.skelLines && (this.skelLines.visible = this.showHandles || name === "bones");
    this.bloom.strength = name === "glow" ? 0.9 : 0;
    this.grid.material.opacity = name === "glow" ? 0.07 : 0.13;
    this.floor.visible = name === "solid"; if (this.meshMain) this.meshMain.castShadow = name === "solid";
  }
  // pose: { rot: {name: [x,y,z,w]}, root: [x,y,z] }
  applyPose(pose) {
    if (!this.skeleton) return;
    this.fig.rig.joints.forEach((j, i) => { const q = pose && pose.rot[j.name]; if (q) this.bones[i].quaternion.set(q[0], q[1], q[2], q[3]); else this.bones[i].quaternion.identity(); });
    const r = (pose && pose.root) || [0, 0, 0];
    this.rootBone.position.set(this.rootRest.x + r[0], this.rootRest.y + r[1], this.rootRest.z + r[2]);
  }
  buildOverlay() {
    this.overlay.clear(); this.handles = [];
    if (!this.skeleton) return;
    const R = this.fig.rig;
    const pairs = [];
    R.joints.forEach((j, i) => { if (j.parent >= 0) pairs.push([j.parent, i]); });
    (R.endPos || []).forEach((e, pi) => { if (e && R.chains[pi]) pairs.push([R.chains[pi][R.chains[pi].length - 1], "end" + pi]); });
    this.pairs = pairs;
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pairs.length * 6), 3));
    this.skelLines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x5effc8, depthTest: false, transparent: true }));
    this.skelLines.renderOrder = 10; this.overlay.add(this.skelLines);
    const dot = new THREE.SphereGeometry(0.018, 12, 8);
    const mk = (color) => { const m = new THREE.Mesh(dot, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true })); m.renderOrder = 11; this.overlay.add(m); return m; };
    R.joints.forEach((j, i) => this.handles.push({ joint: i, mesh: mk(j.parent < 0 ? 0xff7ac8 : 0x5effc8) }));
    (R.endPos || []).forEach((e, pi) => { if (e && R.chains[pi]) this.handles.push({ end: pi, joint: R.chains[pi][R.chains[pi].length - 1], mesh: mk(0x8fd8ff) }); });
  }
  // world position of a joint or of a part's end, for the current pose
  jointWorld(i) { const v = new THREE.Vector3(); this.bones[i].getWorldPosition(v); return v; }
  endWorld(pi) {
    const R = this.fig.rig, last = R.chains[pi][R.chains[pi].length - 1], e = R.endPos[pi], j = R.joints[last];
    const v = new THREE.Vector3(e[0] - j.pos[0], e[1] - j.pos[1], e[2] - j.pos[2]); this.bones[last].updateMatrixWorld(true);
    return v.applyMatrix4(this.bones[last].matrixWorld);
  }
  updateOverlay() {
    if (!this.skeleton || !this.skelLines) return;
    this.scene.updateMatrixWorld(true);
    const P = (k) => (typeof k === "string" ? this.endWorld(+k.slice(3)) : this.jointWorld(k));
    const a = this.skelLines.geometry.attributes.position;
    this.pairs.forEach(([p, c], n) => { const A = P(p), B = P(c); a.setXYZ(n * 2, A.x, A.y, A.z); a.setXYZ(n * 2 + 1, B.x, B.y, B.z); });
    a.needsUpdate = true;
    for (const h of this.handles) { h.mesh.visible = this.showHandles; h.mesh.position.copy(h.end !== undefined ? this.endWorld(h.end) : this.jointWorld(h.joint)); }
    this.skelLines.visible = this.showHandles || this.look === "bones";
  }
  // onion skin: arrays of joint world positions (from the core FK) drawn as faint skeletons
  setGhosts(list) {
    this.ghosts.clear();
    if (!list || !this.fig || !this.fig.rig) return;
    const R = this.fig.rig;
    list.forEach(({ pts, color, opacity }) => {
      const arr = []; R.joints.forEach((j, i) => { if (j.parent >= 0) arr.push(...pts[j.parent], ...pts[i]); });
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(arr), 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false })); l.renderOrder = 9; this.ghosts.add(l);
    });
  }
  initPointer() {
    const dom = this.renderer.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let drag = null;
    const toNDC = (e) => { const r = dom.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); return r; };
    dom.addEventListener("pointerdown", (e) => {
      if (!this.showHandles || !this.handles.length || e.button !== 0) return;
      const r = toNDC(e); let best = null, bd = 14;
      for (const h of this.handles) {
        const p = h.mesh.position.clone().project(this.camera), sx = (p.x + 1) / 2 * r.width, sy = (1 - p.y) / 2 * r.height;
        const d = Math.hypot(sx - (e.clientX - r.left), sy - (e.clientY - r.top)); if (d < bd) { bd = d; best = h; }
      }
      if (!best) return;
      e.stopPropagation(); e.preventDefault(); this.controls.enabled = false; dom.setPointerCapture(e.pointerId);
      const n = new THREE.Vector3(); this.camera.getWorldDirection(n);
      drag = { h: best, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, best.mesh.position.clone()), shift: e.shiftKey };
    }, true);
    dom.addEventListener("pointermove", (e) => {
      if (!drag) return; toNDC(e); ray.setFromCamera(ndc, this.camera);
      const hit = new THREE.Vector3(); if (!ray.ray.intersectPlane(drag.plane, hit)) return;
      if (this.onDrag) this.onDrag(drag.h, [hit.x, hit.y, hit.z], drag.shift || e.shiftKey);
    });
    const end = (e) => { if (!drag) return; drag = null; this.controls.enabled = true; try { dom.releasePointerCapture(e.pointerId); } catch {} if (this.onDragEnd) this.onDragEnd(); };
    dom.addEventListener("pointerup", end); dom.addEventListener("pointercancel", end);
  }
  frameFigure() { this.controls.target.set(0, 0.8, 0); this.camera.position.set(1.2, 1.25, 3.6); this.controls.update(); }
  snapshot() { this.render(); return this.renderer.domElement.toDataURL("image/png"); }
}

// load a GLB (AI result) into flat arrays, normalised: 1.6 m tall, feet on the floor, centred
export async function loadGLBMesh(bytes, turns = { y: 0, x: 0 }) {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "", res, rej));
  gltf.scene.updateMatrixWorld(true);
  const pos = [], nrm = [], uv = [], idx = []; let image = null, hasUV = true;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry : o.geometry.toNonIndexed(); const base = pos.length / 3;
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); pos.push(v.x, v.y, v.z);
      if (n) { v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nrm.push(v.x, v.y, v.z); } else nrm.push(0, 0, 1);
      if (t) uv.push(t.getX(i), t.getY(i)); else { uv.push(0, 0); hasUV = false; }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) idx.push(base + i);
    const map = o.material && o.material.map; if (map && map.image && !image) image = map.image;
  });
  if (!pos.length) throw new Error("No mesh in that file");
  // turns requested by the user (some services face other ways)
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((turns.x || 0) * Math.PI / 2, (turns.y || 0) * Math.PI / 2, 0));
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]).applyQuaternion(q); pos[i] = v.x; pos[i + 1] = v.y; pos[i + 2] = v.z; v.set(nrm[i], nrm[i + 1], nrm[i + 2]).applyQuaternion(q); nrm[i] = v.x; nrm[i + 1] = v.y; nrm[i + 2] = v.z; }
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  const s = 1.6 / Math.max(1e-6, mx[1] - mn[1]), c = [(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2];
  for (let i = 0; i < pos.length; i += 3) { pos[i] = (pos[i] - c[0]) * s; pos[i + 1] = (pos[i + 1] - c[1]) * s; pos[i + 2] = (pos[i + 2] - c[2]) * s; }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), idx: new Uint32Array(idx), image, hasUV };
}
