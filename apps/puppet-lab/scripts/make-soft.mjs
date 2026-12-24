// Writes the ready-made soft puppets into puppets/ from src/soft/design.js, with a shelf picture of each.
//   node scripts/make-soft.mjs      (needs Playwright's Chromium; the pictures are drawn by the app's own code)
import { createRequire } from "node:module"; import { mkdirSync, writeFileSync } from "node:fs";
import { READY, checkDesign } from "../src/soft/design.js"; import { startServer } from "../src/server.js";
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright"), s = await startServer({ port: 0 }), b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] }), p = await b.newPage();
p.on("pageerror", (e) => console.log(e.message)); await p.goto(s.url + "/output?puppet=oracle");
for (const [id, d] of Object.entries(READY)) {
  const dir = new URL(`../puppets/${id}/`, import.meta.url), design = checkDesign(d); mkdirSync(dir, { recursive: true }); writeFileSync(new URL("puppet.json", dir), JSON.stringify(design, null, 1) + "\n");
  const url = await p.evaluate(async (d) => { const { Stage } = await import("/src/soft/stage.js"), { makeSoft } = await import("/src/soft/view.js"), c = document.createElement("canvas"), st = new Stage(c, { preserve: true }), q = await makeSoft(d, 0.8); st.flat(q.flat); st.size(880, 840, 1); st.look([0, -0.35, 0], 9.6); st.scene.add(q.group); q.pose({ jaw: 0.35, yaw: 12, roll: 4, armL: { up: 10 }, armR: { up: 10 } }); st.draw(); const t = document.createElement("canvas"); t.width = 220; t.height = 210; const g = t.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, 220, 210); q.dispose(); st.renderer.forceContextLoss(); return t.toDataURL("image/png"); }, design);
  writeFileSync(new URL("thumb.png", dir), Buffer.from(url.split(",")[1], "base64")); console.log(id);
}
await b.close(); await s.close(); process.exit(0);
