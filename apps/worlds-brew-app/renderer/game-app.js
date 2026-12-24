// Pixel Scape games in the window: the Play step. What each object does, the rules, playing the scene right here, and saving it as one
// .html file that plays in any browser. The rules are engine/game.js; renderer/play/player.js plays, from the .glb the scene is saved as,
// so what you play here is what everybody else gets. Desktop only.
const load = window.require;   // desktop only: the web build bundles what "req" asks for
const D = Math.PI / 180, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let GM = null;

// ready-made pieces: a shape with its finish and its role
const paint = (pcol, more) => Object.assign({ mat: "Custom", refl: null, hue: 0, pcol, pmet: 0, prough: 0.6, pglass: 0, pior: 1.5, pcoat: 0, psheen: 0, pglow: 0, ptrans: 0 }, more);
export const PIECES = {
  Coin: { type: "torus", s: 0.35, up: 0.7, o: paint("#FFC94D", { rx: 90, pmet: 1, prough: 0.25 }), game: { role: "Collect" } },
  Finish: { type: "torus", s: 1.6, up: 0.4, o: paint("#5EFFC8", { rx: 90, pglow: 2 }), game: { role: "Goal" } },
  Crate: { type: "cube", s: 0.45, o: paint("#A9713F", { prough: 0.8 }), game: { role: "Push", power: 15 } },
  Ball: { type: "sphere", s: 0.4, o: paint("#F05A3C", { prough: 0.3, pcoat: 0.6 }), game: { role: "Push", power: 3 } },
  Trampoline: { type: "cylinder", s: 0.9, o: paint("#3D7DFF", { sy: 0.18, prough: 0.4 }), game: { role: "Bounce", power: 12 } },
  Spikes: { type: "cone", s: 0.5, o: paint("#E0202A", { prough: 0.35 }), game: { role: "Danger" } },
  Gate: { type: "cube", s: 1.2, o: paint("#6B5BD2", { sz: 0.15, sx: 1.4, pglow: 0.4 }), game: { role: "Gate" } },
  Checkpoint: { type: "cylinder", s: 0.8, o: paint("#FFD84A", { sy: 0.06, pglow: 1.5 }), game: { role: "Checkpoint" } },
  Sign: { type: "cube", s: 0.7, o: paint("#D9B382", { sz: 0.08, sy: 0.6, prough: 0.85 }), game: { role: "Message", text: "Write something here" } }
};

/* h = { S, CT, scene(), selected(), select(o), commit(), changed(kind), say(text, isError), busy(), job(what, fn), pause(on), save(options) -> file or null, write(file, bytes), name(), sample() -> adds the character, show(card) } */
export function createGame(h) {
  GM = load("../engine/game.js"); const fs = load("fs"), path = load("path"), here = (p) => path.join(decodeURIComponent(new URL("./", import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1"), p), sc = h.scene, me = () => { const o = h.selected(); return o && o.type !== "light" ? o : null; };
  // settings are replaced, never changed in place, so undo steps stay whole
  const game = {}, put = (k, v) => { sc().game = Object.assign({}, sc().game, { [k]: v }); }, own = (k, v) => { const o = me(); if (o) o.game = Object.assign({}, o.game, { [k]: v }); };
  for (const k of ["view", "speed", "jump", "gravity", "loop", "goal", "title", "win", "start"]) Object.defineProperty(game, k, { enumerable: true, get: () => GM.settings(sc().game)[k], set: (v) => put(k, v) });
  Object.defineProperty(game, "role", { get: () => (me() ? GM.role(me()) : ""), set: (r) => setRole(r) });
  Object.defineProperty(game, "power", { get: () => { const o = me(), d = o && GM.ROLES[GM.role(o)].dial; return d ? GM.extras(o).power : 0; }, set: (v) => own("power", v) });
  Object.defineProperty(game, "text", { get: () => { const o = me(); return (o && o.game && o.game.text) || ""; }, set: (v) => own("text", v) });
  function setRole(r) { const o = me(); if (!o || !GM.ROLES[r]) return; if (r === "Player") sc().objs.forEach((q) => { if (q !== o && q.game && q.game.role === "Player") q.game = Object.assign({}, q.game, { role: "Solid" }); }); o.game = Object.assign({}, o.game, { role: r }); }
  function useRole(r) { if (!me()) { h.say("Select an object first.", true); return; } setRole(r); h.commit(); h.changed("val"); h.say(r + ": " + GM.ROLES[r].help); }
  // a piece lands next to what you look at, on whatever is there
  function piece(name) {
    const P = PIECES[name], s = sc(), c = s.cam, n = s.objs.filter((o) => o.game).length, a = n * 2.399963, r = 1.2 + 0.35 * Math.sqrt(n), o = h.S.obj(P.type, 0, 0, 0, P.s, "Custom"); Object.assign(o, P.o, { name, game: Object.assign({}, P.game) }); s.objs.push(o); h.CT.placeAt(s, o, +(c.tx + Math.cos(a) * r).toFixed(2), +(c.tz + Math.sin(a) * r).toFixed(2), true); if (P.up) o.y = +(o.y + P.up).toFixed(3);
    h.select(o); h.commit(); h.changed("scene"); h.say(name + ": " + GM.ROLES[P.game.role].help); return o;
  }
  async function hero() { const o = await h.sample(); if (!o) return null; h.select(o); setRole("Player"); h.commit(); h.changed("scene"); h.show("Role"); h.say("This is who you play. Walk, run and jump are built in."); return o; }
  function startHere() { const c = sc().cam; put("start", { x: +c.tx.toFixed(2), y: +(c.ty + 0.5).toFixed(2), z: +c.tz.toFixed(2), yaw: +(((c.yaw % 360) + 360) % 360).toFixed(1) }); h.commit(); h.changed("val"); h.say("The game starts at the middle of this view, looking this way."); }
  function startAuto() { put("start", null); h.commit(); h.changed("val"); h.say("The game starts where the camera stands."); }

  // ---- the scene as the .glb the player takes
  async function pack(hooks) {
    const { buildScene } = await import("./studioscene.js"), s = await buildScene(sc(), sc().cam, { gltf: true, mountains: 256, pictures: 1024, game: true, hero: new Uint8Array(fs.readFileSync(here("../characters/pip.glb"))) }, hooks); if (!s) return null;
    hooks && hooks.status && hooks.status("Packing..."); await wait(0); return load("../engine/glb.js").glb(s, { short: true });
  }
  // ---- playing it right here
  let shell = null, frame = null, on = null;
  async function play(opt) {
    if (shell || h.busy()) return false; let glb = null; await h.job("Play", async (hooks) => { glb = await pack(hooks); return glb ? "Playing. Press Esc twice to come back." : null; }); if (!glb) return false;
    h.pause(true); shell = document.createElement("div"); shell.className = "gameplay"; frame = document.createElement("iframe"); frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-pointer-lock"); frame.allow = "autoplay *; gamepad *; fullscreen *"; frame.title = "The game";
    const back = document.createElement("button"); back.type = "button"; back.className = "btn"; back.textContent = "Back to editing"; back.addEventListener("click", stop); shell.append(frame, back); document.body.appendChild(shell);
    return new Promise((done) => {
      on = (e) => {
        if (!frame || e.source !== frame.contentWindow || !e.data || !e.data.play) return; const k = e.data.play;
        if (k === "page") { const b = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength); glb = null; frame.contentWindow.postMessage({ glb: b, opt: opt || {} }, "*", [b]); }
        else if (k === "ready") { if (!(opt && opt.quiet)) frame.focus(); done(true); } else if (k === "exit") stop(); else if (k === "error") { stop(); h.say("The game could not start: " + e.data.text, true); done(false); }
      };
      window.addEventListener("message", on); frame.src = new URL("./play/index.html", import.meta.url).href;
    });
  }
  function stop() { if (!shell) return; window.removeEventListener("message", on); shell.remove(); shell = frame = on = null; h.pause(false); h.say("Back in the editor."); }
  // ---- one file anybody can open
  async function saveGame(file) {
    if (!file) file = await h.save({ title: "Save the game", name: h.name() + " game.html", filters: [{ name: "Game, one web page (.html)", extensions: ["html"] }] }); if (!file) return null; if (!/\.html?$/i.test(file)) file += ".html";
    return h.job("Game", async (hooks) => { const glb = await pack(hooks); if (!glb) return null; hooks.status("Writing..."); await wait(0); const b = page(glb, game.title || sc().name || "Pixel Scape"); await h.write(file, b); return "Saved " + path.basename(file) + " (" + Math.max(1, Math.round(b.length / 1e6)) + " MB). Open it in any browser to play."; });
  }
  function page(glb, title) {
    const zip = load("zlib").gzipSync(glb, { level: 6 }), t = String(title).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";"), js = fs.readFileSync(here("vendor/player.js"), "utf8").replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--"), E = new TextEncoder();
    const head = `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="generator" content="Pixel Scape"><title>${t}</title>\n<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#game{position:fixed!important;inset:0}#wait{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font:500 18px system-ui,sans-serif;text-align:center;padding:24px}</style></head>\n<body><div id="game"></div><div id="wait">Loading...</div>\n<script>${js}</script>\n<script id="scene" type="text/plain">`;
    const tail = `</script>\n<script>(async()=>{const w=document.getElementById("wait"),n=document.getElementById("scene");try{const s=atob(n.textContent),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);n.remove();const g=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();window.__game=await PixelScapePlay.start(document.getElementById("game"),g,window.__opt||{});w.remove()}catch(e){w.textContent="This game could not start: "+(e.message||e)}})()</script></body></html>\n`;
    const a = E.encode(head), m = load("buffer").Buffer.from(zip.toString("base64"), "latin1"), z = E.encode(tail), out = new Uint8Array(a.length + m.length + z.length); out.set(a); out.set(m, a.length); out.set(z, a.length + m.length); return out;
  }
  return { game, GM, me, useRole, setRole, piece, hero, startHere, startAuto, play, stop, saveGame, pack, page, notes: () => GM.check(sc()), get playing() { return !!shell; }, get window() { return frame && frame.contentWindow; } };
}

// the Inspector's cards. k = { el, btn, live, exportGLB() }
export function gameCards(ui, k) {
  const { card, sliderRow, segGroup, showIf, bind } = ui, { el, btn, live } = k, GM = live.GM, head = (text) => el("div", { class: "lbl3", text }), only = (n, fn) => { showIf(n, fn); return n; }, wrap = (...n) => el("div", { class: "row wrap" }, n);
  const grid = (n, seg) => { Object.assign(seg.style, { display: "grid", gridTemplateColumns: "repeat(" + n + ", 1fr)", gap: "4px", width: "100%" }); return el("div", {}, [seg]); }, even = (n, list) => grid(n, el("div", {}, list)), is = (r) => () => !!live.me() && live.game.role === r;
  const words = (key, name, rows) => { const i = el(rows ? "textarea" : "input", Object.assign({ class: "num wide", "data-key": "game." + key, spellcheck: "false" }, rows ? { rows: String(rows) } : { type: "text" })); if (rows) i.style.width = "100%"; bind(() => { if (document.activeElement !== i) i.value = live.game[key]; }); i.addEventListener("change", () => { if (i.value !== live.game[key]) { live.game[key] = i.value; k.commit(); ui.refreshAll(); } }); ui.helpAt(i, { key: "game." + key, name, kind: "info" }); return i; };
  const what = el("div", { class: "hint" }), notes = el("div", { class: "hint" }), from = el("div", { class: "hint" }); bind(() => { const o = live.me(); what.textContent = o ? GM.ROLES[GM.role(o)].help : ""; const n = live.notes(); notes.textContent = n.join(". ") + (n.length ? "." : ""); from.textContent = live.game.start ? "Starts where you set it." : "Starts where the camera stands."; });
  return [card("Role", [
    head("IN THE GAME THIS IS"), grid(3, segGroup("game.role", Object.keys(GM.ROLES).map((v) => ({ v, l: v })))), what,
    only(wrap(sliderRow("Weight", "game.power", ...GM.ROLES.Push.dial.slice(1, 3), 1, "kg")), is("Push")), only(wrap(sliderRow("Throw", "game.power", ...GM.ROLES.Bounce.dial.slice(1, 3), 0.5, "")), is("Bounce")), only(words("text", "Sign text", 3), is("Message"))
  ]), card("Game", [
    even(2, [btn("Play", () => live.play()), btn("Save the game...", () => live.saveGame())]), notes,
    head("SEEN THROUGH"), grid(2, segGroup("game.view", GM.VIEWS.map((v) => ({ v, l: v === "Eyes" ? "Your eyes" : "From behind" })))),
    head("TO WIN"), grid(1, segGroup("game.goal", GM.LOOPS && GM.GOALS.map((v) => ({ v, l: v })))),
    head("THE PLAYER"), wrap(sliderRow("Speed", "game.speed", 1, 15, 0.1, ""), sliderRow("Jump", "game.jump", 0, 10, 0.1, ""), sliderRow("Pull", "game.gravity", 1, 40, 0.5, "")), even(2, [btn("Start here", live.startHere), btn("Start at camera", live.startAuto)]), from,
    head("MOVING THINGS"), grid(2, segGroup("game.loop", GM.LOOPS.map((v) => ({ v, l: v })))),
    head("NAME OF THE GAME"), words("title", "Name of the game"), head("WHEN YOU WIN"), words("win", "Winning words"),
    head("FOR OTHER GAME PROGRAMS"), even(1, [btn("Export GLB...", () => k.exportGLB())])
  ])];
}

export const GAME_HELP = {
  "card:Role": "What the selected object does when somebody plays the scene.", "card:Game": "Walk around in your scene, set the rules, and save it as a game.", "tab:Role": "What the selected object does when somebody plays the scene.", "tab:Game": "Walk around in your scene, set the rules, and save it as a game.",
  "game.role": "Solid things hold you up and stop you. Walk through is only for looking at. Push falls and rolls. Collect is picked up. Goal wins. Danger sends you back. Bounce throws you up. A Gate opens when everything is collected. A Checkpoint is a new starting place. A Message shows its text when you come near. The Player is who you play.",
  "game.power": "For Push: how heavy it is. For Bounce: how hard it throws you up.", "game.text": "What the sign says when the player comes close.",
  "btn:Play": "Play the scene right here. W A S D or the arrows walk, the mouse looks, Space jumps, Shift runs, V changes the view. Press Esc twice to come back.", "btn:Save the game...": "Saves the whole game as one web page. Send it to anybody: it plays in any modern browser, also without internet.",
  "game.view": "Your eyes shows the world as the player sees it. From behind shows the character. V switches while playing.", "game.goal": "What wins the game. Just explore has no end.",
  "game.speed": "Walking speed in metres a second. Shift goes nearly twice as fast.", "game.jump": "How high a jump goes, in metres. 0 turns jumping off.", "game.gravity": "How strongly everything is pulled down. Earth is 9.8; games usually feel better with more.",
  "btn:Start here": "The player starts at the middle of the view, looking the way you look now.", "btn:Start at camera": "The player starts where the scene's camera stands, or on the nearest dry ground.",
  "game.loop": "What moving things do at the end of the film: go back the way they came, or jump to the beginning.", "game.title": "Shown before the game starts. Left empty, the scene's name is used.", "game.win": "Shown when the player wins.",
  "btn:Export GLB...": "Saves the scene as a .glb for three.js, Unity, Godot, Unreal or Blender: shapes, materials, lamps, camera, movement, characters and creatures with their bones, and every object's role.",
  "shelf.piece": "Adds a ready-made game piece next to what you look at. Change its look and role like any object.", "shelf.role": "Gives the selected object this role in the game."
};
