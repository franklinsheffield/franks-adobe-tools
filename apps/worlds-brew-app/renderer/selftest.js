// A check of the whole app on a real graphics card without showing a window or touching the person's files.
// main.js runs it when WB_SELFTEST_DIR is set (see there). Every step writes its picture into the folder; results.json grows as steps finish.
export async function run(dir) {
  const w = window.__wb, { S, st } = w, fs = window.require("fs"), path = window.require("path"), out = { ok: true, steps: [] };
  const save = () => fs.writeFileSync(path.join(dir, "results.json"), JSON.stringify(out, null, 1)), wait = (ms) => new Promise((q) => setTimeout(q, ms));
  const gl = w.vp.renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info"); out.card = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); save();
  const step = async (name, fn) => {
    const t = performance.now(), r = { name }; try { Object.assign(r, await fn()); } catch (err) { r.error = String((err && err.stack) || err); out.ok = false; }
    r.seconds = +((performance.now() - t) / 1000).toFixed(1); out.steps.push(r); save();
  };
  const scene = (e, objs) => S.withDefaults(Object.assign({ sky: "Noon", ground: true, water: false, haze: 12, clouds: 50, cloud3d: 1, sunAz: 200, sunAlt: 38, name: "Check", cam: { yaw: 20, pitch: 2, dist: 9, fov: 50, tx: 0, ty: 1.6, tz: 0 } }, e, { objs }));
  const things = () => [S.obj("sphere", -2.2, 1, 0, 1, "Chrome"), S.obj("cube", 0.2, 0.8, 0.6, 0.8, "Gold"), S.obj("sphere", 2.4, 1, 0, 1, "Matte"), S.obj("terrain", 0, 0, -9, 6, "Stone")];
  const picture = async (name, engine, quality, size) => {
    Object.assign(st.out, { engine, quality, w: size[0], h: size[1] }); w.refs.lastPng = null; await w.renderNow(); const png = w.refs.lastPng; if (!png) throw new Error("no picture: " + document.querySelector("#bar .status").textContent);
    fs.writeFileSync(path.join(dir, name + ".png"), png); return { file: name + ".png" };
  };
  // the picture is only done when a pixel can be read back
  const speed = (n, rest) => { const px = new Uint8Array(4), t = performance.now(); for (let i = 0; i < n; i++) { w.vp.draw(rest); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return +((performance.now() - t) / n).toFixed(2); };
  const HD = [1920, 1080];

  await step("live view speed, ms a frame", async () => {
    const r = { view: [w.vp.canvas.width, w.vp.canvas.height] }; w.vp.paused = true;
    try { for (const [k, c] of [["flat clouds", 0], ["deep clouds", 1]]) { w.loadScene(scene({ cloud3d: c }, things())); speed(3); r[k] = { moving: speed(40), resting: speed(10, true) }; } } finally { w.vp.paused = false; } return r;
  });
  await step("GPU final, day", async () => { w.loadScene(scene({}, things())); return picture("gpu-day", "gpu", "final", HD); });
  await step("GPU final, sunset", async () => { w.loadScene(scene({ sunAlt: 4 }, things())); return picture("gpu-sunset", "gpu", "final", HD); });
  await step("GPU final, fur", async () => { w.loadScene(scene({}, things())); w.select(st.scene.objs[2]); w.fur.useLook("Shaggy"); return picture("gpu-fur", "gpu", "final", HD); });
  await step("GPU final, mood", async () => { const c = w.commands().find((x) => x.group === "Mood" && x.label === "Golden hour"); w.loadScene(scene({}, things())); c.run(); return picture("gpu-mood", "gpu", "final", HD); });
  await step("Cinema draft, sea at low sun", async () => { w.loadScene(scene({ sunAlt: 9, water: true, waterLvl: 0.3, waveH: 0.15, ripple: 1.5 }, things())); return picture("cinema-sea", "cinema", "draft", [1280, 720]); });
  await step("Cinema draft, fur", async () => { w.loadScene(scene({}, things())); w.select(st.scene.objs[2]); w.fur.useLook("Shaggy"); return picture("cinema-fur", "cinema", "draft", [1280, 720]); });
  await step("film, 2 seconds with drifting clouds", async () => {
    w.loadScene(scene({ cloudGo: 60 }, things())); Object.assign(st.out, { engine: "gpu", quality: "draft", w: 1920, h: 1080 }); w.mot.camMove("Orbit"); w.mot.stop(); w.MO.ensure(st.scene).dur = 2; st.film.format = "mp4";
    const r = await w.renderFilm(path.join(dir, "film.mp4")); if (!r) throw new Error("no film: " + document.querySelector("#bar .status").textContent); return { frames: r.frames, bytes: r.bytes };
  });
  document.getElementById("shot").hidden = true; w.loadScene(scene({}, things())); w.select(st.scene.objs[1]);
  for (const b of document.querySelectorAll(".wsstep")) await step("window, " + b.textContent, async () => { b.click(); await wait(900); const f = "step-" + b.textContent + ".png"; await window.require("electron").ipcRenderer.invoke("selftest:shot", f); return { file: f }; });
  out.done = true; save(); return out.ok;
}
