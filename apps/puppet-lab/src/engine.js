// Draws a puppet with WebGL2 on a transparent canvas: each layer is a picture on a bendable grid.
import { warp, bend, grid } from "./warp.js";
import { local, alphaOf } from "./animator.js";

const VS = `#version 300 es
in vec2 p; in vec2 uv; uniform vec4 view; out vec2 v;
void main() { v = uv; vec2 q = p * view.xy + view.zw; gl_Position = vec4(q.x, -q.y, 0., 1.); }`;
const FS = `#version 300 es
precision mediump float; in vec2 v; uniform sampler2D tex; uniform float alpha, cut; out vec4 o;
void main() { vec4 c = texture(tex, v); if (c.a < cut) discard; o = c * alpha; }`;

/** Posed positions of every grid point of a layer. */
export function pose(rig, L, F, pts, out) {
  const s = L.spring && rig.springs.find((q) => q.id === L.spring), a = s ? F.springs[s.id] : 0;
  for (let i = 0; i < pts.length; i += 2) {
    let q = local(L, rig, F, pts[i], pts[i + 1]); if (s) q = bend(s, a, q[0], q[1]);
    q = warp(rig, L, F.body, q[0], q[1]); out[i] = q[0]; out[i + 1] = q[1];
  }
  return out;
}

export async function loadPuppet(base) {
  const get = async (file) => { const r = await fetch(base + file); if (!r.ok) throw new Error(`${file} is missing`); return r; };
  const rig = await (await get("puppet.json")).json();
  const images = await Promise.all(rig.layers.map(async (L) => createImageBitmap(await (await get(L.file)).blob(), { premultiplyAlpha: "premultiply" })));
  return { rig, images };
}

export class PuppetView {
  constructor(canvas, puppet) {
    this.canvas = canvas; this.layers = [];
    const gl = this.gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, stencil: true, preserveDrawingBuffer: false });
    if (!gl) throw new Error("This browser has no WebGL2");
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const P = this.prog = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(P, 0, "p"); gl.bindAttribLocation(P, 1, "uv"); gl.linkProgram(P); gl.useProgram(P);
    this.u = Object.fromEntries(["view", "alpha", "cut"].map((n) => [n, gl.getUniformLocation(P, n)]));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    this.load(puppet);
  }
  /** Change to another puppet on the same canvas. */
  load({ rig, images }) {
    const gl = this.gl; this.rig = rig;
    for (const l of this.layers) { for (const b of l.bufs) gl.deleteBuffer(b); gl.deleteTexture(l.tex); gl.deleteVertexArray(l.vao); }
    this.layers = rig.layers.map((L, i) => {
      const g = grid(L.box, L.cell || rig.cell || 12), vao = gl.createVertexArray(), pos = gl.createBuffer(), uv = gl.createBuffer(), idx = gl.createBuffer(), tex = gl.createTexture();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, pos); gl.bufferData(gl.ARRAY_BUFFER, g.pts, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, uv); gl.bufferData(gl.ARRAY_BUFFER, g.uv, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, images[i]); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return { L, g, vao, pos, tex, bufs: [pos, uv, idx], out: new Float32Array(g.pts.length) };
    });
    this.byId = Object.fromEntries(this.layers.map((l) => [l.L.id, l]));
  }
  #paint(l) { const gl = this.gl; gl.bindVertexArray(l.vao); gl.bindTexture(gl.TEXTURE_2D, l.tex); gl.drawElements(gl.TRIANGLES, l.g.idx.length, gl.UNSIGNED_SHORT, 0); }
  /** F = Animator.step(...). The figure is fitted into the canvas with a margin for movement. */
  draw(F) {
    const gl = this.gl, { width: w, height: h } = this.canvas, [vx, vy, vw, vh] = this.rig.frame, s = Math.min(w / vw, h / vh);
    gl.viewport(0, 0, w, h); gl.uniform4f(this.u.view, (2 * s) / w, (2 * s) / h, -(2 * s * (vx + vw / 2)) / w, 1 - (2 * s * (vy + vh)) / h); // centred, standing on the bottom edge
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    for (const l of this.layers) { pose(this.rig, l.L, F, l.g.pts, l.out); gl.bindBuffer(gl.ARRAY_BUFFER, l.pos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.out); }
    let clip = null;
    for (const l of this.layers) {
      if (l.L.maskOnly) continue;
      const a = alphaOf(l.L, F); if (a <= 0.002) continue;
      if ((l.L.clip || null) !== clip) {
        clip = l.L.clip || null;
        if (clip) { // stamp the clip layer's shape into the stencil, then draw only inside it
          gl.enable(gl.STENCIL_TEST); gl.clear(gl.STENCIL_BUFFER_BIT); gl.colorMask(false, false, false, false);
          gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.uniform1f(this.u.cut, 0.5); gl.uniform1f(this.u.alpha, 1); this.#paint(this.byId[clip]);
          gl.colorMask(true, true, true, true); gl.stencilFunc(gl.EQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.uniform1f(this.u.cut, 0);
        } else gl.disable(gl.STENCIL_TEST);
      }
      gl.uniform1f(this.u.alpha, a); this.#paint(l);
    }
    gl.disable(gl.STENCIL_TEST);
  }
}
