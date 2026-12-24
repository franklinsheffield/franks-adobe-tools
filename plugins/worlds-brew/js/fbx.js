"use strict";
// Pixel Scape: FBX writer (studio formats). Binary FBX 7.4, the version every 3D app reads, with pictures packed inside.
// Written from the public descriptions of the format; it does not use Autodesk's FBX SDK. The fixed file id and footer bytes
// are the ones Assimp's exporter (BSD-3-Clause) uses. Input: see exchange.js. Everything is written in centimetres, FBX's own unit.
const X = require("./exchange.js");
const CM = 100, hex = (s) => Uint8Array.from(s.match(/../g), (h) => parseInt(h, 16));
const FILE_ID = hex("28b32aebb624ccc2bfc8b02aa92bfcf1"), FOOT_ID = hex("fabcab09d0c8d466b176fb831cf7267e"), FOOT_END = hex("f85a8c6adef5d97eece90ce3758f290b"), STAMP = "1970-01-01 10:00:00:000";
const enc = new TextEncoder();
// property values: I = whole number, L = object id, D = decimal, S = text, R = raw bytes, C = yes / no, d / i / f / l = arrays (compressed)
const I = (v) => ["I", v], L = (v) => ["L", v], D = (v) => ["D", v], S = (v) => ["S", v], R = (v) => ["R", v], C = (v) => ["C", v], dA = (v) => ["d", v], iA = (v) => ["i", v], fA = (v) => ["f", v], lA = (v) => ["l", v];
const node = (name, props, kids) => ({ name, props: props || [], kids: kids || null });
function prop([t, v], deflate) {
  const small = (n, f) => { const u = new Uint8Array(n + 1), d = new DataView(u.buffer); u[0] = t.charCodeAt(0); f(d); return [u]; };
  if (t === "I") return small(4, (d) => d.setInt32(1, v, true)); if (t === "L") return small(8, (d) => d.setBigInt64(1, BigInt(v), true)); if (t === "D") return small(8, (d) => d.setFloat64(1, v, true)); if (t === "C") return small(1, (d) => d.setUint8(1, v ? 1 : 0));
  if (t === "S" || t === "R") { const b = t === "S" ? enc.encode(v) : v; return small(4, (d) => d.setUint32(1, b.length, true)).concat([b]); }
  const A = t === "d" ? Float64Array.from(v) : t === "f" ? Float32Array.from(v) : t === "l" ? BigInt64Array.from(v) : Int32Array.from(v), raw = new Uint8Array(A.buffer), z = raw.length > 128 ? deflate(raw) : raw;
  return small(12, (d) => { d.setUint32(1, A.length, true); d.setUint32(5, z === raw ? 0 : 1, true); d.setUint32(9, z.length, true); }).concat([z]);
}
function write(nodes, deflate) {
  const parts = []; let pos = 0; const put = (u) => { parts.push(u); pos += u.length; };
  const rec = (n) => {
    const name = enc.encode(n.name), head = new Uint8Array(13 + name.length), d = new DataView(head.buffer); put(head); head[12] = name.length; head.set(name, 13);
    const p0 = pos; for (const p of n.props) prop(p, deflate).forEach(put); d.setUint32(4, n.props.length, true); d.setUint32(8, pos - p0, true);
    if (n.kids) { n.kids.forEach(rec); put(new Uint8Array(13)); }   // an empty record ends a list of children
    if (pos > 0xffffffff) throw new Error("This scene is too large for an FBX file (4 GB)."); d.setUint32(0, pos, true);
  };
  put(enc.encode("Kaydara FBX Binary  \0")); put(Uint8Array.of(0x1a, 0)); put(new Uint8Array(Uint32Array.of(7400).buffer));
  nodes.forEach(rec); put(new Uint8Array(13)); put(FOOT_ID); put(new Uint8Array(4)); put(new Uint8Array(16 - (pos % 16))); put(new Uint8Array(Uint32Array.of(7400).buffer)); put(new Uint8Array(120)); put(FOOT_END);
  const out = new Uint8Array(pos); let p = 0; for (const u of parts) { out.set(u, p); p += u.length; } return out;
}
// Properties70 rows
const P = { int: (n, v) => node("P", [S(n), S("int"), S("Integer"), S(""), I(v)]), en: (n, v) => node("P", [S(n), S("enum"), S(""), S(""), I(v)]), bool: (n, v) => node("P", [S(n), S("bool"), S(""), S(""), I(v ? 1 : 0)]), dbl: (n, v) => node("P", [S(n), S("double"), S("Number"), S(""), D(v)]), num: (n, v) => node("P", [S(n), S("Number"), S(""), S("A"), D(v)]),
  col: (n, v) => node("P", [S(n), S("Color"), S(""), S("A"), ...v.map(D)]), vec: (n, v) => node("P", [S(n), S("Vector3D"), S("Vector"), S(""), ...v.map(D)]), xf: (n, v) => node("P", [S(n), S(n), S(""), S("A"), ...v.map(D)]), str: (n, v) => node("P", [S(n), S("KString"), S(""), S(""), S(v)]), time: (n, v) => node("P", [S(n), S("KTime"), S("Time"), S(""), L(v)]) };
const p70 = (...rows) => node("Properties70", [], rows.flat());
const TURN = { light: [Math.SQRT1_2, 0, 0, Math.SQRT1_2], camera: [0, Math.SQRT1_2, 0, Math.SQRT1_2] };   // FBX lights shine along -Y and cameras look along +X

function geometry(id, name, m) {
  const n = m.index.length, pts = new Float64Array(m.points.length), idx = new Int32Array(n), layers = [node("LayerElement", [], [node("Type", [S("LayerElementNormal")]), node("TypedIndex", [I(0)])]), node("LayerElement", [], [node("Type", [S("LayerElementMaterial")]), node("TypedIndex", [I(0)])])];
  for (let i = 0; i < pts.length; i++) pts[i] = m.points[i] * CM; for (let i = 0; i < n; i++) idx[i] = i % 3 === 2 ? -1 - m.index[i] : m.index[i];   // the last corner of each face is marked by a minus
  const el = (type, v, map, ref, more) => node(type, [I(0)], [node("Version", [I(v)]), node("Name", [S(type === "LayerElementUV" ? "UVMap" : "")]), node("MappingInformationType", [S(map)]), node("ReferenceInformationType", [S(ref)]), ...more]);
  const kids = [node("Properties70", [], []), node("GeometryVersion", [I(124)]), node("Vertices", [dA(pts)]), node("PolygonVertexIndex", [iA(idx)]), el("LayerElementNormal", 101, "ByPolygonVertex", "Direct", [node("Normals", [dA(m.normals)])])];
  if (m.uvs) { const at = new Map(), uv = [], ui = new Int32Array(n), f = Float32Array.from(m.uvs); for (let i = 0; i < n; i++) { const k = f[i * 2] + "," + f[i * 2 + 1]; let j = at.get(k); if (j == null) { j = at.size; at.set(k, j); uv.push(f[i * 2], f[i * 2 + 1]); } ui[i] = j; }
    kids.push(el("LayerElementUV", 101, "ByPolygonVertex", "IndexToDirect", [node("UV", [dA(uv)]), node("UVIndex", [iA(ui)])])); layers.push(node("LayerElement", [], [node("Type", [S("LayerElementUV")]), node("TypedIndex", [I(0)])])); }
  kids.push(el("LayerElementMaterial", 101, "AllSame", "IndexToDirect", [node("Materials", [iA([0])])]), node("Layer", [I(0)], [node("Version", [I(100)]), ...layers]));
  return node("Geometry", [L(id), S(name + "\0\x01Geometry"), S("Mesh")], kids);
}
/* scene -> .fbx bytes. FBX has no sky light, and its basic material has no glass bend or lacquer: those stay behind (USD carries them). */
function fbx(sc, deflate) {
  deflate = deflate || ((u) => require("zlib").deflateSync(u, { level: 4 }));
  let ID = 1000000; const objs = [], links = [], count = {}, used = new Set(), add = (n) => { objs.push(n); count[n.name] = (count[n.name] || 0) + 1; }, oo = (a, b) => links.push(node("C", [S("OO"), L(a), L(b)])), op = (a, b, p) => links.push(node("C", [S("OP"), L(a), L(b), S(p)]));
  // films: one curve per moving number, a key on every frame, straight lines between them
  const film = sc.frames > 1, TICK = 46186158000, times = film ? Array.from({ length: sc.frames }, (_, f) => BigInt(Math.round(f * TICK / sc.fps))) : [], stackId = film ? ID++ : 0, layerId = film ? ID++ : 0;
  const curves = (target, prop, vals) => {   // vals = [[per frame] x, y, z] or one list
    const id = ID++, ax = vals.length === 1 ? [prop] : ["X", "Y", "Z"]; add(node("AnimationCurveNode", [L(id), S(({ "Lcl Translation": "T", "Lcl Rotation": "R", "Lcl Scaling": "S" }[prop] || prop) + "\0\x01AnimCurveNode"), S("")], [p70(ax.map((a, i) => P.num("d|" + a, vals[i][0])))])); oo(id, layerId); op(id, target, prop);
    vals.forEach((v, i) => { const c = ID++; add(node("AnimationCurve", [L(c), S("\0\x01AnimCurve"), S("")], [node("Default", [D(v[0])]), node("KeyVer", [I(4009)]), node("KeyTime", [lA(times)]), node("KeyValueFloat", [fA(v)]), node("KeyAttrFlags", [iA([4])]), node("KeyAttrDataFloat", [fA([0, 0, 0, 0])]), node("KeyAttrRefCount", [iA([v.length])])])); op(c, id, "d|" + ax[i]); });
  };
  const xyz = (A, k) => [0, 1, 2].map((c) => Float64Array.from({ length: sc.frames }, (_, f) => A[f * 3 + c] * k));
  // turns as X, Y, Z degrees that never jump: from the two ways to write each turn, the one nearest the frame before
  const turns = (q, turn) => { let was = null; const out = [[], [], []]; for (let f = 0; f < sc.frames; f++) { const s = Array.from(q.subarray(f * 4, f * 4 + 4)), e = X.eulerXYZ(turn ? X.mulQ(s, turn) : s), near = (c) => (was ? c.map((v, i) => v + Math.round((was[i] - v) / 360) * 360) : c), far = (c) => Math.max(...c.map((v, i) => Math.abs(v - was[i]))), a = near(e), b = near([e[0] + 180, 180 - e[1], e[2] + 180]), r = was && far(b) < far(a) ? b : a; r.forEach((v, i) => out[i].push(v)); was = r; } return out; };
  const model = (name, type, o, turn, more) => { const id = ID++; add(node("Model", [L(id), S(name + "\0\x01Model"), S(type)], [node("Version", [I(232)]), p70(P.int("DefaultAttributeIndex", 0), P.en("InheritType", 1), P.xf("Lcl Translation", o.t.map((v) => v * CM)), P.xf("Lcl Rotation", X.eulerXYZ(turn ? X.mulQ(o.q, turn) : o.q)), P.xf("Lcl Scaling", [1, 1, 1]), more || []), node("Shading", [C(1)]), node("Culling", [S("CullingOff")])])); oo(id, 0);
    if (film && o.anim) { const a = o.anim; if (a.t) curves(id, "Lcl Translation", xyz(a.t, CM)); if (a.q) curves(id, "Lcl Rotation", turns(a.q, turn)); if (a.s) curves(id, "Lcl Scaling", xyz(a.s, 1)); } return id; };
  // pictures: one clip with the file inside; one texture per use
  const clips = sc.pictures.map((p, i) => { if (sc.sky && sc.sky.picture === i) return 0; const id = ID++; add(node("Video", [L(id), S(p.name + "\0\x01Video"), S("Clip")], [node("Type", [S("Clip")]), p70(P.str("Path", p.name)), node("UseMipMap", [I(0)]), node("Filename", [S(p.name)]), node("RelativeFilename", [S(p.name)]), node("Content", [R(p.bytes)])])); return id; });
  const SLOT = { base: "DiffuseColor", rough: "ShininessExponent", metal: "ReflectionFactor", normal: "NormalMap", emissive: "EmissiveColor" }, matNames = new Set();
  const mats = sc.materials.map((m) => {
    const id = ID++, g = m.glow == null ? 1 : m.glow, k = m.maps || {}, em = m.emissive || [0, 0, 0], lit = k.emissive != null || Math.max(...em) > 0, op1 = m.opacity == null ? 1 : m.opacity, shine = Math.pow((1 - m.rough) * 10, 2);
    add(node("Material", [L(id), S(X.unique(m.name, matNames) + "\0\x01Material"), S("")], [node("Version", [I(102)]), node("ShadingModel", [S("Phong")]), node("MultiLayer", [I(0)]),
      p70(P.col("DiffuseColor", m.base), P.num("DiffuseFactor", 1), P.col("AmbientColor", [0, 0, 0]), P.col("EmissiveColor", lit ? (k.emissive != null ? [1, 1, 1] : em) : [0, 0, 0]), P.num("EmissiveFactor", lit ? g : 0), P.col("SpecularColor", [1, 1, 1]), P.num("SpecularFactor", 0.25), P.num("Shininess", shine), P.num("ShininessExponent", shine),
        P.col("ReflectionColor", [1, 1, 1]), P.num("ReflectionFactor", m.metal), P.col("TransparentColor", [1, 1, 1]), P.num("TransparencyFactor", 1 - op1), P.num("Opacity", op1))]));
    for (const s in k) { if (k[s] == null) continue; const t = ID++, pic = sc.pictures[k[s]], name = m.name + " " + s;
      add(node("Texture", [L(t), S(name + "\0\x01Texture"), S("")], [node("Type", [S("TextureVideoClip")]), node("Version", [I(202)]), node("TextureName", [S(name + "\0\x01Texture")]), p70(P.str("UVSet", "UVMap"), P.bool("UseMaterial", 1)), node("Media", [S(pic.name + "\0\x01Video")]), node("FileName", [S(pic.name)]), node("RelativeFilename", [S(pic.name)]), node("ModelUVTranslation", [D(0), D(0)]), node("ModelUVScaling", [D(1), D(1)]), node("Texture_Alpha_Source", [S(s === "base" && m.cut ? "Alpha_Black" : "None")]), node("Cropping", [I(0), I(0), I(0), I(0)])]));
      op(t, id, SLOT[s]); if (s === "base" && m.cut) op(t, id, "TransparentColor"); oo(clips[k[s]], t); }
    return id;
  });
  for (const m of sc.meshes) { const name = X.unique(m.name, used), g = ID++; add(geometry(g, name, m)); const id = model(name, "Mesh", m); oo(g, id); if (m.mat != null) oo(mats[m.mat], id); }
  const attr = (name, type, rows, more) => { const id = ID++; add(node("NodeAttribute", [L(id), S(name + "\0\x01NodeAttribute"), S(type)], [p70(rows), node("TypeFlags", [S(type)]), ...(more || [])])); return id; };
  for (const l of sc.lights || []) {
    const name = X.unique(l.name, used), kind = { Bulb: 0, Sun: 1, Spot: 2, Area: 3 }[l.kind], rows = [P.en("LightType", kind), P.bool("CastLight", 1), P.col("Color", l.color), P.num("Intensity", (l.percent == null ? 100 : l.percent)), P.en("DecayType", l.kind === "Sun" ? 0 : 2), P.bool("CastShadows", l.shadow !== false)];
    if (l.kind === "Spot") rows.push(P.num("InnerAngle", l.angle * (1 - (l.soft || 0))), P.num("OuterAngle", l.angle)); if (l.kind === "Area") rows.push(P.en("AreaLightShape", 0));
    oo(attr(name, "Light", rows, [node("GeometryVersion", [I(124)])]), model(name, "Light", l, TURN.light));
  }
  if (sc.camera) { const c = sc.camera, name = X.unique(c.name || "Camera", used), fov = 2 * Math.atan(c.filmW / 2 / c.mm) * 180 / Math.PI;
    const eye = attr(name, "Camera", [P.vec("Position", c.t.map((v) => v * CM)), P.vec("UpVector", [0, 1, 0]), P.en("AspectRatioMode", 0), P.dbl("AspectWidth", c.filmW), P.dbl("AspectHeight", c.filmH), P.dbl("FilmWidth", c.filmW / 25.4), P.dbl("FilmHeight", c.filmH / 25.4), P.dbl("FilmAspectRatio", c.filmW / c.filmH), P.en("ApertureMode", 3), P.en("GateFit", 0), P.num("FieldOfView", fov), P.num("FocalLength", c.mm), P.dbl("NearPlane", c.near * CM), P.dbl("FarPlane", c.far * CM), P.bool("UseDepthOfField", c.fStop > 0), P.dbl("FocusDistance", (c.focus || 0) * CM)], [node("GeometryVersion", [I(124)])]); oo(eye, model(name, "Camera", c, TURN.camera)); if (film && c.anim && c.anim.mm) curves(eye, "FocalLength", [c.anim.mm]); }
  const last = film ? Number(times[sc.frames - 1]) : TICK;
  if (film) { add(node("AnimationStack", [L(stackId), S("Take 001\0\x01AnimStack"), S("")], [p70(P.time("LocalStop", last), P.time("ReferenceStop", last))])); add(node("AnimationLayer", [L(layerId), S("BaseLayer\0\x01AnimLayer"), S("")], [])); oo(layerId, stackId); }
  const doc = ID++, total = objs.length + 1, order = ["Model", "NodeAttribute", "Geometry", "Material", "Texture", "Video", "AnimationStack", "AnimationLayer", "AnimationCurveNode", "AnimationCurve"], T0 = 1970, tm = ["Year", "Month", "Day", "Hour", "Minute", "Second", "Millisecond"].map((n, i) => node(n, [I([T0, 1, 1, 10, 0, 0, 0][i])])), app = sc.app || "Pixel Scape";
  return write([
    node("FBXHeaderExtension", [], [node("FBXHeaderVersion", [I(1003)]), node("FBXVersion", [I(7400)]), node("EncryptionType", [I(0)]), node("CreationTimeStamp", [], [node("Version", [I(1000)]), ...tm]), node("Creator", [S(app)]),
      node("SceneInfo", [S("GlobalInfo\0\x01SceneInfo"), S("UserData")], [node("Type", [S("UserData")]), node("Version", [I(100)]), node("MetaData", [], [node("Version", [I(100)]), node("Title", [S(sc.name || "")]), node("Subject", [S("")]), node("Author", [S("")]), node("Keywords", [S("")]), node("Revision", [S("")]), node("Comment", [S("")])]), p70(P.str("Original|ApplicationName", app))])]),
    node("FileId", [R(FILE_ID)]), node("CreationTime", [S(STAMP)]), node("Creator", [S(app)]),
    node("GlobalSettings", [], [node("Version", [I(1000)]), p70(P.int("UpAxis", 1), P.int("UpAxisSign", 1), P.int("FrontAxis", 2), P.int("FrontAxisSign", 1), P.int("CoordAxis", 0), P.int("CoordAxisSign", 1), P.int("OriginalUpAxis", 1), P.int("OriginalUpAxisSign", 1), P.dbl("UnitScaleFactor", 1), P.dbl("OriginalUnitScaleFactor", 100), P.en("TimeMode", { 24: 11, 25: 10, 30: 6, 50: 5, 60: 3, 120: 1 }[sc.fps] || 14), P.time("TimeSpanStart", 0), P.time("TimeSpanStop", last), P.dbl("CustomFrameRate", sc.fps || 24))]),
    node("Documents", [], [node("Count", [I(1)]), node("Document", [L(doc), S(""), S("Scene")], [p70(), node("RootNode", [L(0)])])]), node("References", [], []),
    node("Definitions", [], [node("Version", [I(100)]), node("Count", [I(total)]), node("ObjectType", [S("GlobalSettings")], [node("Count", [I(1)])]), ...order.filter((k) => count[k]).map((k) => node("ObjectType", [S(k)], [node("Count", [I(count[k])])]))]),
    node("Objects", [], objs), node("Connections", [], links), node("Takes", [], film ? [node("Current", [S("Take 001")]), node("Take", [S("Take 001")], [node("FileName", [S("Take_001.tak")]), node("LocalTime", [L(0), L(last)]), node("ReferenceTime", [L(0), L(last)])])] : [node("Current", [S("")])])], deflate);
}
module.exports = { fbx };
