// Makes the loops in renderer/scenes/ from Pixel Scape's Showcase scenes: the real app draws every frame, ffmpeg joins the end to the start.
//   node scripts/make-scenes.mjs [scene ...]      (needs Playwright, ffmpeg and apps/worlds-brew-app installed: npm ci && npm run sync there)
//   PIXEL_SCAPE=<its folder>   FRAMES=<folder that keeps the frames, so a stopped run carries on>   without a screen: xvfb-run -a node ...
import { createRequire } from "node:module"; import { execFileSync } from "node:child_process"; import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs"; import { fileURLToPath } from "node:url"; import path from "node:path"; import os from "node:os";
const W = 540, H = 960, FPS = 30;
// upright cuts: [scene, the lens stands at, looks at, lens angle]: the subject up high and to the side, quiet where the puppet stands
const CUTS = {
  ridge: ["Pine Ridge", [1.5, 3.2, 16], [0, 5.6, -14], 58], lake: ["Birch Lake", [3.4, 1.6, 14], [1.6, 3.6, -10], 62], storm: ["Storm Coast", [3, 2, 14], [-1, 3, -8], 60],
  lagoon: ["Palm Lagoon", [3, 1.6, 12.5], [-1.4, 3, -4], 60], winter: ["Winter Lantern", [0.5, 2.3, 11], [0, 3, -4], 56], meadow: ["Meadow Oak", [2.5, 1.9, 12], [0.6, 3.5, 0], 60],
};
const CALM = new Set(["ridge", "lake", "winter", "meadow"]); // slow scenes: every other frame is drawn, ffmpeg works out the ones between
const APP = path.resolve(process.env.PIXEL_SCAPE || fileURLToPath(new URL("../../worlds-brew-app", import.meta.url))), KEEP = path.resolve(process.env.FRAMES || mkdtempSync(path.join(os.tmpdir(), "scenes-"))), OUT = fileURLToPath(new URL("../renderer/scenes", import.meta.url)), pick = process.argv.slice(2), names = pick.length ? pick : Object.keys(CUTS); mkdirSync(OUT, { recursive: true });
const { _electron } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright"), soft = process.platform === "linux" ? ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-watchdog"] : [];
for (const name of names) {
  const cut = CUTS[name], step = CALM.has(name) ? 2 : 1, [LOOP, FADE] = name === "storm" ? [5, 1] : [4, 0.5] /* big waves need longer to melt */, N = (LOOP + FADE) * FPS; if (!cut) throw new Error("No scene called " + name); const dir = path.join(KEEP, name), file = (i) => path.join(dir, String(i).padStart(4, "0") + ".jpg"), left = [...Array(N + 2 * (step - 1)).keys()].filter((i) => i % step === 0 && !existsSync(file(i))); mkdirSync(dir, { recursive: true });
  if (left.length) {
    const user = mkdtempSync(path.join(os.tmpdir(), "ps-")), app = await _electron.launch({ executablePath: createRequire(APP + "/")("electron"), args: [APP, "--user-data-dir=" + user, ...soft], env: { ...process.env, LAB_HIDDEN: "1", LAB_NO_LAUNCH: "1", LAB_DOCS: path.join(user, "docs") } }), win = await app.firstWindow(); win.setDefaultTimeout(0); await win.waitForFunction(() => !!window.__wb);
    await win.evaluate(async ([scene, from, to, fov, W, H]) => {
      const w = window.__wb, d = from.map((v, i) => v - to[i]), l = Math.hypot(...d), s = window.require("../engine/showcase.js").make(scene); s.cam = { tx: to[0], ty: to[1], tz: to[2], dist: l, pitch: (Math.asin(d[1] / l) * 180) / Math.PI, yaw: (Math.atan2(d[0], d[2]) * 180) / Math.PI, fov }; w.vp.paused = true; w.loadScene(s);
      const G = await import(new URL("./gpurender.js", document.baseURI)); window.cut = { open: () => { const g = G.openGPU(W, H, { quality: "draft" }), m = g.world.mirror; Object.defineProperty(g.world.skyMat.uniforms.steps, "value", { get: () => 24, set() {} }); /* coarser clouds: they stand out of focus */ if (!s.water) { m.off(); m.update = () => {}; } return g; }, g: null, tiny: new OffscreenCanvas(8, 8).getContext("2d", { willReadFrequently: true }) };
    }, [...cut, W, H]);
    for (const i of left) {
      const url = await win.evaluate(async (t) => { const w = window.__wb, k = window.cut; w.mot.seek(t, true); for (let n = 0; n < 5; n++) { k.g ??= k.open(); const c = k.g.frame(w.st.scene, w.st.scene.cam, t); k.tiny.drawImage(c, 0, 0, 8, 8); if (k.tiny.getImageData(0, 0, 8, 8).data.some((v, i) => i % 4 < 3 && v > 3)) return c.toDataURL("image/jpeg", 0.95); try { k.g.close(); } catch { /* the graphics card gave up; start again */ } k.g = null; await new Promise((r) => setTimeout(r, 3000)); } throw new Error("Only black frames"); }, 1 + i / FPS);
      writeFileSync(file(i), Buffer.from(url.split(",")[1], "base64")); if (i % 30 === 0) console.log(name, i);
    }
    await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  }
  // the end melts into the first one, so the loop has no seam: it always runs forwards
  const from = LOOP * FPS; execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-framerate", String(FPS / step), "-pattern_type", "glob", "-i", path.join(dir, "*.jpg"), "-filter_complex", `[0]${step > 1 ? `minterpolate=fps=${FPS}:mi_mode=mci:mc_mode=aobmc:vsbmc=1,` : ""}trim=end_frame=${N},split[a][b];[a]trim=start_frame=0:end_frame=${from},setpts=PTS-STARTPTS[head];[b]trim=start_frame=${from},setpts=PTS-STARTPTS[tail];[tail][head]xfade=transition=fade:duration=${FADE - 1 / FPS}:offset=0,gblur=sigma=1,format=yuv420p[v]`, "-map", "[v]", "-c:v", "libvpx-vp9", "-crf", "24", "-b:v", "0", "-g", "150", "-row-mt", "1", "-cpu-used", "2", path.join(OUT, name + ".webm")]); console.log(name, readdirSync(dir).length + " frames, done");
}
