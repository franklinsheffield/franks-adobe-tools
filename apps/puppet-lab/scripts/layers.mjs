// Shared by the puppet-drawing scripts: SVG layers in, puppets/<id>/ out (one cropped PNG per layer, puppet.json, thumb.png).
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import { Resvg } from "@resvg/resvg-js";

const PX = 3;
/** The markup of the first <g class="cls ..."> in an SVG string, nested groups included. */
export function group(svg, cls) {
  const start = svg.search(new RegExp(`<g class="([^"]*\\s)?${cls}["\\s]`)); if (start < 0) throw new Error("no group " + cls);
  let n = 0; for (const m of svg.slice(start).matchAll(/<g[\s>]|<\/g>/g)) { n += m[0] === "</g>" ? -1 : 1; if (!n) return svg.slice(start, start + m.index + 4); }
}
/** The same SVG string without those groups. */
export const without = (svg, ...cls) => cls.reduce((s, c) => { try { return s.replace(group(s, c), ""); } catch { return s; } }, svg);

/** RGBA (premultiplied) -> PNG bytes. */
function png(px, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = y * (w * 4 + 1) + 1 + x * 4, a = px[i + 3]; for (let c = 0; c < 3; c++) raw[o + c] = a ? Math.min(255, Math.round((px[i + c] * 255) / a)) : 0; raw[o + 3] = a; }
  const part = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(raw, { level: 9 })), part("IEND", Buffer.alloc(0))]);
}

/** layers: [[id, options, svg body], ...] back to front; defs: shared SVG defs; view: the area to draw in; rig: everything else in puppet.json. */
export function makePuppet(id, { defs = "", layers: list, view = [-20, -10, 440, 420], rig }) {
  const out = new URL(`../puppets/${id}/`, import.meta.url); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const svg = ([x, y, w, h], body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">${defs}${body}</svg>`;
  const [VX, VY, VW, VH] = view, sum = new Float32Array(VW * VH * 4), alpha = {};
  const layers = list.map(([name, opts, body]) => {
    const r = new Resvg(svg(view, body)).render(), px = r.pixels; let a = 1e9, b = 1e9, c = -1, d = -1;
    for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) if (px[(y * r.width + x) * 4 + 3] > 1) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    if (c < 0) throw new Error(`${id}: ${name} is empty`);
    alpha[name] = px;
    if (opts.moves?.part !== "mouth" && !opts.maskOnly) { // the resting picture, for the thumbnail
      const clip = opts.clip && alpha[opts.clip], k = (opts.opacity ?? 1) * (opts.glow ? opts.glow[0] : 1);
      for (let i = 0; i < sum.length; i += 4) { if (clip && clip[i + 3] < 128) continue; const t = 1 - (px[i + 3] / 255) * k; for (let j = 0; j < 4; j++) sum[i + j] = sum[i + j] * t + px[i + j] * k; }
    }
    const box = [VX + a - 2, VY + b - 2, c - a + 5, d - b + 5];
    writeFileSync(new URL(name + ".png", out), new Resvg(svg(box, body), { fitTo: { mode: "zoom", value: PX } }).render().asPng());
    return { id: name, file: name + ".png", box, ...opts };
  });
  writeFileSync(new URL("puppet.json", out), JSON.stringify({ format: "puppet-lab/1", ...rig, layers }, null, 1).replace(/\[\s+([-\d.,\s]+?)\s+\]/g, (m, n) => "[" + n.replace(/\s+/g, " ") + "]") + "\n");
  const S = 2, w = VW / S, h = VH / S, small = new Uint8Array(w * h * 4); // half size, averaged
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let j = 0; j < 4; j++) { let v = 0; for (let q = 0; q < S; q++) for (let p = 0; p < S; p++) v += sum[((y * S + q) * VW + x * S + p) * 4 + j]; small[(y * w + x) * 4 + j] = Math.min(255, Math.round(v / (S * S))); }
  writeFileSync(new URL("thumb.png", out), png(small, w, h));
  console.log(`${id}: ${layers.length} layers`);
}
