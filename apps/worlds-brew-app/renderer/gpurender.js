// Pixel Scape app: the GPU renderer (phase 2).
// Renders a scene offscreen with the same Three.js world as the live view, at full output size:
//   Draft = 1 sample per pixel with MSAA; Final = 2x2 supersampling, sharper shadows, and reflections of the
//   scene itself (a cube map taken at the camera's aim point) on metals and glossy surfaces.
// Passes (Depth, Object mask, Sky mask) come from one extra float pass that stores distance + object id per pixel,
// in the same form as the ray tracer, so engine.layers() turns either result into the same pictures.
import * as THREE from "three";
import { World, shiny, placeCamera, applyLook } from "./view3d.js";
import { Finisher, active } from "./moodfx.js";

const E = window.require("../engine/engine.js");
const STUDIO = "./compositing.js";   // EXR extras, loaded only when asked for (opt.linear)
let R = null, canvas = null;
function renderer() {
  if (R && !R.getContext().isContextLost()) return R;   // a card that gave up between two renders: start afresh
  canvas = document.createElement("canvas");
  R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.0; R.outputColorSpace = THREE.SRGBColorSpace; R.setPixelRatio(1);
  return R;
}
const ID_VERT = `varying vec3 vW; varying vec2 vU; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const ID_FRAG = `uniform float id; uniform float cut; uniform sampler2D map; varying vec3 vW; varying vec2 vU; void main() { if (cut > 0.0 && texture2D(map, vU).a < cut) discard; gl_FragColor = vec4(distance(vW, cameraPosition), id + 10.0, 0.0, 1.0); }`;
const idMat = (id, side, like) => new THREE.ShaderMaterial({ vertexShader: ID_VERT, fragmentShader: ID_FRAG, uniforms: { id: { value: id }, cut: { value: like && like.map ? like.alphaTest : 0 }, map: { value: like && like.alphaTest > 0 ? like.map : null } }, side: side || THREE.FrontSide, fog: false });
const wait = () => new Promise((r) => setTimeout(r, 0));

// distance + object id per pixel. f = the raw picture (bottom row first): r = distance, g = id + 10 (0 = sky)
const airy = (world) => [...(world.weather || []), ...(world.bits ? world.bits.values() : []), ...(world.prints ? world.prints.values() : []), ...(world.trails ? world.trails.values() : []), ...(world.bones ? [world.bones] : [])];   // rain, snow, particles, footprints and the bones drawn over a creature: no part of the depth and mask passes
export function passBuffers(r, world, data, camera, W, H) {
  const objs = data.objs.filter((o) => o.type !== "light"), swaps = [];
  for (const [o, rec] of world.nodes) { const n = rec.node; if (o.type === "light") { n.visible = false; swaps.push([n, null]); continue; } const m = idMat(objs.indexOf(o), n.material.side, n.material);   // leaves are cut out by their picture
    swaps.push([n, n.material]); n.material = m; const f = n.userData.fur; if (f) { swaps.push([f, f.material]); f.material = idMat(objs.indexOf(o), THREE.DoubleSide); } }
  const keep = [world.water.material, world.ground.material]; world.water.material = idMat(-3, THREE.DoubleSide); world.ground.material = idMat(-4); world.sky.visible = false; const drops = airy(world).filter((m) => m.visible); drops.forEach((m) => { m.visible = false; });
  const fog = world.scene.fog; world.scene.fog = null;
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true });
  r.setSize(W, H, false); r.setClearColor(0x000000, 0); r.setRenderTarget(rt); r.clear(); r.render(world.scene, camera); r.setRenderTarget(null);
  const f = new Float32Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, f); rt.dispose();
  const depth = new Float32Array(W * H), ids = new Int16Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = ((H - 1 - y) * W + x) * 4, p = y * W + x; if (f[s + 1] < 1) { depth[p] = -1; ids[p] = -1; } else { depth[p] = f[s]; ids[p] = Math.round(f[s + 1] - 10); } }
  for (const [n, m] of swaps) { if (m) { n.material.dispose(); n.material = m; } else n.visible = true; }
  world.water.material.dispose(); world.ground.material.dispose(); world.water.material = keep[0]; world.ground.material = keep[1]; world.sky.visible = true; world.scene.fog = fog; drops.forEach((m) => { m.visible = true; });
  return { depth, ids, f };
}

// one prepared world for as many pictures as you like: a still (renderGPU below) or every frame of a film (video.js).
// Draw the same scene object each time: its objects keep their geometry, materials and mountains from frame to frame
export function openGPU(W, H, opt) {
  opt = opt || {}; const r = renderer(), gl = r.getContext(), final = opt.quality === "final";
  const maxSide = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE), 16384);
  const ss = final ? Math.max(1, Math.min(2, Math.floor(maxSide / Math.max(W, H)))) : 1;
  if (Math.max(W, H) > maxSide) throw new Error("This size is larger than the graphics card can draw (" + maxSide + " px). Try a smaller output or the ray tracer.");
  const world = new World(final ? 1024 : 512), camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 2000), out = document.createElement("canvas"); out.width = W; out.height = H;
  const g = out.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  if (final) { world.sun.shadow.mapSize.set(4096, 4096); world.ownMirror = true; }
  let env = null, crt = null, cc = null, pm = null, mix = null, fx = null;
  // Final: metals and glossy surfaces reflect the scene itself (a cube map taken at the camera's aim point)
  const reflect = (data, cam) => {
    const metals = [], hide = []; for (const rec of world.nodes.values()) { const m = rec.node.material; if (shiny(m)) { metals.push(m); if (rec.node.visible) hide.push(rec.node); } }
    if (!metals.length) return;
    for (const m of airy(world)) if (m.visible) hide.push(m);   // rain, snow and particles right beside this camera would cover its whole view
    if (!crt) { crt = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType }); cc = new THREE.CubeCamera(0.1, 1200, crt); pm = new THREE.PMREMGenerator(r); }
    cc.position.set(cam.tx, Math.max(cam.ty, (data.waterLvl || 0) + 0.3), cam.tz); hide.forEach((n) => { n.visible = false; });
    world.mirror.off(); world.scene.add(cc); cc.update(r, world.scene); world.scene.remove(cc); hide.forEach((n) => { n.visible = true; });
    const last = env; env = pm.fromCubemap(crt.texture); metals.forEach((m) => { const first = !m.envMap; m.envMap = env.texture; if (first) m.needsUpdate = true; }); if (last) last.dispose();
  };
  // place everything, t = seconds (moves the water)
  const set = (data, cam, t) => {
    world.waveT = t || 0; world.sync(data, r); applyLook(r, data); placeCamera(camera, cam, W / H);
    if (final) { for (const rec of world.nodes.values()) { const pl = rec.node.userData.pl; if (pl && pl.shadow.mapSize.x < 1024) pl.shadow.mapSize.set(1024, 1024); } reflect(data, cam); }
    world.mirror.update(r, camera, W, H);
  };
  // a graphics card that gives up draws plain white from then on: stop with a message, and start afresh next time
  const alive = () => { if (!gl.isContextLost()) return; if (R === r) { R = null; canvas = null; } throw new Error("The graphics card stopped during this render. Try again with a smaller size or the Draft quality."); };
  const paper = canvas, draw = () => { r.setSize(W * ss, H * ss, false); r.setRenderTarget(null); r.render(world.scene, camera); };
  const mood = (data, t) => { if (!active(data)) return; if (!fx) fx = new Finisher(r); fx.draw(world, data, camera, t); };   // moods and effects, over the finished picture
  return {
    ss, world, camera, canvas: out,
    frame(data, cam, t) { set(data, cam, t); draw(); mood(data, t); alive(); g.drawImage(paper, 0, 0, W, H); return out; },   // down to the output size (2x2 box average when supersampled)
    // motion blur: n moments while the shutter is open, averaged as light. moment(i) -> { data, cam, t }
    blurred(n, moment) {
      if (!mix) mix = shutter(W * ss, H * ss); mix.start(r); let q = null;
      for (let i = 0; i < n; i++) { q = moment(i); set(q.data, q.cam, q.t); draw(); mix.add(r, n); }
      mix.show(r); mood(q.data, q.t); alive(); g.drawImage(paper, 0, 0, W, H); return out;
    },
    pixels: () => new Uint8Array(g.getImageData(0, 0, W, H).data.buffer),
    passes: (data) => passBuffers(r, world, data, camera, W, H),
    close() { world.dispose(); [env, crt, pm, mix, fx].forEach((e) => e && e.dispose()); r.setSize(1, 1, false); }
  };
}
// adds finished pictures together in linear light (a bright spot then leaves a bright streak, as on film)
function shutter(W, H) {
  const snap = new THREE.FramebufferTexture(W, H), rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false }), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), at = new THREE.Vector2();
  const vert = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", geo = new THREE.PlaneGeometry(2, 2);
  const mk = (frag, uniforms, more) => { const m = new THREE.ShaderMaterial(Object.assign({ vertexShader: vert, fragmentShader: "varying vec2 vUv; uniform sampler2D src; uniform float k; " + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false }, more)), s = new THREE.Scene(); s.add(new THREE.Mesh(geo, m)); s.userData.m = m; return s; };
  const add = mk("void main() { vec3 c = texture2D(src, vUv).rgb; c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); gl_FragColor = vec4(c * k, 1.0); }", { src: { value: snap }, k: { value: 1 } }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const show = mk("void main() { vec3 c = texture2D(src, vUv).rgb; gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0); }", { src: { value: rt.texture }, k: { value: 1 } });
  return {
    start(r) { r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.setRenderTarget(null); },
    add(r, n) { r.copyFramebufferToTexture(snap, at); add.userData.m.uniforms.k.value = 1 / n; const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(rt); r.render(add, cam); r.setRenderTarget(null); r.autoClear = auto; },
    show(r) { r.render(show, cam); },
    dispose() { snap.dispose(); rt.dispose(); geo.dispose(); add.userData.m.dispose(); show.userData.m.dispose(); }
  };
}

/* data = scene, cam = camera, W x H output, opt = { quality: "draft" | "final", passes: bool, t: seconds, linear: bool (+ linear, z, cover for EXR: see compositing.js) }, hooks = { status(text) }
   returns { w, h, rgba, depth, ids, ms } like the ray tracer */
export async function renderGPU(data, cam, W, H, opt, hooks) {
  opt = opt || {}; hooks = hooks || {}; const t0 = performance.now(), g = openGPU(W, H, opt);
  try {
    hooks.status && hooks.status("Drawing " + W * g.ss + " x " + H * g.ss + "..."); await wait();
    g.frame(data, cam, opt.t); const rgba = g.pixels(); let depth = null, ids = null;
    if (opt.passes) { hooks.status && hooks.status("Passes..."); await wait(); ({ depth, ids } = g.passes(data)); }
    let extra = null; if (opt.linear) { hooks.status && hooks.status("Linear light and masks..."); await wait(); const C = await import(STUDIO), r = renderer(), fin = opt.quality === "final"; extra = Object.assign({ linear: C.linearPicture(r, g.world.scene, g.camera, W, H, fin ? 4 : 1) }, C.studioPasses(r, g.world, data, g.camera, W, H, fin ? 16 : 8)); }
    return Object.assign({ w: W, h: H, rgba, depth, ids, ms: performance.now() - t0, ss: g.ss }, extra);
  } finally { g.close(); }
}
export const passPictures = (res, want) => E.layers(res, want);
export const loseForTest = () => R.forceContextLoss();
