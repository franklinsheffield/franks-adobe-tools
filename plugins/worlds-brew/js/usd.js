"use strict";
// Pixel Scape: USD writer (studio formats). Text layer (.usda) with UsdPreviewSurface materials, lights, camera and sky, and the
// single-file .usdz package. Written from the OpenUSD documentation. Input: see exchange.js.
const X = require("./exchange.js");
const num = (v) => (Number.isFinite(v) ? String(+v.toPrecision(7)) : "0"), str = (s) => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ") + '"';
const tup = (a) => "(" + Array.from(a, num).join(", ") + ")", quat = (q) => tup([q[3], q[0], q[1], q[2]]);
function tuples(A, w) { const out = new Array(A.length / w); for (let i = 0, k = 0; i < A.length; i += w) out[k++] = w === 2 ? "(" + num(A[i]) + "," + num(A[i + 1]) + ")" : "(" + num(A[i]) + "," + num(A[i + 1]) + "," + num(A[i + 2]) + ")"; return "[" + out.join(",") + "]"; }
function box(P) { const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < a[k]) a[k] = P[i + k]; if (P[i + k] > b[k]) b[k] = P[i + k]; } return "[" + tup(a) + ", " + tup(b) + "]"; }
// a value, or one per frame when it moves
const frames = (A, w, f) => { const out = []; for (let i = 0; i < A.length / w; i++) out.push(i + ": " + f(A.subarray(i * w, i * w + w))); return ".timeSamples = { " + out.join(", ") + " }"; };
const val = (o, k, w, f, still) => (o.anim && o.anim[k] ? frames(o.anim[k], w, f) : " = " + still);
const place = (o) => ["quatf xformOp:orient" + val(o, "q", 4, quat, quat(o.q)), "double3 xformOp:translate" + val(o, "t", 3, tup, tup(o.t))].concat(o.anim && o.anim.s ? ["float3 xformOp:scale" + frames(o.anim.s, 3, tup)] : [], 'uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"' + (o.anim && o.anim.s ? ', "xformOp:scale"' : "") + "]");
const ident = (s) => (/^[A-Za-z_]\w*$/.test(s) ? s : X.unique(s, new Set(), true));

function material(m, id, path, pics, dir) {
  const L = [], S = path + "/" + id, tex = {}, k = m.maps || {};
  const conn = (name, type, map, out, fall) => (k[map] != null ? type + " inputs:" + name + ".connect = <" + S + "/" + map + "Map.outputs:" + out + ">" : type + " inputs:" + name + " = " + fall);
  L.push('def Material "' + id + '" (', "    displayName = " + str(m.name), ")", "{", "    token outputs:surface.connect = <" + S + "/Surface.outputs:surface>", '    def Shader "Surface"', "    {", '        uniform token info:id = "UsdPreviewSurface"');
  const g = m.glow == null ? 1 : m.glow, em = m.emissive || [0, 0, 0];
  for (const s of [conn("diffuseColor", "color3f", "base", "rgb", tup(m.base)), conn("roughness", "float", "rough", "r", num(m.rough)), conn("metallic", "float", "metal", "r", num(m.metal)), conn("emissiveColor", "color3f", "emissive", "rgb", tup(em.map((v) => v * g))),
    "float inputs:clearcoat = " + num(m.coat || 0), "float inputs:clearcoatRoughness = " + num(m.coatRough || 0.04), "float inputs:ior = " + num(m.ior || 1.5), ...(m.cut && k.base != null ? ["float inputs:opacity.connect = <" + S + "/baseMap.outputs:a>", "float inputs:opacityThreshold = " + num(m.cut)] : ["float inputs:opacity = " + num(m.opacity == null ? 1 : m.opacity)])].concat(k.normal != null ? [conn("normal", "normal3f", "normal", "rgb")] : [])) L.push("        " + s);
  L.push("        token outputs:surface", "    }");
  if (Object.values(k).some((v) => v != null)) L.push('    def Shader "UV"', "    {", '        uniform token info:id = "UsdPrimvarReader_float2"', '        string inputs:varname = "st"', "        float2 outputs:result", "    }");
  const tile = m.reliefTile > 1 && k.normal != null; if (tile) L.push('    def Shader "Relief"', "    {", '        uniform token info:id = "UsdTransform2d"', "        float2 inputs:in.connect = <" + S + "/UV.outputs:result>", "        float2 inputs:scale = " + tup([m.reliefTile, m.reliefTile]), "        float2 outputs:result", "    }");
  for (const map in k) { if (k[map] == null) continue; const n = map === "normal", e = map === "emissive";
    L.push('    def Shader "' + map + 'Map"', "    {", '        uniform token info:id = "UsdUVTexture"', "        asset inputs:file = @" + dir + pics[k[map]].name + "@", '        token inputs:sourceColorSpace = "' + (pics[k[map]].srgb ? "sRGB" : "raw") + '"', "        float2 inputs:st.connect = <" + S + (n && tile ? "/Relief" : "/UV") + ".outputs:result>",
      '        token inputs:wrapS = "repeat"', '        token inputs:wrapT = "repeat"');
    if (n) L.push("        float4 inputs:bias = (-1, -1, -1, 0)", "        float4 inputs:scale = (2, 2, 2, 1)"); if (e && g !== 1) L.push("        float4 inputs:scale = " + tup([g, g, g, 1]));
    if (map === "base" && m.cut) L.push("        float outputs:a"); L.push(map === "rough" || map === "metal" ? "        float outputs:r" : "        float3 outputs:rgb", "    }"); }
  L.push("}"); return L;
}
// lamp brightness: Pixel Scape's lamps have a strength in a direction (candela-like); USD wants the glow of their surface
function light(l, id) {
  const col = "color3f inputs:color = " + tup(l.color), sh = l.shadow === false ? ["bool inputs:shadow:enable = 0"] : [], L = [], api = (l.kind === "Spot" ? ['"ShapingAPI"'] : []).concat(l.shadow === false ? ['"ShadowAPI"'] : []);
  const def = (type, lines) => { L.push("def " + type + ' "' + id + '" (', "    displayName = " + str(l.name)); if (api.length) L.push("    prepend apiSchemas = [" + api.join(", ") + "]"); L.push(")", "{"); for (const s of lines.concat(col, sh, place(l))) L.push("    " + s); L.push("}"); return L; };
  if (l.kind === "Sun") return def("DistantLight", ["float inputs:angle = " + num(l.angle || 0), "float inputs:intensity = " + num(l.power), "bool inputs:normalize = 1"]);
  if (l.kind === "Area") return def("RectLight", ["float inputs:width = " + num(l.w), "float inputs:height = " + num(l.h), "float inputs:intensity = " + num(l.power / (l.w * l.h))]);
  const r = Math.max(0.005, l.radius || 0.1), S = ["float inputs:radius = " + num(r), "float inputs:intensity = " + num(l.power / (Math.PI * r * r))];
  return def("SphereLight", l.kind === "Spot" ? S.concat("float inputs:shaping:cone:angle = " + num(l.angle / 2), "float inputs:shaping:cone:softness = " + num(l.soft || 0)) : S);
}
/* scene -> the .usda text. opt.dir = where the pictures are, relative to the file (default "textures/") */
function usda(sc, opt) {
  const dir = opt && opt.dir != null ? opt.dir : "textures/", used = new Set(["Camera", "Sky", "Materials"]), root = ident(X.unique(sc.name || "Scene", new Set(), true)), out = [], add = (L, pad) => { for (const s of L) out.push(s ? pad + s : s); };
  const mats = sc.materials.map(((u) => (m) => X.unique(m.name, u, true))(new Set())), M = "/" + root + "/Materials";
  out.push("#usda 1.0", "(", "    defaultPrim = " + str(root), "    metersPerUnit = 1", '    upAxis = "Y"', "    doc = " + str(sc.app || "Pixel Scape"), ...(sc.frames ? ["    startTimeCode = 0", "    endTimeCode = " + (sc.frames - 1), "    timeCodesPerSecond = " + num(sc.fps), "    framesPerSecond = " + num(sc.fps)] : []), ")", "", 'def Xform "' + root + '" (', '    kind = "assembly"', "    displayName = " + str(sc.name || "Scene"), ")", "{");
  for (const m of sc.meshes) {
    const id = X.unique(m.name, used, true), nP = X.perPoint(m.index, m.points, m.normals, 3), uP = m.uvs && X.perPoint(m.index, m.points, m.uvs, 2), L = [];
    L.push('def Mesh "' + id + '" (', "    displayName = " + str(m.name), '    prepend apiSchemas = ["MaterialBindingAPI"]', ")", "{", "    uniform bool doubleSided = 1", "    float3[] extent = " + box(m.points), "    int[] faceVertexCounts = [" + new Array(m.index.length / 3).fill(3).join(",") + "]", "    int[] faceVertexIndices = [" + m.index.join(",") + "]",
      "    normal3f[] normals = " + tuples(nP || m.normals, 3) + " (", '        interpolation = "' + (nP ? "vertex" : "faceVarying") + '"', "    )", "    point3f[] points = " + tuples(m.points, 3));
    if (m.uvs) L.push("    texCoord2f[] primvars:st = " + tuples(uP || m.uvs, 2) + " (", '        interpolation = "' + (uP ? "vertex" : "faceVarying") + '"', "    )");
    if (m.mat != null) L.push("    rel material:binding = <" + M + "/" + mats[m.mat] + ">");
    L.push('    uniform token subdivisionScheme = "none"'); for (const s of place(m)) L.push("    " + s); L.push("}"); add(L, "    ");
  }
  for (const l of sc.lights || []) add(light(l, X.unique(l.name, used, true)), "    ");
  if (sc.sky) add(['def DomeLight "Sky"', "{", "    float inputs:intensity = " + num(sc.sky.power == null ? 1 : sc.sky.power), "    asset inputs:texture:file = @" + dir + sc.pictures[sc.sky.picture].name + "@", '    token inputs:texture:format = "latlong"', "}"], "    ");
  if (sc.camera) { const c = sc.camera, U = 0.01;   // lens and film sizes are in tenths of a scene unit: 1 mm = 0.01 when the unit is a metre
    add(['def Camera "Camera"', "{", "    float2 clippingRange = " + tup([c.near, c.far]), "    float focalLength" + val(c, "mm", 1, (v) => num(v[0] * U), num(c.mm * U)), "    float horizontalAperture = " + num(c.filmW * U), "    float verticalAperture = " + num(c.filmH * U), "    float focusDistance" + val(c, "focus", 1, (v) => num(v[0]), num(c.focus || 0)), "    float fStop = " + num(c.fStop || 0), '    token projection = "perspective"'].concat(place(c).map((s) => "    " + s), "}"), "    "); }
  if (sc.materials.length) { add(['def Scope "Materials"', "{"], "    "); sc.materials.forEach((m, i) => add(material(m, mats[i], M, sc.pictures, dir), "        ")); add(["}"], "    "); }
  out.push("}", ""); return out.join("\n");
}
// .usdz: a zip with nothing compressed, the scene first, and every file starting on a 64-byte step
function zip64(files) {
  const parts = [], dir = []; let pos = 0, dirN = 0; const put = (u) => { parts.push(u); pos += u.length; };
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), crc = X.crc32(f.bytes), at = pos; let pad = (64 - ((at + 30 + name.length) % 64)) % 64; if (pad && pad < 4) pad += 64;
    const head = (sig, n) => { const u = new Uint8Array(n), d = new DataView(u.buffer), c = n === 46 ? 2 : 0; d.setUint32(0, sig, true); if (c) d.setUint16(4, 20, true); d.setUint16(4 + c, 20, true); d.setUint16(6 + c, 0x800, true); d.setUint16(12 + c, 0x21, true); d.setUint32(14 + c, crc, true); d.setUint32(18 + c, f.bytes.length, true); d.setUint32(22 + c, f.bytes.length, true); d.setUint16(26 + c, name.length, true); return [u, d]; };
    const [h, hd] = head(0x04034b50, 30); hd.setUint16(28, pad, true); put(h); put(name); if (pad) { const e = new Uint8Array(pad), ed = new DataView(e.buffer); ed.setUint16(0, 0x1986, true); ed.setUint16(2, pad - 4, true); put(e); } put(f.bytes);
    const [c, cd] = head(0x02014b50, 46); cd.setUint32(42, at, true); dir.push(c, name); dirN += 46 + name.length;
  }
  const end = new Uint8Array(22), e = new DataView(end.buffer); if (pos + dirN > 0xffffffff) throw new Error("This scene is too large for one .usdz file (4 GB). Save it as .usda instead.");
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dirN, true); e.setUint32(16, pos, true); dir.forEach(put); put(end);
  const out = new Uint8Array(pos); let p = 0; for (const u of parts) { out.set(u, p); p += u.length; } return out;
}
function usdz(sc) { return zip64([{ name: "scene.usda", bytes: new TextEncoder().encode(usda(sc)) }].concat(sc.pictures.map((p) => ({ name: "textures/" + p.name, bytes: p.bytes })))); }
module.exports = { usda, usdz, zip64 };
