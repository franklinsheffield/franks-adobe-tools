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
const alpha = (m, n) => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { o[i * 4] = m.albedo[i * 3]; o[i * 4 + 1] = m.albedo[i * 3 + 1]; o[i * 4 + 2] = m.albedo[i * 3 + 2]; o[i * 4 + 3] = m.cut[i]; } return o; };
// only written when the material uses them, so plain materials keep a short file list
const glows = (m) => m.emit.some((v) => v > 0), holes = (m) => m.cut.some((v) => v < 1), worn = (m) => m.masks.some((v) => v > 0);
const EXTRA = (color, glow, masks) => [[color, 4, 8, alpha, holes], [glow, 3, 8, one("emit"), glows], [masks, 3, 8, one("masks"), worn]];
// specular workflow: metals move their colour from diffuse to specular, everything else reflects 4%
const diffuse = (m, n) => { const o = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) o[i] = m.albedo[i] * (1 - m.metal[(i / 3) | 0]); return o; };
const specGloss = (m, n) => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) o[i * 4 + c] = 0.22 * (1 - m.metal[i]) + m.albedo[i * 3 + c] * m.metal[i]; o[i * 4 + 3] = 1 - m.rough[i]; } return o; };   // 0.22 sRGB = 4% linear
// Minecraft LabPBR 1.3. _s: R smoothness, G reflectance (10 = 4%, 255 = metal), B porosity, A glow (255 = none). _n: RG DirectX normal, B AO, A height (never 0)
const labS = (m, n) => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const e = Math.max(m.emit[i * 3], m.emit[i * 3 + 1], m.emit[i * 3 + 2]); o[i * 4] = 1 - m.rough[i]; o[i * 4 + 1] = m.metal[i] > 0.5 ? 1 : 10 / 255; o[i * 4 + 2] = m.metal[i] > 0.5 ? 0 : m.rough[i] * 0.25; o[i * 4 + 3] = e > 0.004 ? e * 254 / 255 : 1; } return o; };
const labN = (m, n) => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { o[i * 4] = m.normal[i * 3]; o[i * 4 + 1] = 1 - m.normal[i * 3 + 1]; o[i * 4 + 2] = m.ao[i]; o[i * 4 + 3] = Math.max(1 / 255, m.height[i]); } return o; };

// Custom packing: any map in any channel. SOURCES: [id, label, (maps, i) => 0..1]
const px = (k, c) => (m, i) => m[k][i * 3 + c], g1 = (k) => (m, i) => m[k][i];
const SOURCES = [["none", "Black (0)", () => 0], ["white", "White (1)", () => 1], ["r", "Colour red", px("albedo", 0)], ["g", "Colour green", px("albedo", 1)], ["b", "Colour blue", px("albedo", 2)], ["nx", "Normal red", px("normal", 0)], ["ny", "Normal green (OpenGL)", px("normal", 1)], ["nyd", "Normal green (DirectX)", (m, i) => 1 - m.normal[i * 3 + 1]], ["nz", "Normal blue", px("normal", 2)],
  ["height", "Height", g1("height")], ["rough", "Roughness", g1("rough")], ["smooth", "Smoothness", (m, i) => 1 - m.rough[i]], ["metal", "Metallic", g1("metal")], ["ao", "AO", g1("ao")], ["curv", "Curvature", g1("curv")], ["cut", "Cut-out", g1("cut")], ["glow", "Glow", (m, i) => Math.max(m.emit[i * 3], m.emit[i * 3 + 1], m.emit[i * 3 + 2])], ["wear", "Worn edges mask", px("masks", 0)], ["dirt", "Dirt and rust mask", px("masks", 1)], ["growth", "Moss, snow, water mask", px("masks", 2)]];
const SRC = Object.fromEntries(SOURCES.map((s) => [s[0], s[2]]));
const CUSTOM = () => [{ name: "Color", r: "r", g: "g", b: "b", a: "off", bits: 8 }, { name: "Normal", r: "nx", g: "ny", b: "nz", a: "off", bits: 8 }, { name: "Packed", r: "ao", g: "rough", b: "metal", a: "height", bits: 8 }];
function customFiles(list) {
  const used = new Set();
  return list.map((f, i) => { let name = slug(f.name || "Map" + (i + 1)); while (used.has(name.toLowerCase())) name += "-" + (i + 1); used.add(name.toLowerCase()); const a = f.a !== "off" && SRC[f.a], ch = a ? 4 : 3, k = [SRC[f.r] || SRC.none, SRC[f.g] || SRC.none, SRC[f.b] || SRC.none].concat(a ? [a] : []); return [name, ch, f.bits === 16 ? 16 : 8, (m, n) => { const o = new Float32Array(n * ch); for (let p = 0; p < n; p++) for (let c = 0; c < ch; c++) o[p * ch + c] = k[c](m, p); return o; }]; });
}
// maps are always built OpenGL-style (green up); DirectX targets flip the green channel on export
const TARGETS = {
  pixelscape: { name: "Pixel Scape", note: "Straight into your Pixel Scape library (Library > Shaders)", plain: true,
    files: [["albedo", 3, 8, one("albedo")], ["normal", 3, 8, one("normal")], ["height", 1, 16, one("height")], ["roughness", 1, 8, one("rough")], ["metallic", 1, 8, one("metal")], ["ao", 1, 8, one("ao")]] },
  blender: { name: "Blender / glTF", note: "Principled BSDF maps, OpenGL normal",
    files: [["BaseColor", 3, 8, one("albedo")], ["Normal", 3, 8, one("normal")], ["Height", 1, 16, one("height")], ["Roughness", 1, 8, one("rough")], ["Metallic", 1, 8, one("metal")], ["AO", 1, 8, one("ao")], ["Curvature", 1, 8, one("curv")],
      ["glTF_MetallicRoughness", 3, 8, pack(() => 0, (m, i) => m.rough[i], (m, i) => m.metal[i])], ...EXTRA("BaseColorAlpha", "Emission", "WearMasks")] },
  unity: { name: "Unity (URP)", note: "Metallic map carries smoothness in alpha",
    files: [["Albedo", 3, 8, one("albedo")], ["Normal", 3, 8, one("normal")], ["MetallicSmoothness", 4, 8, smooth], ["Height", 1, 16, one("height")], ["Occlusion", 1, 8, one("ao")], ["Curvature", 1, 8, one("curv")], ...EXTRA("AlbedoAlpha", "Emission", "WearMasks")] },
  unityhdrp: { name: "Unity HDRP", note: "Mask map (R metallic, G AO, B detail mask, A smoothness)",
    files: [["BaseMap", 3, 8, one("albedo")], ["Normal", 3, 8, one("normal")], ["MaskMap", 4, 8, hdrpMask], ["Height", 1, 16, one("height")], ["Curvature", 1, 8, one("curv")], ...EXTRA("BaseMapAlpha", "Emissive", "WearMasks")] },
  unreal: { name: "Unreal Engine", note: "Packed ORM (R AO, G roughness, B metallic), DirectX normal",
    files: [["BaseColor", 3, 8, one("albedo")], ["Normal", 3, 8, flipGreen], ["ORM", 3, 8, ORM], ["Height", 1, 16, one("height")], ["Curvature", 1, 8, one("curv")], ...EXTRA("BaseColorOpacity", "Emissive", "WearMasks")] },
  godot: { name: "Godot 4", note: "ORM material (R AO, G roughness, B metallic), OpenGL normal",
    files: [["albedo", 3, 8, one("albedo")], ["normal", 3, 8, one("normal")], ["orm", 3, 8, ORM], ["height", 1, 16, one("height")], ["curvature", 1, 8, one("curv")], ...EXTRA("albedo_alpha", "emission", "wear_masks")] },
  roblox: { name: "Roblox", note: "SurfaceAppearance maps, OpenGL normal. Check Roblox's current texture size limit",
    files: [["ColorMap", 3, 8, one("albedo")], ["NormalMap", 3, 8, one("normal")], ["RoughnessMap", 1, 8, one("rough")], ["MetalnessMap", 1, 8, one("metal")], ["ColorMapAlpha", 4, 8, alpha, holes]] },
  minecraft: { name: "Minecraft (LabPBR)", note: "Resource pack block for LabPBR shaders: name.png, name_n.png and name_s.png. Pick a small size", block: true,
    files: [["", 4, 8, alpha], ["n", 4, 8, labN], ["s", 4, 8, labS]] },
  specgloss: { name: "Specular / gloss", note: "Older workflow: diffuse, specular with gloss in alpha, OpenGL normal",
    files: [["Diffuse", 3, 8, diffuse], ["SpecularGloss", 4, 8, specGloss], ["Normal", 3, 8, one("normal")], ["Height", 1, 16, one("height")], ["AO", 1, 8, one("ao")], ...EXTRA("DiffuseAlpha", "Emissive", "WearMasks")] },
  all: { name: "Every map", note: "Each map as its own file, both normal directions, 16-bit height and normal",
    files: [["Color", 3, 8, one("albedo")], ["NormalGL", 3, 16, one("normal")], ["NormalDX", 3, 16, flipGreen], ["Height", 1, 16, one("height")], ["Roughness", 1, 8, one("rough")], ["Smoothness", 1, 8, (m) => m.rough.map((v) => 1 - v)], ["Metallic", 1, 8, one("metal")], ["AO", 1, 8, one("ao")], ["Curvature", 1, 8, one("curv")], ["Glow", 3, 8, one("emit")], ["CutOut", 1, 8, one("cut")], ["WearMasks", 3, 8, one("masks")]] },
  glb: { name: "3D model (.glb)", note: "One file with the material on a shape, for Blender, web pages, Windows 3D Viewer and most engines", model: true, files: [] },
  custom: { name: "Custom packing", note: "Your own files: pick which map goes in each channel, in the Custom packing card", custom: true, files: [] }
};
const slug = (s) => String(s || "material").trim().replace(/[^A-Za-z0-9 _-]+/g, "").replace(/\s+/g, "-").slice(0, 48) || "material";
function fileName(target, base, suffix) { if (TARGETS[target].block) return slug(base).toLowerCase().replace(/-/g, "_") + (suffix ? "_" + suffix : "") + ".png"; return TARGETS[target].plain ? suffix + ".png" : slug(base) + "_" + suffix + ".png"; }
// Pixel Scape reads PBR folders from Documents/Pixel Scape/Library/Shaders/<name>/
function pixelScapeDir(documents, name) { return path.join(documents, "Pixel Scape", "Library", "Shaders", slug(name)); }
module.exports = { TARGETS, SOURCES, CUSTOM, customFiles, fileName, pixelScapeDir, slug };
