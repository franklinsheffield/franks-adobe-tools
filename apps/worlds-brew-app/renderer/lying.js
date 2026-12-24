// Pixel Scape: snow that has settled. scene.snowOn 0..100 = how much lies. It covers what faces up, in patches first and closed later,
// the same in the live view, GPU renders and Cinema: all three run SNOW below with a place and a surface direction in the world.
import * as THREE from "three";

// how much of this spot is snow, 0..1. Patches follow the world, so they run on from the ground over a stone
export const SNOW = `float wbH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wbN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wbH(i), wbH(i + vec2(1.0, 0.0)), f.x), mix(wbH(i + vec2(0.0, 1.0)), wbH(i + vec2(1.0, 1.0)), f.x), f.y); }
float wbSnow(vec3 p, vec3 n, float k) { if (k <= 0.0) return 0.0; vec2 q = p.xz + p.y * 0.37; float b = wbN(q * 0.7) * 0.5 + wbN(q * 2.3 + 7.0) * 0.3 + wbN(q * 9.0 + 3.0) * 0.2, t = mix(1.28, 0.4, k); return smoothstep(t - 0.07, t + 0.07, n.y + (b - 0.5) * 0.55); }
const vec3 wbWhite = vec3(0.86, 0.89, 0.93);`;

// One value for every standard material. A plain object on purpose: three.js copies vectors into each material, but keeps this one shared.
// A World fills it in just before it is drawn and empties it again, so the Terrain Lab's own window stays free of snow
const AMOUNT = { x: 0, y: 0, z: 0, w: 0 }, U = THREE.ShaderLib.physical.uniforms, C = THREE.ShaderChunk;
U.wbLie = { value: AMOUNT };
C.lights_physical_pars_fragment += "\nuniform vec4 wbLie;\n" + SNOW;
C.lights_physical_fragment = `float wbS = 0.0;
#ifndef WB_BARE
  if (wbLie.x > 0.0) { wbS = wbSnow(cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, inverseTransformDirection(nonPerturbedNormal, viewMatrix), wbLie.x);
    diffuseColor.rgb = mix(diffuseColor.rgb, wbWhite, wbS); roughnessFactor = mix(roughnessFactor, 0.85, wbS); metalnessFactor *= 1.0 - wbS; totalEmissiveRadiance *= 1.0 - wbS; normal = normalize(mix(normal, nonPerturbedNormal, 0.7 * wbS)); }
#endif
` + C.lights_physical_fragment + "\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= 1.0 - wbS;\n#endif\n";
C.transmission_fragment = C.transmission_fragment.replace("material.transmission = transmission;", "material.transmission = transmission * (1.0 - wbS);");

export const lying = (sc) => Math.max(0, Math.min(1, ((sc && sc.snowOn) || 0) / 100));
export function settles(scene, amount) { scene.onBeforeRender = () => { AMOUNT.x = amount(); }; scene.onAfterRender = () => { AMOUNT.x = 0; }; }
export const bare = (m) => { m.defines = Object.assign({}, m.defines, { WB_BARE: "" }); return m; };   // water, and prints in the snow

// Cinema: put it on whatever a ray meets. Water (ior 1.33), clear liquid and glowing bulbs stay as they are. Call this before thinLeaves()
export function snowRays(material, k, leaves) {
  const spot = "scatterRec = bsdfSample( - ray.direction, surf );"; let f = material.fragmentShader; if (f.split(spot).length !== 2 || f.split("int getSurfaceRecord(").length !== 2) throw new Error("The path tracer has changed: no place for snow");
  f = f.replace("int getSurfaceRecord(", () => SNOW + "\n\tint getSurfaceRecord(").replace(spot, () => `if ( ! surf.volumeParticle && material.castShadow && abs( material.ior - 1.33 ) > 0.001 ) {
							float lie = wbSnow( ray.origin + ray.direction * surfaceHit.dist, surf.clearcoatNormal, ${k.toFixed(4)} );
							if ( lie > 0.0 ) {
								surf.color = mix( surf.color, wbWhite, lie ); surf.metalness *= 1.0 - lie; surf.transmission *= 1.0 - lie; surf.clearcoat *= 1.0 - lie; surf.emission *= 1.0 - lie;
								surf.roughness = mix( surf.roughness, 0.72, lie ); surf.filteredRoughness = max( surf.filteredRoughness, surf.roughness );${leaves ? " if ( lie > 0.5 ) leafHit = 0.0;" : ""}
								surf.normal = normalize( mix( surf.normal, surf.clearcoatNormal, 0.7 * lie ) ); surf.normalBasis = getBasisFromNormal( surf.normal ); surf.normalInvBasis = inverse( surf.normalBasis );
							}
						}
						${spot}`);
  material.fragmentShader = f; material.needsUpdate = true;
}
// the plain colours the noise filter works with
export function snowColours(m, k) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 wbP; varying vec3 wbD;").replace("#include <project_vertex>", "#include <project_vertex>\nwbP = (modelMatrix * vec4(transformed, 1.0)).xyz; wbD = transpose(inverse(mat3(modelMatrix))) * normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 wbP; varying vec3 wbD;\n" + SNOW).replace("#include <specularmap_fragment>", `vec3 wbUp = normalize(wbD) * (gl_FrontFacing ? 1.0 : -1.0); diffuseColor.rgb = mix(diffuseColor.rgb, wbWhite, wbSnow(wbP, wbUp, ${k.toFixed(4)}));\n#include <specularmap_fragment>`);
  };
  m.customProgramCacheKey = () => "settled " + k.toFixed(4); return m;
}
