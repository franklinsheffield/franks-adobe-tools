import zlib from "node:zlib";
import { samplePip, PAGE } from "../src/sample.js";
import { fillPolygon, smoothClosed } from "../src/mask.js";
import { inflateCharacter } from "../src/inflate.js";
import { buildRig, skinWeights } from "../src/rig.js";

export function png(rgba, w, h) {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

export function pip() {
  const c = samplePip();
  const parts = c.parts.map((p) => ({ mask: fillPolygon(smoothClosed(p.outline), PAGE.w, PAGE.h), layer: p.layer, kind: p.kind, name: p.name, color: p.color }));
  const mesh = inflateCharacter(parts);
  const rig = buildRig(parts, mesh.frame, mesh.info);
  const skin = skinWeights(mesh, rig);
  // flat-colour atlas: front | back
  const W = mesh.frame.texW, H = mesh.frame.texH, rgba = new Uint8Array(W * H * 4);
  parts.forEach((p) => { const c = p.color.match(/\w\w/g).map((x) => parseInt(x, 16)); for (let i = 0; i < p.mask.data.length; i++) if (p.mask.data[i]) { const x = i % PAGE.w, y = (i / PAGE.w) | 0; for (const xx of [x, 2 * PAGE.w - 1 - x]) rgba.set([...c, 255], (y * W + xx) * 4); } });
  return { parts, mesh, rig, skin, texture: png(rgba, W, H) };
}
