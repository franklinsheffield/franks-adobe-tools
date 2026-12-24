// Pixel Scape: snow that has settled. scene.snowOn 0..100 = how much lies. It covers what faces up, in patches first and closed later,
// the same in the live view, GPU renders and Cinema: all three run SNOW below with a place and a surface direction in the world.
import * as THREE from "three";

// how much of this spot is snow, 0..1. Patches follow the world, so they run on from the ground over a stone
export const SNOW = `float wbLieH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wbLieN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wbLieH(i), wbLieH(i + vec2(1.0, 0.0)), f.x), mix(wbLieH(i + vec2(0.0, 1.0)), wbLieH(i + vec2(1.0, 1.0)), f.x), f.y); }
float wbSnow(vec3 p, vec3 n, float k) { if (k <= 0.0) return 0.0; vec2 q = p.xz + p.y * 0.37; float b = wbLieN(q * 0.7) * 0.5 + wbLieN(q * 2.3 + 7.0) * 0.3 + wbLieN(q * 9.0 + 3.0) * 0.2, t = mix(1.28, 0.4, k); return smoothstep(t - 0.07, t + 0.07, n.y + (b - 0.5) * 0.55); }
const vec3 wbLieC = vec3(0.86, 0.89, 0.93);`;

// One value for every standard material. A plain object on purpose: three.js copies vectors into each material, but keeps this one shared.
// A World fills it in just before it is drawn and empties it again, so the Terrain Lab's own window stays free of snow
const AMOUNT = { x: 0, y: 0, z: 0, w: 0 }, U = THREE.ShaderLib.physical.uniforms, C = THREE.ShaderChunk;
U.wbLie = { value: AMOUNT };
C.lights_physical_pars_fragment += "\nuniform vec4 wbLie;\n" + SNOW;
C.lights_physical_fragment = `float wbLieS = 0.0;
#ifndef WB_BARE
  if (wbLie.x > 0.0) { wbLieS = wbSnow(cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, inverseTransformDirection(nonPerturbedNormal, viewMatrix), wbLie.x);
    diffuseColor.rgb = mix(diffuseColor.rgb, wbLieC, wbLieS); roughnessFactor = mix(roughnessFactor, 0.85, wbLieS); metalnessFactor *= 1.0 - wbLieS; totalEmissiveRadiance *= 1.0 - wbLieS; normal = normalize(mix(normal, nonPerturbedNormal, 0.7 * wbLieS)); }
#endif
` + C.lights_physical_fragment + "\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= 1.0 - wbLieS;\n#endif\n";
C.transmission_fragment = C.transmission_fragment.replace("material.transmission = transmission;", "material.transmission = transmission * (1.0 - wbLieS);");

export const lying = (sc) => Math.max(0, Math.min(1, ((sc && sc.snowOn) || 0) / 100));
export function settles(scene, amount) { scene.onBeforeRender = () => { AMOUNT.x = amount(); }; scene.onAfterRender = () => { AMOUNT.x = 0; }; }
export const bare = (m) => { m.defines = Object.assign({}, m.defines, { WB_BARE: "" }); return m; };   // water, and prints in the snow

// Cinema: put it on whatever a ray meets. Water (ior 1.33), clear liquid and glowing bulbs stay as they are. Call this before thinLeaves()
export function snowRays(material, k, leaves) {
  const spot = "scatterRec = bsdfSample( - ray.direction, surf );"; let f = material.fragmentShader; if (f.split(spot).length !== 2 || f.split("int getSurfaceRecord(").length !== 2) throw new Error("The path tracer has changed: no place for snow");
  f = f.replace("int getSurfaceRecord(", () => SNOW + "\n\tint getSurfaceRecord(").replace(spot, () => `if ( ! surf.volumeParticle && material.castShadow && abs( material.ior - 1.33 ) > 0.001 ) {
							float lie = wbSnow( ray.origin + ray.direction * surfaceHit.dist, surf.clearcoatNormal, ${k.toFixed(4)} );
							if ( lie > 0.0 ) {
								surf.color = mix( surf.color, wbLieC, lie ); surf.metalness *= 1.0 - lie; surf.transmission *= 1.0 - lie; surf.clearcoat *= 1.0 - lie; surf.emission *= 1.0 - lie;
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
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 wbLieP; varying vec3 wbLieD;").replace("#include <project_vertex>", "#include <project_vertex>\nwbLieP = (modelMatrix * vec4(transformed, 1.0)).xyz; wbLieD = transpose(inverse(mat3(modelMatrix))) * normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 wbLieP; varying vec3 wbLieD;\n" + SNOW).replace("#include <specularmap_fragment>", `vec3 wbLieU = normalize(wbLieD) * (gl_FrontFacing ? 1.0 : -1.0); diffuseColor.rgb = mix(diffuseColor.rgb, wbLieC, wbSnow(wbLieP, wbLieU, ${k.toFixed(4)}));\n#include <specularmap_fragment>`);
  };
  m.customProgramCacheKey = () => "settled " + k.toFixed(4); return m;
}
