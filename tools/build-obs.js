#!/usr/bin/env node
"use strict";
// Builds the Lab Console for OBS:
//   obs/shaders/<tool>.shader   obs-shaderfilter files (uniform block from obs/src/params.js + body .hlsl)
//   obs/lab-console.html        the dock: one self-contained page (styles, icons, looks, shaders inside)
//   dist/lab-console-obs-<version>.zip   what to share: the dock, the shaders and the install guide
//   node tools/build-obs.js          (--check: fail if the committed files are out of date)
const fs = require("fs"), path = require("path");
const { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), OBS = path.join(ROOT, "obs"), SRC = path.join(OBS, "src");
const VERSION = "1.3.0";
const P = require(path.join(SRC, "params.js"));

function shaderText(t) {
  const T = P.TOOLS[t];
  const body = fs.readFileSync(path.join(SRC, T.file + ".hlsl"), "utf8")
    .replace(/\/\*@GEN:(\w+)@\*\//g, (m, k) => { if (!P.GEN[k]) throw new Error("no GEN " + k); return P.GEN[k](); });
  return `// ${T.name} ${VERSION} for OBS (obs-shaderfilter by Exeldro). Lab suite, ${T.code}.\n` +
    `// ${T.blurb}\n` +
    `// Made by tools/build-obs.js from obs/src: edit those, not this file.\n\n` +
    P.uniformBlock(t) + "\n\n" + MOTION_PRE + "\n" + withMotion(body, T.file) + "\n" +
    (T.motionInBody ? MOTION_ENTRY.replace("v2.uv = lab_fwd(uv - j);", "v2.uv = uv - j;   // this tool moves its own pattern (lab_fwd in the body)") : MOTION_ENTRY);
}

// 1.3 Motion: obs/src/motion.hlsl wraps every effect body (see the notes at its top)
const MOTION_SRC = fs.readFileSync(path.join(SRC, "motion.hlsl"), "utf8").split("//@ENTRY@");
const MOTION_PRE = MOTION_SRC[0], MOTION_ENTRY = MOTION_SRC[1];
function withMotion(body, name) {
  const need = (re, what) => { if (!re.test(body)) throw new Error(name + ": no " + what); };
  need(/float4 mainImage\(VertData v_in\) : TARGET/, "mainImage");
  need(/float lab_hash\(float2 p\)\s*\{/, "lab_hash");
  return body
    .replace("float4 mainImage(VertData v_in) : TARGET", "float4 lab_effect(VertData v_in)")
    .replace(/float lab_hash\(float2 p\)\s*\{/, "float lab_hash(float2 p)\n{\n    p += lab_seed_off();")
    .replace(/\belapsed_time\b/g, "lab_time()")
    .replace(/image\.Sample\(textureSampler,\s*/g, "lab_img(");
}

// The dock reads looks saved in the other Labs with the same code that made its built-in looks, so those files go in as they are:
// window.LabSaved = { parse, fromSaved(tool, p), files: { "crt-phaser": "scanline", ... } }
function savedLooks() {
  const files = ["shared/looks-shared.js", "shared/imgmath.js", "shared/ascii.js", "plugins/dithers-brew/js/palettes.js", ...Object.values(P.SAVED), "obs/src/motion.js", "obs/src/tools-wave2.js", "obs/src/params.js"];
  const byFile = {}; for (const [tool, f] of Object.entries(P.SAVED)) byFile[f.startsWith("ports/") ? "halo-3" : f.split("/")[1]] = tool;
  const mods = files.map((f) => JSON.stringify(f) + ": function (module, exports, require) {\n" + fs.readFileSync(path.join(ROOT, f), "utf8") + "\n}").join(",\n");
  return `window.LabSaved = (function () {
  const MODS = {\n${mods}\n};
  const plain = (f) => f.replace(/^(\\.\\.?\\/)+/, "").replace(/^core\\//, "shared/"), done = {}, __dirname = "";
  const pathMod = { join: (a, b) => plain(b), resolve: (a, b) => plain(b) };
  function load(f) {
    if (f === "path") return pathMod;
    f = plain(f); if (!MODS[f]) f = Object.keys(MODS).find((k) => k.endsWith("/" + f)); if (!f) throw new Error("not in the dock");
    if (!done[f]) { const m = done[f] = { exports: {} }; MODS[f](m, m.exports, load); }
    return done[f].exports;
  }
  return { parse: (s, tool) => load("shared/looks-shared.js").parse(s, tool), fromSaved: (tool, p) => load("obs/src/params.js").fromSaved(tool, p, ""), files: ${JSON.stringify(byFile)} };
})(); /* LabSaved */`;
}

function build() {
  const out = {};
  const shaders = {};
  for (const t of Object.keys(P.TOOLS)) {
    shaders[t] = shaderText(t);
    out[path.join(OBS, "shaders", P.TOOLS[t].file + ".shader")] = shaders[t];
  }
  const icon = (f) => "data:image/png;base64," + fs.readFileSync(path.join(ROOT, "ae/console/icons", f)).toString("base64");
  const tools = {};
  for (const [k, T] of Object.entries(P.TOOLS)) tools[k] = Object.assign({}, T);
  const data = { VERSION, TOOLS: tools, LOOKS: P.buildLooks(ROOT), SHADERS: shaders, ICONS: {} };
  for (const [k, T] of Object.entries(P.TOOLS)) data.ICONS[k] = icon(T.icon || { scanline: "crt-phaser.png", halo: "mobglow.png" }[k]);
  const css = fs.readFileSync(path.join(ROOT, "ae/console/css/console.css"), "utf8") + "\n" + fs.readFileSync(path.join(SRC, "dock.css"), "utf8");
  const js = ["obsws.js", "motion.js", "dock.js"].map((f) => fs.readFileSync(path.join(SRC, f), "utf8")).join("\n");
  const js2 = savedLooks() + "\n" + js;
  let html = fs.readFileSync(path.join(SRC, "dock.html"), "utf8");
  const put = (mark, s) => { const i = html.indexOf(mark); if (i < 0) throw new Error("missing " + mark); html = html.slice(0, i) + s + html.slice(i + mark.length); };
  put("/*@CSS@*/", css);
  put("/*@DATA@*/", "window.LAB = " + JSON.stringify(data).replace(/<\//g, "<\\/") + ";");
  put("/*@JS@*/", js2.replace(/<\//g, "<\\/"));
  out[path.join(OBS, "lab-console.html")] = html;
  return out;
}

if (require.main === module) {
  const files = build();
  if (process.argv.includes("--check")) {
    const stale = Object.keys(files).filter((f) => !fs.existsSync(f) || fs.readFileSync(f, "utf8") !== files[f]);
    if (stale.length) { console.error("out of date (run node tools/build-obs.js):\n  " + stale.map((f) => path.relative(ROOT, f)).join("\n  ")); process.exit(1); }
    console.log("obs build up to date"); process.exit(0);
  }
  for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); }
  // share zip: Lab Console OBS/ { lab-console.html, shaders/*.shader, INSTALL.md }
  const stage = path.join(ROOT, "dist", "obs-stage"), top = path.join(stage, "Lab Console OBS");
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(path.join(top, "shaders"), { recursive: true });
  fs.copyFileSync(path.join(OBS, "lab-console.html"), path.join(top, "lab-console.html"));
  for (const f of fs.readdirSync(path.join(OBS, "shaders"))) fs.copyFileSync(path.join(OBS, "shaders", f), path.join(top, "shaders", f));
  fs.copyFileSync(path.join(OBS, "README.md"), path.join(top, "INSTALL.md"));
  const zip = path.join(ROOT, "dist", "lab-console-obs-" + VERSION + ".zip");
  if (fs.existsSync(zip)) fs.unlinkSync(zip);
  execFileSync("zip", ["-qr", "-X", zip, "Lab Console OBS"], { cwd: stage });
  fs.rmSync(stage, { recursive: true, force: true });
  console.log("built obs/lab-console.html, obs/shaders/*.shader and " + path.relative(ROOT, zip));
}
module.exports = { build, shaderText, VERSION };
