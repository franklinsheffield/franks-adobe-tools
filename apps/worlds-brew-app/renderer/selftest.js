// A check of the whole app on a real graphics card without showing a window or touching the person's files.
// main.js runs it when WB_SELFTEST_DIR is set (see there). Every step writes its picture into the folder; results.json grows as steps finish.
export async function run(dir) {
  const w = window.__wb, { S, st } = w, fs = window.require("fs"), path = window.require("path"), out = { ok: true, steps: [] };
  const save = () => fs.writeFileSync(path.join(dir, "results.json"), JSON.stringify(out, null, 1)), wait = (ms) => new Promise((q) => setTimeout(q, ms));
  const gl = w.vp.renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info"); out.card = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); save();
  // for trying the check itself on a slow computer: WB_SELFTEST_SCALE=0.1 shrinks the pictures, WB_SELFTEST_ONLY="film|window" runs the steps whose names hold one of the words
  const env = window.process.env, K = +env.WB_SELFTEST_SCALE || 1, only = env.WB_SELFTEST_ONLY, px = (n) => Math.max(2, Math.round(n * K / 2) * 2);
  const step = async (name, fn) => {
    if (only && !only.split("|").some((q) => name.includes(q))) return;
    const t = performance.now(), r = { name }, bad = [], say = console.error; console.error = (...m) => { if (/shader error|program not valid/i.test(String(m[0]))) bad.push(m.join(" ").slice(0, 600)); say.apply(console, m); };   // a shader that fails only leaves something out of the picture
    try { Object.assign(r, await fn()); if (bad.length) throw new Error("drawing went wrong " + bad.length + " times: " + bad[0]); } catch (err) { r.error = String((err && err.stack) || err); out.ok = false; }
    console.error = say; r.seconds = +((performance.now() - t) / 1000).toFixed(1); out.steps.push(r); save();
  };
  const scene = (e, objs) => S.withDefaults(Object.assign({ sky: "Noon", ground: true, water: false, haze: 12, clouds: 50, cloud3d: 1, sunAz: 200, sunAlt: 38, name: "Check", cam: { yaw: 20, pitch: 2, dist: 9, fov: 50, tx: 0, ty: 1.6, tz: 0 } }, e, { objs }));
  const things = () => [S.obj("sphere", -2.2, 1, 0, 1, "Chrome"), S.obj("cube", 0.2, 0.8, 0.6, 0.8, "Gold"), S.obj("sphere", 2.4, 1, 0, 1, "Matte"), S.obj("terrain", 0, 0, -9, 6, "Stone")];
  const picture = async (name, engine, quality, size) => {
    Object.assign(st.out, { engine, quality, w: px(size[0]), h: px(size[1]) }); w.refs.lastPng = null; await w.renderNow(); const png = w.refs.lastPng; if (!png) throw new Error("no picture: " + document.querySelector("#bar .status").textContent);
    fs.writeFileSync(path.join(dir, name + ".png"), png); return { file: name + ".png" };
  };
  // the picture is only done when a pixel can be read back
  const speed = (n, rest) => { const px = new Uint8Array(4), t = performance.now(); for (let i = 0; i < n; i++) { w.vp.draw(rest); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return +((performance.now() - t) / n).toFixed(2); };
  const HD = [1920, 1080];

  await step("live view speed, ms a frame", async () => {
    const r = { view: [w.vp.canvas.width, w.vp.canvas.height] }; w.vp.paused = true;
    try { for (const [k, c] of [["flat clouds", 0], ["deep clouds", 1]]) { w.loadScene(scene({ cloud3d: c }, things())); speed(3); r[k] = { moving: speed(40), resting: speed(10, true) }; } } finally { w.vp.paused = false; } return r;
  });
  // metals mirror the ground too, so their mirror picture is drawn again on every frame the sun moves: what that costs
  await step("live view speed with a moving sun, ms a frame", async () => {
    const r = {}, sun = (n) => { const px = new Uint8Array(4), t = performance.now(); for (let i = 0; i < n; i++) { st.scene.sunAlt = 20 + i * 0.5; w.changed("scene"); w.vp.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return +((performance.now() - t) / n).toFixed(2); };
    w.vp.paused = true; try { for (const mat of ["Matte", "Gold"]) { w.loadScene(scene({ cloud3d: 0 }, things().map((o) => (o.kind === "terrain" ? o : Object.assign(o, { mat }))))); sun(3); r[mat] = sun(30); } } finally { w.vp.paused = false; } return r;
  });
  await step("GPU draft, day", async () => { w.loadScene(scene({}, things())); return picture("gpu-day-draft", "gpu", "draft", HD); });
  await step("GPU final, day", async () => { w.loadScene(scene({}, things())); return picture("gpu-day", "gpu", "final", HD); });
  await step("GPU final, sunset", async () => { w.loadScene(scene({ sunAlt: 4 }, things())); return picture("gpu-sunset", "gpu", "final", HD); });
  await step("GPU final, fur", async () => { w.loadScene(scene({}, things())); w.select(st.scene.objs[2]); w.fur.useLook("Shaggy"); return picture("gpu-fur", "gpu", "final", HD); });
  await step("GPU final, mood", async () => { const c = w.commands().find((x) => x.group === "Mood" && x.label === "Golden hour"); w.loadScene(scene({}, things())); c.run(); return picture("gpu-mood", "gpu", "final", HD); });
  const find = (group, label) => w.commands().find((x) => x.group === group && x.label === label).run();
  const forest = () => { w.loadScene(scene({}, things().slice(0, 2))); for (const [k, x, z] of [["Meadow field", 0, 0], ["Oak", -5, -5], ["Birch", 4.5, -4]]) { find("Plants", k); Object.assign(st.sel, { x, z }); } w.commit(); w.changed("val"); };
  await step("GPU final, plants in the rain", async () => { forest(); find("Weather", "Rain weather"); return picture("gpu-rain", "gpu", "final", HD); });
  await step("Cinema draft, plants in the snow", async () => { forest(); find("Weather", "Snowfall weather"); return picture("cinema-snow", "cinema", "draft", [1280, 720]); });
  await step("Cinema draft, sea at low sun", async () => { w.loadScene(scene({ sunAlt: 9, water: true, waterLvl: 0.3, waveH: 0.15, ripple: 1.5 }, things())); return picture("cinema-sea", "cinema", "draft", [1280, 720]); });
  await step("Cinema draft, fur", async () => { w.loadScene(scene({}, things())); w.select(st.scene.objs[2]); w.fur.useLook("Shaggy"); return picture("cinema-fur", "cinema", "draft", [1280, 720]); });
  const film = async (name, blur) => {
    Object.assign(st.out, { engine: "gpu", quality: "draft", w: px(1920), h: px(1080) }); st.film.format = "mp4"; st.film.blur = !!blur;
    const r = await w.renderFilm(path.join(dir, name + ".mp4")); if (!r) throw new Error("no film: " + document.querySelector("#bar .status").textContent); return { file: name + ".mp4", frames: r.frames, bytes: r.bytes, sound: r.sound };
  };
  const orbit = (secs) => { w.mot.camMove("Orbit"); w.mot.stop(); w.MO.ensure(st.scene).dur = secs; };
  const grove = () => { w.loadScene(scene({ sunAlt: 38, sunAz: 40, cloud3d: 0, cam: { yaw: 0, pitch: 1, dist: 5.5, fov: 42, tx: 0, ty: 1.7, tz: 0 } }, [])); for (const [k, x, z] of [["Oak", -1.9, 0], ["Birch", 1.6, 0.4], ["Pine", 4.6, -4], ["Fern", 0.2, 0.7], ["Bush", 0, -3], ["Palm", -7, -9]]) { w.plants.add(k); Object.assign(st.sel, { x, z }); } w.changed("val"); };
  await step("GPU final, settled snow", async () => { w.loadScene(scene({ snowOn: 60 }, things())); return picture("gpu-settled", "gpu", "final", HD); });
  await step("settled snow on moving things, GPU and Cinema, and in a file", async () => {
    const s = scene({ snowOn: 45 }, things()); w.loadScene(s); w.MO.ensure(st.scene).dur = 2; st.scene.objs.filter((o) => o.type !== "terrain" && o.type !== "light").forEach((o, i) => { w.MO.setKey(st.scene.motion, o.id, "x", 0, o.x); w.MO.setKey(st.scene.motion, o.id, "x", 2, o.x + 0.8); if (i === 1) { w.MO.setKey(st.scene.motion, o.id, "rz", 0, 0); w.MO.setKey(st.scene.motion, o.id, "rz", 2, 80); } }); w.commit(); w.changed("scene");
    const glb = path.join(dir, "snow.glb"), usd = path.join(dir, "snow.usdz"); await w.exportScene(glb); await w.exportScene(usd); w.loadScene(w.MO.sceneAt(st.scene, 2)); await picture("cinema-snow-moved", "cinema", "draft", [1280, 720]); return Object.assign(await picture("gpu-snow-moved", "gpu", "final", HD), { glb: fs.statSync(glb).size, usd: fs.statSync(usd).size });
  });
  await step("Cinema draft, settled snow", async () => { w.loadScene(scene({ snowOn: 60 }, things())); return picture("cinema-settled", "cinema", "draft", [1280, 720]); });
  await step("GPU final, plants up close", async () => { grove(); return picture("gpu-close", "gpu", "final", HD); });
  await step("Cinema draft, plants up close", async () => { grove(); return picture("cinema-close", "cinema", "draft", [1280, 720]); });
  const { SHOW } = w;
  for (const n of SHOW.NAMES) await step("Showcase, " + n, async () => { w.loadScene(SHOW.make(n)); return picture("show-" + n.toLowerCase().replace(/ /g, "-"), "gpu", "final", HD); });
  await step("Showcase, live view speed, ms a frame", async () => { const r = {}; w.vp.paused = true; try { for (const n of SHOW.NAMES) { w.loadScene(SHOW.make(n)); speed(3); r[n] = speed(20); } } finally { w.vp.paused = false; } return r; });
  await step("Showcase, Cinema draft", async () => { w.loadScene(SHOW.make("Birch Lake")); return picture("cinema-lake", "cinema", "draft", [1280, 720]); });
  await step("film, plants in wind and rain", async () => { forest(); find("Weather", "Downpour weather"); orbit(2); return film("film-rain"); });
  await step("scene for Blender", async () => {
    const root = w.BR.root(); forest(); w.refs.blenderWatch.stop();
    try { w.BR.setRoot(dir); await w.blender.send(); const f = path.join(w.blender.root(), "Scene"); return { usd: fs.statSync(path.join(f, "scene.usda")).size, objects: Object.keys(JSON.parse(fs.readFileSync(path.join(f, "scene.json"), "utf8")).objects).length }; } finally { w.BR.setRoot(path.dirname(root)); }
  });
  await step("film, drifting clouds", async () => { w.loadScene(scene({ cloudGo: 60 }, things())); orbit(2); return film("film-clouds"); });
  await step("film, a stage with music and light in the air", async () => {
    const lamp = (x, c) => window.require("../engine/lens.js").aimLight(S.light(x, 6, 1, c, 300, 6, { kind: "Spot", cone: 24 }), 0, 0, -1);
    w.loadScene(scene({ sky: "Night", cloud3d: 0, clouds: 0, sunPow: 0, ambPow: 40, fxBeams: 70, fxFlare: 40 }, things().slice(0, 3).concat([lamp(-4, "#FF3060"), lamp(4, "#3080FF")])));
    await w.music.add("check.wav", beat(2)); w.music.fit(); const secs = st.scene.motion.dur; orbit(secs); const r = await film("film-stage", true); if (!r.sound) throw new Error("the film has no sound"); return r;
  });
  await step("film, liquid and a breaking cube", async () => {
    const PH = window.require("../engine/physics.js");
    w.loadScene(scene({ cloud3d: 0 }, [S.obj("cube", -1.6, 0.8, 0, 0.8, "Stone", { sim: PH.look("break", "Explode", null) }), S.obj("sphere", 1.8, 2, 0, 0.3, "Matte", { sim: PH.look("liquid", "Milk", null) })])); orbit(2); return film("film-physics");
  });
  await step("settled snow on cloth and on things that break, GPU and Cinema", async () => {
    const S = w.S, PH = window.require("../engine/physics.js"), look = (k, n) => Object.assign({ kind: k }, PH.LOOKS[k][n]);
    w.loadScene(scene({ snowOn: 60, cam: { yaw: 0, pitch: 25, dist: 7, fov: 45, tx: 0.6, ty: 1, tz: 0 } }, [S.obj("mesh", -0.8, 2, 0, 1, "Matte", { mesh: PH.sheet(2, 1.4, 24), sim: look("cloth", "Flag") }), S.obj("sphere", 2.2, 1.6, 0, 0.6, "Matte", { sim: look("break", "Vase") })])); w.MO.ensure(st.scene).dur = 1;
    w.mot.stop(); w.mot.seek(0.95); await picture("cinema-snow-cloth", "cinema", "draft", [1280, 720]); return picture("gpu-snow-cloth", "gpu", "final", HD);
  });
  // a closed model to put bones in: { v, f } in creature.json, laid into the folder beforehand
  await step("film, a creature that walks, burns and leaves prints", async () => {
    const f = path.join(dir, "creature.json"); if (!fs.existsSync(f)) return { skipped: "no creature.json" };
    const M = window.require("../engine/models.js"), d = JSON.parse(fs.readFileSync(f, "utf8")), press = (k) => [...document.querySelectorAll("#insp .btn")].find((b) => (b.getAttribute("data-help") || "btn:" + b.textContent.trim()) === k).click();
    w.loadScene(scene({ cloud3d: 0, snowOn: 70, cam: { yaw: 40, pitch: 10, dist: 7, fov: 40, tx: 0, ty: 0.8, tz: 0.8 } }, [S.obj("mesh", 0, 0.9, 0, 1, "Clay", { mesh: M.finishMesh("Creature", d.v, d.f, null, null) })])); w.select(st.scene.objs[0]); w.changed("scene");
    for (const k of ["btn:Find the bones", "move.creature:walk", "btn:Leave footprints", "bit.Campfire"]) press(k); w.mot.stop(); w.MO.ensure(st.scene).dur = 2; return film("film-creature");
  });
  await step("footprints in settled snow, GPU and Cinema", async () => {
    const f = path.join(dir, "creature.json"); if (!fs.existsSync(f)) return { skipped: "no creature.json" };
    const M = window.require("../engine/models.js"), d = JSON.parse(fs.readFileSync(f, "utf8")), press = (k) => [...document.querySelectorAll("#insp .btn")].find((b) => (b.getAttribute("data-help") || "btn:" + b.textContent.trim()) === k).click();
    w.loadScene(scene({ cloud3d: 0, snowOn: 85, sunAlt: 16, cam: { yaw: 150, pitch: 30, dist: 3.5, fov: 40, tx: 0, ty: 0.2, tz: 0 } }, [w.S.obj("mesh", 0, 0.9, 0, 1, "Clay", { mesh: M.finishMesh("Creature", d.v, d.f, null, null) })])); w.select(st.scene.objs[0]); w.changed("scene");
    for (const k of ["btn:Find the bones", "move.creature:walk", "btn:Leave footprints"]) press(k); w.mot.stop(); w.MO.ensure(st.scene).dur = 3; st.sel.steps = Object.assign({}, st.sel.steps, { size: 2 }); w.commit(); w.changed("scene"); w.mot.seek(2.6);
    await picture("cinema-snow-prints", "cinema", "draft", [1280, 720]); return picture("gpu-snow-prints", "gpu", "final", HD);
  });
  await step("picture to 3D", async () => {
    const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 512, 512); g.lineWidth = 26; g.strokeStyle = "#101018"; g.fillStyle = "#c02840"; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? 95 : 215; g.lineTo(256 + d * Math.cos(a), 256 + d * Math.sin(a)); } g.closePath(); g.fill(); g.stroke();
    const png = await (await new Promise((ok) => c.toBlob(ok))).arrayBuffer(); w.loadScene(scene({}, [])); await w.pics.add("Star.png", png, null, { x: -1.6, z: 0 }); const lines = st.sel.mesh.tris; await w.pics.add("Star.png", png, null, { x: 1.6, z: 0 }); st.pic.mode = "Shaded depth"; w.pics.tune(); w.commit(); w.changed("val");
    return Object.assign(await picture("picture-3d", "gpu", "final", HD), { lines, depth: st.sel.mesh.tris, used: st.sel.pic.used });
  });
  await step("a saved terrain opens again", async () => {
    const T = w.TL(), n = 257, h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / (n - 1) - 0.5, y = j / (n - 1) - 0.5; h[j * n + i] = 200 + 900 * Math.max(0, 1 - 5 * (x * x + y * y)) + 60 * Math.sin(x * 40) * Math.cos(y * 33); }
    T.tl.name = "Check Hill"; T.tl.base = "skirt"; T.st.data = { dem: { n, h, min: 140, max: 1160, z: 12, pixelM: 16, source: "check", credit: "check" }, photo: null, picks: [], box: { lat: 36, lon: -112, w: 4000, d: 3000, turn: 0 }, full: true, key: "check", buildings: null };
    T.remesh(); const folder = await T.saveToLibrary(); T.close(); w.loadScene(scene({}, [])); const b4 = st.scene.objs.length; await w.addGeoFromFolder(folder); if (st.scene.objs.length === b4) throw new Error("nothing was added");
    return Object.assign(await picture("terrain-again", "gpu", "final", HD), { added: st.scene.objs.length - b4 });
  });
  await step("forty renders in a row", async () => { w.loadScene(scene({}, things())); for (let i = 0; i < Math.max(3, 40 * K); i++) await picture("again", "gpu", "draft", [1280, 720]); return {}; });
  document.getElementById("shot").hidden = true; w.loadScene(scene({}, things())); w.select(st.scene.objs[1]);
  for (const b of document.querySelectorAll(".wsstep")) await step("window, " + b.textContent, async () => { b.click(); await wait(900); const f = "step-" + b.textContent + ".png"; await window.require("electron").ipcRenderer.invoke("selftest:shot", f); return { file: f }; });
  await step("game, played and saved", async () => {
    const f = path.join(dir, "game.html"), glb = path.join(dir, "game.glb"); w.loadScene(K < 1 ? scene({}, things()) : SHOW.make("Pine Ridge")); w.play.piece("Coin"); w.play.piece("Finish"); w.play.game.goal = "Reach the goal"; w.commit(); w.changed("scene");
    await w.play.saveGame(f); await w.exportScene(glb); if (!(await w.play.play({ quiet: true, mute: true }))) throw new Error("the game did not start: " + w.refs.status.textContent);
    try { await wait(2500); await window.require("electron").ipcRenderer.invoke("selftest:shot", "game.png"); } finally { w.play.stop(); } return { file: "game.png", html: fs.statSync(f).size, glb: fs.statSync(glb).size };
  });
  out.done = true; save(); return out.ok;
}

// a drum beat as a .wav file, made here so the check needs no files
function beat(secs) {
  const R = 48000, n = R * secs, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), str = (at, q) => { for (let i = 0; i < q.length; i++) b[at + i] = q.charCodeAt(i); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); [[16, 16, 4], [20, 1, 2], [22, 1, 2], [24, R, 4], [28, R * 2, 4], [32, 2, 2], [34, 16, 2]].forEach(([at, q, z]) => (z === 4 ? v.setUint32(at, q, true) : v.setUint16(at, q, true))); str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const t = (i / R) % 0.5; v.setInt16(44 + i * 2, 22000 * Math.sin(377 * t) * Math.exp(-t * 9), true); } return b;
}
