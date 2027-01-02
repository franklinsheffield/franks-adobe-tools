#!/usr/bin/env node
"use strict";
// Builds the copies the Lab Store sells: licensing ON, store ids, no other company's product names on screen.
// Private builds (tools/build.js) are untouched, so installed copies and their saved looks keep working.
//   node tools/build-store.js <public-key.pem> <out folder>    ten Photoshop .ccx files + files.json (sizes, sha256)
//   node tools/build-store.js --apps <public-key.pem>          writes the key into the three apps' licence.js, then build
//                                                              them (npm run dist:mac / dist:win) and git checkout apps
// The public key comes from the store: GET /api/licence/public-key, or scripts/licence-keygen.ts in lab-store.
const fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto");
const { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");

const FOR_SALE = {
  "dithers-brew": "dithers-lab", chrometone: "chroma-lab", depthtone: "depth-lab", mobglow: "glow", "crt-phaser": "scanline-lab",
  decompressor: "decompressor-lab", "ascii-lab": "ascii-lab", "paint-brew": "paint-lab", "batch-mock-brew": "batch-mock-lab", "proof-lab": "proof-lab"
};
const APPS = ["lab-studio", "material-lab", "mosh-lab"];
// names of other companies' products, in order (longest first)
const WORDS = [["Aperture grille (Trinitron)", "Aperture grille"], ["Trinitron", "Aperture Grille"], ["Game Boy", "Handheld Green"], ["Commodore 64", "Home Computer 64"], ["Nokia 3310", "Old Phone Green"], ["Apple II", "Home Computer II"], ["ZX Spectrum", "8-Bit Spectrum"],
  // old names of our own tools (close to another company's) and the maker's name in notes and sample text
  ["Chrometone", "Chroma"], ["Depthtone", "Depth"], ["Mobglow", "Glow"], ["CRT Phaser", "Scanline"], ["FRANK", "GLYPH"], ["Frank", "Lab"]];

function withKey(text, pem) {
  const slot = 'const PUBLIC_KEY_PEM = "";';
  if (!text.includes(slot)) throw new Error("licence.js: PUBLIC_KEY_PEM slot not found (already filled?)");
  return text.replace(slot, "const PUBLIC_KEY_PEM = " + JSON.stringify(pem.trim()) + ";");
}
function checkPem(pem) {
  const k = crypto.createPublicKey(pem);   // throws on nonsense
  if (/PRIVATE/.test(pem)) throw new Error("That is the PRIVATE key. Only the public key goes into a build.");
  if (k.asymmetricKeyType !== "ed25519") throw new Error("Not an Ed25519 key");
  return k.export({ type: "spki", format: "pem" }).toString();
}
function walk(dir, out) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) walk(p, out); else out.push(p); }
  return out;
}
// Puts the store words into every text file of a folder (also used for the packs: build-store.js --words <folder>).
function words(dir) {
  let n = 0;
  for (const f of walk(dir, [])) {
    if (/\.(js|json|html|css|md|txt|shader)$/.test(f)) {
      const a = fs.readFileSync(f, "utf8"), b = WORDS.reduce((s, [from, to]) => s.split(from).join(to), a);
      if (a !== b) { fs.writeFileSync(f, b); n++; }
    }
    if (/trinitron/i.test(path.basename(f))) { fs.renameSync(f, path.join(path.dirname(f), path.basename(f).replace(/trinitron/i, "aperture-grille"))); n++; }
  }
  return n;
}
// Copies one plugin into `dir` in its store form; returns its manifest.
function stage(plugin, dir, pem) {
  const slug = FOR_SALE[plugin];
  fs.cpSync(path.join(ROOT, "plugins", plugin), dir, { recursive: true, filter: (s) => !/(^|\/)(legacy|README\.md|\.[^/]+)$/.test(path.relative(path.join(ROOT, "plugins", plugin), s) || "x") });
  const lic = path.join(dir, plugin === "proof-lab" ? "js" : "licence", "licence.js");
  fs.writeFileSync(lic, withKey(fs.readFileSync(lic, "utf8"), pem));
  words(dir);
  const mf = path.join(dir, "manifest.json"), man = JSON.parse(fs.readFileSync(mf, "utf8"));
  man.id = "com.getlabstore." + slug.replace(/-lab$/, "").replace(/-/g, "");
  fs.writeFileSync(mf, JSON.stringify(man, null, 2) + "\n");
  return man;
}
function build(pemText, out) {
  const pem = checkPem(pemText), list = [];
  require("./sync-core.js").sync(false); require("./sync-licence.js").sync(false);
  fs.mkdirSync(out, { recursive: true });
  for (const plugin of Object.keys(FOR_SALE)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lab-store-"));
    const man = stage(plugin, tmp, pem), name = man.name.replace(/ /g, "-") + "-" + man.version + ".ccx", file = path.resolve(out, name);
    fs.rmSync(file, { force: true });
    execFileSync("zip", ["-qr", "-X", file, "."], { cwd: tmp });
    fs.rmSync(tmp, { recursive: true });
    const bytes = fs.readFileSync(file);
    list.push({ slug: FOR_SALE[plugin], id: man.id, version: man.version, file: name, bytes: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") });
  }
  fs.writeFileSync(path.join(out, "files.json"), JSON.stringify(list, null, 2) + "\n");
  return list;
}
function keyApps(pemText) {
  const pem = checkPem(pemText);
  // Mosh Lab's song splitter uses a model that is for research only: off in what is sold.
  const st = path.join(ROOT, "apps", "mosh-lab", "src", "stems.js"), t = fs.readFileSync(st, "utf8");
  if (!t.includes("const SPLITTER = true;")) throw new Error("stems.js: SPLITTER switch not found");
  fs.writeFileSync(st, t.replace("const SPLITTER = true;", "const SPLITTER = false;"));
  return APPS.map((a) => { const f = path.join(ROOT, "apps", a, "src", "licence", "licence.js"); fs.writeFileSync(f, withKey(fs.readFileSync(f, "utf8"), pem)); return path.relative(ROOT, f); });
}

if (require.main === module) {
  const [a, b] = process.argv.slice(2);
  if (!a || !b) { console.error("node tools/build-store.js <public-key.pem> <out folder>\nnode tools/build-store.js --apps <public-key.pem>\nnode tools/build-store.js --words <folder>"); process.exit(1); }
  if (a === "--words") console.log(words(b) + " files changed");
  else if (a === "--apps") console.log("licensing on in:\n  " + keyApps(fs.readFileSync(b, "utf8")).join("\n  "));
  else for (const f of build(fs.readFileSync(a, "utf8"), b)) console.log(f.file.padEnd(32) + String(f.bytes).padStart(8) + "  " + f.id);
}
module.exports = { FOR_SALE, WORDS, words, stage, build, withKey, checkPem };
