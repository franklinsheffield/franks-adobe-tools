// Pixel Scape: snow that has settled. scene.snowOn 0..100 = how much lies. It covers what faces up, in patches first and closed later,
// the same in the live view, GPU renders and Cinema: all three run SNOW below with a place and a surface direction in the world.
import * as THREE from "three";

// how much of this spot is snow, 0..1. Patches follow the world, so they run on from the ground over a stone. An object that moves takes
// the patches along that fell on it where it stood first ("home"), and loses what it tips off
export const SNOW = `float wbLieH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wbLieN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wbLieH(i), wbLieH(i + vec2(1.0, 0.0)), f.x), mix(wbLieH(i + vec2(0.0, 1.0)), wbLieH(i + vec2(1.0, 1.0)), f.x), f.y); }
float wbSnow(vec3 p, vec3 n, float k) { if (k <= 0.0) return 0.0; vec2 q = p.xz + p.y * 0.37; float b = wbLieN(q * 0.7) * 0.5 + wbLieN(q * 2.3 + 7.0) * 0.3 + wbLieN(q * 9.0 + 3.0) * 0.2, t = mix(1.28, 0.4, k); return smoothstep(t - 0.07, t + 0.07, n.y + (b - 0.5) * 0.55); }
float wbSnowAt(vec3 p, vec3 n, mat4 home, float k) { vec3 h = normalize(mat3(home) * n); return wbSnow((home * vec4(p, 1.0)).xyz, vec3(0.0, min(n.y, h.y), 0.0), k); }
const vec3 wbLieC = vec3(0.86, 0.89, 0.93);`;

// One value for every standard material. A plain object on purpose: three.js copies vectors into each material, but keeps this one shared.
// A World fills it in just before it is drawn and empties it again, so the Terrain Lab's own window stays free of snow
const AMOUNT = { x: 0, y: 0, z: 0, w: 0 }, HERE = new THREE.Matrix4().elements, HOME = { elements: HERE }, U = THREE.ShaderLib.physical.uniforms, C = THREE.ShaderChunk;
U.wbLie = { value: AMOUNT }; U.wbHome = { value: HOME };
C.lights_physical_pars_fragment += "\nuniform vec4 wbLie; uniform mat4 wbHome;\n" + SNOW;
C.lights_physical_fragment = `float wbLieS = 0.0;
#ifndef WB_BARE
  if (wbLie.x > 0.0) { wbLieS = wbSnowAt(cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, inverseTransformDirection(nonPerturbedNormal, viewMatrix), wbHome, wbLie.x);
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
export const bare = (m) => { m.defines = Object.assign({}, m.defines, { WB_BARE: "" }); return m; };   // water, and prints in the snow

// Cinema: put it on whatever a ray meets. Water (ior 1.33), clear liquid and glowing bulbs stay as they are. Call this before thinLeaves()
export function snowRays(material, k, leaves) {   // always with a home for each thing: a film would otherwise build a second shader when something starts to move
  const spot = "scatterRec = bsdfSample( - ray.direction, surf );"; let f = material.fragmentShader; if (f.split(spot).length !== 2 || f.split("int getSurfaceRecord(").length !== 2) throw new Error("The path tracer has changed: no place for snow");
  f = f.replace("int getSurfaceRecord(", () => SNOW + "\nuniform sampler2D wbHomes; mat4 wbHomeOf(uint i) { int y = int(i); return transpose(mat4(texelFetch(wbHomes, ivec2(0, y), 0), texelFetch(wbHomes, ivec2(1, y), 0), texelFetch(wbHomes, ivec2(2, y), 0), vec4(0.0, 0.0, 0.0, 1.0))); }" + "\n\tint getSurfaceRecord(").replace(spot, () => `if ( ! surf.volumeParticle && material.castShadow && abs( material.ior - 1.33 ) > 0.001 ) {
							float lie = wbSnowAt( ray.origin + ray.direction * surfaceHit.dist, surf.clearcoatNormal, wbHomeOf( materialIndex ), ${k.toFixed(4)} );
							if ( lie > 0.0 ) {
								surf.color = mix( surf.color, wbLieC, lie ); surf.metalness *= 1.0 - lie; surf.transmission *= 1.0 - lie; surf.clearcoat *= 1.0 - lie; surf.emission *= 1.0 - lie;
								surf.roughness = mix( surf.roughness, 0.72, lie ); surf.filteredRoughness = max( surf.filteredRoughness, surf.roughness );${leaves ? " if ( lie > 0.5 ) leafHit = 0.0;" : ""}
								surf.normal = normalize( mix( surf.normal, surf.clearcoatNormal, 0.7 * lie ) ); surf.normalBasis = getBasisFromNormal( surf.normal ); surf.normalInvBasis = inverse( surf.normalBasis );
							}
						}
						${spot}`);
  material.uniforms.wbHomes = { value: null }; material.fragmentShader = f; material.needsUpdate = true;
}
// one row for each material of the traced scene: every object there has its own
export function snowHomes(material, materials) {
  const d = new Float32Array(materials.length * 12), I = new THREE.Matrix4(); materials.forEach((m, i) => { const e = (m.wbHome || I).elements; for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) d[i * 12 + y * 4 + x] = e[x * 4 + y]; });
  const t = new THREE.DataTexture(d, 3, materials.length, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; material.uniforms.wbHomes.value = t;
}
// the plain colours the noise filter works with
export function snowColours(m, k, home) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wbHome = { value: home || new THREE.Matrix4() };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 wbLieP; varying vec3 wbLieD;").replace("#include <project_vertex>", "#include <project_vertex>\nwbLieP = (modelMatrix * vec4(transformed, 1.0)).xyz; wbLieD = transpose(inverse(mat3(modelMatrix))) * normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 wbLieP; varying vec3 wbLieD; uniform mat4 wbHome;\n" + SNOW).replace("#include <specularmap_fragment>", `vec3 wbLieU = normalize(wbLieD) * (gl_FrontFacing ? 1.0 : -1.0); diffuseColor.rgb = mix(diffuseColor.rgb, wbLieC, wbSnowAt(wbLieP, wbLieU, wbHome, ${k.toFixed(4)}));\n#include <specularmap_fragment>`);
  };
  m.customProgramCacheKey = () => "settled " + k.toFixed(4); return m;
}
