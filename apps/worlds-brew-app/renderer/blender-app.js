// Pixel Scape app: the app's end of the Blender bridge. The two programs only swap files, in Documents/Pixel Scape/Blender:
//   Scene/scene.usda + pictures, then Scene/scene.json    the scene, written by send()
//   Models/*.glb, then Models/models.json                 models coming back, picked up by watch()
// The other end is a small open add-on with its own licence (GPL, blender/pixel_scape_bridge), made for Blender's public Python
// interface. This app holds no Blender code. Desktop only.
import * as THREE from "three";

const load = window.require, FORMAT = 1, LOOKS = { Natural: ["Khronos PBR Neutral", "AgX"], Filmic: ["AgX"], Punchy: ["ACES 2.0", "ACES 1.3", "AgX"] };

/* h = { root (Documents/Pixel Scape), scene(), out(), name(), busy(), job(what, fn), importModel(name, buf) -> object without an undo step, select(o), commit(), changed(kind), say(text, isError), reveal(file), detach(o) } */
export function createBlender(h) {
  const fs = load("fs"), fsp = fs.promises, path = load("path"), LENS = load("../engine/lens.js"), MO = load("../engine/motion.js"), HOME = decodeURIComponent(new URL("../blender/pixel_scape_bridge/", import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
  const root = () => path.join(h.root(), "Blender"), models = () => path.join(root(), "Models"); const sent = new Set(); let last = null, stopped = false;   // sent: what went out since the app started. Numbers from another day mean other objects

  // send the scene as it is now, with its film
  const send = () => h.job("Send to Blender", async (hooks) => {
    const dir = path.join(root(), "Scene"), sc = h.scene(), A = await import("./studio-app.js"); let ids = null;
    const files = await A.exportScene(sc, "scene.usda", { aspect: h.out().w / h.out().h }, Object.assign({}, hooks, { scene: (x) => { ids = x; } })); if (!files) return null;
    await fsp.rm(path.join(dir, "scene_textures"), { recursive: true, force: true });   // our own pictures of the scene before
    for (const f of files) { const p = path.join(dir, f.name); await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, f.bytes); }
    const film = sc.motion && MO.moves(sc) ? MO.clean(sc.motion) : null;
    const stamp = Date.now(); sent.add(String(stamp)); await put(path.join(dir, "scene.json"), { format: FORMAT, stamp, name: h.name(), file: files[0].name, width: h.out().w, height: h.out().h, fps: film ? film.fps : 24, frames: film ? MO.frames(film) + 1 : 1, exposure: Math.log2(Math.max(1e-6, LENS.exposure(sc))), looks: LOOKS[sc.camLook] || LOOKS.Natural, objects: ids.ids });
    return "Sent to Blender. Press Get Scene there, on the Pixel Scape tab of the sidebar (N).";
  });
  // whole or not at all: the other side may look at any moment
  async function put(file, data) { await fsp.writeFile(file + ".part", JSON.stringify(data)); await fsp.rename(file + ".part", file); }

  // models from Blender: one that came from this scene is updated in place, others are added
  async function take(note) {
    const got = []; let updated = 0;
    for (const m of note.models) {
      const b = await fsp.readFile(path.join(models(), path.basename(m.file))), o = await h.importModel(String(m.name).replace(/[^\w\- ().]+/g, "").trim().slice(0, 60) + ".glb", b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); if (!o) continue;
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...m.turn), "YXZ"), deg = (v) => +(v * 180 / Math.PI).toFixed(3) || 0, at = { x: +m.at[0].toFixed(4), y: +m.at[1].toFixed(4), z: +m.at[2].toFixed(4), s: m.half, sx: 1, sy: 1, sz: 1, rx: deg(e.x), ry: deg(e.y), rz: deg(e.z) }, sc = h.scene(), old = m.id && sent.has(m.sent) && sc.objs.find((q) => q.id === m.id && q !== o && q.type !== "light" && q.type !== "terrain");
      if (old) { const colours = old.type === "mesh" && !!old.mesh.tc && old.vc !== false && !!o.mesh.tc; h.detach(old); if ((old.layers || []).some((L) => L.wrap === "UV")) old.layers = o.layers || [];   /* paint belongs to the old points: the copy Blender had of it comes with the model */ Object.assign(old, { type: "mesh", mesh: o.mesh, smooth: o.smooth, disp: 0, vc: colours }, at); sc.objs.splice(sc.objs.indexOf(o), 1); got.push(old); updated++; }
      else { Object.assign(o, at); got.push(o); }
    }
    for (const m of note.models) await fsp.rm(path.join(models(), path.basename(m.file)), { force: true });   // picked up
    if (!got.length) return got; h.select(got[got.length - 1]); h.commit(); h.changed("scene");
    const n = got.length - updated; h.say("From Blender: " + [updated ? updated + " updated" : "", n ? n + " added" : ""].filter(Boolean).join(", ")); return got;
  }
  async function look() {
    let note; try { note = JSON.parse(await fsp.readFile(path.join(models(), "models.json"), "utf8")); } catch (err) { if (last === null) last = 0; return; }   // nothing there, or half written
    if (last === null) { last = note.stamp; return; }   // sent before the app started: not again
    if (note.stamp === last || h.busy() || note.format !== FORMAT) return; last = note.stamp;
    try { await take(note); } catch (err) { h.say("The model from Blender could not be read: " + (err.message || err), true); }
  }
  function watch() { const next = async () => { if (stopped) return; await look(); setTimeout(next, 1000); }; next(); return { stop() { stopped = true; } }; }

  // the add-on as one zip, the way Blender installs it
  async function addon() {
    const U = load("../engine/usd.js"), names = ["blender_manifest.toml", "__init__.py", "LICENSE"], file = path.join(root(), "pixel_scape_bridge.zip"); await fsp.mkdir(root(), { recursive: true });
    await fsp.writeFile(file, U.zip64(names.map((name) => ({ name, bytes: new Uint8Array(fs.readFileSync(path.join(HOME, name))) })))); await h.reveal(file); h.say("Drag pixel_scape_bridge.zip onto Blender's window to install it."); return file;
  }
  return { send, watch, look, take, addon, root };
}
