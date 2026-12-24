#!/usr/bin/env node
"use strict";
// Lab Studio's Home in the real apps: a character from Figure Lab and a material from Material Lab show up, go into a project with a film, open
// again where they were made, and the project moves to a second computer (a second Documents folder), where its Mosh Lab project still finds the film.
//   xvfb-run -a -s "-screen 0 1600x1000x24" node tests/lab-home-apps.js [folder for pictures]     needs npm ci in the four apps, npm run sync in Lab Studio, and ffmpeg
//   APP=<path to the program> tests a built Lab Studio instead of the source
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), "lab-home-" + n + "-")), OUT = process.argv[2] || tmp("pics"), { _electron } = require("playwright");
const ONE = tmp("one"), TWO = tmp("two"), STICK = tmp("stick"), L = require("../shared/lab-link/lab-link.js"), P = require("../shared/lab-link/lab-projects.js"), PNG = require("../shared/png.js");
const GL = process.platform === "linux" ? ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [];
const HIDE = process.platform === "darwin" && !process.env.LAB_SHOW ? { LAB_HIDDEN: "1" } : {};   // on a Mac nothing shows and nothing takes the keyboard
let failed = 0; const step = async (name, fn) => { try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e.stack || e)); } };
async function open(dir, hook, docs, user = tmp("user")) {
  const A = path.join(ROOT, "apps", dir), built = dir === "lab-studio" && process.env.APP, app = await _electron.launch({ executablePath: built || require(path.join(A, "node_modules/electron")), args: [...(built ? [] : [A]), "--user-data-dir=" + user, ...GL], env: Object.assign({}, process.env, { LAB_DOCS: docs, LAB_NO_LAUNCH: "1", ...HIDE, LS_USERDATA: user, ML_USERDATA: user }) });
  const win = await app.firstWindow(), errors = []; win.on("pageerror", (e) => errors.push(e.message)); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900)); await win.waitForFunction((h) => !!window[h], hook, { timeout: 60000 }); await win.waitForTimeout(500);
  const until = (fn, a, ms) => win.waitForFunction(fn, a, { timeout: ms || 60000 });
  return { win, errors, user, until, run: (fn, a) => win.evaluate(fn, a), says: (s, id) => until(([i, x]) => document.getElementById(i).textContent.includes(x), [id || "status", s]), press: (label, box) => win.locator((box || "#homePanel") + " button", { hasText: new RegExp("^" + label + "$") }).first().click(),
    pic: async (n) => fs.writeFileSync(path.join(OUT, n + ".png"), Buffer.from(await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true })).toPNG().toString("base64")), "base64")), close: () => app.evaluate(({ app }) => app.exit(0)).catch(() => {}) };
}
const names = () => [...document.querySelectorAll("#home .work b")].map((b) => b.textContent);

(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const photo = path.join(ONE, "bricks.png"), film = path.join(ONE, "walk.mp4");
  { const n = 256, d = new Uint8Array(n * n * 3); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = y >> 5, m = y % 32 < 4 || (x + (r % 2) * 32) % 64 < 4, g = (x * 7919 + y * 104729) % 23; d.set(m ? [150 + g, 146 + g, 140 + g] : [150 + g, 62 + g, 46 + g], (y * n + x) * 3); } fs.writeFileSync(photo, PNG.encodePNG(d, n, n, 3)); }
  execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=12:duration=2", "-pix_fmt", "yuv420p", film]);
  const ls = await open("lab-studio", "__ls", ONE); let fl = await open("figure-lab", "__fl", ONE), ml = await open("material-lab", "__ml", ONE), hero, walk;
  await step("Lab Studio starts in Effects while there is no work, and Home says what to do", async () => {
    assert.ok(await ls.run(() => document.getElementById("home").hidden && window.__ls.st.mode === "effects")); await ls.win.click('[data-mode="home"]'); await ls.until(() => /Press Send in any Lab/.test(document.getElementById("home").textContent));
  });
  await step("what Figure Lab and Material Lab send turns up in Home by itself, with its picture", async () => {
    await fl.win.click("#psBtn"); await fl.says("Sent Pip the courier", "msg"); await ml.run(async (f) => { const s = document.getElementById("size"); s.value = "256"; s.onchange(); await window.__ml.selftest({ image: f, look: "Brick", view: "maps" }); }, photo); await ml.win.click("#psBtn"); await ml.says("Sent bricks");
    hero = L.list(ONE, "character")[0]; walk = L.publish({ docs: ONE, kind: "film", name: "Courier walk", from: { app: "pixel-scape", version: "0" }, files: [{ role: "film", name: "walk.mp4", copy: film }], sources: [{ id: hero.id, rev: hero.rev }] });
    await ls.until(() => document.querySelectorAll("#home .work").length === 3 && document.querySelectorAll("#home .shot img").length === 2, null, 60000); assert.deepStrictEqual((await ls.run(names)).sort(), ["Courier walk", "Pip the courier", "bricks"]); await ls.pic("1-home");
  });
  await step("the kinds filter, and a film made with an older character says so", async () => {
    await ls.win.click('[data-kind="film"]'); assert.deepStrictEqual(await ls.run(names), ["Courier walk"]); await ls.win.click('[data-kind=""]'); await fl.win.click("#psBtn"); await fl.says("Updated Pip the courier", "msg");
    await ls.until(() => /Older Pip the courier inside/.test(document.getElementById("home").textContent)); await ls.win.click('.work[data-id="' + walk.id + '"]'); await ls.until(() => /Made with an older Pip the courier/.test(document.getElementById("homePanel").textContent));
  });
  await step("a project: made from an item, renamed, another item added and taken out again", async () => {
    await ls.win.selectOption("#addTo", "new"); await ls.says("Added Courier walk"); await ls.press("Courier walk1"); await ls.win.fill("#projectName", "Night delivery"); await ls.win.press("#projectName", "Enter"); await ls.until(() => /Night delivery/.test(document.querySelector("#homePanel .plist").textContent + document.getElementById("homePanel").textContent));
    const p = P.list(ONE)[0]; assert.deepStrictEqual([p.name, p.items.map((x) => x.id)], ["Night delivery", [walk.id]]); assert.deepStrictEqual(await ls.run(names), ["Courier walk"]);
    await ls.press("All work3"); const b = L.list(ONE, "material")[0]; await ls.win.click('.work[data-id="' + b.id + '"]'); await ls.win.selectOption("#addTo", p.id); await ls.says("Added bricks to Night delivery"); await ls.press("Night delivery2"); await ls.pic("2-project"); await ls.press("Take out"); assert.strictEqual(P.list(ONE)[0].items.length, 1); await ls.win.click('.work[data-id="' + walk.id + '"]');
  });
  await step("Home opens a character in Figure Lab and a material in Material Lab, as they were sent", async () => {
    await ls.press("Pip the courier"); await ls.press("Figure Lab"); await ls.says("ready for Figure Lab"); await fl.says("Opened Pip the courier", "msg"); await fl.win.click("#psBtn"); await fl.says("Updated Pip the courier", "msg"); assert.strictEqual(L.list(ONE, "character").length, 1, "still the same character");
    const was = await ml.run(() => JSON.stringify(window.__ml.st.P)); await ml.close(); await ls.press("All work3"); await ls.win.click('.work[data-id="' + L.list(ONE, "material")[0].id + '"]'); await ls.press("Material Lab"); ml = await open("material-lab", "__ml", ONE); await ml.says("Opened bricks"); assert.strictEqual(await ml.run(() => JSON.stringify(window.__ml.st.P)), was);
  });
  await step("a film opens in Effects from Home, and Home is there again after it", async () => {
    await ls.win.dblclick('.work[data-id="' + walk.id + '"]'); await ls.until(() => window.__ls.st.mode === "effects" && window.__ls.st.clip && !document.getElementById("home").offsetParent); await ls.win.click('[data-mode="home"]'); await ls.until((id) => !!document.querySelector('.work[data-id="' + id + '"]'), walk.id);
  });
  await step("the project moves to a second computer with nothing missing, and a Mosh Lab project finds its film there", async () => {
    const mo = await open("mosh-lab", "__ml", ONE), file = path.join(STICK, "a.moshlab"); await mo.run((f) => window.__ml.openAny(f), L.find(ONE, "film", walk.id).file("film")); await mo.run((f) => window.__ml.writeProject(f), file); await mo.close();
    await ls.press("Night delivery1"); await ls.run((d) => window.__ls.home.saveOut(d), STICK); await ls.says("with 2 items"); const dir = path.join(STICK, "Night-delivery Lab project"); assert.ok(fs.existsSync(path.join(dir, "project.json")));
    fs.renameSync(path.join(ONE, "Lab"), path.join(ONE, "gone"));   // the first computer's files can't be reached from the second
    const two = await open("lab-studio", "__ls", TWO); await two.win.click('[data-mode="home"]'); await two.run((d) => window.__ls.home.bringIn(d), dir); await two.says("Brought in Night delivery: 2 new."); assert.deepStrictEqual(await two.run(names), ["Courier walk"]); await two.win.waitForTimeout(500); await two.pic("3-second-computer");
    await two.win.dblclick("#home .work"); await two.until(() => window.__ls.st.mode === "effects" && !!window.__ls.st.clip); assert.deepStrictEqual(two.errors, []); for (let i = 0; i < 50 && !fs.existsSync(path.join(two.user, "session.json")); i++) await two.win.waitForTimeout(100); await two.close();
    const again = await open("lab-studio", "__ls", TWO, two.user); await again.until(() => window.__ls.st.mode === "home" && document.querySelectorAll("#home .shot img").length === 1); await again.win.waitForTimeout(500); await again.pic("4-where-you-left-off");   // with work in it, Lab Studio starts here
    await again.press("Continue .*"); await again.until(() => window.__ls.st.mode === "effects" && !!window.__ls.st.clip); assert.deepStrictEqual(again.errors, []); await again.close();
    const m2 = await open("mosh-lab", "__ml", TWO); await m2.run((f) => window.__ml.openAny(f), file); await m2.says("Opened project"); assert.ok((await m2.run(() => window.__ml.st.file)).startsWith(TWO)); await m2.close();
  });
  await step("no script errors in any window", async () => assert.deepStrictEqual([ls.errors, fl.errors, ml.errors], [[], [], []]));
  for (const a of [ls, fl, ml]) await a.close(); console.log((failed ? failed + " failed" : "all passed") + ". Pictures: " + OUT); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
