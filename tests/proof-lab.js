"use strict";
// Proof Lab 1.0 (PF-13) core: SHA-256, zip, hash chain, signature, tamper checks, stats.
const assert = require("assert");
const crypto = require("crypto");

module.exports = async function (t) {
  const SHA = require("../plugins/proof-lab/js/sha256.js");
  const Zip = require("../plugins/proof-lab/js/zipstore.js");
  const R = require("../plugins/proof-lab/js/record.js");

  // fixed clock + fixed key so every run is the same
  function rig(stepGapS) {
    let ms = Date.parse("2026-12-16T10:00:00Z");
    const now = () => { const d = new Date(ms); ms += (stepGapS || 30) * 1000; return d; };
    const key = R.newKey(new Uint8Array(32).fill(7));
    return { key, now, bump: (s) => (ms += s * 1000) };
  }
  function sample(opts) {
    const g = rig(opts && opts.gap);
    const s = R.createSession({ key: g.key, title: "Moth study", host: "test", now: g.now });
    for (let i = 0; i < 6; i++) s.step({ name: "Brush Tool", layers: 1 + (i >> 1), w: 800, h: 600 }, { bytes: Uint8Array.from([i, 1, 2, 3]), type: "image/png" });
    s.pause(); g.bump(3600); s.resume();
    s.step({ name: "Levels", layers: 4, w: 800, h: 600 }, { bytes: Uint8Array.from([9, 9]), type: "image/png" });
    const art = Uint8Array.from([137, 80, 78, 71, 42]);
    s.finish(art, { w: 3000, h: 2250 });
    return { s, art, key: g.key, proof: s.pack() };
  }
  // rewrite a .proof with a changed manifest / file, keeping the zip valid
  function tamper(proof, fn) {
    const files = Zip.read(proof), m = JSON.parse(Zip.fromUtf8(files["manifest.json"]));
    const copy = {}; Object.keys(files).forEach((k) => (copy[k] = Uint8Array.from(files[k])));
    fn(m, copy);
    copy["manifest.json"] = Zip.utf8(JSON.stringify(m));
    return Zip.write(Object.keys(copy).map((k) => ({ name: k, data: copy[k] })));
  }
  const failed = (res) => res.checks.filter((c) => !c.ok).map((c) => c.id);

  await t("Proof Lab: SHA-256 matches Node crypto on empty, text, unicode and 1 MB inputs", () => {
    const cases = ["", "abc", "Proof Lab · 証明 🎨", "x".repeat(55), "y".repeat(56), "z".repeat(64)];
    for (const c of cases) assert.strictEqual(SHA.sha256hex(c), crypto.createHash("sha256").update(c, "utf8").digest("hex"), JSON.stringify(c.slice(0, 10)));
    const big = crypto.randomBytes(1 << 20);
    assert.strictEqual(SHA.sha256hex(new Uint8Array(big)), crypto.createHash("sha256").update(big).digest("hex"));
  });

  await t("Proof Lab: zip round-trips and other tools can read it (CRC matches zlib)", () => {
    const files = [{ name: "a.txt", data: "hello" }, { name: "snaps/00001.png", data: new Uint8Array(crypto.randomBytes(5000)) }];
    const z = Zip.write(files), back = Zip.read(z);
    assert.strictEqual(Zip.fromUtf8(back["a.txt"]), "hello");
    assert.deepStrictEqual(Buffer.from(back["snaps/00001.png"]), Buffer.from(files[1].data));
    assert.strictEqual(Zip.crc32(Buffer.from("123456789")), 0xcbf43926);
    const os = require("os"), fs = require("fs"), path = require("path"), tmp = path.join(os.tmpdir(), "proof-test.zip");
    fs.writeFileSync(tmp, z);
    try { const out = require("child_process").execFileSync("unzip", ["-t", tmp]).toString(); assert.ok(/No errors/.test(out), out); }
    catch (e) { if (e.code !== "ENOENT") throw e; }
  });

  await t("Proof Lab: a clean record verifies, with artist ID, stats and artwork match", () => {
    const { proof, art, key } = sample();
    const res = R.verify(proof, art);
    assert.ok(res.ok, "failed: " + failed(res));
    assert.match(res.manifest.artistId, /^PF-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.strictEqual(res.manifest.artistId, R.artistId(key.publicKey));
    assert.strictEqual(res.stats.steps, 7);
    assert.strictEqual(res.stats.snapshots, 7);
    assert.strictEqual(res.stats.sessions, 2, "pause splits sessions");
    assert.strictEqual(res.stats.maxLayers, 4);
    assert.ok(res.stats.activeSeconds > 0 && res.stats.activeSeconds < 600, "hour-long pause is not active time: " + res.stats.activeSeconds);
    assert.ok(res.checks.some((c) => c.id === "artwork" && c.ok));
  });

  await t("Proof Lab: same inputs give the same file byte-for-byte", () => {
    assert.deepStrictEqual(Buffer.from(sample().proof), Buffer.from(sample().proof));
  });

  await t("Proof Lab: every kind of tampering is caught", () => {
    const { proof, art } = sample();
    const cases = {
      "edited step name": [(m) => { m.steps[2].name = "AI Generate"; }, ["chain"]],
      "removed step": [(m) => { m.steps.splice(3, 1); }, ["chain"]],
      "swapped steps": [(m) => { const a = m.steps[1]; m.steps[1] = m.steps[2]; m.steps[2] = a; }, ["chain"]],
      "swapped snapshot": [(m, f) => { f["snaps/00002.png"] = Uint8Array.from([7, 7, 7]); }, ["snapshots"]],
      "deleted snapshot": [(m, f) => { delete f["snaps/00004.png"]; }, ["snapshots"]],
      "unlinked snapshot": [(m) => { delete m.steps[1].snap; }, ["chain"]],
      "changed title": [(m) => { m.title = "Someone else's"; }, ["signature"]],
      "swapped final artwork": [(m) => { m.final.hash = SHA.sha256hex("other"); }, ["signature", "artwork"]],
      "other artist's key": [(m) => { m.artistKey = R.newKey(new Uint8Array(32).fill(9)).publicKey; }, ["chain", "signature"]],
      "re-hashed chain, no key": [(m) => { m.steps[0].name = "Pasted"; let prev = m.steps[0].prev; m.steps.forEach((s) => { s.prev = prev; s.hash = R.stepHash(s); prev = s.hash; }); m.chainHead = prev; }, ["signature"]],
    };
    for (const [name, [fn, expect]] of Object.entries(cases)) {
      const res = R.verify(tamper(proof, fn), art);
      assert.ok(!res.ok, name + " must fail");
      for (const id of expect) assert.ok(failed(res).includes(id), name + ": expected " + id + " to fail, got " + failed(res));
    }
  });

  await t("Proof Lab: wrong artwork, broken zip and unfinished record are reported, not thrown", () => {
    const { proof } = sample();
    assert.deepStrictEqual(failed(R.verify(proof, Uint8Array.from([1, 2, 3]))), ["artwork"]);
    assert.deepStrictEqual(failed(R.verify(Uint8Array.from([1, 2, 3]))), ["file"]);
    const g = rig(), s = R.createSession({ key: g.key, now: g.now });
    s.step({ name: "x" });
    assert.throws(() => s.pack(), /finish/);
    const res = R.verify(Zip.write([{ name: "manifest.json", data: JSON.stringify(s.manifest) }]));
    assert.ok(failed(res).includes("signature"));
  });

  await t("Proof Lab: paused steps are not recorded and the pause shows on the timeline", () => {
    const g = rig(), s = R.createSession({ key: g.key, now: g.now });
    s.step({ name: "a" }); s.pause();
    assert.strictEqual(s.step({ name: "hidden" }), null);
    s.resume(); s.step({ name: "b" });
    assert.deepStrictEqual(s.manifest.steps.map((x) => x.kind), ["step", "pause", "resume", "step"]);
  });

  await t("Proof Lab: wording never claims tamper-proof or AI detection", () => {
    const fs = require("fs"), path = require("path");
    const dir = path.join(__dirname, "../plugins/proof-lab");
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    for (const f of walk(dir).filter((f) => /\.(js|html|md|txt)$/.test(f) && !/nacl|NACL|[\\/]core[\\/]/.test(f))) {
      const txt = fs.readFileSync(f, "utf8").replace(/Wording rule:.*\n.*\n/g, "").replace(/\/\/ wording-test-ok.*/g, "");
      assert.ok(!/tamper-?proof|proof of human|AI detector|detects AI|guarantee/i.test(txt), path.relative(dir, f) + " uses a banned claim");
    }
  });

  await t("Proof Lab: an unfinished record continues after a restart and still verifies; a damaged journal is refused", () => {
    const g = rig(), journal = [];
    const a = R.createSession({ key: g.key, title: "Restart", now: g.now, onStep: (s) => journal.push(s.i) });
    a.step({ name: "one" }, { bytes: Uint8Array.from([1]), type: "image/png" }); a.pause();
    assert.deepStrictEqual(journal, [0, 1]);
    const saved = JSON.parse(JSON.stringify(a.manifest)), snaps = Object.assign({}, a.snaps);
    const b = R.createSession({ key: g.key, now: g.now, restore: { manifest: saved, snaps } });
    assert.strictEqual(b.paused, true);
    b.resume(); b.step({ name: "two" }, { bytes: Uint8Array.from([2]), type: "image/png" });
    b.finish(Uint8Array.from([5]));
    assert.ok(R.verify(b.pack(), Uint8Array.from([5])).ok);
    const bad = JSON.parse(JSON.stringify(a.manifest)); bad.steps[0].name = "x";
    assert.throws(() => R.createSession({ key: g.key, now: g.now, restore: { manifest: bad, snaps } }), /damaged/);
    assert.throws(() => R.createSession({ key: R.newKey(new Uint8Array(32).fill(1)), now: g.now, restore: { manifest: saved, snaps } }), /cannot be continued/);
  });

  await t("Proof Lab: recorder notes every change, keeps one snapshot per gap and never loses the last change", async () => {
    const { createRecorder } = require("../plugins/proof-lab/js/recorder.js");
    let clock = 0, key = "a", shots = 0;
    const g = rig(), s = R.createSession({ key: g.key, now: g.now });
    const rec = createRecorder({ now: () => clock, minGapS: 20, readState: () => ({ docId: 1, key, name: "Brush " + key, layers: 1, w: 10, h: 10 }), snapshot: async () => ({ bytes: Uint8Array.from([++shots]), type: "image/png" }) });
    await rec.start(s, { docId: 1 });
    assert.strictEqual(s.manifest.steps.length, 1, "Start captures at once");
    key = "b"; clock = 5000; assert.strictEqual(await rec.tick(), null, "inside the gap");
    assert.ok(rec.pending);
    clock = 21000; const st = await rec.tick();
    assert.strictEqual(st.name, "Brush b", "pending change captured after the gap");
    clock = 60000; assert.strictEqual(await rec.tick(), null, "no change, no step");
    const other = createRecorder({ now: () => clock, readState: () => ({ docId: 2, key: "z" }), snapshot: async () => null });
    await other.start(s, { docId: 1 }); assert.strictEqual(await other.tick(true), null, "other document ignored");
  });

  await t("Proof Lab: Photoshop panel builds (PF-13 header, Start/Pause/Finish), records, finishes and saves a valid .proof", async () => {
    const path = require("path");
    const { loadPanel } = require("./harness.js");
    const disk = {}, saves = [];
    const P = await loadPanel(path.join(__dirname, "../plugins/proof-lab"), { withDoc: true, extend(h) {
      h.photoshop.app.version = "28.1.0";
      h.doc.historyStates = [{}]; h.doc.activeHistoryState = { name: "Open" }; h.doc.title = "moth.psd";
      h.photoshop.action.addNotificationListener = () => {};
      const folder = (pre) => ({
        async getEntry(n) { if (!(pre + n in disk) && !Object.keys(disk).some((k) => k.startsWith(pre + n + "/"))) throw new Error("none"); return entry(pre + n); },
        async createFile(n) { return entry(pre + n); }, async createFolder(n) { return folder(pre + n + "/"); },
      });
      const entry = (k) => Object.assign(folder(k + "/"), { name: k, async read() { return disk[k]; }, async write(d) { disk[k] = d; }, async delete() { Object.keys(disk).forEach((x) => { if (x === k || x.startsWith(k + "/")) delete disk[x]; }); } });
      h.uxp.storage = { formats: { binary: "binary" }, localFileSystem: {
        async getDataFolder() { return folder("data/"); },
        async getFileForSaving(name) { return { name, nativePath: "/out/" + name, async write(d) { saves.push({ name, d }); } }; },
        async getFileForOpening() { return null; },
        async getFolder() { return folder("picked/"); },
        async createPersistentToken(e) { return "tok:" + (e.name || "picked"); },
        async getEntryForPersistentToken(t) { return t === "tok:picked" ? folder("picked/") : null; } } };
      const ls = {}; Object.defineProperty(global, "localStorage", { configurable: true, writable: true, value: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); } } });
    } });
    const d = P.document, T = P.mod._test;
    assert.ok(/PF-13/.test(d.querySelector(".rack").textContent), "header code");
    assert.deepStrictEqual([T.refs.start, T.refs.pause, T.refs.finish].map((b) => b.textContent), ["Start", "Pause", "Finish"]);
    assert.ok(/^PF-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(T.refs.idTxt.textContent), "artist id shown");
    assert.ok(disk["data/artist-key.json"], "key kept in data folder");
    // 2.0 Licence card: shipped OFF until the Lab Store's public key is filled in, so Start is never blocked yet
    assert.strictEqual(T.licState().status, "off"); assert.ok(/Lab Store opens/.test(T.refs.licTxt.textContent), T.refs.licTxt.textContent);
    assert.strictEqual(T.refs.licRem.style.display, "none");
    await T.start();
    assert.strictEqual(T.recorder.session.manifest.title, "moth");
    assert.ok(/REC/.test(d.querySelector(".ledtxt").textContent));
    await P.settle(50);
    assert.ok(disk["data/journal/manifest.json"], "journal written");
    P.host.doc.historyStates.push({}); P.host.doc.activeHistoryState = { name: "Brush Tool" };
    await T.recorder.tick(true);
    await T.pause(); assert.strictEqual(T.recorder.session.paused, true);
    await T.pause();
    await T.finish();
    const proof = saves.find((x) => /\.proof$/.test(x.name)), png = saves.find((x) => /\.png$/.test(x.name));
    assert.ok(proof && png, "png + proof saved: " + saves.map((x) => x.name));
    const res = R.verify(proof.d, png.d);
    assert.ok(res.ok, "verify: " + failed(res));
    assert.ok(res.manifest.steps.some((x) => x.name === "Brush Tool"));
    assert.ok(!disk["data/journal/manifest.json"], "journal cleared after finish");
    assert.strictEqual(T.recorder.session, null);
    // "Save to: My Proof Lab folder": no Save window, both files land in the folder picked once
    // 2.1 AI use card: "Some AI" without ticks holds Finish back; a stated sheet is signed in and cleared for the next piece
    assert.strictEqual(res.manifest.aiUse, undefined, "not stated unless the artist says so");
    await T.start(); T.state.aiMode = "some"; T.ui.refreshAll();
    await T.finish(); assert.ok(T.recorder.session && /Tick what AI did/.test(T.refs.status.textContent), T.refs.status.textContent);
    T.state.ai_parts = true; T.state.aiRealistic = true; await T.saveAI();
    assert.match(Zip.fromUtf8(saves[saves.length - 1].d), /YouTube: Label it/); assert.strictEqual(saves[saves.length - 1].name, "moth-ai-use.txt");
    await T.finish();
    assert.deepStrictEqual(R.verify(saves.filter((x) => /\.proof$/.test(x.name)).pop().d).manifest.aiUse, { uses: ["parts"], realistic: true, note: "" });
    assert.strictEqual(T.state.aiMode, "unset"); assert.strictEqual(T.state.ai_parts, false);
    T.state.saveTo = "folder"; const before = saves.length;
    await T.start();
    P.host.doc.historyStates.push({}); P.host.doc.activeHistoryState = { name: "Smudge Tool" };
    await T.recorder.tick(true);
    await T.finish();
    assert.strictEqual(saves.length, before, "no Save window in folder mode");
    const inFolder = Object.keys(disk).filter((k) => k.startsWith("picked/"));
    const fp = inFolder.find((k) => /^picked\/moth-\d{4}-.*\.proof$/.test(k)), fi = inFolder.find((k) => /\.png$/.test(k));
    assert.ok(fp && fi, "folder saves: " + inFolder  + " / " + T.refs.status.textContent);
    const fr = R.verify(disk[fp], disk[fi]);
    assert.ok(fr.ok, "folder record verifies");
    assert.deepStrictEqual(fr.manifest.steps.filter((x) => x.kind === "step").map((x) => x.name), ["Brush Tool", "Smudge Tool"], "Finish adds no duplicate step");
    delete global.localStorage;
  });

  await t("Proof Lab 2.0: process stats count undos, erases, paint steps and layer changes; 1.0 records still verify", () => {
    const g = rig();
    const s = R.createSession({ key: g.key, title: "Stats", host: "test", now: g.now });
    const seq = [["Brush Tool", 1, 3], ["Brush Tool", 1, 4], ["Eraser", 1, 5], ["New Layer", 2, 6], ["Brush Tool", 2, 7], ["Brush Tool", 2, 6], ["Smudge Tool", 2, 7], ["Delete Layer", 1, 8]];
    seq.forEach(([name, layers, hist], k) => s.step({ name, layers, hist, back: k === 6 ? 2 : 0 }, { bytes: Uint8Array.from([k]), type: "image/png" }));
    s.finish(Uint8Array.from([1, 2, 3]));
    const res = R.verify(s.pack());
    assert.ok(res.ok, failed(res));
    const p = res.stats.process;
    assert.strictEqual(p.erases, 1); assert.strictEqual(p.paint, 5); assert.strictEqual(p.layerAdds, 1); assert.strictEqual(p.layerRemoves, 1);
    assert.strictEqual(p.undos, 3, "1 seen by history drop + 2 reported between snapshots");
    const old = sample();   // no hist: undos are not tracked, hashes unchanged
    assert.ok(R.verify(old.proof, old.art).ok);
    assert.strictEqual(R.verify(old.proof).stats.process.undos, null);
  });

  await t("Proof Lab 2.0: replay plan stamps every snapshot frame with its step hash and fits about a minute", () => {
    const Replay = require("../plugins/proof-lab/js/replay.js");
    const { s } = sample();
    const m = s.manifest, p = Replay.plan(m);
    const snaps = m.steps.filter((x) => x.snap);
    assert.strictEqual(p.frames.length, snaps.length);
    p.frames.forEach((f, k) => assert.strictEqual(f.code, "step " + snaps[k].hash.slice(0, 8)));
    assert.ok(p.end.lines[0].includes(m.chainHead.slice(0, 16)) && p.end.lines[1].includes(m.final.hash.slice(0, 16)));
    const big = { ...m, steps: Array.from({ length: 2000 }, (_, i) => ({ ...snaps[0], i, hash: "ab" + i })) };
    assert.ok(Replay.plan(big).seconds <= Replay.MAX_SECONDS + 3 * 1.2, "long records are compressed");
  });

  await t("Proof Lab 2.1: a record without an AI-use sheet is byte-for-byte what 2.0 made", () => {
    const g = rig(), s = R.createSession({ key: g.key, title: "Moth study", host: "test", now: g.now });
    s.step({ name: "Brush Tool", layers: 1, w: 800, h: 600 }, { bytes: Uint8Array.from([1, 2, 3]), type: "image/png" });
    s.finish(Uint8Array.from([137, 80]), { w: 3, h: 2 });
    assert.strictEqual(SHA.sha256hex(s.pack()), "5c6704ddd17c53d506a2d66d87172bda4d255daa7675abaa13cfde820adc9a8c");   // made with the 2.0 code
  });

  await t("Proof Lab 2.1: the AI-use statement is signed: adding, changing or removing it breaks the signature", () => {
    const make = (aiUse) => { const g = rig(), s = R.createSession({ key: g.key, title: "Moth", now: g.now }); s.step({ name: "Brush" }); s.finish(Uint8Array.from([1]), { aiUse }); return s.pack(); };
    const plain = make(), none = make({ uses: [] }), some = make({ uses: ["music", "parts"], realistic: true, note: " Krita  plugin " });
    for (const p of [plain, none, some]) assert.ok(R.verify(p, Uint8Array.from([1])).ok);
    assert.strictEqual(R.verify(plain).manifest.aiUse, undefined);
    assert.deepStrictEqual(R.verify(some).manifest.aiUse, { uses: ["parts", "music"], realistic: true, note: "Krita plugin" });
    assert.match(Zip.fromUtf8(Zip.read(some)["AI-USE.txt"]), /AI was used for parts of the picture and the music in this piece\. Krita plugin\./);
    const bad = { removed: [some, (m) => { delete m.aiUse; }], changed: [some, (m) => { m.aiUse.uses = []; }], note: [some, (m) => { m.aiUse.note = "x"; }], added: [plain, (m) => { m.aiUse = { uses: [], realistic: false, note: "" }; }], nulled: [some, (m) => { m.aiUse = null; }] };
    for (const [k, [p, fn]] of Object.entries(bad)) assert.deepStrictEqual(failed(R.verify(tamper(p, fn))), ["signature"], k);
    // the statement cannot be hidden in the title of a plain record either
    const ai = R.verify(some).manifest.aiUse;
    assert.deepStrictEqual(failed(R.verify(tamper(some, (m) => { delete m.aiUse; m.title = "+ai|" + SHA.sha256hex(R.canon(ai)) + "|" + m.title; }))), ["signature"]);
  });

  await t("Proof Lab 2.1: the sheet gives each platform's rule for what the artist ticked", () => {
    const AI = require("../plugins/proof-lab/js/aiuse.js");
    const ask = (uses, realistic) => Object.fromEntries(AI.advice({ uses, realistic }).map((p) => [p.id, p.ask]));
    assert.deepStrictEqual(ask([]), { youtube: "no", tiktok: "no", meta: "no", etsy: "no" });
    assert.deepStrictEqual(ask(["ideas", "fixes"], true), { youtube: "no", tiktok: "no", meta: "no", etsy: "maybe" });
    assert.deepStrictEqual(ask(["parts"], true), { youtube: "yes", tiktok: "yes", meta: "yes", etsy: "yes" });
    assert.deepStrictEqual(ask(["whole"], false), { youtube: "no", tiktok: "maybe", meta: "no", etsy: "yes" });
    assert.deepStrictEqual(ask(["music"], false), { youtube: "yes", tiktok: "maybe", meta: "maybe", etsy: "yes" });
    assert.deepStrictEqual(ask(["person"], false), { youtube: "yes", tiktok: "yes", meta: "yes", etsy: "yes" });
    assert.strictEqual(AI.clean(null), null); assert.strictEqual(AI.clean({ uses: ["nope"] }), null, "unknown answers never turn into 'no AI'");
    assert.strictEqual(AI.wording({ uses: [] }), "No AI was used to make this piece.");
    const txt = AI.sheet({ uses: ["whole"] }, "Moth");
    assert.ok(/not legal advice/.test(txt) && /does not check it/.test(txt) && txt.includes(AI.RULES_READ));
    for (const p of AI.PLATFORMS) { assert.match(p.url, /^https:\/\//); assert.ok(txt.includes(p.url)); }
  });

  await t("Proof Lab: committed Verify page matches its sources (node tools/build-proof-verify.js)", () => {
    const B = require("../tools/build-proof-verify.js"), fs = require("fs");
    assert.ok(fs.existsSync(B.OUT) && fs.readFileSync(B.OUT, "utf8") === B.build(), "run node tools/build-proof-verify.js");
  });
};
