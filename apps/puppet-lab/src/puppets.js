// The puppets on this computer: the ready-made ones inside the app and the user's own ones in their data folder.
import { readFile, writeFile, mkdir, readdir, rename, rm, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkRig, ID, FILE, MAX_PNG, MAX_TOTAL, slug } from "./puppetfile.js";
import { checkDesign } from "./soft/design.js";

export const READY = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "puppets");
export const SOFT = ["soft-moxie", "soft-gus", "soft-dot", "soft-ollie", "soft-kiki", "soft-rex", "soft-grub", "soft-viper", "soft-lumen", "soft-nox", "soft-mochi", "soft-axi", "soft-shroom", "soft-ribbit", "soft-doodle", "soft-fizz", "soft-biscuit"];
export const ORDER = [...SOFT, "oracle", "alchemist", "observatory", "parlour", "scriptorium", "neon", "bolt", "boo", "hoot", "jack", "zib"];
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), isPng = (b) => b.length > 45 && b.length <= MAX_PNG && b.subarray(0, 8).equals(PNG) && b.readUInt32BE(16) <= 4096 && b.readUInt32BE(20) <= 4096;
const there = (p) => access(p).then(() => true, () => false);
const mine = (id) => typeof id === "string" && ID.test(id) && id.startsWith("my-");

/** A soft 3D puppet is a design, a drawn one is a rig with pictures. Either way only checked values are kept. */
const soft = (d) => d?.format === "puppet-soft/1", clean = (d) => (soft(d) ? checkDesign(d) : checkRig(d)), pictures = (d) => (d.layers || []).map((L) => L.file);

/** Where a puppet lives, or null. The user's own ones always start with "my-", so they never hide a ready-made one. */
export const folderOf = (own, id) => (mine(id) ? own && path.join(own, id) : ID.test(id || "") ? path.join(READY, id) : null);

/** [{ id, name, own, soft, kind, rev }]: ready-made ones first, then the user's by name. A damaged folder is left out. */
export async function listPuppets(own) {
  const read = async (id, isOwn) => { try { const rig = JSON.parse(await readFile(path.join(folderOf(own, id), "puppet.json"), "utf8")); return { id, name: String(rig.name || id).slice(0, 40), own: isOwn, soft: soft(rig), kind: soft(rig) ? checkDesign(rig).kind : "drawn", rev: Number(rig.rev) || 0 }; } catch { return null; } };
  const names = own ? await readdir(own).catch(() => []) : [];
  const custom = (await Promise.all(names.filter(mine).map((id) => read(id, true)))).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  return [...(await Promise.all(ORDER.map((id) => read(id, false)))).filter(Boolean), ...custom];
}

/** Save a puppet of the user's own. files: { "name.png": bytes }. With id it replaces that one. Returns its id. */
export async function savePuppet(own, { id, rig: raw, files }) {
  const rig = clean(raw), bytes = {}; let total = 0;
  for (const name of new Set([...pictures(rig), ...(files && files["thumb.png"] ? ["thumb.png"] : [])])) {
    const v = files && Object.hasOwn(files, name) ? files[name] : null, b = v && Buffer.from(v.buffer ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : v);
    if (!FILE.test(name) || !b || !isPng(b)) throw new Error(`This puppet file can't be used: the picture ${name} is missing or too large.`);
    total += b.length; bytes[name] = b;
  }
  if (total > MAX_TOTAL) throw new Error("This puppet's pictures are too large together. Make the drawing smaller and try again.");
  if (id !== undefined && !mine(id)) throw new Error("Ready-made puppets can't be changed.");
  await mkdir(own, { recursive: true });
  if (!id) { const base = "my-" + slug(rig.name); id = base; for (let n = 2; await there(path.join(own, id)); n++) id = `${base}-${n}`; }
  // write beside it, then swap, so a full disk never leaves half a puppet
  const dir = path.join(own, id), fresh = path.join(own, `.new-${id}`), old = path.join(own, `.old-${id}`);
  await rm(fresh, { recursive: true, force: true }); await rm(old, { recursive: true, force: true }); await mkdir(fresh);
  for (const [name, b] of Object.entries(bytes)) await writeFile(path.join(fresh, name), b);
  await writeFile(path.join(fresh, "puppet.json"), JSON.stringify({ ...rig, rev: Date.now() }));
  if (await there(dir)) await rename(dir, old); await rename(fresh, dir); await rm(old, { recursive: true, force: true });
  return id;
}

/** One file with everything in it, to send to somebody else. */
export async function packPuppet(own, id) {
  const dir = folderOf(own, id); if (!dir) throw new Error("That puppet isn't here any more.");
  const rig = clean(JSON.parse(await readFile(path.join(dir, "puppet.json"), "utf8"))), files = {};
  for (const name of new Set([...pictures(rig), "thumb.png"])) { const b = await readFile(path.join(dir, name)).catch(() => null); if (b) files[name] = b.toString("base64"); }
  return JSON.stringify({ format: "puppet-file/1", rig, files });
}
/** The other way round: the text of a shared file -> { rig, files } for savePuppet, which does the checking. */
export function unpackPuppet(text) {
  let d; try { d = JSON.parse(text); } catch { d = null; }
  if (!d || d.format !== "puppet-file/1" || !d.files || typeof d.files !== "object") throw new Error("This is not a Puppet Lab puppet file.");
  return { rig: d.rig, files: Object.fromEntries(Object.entries(d.files).filter(([k, v]) => FILE.test(k) && typeof v === "string").map(([k, v]) => [k, Buffer.from(v, "base64")])) };
}
export const isOwn = mine;
