// Pixel Scape creature rigs in the window: the Creature card finds or places the bones of any model, and draws them over it.
// The engine is engine/creature.js. A rig lives in o.rig = { creature: rig }, replaced, never changed; the moves are picked in the Moves card (char-app.js).
// app.js calls createCreatures(h), tune(false) while a dial moves and tune(true) after every change. Desktop app only.
import * as THREE from "three";
import { worldHooks } from "./view3d.js";
import { setResting } from "./char-app.js";

const load = window.require;   // not "req": web/build.js bundles everything a renderer file asks for by that name
const COLOURS = { body: 0xffffff, leg: 0x5effc8, arm: 0x46b4ff, claw: 0xff5a5a, neck: 0xffd24a, tail: 0xb98cff, wing: 0xff8ad8, jaw: 0xff9a3c, tentacle: 0x7dff5a, shell: 0x9aa4b2 };
let CR = null, PT = null;
export const bones = { on: false, films: false, lines: null };   // films: also in rendered pictures, for showing how a rig works

/* ---------- the bones over the model: one drawing for all of them ---------- */
const col = new THREE.Color();
function draw(geo, lines, thick) {   // each bone is a slim double pyramid from joint to joint, with a small diamond on each joint
  const pos = [], rgb = [], a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), tri = (c, k, ...pts) => { for (const p of pts) { pos.push(p.x, p.y, p.z); rgb.push(c.r * k, c.g * k, c.b * k); } };
  for (const q of lines) {
    a.fromArray(q.a); b.fromArray(q.b); d.subVectors(b, a); const l = d.length() || 1e-6; d.divideScalar(l); u.set(0, 1, 0); if (Math.abs(d.y) > 0.9) u.set(1, 0, 0); v.crossVectors(d, u).normalize(); u.crossVectors(v, d); const r = Math.min(thick, l * 0.18) * (q.picked ? 1.5 : 1), mid = a.clone().addScaledVector(d, l * 0.18); col.set(q.picked ? 0xffffff : COLOURS[q.role] || 0xffffff);
    const ring = [0, 1, 2, 3].map((k) => mid.clone().addScaledVector(u, r * Math.cos(k * Math.PI / 2)).addScaledVector(v, r * Math.sin(k * Math.PI / 2))); for (let k = 0; k < 4; k++) { const p = ring[k], n = ring[(k + 1) % 4], f = 0.62 + 0.38 * (k / 3); tri(col, f, a, p, n); tri(col, f * 0.9, p, b, n); }
    for (const c of [a, b]) { const s = r * 0.8, X = [c.clone().add(new THREE.Vector3(s, 0, 0)), c.clone().add(new THREE.Vector3(0, 0, s)), c.clone().add(new THREE.Vector3(-s, 0, 0)), c.clone().add(new THREE.Vector3(0, 0, -s))], up = c.clone().add(new THREE.Vector3(0, s, 0)), dn = c.clone().add(new THREE.Vector3(0, -s, 0)); for (let k = 0; k < 4; k++) { tri(col, 1, X[k], up, X[(k + 1) % 4]); tri(col, 0.7, X[(k + 1) % 4], dn, X[k]); } }
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
}
function show(world, sc) {
  const live = bones.world === world, L = (live ? bones.on : bones.films) && bones.lines ? bones.lines(sc) : [];
  if (!L.length) { if (world.bones) world.bones.visible = false; return; }
  if (!world.bones) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9, fog: false, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 30; m.raycast = () => {}; world.bones = m; world.scene.add(m);
    const was = world.dispose; world.dispose = function () { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); this.bones = null; this.dispose = was; was.call(this); };
  }
  world.bones.geometry.dispose(); world.bones.geometry = new THREE.BufferGeometry(); draw(world.bones.geometry, L, L[0].thick); world.bones.visible = true;
}
worldHooks.sync.push(show);

/* h = { vp, canvas, scene(), selected(), commit(), changed(kind), say(text, isError), chars, time() } */
export function createCreatures(h) {
  CR = load("../engine/creature.js"); PT = load("../engine/particles.js"); const MO = load("../engine/motion.js"), view = { role: "leg", limb: 0, joint: 0 }; bones.world = h.vp.world;
  let placing = null, work = {};
  const can = (o) => !!o && o.type === "mesh" && !!o.mesh && !o.plant && !(o.rig && o.rig.glb), me = () => (can(h.selected()) ? h.selected() : null), rigOf = (o) => (o && o.rig && o.rig.creature) || null, is = () => !!rigOf(me());
  const set = (o, rig, say) => { o.rig = { creature: CR.clean(rig) }; o.smooth = true; work = {}; h.commit(); h.changed("val"); if (say) h.say(say); };
  const names = (rig) => { const n = {}; rig.limbs.forEach((q) => { n[q.role] = (n[q.role] || 0) + 1; }); const many = { leg: "legs", arm: "arms", claw: "claws", neck: "necks", tail: "tails", wing: "wings", jaw: "jaws", tentacle: "tentacles", shell: "shell pieces" }; return Object.entries(n).map(([k, v]) => v + " " + (v > 1 ? many[k] : k)).join(", ") || "no limbs"; };

  function find() {
    const o = me(); if (!o) { h.say("Select a model first.", true); return; } const old = rigOf(o);
    try { const rig = CR.clean(CR.guess(o.mesh, { face: old ? old.face : 0 })); if (!rig) throw new Error("No limbs found. Place the bones by hand."); bones.on = true; view.limb = view.joint = 0; set(o, rig, "Found " + names(rig) + ". Check the bones, then pick moves in the Moves card."); }
    catch (err) { h.say(String(err.message || err), true); }
  }
  function off() { const o = me(); if (!o || !rigOf(o)) return; delete o.rig; const m = h.scene().motion; if (m) MO.setStrips(m, o.id, []); cancel(); work = {}; h.commit(); h.changed("val"); h.say("Bones removed. It is an ordinary model again."); }

  // ---- placing a chain of joints by clicking on the model
  function start(role) {
    const o = me(); if (!o) { h.say("Select a model first.", true); return; } if (role !== "body" && !rigOf(o)) { h.say("Place the spine first.", true); return; }
    placing = { o, role, pts: [] }; bones.on = true; setResting(o); h.changed("view"); h.say(role === "body" ? "Click along the spine, from the tail end to the head end. Enter finishes, Esc stops." : "Click along the " + role + ", from the body to the tip. Enter finishes, Esc stops.");
  }
  function cancel() { if (!placing) return; placing = null; setResting(null); h.changed("view"); }
  function done() {
    if (!placing) return; const { o, role, pts } = placing; if (pts.length < 2) { h.say("Click at least two places.", true); return; } cancel(); const rig = rigOf(o);
    if (role === "body") set(o, Object.assign({ limbs: [] }, rig, { body: pts }), "Spine placed. Now add the limbs."); else { view.limb = rig.limbs.length; view.joint = 0; const q = { role, pts }; if (role === "jaw") { const n = rig.limbs.findIndex((k) => k.role === "neck"); if (n >= 0) q.on = n; } set(o, Object.assign({}, rig, { limbs: rig.limbs.concat(q) }), "Added a " + role + ". Copy it to the other side, or place the next one."); }
  }
  function inside(o, ray) {   // where a ray goes into the model and where it comes out again: the joint sits halfway
    const p = PT.placeAt(h.scene(), o, h.scene().motion ? h.time() : null), m = p.m, k = [p.s * p.sx, p.s * p.sy, p.s * p.sz], back = (x, y, z) => [(m[0] * x + m[3] * y + m[6] * z) / k[0], (m[1] * x + m[4] * y + m[7] * z) / k[1], (m[2] * x + m[5] * y + m[8] * z) / k[2]], O = back(ray.ox - p.x, ray.oy - p.y, ray.oz - p.z), D = back(ray.dx, ray.dy, ray.dz), v = o.mesh.v, f = o.mesh.f, hits = [];
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3, ax = v[a], ay = v[a + 1], az = v[a + 2], ux = v[b] - ax, uy = v[b + 1] - ay, uz = v[b + 2] - az, wx = v[c] - ax, wy = v[c + 1] - ay, wz = v[c + 2] - az, px = D[1] * wz - D[2] * wy, py = D[2] * wx - D[0] * wz, pz = D[0] * wy - D[1] * wx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-12) continue;
      const tx = O[0] - ax, ty = O[1] - ay, tz = O[2] - az, s = (tx * px + ty * py + tz * pz) / det; if (s < 0 || s > 1) continue; const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, r = (D[0] * qx + D[1] * qy + D[2] * qz) / det; if (r < 0 || r + s > 1) continue; const t = (wx * qx + wy * qy + wz * qz) / det; if (t > 0) hits.push(t);
    }
    if (!hits.length) return null; hits.sort((a, b) => a - b); const first = hits[0], next = hits.find((t) => t > first + 0.004), t = next == null ? first : (first + next) / 2; return O.map((x, i) => x + D[i] * t);
  }
  const own = (e) => { e.stopImmediatePropagation(); e.preventDefault(); };
  h.canvas.addEventListener("pointerdown", (e) => { if (!placing || e.button !== 0 || e.altKey) return; if (h.selected() !== placing.o) { cancel(); return; } const p = inside(placing.o, h.vp.rayAt(e.clientX, e.clientY)); if (!p) return; own(e); placing.pts.push(p.map((x) => +x.toFixed(4))); h.changed("view"); h.say(placing.pts.length + (placing.pts.length > 1 ? " joints. Enter finishes." : " joint. Click the next one.")); }, true);   // beside the model the mouse still turns the view
  h.canvas.addEventListener("dblclick", (e) => { if (placing) own(e); }, true);
  function onKey(e) { if (!placing) return false; if (e.key === "Enter") { done(); return true; } if (e.key === "Escape") { cancel(); h.say("Stopped."); return true; } if (e.key === "Backspace" || e.key === "Delete") { placing.pts.pop(); h.changed("view"); return true; } return false; }

  // ---- the limb that is picked
  const limb = () => { const r = rigOf(me()); return r ? r.limbs[view.limb] || null : null; };
  function edit(fn, say) { const o = me(), r = rigOf(o); if (!r || !r.limbs[view.limb]) return; const L = r.limbs.map((q) => Object.assign({}, q)); set(o, Object.assign({}, r, { limbs: fn(L, view.limb, r) || L }), say); view.limb = Math.min(view.limb, Math.max(0, rigOf(o).limbs.length - 1)); view.joint = 0; h.changed("val"); }
  const mirror = () => edit((L, i, r) => L.concat(CR.mirrored(r, i)), "Copied to the other side"), remove = () => edit((L, i) => L.map((q) => (q.on == null ? q : q.on === i ? Object.assign(q, { on: undefined }) : q.on > i ? Object.assign(q, { on: q.on - 1 }) : q)).filter((_, k) => k !== i), "Limb removed");
  // the dials: a working copy of the rig's numbers and the picked joint
  function dials() {
    const o = me(), r = rigOf(o); if (!r) return { face: 0, tempo: 1, step: 1, sway: 1, life: 1, straight: 0, side: false, role: "leg", foot: false, joint: 1, x: 0, y: 0, z: 0 };
    if (work.src !== r || work.limb !== view.limb || work.joint !== view.joint) { const q = r.limbs[view.limb], p = q ? q.pts[Math.min(view.joint, q.pts.length - 1)] : [0, 0, 0], m = { face: r.face, tempo: r.tempo, step: r.step, sway: r.sway, life: r.life, straight: Math.round(r.straight * 100), side: r.side, role: q ? q.role : "leg", foot: !!(q && q.foot), x: p[0], y: p[1], z: p[2] }; Object.defineProperty(m, "joint", { get: () => view.joint + 1, set: (v) => { const k = limb(); view.joint = Math.max(0, Math.min((k ? k.pts.length : 1) - 1, Math.round(v) - 1)); } }); work = { o, src: r, limb: view.limb, joint: view.joint, m, sig: JSON.stringify(m) }; }
    return work.m;
  }
  function tune(ready) {
    const o = me(), r = rigOf(o); if (!r || work.src !== r) return; const m = work.m, was = JSON.parse(work.sig), hot = ["x", "y", "z"].some((k) => m[k] !== was[k]); if (JSON.stringify(m) === work.sig) { if (ready && !placing) setResting(null); return; }
    setResting(hot && !ready ? o : placing ? placing.o : null);   // while a joint moves only the bones follow, the skin is worked out at the end
    const L = r.limbs.map((q, i) => { if (i !== work.limb) return q; const n = Object.assign({}, q, { role: m.role, foot: m.foot }); if (hot) n.pts = q.pts.map((p, k) => (k === Math.min(work.joint, q.pts.length - 1) ? [m.x, m.y, m.z] : p)); return n; });
    if (hot && !ready) { work.draft = L; return; } const n = CR.clean(Object.assign({}, r, { face: m.face, tempo: m.tempo, step: m.step, sway: m.sway, life: m.life, straight: m.straight / 100, side: m.side, limbs: L })); if (n) o.rig = { creature: n }; work = {};
  }

  bones.lines = (sc) => {   // in the scene's own space
    const out = [], live = me(), list = bones.films ? sc.objs.filter((o) => rigOf(o)) : [placing ? placing.o : live].filter((o) => o && sc.objs.includes(o));
    for (const o of list) {
      const r = rigOf(o), t = h.time(), p = PT.placeAt(sc, o, sc.motion ? t : null), still = (placing && placing.o === o) || (work.draft && o === live), S = !still && sc.motion ? MO.strips(sc.motion, o.id) : []; let L = [], off = { x: 0, z: 0 };
      if (still || !r) { const chain = (pts, role, limb) => pts.slice(1).map((b, i) => ({ a: pts[i], b, role, limb })); if (r) L = chain(r.body, "body", -1).concat((work.draft || r.limbs).flatMap((q, i) => chain(q.pts, q.role, i))); if (placing) { const pts = placing.pts; L = L.concat(pts.length > 1 ? chain(pts, placing.role, -2) : pts.length ? [{ a: pts[0], b: pts[0].map((x, i) => x + (i === 1 ? 0.05 : 0)), role: placing.role, limb: -2 }] : []); } }
      else { const c = h.chars.character(o); if (!c || !c.bonesAt) continue; const q = c.bonesAt(S, t); L = q.lines; if (!o.stay) off = q.travel; }
      const m = p.m, put = (v) => { const x = (v[0] + off.x) * p.s * p.sx, y = v[1] * p.s * p.sy, z = (v[2] + off.z) * p.s * p.sz; return [p.x + m[0] * x + m[1] * y + m[2] * z, p.y + m[3] * x + m[4] * y + m[5] * z, p.z + m[6] * x + m[7] * y + m[8] * z]; };
      for (const q of L) out.push({ a: put(q.a), b: put(q.b), role: q.role, thick: 0.02 * p.s, picked: !bones.films && q.limb >= 0 && q.limb === view.limb && !placing });
    } return out;
  };
  const taken = () => { const o = h.selected(); return !!(o && o.rig && o.rig.glb); };   // a character with bones from its own file
  return { taken, ROLES: CR.ROLES, view, me, is, rigOf, can, find, off, start, done, cancel, onKey, mirror, remove, limb, dials, tune, bones, names, get placing() { return placing; }, inside, limbs: () => { const r = rigOf(me()); return r ? r.limbs : []; }, pick: (i) => { view.limb = i; view.joint = 0; h.changed("view"); } };
}

// the Inspector's Creature card. k = { el, btn, live }
export function creatureCard(ui, k) {
  const { card, sliderRow, segGroup, selectRow, checkRow, showIf, bind, clear } = ui, { el, btn, live } = k, only = (n, fn) => { showIf(n, fn); return n; }, head = (text) => el("div", { class: "lbl3", text }), on = () => live.is(), pick = () => on() && !!live.limb();
  const columns = (n) => ({ display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }), even = (n, list) => el("div", {}, [el("div", { style: columns(n) }, list)]), wide = (n, seg) => { Object.assign(seg.style, columns(n)); return el("div", {}, [seg]); }, wrap = (...n) => el("div", { class: "row wrap" }, n), word = (s) => s[0].toUpperCase() + s.slice(1);
  const rows = el("div", { class: "wbobjs wbmods" }); bind(() => { const L = live.limbs(), sig = JSON.stringify([L.map((q) => q.name), live.view.limb]); if (rows.__sig === sig) return; rows.__sig = sig; clear(rows);
    L.forEach((q, i) => { const r = el("div", { class: "wbobj" + (i === live.view.limb ? " on" : "") }, [el("span", { text: q.name }), el("span", { class: "k", text: q.pts.length + " joints" })]); r.addEventListener("click", () => { live.pick(i); ui.refreshAll(); }); rows.appendChild(r); }); });
  const add = btn("Place a limb", () => live.start(live.view.role)), busy = () => !!live.placing;
  return card("Creature", [
    only(el("div", { class: "hint", text: "Bones for any model: animals, monsters, robots. Select a closed model with its limbs apart and press Find the bones, or place them by hand. It should look towards you in the Front view." }), () => !on()),
    only(el("div", { class: "hint", text: "This model already has bones from its file. Its moves are in the Moves card." }), () => !live.me() && !!live.taken()),
    even(3, [btn("Find the bones", live.find), btn("Place the spine", () => live.start("body")), btn("Remove bones", live.off)]),
    only(even(2, [btn("Finish the chain", live.done), btn("Stop placing", live.cancel)]), busy),
    checkRow("Show bones", "cr.show"),
    only(wrap(sliderRow("Looks towards", "cr.dial.face", -180, 180, 5, " deg"), sliderRow("Tempo", "cr.dial.tempo", 0.3, 3, 0.05, "x")), on), only(wrap(sliderRow("Step height", "cr.dial.step", 0.2, 2.5, 0.05, "x"), sliderRow("Tail and neck sway", "cr.dial.sway", 0, 3, 0.05, "x")), on), only(wrap(sliderRow("Weight", "cr.dial.life", 0, 2, 0.05, "x"), sliderRow("Pull tail straight", "cr.dial.straight", 0, 100, 1, "%")), on), only(checkRow("Walks sideways", "cr.dial.side"), on),
    only(head("LIMBS"), on), only(rows, on),
    only(wide(3, segGroup("cr.role", live.ROLES.map((v) => ({ v, l: word(v) })))), on), only(even(3, [add, btn("Copy to other side", live.mirror), btn("Remove limb", live.remove)]), on),
    only(head("THE PICKED LIMB"), pick), only(selectRow("Works as", "cr.dial.role", live.ROLES.map((v) => ({ v, l: word(v) }))), pick), only(checkRow("Flat foot", "cr.dial.foot"), () => pick() && live.limb().pts.length > 2),
    only(wrap(sliderRow("Joint", "cr.dial.joint", 1, 16, 1, ""), sliderRow("Joint across", "cr.dial.x", -1.5, 1.5, 0.005, "")), pick), only(wrap(sliderRow("Joint up", "cr.dial.y", -1.5, 1.5, 0.005, ""), sliderRow("Joint ahead", "cr.dial.z", -1.5, 1.5, 0.005, "")), pick)
  ]);
}

export const CREATURE_HELP = {
  "tab:Creature": "Bones for animals and monsters.", "card:Creature": "Bones for animals and monsters.", "btn:Find the bones": "Looks for legs, arms and claws by following the model's surface. Works best on closed models whose limbs don't touch.", "btn:Place the spine": "Click along the back, from the tail end to the head end.", "btn:Remove bones": "Takes the bones and their moves away. The model stays.",
  "btn:Finish the chain": "Uses the joints you clicked (Enter).", "btn:Stop placing": "Forgets the joints you clicked (Esc).", "cr.show": "Draws the bones over the model while you work. They are never in a render.", "cr.dial.face": "The way the creature looks. It walks that way.", "cr.dial.tempo": "How quick it is. Large creatures look right when they are slow.", "cr.dial.step": "How high the feet lift.", "cr.dial.sway": "How much the tail, neck and tentacles swing.", "cr.dial.life": "How much weight the moves have: tails, necks and wings swing late and settle, steps land heavy, no two are the same. 0 is exact and stiff.", "cr.dial.straight": "Pulls a curled tail out behind the body.", "cr.dial.side": "Walks like a crab.",
  "cr.role": "What the next limb you place will be.", "btn:Place a limb": "Click along the limb on the model, from the body to the tip.", "btn:Copy to other side": "Makes the same limb on the other side of the body.", "btn:Remove limb": "Takes the picked limb away.", "cr.dial.role": "What this limb does in the moves. A shell is stiff and stays with the body.", "cr.dial.foot": "The last piece stays flat on the ground, for paws and hooves.", "cr.dial.joint": "Which joint of this limb the sliders beside it move, counted from the body.", "cr.dial.x": "Moves the joint to the side.", "cr.dial.y": "Moves the joint up or down.", "cr.dial.z": "Moves the joint forward or back."
};
