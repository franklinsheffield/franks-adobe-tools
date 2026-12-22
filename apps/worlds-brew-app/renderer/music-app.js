// Pixel Scape: the Music tab. A track plays along with the timeline, lamps and effects follow it (engine/music.js, mood.js),
// and it goes into the finished film. The track is copied to Documents/Pixel Scape/Library/Music; the scene keeps only its name
// and what it does over time, so the light still follows when the file is not there.
const req = window.require;
const MUSIC = req("../engine/music.js"), MO = req("../engine/motion.js");
const fs = () => req("fs"), path = () => req("path"), EXT = ["mp3", "wav", "m4a", "aac", "flac", "ogg"], RATE = 48000, TAIL = 0.25;
export const isMusic = (name) => EXT.includes(String(name).split(".").pop().toLowerCase());

/* h = { scene(), selected(), commit(), changed(kind), say(text, isError), ipc, mot, root() -> library folder, busy() } */
export function createMusic(h) {
  const sc = h.scene, mus = () => sc().motion && sc().motion.music || null, dir = () => { const r = h.root(); if (!r) return null; const d = path().join(r, "Music"); fs().mkdirSync(d, { recursive: true }); return d; };
  let ctx = null, node = null, have = { file: "", buf: null }, run = 0, told = "";
  const audio = () => ctx || (ctx = new AudioContext({ sampleRate: RATE })), exact = (b) => (b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b);
  const decode = (b) => audio().decodeAudioData(exact(b)).catch(() => { throw new Error("This sound file can't be read. Try an MP3 or WAV."); });
  // the sound of the scene's track, or null when its file is gone
  async function sound() {
    const m = mus(); if (!m) return null; if (have.file === m.file && have.buf) return have.buf; const d = dir(), p = d && m.file ? path().join(d, m.file) : ""; if (!p || !fs().existsSync(p)) return null;
    const buf = await decode(fs().readFileSync(p)); have = { file: m.file, buf }; return buf;
  }
  const edit = (fn, msg) => { fn(); h.commit(); h.changed("val"); h.mot.draw(); if (msg) h.say(msg); };
  const put = (m) => { MO.ensure(sc()).music = m; };   // replaced, never changed in place: undo keeps the old one
  function quiet() { run++; if (node) { try { node.stop(); } catch (e) { /* it had ended */ } node.disconnect(); node = null; } }
  async function play(t) {
    quiet(); const me = run, m = mus(); if (!m) return; const t0 = performance.now(), buf = await sound().catch(() => null); if (me !== run) return;
    if (!buf) { if (told !== m.file) { told = m.file; h.say("The light follows " + m.name + ", but its sound file is not in your Music library. Add the track again to hear it.", true); } return; }
    const c = audio(); if (c.state === "suspended") await c.resume(); if (me !== run) return; const at = (m.from || 0) + t + (performance.now() - t0) / 1000; if (at >= buf.duration) return;
    node = c.createBufferSource(); node.buffer = buf; node.connect(c.destination); node.start(0, Math.max(0, at), Math.max(0.01, h.mot.get("dur") - t));
  }
  h.mot.onPlay = (t) => { play(t).catch((e) => h.say(String(e.message || e), true)); }; h.mot.onStop = quiet;
  const live = {
    get track() { return mus(); }, sound, quiet,
    async add(name, bytes) {
      try {
        if (h.busy()) return null; h.say("Listening to " + name + "..."); const buf = await decode(bytes), chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)), did = MUSIC.analyse(chans, buf.sampleRate);
        const d = dir(); let file = name.replace(/[/\\:]/g, "").replace(/^\.+/, "") || "track"; if (d) { const u = new Uint8Array(bytes.buffer ? exact(bytes) : bytes), P = path(), e = P.extname(file), stem = P.basename(file, e); let i = 2;   // another track with the same name gets a number
          while (fs().existsSync(P.join(d, file)) && fs().readFileSync(P.join(d, file)).length !== u.length) file = stem + " " + i++ + e; fs().writeFileSync(P.join(d, file), u); }
        have = { file, buf }; const s = sc(), none = !s.musGlow && !s.musLight && !s.musCol && !s.objs.some((o) => o.fl === "Music");
        edit(() => { put(MUSIC.clean(Object.assign({ name: name.replace(/\.[^.]+$/, ""), file, from: 0 }, did))); if (none) { s.musGlow = 45; s.musLight = 35; } }, name + " is in the film. Press Play to hear it, and set what follows it in the Music tab."); h.mot.show(true); return mus();
      } catch (e) { h.say(String(e.message || e), true); return null; }
    },
    async open(file) { const p = file || await h.ipc.invoke("dlg:open", { title: "Add a music track", filters: [{ name: "Music", extensions: EXT }] }); if (!p) return null; const f = Array.isArray(p) ? p[0] : p; return live.add(path().basename(f), fs().readFileSync(f)); },
    clear: () => { if (!mus()) return; h.mot.stop(); quiet(); edit(() => { delete sc().motion.music; }, "Music taken out of the film. The track stays in your Music library."); },
    fit: () => { const m = mus(); if (!m) return h.say("Add a track first.", true); edit(() => { sc().motion.dur = Math.max(0.5, Math.min(MO.MAX_DUR, +MUSIC.seconds(m).toFixed(2))); }, "The film is now as long as the music"); },
    lamp: () => { const o = h.selected(); if (!o || o.type !== "light") return h.say("Select a lamp first.", true); edit(() => { o.fl = "Music"; }, "This lamp follows the music"); },
    lamps: () => { const L = sc().objs.filter((o) => o.type === "light"); if (!L.length) return h.say("There are no lamps yet. Add one in the Light tab.", true); edit(() => L.forEach((o, i) => { o.fl = "Music"; o.flBand = MUSIC.BANDS[i % MUSIC.BANDS.length]; }), "Every lamp follows its own part of the music"); },
    // the part of the track the film uses, for the finished video. null = no music, or its file is missing
    async forFilm(dur) {
      const m = mus(), buf = m && await sound(); if (!buf) return null; const from = Math.round((m.from || 0) * RATE), n = Math.min(buf.length - from, Math.round(dur * RATE)); if (n < 1) return null;
      const out = new AudioBuffer({ length: n, numberOfChannels: Math.min(2, buf.numberOfChannels), sampleRate: RATE }), tail = from + n < buf.length ? Math.min(n, Math.round(TAIL * RATE)) : 0;   // a track that is cut off fades out
      for (let c = 0; c < out.numberOfChannels; c++) { const a = buf.getChannelData(c).slice(from, from + n); for (let i = 0; i < tail; i++) a[n - 1 - i] *= i / tail; out.copyToChannel(a, c); } return out;
    },
    dials: { get from() { const m = mus(); return m ? m.from || 0 : 0; }, set from(v) { const m = mus(); if (m) put(Object.assign({}, m, { from: Math.max(0, Math.min(v, m.n / m.fps)) })); }, get band() { const o = h.selected(); return o && o.flBand || "Beat"; }, set band(v) { const o = h.selected(); if (o && o.type === "light") o.flBand = v; } }
  };
  return live;
}

export function musicCard(ui, k) {
  const { sliderRow, segGroup, showIf, bind } = ui, { el, btn, live, lamp } = k, head = (text) => el("div", { class: "lbl3", text }), wrap = (n) => el("div", { class: "row wrap" }, n), only = (n, fn) => { showIf(n, fn); return n; }, on = () => !!live.track;
  const grid = (n, list) => el("div", { style: { display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" } }, list), bands = (p) => { const s = segGroup(p, MUSIC.BANDS.map((v) => ({ v, l: v }))); Object.assign(s.style, { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px", width: "100%" }); return el("div", {}, [s]); };
  const name = el("div", { class: "lbl3" }); bind(() => { const m = live.track; name.textContent = "TRACK: " + (m ? m.name.toUpperCase() + ", " + Math.round(m.n / m.fps) + " S" : "NONE"); });
  return ui.card("Music", [
    name, only(el("div", { class: "hint", text: "Add a track, or drop one onto the view. Light and colour then move to it, and it plays in the finished film." }), () => !on()),
    el("div", {}, [grid(2, [btn("Add track...", () => live.open()), btn("Remove track", live.clear)])]),
    only(wrap([sliderRow("Start at", "music.from", 0, 300, 0.1, " s")]), on), only(el("div", {}, [grid(1, [btn("Film as long as the music", live.fit)])]), on),
    only(head("THE PICTURE FOLLOWS"), on), only(bands("scene.musBand"), on), only(wrap([sliderRow("Glow", "scene.musGlow", 0, 100, 1, "%"), sliderRow("Light", "scene.musLight", 0, 100, 1, "%"), sliderRow("Colour", "scene.musCol", 0, 100, 1, "%")]), on),
    only(head("LAMPS FOLLOW"), on), only(el("div", {}, [grid(2, [btn("Selected lamp", live.lamp), btn("All lamps", live.lamps)])]), on), only(bands("music.band"), () => on() && lamp() && lamp().fl === "Music"),
    only(el("div", { class: "hint", text: "Quick flashing can trigger seizures in some viewers. Keep Light low for fast tracks." }), on)
  ]);
}
export const MUSIC_HELP = {
  "tab:Music": "A track that lamps, glow and colour follow, and that plays in the finished film.", "card:Music": "A track that lamps, glow and colour follow, and that plays in the finished film.",
  "btn:Add track...": "Adds an MP3, WAV, M4A, FLAC or OGG. Use music you have the rights to.", "btn:Remove track": "Takes the music out of the film. The file stays in Documents/Pixel Scape/Library/Music.", "music.from": "The second of the track where the film starts.", "btn:Film as long as the music": "Sets the film's length to the rest of the track, 10 minutes at most.",
  "scene.musBand": "The part of the music the picture follows. Beat: the hits. Bass: drums and bass. Middle: voices and most instruments. Treble: cymbals and hiss.", "scene.musGlow": "Bright parts glow with the music.", "scene.musLight": "The whole picture gets brighter and darker with the music. Quick flashing can trigger seizures in some viewers.", "scene.musCol": "Colours get stronger and shift a little with the music.",
  "btn:Selected lamp": "Makes the selected lamp follow the music.", "btn:All lamps": "Makes every lamp follow the music, each one its own part of it.", "music.band": "The part of the music the selected lamp follows."
};
