"use strict";
// Lab Link: items, revisions and inbox notes that pass between the Lab apps (shared/lab-link).
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, ms = 5000) => { for (const t = Date.now(); !ok() && Date.now() - t < ms;) await wait(5); };

module.exports = async function (t) {
  const L = require("../shared/lab-link/lab-link.js"), docs = () => fs.mkdtempSync(path.join(os.tmpdir(), "lab-link-"));
  const item = (d, o) => Object.assign({ docs: d, kind: "character", name: "Robo Kid!", from: { app: "figure-lab", version: "0.2.0" }, files: [{ role: "model", name: "Robo.glb", data: "one" }] }, o);

  await t("Lab Link: every app's copy matches shared/lab-link", () => {
    assert.deepStrictEqual(require("../tools/sync-lab-link.js").sync(true), [], "run node tools/sync-lab-link.js");
  });
  await t("Lab Link: sending again keeps the item, its folder and its age, counts up, and keeps the last five versions", () => {
    const d = docs(), a = L.publish(item(d)); assert.strictEqual(a.rev, 1); assert.strictEqual(path.basename(a.dir), "Robo-Kid-" + a.id); assert.strictEqual(fs.readFileSync(a.file("model"), "utf8"), "one");
    const cardFile = path.join(a.dir, "lab.json"), c = JSON.parse(fs.readFileSync(cardFile, "utf8")); c.later = "kept"; fs.writeFileSync(cardFile, JSON.stringify(c));
    let b; for (let i = 2; i <= 8; i++) b = L.publish(item(d, { id: a.id, name: "Renamed", files: [{ role: "model", name: "Robo.glb", data: "v" + i }] }));
    assert.strictEqual(b.rev, 8); assert.strictEqual(b.dir, a.dir); assert.strictEqual(b.created, a.created); assert.strictEqual(b.name, "Renamed"); assert.strictEqual(b.later, "kept", "a field this version doesn't know stays");
    assert.strictEqual(fs.readFileSync(b.file("model"), "utf8"), "v8"); assert.deepStrictEqual(fs.readdirSync(a.dir).sort(), ["lab.json", "r4", "r5", "r6", "r7", "r8"]);
    assert.strictEqual(L.list(d, "character").length, 1); assert.strictEqual(L.list(d, "material").length, 0); assert.strictEqual(L.find(d, "character", a.id).rev, 8);
  });
  await t("Lab Link: a send that fails halfway leaves the old version in use and nothing behind", () => {
    const d = docs(), a = L.publish(item(d));
    assert.throws(() => L.publish(item(d, { id: a.id, files: [{ role: "model", name: "x.glb", data: "two" }, { role: "source", name: "y", copy: path.join(d, "missing") }] })));
    const b = L.find(d, "character", a.id); assert.strictEqual(b.rev, 1); assert.strictEqual(fs.readFileSync(b.file("model"), "utf8"), "one"); assert.deepStrictEqual(fs.readdirSync(a.dir).sort(), ["lab.json", "r1"]);
    fs.mkdirSync(path.join(a.dir, "r2")); assert.strictEqual(L.publish(item(d, { id: a.id })).rev, 3, "a leftover folder is never reused");
  });
  await t("Lab Link: cards that point outside their folder, are broken or are newer are refused", () => {
    const d = docs(), a = L.publish(item(d)), f = path.join(a.dir, "lab.json"), c = JSON.parse(fs.readFileSync(f, "utf8")), put = (o) => fs.writeFileSync(f, typeof o === "string" ? o : JSON.stringify(Object.assign({}, c, o)));
    for (const file of ["../../../x.glb", "/etc/passwd", ""]) { put({ files: [{ role: "model", file }] }); assert.throws(() => L.readCard(a.dir), /can't be read/, file); }
    put("{"); assert.throws(() => L.readCard(a.dir), /can't be read/); put({ id: "../x" }); assert.throws(() => L.readCard(a.dir), /can't be read/);
    put({ lab: 2 }); assert.throws(() => L.readCard(a.dir), /newer Lab app/); assert.throws(() => L.publish(item(d, { id: a.id })), /newer/, "and never overwritten");
    assert.throws(() => L.publish(item(d, { files: [{ role: "model", name: "..", data: "" }] })));
  });
  await t("Lab Link: the receiver gets items sent while it was closed, once, and only the newest version", async () => {
    const d = docs(), got = [], a = L.publish(item(d)); L.notify(d, "pixel-scape", a); L.notify(d, "pixel-scape", L.publish(item(d, { id: a.id }))); L.notify(d, "mosh-lab", a);
    const r = L.receive({ docs: d, app: "pixel-scape", every: 15, take: async (c) => { got.push(c.id + c.rev); } });
    await wait(80); assert.deepStrictEqual(got, [a.id + 2]); assert.strictEqual(L.notes(d, "pixel-scape").length, 0); assert.strictEqual(L.notes(d, "mosh-lab").length, 1, "other inboxes stay");
    L.notify(d, "pixel-scape", L.publish(item(d, { id: a.id }))); await wait(80); r.stop(); assert.deepStrictEqual(got, [a.id + 2, a.id + 3]);
  });
  await t("Lab Link: busy waits, later asks once, a failure is told once, and a version sent meanwhile is not lost", async () => {
    const d = docs(), a = L.publish(item(d)); let busy = true, n = 0, how = "later"; const fails = [];
    L.notify(d, "pixel-scape", a);
    const r = L.receive({ docs: d, app: "pixel-scape", every: 10, busy: () => busy, fail: (m) => fails.push(m), take: async (c) => {
      n++; if (how === "fail") throw new Error("no"); if (how === "resend") { how = "ok"; L.notify(d, "pixel-scape", L.publish(item(d, { id: c.id }))); } return how === "later" ? "later" : true; } });
    await wait(60); assert.strictEqual(n, 0); busy = false; await until(() => n > 0); await wait(60); assert.strictEqual(n, 1, "asked once"); assert.strictEqual(L.notes(d, "pixel-scape").length, 1);
    how = "fail"; L.notify(d, "pixel-scape", L.publish(item(d, { id: a.id }))); await until(() => fails.length); assert.strictEqual(n, 2); assert.deepStrictEqual(fails, ["no"]);
    how = "resend"; L.notify(d, "pixel-scape", L.publish(item(d, { id: a.id }))); await until(() => n > 3 && !L.notes(d, "pixel-scape").length); await wait(60); r.stop(); assert.strictEqual(n, 4); assert.strictEqual(L.notes(d, "pixel-scape").length, 0);
  });
  await t("Lab Link: a note can't lead outside the Lab folder, and tests never open an app", async () => {
    const d = docs(), dir = path.join(d, "Lab", "Inbox", "mosh-lab"); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "aaaaaaaa.json"), JSON.stringify({ id: "aaaaaaaa", rev: 1, time: 1, path: "../../secret" })); assert.deepStrictEqual(L.notes(d, "mosh-lab"), []);
    for (const k of ["LAB_NO_LAUNCH", "ML_SELFTEST", "WB_SELFTEST_DIR"]) assert.strictEqual(await L.open("mosh-lab", { [k]: "1" }), false);
  });
};
