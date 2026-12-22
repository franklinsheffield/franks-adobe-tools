"use strict";
// Pixel Scape: editable models in a scene. Joins the modelling core (polymesh.js, modifiers.js) to scene objects.
//
// An edited object keeps  o.edit = { base, mods, fit, out, key, sel }  beside the triangles it shows (o.mesh):
//   base  the editable mesh, mods the modifier list, fit where the shown model's centre and size sit in the base mesh's space,
//   out   the model they made (when o.mesh is another one, sculpting or a file replaced it and the edit no longer counts),
//   key   what the booleans' second shapes looked like, sel the picked points, edges or faces.
// Nothing in it is ever changed in place: every edit makes a new one, so the app's light undo snapshots work.
const PM = require("./polymesh.js"), MF = require("./modifiers.js");

const SHAPES = ["cube", "sphere", "cylinder", "cone", "torus"], MAX_EDIT = 120000;
const can = (o) => !!o && (o.type === "mesh" ? !!o.mesh : SHAPES.includes(o.type));
const valid = (o) => !!(o && o.edit && o.mesh && o.edit.out && o.type === "mesh" && o.mesh.v === o.edit.out.v && o.mesh.f === o.edit.out.f);   // unwrapping gives a model new texture coordinates but keeps its points

// the app's own shapes as light meshes of four-sided faces, the same size as the shapes themselves
function shape(type) {
  if (type === "cube") return PM.box(2, 2, 2);
  if (type === "cylinder") return PM.cylinder(32, 1, 2);
  if (type === "sphere") return PM.sphere(3, 1);
  if (type === "cone") { const n = 32, v = [[0, 1, 0]], f = [], low = []; for (let i = 0; i < n; i++) { const a = -i / n * Math.PI * 2; v.push([Math.cos(a), -1, Math.sin(a)]); f.push([1 + i, 1 + (i + 1) % n, 0]); low.unshift(1 + i); } return PM.make(v, f.concat([low]), "Cone"); }
  const N = 32, K = 12, v = [], f = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const a = i / N * Math.PI * 2, b = j / K * Math.PI * 2, r = 0.72 + 0.28 * Math.cos(b); v.push([Math.cos(a) * r, 0.28 * Math.sin(b), Math.sin(a) * r]); const q = i * K + j, w = i * K + (j + 1) % K, e = (i + 1) % N * K; f.push([q, w, e + (j + 1) % K, e + j]); }
  return PM.make(v, f, "Torus");
}
// the object's edit, or a first one made from what it shows now. The object itself is not touched.
function open(o) {
  if (valid(o)) return o.edit; if (!can(o)) throw new Error("this object can't be edited");
  if (o.type === "mesh" && o.mesh.f.length / 3 > MAX_EDIT) throw new Error("this model has " + Math.round(o.mesh.f.length / 3).toLocaleString("en-US") + " triangles; editing stops at " + MAX_EDIT.toLocaleString("en-US") + ". Sculpt or remesh it instead");
  return { base: o.type === "mesh" ? PM.fromModel(o.mesh) : shape(o.type), mods: [], fit: { c: [0, 0, 0], half: 1 }, out: null, key: "" };
}

/* ---------- booleans: the second shape is another object in the scene ---------- */
const results = new WeakMap();   // edit -> its finished mesh, for objects that cut others
function finished(o) { const e = open(o); if (!e.mods.length) return { mesh: e.base, fit: e.fit };
  if (!results.has(e)) results.set(e, PM.fromModel(o.mesh)); return { mesh: results.get(e), fit: null }; }
const other = (ctx, id) => (ctx.objs || []).find((x) => x.id === id && can(x));
const cuts = (e) => e.mods.some((m) => m.type === "boolean" && m.on !== false && m.with != null);
function keyOf(o, e, ctx) {
  if (!cuts(e)) return "";
  return e.mods.filter((m) => m.type === "boolean" && m.on !== false).map((m) => { const b = other(ctx, m.with); if (!b) return m.with + ":none";
    return m.with + ":" + (b.type === "mesh" ? b.mesh.id : b.type) + ":" + MF.placeIn(o, b, e.fit, null).map((x) => x.toFixed(4)).join(); }).join("|");
}
// true when picking b as the second shape of o would go round in a circle
function circular(o, b, ctx, seen) { if (b === o) return true; seen = seen || new Set(); if (seen.has(b)) return false; seen.add(b);
  return valid(b) && b.edit.mods.some((m) => { const n = m.type === "boolean" && other(ctx, m.with); return !!n && circular(o, n, ctx, seen); }); }

/* ---------- building ---------- */
// change = { base, mods, sel } (what is left out stays). ctx = { objs, manifold }. Returns the modifier errors; throws and leaves the object alone when nothing can be shown.
function apply(o, change, ctx) {
  ctx = ctx || {}; const was = open(o), e = Object.assign({}, was, change || {}), errors = [];
  const list = e.mods.map((m, index) => { if (m.type !== "boolean" || m.on === false) return m; const b = m.with == null ? null : other(ctx, m.with);
    if (!b) return Object.assign({}, m, { with: null }); if (!ctx.manifold) { errors.push({ index, type: m.type, message: "loading the cutting engine", wait: true }); return Object.assign({}, m, { on: false }); }
    try { const s = finished(b); return Object.assign({}, m, { with: s.mesh, at: MF.placeIn(o, b, was.fit, s.fit) }); } catch (err) { errors.push({ index, type: m.type, message: err.message }); return Object.assign({}, m, { on: false }); } });
  const r = MF.applyStack(e.base, list, ctx), { model, fit } = PM.toModel(r.mesh, { smooth: o.disp > 0 ? 180 : 35 });
  model.name = o.type === "mesh" ? o.mesh.name : e.base.name;
  Object.assign(o, PM.place(o, fit, was.fit), { smooth: o.type === "mesh" ? o.smooth : true, type: "mesh", mesh: model, edit: Object.assign(e, { fit, out: model, flat: o.disp > 0 }) }); delete o._mk; delete o._mv;
  e.key = errors.some((x) => x.wait) ? "wait" : keyOf(o, e, ctx); return errors.concat(r.errors);
}
// the finished model becomes the editable one: the modifier list is used up
function applyMods(o) { const e = open(o); if (!e.mods.length) return false; o.edit = Object.assign({}, e, { base: PM.fromModel(o.mesh), mods: [], fit: { c: [0, 0, 0], half: 1 }, sel: null, key: "" }); return true; }
// after any change to the scene: run booleans again whose shapes moved, and models whose Displace went on or off. -> { changed, errors, wait }
function refresh(objs, manifold) {
  const ctx = { objs, manifold }, out = { changed: 0, errors: [], wait: false };
  for (let round = 0; round < 4; round++) { let n = 0;   // a cutter can itself be cut
    for (const o of objs) { if (o.edit && !valid(o)) { delete o.edit; continue; } if (!o.edit) continue;
      const e = o.edit, k = keyOf(o, e, ctx); if (e.key == null) { o.edit = Object.assign({}, e, { key: k, flat: o.disp > 0 }); continue; }
      if (k === e.key && !!e.flat === o.disp > 0) continue; if (cuts(e) && !manifold) { out.wait = true; continue; }
      const from = Object.assign({}, o); try { out.errors = apply(o, null, ctx); carryPaint(from, o); n++; } catch (err) { out.errors = [{ message: err.message }]; } }
    out.changed += n; if (!n) break; }
  return out;
}
// painted layers belong to one unwrapping of one model: bring them over to the new triangles. from = a copy of the object before the change
function carryPaint(from, o) {
  if (!o.layers || !o.layers.some((L) => L.paint) || from.type !== "mesh" || !from.mesh.uv || from.mesh === o.mesh) return false;
  const PAINT = require("./paint.js"), px = o.layers.find((L) => L.paint).img.w; o.mesh = Object.assign({}, o.mesh, { uv: null, id: o.mesh.id + "c" }); PAINT.prepare(o, { size: px, force: true });
  o.layers = o.layers.map((L) => (L.paint ? PAINT.carry(from, L, o) : L)); return true;
}

/* ---------- files ---------- */
const save = (o) => (valid(o) ? { b: PM.pack(o.edit.base), mods: o.edit.mods, fit: o.edit.fit } : undefined);
function load(o, j) { try { return { base: PM.unpack(j.b), mods: (j.mods || []).filter((m) => MF.DEFAULTS[m.type]).map((m) => MF.modifier(m.type, m)), fit: j.fit, out: o.mesh, key: null }; } catch (e) { return undefined; } }
// object ids change when a file is opened: the booleans follow
function remap(objs, ids) { for (const o of objs) if (o.edit) o.edit.mods.forEach((m) => { if (m.type === "boolean" && m.with != null) m.with = ids.has(m.with) ? ids.get(m.with) : null; }); }

module.exports = { can, valid, shape, open, apply, applyMods, refresh, circular, carryPaint, save, load, remap, MAX_EDIT };
