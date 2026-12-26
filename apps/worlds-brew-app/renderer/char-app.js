// Pixel Scape characters in the window: rigged models play ready-made moves on the Motion timeline.
// The engine is engine/charmotion.js (made from Figure Lab's library). An object keeps its own file in o.rig = { glb }, which is
// replaced, never changed; its moves are the "strips" track of motion.js; o.stay keeps a walking character on the spot.
// app.js calls createChars(h), adopt() on every imported .glb, tune() when a dial moves, and sync(kind) after every change.
// Desktop app only: the web build shows characters standing still.
import * as THREE from "three";
import { worldHooks } from "./view3d.js";
import { rest } from "./lying.js";

const load = window.require;   // not "req": web/build.js bundles everything a renderer file asks for by that name
let CM = null, MO = null, CR = null, now = { t: 0, motion: null };
const cache = new WeakMap(), sculpted = new WeakMap(), show2 = (v) => +v.toFixed(2);

function character(o) {   // the character behind an object, or null when it has none (or its points were changed by an edit)
  if (!CM || !o || !o.rig || o.type !== "mesh") return null;
  if (o.rig.creature) { try { return CR.creatureOf(o.mesh, o.rig.creature); } catch (err) { return null; } }   // bones made here (creature-app.js)
  let c = cache.get(o.rig);
  if (c === undefined) { try { c = CM.loadCharacter(o.rig.glb); if (!c.humanoid) c = null; } catch (err) { c = null; } cache.set(o.rig, c); }
  return c && c.count * 3 === o.mesh.v.length ? c : null;
}
// shaping done with the sculpting brushes, as a move of every point away from the file's own model; null = none
function shaping(c, o) {
  if (sculpted.has(o.mesh)) return sculpted.get(o.mesh); const rest = c.poseAt([], 0).positions, d = new Float32Array(rest.length); let most = 0;
  for (let i = 0; i < d.length; i++) { d[i] = o.mesh.v[i] - rest[i]; most = Math.max(most, Math.abs(d[i])); } const r = most > 1e-3 ? d : null; sculpted.set(o.mesh, r); return r;
}
function poseOf(sc, o) {   // { positions, normals, travel } at the current moment, or null
  if (resting && resting === o) return null; const m = sc.motion || now.motion, S = m && o.rig ? MO.strips(m, o.id) : [], c = S.length ? character(o) : null; if (!c) return null;
  const add = c.creature ? null : shaping(c, o), r = c.poseAt(S, now.t); if (add) for (let i = 0; i < add.length; i++) r.positions[i] += add[i]; return r;
}

let resting = null;   // a creature whose bones are being placed stands still
export const setResting = (o) => { resting = o; };
// for the particles: where a character is at any time of the film, its skin now, and the tip of one of a creature's limbs
export function bodyAt(o, t) {
  const c = character(o), S = c && now.motion ? MO.strips(now.motion, o.id) : []; if (!c || (!S.length && !c.creature)) return null; const st = c.creature ? c.bonesAt(S, t) : null;
  return { travel: st ? st.travel : c.poseAt(S, t).travel, get positions() { return S.length ? c.poseAt(S, now.t).positions : null; }, limb: c.creature ? (i) => CR.limbAt(c, S, t, i) : null };
}
export const bodyOf = (o) => character(o), filmMotion = () => now.motion;
export const filmTime = (sc) => (sc.motion && sc.motion.tracks.some((k) => !k.off) ? now.t : null);

// how it stood at the start of the film, for the snow that lay on it then
function first(o, sc) {
  const S = MO.strips(sc.motion || now.motion, o.id), c = character(o), add = c.creature ? null : shaping(c, o), r = c.poseAt(S, 0), f = o.mesh.f, P = new Float32Array(f.length * 3), N = new Float32Array(f.length * 3);
  for (let i = 0; i < f.length; i++) for (let k = 0; k < 3; k++) { const v = f[i] * 3 + k; P[i * 3 + k] = r.positions[v] + (add ? add[v] : 0); N[i * 3 + k] = r.normals[v]; } return [P, N];
}
function restore(rec) { const n = rec.node, m = n.userData.char; if (!m) return; if (n.geometry === m.geo) n.geometry = m.own; m.geo.dispose(); n.userData.char = null; }
function apply(world, sc) {
  for (const [o, rec] of world.nodes) {
    const n = rec.node, snowy = world.lie > 0, r = n.isMesh && o.rig && !(o.sim && o.sim.on !== false) ? poseOf(sc, o) : null; if (!r) { restore(rec); continue; }
    let m = n.userData.char; if (m && n.geometry !== m.geo && n.geometry !== m.own) { m.geo.dispose(); m = null; }   // the model itself was rebuilt
    if (!m) {   // the same surface with points of its own
      const own = n.geometry, geo = new THREE.BufferGeometry(); for (const k in own.attributes) if (k !== "position" && k !== "normal") geo.setAttribute(k, own.attributes[k]); if (own.index) { n.userData.char = null; continue; }
      for (const k of ["position", "normal"]) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(own.attributes[k].array.length), 3).setUsage(THREE.DynamicDrawUsage));
      m = n.userData.char = { own, geo };
    }
    n.geometry = m.geo; const f = o.mesh.f, P = m.geo.attributes.position, N = m.geo.attributes.normal, p = P.array, q = N.array, a = r.positions, b = r.normals;
    for (let i = 0; i < f.length; i++) { const v = f[i] * 3, w = i * 3; p[w] = a[v]; p[w + 1] = a[v + 1]; p[w + 2] = a[v + 2]; q[w] = b[v]; q[w + 1] = b[v + 1]; q[w + 2] = b[v + 2]; }
    if (!o.smooth) m.geo.computeVertexNormals();
    if (snowy) { const key = JSON.stringify(MO.strips(sc.motion || now.motion, o.id)); if (m.first !== key || m.mesh !== o.mesh) { m.first = key; m.mesh = o.mesh; rest(m.geo, ...first(o, sc)); } }
    P.needsUpdate = N.needsUpdate = true; m.geo.boundingBox = null; m.geo.computeBoundingSphere();
    if (!o.stay && (r.travel.z || r.travel.x)) n.position.add(new THREE.Vector3(r.travel.x || 0, 0, r.travel.z).multiply(n.scale).applyQuaternion(n.quaternion));
  }
  if (!world.charDispose) { const was = world.dispose; world.charDispose = true; world.dispose = function () { for (const rec of this.nodes.values()) restore(rec); was.call(this); }; }
}
worldHooks.sync.push((world, sc) => { if (CM) apply(world, sc); });

/* h = { st, mot, scene(), selected(), commit(), changed(kind), say(text, isError), select(o), importFile(name, buf), openFile() } */
export function createChars(h) {
  CM = load("../engine/charmotion.js"); MO = load("../engine/motion.js"); CR = load("../engine/creature.js"); const MODELS = load("../engine/models.js"), fs = load("fs"), path = load("path");
  const PIP = path.join(decodeURIComponent(new URL("../characters/", import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1"), "pip.glb"), MOVES = CM.allMoves(), BEASTS = CR.MOVES.map((q) => ({ id: "creature:" + q.id, name: q.name, group: q.group, length: q.length, loop: !!q.loop }));
  let work = {}, pick = 0, poses = 0;
  h.mot.hooks.push((scene, t) => { now = { t, motion: scene.motion }; });
  const sc = h.scene, list = (o) => (sc().motion && o ? MO.strips(sc().motion, o.id) : []), is = (o) => !!character(o), me = () => (is(h.selected()) ? h.selected() : null);
  const own = new WeakMap();
  function clips(o) {   // the moves saved in the character's own file
    if (!o.rig || !o.rig.glb) return []; if (own.has(o.rig)) return own.get(o.rig); const u = o.rig.glb, dv = new DataView(u.buffer, u.byteOffset, u.byteLength), j = JSON.parse(new TextDecoder().decode(u.subarray(20, 20 + dv.getUint32(12, true))));
    const r = (j.animations || []).map((a, i) => ({ id: "file:" + a.name, name: a.name || "Take " + (i + 1), group: "File", loop: true, speed: 0, length: Math.max(0.1, ...a.samplers.map((s) => ((j.accessors[s.input].max || [0])[0]))) })).filter((q, i) => j.animations[i].name); own.set(o.rig, r); return r;
  }
  const base = (id) => id.replace(/:mirrored$/, ""), move = (id, o) => (id.startsWith("creature:") ? BEASTS.find((q) => q.id === id) : id.startsWith("file:") ? clips(o).find((q) => q.id === id) : MOVES.find((q) => q.id === base(id))) || { name: id, length: 1 }, title = (id, o) => move(id, o).name + (/:mirrored$/.test(id) ? " (mirrored)" : "");
  h.mot.stripName = (id, on) => title(id, sc().objs.find((o) => o.id === on));

  // after an import: keep the file when it holds a character with a full set of bones
  function adopt(o, buf) { const rig = { glb: new Uint8Array(buf.slice(0)) }; o.rig = rig; if (character(o)) { o.smooth = true; return true; } delete o.rig; return false; }
  async function sample() { const b = fs.readFileSync(PIP); return h.importFile("Pip.glb", b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }

  function write(o, strips, say) { MO.setStrips(MO.ensure(sc()), o.id, strips); h.commit(); h.changed("val"); h.mot.draw(); if (say) h.say(say); }
  // a move starts at the playhead. A repeating one runs until the next move or the end of the film, the others once
  function add(id) {
    const o = me(); if (!o) { h.say("Select a character first.", true); return; } h.mot.stop(); const M = MO.ensure(sc()), at = MO.snapT(M, h.mot.time >= M.dur - 0.05 ? 0 : h.mot.time), S = list(o).filter((s) => Math.abs(s.start - at) > 1e-3), q = move(id, o), next = Math.min(M.dur, ...S.filter((s) => s.start > at).map((s) => s.start));
    const n = { clip: id, start: at, length: show2(q.loop ? Math.max(0.2, next - at) : q.length), from: 0, speed: 1, blend: S.some((s) => s.start < at) ? 0.3 : 0 }; S.push(n); S.sort((a, b) => a.start - b.start); pick = S.indexOf(n);
    write(o, S, q.name + " from " + at.toFixed(2) + " s"); h.mot.show(true); if (h.mot.time !== at) h.mot.seek(at); h.mot.play();
  }
  function take() { const o = me(), S = list(o); if (!S[pick]) return; const n = title(S[pick].clip, o); write(o, S.filter((_, i) => i !== pick), n + " removed"); pick = Math.max(0, pick - 1); h.changed("val"); }
  const clear = () => { const o = me(); if (o && list(o).length) { pick = 0; write(o, [], "Moves removed"); } };
  const mirror = () => { const o = me(), S = list(o).slice(), s = S[pick]; if (!s || /^(file|creature):/.test(s.clip)) { h.say(s && s.clip.startsWith("creature:") ? "Creature moves can't be mirrored." : "This move comes from the file and can't be mirrored.", true); return; } S[pick] = Object.assign({}, s, { clip: /:mirrored$/.test(s.clip) ? base(s.clip) : s.clip + ":mirrored" }); write(o, S, title(S[pick].clip, o)); };
  const go = () => { const s = list(me())[pick]; if (s) h.mot.seek(s.start); };
  // the dials: a working copy of the picked move
  function dials() { const o = me(), s = o && list(o)[pick]; if (!s) return { start: 0, length: 1, from: 0, speed: 1, blend: 0 }; if (work.src !== s) work = { o, src: s, m: Object.assign({}, s) }; return work.m; }
  function tune() { const o = me(), S = o ? list(o) : [], i = S.indexOf(work.src); if (i < 0 || JSON.stringify(work.m) === JSON.stringify(work.src)) return; const N = S.slice(); N[i] = Object.assign({}, work.m); MO.setStrips(sc().motion, o.id, N); const L = list(o); pick = i; work = { o, src: L[i], m: Object.assign({}, L[i]) }; if (L[i]) L.sort((a, b) => a.start - b.start); pick = Math.max(0, L.indexOf(work.src)); h.mot.draw(); }
  function sync(kind) { if (!h.mot.playing) now = { t: h.mot.time, motion: sc().motion }; if (kind === "sel") pick = 0; const n = list(me()).length; if (pick >= n) pick = Math.max(0, n - 1); }
  // the ray tracer reads models, not the live view: hand it the characters as they stand now
  function forStill(data) {
    return Object.assign({}, data, { objs: data.objs.map((o) => { const r = o.rig && !(o.sim && o.sim.on !== false) ? poseOf(data, o) : null; if (!r) return o; const n = Object.assign({}, o, { mesh: Object.assign({}, o.mesh, { id: "pose" + ++poses, v: r.positions.slice() }) }); delete n._mk; delete n._mv;
      if (!o.stay) { const e = new THREE.Vector3(r.travel.x || 0, 0, r.travel.z).multiply(new THREE.Vector3(o.s * (o.sx || 1), o.s * (o.sy || 1), o.s * (o.sz || 1))).applyEuler(new THREE.Euler((o.rx || 0) * Math.PI / 180, (o.ry || 0) * Math.PI / 180, (o.rz || 0) * Math.PI / 180, "YXZ")); n.x += e.x; n.y += e.y; n.z += e.z; } return n; }) });
  }
  const beast = (o) => !!(o && o.rig && o.rig.creature), beasts = (o) => (beast(o) ? CR.movesFor(o.rig.creature) : []);
  const help = Object.fromEntries(MOVES.concat(BEASTS).map((q) => ["move." + q.id, q.name + ", " + q.length + " s" + (q.loop ? ", repeats" : "") + ". Starts at the playhead."]));
  return { character, GROUPS: CM.GROUPS, MOVES, BEASTS, BEAST_GROUPS: CR.GROUPS, beast, beasts, is, me, list, clips, title, adopt, sample, add, take, clear, mirror, go, dials, tune, sync, forStill, help, openFile: h.openFile, get pick() { return pick; }, set pick(i) { pick = i; }, pickStrip(o, s) { if (h.selected() !== o) h.select(o); pick = Math.max(0, list(o).indexOf(s)); h.changed("val"); } };
}

// the Inspector's Moves card. k = { el, btn, live, view (st.view, for the open group) }
export function movesCard(ui, k) {
  const { card, sliderRow, segGroup, checkRow, showIf, bind, clear } = ui, { el, btn, live } = k, on = () => !!live.me(), beast = () => live.beast(live.me()), human = () => on() && !beast(), only = (n, fn) => { showIf(n, fn); return n; }, head = (text) => el("div", { class: "lbl3", text });
  const columns = (n) => ({ display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }), even = (n, list) => el("div", {}, [el("div", { style: columns(n) }, list)]), wide = (n, seg) => { Object.assign(seg.style, columns(n)); return el("div", {}, [seg]); };
  const moveBtn = (q) => { const b = btn(q.name, () => live.add(q.id)); ui.helpAt(b, { key: q.group === "File" ? "move.file" : "move." + q.id, name: q.name, kind: "button" }); return b; };
  const file = el("div", { style: columns(3) }); bind(() => { const o = live.me(), L = o ? live.clips(o) : [], sig = L.map((q) => q.id).join("|"); if (file.__sig === sig) return; file.__sig = sig; clear(file); L.forEach((q) => file.appendChild(moveBtn(q))); });
  const rows = el("div", { class: "wbobjs wbmods" }); bind(() => { const o = live.me(), L = live.list(o), sig = JSON.stringify([L, live.pick]); if (rows.__sig === sig) return; rows.__sig = sig; clear(rows);
    L.forEach((s, i) => { const r = el("div", { class: "wbobj" + (i === live.pick ? " on" : "") }, [el("span", { text: live.title(s.clip, o) }), el("span", { class: "k", text: s.start.toFixed(2) + " - " + (s.start + s.length).toFixed(2) + " s" })]); r.addEventListener("click", () => { live.pick = i; live.go(); ui.refreshAll(); }); rows.appendChild(r); }); });
  const some = () => on() && live.list(live.me()).length > 0, groups = live.GROUPS.concat("File");
  return card("Moves", [
    only(el("div", { class: "hint", text: "Characters walk, run, wave and dance. Use the sample, or import a rigged .glb or .vrm from Figure Lab, Mixamo or VRoid, then select it. For animals and monsters, make bones in the Creature card." }), () => !on()),
    even(2, [btn("Add sample character", () => live.sample()), btn("Open a character...", () => live.openFile())]),
    only(wide(4, segGroup("view.moveGroup", groups.map((v) => ({ v, l: v === "File" ? "In the file" : v })))), human),
    ...live.BEAST_GROUPS.flatMap((g) => [only(head(g.toUpperCase()), () => beast() && live.beasts(live.me()).some((q) => q.group === g)), only(even(3, live.BEASTS.filter((q) => q.group === g).map((q) => only(moveBtn(q), () => live.beasts(live.me()).some((b) => b.id === q.id)))), beast)]),
    ...live.GROUPS.map((g) => only(even(3, live.MOVES.filter((q) => q.group === g).map(moveBtn)), () => human() && k.view.moveGroup === g)), only(el("div", {}, [file]), () => human() && k.view.moveGroup === "File"), only(el("div", { class: "hint", text: "This character's file has no moves of its own." }), () => human() && k.view.moveGroup === "File" && !live.clips(live.me()).length),
    only(head("ON THE TIMELINE"), some), only(rows, some),
    only(el("div", { class: "row wrap" }, [sliderRow("Starts at", "strip.start", 0, 60, 0.05, " s"), sliderRow("Lasts", "strip.length", 0.1, 60, 0.05, " s"), sliderRow("Pace", "strip.speed", 0.1, 3, 0.05, "x")]), some), only(el("div", { class: "row wrap" }, [sliderRow("Skip in", "strip.from", 0, 10, 0.05, " s"), sliderRow("Fade in", "strip.blend", 0, 3, 0.05, " s")]), some),
    only(even(3, [btn("Mirror move", live.mirror), btn("Remove move", live.take), btn("Remove all", live.clear)]), some), only(checkRow("Walk on the spot", "sel.stay"), some)
  ]);
}

// hover help for the card, in help-app.js's format (the moves add their own texts)
export const MOVES_HELP = {
  "tab:Moves": "Ready-made moves for characters with bones.", "card:Moves": "Ready-made moves for characters with bones.", "btn:Add sample character": "Adds Pip, a small character with bones, to try the moves on.", "btn:Open a character...": "Imports a rigged .glb or .vrm. Names of bones from Figure Lab, VRM, Mixamo and Unreal are understood.",
  "view.moveGroup": "The kind of moves shown below.", "move.file": "A move saved in this character's own file.", "strip.start": "When the move starts. You can also drag its bar on the timeline.", "strip.length": "How long it goes on. Repeating moves fill the time, others hold their last pose.", "strip.speed": "How fast it plays. Walking speed follows.", "strip.from": "Starts this far into the move.", "strip.blend": "How long it takes to flow over from the move before.",
  "btn:Mirror move": "Swaps left and right.", "btn:Remove move": "Takes the picked move off the timeline.", "btn:Remove all": "Takes all of this character's moves away.", "sel.stay": "Walks and runs stay in place, for example to follow a path you set with keys. Off: the character walks the way it faces."
};
