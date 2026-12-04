// House monocles (Frank approved 2026-12-04): every House host wears one, in their House's shape and craft, on a loose
// chain pinned to the hood with a charm hanging from its lowest point. Pure SVG strings in the shared figure's 400 x 400
// space (eye at 200,152), so the Activity, the chat portrait and the Discord avatars all draw the same monocle.
// Shared by every monocle: the gold crescent clasp where the chain meets the rim. It is the same crescent as the ring
// on every host's hand (hosts/disguise.js), so tapping it counts as the ring clue.
const C = 200, Y = 152;
const f1 = (n) => n.toFixed(1);

/** Each House's lens outline: a point on the rim at angle a, scaled by k. */
export const SHAPES = {
  oracle: (a, k = 1) => [C + 64 * k * Math.cos(a), Y + 50 * k * Math.sin(a) * Math.abs(Math.sin(a))], // almond: the vesica of an eye
  alchemist: (a, k = 1) => { const n = Math.PI / 4, r = 46 * Math.cos(n / 2) / Math.cos((((a % n) + n) % n) - n / 2); return [C + r * k * Math.cos(a), Y + r * k * Math.sin(a)]; }, // octagon porthole
  observatory: (a, k = 1) => [C + 43 * k * Math.cos(a), Y + 43 * k * Math.sin(a)], // circle: eyepieces are round
  parlour: (a, k = 1) => [C + 45 * k * Math.cos(a), Y + 4 + 56 * k * Math.sin(a)], // upright oval: a cameo
  scriptorium: (a, k = 1) => [C + 46 * k * Math.cos(a), Y - 4 + k * (Math.sin(a) < 0 ? -62 * (1 - Math.abs(Math.cos(a))) ** 0.6 : 38 * Math.sin(a))], // pointed arch: a manuscript window
};
export const MONOCLE_HOSTS = Object.keys(SHAPES);

const outline = (pt, k = 1, n = 96) => Array.from({ length: n }, (_, i) => { const [x, y] = pt((i / n) * Math.PI * 2, k); return (i ? "L" : "M") + f1(x) + " " + f1(y); }).join("") + "Z";
const ringP = (pt, n, k, f, off = -Math.PI / 2) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + off; const [x, y] = pt(a, k); return f(x, y, a, i); }).join("");

// the loose chain: clasp -> deep belly -> pinned at the hood's right edge; the charm hangs from the lowest point
const AX = 294, AY = 230, CY = 338, CLASP_A = 0.75;
const chainD = (x1, y1) => `M${f1(x1)} ${f1(y1)} Q${f1((x1 + AX) / 2)} ${CY} ${AX} ${AY}`;
const belly = (x1, y1) => [(x1 + (x1 + AX) + AX) / 4, (y1 + 2 * CY + AY) / 4];
// the monocle drop (wow / dizzy moods): the lens falls to the chest, turned 18 degrees
export const DROP = { dx: 6, dy: 118, deg: 18 };
const dropped = ([x, y]) => { const r = (DROP.deg * Math.PI) / 180, X = x - C, Yy = y - Y; return [C + X * Math.cos(r) - Yy * Math.sin(r) + DROP.dx, Y + X * Math.sin(r) + Yy * Math.cos(r) + DROP.dy]; };

/** Per House: rim colours (light, mid, dark), rim width, default glass, chain colour, chain style, charm, decorations. */
const STYLE = {
  oracle: { rim: ["#FADE8C", "#E2B04A", "#8C5E17"], w: 7, glass: "#FF4FB3", chain: "#FADE8C", charm: `<circle r="11" fill="#FADE8C" stroke="#5a3a12" stroke-width="1.4"/><circle cx="5" cy="-3" r="10" fill="#1b0f3a"/><circle cx="-5" cy="-6" r="1.6" fill="#FF4FB3"/>`,
    deco: (pt) => ringP(pt, 8, 1, (x, y, a, i) => { const sh = i <= 4 ? (-9.2 * i) / 4 : (9.2 * (8 - i)) / 4; return `<circle cx="${f1(x)}" cy="${f1(y)}" r="4.6" fill="#FFF6D8" stroke="#5a3a12" stroke-width=".8"/>${i === 4 ? "" : `<circle cx="${f1(x + sh)}" cy="${f1(y)}" r="4.4" fill="#1b0f3a"/>`}`; }) },
  alchemist: { rim: ["#FADE8C", "#C87533", "#5E2D10"], w: 8, glass: "#FFB400", chain: "#C87533", charm: `<rect x="-3.5" y="-16" width="7" height="9" fill="#dfe9ee" stroke="#5E2D10" stroke-width="1"/><circle r="11" fill="#dfe9ee" stroke="#5E2D10" stroke-width="1.2"/><path d="M-10 2A10 10 0 0 0 10 2Z" fill="#FFB400"/>`,
    deco: (pt, id) => ringP(pt, 8, 0.97, (x, y) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="2.6" fill="#FADE8C" stroke="#5E2D10" stroke-width=".8"/>`)
      + `<g class="mn-flap" transform="rotate(-38 ${C - 30} ${Y - 32})"><path d="M${C - 72} ${Y - 32}A42 18 0 0 1 ${C + 12} ${Y - 32}Z" fill="#2B4FD8" opacity=".78" stroke="url(#${id}-mn-rim)" stroke-width="4"><title>Cobalt glass: chemists look at a potassium flame through it to hide sodium's yellow</title></path></g><circle cx="${C - 30}" cy="${Y - 32}" r="5" fill="#C87533" stroke="#5E2D10" stroke-width="1.2"/>` },
  observatory: { rim: ["#FADE8C", "#C88A3A", "#6b3f12"], w: 10, glass: "#8FB8FF", chain: "#DCE6FF",
    charm: `<path d="${Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8 - Math.PI / 2, r = i % 2 ? 4.5 : 13; return (i ? "L" : "M") + f1(r * Math.cos(a)) + " " + f1(r * Math.sin(a)); }).join("")}Z" fill="#DCE6FF" stroke="#2A3F6E" stroke-width="1"/>`,
    deco: (pt) => ringP(pt, 36, 1, (x, y, a, i) => { const l = i % 9 === 0 ? 5 : 2.4, R = 43; return `<line x1="${f1(C + (R - l) * Math.cos(a))}" y1="${f1(Y + (R - l) * Math.sin(a))}" x2="${f1(C + (R + l) * Math.cos(a))}" y2="${f1(Y + (R + l) * Math.sin(a))}" stroke="#2A3F6E" stroke-width="1"/>`; })
      + `<path d="M${C - 36} ${Y}H${C - 18}M${C + 18} ${Y}H${C + 36}M${C} ${Y - 36}V${Y - 20}M${C} ${Y + 20}V${Y + 36}" stroke="#DCE6FF" stroke-width="1" opacity=".85"/>`
      + `<path class="mn-redflip" d="M${f1(C + 54 * Math.cos(-1.35))} ${f1(Y + 54 * Math.sin(-1.35))}A54 54 0 0 1 ${f1(C + 54 * Math.cos(-0.35))} ${f1(Y + 54 * Math.sin(-0.35))}" fill="none" stroke="#c0281c" stroke-width="10" opacity=".9" stroke-linecap="round"><title>A red filter: red light spares night vision</title></path><circle cx="${f1(C + 47 * Math.cos(-1.35))}" cy="${f1(Y + 47 * Math.sin(-1.35))}" r="4.5" fill="#C88A3A" stroke="#6b3f12" stroke-width="1.2"/>` },
  parlour: { rim: ["#F4EEFF", "#B9B0C8", "#5d5470"], w: 6, glass: "#05030a", tint: [0.74, 0.9], chain: "#5a5070", jet: true,
    charm: `<circle r="12" fill="#B9B0C8" stroke="#3b2a4a" stroke-width="1.4"/><circle cy="-3" r="4" fill="#2A0F24"/><path d="M-3 -1L3 -1L4.5 8L-4.5 8Z" fill="#2A0F24"/><path d="M0 -10C-2 -7 -1.5 -5 0 -4.2C1.5 -5 2 -7 0 -10Z" fill="#FFE3A3"/>`,
    under: (pt) => ringP(pt, 26, 1.11, (x, y) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="4.2" fill="none" stroke="#F4EEFF" stroke-width="1.2" opacity=".9"/>`) },
  scriptorium: { rim: ["#F1E4C6", "#8a6a4a", "#2a1e14"], w: 11, glass: "#3b2f2a", chain: "#3D6BE0", ribbon: true, line: "#E8483B",
    charm: `<path d="M0 -14C8 -13 14 -7 13 1C14 9 6 15 -1 13C-9 14 -14 7 -13 -1C-14 -9 -7 -14 0 -14Z" fill="#C42A20" stroke="#7a1408" stroke-width="1.2"/><circle r="7" fill="none" stroke="#FFB3A8" stroke-width="1.2" opacity=".8"/><path d="M-5 6C-1 1 3 -4 6 -7C4 -2 0 3 -5 6Z" fill="#FFB3A8"/>`,
    deco: (pt) => { const [lx] = pt(Math.PI); return `<path d="M${f1(lx - 2)} ${Y - 10}C${f1(lx - 38)} ${Y - 30} ${f1(lx - 42)} ${Y - 70} ${f1(lx - 18)} ${Y - 92}C${f1(lx - 16)} ${Y - 60} ${f1(lx - 10)} ${Y - 34} ${f1(lx + 4)} ${Y - 18}Z" fill="#F1E4C6" stroke="#4A3A2C" stroke-width="1.4"/><path d="M${f1(lx + 1)} ${Y - 14}C${f1(lx - 16)} ${Y - 40} ${f1(lx - 22)} ${Y - 66} ${f1(lx - 18)} ${Y - 90}" stroke="#4A3A2C" stroke-width="1.2" fill="none"/>`; } },
};

const CLASP = `<circle r="6.5" fill="#E2B04A" stroke="#5a3a12" stroke-width="1.2"/><circle r="5" cx="2.6" cy="-1.6" fill="#1a0b06"/>`;

/** The rim outline alone, in a House's rim colour (used for the quick-change flicker). */
export const rimOnly = (hostId, cls = "") => { const pt = SHAPES[hostId], S = STYLE[hostId]; return pt ? `<path class="${cls}" d="${outline(pt)}" fill="none" stroke="${S.rim[1]}" stroke-width="${S.w}"/>` : ""; };

/**
 * One host's monocle as an SVG string, or "" for hosts without one.
 * opts: id (unique prefix per SVG), glass (tint colour, e.g. the equipped lens or ink), rim (one colour, e.g. Altair's
 * telescope ring), extra (SVG drawn on the lens, e.g. Vell's Rubedo gem), alts (true: add the other Houses' rims for the
 * quick-change flicker).
 */
export function monocleSvg(hostId, { id = "t", glass, rim, extra = "", alts = false } = {}) {
  const pt = SHAPES[hostId], S = STYLE[hostId]; if (!pt) return "";
  const g = glass || S.glass, [t1, t2] = S.tint || [0.16, 0.34];
  const rimStops = rim ? [rim, rim, "#2a1e14"] : S.rim;
  const defs = `<defs><linearGradient id="${id}-mn-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${rimStops[0]}"/><stop offset=".5" stop-color="${rimStops[1]}"/><stop offset="1" stop-color="${rimStops[2]}"/></linearGradient>
<radialGradient id="${id}-mn-glass" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="${g}" stop-opacity="${t1}"/><stop offset="1" stop-color="${g}" stop-opacity="${t2}"/></radialGradient></defs>`;
  const w = S.w, O = (k) => outline(pt, k);
  const glassSvg = `<path class="mn-glass" d="${O(0.94)}" fill="url(#${id}-mn-glass)"/><path class="mn-fog" d="${O(0.9)}" fill="#fff" opacity="0"/>
<path d="M${C - 30} ${Y - 14}A32 32 0 0 1 ${C - 8} ${Y - 33}" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".7"/><path class="mn-glint" d="M${C + 14} ${Y + 26}A30 30 0 0 0 ${C + 28} ${Y + 12}" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".55"/>`;
  const rimSvg = `${S.under ? S.under(pt) : ""}<path d="${O(1)}" fill="none" stroke="#1a0b06" stroke-width="${w + 4}" opacity=".55" stroke-linejoin="round"/><path d="${O(1)}" fill="none" stroke="url(#${id}-mn-rim)" stroke-width="${w}" stroke-linejoin="round"/>`
    + (S.line ? `<path d="${O(1)}" fill="none" stroke="${S.line}" stroke-width="2"/>` : `<path d="${O(1 - (w / 2 + 1) / 46)}" fill="none" stroke="${rimStops[0]}" stroke-width="1" opacity=".7"/>`);
  const [cx, cy] = pt(CLASP_A), [bx, by] = belly(cx, cy), ex = Math.round(bx), ey = Math.round(by + 12);
  const [dx, dy] = dropped([cx, cy]);
  const chainStroke = (d, cls) => S.ribbon
    ? `<g class="${cls}"><path d="${d}" fill="none" stroke="#1a0b06" stroke-width="7" stroke-linecap="round" opacity=".5"/><path d="${d}" fill="none" stroke="${S.chain}" stroke-width="4.4" stroke-linecap="round"/></g>`
    : S.jet
      ? `<g class="${cls}"><path d="${d}" fill="none" stroke="#0a0710" stroke-width="5.6" stroke-linecap="round" stroke-dasharray="0.1 8"/><path d="${d}" fill="none" stroke="${S.chain}" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.1 8" transform="translate(-1 -1)"/></g>`
      : `<g class="${cls}"><path d="${d}" fill="none" stroke="#1a0b06" stroke-width="5" stroke-linecap="round" stroke-dasharray="0.1 7" opacity=".6"/><path d="${d}" fill="none" stroke="${S.chain}" stroke-width="3.4" stroke-linecap="round" stroke-dasharray="0.1 7"/></g>`;
  const chain = chainStroke(chainD(cx, cy), "mn-chain") + chainStroke(`M${f1(dx)} ${f1(dy)}Q${f1((dx + AX) / 2)} ${f1(Math.max(dy, AY) + 30)} ${AX} ${AY}`, "mn-chain-drop");
  const pin = `<circle cx="${AX}" cy="${AY}" r="3.6" fill="${S.rim[1]}" stroke="#1a0b06" stroke-width="1"/>`;
  const charm = `<g class="mn-charm"><line x1="${f1(bx)}" y1="${f1(by)}" x2="${ex}" y2="${ey - 9}" stroke="${S.rim[1]}" stroke-width="2"/><g transform="translate(${ex} ${ey})">${S.charm}</g></g>`;
  const clasp = `<g class="mn-clasp" data-tap="ring" transform="translate(${f1(cx)} ${f1(cy)})"><title>A gold clasp shaped like a crescent moon</title>${CLASP}</g>`;
  const altsSvg = alts ? `<g class="mn-alts">${MONOCLE_HOSTS.filter((h) => h !== hostId).map((h, i) => rimOnly(h, "mn-alt mn-alt" + i)).join("")}</g>` : "";
  return `<g class="h-monocle mn-${hostId}">${defs}${chain}${pin}${charm}<g class="mn-lens">${glassSvg}${rimSvg}${S.deco ? S.deco(pt, id) : ""}${extra}${clasp}</g>${altsSvg}</g>`;
}

/** Monocle motion for the Activity: glint, a breath-fog-and-wipe polish, the drop on wow and dizzy, quick-change flicker. */
export const MONOCLE_CSS = `
.h-monocle .mn-lens{transform-origin:200px 152px;transition:transform .45s cubic-bezier(.3,1.4,.5,1)}
.h-monocle .mn-chain-drop{opacity:0}.h-monocle .mn-chain,.h-monocle .mn-chain-drop{transition:opacity .2s}
[data-mood="wow"] .h-monocle .mn-lens,[data-mood="dizzy"] .h-monocle .mn-lens{transform:translate(${DROP.dx}px,${DROP.dy}px) rotate(${DROP.deg}deg);animation:mn-swing 1.1s ease-out}
[data-mood="wow"] .h-monocle .mn-chain,[data-mood="dizzy"] .h-monocle .mn-chain{opacity:0}
[data-mood="wow"] .h-monocle .mn-chain-drop,[data-mood="dizzy"] .h-monocle .mn-chain-drop{opacity:1}
@keyframes mn-swing{0%{transform:none}45%{transform:translate(${DROP.dx}px,${DROP.dy + 6}px) rotate(34deg)}70%{transform:translate(${DROP.dx}px,${DROP.dy - 2}px) rotate(10deg)}100%{transform:translate(${DROP.dx}px,${DROP.dy}px) rotate(${DROP.deg}deg)}}
.h-monocle .mn-glint{animation:mn-glint 4.5s ease-in-out infinite}
@keyframes mn-glint{0%,70%,100%{opacity:.2}80%{opacity:.95}}
.h-monocle .mn-fog{animation:mn-polish 17s ease-in-out infinite}
@keyframes mn-polish{0%,82%,100%{opacity:0}85%{opacity:.45}90%{opacity:.38}94%{opacity:0}}
.h-monocle .mn-clasp{cursor:pointer}
.h-monocle .mn-alt{opacity:0}
body.dg-quick .h-monocle .mn-lens{animation:mn-qc-hide .9s steps(1) 1}
body.dg-quick .h-monocle .mn-alt0{animation:mn-qc .9s steps(1) 1}body.dg-quick .h-monocle .mn-alt1{animation:mn-qc .9s steps(1) .2s 1}
body.dg-quick .h-monocle .mn-alt2{animation:mn-qc .9s steps(1) .4s 1}body.dg-quick .h-monocle .mn-alt3{animation:mn-qc .9s steps(1) .6s 1}
@keyframes mn-qc{0%{opacity:1}22%{opacity:0}100%{opacity:0}}
@keyframes mn-qc-hide{0%{opacity:0}88%{opacity:0}100%{opacity:1}}
@media (prefers-reduced-motion: reduce){.h-monocle .mn-glint,.h-monocle .mn-fog,.h-monocle .mn-lens{animation:none!important;transition:none}}`;
