// Draws the Oracle (Science is Magic's host) as separate layers: puppets/oracle/*.png + puppet.json.
// The art comes from apps/oracle-discord (figure.js, monocle.js), so she stays on brand. New here: a mouth (no host has
// one in the Houses), eyelids for blinking, and hidden parts behind the hood so a head turn never shows a hole.
// Run: npm run make-oracle
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { figureSvg, PAL as P } from "../../oracle-discord/src/oracle/figure.js";
import { monocleSvg } from "../../oracle-discord/src/oracle/monocle.js";

const out = new URL("../puppets/oracle/", import.meta.url), PX = 3, VIEW = [-20, -10, 440, 420];
const fig = figureSvg({ id: "o" }), DEFS = fig.slice(0, fig.indexOf("</defs>") + 7);
/** The markup of the first <g class="cls ..."> in an SVG string, nested groups included. */
function group(svg, cls) {
  const start = svg.search(new RegExp(`<g class="${cls}["\\s]`)); if (start < 0) throw new Error("no group " + cls);
  let n = 0; for (const m of svg.slice(start).matchAll(/<g[\s>]|<\/g>/g)) { n += m[0] === "</g>" ? -1 : 1; if (!n) return svg.slice(start, start + m.index + 4); }
}
const EYE_K = 0.88, eye = (s) => `<g transform="translate(200 138) scale(${EYE_K}) translate(-200 -138)">${s}</g>`; // a little smaller and higher, to make room for the mouth
const mono = monocleSvg("oracle", { id: "o" }), monoDefs = mono.slice(mono.indexOf("<defs>"), mono.indexOf("</defs>") + 7);
const lens = group(mono, "mn-lens").replace('class="mn-fog"', 'class="mn-fog" display="none"');

const HOOD = "M200 14 C214 60 252 150 290 236 C316 296 340 348 368 400 L32 400 C60 348 84 296 110 236 C148 150 186 60 200 14Z";
const OPEN = "M200 66 L282 238 Q200 222 118 238 Z", ALMOND = "M160 152 Q200 124 240 152 Q200 177 160 152Z";
const MOUTH = "M174 206 Q187 201.5 200 204 Q213 201.5 226 206 Q219 227 200 227 Q181 227 174 206Z";
const lids = `<linearGradient id="lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d4fc4"/><stop offset="1" stop-color="#c9a2f5"/></linearGradient>
<radialGradient id="maw" cx="50%" cy="85%" r="75%"><stop offset="0" stop-color="#8a1560"/><stop offset=".6" stop-color="#3d0830"/><stop offset="1" stop-color="#160312"/></radialGradient><clipPath id="mouthclip"><path d="${MOUTH}"/></clipPath>`;

// back to front. depth / bulge: how far a part stands out (drawing units); follow 0 = ignores the head.
const robe = { depth: 0, bulge: 46 }, face = { depth: 0, bulge: 42 }, eyes = { depth: 38, bulge: 8 };
const LAYERS = [
  ["mist-back", { follow: 0, moves: { part: "float", x: 7, y: 2, rate: 0.5 } }, `<g filter="url(#o-soft)"><ellipse cx="110" cy="388" rx="112" ry="22" fill="url(#o-mist)"/><ellipse cx="290" cy="390" rx="112" ry="20" fill="url(#o-mist)"/></g>`],
  ["inside", robe, `<path d="${OPEN}" fill="#050208" stroke="#050208" stroke-width="5"/>`],
  ["face", { ...face, clip: "inside" }, `<rect x="96" y="46" width="208" height="204" fill="url(#o-face)"/><rect x="96" y="46" width="208" height="204" fill="url(#o-brick)"/><path d="M150 60 L200 220 L120 230Z" fill="#fff" opacity=".07"/>`],
  ["shade", { ...robe, clip: "inside" }, `<rect x="104" y="54" width="192" height="200" fill="url(#o-shade)" opacity=".85"/><path d="M200 66 L282 238" stroke="#050208" stroke-width="12" opacity=".5" filter="url(#o-glow)"/><path d="M200 66 L118 238" stroke="#050208" stroke-width="12" opacity=".5" filter="url(#o-glow)"/><ellipse cx="200" cy="240" rx="82" ry="9" fill="#050208" opacity=".8" filter="url(#o-glow)"/>`],
  ["mouth", { depth: 26, bulge: 12, clip: "inside", moves: { part: "mouth" } }, `<path d="${MOUTH}" fill="url(#maw)"/><g clip-path="url(#mouthclip)"><path d="M176 205 Q200 214 224 205 L224 200 L176 200Z" fill="#FFF6EA"/><ellipse cx="200" cy="228" rx="14" ry="8" fill="${P.pink}" opacity=".85"/></g><path d="${MOUTH}" fill="none" stroke="${P.light}" stroke-width="2.8" stroke-linejoin="round"/>`],
  ["mouth-line", { depth: 26, bulge: 12, clip: "inside", moves: { part: "mouthLine" } }, `<path d="M176 206 Q188 203 200 205 Q212 203 224 206" fill="none" stroke="#1a0b06" stroke-width="5.4" stroke-linecap="round"/><path d="M176 206 Q188 203 200 205 Q212 203 224 206" fill="none" stroke="${P.light}" stroke-width="2.6" stroke-linecap="round"/>`],
  ["robe", { ...robe, spring: "tip", cell: 4 }, `<path fill-rule="evenodd" d="${HOOD} ${OPEN}" fill="url(#o-hood)"/><path fill-rule="evenodd" clip-path="url(#robeclip)" d="M200 14 C186 60 148 150 110 236 C84 296 60 348 32 400 L120 400 C130 330 150 250 200 14Z" fill="url(#o-hoodL)"/>
    <path d="${HOOD}" fill="none" stroke="${P.gold}" stroke-width="3" stroke-linejoin="round"/><path d="M130 248 C108 300 92 352 80 400 M270 248 C292 300 308 352 320 400" fill="none" stroke="${P.gold}" stroke-width="2.2" opacity=".85"/><path d="M118 238 C150 272 250 272 282 238" fill="none" stroke="${P.gold}" stroke-width="2.2" opacity=".85"/><path d="${OPEN}" fill="none" stroke="#000" stroke-width="6" opacity=".75"/>`],
  ["eye-glow", { ...eyes, glow: [0.8, 1] }, eye(`<path d="M156 152 Q200 118 244 152 Q200 182 156 152Z" fill="${P.light}" opacity=".55" filter="url(#o-glow)"/>`)],
  ["eye-white", eyes, eye(`<path d="${ALMOND}" fill="#FFF6EA"/>`)],
  ["iris", { ...eyes, clip: "eye-white", moves: { part: "iris", x: 10, y: 5 } }, eye(`<circle cx="200" cy="152" r="14" fill="url(#o-iris)"/><ellipse cx="200" cy="152" rx="2.6" ry="10" fill="#2a0420"/><circle cx="195" cy="146" r="3.2" fill="#fff" opacity=".9"/>`)],
  ["lid-bottom", { ...eyes, clip: "eye-white", moves: { part: "lidBottom", y: 9.7 } }, eye(`<path d="M146 200 L146 176 Q200 158 254 176 L254 200Z" transform="translate(0 6)" fill="url(#lid)" stroke="#1a0b06" stroke-width="2.5"/>`)],
  ["lid-top", { ...eyes, clip: "eye-white", moves: { part: "lidTop", y: 20.5 } }, eye(`<path d="M142 90 L142 111 A58 27 0 0 0 258 111 L258 90Z" transform="translate(0 -1)" fill="url(#lid)" stroke="#1a0b06" stroke-width="3.4"/>`)],
  ["eye-rim", eyes, eye(`<path d="${ALMOND}" fill="none" stroke="${P.light}" stroke-width="3.2"/>`)],
  ["brow", { depth: 41, bulge: 8, moves: { part: "brow", y: 5 } }, eye(`<path d="M154 146 Q200 112 246 146" fill="none" stroke="#1a0b06" stroke-width="5" stroke-linecap="round"/>`)],
  ["monocle", { depth: 47, bulge: 6 }, eye(monoDefs + lens)],
  ["sleeves", { ...robe, bulge: 0 }, group(fig, "o-sleeves")],
  ["orb-glow", { follow: 0, glow: [0.6, 1.35], moves: { part: "pulse", cx: 200, cy: 304, grow: 0.16 } }, `<ellipse cx="200" cy="304" rx="70" ry="66" fill="${P.pink}" opacity=".45" filter="url(#o-soft)"/>`],
  ["orb", { follow: 0 }, `<path d="M168 352 L232 352 L244 372 L156 372Z" fill="url(#o-rod)" stroke="#7a4f12" stroke-width="1"/><rect x="150" y="370" width="100" height="10" rx="3" fill="#b8862a"/><ellipse cx="200" cy="352" rx="34" ry="6" fill="#7a4f12"/><circle cx="200" cy="304" r="48" fill="url(#o-orb)"/>`],
  ["swirl", { follow: 0, clip: "orb", moves: { part: "spin", cx: 200, cy: 304, rate: 0.35 } }, group(fig, "o-swirl") + group(fig, "o-swirl2")],
  ["orb-shine", { follow: 0, glow: [1, 1] }, `<circle cx="200" cy="304" r="48" fill="none" stroke="${P.light}" stroke-width="1.6" opacity=".8"/><ellipse cx="183" cy="284" rx="14" ry="8" fill="#fff" opacity=".45" transform="rotate(-25 183 284)"/><circle cx="221" cy="324" r="3" fill="#fff" opacity=".5"/>`],
  ["hand-left", { follow: 0, moves: { part: "float", x: 0.8, y: 1.8, rate: 1.3 } }, group(fig, "o-hand")],
  ["hand-right", { follow: 0, moves: { part: "float", x: -0.8, y: 1.8, rate: 1.3, phase: 1.1 } }, `<g transform="translate(400 0) scale(-1 1)">${group(fig, "o-hand").replace(/fill="#FADE8C" stroke="#7a4f12"/, `fill="${P.teal}" stroke="#7a4f12"`)}</g>`],
  ["chain", { depth: { x: [241, 294], z: [47, 4] }, bulge: 0, spring: "chain" }, `<g transform="translate(294 230) scale(1.12 1.08) translate(-294 -230)">${monoDefs}${group(mono, "mn-chain")}${group(mono, "mn-charm")}</g><circle cx="294" cy="230" r="3.6" fill="${P.gold}" stroke="#1a0b06"/>`],
  ["motes", { follow: 0, moves: { part: "float", x: 3, y: 5, rate: 0.7 } }, group(fig, "o-motes")],
  ["mist-front", { follow: 0, opacity: 0.8, moves: { part: "float", x: -8, y: 2, rate: 0.4 } }, `<g filter="url(#o-soft)"><ellipse cx="200" cy="384" rx="130" ry="17" fill="url(#o-mist)"/></g>`],
];

const svg = ([x, y, w, h], body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">${DEFS}<defs>${lids}<clipPath id="robeclip"><path clip-rule="evenodd" d="${HOOD} ${OPEN}"/></clipPath></defs>${body}</svg>`;
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const layers = LAYERS.map(([id, opts, body]) => {
  const r = new Resvg(svg(VIEW, body)).render(), px = r.pixels; let a = 1e9, b = 1e9, c = -1, d = -1;
  for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) if (px[(y * r.width + x) * 4 + 3] > 1) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  if (c < 0) throw new Error(id + " is empty");
  const box = [VIEW[0] + a - 2, VIEW[1] + b - 2, c - a + 5, d - b + 5];
  writeFileSync(new URL(id + ".png", out), new Resvg(svg(box, body), { fitTo: { mode: "zoom", value: PX } }).render().asPng());
  return { id, file: id + ".png", box, ...opts };
});
const rig = {
  format: "puppet-lab/1", name: "The Oracle", credit: "Science is Magic", frame: [-30, -30, 460, 430], cell: 6, floor: 400, lens: 520,
  head: { x: 200, y: 150, r: [[14, 8], [56, 15], [110, 36], [159, 56], [236, 92]] }, neck: [205, 312], pivot: [200, 262], shift: [26, 14], limits: { yaw: 34, pitch: 18, roll: 14 },
  eyes: [{ side: "both" }], mouth: { x: 200, y: 206, w: 52, smile: 5 },
  springs: [
    { id: "tip", x: 200, y: 84, dir: [0, -1], len: 70, stiff: 130, damp: 8, drag: 0.0011, max: 0.45 },
    { id: "chain", x: 262, y: 190, dir: [0, 1], len: 110, stiff: 60, damp: 3.2, drag: 0.0014, gravity: 0.6, max: 0.5 },
  ],
  layers,
};
writeFileSync(new URL("puppet.json", out), JSON.stringify(rig, null, 1).replace(/\[\s+([-\d.,\s]+?)\s+\]/g, (m, n) => "[" + n.replace(/\s+/g, " ") + "]") + "\n");
console.log(layers.length + " layers");
