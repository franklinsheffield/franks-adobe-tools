// The small "Film from Pixel Scape: Open / Later" bar. Asked only when opening would replace work that is open.
// Canonical copy: shared/lab-link/. Copies are made by tools/sync-lab-link.js.
"use strict";
let bar = null;
// o: { yes: label, help: text of the first button, later: text of the second, cls: the app's own button class }
// resolves true (open it) or false (later). A new question replaces the one on screen, which counts as "later".
function ask(text, o) {
  if (bar) bar.answer(false);
  return new Promise((done) => {
    const el = document.createElement("div"); el.id = "labLinkBar"; el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;left:50%;bottom:48px;transform:translateX(-50%);z-index:60;background:#000;color:#fff;border:1px solid rgba(255,255,255,.85);border-radius:6px;padding:8px 12px;display:grid;grid-template-columns:minmax(0,auto) 84px 84px;gap:8px;align-items:center;font-size:12px;max-width:min(640px,92vw);";
    const say = document.createElement("span"); say.textContent = text;
    const answer = (v) => { if (bar && bar.el === el) bar = null; el.remove(); done(v); };
    const btn = (label, help, v) => { const b = document.createElement("button"); b.className = (o && o.cls) || ""; b.textContent = label; b.title = b.dataset.help = help; b.onclick = () => answer(v); return b; };
    const yes = btn((o && o.yes) || "Open", (o && o.help) || "Open it here. What you have open now is replaced.", true); yes.id = "labLinkOpen";
    const no = btn("Later", (o && o.later) || "Keep working. It stays in Documents/Lab, and this app asks again next time it starts.", false); no.id = "labLinkLater";
    el.append(say, yes, no); document.body.append(el); bar = { el, answer };
  });
}
module.exports = { ask };
