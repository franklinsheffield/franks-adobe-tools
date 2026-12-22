// Pixel Scape app: what an EXR render needs on top of the normal picture (studio formats).
//   linear   the light itself, before exposure limits and the film look: RGBA floats, top row first, bright spots above 1 kept
//   z        distance along the camera's view direction in metres (what compositing apps call Z); 1e10 = sky
//   cover    for every pixel the objects in it and how much of it they fill, so masks have smooth edges: { ranks, ids, amount }
import * as THREE from "three";
import { passBuffers } from "./gpurender.js";

export const RANKS = 4, SKY_Z = 1e10;
// a half-float picture on the graphics card -> floats, top row first
export function readLinear(r, rt, W, H) {
  const half = new Uint16Array(W * H * 4), out = new Float32Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, half);
  for (let y = 0; y < H; y++) { let s = (H - 1 - y) * W * 4, p = y * W * 4; for (let x = 0; x < W * 4; x++) out[p++] = THREE.DataUtils.fromHalfFloat(half[s++]); }
  for (let p = 0; p < out.length; p += 4) { for (let c = 0; c < 3; c++) if (!(out[p + c] >= 0)) out[p + c] = 0; out[p + 3] = 1; } return out;
}
const spot = (i) => [(0.5 + i * 0.7548776662) % 1 - 0.5, (0.5 + i * 0.5698402910) % 1 - 0.5];   // evenly spread places inside a pixel
// draw a live-view style scene to linear light, averaged over n slightly shifted shots
export function linearPicture(r, scene, camera, W, H, n) {
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }); let sum = null;
  try {
    r.setSize(W, H, false);
    for (let i = 0; i < n; i++) {
      const [x, y] = n > 1 ? spot(i) : [0, 0]; camera.setViewOffset(W, H, x, y, W, H); r.setRenderTarget(rt); r.clear(); r.render(scene, camera); r.setRenderTarget(null);
      const a = readLinear(r, rt, W, H); if (!sum) sum = a; else for (let p = 0; p < a.length; p++) sum[p] += a[p];
    }
  } finally { camera.clearViewOffset(); r.setRenderTarget(null); rt.dispose(); }
  if (n > 1) for (let p = 0; p < sum.length; p++) sum[p] /= n; return sum;
}
// ids in `cover`: 0.. = the scene's objects without lamps, in order, then ground, then water
export function studioPasses(r, world, data, camera, W, H, n) {
  if (W * H > 2.4e7) n = Math.min(n, 4);   // very large pictures: fewer shots, so it fits in memory
  const N = W * H, count = data.objs.filter((o) => o.type !== "light").length, ids = new Int16Array(N * RANKS).fill(-1), amount = new Float32Array(N * RANKS);
  const mid = passBuffers(r, world, data, camera, W, H), z = new Float32Array(N), t = Math.tan(camera.fov * Math.PI / 360);
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) { const a = ((x + 0.5) / W * 2 - 1) * t * camera.aspect, b = (1 - (y + 0.5) / H * 2) * t; z[p] = mid.depth[p] < 0 ? SKY_Z : mid.depth[p] / Math.sqrt(1 + a * a + b * b); }
  try {
    for (let i = 0; i < n; i++) {
      const [dx, dy] = spot(i); camera.setViewOffset(W, H, dx, dy, W, H); const f = passBuffers(r, world, data, camera, W, H).ids;
      for (let p = 0; p < N; p++) { let id = f[p]; if (id === -1) continue; if (id === -4) id = count; else if (id === -3) id = count + 1;
        for (let k = p * RANKS, e = k + RANKS; k < e; k++) { if (ids[k] === id) { amount[k] += 1 / n; break; } if (ids[k] < 0) { ids[k] = id; amount[k] = 1 / n; break; } } }
    }
  } finally { camera.clearViewOffset(); }
  for (let p = 0; p < N * RANKS; p += RANKS) for (let i = 1; i < RANKS && ids[p + i] >= 0; i++) for (let k = p + i; k > p && amount[k] > amount[k - 1]; k--) { const a = amount[k], b = ids[k]; amount[k] = amount[k - 1]; ids[k] = ids[k - 1]; amount[k - 1] = a; ids[k - 1] = b; }   // largest first
  return { z, cover: { ranks: RANKS, ids, amount, objects: count } };
}
