// Draws the four other Science is Magic hosts as layered puppets, from the same art their Houses use (apps/oracle-discord).
// Like the Oracle, each gets a mouth, eyelids and hidden parts behind the hood. Run: npm run make-hosts
import { group, without, makePuppet } from "./layers.mjs";
import { figureSvg, PAL as P } from "../../oracle-discord/src/oracle/figure.js";
import { monocleSvg } from "../../oracle-discord/src/oracle/monocle.js";
import { flaskSvg } from "../../oracle-discord/activity/src/hosts/alchemist-lab.js";
import { astrolabeSvg } from "../../oracle-discord/activity/src/hosts/observatory-dome.js";
import { bellJarSvg } from "../../oracle-discord/activity/src/hosts/parlour-room.js";
import { codexSvg } from "../../oracle-discord/activity/src/hosts/scriptorium-desk.js";

const HOOD = "M200 14 C214 60 252 150 290 236 C316 296 340 348 368 400 L32 400 C60 348 84 296 110 236 C148 150 186 60 200 14Z";
const OPEN = "M200 66 L282 238 Q200 222 118 238 Z", ALMOND = "M160 152 Q200 124 240 152 Q200 177 160 152Z";
const MOUTH = "M174 206 Q187 201.5 200 204 Q213 201.5 226 206 Q219 227 200 227 Q181 227 174 206Z", LINE = "M176 206 Q188 203 200 205 Q212 203 224 206";
const GEAR = Array.from({ length: 8 }, (_, i) => `<rect x="-2.4" y="-15" width="4.8" height="6" fill="#C88A3A" transform="rotate(${i * 45})"/>`).join("");
const star = (x, y, r, fill) => `<path d="M${x} ${y - r}L${x + r * 0.25} ${y - r * 0.25}L${x + r} ${y}L${x + r * 0.25} ${y + r * 0.25}L${x} ${y + r}L${x - r * 0.25} ${y + r * 0.25}L${x - r} ${y}L${x - r * 0.25} ${y - r * 0.25}Z" fill="${fill}"/>`;
const feather = (x, y, r, s = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0Q-8 -24 0 -46Q8 -24 0 0Z" fill="#F1E4C6" stroke="#4A3A2C" stroke-width=".8"/><path d="M0 0V-44" stroke="#4A3A2C" stroke-width=".8"/>${[10, 18, 26, 34].map((d) => `<path d="M0 -${d}l-4 -3M0 -${d}l4 -3" stroke="#C9B58A" stroke-width=".6"/>`).join("")}</g>`;
const lapels = (l, t) => `<path d="M200 240 L150 246 L176 330Z M200 240 L250 246 L224 330Z" fill="${l}" stroke="${t}" stroke-width="2" stroke-linejoin="round"/>`;
// the raised left hand: straightened fingers and something to hold, drawn round the fingertips at (160, 250)
const RAISE = "translate(-22 -26)";

const HOSTS = {
  alchemist: {
    name: "Magister Vell", face: ["#F6C9A0", "#C8743A", "#5E2D10"], hood: ["#6a3c1c", "#2b170b", "#0d0603"], iris: ["#FFF1C4", "#E2B04A", "#8C5E17"], trim: "#C88A3A", light: "#FFE0B0", lid: ["#8a4a22", "#e8a870"],
    skin: ["#5a3520", "#a87450"], nail: "#66E0C8", mist: "#d8823a", mote: "#FFC46B", eye: 0.84,
    chest: lapels("#4a2814", "#C88A3A"),
    badge: `<g transform="translate(200 90)"><circle r="11" fill="#C88A3A" stroke="#7a4f12"/>${GEAR}<circle r="4" fill="#3b2414"/></g>`,
    prop: (() => { const f = without(flaskSvg("o"), "hv-tink", "hv-foam", "hv-sparks", "hv-puff").replace('class="hv-liqglow"', 'display="none"').replace('class="hv-liq"', 'fill="#66E0C8" opacity=".82"'); const bub = [...f.matchAll(/<circle class="hv-bub"[^>]*\/>/g)].map((m) => m[0]).join("");
      return { glow: "#66E0C8", still: f.replace(/<circle class="hv-bub"[^>]*\/>/g, ""), clip: `<circle cx="200" cy="312" r="40" fill="#fff"/>`, move: bub.repeat(1) + `<g fill="#fff" opacity=".7"><circle cx="180" cy="322" r="2"/><circle cx="222" cy="326" r="2.6"/><circle cx="203" cy="318" r="1.8"/></g>`, moves: { part: "float", x: 1.5, y: 5, rate: 2.6 } }; })(),
  },
  observatory: {
    name: "Keeper Altair", face: ["#DCE6FF", "#8FB8FF", "#2A3F6E"], hood: ["#1c2f5e", "#0B1530", "#03060f"], iris: ["#FFFFFF", "#8FB8FF", "#2A3F6E"], trim: "#8FB8FF", light: "#DCE6FF", lid: ["#3a548e", "#a8c4ff"],
    skin: ["#22345f", "#6d88c4"], nail: "#DCE6FF", mist: "#3d63c8", mote: "#DCE6FF", eye: 0.86,
    chest: [[96, 330, 5], [120, 372, 7], [150, 388, 4], [284, 372, 6], [312, 340, 4], [262, 388, 5], [78, 384, 3.4], [330, 384, 4]].map(([x, y, r]) => star(x, y, r, "#DCE6FF")).join("") + `<path d="M96 330L120 372L150 388M312 340L284 372L262 388" stroke="#DCE6FF" stroke-width=".9" opacity=".5" fill="none"/>`,
    badge: `<g transform="translate(200 90)"><circle r="12" fill="#C88A3A" stroke="#6b3f12"/><circle r="8.5" fill="#0B1530"/><path d="M0 -8V8M-8 0H8" stroke="#E2B04A"/><circle cy="-2" r="4.5" fill="none" stroke="#E2B04A"/><circle cy="-14" r="2.6" fill="none" stroke="#C88A3A" stroke-width="1.4"/></g>`,
    prop: (() => { const a = without(astrolabeSvg("o"), "ao-glints", "ao-meteors").replace('class="ao-glow"', 'display="none"').replaceAll('class="ao-jewel"', 'fill="#8FB8FF"'), rete = group(a, "ao-rete"); return { glow: "#5b8cff", still: a.replace(rete, ""), clip: `<circle cx="200" cy="312" r="38" fill="#fff"/>`, move: rete, moves: { part: "spin", cx: 200, cy: 312, rate: 0.3 }, shine: `<circle cx="200" cy="312" r="3.4" fill="#FADE8C"/>` }; })(),
    hold: `<rect x="133" y="238" width="14" height="42" rx="4" fill="#3a3a44" stroke="#111"/><rect x="130" y="226" width="20" height="14" rx="3" fill="#5a1414" stroke="#2a0808"/><circle cx="140" cy="233" r="5" fill="#ff5a5a"/><circle cx="140" cy="233" r="15" fill="#ff3a3a" opacity=".25" filter="url(#o-glow)"/>`,
  },
  parlour: {
    name: "Madame Rook", face: ["#FBEFF6", "#D9B8D8", "#5a3a5c"], hood: ["#6b2a5e", "#2A0F24", "#0e0410"], iris: ["#F3EAFF", "#C3A6FF", "#5B3A8A"], trim: "#C3A6FF", light: "#F3EAFF", lid: ["#7a4a7c", "#e6c8e4"],
    skin: ["#f4eee6", "#ffffff"], edge: "#C3A6FF", nail: "#ffffff", mist: "#8a3fb0", mote: "#FFE3A3", eye: 0.74, eyeY: 134,
    chest: `<path d="M118 246 C150 276 250 276 282 246 L292 268 C250 300 150 300 108 268Z" fill="#F3EAFF" opacity=".16"/>${Array.from({ length: 13 }, (_, i) => { const t = i / 12, x = 112 + 176 * t, y = 270 + 24 * Math.sin(Math.PI * t); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="none" stroke="#F3EAFF" stroke-width="1.4" opacity=".7"/>`; }).join("")}`,
    badge: `<g transform="translate(200 84) scale(.9)"><ellipse rx="12" ry="14" fill="#E7A0B4" stroke="#FFE3A3" stroke-width="2.4"/><path d="M-2 -8q6 -2 6 4q0 4 -3 6q2 4 -1 8h-6q2 -6 0 -10q-1 -6 4 -8z" fill="#FFF6EE"/></g>`,
    prop: (() => { const j = without(bellJarSvg("o"), "pb-dings", "pb-cards").replace('class="pb-glow"', 'display="none"'), bell = group(j, "pb-bell"); return { glow: "#C3A6FF", still: `<ellipse cx="200" cy="356" rx="50" ry="8" fill="#3a1a12" stroke="#B8893A" stroke-width="2"/><path d="M152 352 V300 Q152 254 200 252 Q248 254 248 300 V352Z" fill="#2a1030" fill-opacity=".55"/>`, move: bell, moves: { part: "float", x: 1.6, y: 1, rate: 2.2 }, shine: j.replace(bell, "").replace(/<ellipse cx="200" cy="356"[^>]*\/>/, "") }; })(),
    hold: `<rect x="134" y="222" width="12" height="46" rx="2" fill="#FFF6EE" stroke="#C3A6FF"/><path d="M134 230q3 8 5 0t7 0v-6h-12z" fill="#fff"/>`, flame: [140, 220],
  },
  scriptorium: {
    name: "Archivist Wren", face: ["#F1E4C6", "#C9B58A", "#4A3A2C"], hood: ["#4a3822", "#241b10", "#0a0705"], iris: ["#c8d6ff", "#3D6BE0", "#14266b"], trim: "#E8483B", light: "#FFF3D6", lid: ["#8a7450", "#e8d8b0"],
    skin: ["#d8b48c", "#f0d4b0"], edge: "#7a5a3a", nail: "#1d2340", mist: "#c8924a", mote: "#FADE8C", eye: 0.8, eyeY: 136,
    chest: lapels("#6a5a3e", "#E8483B"), back: feather(210, 66, 22, 1.35) + feather(220, 88, 40, 1.15) + feather(190, 66, -22, 1.25),
    badge: `<g transform="translate(200 88) scale(.95)"><path d="M-12 -4q-2 -9 6 -11q4 -5 10 -1q8 -2 9 6q6 4 2 10q2 8 -6 9q-4 6 -11 2q-8 2 -9 -6q-6 -4 -1 -9z" fill="#E8483B" stroke="#8a1a10" stroke-width="1.2"/><path d="M-8 6L8 -8" stroke="#F1E4C6" stroke-width="2" stroke-linecap="round"/><circle r="9" fill="none" stroke="#8a1a10" stroke-width=".8"/></g>`,
    prop: { glow: "#FFCF7A", still: without(codexSvg("o"), "wc-leaf", "wc-gold", "wc-blot").replace('class="wc-glow"', 'display="none"').replace("var(--wink,#E8483B)", "#E8483B"), move: [[216, 300], [238, 312], [222, 330], [168, 336]].map(([x, y]) => star(x, y, 7, "#FADE8C")).join(""), moves: { part: "float", x: 1, y: 3, rate: 1.4 } },
    quill: `<path d="M246 300 L322 186" stroke="#f4eee0" stroke-width="3"/><path d="M328 176 C300 184 284 214 286 242 C312 236 332 208 328 176Z" fill="#f4eee0" stroke="#b8a582"/><path d="M286 242L328 176M294 216l4 9M304 198l5 11M302 232l8 -4M314 214l9 -4" stroke="#b8a582" fill="none"/>`,
  },
};

const robe = { depth: 0, bulge: 46 }, eyes = { depth: 38, bulge: 8 }, inside = { depth: 26, bulge: 12, clip: "inside" };
for (const [id, H] of Object.entries(HOSTS)) {
  const edge = H.edge || P.gold, eyeY = H.eyeY || 138, eye = (s) => `<g transform="translate(200 ${eyeY}) scale(${H.eye}) translate(-200 -138)">${s}</g>`, lidK = H.eye / 0.88;
  const recolour = (s, gid, cols) => s.replace(new RegExp(`(id="o-${gid}"[^>]*>)([\\s\\S]*?)(</(?:linear|radial)Gradient>)`), (m, a, b, c) => { let i = 0; return a + b.replace(/stop-color="[^"]+"/g, () => `stop-color="${cols[i++]}"`) + c; });
  const fig = figureSvg({ id: "o" }); let defs = fig.slice(0, fig.indexOf("</defs>") + 7);
  for (const [g, c] of [["face", H.face], ["hood", H.hood], ["iris", H.iris], ["mist", [H.mist, H.hood[1]]], ["hoodL", [H.hood[0], "#000"]]]) defs = recolour(defs, g, c);
  defs += `<defs><linearGradient id="lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${H.lid[0]}"/><stop offset="1" stop-color="${H.lid[1]}"/></linearGradient><radialGradient id="maw" cx="50%" cy="85%" r="75%"><stop offset="0" stop-color="#8a1530"/><stop offset=".6" stop-color="#3d0818"/><stop offset="1" stop-color="#160308"/></radialGradient>
<clipPath id="mouthclip"><path d="${MOUTH}"/></clipPath><clipPath id="robeclip"><path clip-rule="evenodd" d="${HOOD} ${OPEN}"/></clipPath></defs>`;
  const mono = monocleSvg(id, { id: "o", glass: H.iris[1] }).replace('stop-opacity="0.74"', 'stop-opacity=".12"').replace('stop-opacity="0.9"', 'stop-opacity=".3"'), monoDefs = mono.slice(mono.indexOf("<defs>"), mono.indexOf("</defs>") + 7), lens = group(mono, "mn-lens").replace('class="mn-fog"', 'class="mn-fog" display="none"');
  const hand = without(group(fig, "o-hand"), "o-peye").replaceAll("#3a2a5c", H.skin[0]).replaceAll("#6d58a0", H.skin[1]).replaceAll(`stroke="${P.gold}"`, `stroke="${edge}"`).replaceAll(`fill="${P.pink}"`, `fill="${H.nail}"`);
  const sleeves = group(fig, "o-sleeves").replaceAll(`stroke="${P.gold}"`, `stroke="${H.trim}"`).replaceAll(`stroke="${P.light}"`, `stroke="${H.light}"`), motes = group(fig, "o-motes").replace(/fill="#[^"]+"/, `fill="${H.mote}"`), T = H.trim;
  const layers = [
    ["mist-back", { follow: 0, moves: { part: "float", x: 7, y: 2, rate: 0.5 } }, `<g filter="url(#o-soft)"><ellipse cx="110" cy="388" rx="112" ry="22" fill="url(#o-mist)"/><ellipse cx="290" cy="390" rx="112" ry="20" fill="url(#o-mist)"/></g>`],
    ...(H.back ? [["feathers", { depth: -14, bulge: 20, spring: "tip" }, H.back]] : []),
    ["inside", robe, `<path d="${OPEN}" fill="#050208" stroke="#050208" stroke-width="5"/>`],
    ["face", { depth: 0, bulge: 42, clip: "inside" }, `<rect x="96" y="46" width="208" height="204" fill="url(#o-face)"/><rect x="96" y="46" width="208" height="204" fill="url(#o-brick)"/><path d="M150 60 L200 220 L120 230Z" fill="#fff" opacity=".07"/>`],
    ["shade", { ...robe, clip: "inside" }, `<rect x="104" y="54" width="192" height="200" fill="url(#o-shade)" opacity=".85"/><path d="M200 66 L282 238M200 66 L118 238" stroke="#050208" stroke-width="12" opacity=".5" filter="url(#o-glow)"/><ellipse cx="200" cy="240" rx="82" ry="9" fill="#050208" opacity=".8" filter="url(#o-glow)"/>`],
    ["mouth", { ...inside, moves: { part: "mouth" } }, `<path d="${MOUTH}" fill="url(#maw)"/><g clip-path="url(#mouthclip)"><path d="M176 205 Q200 214 224 205 L224 200 L176 200Z" fill="#FFF6EA"/><ellipse cx="200" cy="228" rx="14" ry="8" fill="#e0607a" opacity=".85"/></g><path d="${MOUTH}" fill="none" stroke="${H.light}" stroke-width="2.8" stroke-linejoin="round"/>`],
    ["mouth-line", { ...inside, moves: { part: "mouthLine" } }, `<path d="${LINE}" fill="none" stroke="#1a0b06" stroke-width="5.4" stroke-linecap="round"/><path d="${LINE}" fill="none" stroke="${H.light}" stroke-width="2.6" stroke-linecap="round"/>`],
    ["robe", { ...robe, spring: "tip", cell: 4 }, `<path fill-rule="evenodd" d="${HOOD} ${OPEN}" fill="url(#o-hood)"/><path clip-path="url(#robeclip)" d="M200 14 C186 60 148 150 110 236 C84 296 60 348 32 400 L120 400 C130 330 150 250 200 14Z" fill="url(#o-hoodL)"/><g clip-path="url(#robeclip)">${H.chest || ""}</g>
      <path d="${HOOD}" fill="none" stroke="${T}" stroke-width="3" stroke-linejoin="round"/><path d="M130 248 C108 300 92 352 80 400 M270 248 C292 300 308 352 320 400" fill="none" stroke="${T}" stroke-width="2.2" opacity=".85"/><path d="M118 238 C150 272 250 272 282 238" fill="none" stroke="${T}" stroke-width="2.2" opacity=".85"/><path d="${OPEN}" fill="none" stroke="#000" stroke-width="6" opacity=".75"/>`],
    ["eye-glow", { ...eyes, glow: [0.8, 1] }, eye(`<path d="M156 152 Q200 118 244 152 Q200 182 156 152Z" fill="${H.light}" opacity=".55" filter="url(#o-glow)"/>`)],
    ["eye-white", eyes, eye(`<path d="${ALMOND}" fill="#FFF6EA"/>`)],
    ["iris", { ...eyes, clip: "eye-white", moves: { part: "iris", x: 10, y: 5 } }, eye(`<circle cx="200" cy="152" r="14" fill="url(#o-iris)" stroke="${H.iris[2]}"/><ellipse cx="200" cy="152" rx="2.8" ry="10" fill="#0a0510"/><circle cx="195" cy="146" r="3.2" fill="#fff" opacity=".9"/>`)],
    ["lid-bottom", { ...eyes, clip: "eye-white", moves: { part: "lidBottom", y: +(9.7 * lidK).toFixed(2) } }, eye(`<path d="M146 200 L146 176 Q200 158 254 176 L254 200Z" transform="translate(0 6)" fill="url(#lid)" stroke="#1a0b06" stroke-width="2.5"/>`)],
    ["lid-top", { ...eyes, clip: "eye-white", moves: { part: "lidTop", y: +(20.5 * lidK).toFixed(2) } }, eye(`<path d="M142 90 L142 111 A58 27 0 0 0 258 111 L258 90Z" transform="translate(0 -1)" fill="url(#lid)" stroke="#1a0b06" stroke-width="3.4"/>`)],
    ["eye-rim", eyes, eye(`<path d="${ALMOND}" fill="none" stroke="${H.light}" stroke-width="3.2"/>`)],
    ["brow", { depth: 41, bulge: 8, moves: { part: "brow", y: 5 } }, eye(`<path d="M154 146 Q200 112 246 146" fill="none" stroke="#1a0b06" stroke-width="5" stroke-linecap="round"/>`)],
    ["badge", { depth: 14, bulge: 40, spring: "tip" }, H.badge],
    ["monocle", { depth: 47, bulge: 6 }, eye(monoDefs + lens)],
    ["sleeves", { ...robe, bulge: 0 }, sleeves],
    ["prop-glow", { follow: 0, glow: [0.6, 1.35], moves: { part: "pulse", cx: 200, cy: 310, grow: 0.16 } }, `<ellipse cx="200" cy="310" rx="70" ry="60" fill="${H.prop.glow}" opacity=".45" filter="url(#o-soft)"/>`],
    ["prop", { follow: 0 }, H.prop.still],
    ...(H.prop.clip ? [["prop-window", { follow: 0, maskOnly: true }, H.prop.clip]] : []),
    ["prop-moving", { follow: 0, ...(H.prop.clip ? { clip: "prop-window" } : {}), moves: H.prop.moves }, H.prop.move],
    ...(H.prop.shine ? [["prop-shine", { follow: 0 }, H.prop.shine]] : []),
    ["hand-left", { follow: 0, moves: { part: "float", x: 0.8, y: 1.8, rate: 1.3 } }, H.hold ? `<g transform="${RAISE}">${H.hold}${hand}</g>` : hand],
    ...(H.flame ? [["flame", { follow: 0, glow: [0.75, 1.2], moves: { part: "float", x: 1.6, y: 2.4, rate: 4.4 } }, `<g transform="${RAISE} translate(${H.flame})"><circle cy="-10" r="17" fill="#FFE3A3" opacity=".4" filter="url(#o-glow)"/><path d="M0 0q8 -11 0 -24q-8 11 0 24z" fill="#FFC45A"/><path d="M0 -1q4 -6 0 -13q-4 6 0 13z" fill="#FFF6D8"/></g>`]] : []),
    ["hand-right", { follow: 0, moves: { part: "float", x: -0.8, y: 1.8, rate: 1.3, phase: 1.1 } }, `${H.quill || ""}<g transform="translate(400 0) scale(-1 1)">${hand}</g>`],
    ["chain", { depth: { x: [241, 294], z: [47, 4] }, bulge: 0, spring: "chain" }, `<g transform="translate(294 230) scale(1.12 1.08) translate(-294 -230)">${monoDefs}${group(mono, "mn-chain")}${group(mono, "mn-charm")}</g><circle cx="294" cy="230" r="3.6" fill="${T}" stroke="#1a0b06"/>`],
    ["motes", { follow: 0, moves: { part: "float", x: 3, y: 5, rate: 0.7 } }, motes],
    ["mist-front", { follow: 0, opacity: 0.8, moves: { part: "float", x: -8, y: 2, rate: 0.4 } }, `<g filter="url(#o-soft)"><ellipse cx="200" cy="384" rx="130" ry="17" fill="url(#o-mist)"/></g>`],
  ];
  makePuppet(id, { defs, layers, rig: {
    name: H.name, credit: "Science is Magic", frame: [-30, -30, 460, 430], cell: 6, floor: 400, lens: 520,
    head: { x: 200, y: 150, r: [[14, 8], [56, 15], [110, 36], [159, 56], [236, 92]] }, neck: [205, 312], pivot: [200, 262], shift: [26, 14], limits: { yaw: 34, pitch: 18, roll: 14 },
    eyes: [{ side: "both" }], mouth: { x: 200, y: 206, w: 52, smile: 5 },
    springs: [
      { id: "tip", x: 200, y: 84, dir: [0, -1], len: 70, stiff: 130, damp: 8, drag: 0.0011, max: 0.45 },
      { id: "chain", x: 262, y: 190, dir: [0, 1], len: 110, stiff: 60, damp: 3.2, drag: 0.0014, gravity: 0.6, max: 0.5 },
    ],
  } });
}
