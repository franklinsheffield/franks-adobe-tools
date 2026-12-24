// Pixel Scape app: the motion timeline (0.17). The film itself is plain data in the scene (engine/motion.js); this file plays it,
// draws the timeline under the view, turns edits into keys and builds the Inspector's Motion tab.
//   Moving something that already has keys adds a key at the playhead. With REC on, everything you change does.
//   Looking around never changes the film unless REC is on, so the camera can be moved freely while you work.
const req = window.require;
const MO = req("../engine/motion.js"), ED = req("../engine/editor.js");
const MOOD = req("../engine/mood.js"), MUSIC = req("../engine/music.js"), SKIES = req("../engine/scene.js").SKIES;
const { el, clear } = req("../engine/kit/ui.js");

const NAMES = 150, PADX = 10, ROW = 18, RULER = 20, HIT = 7;
const clock = (t) => { const s = Math.max(0, t), m = Math.floor(s / 60); return (m ? m + ":" + String(Math.floor(s % 60)).padStart(2, "0") : String(Math.floor(s))) + "." + String(Math.floor((s % 1) * 100 + 1e-6)).padStart(2, "0"); };

/* h = { st, vp, mount, btn, hasSel, select(o), commit(), sync(), refresh(), before() -> the scene at the last undo step, say(text, err), busy() } */
export function createMotion(h) {
  const st = h.st, sc = () => st.scene, m = () => st.scene.motion || null;
  let t = 0, playing = false, rec = false, free = true, open = false, picked = [], drag = null, raf = 0, viewT = null, quiet = false, cueT = null;   // cueT = when the picked mood starts
  let api = null; const unfolded = new Set(), hooks = [];   // hooks: fn(scene, t) before every drawn frame (physics, character moves)

  // ---- time
  const place = () => { if (m()) MO.pose(sc(), t); hooks.forEach((f) => f(sc(), t)); h.vp.world.waveT = t; h.sync(); };
  let later = null; const refreshSoon = () => { if (!later) later = setTimeout(() => { later = null; h.refresh(); }, 120); };
  function seek(v, exact) { h.leave && h.leave(); const M = m() || MO.blank(); t = exact ? Math.max(0, Math.min(M.dur, v)) : MO.snapT(M, v); free = !MO.track(m(), "cam", "yaw"); place(); draw(); refreshSoon(); }
  function play() {
    if (playing || h.busy()) return; h.leave && h.leave(); if (MO.alive(sc())) MO.ensure(sc()); if (!m() || !MO.moves(sc())) { h.say("Nothing moves yet. Pick a camera move in the Motion card, or press REC, move the playhead and move something.", true); return; }
    const go = h.ready ? h.ready() : true; if (go !== true) { go.then((ok) => { if (ok) play(); }); return; }   // physics works itself out first
    if (t >= m().dur - 1e-3) t = 0; playing = true; free = !MO.track(m(), "cam", "yaw"); if (api.onPlay) api.onPlay(t); let from = performance.now() - t * 1000; label();
    const step = (now) => {
      if (!playing) return; const M = m(); if (!M || h.busy()) { stop(); return; }
      let v = (now - from) / 1000; if (v >= M.dur) { if (M.loop) { v %= M.dur; from = now - v * 1000; if (api.onPlay) api.onPlay(v); } else { t = M.dur; stop(); return; } }
      t = Math.max(0, v); place(); head(); raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  function stop() { if (!playing) return; playing = false; cancelAnimationFrame(raf); if (api.onStop) api.onStop(); label(); seek(t); }
  const toggle = () => (playing ? stop() : play());
  const jump = (dir) => { stop(); const T = [0, ...(m() ? MO.keyTimes(m()) : []), m() ? m().dur : 5], n = dir > 0 ? T.find((q) => q > t + 1e-3) : T.filter((q) => q < t - 1e-3).pop(); if (n != null) seek(n); };
  const frame = (d) => { stop(); seek(t + d / (m() ? m().fps : 30)); };
  // what the view should show when it isn't simply the scene's camera
  function camera() { if (!m()) return null; if (playing || !free) return MO.cameraAt(sc(), t, false); return m().look ? MO.cameraAt(sc(), t, true) : null; }

  // ---- edits -> keys (called by the app just before every undo step)
  function record() {
    if (quiet) return; MO.prune(sc()); let n = 0;
    if (rec) { const was = h.before(); if (was) n = MO.recordAll(MO.sceneAt(was, t), sc(), t); } else if (m()) n = MO.record(sc(), t);
    if (n) h.say((n === 1 ? "Key" : n + " keys") + " set at " + clock(t) + " s");
  }
  const act = (fn, msg) => { quiet = true; try { fn(); h.commit(); } finally { quiet = false; } if (msg) h.say(msg); place(); draw(); h.refresh(); };
  // an edit that leaves the view where the user put it (the camera path)
  function edit(fn, msg) { quiet = true; try { fn(); h.commit(); } finally { quiet = false; } if (msg) h.say(msg); MO.pose(sc(), t, true); draw(); h.sync(); h.refresh(); }
  // the user moved the camera (not the film)
  function viewed() { if (playing) stop(); free = true; if (!rec) return; clearTimeout(viewT); viewT = setTimeout(() => { if (rec) act(() => camKeys(), "Camera key at " + clock(t) + " s"); free = false; }, 250); }
  function camKeys() { const M = MO.ensure(sc()); if (!MO.track(M, "cam", "yaw") && t > 1e-3 && rec) { const was = h.before(); if (was) { const now = Object.assign({}, sc().cam); Object.assign(sc().cam, was.cam); MO.keyCamera(sc(), 0); Object.assign(sc().cam, now); } } MO.keyCamera(sc(), t); free = false; }

  const LOOK = ["hue", "refl", "pcol", "pmet", "prough", "pglass", "pcoat", "pglow", "ptrans", "furLen", "furCurl", "furLie", "furSway"], LIGHT = ["pow", "col", "range", "ry", "tilt", "cone"];
  const SETS = { position: ["x", "y", "z"], turn: ["rx", "ry", "rz"], size: ["s", "sx", "sy", "sz"], look: LOOK, light: LIGHT };
  function key(what) {
    if (what === "camera") return act(camKeys, "Camera key at " + clock(t) + " s");
    if (what === "sky") return act(() => { const M = MO.ensure(sc()); for (const p of ["sunAz", "sunAlt", "sunPow", "haze", "fog", "clouds", "waterLvl", "waveH"].concat(["rain", "snow", "wet", "snowOn"].filter((q) => sc()[q] > 0 || MO.track(M, "scene", q)))) if (typeof sc()[p] === "number") MO.setKey(M, "scene", p, t, sc()[p]); }, "Sky and water key at " + clock(t) + " s");
    if (!h.hasSel()) { h.say("Select an object first.", true); return; } const o = st.sel; let n = 0;
    act(() => { const M = MO.ensure(sc()); for (const p of SETS[what]) { const pi = MO.info(o.id, p), d = /^r[xyz]$/.test(p) ? 0 : /^s[xyz]$/.test(p) ? 1 : null, v = o[p] == null ? d : o[p]; if (pi && v != null && (pi.col ? /^#[0-9a-f]{6}$/i.test(v) : Number.isFinite(v))) { MO.setKey(M, o.id, p, t, v); n++; } } }, what[0].toUpperCase() + what.slice(1) + " key at " + clock(t) + " s");
  }
  const camMove = (name) => { stop(); t = 0; act(() => { if (m() && MO.track(m(), "cam", "yaw")) MO.pose(sc(), 0); MO.cameraMove(sc(), name, { amount: st.view.moveAmt }); }, name + ": " + MO.CAM_MOVES[name].help.toLowerCase() + ". Playing..."); show(true); play(); };
  const sunMove = (name) => { stop(); t = 0; act(() => MO.sunMove(sc(), name), name + " over the whole film"); show(true); play(); };
  function clip(name) { if (!h.hasSel()) { h.say("Select an object first.", true); return; } const o = st.sel, at = t; stop(); act(() => { const c = MO.CLIPS[name], left = Math.max(1, Math.floor(((m() ? m().dur : 5) - at) / c.dur + 1e-6)); MO.applyClip(sc(), o.id, c, { at, amount: st.view.moveAmt, times: /in$/.test(name) ? 1 : left }); }, name + " on " + ED.label(o).toLowerCase()); show(true); play(); }
  const follow = () => { const M = MO.ensure(sc()), id = h.hasSel() ? st.sel.id : 0; act(() => { M.look = M.look === id ? 0 : id; }, M.look === id || !id ? "The camera aims by itself again" : "The camera keeps aiming at " + ED.label(st.sel).toLowerCase()); };
  const clearCam = () => act(() => { if (m()) { m().tracks = m().tracks.filter((q) => q.on !== "cam"); m().look = 0; m().shake = 0; } picked = []; free = true; }, "Camera moves removed");
  const clearSel = () => { if (h.hasSel()) act(() => { MO.dropObject(m(), st.sel.id); picked = []; }, "Moves removed from " + ED.label(st.sel).toLowerCase()); };
  // ---- moods along the film: blocks in the timeline's first row
  const cue = () => (cueT == null || !m() || !m().moods ? null : m().moods.find((c) => Math.abs(c.t - cueT) < 1e-3) || null);
  function addMood(mood, at) { stop(); const v = at == null ? t : MO.snapT(MO.ensure(sc()), Math.max(0, Math.min(get("dur"), at))); let c = null; if (at != null) t = v; act(() => { c = MO.setMood(sc(), v, mood, 2); cueT = c.t; picked = []; }, (mood ? mood.name : "This look") + " starts at " + clock(v) + " s"); show(true); return c; }
  const dropCue = () => { const c = cue(); if (!c) return false; act(() => { MO.editMood(m(), c, null); cueT = null; }, c.name + " taken out of the film"); return true; };
  const removeKeys = () => { if (cue()) return dropCue(); if (!picked.length) return false; const n = picked.length; act(() => { picked.forEach((q) => MO.delKey(m(), q.tr, q.key)); picked = []; }, n + (n === 1 ? " key" : " keys") + " deleted"); return true; };

  // ---- the settings the Inspector's dials read and write
  const get = (k) => (m() || MO.blank())[k];
  const mot = {};
  for (const k of ["dur", "fps", "loop", "shake"]) Object.defineProperty(mot, k, { get: () => get(k), set: (v) => { MO.ensure(sc())[k] = k === "dur" ? Math.max(0.5, Math.min(MO.MAX_DUR, v)) : v; if (t > get("dur")) t = get("dur"); } });
  Object.defineProperty(mot, "fade", { get: () => { const c = cue(); return c ? c.fade : 2; }, set: (v) => { const c = cue(); if (c) MO.editMood(m(), c, { fade: Math.max(0, v) }); } });
  Object.defineProperty(mot, "ease", { get: () => (picked.length && !Array.isArray(picked[0].key.e) ? picked[0].key.e : "auto"), set: (v) => picked.forEach((q) => { q.key.e = v; }) });

  // ---- the timeline
  const time = el("span", { class: "mtime" }), playB = h.btn("Play", toggle, "Play or pause (Space)", "btn small mplay"), recB = h.btn("REC", () => { rec = !rec; recB.classList.toggle("rec", rec); h.say(rec ? "REC is on: whatever you change gets a key at the playhead, the camera too" : "REC is off"); }, "Everything you change gets a key"), openB = h.btn("Timeline", () => show(!open), "Show or hide the keys");
  const bar = el("div", { class: "mbar" }, [h.btn("|<", () => { stop(); seek(0); }, "Back to the start"), h.btn("<", () => jump(-1), "The key before"), playB, h.btn(">", () => jump(1), "The next key"), recB, time, h.btn("+ Camera key", () => key("camera"), "Remember this view at the playhead (K with nothing selected)"), openB]);
  const ruler = el("canvas", { class: "mruler" }), body = el("canvas", { class: "mbody" }), scroll = el("div", { class: "mscroll" }, [body]), empty = el("div", { class: "hint mempty", text: "No keys yet. Pick a camera move in the Motion card. Or press REC, drag the playhead and move something." });
  const panel = el("div", { class: "mpanel" }, [ruler, scroll, empty]); panel.style.display = "none"; h.mount.appendChild(bar); h.mount.appendChild(panel);
  const helpOn = (n, k, name) => h.help(n, { key: k, name, kind: "info" }); helpOn(ruler, "motion.ruler", "Playhead"); helpOn(body, "motion.keys", "Keys"); helpOn(time, "motion.time", "Time");
  function show(v) { open = v; h.mount.parentElement.classList.toggle("timeline", v); panel.style.display = v ? "" : "none"; openB.classList.toggle("on", v); draw(); }
  const label = () => { playB.textContent = playing ? "Pause" : "Play"; playB.classList.toggle("on", playing); };
  const word = (s) => s[0].toUpperCase() + s.slice(1);
  function rows() {
    const M = m(), out = []; if (!M) return out;
    const group = (on, name) => { const trs = M.tracks.filter((q) => q.on === on); if (!trs.length) return; out.push({ on, name, trs }); if (unfolded.has(on)) trs.forEach((tr) => out.push({ on, name: MO.info(on, tr.p).name, trs: [tr], sub: true })); };
    if (m().moods) out.push({ on: "moods", name: "Moods", trs: [], cues: m().moods }); if (m().music) out.push({ on: "music", name: "Music", trs: [], music: m().music }); group("cam", "Camera"); group("scene", "Sky and water"); sc().objs.forEach((o) => group(o.id, word(ED.label(o).toLowerCase()))); return out;
  }
  const width = () => Math.max(200, panel.clientWidth - 2), X = (q) => NAMES + PADX + q / (m() ? m().dur : 5) * (width() - NAMES - PADX * 2 - 8), T = (x) => (x - NAMES - PADX) / (width() - NAMES - PADX * 2 - 8) * (m() ? m().dur : 5);
  function sheet(c, H) { const d = window.devicePixelRatio || 1, W = width(); if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); c.style.width = W + "px"; c.style.height = H + "px"; } const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.font = "10px " + (getComputedStyle(panel).fontFamily || "sans-serif"); g.textBaseline = "middle"; return g; }
  const MINT = "#5effc8", isPicked = (k) => picked.some((q) => q.key === k);
  function diamond(g, x, y, on, r) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fillStyle = on ? "#fff" : MINT; g.fill(); if (on) { g.strokeStyle = MINT; g.lineWidth = 1.5; g.stroke(); } }
  function head() {   // the parts that change while playing
    const M = m() || MO.blank(); time.textContent = clock(t) + " / " + clock(M.dur) + " s"; if (!open) return;
    const W = width(), g = sheet(ruler, RULER), span = W - NAMES, step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => span * s / M.dur > 46) || 300;
    g.fillStyle = "rgba(255,255,255,0.55)"; g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 1; g.fillText("SECONDS", 8, RULER / 2);
    for (let q = 0; q <= M.dur + 1e-6; q += step) { const x = Math.round(X(q)) + 0.5; g.beginPath(); g.moveTo(x, RULER - 5); g.lineTo(x, RULER); g.stroke(); g.fillText(String(+q.toFixed(2)), x + 3, RULER / 2 - 1); }
    const x = X(t); g.fillStyle = MINT; g.beginPath(); g.moveTo(x - 5, 2); g.lineTo(x + 5, 2); g.lineTo(x + 5, 10); g.lineTo(x, RULER); g.lineTo(x - 5, 10); g.closePath(); g.fill();
    const R = rows(), H = Math.max(1, R.length * ROW), b = sheet(body, H); empty.style.display = R.length ? "none" : "";
    R.forEach((r, i) => {
      const y = i * ROW + ROW / 2, sel = h.hasSel() && st.sel.id === r.on; if (sel) { b.fillStyle = "rgba(94,255,200,0.10)"; b.fillRect(0, i * ROW, W, ROW); }
      b.fillStyle = "rgba(255,255,255,0.12)"; b.fillRect(0, (i + 1) * ROW - 1, W, 1); b.fillStyle = r.sub ? "rgba(255,255,255,0.6)" : sel ? MINT : "#fff";
      if (!r.sub && r.trs.length) b.fillText(unfolded.has(r.on) ? "\u25BE" : "\u25B8", 6, y); b.save(); b.beginPath(); b.rect(0, i * ROW, NAMES - 4, ROW); b.clip(); b.fillText(r.name, r.sub ? 30 : 18, y); b.restore();
      if (r.cues) moodBlocks(b, r.cues, y); if (r.music) { b.fillStyle = "rgba(94,255,200,0.55)"; for (let x = NAMES + PADX; x < W - PADX; x += 3) { const v = MUSIC.level(r.music, "Bass", T(x)) * 6 + MUSIC.level(r.music, "Treble", T(x)) * 2; b.fillRect(x, y - v, 2, Math.max(1, v * 2)); } }
      r.trs.forEach((tr) => { const a = tr.bake ? tr.bake.t0 : 0; if (tr.bake) { b.fillStyle = "rgba(94,255,200,0.35)"; const n = tr.bake.v.length / (tr.p === "quat" ? 4 : 1); b.fillRect(X(a), y - 3, Math.max(2, X(Math.min(M.dur, a + n / tr.bake.fps)) - X(a)), 6); } (tr.strips || []).forEach((q0) => { const q = drag && drag.strip === q0 ? Object.assign({}, q0, { start: q0.start + (drag.dt || 0) }) : q0; b.fillStyle = "rgba(94,255,200,0.35)"; b.fillRect(X(q.start), y - 5, X(Math.min(M.dur, q.start + q.length)) - X(q.start), 10); b.strokeStyle = MINT; b.lineWidth = 1; b.strokeRect(X(q.start) + 0.5, y - 5.5, X(Math.min(M.dur, q.start + q.length)) - X(q.start) - 1, 11);
        const w = X(Math.min(M.dur, q.start + q.length)) - X(q.start); if (w > 30 && api && api.stripName) { b.save(); b.beginPath(); b.rect(X(q.start), y - 6, w - 4, 12); b.clip(); b.fillStyle = "#fff"; b.fillText(api.stripName(q.clip, tr.on), X(q.start) + 5, y); b.restore(); } }); });
      const K = r.trs.flatMap((tr) => tr.k || []); if (K.length > 1) { b.fillStyle = "rgba(94,255,200,0.25)"; const A = K.map((k) => k.t); b.fillRect(X(Math.min(...A)), y - 1, X(Math.min(M.dur, Math.max(...A))) - X(Math.min(...A)), 2); }
      const seen = new Map(); K.forEach((k) => { const on = isPicked(k), q = k.t + (on && drag && drag.dt || 0); if (q <= M.dur + 1e-6) { const id = q.toFixed(3); seen.set(id, { q, on: on || (seen.get(id) || {}).on }); } }); seen.forEach((v) => diamond(b, X(v.q), y, v.on, r.sub ? 4 : 5));
    });
    b.fillStyle = MINT; b.fillRect(X(t) - 0.5, 0, 1, H);
  }
  // each mood in its own sky colours; the slope at its start is the fade
  function moodBlocks(b, cues, y) {
    const D = m().dur, at = (c) => c.t + (drag && drag.cue === c ? drag.dt || 0 : 0), list = cues.slice().sort((p, q) => at(p) - at(q));
    list.forEach((c, i) => {
      if (at(c) > D) return; const x0 = X(at(c)), x1 = X(i + 1 < list.length ? Math.min(D, at(list[i + 1])) : D), sky = MOOD.skyOf(c.set, SKIES), g = b.createLinearGradient(x0, 0, x1, 0), css = (v) => MOOD.hex(v), on = cue() === c || (drag && drag.cue === c), f = i ? Math.min(x1, X(Math.min(D, at(c) + c.fade))) : x0;
      g.addColorStop(0, css(sky.zen)); g.addColorStop(1, css(sky.hor)); b.fillStyle = g; b.beginPath(); b.moveTo(x0, y + 7); b.lineTo(f, y - 7); b.lineTo(x1 - 1, y - 7); b.lineTo(x1 - 1, y + 7); b.closePath(); b.fill(); b.strokeStyle = on ? "#fff" : "rgba(255,255,255,0.35)"; b.lineWidth = on ? 1.5 : 1; b.stroke();
      if (x1 - f > 24) { b.save(); b.beginPath(); b.rect(f, y - 7, x1 - f - 4, 14); b.clip(); b.fillStyle = "#fff"; b.shadowColor = "#000"; b.shadowBlur = 3; b.fillText(c.name, f + 5, y); b.restore(); }
    });
  }
  function draw() { picked = picked.filter((q) => m() && m().tracks.includes(q.tr) && q.tr.k && q.tr.k.includes(q.key)); head(); }
  const local = (e, c) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const scrub = (c) => { c.addEventListener("pointermove", (e) => { if (!drag) return; const p = local(e, c); if (drag.kind === "head") seek(T(p.x)); else if (drag.kind === "cue") { drag.moved = drag.moved || Math.abs(p.x - drag.x) > 3; if (drag.moved) { drag.dt = MO.snapT(m(), Math.max(0, Math.min(m().dur, drag.cue.t + T(p.x) - T(drag.x)))) - drag.cue.t; draw(); } } else if (drag.kind === "strip") { drag.moved = drag.moved || Math.abs(p.x - drag.x) > 3; if (drag.moved) { drag.dt = MO.snapT(m(), Math.max(0, Math.min(m().dur - 0.1, drag.strip.start + T(p.x) - T(drag.x)))) - drag.strip.start; draw(); } } else if (drag.kind === "keys") { drag.moved = drag.moved || Math.abs(p.x - drag.x) > 3; if (drag.moved) { const M = m(), lo = Math.min(...picked.map((q) => q.key.t)), hi = Math.max(...picked.map((q) => q.key.t)); drag.dt = Math.round(Math.max(-lo, Math.min(M.dur - hi, T(p.x) - T(drag.x))) * M.fps) / M.fps; head(); } } });
    const end = () => { const d = drag; drag = null; if (d && d.kind === "cue") { if (d.moved && d.dt) act(() => { const c = MO.editMood(m(), d.cue, { t: d.cue.t + d.dt }); cueT = c.t; }, d.cue.name + " starts at " + clock(d.cue.t + d.dt) + " s"); return; } if (d && d.kind === "keys" && d.moved && d.dt) act(() => MO.moveKeys(m(), picked, d.dt), "Moved " + (picked.length === 1 ? "the key" : "keys") + " by " + (d.dt > 0 ? "+" : "") + d.dt.toFixed(2) + " s"); else if (d && d.kind === "strip" && d.moved && d.dt) act(() => MO.setStrips(m(), d.tr.on, d.tr.strips.map((q) => (q === d.strip ? Object.assign({}, q, { start: q.start + d.dt }) : q)).sort((a, b) => a.start - b.start)), "Moved the move by " + (d.dt > 0 ? "+" : "") + d.dt.toFixed(2) + " s"); else draw(); }; c.addEventListener("pointerup", end); c.addEventListener("pointercancel", () => { drag = null; draw(); }); };
  scrub(ruler); scrub(body);
  ruler.addEventListener("pointerdown", (e) => { ruler.setPointerCapture(e.pointerId); stop(); drag = { kind: "head" }; seek(T(local(e, ruler).x)); });
  body.addEventListener("pointerdown", (e) => {
    const p = local(e, body), r = rows()[Math.floor(p.y / ROW)]; body.setPointerCapture(e.pointerId); stop();
    if (r && p.x < NAMES) { if (r.on === "moods" || r.on === "music") return; if (!r.sub && p.x < 18) { if (!unfolded.delete(r.on)) unfolded.add(r.on); draw(); } else { const o = sc().objs.find((q) => q.id === r.on); h.select(o || null); } return; }
    cueT = null; if (r && r.cues) { const q = r.cues[MOOD.cueOf(r.cues, T(p.x))]; if (T(p.x) >= q.t) { cueT = q.t; picked = []; drag = { kind: "cue", cue: q, x: p.x, dt: 0 }; draw(); h.refresh(); return; } }
    const v = T(p.x), tr = r && r.trs.find((q) => q.strips), bar = tr && tr.strips.filter((q) => v >= q.start && v <= q.start + q.length).pop(); if (bar) { drag = { kind: "strip", strip: bar, tr, x: p.x, dt: 0 }; if (api.onStrip) api.onStrip(sc().objs.find((q) => q.id === tr.on), bar); return; }   // a character's move
    let best = null, bd = HIT; if (r) r.trs.forEach((tr) => (tr.k || []).forEach((k) => { const d = Math.abs(X(k.t) - p.x); if (d < bd) { bd = d; best = k.t; } }));
    if (best == null) { if (!e.shiftKey) picked = []; drag = { kind: "head" }; seek(T(p.x)); h.refresh(); return; }
    const here = r.trs.flatMap((tr) => (tr.k || []).filter((k) => Math.abs(k.t - best) < 1e-3).map((k) => ({ tr, key: k }))), all = here.every((q) => isPicked(q.key));
    if (e.shiftKey) picked = all ? picked.filter((q) => !here.some((w) => w.key === q.key)) : picked.concat(here.filter((q) => !isPicked(q.key))); else if (!all) picked = here;
    drag = { kind: "keys", x: p.x, dt: 0 }; draw(); h.refresh();
  });
  body.addEventListener("dblclick", (e) => { const p = local(e, body), r = rows()[Math.floor(p.y / ROW)]; if (r && p.x > NAMES && !picked.length) act(() => { const v = MO.snapT(m(), T(p.x)); r.trs.forEach((tr) => { if (tr.k) MO.setKey(m(), tr.on, tr.p, v, MO.valueAt(tr, v)); }); }, "Key added"); });
  // a mood dragged from the Mood tab lands where it is let go; over the bar the timeline opens first
  const mine = (e) => [...e.dataTransfer.types].includes("text/wb-mood");
  h.mount.addEventListener("dragover", (e) => { if (!mine(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; if (!open) show(true); });
  h.mount.addEventListener("drop", (e) => { if (!mine(e)) return; e.preventDefault(); const q = api.moodNamed && api.moodNamed(e.dataTransfer.getData("text/wb-mood")); if (q) { const p = local(e, body); addMood(q, p.x > NAMES ? T(p.x) : t); } });
  new ResizeObserver(() => { if (open) draw(); }).observe(h.mount);

  // ---- keys on the keyboard: returns true when it was ours
  function onKey(e) {
    const k = String(e.key || "").toLowerCase();
    if (k === " ") { if (e.target && e.target.matches && e.target.matches("button:focus-visible")) return false; toggle(); return true; }
    if (k === "," || k === ".") { frame(k === "," ? -1 : 1); return true; }
    if (k === "k") { if (!h.hasSel()) key("camera"); else if (st.sel.type === "light") { key("position"); key("light"); } else { key("position"); key("turn"); key("size"); } return true; }
    if ((k === "delete" || k === "backspace") && open && (picked.length || cue())) return removeKeys();
    if (k === "escape" && picked.length) { picked = []; draw(); h.refresh(); return true; }
    return false;
  }

  // ---- the Inspector's Motion tab
  function card(ui) {
    const { row, sliderRow, selectRow, segGroup, checkRow, bind } = ui, only = (n, f) => { ui.showIf(n, f); return n; }, wrap = (...k) => el("div", { class: "row wrap meven" }, k), lbl = (s) => el("div", { class: "lbl3", text: s });
    const selOn = () => h.hasSel(), lamp = () => h.hasSel() && st.sel.type === "light", solid = () => h.hasSel() && st.sel.type !== "light", b = (l, fn, tip) => h.btn(l, fn, tip);
    const who = el("div", { class: "wbsize" }); bind(() => { who.textContent = h.hasSel() ? ED.label(st.sel) : "Select an object to move it"; });
    const film = el("div", { class: "wbsize" }); bind(() => { const M = m() || MO.blank(), o = st.out; film.textContent = MO.frames(M) + " frames, " + o.w + " x " + o.h + ", " + (o.engine === "cinema" ? "Cinema " : "GPU ") + (o.quality === "final" ? "Final" : "Draft"); });
    const aim = el("div", { class: "hint" }); bind(() => { const o = m() && m().look ? sc().objs.find((q) => q.id === m().look) : null; aim.textContent = o ? "The camera keeps aiming at " + ED.label(o).toLowerCase() + "." : "The camera aims where you point it."; });
    return ui.card("Motion", [
      lbl("CAMERA MOVES"), wrap(...Object.keys(MO.CAM_MOVES).map((n) => b(n, () => camMove(n), MO.CAM_MOVES[n].help))),
      el("div", { class: "row wrap" }, [sliderRow("Amount", "view.moveAmt", 0.1, 2, 0.05, "x"), sliderRow("Hand-held", "mot.shake", 0, 100, 1, "%")]),
      wrap(b("Follow selected", follow), b("Clear camera", clearCam)), aim,
      lbl("SUN"), wrap(...Object.keys(MO.SUN_MOVES).map((n) => b(n, () => sunMove(n)))),
      lbl("OBJECT"), who, only(wrap(...Object.keys(MO.CLIPS).map((n) => b(n, () => clip(n)))), selOn),
      lbl("SET A KEY AT THE PLAYHEAD"), wrap(b("Camera", () => key("camera")), b("Sky", () => key("sky")), only(b("Position", () => key("position")), selOn), only(b("Turn", () => key("turn")), solid), only(b("Size", () => key("size")), solid), only(b("Look", () => key("look")), solid), only(b("Light", () => key("light")), lamp)),
      only(wrap(b("Clear object", clearSel)), selOn),
      only(lbl("SELECTED KEYS"), () => picked.length > 0), only(selectRow("To the next key", "mot.ease", MO.EASES.map(([v, l]) => ({ v, l }))), () => picked.length > 0), only(wrap(b("Delete keys", removeKeys)), () => picked.length > 0),
      lbl("FILM"), el("div", { class: "row wrap" }, [sliderRow("Length", "mot.dur", 0.5, 60, 0.5, " s")]), selectRow("Frames a second", "mot.fps", MO.FPS.map((v) => ({ v, l: String(v) }))), checkRow("Loop", "mot.loop"),
      lbl("VIDEO"), film, row("", segGroup("film.format", [{ v: "mp4", l: "MP4", t: "One H.264 video file, plays everywhere" }, { v: "png", l: "Frames", t: "A folder of PNG pictures, no quality lost" }])), checkRow("Motion blur", "film.blur"),
      el("button", { class: "btn mfilm", text: "Render video...", title: "Render the whole film at the output size" })
    ]);
  }
  st.mot = mot; st.view.moveAmt = 1; head();
  api = { card, edit, play, stop, toggle, seek, key, camMove, sunMove, clip, follow, record, viewed, camera, onKey, show, draw, hooks, removeKeys, rows, X, T, get, addMood, dropCue, cue,
    get time() { return t; }, get playing() { return playing; }, get rec() { return rec; }, set rec(v) { rec = v; recB.classList.toggle("rec", v); }, get picked() { return picked; }, get open() { return open; },
    restored() { MO.pose(sc(), t, true); draw(); }, loaded() { if (playing && api.onStop) api.onStop(); playing = false; label(); picked = []; cueT = null; t = 0; free = !MO.track(m(), "cam", "yaw"); if (m()) MO.pose(sc(), 0); draw(); } };
  return api;
}
