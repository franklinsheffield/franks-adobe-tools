// Puppet Lab control window: camera, microphone or video -> pose -> the stage here and every open output page.
import { Viewer, isSoft } from "/src/viewer.js";
import { EXPRESSIONS } from "/src/animator.js";
import { createFaceTracker, openCamera } from "/src/face/camera.mjs";
import { createMicTracker, openMic } from "/src/face/mic.mjs";
import { NEUTRAL } from "/src/face/mapping.mjs";
import { createMaker } from "/renderer/maker.js";
import { createStudio } from "/renderer/studio.js";
import { createClips } from "/renderer/clips.js";

const $ = (id) => document.getElementById(id), video = $("cam-view"), viewer = new Viewer($("view"), $("view3d"));
const S = { src: null, pose: null, mode: "face", expr: null, face: null, mic: null, stream: null, file: null, fps: 0, run: 0, take: null, puppets: [], id: null, rev: 0 };
const store = (k, v) => { try { return v === undefined ? localStorage.getItem("puppet." + k) : localStorage.setItem("puppet." + k, v); } catch { return null; } };
let led_ = { state: "", text: "READY" };
const tell = () => window.lab?.state({ source: S.src, live: led_.state === "ok", light: led_.text, text: $("status").textContent, puppet: S.id, puppets: S.puppets.map(({ id, name }) => ({ id, name })), expression: S.expr, expressions: Object.entries(EXPRESSIONS).map(([id, x]) => ({ id, label: x.label })) });
const led = (state, text) => { led_ = { state, text }; $("led").className = "led " + state; $("ledtxt").textContent = text; tell(); }, say = (t) => { $("status").textContent = t; tell(); };

// the puppets: ready-made ones and your own. The open output pages follow the one picked here.
const answer = (r) => { if (r?.error) throw new Error(r.error); return r?.ok; };
let puppet, wanted = null;
async function choose(id, quiet = false) {
  const p = S.puppets.find((x) => x.id === id); if (!p) return false; wanted = id;
  try {
    if (p.soft && !viewer.view.soft) say(`Sewing ${p.name}...`); if (!(await viewer.load(`/puppets/${id}/`)) || wanted !== id) return false;
    puppet = viewer.puppet; S.id = id; S.rev = p.rev; store("puppet", id); shelf(); publish(); if (!quiet) say(`${p.name} is on.`); else if ($("status").textContent.startsWith("Sewing")) say("Pick Camera or Voice to start."); else tell(); return true;
  } catch (e) { say(`${p.name} could not be opened: ${e.message}.`); return false; }
}
function shelf() {
  const tile = (p) => { const b = document.createElement("button"), i = new Image(), t = document.createElement("span"); i.src = `/puppets/${p.id}/thumb.png?${p.rev}`; i.alt = ""; t.textContent = p.name; b.append(i, t); b.dataset.id = p.id; b.title = p.name; b.classList.toggle("on", p.id === S.id); b.setAttribute("aria-pressed", p.id === S.id); b.onclick = () => choose(p.id); return b; };
  const rows = [["Yours", (p) => p.own], ["Puppets", (p) => p.kind === "puppet"], ["Creatures", (p) => p.kind === "creature"], ["Cute", (p) => p.kind === "cute"], ["Drawn", () => true]], left = [...S.puppets];
  $("puppets").replaceChildren(...rows.flatMap(([title, mine]) => { const some = left.filter(mine); for (const p of some) left.splice(left.indexOf(p), 1); const h = document.createElement("h3"); h.textContent = title; return some.length ? [h, ...some.map(tile)] : []; }));
  const own = !!S.puppets.find((p) => p.id === S.id)?.own; const soft = isSoft(puppet?.rig); $("edit").disabled = !soft && (!own || !puppet?.rig.marks); $("edit").textContent = soft && !own ? "Copy" : "Edit"; $("clipBtn").disabled = !soft; $("remove").disabled = $("share").disabled = !own; $("remove").textContent = "Remove"; armed = false;
}
let armed = false;
const refresh = async () => { S.puppets = answer(await window.lab?.puppets()) || [{ id: "oracle", name: "The Oracle", own: false, rev: 0 }]; };
const fit = () => { const r = $("screen").getBoundingClientRect(); viewer.size(Math.round(r.width * devicePixelRatio), Math.round(r.height * devicePixelRatio)); };
new ResizeObserver(fit).observe($("screen")); fit();
let last = performance.now();
(function loop(now) { if (!document.body.classList.contains("making")) viewer.draw((now - last) / 1000, S.pose, { mode: S.mode, expression: S.expr }); last = now; requestAnimationFrame(loop); })(last);

const settings = () => ({ mirror: $("mirror").checked, gain: { head: $("gHead").value / 100, mouth: $("gMouth").value / 100, blink: $("gBlink").value / 100 } });
const round = (p) => p && Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
const publish = () => window.lab?.send({ p: round(S.pose), m: S.mode, e: S.expr, u: S.id, r: S.rev });

let faceLoad = null;
const loadFace = () => (faceLoad ??= (async () => (S.face = await createFaceTracker({ vision: await import("/renderer/vendor/mediapipe/vision_bundle.mjs"), wasm: "/renderer/vendor/mediapipe/wasm", model: "/models/face_landmarker.task", ...settings() })))().catch((e) => { faceLoad = null; throw e; }));
async function faceTracker() {
  if (S.face) return S.face;
  led("busy", "BUSY"); say("Loading the face tracker..."); return loadFace();
}
function stop(text = "Stopped. The character idles by itself.") {
  S.run++; S.stream?.getTracks().forEach((t) => t.stop()); S.mic?.close(); S.stream = S.mic = null; S.src = null; S.pose = null; S.mode = "face";
  video.pause(); video.srcObject = null; video.removeAttribute("src"); video.load(); if (S.file) URL.revokeObjectURL(S.file); S.file = null;
  video.className = ""; $("info").textContent = ""; led("", "READY"); say(text); mark(); publish();
}
const mark = () => document.querySelectorAll("#sources button").forEach((b) => { b.classList.toggle("on", b.dataset.src === S.src); b.setAttribute("aria-pressed", b.dataset.src === S.src); });
const why = (e, what) => (e.name === "NotAllowedError" ? `The ${what} is blocked. Allow Puppet Lab in System Settings > Privacy & Security, then try again.` : e.name === "NotFoundError" ? `No ${what} found. Plug one in and try again.` : e.name === "NotReadableError" ? `The ${what} is in use by another app. Close it there, then try again.` : `Could not start the ${what}: ${e.message}`);

async function start(src, blob) {
  stop(""); const run = S.run, what = src === "voice" ? "microphone" : src === "camera" ? "camera" : "video"; S.src = src; mark();
  try {
    if (src === "voice") {
      if (window.lab && !(await window.lab.ask("mic"))) throw Object.assign(new Error(), { name: "NotAllowedError" });
      const stream = await openMic($("mic").value); if (run !== S.run) return stream.getTracks().forEach((t) => t.stop());
      S.mode = "voice"; S.mic = createMicTracker(stream); led("ok", "LIVE"); say("Talk: your voice moves the mouth."); listDevices(); return voiceLoop(run);
    }
    if (src === "camera") {
      if (window.lab && !(await window.lab.ask("camera"))) throw Object.assign(new Error(), { name: "NotAllowedError" });
      const stream = await openCamera($("cam").value); if (run !== S.run) return stream.getTracks().forEach((t) => t.stop());
      S.stream = stream; video.srcObject = stream; listDevices();
    } else { S.file = URL.createObjectURL(blob); video.src = S.file; video.loop = true; }
    video.classList.add("on"); video.classList.toggle("flip", $("mirror").checked); await video.play();
    const face = await faceTracker(); if (run !== S.run) return;
    face.tracker.reset(); Object.assign(face.tracker.opts, settings());
    S.mode = "face"; led("ok", "LIVE"); say("Look at the camera with a relaxed face for a second."); faceLoop(run);
  } catch (e) { if (run === S.run) { stop(why(e, what)); led("err", "ERROR"); } }
}
// timers, not animation frames: tracking must carry on while OBS covers this window
function faceLoop(run) {
  let seen = -1, n = 0, since = performance.now(), lost = 0;
  const tick = () => {
    if (run !== S.run) return; const t0 = performance.now();
    if (video.readyState >= 2 && video.currentTime !== seen) {
      seen = video.currentTime; n++; let r; try { r = S.face.read(video, t0); } catch (e) { stop("Tracking stopped: " + e.message); led("err", "ERROR"); return; }
      S.pose = r.pose; if (S.take) S.take.push({ t: Math.round(seen * 1000), raw: r.raw && round(r.raw), pose: round(r.pose) });
      if (r.pose) { if (lost) { lost = 0; led("ok", "LIVE"); say("Tracking your face."); } if (S.face.tracker.rest && $("status").textContent.startsWith("Look at")) say("Tracking your face."); } else if (!lost) { lost = t0; led("busy", "NO FACE"); say("No face in the picture. Move into view or add light."); }
      publish();
      if (t0 - since > 1000) { $("info").textContent = `${Math.round((n * 1000) / (t0 - since))} fps / ${S.face.delegate} / ${Math.round(performance.now() - t0)} ms`; n = 0; since = t0; }
    }
    setTimeout(tick, Math.max(0, 8 - (performance.now() - t0)));
  }; tick();
}
function voiceLoop(run) {
  const tick = () => { if (run !== S.run) return; const v = S.mic.read(), g = settings().gain.mouth; S.pose = { ...NEUTRAL, jaw: Math.min(1, v.jaw * g), wide: v.wide, round: v.round }; publish(); setTimeout(tick, 16); }; tick();
}

async function listDevices() {
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  for (const [id, kind] of [["cam", "videoinput"], ["mic", "audioinput"]]) {
    const sel = $(id), want = sel.value || store(id) || ""; sel.replaceChildren(new Option("Default", ""), ...all.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== "default").map((d) => new Option(d.label || kind, d.deviceId)));
    sel.value = [...sel.options].some((o) => o.value === want) ? want : "";
  }
}
listDevices(); navigator.mediaDevices.addEventListener("devicechange", listDevices);
$("cam").onchange = () => { store("cam", $("cam").value); if (S.src === "camera") start("camera"); }; $("mic").onchange = () => { store("mic", $("mic").value); if (S.src === "voice") start("voice"); };
$("sources").onclick = (e) => { const s = e.target.dataset.src; if (s === "video") $("file").click(); else if (s) start(s); };
$("file").onchange = () => { const f = $("file").files[0]; $("file").value = ""; if (f) start("video", f); };
$("stop").onclick = () => stop();
const neutral = () => { if (S.face && S.mode === "face" && S.src) { S.face.tracker.recentre(); say("Look at the camera with a relaxed face for a second."); } else say("Start the camera first."); };
$("neutral").onclick = neutral;
for (const id of ["gHead", "gMouth", "gBlink"]) { const r = $(id), out = r.parentElement.querySelector("output"), show = () => { out.textContent = r.value + "%"; if (S.face) Object.assign(S.face.tracker.opts, settings()); }; r.value = store(id) || r.value; r.oninput = () => { store(id, r.value); show(); }; r.addEventListener("wheel", () => r.blur(), { passive: true }); show(); }
$("mirror").checked = store("mirror") !== "0"; $("mirror").onchange = () => { store("mirror", $("mirror").checked ? "1" : "0"); video.classList.toggle("flip", $("mirror").checked); if (S.face) Object.assign(S.face.tracker.opts, settings()); };

const setFace = (id) => { S.expr = S.expr === id ? null : id; document.querySelectorAll("#faces button").forEach((b) => { b.classList.toggle("on", b.dataset.id === S.expr); b.setAttribute("aria-pressed", b.dataset.id === S.expr); }); publish(); tell(); };
Object.entries(EXPRESSIONS).forEach(([id, x], i) => { const b = document.createElement("button"); b.dataset.id = id; b.textContent = `${i + 1} ${x.label}`; b.dataset.help = `${x.label}: press ${i + 1} to turn it on, again to turn it off.`; b.onclick = () => setFace(id); $("faces").append(b); });
addEventListener("keydown", (e) => { if (document.body.classList.contains("making") || /^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== "range" || e.metaKey || e.ctrlKey || e.altKey) return; const id = Object.keys(EXPRESSIONS)[Number(e.key) - 1]; if (id) setFace(id); });

// Cast Spells' Host dock presses the same buttons from its own window
window.lab?.onCommand((c) => {
  if (c.do === "source") { if (c.value === "stop") stop(); else if (c.value !== S.src) start(c.value); }
  else if (c.do === "expression") { if (c.value === null ? S.expr : c.value in EXPRESSIONS && c.value !== S.expr) setFace(c.value === null ? S.expr : c.value); }
  else if (c.do === "puppet") { if (c.value !== S.id) choose(c.value); }
  else if (c.do === "neutral") neutral();
});

const livePose = () => (S.src && S.mode === "face" && S.pose ? { ...S.pose } : null);
const saved = async (id) => { await refresh(); if (await choose(id, true)) say(`${S.puppets.find((p) => p.id === id).name} is ready.`); $("puppets").querySelector(".on")?.scrollIntoView({ block: "nearest" }); };
const studio = createStudio({ lab: window.lab, livePose, saved }), clips = createClips({ lab: window.lab, design: () => puppet.rig, stopLive: () => { if (S.src) stop(); }, say });
const maker = createMaker({
  lab: window.lab, livePose, saved,
  dropped: (files) => { if (clips.isOpen()) { if (files[0].type.startsWith("image/")) clips.behind(files[0]); else clips.take(files[0], files[0].name); } else if (studio.isOpen()) studio.takePicture(files[0]); else return false; return true; },
  findFace: async (picture) => (await loadFace()).points(picture),
});
$("new").onclick = () => studio.open(isSoft(puppet?.rig) ? { ...puppet.rig, picture: "" } : undefined); $("add").onclick = () => maker.open(); $("clipBtn").onclick = () => clips.open();
$("edit").onclick = () => (isSoft(puppet.rig) ? studio.open(puppet.rig, S.puppets.find((p) => p.id === S.id).own ? S.id : undefined) : maker.edit(S.id, puppet));
$("share").onclick = async () => { try { const name = answer(await window.lab.sharePuppet(S.id)); if (name) say(`Saved ${name}. Send it to anyone with Puppet Lab.`); } catch (e) { say(e.message); } };
$("remove").onclick = async () => { // the second press does it
  if (!armed) { armed = true; $("remove").textContent = "Sure?"; setTimeout(() => { if (armed) { armed = false; $("remove").textContent = "Remove"; } }, 4000); return; }
  const p = S.puppets.find((x) => x.id === S.id); try { answer(await window.lab.removePuppet(p.id)); await refresh(); await choose(S.puppets[0].id, true); say(`${p.name} is in the Trash.`); } catch (e) { say(e.message); }
};
await refresh(); if (!(await choose(store("puppet"), true))) await choose(S.puppets[0].id, true);
tell();

$("copy").onclick = async () => { await window.lab?.copy(); say("Address copied. Paste it into a Browser source."); };
const poll = async () => { const i = await window.lab?.info(); $("url").textContent = i ? i.url : location.origin + "/output"; if (i) $("viewers").textContent = i.viewers ? `Open in ${i.viewers} place${i.viewers > 1 ? "s" : ""}` : "Not open anywhere yet"; }; poll(); setInterval(poll, 2000);
setInterval(() => { if (!S.src) publish(); }, 300); // keeps expressions working on the output while nothing is tracked

// hover help: a short hint, off with the Assistance switch
let helpT; const help = $("help"); $("assist").checked = store("assist") !== "0"; $("assist").onchange = () => { store("assist", $("assist").checked ? "1" : "0"); help.hidden = true; };
document.addEventListener("mouseover", (e) => { clearTimeout(helpT); help.hidden = true; const el = e.target.closest?.("[data-help]"); if (!el || !$("assist").checked) return; helpT = setTimeout(() => { help.textContent = el.dataset.help; help.hidden = false; const r = el.getBoundingClientRect(), h = help.getBoundingClientRect(); help.style.left = Math.min(innerWidth - h.width - 8, Math.max(8, r.left)) + "px"; help.style.top = (r.bottom + h.height + 12 > innerHeight ? r.top - h.height - 6 : r.bottom + 6) + "px"; }, 600); });

/** How fast this computer draws each soft puppet at the output's size, and how long a clip takes to save. Needs no visible window. */
async function speed(voice) {
  document.body.classList.add("making"); const { SoftView } = await import("/src/soft/view.js"), { Animator } = await import("/src/animator.js"), { RIG } = await import("/src/soft/pose.js"), c = document.createElement("canvas"), v = new SoftView(c), gl = v.stage.renderer.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info"), out = { card: x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL), draw: {} }, px = new Uint8Array(4), soft = /swiftshader|llvmpipe/i.test(out.card), n = soft ? 4 : 40; c.width = 1080; c.height = 1010;
  for (const p of S.puppets.filter((q) => q.soft)) { const d = await (await fetch(`/puppets/${p.id}/puppet.json`)).json(), t0 = performance.now(); await v.load(d); const made = performance.now() - t0, a = new Animator(RIG), ms = []; for (let i = 0; i < n; i++) { const t = performance.now(); v.last = 0; v.draw(a.step(1 / 60, { ...NEUTRAL, yaw: i, jaw: 0.5 })); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms.push(performance.now() - t); } ms.sort((p, q) => p - q); out.draw[p.id] = { strands: v.puppet.count, make: Math.round(made), typical: +ms[n >> 1].toFixed(1), slowest: +ms[n - 1].toFixed(1) }; }
  v.dispose(); if (soft) Object.assign(clips.state, { size: [270, 480], detail: 0.12 }); // no graphics card: only check that it works
  await clips.take(new Blob([voice]), "speed"); const t1 = performance.now(), file = await clips.save(); return { ...out, clip: { file, seconds: +((performance.now() - t1) / 1000).toFixed(1), of: clips.state.film?.length, made: clips.state.made, says: $("clMsg").textContent } };
}
window.__pl = {
  maker, studio, clips, viewer, choose, S,
  async selftest({ seconds, video: b64, source, bench }) {
    if (bench) return speed(Uint8Array.from(atob(bench), (c) => c.charCodeAt(0)));
    if (b64) { S.take = []; await start("video", new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])); } else if (source) { if (source === "camera") S.take = []; await start(source); }
    let jaw = 0; const until = performance.now() + seconds * 1000; while (performance.now() < until) { jaw = Math.max(jaw, S.pose?.jaw || 0); await new Promise((r) => setTimeout(r, 30)); }
    return { src: S.src, status: $("status").textContent, info: $("info").textContent, pose: S.pose, maxJaw: jaw, delegate: S.face?.delegate, take: S.take };
  },
};
