"use strict";
// The standard photographs: "sheet" = every asset on its own in the natural look, "vibes" = every asset in the six thin vibes, "heroes" = the group pictures.
const { SETS } = require("./build.js"), { LOOKS, THIN } = require("./looks.js");
// the side each asset shows best, and how steeply the camera looks down on the flat ones
const VIEW = { "house-key": { yaw: 8, pitch: 6 }, "loan-clipboard": { yaw: 24, pitch: 42 }, "air-mover": { yaw: -32 }, "instrument-tray": { yaw: 22, pitch: 44 }, stethoscope: { yaw: 40, pitch: 48 }, "desk-calculator": { yaw: 24, pitch: 40 }, "dental-chair": { yaw: 48, pitch: 14 }, "exam-table": { yaw: 48, pitch: 18 }, "treatment-bed": { yaw: 48, pitch: 20 }, microscope: { yaw: 48, pitch: 14 }, "filing-cabinet": { yaw: 34, pitch: 22 }, "ledger-stack": { yaw: 26, pitch: 28 }, "ring-light-magnifier": { yaw: 36, pitch: 10 }, "receipt-printer": { yaw: 28, pitch: 16 }, "spray-bottle": { yaw: 24, pitch: 10 }, "cream-jar": { yaw: 14, pitch: 24 }, "pill-bottle": { yaw: 14, pitch: 18 } };
// group pictures: one for each industry in its everyday colours, one for each thin vibe with a prop from several industries
const G = {
  "mortgage": [["yard-sign", -1.75, -1.1, 3.0, 10], ["house-on-coins", 0.45, -0.3, 1.9, -16], ["house-key", 2.05, 0.5, 1.5, -12], ["loan-clipboard", -0.75, 1.45, 1.8, 20]],
  "cleaning-restoration": [["mop-bucket", -1.85, -0.9, 3.3, -14], ["wet-floor-sign", 1.35, -1.0, 2.2, -14], ["air-mover", -0.15, 0.55, 1.6, 34], ["spray-bottle", 1.95, 0.8, 1.45, -14]],
  "medical": [["exam-table", -1.35, -1.2, 3.0, 40], ["microscope", 1.55, -0.6, 2.2, 36], ["pill-bottle", 0.75, 1.35, 1.0, -8], ["stethoscope", -1.35, 1.5, 1.9, 78]],
  "accounting": [["filing-cabinet", -1.6, -1.2, 2.6, 26], ["receipt-printer", 0.65, -0.6, 2.0, -12], ["ledger-stack", 2.05, 0.55, 1.5, 10], ["desk-calculator", -0.35, 1.45, 1.6, 14]],
  "medspa": [["treatment-bed", -1.25, -1.1, 3.1, 48], ["ring-light-magnifier", 1.75, -1.1, 2.8, -20], ["serum-dropper", 0.95, 1.0, 1.25, -8], ["cream-jar", -0.75, 1.6, 1.25, 8]],
  "dental": [["dental-chair", -1.45, -1.0, 3.1, 40], ["tooth", 0.75, 0.0, 1.45, 14], ["toothbrush-cup", 2.1, 0.1, 1.5, -12], ["instrument-tray", 0.55, 1.8, 1.7, 12]],
  "y2k": [["ring-light-magnifier", -1.75, -1.0, 2.9, 24], ["tooth", 0.0, -0.4, 1.8, 16], ["desk-calculator", 1.8, 0.5, 1.6, -18], ["spray-bottle", 1.25, -1.3, 1.9, -10], ["cream-jar", -0.6, 1.4, 1.2, 10]],
  "maximalist": [["filing-cabinet", -1.7, -1.1, 2.7, 26], ["house-on-coins", 0.35, -0.2, 1.8, -14], ["air-mover", 2.1, -0.3, 1.6, 28], ["mop-bucket", 1.35, -1.9, 3.1, -10], ["pill-bottle", -0.55, 1.4, 1.0, 4]],
  "ethereal": [["treatment-bed", -1.3, -1.1, 3.0, 48], ["serum-dropper", 0.75, 0.4, 1.7, -8], ["tooth", 2.0, -0.9, 1.6, -10], ["cream-jar", -0.55, 1.5, 1.2, 8], ["toothbrush-cup", 2.05, 1.25, 1.15, -16]],
  "vaporwave": [["receipt-printer", -1.6, -0.6, 2.2, 18], ["microscope", 0.35, -1.0, 2.5, 38], ["house-key", 2.05, -0.1, 1.7, -14], ["desk-calculator", 0.9, 1.4, 1.5, -12], ["wet-floor-sign", -0.55, -2.2, 2.4, 6]],
  "art-deco": [["ledger-stack", -1.6, -0.2, 1.9, 14], ["house-on-coins", 0.45, -0.6, 2.0, -14], ["serum-dropper", 1.95, 0.1, 1.6, -10], ["loan-clipboard", 0.25, 1.35, 1.5, 14], ["yard-sign", -0.9, -2.2, 3.0, 8]],
  "swiss": [["wet-floor-sign", -1.75, -0.8, 2.3, 14], ["dental-chair", 0.6, -1.3, 3.0, 40], ["pill-bottle", 2.2, 0.6, 1.1, -10], ["desk-calculator", -0.4, 1.45, 1.6, 12]],
};
const hero = (name) => ({ file: "heroes/" + name, w: 1920, h: 1200, look: LOOKS[name] ? name : "natural", items: G[name].map(([id, x, z, size, turn]) => ({ id, at: [x, z], size, turn })), cam: { yaw: 3, pitch: 17, dist: 9.9, ty: 1.0, tx: 0.15 } });
const ids = () => SETS.flatMap((s) => Object.keys(s.assets)), single = (id, look, px) => ({ file: look + "/" + id, w: px, h: px, look, items: [{ id }], cam: VIEW[id] || {} });
module.exports = { VIEW, heroes: () => Object.keys(G).map(hero), drafts: () => Object.keys(G).map((n) => Object.assign(hero(n), { w: 960, h: 600 })), sheet: () => ids().map((id) => single(id, "natural", 640)), vibes: () => ids().flatMap((id) => THIN.map((look) => single(id, look, 640))), all: () => Object.keys(LOOKS).flatMap((look) => ids().map((id) => single(id, look, 512))) };
