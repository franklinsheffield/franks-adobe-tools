// Pixel Scape app: its end of Lab Link (lablink/, format in shared/lab-link/README.md). Characters from Figure Lab and materials
// from Material Lab arrive here; sending the same one again updates it where it stands. Films and pictures go on to Lab Studio and Mosh Lab.
// What came from another Lab is marked with plain data that is saved with the scene:
//   object.lab = { id, rev, c, half, sig }                 a character: its item, and the size and points it arrived with
//   layer.lab  = { id, rev, part, rough, metal }           a material: "colour" or "relief", and the shine it arrived with
//   scene.labId                                            films and pictures of this scene keep their item
// Meshes, rigs and pictures are replaced, never changed in place (undo shares them). Desktop only.
import * as THREE from "three";

const load = window.require;   // not "req": web/build.js bundles everything a renderer file asks for by that name
const APP = "pixel-scape";

/* h = { docs, version, scene(), busy(), decode, LIB, importModel(name, buf) -> object without an undo step, select(o), commit(), changed(kind), say(text, isError) } */
export function createLabLink(h) {
  const L = load("./lablink/lab-link.js"), UI = load("./lablink/lab-link-ui.js"), CM = load("../engine/charmotion.js"), MO = load("../engine/motion.js"), fsp = load("fs").promises, path = load("path");
  const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), r4 = (v) => +v.toFixed(4);
  // a short number for a model's points: another one means the model was reshaped here
  const sig = (m) => { const u = new Uint32Array(m.v.buffer, m.v.byteOffset, m.v.length); let x = 2166136261; for (let i = 0; i < u.length; i++) x = Math.imul(x ^ u[i], 16777619); return m.v.length + ":" + (x >>> 0); };
  const sizeOf = (buf) => { try { const c = CM.loadCharacter(new Uint8Array(buf)); return { c: c.centre.slice(), half: c.half, clips: c.clips }; } catch (err) { return { clips: [] }; } };
  const texture = (o) => (o.layers || []).find((q) => q.name === "Model texture" && q.wrap === "UV");
  const reshaped = (o) => o.type !== "mesh" || !!o.edit || sig(o.mesh) !== o.lab.sig;

  // new points in an old object: same place, turn, stretch, finish, moves and layers. The size follows the drawing, from the feet up
  function swap(o, n, card, size) {
    const sc = h.scene(), was = o.lab, tracks = sc.motion ? sc.motion.tracks.filter((t) => t.on === o.id) : [];
    if (was.half && size.half) {
      const k = o.s / was.half, rad = (v) => (v || 0) * Math.PI / 180, d = new THREE.Vector3(...size.c.map((v, i) => (v - was.c[i]) * k)).multiply(new THREE.Vector3(o.sx || 1, o.sy || 1, o.sz || 1)).applyEuler(new THREE.Euler(rad(o.rx), rad(o.ry), rad(o.rz), "YXZ")), grow = size.half / was.half;
      const by = { x: (v) => r4(v + d.x), y: (v) => r4(v + d.y), z: (v) => r4(v + d.z), s: (v) => r4(v * grow) };
      for (const p of Object.keys(by)) { o[p] = by[p](o[p]); for (const t of tracks) if (t.p === p) { if (t.k) t.k.forEach((q) => { q.v = by[p](q.v); }); if (t.bake) t.bake = Object.assign({}, t.bake, { v: Array.from(t.bake.v, by[p]) }); } }
    }
    const old = texture(o), pic = texture(n); const glow = (q) => (q.layers || []).find((L) => L.name === "Model glow");
    if (old && pic) {   // the new surface in the old layer: its dials stay. Relief and glow come and go with the model
      old.img = pic.img; const had = !!old.nrm; for (const k of ["pbr", "nrm"]) if (pic[k]) old[k] = pic[k]; else delete old[k]; if (had !== !!pic.nrm) old.bump = pic.bump;
      const a = glow(o), b = glow(n); if (a && b) a.img = b.img; else if (b) o.layers.splice(o.layers.indexOf(old) + 1, 0, b); else if (a) o.layers.splice(o.layers.indexOf(a), 1);
    } else if (pic && !(o.layers || []).length) o.layers = n.layers;
    if (n.rig) o.rig = n.rig; else delete o.rig;
    const moves = tracks.find((t) => t.p === "strips"); let lost = 0;
    if (moves) { const keep = moves.strips.filter((q) => !q.clip.startsWith("file:") || size.clips.includes(q.clip.slice(5).replace(/:mirrored$/, ""))); lost = moves.strips.length - keep.length; if (lost) MO.setStrips(sc.motion, o.id, keep); }
    o.mesh = n.mesh; o.lab = n.lab; return lost;
  }

  async function character(card, quiet) {
    const file = card.file("model"); if (!file) throw new Error("There is no model in it.");
    const buf = ab(await fsp.readFile(file)), size = sizeOf(buf), n = await h.importModel(card.name.replace(/[^\w\- ().]+/g, "").trim() + ".glb", buf), sc = h.scene();
    n.lab = { id: card.id, rev: card.rev, c: size.c, half: size.half, sig: sig(n.mesh) };
    const mine = sc.objs.filter((o) => o !== n && o.lab && o.lab.id === card.id), same = mine.filter((o) => !reshaped(o)); let lost = 0;
    if (same.length) { for (const o of same) lost += swap(o, n, card, size); sc.objs.splice(sc.objs.indexOf(n), 1); }
    else if (quiet) { sc.objs.splice(sc.objs.indexOf(n), 1); return 0; }
    if (!same.length) h.select(n); h.commit();   // an update leaves you where you were h.changed("scene");
    if (same.length) h.say(card.name + " updated in the scene" + (same.length > 1 ? " (" + same.length + " copies)" : "") + (lost ? ". " + lost + (lost > 1 ? " of its moves are" : " of its moves is") + " no longer in the character" : ""));
    else h.say(mine.length ? "You reshaped " + card.name + " here, so the new version was added beside it" : card.name + " added from Figure Lab" + (n.rig ? ". Pick moves in the Moves tab" : ""));
    return same.length || 1;
  }

  // materials in the library: the ones from Material Lab, always their newest version
  const maps = (card) => { const m = {}; for (const k of ["colour", "height", "normal", "rough", "metal"]) if (card.file(k)) m[k] = card.file(k); return m; };
  const entry = (card) => { const m = maps(card); return { kind: "Shaders", type: "pbr", name: card.name, path: card.dir, maps: m, thumb: h.LIB.fileURL(m.colour || m.height), lab: { id: card.id, rev: card.rev } }; };
  const materials = () => L.list(h.docs, "material").filter((c) => c.file("colour") || c.file("height")).map(entry);
  async function material(card) {
    const fresh = new Map(); let n = 0;
    for (const o of h.scene().objs) for (const q of o.layers || []) if (q.lab && q.lab.id === card.id) {
      if (!fresh.size) for (const x of await h.LIB.shaderLayers(entry(card), h.decode, null)) fresh.set(x.lab.part, x);
      const x = fresh.get(q.lab.part); if (!x) continue;
      q.img = x.img; for (const k of ["rough", "metal"]) if (q[k] === q.lab[k]) q[k] = x[k];   // a dial you moved stays where you put it
      q.lab = Object.assign({}, x.lab); n++;
    }
    if (n) { h.commit(); h.changed("scene"); }
    return n;
  }
  async function take(card, note) {
    if (card.kind === "character") { await character(card); return; }
    if (card.kind !== "material") throw new Error("Pixel Scape can't use a " + card.kind + ".");
    const n = await material(card); await h.LIB.refresh();
    h.say(n ? card.name + " updated in the scene" : card.name + " from Material Lab is in your library: My library, Shaders");
  }

  // a scene saved before its characters or materials changed: say so once, change nothing until asked
  const outdated = () => {
    const seen = new Map(), out = []; for (const o of h.scene().objs) for (const [kind, q] of [["character", o.lab]].concat((o.layers || []).map((y) => ["material", y.lab]))) if (q && q.id) seen.set(q.id, { kind, rev: Math.min(q.rev, (seen.get(q.id) || q).rev) });
    for (const [id, q] of seen) try { const c = L.find(h.docs, q.kind, id); if (c && c.rev > q.rev) out.push(c); } catch (err) { /* made by a newer Lab: can't be used here */ }
    return out;
  };
  async function update() {
    const list = outdated(); let n = 0; if (!list.length) { h.say("Everything from Figure Lab and Material Lab is up to date"); return 0; }
    for (const c of list) n += (c.kind === "character" ? await character(c, true) : await material(c)) ? 1 : 0;
    h.say(n ? "Updated " + n + " item" + (n > 1 ? "s" : "") + " from the Labs" : "Nothing updated: you reshaped it here. Send it again to add the new version beside it", !n); return n;
  }
  let checked = null, timer = null;
  function check() {
    const sc = h.scene(); if (sc === checked || h.busy()) return; checked = sc; const list = outdated(); if (!list.length) return;
    UI.ask(list.length > 1 ? list.length + " items in this scene have newer versions." : list[0].name + " has a newer version than this scene.", { yes: "Update", cls: "btn", help: "Update them in this scene. Undo brings the old ones back.", later: "Leave the scene as it is. Find (Cmd+K), Update from the Labs, does it later." }).then((yes) => { if (yes && h.scene() === sc) return update(); }).catch((err) => h.say(err.message, true));
  }

  // films and pictures out. The scene keeps its item, so the next render of it updates the same clip in the other Lab
  const sceneId = () => { const sc = h.scene(); if (!L.okId(sc.labId)) sc.labId = L.newId(); return sc.labId; };
  const sources = () => { const m = new Map(); for (const o of h.scene().objs) for (const q of [o.lab].concat((o.layers || []).map((y) => y.lab))) if (q && q.id) m.set(q.id, { id: q.id, rev: q.rev }); return [...m.values()]; };
  async function send(kind, files, meta, to) {
    try {
      const name = h.scene().name || "Pixel Scape scene", r = await L.send({ docs: h.docs, id: L.derive(sceneId(), kind), kind, name, from: { app: APP, version: h.version }, files, meta, sources: sources() }, to);
      h.say(r.text); return r.card;
    } catch (err) { h.say("Not sent: " + (err.message || err), true); return null; }
  }
  const clean = (s) => String(s || "scene").replace(/[^\w\- ]+/g, "").trim() || "scene";
  const film = (r, to) => send("film", [{ role: "film", name: clean(h.scene().name) + path.extname(r.file), copy: r.file }], { frames: r.frames }, to);
  const picture = (pics, meta, to) => send("picture", pics.map((p, i) => ({ role: i ? p.name.toLowerCase().replace(/\s+/g, "-") : "picture", name: clean(h.scene().name) + (i ? "-" + p.name.toLowerCase().replace(/\s+/g, "-") : "") + ".png", data: p.png })), meta, to);

  h.LIB.setLab(materials);
  const inbox = L.receive({ docs: h.docs, app: APP, busy: h.busy, take, fail: (m) => h.say(m, true) });
  (function next() { try { check(); } catch (err) { console.error(err); } timer = setTimeout(next, 1000); })();
  return { L, film, picture, update, outdated, materials, look: inbox.now, stop() { inbox.stop(); clearTimeout(timer); } };
}
