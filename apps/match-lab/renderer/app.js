"use strict";
// Match Lab renderer: clips in shot order, one hero frame, live before / after, contact sheet, export.
const { ipcRenderer } = require("electron");
const path = require("path"), fs = require("fs");
const SRC = path.join(__dirname, "..", "src");
const M = require(path.join(SRC, "match.js")), F = require(path.join(SRC, "finish.js")), S = require(path.join(SRC, "set.js")), Video = require(path.join(SRC, "video.js"));
const StateUI = require(path.join(SRC, "state", "state-ui.js"));

const $ = (id) => document.getElementById(id);
const KEEP = 900e6;   // bytes of decoded preview frames kept in memory
const st = { clips: [], cur: -1, frame: 0, hero: { clip: 0, frame: 0 }, set: S.defaults(S.SET), view: "wipe", wipe: 0.5, original: false, playing: false, all: false, file: null, busy: false };
let hist = null, look = null, used = 0;   // look = what the hero looks like (set.js heroLook)
const pool = new Map();                   // every clip read so far, by id: undo can bring back a removed one
const cur = () => st.clips[st.cur], frames = () => (cur() ? cur().n : 0), heroClip = () => st.clips[st.hero.clip];

// ---------- status + LED ----------
function status(msg, kind) { $("status").textContent = msg; $("led").className = "led" + (kind ? " " + kind : ""); $("ledtxt").textContent = kind === "busy" ? "BUSY" : kind === "err" ? "ERROR" : "READY"; }
function meter(t) { $("meterFill").style.width = Math.round(Math.max(0, Math.min(1, t)) * 100) + "%"; }
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- hover help (short hint at 0.6 s, full help at 5 s; Assistance turns it off) ----------
(function help() {
  let t1 = 0, t2 = 0, el = null; const box = $("help"), hide = () => { clearTimeout(t1); clearTimeout(t2); box.hidden = true; el = null; };
  function show(target, full, x, y) {
    const txt = target.dataset.help; box.textContent = full ? txt : txt.split(/(?<=\.)\s/)[0]; box.className = "help" + (full ? "" : " short"); box.hidden = false;
    box.style.left = Math.min(innerWidth - 300, x + 12) + "px"; box.style.top = Math.min(innerHeight - 80, y + 16) + "px";
  }
  document.addEventListener("mouseover", (e) => { const t = e.target.closest("[data-help]"); if (t === el) return; hide(); if (!t || !$("assist").checked) return; el = t; const x = e.clientX, y = e.clientY; t1 = setTimeout(() => show(t, false, x, y), 600); t2 = setTimeout(() => show(t, true, x, y), 5000); });
  document.addEventListener("mousedown", hide); $("assist").addEventListener("change", hide);
})();

// ---------- reading clips ----------
const image = (f) => new ImageData(new Uint8ClampedArray(f.data.buffer, f.data.byteOffset, f.data.length), f.w, f.h);
function shrink(f, w) { const a = new OffscreenCanvas(f.w, f.h), h = Math.round(w * f.h / f.w), b = new OffscreenCanvas(w, h), g = b.getContext("2d", { willReadFrequently: true }); a.getContext("2d").putImageData(image(f), 0, 0); g.imageSmoothingQuality = "high"; g.drawImage(a, 0, 0, w, h); return { w, h, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer) }; }
const read = (file) => new Uint8Array(fs.readFileSync(file));
function keep(c, px) {   // hold a clip's preview frames; the ones looked at longest ago go first
  c.px = px; c.seen = ++used; const have = [...pool.values()].filter((q) => q.px).sort((a, b) => a.seen - b.seen); let sum = have.reduce((s, q) => s + q.px.bytes, 0);
  for (const q of have) { if (sum <= KEEP || q === c || q === cur()) continue; sum -= q.px.bytes; q.px = null; }
}
async function readClip(file, dials, label) {
  const bytes = read(file), info = await Video.probe(bytes), px = await Video.proxy(bytes, info, (n, total) => { if (n % 20 === 0) { meter(n / total); status(label + ": reading frame " + n + " / " + total + "...", "busy"); } });
  if (!px.frames.length) throw new Error("no pictures in this file");
  status(label + ": finding shots and drift...", "busy"); await tick();
  const an = S.analyse(px.frames), n = px.frames.length, short = Math.min(info.w, info.h), max = Math.round(Math.max(info.w, info.h) * Math.min(1, 1080 / short));
  an.sharp = (await Video.stills(bytes, info, [Math.floor(n * 0.3), Math.floor(n * 0.7)], max)).map((f) => F.sharpStats(S.cropped(f, an.box)));
  const at = [Math.min(2, n - 1), n >> 1, Math.max(0, n - 3)], c = { id: "c" + (pool.size + 1), file, name: path.basename(file).replace(/\.[^.]+$/, ""), info, an, n, at, thumbs: at.map((i) => shrink(px.frames[i], 240)), dials: dials || S.defaults(S.CLIP) };
  pool.set(c.id, c); keep(c, px); return c;
}
async function addFiles(files, given) {
  if (st.busy) return status("Wait until the current job is done.", "err");
  stop(); st.busy = true; const bad = [], t0 = performance.now(), before = st.clips.length;
  try {
    for (let k = 0; k < files.length; k++) {
      const label = "Clip " + (k + 1) + " of " + files.length + ", " + path.basename(files[k]);
      try { const c = await readClip(files[k], given && given[k], label); $("drop").classList.add("hidden"); st.clips.push(c); if (st.cur < 0) st.cur = 0; if (st.clips.length === 1) heroSet(); c.match = matchOf(c); paint(); } catch (e) { console.error(e); bad.push(path.basename(files[k]) + " (" + e.message + ")"); }
    }
  } finally { st.busy = false; }
  meter(st.clips.length ? 1 : 0); paint(); if (hist) before ? hist.touch() : hist.reset();
  const n = st.clips.length - before, cuts = st.clips.slice(before).reduce((s, c) => s + c.an.cuts.length, 0), steady = st.clips.slice(before).filter((c) => c.an.shots.some((s) => s.drift)).length;
  status(bad.length ? "Could not read " + bad.join(", ") : n + " clip(s) read in " + ((performance.now() - t0) / 1000).toFixed(1) + " s: " + cuts + " cut(s) inside clips, " + steady + " clip(s) with drift.", bad.length ? "err" : "ok");
  return !bad.length;
}
let loading = null;
async function pictures(c) {   // preview frames of a clip, read again if they were dropped
  if (c.px) { c.seen = ++used; return c.px; } if (loading && loading.c === c) return loading.p;
  status("Reading " + c.name + " again...", "busy"); const p = Video.proxy(read(c.file), c.info); loading = { c, p };
  try { keep(c, await p); status(c.name + " ready.", "ok"); return c.px; } catch (e) { status("Could not read " + c.name + ": " + e.message, "err"); throw e; } finally { loading = null; }
}

// ---------- matching ----------
function heroSet() { const c = heroClip(); look = c ? { id: c.id, frame: st.hero.frame, ...S.heroLook(c.an, st.hero.frame) } : null; }
const matchOf = (c) => (c === heroClip() ? S.heroMatch(look) : S.matchTo(c.an, look));
// after anything that can change which frame is the hero
function rematch() {
  const c = heroClip(); if (!c) { look = null; return; }
  if (look && look.id === c.id && look.frame === st.hero.frame && st.clips.every((q) => q.match && q.by === look)) return;
  if (!look || look.id !== c.id || look.frame !== st.hero.frame) heroSet();
  for (const q of st.clips) if (q.by !== look || !!q.match.hero !== (q === c)) { q.match = matchOf(q); q.by = look; }
}
function recipe(c, plain) { return S.recipe(c.match, c.dials, plain ? { ...st.set, grain: 0 } : st.set, +c.id.slice(1)); }
const gaps = (c) => { const P = c.an.pal, f = F.colour(recipe(c)); return [F.gap(P, look.pal), F.gap(P, look.pal, f)]; };
function verdict(c) {
  if (c === heroClip()) return "Every clip is matched to frame " + st.hero.frame + " of this one.";
  const [a, b] = gaps(c), R = recipe(c), bits = ["Colour gap " + a.toFixed(1) + " before, " + b.toFixed(1) + " after."];
  if (F.colour(R) === null) bits[0] = "Colours already match (gap " + a.toFixed(1) + "), so they are left alone.";
  return bits.concat(facts(c)).join(" ");
}
function facts(c) {
  const out = [], w = Math.max(...c.an.shots.map((s) => s.wander)), s = c.match.sharp;
  if (c.an.cuts.length) out.push(c.an.cuts.length + (c.an.cuts.length > 1 ? " cuts" : " cut") + " inside, kept.");
  if (w > 0) out.push(c.an.shots.some((q) => q.big) ? "Changes by up to " + (w * 100).toFixed(0) + "% in one shot: probably the scene itself, so only partly steadied." : "Drifts by up to " + (w * 100).toFixed(1) + "%.");
  if (s) out.push(s > 0 ? "Softer than the hero." : "Sharper than the hero.");
  if (c.info.frames > c.n) out.push("Preview shows the first " + c.n + " of " + c.info.frames + " frames.");
  return out;
}

// ---------- drawing ----------
const put = (cv, f) => { if (cv.width !== f.w || cv.height !== f.h) { cv.width = f.w; cv.height = f.h; } cv.getContext("2d").putImageData(image(f), 0, 0); };
let fine = 0, heroPic = null;
function show() {
  const c = cur(), cv = $("view"); clearTimeout(fine); layout(); if (!c || st.view === "sheet") return;
  if (!c.px) { pictures(c).then(show, () => {}); return; }
  c.seen = ++used; draw(c.px.frames[Math.min(st.frame, c.n - 1)], cv, c);
  $("frameinfo").textContent = "clip " + (st.cur + 1) + " / " + st.clips.length + "   frame " + st.frame + " / " + (c.n - 1) + "   " + (st.frame / c.info.fps).toFixed(2) + " s"; paintJog();
  // standing still: the same frame again at full size (up to 1920), so sharpness and grain look as they will be exported
  if (!st.playing && Math.max(c.info.w, c.info.h) > c.px.w + 8) fine = setTimeout(async () => {
    const key = c.id + ":" + st.frame; try { if (!c.big || c.big.key !== key) { const f = (await Video.stills(read(c.file), c.info, [st.frame], 1920))[0]; pool.forEach((q) => { q.big = null; }); c.big = { key, f }; } } catch (e) { return; }
    if (cur() === c && key === c.id + ":" + st.frame && !st.playing && st.view !== "sheet") { draw(c.big.f, cv, c); layout(); }
  }, 180);
}
function draw(src, cv, c) {
  const after = st.original ? src : F.finish(src, recipe(c), st.frame);
  if (st.view === "hero" && look && heroClip()) {
    const h = heroPic && heroPic.key === look.id + ":" + look.frame ? heroPic.f : null; if (!h) { heroPicture(); return put(cv, after); }
    const H = after.h, w1 = Math.round(h.w * H / h.h), gapW = Math.max(4, Math.round(H / 90)), a = new OffscreenCanvas(h.w, h.h), b = new OffscreenCanvas(after.w, after.h), g = cv.getContext("2d");
    a.getContext("2d").putImageData(image(st.original ? h : F.finish(h, recipe(heroClip()), look.frame)), 0, 0); b.getContext("2d").putImageData(image(after), 0, 0);
    if (cv.width !== w1 + gapW + after.w || cv.height !== H) { cv.width = w1 + gapW + after.w; cv.height = H; } g.clearRect(0, 0, cv.width, cv.height); g.drawImage(a, 0, 0, w1, H); g.drawImage(b, w1 + gapW, 0); return;
  }
  put(cv, after);
  if (st.view === "wipe" && !st.original) { const w = Math.round(src.w * st.wipe); if (w > 0) cv.getContext("2d").putImageData(image(src), 0, 0, 0, 0, w, src.h); }
}
async function heroPicture() { const key = look.id + ":" + look.frame, c = heroClip(); if (heroPic && heroPic.wait === key) return; heroPic = { wait: key }; const f = (await Video.stills(read(c.file), c.info, [look.frame], 1280))[0]; heroPic = { key, f }; show(); }
// where the picture sits inside the screen (object-fit: contain), for the wipe line and the labels
function layout() {
  const on = !!cur() && st.view !== "sheet", cv = $("view"), box = $("screen"), k = Math.min(box.clientWidth / cv.width, box.clientHeight / cv.height), w = cv.width * k, h = cv.height * k, x = (box.clientWidth - w) / 2, y = (box.clientHeight - h) / 2, W = $("wipe");
  W.hidden = !on || st.view !== "wipe" || st.original; W.style.left = x + w * st.wipe + "px"; W.style.top = y + "px"; W.style.height = h + "px"; W.dataset.x = x; W.dataset.w = w;
  const text = !on ? ["", ""] : st.original ? ["Before", ""] : st.view === "wipe" ? ["Before", "After"] : st.view === "hero" ? ["Hero", cur() === heroClip() ? "This clip (hero)" : "This clip, matched"] : ["", "After"];
  [$("tagL"), $("tagR")].forEach((t, i) => { t.textContent = text[i]; t.hidden = !text[i]; });
  $("views").hidden = !cur(); for (const [id, v] of VIEWS) $(id).classList.toggle("on", st.view === v);
}
const VIEWS = [["viewWipe", "wipe"], ["viewAfter", "after"], ["viewHero", "hero"], ["viewSheet", "sheet"]];
function setView(v) { if (!cur()) return; st.view = v; $("tiles").hidden = v !== "sheet"; if (v === "sheet") { stop(); buildSheet(); } show(); }
for (const [id, v] of VIEWS) $(id).onclick = () => setView(v);
$("wipe").addEventListener("pointerdown", (e) => { const W = $("wipe"); W.setPointerCapture(e.pointerId); W.onpointermove = (q) => { st.wipe = Math.max(0, Math.min(1, (q.clientX - $("screen").getBoundingClientRect().left - W.dataset.x) / W.dataset.w)); show(); }; W.onpointerup = W.onpointercancel = () => { W.onpointermove = null; }; });
new ResizeObserver(layout).observe($("screen"));

// ---------- contact sheet: start, middle, end of every clip; before on top, after below ----------
function sheetTile(c, w) {
  const t = c.thumbs[0], k = w / 3 / t.w, tw = Math.round(t.w * k), th = Math.round(t.h * k), cv = new OffscreenCanvas(tw * 3 + 4, th * 2 + 2), g = cv.getContext("2d"), R = recipe(c, true), tmp = new OffscreenCanvas(t.w, t.h), q = tmp.getContext("2d"); g.imageSmoothingQuality = "high";
  c.thumbs.forEach((f, i) => { [f, F.finish(f, { ...R, sharp: 0 }, c.at[i])].forEach((p, row) => { q.putImageData(image(p), 0, 0); g.drawImage(tmp, i * (tw + 2), row * (th + 2), tw, th); }); }); return cv;
}
function buildSheet() {
  const box = $("tiles"); box.textContent = "";
  st.clips.forEach((c, k) => {
    const fig = document.createElement("figure"), pic = sheetTile(c, 480), cv = document.createElement("canvas"), cap = document.createElement("figcaption"), n = document.createElement("b"), s = document.createElement("span");
    cv.width = pic.width; cv.height = pic.height; cv.getContext("2d").drawImage(pic, 0, 0); n.textContent = k + 1 + "  " + c.name; if (c === heroClip()) s.textContent = "Hero"; else { const [a, b] = gaps(c); s.textContent = "gap " + a.toFixed(1) + " → " + b.toFixed(1); }
    fig.className = k === st.cur ? "cur" : ""; fig.dataset.help = "Start, middle and end of this clip: before on top, after below. Click to open it."; cap.append(n, s); fig.append(cv, cap); fig.onclick = () => { pick(k); setView("wipe"); }; box.append(fig);
  });
}
async function sheetPng() {
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(st.clips.length)))), W = 600, pad = 20, tiles = st.clips.map((c) => sheetTile(c, W)), rows = []; tiles.forEach((t, i) => { const r = Math.floor(i / cols); rows[r] = Math.max(rows[r] || 0, t.height + 44); });
  const cv = new OffscreenCanvas(cols * (W + pad) + pad, rows.reduce((a, b) => a + b, 0) + pad), g = cv.getContext("2d"); g.fillStyle = "#05060a"; g.fillRect(0, 0, cv.width, cv.height); g.font = '500 18px "Lab Saira", sans-serif'; let y = pad;
  rows.forEach((h, r) => { for (let k = r * cols; k < Math.min(tiles.length, (r + 1) * cols); k++) { const x = pad + (k % cols) * (W + pad); g.drawImage(tiles[k], x, y); g.fillStyle = st.clips[k] === heroClip() ? "#ff8a00" : "#dfe8f2"; g.fillText((k + 1 + "  " + st.clips[k].name).slice(0, 54) + (st.clips[k] === heroClip() ? "  (hero)" : ""), x, y + tiles[k].height + 24); } y += h; });
  return new Uint8Array(await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer());
}

// ---------- dials ----------
let rows = [];
function dial(T, key, get, set) {
  const c = T[key], k = c.unit === "%" ? 100 : 1, dec = (String(c.step * k).split(".")[1] || "").length, text = (v) => (v * k).toFixed(dec) + c.unit, f = document.createElement("div");
  f.className = "field dial"; f.dataset.help = c.help + " Type an exact value, or double-click the name to go back to " + text(c.def) + "."; f.innerHTML = "<span></span><input type=range><input type=text class=exact inputmode=decimal>";
  const [name, r, x] = f.children; name.textContent = c.label; r.setAttribute("aria-label", c.label); x.setAttribute("aria-label", c.label + ", exact value"); r.min = c.min; r.max = c.max; r.step = c.step; r.dataset.key = key;
  const sync = () => { const v = get(), off = v == null; f.classList.toggle("off", off); r.disabled = x.disabled = off; if (off) { x.value = "-"; return; } r.value = v; if (document.activeElement !== x) x.value = text(v); };
  const put1 = (v) => { set(Math.round(S.fit(c, v) * 1000) / 1000); sync(); changed(); };
  r.oninput = () => put1(+r.value); x.onfocus = () => x.select(); x.onkeydown = (e) => { if (e.key === "Enter") x.blur(); }; x.onchange = () => { const v = parseFloat(x.value) / k; if (Number.isFinite(v)) put1(v); x.value = text(get()); };
  name.ondblclick = () => { if (get() != null) put1(c.def); }; rows.push(sync); return f;
}
const FOR_HERO = new Set(["steady", "exposure", "warmth", "saturation"]);   // the hero is not matched to itself
for (const k of Object.keys(S.CLIP)) $("dials").append(dial(S.CLIP, k, () => (!cur() || (cur() === heroClip() && !FOR_HERO.has(k)) ? null : cur().dials[k]), (v) => { cur().dials = { ...cur().dials, [k]: v }; }));
for (const k of Object.keys(S.SET)) $("setDials").append(dial(S.SET, k, () => st.set[k], (v) => { st.set = { ...st.set, [k]: v }; }));
// a dial moved: redraw soon, and never more often than the screen can show
let asked = false;
function changed() { if (hist) hist.touch(); if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; says(); show(); later(); }); }
let slow = 0; const later = () => { clearTimeout(slow); slow = setTimeout(() => { strip(); if (st.view === "sheet") buildSheet(); }, 150); };
function says() {
  const c = cur(), h = heroClip(); $("clipName").textContent = c ? st.cur + 1 + "  " + c.name : "This clip"; $("clipSays").textContent = c ? verdict(c) : "No clip yet.";
  $("heroSays").textContent = h ? "Frame " + st.hero.frame + " of clip " + (st.hero.clip + 1) + ", " + h.name + "." : "Add clips, then pick the frame that looks right.";
  const none = !c; for (const id of ["heroBtn", "clipReset", "allBtn", "removeBtn", "oneBtn", "lutBtn", "sheetBtn", "saveBtn", "exportBtn"]) $(id).disabled = none; $("upBtn").disabled = none || st.cur === 0; $("downBtn").disabled = none || st.cur === st.clips.length - 1;
  $("heroBtn").classList.toggle("on", !!c && c === h && st.frame === st.hero.frame);
}

// ---------- clip strip ----------
let from = -1;
function strip() {
  const box = $("strip"); box.textContent = "";
  st.clips.forEach((c, k) => {
    const d = document.createElement("div"), cv = document.createElement("canvas"), n = document.createElement("b"), s = document.createElement("small"), bits = [];
    put(cv, F.finish(c.thumbs[1], { ...recipe(c, true), sharp: 0 }, c.at[1])); n.textContent = k + 1 + "  " + c.name;
    if (c !== heroClip()) { const [a, b] = gaps(c); bits.push(a.toFixed(1) + " → " + b.toFixed(1)); } if (c.an.cuts.length) bits.push(c.an.cuts.length + " cut" + (c.an.cuts.length > 1 ? "s" : "")); if (c.an.shots.some((q) => q.drift)) bits.push("drift");
    s.textContent = bits.join(", ") || "steady"; d.className = "clip" + (k === st.cur ? " cur" : "") + (c === heroClip() ? " hero" : ""); d.draggable = true; d.tabIndex = 0; d.dataset.help = "Click to open this clip, drag to change the shot order. The numbers are its colour gap to the hero, before and after."; d.append(cv, n, s);
    d.onclick = () => pick(k); d.onkeydown = (e) => { if (e.key === "Enter") pick(k); }; d.ondragstart = (e) => { from = k; e.dataTransfer.effectAllowed = "move"; d.classList.add("drag"); }; d.ondragend = () => { from = -1; strip(); };
    d.ondragover = (e) => { if (from >= 0) { e.preventDefault(); d.classList.add("over"); } }; d.ondragleave = () => d.classList.remove("over"); d.ondrop = (e) => { if (from >= 0) { e.preventDefault(); e.stopPropagation(); move(from, k); } }; box.append(d);
  });
}
function paint() { rematch(); rows.forEach((f) => f()); says(); strip(); $("drop").classList.toggle("hidden", !!st.clips.length); if (st.view === "sheet") st.clips.length ? buildSheet() : (st.view = "wipe", $("tiles").hidden = true); if (!cur()) { $("view").width = $("view").width; $("frameinfo").textContent = ""; paintJog(); } show(); }
function pick(k, frame) { if (k < 0 || k >= st.clips.length) return; if (!st.all) stop(); st.cur = k; st.frame = Math.min(frame || 0, frames() - 1); rows.forEach((f) => f()); says(); [...$("strip").children].forEach((d, i) => d.classList.toggle("cur", i === k)); if (st.view === "sheet") [...$("tiles").children].forEach((d, i) => d.classList.toggle("cur", i === k)); show(); }
function arrange(list, now) { const h = heroClip(), c = now === undefined ? cur() : now; st.clips = list; st.hero.clip = Math.max(0, list.indexOf(h)); if (!list.includes(h)) st.hero.frame = 0; st.cur = c && list.includes(c) ? list.indexOf(c) : Math.min(Math.max(0, st.cur), list.length - 1); st.frame = Math.max(0, Math.min(st.frame, frames() - 1)); paint(); if (hist) hist.touch(); }
function move(a, b) { if (st.busy || a === b || b < 0 || b >= st.clips.length) return; const l = st.clips.slice(); l.splice(b, 0, ...l.splice(a, 1)); from = -1; arrange(l); }
$("upBtn").onclick = () => move(st.cur, st.cur - 1); $("downBtn").onclick = () => move(st.cur, st.cur + 1);
$("removeBtn").onclick = () => { if (!cur() || st.busy) return; stop(); const c = cur(), wasHero = c === heroClip(); arrange(st.clips.filter((q) => q !== c), null); status("Removed " + c.name + (wasHero && st.clips.length ? ". Clip 1 is the hero now." : ". Undo brings it back."), "ok"); };
$("heroBtn").onclick = () => { if (!cur() || st.busy) return; st.hero = { clip: st.cur, frame: st.frame }; const t0 = performance.now(); paint(); if (hist) hist.touch(); status("Hero is frame " + st.frame + " of " + cur().name + ". Matched " + (st.clips.length - 1) + " clip(s) in " + ((performance.now() - t0) / 1000).toFixed(1) + " s.", "ok"); };
$("clipReset").onclick = () => { if (!cur()) return; cur().dials = S.defaults(S.CLIP); paint(); if (hist) hist.touch(); };
$("allBtn").onclick = () => { if (!cur()) return; for (const c of st.clips) c.dials = { ...cur().dials }; paint(); if (hist) hist.touch(); status("These dials are on all " + st.clips.length + " clips now.", "ok"); };

// ---------- transport ----------
function seek(i) { if (!cur()) return; st.frame = Math.max(0, Math.min(frames() - 1, i)); $("heroBtn").classList.toggle("on", cur() === heroClip() && st.frame === st.hero.frame); show(); }
const paintJog = LabCore.jog($("jogBox"), { frame: () => st.frame, count: () => frames(), fps: () => cur() && cur().info.fps, seek, hold: () => stop() });
let raf = 0, lastT = 0, acc = 0;
async function play(all) {
  if (!cur()) return; if (st.view === "sheet") setView("after"); st.all = !!all; if (st.all && st.frame >= frames() - 1) pick(0);
  st.playing = true; const b = $(all ? "playAllBtn" : "playBtn"); b.textContent = "Pause"; b.classList.add("on"); lastT = performance.now(); acc = 0;
  const loop = (t) => {
    if (!st.playing) return; raf = requestAnimationFrame(loop); if (!cur().px) { lastT = t; return; }
    acc += Math.min(0.25, (t - lastT) / 1000) * cur().info.fps; lastT = t; if (acc < 1) return;
    const step = Math.floor(acc); acc -= step; const nx = st.frame + step;
    if (nx < frames()) seek(nx); else if (!st.all) seek(0); else if (st.cur + 1 < st.clips.length) pick(st.cur + 1); else stop();
  };
  raf = requestAnimationFrame(loop);
}
function stop() { if (!st.playing) return; st.playing = st.all = false; cancelAnimationFrame(raf); for (const [id, t] of [["playBtn", "Play"], ["playAllBtn", "Play set"]]) { $(id).textContent = t; $(id).classList.remove("on"); } show(); }
$("playBtn").onclick = () => { const on = st.playing && !st.all; stop(); if (!on) play(false); }; $("playAllBtn").onclick = () => { const on = st.playing && st.all; stop(); if (!on) play(true); };
$("startBtn").onclick = () => seek(0); $("prevBtn").onclick = () => { stop(); seek(st.frame - 1); }; $("nextBtn").onclick = () => { stop(); seek(st.frame + 1); };
const orig = (on) => { st.original = on; $("origBtn").classList.toggle("on", on); show(); };
$("origBtn").addEventListener("mousedown", () => orig(true)); addEventListener("mouseup", () => { if (st.original) orig(false); });
addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); return void saveSet(e.shiftKey); }
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches("input, select, button, .clip")) return;
  const go = { Space: () => (st.playing ? stop() : play(false)), ArrowLeft: () => { stop(); seek(st.frame - 1); }, ArrowRight: () => { stop(); seek(st.frame + 1); }, Home: () => seek(0), Digit1: () => setView("wipe"), Digit2: () => setView("after"), Digit3: () => setView("hero"), Digit4: () => setView("sheet") }[e.code]; if (go) { e.preventDefault(); go(); }
});

// ---------- sets ----------
const SET_FILE = [{ name: "Match Lab set", extensions: ["matchlab"] }];
async function saveSet(as) {
  if (!cur()) return status("Add clips first.", "err");
  const file = (!as && st.file) || await ipcRenderer.invoke("dlg:save", { title: "Save set", name: "my set.matchlab", filters: SET_FILE }); if (file) await writeSet(file);
}
async function writeSet(file) { try { await ipcRenderer.invoke("fs:write", file, S.save(st, file)); st.file = file; status("Saved set " + path.basename(file), "ok"); } catch (e) { status("Could not save the set: " + e.message, "err"); } }
async function openSet(file) {
  if (st.busy) return status("Wait until the current job is done.", "err");
  let o; try { o = S.load(fs.readFileSync(file, "utf8")); } catch (e) { return status("Could not open " + path.basename(file) + ": " + e.message, "err"); }
  const files = [], dials = [], lost = []; let hero = -1;
  o.clips.forEach((c, k) => { const f = S.locate(c, file, fs.existsSync); if (!f) return lost.push(path.basename(c.path)); if (k === o.hero.clip) hero = files.length; files.push(f); dials.push(c.dials); });
  if (!files.length) return status("None of this set's clips were found.", "err");
  stop(); st.clips = []; st.cur = -1; st.set = o.set; st.hero = { clip: 0, frame: 0 }; look = null; await addFiles(files, dials);
  if (!st.clips.length) return; if (hero >= 0 && st.clips.length === files.length) st.hero = { clip: hero, frame: Math.min(o.hero.frame, st.clips[hero].n - 1) }; paint(); st.file = file; hist.reset();
  status(lost.length ? "Set opened without " + lost.join(", ") + ": not found." : "Opened set " + path.basename(file) + ": " + st.clips.length + " clip(s).", lost.length ? "err" : "ok");
}
$("openBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Add clips", many: true }); if (f.length) addFiles(S.byName(f)); };
$("openSetBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:open", { title: "Open set", filters: SET_FILE }); if (f.length) openSet(f[0]); };
$("saveBtn").onclick = () => saveSet(false);
addEventListener("dragover", (e) => { if (from >= 0) return; e.preventDefault(); document.body.classList.add("dragging"); $("drop").classList.remove("hidden"); });
const undrag = () => { document.body.classList.remove("dragging"); $("drop").classList.toggle("hidden", !!st.clips.length); };
addEventListener("dragleave", (e) => { if (!e.relatedTarget) undrag(); });
addEventListener("drop", (e) => {
  e.preventDefault(); undrag(); const f = [...e.dataTransfer.files].map((q) => require("electron").webUtils.getPathForFile(q)).filter(Boolean), set = f.find((q) => /\.matchlab$/i.test(q));
  if (set) openSet(set); else if (f.length) addFiles(S.byName(f));
});

// ---------- export ----------
let job = null;
async function exportOne(k, file, onFrame) {
  const c = st.clips[k], R = recipe(c), max = +$("size").value || 0, bytes = read(c.file), mark = LIC.marking() ? (px, w, h) => LIC.markRGBA(px, w, h) : null;
  // nothing to do (the hero, or a clip that already matches): the original goes through untouched instead of being compressed again
  if (F.idle(R) && !mark && $("audio").checked && /\.mp4$/i.test(c.file) && (!max || Math.max(c.info.w, c.info.h) <= max)) { await ipcRenderer.invoke("fs:write", file, bytes); return { copied: true, frames: c.info.frames, w: c.info.w, h: c.info.h, audio: c.info.hasAudio }; }
  const r = await Video.exportClip(bytes, { info: c.info, max: max || undefined, quality: $("quality").value, audio: $("audio").checked, each: (f, i) => F.finish(f, R, i), onFrame, signal: job, mark });
  await ipcRenderer.invoke("fs:write", file, r.bytes); return r;
}
const free = (dir, name) => { let p = path.join(dir, name), k = 2; const ext = path.extname(name), base = name.slice(0, name.length - ext.length); while (fs.existsSync(p)) p = path.join(dir, base + " " + k++ + ext); return p; };   // never write over a file
async function run(list, target) {
  if (st.busy) return { ok: false, msg: "busy" }; stop(); st.busy = true; job = { stop: false }; $("cancelBtn").hidden = false; $("exportBtn").disabled = $("oneBtn").disabled = true;
  const t0 = performance.now(), total = list.reduce((s, k) => s + st.clips[k].info.frames, 0), done = [], quiet = []; let before = 0;
  try {
    for (const k of list) {
      const c = st.clips[k], name = S.outName(k, c.file), file = target.file || free(target.dir, name + ".mp4");
      const r = await exportOne(k, file, (i, n) => { if (i % 5 === 0) { meter((before + i) / total); status("Clip " + (done.length + 1) + " of " + list.length + ", " + c.name + ": frame " + i + " / " + n, "busy"); } });
      if (job.stop) throw new Error("stopped"); before += c.info.frames; done.push({ file, ...r, bytes: undefined }); if ($("audio").checked && c.info.hasAudio && !r.audio) quiet.push(c.name);
      if (target.dir && $("luts").checked) await ipcRenderer.invoke("fs:write", free(path.join(target.dir, "luts"), name + ".cube"), F.cube(recipe(c), c.name));
    }
    if (target.dir && $("sheet").checked) await ipcRenderer.invoke("fs:write", free(target.dir, "contact sheet.png"), await sheetPng());
    meter(1); const same = done.filter((r) => r.copied).length, msg = done.length + " clip(s) exported in " + ((performance.now() - t0) / 1000).toFixed(1) + " s" + (same ? ", " + same + " copied as is" : "") + "." + (quiet.length ? " No sound in " + quiet.join(", ") + ": this computer can't convert it." : "");
    status(msg, quiet.length ? "err" : "ok"); return { ok: true, msg, done };
  } catch (e) { const msg = job.stop ? "Export stopped. " + done.length + " clip(s) are done." : "Export failed: " + e.message; if (!job.stop) console.error(e); status(msg, job.stop ? "ok" : "err"); return { ok: false, msg, done }; } finally { st.busy = false; job = null; $("cancelBtn").hidden = true; says(); }
}
$("cancelBtn").onclick = () => { if (job) { job.stop = true; if (job.cancel) job.cancel(); } };
$("exportBtn").onclick = async () => { const d = await ipcRenderer.invoke("dlg:dir", { title: "Folder for the matched clips" }); if (d) { const dir = free(d, st.file ? path.basename(st.file, ".matchlab") + " matched" : "Match Lab clips"), r = await run(st.clips.map((_, k) => k), { dir }); if (r.done && r.done.length) ipcRenderer.invoke("shell:show", r.done[0].file); } };
$("oneBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:save", { title: "Export this clip", name: S.outName(st.cur, cur().file) + " matched.mp4", filters: [{ name: "MP4", extensions: ["mp4"] }] }); if (!f) return; if (st.clips.some((c) => path.resolve(c.file) === path.resolve(f))) return status("Pick another name: that file is one of your clips.", "err"); run([st.cur], { file: f }); };
$("lutBtn").onclick = async () => { const c = cur(), f = await ipcRenderer.invoke("dlg:save", { title: "Save LUT", name: S.outName(st.cur, c.file) + ".cube", filters: [{ name: "LUT", extensions: ["cube"] }] }); if (f) { await ipcRenderer.invoke("fs:write", f, F.cube(recipe(c), c.name)); status("Saved " + path.basename(f), "ok"); } };
$("sheetBtn").onclick = async () => { const f = await ipcRenderer.invoke("dlg:save", { title: "Save contact sheet", name: "contact sheet.png", filters: [{ name: "PNG", extensions: ["png"] }] }); if (f) { await ipcRenderer.invoke("fs:write", f, await sheetPng()); status("Saved " + path.basename(f), "ok"); } };

// ---------- licence button + undo ----------
const LIC = require(path.join(SRC, "licence", "licence-ui.js")).mount({ app: "match", parent: document.querySelector(".file-actions"), accent: "#ff8a00" });
hist = StateUI.mountHistory({
  parent: $("shared"), ignore: ["cur"], status: (m) => status(m, "ok"), enabled: () => !st.busy,
  get: () => ({ clips: st.clips.map((c) => ({ id: c.id, dials: c.dials })), hero: st.hero, set: st.set, cur: st.cur }),
  set(s) { stop(); st.clips = s.clips.map((q) => { const c = pool.get(q.id); c.dials = q.dials; return c; }); st.hero = s.hero; st.set = s.set; st.cur = Math.min(Math.max(s.clips.length ? 0 : -1, s.cur), s.clips.length - 1); st.frame = Math.max(0, Math.min(st.frame, frames() - 1)); paint(); }
});
paint(); status("Add or drop clips to start.");

// ---------- self-test hook (MA_SELFTEST, see main.js) ----------
// job: { files, hero: [clip, frame], open: [clip, frame], view, grain, shots: true, state: file, exportTo: dir, size }
window.__ma = {
  st,
  async selftest(o) {
    const res = {}, ok = (c, m) => { if (!c) throw new Error("check: " + m); }, wait = (ms) => new Promise((r) => setTimeout(r, ms)), shot = async (n) => { await wait(700); await ipcRenderer.invoke("test:shot", n); };
    await document.fonts.ready; if (o.shots) await shot("0-empty");
    const t0 = performance.now(); if (o.files) { res.read = await addFiles(o.files); res.readMs = Math.round(performance.now() - t0); }
    if (o.hero) { pick(o.hero[0], o.hero[1]); $("heroBtn").click(); }
    if (o.grain) { st.set = { ...st.set, grain: o.grain }; paint(); }
    if (o.open) pick(o.open[0], o.open[1]);
    res.clips = st.clips.map((c) => ({ name: c.name, size: c.info.w + "x" + c.info.h, fps: c.info.fps, n: c.info.frames, cuts: c.an.cuts, drift: +Math.max(...c.an.shots.map((s) => s.wander)).toFixed(4), sharp: c.match.sharp, gap: gaps(c).map((v) => +v.toFixed(2)), says: verdict(c) }));
    const c = cur(); if (c) { const t = performance.now(), R = recipe(c); for (let i = 0; i < 20; i++) F.finish(c.px.frames[i % c.n], R, i); res.frameMs = +((performance.now() - t) / 20).toFixed(1); }
    if (o.shots) { await shot("1-wipe"); if (heroClip()) { setView("hero"); while (!heroPic || !heroPic.f) await wait(100); } for (const [v, n] of [["after", "2-after"], ["hero", "3-hero"], ["sheet", "4-sheet"]]) { setView(v); await shot(n); } setView("wipe"); }
    if (o.state) {
      const sig = () => JSON.stringify([st.clips.map((q) => [q.id, q.dials]), st.hero, st.set]), key = (k, shift) => document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: k, ctrlKey: true, shiftKey: !!shift, cancelable: true })), slide = (k, v) => { const r = document.querySelector('input[data-key="' + k + '"]'); r.value = v; r.dispatchEvent(new Event("input", { bubbles: true })); hist.commit(); };
      ok(st.clips.length > 2, "this check needs 3 clips"); pick(1); hist.commit(); const a = sig(); slide("match", 0.4); const b = sig(); ok(a !== b && cur().dials.match === 0.4, "dial moves"); slide("grain", 0.3); $("downBtn").click(); hist.commit(); const d = sig(); $("removeBtn").click(); hist.commit(); const e = sig(); ok(st.clips.length === o.files.length - 1, "removed");
      key("z"); ok(sig() === d, "undo remove"); key("z"); key("z"); ok(sig() === b, "undo to the first dial"); key("z"); ok(sig() === a, "undo all"); for (let i = 0; i < 4; i++) key("z", true); ok(sig() === e, "redo all"); key("z");
      const want = JSON.stringify([st.clips.map((q) => [q.file, q.dials]), st.hero, st.set]); await writeSet(o.state); slide("grain", 0); await openSet(o.state); ok(JSON.stringify([st.clips.map((q) => [q.file, q.dials]), st.hero, st.set]) === want, "set opens the same");
      const x = document.querySelector("#dials .exact"); pick(st.hero.clip ? 0 : 1); x.value = "55"; x.onchange(); ok(cur().dials.match === 0.55, "typed value"); $("allBtn").click(); ok(st.clips.every((q) => q.dials.match === 0.55), "use on all"); $("clipReset").click(); ok(cur().dials.match === 1, "reset");
      const bare = [...document.querySelectorAll(".top, #side, #stage")].flatMap((q) => [...q.querySelectorAll("button, select, input")]).filter((q) => q.id !== "licenceBtn" && !q.closest("[data-help]")); ok(!bare.length, "every control has help: " + bare.map((q) => q.id));
      play(true); await wait(1200); ok(st.playing && (st.frame > 0 || st.cur > 0), "plays"); stop(); for (const q of st.clips) q.dials = S.defaults(S.CLIP); st.set = S.defaults(S.SET); paint(); res.state = "undo, set, dials, play ok";
    }
    if (o.exportTo) { if (o.size) $("size").value = o.size; const r = await run(st.clips.map((_, k) => k), { dir: o.exportTo }); res.export = r; if (o.shots) await shot("5-exported"); }
    return JSON.stringify(res, null, 1);
  }
};
