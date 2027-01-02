// Lab licence UI for the Electron Labs (Lab Studio, Material Lab, Mosh Lab). Renderer side, nodeIntegration on.
//   const L = require("./licence/licence-ui.js").mount({ app: "mosh", parent: topBar, accent: "#ff2a55" });
//   L.state()  -> licence state (see licence.js); L.markRGBA(rgba, w, h) / L.markIndex(...) stamp the trial mark when state().watermark.
// Canonical copy: shared/lab-licence/. Copies are made by tools/sync-licence.js.
"use strict";
const path = require("path");
const LabLicence = require(path.join(__dirname, "licence.js"));

// the same id the Photoshop panels make (LabLicence.deviceFrom), or one from the host name if that fails
function deviceId(nacl) {
  const os = require("os"), crypto = require("crypto");
  return LabLicence.deviceFrom(os, nacl || require(path.join(__dirname, "nacl-fast.js"))) || crypto.createHash("sha256").update(os.hostname() + "|" + process.platform).digest("hex");
}
function storage(app) {
  const k = "lab-licence:" + app;
  return { get: () => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }, set: (v) => localStorage.setItem(k, JSON.stringify(v)) };
}

// 5x7 capitals for the trial mark (no fonts needed, works on raw pixels before encoding)
const GLYPH = {
  L: "10000,10000,10000,10000,10000,10000,11111", A: "01110,10001,10001,11111,10001,10001,10001", B: "11110,10001,10001,11110,10001,10001,11110",
  T: "11111,00100,00100,00100,00100,00100,00100", R: "11110,10001,10001,11110,10100,10010,10001", I: "01110,00100,00100,00100,00100,00100,01110",
  " ": "00000,00000,00000,00000,00000,00000,00000" };
for (const k of Object.keys(GLYPH)) GLYPH[k] = GLYPH[k].replace(/,/g, "");
// Draws the mark through two callbacks so it works on RGBA pixels and on palette-indexed frames alike:
// plate(i) darkens pixel i (y * w + x), ink(i) paints it.
function stamp(w, h, plate, ink, text) {
  text = text || "LAB TRIAL";
  const s = Math.max(1, Math.round(Math.min(w, h) / 160)), cw = 6 * s, tw = text.length * cw, th = 7 * s, pad = 3 * s;
  if (tw + 2 * pad > w || th + 2 * pad > h) return false;
  const one = (x0, y0) => {
    for (let y = -pad; y < th + pad; y++) for (let x = -pad; x < tw + pad; x++) { const X = x0 + x, Y = y0 + y; if (X >= 0 && Y >= 0 && X < w && Y < h) plate(Y * w + X); }
    for (let c = 0; c < text.length; c++) {
      const g = GLYPH[text[c]] || GLYPH[" "];
      for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) if (g[gy * 5 + gx] === "1")
        for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) { const X = x0 + c * cw + gx * s + xx, Y = y0 + gy * s + yy; if (X < w && Y < h) ink(Y * w + X); }
    }
  };
  one(w - tw - 2 * pad, h - th - 2 * pad);                                // bottom-right, always
  if (w >= 3 * tw && h >= 6 * th) one((w - tw) >> 1, (h - th) >> 1);       // and the centre on anything big enough to sell
  return true;
}
function markRGBA(px, w, h, text) {
  stamp(w, h, (i) => { i *= 4; px[i] *= 0.45; px[i + 1] *= 0.45; px[i + 2] *= 0.45; }, (i) => { i *= 4; px[i] = px[i + 1] = px[i + 2] = 255; }, text);
  return px;
}
// palette frames (GIF): plate and ink are palette indices (the darkest and lightest colours)
function markIndex(idx, w, h, plateIdx, inkIdx, text) {
  stamp(w, h, (i) => { idx[i] = plateIdx; }, (i) => { idx[i] = inkIdx; }, text);
  return idx;
}

function mount(o) {
  const nacl = o.nacl || require(path.join(__dirname, "nacl-fast.js"));   // copied in next to this file by tools/sync-licence.js
  const lic = LabLicence.create({ app: o.app, also: o.also, nacl, storage: o.storage || storage(o.app), device: o.device || deviceId(nacl), fetch: o.fetch, pem: o.pem, now: o.now });
  const accent = o.accent || "#7fd8ff", doc = o.document || document, listeners = [];
  const el = (tag, css, text) => { const n = doc.createElement(tag); if (css) n.style.cssText = css; if (text != null) n.textContent = text; return n; };
  const btnCss = "background:#000;color:#fff;border:1px solid rgba(255,255,255,.55);border-radius:6px;padding:6px 12px;font:inherit;cursor:pointer;";

  const button = el("button", "", "Licence"); button.id = "licenceBtn"; button.title = "Enter or check your Lab licence key";
  const banner = el("div", "position:fixed;left:50%;bottom:44px;transform:translateX(-50%);z-index:50;background:#000;border:1px solid " + accent + ";border-radius:8px;padding:6px 12px;font-size:12px;color:#fff;display:none;cursor:pointer;");
  banner.id = "licenceBanner"; banner.title = "Open the licence window";
  const wrap = el("div", "position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.7);display:none;align-items:center;justify-content:center;");
  wrap.id = "licenceDialog";
  const box = el("div", "width:min(520px,90vw);background:#000;border:1px solid rgba(255,255,255,.6);border-radius:10px;padding:18px;color:#fff;font-size:13px;box-shadow:0 0 24px " + accent + "55;");
  const title = el("div", "font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin-bottom:10px;color:" + accent, (LabLicence.NAMES[o.app] || o.app) + " licence");
  const msg = el("div", "margin-bottom:12px;line-height:1.45;"); msg.id = "licenceMsg";
  const input = el("textarea", "width:100%;box-sizing:border-box;height:64px;background:#050505;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:6px;padding:6px;font:12px monospace;resize:none;outline-color:" + accent + ";");
  input.placeholder = "Paste your key (starts with LAB2-)"; input.id = "licenceKey";
  const row = el("div", "display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px;margin-top:12px;");
  const bOk = el("button", btnCss, "Activate"), bBuy = el("button", btnCss, "Buy"), bRemove = el("button", btnCss, "Remove"), bClose = el("button", btnCss, "Close");
  bOk.id = "licenceActivate"; row.append(bOk, bBuy, bRemove, bClose); box.append(title, msg, input, row); wrap.appendChild(box);

  const ERR = { invalid_key: "That is not a valid Lab key. Copy the whole key from your receipt email.", wrong_app: "That key is for another Lab.",
    device_limit: "This key is already active on 3 computers. Remove it from one of them first.", order_not_active: "That order was refunded or disputed, so its key is off." };
  function render(extra) {
    const s = lic.state();
    msg.textContent = (extra ? extra + " " : "") + s.text;
    bRemove.style.display = s.licensed ? "" : "none";
    banner.style.display = s.banner ? "block" : "none"; banner.textContent = s.text + (s.licensed ? "" : "  ·  Enter key");
    button.textContent = s.licensed ? "Licensed" : "Licence";
    listeners.forEach((f) => f(s));
    return s;
  }
  const open = () => { wrap.style.display = "flex"; render(); input.focus(); };
  const close = () => { wrap.style.display = "none"; };
  button.onclick = open; banner.onclick = open; bClose.onclick = close;
  wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
  bBuy.onclick = () => { try { require("electron").shell.openExternal(lic.buyUrl); } catch (e) { /* no shell in tests */ } };
  bOk.onclick = async () => {
    bOk.disabled = true; msg.textContent = "Checking...";
    const r = await lic.enter(input.value);
    bOk.disabled = false;
    render(r.ok ? "Thank you!" : (ERR[r.error] || "The store said no (" + r.error + ").") + (r.apps ? " It unlocks: " + r.apps.join(", ") + "." : ""));
    if (r.ok) input.value = "";
  };
  bRemove.onclick = async () => { await lic.remove(); render("Key removed from this computer."); };

  // LAB_LICENCE_FORCE_MARK=1 turns the mark ON for headless checks (it can only add the mark, never remove it)
  const force = typeof process !== "undefined" && process.env && process.env.LAB_LICENCE_FORCE_MARK === "1";
  const marking = () => force || lic.state().watermark;
  if (o.parent) o.parent.appendChild(button);
  (doc.body || doc.documentElement).append(banner, wrap);
  render();
  if (typeof process !== "undefined" && process.env && process.env.LAB_LICENCE_OPEN === "1") open();   // headless screenshot of the window
  lic.refresh().then(() => render()).catch(() => {});
  return {
    state: () => lic.state(), open, close, button, lic,
    onChange: (f) => { listeners.push(f); f(lic.state()); },
    // stamp the trial mark on 8-bit RGBA pixels if this copy is in watermark mode; returns the same array
    marking,
    markRGBA: (px, w, h) => (marking() ? markRGBA(px, w, h) : px),
    markIndex: (idx, w, h, plateIdx, inkIdx) => (marking() ? markIndex(idx, w, h, plateIdx, inkIdx) : idx),
    locked: () => lic.state().locked
  };
}

module.exports = { mount, markRGBA, markIndex, stamp, deviceId, LabLicence };
