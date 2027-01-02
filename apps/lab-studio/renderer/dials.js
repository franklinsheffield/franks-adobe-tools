"use strict";
// Dial rows for the Effects panel: slider + a box to type an exact value, double-click the name to reset,
// and a ~ button that makes the dial move over time (src/motion.js). The mouse wheel never changes a dial.
const path = require("path");
const Motion = require(path.join(__dirname, "..", "src", "motion.js"));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const fmt = (v, step) => (step < 1 ? (+v).toFixed(2) : String(Math.round(v)));
const hex6 = (h) => Motion.full(String(h || "#000000")).toLowerCase();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// a box for exact values; `on` gets a number inside the range
function exact(value, o, on) {
  const b = el("input", "exact"); b.type = "text"; b.inputMode = "decimal"; b.value = fmt(value, o.step); b.title = "Type an exact value from " + o.min + " to " + o.max + ", then press Enter."; b.setAttribute("aria-label", o.label + ", exact value");
  b.onfocus = () => b.select();
  b.onchange = () => { const v = parseFloat(b.value.replace(",", ".")), k = 1 / o.step; if (Number.isFinite(v)) { o.value = Math.round(clamp(v, o.min, o.max) * k) / k; on(o.value); } b.value = fmt(o.value, o.step); };
  b.onkeydown = (e) => { if (e.key === "Enter") b.blur(); };
  o.value = value; return b;
}
function slider(value, o, on) {
  const r = el("input"); r.type = "range"; r.min = o.min; r.max = o.max; r.step = o.step; r.value = value; r.setAttribute("aria-label", o.label);
  const b = exact(value, o, (v) => { r.value = v; on(v); });
  r.oninput = () => { o.value = +r.value; b.value = fmt(o.value, o.step); on(o.value); };
  return { r, b, put(v) { r.value = v; o.value = v; b.value = fmt(v, o.step); } };
}
function colour(value, label, on) { const c = el("input"); c.type = "color"; c.value = hex6(value); c.setAttribute("aria-label", label); c.oninput = () => on(c.value.toUpperCase()); return c; }
function choice(value, options, label, on) { const s = el("select"); for (const o of options) { const [v, n] = Array.isArray(o) ? o : [o, o]; s.appendChild(new Option(n, v)); } s.value = value; s.setAttribute("aria-label", label); s.onchange = () => on(s.value); return s; }

// the settings of one moving dial, shown under it
function motionEditor(o, again) {
  const a = Object.assign({}, o.anim.get()), box = el("div", "anim"), change = () => o.anim.set(Object.assign({}, a));
  if (!o.turn && a.wave === "turn") a.wave = "flow";
  const row = (label, help, ...kids) => { const f = el("div", "field"); const n = el("span", "", label); n.title = help; f.title = help; f.append(n, ...kids); return f; };
  const waves = Motion.WAVES.filter(([w]) => w !== "turn" || o.turn);
  box.append(row("Movement", "How it travels between the two values.", choice(a.wave, waves, o.label + " movement", (v) => { a.wave = v; change(); again(); })));
  if (a.wave === "turn") box.append(row("Direction", "Which way round it goes.", choice(a.to < o.get() ? "down" : "up", [["up", "Clockwise"], ["down", "Anticlockwise"]], o.label + " direction", (v) => { a.to = v === "up" ? o.max : o.min; if (a.to === o.get()) a.to += v === "up" ? 1 : -1; change(); })));
  else if (o.kind === "color") box.append(row("Moves to", "The colour it travels to. The colour above is where it starts.", colour(a.to, o.label + " moves to", (v) => { a.to = v; change(); })));
  else { const s = slider(a.to, { label: o.label + " moves to", min: o.min, max: o.max, step: o.step }, (v) => { a.to = v; change(); }); box.append(row("Moves to", "The value it travels to. The dial above is where it starts.", s.r, s.b)); }
  const c = slider(a.cycles, { label: o.label + " times per loop", min: 1, max: 32, step: 1 }, (v) => { a.cycles = v; change(); }), p = slider(a.phase, { label: o.label + " offset", min: 0, max: 100, step: 1 }, (v) => { a.phase = v; change(); });
  if (a.wave !== "flow") box.append(row("Repeats", "How often it moves in one loop.", c.r, c.b), row("Offset", "Starts later in the movement, so dials do not all move together.", p.r, p.b));
  return box;
}

// o: { label, help, kind: number|color|bool|choice, min, max, step, options, get(), set(v), def, anim: { get(), set(a or null) } }
function dial(o) {
  const wrap = el("div", "dial"), row = el("div", "field"), name = el("span", "", o.label), now = o.get();
  const reset = o.def !== undefined ? " Double-click the name to go back to " + (typeof o.def === "number" ? fmt(o.def, o.step || 1) : o.def === true ? "on" : o.def === false ? "off" : o.def) + "." : "";
  row.title = (o.help || o.label + ".") + reset; row.append(name); let put = null;
  if (o.kind === "bool") { const c = el("input"); c.type = "checkbox"; c.checked = !!now; c.setAttribute("aria-label", o.label); c.onchange = () => o.set(c.checked); put = (v) => { c.checked = v; }; row.append(c); }
  else if (o.kind === "color") { const c = colour(now, o.label, o.set); put = (v) => { c.value = hex6(v); }; row.append(c); }
  else if (o.kind === "choice") { const s = choice(now, o.options, o.label, o.set); put = (v) => { s.value = v; }; row.append(s); }
  else { const s = slider(now, { label: o.label, min: Math.min(o.min, now), max: Math.max(o.max, now), step: o.step || 1 }, o.set); put = s.put; row.append(s.r, s.b); }
  if (o.def !== undefined) name.ondblclick = () => { put(o.def); o.set(o.def); };
  wrap.append(row);
  if (o.anim && (o.kind === "color" || !o.kind || o.kind === "number")) {
    const b = el("button", "wave", "~"); b.setAttribute("aria-label", "Move " + o.label + " over time"); b.title = "Make this dial move over time. Press again to stop it."; row.append(b);
    let ed = null;
    const paint = () => { const on = !!o.anim.get(); b.classList.toggle("on", on); if (ed) ed.remove(); ed = on ? motionEditor(o, paint) : null; if (ed) wrap.append(ed); };
    b.onclick = () => {
      const v = o.get();
      o.anim.set(o.anim.get() ? null : { to: o.kind === "color" ? "#FFFFFF" : v < (o.min + o.max) / 2 ? o.max : o.min, wave: o.turn ? "turn" : "sine", cycles: 1, phase: 0 }); paint();
    };
    paint();
  }
  return wrap;
}
function card(id, title, help, open) {
  const d = el("details", "card"), s = el("summary", "", title), body = el("div", "stackcol"); d.id = id; s.title = help; d.open = !!open; d.append(s, body); return { d, body, title: s };
}
module.exports = { el, dial, card, choice, fmt };
