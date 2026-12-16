"use strict";
// Lab licence client (shared/lab-licence): keys made exactly as the Lab Store makes them (lab-store src/lib/licence-key.ts).
const assert = require("assert");
const crypto = require("crypto");

module.exports = async function (t) {
  const L = require("../shared/lab-licence/licence.js");
  const UI = require("../shared/lab-licence/licence-ui.js");
  const nacl = require("../plugins/proof-lab/js/nacl-fast.js");
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const pem = publicKey.export({ type: "spki", format: "pem" });
  const issue = (p, priv) => { const body = Buffer.from(JSON.stringify(p)).toString("base64url"); return "LAB2-" + body + "." + crypto.sign(null, Buffer.from(body), priv || privateKey).toString("base64url"); };
  const key = issue({ v: 1, o: "cs_test_123", a: ["mosh", "pixel"], t: 1765900000 });
  const DAY = 86400000;
  function rig(replies, opts) {
    let ms = Date.parse("2026-12-20T10:00:00Z"); const store = { v: null }, calls = [];
    const fetch = async (url, init) => { const b = JSON.parse(init.body); calls.push(b.action); const r = replies[b.action] || replies.any; if (r === "offline") throw new Error("ENOTFOUND"); return { json: async () => r }; };
    const lic = L.create(Object.assign({ app: "mosh", nacl, pem, device: "dev-1", fetch, now: () => ms, storage: { get: () => store.v, set: (v) => (store.v = v) } }, opts || {}));
    return { lic, calls, store, skip: (d) => (ms += d * DAY) };
  }

  await t("Lab licence: store-format keys verify offline; forged, edited and other-store keys do not", () => {
    assert.deepStrictEqual(L.parseKey(key, nacl, pem).a, ["mosh", "pixel"]);
    assert.strictEqual(L.parseKey(key.slice(0, -3) + "AAA", nacl, pem), null, "bad signature");
    const other = crypto.generateKeyPairSync("ed25519").privateKey;
    assert.strictEqual(L.parseKey(issue({ v: 1, o: "x", a: ["mosh"], t: 1 }, other), nacl, pem), null, "another key pair");
    const [body, sig] = key.slice(5).split("."), evil = Buffer.from(JSON.stringify({ v: 1, o: "cs_test_123", a: ["mosh", "pixel", "proof", "material"], t: 1765900000 })).toString("base64url");
    assert.strictEqual(L.parseKey("LAB2-" + evil + "." + sig, nacl, pem), null, "added apps");
    assert.ok(body);
    assert.strictEqual(L.parseKey("hello", nacl, pem), null);
    assert.strictEqual(L.rawKey(pem).length, 32);
  });

  await t("Lab licence: OFF until the store key is filled in (no trial clock, no mark)", async () => {
    const { lic } = rig({}, { pem: "" });
    const s = lic.state(); assert.strictEqual(s.status, "off"); assert.ok(!s.watermark && !s.locked && !s.banner);
    assert.strictEqual((await lic.enter(key)).ok, false, "no key can be checked yet");
    assert.strictEqual(L.PUBLIC_KEY_PEM, "", "shipped OFF until the store goes live: fill in PUBLIC_KEY_PEM then");
  });

  await t("Lab licence: 14-day trial, then the watermark; a key ends it and activates online", async () => {
    const g = rig({ activate: { ok: true, activated: true } });
    let s = g.lic.state(); assert.strictEqual(s.status, "trial"); assert.strictEqual(s.daysLeft, 14); assert.ok(!s.watermark && s.banner);
    g.skip(13.5); assert.strictEqual(g.lic.state().daysLeft, 1);
    g.skip(1); s = g.lic.state(); assert.strictEqual(s.status, "expired"); assert.ok(s.watermark && !s.locked);
    const r = await g.lic.enter("  " + key + "\n"); assert.ok(r.ok); assert.deepStrictEqual(g.calls, ["activate"]);
    s = g.lic.state(); assert.strictEqual(s.status, "licensed"); assert.ok(!s.watermark && !s.banner && s.activated);
    assert.strictEqual(g.store.v.key, key, "saved trimmed");
  });

  await t("Lab licence: wrong app, device limit and refunds are refused; offline keeps working", async () => {
    const w = rig({}, { app: "material" }); const r = await w.lic.enter(key);
    assert.strictEqual(r.error, "wrong_app"); assert.deepStrictEqual(r.apps, ["Mosh Lab", "Pixel Lab"]);
    const d = rig({ activate: { ok: false, error: "device_limit" } }); assert.strictEqual((await d.lic.enter(key)).error, "device_limit"); assert.notStrictEqual(d.lic.state().status, "licensed");
    const off = rig({ any: "offline" }); assert.ok((await off.lic.enter(key)).ok); assert.strictEqual(off.lic.state().status, "licensed"); assert.ok(!off.lic.state().activated, "activates later");
    // later the order is refunded: the next re-check turns it off; a network error never does
    const g = rig({ activate: { ok: true, activated: true }, check: { ok: true, activated: true } }); await g.lic.enter(key);
    g.skip(31); await g.lic.refresh(); assert.deepStrictEqual(g.calls, ["activate", "check"]); assert.strictEqual(g.lic.state().status, "licensed");
    g.skip(5); await g.lic.refresh(); assert.strictEqual(g.calls.length, 2, "no re-check inside 30 days");
    const h = rig({ activate: { ok: true, activated: true }, check: "offline" }); await h.lic.enter(key); h.skip(40); await h.lic.refresh(); assert.strictEqual(h.lic.state().status, "licensed", "offline = still fine");
    const k = rig({ activate: { ok: true, activated: true }, check: { ok: false, error: "order_not_active" } }); await k.lic.enter(key); k.skip(40); await k.lic.refresh();
    assert.notStrictEqual(k.lic.state().status, "licensed"); assert.ok(/refunded/.test(k.lic.state().text));
  });

  await t("Lab licence: an app can accept other apps' keys (Lab Studio takes Pixel or Proof keys)", async () => {
    const proofKey = issue({ v: 1, o: "cs_test_9", a: ["proof"], t: 1 });
    const g = rig({ activate: { ok: true, activated: true } }, { app: "pixel", also: ["proof"] });
    assert.ok((await g.lic.enter(proofKey)).ok); assert.deepStrictEqual(g.lic.state().apps, ["proof"]);
    assert.strictEqual((await rig({}, { app: "pixel" }).lic.enter(proofKey)).error, "wrong_app");
  });

  await t("Lab licence: other policies (watermark from day one, lock, reminder)", () => {
    assert.ok(rig({}, { policy: { mode: "watermark" } }).lic.state().watermark);
    const l = rig({}, { policy: { mode: "lock" } }).lic.state(); assert.ok(l.locked && !l.watermark);
    const m = rig({}, { policy: { mode: "reminder" } }).lic.state(); assert.ok(!m.locked && !m.watermark && m.banner);
  });

  await t("Lab licence: trial mark stamps pixels bottom-right (and centre on big images), never on tiny ones", () => {
    const w = 640, h = 480, px = new Uint8ClampedArray(w * h * 4).fill(128);
    UI.markRGBA(px, w, h);
    let changed = 0, corner = 0, centre = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4] !== 128) { changed++; if (x > w - 80 && y > h - 40) corner++; if (Math.abs(x - w / 2) < 60 && Math.abs(y - h / 2) < 20) centre++; }
    assert.ok(corner > 100 && centre > 100, "corner " + corner + " centre " + centre);
    assert.ok(changed < w * h * 0.05, "small: " + changed);
    const idx = new Uint8Array(w * h).fill(3); UI.markIndex(idx, w, h, 0, 7); assert.ok(idx.includes(0) && idx.includes(7) && idx.every((v) => v === 0 || v === 3 || v === 7), "palette-safe");
    const tiny = new Uint8ClampedArray(8 * 8 * 4).fill(9); UI.markRGBA(tiny, 8, 8); assert.ok(tiny.every((v) => v === 9));
  });

  await t("Lab licence: the Licence window (jsdom): button, banner, Activate with a bad key and a good one", async () => {
    const { JSDOM } = require("jsdom"), dom = new JSDOM("<!DOCTYPE html><body><div class='file-actions'></div></body>");
    const store = { v: null }, doc = dom.window.document;
    const fetch = async () => ({ json: async () => ({ ok: true, activated: true }) });
    const L2 = UI.mount({ app: "mosh", nacl, pem, document: doc, parent: doc.querySelector(".file-actions"), device: "d", fetch, storage: { get: () => store.v, set: (v) => (store.v = v) } });
    assert.ok(doc.querySelector(".file-actions #licenceBtn")); assert.strictEqual(doc.getElementById("licenceBanner").style.display, "block", "trial banner shows");
    doc.getElementById("licenceBtn").onclick(); assert.strictEqual(doc.getElementById("licenceDialog").style.display, "flex");
    doc.getElementById("licenceKey").value = "LAB2-nope.nope"; await doc.getElementById("licenceActivate").onclick();
    assert.ok(/not a valid Lab key/.test(doc.getElementById("licenceMsg").textContent));
    doc.getElementById("licenceKey").value = key; await doc.getElementById("licenceActivate").onclick();
    assert.ok(/Thank you/.test(doc.getElementById("licenceMsg").textContent)); assert.strictEqual(L2.state().status, "licensed");
    assert.strictEqual(doc.getElementById("licenceBtn").textContent, "Licensed"); assert.strictEqual(doc.getElementById("licenceBanner").style.display, "none");
    const px = new Uint8ClampedArray(400 * 300 * 4).fill(50); L2.markRGBA(px, 400, 300); assert.ok(px.every((v) => v === 50), "licensed = no mark");
  });

  await t("Lab licence: every app's copy matches shared/lab-licence", () => {
    const stale = require("../tools/sync-licence.js").sync(true);
    assert.deepStrictEqual(stale, [], "run node tools/sync-licence.js: " + stale.join(", "));
  });
};
