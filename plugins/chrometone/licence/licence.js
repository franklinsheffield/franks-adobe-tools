// Lab licence client: one file shared by Lab Studio, Material Lab, Mosh Lab (Electron renderers), Proof Lab
// and the nine Photoshop panels the store sells (UXP). Pure JS: Ed25519 via TweetNaCl (pass it in), fetch for the store.
// Canonical copy: shared/lab-licence/licence.js. Copies: tools/sync-licence.js (a test keeps them identical).
//
// Keys come from the Lab Store: "LAB2-" + base64url(JSON {v:1, o: order, a: [apps], t}) + "." + base64url(signature).
// The app checks the signature offline with the store's PUBLIC key, then activates once per computer online
// (3 computers per key). Network trouble never locks anyone out; a refunded order does, at the next check.
// Until the store's public key is filled in below, licensing is OFF: no trial clock, no limits.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LabLicence = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---- filled in when the store goes live (GET https://shop.stratnavmarketing.com/api/licence/public-key) ----
  const PUBLIC_KEY_PEM = "";
  const STORE_URL = "https://shop.stratnavmarketing.com";
  // One free week with everything on (Frank 2026-12-24), then a one-time purchase. No card, no account, nothing renews.
  // mode: trial-watermark (exports are marked after the trial) | trial-lock (applying stops after the trial) | watermark | lock | reminder
  const POLICY = { mode: "trial-watermark", trialDays: 7, recheckDays: 30 };
  const PREFIX = "LAB2-";
  const DAY = 86400000;
  const NAMES = { pixel: "Pixel Lab", material: "Material Lab", mosh: "Mosh Lab", proof: "Proof Lab",
    dithers: "Dithers Lab", chroma: "Chroma Lab", depth: "Depth Lab", glow: "Glow", scanline: "Scanline Lab",
    decompressor: "Decompressor Lab", ascii: "ASCII Lab", paint: "Paint Lab", batch: "Batch Mock Lab" };
  const PAGES = { glow: "glow", batch: "batch-mock-lab" };   // store page = /p/<id>-lab, except these

  // ---- small helpers that work in Node, Electron and UXP alike ----
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function b64decode(s) {
    s = String(s).replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, "");
    const out = new Uint8Array(Math.floor(s.length * 3 / 4)); let bits = 0, acc = 0, o = 0;
    for (let i = 0; i < s.length; i++) { acc = (acc << 6) | B64.indexOf(s[i]); bits += 6; if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; } }
    return out.subarray(0, o);
  }
  const ascii = (s) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const utf8 = (u) => decodeURIComponent(Array.from(u, (b) => "%" + b.toString(16).padStart(2, "0")).join(""));
  // Ed25519 SubjectPublicKeyInfo DER = 12-byte header + the 32-byte raw key
  function rawKey(pem) {
    if (!pem) return null;
    const der = b64decode(String(pem).replace(/-----[^-]+-----/g, ""));
    return der.length >= 32 ? der.subarray(der.length - 32) : null;
  }

  // Offline check: a well-formed, correctly signed key -> its payload, else null.
  function parseKey(key, nacl, pem) {
    const k = String(key == null ? "" : key).trim();
    const pub = rawKey(pem === undefined ? PUBLIC_KEY_PEM : pem);
    if (!pub || !nacl || !k.startsWith(PREFIX)) return null;
    const parts = k.slice(PREFIX.length).split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    try {
      const sig = b64decode(parts[1]);
      if (sig.length !== 64 || !nacl.sign.detached.verify(ascii(parts[0]), sig, pub)) return null;
      const p = JSON.parse(utf8(b64decode(parts[0])));
      return p && p.v === 1 && typeof p.o === "string" && Array.isArray(p.a) ? p : null;
    } catch (e) { return null; }
  }

  // One id per computer, the same in every Lab (apps and Photoshop panels), so a bundle key uses one of its three
  // places per computer. Made from the home folder and memory size, hashed: the store never sees either.
  function deviceFrom(os, nacl) {
    try {
      const home = String(os.homedir() || "").replace(/[\\/]+$/, ""), gb = Math.round(Number(os.totalmem()) / 1073741824);
      if (!home || !gb) return "";
      const h = nacl.hash(ascii(unescape(encodeURIComponent("lab-device|" + home + "|" + gb))));
      return Array.from(h.subarray(0, 32), (b) => b.toString(16).padStart(2, "0")).join("");
    } catch (e) { return ""; }
  }

  // create({ app, also?: [other app ids whose keys also open this app], nacl, storage: { get() -> obj|null, set(obj) }, device: "stable id", fetch?, now?, pem?, url?, policy? })
  function create(o) {
    const app = o.app, accepts = [o.app].concat(o.also || []), nacl = o.nacl, now = o.now || (() => Date.now()), pem = o.pem === undefined ? PUBLIC_KEY_PEM : o.pem;
    const url = o.url || STORE_URL, policy = Object.assign({}, POLICY, o.policy || {}), doFetch = o.fetch || (typeof fetch === "function" ? fetch : null);
    let s = Object.assign({ firstRun: 0, key: "", activated: false, lastCheck: 0, revoked: false }, (o.storage.get && o.storage.get()) || {});
    const save = () => { try { o.storage.set(Object.assign({}, s)); } catch (e) { /* storage full or read-only: keep going */ } };
    if (!s.firstRun) { s.firstRun = now(); save(); }

    function payload() { const p = s.key ? parseKey(s.key, nacl, pem) : null; return p && accepts.some((a) => p.a.indexOf(a) >= 0) ? p : null; }
    // { on, status: off | licensed | trial | expired, licensed, daysLeft, limited, watermark, locked, banner, text }
    function state() {
      const on = !!rawKey(pem), name = NAMES[app] || app;
      if (!on) return { on, status: "off", licensed: false, daysLeft: null, limited: false, watermark: false, locked: false, banner: false, text: "Licences start when the Lab Store opens. Everything works for now." };
      const p = payload();
      if (p && !s.revoked) return { on, status: "licensed", licensed: true, daysLeft: null, limited: false, watermark: false, locked: false, banner: false, order: p.o, apps: p.a.slice(), activated: !!s.activated, text: name + " is licensed" + (s.activated ? "." : " (will activate online next time you are connected).") };
      const left = Math.max(0, Math.ceil((s.firstRun + policy.trialDays * DAY - now()) / DAY));
      const timed = /^trial-/.test(policy.mode), stops = /lock$/.test(policy.mode);
      const trial = timed && left > 0;
      const limited = !trial && policy.mode !== "reminder";
      return { on, status: trial ? "trial" : "expired", licensed: false, daysLeft: timed ? left : null, limited, watermark: limited && !stops, locked: limited && stops, banner: true,
        text: s.revoked === "devices" ? "This key is already active on 3 computers. Remove it from one (Licence > Remove) or buy another key."
          : s.revoked ? "This licence was turned off (order refunded or disputed). Enter another key or buy one at " + url.replace(/^https?:\/\//, "") + "."
          : trial ? left + " day" + (left === 1 ? "" : "s") + " left in your free " + name + " trial. Everything is on. No card needed, and nothing is charged when it ends."
          : policy.mode === "trial-lock" ? "Your free " + name + " week has ended. Enter a licence key to keep applying looks. The preview still works, and your documents are not changed."
          : "Unlicensed: " + (policy.mode === "lock" ? name + " needs a licence key." : policy.mode === "reminder" ? "please buy a licence." : "exports carry a small 'Lab trial' mark.") };
    }
    async function call(action) {
      if (!doFetch) throw new Error("offline");
      const r = await doFetch(url + "/api/licence/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: s.key, device: o.device, action: action }) });
      let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ }
      if (!j) throw new Error("bad reply");
      return j;
    }
    // Enter a key: { ok, error?, state }. error: invalid_key | wrong_app | device_limit | order_not_active
    async function enter(key) {
      const p = parseKey(key, nacl, pem);
      if (!p) return { ok: false, error: "invalid_key", state: state() };
      if (!accepts.some((a) => p.a.indexOf(a) >= 0)) return { ok: false, error: "wrong_app", apps: p.a.map((a) => NAMES[a] || a), state: state() };
      const prev = Object.assign({}, s);
      s.key = String(key).trim(); s.activated = false; s.revoked = false;
      try {
        const j = await call("activate");
        if (!j.ok) { s = prev; save(); return { ok: false, error: j.error || "refused", state: state() }; }
        s.activated = true; s.lastCheck = now();
      } catch (e) { /* offline: the signature is good, activate later */ }
      save();
      return { ok: true, state: state() };
    }
    async function remove() {
      if (s.key) { try { await call("deactivate"); } catch (e) { /* offline: the store frees it when support asks */ } }
      s.key = ""; s.activated = false; s.revoked = false; save();
      return state();
    }
    // Call at start-up: activates a pending key, and re-checks the order every recheckDays. Never throws.
    async function refresh() {
      if (!payload() || (s.activated && now() - s.lastCheck < policy.recheckDays * DAY)) return state();
      try {
        const j = await call(s.activated ? "check" : "activate");
        if (j.ok) { s.activated = j.activated !== false; s.revoked = false; s.lastCheck = now(); if (!s.activated) { const k = await call("activate"); s.activated = !!k.ok; } }
        else if (j.error === "order_not_active" || j.error === "invalid_key") { s.revoked = "refund"; s.lastCheck = now(); }
        else if (j.error === "device_limit") { s.revoked = "devices"; s.activated = false; s.lastCheck = now(); }
      } catch (e) { /* offline: still fine */ }
      save();
      return state();
    }
    return { state, enter, remove, refresh, app, storeUrl: url, buyUrl: url + "/p/" + (PAGES[app] || app + "-lab") };
  }

  return { create, parseKey, rawKey, deviceFrom, PUBLIC_KEY_PEM, STORE_URL, POLICY, NAMES, PREFIX };
});
