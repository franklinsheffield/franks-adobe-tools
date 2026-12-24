"use strict";
// Lab projects (shared/lab-link/lab-projects.js): lists of library items, and moving one to another computer.
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");

module.exports = async function (t) {
  const L = require("../shared/lab-link/lab-link.js"), P = require("../shared/lab-link/lab-projects.js"), dir = (n) => fs.mkdtempSync(path.join(os.tmpdir(), "lab-projects-" + n));
  const put = (d, kind, name, data, o) => L.publish(Object.assign({ docs: d, kind, name, from: { app: "pixel-scape", version: "1" }, files: [{ role: kind === "character" ? "model" : kind, name: "file.bin", data }] }, o));
  const text = (c) => fs.readFileSync(c.files[0].path, "utf8"), age = (c, iso) => { const f = path.join(c.dir, "lab.json"), j = JSON.parse(fs.readFileSync(f, "utf8")); j.changed = iso; fs.writeFileSync(f, JSON.stringify(j)); };

  await t("Lab projects: an item can be in several, and removing one never deletes work", () => {
    const d = dir("a"), hero = put(d, "character", "Hero", "h"), a = P.create(d, "  Moon / film  "), b = P.create(d, "");
    assert.strictEqual(path.basename(a.dir), "Moon-film-" + a.id); assert.strictEqual(b.name, "Untitled"); P.add(d, a.id, hero); P.add(d, a.id, hero); P.add(d, b.id, hero);
    assert.deepStrictEqual(P.find(d, a.id).items, [{ id: hero.id, kind: "character" }]); assert.strictEqual(P.rename(d, a.id, "Mars").name, "Mars"); assert.strictEqual(P.find(d, a.id).dir, a.dir); assert.strictEqual(P.rename(d, a.id, " ").name, "Mars");
    P.drop(d, b.id, hero); assert.strictEqual(P.find(d, b.id).items.length, 0); fs.writeFileSync(path.join(b.dir, "notes.txt"), "mine"); P.remove(d, a.id); P.remove(d, b.id);
    assert.deepStrictEqual(P.list(d), []); assert.ok(!fs.existsSync(a.dir)); assert.ok(fs.existsSync(path.join(b.dir, "notes.txt")), "someone's own file stays"); assert.ok(L.find(d, "character", hero.id));
  });
  await t("Lab projects: work made from an older version is marked until it is made again", () => {
    const d = dir("b"), hero = put(d, "character", "Hero", "1"), film = put(d, "film", "Walk", "f", { sources: [{ id: hero.id, rev: 1 }, null, { id: "gonegone1", rev: 1 }] });
    assert.deepStrictEqual(P.behind(film, P.library(d)), []); put(d, "character", "Hero", "2", { id: hero.id }); assert.deepStrictEqual(P.behind(film, P.library(d)).map((x) => x.name), ["Hero"]);
    assert.deepStrictEqual(P.behind(put(d, "film", "Walk", "f2", { id: film.id, sources: [{ id: hero.id, rev: 2 }] }), P.library(d)), []);
  });
  await t("Lab projects: moved to another computer, nothing is missing, sources of sources included", async () => {
    const a = dir("c"), b = dir("d"), stick = dir("e"), hero = put(a, "character", "Hero", "h1"); put(a, "character", "Hero", "h2", { id: hero.id });
    const film = put(a, "film", "Walk", "walk", { sources: [{ id: hero.id, rev: 2 }] }), cut = put(a, "film", "Cut", "cut", { sources: [{ id: film.id, rev: 1 }] }); put(a, "film", "Private", "no");
    const cardFile = path.join(cut.dir, "lab.json"), j = JSON.parse(fs.readFileSync(cardFile, "utf8")); j.later = "kept"; fs.writeFileSync(cardFile, JSON.stringify(j));
    const p = P.create(a, "Moon film"); P.add(a, p.id, cut); const r = await P.pack(a, p.id, stick); assert.strictEqual(path.basename(r.dir), "Moon-film Lab project"); assert.deepStrictEqual([r.count, r.missing], [3, 0]);
    assert.strictEqual(path.basename((await P.pack(a, p.id, stick)).dir), "Moon-film Lab project 2", "an earlier copy is not overwritten");
    assert.ok(!fs.readdirSync(path.join(r.dir, "Library", "Films")).some((n) => /Private/.test(n)), "only what the project needs");
    const u = await P.unpack(b, r.dir); assert.deepStrictEqual([u.added, u.updated, u.kept, u.missing, u.project.name, u.project.id], [3, 0, 0, 0, "Moon film", p.id]);
    const lib = P.library(b); assert.strictEqual(text(lib.get(hero.id)), "h2"); assert.strictEqual(lib.get(hero.id).rev, 2); assert.strictEqual(text(lib.get(cut.id)), "cut"); assert.strictEqual(lib.get(cut.id).later, "kept"); assert.deepStrictEqual(P.behind(lib.get(film.id), lib), []);
    const again = await P.unpack(b, r.dir); assert.deepStrictEqual([again.added, again.updated, again.kept], [0, 0, 3]); assert.strictEqual(P.list(b).length, 1);
    // a Mosh Lab project remembers the path on the first computer
    const there = film.files[0].path.replace(a, "/Users/someone/Documents"); assert.strictEqual(L.current(there), null); assert.strictEqual(L.current(there, b), lib.get(film.id).files[0].path); assert.strictEqual(L.current("C:\\Users\\x\\Documents\\Lab\\Library\\Films\\Walk-" + film.id + "\\r1\\file.bin", b), lib.get(film.id).files[0].path);
    assert.strictEqual(L.current("/tmp/plain.mp4", b), null);
  });
  await t("Lab projects: when both computers changed an item the later one is used, and the other stays as a version", async () => {
    const a = dir("f"), b = dir("g"), stick = dir("h"), hero = put(a, "character", "Hero", "first"), p = P.create(a, "Both"); P.add(a, p.id, hero); await P.unpack(b, (await P.pack(a, p.id, stick)).dir);
    const mine = put(b, "character", "Hero", "from b", { id: hero.id }); age(mine, "2026-01-02T00:00:00Z"); put(a, "character", "Hero", "a2", { id: hero.id }); age(put(a, "character", "Hero", "from a", { id: hero.id }), "2026-01-03T00:00:00Z");
    const later = (await P.pack(a, p.id, stick)).dir, u = await P.unpack(b, later), c = L.find(b, "character", hero.id); assert.strictEqual(u.updated, 1); assert.deepStrictEqual([text(c), c.rev, c.changed], ["from a", 3, "2026-01-03T00:00:00Z"]); assert.strictEqual(fs.readFileSync(path.join(c.dir, "r2", "file.bin"), "utf8"), "from b");
    age(put(b, "character", "Hero", "newest", { id: hero.id }), "2026-01-04T00:00:00Z"); assert.strictEqual((await P.unpack(b, later)).kept, 1); assert.strictEqual(text(L.find(b, "character", hero.id)), "newest");
  });
  await t("Lab projects: a folder that is not complete, not a project or newer changes nothing", async () => {
    const a = dir("i"), b = dir("j"), stick = dir("k"), x = put(a, "film", "One", "1"), y = put(a, "film", "Two", "2"), p = P.create(a, "Half"); P.add(a, p.id, x); P.add(a, p.id, y);
    const r = await P.pack(a, p.id, stick), films = path.join(r.dir, "Library", "Films"), one = fs.readdirSync(films).find((n) => /^Two/.test(n)); fs.rmSync(path.join(films, one, "r1"), { recursive: true });
    await assert.rejects(P.unpack(b, r.dir), /not complete: Two/); await assert.rejects(P.unpack(b, stick), /no Lab project/); assert.strictEqual(P.library(b).size, 0); assert.deepStrictEqual(P.list(b), []);
    const f = path.join(r.dir, "project.json"); fs.writeFileSync(f, JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(f, "utf8")), { lab: 2 }))); await assert.rejects(P.unpack(b, r.dir), /newer Lab app/);
    fs.rmSync(x.dir, { recursive: true }); const q = await P.pack(a, p.id, stick); assert.deepStrictEqual([q.count, q.missing], [1, 1], "says what is gone");
  });
};
