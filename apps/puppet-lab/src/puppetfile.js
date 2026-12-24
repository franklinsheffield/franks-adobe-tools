// The puppet format's rules, shared by the app, its server and the tests. No DOM and no files here.
// checkRig: reads a puppet.json that came from someone else and returns a clean copy, or throws a sentence the user can read.
// guessRole + buildRig: turn a stack of named layers and a few placed points into a moving puppet.
import { warp, grid } from "./warp.js";

export const ID = /^[a-z0-9][a-z0-9-]{0,47}$/, FILE = /^[a-z0-9][a-z0-9-]{0,47}\.png$/;
export const MAX_LAYERS = 80, MAX_PNG = 24e6, MAX_TOTAL = 96e6;
const PARTS = ["iris", "eye", "eyeShut", "lidTop", "lidBottom", "brow", "mouth", "mouthLine", "float", "spin", "pulse"];

export const cleanName = (s) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 40) : "");
export const slug = (s) => cleanName(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "puppet";

export function checkRig(raw) {
  const no = (what) => { throw new Error(`This puppet file can't be used: ${what}.`); };
  const num = (v, lo, hi, what) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : no(`${what} is not a number from ${lo} to ${hi}`));
  const opt = (v, lo, hi, what) => (v === undefined ? undefined : num(v, lo, hi, what));
  const nums = (v, n, lo, hi, what) => (Array.isArray(v) && v.length === n ? v.map((x) => num(x, lo, hi, what)) : no(`${what} should be ${n} numbers`));
  const list = (v, min, max, what) => (Array.isArray(v) && v.length >= min && v.length <= max ? v : no(`${what} should be a list of ${min} to ${max}`));
  const tidy = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  if (!raw || typeof raw !== "object" || raw.format !== "puppet-lab/1") no("it is not a Puppet Lab puppet");
  const P = 4000, xy = (o, what) => (o && typeof o === "object" ? { x: num(o.x, -P, P, what), y: num(o.y, -P, P, what) } : no(what + " is missing"));
  const rig = {
    format: "puppet-lab/1", name: cleanName(raw.name) || "Puppet", credit: cleanName(raw.credit),
    frame: nums(raw.frame, 4, -P, P, "frame"), cell: num(raw.cell ?? 12, 3, 200, "cell"), floor: num(raw.floor, 1, P, "floor"), lens: num(raw.lens, 100, 10000, "lens"),
    head: { ...xy(raw.head, "head"), r: list(raw.head.r, 1, 40, "head outline").map((p) => { const q = nums(p, 2, -P, P, "head outline"); return q[1] > 0 ? q : no("the head outline is empty"); }) },
    neck: nums(raw.neck, 2, -P, P, "neck"), pivot: nums(raw.pivot, 2, -P, P, "pivot"), shift: nums(raw.shift, 2, -200, 200, "shift"),
    limits: { yaw: num(raw.limits?.yaw, 1, 60, "turn limit"), pitch: num(raw.limits?.pitch, 1, 45, "nod limit"), roll: num(raw.limits?.roll, 1, 45, "tilt limit") },
    eyes: list(raw.eyes, 1, 4, "eyes").map((e) => ({ side: ["both", "L", "R"].includes(e?.side) ? e.side : no("an eye has no side") })),
    mouth: { ...xy(raw.mouth, "mouth"), w: num(raw.mouth.w, 1, P, "mouth width"), smile: num(raw.mouth.smile, 0, 100, "smile") },
    springs: list(raw.springs ?? [], 0, 40, "springs").map((s) => tidy({ id: ID.test(s?.id) ? s.id : no("a spring has no name"), ...xy(s, "spring"), dir: nums(s.dir, 2, -1, 1, "spring direction"), len: num(s.len, 1, P, "spring length"), stiff: num(s.stiff, 1, 400, "spring"), damp: num(s.damp, 0.2, 40, "spring"), drag: num(s.drag, 0, 0.05, "spring"), gravity: opt(s.gravity, 0, 3, "spring"), max: num(s.max, 0, 2, "spring") })),
  };
  if (rig.frame[2] < 10 || rig.frame[3] < 10) no("its frame is empty");
  if (rig.neck[1] <= rig.neck[0]) no("the neck is upside down");
  const seen = new Set();
  rig.layers = list(raw.layers, 1, MAX_LAYERS, "layers").map((L) => {
    if (!L || !ID.test(L.id) || seen.has(L.id)) no("two layers share a name, or one has none"); seen.add(L.id);
    if (!FILE.test(L.file)) no(`layer ${L.id} has no picture`);
    const box = nums(L.box, 4, -P, P, "layer box"); if (box[2] < 0.5 || box[3] < 0.5) no(`layer ${L.id} is empty`);
    const d = L.depth, m = L.moves;
    return tidy({
      id: L.id, file: L.file, box, depth: d && typeof d === "object" ? { x: nums(d.x, 2, -P, P, "depth"), z: nums(d.z, 2, -300, 300, "depth") } : opt(d, -300, 300, "depth"), bulge: opt(L.bulge, -300, 300, "bulge"), follow: opt(L.follow, 0, 2, "follow"),
      clip: L.clip === undefined ? undefined : String(L.clip), spring: L.spring === undefined ? undefined : String(L.spring), glow: L.glow && nums(L.glow, 2, 0, 3, "glow"), opacity: opt(L.opacity, 0, 1, "opacity"),
      cell: opt(L.cell, 3, 200, "cell"), maskOnly: L.maskOnly === true || undefined, made: L.made === true || undefined, role: ROLES[L.role] ? L.role : undefined,
      moves: m && tidy({ part: PARTS.includes(m.part) ? m.part : no(`layer ${L.id} moves in an unknown way`), eye: m.eye === undefined ? undefined : Number.isInteger(m.eye) && m.eye >= 0 && m.eye < rig.eyes.length ? m.eye : no("an eye is missing"), swap: m.swap === true || undefined, keep: m.keep === true || undefined, ...Object.fromEntries(["x", "y", "cx", "cy", "rate", "phase", "grow"].map((k) => [k, opt(m[k], -P, P, k)])) }),
    });
  });
  for (const L of rig.layers) {
    if (L.clip !== undefined && (!seen.has(L.clip) || L.clip === L.id)) no(`layer ${L.id} is cut out by a layer that isn't there`);
    if (L.spring !== undefined && !rig.springs.some((s) => s.id === L.spring)) no(`layer ${L.id} hangs from a spring that isn't there`);
    const cells = (L.box[2] / (L.cell || rig.cell) + 1) * (L.box[3] / (L.cell || rig.cell) + 1); if (cells > 60000) no(`layer ${L.id} is too finely divided`); // the drawing counts grid points in 16 bits
  }
  if (raw.marks) rig.marks = cleanMarks(raw.marks, no);
  return rig;
}
function cleanMarks(m, no) {
  const out = {}; for (const k of ["headX", "headY", "headW", "headH", "eyeLX", "eyeLY", "eyeRX", "eyeRY", "eyeW", "eyeH", "mouthX", "mouthY", "mouthW"]) { if (typeof m[k] !== "number" || !Number.isFinite(m[k]) || Math.abs(m[k]) > 4000) no("its placed points are damaged"); out[k] = m[k]; }
  return out;
}

/** What a layer can be. The words are what people see in the app. */
export const ROLES = {
  whole: "Whole picture", head: "Head", body: "Body", "head-front": "On the head", "head-back": "Behind the head", loose: "Swings (hair, ears)", eye: "Eye, in one piece", white: "Eye white", iris: "Iris or pupil", shut: "Closed eye", brow: "Eyebrow",
  nose: "Nose", open: "Open mouth", closed: "Closed mouth", back: "Behind, stays still", front: "In front, stays still", skip: "Leave out",
};
const NAMES = [
  ["skip", /back ?ground|\bbg\b|sketch|guide|\bpaper\b|reference/], ["shut", /blink|eyes?.*(closed|shut)|(closed|shut).*eye/], ["closed", /mouth.*(closed|shut|line|rest|neutral)|(closed|shut|neutral).*mouth/], ["open", /mouth|\blips?\b|teeth|tongue/],
  ["brow", /brow/], ["white", /sclera|white.*eye|eye.*white/], ["iris", /iris|pupil|eye ?balls?/], ["eye", /\beyes?\b|\blash/], ["nose", /nose|snout|beak|muzzle/], ["head-back", /back ?hair|hair ?back|hair.*behind|behind.*(hair|head)/],
  ["loose", /hair|fringe|bangs|\bears?\b|antenna|ribbon|earring|tassel|feather|ponytail|braid|tentacle/], ["head-front", /\bhat\b|\bcap\b|glasses|crown|horn|helmet|cheek|blush|beard|moustache|mustache|whisker|\bmask\b|headphone|freckle/],
  ["back", /behind|\bback\b|wing|\btail\b|cape/], ["body", /body|torso|neck|shirt|coat|dress|\barms?\b|\bhands?\b|\blegs?\b|chest|shoulder|jacket|cloth/], ["head", /head|face|skull/], ["front", /front|prop|\bmic\b|desk|table/],
];
/** Guess a layer's role from its name, then its folder names (nearest first). null = no idea. */
export function guessRole(name, folders = []) {
  for (const s of [name, ...folders]) { const t = String(s || "").toLowerCase().replace(/\.[a-z0-9]{2,4}$/, "").replace(/[_\-./]+/g, " ").replace(/([a-z])(\d)/g, "$1 $2"); for (const [role, re] of NAMES) if (re.test(t)) return role; }
  return null;
}

const f = (n) => Math.round(n * 100) / 100;
/** Half-widths down an egg-shaped head, never thinner than a quarter. */
export const egg = (cy, rx, ry) => Array.from({ length: 11 }, (_, i) => { const u = i / 5 - 1; return [f(cy + u * ry), f(rx * Math.max(0.25, Math.sqrt(1 - u * u)))]; });

/** Triangles that turn over when the head is at its limits: they would show as tears. */
export function folds(rig) {
  const A = rig.limits, rest = { x: 0, y: 0, near: 1, lean: 0, breath: 0 }; let bad = 0;
  for (const L of rig.layers) if (L.follow !== 0) { const g = grid(L.box, Math.max(L.cell || rig.cell, Math.sqrt((L.box[2] * L.box[3]) / 900))); for (const [yaw, pitch, roll] of [[A.yaw, 0, 0], [-A.yaw, 0, 0], [0, A.pitch, 0], [0, -A.pitch, 0], [A.yaw, A.pitch, A.roll], [-A.yaw, -A.pitch, A.roll]]) {
    const P = []; for (let i = 0; i < g.pts.length; i += 2) P.push(warp(rig, L, { ...rest, yaw, pitch, roll }, g.pts[i], g.pts[i + 1]));
    for (let i = 0; i < g.idx.length; i += 3) { const a = P[g.idx[i]], b = P[g.idx[i + 1]], c = P[g.idx[i + 2]]; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0) bad++; }
  } }
  return bad;
}

/**
 * A rig for someone's own drawing. Everything is in puppet units: the drawing stands on y = 400 and is centred on x = 200.
 * layers: back to front, [{ id, file, box, role, eye (0 = left on screen, 1 = right), made (true for parts the app drew) }]
 * marks: head middle and size, both eyes, eye width and height, mouth middle and width.
 */
export function buildRig({ name, credit = "", layers, marks: m }) {
  const rx = m.headW / 2, ry = m.headH / 2, bulge = f(Math.min(48, rx * 0.44)), near = f(Math.min(36, rx * 0.32)), chin = m.headY + ry;
  const has = (role, eye) => layers.some((l) => l.role === role && (eye === undefined || l.eye === eye)), flat = has("whole"), feature = flat ? { depth: 0, bulge } : { depth: near, bulge: f(bulge * 0.25) };
  const eyeH = m.eyeH / 2, springs = [], whites = {}; for (const l of layers) if (l.role === "white") whites[l.eye] ??= l.id;
  const mid = (l) => [l.box[0] + l.box[2] / 2, l.box[1] + l.box[3] / 2];
  const how = (l) => {
    const eye = l.eye || 0, cy = f(eye ? m.eyeRY : m.eyeLY), swap = has("shut", eye) || undefined, up = l.box[1] + l.box[3] / 2 < m.headY;
    switch (l.role) {
      case "whole": case "head": return { depth: 0, bulge };
      case "body": return { depth: f(-near * 0.2), bulge: 0 };
      case "head-front": return { depth: f(near * 0.7), bulge: f(bulge * 0.6) };
      case "head-back": return { depth: f(-near * 0.6), bulge: f(bulge * 0.5) };
      case "loose": {
        const id = "swing-" + springs.length, len = Math.max(8, l.box[3] * 0.9), x = f(mid(l)[0]);
        springs.push(up ? { id, x, y: f(l.box[1] + l.box[3] * 0.95), dir: [0, -1], len: f(len), stiff: 150, damp: 7, drag: 0.0008, max: 0.25 } : { id, x, y: f(l.box[1] + l.box[3] * 0.1), dir: [0, 1], len: f(len), stiff: 60, damp: 3.4, drag: 0.001, gravity: 0.4, max: 0.35 });
        return { depth: f(near * 0.3), bulge: f(bulge * 0.6), spring: id };
      }
      case "white": return { ...feature, moves: { part: "eye", eye, cy, swap } };
      case "iris": return { ...feature, ...(whites[eye] ? { clip: whites[eye] } : {}), moves: { part: "iris", eye, x: f(m.eyeW * 0.2), y: f(m.eyeW * 0.12), cy, swap } };
      case "eye": return { ...feature, moves: { part: "eye", eye, cy, x: f(m.eyeW * 0.06), y: f(m.eyeW * 0.04), swap } };
      case "shut": return { ...feature, moves: { part: "eyeShut", eye } };
      case "brow": return { ...feature, moves: { part: "brow", eye, y: f(Math.max(3, m.eyeW * 0.16)) } };
      case "nose": return { depth: f(near * 1.35), bulge: f(bulge * 0.25) };
      case "open": return { ...feature, moves: { part: "mouth", keep: has("closed") || l.made ? undefined : true } };
      case "closed": return { ...feature, moves: { part: "mouthLine" } };
      case "lid-top": return { ...feature, clip: "made-eye-" + eye, moves: { part: "lidTop", eye, y: f(eyeH * 1.55 + 2) } };
      case "lid-low": return { ...feature, clip: "made-eye-" + eye, moves: { part: "lidBottom", eye, y: f(eyeH * 0.5 + 2) } };
      case "lid-mask": return { ...feature, maskOnly: true };
      default: return { follow: 0 };
    }
  };
  const open = layers.find((l) => l.role === "open"), out = layers.filter((l) => l.role !== "skip").map((l) => ({ id: l.id, file: l.file, box: l.box.map(f), ...how(l), ...(l.made ? { made: true } : {}), ...(ROLES[l.role] ? { role: l.role } : {}) }));
  const x0 = Math.min(...out.map((l) => l.box[0]), 0), x1 = Math.max(...out.map((l) => l.box[0] + l.box[2]), 400), top = Math.min(...out.map((l) => l.box[1]), 0), side = Math.max(200 - x0, x1 - 200) + 30;
  const rig = {
    format: "puppet-lab/1", name, credit, frame: [f(200 - side), f(top - 30), f(side * 2), f(430 - top)], cell: 8, floor: 400, lens: 560,
    head: { x: f(m.headX), y: f(m.headY), r: egg(m.headY, rx, ry) }, neck: [f(chin - ry * 0.12), f(Math.max(chin + ry * 0.7, chin + 10))], pivot: [f(m.headX), f(chin + ry * 0.05)], shift: [f(rx * 0.26), f(rx * 0.14)], limits: { yaw: flat ? 24 : 30, pitch: flat ? 13 : 16, roll: 14 },
    eyes: [{ side: "L" }, { side: "R" }], mouth: { x: f(m.mouthX), y: f(open ? open.box[1] + open.box[3] * 0.08 : m.mouthY), w: f(Math.max(4, m.mouthW)), smile: f(m.mouthW * 0.08) }, springs, layers: out, marks: Object.fromEntries(Object.entries(m).map(([k, v]) => [k, f(v)])),
  };
  for (let i = 0; i < 20 && folds(rig); i++) for (const k of ["yaw", "pitch", "roll"]) rig.limits[k] = f(Math.max(1, rig.limits[k] * 0.85)); // an unusual shape turns less, but never tears
  return checkRig(JSON.parse(JSON.stringify(rig)));
}
