#!/usr/bin/env node
"use strict";
// The Lab Link routes in the real apps, one after the other, with a Documents folder of their own:
//   Figure Lab -> Pixel Scape, Material Lab -> Pixel Scape, Pixel Scape -> Lab Studio -> Mosh Lab, each sent twice (the second is an update).
//   xvfb-run -a -s "-screen 0 1600x1000x24" node tests/lab-link-apps.js [folder for pictures]     needs npm ci in the five apps, npm run sync in Pixel Scape and Lab Studio
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "lab-link-pics-"));
const { _electron } = require("playwright");
const DOCS = fs.mkdtempSync(path.join(os.tmpdir(), "lab-link-docs-")), L = require("../shared/lab-link/lab-link.js");
const GL = process.platform === "linux" ? ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [];
const FILM = process.env.ONLY === "film";   // ONLY=film: skip the character and material routes
const HIDE = process.platform === "darwin" && !process.env.LAB_SHOW ? { LAB_HIDDEN: "1" } : {};   // on a Mac nothing shows and nothing takes the keyboard (LAB_SHOW=1 shows the windows)
let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e.stack || e)); } };
async function open(dir, hook, userDir) {
  const A = path.join(ROOT, "apps", dir), user = userDir || fs.mkdtempSync(path.join(os.tmpdir(), "lab-link-user-"));
  const env = Object.assign({}, process.env, { LAB_DOCS: DOCS, LAB_NO_LAUNCH: "1", ...HIDE, LS_USERDATA: user, ML_USERDATA: user });
  const app = await _electron.launch({ executablePath: require(path.join(A, "node_modules/electron")), args: [A, "--user-data-dir=" + user, ...GL], env }), win = await app.firstWindow(), errors = [];
  win.on("pageerror", (e) => errors.push(e.message)); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900));
  await win.waitForFunction((h) => !!window[h], hook, { timeout: 60000 }); await win.waitForTimeout(500);
  return { win, errors, run: (fn, a) => win.evaluate(fn, a), pic: async (n) => fs.writeFileSync(path.join(OUT, n + ".png"), Buffer.from(await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true })).toPNG().toString("base64")), "base64")), close: () => app.evaluate(({ app }) => app.exit(0)).catch(() => {}), until: (fn, a, ms) => win.waitForFunction(fn, a, { timeout: ms || 60000 }) };
}
const text = (id, s) => ({ id, s });
const has = ({ id, s }) => document.getElementById(id) && document.getElementById(id).textContent.includes(s);
const inbox = (app) => L.notes(DOCS, app).length;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const px = await open("worlds-brew-app", "__wb"); await px.until(() => !!window.__wb.lablink);
  const said = (s) => px.until((x) => window.__wb.refs.status.textContent.includes(x), s);
  await px.run(() => { const w = window.__wb, S = w.S; w.loadScene(S.withDefaults({ sky: "Noon", ground: true, water: false, cam: { yaw: 0, pitch: 8, dist: 7, fov: 40, tx: 0, ty: 1.2, tz: 0 }, objs: [S.obj("cube", -2.2, 1, 0, 1, "Matte")] })); });

  if (!FILM) {   // ---- Figure Lab
  const fl = await open("figure-lab", "__fl");
  await step("Figure Lab: Send to Pixel Scape adds the character, with bones", async () => {
    await fl.win.click("#psBtn"); await fl.until(has, text("msg", "Sent Pip the courier")); await fl.pic("1-figure-lab-sent"); await said("added from Figure Lab");
    const r = await px.run(() => { const o = window.__wb.st.scene.objs[1]; return [o.type, !!o.rig, o.lab.rev, o.layers[0].name, window.__wb.st.scene.objs.length]; }); assert.deepStrictEqual(r, ["mesh", true, 1, "Model texture", 2]); assert.strictEqual(inbox("pixel-scape"), 0);
  });
  await step("Pixel Scape: place it, give it a move, a finish and a second copy", async () => {
    await px.run(() => { const w = window.__wb, o = w.st.scene.objs[1]; w.select(o); Object.assign(o, { x: 1.5, z: 0.5, ry: 30, mat: "Gold", hue: 0 }); w.CT.rest(w.st.scene, o); w.commit(); w.changed("val"); w.MO.ensure(w.st.scene).dur = 2; w.MO.setStrips(w.st.scene.motion, o.id, [{ clip: "walk", start: 0, length: 2, from: 0, speed: 1, blend: 0 }]); w.commit(); w.changed("val"); w.mot.seek(0.4); });
    await px.win.waitForTimeout(500); await px.pic("2-pixel-scape-before");
  });
  await step("Figure Lab: a change to the drawing and a second send update it in place, in one undo step", async () => {
    const before = await px.run(() => { const w = window.__wb, o = w.st.scene.objs[1]; window.__was = { mesh: o.mesh, i: w.hist.i, img: o.layers[0].img }; const b = w.CT.rest(w.st.scene, Object.assign({}, o)); return { x: o.x, z: o.z, ry: o.ry, mat: o.mat, id: o.id, low: +(o.y - b.y).toFixed(3) }; });
    await fl.run(() => { const s = document.querySelector('[data-tab="build"]'); s.click(); }); await fl.until(() => /Built/.test(document.getElementById("buildStatus").textContent));
    await fl.run(() => { const p = document.getElementById("puff"); p.value = 145; p.dispatchEvent(new Event("input")); });
    await fl.win.click("#psBtn"); await fl.until(has, text("msg", "Updated Pip the courier")); await said("Pip the courier updated in the scene");
    const r = await px.run(() => { const w = window.__wb, o = w.st.scene.objs[1], b = w.CT.rest(w.st.scene, Object.assign({}, o)); return { same: { x: o.x, z: o.z, ry: o.ry, mat: o.mat, id: o.id, low: +(o.y - b.y).toFixed(3) }, rev: o.lab.rev, fresh: o.mesh !== window.__was.mesh && o.layers[0].img !== window.__was.img, steps: w.hist.i - window.__was.i, strips: w.MO.strips(w.st.scene.motion, o.id).length, n: w.st.scene.objs.length, posed: !!w.vp.world.nodes.get(o).node.userData.char }; });
    assert.ok(Math.abs(r.same.x - before.x) < 0.02 && Math.abs(r.same.low) < 0.02, JSON.stringify([before, r])); assert.deepStrictEqual([r.same.ry, r.same.mat, r.same.id, r.rev, r.fresh, r.steps, r.strips, r.n], [30, before.mat, before.id, 2, true, 1, 1, 2]);
    await px.win.waitForTimeout(500); await px.pic("3-pixel-scape-after");
    const u = await px.run(() => { const w = window.__wb; w.undo(); const a = [w.st.scene.objs[1].mesh === window.__was.mesh, w.st.scene.objs[1].lab.rev]; w.redo(); return a.concat(w.st.scene.objs[1].lab.rev); }); assert.deepStrictEqual(u, [true, 1, 2]);
  });
  await step("Pixel Scape: a character you reshaped is not overwritten, and a scene saved before a change offers the update", async () => {
    await px.run(() => { const w = window.__wb; window.__saved = w.S.toJSON(w.st.scene); const o = w.st.scene.objs[1]; const v = o.mesh.v.slice(); v[1] += 0.3; o.mesh = Object.assign({}, o.mesh, { v }); w.commit(); w.changed("val"); });
    await fl.win.click("#psBtn"); await said("You reshaped"); assert.strictEqual(await px.run(() => window.__wb.st.scene.objs.length), 3);
    await px.run(() => { const w = window.__wb; w.loadScene(w.S.fromJSON(window.__saved)); }); await px.until(() => !!document.getElementById("labLinkOpen")); await px.pic("4-pixel-scape-offer");
    assert.strictEqual(await px.run(() => window.__wb.st.scene.objs[1].lab.rev), 2); await px.win.click("#labLinkOpen"); await said("Updated 1 item"); assert.strictEqual(await px.run(() => window.__wb.st.scene.objs[1].lab.rev), 3);
  });
  assert.deepStrictEqual(fl.errors, []); await fl.close();

  // ---- Material Lab
  const photo = path.join(DOCS, "bricks.png"), PNG = require("../shared/png.js");
  { const n = 256, d = new Uint8Array(n * n * 3); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = y >> 5, m = y % 32 < 4 || (x + (r % 2) * 32) % 64 < 4, k = (y * n + x) * 3, g = (x * 7919 + y * 104729) % 23; d.set(m ? [150 + g, 146 + g, 140 + g] : [150 + g + r * 4, 62 + g, 46 + g], k); } fs.writeFileSync(photo, PNG.encodePNG(d, n, n, 3)); }
  const user = fs.mkdtempSync(path.join(os.tmpdir(), "lab-link-ml-")); let ml = await open("material-lab", "__ml", user);
  await step("Material Lab: Send to Pixel Scape puts the material in the library, once", async () => {
    await ml.run(async (f) => { const m = window.__ml, sz = document.getElementById("size"); sz.value = "256"; sz.onchange(); await m.selftest({ image: f, look: "Brick", view: "maps" }); }, photo);
    await ml.win.click("#psBtn"); await ml.until(has, text("status", "Sent bricks")); await ml.pic("5-material-lab-sent"); await said("in your library");
    const r = await px.run(() => window.__wb.LIB.list("Shaders").map((x) => [x.name, !!x.lab])); assert.deepStrictEqual(r, [["bricks", true]]);
  });
  await step("Pixel Scape: use it on the cube, change its tiling and one dial", async () => {
    const r = await px.run(async () => { const w = window.__wb, o = w.st.scene.objs[0]; w.select(o); await w.applyLibItem(w.LIB.list("Shaders")[0], o, null); const [c, h] = o.layers; c.tile = 2; h.tile = 2; c.metal = 0.5; w.commit(); w.changed("val"); window.__img = c.img; return [o.layers.length, c.lab.part, h.lab.part]; }); assert.deepStrictEqual(r, [2, "colour", "relief"]);
    await px.win.waitForTimeout(400); await px.pic("6-pixel-scape-bricks");
  });
  await step("Material Lab, restarted: Reopen sent brings back photo and settings, and a second send updates the cube", async () => {
    const was = await ml.run(() => JSON.stringify(window.__ml.st.P)); await ml.close(); ml = await open("material-lab", "__ml", user);
    const id = L.list(DOCS, "material")[0].id; await ml.run(() => window.__ml.listSent()); await ml.win.selectOption("#reopen", id); await ml.until(has, text("status", "Opened bricks")); assert.strictEqual(await ml.run(() => JSON.stringify(window.__ml.st.P)), was);
    await ml.run(async () => { const m = window.__ml; m.st.P.colour.hue = 150; m.useP(m.st.P); await m.whenIdle(); }); await ml.win.click("#psBtn"); await ml.until(has, text("status", "Updated bricks")); await said("bricks updated in the scene");
    const r = await px.run(() => { const [c, h] = window.__wb.st.scene.objs[0].layers; return [c.img !== window.__img, c.tile, c.metal, c.lab.rev, h.lab.rev, h.blend, window.__wb.LIB.list("Shaders").length]; }); assert.deepStrictEqual(r, [true, 2, 0.5, 2, 2, "Relief", 1]);
    await px.win.waitForTimeout(400); await px.pic("7-pixel-scape-bricks-updated");
  });
  assert.deepStrictEqual(ml.errors, []); await ml.close();
  }

  // ---- film: Pixel Scape -> Lab Studio -> Mosh Lab
  const film = path.join(DOCS, "film.mp4"), shoot = () => px.run(async (f) => { const w = window.__wb; Object.assign(w.st.out, { w: 320, h: 180, engine: "gpu", quality: "draft" }); if (!w.MO.alive(w.st.scene) && !w.st.scene.motion) w.mot.camMove("Orbit"); w.mot.stop(); w.MO.ensure(w.st.scene).dur = 1; w.st.scene.motion.fps = 12; Object.assign(w.st.film, { format: "mp4", blur: false }); const r = await w.renderFilm(f); return r ? r.frames : w.refs.status.textContent; }, film);
  const press = (label) => px.run((l) => { const b = [...document.querySelectorAll("#shot .shotrow .btn")].find((x) => x.textContent === l); if (!b) throw new Error("no button " + l + ": " + JSON.stringify([...document.querySelectorAll("#shot .shotrow .btn")].map((x) => x.textContent))); b.click(); }, label);
  let ls;
  await step("Pixel Scape: render a film and send it to Lab Studio, which was closed", async () => {
    const n = await shoot(); assert.ok(n >= 12, "film: " + n); await px.pic("8-pixel-scape-film"); await press("Send to Lab Studio"); await said("to Lab Studio");
    ls = await open("lab-studio", "__ls"); await ls.until(has, text("status", "Opened"), 90000); const r = await ls.run(() => { const s = window.__ls.st; return [s.img.lab.rev, s.clip.frames >= 12, s.mode]; }); assert.deepStrictEqual(r, [1, true, "effects"]);
  });
  let ms;
  await step("Lab Studio: put an effect on it and send it on to Mosh Lab", async () => {
    await ls.run(async () => { const L = window.__ls, add = document.getElementById("addStep"); add.click(); await L.whenIdle(); }); ms = await open("mosh-lab", "__ml");
    await ls.win.click("#moshBtn"); await ls.until(has, text("status", "to Mosh Lab"), 180000); await ls.pic("9-lab-studio-sent"); await ms.until(has, text("status", "Opened"), 90000);
    const c = L.list(DOCS, "film"); assert.strictEqual(c.length, 2); const mine = c.find((x) => x.from.app === "lab-studio"), src = c.find((x) => x.from.app === "pixel-scape"); assert.deepStrictEqual(mine.sources, [{ id: src.id, rev: 1 }]); if (!FILM) assert.strictEqual(src.sources.length, 2, "the film lists its character and material");
  });
  await step("Mosh Lab: change the layers, save a project", async () => {
    await ms.run(async (f) => { const m = window.__ml; m.st.seed = 77; m.st.layers[0].in = 3; await m.writeProject(f); }, path.join(DOCS, "a.moshlab")); await ms.pic("10-mosh-lab");
  });
  await step("a new render updates Lab Studio with its effects kept, and from there Mosh Lab with its layers kept", async () => {
    const fx = await ls.run(() => JSON.stringify(window.__ls.st.fx)), layers = await ms.run(() => JSON.stringify(window.__ml.st.layers));
    await px.run(() => { const w = window.__wb; w.st.scene.objs[0].ry = 45; w.commit(); w.changed("val"); }); await shoot(); await press("Send to Lab Studio"); await ls.until(has, text("status", "Your effects are kept"), 90000);
    assert.deepStrictEqual(await ls.run(() => [window.__ls.st.img.lab.rev, JSON.stringify(window.__ls.st.fx)]), [2, fx]); await ls.pic("11-lab-studio-updated");
    await ls.win.click("#moshBtn"); await ls.until(has, text("status", "Updated"), 180000); await ms.until(has, text("status", "kept"), 90000); await ms.win.waitForTimeout(1500); assert.ok(await ms.run(has, text("status", "kept")), "still says so once the preview is ready"); const r = await ms.run(() => [JSON.stringify(window.__ml.st.layers), window.__ml.st.seed, window.__ml.st.projectFile.endsWith("a.moshlab"), window.__ml.st.file.includes("r2")]); assert.deepStrictEqual(r, [layers, 77, true, true]); await ms.pic("12-mosh-lab-updated");
  });
  await step("Mosh Lab: a project finds the newest version of its film; another film asks before it replaces what is open", async () => {
    await ms.run((f) => window.__ml.openAny(f), path.join(DOCS, "a.moshlab")); await ms.until(has, text("status", "Opened project")); assert.ok(await ms.run(() => window.__ml.st.file.includes("r2")));
    await press("Send to Mosh Lab"); await ms.until(() => !!document.getElementById("labLinkLater")); await ms.pic("13-mosh-lab-asks"); const f = await ms.run(() => window.__ml.st.file); await ms.win.click("#labLinkLater"); await ms.win.waitForTimeout(1500);
    assert.strictEqual(await ms.run(() => window.__ml.st.file), f); assert.strictEqual(await ms.run(() => !!document.getElementById("labLinkBar")), false, "asked once"); assert.strictEqual(inbox("mosh-lab"), 1, "kept for the next start");
  });
  await step("Pixel Scape: a still goes to Lab Studio with its passes; Lab Studio asks first", async () => {
    await px.run(async () => { const w = window.__wb; document.getElementById("shot").hidden = true; await w.renderNow(); }); await press("Send to Lab Studio"); await ls.until(() => !!document.getElementById("labLinkOpen")); await ls.win.click("#labLinkOpen"); await ls.until(has, text("status", "Opened"));
    const c = L.list(DOCS, "picture")[0]; assert.ok(c.files.length >= 3 && c.file("depth"), c.files.map((f) => f.role).join()); assert.deepStrictEqual(await ls.run(() => [!!window.__ls.st.clip, !!window.__ls.st.img.lab]), [false, true]);
  });
  await step("no script errors in any window", async () => { assert.deepStrictEqual([px, ls, ms].map((a) => a && a.errors), [[], [], []]); });
  for (const a of [px, ls, ms]) if (a) await a.close();
  console.log((failed ? failed + " failed" : "all passed") + ". Pictures: " + OUT); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
