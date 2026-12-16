"use strict";
// Export targets: which files each engine / app expects, how maps are packed and named.
// A map list entry: [fileSuffix, channels, bits, (maps, n) => Float32Array]
const path = require("path");
const one = (k) => (m) => m[k];
const flipGreen = (m, n) => { const o = Float32Array.from(m.normal); for (let i = 0; i < n; i++) o[i * 3 + 1] = 1 - o[i * 3 + 1]; return o; };
const pack = (r, g, b) => (m, n) => { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { o[i * 3] = r(m, i); o[i * 3 + 1] = g(m, i); o[i * 3 + 2] = b(m, i); } return o; };
const ORM = pack((m, i) => m.ao[i], (m, i) => m.rough[i], (m, i) => m.metal[i]);
// HDRP mask map: R metallic, G AO, B detail mask (white = detail everywhere), A smoothness
const hdrpMask = (m, n) => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { o[i * 4] = m.metal[i]; o[i * 4 + 1] = m.ao[i]; o[i * 4 + 2] = 1; o[i * 4 + 3] = 1 - m.rough[i]; } return o; };
const smooth = (m, n) => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = m.metal[i]; o[i * 4 + 3] = 1 - m.rough[i]; } return o; };
// maps are always built OpenGL-style (green up); DirectX targets flip the green channel on export
const TARGETS = {
  pixelscape: { name: "Pixel Scape", note: "Straight into your Pixel Scape library (Library > Shaders)", plain: true,
    files: [["albedo", 3, 8, one("albedo")], ["normal", 3, 8, one("normal")], ["height", 1, 16, one("height")], ["roughness", 1, 8, one("rough")], ["metallic", 1, 8, one("metal")], ["ao", 1, 8, one("ao")]] },
  blender: { name: "Blender / glTF", note: "Principled BSDF maps, OpenGL normal",
    files: [["BaseColor", 3, 8, one("albedo")], ["Normal", 3, 8, one("normal")], ["Height", 1, 16, one("height")], ["Roughness", 1, 8, one("rough")], ["Metallic", 1, 8, one("metal")], ["AO", 1, 8, one("ao")], ["Curvature", 1, 8, one("curv")],
      ["glTF_MetallicRoughness", 3, 8, pack(() => 0, (m, i) => m.rough[i], (m, i) => m.metal[i])]] },
  unity: { name: "Unity (URP)", note: "Metallic map carries smoothness in alpha",
    files: [["Albedo", 3, 8, one("albedo")], ["Normal", 3, 8, one("normal")], ["MetallicSmoothness", 4, 8, smooth], ["Height", 1, 16, one("height")], ["Occlusion", 1, 8, one("ao")], ["Curvature", 1, 8, one("curv")]] },
  unityhdrp: { name: "Unity HDRP", note: "Mask map (R metallic, G AO, B detail mask, A smoothness)",
    files: [["BaseMap", 3, 8, one("albedo")], ["Normal", 3, 8, one("normal")], ["MaskMap", 4, 8, hdrpMask], ["Height", 1, 16, one("height")], ["Curvature", 1, 8, one("curv")]] },
  unreal: { name: "Unreal Engine", note: "Packed ORM (R AO, G roughness, B metallic), DirectX normal",
    files: [["BaseColor", 3, 8, one("albedo")], ["Normal", 3, 8, flipGreen], ["ORM", 3, 8, ORM], ["Height", 1, 16, one("height")], ["Curvature", 1, 8, one("curv")]] },
  godot: { name: "Godot 4", note: "ORM material (R AO, G roughness, B metallic), OpenGL normal",
    files: [["albedo", 3, 8, one("albedo")], ["normal", 3, 8, one("normal")], ["orm", 3, 8, ORM], ["height", 1, 16, one("height")], ["curvature", 1, 8, one("curv")]] }
};
const slug = (s) => String(s || "material").trim().replace(/[^A-Za-z0-9 _-]+/g, "").replace(/\s+/g, "-").slice(0, 48) || "material";
function fileName(target, base, suffix) { return TARGETS[target].plain ? suffix + ".png" : slug(base) + "_" + suffix + ".png"; }
// Pixel Scape reads PBR folders from Documents/Pixel Scape/Library/Shaders/<name>/
function pixelScapeDir(documents, name) { return path.join(documents, "Pixel Scape", "Library", "Shaders", slug(name)); }
module.exports = { TARGETS, fileName, pixelScapeDir, slug };
