"use strict";
// Pixel Scape games: what the things in a scene do when somebody plays it. Plain data, saved with the scene:
//   scene.game = { view, set, health, speed, jump, gravity, loop, goal, title, win, start: { x, y, z, yaw } or null }
//   o.game     = { role, power, text, health, might, sees, way, arms, tint }      nothing = ordinary scenery you can stand on and bump into
// renderer/play/player.js plays it; renderer/studioscene.js puts it in the .glb as extras.pixelScape, where any other engine can read it.
const ROLES = {
  Solid: { help: "You can stand on it and bump into it." },
  "Walk through": { help: "Seen but never in the way." },
  Push: { help: "Falls, rolls and gets pushed around.", dial: ["Weight", 1, 100, 10] },
  Collect: { help: "Picked up when you touch it, and counted." },
  Goal: { help: "Reaching it wins the game." },
  Danger: { help: "Touching it sends you back to the start." },
  Bounce: { help: "Throws you into the air.", dial: ["Bounce", 1, 30, 12] },
  Gate: { help: "Blocks the way until everything is collected and every enemy is beaten." },
  Checkpoint: { help: "Touch it once and you start again from here." },
  Message: { help: "Shows its text when you come close.", text: true },
  Enemy: { help: "Notices you, comes for you and fights. Best with a character or a creature that has bones.", foe: true },
  Player: { help: "This is who you play. Characters with bones walk, run and jump." }
};
const VIEWS = ["Eyes", "Behind"], LOOPS = ["There and back", "Repeat"], GOALS = ["Reach the goal", "Collect everything", "Beat everyone", "Just explore"];
// what the player can do besides walking, running, jumping and swimming
const SETS = {
  Explorer: { can: ["sneak", "roll"], help: "Sneaks and rolls. No fighting." },
  Fighter: { can: ["hit", "sword", "block", "roll"], help: "Punches, kicks, swings a sword, blocks and rolls." },
  Sneaker: { can: ["sneak", "hit", "roll"], help: "Is noticed late. One hit from behind beats an enemy that has not seen you." }
};
// how an enemy spends its time until it sees you, and what it fights with
const WAYS = ["Stands guard", "Walks about", "Hunts you"], ARMS = ["Fists", "Sword", "Claws"], FOE = { health: [1, 20, 4], might: [1, 10, 1], sees: [2, 40, 10] };
const DEFAULTS = { view: "Eyes", set: "Explorer", health: 5, speed: 4, jump: 1.2, gravity: 15, loop: "There and back", goal: "Reach the goal", title: "", win: "You made it", start: null };
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d), pick = (v, list, d) => (list.includes(v) ? v : d), str = (v, n, d) => (typeof v === "string" ? v.slice(0, n) : d);
function settings(g) {
  g = g || {}; const D = DEFAULTS, s = g.start; return { view: pick(g.view, VIEWS, D.view), set: pick(g.set, Object.keys(SETS), D.set), health: Math.round(num(g.health, 1, 20, D.health)), speed: num(g.speed, 1, 15, D.speed), jump: num(g.jump, 0, 10, D.jump), gravity: num(g.gravity, 1, 40, D.gravity), loop: pick(g.loop, LOOPS, D.loop), goal: pick(g.goal, GOALS, D.goal), title: str(g.title, 80, ""), win: str(g.win, 120, D.win),
    start: s && [s.x, s.y, s.z].every(Number.isFinite) ? { x: s.x, y: s.y, z: s.z, yaw: num(s.yaw, -1e6, 1e6, 0) } : null };
}
// an enemy's own numbers, every one of them always there
const foe = (o) => { const g = (o && o.game) || {}, n = (k) => num(g[k], ...FOE[k]); return { health: Math.round(n("health")), might: Math.round(n("might")), sees: n("sees"), way: pick(g.way, WAYS, WAYS[0]), arms: pick(g.arms, ARMS, ARMS[0]), tint: /^#[0-9a-f]{6}$/i.test(g.tint) ? g.tint : "" }; };
const role = (o) => { const r = o && o.game && ROLES[o.game.role] ? o.game.role : null; return r || (o && o.sim && o.sim.on !== false && o.sim.kind === "solid" ? "Push" : "Solid"); };
const SOFT = ["Grass", "Meadow", "Reeds", "Fern"], TREES = ["Oak", "Birch", "Pine", "Palm", "Bush"];
// what goes into the file for one object
function extras(o) {
  const r = role(o), R = ROLES[r], g = o.game || {}, out = { role: r }, k = o.plant && o.plant.kind; if (R.dial) out.power = num(g.power, R.dial[1], R.dial[2], R.dial[3]); if (R.text) out.text = str(g.text, 300, ""); if (R.foe) Object.assign(out, foe(o));
  if (r === "Solid" && SOFT.includes(k)) out.role = "Walk through"; else if (TREES.includes(k)) out.solid = "bark"; return out;   // grass never stops you, and a tree only does with its trunk
}
// the moves a character brings into the game: [what the game calls it, the move in the library, when a blow lands as a share of its length]
const BASE = [["idle", "idle"], ["walk", "walk"], ["run", "jog"]], HURT = [["hurt", "rec-hit-chest"], ["down", "rec-knock-down"], ["up", "rec-get-up"], ["out", "rec-collapse"]], FISTS = [["jab", "rec-jab", 0.3], ["cross", "rec-cross", 0.34], ["kick", "kick", 0.42]], SWORD = [["sword", "rec-sword", 0.38]];
function movesOf(who, set, arms, fights) {   // who = "Player" or "Enemy"
  if (who === "Enemy") return [...BASE, ["guard", "fight-idle"], ...HURT, ...(arms === "Sword" ? SWORD : arms === "Claws" ? [["swipe", "rec-zombie-swipe", 0.38]] : FISTS)];
  const can = (SETS[set] || SETS.Explorer).can, has = (k) => can.includes(k); return [...BASE, ["sprint", "rec-sprint"], ["jump", "jump"], ["swim", "rec-swim"], ["tread", "rec-tread"], ...(has("sneak") ? [["crouch", "rec-crouch"], ["sneak", "rec-crouch-walk"]] : []), ...(has("roll") ? [["roll", "rec-roll"]] : []), ...(has("hit") ? [["guard", "fight-idle"], ...FISTS] : []), ...(has("sword") ? SWORD : []), ...(has("block") ? [["block", "rec-block"]] : []), ...(fights ? HURT : [])];
}
// the same for a creature, as far as its body can: [name, the first of these it knows, when a blow lands in seconds]
const beastMoves = (who, set) => (who === "Enemy" || (SETS[set] || SETS.Explorer).can.includes("hit") ? [["strike", ["strike"], 0.75], ["stomp", ["stomp"], 0.84], ...(who === "Enemy" ? [["roar", ["roar", "threat"]]] : []), ["rise", ["rise"]]] : []);
// everything a game needs to be worth starting, in words a person can act on
function check(scene) {
  const g = settings(scene.game), n = (r) => scene.objs.filter((o) => o.type !== "light" && role(o) === r).length, notes = [];
  if (g.goal === "Reach the goal" && !n("Goal")) notes.push("Nothing is set as the Goal, so the game can't be won"); if (g.goal === "Collect everything" && !n("Collect")) notes.push("Nothing is set to Collect, so the game can't be won"); if (g.goal === "Beat everyone" && !n("Enemy")) notes.push("There is no Enemy, so the game can't be won"); if (n("Enemy") && g.goal === "Beat everyone" && g.set === "Explorer") notes.push("An Explorer can't fight: choose Fighter or Sneaker"); if (n("Gate") && !n("Collect") && !n("Enemy")) notes.push("There is a Gate but nothing to Collect and no Enemy, so it stands open"); if (n("Player") > 1) notes.push("Only one object can be the Player; the first one is used");
  return notes;
}
module.exports = { ROLES, VIEWS, LOOPS, GOALS, SETS, WAYS, ARMS, FOE, DEFAULTS, settings, role, foe, extras, movesOf, beastMoves, check };
