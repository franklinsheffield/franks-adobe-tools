"use strict";
// Riso ink library: common RISO / Riso-compatible drum inks with APPROXIMATE screen colours.
// Real ink varies by paper and studio; always check a printed swatch card before a run.
const INKS = [
  ["Black", "#000000"], ["Burgundy", "#914E72"], ["Blue", "#0078BF"], ["Green", "#00A95C"], ["Medium Blue", "#3255A4"],
  ["Bright Red", "#F15060"], ["Risofederal Blue", "#3D5588"], ["Purple", "#765BA7"], ["Teal", "#00838A"], ["Flat Gold", "#BB8B41"],
  ["Hunter Green", "#407060"], ["Red", "#FF665E"], ["Brown", "#925F52"], ["Yellow", "#FFE800"], ["Marine Red", "#D2515E"],
  ["Orange", "#FF6C2F"], ["Fluorescent Pink", "#FF48B0"], ["Light Gray", "#88898A"], ["Metallic Gold", "#AC936E"], ["Crimson", "#E45D50"],
  ["Fluorescent Orange", "#FF7477"], ["Cornflower", "#62A8E5"], ["Sky Blue", "#4982CF"], ["Sea Blue", "#0074A2"], ["Lake", "#235BA8"],
  ["Indigo", "#484D7A"], ["Midnight", "#435060"], ["Mist", "#D5E4C0"], ["Granite", "#A5AAA8"], ["Charcoal", "#70747C"],
  ["Smoky Teal", "#5F8289"], ["Steel", "#375E77"], ["Slate", "#5E695E"], ["Turquoise", "#00AA93"], ["Emerald", "#19975D"],
  ["Grass", "#397E58"], ["Forest", "#516E5A"], ["Spruce", "#4A635D"], ["Moss", "#68724D"], ["Sea Foam", "#62C2B1"],
  ["Kelly Green", "#67B346"], ["Light Teal", "#009DA5"], ["Pine", "#237E74"], ["Lagoon", "#2F6165"], ["Violet", "#9D7AD2"],
  ["Orchid", "#AA60BF"], ["Plum", "#845991"], ["Raisin", "#775D7A"], ["Scarlet", "#F65058"], ["Cranberry", "#D1517A"],
  ["Maroon", "#9E4C6E"], ["Brick", "#A75154"], ["Light Lime", "#E3ED55"], ["Sunflower", "#FFB511"], ["Melon", "#FFAE3B"],
  ["Apricot", "#F6A04D"], ["Paprika", "#EE7F4B"], ["Pumpkin", "#FF6F4C"], ["Copper", "#BD6439"], ["Mahogany", "#8E595A"],
  ["Bubble Gum", "#F984CA"], ["Light Mauve", "#E6B5C9"], ["Wine", "#914E72"], ["Coral", "#FF8E91"], ["Aqua", "#5EC8E5"], ["Mint", "#82D8D5"],
  ["Fluorescent Yellow", "#FFE916"], ["Fluorescent Green", "#44D62C"], ["White", "#FFFFFF"]
].map(([name, hex]) => ({ name, hex }));
const PAPERS = [["White", "#FFFFFF"], ["Natural", "#F5F0E6"], ["Cream", "#F3E9D2"], ["Kraft", "#C8A27A"], ["Grey", "#D9D9D6"], ["Black", "#1A1A1A"]]
  .map(([name, hex]) => ({ name, hex }));
// classic starter sets
const SETS = [
  { name: "Pink + Blue", inks: ["Fluorescent Pink", "Blue"] },
  { name: "Pink + Yellow + Blue", inks: ["Fluorescent Pink", "Yellow", "Blue"] },
  { name: "Teal + Orange", inks: ["Teal", "Orange"] },
  { name: "Red + Black", inks: ["Bright Red", "Black"] },
  { name: "Federal Blue only", inks: ["Risofederal Blue"] },
  { name: "Yellow + Pink + Teal + Black", inks: ["Yellow", "Fluorescent Pink", "Teal", "Black"] }
];
function byName(n) { return INKS.find((i) => i.name === n); }
module.exports = { INKS, PAPERS, SETS, byName };
