#!/usr/bin/env node
"use strict";
// Shared looks in the real apps, with a Documents folder of their own: Lab Studio, Mosh Lab and Material Lab, and Lab Studio next to a look saved by a Photoshop panel.
//   xvfb-run -a -s "-screen 0 1600x1000x24" node tests/shared-looks-apps.js [folder for pictures]     needs npm ci in the three apps, npm run sync in Lab Studio
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "shared-looks-pics-")), { _electron } = require("playwright");
const DOCS = fs.mkdtempSync(path.join(os.tmpdir(), "shared-looks-docs-")), LOOKS = path.join(DOCS, "Lab", "Looks"), read = (n) => JSON.parse(fs.readFileSync(path.join(LOOKS, n + ".json"), "utf8"));
const GL = process.platform === "linux" ? ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [];
const HIDE = process.platform === "darwin" && !process.env.LAB_SHOW ? { LAB_HIDDEN: "1" } : {};   // on a Mac nothing shows and nothing takes the keyboard (LAB_SHOW=1 shows the windows)
let failed = 0; const step = async (name, fn) => { try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e.stack || e)); } };
async function open(dir, own) {
  const A = path.join(ROOT, "apps", dir), user = fs.mkdtempSync(path.join(os.tmpdir(), "shared-looks-user-")); if (own) fs.writeFileSync(path.join(user, "my-looks.json"), JSON.stringify(own));
  const app = await _electron.launch({ executablePath: require(path.join(A, "node_modules/electron")), args: [A, "--user-data-dir=" + user, ...GL], env: Object.assign({}, process.env, { LAB_DOCS: DOCS, LAB_NO_LAUNCH: "1", ...HIDE, LS_USERDATA: user, ML_USERDATA: user }) }), win = await app.firstWindow(), errors = [];
  win.on("pageerror", (e) => errors.push(e.message)); await win.waitForSelector("#myLooks", { state: "attached", timeout: 60000 }); await win.evaluate(() => { document.getElementById("myLooks").open = true; });
  const names = () => win.evaluate(() => [...document.querySelectorAll("#myLook option")].map((o) => o.textContent).slice(1));
  return { win, errors, names, save: async (n) => { await win.fill("#myName", n); await win.click("#mySave"); }, until: async (ok) => { for (let i = 0; i < 60; i++) { if (ok(await names())) return; await win.waitForTimeout(100); } throw new Error("still " + JSON.stringify(await names())); }, pic: async (n) => fs.writeFileSync(path.join(OUT, n + ".png"), Buffer.from(await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true })).toPNG().toString("base64")), "base64")), close: () => app.evaluate(({ app }) => app.exit(0)).catch(() => {}) };
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(LOOKS, { recursive: true });
  const tube = require("../plugins/crt-phaser/js/state.js"), P = tube.merge(tube.DEFAULTS, { scan: { strength: 91 } }); fs.writeFileSync(path.join(LOOKS, "crt-phaser.json"), JSON.stringify([{ tool: "crt-phaser", name: "From Photoshop", p: P }]));
  const [ls, ml, mt] = [await open("lab-studio", [{ name: "Old stack", tool: "paint-brew", p: {} }]), await open("mosh-lab"), await open("material-lab")];
  await step("Lab Studio shows the look saved in Photoshop and brings its own old look along", async () => { await ls.until((n) => n.includes("From Photoshop") && n.includes("Old stack")); assert.deepStrictEqual(read("paint-brew").map((e) => e.name), ["Old stack"]); });
  await step("Lab Studio: using it sets the effect's dials; saving it again changes the shared file", async () => {
    await ls.win.selectOption("#myLook", { label: "From Photoshop" }); await ls.win.waitForTimeout(600); await ls.pic("1-lab-studio"); await ls.save("From Lab Studio"); await ls.until((n) => n.includes("From Lab Studio"));
    const e = read("crt-phaser"); assert.deepStrictEqual(e.map((x) => x.name), ["From Photoshop", "From Lab Studio"]); assert.strictEqual(e[1].p.scan.strength, 91); assert.strictEqual(e[1].tool, "crt-phaser");
  });
  await step("A look another app saves or deletes turns up by itself", async () => { fs.writeFileSync(path.join(LOOKS, "crt-phaser.json"), JSON.stringify(read("crt-phaser").slice(1).concat({ tool: "crt-phaser", name: "Just now", p: P }))); await ls.until((n) => n.includes("Just now") && !n.includes("From Photoshop")); });
  await step("Material Lab and Mosh Lab keep their looks in the same folder, and Lab Studio leaves them out", async () => {
    await mt.save("Rust"); await mt.until((n) => n.includes("Rust")); assert.deepStrictEqual(read("material-lab").map((e) => [e.name, e.tool]), [["Rust", "material"]]); assert.ok(!(await ls.names()).includes("Rust")); await mt.pic("2-material-lab");
    fs.writeFileSync(path.join(LOOKS, "mosh-lab.json"), JSON.stringify([{ name: "Smear", tool: "mosh", p: { seed: 1, layers: [] } }])); await ml.until((n) => n.includes("Smear")); await ml.win.selectOption("#myLook", { label: "Smear" }); await ml.win.click("#myDelete"); await ml.win.click("#myDelete"); await ml.until((n) => !n.includes("Smear")); assert.deepStrictEqual(read("mosh-lab"), []);
  });
  await step("no script errors in any window", async () => assert.deepStrictEqual([ls.errors, ml.errors, mt.errors], [[], [], []]));
  for (const a of [ls, ml, mt]) await a.close(); console.log((failed ? failed + " failed" : "all passed") + ". Pictures: " + OUT); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
