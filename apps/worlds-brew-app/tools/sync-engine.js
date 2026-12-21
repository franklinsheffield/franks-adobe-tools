#!/usr/bin/env node
"use strict";
// Copies the shared Pixel Scape engine (plugins/worlds-brew/js) into engine/ and the suite UI kit (shared/) into engine/kit/,
// so the app and the Photoshop plugin render the same scenes with the same code.
//   node tools/sync-engine.js          copy
//   node tools/sync-engine.js --check  list stale files, exit 1 if any
const fs = require("fs"), path = require("path");
const APP = path.resolve(__dirname, ".."), REPO = path.resolve(APP, "../.."), OUT = path.join(APP, "engine");
// the suite UI kit goes in engine/kit/ (its controls.js is not the engine's camera controls.js)
const KIT = ["ui.js", "console.js", "png.js", "layout.js", "panel.css", "controls.js", "help.js", "help-text.js", "pixfont.js"];
const SRC = [[path.join(REPO, "plugins/worlds-brew/js"), null, OUT], [path.join(REPO, "shared"), KIT, path.join(OUT, "kit")]];
function files() {
  const list = [[path.join(APP, "node_modules/three/examples/jsm/controls/TransformControls.js"), path.join(APP, "renderer/vendor/TransformControls.js")],   // packaged apps leave out node_modules/*/examples
    [path.join(APP, "node_modules/three/examples/jsm/libs/meshopt_decoder.module.js"), path.join(APP, "renderer/vendor/meshopt_decoder.module.js")]];   // 3D library models (meshopt-compressed)
  for (const [dir, only, to] of SRC) for (const f of fs.readdirSync(dir)) if ((!only || only.includes(f)) && /\.(js|css)$/.test(f)) list.push([path.join(dir, f), path.join(to, f)]);
  return list;
}
// the Cinema render's path tracer (three-gpu-pathtracer + three-mesh-bvh, both MIT) as one file that shares the app's Three.js.
// Rebuilt when any of the three versions changes; the first line records them.
function vendorPathTracer(check) {
  const ver = (n) => JSON.parse(fs.readFileSync(path.join(APP, "node_modules", n, "package.json"), "utf8")).version;
  const out = path.join(APP, "renderer/vendor/pathtracer.js"), names = ["three-gpu-pathtracer", "three-mesh-bvh", "three"];
  const lic = names.slice(0, 2).map((n) => n + "\n" + fs.readFileSync(path.join(APP, "node_modules", n, "LICENSE"), "utf8").trim()).join("\n\n");
  const stamp = "// built by tools/sync-engine.js: " + names.map((n) => n + "@" + ver(n)).join(" "), banner = stamp + "\n/*!\n" + lic + "\n*/";
  if (fs.existsSync(out) && fs.readFileSync(out, "utf8").startsWith(stamp + "\n")) return false;
  if (!check) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const entry = 'export { WebGLPathTracer, PhysicalCamera, PhysicalSpotLight, ShapedAreaLight } from "three-gpu-pathtracer";';
    require("esbuild").buildSync({ stdin: { contents: entry, resolveDir: APP }, bundle: true, format: "esm", target: "es2022", minify: true, legalComments: "none", banner: { js: banner }, outfile: out,
      external: ["three"], alias: { "three/examples/jsm/postprocessing/Pass.js": path.join(APP, "node_modules/three/examples/jsm/postprocessing/Pass.js") } });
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
function sync(check) {
  const stale = [];
  if (!check) fs.mkdirSync(OUT, { recursive: true });
  for (const [a, b] of files()) {
    const src = fs.readFileSync(a), same = fs.existsSync(b) && Buffer.compare(src, fs.readFileSync(b)) === 0;
    if (!same) { stale.push(path.basename(b)); if (!check) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.writeFileSync(b, src); } }
  }
  if (vendorPathTracer(check)) stale.push("vendor/pathtracer.js");
  if (vendorStudioLoaders(check)) stale.push("vendor/studio-loaders.js");
  return stale.concat(require("./tokens-css.js").sync(check));   // + renderer/tokens.css from the suite's design tokens
}
if (require.main === module) {
  const check = process.argv.includes("--check"), s = sync(check);
  console.log(check ? (s.length ? "stale: " + s.join(", ") : "engine up to date") : "synced " + s.length + " file(s) into engine/");
  if (check && s.length) process.exit(1);
}
module.exports = { sync };
