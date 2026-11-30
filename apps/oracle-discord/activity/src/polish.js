// Layout polish and the two ways the Chamber moves (Frank 2026-11-30).
// 1. One size per row: every button in a row or group shares a height (two sizes, regular and small), buttons that
//    sit side by side in a choices row share a width, and the hall's doors are all one width.
// 2. The Grimoire's tabs sit in one row (no lone tab wrapping under the others); on phones they become equal
//    icon-over-label tabs that always fit.
// 3. Two modes, picked by perf.js and switchable under "Your things":
//    Full dive (desktop): the Chamber leans toward the pointer, gold light sweeps the frames, sparks trail the
//    pointer and burst from every tap, the main buttons shimmer and the box breathes.
//    Lite (phones and slow machines): frame rate first. No blur layers, no tilt, no looping button nudges,
//    off-screen cards skip rendering, and the panes repaint on their own.
// Kept in its own module (like perf.js) so the layout work never collides with chamber.css edits elsewhere.
import { LITE } from "./perf.js";

const root = document.documentElement;
const reduced = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } })();
const MODE_KEY = "oracle-lite";

const CSS = `
:root{--bh:36px;--bh-s:30px;--bh-gap:8px}
@media (max-width:700px),(pointer:coarse){:root{--bh:40px;--bh-s:34px;--bh-gap:6px}}

/* ---- one height per size ---- */
.c{min-height:var(--bh);display:inline-flex;align-items:center;justify-content:center;gap:6px;line-height:1.15;vertical-align:middle}
.c.small{min-height:var(--bh-s);padding-top:0;padding-bottom:0}
.c[hidden],.seg[hidden],.head-btns [hidden]{display:none!important}
.choices.col .c{justify-content:flex-start}
.c.level{justify-content:flex-start}
/* side by side in a row: one width (as wide as the longest label needs, up to a cap) */
.choices{gap:var(--bh-gap)}
.choices:not(.col)>.c{flex:1 1 0;min-width:fit-content;max-width:240px}
.hm-quick{gap:var(--bh-gap)}
.hm-quick>.c{flex:0 1 240px;min-width:fit-content;min-height:var(--bh)}
@media (max-width:700px){.hm-quick>.c{flex:1 1 0}}

/* the box header: Doors, Close, Menu, full screen, Store, Trophies, Grimoire, speech, mic and music, all one height */
.box-head .c.small,.box-head .full-btn,.head-btns .c.small{height:var(--bh-s);min-height:var(--bh-s);padding-top:0;padding-bottom:0}
.box-head .full-btn{min-width:var(--bh-s);padding:0}
.box-head{gap:var(--bh-gap)}
.head-btns{gap:var(--bh-gap);align-items:center}
.seg{height:var(--bh-s)}
.seg button{height:100%;min-width:var(--bh-s)}
@media (max-width:700px){
  .head-btns{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));width:100%}
  .box-head:not(.menu-open) .head-btns{display:none!important}
  .head-btns>.c.small{width:100%;padding:0 6px;font-size:.74rem}
  .head-btns>.seg{width:100%;justify-content:space-between}.head-btns>.seg button{flex:1 1 0;min-width:0}
  .head-btns>#speech-ctl{grid-column:span 2}
  .head-btns>.music-bar{grid-column:1 / -1;margin-left:0}
  .head-btns>.music-bar input[type=range]{flex:1 1 auto;width:auto}
}

/* ---- the Grimoire's tabs: one row ---- */
.bk-top{flex-wrap:nowrap;gap:var(--bh-gap)}
.bk-tabs{flex:1 1 auto;min-width:0;flex-wrap:nowrap;gap:5px}
.bk-tab{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;overflow:hidden;
  padding:8px 6px 10px;font-size:clamp(11px,1.02vw,15px);letter-spacing:.02em}
.bk-tab .bk-te{flex:none}
.bk-tab .bk-tl{overflow:hidden;text-overflow:ellipsis}
.bk-tabs{container-type:inline-size}
@container (max-width:880px){.bk-tab .bk-te{display:none}}
@media (max-width:700px){.bk-tabs{container-type:normal}}
.bk-top>.c.small{height:var(--bh-s);min-height:var(--bh-s);flex:none;white-space:nowrap}
.bk-sigil{width:var(--bh-s);height:var(--bh-s);padding:3px}
@media (max-width:700px){
  .bk-top{flex-wrap:wrap;row-gap:8px;justify-content:flex-end}
  .bk-tabs{order:2;flex:1 1 100%;overflow:visible;gap:3px}
  .bk-tab{flex-direction:column;gap:2px;white-space:normal;padding:6px 2px 7px;font-size:9.5px;line-height:1.1;letter-spacing:0;text-align:center}
  .bk-tab .bk-te{font-size:17px;line-height:1}
  .bk-tab .bk-tl{overflow:visible}
  .bk-sigil{width:var(--bh-s);height:var(--bh-s)}
}

/* ---- the hall's doors: one width ---- */
.hm-tab{flex:1 0 0;min-width:104px;max-width:200px;justify-content:flex-start;text-align:center;white-space:normal;line-height:1.15}
@media (max-width:700px){.hm-tab{flex:0 0 96px;min-width:96px;font-size:.8rem}}

/* ---- motion setting (Your things) ---- */
.hm-motion{display:flex;align-items:center;flex-wrap:wrap;gap:var(--bh-gap);margin-top:10px}
.hm-motion-l{font-size:.85rem;color:var(--muted);margin-right:2px}
.hm-motion .seg button{padding:0 12px;font-size:.82rem}
.hm-motion small{flex-basis:100%;color:var(--muted);font-size:.75rem}

/* ---- the Essence store by House: six equal House tabs, each in its House colour; shelves grouped by section ---- */
.depts.by-house{grid-template-columns:repeat(6,minmax(0,1fr))}
.depts.by-house .dept{--acc:#E2B04A;min-height:58px;justify-content:center;border-color:color-mix(in srgb,var(--acc) 40%,transparent);border-top:3px solid var(--acc)}
.depts.by-house .dept b{white-space:normal;text-align:center;line-height:1.15}
.depts.by-house .dept.on{border-color:var(--acc);background:color-mix(in srgb,var(--acc) 22%,rgba(20,12,48,.6));box-shadow:0 0 0 1px color-mix(in srgb,var(--acc) 55%,transparent) inset,0 0 14px color-mix(in srgb,var(--acc) 35%,transparent)}
.dept-blurb[style*="--acc"]{border-left:3px solid var(--acc);padding-left:8px}
.dept-blurb b{color:var(--acc)}
.sh-groups{display:flex;flex-direction:column;gap:8px;margin:8px 0 4px;padding:8px;border-radius:12px;border:1px solid color-mix(in srgb,var(--acc) 30%,transparent);background:color-mix(in srgb,var(--acc) 7%,transparent)}
.sh-group{display:flex;flex-direction:column;gap:4px}
.sh-lab{font-size:.74rem;letter-spacing:.06em;text-transform:uppercase;color:var(--acc);opacity:.9}
.sh-group .choices.tabs{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));margin:0}
.sh-group .choices.tabs>.c{max-width:none;width:100%;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sh-group .choices.tabs>.c.on{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset}
@media (max-width:700px){
  .depts.by-house{grid-template-columns:repeat(3,minmax(0,1fr))}
  .depts.by-house .dept{min-height:52px;padding:6px 4px}.depts.by-house .dept b{font-size:.8em}
  .sh-group .choices.tabs{grid-template-columns:repeat(2,minmax(0,1fr))}
  .sh-group .choices.tabs{grid-auto-rows:1fr}
  .sh-group .choices.tabs>.c{font-size:.78rem;padding:2px 6px;white-space:normal;text-overflow:clip;line-height:1.1;height:100%}
}
html.fulldive .depts.by-house .dept.on b{text-shadow:0 0 10px var(--acc)}
html.fulldive .depts.by-house .dept:hover{box-shadow:0 0 14px color-mix(in srgb,var(--acc) 45%,transparent)}
html.lite .depts.by-house .dept,html.lite .sh-groups{transition:none;box-shadow:none}
html.lite .depts.by-house .dept:hover{transform:none}

/* ================= Lite: frame rate first ================= */
html.lite *,html.lite *::before,html.lite *::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
html.lite .pane{contain:layout paint}
html.lite .hm-card{content-visibility:auto;contain-intrinsic-size:auto 88px;transform:none!important;transition:border-color .15s}
html.lite .hm-tab:hover{transform:none}
html.lite .choices .c,html.lite .talkbar .c.main{animation:none!important}
html.lite .hm-magnet{transform:none!important}
html.lite .c{transition:border-color .12s}
html.lite .menu-open .head-btns{animation:none}
/* animated filters and shadows repaint every frame on a phone GPU: hold them still, keep the look */
html.lite .o-nail{animation:none!important;filter:drop-shadow(0 0 2px #FF4FB3)}
html.lite .orb{animation:none}
html.lite .vx-rise:nth-child(3n+1),html.lite .vx-tw:nth-child(3n+1){display:none}
html.lite .sc-dust i:nth-child(3n),html.lite .gm-mote:nth-child(3n){display:none}

/* ================= Full dive: desktop, richly animated ================= */
html.fulldive .pane{transition:transform .5s cubic-bezier(.2,.8,.2,1);transform:perspective(1400px) rotateX(calc(var(--fd-y,0) * -2.2deg)) rotateY(calc(var(--fd-x,0) * 2.6deg));will-change:transform}
html.fulldive .fd-sheen{position:absolute;inset:0;pointer-events:none;z-index:5;border-radius:inherit;overflow:hidden}
html.fulldive .fd-sheen::before{content:"";position:absolute;top:-20%;bottom:-20%;width:28%;left:-40%;
  background:linear-gradient(100deg,transparent,rgba(250,222,140,.10) 40%,rgba(255,255,255,.16) 50%,rgba(102,224,200,.08) 60%,transparent);
  transform:skewX(-12deg);animation:fd-sweep 9s ease-in-out infinite}
html.fulldive .table-pane .fd-sheen::before{animation-delay:4.5s}
@keyframes fd-sweep{0%,62%{left:-40%}100%{left:130%}}
html.fulldive .pane::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;z-index:4;
  background:radial-gradient(40% 35% at calc(50% + var(--fd-x,0) * 60%) calc(40% + var(--fd-y,0) * 60%),rgba(250,222,140,.10),transparent 70%)}
html.fulldive .box{animation:fd-breathe 7s ease-in-out infinite}
@keyframes fd-breathe{0%,100%{box-shadow:0 0 0 rgba(226,176,74,0),inset 0 0 0 rgba(0,0,0,0)}50%{box-shadow:0 0 26px rgba(226,176,74,.28),inset 0 0 30px rgba(46,30,104,.35)}}
html.fulldive .c.main{background-image:linear-gradient(110deg,transparent 35%,rgba(255,248,220,.55) 50%,transparent 65%);background-size:250% 100%;background-repeat:no-repeat;animation:fd-shine 4.5s ease-in-out infinite}
html.fulldive .talkbar .c.main{animation:fd-shine 4.5s ease-in-out infinite,nudge 1.6s ease-in-out 1s infinite}
@keyframes fd-shine{0%,55%{background-position:120% 0}100%{background-position:-120% 0}}
html.fulldive .c:hover:not(:disabled){transform:translateY(-2px);box-shadow:0 6px 16px rgba(0,0,0,.35),0 0 14px rgba(250,222,140,.35)}
html.fulldive .c:active:not(:disabled){transform:translateY(0) scale(.97)}
html.fulldive .hm-tab.on::after{content:"";position:absolute;left:10%;right:10%;bottom:-10px;height:12px;border-radius:50%;pointer-events:none;
  background:radial-gradient(closest-side,rgba(250,222,140,.55),transparent);animation:fd-spill 2.8s ease-in-out infinite}
@keyframes fd-spill{50%{opacity:.45;transform:scaleX(.8)}}
html.fulldive .hm-card:hover{box-shadow:0 10px 28px rgba(0,0,0,.45),0 0 22px rgba(102,224,200,.22)}
html.fulldive .bk-tab.on{box-shadow:0 -4px 14px rgba(0,0,0,.4),0 -2px 18px rgba(250,222,140,.35)}
.fd-sparks{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999}
@media (prefers-reduced-motion:reduce){html.fulldive .pane{transform:none}.fd-sparks,.fd-sheen{display:none}}
`;

{ const st = document.createElement("style"); st.id = "polish-style"; st.textContent = CSS; document.head.append(st); }

// ---- Full dive effects ----
let fd = null;
function startFullDive() {
  if (fd || reduced) return; root.classList.add("fulldive");
  const stage = document.getElementById("stage");
  for (const p of document.querySelectorAll(".oracle-pane,.table-pane")) if (!p.querySelector(":scope>.fd-sheen")) p.insertAdjacentHTML("beforeend", '<div class="fd-sheen" aria-hidden="true"></div>');
  const cv = document.createElement("canvas"); cv.className = "fd-sparks"; cv.setAttribute("aria-hidden", "true"); document.body.append(cv);
  const g = cv.getContext("2d"), dpr = Math.min(devicePixelRatio || 1, 2), sparks = [], COL = ["#FADE8C", "#E2B04A", "#66E0C8", "#FF4FB3", "#ECE6FA"];
  const size = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }; size();
  let raf = 0, tx = 0, ty = 0, cx = 0, cy = 0, last = 0;
  const add = (x, y, n, speed, life) => { for (let i = 0; i < n && sparks.length < 260; i++) { const a = Math.random() * 6.283, s = speed * (0.3 + Math.random());
    sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.2, t: 0, life: life * (0.6 + Math.random() * 0.6), r: 0.8 + Math.random() * 2, c: COL[(Math.random() * COL.length) | 0] }); } wake(); };
  const tick = (now) => {
    const dt = Math.min(48, now - (last || now)) / 16.7; last = now;
    cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
    if (stage) { stage.style.setProperty("--fd-x", cx.toFixed(3)); stage.style.setProperty("--fd-y", cy.toFixed(3)); }
    g.clearRect(0, 0, cv.width, cv.height); g.globalCompositeOperation = "lighter";
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.t += dt * 16.7; if (s.t >= s.life) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.04 * dt; s.vx *= 0.985; const k = 1 - s.t / s.life;
      g.globalAlpha = k; g.fillStyle = s.c; g.beginPath(); g.arc(s.x * dpr, s.y * dpr, s.r * dpr * (0.5 + k), 0, 6.283); g.fill(); }
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    if (sparks.length || Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) raf = requestAnimationFrame(tick); else { raf = 0; last = 0; }
  };
  const wake = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(tick); };
  const move = (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; if (e.pointerType === "mouse" && Math.random() < 0.55) add(e.clientX, e.clientY, 1, 0.9, 520); wake(); };
  const down = (e) => { if (e.target.closest && e.target.closest(".c,.hm-tab,.hm-card,.bk-tab,.seg button,button")) add(e.clientX, e.clientY, 22, 3.2, 700); };
  const leave = () => { tx = 0; ty = 0; wake(); };
  addEventListener("pointermove", move, { passive: true }); addEventListener("pointerdown", down, { passive: true });
  document.addEventListener("pointerleave", leave); addEventListener("resize", size);
  fd = { stop() { cancelAnimationFrame(raf); removeEventListener("pointermove", move); removeEventListener("pointerdown", down); document.removeEventListener("pointerleave", leave);
    removeEventListener("resize", size); cv.remove(); document.querySelectorAll(".fd-sheen").forEach((x) => x.remove()); stage?.style.removeProperty("--fd-x"); stage?.style.removeProperty("--fd-y");
    root.classList.remove("fulldive"); fd = null; } };
}

/** Switch modes now (no reload). The starfield's density follows on the next visit. */
export function setMode(lite) {
  try { localStorage.setItem(MODE_KEY, lite ? "1" : "0"); } catch { /* private mode: this visit only */ }
  root.classList.toggle("lite", lite);
  if (lite) fd?.stop(); else startFullDive();
  paintMotion();
}
export const isLite = () => root.classList.contains("lite");

// The motion switch in "Your things", under the sound controls.
function paintMotion() {
  const host = document.getElementById("hm-p-things"); if (!host) return;
  let el = document.getElementById("hm-motion");
  if (!el) { el = document.createElement("div"); el.id = "hm-motion"; el.className = "hm-motion"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Motion"); host.append(el); }
  const lite = isLite();
  el.innerHTML = `<span class="hm-motion-l">🎞️ Motion</span><span class="seg"><button type="button" data-mode="full" class="${lite ? "" : "on"}" aria-pressed="${!lite}">✨ Full dive</button><button type="button" data-mode="lite" class="${lite ? "on" : ""}" aria-pressed="${lite}">⚡ Lite</button></span><small>${lite ? "Lite: smooth frame rate first, for phones and older machines." : "Full dive: every effect on, for desktop."}</small>`;
  el.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => setMode(b.dataset.mode === "lite")));
}
const ui = document.getElementById("ui");
if (ui) new MutationObserver(paintMotion).observe(ui, { childList: true });

if (!LITE) startFullDive();
