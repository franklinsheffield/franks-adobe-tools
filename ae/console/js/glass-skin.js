"use strict";
// Glass Rack skin for the Lab Consoles (After Effects, Premiere Pro, OBS dock): the look of the
// Photoshop panels (shared/glass.js), from pictures made ahead by tools/make-glass-assets.js.
// Every effect brings its own two colours, hollow sphere, wordmark and icon beads.
window.LabGlass = (function () {
  const ART = window.LAB_ART || {};
  let code = Object.keys(ART)[0];
  function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + ", " + ((n >> 8) & 255) + ", " + (n & 255) + ", " + a + ")"; }
  function vars(node, c) {
    const a = ART[c]; if (!a) return;
    const v = { "--c": a.lead, "--c2": a.second, "--lead-line": rgba(a.lead, 0.55), "--lead-haze": rgba(a.lead, 0.22), "--second-line": rgba(a.second, 0.5), "--second-haze": rgba(a.second, 0.16) };
    Object.keys(v).forEach((k) => node.style.setProperty(k, v[k]));
  }
  // an icon in front of a button's words; its bead follows the effect on show
  function face(btn, icon) {
    const words = btn.textContent, img = document.createElement("img"), txt = document.createElement("span");
    img.className = "gicon"; img.setAttribute("alt", ""); img.setAttribute("data-gicon", icon);
    if (ART[code]) img.src = ART[code].icons[icon];
    txt.className = "gtxt"; txt.textContent = words; btn.textContent = "";
    btn.appendChild(img); btn.appendChild(txt);
    return btn;
  }
  // change the words of a button made with face()
  function say(btn, words) { (btn.querySelector(".gtxt") || btn).textContent = words; }
  // dress the whole console for one effect: colours, sphere, wordmark, icon beads
  function wear(c, name, sphere) {
    const a = ART[c], app = document.getElementById("app"), title = document.querySelector(".title"); if (!a) return;
    code = c; vars(app, c);
    app.style.setProperty("--tool", a.lead); app.style.setProperty("--glow2", a.second);
    const orb = document.getElementById("orb"); if (orb) orb.src = sphere;
    const mark = a.names[name];
    title.textContent = name; title.className = "title" + (mark ? " pic" : "");
    if (mark) {
      const img = document.createElement("img"), txt = document.createElement("span");
      img.src = mark.src; img.setAttribute("alt", ""); img.style.width = mark.w + "px"; img.style.height = mark.h + "px";
      txt.className = "pxhide"; txt.textContent = name; title.textContent = ""; title.appendChild(img); title.appendChild(txt);
    }
    document.querySelectorAll("img[data-gicon]").forEach((i) => { i.src = a.icons[i.getAttribute("data-gicon")]; });
  }
  // sliders are lit tubes: how far the light reaches
  function tube(r) { const lo = Number(r.min) || 0, hi = r.max === "" ? 100 : Number(r.max); r.style.setProperty("--p", (hi > lo ? (Number(r.value) - lo) / (hi - lo) * 100 : 0) + "%"); }
  document.addEventListener("input", (e) => { if (e.target && e.target.type === "range") tube(e.target); });
  return { vars, face, say, wear, tube };
})();
