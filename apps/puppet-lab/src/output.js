// The page OBS and Cast Spells open: just the character on a transparent background. It follows the puppet picked in the
// control window; /output?puppet=<id> stays on that one puppet whatever is picked.
import { loadPuppet, PuppetView } from "./engine.js";
import { Animator } from "./animator.js";
const pinned = new URLSearchParams(location.search).get("puppet"), canvas = document.getElementById("c");
const fit = () => { canvas.width = Math.round(innerWidth * devicePixelRatio); canvas.height = Math.round(innerHeight * devicePixelRatio); };
addEventListener("resize", fit); fit();
let frame = { p: null, m: "face", e: null }, at = 0, view = null, anim = null, on = "", want = "", busy = false;
/** Load what is wanted; the old puppet stays up until the new one is ready. */
async function change() {
  if (busy) return; busy = true;
  while (want !== on) {
    const next = want, id = next.split("@")[0];
    try { const puppet = await loadPuppet(`/puppets/${encodeURIComponent(id)}/`); if (view) view.load(puppet); else view = new PuppetView(canvas, puppet); anim = new Animator(puppet.rig); window.__puppet = id; } catch (e) { console.error(`Puppet ${id}: ${e.message}`); }
    on = next;
  }
  busy = false;
}
const pick = (f) => { want = pinned ? pinned + "@" : f.u ? `${f.u}@${f.r || 0}` : on || "oracle@"; if (want !== on) change(); };
const es = new EventSource("/events"); es.onmessage = (e) => { frame = JSON.parse(e.data); at = performance.now(); pick(frame); };
canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); setTimeout(() => location.reload(), 500); });
let last = performance.now();
(function loop(now) {
  const live = now - at < 700; // the app closed or stopped: carry on idling instead of freezing mid-word
  if (view) { view.draw(anim.step((now - last) / 1000, live ? frame.p : null, { mode: frame.m, expression: frame.e })); window.__drawn = (window.__drawn || 0) + 1; } last = now;
  requestAnimationFrame(loop);
})(last);
