"use strict";
// Chroma Lab look pack "Metal Shop" (20 looks): gradient chrome + Photo chrome, work on any photo.
// Import file: chroma-lab-metal-shop.json
const S = (p, c) => ({ p, c });
const mods = (o) => {
  const base = [
    { on: false, type: "dreamy", color: "#BFD8FF", size: 60, strength: 50 }, { on: false, type: "halo", color: "#FFFFFF", size: 25, strength: 50 },
    { on: false, type: "neon", color: "#00E5FF", size: 12, strength: 60 }, { on: false, type: "bloom", color: "#FFFFFF", size: 30, strength: 50 }];
  if (o) { const i = base.findIndex((m) => m.type === o.type); base[i] = Object.assign({}, base[i], o, { on: true }); }
  return { modules: base };
};
const metal = (stops, x) => Object.assign({ look: { stops } }, x || {});
const photo = (x) => Object.assign({ surface: { from: "photo", reflect: "horizon", horizon: 50, wave: 25 }, bands: { count: 0 }, relief: { depth: 55, gloss: 55, spec: 60 } }, x);
module.exports = { tool: "chrometone", name: "Chroma Lab", pack: "Metal Shop", file: "chroma-lab-metal-shop.json", looks: [
  { cat: "Metal", name: "Brushed Steel", p: metal([S(0, "#14171B"), S(35, "#6A727C"), S(55, "#E6EAEE"), S(72, "#8A929C"), S(100, "#F4F6F8")], { bands: { count: 8, shape: "sine", soft: 70, mix: 25 }, finish: { grain: 20 } }) },
  { cat: "Metal", name: "Rose Gold", p: metal([S(0, "#2A1210"), S(32, "#A8645A"), S(56, "#FFE2D6"), S(74, "#C98A7A"), S(100, "#FFF4EE")], { bands: { count: 2, mix: 50 } }) },
  { cat: "Metal", name: "Bronze Idol", p: metal([S(0, "#140A02"), S(35, "#6A3E12"), S(58, "#E8B070"), S(75, "#8A5420"), S(100, "#FFE2B0")], { relief: { gloss: 50, spec: 50 }, finish: { grain: 12 } }) },
  { cat: "Metal", name: "Titanium Blue", p: metal([S(0, "#081020"), S(35, "#3A5A8A"), S(55, "#DDE8FF"), S(72, "#6A80B0"), S(100, "#F0F6FF")], { bands: { count: 3, mix: 50 } }) },
  { cat: "Metal", name: "Oil Slick", p: metal([S(0, "#0A0410"), S(18, "#3A1A6A"), S(36, "#1A7A8A"), S(52, "#E8F05A"), S(68, "#E0408A"), S(84, "#4A2AC0"), S(100, "#F0E8FF")], { bands: { count: 5, shape: "sine", mix: 70 }, finish: { bloom: 25 } }) },
  { cat: "Metal", name: "Anodised Red", p: metal([S(0, "#1A0204"), S(35, "#8A0A1A"), S(56, "#FFB0B8"), S(74, "#C02A3A"), S(100, "#FFE8EA")], { bands: { count: 3, mix: 55 }, relief: { gloss: 60 } }) },
  { cat: "Metal", name: "Mercury", p: metal([S(0, "#000000"), S(30, "#3A3E44"), S(48, "#FFFFFF"), S(60, "#5A6068"), S(80, "#C8D0D8"), S(100, "#FFFFFF")], { tone: { contrast: 170 }, bands: { count: 4, mix: 65 }, relief: { gloss: 75, spec: 80 } }) },
  { cat: "Metal", name: "Pewter Matte", p: metal([S(0, "#0E1012"), S(40, "#5A5E62"), S(62, "#C8CCD0"), S(80, "#7A7E82"), S(100, "#E6E8EA")], { tone: { contrast: 160 }, relief: { gloss: 30, spec: 35 }, bands: { count: 2, mix: 40 }, finish: { grain: 22 } }) },
  { cat: "Neon metal", name: "Synth Chrome", p: metal([S(0, "#12002A"), S(35, "#5A1AA0"), S(55, "#FFC8F8"), S(72, "#2A7AFF"), S(100, "#F0FBFF")], { bands: { count: 3, mix: 60 }, glow: mods({ type: "neon", color: "#FF2FD6", size: 14, strength: 55 }) }) },
  { cat: "Neon metal", name: "Ice Laser", p: metal([S(0, "#001020"), S(35, "#0A6A9A"), S(55, "#E8FFFF"), S(72, "#2AC0F0"), S(100, "#FFFFFF")], { bands: { count: 4, shape: "triangle", mix: 60 }, glow: mods({ type: "neon", color: "#00E5FF", size: 12, strength: 60 }) }) },
  { cat: "Neon metal", name: "Acid Foil", p: metal([S(0, "#0A1A00"), S(30, "#3A8A00"), S(52, "#F0FF8A"), S(70, "#8AE000"), S(100, "#FFFFE0")], { bands: { count: 5, shape: "hard", soft: 40, mix: 55 }, glow: mods({ type: "bloom", color: "#D8FF8A", size: 30, strength: 45 }) }) },
  { cat: "Neon metal", name: "Hologram Sticker", p: metal([S(0, "#2A1A5A"), S(16, "#FF7AC8"), S(33, "#FFE07A"), S(50, "#7AFFC8"), S(66, "#7AC8FF"), S(83, "#C87AFF"), S(100, "#FFFFFF")], { bands: { count: 7, mix: 75 }, finish: { bloom: 35, grain: 10 } }) },
  { cat: "Photo chrome", name: "Photo Chrome Midnight", p: photo({ surface: { from: "photo", reflect: "horizon", horizon: 50, wave: 30, sky: [S(0, "#000010"), S(55, "#1A2A6A"), S(100, "#8AA8FF")], ground: [S(0, "#000000"), S(45, "#1A1A24"), S(100, "#C8C8D8")] }, finish: { bloom: 30 } }) },
  { cat: "Photo chrome", name: "Photo Chrome Pastel", p: photo({ surface: { from: "photo", reflect: "horizon", horizon: 52, wave: 25, sky: [S(0, "#FFFFFF"), S(55, "#FFD6F0"), S(100, "#C8B8FF")], ground: [S(0, "#5A4A7A"), S(45, "#B8A8E0"), S(100, "#FFF0FA")] }, finish: { bloom: 30 } }) },
  { cat: "Photo chrome", name: "Photo Chrome Toxic", p: photo({ surface: { from: "photo", reflect: "horizon", horizon: 48, wave: 40, sky: [S(0, "#F0FF8A"), S(55, "#6AE000"), S(100, "#0A3A00")], ground: [S(0, "#000000"), S(45, "#1A3A00"), S(100, "#C8FF5A")] }, finish: { grain: 15, bloom: 25 } }) },
  { cat: "Photo chrome", name: "Photo Chrome Sunset Strip", p: photo({ surface: { from: "photo", reflect: "horizon", horizon: 50, wave: 50, sky: [S(0, "#2A0A5A"), S(45, "#FF3A7A"), S(100, "#FFD08A")], ground: [S(0, "#0A0010"), S(45, "#5A0A6A"), S(100, "#FF8AC8")] }, glow: mods({ type: "dreamy", color: "#FFB0D0", size: 55, strength: 40 }) }) },
  { cat: "Photo chrome", name: "Photo Liquid Silver Wave", p: photo({ surface: { from: "photo", reflect: "horizon", horizon: 50, wave: 70, waveSize: 55 }, relief: { depth: 65, gloss: 65, spec: 70 } }) },
  { cat: "Photo chrome", name: "Photo Copper Plate", p: photo({ surface: { from: "photo", reflect: "gradient" }, look: { stops: [S(0, "#1A0802"), S(35, "#7A3412"), S(58, "#FFC29A"), S(75, "#B5582A"), S(100, "#FFE6D2")] }, bands: { count: 2, mix: 40 }, finish: { grain: 12 } }) },
  { cat: "Photo chrome", name: "Photo Obsidian", p: photo({ surface: { from: "photo", reflect: "gradient" }, look: { stops: [S(0, "#000000"), S(50, "#0A0C10"), S(62, "#C8D0DA"), S(72, "#14171C"), S(100, "#5A626C")] }, tone: { contrast: 170 }, relief: { depth: 60, gloss: 80, spec: 80 } }) },
  { cat: "Photo chrome", name: "Photo Gold Leaf", p: photo({ surface: { from: "photo", reflect: "gradient" }, look: { stops: [S(0, "#2A1A05"), S(30, "#8A5A12"), S(55, "#FFE9A8"), S(72, "#C08A2A"), S(100, "#FFF6D8")] }, bands: { count: 3, mix: 45 }, glow: mods({ type: "halo", color: "#FFE0A0", size: 25, strength: 45 }) }) }
] };
