// The page OBS and Cast Spells open: just the character on a transparent background.
import { loadPuppet, PuppetView } from "./engine.js";
import { Animator } from "./animator.js";
const q = new URLSearchParams(location.search), name = (q.get("puppet") || "oracle").replace(/[^a-z0-9-]/gi, "");
const canvas = document.getElementById("c"), fit = () => { canvas.width = Math.round(innerWidth * devicePixelRatio); canvas.height = Math.round(innerHeight * devicePixelRatio); };
addEventListener("resize", fit); fit();
let frame = { p: null, m: "face", e: null }, at = 0;
const es = new EventSource("/events"); es.onmessage = (e) => { frame = JSON.parse(e.data); at = performance.now(); };
const puppet = await loadPuppet(`/puppets/${name}/`), view = new PuppetView(canvas, puppet), anim = new Animator(puppet.rig);
canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); setTimeout(() => location.reload(), 500); });
let last = performance.now();
(function loop(now) {
  const live = now - at < 700; // the app closed or stopped: carry on idling instead of freezing mid-word
  view.draw(anim.step((now - last) / 1000, live ? frame.p : null, { mode: frame.m, expression: frame.e })); last = now;
  window.__drawn = (window.__drawn || 0) + 1; requestAnimationFrame(loop);
})(last);
