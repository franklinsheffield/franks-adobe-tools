// Make a clip: a voice recording and a soft puppet become a vertical video, 1080 x 1920, ready for a phone.
import { cleanName } from "/src/puppetfile.js";
const FPS = 30;
/** o: { lab, design() -> the picked puppet's design, stopLive(), say(text) } */
export function createClips(o) {
  const $ = (id) => document.getElementById(id), box = $("clip"), S = { voice: null, own: null, touched: false, name: "", film: null, playing: null, saving: false, rec: null }; let F = null, back = null, run = 0, job = 0;
  const msg = (t, bad = false) => { $("clMsg").textContent = t; $("clMsg").classList.toggle("bad", bad); }, time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const state = () => { const ok = !!S.film && !S.saving; $("clPlay").disabled = !ok; $("clSave").disabled = !S.film; $("clAt").disabled = !ok; $("clSave").textContent = S.saving ? "Stop saving" : "Save video"; $("clPlay").textContent = S.playing ? "Stop" : "Play"; $("clFile").disabled = $("clRecord").disabled = S.saving; $("clRecord").textContent = S.rec ? "Stop recording" : "Record"; $("clEmpty").hidden = !!S.voice; for (const id of ["clText", "clSet", "clColour", "clAccent", "clTake", "clOwn", "clBlur"]) $(id).disabled = S.saving; const own = $("clSet").value === "own"; $("clOwnRow").hidden = $("clBlurRow").hidden = !own; $("clMainRow").hidden = own; $("clOwn").textContent = S.own ? "Change background" : "Choose background"; };
  const look = () => ({ design: o.design(), voice: S.voice, text: $("clText").value, set: $("clSet").value, own: S.own, blur: +$("clBlur").value, colour: $("clColour").value, accent: $("clAccent").value, seed: S.take || 3 });
  const paint = (t) => { const film = S.film, wait = film?.before(t); return wait ? wait.then(() => { if (S.film === film) draw(t); }) : draw(t); };
  const draw = (t) => { if (!S.film) return; const c = S.film.frame(t, 1 / FPS), v = $("clView"); if (v.width !== c.width) { v.width = c.width; v.height = c.height; } v.getContext("2d").drawImage(c, 0, 0); $("clAt").value = t; $("clTime").textContent = `${time(t)} / ${time(S.film.length)}`; $("clAt").style.setProperty("--p", (t / S.film.length) * 100 + "%"); };
  /** The preview: a third of the size and a thinner coat, so it plays along with the sound. */
  async function stage() {
    if (!S.voice) return; const mine = ++job; halt(); msg("Setting the stage..."); F ??= await import("/src/soft/film.js"); let film;
    try { film = await new F.Film({ ...look(), W: 360, H: 640, density: S.detail ?? 0.35 }).ready(); } catch (e) { return msg("The clip could not be set up: " + e.message, true); } if (mine !== job || box.hidden) return film.dispose();
    S.film?.dispose(); S.film = film; $("clAt").max = film.length; msg(film.ph.length ? `${film.ph.length} phrase${film.ph.length > 1 ? "s" : ""} heard. ${$("clText").value.trim() ? "" : "Type the words for captions."}` : "No speech heard in this recording.", !film.ph.length); state(); paint(Math.min(1.2, film.length / 2));
  }
  async function take(blob, name) {
    try {
      msg("Reading the recording..."); if (blob.size > 500e6) throw new Error("That file is over 500 MB. Use a shorter one."); const at = new OfflineAudioContext(2, 1, 48000); let v; try { v = await at.decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error("That file has no sound this app can read. Use MP3, M4A or WAV."); } F ??= await import("/src/soft/film.js");
      if (v.duration < 0.5) throw new Error("That recording is shorter than half a second."); let cut = ""; if (v.duration > F.MAX_SECONDS) { const n = F.MAX_SECONDS * v.sampleRate, w = new AudioBuffer({ length: n, numberOfChannels: v.numberOfChannels, sampleRate: v.sampleRate }); for (let c = 0; c < v.numberOfChannels; c++) w.copyToChannel(v.getChannelData(c).subarray(0, n), c); v = w; cut = " Only the first 3 minutes are used."; }
      S.voice = v; S.name = name; await stage(); if (cut) msg($("clMsg").textContent + cut);
    } catch (e) { msg(e.message, true); } state();
  }
  const halt = () => { run++; try { S.playing?.stop(); } catch { /* ended */ } S.playing?.ctx.close(); S.playing = null; state(); };
  function play() {
    if (S.playing) return halt(); const ctx = new AudioContext(), src = ctx.createBufferSource(), film = S.film, from = +$("clAt").value >= film.length - 0.3 || +$("clAt").value < 1.3 ? 0 : +$("clAt").value; src.buffer = S.voice; src.connect(ctx.destination); src.start(0, Math.min(from, S.voice.duration - 0.01)); const zero = ctx.currentTime, mine = ++run; S.playing = { ctx, stop: () => src.stop() }; state();
    const tick = async () => { if (mine !== run || film !== S.film) return; const t = from + ctx.currentTime - zero; await paint(Math.min(t, film.length)); if (mine !== run) return; if (t >= film.length) return halt(); requestAnimationFrame(tick); }; tick();
  }
  async function record() {
    if (S.rec) return S.rec.stop(); if (o.lab && !(await o.lab.ask("mic"))) return msg("The microphone is blocked. Allow Puppet Lab in System Settings > Privacy & Security, then try again.", true);
    try { o.stopLive(); halt(); const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }), r = new MediaRecorder(stream), bits = []; r.ondataavailable = (e) => bits.push(e.data); r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); clearTimeout(end); S.rec = null; state(); take(new Blob(bits, { type: r.mimeType }), "My recording"); }; const end = setTimeout(() => r.stop(), 180e3); r.start(); S.rec = r; msg("Recording. Press Stop recording when you are done."); state(); } catch (e) { msg(e.name === "NotFoundError" ? "No microphone found. Plug one in and try again." : "Could not record: " + e.message, true); }
  }
  /** Every frame is worked out at its own time, never recorded from the screen, so a slow computer gives the same video. */
  async function save() {
    if (S.saving) { S.saving = "stop"; return; } halt(); const name = (cleanName(S.name.replace(/\.[^.]+$/, "")) || "Puppet clip").replace(/[\\/:]/g, "-"), where = await o.lab?.clipOpen(`${name}.mp4`); if (!where || where.error) return msg(where?.error || "Videos can only be saved in the app.", true); if (!where.ok) return;
    S.saving = true; state(); let film = null, file = null, kept = null; try {
      const { openMp4 } = await import("/src/soft/mp4.js"); film = await new F.Film({ ...look(), W: S.size?.[0] || 1080, H: S.size?.[1] || 1920, density: S.detail ?? 1 }).ready(); const n = Math.ceil(film.length * FPS), put = async (bytes, at) => { const r = await o.lab.clipWrite(new Uint8Array(bytes), at); if (r?.error) throw new Error(r.error); }; file = await openMp4({ W: film.o.W, H: film.o.H, fps: FPS, frames: n, voice: S.voice, write: put }); const t0 = performance.now(), v = $("clView");
      for (let i = 0; i < n; i++) { if (S.saving === "stop") throw Object.assign(new Error("Stopped. Nothing was saved."), { calm: true }); await film.before(i / FPS); const c = film.frame(i / FPS, 1 / FPS); await file.add(c, i); if (i % 5 === 0) { v.getContext("2d").drawImage(c, 0, 0, v.width, v.height); const left = ((performance.now() - t0) / (i + 1)) * (n - i - 1) / 1000; $("clBar").value = (i + 1) / n; $("clBar").hidden = false; msg(`Saving: ${Math.round(((i + 1) / n) * 100)}%${i > 20 ? `, about ${left > 90 ? Math.round(left / 60) + " minutes" : Math.max(1, Math.round(left)) + " seconds"} left` : ""}`); } await new Promise((r) => setTimeout(r)); }
      const made = await file.end(); file = null; const r = await o.lab.clipClose(true); if (r?.error) throw new Error(r.error); kept = r.ok; msg(`Saved ${kept}.${made.sound === "aac" ? "" : " The sound is in the Opus format; some editors can't read it."}`); S.made = made;
    } catch (e) { await file?.drop(); await o.lab.clipClose(false); msg(e.message, !e.calm); } finally { film?.dispose(); S.saving = false; $("clBar").hidden = true; state(); paint(+$("clAt").value); }
    return kept;
  }
  let words = 0, looks = 0; $("clText").oninput = () => { clearTimeout(words); words = setTimeout(() => { if (S.film) { S.film.words($("clText").value); if (!S.playing) paint(+$("clAt").value); } }, 200); };
  const again = () => { clearTimeout(looks); looks = setTimeout(stage, 300); }; for (const id of ["clColour", "clAccent"]) $(id).oninput = () => { S.touched = true; again(); }; $("clBlur").oninput = () => { $("clBlur").style.setProperty("--p", $("clBlur").value * 100 + "%"); again(); };
  // places: each section's own come first; a place brings its colours along until you pick your own
  const places = async () => { const { PLACES } = await import("/src/soft/places.js"), { SETS } = await import("/src/soft/film.js"), { KINDS } = await import("/src/soft/design.js"), kind = o.design()?.kind || "puppet", sel = $("clSet"), was = sel.value, group = (label, keys) => { const g = document.createElement("optgroup"); g.label = label; for (const k of keys) g.append(new Option(SETS[k], k)); return g; }, of = (k) => Object.keys(PLACES).filter((p) => PLACES[p].kind === k); sel.replaceChildren(...[kind, ...Object.keys(KINDS).filter((k) => k !== kind)].map((k) => group("For " + KINDS[k].name.toLowerCase(), of(k))), group("Pixel Scape scenes", of("scape")), group("For all", [...of(""), "colour", "own"])); sel.value = was in SETS ? was : "podcast"; S.places = PLACES; };
  $("clSet").oninput = () => { const p = S.places?.[$("clSet").value]; if (p && !S.touched) [$("clColour").value, $("clAccent").value] = p.colours; state(); if ($("clSet").value === "own" && !S.own) return $("clOwnPick").click(); again(); };
  $("clOwn").onclick = () => $("clOwnPick").click(); $("clOwnPick").onchange = () => { const f = $("clOwnPick").files[0]; $("clOwnPick").value = ""; if (f) behind(f); };
  /** Your own picture or video as the place. */
  const behind = async (f) => { try { const { openBackdrop } = await import("/src/soft/backdrop.js"); (await openBackdrop(f)).dispose(); S.own = f; $("clSet").value = "own"; state(); if (S.voice) await stage(); else msg(`${f.name} is the background. Now choose a recording.`); } catch (e) { msg(e.message, true); } };
  $("clTake").onclick = () => { S.take = (S.take || 3) + 1; stage(); }; $("clAt").oninput = () => { halt(); paint(+$("clAt").value); }; $("clAt").addEventListener("wheel", () => $("clAt").blur(), { passive: true });
  $("clFile").onclick = () => $("clPick").click(); $("clPick").onchange = () => { const f = $("clPick").files[0]; $("clPick").value = ""; if (f) take(f, f.name); }; $("clRecord").onclick = record; $("clPlay").onclick = play; $("clSave").onclick = save;
  const open = () => { back = document.activeElement; o.stopLive(); box.hidden = false; document.body.classList.add("making"); msg(""); state(); places().then(() => { state(); if (S.voice) stage(); }); $("clFile").focus(); };
  const close = () => { if (S.saving) return msg("Stop saving first."); S.rec?.stop(); halt(); job++; S.film?.dispose(); S.film = null; box.hidden = true; document.body.classList.remove("making"); back?.focus?.(); };
  $("clClose").onclick = close; box.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  return { open, close, take, behind, save, play, paint, state: S, isOpen: () => !box.hidden };
}
