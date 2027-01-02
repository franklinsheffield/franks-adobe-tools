// Pixel Scape games: plays a .glb scene that Pixel Scape saved. The same file runs in the app's Play step (renderer/play/index.html)
// and inside every saved game, so a game plays outside exactly as it did inside. Bundled with Three.js (MIT) and Rapier (Apache 2.0)
// into renderer/vendor/player.js by tools/sync-engine.js.
//   const game = await PixelScapePlay.start(element, glbBytes, { onExit })
//   game.step(seconds), game.keys, game.state ... for the automated tests: nothing in here needs a real keyboard, mouse or clock
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import RAPIER from "@dimforge/rapier3d-compat";
import { createMirror } from "../mirror.js";
import { settles, bare, follow as snowStays, homeOf, rest as snowRest, bends } from "../lying.js";
import * as BITS from "../particledraw.js";
import PT from "../../engine/particles.js";
import GM from "../../engine/game.js";
import { Doll, sit, createFight } from "./fight.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), D2R = Math.PI / 180, STEP = 1 / 60, SKIN = 0.02;
const GAME = GM.DEFAULTS;
const TOUCH = ["Collect", "Goal", "Danger", "Bounce", "Checkpoint"];   // roles that do something when the player touches them
const LOOKS = { Filmic: THREE.AgXToneMapping, Punchy: THREE.ACESFilmicToneMapping, Natural: THREE.NeutralToneMapping };
const KEYS = { KeyW: "f", ArrowUp: "f", KeyS: "b", ArrowDown: "b", KeyA: "l", ArrowLeft: "l", KeyD: "r", ArrowRight: "r", Space: "jump", ShiftLeft: "run", ShiftRight: "run", KeyC: "sneak", KeyX: "roll", KeyF: "hit", KeyE: "block", KeyQ: "swap" };
const ACTS = ["sneak", "roll", "hit", "block", "swap"];   // what the set decides: fight.js

// the sky is a picture around everything. three.js would leave an ordinary picture out of the film look, so it is drawn here
const SKY_VERT = "varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }";
const SKY_FRAG = `varying vec3 way; uniform sampler2D map; uniform float power;
void main() { vec3 d = normalize(way); gl_FragColor = vec4(texture2D(map, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5)).rgb * power, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

export async function start(root, bytes, opt) {
  opt = opt || {}; await RAPIER.init();
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes, ""), model = gltf.scene, env = model.userData.pixelScape || {}, G = Object.assign({}, GAME, env.game);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }), canvas = renderer.domElement, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, 0.05, 2000);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = LOOKS[env.look] || THREE.NeutralToneMapping; renderer.toneMappingExposure = env.exposure || 1; canvas.className = "psgame-view"; canvas.tabIndex = 0; root.appendChild(canvas);
  scene.add(model); model.updateMatrixWorld(true);

  // ---- light and air, the parts glTF has no words for
  if (env.fog) scene.fog = new THREE.FogExp2(new THREE.Color().fromArray(env.fog.color), env.fog.density);
  if (env.ambient) { const a = env.ambient, h = new THREE.HemisphereLight(0xffffff, 0xffffff, a.power); h.color.fromArray(a.sky); h.groundColor.fromArray(a.ground); scene.add(h); }
  let sky = null; if (env.sky) {
    const im = gltf.parser.json.images[env.sky.picture], buf = await gltf.parser.getDependency("bufferView", im.bufferView), t = new THREE.Texture(await createImageBitmap(new Blob([buf], { type: im.mimeType }), { imageOrientation: "flipY" }));
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { map: { value: t }, power: { value: env.sky.power } }, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG })); sky.frustumCulled = false; sky.renderOrder = -1000; scene.add(sky); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(t).texture; scene.environmentIntensity = env.sky.power; pm.dispose();
  }
  let sun = null; const sunWay = V(0, -1, 0), lamps = [];
  model.traverse((o) => {
    if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.isSkinnedMesh) o.frustumCulled = false; if (o.material.transparent && o.material.opacity < 1) o.castShadow = false; if (o.material.side === THREE.FrontSide) o.material.shadowSide = THREE.FrontSide; }   // shadows come from the lit side, or the ground just under a ball counts as inside it and shines (as in view3d.js)
    if (o.isDirectionalLight && !sun) sun = o; else if (o.isPointLight || o.isSpotLight) lamps.push(o);
  });
  if (sun) { sun.target.updateWorldMatrix(true, false); sunWay.setFromMatrixPosition(sun.target.matrixWorld).sub(V().setFromMatrixPosition(sun.matrixWorld)).normalize(); const s = new THREE.DirectionalLight(sun.color, sun.intensity); sun.parent.remove(sun); sun = s; scene.add(s, s.target); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.05; Object.assign(s.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 260 }); }
  lamps.forEach((l, i) => { const x = lightNode(l); l.castShadow = i < 4 && !(x && x.shadow === false); l.shadow.mapSize.set(512, 512); l.shadow.bias = l.isPointLight ? -0.002 : -0.0006; });
  function lightNode(l) { for (let n = l; n; n = n.parent) if (n.userData.pixelScape) return n.userData.pixelScape; return null; }

  // ---- what moves by itself
  const clip = (name) => gltf.animations.find((a) => a.name === name), mixers = [], motion = clip("Motion"), folk = clip("Characters"), moved = new Set(), travels = new Set();
  // the one you play and the enemies go their own way, so the film leaves them alone
  const foesAt = model.children.filter((n) => (n.userData.pixelScape || {}).role === "Enemy"), own = [...foesAt, ...model.children.filter((n) => (n.userData.pixelScape || {}).role === "Player").slice(0, 1)];
  for (const c of [motion, folk]) if (c) c.tracks = c.tracks.filter((t) => { let n = THREE.PropertyBinding.findNode(model, THREE.PropertyBinding.parseTrackName(t.name).nodeName); while (n && n.parent !== model) n = n.parent; return !own.includes(n); });
  const play = (c) => { const m = new THREE.AnimationMixer(model), a = m.clipAction(c); a.play(); mixers.push(m); return { m, length: c.duration }; }, onTime = motion ? play(motion) : null, onFoot = folk ? play(folk) : null;
  if (motion) motion.tracks.forEach((t) => { const p = THREE.PropertyBinding.parseTrackName(t.name), n = THREE.PropertyBinding.findNode(model, p.nodeName); if (n) { moved.add(n); if (p.propertyName === "position") travels.add(n); } });
  let back = false; const walkers = [];   // characters that walk along: they turn round on the way back
  function clock(t) {
    if (onTime) { const L = onTime.length; let k = t % L; if (G.loop === "There and back") { k = t % (2 * L); const was = back; back = k > L; if (back) k = 2 * L - k; if (was !== back) walkers.forEach((n) => { n.rotation.y = back ? Math.PI : 0; }); } onTime.m.setTime(Math.min(k, L - 1e-4)); }
    if (onFoot) onFoot.m.setTime(t % onFoot.length); model.updateMatrixWorld(true);
  }
  clock(0);
  // settled snow, drawn as in the app. It stays on what moves
  const flakes = [], taken = new Set(); if (env.snowOn > 0) { settles(scene, () => env.snowOn); model.traverse((o) => { if (!o.isMesh) return; if (taken.has(o.material)) o.material = o.material.clone(); taken.add(o.material); if (o.isSkinnedMesh) stood(o); else flakes.push([o, o.matrixWorld.clone()]); }); }   // each its own material: where it moved to travels with that
  // a character: where each point of it was as the game began, so the snow goes along with arms and legs
  function stood(o) {
    const g = o.geometry = o.geometry.clone(), A = g.getAttribute("position"), B = g.getAttribute("normal"), n = A.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), p = V(), q = V(), e = 1e-3; o.skeleton.update();
    for (let i = 0; i < n; i++) { o.applyBoneTransform(i, p.fromBufferAttribute(A, i)); q.fromBufferAttribute(A, i); q.x += B.getX(i) * e; q.y += B.getY(i) * e; q.z += B.getZ(i) * e; o.applyBoneTransform(i, q); p.applyMatrix4(o.matrixWorld).toArray(P, i * 3); q.applyMatrix4(o.matrixWorld).sub(p).normalize().toArray(N, i * 3); }
    snowRest(g, P, N); bends(o);
  }
  const settle = () => { if (!flakes.length) return; scene.updateMatrixWorld(); for (const [o, rest] of flakes) snowStays(o, homeOf(rest, o.matrixWorld)); };

  // ---- solid things
  const world = new RAPIER.World({ x: 0, y: -G.gravity, z: 0 }); world.timestep = STEP;
  const things = [], byCollider = new Map(), T = V(), Q = new THREE.Quaternion(), S = V(), M = new THREE.Matrix4(), NM = new THREE.Matrix4(), ONE = V(1, 1, 1), bounds = new THREE.Box3(); let hero = null, water = env.water ? env.water.level : null, sea = null, ground = null;
  for (const n of [...model.children]) {
    const x = n.userData.pixelScape || {}; if (x.light || n.isLight || n.isCamera) continue; const role = x.role || "Solid";
    if (role === "Water") { n.traverse((o) => { o.castShadow = false; if (o.isMesh) sea = o; }); if (sea && !Array.isArray(sea.material)) { bare(sea.material); sea.material.needsUpdate = true; } if (water == null) water = new THREE.Box3().setFromObject(n).max.y; continue; }
    if (role === "Player" && !hero) { hero = { node: n, extra: !!x.extra }; continue; }
    if (role === "Enemy") { bounds.union(new THREE.Box3().setFromObject(n, true)); continue; }   // fight.js
    const th = { node: n, role, x, body: null, colliders: [], box: new THREE.Box3().setFromObject(n, true), moves: moved.has(n), on: true }; if (role !== "Ground") bounds.union(th.box); else ground = n; things.push(th);
    if (travels.has(n) && n.children.length) { let bones = false; n.traverse((o) => { if (o.isBone) bones = true; }); if (bones) walkers.push(n.children[0]); }
    if (role !== "Walk through") solid(th);
  }
  const pond = sea && { scene, waterMat: sea.material, water: sea, ground: ground || { visible: false }, waveScene: { ripple: env.water && env.water.ripple != null ? env.water.ripple : 1 }, waveT: 0 }, mirror = pond ? createMirror(pond) : null;
  if (bounds.isEmpty()) bounds.set(V(-5, 0, -5), V(5, 2, 5));
  function solid(th) {
    const n = th.node; n.matrixWorld.decompose(T, Q, S); if (th.role === "Ground") Q.identity(); M.compose(T, Q, V(1, 1, 1)).invert(); const push = th.role === "Push", pts = []; let bones = false; n.traverse((o) => { if (o.isSkinnedMesh) bones = true; }); if (bones && th.x.creature) th.limbs = [];
    const body = th.body = world.createRigidBody((push ? RAPIER.RigidBodyDesc.dynamic().setCanSleep(true).setLinearDamping(0.05).setAngularDamping(0.2) : th.moves ? RAPIER.RigidBodyDesc.kinematicVelocityBased() : RAPIER.RigidBodyDesc.fixed()).setTranslation(T.x, T.y, T.z).setRotation(Q)), list = [];
    if (th.limbs) n.traverse((o) => { if (o.isSkinnedMesh) for (const [bone, d] of flesh(o)) { th.limbs.push({ bone }); list.push(d); } }); else if (bones) { const b = th.box, c = b.getCenter(V()).applyMatrix4(M), h = b.getSize(V()).multiplyScalar(0.5), r = Math.min(h.x, h.z); list.push(RAPIER.ColliderDesc.capsule(Math.max(0.01, h.y - r), Math.max(0.05, r)).setTranslation(c.x, c.y, c.z)); }
    else n.traverse((o) => {
      if (!o.isMesh) return; const g = o.geometry, P = g.getAttribute("position"), U = g.getAttribute("uv"), I = g.index, K = M.clone().multiply(o.matrixWorld), p = new Float32Array(P.count * 3), v = V(); for (let i = 0; i < P.count; i++) v.fromBufferAttribute(P, i).applyMatrix4(K).toArray(p, i * 3);
      if (push || th.role === "Collect") { for (const f of p) pts.push(f); return; }
      let idx = I ? Uint32Array.from(I.array) : Uint32Array.from({ length: P.count }, (_, i) => i); if (th.x.solid === "bark" && U) { const keep = []; for (let i = 0; i < idx.length; i += 3) if (U.getX(idx[i]) >= 0.5 && U.getX(idx[i + 1]) >= 0.5 && U.getX(idx[i + 2]) >= 0.5) keep.push(idx[i], idx[i + 1], idx[i + 2]); idx = trunks(p, keep); }
      if (idx.length) list.push(th.role === "Ground" ? new RAPIER.ColliderDesc(new RAPIER.HalfSpace({ x: 0, y: 1, z: 0 })) : RAPIER.ColliderDesc.trimesh(...split(p, idx)));
    });
    if (pts.length) { const h = RAPIER.ColliderDesc.convexHull(thinned(pts)), s = th.box.getSize(V()).multiplyScalar(0.5); list.push(h || RAPIER.ColliderDesc.cuboid(Math.max(0.01, s.x), Math.max(0.01, s.y), Math.max(0.01, s.z))); }
    for (const d of list) { d.setFriction(0.8).setRestitution(0.1); if (push) d.setMass((th.x.power || 10) / list.length); if (th.role === "Collect") d.setSensor(true); const c = world.createCollider(d, body); th.colliders.push(c); byCollider.set(c.handle, th); }
    if (th.limbs) { th.limbs.forEach((l, i) => { l.c = th.colliders[i]; }); limbs(th); }
    th.last = { p: V().copy(T), q: Q.clone() };
  }
  // a creature is as solid as its body, not as the box round it: one simple shape for every bone, and they move with the bones
  function flesh(o) {
    const P = o.geometry.getAttribute("position"), I = o.geometry.getAttribute("skinIndex"), W = o.geometry.getAttribute("skinWeight"), by = o.skeleton.bones.map(() => []), v = V(), z = V(), out = [];
    for (let i = 0; i < P.count; i++) for (let c = 0; c < 4; c++) if (W.getComponent(i, c) > 0.35) { const k = I.getComponent(i, c); v.fromBufferAttribute(P, i).applyMatrix4(o.skeleton.boneInverses[k]).multiply(o.skeleton.bones[k].getWorldScale(z)); by[k].push(v.x, v.y, v.z); }
    by.forEach((p, k) => { if (p.length < 12) return; const b = new THREE.Box3().setFromArray(p), s = b.getSize(V()), m = b.getCenter(V()); if (Math.max(s.x, s.y, s.z) < 0.02) return; out.push([o.skeleton.bones[k], (Math.min(s.x, s.y, s.z) > 0.01 && RAPIER.ColliderDesc.convexHull(thinned(p))) || RAPIER.ColliderDesc.cuboid(Math.max(0.01, s.x / 2), Math.max(0.01, s.y / 2), Math.max(0.01, s.z / 2)).setTranslation(m.x, m.y, m.z)]); }); return out;
  }
  function limbs(th) { th.node.matrixWorld.decompose(T, Q, S); NM.compose(T, Q, ONE).invert(); for (const l of th.limbs) { l.bone.matrixWorld.decompose(T, Q, S); M.compose(T, Q, ONE).premultiply(NM).decompose(T, Q, S); l.c.setTranslationWrtParent(T); l.c.setRotationWrtParent(Q); } }
  function trunks(p, idx) {   // of the bark only what stands on the ground: a branch at head height should not stop anybody
    const at = new Map(), up = [], same = new Uint32Array(p.length / 3), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < same.length; i++) { const k = Math.round(p[i * 3] * 1e4) + "," + Math.round(p[i * 3 + 1] * 1e4) + "," + Math.round(p[i * 3 + 2] * 1e4); let j = at.get(k); if (j == null) { j = up.length; up.push(j); at.set(k, j); } same[i] = j; }
    for (let i = 0; i < idx.length; i += 3) { const a = find(same[idx[i]]), b = find(same[idx[i + 1]]); up[b] = a; up[find(same[idx[i + 2]])] = find(a); } const low = new Map(); for (const i of idx) { const y = p[i * 3 + 1], r = find(same[i]); lo = Math.min(lo, y); hi = Math.max(hi, y); if (!(low.get(r) <= y)) low.set(r, y); }
    const out = []; for (let i = 0; i < idx.length; i += 3) if (low.get(find(same[idx[i]])) < lo + (hi - lo) * 0.12) out.push(idx[i], idx[i + 1], idx[i + 2]); return Uint32Array.from(out);
  }
  function split(p, idx) {   // the touch sums lose their accuracy on very large triangles, so those are cut up
    const P = Array.from(p), out = [], long = 8, todo = []; for (let i = 0; i < idx.length; i += 3) todo.push(idx[i], idx[i + 1], idx[i + 2]); const d = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), cuts = new Map();
    const half = (a, b) => { const k = a < b ? a + "," + b : b + "," + a; let m = cuts.get(k); if (m == null) { m = P.length / 3; for (let c = 0; c < 3; c++) P.push((P[a * 3 + c] + P[b * 3 + c]) / 2); cuts.set(k, m); } return m; };
    while (todo.length) { const c = todo.pop(), b = todo.pop(), a = todo.pop(), x = d(a, b), y = d(b, c), z = d(c, a), most = Math.max(x, y, z); if (most <= long || cuts.size > 60000) { out.push(a, b, c); continue; } if (x === most) { const m = half(a, b); todo.push(a, m, c, m, b, c); } else if (y === most) { const m = half(b, c); todo.push(a, b, m, a, m, c); } else { const m = half(c, a); todo.push(a, b, m, m, b, c); } }
    return [Float32Array.from(P), Uint32Array.from(out)];
  }
  function thinned(a) { const n = a.length / 3; if (n <= 600) return Float32Array.from(a); const out = [], v = V(), dirs = 400; for (let d = 0; d < dirs; d++) { const y = 1 - 2 * (d + 0.5) / dirs, r = Math.sqrt(1 - y * y), f = d * 2.399963; let best = -Infinity, at = 0; for (let i = 0; i < n; i++) { const k = a[i * 3] * r * Math.cos(f) + a[i * 3 + 1] * y + a[i * 3 + 2] * r * Math.sin(f); if (k > best) { best = k; at = i; } } out.push(a[at * 3], a[at * 3 + 1], a[at * 3 + 2]); } return Float32Array.from(out); }   // only the outermost points matter
  const show = (th, on) => { th.on = on; th.node.visible = on; th.colliders.forEach((c) => c.setEnabled(on)); };

  // ---- the player
  let H = 1.8, R = 0.3, long = 1, acts = {}, doll = null, seat = null;
  if (hero) {
    const n = hero.node, q = sit(scene, n), size = q.size; hero.at = q.at; hero.yaw = q.heading + Math.PI; seat = q.seat; long = Math.max(size.x, size.z);
    if (!hero.extra) { H = clamp(size.y, 0.4, 4); R = clamp(Math.min(size.x, size.z) * 0.4, 0.12, H * 0.45); if (R > 0.35 * H / 1.8 && n.children.length) R = 0.3 * H / 1.8; }
    doll = new Doll(gltf, n, seat, q.scale); acts = doll.acts;
  }
  const ball = Math.max(0.01, H / 2 - R), eye = H * 0.92, capsule = new RAPIER.Capsule(ball, R), feeler = new RAPIER.Capsule(ball, R + 0.08), body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()), me = world.createCollider(RAPIER.ColliderDesc.capsule(ball, R), body);
  const ctl = world.createCharacterController(SKIN); ctl.enableAutostep(0.25 * H, 0.1, true); ctl.enableSnapToGround(0.22 * H); ctl.setMaxSlopeClimbAngle(52 * D2R); ctl.setMinSlopeSlideAngle(58 * D2R); ctl.setApplyImpulsesToDynamicBodies(true); ctl.setCharacterMass(70);
  const SOLIDS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, NOROT = { x: 0, y: 0, z: 0, w: 1 }, mid = (p) => ({ x: p.x, y: p.y + H / 2 + SKIN, z: p.z }), still = (c) => { const t = byCollider.get(c.handle); return !!t && t.role !== "Push"; };
  const pos = V(), vel = V(), state = {}; let turnTo = null, heading = 0;
  const fight = createFight({ scene, gltf, world, nodes: foesAt, G, SET: (GM.SETS[G.set] || GM.SETS.Explorer).can, SKIN, doll, H, R, long, things, pos, vel, state, floor: (...a) => floor(...a), water, deep: Math.min(bounds.min.y, 0) - 25,
    clear: (a, b) => { const d = T.copy(b).sub(a), l = d.length(); return l < 0.01 || !world.castRay(new RAPIER.Ray(a, d.divideScalar(l)), l, true, SOLIDS, undefined, undefined, undefined, still); }, push: (x, z) => { body.setTranslation(mid(pos), true); world.propagateModifiedBodyPositionsToColliders(); ctl.disableSnapToGround(); ctl.computeColliderMovement(me, { x, y: 0.001, z }, SOLIDS); const m = ctl.computedMovement(); pos.x += m.x; pos.z += m.z; }, heading: (a) => { if (a != null) turnTo = a; return heading; }, aim: () => state.yaw + Math.PI, view: () => state.view, beep: (...a) => beep(...a), say: (t) => say(t), hud: () => hud(), die: () => die(), left: () => { gates(); if (!fight.left() && G.goal === "Beat everyone") win(); hud(); } });
  world.step();   // so that the questions below can be asked
  const spawn = { p: V(), yaw: 0 }; Object.assign(state, { time: 0, clock: 0, got: 0, all: things.filter((t) => t.role === "Collect").length, falls: 0, won: false, started: false, paused: true, text: "", grounded: false, swimming: false, yaw: 0, pitch: 0, view: G.view, pos, vel });
  const floor = (x, y, z, far) => { const hit = world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), far || 4000, false, SOLIDS, undefined, me, undefined, still); return hit ? y - hit.timeOfImpact : null; };
  const roomAt = (p) => !world.intersectionWithShape({ x: p.x, y: p.y + H / 2 + 0.06, z: p.z }, NOROT, capsule, SOLIDS, undefined, me);
  function findStart() {
    if (G.start) { spawn.p.set(G.start.x, G.start.y, G.start.z); spawn.yaw = (G.start.yaw || 0) * D2R; const f = floor(spawn.p.x, spawn.p.y + 1, spawn.p.z, 2000) ?? floor(spawn.p.x, 1000, spawn.p.z, 3000); if (f != null) spawn.p.y = f; return; }   // on what is below, else on what is above: nobody starts inside a hill
    if (hero && !hero.extra) { spawn.p.copy(hero.at); spawn.yaw = hero.yaw; return; }
    // where the scene's camera stands, or as close to that as there is dry ground with room to stand on
    const cam = gltf.cameras[0], c = V(0, 3, 8), d = V(0, 0, -1); if (cam) { cam.getWorldPosition(c); cam.getWorldDirection(d); } spawn.yaw = Math.atan2(-d.x, -d.z); const mid = bounds.getCenter(V()), high = bounds.max.y + 50; let wet = null;
    const way = V(mid.x - c.x, 0, mid.z - c.z), side = V(-way.z, 0, way.x).normalize();
    for (let i = 0; i <= 40; i++) for (const s of [0, 2, -2, 5, -5]) {
      const p = V(c.x, 0, c.z).addScaledVector(way, i / 40).addScaledVector(side, s); let f = floor(p.x, c.y, p.z); if (f == null) f = floor(p.x, high, p.z); if (f == null) continue; p.y = f; if (!roomAt(p)) continue;
      if (water != null && f < water - 0.3) { wet = wet || p; continue; } spawn.p.copy(p); return;
    }
    if (wet || water != null) { spawn.p.copy(wet || V(c.x, 0, c.z)); spawn.p.y = Math.max(spawn.p.y, water - H * 0.7); return; } spawn.p.set(mid.x, bounds.max.y + 0.1, mid.z);
  }
  function place(p) { pos.copy(p); vel.set(0, 0, 0); body.setTranslation(mid(pos), true); world.propagateModifiedBodyPositionsToColliders(); standing = null; }
  function respawn() { place(spawn.p); state.yaw = spawn.yaw; state.pitch = state.view === "Eyes" ? 0 : -0.25; }
  let held = false, tap = 0, standing = null, air = 0, wish = 0, dist = 0, drop = 0, landed = 9, soft = true; const keys = {}, stick = { x: 0, y: 0 }, saved = things.filter((t) => t.body).map((t) => ({ t, p: t.body.translation(), q: t.body.rotation() }));
  Object.defineProperty(keys, "jump", { enumerable: true, configurable: true, get: () => held, set: (v) => { if (v && !held) tap = 0.12; held = !!v; } });   // a quick tap between two pictures still jumps
  for (const k of ACTS) { let on = false; Object.defineProperty(keys, k, { enumerable: true, configurable: true, get: () => on, set: (v) => { if (!!v !== on) { on = !!v; fight.key(k, on); } } }); }
  findStart(); const first = { p: spawn.p.clone(), yaw: spawn.yaw }; respawn(); heading = state.yaw + Math.PI;
  function restart() {
    spawn.p.copy(first.p); spawn.yaw = first.yaw; things.forEach((t) => { show(t, true); t.used = false; }); saved.forEach(({ t, p, q }) => { if (t.role === "Push") { t.body.setTranslation(p, true); t.body.setRotation(q, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); t.body.setAngvel({ x: 0, y: 0, z: 0 }, true); } });
    Object.assign(state, { time: 0, got: 0, falls: 0, won: false, text: "" }); fight.reset(true); gates(); respawn(); hud();
  }
  const openGates = () => things.forEach((t) => { if (t.role === "Gate") show(t, false); }), gates = () => { if (state.got >= state.all && !fight.left()) openGates(); };
  function win() { if (state.won) return; state.won = true; beep([523, 659, 784, 1047], 0.12); hud(); }
  function die() { state.falls++; beep([220, 150], 0.1); respawn(); fight.reset(false); heading = state.yaw + Math.PI; hud(); }

  // ---- one step of the game
  const dir = V(), delta = V(), q2 = new THREE.Quaternion();
  function follow(dt) {   // movers are carried by the film, pushed things by the physics
    for (const t of things) {
      if (!t.body || !t.on) continue; if (t.limbs && t.role !== "Push") limbs(t);
      if (t.moves && t.role !== "Push") { t.node.getWorldPosition(T); t.node.getWorldQuaternion(Q); t.last.p.copy(t.body.translation()); t.last.q.copy(t.body.rotation()); T.sub(t.last.p).divideScalar(dt); if (T.length() > 60) { t.node.getWorldPosition(T); t.body.setTranslation(T, true); t.body.setRotation(Q, true); t.last.p.copy(T); t.last.q.copy(Q); T.set(0, 0, 0); }   // back to the beginning in one go: nobody is thrown
        t.body.setLinvel(T, true); q2.copy(t.last.q).invert().premultiply(Q); if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); const turn = 2 * Math.acos(Math.min(1, q2.w)), k = turn > 1e-5 ? turn / Math.sqrt(1 - q2.w * q2.w) / dt : 0; t.body.setAngvel({ x: q2.x * k, y: q2.y * k, z: q2.z * k }, true); }
      else if (t.role === "Push" && !t.body.isSleeping()) { const p = t.body.translation(); t.node.position.copy(p); t.node.quaternion.copy(t.body.rotation()); if (water != null && p.y < water) { const m = t.body.mass(); t.body.applyImpulse({ x: 0, y: m * G.gravity * STEP * clamp((water - p.y) * 2, 0, 1.6), z: 0 }, true); t.body.setLinearDamping(2); } }
    }
  }
  function one(dt) {
    state.clock += dt; if (!state.won) state.time += dt; clock(state.clock); follow(dt); world.timestep = dt; world.step(); for (const t of things) if (t.moves && t.body && t.role !== "Push") { t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); t.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }   // the player is carried just below, and only once
    // whatever the player stands on takes them along
    const carry = (t) => { const p = t.body.translation(); q2.copy(t.last.q).invert().premultiply(Q.copy(t.body.rotation())); delta.copy(pos).sub(t.last.p).applyQuaternion(q2).add(T.copy(p)).sub(pos); return delta; };
    if (standing && standing.on && standing.moves) { carry(standing); if (delta.length() < 3) { pos.add(delta); const e = new THREE.Euler().setFromQuaternion(q2, "YXZ"); if (state.view === "Eyes") state.yaw += e.y; } }
    // where to
    const fx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + stick.x, fz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0) - stick.y; dir.set(fx, 0, -fz); const push = Math.min(1, dir.length()); if (push > 0.01) dir.normalize().applyAxisAngle(UP, state.yaw); else dir.set(0, 0, 0);
    const feet = water != null ? water - pos.y : -1; state.swimming = feet > H * 0.6; const fast = fight.before(dt, dir, G.speed * push * (keys.run ? 1.8 : 1) * (state.swimming ? 0.6 : 1)) * (landed < 0.3 ? 0.35 : 1), grip = 1 - Math.exp(-dt * (state.grounded || state.swimming ? 14 : 4)); vel.x += (dir.x * fast - vel.x) * grip; vel.z += (dir.z * fast - vel.z) * grip;
    air = state.grounded ? 0 : air + dt; wish = held || tap > 0 ? wish + dt : 0;
    if (state.swimming) { const up = clamp((feet - H * 0.72) * 6, -2, 2.5) + (keys.jump ? 1.5 : 0); vel.y += (up - vel.y) * (1 - Math.exp(-dt * 5)); if (keys.jump && feet < H * 0.85) vel.y = Math.sqrt(2 * G.gravity * G.jump) * 0.8; }
    else { vel.y -= G.gravity * dt; if ((held || tap > 0) && wish < 0.15 && air < 0.1 && G.jump > 0 && !fight.facing()) { vel.y = Math.sqrt(2 * G.gravity * G.jump); air = 1; tap = 0; state.grounded = false; beep([330, 440], 0.04, 0.3); } }
    tap = Math.max(0, tap - dt);
    vel.y = Math.max(vel.y, -60);
    // move, sliding along walls
    body.setTranslation(mid(pos), true); world.propagateModifiedBodyPositionsToColliders(); if (vel.y > 0.1 || !state.grounded) { ctl.disableSnapToGround(); ctl.disableAutostep(); } else { ctl.enableSnapToGround(0.22 * H); ctl.enableAutostep(0.25 * H, 0.1, true); }   // steps are climbed on foot, not in the air
    const down = vel.y * dt; ctl.computeColliderMovement(me, { x: vel.x * dt, y: Math.abs(down) < 1e-4 ? -1e-4 : down, z: vel.z * dt }, SOLIDS);   // asked to move by exactly nothing, Rapier answers with a jump
    const m = ctl.computedMovement(), flew = !state.grounded; state.grounded = ctl.computedGrounded() && vel.y <= 0.1; if (!state.grounded) drop = Math.max(0, -vel.y); else if (flew) { if (air > 0.25) { soft = drop < 9; landed = soft ? 0.3 : 0; if (!soft) beep([90], 0.06, 1); } drop = 0; } landed += dt; const wanted = vel.y * dt;
    if (vel.y > 0 && m.y < wanted * 0.5) vel.y = 0; if (state.grounded) vel.y = Math.max(vel.y, -1); pos.x += m.x; pos.y += m.y; pos.z += m.z; const went = Math.hypot(m.x, m.z) / dt, asked = Math.hypot(vel.x, vel.z); if (asked > 0.1 && went < asked * 0.3) { vel.x = m.x / dt; vel.z = m.z / dt; }
    body.setTranslation(mid(pos), true); world.propagateModifiedBodyPositionsToColliders();
    // what is underfoot, and what is touched
    standing = null; if (state.grounded) { const hit = world.castShape(mid(pos), NOROT, { x: 0, y: -1, z: 0 }, new RAPIER.Ball(R * 0.9), 0, H, true, SOLIDS, undefined, me); if (hit) standing = byCollider.get(hit.collider.handle) || null; }
    const hits = new Set(); world.intersectionsWithShape(mid(pos), NOROT, feeler, (c) => { const t = byCollider.get(c.handle); if (t && t.on) hits.add(t); return true; }, undefined, undefined, me);
    for (const t of hits) { if (t.limbs && t !== standing && t.role !== "Collect" && t.role !== "Push") shove(t); if (t.moves && t !== standing && t.body && t.role !== "Collect") { carry(t); delta.y = 0; if (delta.lengthSq() > 1e-8 && delta.length() < 1) { if (delta.dot(V(pos.x - T.x, 0, pos.z - T.z)) > 0) pos.add(delta); } } if (TOUCH.includes(t.role)) touch(t); if (state.dead) break; }
    if (state.dead) { state.dead = false; die(); } else if (pos.y < Math.min(bounds.min.y, 0) - 25) die();
    // signs
    let text = ""; for (const t of things) if (t.role === "Message" && t.on) { if (t.moves) t.box.setFromObject(t.node); if (t.box.distanceToPoint(T.set(pos.x, pos.y + H / 2, pos.z)) < 1.8) text = t.x.text || ""; } if (text !== state.text) { state.text = text; hud(); }
    fight.step(dt); act(dt, went); track();
  }
  // ---- fire, smoke, sparks: worked out from the time by the same engine as in the editor. It asks where the source was when a particle
  // left it, so the places of everything that moves are kept for as long as its particles live
  BITS.use(PT); const film = Math.max(onTime ? onTime.length : 0, onFoot ? onFoot.length : 0), emitters = [];
  function placeOf(n, plain) { const p = V(), q = new THREE.Quaternion(), s = V(); n.matrixWorld.decompose(p, q, s); const e = M.makeRotationFromQuaternion(q).elements; return { t: state.clock, x: p.x, y: p.y, z: p.z, s: 1, sx: plain ? 1 : s.x, sy: plain ? 1 : s.y, sz: plain ? 1 : s.z, m: [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]] }; }
  scene.traverse((n) => {
    const x = n.userData.pixelScape, e = x && x.emit; if (!e || !PT.KINDS[e.kind]) return; let mount = null, skin = null, mesh = null; n.traverse((o) => { if ((o.userData.pixelScape || {}).emitter) mount = o; if (o.isSkinnedMesh) skin = skin || o; if (o.isMesh) mesh = mesh || o; });
    const th = things.find((t) => t.node === n), on = e.from === "Limb" && mount ? mount : e.from === "Surface" && mesh ? mesh : x.creature ? n.children[0] : n, moves = on === mount || !!skin || (th ? th.moves || th.role === "Push" : moved.has(n) || own.includes(n)), E = { e, on, th, past: [], moves, base: 0 }, o = E.o = { id: emitters.length + 1, emit: e };
    if (e.from === "Surface" && mesh) { const g = mesh.geometry, P = g.getAttribute("position"); o.mesh = { v: Float32Array.from({ length: P.count * 3 }, (_, i) => P.getComponent(Math.floor(i / 3), i % 3)), f: g.index ? g.index.array : Uint32Array.from({ length: P.count }, (_, i) => i) };
      if (skin === mesh) { const v = V(), now = new Float32Array(P.count * 3); let at = -1; E.body = () => ({ get positions() { if (at !== state.clock) { at = state.clock; for (let i = 0; i < P.count; i++) skin.getVertexPosition(i, v).toArray(now, i * 3); } return now; } }); } }
    o.where = (t) => { t += E.base; const L = E.past; let a = 0, b = L.length - 1; if (t <= L[0].t) return L[0]; if (t >= L[b].t) return L[b]; while (b - a > 1) { const k = (a + b) >> 1; if (L[k].t <= t) a = k; else b = k; } const p = L[a], q = L[b], u = (t - p.t) / (q.t - p.t || 1); return Object.assign({}, u < 0.5 ? p : q, { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, z: p.z + (q.z - p.z) * u }); };
    emitters.push(E); E.past.push(placeOf(on, on === mount)); E.draw = BITS.build(e.count); scene.add(E.draw);
  });
  function track() { for (const E of emitters) { if (!E.moves) continue; const L = E.past; L.push(placeOf(E.on, E.o.emit.from === "Limb")); if (L.length > 400 && L[200].t < state.clock - E.e.life * 1.4 - 1) L.splice(0, 200); } }
  const weather = env.air || { objs: [], ground: !!ground, water: water != null, waterLvl: water || 0, air: { wind: { x: 1, z: 0, push: 0.3 }, light: [0.8, 0.8, 0.8] } }; let rest = 0;
  function sparkle(force) {
    if (!emitters.length) return; const t0 = performance.now(); if (!force && t0 < rest) return;
    for (const E of emitters) {
      const e = E.e; if (E.th && !E.th.on) { E.draw.visible = false; continue; } let t = state.clock;   // a stream runs on. What has its moment in the film has it every time round; a burst without a film goes off again and again
      if (e.burst || e.start > 0 || e.stop > e.start) { const round = film ? (G.loop === "There and back" ? 2 * film : film) : e.burst ? e.start + e.life * 1.35 + 1 : 0; if (round) t %= round; } E.base = state.clock - t; BITS.show(E.draw, PT.system(weather, E.o, t, E.body), PT.floorOf(weather));
    } rest = performance.now() + (performance.now() - t0) * 2;
  }
  function shove(t) {   // a leg or a tail that swings into the player pushes them aside
    let x = 0, z = 0; for (const c of t.colliders) { const k = me.contactCollider(c, 0); if (!k || k.distance >= 0) continue; const l = Math.hypot(k.normal1.x, k.normal1.z); if (l < 0.2) continue; const d = Math.min(0.12, -k.distance) / l; if (Math.abs(k.normal1.x * d) > Math.abs(x)) x = -k.normal1.x * d; if (Math.abs(k.normal1.z * d) > Math.abs(z)) z = -k.normal1.z * d; }
    if (x || z) { pos.x += x; pos.z += z; body.setTranslation(mid(pos), true); world.propagateModifiedBodyPositionsToColliders(); }
  }
  function touch(t) {
    if (t.role === "Collect") { show(t, false); state.got++; beep([660, 990], 0.06); if (state.got >= state.all) { gates(); if (G.goal === "Collect everything") win(); } hud(); }
    else if (t.role === "Goal") { if (G.goal === "Reach the goal") win(); }
    else if (t.role === "Danger") state.dead = true;
    else if (t.role === "Bounce") { if (standing === t || vel.y <= 0 && pos.y > t.box.min.y) { vel.y = t.x.power || 12; state.grounded = false; standing = null; air = 1; beep([260, 520], 0.05); } }
    else if (t.role === "Checkpoint" && !t.used) { t.used = true; spawn.p.copy(pos); spawn.yaw = state.yaw; beep([520, 780], 0.07); say("Checkpoint"); }
  }
  // the character: turn towards where it goes, and fade between standing, walking, running, sprinting, sneaking, swimming and being in the air
  function act(dt, went) {
    const to = turnTo != null ? turnTo : !fight.facing() && went > 0.2 && dir.lengthSq() > 0 ? Math.atan2(dir.x, dir.z) : null; if (to != null) { const d = to - heading; heading += (d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * (1 - Math.exp(-dt * (turnTo != null ? 30 : 12))); } turnTo = null;
    if (!seat) return; seat.position.copy(pos); seat.rotation.y = heading; seat.visible = state.view !== "Eyes"; const sp = (k, d) => (acts[k] && acts[k].speed) || d;
    const up = !state.grounded && !state.swimming && air > 0.12, w = sp("walk", 1.4), r = Math.max(w + 0.1, sp("run", 3)), f = Math.max(r + 0.1, sp("sprint", 1e3)), rest = fight.hero.block ? "block" : fight.hero.sneak ? "crouch" : fight.fighting() ? "guard" : "idle", want = {};
    if (up || landed < 0.6 && acts.jump && went < 0.5) { want.jump = 1; } else if (state.swimming) { const k = clamp(went / 0.8, 0, 1); want.swim = k; want.tread = 1 - k; } else if (fight.hero.block && acts.block) want.block = 1; else if (fight.hero.sneak) { const k = clamp(went / (sp("sneak", 0.7) * 0.7), 0, 1); want.sneak = k; want.crouch = 1 - k; }
    else if (went <= w) { want.walk = went / w; want[rest] = 1 - want.walk; } else { const a = clamp((went - w) / (r - w), 0, 1), b = clamp((went - r) / (f - r), 0, 1); want.sprint = a * b; want.run = a * (1 - b); want.walk = 1 - a; }
    if (acts.jump) { const a = acts.jump, v0 = Math.sqrt(2 * G.gravity * Math.max(0.2, G.jump)), u = up ? (vel.y > 0 ? 0.3 + 0.2 * (1 - Math.min(1, vel.y / v0)) : 0.5 + Math.min(0.1, -vel.y * 0.02) + (drop > 7 ? 0.025 * Math.sin(state.clock * 9) : 0)) : Math.min(1, 0.72 + Math.max(0, landed) * 0.46); a.act.time = u * a.long; }   // the picture of the jump follows how the body really rises and falls, however long that takes
    if (acts.block) acts.block.act.time = acts.block.long * (0.1 + Math.min(0.2, fight.hero.block * 1.4)); doll.step(dt, want, went);
  }

  // ---- the camera
  const look = V(), from = V(), far = (fight.foes.length ? 3.1 : 2.6) * H + 0.4; dist = far; let low = 0;
  function aim(dt) {
    camera.rotation.order = "YXZ"; if (state.view === "Eyes") { low += ((fight.hero.sneak || fight.hero.busy && fight.hero.busy.kind === "roll" ? 0.34 : landed < 0.25 && !soft ? 0.16 : 0) * H - low) * (1 - Math.exp(-dt * 9)); camera.position.set(pos.x, pos.y + eye - low, pos.z); camera.rotation.set(state.pitch, state.yaw, (state.hurt || 0) * 0.05); }
    else {
      from.set(pos.x, pos.y + H * 0.9, pos.z); look.set(0, 0, 1).applyEuler(new THREE.Euler(state.pitch, state.yaw, 0, "YXZ")); const hit = world.castShape(from, NOROT, look, new RAPIER.Ball(0.15), 0, far, false, SOLIDS, undefined, me, undefined, still), want = hit ? Math.max(0.3, hit.time_of_impact) : far; dist = want < dist ? want : dist + (want - dist) * (1 - Math.exp(-dt * 6));
      camera.position.copy(from).addScaledVector(look, dist); camera.rotation.set(state.pitch, state.yaw, 0);
    }
    if (sun) { const u = 52 / 2048; sun.target.position.set(Math.round(pos.x / u) * u, pos.y, Math.round(pos.z / u) * u); sun.position.copy(sun.target.position).addScaledVector(sunWay, -120); }   // the shadows follow the player
    const under = water != null && camera.position.y < water; tint.style.opacity = under ? 1 : 0; ouch.style.opacity = Math.min(1, state.hurt || 0) * 0.55; for (const f of fight.foes) for (const b of [f.back, f.fill]) if (b.visible) b.renderOrder = b === f.fill ? 11 : 10;
  }

  // ---- words on the screen
  const el = (cls, text) => { const n = document.createElement("div"); n.className = "psgame-" + cls; if (text) n.textContent = text; root.appendChild(n); return n; };
  const css = document.createElement("style"); css.textContent = `.psgame{position:relative;overflow:hidden;background:#000;color:#fff;font:500 16px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;touch-action:none}.psgame-view{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none}
.psgame-count,.psgame-note,.psgame-sign{position:absolute;left:50%;transform:translateX(-50%);padding:8px 16px;border-radius:12px;background:#0b0f14b8;pointer-events:none;text-align:center;transition:opacity .25s}.psgame-count{top:18px;font-variant-numeric:tabular-nums}.psgame-note{top:66px}.psgame-sign{bottom:12%;max-width:min(560px,80vw);font-size:18px;padding:14px 22px;white-space:pre-wrap}
.psgame-dot{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:#fffb;pointer-events:none}.psgame-tint{position:absolute;inset:0;background:#0a3a4d99;opacity:0;pointer-events:none}
.psgame-cover{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#05080c99;text-align:center;padding:24px;cursor:pointer}.psgame-cover[hidden]{display:none}.psgame-cover h1{font-size:clamp(28px,6vw,56px);line-height:1.1;margin:0;font-weight:700;text-wrap:balance}.psgame-cover p{margin:0;opacity:.85;max-width:560px}.psgame-cover button{font:600 18px/1 inherit;font-family:inherit;padding:14px 30px;border:0;border-radius:12px;background:#5effc8;color:#04110c;cursor:pointer}
.psgame-ouch{position:absolute;inset:0;background:radial-gradient(#f0201000 45%,#f02010);opacity:0;pointer-events:none}.psgame-life{position:absolute;left:20px;bottom:20px;display:flex;gap:5px;pointer-events:none}.psgame-life i{width:22px;height:9px;border-radius:4px;background:#0b0f14b8;box-shadow:0 0 0 1px #fff5}.psgame-life i.on{background:#5effc8}.psgame-life.low i.on{background:#ff5a4d}.psgame.touch .psgame-life{bottom:auto;top:20px}
.psgame-jump,.psgame-btn{position:absolute;right:28px;bottom:36px;width:76px;height:76px;border-radius:50%;background:#ffffff2e;border:2px solid #fff8;display:none;align-items:center;justify-content:center;font-size:14px}.psgame-stick{position:absolute;width:110px;height:110px;margin:-55px;border-radius:50%;border:2px solid #fff6;display:none;pointer-events:none}.psgame-btn{width:60px;height:60px;font-size:13px}.psgame.touch .psgame-jump,.psgame.touch .psgame-btn{display:flex}.psgame.touch .psgame-dot{display:none}`;
  root.classList.add("psgame"); root.appendChild(css); const tint = el("tint"), ouch = el("ouch"), life = el("life"), dot = el("dot"), count = el("count"), note = el("note"), sign = el("sign"), stickEl = el("stick"), jumpEl = el("jump", "Jump"), CAN = (GM.SETS[G.set] || GM.SETS.Explorer).can, btns = [["hit", "Hit", 118, 30], ["roll", "Roll", 32, 126], ["block", "Block", 112, 104], ["sneak", "Sneak", 112, 104], ["sword", "Sword", 190, 30]].filter((b) => CAN.includes(b[0])).map(([k, t, x, y]) => { const b = el("btn", t); b.style.right = x + "px"; b.style.bottom = y + "px"; return [k === "sword" ? "swap" : k, b]; }), cover = el("cover"), h1 = document.createElement("h1"), p1 = document.createElement("p"), go = document.createElement("button"), p2 = document.createElement("p"); go.type = "button"; cover.append(h1, p1, go, p2);
  const clockText = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0"), touchy = () => root.classList.contains("touch"); let noteT = 0;
  const task = () => { const foes = fight.foes.length; if (G.goal === "Beat everyone" && foes) return foes === 1 ? "Beat the enemy." : "Beat " + (foes === 2 ? "both" : "all " + foes) + " enemies."; const n = state.all, find = n ? "Collect " + (n === 1 ? "the 1 thing" : "all " + n) : ""; return G.goal === "Collect everything" && n ? find + "." : G.goal === "Reach the goal" && things.some((t) => t.role === "Goal") ? (find && things.some((t) => t.role === "Gate") ? find + " to open the gate, then reach the goal." : "Reach the goal.") : "Have a look around."; };
  function hud() {
    const foes = fight.foes.length, down = foes - fight.left(), h = fight.hero; count.textContent = [state.all ? state.got + " / " + state.all : "", foes ? "Beaten " + down + " / " + foes : ""].filter(Boolean).join("   "); count.style.opacity = (state.all || foes) && state.started ? 1 : 0;
    life.style.display = foes && state.started ? "" : "none"; while (life.children.length < h.max) life.appendChild(document.createElement("i")); [...life.children].forEach((n, i) => { n.className = i < Math.ceil(h.hp) ? "on" : ""; }); life.classList.toggle("low", h.hp <= h.max * 0.34); sign.textContent = state.text; sign.style.opacity = state.text ? 1 : 0; note.style.opacity = noteT > 0 ? 1 : 0; dot.style.display = state.view === "Eyes" ? "" : "none";
    cover.hidden = !(state.paused || state.won); if (cover.hidden) return; h1.textContent = state.won ? G.win : G.title || env.name || model.name || "Pixel Scape"; p1.textContent = state.won ? "Time " + clockText(state.time) + (state.all ? ", collected " + state.got + " of " + state.all : "") : state.started ? "Paused" : task(); go.textContent = state.won ? "Play again" : state.started ? "Carry on" : "Play";
    p2.textContent = touchy() ? "Left thumb walks, right thumb looks." : "W A S D or arrows to walk, mouse to look, Space to jump, Shift to run." + (acts.strike ? " Click or F to strike." : (CAN.includes("hit") ? " Click or F to hit." : "") + (CAN.includes("block") ? " Right button or E to block." : "") + (CAN.includes("sword") ? " Q draws the sword." : "") + (acts.roll ? " X to roll." : "") + (CAN.includes("sneak") ? " Hold C to sneak." : "")) + " V changes the view, R starts again, M turns sound off, Esc stops.";
  }
  function say(t) { note.textContent = t; noteT = 2; hud(); }

  // ---- sound: a few short tones, made on the spot
  let audio = null, mute = !!opt.mute;
  function beep(list, len, vol) { if (mute || !audio) return; list.forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * len; o.type = "triangle"; o.frequency.value = f; g.gain.setValueAtTime(0.12 * (vol || 1), t); g.gain.exponentialRampToValueAtTime(0.001, t + len * 2.2); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len * 2.3); }); }

  // ---- keyboard, mouse, touch and gamepad
  const off = [], on = (n, ev, fn, o) => { n.addEventListener(ev, fn, o); off.push(() => n.removeEventListener(ev, fn, o)); }; let drag = null, lockable = !!canvas.requestPointerLock;
  const turn = (dx, dy) => { state.yaw -= dx; state.pitch = clamp(state.pitch - dy, -1.5, 1.5); }, loose = () => { for (const k in keys) keys[k] = false; stick.x = stick.y = 0; };
  function begin() { if (state.won) restart(); state.started = true; state.paused = false; if (!audio && window.AudioContext) { try { audio = new AudioContext(); } catch (e) { audio = null; } } if (lockable && !touchy() && !opt.quiet) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { lockable = false; } } if (!opt.quiet) canvas.focus({ preventScroll: true }); hud(); }
  function pause() { if (!state.started || state.paused) return; state.paused = true; loose(); if (document.pointerLockElement === canvas) document.exitPointerLock(); hud(); }
  on(cover, "click", begin); on(document, "pointerlockchange", () => { if (document.pointerLockElement !== canvas) { if (!drag && state.started && !state.won) pause(); } }); on(window, "blur", () => { loose(); });
  on(window, "keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === "Escape") { if (state.paused && opt.onExit) opt.onExit(); else pause(); return; } if ((state.paused || state.won) && (e.code === "Enter" || e.code === "Space") && !e.repeat) { e.preventDefault(); begin(); return; }
    const k = KEYS[e.code]; if (k) { keys[k] = true; e.preventDefault(); } else if (e.repeat) return; else if (e.code === "KeyR") restart(); else if (e.code === "KeyV") view(); else if (e.code === "KeyM") { mute = !mute; say(mute ? "Sound off" : "Sound on"); }
  });
  on(window, "keyup", (e) => { const k = KEYS[e.code]; if (k) keys[k] = false; });
  on(canvas, "mousemove", (e) => { if (document.pointerLockElement === canvas) turn(e.movementX * 0.0022, e.movementY * 0.0022); });
  on(canvas, "mousedown", (e) => { if (document.pointerLockElement !== canvas) return; if (e.button === 0) keys.hit = true; else if (e.button === 2) keys.block = true; }); on(window, "mouseup", (e) => { if (e.button === 0) keys.hit = false; else if (e.button === 2) keys.block = false; }); on(canvas, "contextmenu", (e) => e.preventDefault());
  for (const [k, b] of btns) { on(b, "pointerdown", (e) => { e.preventDefault(); keys[k] = true; }); for (const ev of ["pointerup", "pointercancel"]) on(b, ev, () => { keys[k] = false; }); }
  function view() { state.view = state.view === "Eyes" ? "Behind" : "Eyes"; dist = 0.5; state.pitch = state.view === "Eyes" ? 0 : -0.25; if (seat) seat.visible = state.view !== "Eyes"; hud(); }
  const fingers = new Map(); on(canvas, "pointerdown", (e) => {
    if (e.pointerType === "touch") { root.classList.add("touch"); const left = e.clientX - root.getBoundingClientRect().left < root.clientWidth * 0.45 && ![...fingers.values()].some((f) => f.left); fingers.set(e.pointerId, { left, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); if (left) { const b = root.getBoundingClientRect(); stickEl.style.display = "block"; stickEl.style.left = e.clientX - b.left + "px"; stickEl.style.top = e.clientY - b.top + "px"; } canvas.setPointerCapture(e.pointerId); }
    else if (document.pointerLockElement !== canvas) { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); }
  });
  on(canvas, "pointermove", (e) => { const f = fingers.get(e.pointerId); if (f) { if (f.left) { stick.x = clamp((e.clientX - f.x0) / 50, -1, 1); stick.y = clamp((e.clientY - f.y0) / 50, -1, 1); } else turn((e.clientX - f.x) * 0.006, (e.clientY - f.y) * 0.006); f.x = e.clientX; f.y = e.clientY; } else if (drag) { turn((e.clientX - drag.x) * 0.005, (e.clientY - drag.y) * 0.005); drag = { x: e.clientX, y: e.clientY }; } });
  const lift = (e) => { const f = fingers.get(e.pointerId); if (f) { fingers.delete(e.pointerId); if (f.left) { stick.x = stick.y = 0; stickEl.style.display = "none"; } } drag = null; }; on(canvas, "pointerup", lift); on(canvas, "pointercancel", lift);
  on(jumpEl, "pointerdown", (e) => { e.preventDefault(); keys.jump = true; }); on(jumpEl, "pointerup", () => { keys.jump = false; }); on(jumpEl, "pointercancel", () => { keys.jump = false; }); on(cover, "pointerdown", (e) => { if (e.pointerType === "touch") { root.classList.add("touch"); hud(); } });
  const dead = (v) => (Math.abs(v) < 0.15 ? 0 : v); let padWas = {}, padOff = !navigator.getGamepads;
  function pad(dt) {
    if (padOff) return; let g = null; try { g = [...navigator.getGamepads()].find(Boolean); } catch (e) { padOff = true; } if (!g) return;   // a page inside another page may not be allowed to ask
    const b = (i) => !!(g.buttons[i] && g.buttons[i].pressed), now = { a: b(0), start: b(9), y: b(3), run: b(10) || b(5), hit: b(2) || b(7), roll: b(1), block: b(4), sneak: b(6), swap: b(12) };
    if (!fingers.size) { stick.x = dead(g.axes[0] || 0); stick.y = dead(g.axes[1] || 0); } turn(dead(g.axes[2] || 0) * dt * 2.6, dead(g.axes[3] || 0) * dt * 2); if (now.a !== padWas.a) { if (now.a && (state.paused || state.won)) begin(); else keys.jump = now.a; } if (now.run !== padWas.run) keys.run = now.run; for (const k of ACTS) if (now[k] !== padWas[k]) keys[k] = now[k]; if (now.start && !padWas.start) { if (state.paused) begin(); else pause(); } if (now.y && !padWas.y) view(); padWas = now;
  }

  // ---- the picture, and the clock that drives it all
  let ratio = Math.min(window.devicePixelRatio || 1, 2), slow = 0, last = 0, raf = 0, over = false; renderer.setPixelRatio(ratio);
  function size() { const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = clamp((state.view === "Eyes" ? 68 : 55) * (w < h ? 1.25 : 1), 30, 90); camera.updateProjectionMatrix(); }
  const watch = new ResizeObserver(size); watch.observe(root);
  function paint(now) { sparkle(now); settle(); if (mirror) { pond.waveT = state.clock; if (ratio > 0.8) mirror.update(renderer, camera, canvas.width / 2, canvas.height / 2); else mirror.off(); } renderer.render(scene, camera); }
  function step(seconds) { const n = Math.max(1, Math.round(seconds / STEP)); for (let i = 0; i < n; i++) one(STEP); aim(seconds); }
  function draw() { size(); aim(STEP); paint(true); }
  function frame(t) {
    if (over) return; raf = requestAnimationFrame(frame); const real = Math.min(0.1, (t - last) / 1000 || STEP); last = t; pad(real); if (noteT > 0 && (noteT -= real) <= 0) hud();
    if (!state.paused && !state.won) { const n = Math.max(1, Math.ceil(real / 0.02)); for (let i = 0; i < n; i++) one(real / n); } aim(real); paint();
    slow = slow * 0.95 + real * 0.05; if (slow > 0.026 && ratio > 0.75 && t > 3000) { ratio = Math.max(0.75, ratio * 0.8); renderer.setPixelRatio(ratio); size(); slow = STEP; }   // a slow computer gets a coarser picture, not a slower game
  }
  gates(); size(); hud(); aim(1); await renderer.compileAsync(scene, camera); if (!opt.still) raf = requestAnimationFrame(frame);
  function stop() { over = true; cancelAnimationFrame(raf); watch.disconnect(); off.forEach((f) => f()); if (document.pointerLockElement === canvas) document.exitPointerLock(); if (audio) audio.close(); if (mirror) mirror.dispose(); world.free(); renderer.dispose(); renderer.forceContextLoss(); root.textContent = ""; }
  return { paint, mirror, emitters, state, keys, stick, things, step, draw, begin, pause, restart, view, place: (x, y, z) => place(V(x, y, z)), stop, scene, camera, renderer, env, game: G, size: { height: H, radius: R }, acts, get standing() { return standing; }, get heading() { return heading; }, floor, spawn, fight, doll };
}
