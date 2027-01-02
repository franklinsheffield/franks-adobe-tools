#!/usr/bin/env node
"use strict";
// Copies the shared Pixel Scape engine (plugins/worlds-brew/js) into engine/ and the suite UI kit (shared/) into engine/kit/,
// so the app and the Photoshop plugin render the same scenes with the same code.
//   node tools/sync-engine.js          copy
//   node tools/sync-engine.js --check  list stale files, exit 1 if any
const fs = require("fs"), path = require("path");
const APP = path.resolve(__dirname, ".."), REPO = path.resolve(APP, "../.."), OUT = path.join(APP, "engine");
// the suite UI kit goes in engine/kit/ (its controls.js is not the engine's camera controls.js)
const KIT = ["ui.js", "console.js", "png.js", "layout.js", "panel.css", "controls.js", "help.js", "help-text.js", "pixfont.js", "glass.js", "glass-apps.js", "glass-assets.js"];
const SRC = [[path.join(REPO, "plugins/worlds-brew/js"), null, OUT], [path.join(REPO, "shared"), KIT, path.join(OUT, "kit")]];
function files() {
  const list = [[path.join(APP, "node_modules/three/examples/jsm/controls/TransformControls.js"), path.join(APP, "renderer/vendor/TransformControls.js")],   // packaged apps leave out node_modules/*/examples
    [path.join(APP, "node_modules/manifold-3d/manifold.js"), path.join(APP, "renderer/vendor/manifold.js")], [path.join(APP, "node_modules/manifold-3d/manifold.wasm"), path.join(APP, "renderer/vendor/manifold.wasm")], [path.join(APP, "node_modules/manifold-3d/LICENSE"), path.join(APP, "renderer/vendor/manifold.LICENSE")],   // Cut / join (Apache 2.0)
    [path.join(APP, "node_modules/three/examples/jsm/libs/meshopt_decoder.module.js"), path.join(APP, "renderer/vendor/meshopt_decoder.module.js")],   // 3D library models (meshopt-compressed)
    // the physics collision engine (Rapier, Apache 2.0), one file with its WebAssembly inside; loaded on first use
    ...[["dist/rapier.mjs", "rapier.js"], ["LICENSE", "rapier-LICENSE.txt"]].map(([a, b]) => [path.join(APP, "node_modules/@dimforge/rapier3d-compat", a), path.join(APP, "renderer/vendor", b)])];
  for (const [dir, only, to] of SRC) for (const f of fs.readdirSync(dir)) if ((!only || only.includes(f)) && /\.(js|css)$/.test(f)) list.push([path.join(dir, f), path.join(to, f)]);
  return list;
}
// packages bundled into one file each for the window. Rebuilt when a version or the list of exports changes; the first line records them.
//   pathtracer.js  the Cinema render: three-gpu-pathtracer + three-mesh-bvh (both MIT), sharing the app's Three.js
//   mediabunny.js  video files: only the MP4 writer of Mediabunny (MPL 2.0, unmodified; source: github.com/Vanilagy/mediabunny)
const VENDOR = [
  { out: "pathtracer.js", names: ["three-gpu-pathtracer", "three-mesh-bvh"], shares: ["three"], entry: 'export { WebGLPathTracer, PhysicalCamera, PhysicalSpotLight, ShapedAreaLight } from "three-gpu-pathtracer";', external: ["three"],
    alias: { "three/examples/jsm/postprocessing/Pass.js": path.join(APP, "node_modules/three/examples/jsm/postprocessing/Pass.js") } },
  { out: "mediabunny.js", names: ["mediabunny"], shares: [], entry: 'export { Output, Mp4OutputFormat, StreamTarget, VideoSampleSource, VideoSample, canEncodeVideo, AudioBufferSource, canEncodeAudio } from "mediabunny";', note: "Source code: https://github.com/Vanilagy/mediabunny" }
];
function vendor(v, check) {
  const ver = (n) => JSON.parse(fs.readFileSync(path.join(APP, "node_modules", n, "package.json"), "utf8")).version;
  const out = path.join(APP, "renderer/vendor", v.out), stamp = "// built by tools/sync-engine.js: " + v.names.concat(v.shares).map((n) => n + "@" + ver(n)).join(" ") + " " + v.entry.replace(/[^\w,]+/g, " ").trim();
  if (fs.existsSync(out) && fs.readFileSync(out, "utf8").startsWith(stamp + "\n")) return false;
  if (!check) {
    const lic = v.names.map((n) => n + "\n" + (v.note ? v.note + "\n" : "") + fs.readFileSync(path.join(APP, "node_modules", n, "LICENSE"), "utf8").trim()).join("\n\n"), banner = stamp + "\n/*!\n" + lic + "\n*/";
    fs.mkdirSync(path.dirname(out), { recursive: true });
    require("esbuild").buildSync({ stdin: { contents: v.entry, resolveDir: APP }, bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, legalComments: "none", banner: { js: banner }, outfile: out, external: v.external || [], alias: v.alias || {} });
  }
  return true;
}
// the studio file readers (FBX, USD) and the .glb writer they hand over to, from Three.js (MIT). The readers come from a newer
// Three.js than the app's own ("three-loaders" in package.json), the first that also reads binary USD; they run on the app's core.
function vendorStudioLoaders(check) {
  const ver = (n) => JSON.parse(fs.readFileSync(path.join(APP, "node_modules", n, "package.json"), "utf8")).version, out = path.join(APP, "renderer/vendor/studio-loaders.js");
  const stamp = "// built by tools/sync-engine.js: three@" + ver("three-loaders") + " loaders on three@" + ver("three");
  if (fs.existsSync(out) && fs.readFileSync(out, "utf8").startsWith(stamp + "\n")) return false;
  if (!check) {
    const N = "three-loaders/examples/jsm/", lic = fs.readFileSync(path.join(APP, "node_modules/three-loaders/LICENSE"), "utf8").trim(); fs.mkdirSync(path.dirname(out), { recursive: true });
    const entry = 'export { FBXLoader } from "' + N + 'loaders/FBXLoader.js"; export { USDLoader } from "' + N + 'loaders/USDLoader.js"; export { GLTFExporter } from "' + path.join(APP, "node_modules/three/examples/jsm/exporters/GLTFExporter.js").replace(/\\/g, "/") + '";';
    require("esbuild").buildSync({ stdin: { contents: entry, resolveDir: APP }, bundle: true, format: "esm", target: "es2022", minify: true, legalComments: "none", external: ["three"], outfile: out,
      banner: { js: stamp + "\n/*!\nthree.js\n" + lic + "\n\nfflate, MIT License, Copyright (c) 2023 Arjun Barrett\n*/" } });
  }
  return true;
}
// player.js  what plays a game, in the app and inside every saved one: renderer/play/player.js (with fight.js, mirror.js, lying.js, particledraw.js and engine/particles.js) + Three.js (MIT) + Rapier (Apache 2.0).
// Rebuilt when any of them changes
function vendorPlayer(check) {
  const ver = (n) => JSON.parse(fs.readFileSync(path.join(APP, "node_modules", n, "package.json"), "utf8")).version, src = path.join(APP, "renderer/play/player.js"), out = path.join(APP, "renderer/vendor/player.js"), R = "@dimforge/rapier3d-compat";
  const mark = require("crypto").createHash("sha256").update([src, path.join(APP, "renderer/play/fight.js"), path.join(APP, "renderer/mirror.js"), path.join(APP, "renderer/particledraw.js"), path.join(APP, "renderer/lying.js"), ...["game", "particles", "weather", "motion", "scene"].map((n) => path.join(OUT, n + ".js"))].filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n")).join("\n")).digest("hex").slice(0, 16), stamp = "// built by tools/sync-engine.js: play/player.js " + mark + " three@" + ver("three") + " " + R + "@" + ver(R);
  if (fs.existsSync(out) && fs.readFileSync(out, "utf8").startsWith(stamp + "\n")) return false;
  if (!check) {
    const lic = [["three.js", "three"], ["Rapier", R]].map(([n, dir]) => n + "\n" + fs.readFileSync(path.join(APP, "node_modules", dir, "LICENSE"), "utf8").trim()).join("\n\n"); fs.mkdirSync(path.dirname(out), { recursive: true });
    require("esbuild").buildSync({ entryPoints: [src], bundle: true, format: "iife", globalName: "PixelScapePlay", platform: "browser", target: "es2022", minify: true, legalComments: "none", charset: "ascii", outfile: out, define: { "import.meta.url": '""' }, banner: { js: stamp + "\n/*!\n" + lic + "\n*/" } });
  }
  return true;
}
function sync(check) {
  const stale = [];
  if (!check) fs.mkdirSync(OUT, { recursive: true });
  for (const [a, b] of files()) {
    const src = fs.readFileSync(a), same = fs.existsSync(b) && Buffer.compare(src, fs.readFileSync(b)) === 0;
    if (!same) { stale.push(path.basename(b)); if (!check) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.writeFileSync(b, src); } }
  }
  for (const v of VENDOR) if (vendor(v, check)) stale.push("vendor/" + v.out);
  if (vendorStudioLoaders(check)) stale.push("vendor/studio-loaders.js");
  if (vendorPlayer(check)) stale.push("vendor/player.js");
  return stale.concat(require("./tokens-css.js").sync(check));   // + renderer/tokens.css from the suite's design tokens
}
if (require.main === module) {
  const check = process.argv.includes("--check"), s = sync(check);
  console.log(check ? (s.length ? "stale: " + s.join(", ") : "engine up to date") : "synced " + s.length + " file(s) into engine/");
  if (check && s.length) process.exit(1);
}
module.exports = { sync };
