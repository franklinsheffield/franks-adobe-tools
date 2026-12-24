"use strict";
// One set of saved looks for every Lab: Documents/Lab/Looks/<tool>.json, used by the apps (shared/lab-state/looks.js), the Photoshop panels
// (shared/looks-folder.js), the After Effects and Premiere console and the OBS dock.
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, ".."), S = require("../shared/looks-shared.js");
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "shared-looks-"));

// a UXP localFileSystem on a real folder
function uxpFs(dir, pick) {
  const gone = () => { throw new Error("Could not find an entry"); };
  const file = (p) => ({ name: path.basename(p), isFile: true, async read() { return fs.readFileSync(p, "utf8"); }, async write(s) { fs.writeFileSync(p, s); } });
  const folder = (p) => ({ name: path.basename(p), isFolder: true, nativePath: p,
    async getEntries() { return fs.readdirSync(p, { withFileTypes: true }).map((d) => (d.isDirectory() ? folder : file)(path.join(p, d.name))); },
    async getEntry(n) { const q = path.join(p, n); return !fs.existsSync(q) ? gone() : fs.statSync(q).isDirectory() ? folder(q) : file(q); },
    async createFolder(n) { fs.mkdirSync(path.join(p, n)); return folder(path.join(p, n)); },
    async createFile(n) { return file(path.join(p, n)); } });
  const data = path.join(dir, "data"); fs.mkdirSync(data, { recursive: true });
  return { async getDataFolder() { return folder(data); }, async getFolder() { const p = pick(); return p ? folder(p) : null; }, async createPersistentToken(e) { return "t:" + e.nativePath; }, async getEntryForPersistentToken(t) { const p = t.slice(2); return fs.existsSync(p) ? folder(p) : gone(); },
    async getFileForSaving() { return null; }, async getFileForOpening() { return null; } };
}

module.exports = async function (t) {
  await t("Shared looks: joining keeps both of two different looks with one name; a change keeps what others saved meanwhile", () => {
    const a = { name: "A", tool: "x", p: { v: 1 } }, a2 = { name: "A", tool: "x", p: { v: 2 } }, b = { name: "B", tool: "x", p: { v: 3 } }, c = { name: "C", tool: "x", p: {} };
    const j = S.join([a], [a2, b, a], "Lab Studio"); assert.deepStrictEqual([j.list.map((e) => e.name), j.added], [["A", "A (Lab Studio)", "B"], 2]); assert.strictEqual(S.join(j.list, [a2, b], "Lab Studio").added, 0, "joining again adds nothing");
    assert.deepStrictEqual(S.change([a, b, c], [a, b], [a2]).map((e) => [e.name, e.p.v]), [["A", 2], ["C", undefined]], "B deleted, A replaced, C saved by another app stays");
    assert.deepStrictEqual(S.parse('[{"name":" old ","p":{}},{"name":"","p":{}},{"name":"no p"},null]', "crt-phaser"), [{ name: "old", p: {}, tool: "crt-phaser" }]); assert.throws(() => S.parse('{"a":1}'));
  });
  await t("Shared looks in the apps: old looks come along once, two apps see each other's changes, a damaged file is left alone", () => {
    const L = require("../shared/lab-state/looks.js"), d = temp(), dir = path.join(d, "Lab", "Looks"), own = (n) => path.join(d, n, "my-looks.json");
    const make = (n) => L.createShared({ dir, own: own(n), app: n, files: { x: "x", y: "y" }, fileOf: (e) => e.tool });
    fs.mkdirSync(path.dirname(own("One")), { recursive: true }); fs.writeFileSync(own("One"), JSON.stringify([{ name: "Mine", tool: "x", p: { v: 1 } }]));
    const one = make("One"); assert.ok(/1 saved look is now/.test(one.load())); const two = make("Two"); assert.strictEqual(two.load(), ""); assert.deepStrictEqual(two.list.map((e) => e.name), ["Mine"]);
    const e = { name: "New", tool: "y", p: { v: 2 } }; assert.strictEqual(two.put([e]), 0); assert.ok(two.list.includes(e)); assert.ok(one.poll()); assert.ok(!one.poll()); assert.strictEqual(one.list.length, 2);
    assert.strictEqual(one.put([{ name: "New", tool: "y", p: { v: 3 } }]), 1); two.poll(); assert.strictEqual(two.list[1].p.v, 3); one.remove(one.list[0]); two.poll(); assert.strictEqual(two.list.length, 1);
    const again = make("One"); assert.strictEqual(again.load(), ""); assert.strictEqual(again.list.length, 1, "a deleted look doesn't come back from the old file"); assert.ok(fs.existsSync(own("One")), "the old file stays");
    fs.writeFileSync(path.join(dir, "x.json"), "{half"); assert.ok(/x\.json .*can't be read/.test(make("One").load())); assert.throws(() => one.put([{ name: "Z", tool: "x", p: {} }])); assert.strictEqual(fs.readFileSync(path.join(dir, "x.json"), "utf8"), "{half");
    const off = L.createShared({ dir: path.join(own("One"), "no"), own: own("One"), app: "One", files: { x: "x" }, fileOf: () => "x" }); assert.ok(/stay in this app/.test(off.load())); assert.ok(!off.shared && off.list.length === 1);
  });
  await t("Shared looks in Photoshop: Share looks asks for a folder once, brings looks along, sees and keeps the other apps' looks, and can stop", async () => {
    const { loadPanel } = require("./harness.js"), d = temp(), docs = path.join(d, "Documents"), looks = path.join(docs, "Lab", "Looks"), file = path.join(looks, "crt-phaser.json"); fs.mkdirSync(looks, { recursive: true });
    fs.writeFileSync(file, JSON.stringify([{ name: "From Lab Studio", tool: "crt-phaser", p: { scan: { strength: 11 } } }]));
    let picks = 0; const open = async () => { const P = await loadPanel(path.join(ROOT, "plugins", "crt-phaser"), { withDoc: false, extend(h) { h.uxp.storage.localFileSystem = uxpFs(d, () => { picks++; return docs; }); } }), D = P.document;
      const btn = (x) => [...D.querySelectorAll(".btn")].find((b) => b.textContent === x), names = () => [...D.querySelector('[data-key="lib.user"]').options].slice(1).map((o) => o.textContent);
      return { P, names, async press(x) { btn(x).click(); await P.settle(150); }, async save(n) { D.querySelector('[data-key="lib.name"]').value = n; btn("Save look").click(); await P.settle(150); }, async over() { btn("Save look").closest(".card").dispatchEvent(new P.window.Event("mouseenter")); await P.settle(150); } }; };
    const A = await open(); await A.save("My tube"); assert.deepStrictEqual(A.names(), ["My tube"]); assert.ok(!fs.readFileSync(file, "utf8").includes("My tube"), "nothing is shared before it is asked for");
    await A.press("Share looks"); assert.deepStrictEqual(A.names(), ["From Lab Studio", "My tube"]); const disk = () => JSON.parse(fs.readFileSync(file, "utf8")); assert.deepStrictEqual(disk().map((e) => e.tool), ["crt-phaser", "crt-phaser"]);
    fs.writeFileSync(file, JSON.stringify(disk().concat({ name: "Later", tool: "crt-phaser", p: {} }))); await A.save("Second"); assert.deepStrictEqual(disk().map((e) => e.name), ["From Lab Studio", "My tube", "Later", "Second"]);
    fs.writeFileSync(file, JSON.stringify(disk().slice(1))); await A.over(); assert.ok(!A.names().includes("From Lab Studio"));
    const B = await open(); assert.strictEqual(picks, 1, "the folder is remembered"); assert.deepStrictEqual(B.names(), ["My tube", "Later", "Second"]);
    await B.press("Stop sharing"); assert.deepStrictEqual(B.names().sort(), ["Later", "My tube", "Second"]); await B.save("Alone"); assert.ok(!disk().some((e) => e.name === "Alone"));
  });
  // the console page with a host that keeps files: Premiere's own adapter on a UXP folder, or After Effects' host.jsx on ExtendScript's File and Folder
  async function consolePage(d, premiere) {
    const { JSDOM } = require("jsdom"), js = (f) => fs.readFileSync(path.join(ROOT, f), "utf8"), dom = new JSDOM(js("ae/console/index.html"), { runScripts: "outside-only", url: "file:///console/index.html" }), w = dom.window, docs = path.join(d, "Documents");
    const run = (f) => w.eval(js(f)); run("ae/console/js/brewmap.js"); run("ae/console/js/looks-shared.js");
    if (premiere) { run("shared/looks-folder.js"); w.__LAB_PPRO_FAKE__ = { ppro: { Project: { getActiveProject: async () => null } }, uxp: { storage: { localFileSystem: uxpFs(d, () => docs) } } }; run("premiere/console/js/ppro-host.js"); } else {
      function Folder(p) { return { fsName: p, get exists() { return fs.existsSync(p); }, create() { fs.mkdirSync(p); return true; }, get parent() { return Folder(path.dirname(p)); } }; }
      Folder.userData = { fsName: path.join(d, "user") }; Folder.myDocuments = { fsName: docs }; fs.mkdirSync(path.join(d, "user"), { recursive: true });
      const File = function (p) { let to = null; return { fsName: p, get exists() { return fs.existsSync(p); }, open(m) { to = m; return true; }, read: () => fs.readFileSync(p, "utf8"), write(x) { fs.writeFileSync(p, x); }, close() {} }; };
      const sb = { Folder, File, JSON, $: {}, app: {} }; vm.createContext(sb); vm.runInContext(js("ae/console/jsx/host.jsx"), sb);
      w.__adobe_cep__ = { evalScript(call, cb) { let r; try { r = vm.runInContext(call, sb); } catch (e) { r = "EvalScript error."; } cb(r); }, getSystemPath: () => "/", getHostEnvironment: () => "{}", addEventListener() {} };
    }
    for (const f of ["help", "convert", "main"]) run("ae/console/js/" + f + ".js"); const wait = () => new Promise((r) => setTimeout(r, 120)); await wait();
    const $ = (id) => w.document.getElementById(id), names = () => [...$("mine").options].slice(1).map((o) => o.textContent.replace("  (from Photoshop)", ""));
    const pick = async (id) => { w.document.querySelectorAll(".tool")[w.BREW.tools.findIndex((x) => x.id === id)].click(); await wait(); };
    return { $, names, pick, wait, async press(id) { $(id).click(); await wait(); await wait(); }, close: () => w.close() };
  }
  for (const premiere of [false, true]) await t("Shared looks in " + (premiere ? "Premiere: after its folder is picked once, it" : "After Effects: the console") + " lists the other apps' looks, deletes for all, and keeps Halo apart from Glow 4.0", async () => {
    const d = temp(), looks = path.join(d, "Documents", "Lab", "Looks"), at = (n) => path.join(looks, n + ".json"), read = (n) => JSON.parse(fs.readFileSync(at(n), "utf8")).map((e) => e.name); fs.mkdirSync(looks, { recursive: true });
    fs.writeFileSync(at("crt-phaser"), JSON.stringify([{ name: "From Photoshop", tool: "crt-phaser", p: {} }, { name: "Second", p: {} }])); fs.writeFileSync(at("mobglow"), JSON.stringify([{ name: "Glow four", tool: "mobglow", p: {} }]));
    const own = premiere ? path.join(d, "data", "saved-looks.json") : path.join(d, "user", "Franks Brew", "ae-saved-looks.json"); fs.mkdirSync(path.dirname(own), { recursive: true }); fs.writeFileSync(own, JSON.stringify([{ name: "Old halo", tool: "mobglow", p: {} }]));
    const C = await consolePage(d, premiere); try {
      if (premiere) { assert.strictEqual(C.$("shareRow").style.display, ""); assert.ok(!fs.existsSync(at("halo-3"))); await C.press("shareBtn"); assert.strictEqual(C.$("shareBtn").textContent, "STOP SHARING"); } else assert.strictEqual(C.$("shareRow").style.display, "none");
      assert.deepStrictEqual(read("halo-3"), ["Old halo"]); await C.pick("mobglow"); assert.deepStrictEqual(C.names(), ["Old halo"]); await C.pick("crt-phaser"); assert.deepStrictEqual(C.names(), ["From Photoshop", "Second"]);
      fs.writeFileSync(at("crt-phaser"), JSON.stringify(JSON.parse(fs.readFileSync(at("crt-phaser"), "utf8")).concat({ name: "Later", tool: "crt-phaser", p: {} })));
      C.$("mine").value = "Second"; await C.press("mineDel"); assert.deepStrictEqual(read("crt-phaser"), ["From Photoshop", "Later"]); assert.deepStrictEqual(C.names(), ["From Photoshop", "Later"]); assert.deepStrictEqual(read("mobglow"), ["Glow four"]);
      if (premiere) { await C.press("shareBtn"); assert.deepStrictEqual(C.names(), ["From Photoshop", "Later"]); assert.strictEqual(C.$("shareBtn").textContent, "SHARE LOOKS"); }
    } finally { C.close(); }
  });
  await t("Shared looks in OBS: the dock reads files of the other Labs; every saved preset gives the values of the built-in look, and strange values stay in range", () => {
    const P = require("../obs/src/params.js"), html = fs.readFileSync(path.join(ROOT, "obs", "lab-console.html"), "utf8"), i = html.indexOf("window.LabSaved = "), sb = { window: {} };
    vm.runInNewContext(html.slice(i, html.indexOf("/* LabSaved */", i)).replace(/<\\\//g, "</"), sb); const D = sb.window.LabSaved, plain = (v) => JSON.parse(JSON.stringify(v)), built = P.buildLooks(ROOT); let n = 0;   // the moving extras are OBS only
    for (const [file, tool] of Object.entries(plain(D.files))) for (const q of require(path.join(ROOT, P.SAVED[tool])).PRESETS) {
      const b = built[tool].find((l) => l.name === q.name), v = D.fromSaved(tool, q.p); if (!b || !v) continue; n++;
      for (const c of P.TOOLS[tool].params) if (!c.live && !/_live$|_speed$|_drift$|^(boil|scroll|shimmer|flicker|pulse)$/.test(c.key)) assert.strictEqual(v[c.key], b.v[c.key], file + " " + q.name + " " + c.key);
    }
    assert.ok(n > 100, n + " looks"); assert.strictEqual(D.fromSaved("scanline", { phase: { mode: "waveform" } }), null); assert.strictEqual(D.fromSaved("ascii", { source: "phrase" }), null);
    const w = D.fromSaved("scanline", { scan: { strength: 1e9, width: "x" } }); assert.deepStrictEqual([w.scan_strength, w.scan_width], [100, 45]);
  });
};
