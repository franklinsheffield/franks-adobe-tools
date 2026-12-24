// one-off: the wall of water film in Cinema, a picture per frame, picks up where it stopped. Runs in the app's hidden check (main.js)
export async function run(dir) {
  const fs = window.require("fs"), path = window.require("path"), J = JSON.parse(fs.readFileSync(path.join(dir, "job.json"), "utf8")), w = window.__wb, S = w.S;
  const X = await import("./simview.js"), C = await import("./cinema.js"), PH = window.require("../engine/physics.js"), note = (o) => fs.appendFileSync(path.join(dir, "progress.txt"), JSON.stringify(o) + "\n");
  w.vp.paused = true; w.vp.draw = () => {};
  const gl = w.vp.renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info"); note({ card: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "?" });
  // the worked-out movement is kept next to the job, so a new start or a new look doesn't wait for it again
  const V8 = window.require("v8"), kept = path.join(dir, "bake.bin"); let t = performance.now(), sc, res;
  if (fs.existsSync(kept)) ({ sc, res } = V8.deserialize(fs.readFileSync(kept)));
  else { sc = S.withDefaults(window.require(path.join(dir, "scene.js"))(S, X, PH)); res = await X.bakeScene(sc, null, {}); fs.writeFileSync(kept, V8.serialize({ sc, res })); }
  note({ baked: Math.round(performance.now() - t), warnings: res.warnings }); Object.assign(sc, J.scene || {});
  for (const l of J.lights || []) sc.objs.push(window.require("../engine/lens.js").aimLight(S.light(...l.at, l.color, l.power, l.range || 40, l.more), ...l.to));
  const N = J.frames, out = path.join(dir, "frames"); fs.mkdirSync(out, { recursive: true });
  for (const i of J.list || [...Array(N).keys()]) {
    const f = path.join(out, String(i).padStart(4, "0") + ".png"); if (fs.existsSync(f)) continue;
    if (fs.existsSync(path.join(dir, "STOP"))) { note({ stopped: i }); return true; }
    const at = J.from + i / J.fps, u = i / (N - 1), e = u * u * (3 - 2 * u); t = performance.now(); X.setTime(res, at);
    sc.cam = { ...sc.cam, yaw: 32 - 22 * e, pitch: 7 + 1.5 * e, dist: 9.2 - 1.9 * e, ty: 1.3 - 0.15 * e, fov: 36 };
    const r = await C.renderCinema(sc, sc.cam, J.w, J.h, { quality: J.quality, samples: J.samples, t: at }, {});
    const c = document.createElement("canvas"); c.width = J.w; c.height = J.h; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(r.rgba.buffer, r.rgba.byteOffset, J.w * J.h * 4), J.w, J.h), 0, 0);
    const b = await new Promise((ok) => c.toBlob(ok, "image/png")); fs.writeFileSync(f + ".part", new Uint8Array(await b.arrayBuffer())); fs.renameSync(f + ".part", f); note({ frame: i, ms: Math.round(performance.now() - t) });
  }
  note({ done: true }); return true;
}
