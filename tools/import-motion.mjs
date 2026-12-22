#!/usr/bin/env node
// Makes apps/figure-lab/src/motion/recorded.js: free recorded clips, packed as canonical poses for the motion library.
// Source: Universal Animation Library 1 and 2 (Standard, free) by Quaternius, CC0 1.0. https://quaternius.com/packs/universalanimationlibrary.html
//   node tools/import-motion.mjs <AnimationLibrary_Godot_Standard.glb> <UAL2_Standard.glb>
// Then run tools/sync-motion.mjs. The downloads themselves are not kept in this repository.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openGLB } from "../apps/figure-lab/src/motion/character.js";
import { captureClips, packClip } from "../apps/figure-lab/src/motion/capture.js";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../apps/figure-lab/src/motion/recorded.js");

// clip in the pack: [id, name, group, changes]. Clips repeat when the pack calls them _Loop.
const PICK = {
  Walk_Loop: ["rec-walk", "Natural walk", "Walk"], Walk_Formal_Loop: ["rec-walk-formal", "Formal walk", "Walk"], Walk_Carry_Loop: ["rec-carry", "Carry something heavy", "Walk"],
  Crouch_Fwd_Loop: ["rec-crouch-walk", "Crouch walk", "Walk"], Zombie_Walk_Fwd_Loop: ["rec-zombie-walk", "Zombie shuffle", "Walk"],
  Jog_Fwd_Loop: ["rec-run", "Natural run", "Run"], Sprint_Loop: ["rec-sprint", "Natural sprint", "Run"],
  Idle_Loop: ["rec-idle", "Natural idle", "Stand"], Idle_FoldArms_Loop: ["rec-fold-arms", "Folded arms", "Stand"], Crouch_Idle_Loop: ["rec-crouch", "Crouching", "Stand"], Idle_Rail_Loop: ["rec-rail", "Lean on a rail", "Stand"],
  Sword_Idle: ["rec-sword-idle", "Sword ready", "Stand", { loop: true }], Zombie_Idle_Loop: ["rec-zombie-idle", "Zombie waiting", "Stand"],
  Idle_Talking_Loop: ["rec-talk", "Natural talk", "Gesture"], Yes: ["rec-yes", "Natural yes", "Gesture"], Idle_No_Loop: ["rec-no", "Natural no", "Gesture"], Idle_TalkingPhone_Loop: ["rec-phone", "Talk on the phone", "Gesture"], Consume: ["rec-eat", "Eat or drink", "Gesture"],
  Sitting_Talking_Loop: ["rec-sit-talk", "Talk while seated", "Action"], Driving_Loop: ["rec-drive", "Drive", "Action"], Interact: ["rec-press", "Press a button", "Action"], PickUp_Table: ["rec-take", "Take from a table", "Action"],
  Chest_Open: ["rec-open", "Open a chest", "Action"], Fixing_Kneeling: ["rec-kneel-fix", "Kneel and repair", "Action"], Farm_PlantSeed: ["rec-plant", "Plant a seed", "Action"], Farm_Watering: ["rec-water", "Water plants", "Action"], TreeChopping_Loop: ["rec-chop", "Chop wood", "Action"],
  Push_Loop: ["rec-push", "Push something heavy", "Action"], OverhandThrow: ["rec-throw", "Overhand throw", "Action"], Punch_Jab: ["rec-jab", "Jab", "Action"], Punch_Cross: ["rec-cross", "Cross punch", "Action"],
  Sword_Attack: ["rec-sword", "Sword swing", "Action"], Sword_Regular_Combo: ["rec-sword-combo", "Sword combo", "Action"], Sword_Block: ["rec-block", "Block", "Action"], Zombie_Scratch: ["rec-zombie-swipe", "Zombie swipe", "Action"],
  Hit_Chest: ["rec-hit-chest", "Hit in the chest", "Action"], Hit_Head: ["rec-hit-head", "Hit on the head", "Action"], Hit_Knockback: ["rec-knock-down", "Knocked down", "Action"], Death01: ["rec-collapse", "Collapse", "Action"], LayToIdle: ["rec-get-up", "Get up", "Action"], Roll_RM: ["rec-roll", "Roll", "Action"],
  Swim_Fwd_Loop: ["rec-swim", "Swim", "Action", { speed: 1.2 }], Swim_Idle_Loop: ["rec-tread", "Tread water", "Action", { speed: 0 }],
  Dance_Loop: ["rec-dance", "Club dance", "Dance"],
};

const files = process.argv.slice(2); if (!files.length) { console.error("give the .glb files of the two packs"); process.exit(1); }
const found = new Map();
for (const f of files) {
  const file = openGLB(fs.readFileSync(f)), want = (n) => PICK[n] && !found.has(n);
  // speed is measured from the feet at 60 poses a second; 20 (30 for short, fast clips) are enough to play
  for (const c of captureClips(file, { fps: 60, only: want })) found.set(c.name, { speed: c.speed });
  for (const fps of [20, 30]) for (const c of captureClips(file, { fps, only: (n) => found.has(n) && !found.get(n).clip })) if (fps === 30 || c.length > 1.6) found.get(c.name).clip = c;
}
const missing = Object.keys(PICK).filter((n) => !found.has(n)); if (missing.length) { console.error("not in these files: " + missing.join(", ")); process.exit(1); }
const rows = Object.entries(PICK).map(([n, [id, name, group, change]]) => {
  const { clip, speed } = found.get(n), info = { id, name, group, length: +clip.length.toFixed(4), loop: /_Loop$/.test(n), speed: +speed.toFixed(3), ...change };
  return `  [${JSON.stringify(info)}, "${packClip(clip)}"],`;
});
fs.writeFileSync(OUT, `// MADE BY tools/import-motion.mjs. Don't edit: change the list there and run it again.
// ${rows.length} recorded clips from Universal Animation Library 1 and 2 by Quaternius (quaternius.com), CC0 1.0 public domain.
import { addMoves, framesMove } from "./library.js";
import { unpackClip } from "./capture.js";

const CLIPS = [
${rows.join("\n")}
];
addMoves(CLIPS.map(([info, text]) => framesMove({ ...info, source: "Quaternius Universal Animation Library", licence: "CC0 1.0" }, () => unpackClip(text))));
`);
console.log(`wrote ${rows.length} clips, ${Math.round(fs.statSync(OUT).size / 1024)} KB`);
