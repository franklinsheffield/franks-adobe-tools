// Emoji the player's device can't draw (Alchemist's Gambit playtest 2026-11-30: the Scriptorium quill 🪶 showed as an
// empty box). The quill is Emoji 13 (2020); older Windows and Android fonts lack it. On those devices only, swap it for
// an older emoji that means the same thing, in the Chamber and inside every game page it frames. Devices that draw it
// keep it. Discord itself (role names, channel names) is untouched.

/** Newer emoji -> an older stand-in every device has. */
export const STAND_IN = { "🪶": "✒️" };

/** Swap any emoji in `text` that this device can't draw (`missing` = the set it lacks). */
export function swapText(text, missing) {
  if (!text || !missing || !missing.size) return text;
  let out = text;
  for (const e of missing) if (out.includes(e)) out = out.split(e).join(STAND_IN[e]);
  return out;
}

/** True when the device draws `e` in colour (a real emoji). An empty box or a blank comes out with no colour. */
function draws(e) {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const x = c.getContext("2d", { willReadFrequently: true }); if (!x) return true;
    x.textBaseline = "top"; x.font = "26px sans-serif"; x.fillStyle = "#000"; x.fillText(e, 2, 2);
    const d = x.getImageData(0, 0, 32, 32).data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && (Math.abs(d[i] - d[i + 1]) > 24 || Math.abs(d[i + 1] - d[i + 2]) > 24)) return true;
    return false;
  } catch { return true; } // can't tell: leave the text alone
}

const ATTRS = ["title", "aria-label", "placeholder", "alt"];
function fixTree(root, missing) {
  if (!root) return;
  const doc = root.ownerDocument || root;
  const w = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = w.nextNode(); n; n = w.nextNode()) { const t = swapText(n.nodeValue, missing); if (t !== n.nodeValue) n.nodeValue = t; }
  if (root.querySelectorAll) for (const el of root.querySelectorAll("[title],[aria-label],[placeholder],[alt]")) {
    for (const a of ATTRS) { const v = el.getAttribute(a); if (v) { const t = swapText(v, missing); if (t !== v) el.setAttribute(a, t); } }
  }
}
function watch(doc, missing) {
  if (!doc || !doc.body || doc.__glyphs) return;
  doc.__glyphs = true;
  fixTree(doc.body, missing);
  const t0 = doc.title, t1 = swapText(t0, missing); if (t1 !== t0) doc.title = t1;
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "characterData") { const t = swapText(m.target.nodeValue, missing); if (t !== m.target.nodeValue) m.target.nodeValue = t; }
      else if (m.type === "attributes") { const v = m.target.getAttribute(m.attributeName); const t = swapText(v, missing); if (v && t !== v) m.target.setAttribute(m.attributeName, t); }
      else for (const n of m.addedNodes) { if (n.nodeType === 3) { const t = swapText(n.nodeValue, missing); if (t !== n.nodeValue) n.nodeValue = t; } else if (n.nodeType === 1) { fixTree(n, missing); if (n.tagName === "IFRAME") frame(n, missing); n.querySelectorAll && n.querySelectorAll("iframe").forEach((f) => frame(f, missing)); } }
    }
  }).observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
/** Game pages are framed from the same origin: fix them too, on every load. */
function frame(f, missing) {
  if (f.__glyphs) return; f.__glyphs = true;
  const go = () => { try { watch(f.contentDocument, missing); } catch { /* another origin: leave it */ } };
  f.addEventListener("load", go); go();
}

function start() {
  const missing = new Set(Object.keys(STAND_IN).filter((e) => !draws(e)));
  if (!missing.size) return;
  document.documentElement.dataset.glyphs = [...missing].join("");
  watch(document, missing);
  document.querySelectorAll("iframe").forEach((f) => frame(f, missing));
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
}
