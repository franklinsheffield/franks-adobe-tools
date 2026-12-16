// The Arcade kit (2026-12-16): what every Arcade page shares. A fixed 360 x 640 portrait stage scaled to fit, one
// animation loop, pointer + keyboard input, small Web Audio blips, a start card and a game-over card, the personal
// best on this device, and the arcade end-of-game contract: window.onGameEnd(payload), the window event
// 'arcade:gameend', and (shown in the Chamber, ?embed=1) a postMessage { ag: 1, t: "end", payload } to the room.
// Arcade games are solo score runs: they pay no Essence (the room pays ✦ only) and never take wagers.
(function () {
  const W = 360, H = 640;
  const PAL = { night: "#0E0B1A", violet: "#2A1A4A", violet2: "#3A2766", cyan: "#22E5FF", magenta: "#FF3DB8", gold: "#F2B63C", star: "#F4F1FF", dim: "#A79CC9" };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const embed = new URLSearchParams(location.search).has("embed");
  let actx = null, out = null, muted = false;
  try { muted = localStorage.getItem("arcade-muted") === "1"; } catch { /* storage blocked */ }
  /** The Chamber's Sound FX switch and volume (chamber-sfx.js, key "oracle-sfx"), read fresh for every sound. */
  function fxLevel() { let s = null; try { s = JSON.parse(localStorage.getItem("oracle-sfx")); } catch { /* none yet */ }
    if (s && s.on === false) return 0; return s && typeof s.vol === "number" ? Math.max(0, Math.min(1, s.vol)) : 0.7; }
  /** The page's audio output, scaled by the Sound FX volume (the page twin of chamber-sfx.js fxOut). */
  function fxOut(ctx) { if (!out) { out = ctx.createGain(); out.connect(ctx.destination); } out.gain.value = fxLevel(); return out; }
  function tone(f, d = 0.08, type = "sine", v = 0.12, slide = 0) {
    if (muted || fxLevel() <= 0.001) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), t + d);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(fxOut(actx)); o.start(t); o.stop(t + d + 0.02);
    } catch { /* no audio */ }
  }
  const SFX = {
    pick: () => tone(880, 0.07, "triangle", 0.1, 240), good: () => { tone(660, 0.06, "triangle"); setTimeout(() => tone(990, 0.08, "triangle"), 55); },
    bad: () => tone(160, 0.25, "sawtooth", 0.09, -80), tick: () => tone(520, 0.03, "square", 0.04), up: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.09, "triangle", 0.09), i * 70)),
    over: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.16, "sine", 0.1), i * 120)),
  };

  /** A seeded random (mulberry32) so a run can be replayed from its seed. */
  function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /** The night sky every Arcade stage starts from: a violet wash and a slow starfield. */
  function sky(n = 70, seed = 7) { const r = rng(seed); return Array.from({ length: n }, () => ({ x: r() * W, y: r() * H, s: r() * 1.6 + 0.3, v: r() * 12 + 4, a: r() * 0.6 + 0.3 })); }
  function drawSky(c, stars, dt, t) {
    const g = c.createRadialGradient(W / 2, H * 0.25, 20, W / 2, H * 0.4, H * 0.9);
    g.addColorStop(0, "#2E1E68"); g.addColorStop(0.55, "#120c2a"); g.addColorStop(1, "#07050f");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (const s of stars) { if (!reduced) { s.y += s.v * dt; if (s.y > H) { s.y = -2; } } c.globalAlpha = s.a * (0.7 + 0.3 * Math.sin(t * 2 + s.x)); c.fillStyle = PAL.star; c.fillRect(s.x, s.y, s.s, s.s); }
    c.globalAlpha = 1;
  }
  function glow(c, color, blur) { c.shadowColor = color; c.shadowBlur = reduced ? 0 : blur; }

  /**
   * game: { id, title, tagline, how: [lines], accent, init(api) -> state, update(state, dt, input, api), draw(c, state, api), score(state), moves(state) }
   * The kit calls init on every new run, update/draw each frame while playing, and ends the run when api.end() is called.
   */
  function run(game) {
    const cv = document.getElementById("stage"), c = cv.getContext("2d");
    const card = document.getElementById("card"), hud = document.getElementById("hud"), muteBtn = document.getElementById("mute");
    const BEST = "arcade-best-" + game.id;
    let best = 0; try { best = +localStorage.getItem(BEST) || 0; } catch { /* storage blocked */ }
    let st = null, phase = "start", last = 0, t = 0, seed = 0, runs = 0, playT = 0;
    const input = { x: W / 2, y: H / 2, down: false, tapped: false, keys: new Set(), pressed: new Set() };
    function fit() {
      const r = Math.min(innerWidth / W, (innerHeight - 4) / H), dpr = Math.min(devicePixelRatio || 1, 2);
      cv.style.width = W * r + "px"; cv.style.height = H * r + "px"; cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    addEventListener("resize", fit); fit();
    const toStage = (e) => { const b = cv.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * H]; };
    cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); [input.x, input.y] = toStage(e); input.down = true; input.tapped = true; e.preventDefault(); });
    cv.addEventListener("pointermove", (e) => { [input.x, input.y] = toStage(e); });
    addEventListener("pointerup", () => { input.down = false; });
    addEventListener("keydown", (e) => { if (e.repeat) return; const k = e.key.toLowerCase(); input.keys.add(k); input.pressed.add(k);
      if (phase !== "play" && (k === " " || k === "enter")) { e.preventDefault(); start(); } else if (k === " " || k.startsWith("arrow")) e.preventDefault(); });
    addEventListener("keyup", (e) => input.keys.delete(e.key.toLowerCase()));
    document.addEventListener("visibilitychange", () => { if (document.hidden && phase === "play") pause(); });
    const muteLabel = () => { muteBtn.textContent = muted ? "🔇" : "🔊"; muteBtn.setAttribute("aria-pressed", String(!muted)); muteBtn.setAttribute("aria-label", muted ? "Sound off" : "Sound on"); };
    muteBtn.onclick = () => { muted = !muted; try { localStorage.setItem("arcade-muted", muted ? "1" : "0"); } catch { /* storage blocked */ } muteLabel(); };
    muteLabel();
    const api = { W, H, PAL, SFX, rng: (s) => rng(s), glow, reduced, end: () => over(), get t() { return t; }, get seed() { return seed; }, shake: 0 };

    function show(html) { card.innerHTML = html; card.hidden = false; const b = card.querySelector("[data-go]"); if (b) { b.onclick = start; b.focus(); } }
    function intro() {
      phase = "start";
      show(`<h1>${game.title}</h1><p class="tag">${game.tagline}</p><ul>${game.how.map((l) => `<li>${l}</li>`).join("")}</ul>
        ${best ? `<p class="best">Your best: <b>${best.toLocaleString()}</b></p>` : ""}<button type="button" data-go>▶ Play</button><p class="hint">Space or tap to start</p>`);
    }
    function pause() { phase = "paused"; show(`<h1>Paused</h1><p class="tag">Score ${game.score(st).toLocaleString()}</p><button type="button" id="resume">▶ Resume</button>`);
      card.querySelector("#resume").onclick = () => { card.hidden = true; phase = "play"; last = performance.now(); }; }
    function start() {
      seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0; runs++; playT = 0;
      st = game.init(api); card.hidden = true; phase = "play"; last = performance.now(); input.tapped = false; input.pressed.clear(); api.shake = 0;
    }
    function over() {
      if (phase !== "play") return; phase = "over"; SFX.over();
      const score = Math.floor(game.score(st)), isBest = score > best;
      if (isBest) { best = score; try { localStorage.setItem(BEST, String(best)); } catch { /* storage blocked */ } }
      const payload = { matchId: `${game.id}-${seed.toString(36)}-${runs}`, game: game.id, mode: "arcade", vsAI: false, result: "score", winner: null, draw: false,
        winnerHouse: null, loserHouse: null, moves: game.moves ? game.moves(st) : 0, score, best, newBest: isBest, seed, secs: Math.round(playT * 10) / 10 };
      try { if (typeof window.onGameEnd === "function") window.onGameEnd(payload); } catch { /* host hook failed */ }
      dispatchEvent(new CustomEvent("arcade:gameend", { detail: payload }));
      if (embed && parent !== window) { try { parent.postMessage({ ag: 1, t: "end", payload }, location.origin); } catch { /* no parent */ } }
      show(`<h1>${game.overTitle ? game.overTitle(st) : "Run over"}</h1><p class="score">${score.toLocaleString()}</p>
        <p class="best">${isBest ? "✦ A new personal best ✦" : `Your best: <b>${best.toLocaleString()}</b>`}</p>${game.overLine ? `<p class="tag">${game.overLine(st)}</p>` : ""}
        <button type="button" data-go>↻ Play again</button>`);
    }
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; t += dt;
      if (phase === "play") { playT += dt; game.update(st, dt, input, api); input.tapped = false; input.pressed.clear(); }
      c.save();
      if (api.shake > 0 && !reduced) { c.translate((Math.random() - 0.5) * api.shake, (Math.random() - 0.5) * api.shake); api.shake = Math.max(0, api.shake - dt * 40); }
      if (st) game.draw(c, st, api); else { drawSky(c, game._sky || (game._sky = sky()), dt, t); }
      c.restore();
      hud.textContent = st && phase !== "start" ? (game.hud ? game.hud(st) : `Score ${Math.floor(game.score(st)).toLocaleString()}`) : "";
      requestAnimationFrame(frame);
    }
    intro(); requestAnimationFrame((n) => { last = n; frame(n); });
    window.__arcade = { start, over: () => over(), state: () => st, phase: () => phase, input };
  }
  window.ArcadeKit = { run, sky, drawSky, rng, PAL, W, H };
})();
