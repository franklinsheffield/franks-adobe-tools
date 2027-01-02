// Pixel Scape games: characters. How one stands, walks, rolls, falls and hits (Doll), what the player can do beyond walking, and enemies that
// guard, notice, chase, strike, get hurt and go down. Part of player.js, which owns the world, the clock and the keys.
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TAU = Math.PI * 2, near = (d) => d - TAU * Math.round(d / TAU), soft = (dt, k) => 1 - Math.exp(-dt * k);
const LOOPS = ["idle", "walk", "run", "sprint", "guard", "crouch", "sneak", "swim", "tread"], ELSE = { sprint: "run", run: "walk", walk: "idle", sneak: "walk", crouch: "idle", guard: "idle", swim: "walk", tread: "idle", jump: "idle" };   // what stands in for a move a body doesn't have

// stand a model on its feet inside a holder that has its feet at 0 and turns: the model then looks along the holder's +Z
export function sit(scene, n) {
  const T = V(), Q = new THREE.Quaternion(), S = V(); n.matrixWorld.decompose(T, Q, S); const own = new THREE.Box3().setFromObject(n, true), at = V((own.min.x + own.max.x) / 2, own.min.y, (own.min.z + own.max.z) / 2), size = own.getSize(V());
  const way = (n.userData.pixelScape || {}).face || 0, face = V(Math.sin(way), 0, Math.cos(way)).applyQuaternion(Q), heading = Math.atan2(face.x, face.z), seat = new THREE.Group(); scene.add(seat); seat.position.copy(at); seat.rotation.order = "YXZ"; seat.rotation.y = heading; seat.updateMatrixWorld(true); seat.attach(n); return { at, size, heading, seat, scale: S.z };
}

export class Doll {
  constructor(gltf, n, seat, scale) {
    this.n = n; this.seat = seat; this.scale = scale; this.home = n.position.clone(); this.mix = new THREE.AnimationMixer(n); this.acts = {}; this.over = null; this.beat = 0; this.tilt = 0; this.jolt = 0;
    gltf.animations.forEach((a, i) => {
      const x = (gltf.parser.json.animations[i].extras || {}).pixelScape; if (!x || !x.move || !a.tracks.length || !THREE.PropertyBinding.findNode(n, THREE.PropertyBinding.parseTrackName(a.tracks[0].name).nodeName)) return;
      const act = this.mix.clipAction(a); act.play(); if (!LOOPS.includes(x.move)) { act.setLoop(THREE.LoopOnce); act.clampWhenFinished = true; act.paused = true; } const w = x.move === "idle" ? 1 : 0; act.setEffectiveWeight(w); this.acts[x.move] = { act, w, x, speed: (x.speed || 0) * scale, long: a.duration };
    });
    this.any = !!this.acts.idle;
  }
  has(m) { return !!this.acts[m]; }
  long(m) { const a = this.acts[m]; return a ? a.long : 0; }
  // one move over everything else. o = { rate, back: plays it backwards, hold: stays in its last picture }
  once(m, o) { this.over = Object.assign({ m, t: 0, rate: 1, long: this.long(m) || 0.6 }, o); return this.over.long / this.over.rate; }
  free() { this.over = null; }
  path(m, t) { const a = this.acts[m], r = a && a.x.drift; return a ? a.speed * t + (r ? row(r, t / a.long) * this.scale : 0) : 0; }   // how far a move has carried its body by then
  step(dt, want, went) {
    const O = this.over; if (O) { O.t += dt * O.rate; if (O.t >= O.long && !O.hold) this.over = null; } const go = {};
    if (this.over && this.acts[O.m]) { go[O.m] = 1; this.acts[O.m].act.time = clamp(O.back ? O.long - O.t : O.t, 0, O.long - 1e-3); } else for (let k in want) { const w = want[k]; if (!(w > 0)) continue; while (!this.acts[k] && ELSE[k]) k = ELSE[k]; go[k] = (go[k] || 0) + w; }
    let up = 0, on = 0; const k = soft(dt, O ? 20 : 12); for (const m in this.acts) {
      const a = this.acts[m]; a.w += ((go[m] || 0) - a.w) * k; a.act.setEffectiveWeight(a.w); if (m === "walk" || m === "run" || m === "sprint" || m === "sneak") a.act.setEffectiveTimeScale(clamp(went / (a.speed || 1), 0.5, 2.2));
      if (a.w > 0.001) { const u = a.act.time / a.long; if (a.x.drift) on += a.w * row(a.x.drift, u) * this.scale; if (a.x.lift) up += a.w * row(a.x.lift, u) * this.scale; }
    }
    if (this.any) this.mix.update(dt); this.n.position.copy(this.home); this.n.position.y -= up; this.n.position.z -= on; this.jolt *= 1 - soft(dt, 9); this.n.position.z -= this.jolt;
    if (!this.any) { this.beat += dt * clamp(went, 0, 6) * 2.4; this.n.position.y += Math.abs(Math.sin(this.beat)) * 0.14 * clamp(went, 0, 1); if (O && O.t < O.long) this.n.position.z += Math.sin(Math.PI * O.t / O.long) * 0.5; }   // no bones: it hops along and lunges
    this.seat.rotation.z += (this.tilt - this.seat.rotation.z) * soft(dt, 7);
  }
}
const row = (r, u) => { const k = clamp(u, 0, 1) * (r.length - 1), i = Math.min(r.length - 2, Math.floor(k)); return r[i] + (r[i + 1] - r[i]) * (k - i); };

// a sword for the right hand: it points where the thumb does, which is ahead when the arm hangs down
export function arm(doll, H) {
  const a = doll.acts.sword, name = a && a.x.hand; if (!name) return null; let bone = null, skin = null; doll.n.traverse((o) => { if (o.isBone && !bone && (o.userData.name || o.name) === name) bone = o; if (o.isSkinnedMesh) skin = skin || o; }); if (!bone || !skin) return null;
  const inv = skin.skeleton.boneInverses[skin.skeleton.bones.indexOf(bone)]; if (!inv) return null; const steel = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 1, roughness: 0.25 }), dark = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.8 }), g = new THREE.Group(), k = H / 1.8;
  const part = (w, h, d, z, m) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w * k, h * k, d * k), m); q.position.z = z * k; q.castShadow = true; g.add(q); return q; }; part(0.035, 0.035, 0.24, 0, dark); part(0.06, 0.24, 0.04, 0.13, steel); const blade = part(0.018, 0.075, 0.78, 0.53, steel), P = blade.geometry.attributes.position; for (let i = 0; i < P.count; i++) if (P.getZ(i) > 0) P.setY(i, P.getY(i) * 0.35); blade.geometry.computeVertexNormals();
  bone.updateWorldMatrix(true, false); const z = bone.getWorldScale(V()), turn = new THREE.Quaternion(), t = V(), s = V(); inv.decompose(t, turn, s); g.quaternion.copy(turn); g.scale.set(1 / z.x, 1 / z.y, 1 / z.z); g.visible = false; bone.add(g); return g;
}

/* w = { scene, gltf, world, nodes: the enemies, G, SET: what the player can do, water, SKIN, doll, H, R, pos, vel, state, me, body, floor(x, y, z, far), clear(a, b) -> nothing solid between,
         heading(to): reads or sets where the player's body looks, aim(): where the camera looks, things, beep(list, len, vol), hud(), die(), left(): called when an enemy falls } */
export function createFight(w) {
  const { scene, world, G, state, pos, vel, beep } = w, SOLIDS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, NOROT = { x: 0, y: 0, z: 0, w: 1 }, can = (k) => w.SET.includes(k), foes = [];
  let seed = 7; const rnd = (a, b) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return a + (b - a) * seed / 4294967296; };   // the same game every time
  const ctl = world.createCharacterController(w.SKIN); ctl.setMaxSlopeClimbAngle(50 * Math.PI / 180); ctl.setMinSlopeSlideAngle(58 * Math.PI / 180); ctl.setApplyImpulsesToDynamicBodies(true); ctl.setCharacterMass(70);

  // ---- enemies
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), bearing = (a, b) => Math.atan2(b.x - a.x, b.z - a.z), bar = (col) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: col, toneMapped: false, fog: false })); s.visible = false; s.renderOrder = 10; scene.add(s); return s; };
  for (const n of w.nodes) {
    const x = n.userData.pixelScape || {}, q = sit(scene, n), doll = new Doll(w.gltf, n, q.seat, q.scale), beast = !!x.creature, H = clamp(q.size.y, 0.3, 12), long = Math.max(q.size.x, q.size.z), R = clamp(beast ? Math.min(q.size.x, q.size.z) * 0.5 : !doll.any ? (q.size.x + q.size.z) * 0.22 : 0.3 * H / 1.8, 0.1, beast || !doll.any ? 3 : H * 0.45), half = Math.max(0.01, H / 2 - R), mid = Math.max(H / 2, R + 0.01);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(q.at.x, q.at.y + mid, q.at.z)), col = world.createCollider(RAPIER.ColliderDesc.capsule(half, R), body), sword = arm(doll, H); if (sword) sword.visible = true; if (x.tint) n.traverse((o) => { if (o.isSkinnedMesh) { o.material = o.material.clone(); o.material.color.multiply(new THREE.Color(x.tint)); } });   // so that nobody mistakes it for the player
    const f = { node: n, doll, beast, H, R, mid, body, col, sword, x, on: true, home: q.at.clone(), face: q.heading, pos: q.at.clone(), vel: V(), yaw: q.heading, max: x.health || 4, might: x.might || 1, sees: x.sees || 10, way: x.way || "Stands guard", back: bar(0x101418), fill: bar(0xff5a4d) };
    f.blows = beast ? ["strike", "stomp"].filter((m) => doll.has(m)) : ["jab", "cross", "kick", "sword", "swipe"].filter((m) => doll.has(m)); if (!f.blows.length) f.blows = ["lunge"]; f.half = beast && q.size.z >= q.size.x ? Math.max(0, long / 2 - R) : 0; f.reach = (beast ? 0.3 + 0.12 * long : f.sword ? 1.35 * H / 1.8 : 0.75 * H / 1.8) + (doll.any ? 0 : 0.35);
    const r = doll.acts.run || doll.acts.walk; f.fast = clamp(r ? r.speed * 1.5 : 2.6, 1.6, 5); f.slow = clamp(doll.acts.walk ? doll.acts.walk.speed : 1.2, 0.4, 2); f.fill.center.set(0, 0.5); foes.push(f); calm(f);
  }
  // how far the player is from its body: a round one, or a long one with a head and a tail end
  function gapTo(f) { const c = Math.sin(f.yaw), d = Math.cos(f.yaw), u = clamp((pos.x - f.pos.x) * c + (pos.z - f.pos.z) * d, -f.half, f.half); return Math.hypot(pos.x - f.pos.x - c * u, pos.z - f.pos.z - d * u) - f.R - w.R; }
  function nudge(f) {   // nobody stands inside a beast: its body pushes them out
    if (!f.half || hero.out > 0 || pos.y > f.pos.y + f.H * 0.8 || pos.y + w.H < f.pos.y) return; const g = gapTo(f); if (g >= 0) return; const c = Math.sin(f.yaw), d = Math.cos(f.yaw), u = clamp((pos.x - f.pos.x) * c + (pos.z - f.pos.z) * d, -f.half, f.half), x = pos.x - f.pos.x - c * u, z = pos.z - f.pos.z - d * u, l = Math.hypot(x, z), k = Math.min(0.1, -g); w.push(l > 1e-3 ? x / l * k : c * k, l > 1e-3 ? z / l * k : d * k);
  }
  function calm(f) { Object.assign(f, { mode: "rest", t: 0, hp: f.max, rest: 0.5, goal: null, lost: 0, hit: false, stuck: 0, side: 1, shown: 0, grounded: true, count: 0 }); f.on = true; f.pos.copy(f.home); f.vel.set(0, 0, 0); f.yaw = f.face; f.doll.free(); f.doll.tilt = 0; f.doll.jolt = 0; f.col.setEnabled(true); put(f); }
  function put(f) { f.body.setTranslation({ x: f.pos.x, y: f.pos.y + f.mid + w.SKIN, z: f.pos.z }, true); f.doll.seat.position.copy(f.pos); f.doll.seat.rotation.y = f.yaw; }
  const eyes = (p, h) => V(p.x, p.y + h * 0.85, p.z), alive = () => foes.filter((f) => f.on).length, angry = (f) => ["notice", "chase", "wait", "blow", "hurt", "down", "up"].includes(f.mode), set = (f, mode) => { f.mode = mode; f.t = 0; };
  function spots(f) {   // does it see or hear the player?
    if (hero.out > 0) return false; const d = flat(f.pos, pos), quiet = hero.sneak, run = Math.hypot(vel.x, vel.z) > G.speed * 1.2; if (Math.abs(pos.y - f.pos.y) > Math.max(4, f.sees / 2) || d > f.sees * (quiet ? 0.5 : 1)) return false;
    if (d > f.R + w.R + (quiet ? 0.4 : run ? 4 : 1.8) && Math.abs(near(bearing(f.pos, pos) - f.yaw)) > 1.2) return false; return w.clear(eyes(f.pos, f.H), eyes(pos, w.H));
  }
  function wake(f) { if (angry(f) || !f.on) return; set(f, "notice"); f.rest = f.doll.has("roar") ? Math.min(1.9, f.doll.once("roar", { rate: 1.7 })) : 0.45; beep(f.beast ? [90, 70, 60] : [300, 380], 0.09); foes.forEach((o) => { if (o !== f && o.on && !angry(o) && flat(o.pos, f.pos) < 8 && w.clear(eyes(o.pos, o.H), eyes(f.pos, f.H))) { set(o, "notice"); o.rest = 0.7; } }); }
  function strike(f, dmg, hard, sly) {   // the player's blow lands. sly = it had seen nothing when the arm went back
    const unseen = !angry(f) || (sly && f.mode === "notice"); f.hp -= unseen ? (G.set === "Sneaker" ? f.hp : dmg * 2) : dmg; f.shown = 4; f.doll.jolt = 0.16; f.count++; beep(hard ? [150, 90] : [190, 120], 0.05, 1.2); const a = bearing(pos, f.pos); f.vel.x = Math.sin(a) * (hard ? 3.5 : 1.6) / Math.max(1, f.R * 2); f.vel.z = Math.cos(a) * (hard ? 3.5 : 1.6) / Math.max(1, f.R * 2); f.yaw += near(a + Math.PI - f.yaw) * (f.beast ? 0.2 : 0.8);
    if (f.hp <= 0) {
      f.hp = 0; f.on = false; set(f, "dead"); f.col.setEnabled(false); if (f.doll.has("rise")) f.doll.once("rise", { back: true, rate: 2, hold: true }); else if (f.doll.has("out")) f.doll.once(hard && f.doll.has("down") ? "down" : "out", { rate: 1.2, hold: true }); else f.doll.tilt = 1.5; beep([240, 180, 120], 0.09); w.left();
    } else if (hard && f.count >= 3 && f.doll.has("down")) { f.count = 0; set(f, "down"); f.doll.once("down", { hold: true }); } else if (!(f.beast && f.mode === "blow")) { set(f, "hurt"); f.rest = f.beast ? 0.25 : 0.4; if (f.doll.has("hurt")) f.doll.once("hurt", { rate: 0.9 }); else f.doll.free(); }   // a creature in the middle of its blow is not stopped by a punch
  }
  function think(f, dt) {
    const d = flat(f.pos, pos), gap = gapTo(f), to = bearing(f.pos, pos); f.t += dt; f.shown = Math.max(0, f.shown - dt); let go = 0, look = null, way = null;
    if (hero.out > 0 && ["chase", "wait", "notice"].includes(f.mode)) set(f, "rest");
    if (f.mode === "rest") {
      if (f.way === "Hunts you" && state.time > 1 && !(hero.out > 0)) { set(f, "chase"); } else if (spots(f)) wake(f); else {
        const away = flat(f.pos, f.home); if (!f.goal && (away > (f.way === "Walks about" ? 7 : 0.5))) f.goal = f.home.clone(); if (!f.goal && f.way === "Walks about" && f.t > f.rest) { const a = rnd(0, TAU), r = rnd(1.5, 5); f.goal = V(f.home.x + Math.sin(a) * r, f.home.y, f.home.z + Math.cos(a) * r); f.t = 0; }
        if (f.goal) { if (flat(f.pos, f.goal) < 0.3 || f.t > 9) { f.goal = null; f.t = 0; f.rest = rnd(1.2, 3.5); } else { look = bearing(f.pos, f.goal); go = f.slow; } } else if (f.way === "Stands guard") look = f.face;
      }
    } else if (f.mode === "notice") { look = to; if (f.t > f.rest) set(f, "chase"); }
    else if (f.mode === "chase") {
      look = to; f.lost = f.way === "Hunts you" || (d < f.sees * 1.8 && w.clear(eyes(f.pos, f.H), eyes(pos, w.H))) ? 0 : f.lost + dt; if (f.lost > 5) { f.lost = 0; f.goal = f.home.clone(); set(f, "rest"); }
      else if (gap <= f.reach * 0.8 && Math.abs(pos.y - f.pos.y) < Math.max(1.2, f.H * 0.8)) { set(f, "wait"); f.rest = rnd(0.1, 0.35); } else go = f.fast;
    } else if (f.mode === "wait") {   // in front of the player: who strikes next? Two at the most
      look = to; if (gap > f.reach) set(f, "chase"); else if (gap < 0.1 && !f.beast) { way = to + Math.PI; go = f.slow * 0.7; }
      if (f.mode === "wait" && f.t > f.rest && Math.abs(near(to - f.yaw)) < 0.5 && foes.filter((o) => o.mode === "blow").length < 2) { const m = f.blows[Math.floor(rnd(0, f.blows.length - 1e-6))], a = f.doll.acts[m], rate = f.beast ? 1.15 : m === "sword" || m === "swipe" ? 1.1 : 1; set(f, "blow"); f.hit = false; f.long = f.doll.once(m, { rate }); f.land = a && a.x.hit ? a.x.hit / rate : f.long * 0.5; if (!a) f.land = f.long * 0.5; f.hard = m === "stomp" || m === "kick" || m === "sword"; f.long = Math.min(f.long, f.land + 0.75); }
    } else if (f.mode === "blow") {
      if (f.t < f.land * 0.7) look = to; if (!f.hit && f.t >= f.land) { f.hit = true; if (gap <= f.reach + 0.15 && Math.abs(near(to - f.yaw)) < 0.9 && Math.abs(pos.y - f.pos.y) < Math.max(1, f.H * 0.7) && w.clear(eyes(f.pos, f.H), eyes(pos, w.H))) hurt(f); } if (f.t > f.long) { set(f, "wait"); f.rest = rnd(0.4, 1.1); }
    } else if (f.mode === "hurt") { if (f.t > f.rest) { set(f, "chase"); } } else if (f.mode === "down") { if (f.t > 1.5) { set(f, "up"); f.rest = f.doll.has("up") ? f.doll.once("up", { rate: 1.3 }) : 0.1; } } else if (f.mode === "up") { if (f.t > f.rest) set(f, "chase"); }
    // turn, then walk that way. Something in the way: round it on one side, then the other. Never over an edge or into deep water
    if (look != null) { const k = near(look - f.yaw); f.yaw += clamp(k, -dt * 9, dt * 9); if (Math.abs(k) > 1.4) go *= 0.2; } let a = way == null ? look : way; if (go && a != null) { if (f.round > 0) { f.round -= dt; a += f.side * 1.15; if (way == null) f.yaw += near(a - f.yaw) * soft(dt, 8); } const e = f.R + 0.45, x = f.pos.x + Math.sin(a) * e, z = f.pos.z + Math.cos(a) * e, y = w.floor(x, f.pos.y + 0.6, z, 12); if (f.grounded && (y == null || y < f.pos.y - Math.max(1, f.H * 0.6) || (w.water != null && y < w.water - f.H * 0.55))) go = 0; }
    const push = f.mode === "hurt" || f.mode === "down" || f.mode === "dead" ? 3 : 10, k = soft(dt, push), vx = go ? Math.sin(a) * go : 0, vz = go ? Math.cos(a) * go : 0; f.vel.x += (vx - f.vel.x) * k; f.vel.z += (vz - f.vel.z) * k; f.vel.y = Math.max(-40, f.vel.y - G.gravity * dt); let went = 0;
    if (f.on && (go || !f.grounded || Math.hypot(f.vel.x, f.vel.z) > 0.03 || (Math.floor(state.clock * 6) !== Math.floor((state.clock - dt) * 6)))) {   // one that stands still only feels for the ground now and then
      if (f.grounded) { ctl.enableSnapToGround(0.25 * f.H); ctl.enableAutostep(0.25 * f.H, 0.1, true); } else { ctl.disableSnapToGround(); ctl.disableAutostep(); } ctl.computeColliderMovement(f.col, { x: f.vel.x * dt, y: Math.min(-1e-4, f.vel.y * dt), z: f.vel.z * dt }, SOLIDS); const m = ctl.computedMovement(); f.grounded = ctl.computedGrounded(); if (f.grounded) f.vel.y = -1; f.pos.x += m.x; f.pos.y += m.y; f.pos.z += m.z; went = Math.hypot(m.x, m.z) / dt;
      if (go > 0.5 && went < go * 0.25 && f.mode !== "wait") { f.stuck += dt; if (f.stuck > 0.25) { f.stuck = 0; f.side = -f.side; f.round = 0.9; } } else f.stuck = 0; if (f.pos.y < w.deep) { f.hp = 0; f.on = false; f.mode = "dead"; f.col.setEnabled(false); f.doll.seat.visible = false; w.left(); }
    }
    put(f); const run = f.doll.acts.run ? f.doll.acts.run.speed : f.fast, wk = f.doll.acts.walk ? f.doll.acts.walk.speed || 1 : 1, r = clamp((went - wk) / Math.max(0.1, run - wk), 0, 1), still = Math.max(0, 1 - went / wk), g = ["wait", "blow", "hurt", "chase", "notice"].includes(f.mode); f.doll.step(dt, went > wk ? { run: r, walk: 1 - r } : { walk: 1 - still, [g ? "guard" : "idle"]: still }, went);
    const show = f.on && f.shown > 0 && f.hp < f.max, wide = clamp(f.H * 0.5, 0.5, 1.6); f.back.visible = f.fill.visible = show; if (show) { const y = f.pos.y + f.H * 1.08 + 0.12; f.back.position.set(f.pos.x, y, f.pos.z); f.back.scale.set(wide + 0.04, 0.1, 1); f.fill.position.copy(f.back.position); f.fill.scale.set(Math.max(0.001, wide * f.hp / f.max), 0.06, 1); f.fill.center.set(0.5 * wide / Math.max(0.001, wide * f.hp / f.max), 0.5); }
  }

  // ---- the player
  const doll = w.doll, acts = doll ? doll.acts : {}, hero = { hp: G.health, max: G.health, busy: null, sneak: false, block: 0, safe: 0, out: 0, stun: 0, calm: 9, combo: 0, again: 0, drawn: false, taps: {}, held: {} }, blade = doll && can("sword") ? arm(doll, w.H) : null, size = w.H / 1.8;
  const BLOWS = [["jab", 1.5], ["cross", 1.5], ["kick", 1.35]], BEAST = [["strike", 1.7], ["stomp", 1.6]], beastly = !!acts.strike;
  const key = (k, on) => { if (on && !hero.held[k]) { hero.taps[k] = 0.25; if (k === "swap" && can("sword") && !beastly && !hero.busy) { hero.drawn = !hero.drawn; if (blade) blade.visible = hero.drawn; beep(hero.drawn ? [500, 900] : [700, 400], 0.04, 0.5); w.say(hero.drawn ? "Sword" : "Fists"); } } hero.held[k] = on; };
  const face = (a) => w.heading(a), eyesOnly = () => w.view() === "Eyes";
  function target(wide, far) { let best = null, least = 1e9; const eye = eyesOnly(), a = w.aim(), b = w.heading(); for (const f of foes) { if (!f.on || Math.abs(f.pos.y - pos.y) > Math.max(1.4, f.H)) continue; const d = gapTo(f), to = bearing(pos, f.pos), off = Math.min(Math.abs(near(to - a)), eye ? 9 : Math.abs(near(to - b))); if (d < far && (off < wide || d < 0.25) && d + off < least) { least = d + off; best = f; } } return best; }
  function swing() {   // the next blow. It turns to whoever is close and roughly ahead
    const list = beastly ? BEAST.filter((q) => acts[q[0]]) : hero.drawn ? [["sword", 1.45]] : BLOWS, [m, rate] = list[hero.again > 0 ? hero.combo % list.length : 0], a = acts[m], reach = (beastly ? w.long / 2 - w.R + 0.6 : m === "sword" ? 1.5 * size : m === "kick" ? 1.05 * size : 0.9 * size), t = target(1.3, reach + 1.2); to = t ? bearing(pos, t.pos) : eyesOnly() ? w.aim() : w.heading(); hero.combo = hero.again > 0 ? hero.combo + 1 : 1; face(to);
    const long = doll ? doll.once(m, { rate }) : 0.5, land = a && a.x.hit ? a.x.hit / rate : 0.18; hero.busy = { kind: "blow", m, to, sly: foes.filter((f) => !angry(f)), t: 0, long: Math.min(long, land + 0.34), land, reach, done: false, step: t && gapTo(t) > reach * 0.6 ? 2.6 : 0.7 }; beep([420, 260], 0.03, 0.4);
  }
  function land(b) {
    const hard = b.m === "kick" || b.m === "sword" || b.m === "stomp", dmg = hard ? 2 : 1, a = w.heading(), wide = b.m === "sword" || b.m === "stomp" ? 1.3 : 0.8, got = foes.filter((f) => f.on && f.mode !== "down" && gapTo(f) <= b.reach && (Math.abs(near(bearing(pos, f.pos) - a)) < wide || (f.half && gapTo(f) < 0.3 && Math.abs(near(bearing(pos, f.pos) - a)) < 1.6)) && Math.abs(f.pos.y - pos.y) < Math.max(1.2, f.H * 0.9) && w.clear(eyes(pos, w.H), eyes(f.pos, f.H))).sort((p, q) => flat(p.pos, pos) - flat(q.pos, pos));
    (wide > 1 ? got : got.slice(0, 1)).forEach((f) => strike(f, dmg * (beastly ? 2 : 1), hard, b.sly.includes(f))); if (got.length) state.hits = (state.hits || 0) + 1;
    for (const t of w.things) if (t.role === "Push" && t.on && t.body) { const p = t.body.translation(); if (flat(p, pos) < b.reach + w.R + 0.5 && Math.abs(near(bearing(pos, p) - a)) < wide && Math.abs(p.y - pos.y - w.H / 2) < w.H) { const k = hard ? 90 : 45; t.body.applyImpulse({ x: Math.sin(a) * k, y: k * 0.35, z: Math.cos(a) * k }, true); } }
  }
  function hurt(f) {   // an enemy's blow reaches the player
    if (hero.out > 0 || hero.safe > 0 || state.won || (hero.busy && hero.busy.kind === "roll" && hero.busy.t < hero.busy.long * 0.75)) return; const from = bearing(pos, f.pos), a = w.heading();
    if (hero.block > 0 && Math.abs(near(from - a)) < 1.3) { beep([900, 1200], 0.03, 0.8); vel.x -= Math.sin(from) * 2.5; vel.z -= Math.cos(from) * 2.5; state.blocked = (state.blocked || 0) + 1; if (hero.block < 0.3 && !f.beast) { set(f, "hurt"); f.rest = 1.1; if (f.doll.has("hurt")) f.doll.once("hurt", { rate: 0.4 }); f.shown = 2; } return; }   // raised at the last moment, a block throws them off
    hero.hp -= f.might; hero.calm = 0; hero.safe = 0.8; hero.busy = null; hero.stun = 0.32; vel.x = -Math.sin(from) * (f.hard ? 5 : 3); vel.z = -Math.cos(from) * (f.hard ? 5 : 3); state.hurt = 1; beep([160, 110], 0.08, 1.3); if (doll) { doll.jolt = 0.15; if (hero.hp > 0) { if (doll.has("hurt")) doll.once("hurt"); else doll.free(); } }
    if (hero.hp <= 0) { hero.hp = 0; hero.out = 2; if (doll) { if (doll.has("out")) doll.once("out", { rate: 1.4, hold: true }); else if (doll.has("rise")) doll.once("rise", { back: true, rate: 2, hold: true }); else doll.tilt = 1.5; } } w.hud();
  }
  // before the player moves: what the keys ask for. dir = where to, fast = how fast; gives back the speed, and may turn dir
  function before(dt, dir, fast) {
    const T = hero.taps, tap = (k) => { if (T[k] > 0) { T[k] = 0; return true; } return false; }; for (const k in T) if (T[k] > 0) T[k] -= dt; hero.safe = Math.max(0, hero.safe - dt); hero.again = Math.max(0, hero.again - dt); state.hurt = Math.max(0, (state.hurt || 0) - dt * 2.5); hero.calm += dt;
    if (hero.hp < hero.max && hero.out <= 0 && hero.calm > 6) { const was = Math.ceil(hero.hp); hero.hp = Math.min(hero.max, hero.hp + dt * 0.5); if (Math.ceil(hero.hp) !== was) w.hud(); }   // left in peace, you recover
    if (hero.out > 0) { dir.set(0, 0, 0); hero.sneak = false; hero.block = 0; if ((hero.out -= dt) <= 0) { hero.out = 0; w.die(); } return 0; } if (hero.stun > 0) { hero.stun -= dt; return fast * 0.25; }
    const swim = state.swimming, dry = state.grounded && !swim, b = hero.busy; hero.block = can("block") && !beastly && hero.held.block && dry && !b ? hero.block + dt : 0; hero.sneak = can("sneak") && !!hero.held.sneak && dry && !b;
    if (b) {
      const was = b.t; b.t += dt; face(b.to); if (b.kind === "blow") { if (!b.done && b.t >= b.land) { b.done = true; land(b); hero.again = 0.9; } if (b.t >= b.long) hero.busy = null; if (b.done && T.roll > 0) hero.busy = null; const a = w.heading(); dir.set(Math.sin(a), 0, Math.cos(a)); return b.t < b.land ? b.step : 0; }
      dir.copy(b.dir); if (b.t >= b.long) hero.busy = null; return doll && doll.has("roll") ? clamp((doll.path("roll", b.t * b.rate) - doll.path("roll", was * b.rate)) / dt, 0, 12) : 6 * (1 - b.t / b.long);
    }
    if (can("roll") && dry && tap("roll") && !beastly) { const a = dir.lengthSq() > 0.01 ? Math.atan2(dir.x, dir.z) : w.view() === "Eyes" ? w.aim() : w.heading(), rate = 1.6; face(a); dir.set(Math.sin(a), 0, Math.cos(a)); const long = doll && doll.has("roll") ? doll.once("roll", { rate }) : 0.6; hero.busy = { kind: "roll", to: a, t: 0, long: long * 0.86, rate, dir: dir.clone() }; hero.block = 0; beep([200, 260], 0.05, 0.4); return 3; }
    if (can("hit") && dry && tap("hit")) { swing(); return 0; }
    if (hero.block) { const t = target(1.6, 4); face(t ? bearing(pos, t.pos) : eyesOnly() ? w.aim() : w.heading()); return fast * 0.35; } return hero.sneak ? Math.min(fast, G.speed) * 0.4 : fast;
  }
  const facing = () => !!(hero.busy || hero.block || hero.stun > 0 || hero.out > 0);   // the body looks where the fight is, not where it walks
  function step(dt) { for (const f of foes) { if (f.mode === "dead") { f.t += dt; if (f.t < 4 || f.doll.over) { if (f.t < 4) { put(f); f.doll.step(dt, { idle: 1 }, 0); } f.back.visible = f.fill.visible = false; } } else { think(f, dt); nudge(f); } } if (foes.length) world.propagateModifiedBodyPositionsToColliders(); }
  function reset(all) { Object.assign(hero, { hp: hero.max, busy: null, block: 0, safe: 1, out: 0, stun: 0, calm: 9, sneak: false }); hero.taps = {}; state.hurt = 0; if (doll) { doll.free(); doll.tilt = 0; } for (const f of foes) { if (all || f.on) calm(f); if (all) f.doll.seat.visible = true; } if (all && blade) { hero.drawn = false; blade.visible = false; } }
  return { foes, hero, key, before, step, reset, facing, left: alive, fighting: () => can("hit") && (hero.drawn || hero.again > 0 || foes.some((f) => f.on && angry(f) && flat(f.pos, pos) < 7)), loose: () => { hero.held = {}; }, blade };
}
