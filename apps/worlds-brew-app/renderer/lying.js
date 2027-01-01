// Pixel Scape: snow that has settled. scene.snowOn 0..100 = how much lies. It covers what faces up, in patches first and closed later,
// the same in the live view, GPU renders and Cinema: all three run SNOW below with a place and a surface direction in the world.
import * as THREE from "three";

// how much of this spot is snow, 0..1. Patches follow the world, so they run on from the ground over a stone. An object that moves takes
// the patches along that fell on it where it stood first ("home"), and loses what it tips off
export const SNOW = `float wbLieH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wbLieN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wbLieH(i), wbLieH(i + vec2(1.0, 0.0)), f.x), mix(wbLieH(i + vec2(0.0, 1.0)), wbLieH(i + vec2(1.0, 1.0)), f.x), f.y); }
float wbSnow(vec3 p, vec3 n, float k) { if (k <= 0.0) return 0.0; vec2 q = p.xz + p.y * 0.37; float b = wbLieN(q * 0.7) * 0.5 + wbLieN(q * 2.3 + 7.0) * 0.3 + wbLieN(q * 9.0 + 3.0) * 0.2, t = mix(1.28, 0.4, k); return smoothstep(t - 0.07, t + 0.07, n.y + (b - 0.5) * 0.55); }
float wbSnowAt(vec3 p, vec3 n, mat4 home, float k) { vec3 h = normalize(mat3(home) * n); return wbSnow((home * vec4(p, 1.0)).xyz, vec3(0.0, min(n.y, h.y), 0.0), k); }
float wbSnowRest(vec3 p, vec3 n, vec3 up, mat4 home, float k) { return dot(up, up) < 0.25 ? 0.0 : wbSnow((home * vec4(p, 1.0)).xyz, vec3(0.0, min(n.y, normalize(transpose(inverse(mat3(home))) * up).y), 0.0), k); }
const vec3 wbLieC = vec3(0.86, 0.89, 0.93);`;

// One value for every standard material. A plain object on purpose: three.js copies vectors into each material, but keeps this one shared.
// A World fills it in just before it is drawn and empties it again, so the Terrain Lab's own window stays free of snow
const AMOUNT = { x: 0, y: 0, z: 0, w: 0 }, HERE = new THREE.Matrix4().elements, HOME = { elements: HERE }, U = THREE.ShaderLib.physical.uniforms, C = THREE.ShaderChunk;
U.wbLie = { value: AMOUNT }; U.wbHome = { value: HOME };
C.lights_physical_pars_fragment += "\nuniform vec4 wbLie; uniform mat4 wbHome;\n#ifdef WB_REST\n  varying vec3 vRestP; varying vec3 vRestN;\n#endif\n" + SNOW;
// What bends (a walking character, cloth, broken pieces) brings along where each of its points was when the snow fell: wbRestP, and which
// way it faced: wbRestN, all 0 = the inside of a broken thing, where none fell. wbHome then says how those points stood in the world
C.uv_pars_vertex += "\n#ifdef WB_REST\n  attribute vec3 wbRestP; attribute vec3 wbRestN; varying vec3 vRestP; varying vec3 vRestN;\n#endif\n";
C.uv_vertex += "\n#ifdef WB_REST\n  vRestP = wbRestP; vRestN = wbRestN;\n#endif\n";
C.lights_physical_fragment = `float wbLieS = 0.0;
#ifdef WB_PRINT
  diffuseColor.a *= 1.0 - wbSnowAt(cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, inverseTransformDirection(nonPerturbedNormal, viewMatrix), wbHome, wbLie.x);
#endif
#ifndef WB_BARE
  if (wbLie.x > 0.0) { vec3 wbLieU = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
    #ifdef WB_REST
      #ifdef DOUBLE_SIDED
        wbLieS = wbSnowRest(vRestP, wbLieU, vRestN * faceDirection, wbHome, wbLie.x);
      #else
        wbLieS = wbSnowRest(vRestP, wbLieU, vRestN, wbHome, wbLie.x);
      #endif
    #else
      wbLieS = wbSnowAt(cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, wbLieU, wbHome, wbLie.x);
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, wbLieC, wbLieS); roughnessFactor = mix(roughnessFactor, 0.85, wbLieS); metalnessFactor *= 1.0 - wbLieS; totalEmissiveRadiance *= 1.0 - wbLieS; normal = normalize(mix(normal, nonPerturbedNormal, 0.7 * wbLieS)); }
#endif
` + C.lights_physical_fragment + "\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= 1.0 - wbLieS;\n#endif\n";
C.transmission_fragment = C.transmission_fragment.replace("material.transmission = transmission;", "material.transmission = transmission * (1.0 - wbLieS);");

export const lying = (sc) => Math.max(0, Math.min(1, ((sc && sc.snowOn) || 0) / 100));
export function settles(scene, amount) { scene.onBeforeRender = () => { AMOUNT.x = amount(); }; scene.onAfterRender = () => { AMOUNT.x = 0; }; }
// home = the way from where a mesh is now to where it stood when the snow fell, or null when it has not moved
const goes = function () { HOME.elements = this.userData.wbHome ? this.userData.wbHome.elements : HERE; }, came = () => { HOME.elements = HERE; };
export function follow(mesh, home) { mesh.userData.wbHome = home; if (home) { mesh.onBeforeRender = goes; mesh.onAfterRender = came; } else if (mesh.onBeforeRender === goes) { delete mesh.onBeforeRender; delete mesh.onAfterRender; } }
export function homeOf(rest, now) { let same = true; for (let i = 0; i < 16 && same; i++) same = Math.abs(rest.elements[i] - now.elements[i]) < 1e-5; if (same || Math.abs(now.determinant()) < 1e-12) return null; return new THREE.Matrix4().copy(now).invert().premultiply(rest); }
// P, N: three numbers for each point of the shape, as it was when the snow fell. inner = pieces: 1 for each triangle that was inside
export function rest(geometry, P, N, inner) {
  if (inner) { N = N.slice(); for (let t = 0; t < inner.length; t++) if (inner[t]) N.fill(0, t * 9, t * 9 + 9); }
  geometry.setAttribute("wbRestP", new THREE.BufferAttribute(P, 3)); geometry.setAttribute("wbRestN", new THREE.BufferAttribute(N, 3));
}
export const rested = (mesh) => !!mesh.geometry.getAttribute("wbRestP");
export function bends(mesh) { const m = mesh.material, on = rested(mesh); if (!!(m.defines && "WB_REST" in m.defines) === on) return; m.defines = Object.assign({}, m.defines); if (on) m.defines.WB_REST = ""; else delete m.defines.WB_REST; m.needsUpdate = true; }
export const bare = (m) => { m.defines = Object.assign({}, m.defines, { WB_BARE: "" }); return m; };   // water, and what is snow already
export const soil = (m) => { bare(m).defines.WB_PRINT = ""; return m; };   // marks in the soil: only seen where no snow lies

// Cinema: put it on whatever a ray meets. Water (ior 1.33), clear liquid and glowing bulbs stay as they are. Call this before thinLeaves()
export function snowRays(material, k, leaves) {   // always with a home for each thing: a film would otherwise build a second shader when something starts to move
  const spot = "scatterRec = bsdfSample( - ray.direction, surf );"; let f = material.fragmentShader; if (f.split(spot).length !== 2 || f.split("int getSurfaceRecord(").length !== 2) throw new Error("The path tracer has changed: no place for snow");
  f = f.replace("int getSurfaceRecord(", () => SNOW + "\nuniform sampler2D wbHomes; vec4 wbHomeAt(int i) { int w = textureSize(wbHomes, 0).x; return texelFetch(wbHomes, ivec2(i % w, i / w), 0); } mat4 wbHomeOf(uint i) { int y = int(i) * 4; return transpose(mat4(wbHomeAt(y), wbHomeAt(y + 1), wbHomeAt(y + 2), vec4(0.0, 0.0, 0.0, 1.0))); } vec3 wbRestOf(float at, uvec3 f, vec3 b, int half_) { vec3 r = vec3(0.0); for (int c = 0; c < 3; c++) r += b[c] * wbHomeAt((int(f[c]) + int(at)) * 2 + half_).xyz; return r; }" + "\n\tint getSurfaceRecord(").replace(spot, () => `if ( ! surf.volumeParticle && material.castShadow && abs( material.ior - 1.33 ) > 0.001 ) {
							vec4 bent = wbHomeAt( int( materialIndex ) * 4 + 3 ); vec3 hitAt = ray.origin + ray.direction * surfaceHit.dist;
							float lie = bent.x > 0.5 ? wbSnowRest( wbRestOf( bent.y, surfaceHit.faceIndices.xyz, surfaceHit.barycoord, 0 ), surf.clearcoatNormal, wbRestOf( bent.y, surfaceHit.faceIndices.xyz, surfaceHit.barycoord, 1 ) * surfaceHit.side, wbHomeOf( materialIndex ), ${k.toFixed(4)} ) : wbSnowAt( hitAt, surf.clearcoatNormal, wbHomeOf( materialIndex ), ${k.toFixed(4)} );
							if ( lie > 0.0 ) {
								surf.color = mix( surf.color, wbLieC, lie ); surf.metalness *= 1.0 - lie; surf.transmission *= 1.0 - lie; surf.clearcoat *= 1.0 - lie; surf.emission *= 1.0 - lie;
								surf.roughness = mix( surf.roughness, 0.72, lie ); surf.filteredRoughness = max( surf.filteredRoughness, surf.roughness );${leaves ? " if ( lie > 0.5 ) leafHit = 0.0;" : ""}
								surf.normal = normalize( mix( surf.normal, surf.clearcoatNormal, 0.7 * lie ) ); surf.normalBasis = getBasisFromNormal( surf.normal ); surf.normalInvBasis = inverse( surf.normalBasis );
							}
						}
						${spot}`);
  material.uniforms.wbHomes = { value: null }; material.fragmentShader = f; material.needsUpdate = true;
}
// one texture for all of it, because graphics cards on a Mac take 16 at most and the path tracer needs the rest: first four numbers x 4 for each
// material of the traced scene (every object there has its own), then two for each point of what bends. meshes = in the order the path tracer joined them
export function snowHomes(material, materials, meshes) {
  const M = materials.length * 4, I = new THREE.Matrix4(), bent = []; let first = 0, total = M / 2; for (const q of meshes) { const n = q.geometry.getAttribute("position").count; if (rested(q)) { bent.push([q, total, first]); total += n; } first += n; }
  const w = Math.max(4, Math.ceil(Math.sqrt(total * 2))), h = Math.ceil(total * 2 / w), d = new Float32Array(w * h * 4); materials.forEach((m, i) => { const e = (m.wbHome || I).elements; for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) d[i * 16 + y * 4 + x] = e[x * 4 + y]; });
  for (const [q, at, was] of bent) { const P = q.geometry.getAttribute("wbRestP"), N = q.geometry.getAttribute("wbRestN"); d.set([1, at - was], materials.indexOf(q.material) * 16 + 12); for (let i = 0; i < P.count; i++) { const e = (at + i) * 8; d[e] = P.getX(i); d[e + 1] = P.getY(i); d[e + 2] = P.getZ(i); d[e + 4] = N.getX(i); d[e + 5] = N.getY(i); d[e + 6] = N.getZ(i); } }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; const U = material.uniforms.wbHomes; if (U.value) U.value.dispose(); U.value = t;
}
// the plain colours the noise filter works with
export function snowColours(m, k, home, bent) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wbHome = { value: home || new THREE.Matrix4() };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 wbLieP; varying vec3 wbLieD;" + (bent ? " attribute vec3 wbRestP; attribute vec3 wbRestN; varying vec3 vRestP; varying vec3 vRestN;" : "")).replace("#include <project_vertex>", "#include <project_vertex>\nwbLieP = (modelMatrix * vec4(transformed, 1.0)).xyz; wbLieD = transpose(inverse(mat3(modelMatrix))) * normal;" + (bent ? " vRestP = wbRestP; vRestN = wbRestN;" : ""));
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 wbLieP; varying vec3 wbLieD; uniform mat4 wbHome;\n" + (bent ? "varying vec3 vRestP; varying vec3 vRestN;\n" : "") + SNOW).replace("#include <specularmap_fragment>", `vec3 wbLieU = normalize(wbLieD) * (gl_FrontFacing ? 1.0 : -1.0); diffuseColor.rgb = mix(diffuseColor.rgb, wbLieC, ${bent ? "wbSnowRest(vRestP, wbLieU, vRestN * (gl_FrontFacing ? 1.0 : -1.0), wbHome" : "wbSnowAt(wbLieP, wbLieU, wbHome"}, ${k.toFixed(4)}));\n#include <specularmap_fragment>`);
  };
  m.customProgramCacheKey = () => "settled " + k.toFixed(4) + (bent ? " bent" : ""); return m;
}
