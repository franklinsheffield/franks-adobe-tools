"use strict";
// Pixel Scape games: what the things in a scene do when somebody plays it. Plain data, saved with the scene:
//   scene.game = { view, speed, jump, gravity, loop, goal, title, win, start: { x, y, z, yaw } or null }
//   o.game     = { role, power, text }      nothing = ordinary scenery you can stand on and bump into
// renderer/play/player.js plays it; renderer/studioscene.js puts it in the .glb as extras.pixelScape, where any other engine can read it.
const ROLES = {
  Solid: { help: "You can stand on it and bump into it." },
  "Walk through": { help: "Seen but never in the way." },
  Push: { help: "Falls, rolls and gets pushed around.", dial: ["Weight", 1, 100, 10] },
  Collect: { help: "Picked up when you touch it, and counted." },
  Goal: { help: "Reaching it wins the game." },
  Danger: { help: "Touching it sends you back to the start." },
  Bounce: { help: "Throws you into the air.", dial: ["Bounce", 1, 30, 12] },
  Gate: { help: "Blocks the way until everything is collected." },
  Checkpoint: { help: "Touch it once and you start again from here." },
  Message: { help: "Shows its text when you come close.", text: true },
  Player: { help: "This is who you play. Characters with bones walk, run and jump." }
};
const VIEWS = ["Eyes", "Behind"], LOOPS = ["There and back", "Repeat"], GOALS = ["Reach the goal", "Collect everything", "Just explore"];
const DEFAULTS = { view: "Eyes", speed: 4, jump: 1.2, gravity: 15, loop: "There and back", goal: "Reach the goal", title: "", win: "You made it", start: null };
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d), pick = (v, list, d) => (list.includes(v) ? v : d), str = (v, n, d) => (typeof v === "string" ? v.slice(0, n) : d);
function settings(g) {
  g = g || {}; const D = DEFAULTS, s = g.start; return { view: pick(g.view, VIEWS, D.view), speed: num(g.speed, 1, 15, D.speed), jump: num(g.jump, 0, 10, D.jump), gravity: num(g.gravity, 1, 40, D.gravity), loop: pick(g.loop, LOOPS, D.loop), goal: pick(g.goal, GOALS, D.goal), title: str(g.title, 80, ""), win: str(g.win, 120, D.win),
    start: s && [s.x, s.y, s.z].every(Number.isFinite) ? { x: s.x, y: s.y, z: s.z, yaw: num(s.yaw, -1e6, 1e6, 0) } : null };
}
const role = (o) => { const r = o && o.game && ROLES[o.game.role] ? o.game.role : null; return r || (o && o.sim && o.sim.on !== false && o.sim.kind === "solid" ? "Push" : "Solid"); };
const SOFT = ["Grass", "Meadow", "Reeds", "Fern"], TREES = ["Oak", "Birch", "Pine", "Palm", "Bush"];
// what goes into the file for one object
function extras(o) {
  const r = role(o), R = ROLES[r], g = o.game || {}, out = { role: r }, k = o.plant && o.plant.kind; if (R.dial) out.power = num(g.power, R.dial[1], R.dial[2], R.dial[3]); if (R.text) out.text = str(g.text, 300, "");
  if (r === "Solid" && SOFT.includes(k)) out.role = "Walk through"; else if (TREES.includes(k)) out.solid = "bark"; return out;   // grass never stops you, and a tree only does with its trunk
}
// everything a game needs to be worth starting, in words a person can act on
function check(scene) {
  const g = settings(scene.game), n = (r) => scene.objs.filter((o) => o.type !== "light" && role(o) === r).length, notes = [];
  if (g.goal === "Reach the goal" && !n("Goal")) notes.push("Nothing is set as the Goal, so the game can't be won"); if (g.goal === "Collect everything" && !n("Collect")) notes.push("Nothing is set to Collect, so the game can't be won"); if (n("Gate") && !n("Collect")) notes.push("There is a Gate but nothing to Collect, so it stands open"); if (n("Player") > 1) notes.push("Only one object can be the Player; the first one is used");
  return notes;
}
module.exports = { ROLES, VIEWS, LOOPS, GOALS, DEFAULTS, settings, role, extras, check };
