"use strict";
// Font Remix offline prompt reader: turns words like "heavy rounded stencil, a bit rough" into a recipe without
// any network. Claude (phase 2) gives richer recipes; this is the fallback and powers the starter chips.
const E = require("./edits.js");

// [pattern, op, params]. Amount-like params get multiplied by the nearest modifier ("very" 1.5, "slightly" 0.5).
const RULES = [
  [/\b(ultra[- ]?bold|black|heaviest|fat face)\b/, "weight", { amount: 90 }],
  [/\b(bold|heavy|heavier|fat|chunky|thick|beefy|strong|punchy|bolder)\b/, "weight", { amount: 55 }],
  [/\b(hairline|thinnest)\b/, "weight", { amount: -85 }],
  [/\b(thin|thinner|light|lighter|skinny|delicate|fine|airy)\b/, "weight", { amount: -50 }],
  [/\b(condensed|narrow|compressed|squeezed|tight)\b/, "width", { amount: -25 }],
  [/\b(wide|wider|extended|expanded|stretched|broad)\b/, "width", { amount: 30 }],
  [/\b(back ?slant(ed)?|lean(ing)? left)\b/, "slant", { angle: -10 }],
  [/\b(italic|oblique|slanted|leaning|sporty|fast|speed|racing|dynamic)\b/, "slant", { angle: 11 }],
  [/\b(big|large|tall) (x-?height|lowercase)\b|\bfriendly\b/, "proportions", { xheight: 14 }],
  [/\b(small|short) (x-?height|lowercase)\b|\b(elegant|classical|old[- ]?style)\b/, "proportions", { xheight: -12 }],
  [/\b(round(ed|er)?|soft|softer|bubbly|bubble|cute|smooth|marshmallow|friendly|kawaii)\b/, "round", { radius: 60 }],
  [/\b(sharp|sharper|spiky|angular|edgy|chiseled|chiselled|faceted|aggressive|metal)\b/, "sharpen", { amount: 60 }],
  [/\b(stencil(led|ed)?|military|army|crate|industrial|cargo)\b/, "stencil", { gap: 50 }],
  [/\b(inline|carved|engraved|circus|western|victorian|chrome line)\b/, "inline", { width: 45 }],
  [/\b(outline|outlined|hollow|neon|line art|contour)\b/, "outline", { width: 40 }],
  [/\b(3d|three[- ]d|extrud(ed|e)|block shadow|deep shadow)\b/, "shadow", { distance: 65, angle: 315, extrude: 1 }],
  [/\b(shadow|drop shadow|retro|pop|comic|cartoon)\b/, "shadow", { distance: 45, angle: 315, extrude: 0 }],
  [/\b(distressed|rough|rougher|grunge|grungy|worn|eroded|weathered|vintage|old|rusty|broken|punk|letterpress|stamp(ed)?|ink ?bleed|cracked)\b/, "distress", { amount: 60, wobble: 25 }],
  [/\b(hand[- ]?made|hand[- ]?drawn|wobbly|wavy|organic|wonky|sketchy|creepy|spooky|horror|melting|drippy|haunted)\b/, "distress", { amount: 25, wobble: 70 }],
  [/\b(8[- ]?bit|nes|chunky pixels?)\b/, "pixel", { cells: 8 }],
  [/\b(16[- ]?bit|pixel(ated|ly)?|retro game|arcade|bitmap|blocky|lo-?fi|lowres|low[- ]res|voxel)\b/, "pixel", { cells: 14 }]
];
const ORDER = ["proportions", "width", "weight", "sharpen", "round", "pixel", "stencil", "inline", "outline", "shadow", "distress", "slant"];
const MODS = [[/\b(very|super|extra|really|ultra|extremely|massively|heavily|so)\s+$/, 1.5], [/\b(slightly|a bit|a little|a touch|subtle|subtly|somewhat|mildly|kind of|bit)\s+$/, 0.5]];
const NEG = /\b(no|not|without|less|never|don't|dont|avoid)\s+(\w+\s+)?$/;

function read(prompt) {
  const text = " " + String(prompt || "").toLowerCase().replace(/[^a-z0-9\- ]+/g, " , ") + " ";
  const byOp = new Map(), hits = [];
  for (const [re, op, params] of RULES) {
    if (byOp.has(op)) continue;
    const m = re.exec(text); if (!m) continue;
    const before = text.slice(Math.max(0, m.index - 24), m.index);
    if (NEG.test(before)) continue;
    let k = 1; for (const [mre, f] of MODS) if (mre.test(before)) k = f;
    const e = Object.assign({ op }, params);
    for (const p of E.BY[op].params) if (p[6] && typeof e[p[0]] === "number") e[p[0]] = Math.round(e[p[0]] * k);
    byOp.set(op, e); hits.push(m[0].trim());
  }
  // "rounded" and "sharp" fight: keep whichever came first in the prompt
  if (byOp.has("round") && byOp.has("sharpen")) byOp.delete(text.search(/sharp|spiky|angular|edgy|chisel|facet|aggressive|metal/) < text.search(/round|soft|bubbl|cute|smooth|marshmallow|friendly|kawaii/) ? "round" : "sharpen");
  // outline and inline together read as "outline"
  if (byOp.has("outline") && byOp.has("inline")) byOp.delete("inline");
  const edits = ORDER.filter((op) => byOp.has(op)).map((op) => byOp.get(op));
  return { recipe: E.normalize({ edits, strength: 100, seed: hashSeed(prompt) }), words: hits };
}
function hashSeed(s) { let h = 2166136261; for (const c of String(s || "")) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 100000; }

// starter chips (spec): label -> prompt
const CHIPS = [["Heavier", "much heavier"], ["Condensed", "condensed and a bit bolder"], ["Rounded", "soft rounded corners"], ["Stencil", "bold military stencil"],
  ["Distressed", "distressed vintage letterpress"], ["Inline", "bold engraved inline"], ["Pixel", "8-bit pixel"], ["Handmade", "wobbly hand-made"]];

module.exports = { read, CHIPS, ORDER };
