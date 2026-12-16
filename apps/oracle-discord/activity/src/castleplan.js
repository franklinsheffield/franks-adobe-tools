// The castle plan (Frank 2026-12-02): the map drawn as an 18th-century engraved estate plan (his template: the
// "Plan du Château et Jardin Royal de Lunéville"), made ours: sepia line work on aged paper, hand-coloured in each House's colour once it is open. The
// Oracle's château sits at the head of the axis, the four House wings stand in their walled gardens, and the
// ⛲ Common Grounds square holds the Party Room, the Board Room and the Battle Grounds. Places you can reach are
// washed in their House colour; locked wings stay faded under a wax seal. Letters match the cartouche legend.
// Each place carries an anchor (ax, ay) where its animated House crest will sit.

const W = 2400, H = 1650;
const INK = "#3a2c1e", DIM = "#a89c86", PAPER = "#efe4cb";

/** Every place on the plan. letter: legend letter; ax, ay: crest anchor; ly: label line; accent: House colour. */
export const PLAN_PLACES = [
  { id: "oracle", letter: "A", name: "The Oracle Chamber", ax: 1200, ay: 418, ly: 316, accent: "#FF4FB3" },
  { id: "alchemist", letter: "B", name: "The Alchemist's House", ax: 2170, ay: 668, ly: 600, accent: "#E89A55" },
  { id: "observatory", letter: "C", name: "The Observatory", ax: 1780, ay: 215, ly: 420, accent: "#8FB8FF" },
  { id: "parlour", letter: "D", name: "The Séance Parlour", ax: 300, ay: 586, ly: 380, accent: "#C3A6FF" },
  { id: "scriptorium", letter: "E", name: "The Scriptorium", ax: 740, ay: 1420, ly: 1308, accent: "#E8483B" },
  { id: "board", letter: "F", name: "The Board Room", ax: 1200, ay: 1005, ly: 942, accent: "#22E5FF", hall: true },
  { id: "battle", letter: "G", name: "The Battle Grounds", ax: 1200, ay: 1455, ly: 1568, accent: "#FF3DB8", hall: true },
  { id: "party", letter: "H", name: "The Party Room", ax: 1200, ay: 1128, ly: 1212, accent: "#FF3DB8", hall: true },
  { id: "arcade", letter: "I", name: "The Arcade", ax: 1530, ay: 1150, ly: 1098, accent: "#F2B63C", hall: true },
];

const n = (v) => Math.round(v * 10) / 10;
const line = (x1, y1, x2, y2, w = 1, c = INK, o = 1) => `<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" stroke="${c}" stroke-width="${w}" opacity="${o}"/>`;
const rect = (x, y, w, h, extra = "") => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${extra}/>`;

/** A row of clipped trees along a line (the dotted allées of the template). */
function trees(x1, y1, x2, y2, step = 9, r = 2.1, c = INK) {
  const len = Math.hypot(x2 - x1, y2 - y1), k = Math.max(1, Math.round(len / step));
  let s = "";
  for (let i = 0; i <= k; i++) { const t = i / k; s += `<circle cx="${n(x1 + (x2 - x1) * t)}" cy="${n(y1 + (y2 - y1) * t)}" r="${r}"/>`; }
  return `<g fill="none" stroke="${c}" stroke-width=".8" opacity=".75">${s}</g>`;
}

function star(cx, cy, r1, r2, k) {
  let d = "";
  for (let i = 0; i < k * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / k, r = i % 2 ? r2 : r1; d += `${i ? "L" : "M"}${n(cx + Math.cos(a) * r)} ${n(cy + Math.sin(a) * r)}`; }
  return d + "Z";
}

/** Parterre designs. c: line colour. */
function parterre(x, y, w, h, kind, c = INK) {
  const cx = x + w / 2, cy = y + h / 2;
  let s = rect(x, y, w, h, `fill="none" stroke="${c}" stroke-width="1.4"`) + rect(x + 5, y + 5, w - 10, h - 10, `fill="none" stroke="${c}" stroke-width=".6"`);
  if (kind === "broderie") {
    s += line(x + 5, y + 5, x + w - 5, y + h - 5, .7, c) + line(x + w - 5, y + 5, x + 5, y + h - 5, .7, c);
    s += `<ellipse cx="${cx}" cy="${cy}" rx="${n(w / 5)}" ry="${n(h / 5)}" fill="none" stroke="${c}" stroke-width=".9"/><ellipse cx="${cx}" cy="${cy}" rx="${n(w / 9)}" ry="${n(h / 9)}" fill="url(#hatch)" stroke="${c}" stroke-width=".7"/>`;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + dx * w / 4, py = cy + dy * h / 4;
      s += `<path d="M${n(px - w / 10)} ${n(py)}c${n(w / 20)} ${n(-h / 8)} ${n(w / 7)} ${n(-h / 8)} ${n(w / 5)} 0s${n(-w / 20)} ${n(h / 8)} ${n(-w / 5)} 0z" fill="url(#hatch)" stroke="${c}" stroke-width=".7"/>`;
      s += `<path d="M${n(px - dx * w / 7)} ${n(py - dy * h / 7)}q${n(dx * w / 12)} ${n(-dy * h / 14)} ${n(dx * w / 7)} 0t${n(dx * w / 7)} 0" fill="none" stroke="${c}" stroke-width=".6"/>`;
    }
  } else if (kind === "grid") {
    const cols = Math.max(2, Math.round(w / 34)), rows = Math.max(2, Math.round(h / 34));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const bx = x + 9 + i * (w - 18) / cols, by = y + 9 + j * (h - 18) / rows, bw = (w - 18) / cols - 5, bh = (h - 18) / rows - 5;
      s += rect(bx, by, bw, bh, `fill="url(#${(i + j) % 3 ? "hatch" : "rows"})" stroke="${c}" stroke-width=".6"`);
    }
  } else if (kind === "star") {
    const r = Math.min(w, h) / 2 - 10;
    for (const k of [1, .72, .42]) s += `<circle cx="${cx}" cy="${cy}" r="${n(r * k)}" fill="none" stroke="${c}" stroke-width=".8"/>`;
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, rr = i % 2 ? r * .72 : r; s += line(cx + Math.cos(a) * r * .42, cy + Math.sin(a) * r * .42, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, .7, c); }
    s += `<path d="${star(cx, cy, r * .3, r * .12, 8)}" fill="url(#hatch)" stroke="${c}" stroke-width=".8"/>`;
    for (const sx of [x + 30, x + w - 30]) s += `<path d="${star(sx, cy, 12, 4, 5)}" fill="none" stroke="${c}" stroke-width=".7"/>`;
  } else if (kind === "maze") {
    let mx = x + 10, my = y + 10, mw = w - 20, mh = h - 20, i = 0;
    while (mw > 16 && mh > 16) {
      const g = 14, side = i % 4;
      s += `<path d="M${n(mx + (side === 0 ? g : 0))} ${n(my)}H${n(mx + mw)}V${n(my + mh - (side === 1 ? g : 0))}M${n(mx + mw - (side === 2 ? g : 0))} ${n(my + mh)}H${n(mx)}V${n(my + (side === 3 ? g : 0))}" fill="none" stroke="${c}" stroke-width=".8"/>`;
      mx += 8; my += 8; mw -= 16; mh -= 16; i++;
    }
  } else if (kind === "chess") {
    const k = 8, sw = (w - 14) / k, sh = (h - 14) / k;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if ((i + j) % 2) s += rect(x + 7 + i * sw, y + 7 + j * sh, sw, sh, `fill="url(#hatch2)" stroke="none"`);
  } else if (kind === "lists") {
    s += `<rect x="${n(x + 12)}" y="${n(cy - h / 4)}" width="${n(w - 24)}" height="${n(h / 2)}" rx="${n(h / 4)}" fill="url(#rows)" stroke="${c}" stroke-width="1"/>`;
    s += line(x + 26, cy, x + w - 26, cy, 1.6, c);
    for (let i = 0; i < 9; i++) { const px = x + 26 + i * (w - 52) / 8; s += line(px, cy - 5, px, cy + 5, .8, c); }
    for (const fx of [x + 22, x + w - 22]) s += `<path d="M${fx} ${cy - h / 4 - 14}v-14l10 4-10 4" fill="none" stroke="${c}" stroke-width=".8"/>`;
  } else if (kind === "flask") {
    s += line(x + 5, y + 5, x + w - 5, y + h - 5, .7, c) + line(x + w - 5, y + 5, x + 5, y + h - 5, .7, c);
    s += `<path d="M${cx - 9} ${cy - 26}h18v14l16 30q4 12-10 12h-30q-14 0-10-12l16-30z" fill="url(#hatch)" stroke="${c}" stroke-width=".9"/>`;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s += `<circle cx="${n(cx + dx * w / 3.2)}" cy="${n(cy + dy * h / 3.2)}" r="7" fill="none" stroke="${c}" stroke-width=".7"/><circle cx="${n(cx + dx * w / 3.2)}" cy="${n(cy + dy * h / 3.2)}" r="2.5" fill="${c}"/>`;
  } else if (kind === "script") {
    const rows = Math.round((h - 20) / 12);
    for (let j = 0; j < rows; j++) { const yy = y + 14 + j * 12; s += `<path d="M${x + 12} ${yy}${Array.from({ length: Math.floor((w - 24) / 14) }, () => "q3.5 -5 7 0t7 0").join("")}" fill="none" stroke="${c}" stroke-width=".6"/>`; }
  }
  return s;
}

/** A bosquet: a block of woodland cut by diagonal allées around a round clearing (the template's groves). */
function bosquet(x, y, w, h) {
  const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) / 5;
  let s = rect(x, y, w, h, `fill="url(#woods)" stroke="${INK}" stroke-width="1.1"`);
  s += `<path d="M${x} ${y}L${cx} ${cy}L${x + w} ${y}M${x} ${y + h}L${cx} ${cy}L${x + w} ${y + h}" fill="none" stroke="${PAPER}" stroke-width="9"/>`;
  s += `<path d="M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}" stroke="${INK}" stroke-width=".5" stroke-dasharray="2 3"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="${n(r)}" fill="${PAPER}" stroke="${INK}" stroke-width="1"/><circle cx="${cx}" cy="${cy}" r="${n(r / 3)}" fill="url(#hatch)" stroke="${INK}" stroke-width=".7"/>`;
  return s;
}

/** A built block: crosshatched solid with an optional open court. */
const block = (x, y, w, h, c = INK, court) => rect(x, y, w, h, `fill="url(#hatch2)" stroke="${c}" stroke-width="1.6"`) + (court ? rect(x + court, y + court, w - court * 2, h - court * 2, `fill="${PAPER}" stroke="${c}" stroke-width=".8"`) : "");

/** Each place's emblem, drawn in a 0-centred 40 x 40 box (Frank 2026-12-02: animated Houses on top of the plan).
 *  House emblems match the Board Room piece looks: eye, fire triangle, four-point star, candle, quill. */
const EMBLEM = {
  oracle: `<path d="M-15 0Q0-13 15 0Q0 13-15 0Z" fill="none" stroke-width="2.4"/><circle r="5.2"/><circle r="2" fill="#efe4cb" stroke="none"/>`,
  alchemist: `<path d="M0-15L14 11H-14Z" fill="none" stroke-width="2.6" stroke-linejoin="round"/><path d="M0-3c-4 5-4 9 0 10c4-1 4-5 0-10z"/>`,
  observatory: `<path d="M0-16L4-4L16 0L4 4L0 16L-4 4L-16 0L-4-4Z"/><circle r="3" fill="#efe4cb" stroke="none"/>`,
  parlour: `<rect x="-5" y="-4" width="10" height="17" rx="1.5"/><path d="M0-6c-4-4-1-8 0-11c1 3 4 7 0 11z"/><path d="M-10 14h20" stroke-width="2.2"/>`,
  scriptorium: `<path d="M12-15C2-12-6-2-9 13C-3 3 5-5 12-15Z"/><path d="M-9 13l-3 4" stroke-width="2"/>`,
  board: `<circle cy="-9" r="4.5"/><path d="M-4-4h8l3 12h-14Z"/><path d="M-10 10h20v4h-20z"/>`,
  party: `<path d="M-14-8q14-6 28 0q-2 14-14 16q-12-2-14-16z" fill="none" stroke-width="2.2"/><circle cx="-6" cy="-1" r="2.4"/><circle cx="6" cy="-1" r="2.4"/><path d="M-5 5q5 3 10 0" fill="none" stroke-width="1.6"/>`,
  battle: `<path d="M-13-13L11 11M13-13L-11 11" stroke-width="3" stroke-linecap="round"/><path d="M5 9l6-6M-5 9l-6-6" stroke-width="2.4"/>`,
  arcade: `<rect x="-13" y="6" width="26" height="8" rx="2"/><path d="M0 6V-6" stroke-width="3" stroke-linecap="round"/><circle cy="-9" r="5.5"/><circle cx="8" cy="10" r="1.6" fill="#efe4cb" stroke="none"/>`,
};
/** An open place's crest: a House-coloured medallion with a gilt rim and its emblem, floating gently over the plan. */
function crest(p) {
  const r = p.hall ? 26 : 34, k = r / 22;
  return `<g class="cp-crest" transform="translate(${p.ax} ${p.ay})"><g class="cp-bob" style="--d:${(p.letter.charCodeAt(0) % 5) * -0.7}s">
    <circle class="cp-glow" r="${r + 10}"/><circle r="${r + 4}" fill="#c9a24a" stroke="${INK}" stroke-width="1.4"/>
    <circle r="${r}" fill="var(--acc)" stroke="${INK}" stroke-width="1.2"/><circle r="${r - 4}" fill="none" stroke="#efe4cb" stroke-width=".9" stroke-dasharray="2 3" class="cp-turn"/>
    <g transform="scale(${n(k)})" fill="${INK}" stroke="${INK}" stroke-width="1">${EMBLEM[p.id] || ""}</g></g></g>`;
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The village on the right edge (the template's street blocks), cut by lanes. */
function village() {
  let s = "";
  const rnd = mulberry(7);
  for (let y = 100; y < 860; y += 46) {
    if ((y - 100) % 184 === 138) { s += line(1335, y + 20, 1550, y + 20, .5, INK, .5); continue; }
    for (let x = 1336; x < 1545; x += 54) {
      const w = 40 + rnd() * 8, h = 34 + rnd() * 6;
      if (x + w > 1548) continue;
      s += rect(x, y, w, h, `fill="url(#hatch)" stroke="${INK}" stroke-width=".7" opacity=".6"`);
      if (rnd() > .45) s += rect(x + 6, y + 6, w - 12, h - 12, `fill="${PAPER}" stroke="${INK}" stroke-width=".4" opacity=".7"`);
    }
  }
  return s;
}

/** The rococo cartouche with the title and the letter legend. */
function cartouche(places, esc) {
  const x = 1168, y = 884, w = 378, h = 162;
  const scroll = (sx, sy, dx, dy) => `<path d="M${sx} ${sy}c${dx * 30} ${dy * -18} ${dx * 54} ${dy * 6} ${dx * 36} ${dy * 26}s${dx * -34} ${dy * 4} ${dx * -20} ${dy * -12}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
  let s = `<g class="cp-cart">`;
  s += `<path d="M${x + 30} ${y}Q${x + w / 2} ${y - 30} ${x + w - 30} ${y}Q${x + w + 16} ${y + h / 2} ${x + w - 30} ${y + h}Q${x + w / 2} ${y + h + 24} ${x + 30} ${y + h}Q${x - 16} ${y + h / 2} ${x + 30} ${y}Z" fill="${PAPER}" stroke="${INK}" stroke-width="2.2"/>`;
  s += `<path d="M${x + 42} ${y + 9}Q${x + w / 2} ${y - 18} ${x + w - 42} ${y + 9}Q${x + w + 3} ${y + h / 2} ${x + w - 42} ${y + h - 9}Q${x + w / 2} ${y + h + 12} ${x + 42} ${y + h - 9}Q${x - 3} ${y + h / 2} ${x + 42} ${y + 9}Z" fill="none" stroke="${INK}" stroke-width=".8" stroke-dasharray="2 3"/>`;
  s += scroll(x + 12, y + 6, -1, 1) + scroll(x + w - 12, y + 6, 1, 1) + scroll(x + 12, y + h - 6, -1, -1) + scroll(x + w - 12, y + h - 6, 1, -1);
  s += `<path d="${star(x + w / 2, y - 22, 12, 4.5, 4)}" fill="${INK}"/><circle cx="${x + w / 2}" cy="${y - 22}" r="18" fill="${PAPER}" fill-opacity=".001" stroke="${INK}" stroke-width=".8"/>`;
  s += `<text x="${x + w / 2}" y="${y + 30}" text-anchor="middle" class="cp-title">Plan of the Oracle's Castle</text>`;
  s += `<text x="${x + w / 2}" y="${y + 50}" text-anchor="middle" class="cp-sub">and the Common Grounds of Science is Magic</text>`;
  s += line(x + 100, y + 60, x + w - 100, y + 60, .8);
  places.forEach((p, i) => {
    const per = Math.ceil(places.length / 2), col = i < per ? 0 : 1, row = i % per, lx = x + 50 + col * 160, ly = y + 80 + row * (per > 4 ? 17 : 21);
    s += `<text x="${lx}" y="${ly}" class="cp-leg${p.open ? "" : " shut"}"><tspan class="cp-legl">${p.letter}.</tspan> ${esc(p.name.replace(/^The /, ""))}${p.open ? "" : " (sealed)"}</text>`;
  });
  return s + `</g>`;
}

function compass(cx, cy) {
  let s = `<g class="cp-compass"><circle cx="${cx}" cy="${cy}" r="46" fill="${PAPER}" stroke="${INK}" stroke-width="1"/><circle cx="${cx}" cy="${cy}" r="38" fill="none" stroke="${INK}" stroke-width=".5" stroke-dasharray="1 3"/>`;
  s += `<path d="${star(cx, cy, 44, 9, 4)}" fill="url(#hatch2)" stroke="${INK}" stroke-width="1"/><path d="${star(cx, cy, 26, 7, 4)}" transform="rotate(45 ${cx} ${cy})" fill="none" stroke="${INK}" stroke-width=".8"/>`;
  return s + `<text x="${cx}" y="${cy - 52}" text-anchor="middle" class="cp-n">N</text></g>`;
}

/** The seal laid over a locked place. */
const seal = (x, y) => `<g class="cp-seal"><circle cx="${x}" cy="${y}" r="19" fill="#8e2a1f" stroke="#5e1810" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="14" fill="none" stroke="#d9a08f" stroke-width=".7" stroke-dasharray="1.5 2"/><path d="M${x - 5} ${y - 1}v-4a5 5 0 0 1 10 0v4M${x - 7} ${y - 1}h14v9h-14z" fill="none" stroke="#f0d2c4" stroke-width="1.4"/></g>`;

/** Cinzel at 14px, letter-spaced: a close-enough width for the name plaques. */
const textW = (s) => s.replace(/^The /, "").length * 11.6;

/** The whole plan. places: placesFor(...) from castle.js (id, open, here). Frank 2026-12-02: the critical places are
 *  spread across the country, each with a character of its own: the Oracle's château at the heart, the Alchemist's
 *  works in the town, the Observatory on its hill in the northern fields, the Séance Parlour in a clearing of the
 *  hunting forest, the Scriptorium an abbey across the river, and the ⛲ Common Grounds square below the château
 *  with the Battle Grounds out at the tilting yard where the three roads meet. */
export function castlePlanSvg(places, esc) {
  const P = Object.fromEntries(places.map((p) => [p.id, p]));
  const pl = PLAN_PLACES.map((q) => ({ ...q, ...(P[q.id] || { open: true }) }));
  const Q = Object.fromEntries(pl.map((p) => [p.id, p]));
  const col = (id) => (Q[id].open ? INK : DIM);
  const open = (id) => `class="cp-place${Q[id].open ? " open" : " shut"}" data-place="${id}"`;
  const rnd = mulberry(23);
  let g = "";

  // ── The country: fields, forest, river, roads, town ──
  const patch = (x0, y0, x1, y1, cw, ch, skip) => {
    for (let y = y0; y < y1; y += ch) for (let x = x0; x < x1; x += cw) {
      const w = Math.min(cw - 6, x1 - x - 4), h = Math.min(ch - 6, y1 - y - 4);
      if (w < 24 || h < 24 || (skip && skip(x + w / 2, y + h / 2))) continue;
      const a = [0, 30, 60, 90, 120, 150][Math.floor(rnd() * 6)];
      g += rect(x, y, w, h, `fill="url(#furrow${a})" stroke="${INK}" stroke-width=".7"`);
      if (rnd() > .72) g += trees(x, y + h + 3, x + w, y + h + 3, 9, 1.4);
    }
  };
  const nearObs = (x, y) => Math.hypot(x - 1780, y - 215) < 200;
  patch(680, 52, 1960, 330, 96, 70, (x, y) => nearObs(x, y) || Math.abs(x - 1200) < 40);
  
  patch(1690, 1300, 1800, 1606, 110, 72);
  // The hunting forest west of the river, cut by two stars of rides; the Parlour stands in the northern clearing.
  g += rect(46, 46, 520, 1250, `fill="url(#woods)" stroke="none"`);
  for (const [cx, cy, r] of [[300, 520, 360], [300, 1080, 260]]) {
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; g += `<path d="M${cx} ${cy}L${n(cx + Math.cos(a) * r)} ${n(cy + Math.sin(a) * r)}" stroke="${PAPER}" stroke-width="12"/>` + line(cx, cy, cx + Math.cos(a) * r, cy + Math.sin(a) * r, .5, INK, .7); }
  }
  g += `<circle cx="300" cy="520" r="190" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/>` + trees(300 + 182, 520, 300 + 182, 520) ;
  g += `<circle cx="300" cy="520" r="182" fill="none" stroke="${INK}" stroke-width=".5" stroke-dasharray="1 5"/>`;
  g += `<circle cx="300" cy="1080" r="30" fill="${PAPER}" stroke="${INK}" stroke-width="1"/>`;
  g += rect(46, 46, 520, 1250, `fill="none" stroke="${INK}" stroke-width="1.2"`);
  // The river: down from the north, bending east under the Common Grounds and on out of the sheet.
  const river = "M620 30C600 300 650 560 620 820S640 1150 720 1210S900 1250 1100 1245H1560C1700 1245 1760 1300 1880 1300S2150 1250 2370 1270";
  g += `<path d="${river}" fill="none" stroke="${INK}" stroke-width="46"/><path d="${river}" fill="none" stroke="#e2d6bb" stroke-width="43"/><path d="${river}" fill="none" stroke="url(#waterp)" stroke-width="42"/>`;
  for (const [bx, by] of [[620, 520], [620, 1000]]) g += rect(bx - 40, by - 10, 80, 20, `fill="${PAPER}" stroke="${INK}" stroke-width="1.2"`) + line(bx - 36, by - 5, bx + 36, by - 5, .5) + line(bx - 36, by + 5, bx + 36, by + 5, .5);
  g += rect(1182, 1222, 36, 48, `fill="${PAPER}" stroke="${INK}" stroke-width="1.2"`) + rect(722, 1224, 36, 46, `fill="${PAPER}" stroke="${INK}" stroke-width="1.2"`);
  // Roads: the grand avenue north, the cross road, the forest ride to the Parlour, the east road to the town.
  const road = (d) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="22"/><path d="${d}" fill="none" stroke="${PAPER}" stroke-width="20"/>`;
  g += road("M1200 30V330") + road("M660 170H1590") + road("M640 520H1000") + road("M1420 520H1975") + road("M740 1250V1330");
  g += trees(1186, 36, 1186, 326, 10, 2) + trees(1214, 36, 1214, 326, 10, 2) + trees(670, 155, 1585, 155, 11, 1.7) + trees(670, 185, 1585, 185, 11, 1.7);
  g += trees(1430, 505, 1965, 505, 11, 1.7) + trees(1430, 535, 1965, 535, 11, 1.7);
  // The patte d'oie: three roads fanning south from the Party Room bridge, meeting at the tilting yard's rond-point.
  for (const ex of [920, 1200, 1640]) {
    const ang = Math.atan2(1606 - 1320, ex - 1200), ox = Math.sin(ang) * 12, oy = -Math.cos(ang) * 12;
    g += `<path d="M${n(1200 - ox)} ${n(1320 - oy)}L${n(ex - ox)} ${n(1606 - oy)}M${n(1200 + ox)} ${n(1320 + oy)}L${n(ex + ox)} ${n(1606 + oy)}" fill="${PAPER}" stroke="${INK}" stroke-width="1"/>`;
    g += trees(1200 - ox * 1.9, 1320 - oy * 1.9, ex - ox * 1.9, 1606 - oy * 1.9, 11, 1.8) + trees(1200 + ox * 1.9, 1320 + oy * 1.9, ex + ox * 1.9, 1606 + oy * 1.9, 11, 1.8);
  }
  g += road("M1200 1270V1320") + `<circle cx="1200" cy="1320" r="36" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/>`;
  // The town to the east, around the Alchemist's works.
  const town = (x0, y0, x1, y1, skip) => {
    for (let y = y0; y < y1; y += 58) for (let x = x0; x < x1; x += 66) {
      const w = 50 + rnd() * 10, h = 44 + rnd() * 8;
      if (rnd() < .1 || x + w > x1 || y + h > y1 || (skip && skip(x + w / 2, y + h / 2))) continue;
      g += rect(x, y, w, h, `fill="url(#hatch)" stroke="${INK}" stroke-width=".8"`);
      if (rnd() > .4) g += rect(x + 8, y + 8, w - 16, h - 16, `fill="${PAPER}" stroke="${INK}" stroke-width=".5"`);
      if (rnd() > .8) g += line(x + w / 2, y, x + w / 2, y + h, .6);
    }
  };
  town(1985, 52, 2360, 1200, (x, y) => (x > 2010 && x < 2330 && y > 600 && y < 900) || Math.abs(y - 520) < 30);
  town(1660, 1000, 1960, 1200);
  g += `<text x="2170" y="1192" text-anchor="middle" class="cp-town">The Town</text>`;

  // ── B · The Alchemist's House: walled works in the town, with its flask garden ──
  const wing = (id, x, y, kind, flip) => {
    const c = col(id);
    let s = `<g ${open(id)}>` + rect(x, y, 300, 230, `fill="${PAPER}" stroke="${c}" stroke-width="2.4"`) + rect(x + 6, y + 6, 288, 218, `fill="none" stroke="${c}" stroke-width=".6"`);
    for (const [tx, ty] of [[x, y], [x + 300, y], [x, y + 230], [x + 300, y + 230]]) s += `<circle cx="${tx}" cy="${ty}" r="10" fill="url(#hatch2)" stroke="${c}" stroke-width="1.4"/>`;
    const py = flip ? y + 150 : y + 18;
    s += block(x + 105, py, 90, 62, c, 14) + block(x + 77, py + 9, 28, 44, c) + block(x + 195, py + 9, 28, 44, c);
    s += trees(x + 16, flip ? y + 136 : y + 94, x + 284, flip ? y + 136 : y + 94, 10, 1.6, c);
    return s + parterre(x + 18, flip ? y + 18 : y + 104, 264, 108, kind, c) + `</g>`;
  };
  g += wing("alchemist", 2020, 620, "flask");
  for (let i = 0; i < 3; i++) g += `<path d="M${2090 + i * 70} 640c-6-14 6-18 0-30" fill="none" stroke="${col("alchemist")}" stroke-width=".8"/>`;

  // ── D · The Séance Parlour: a pavilion with its maze, alone in the forest clearing ──
  g += wing("parlour", 150, 405, "maze", true);

  // ── C · The Observatory: a round tower on a terraced hill in the northern fields ──
  { const c = col("observatory"), cx = 1780, cy = 215;
    let s = `<g ${open("observatory")}>`;
    for (const [r, w] of [[165, 1.4], [140, .7], [115, 1.2], [86, 1.8]]) s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${PAPER}" stroke="${c}" stroke-width="${w}"/>`;
    for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; s += line(cx + Math.cos(a) * 115, cy + Math.sin(a) * 115, cx + Math.cos(a) * 140, cy + Math.sin(a) * 140, .6, c); }
    s += `<circle cx="${cx}" cy="${cy}" r="153" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="1 9" stroke-linecap="round"/>`;
    s += parterre(cx - 62, cy - 62, 124, 124, "star", c);
    s += `<circle cx="${cx}" cy="${cy}" r="34" fill="url(#hatch2)" stroke="${c}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="20" fill="${PAPER}" stroke="${c}" stroke-width="1"/><path d="M${cx - 20} ${cy}h40" stroke="${c}" stroke-width="1"/>`;
    g += s + `</g>`; }

  // ── E · The Scriptorium: an abbey across the river, cloister and cruciform church among the southern fields ──
  { const c = col("scriptorium"), x = 600, y = 1340;
    let s = `<g ${open("scriptorium")}>` + rect(x - 20, y - 20, 320, 270, `fill="${PAPER}" stroke="${c}" stroke-width="2"`);
    s += block(x, y, 160, 160, c, 26) + `<rect x="${x + 30}" y="${y + 30}" width="100" height="100" fill="none" stroke="${c}" stroke-width=".8" stroke-dasharray="3 3"/>` + parterre(x + 44, y + 44, 72, 72, "script", c);
    s += `<path d="M${x + 175} ${y + 70}h110v26h-40v130h-30v-130h-40z" fill="url(#hatch2)" stroke="${c}" stroke-width="1.6"/><circle cx="${x + 230}" cy="${y + 83}" r="10" fill="${PAPER}" stroke="${c}" stroke-width="1"/>`;
    s += parterre(x, y + 175, 160, 60, "grid", c) + trees(x + 175, y + 10, x + 285, y + 10, 10, 1.8, c);
    g += s + `</g>`; }

  // ── A · The Oracle Chamber: the château at the heart, with its gardens and groves ──
  { const oc = col("oracle"), X = 1050, Y = 360;
    let s = `<g ${open("oracle")}>`;
    s += block(X, Y, 300, 56, oc) + block(X, Y + 56, 62, 160, oc, 12) + block(X + 238, Y + 56, 62, 160, oc, 12);
    s += rect(X + 62, Y + 56, 176, 160, `fill="${PAPER}" stroke="${oc}" stroke-width=".8"`) + `<path d="M${X + 62} ${Y + 216}h176" stroke="${oc}" stroke-width="1.4" stroke-dasharray="4 3"/>`;
    s += parterre(X + 76, Y + 116, 148, 86, "star", oc);
    s += `<circle cx="1200" cy="${Y + 58}" r="40" fill="${PAPER}" stroke="${oc}" stroke-width="2.2"/><circle cx="1200" cy="${Y + 58}" r="31" fill="url(#hatch2)" stroke="${oc}" stroke-width="1"/><path d="${star(1200, Y + 58, 20, 7, 8)}" fill="${PAPER}" stroke="${oc}" stroke-width="1"/>`;
    for (const tx of [X, X + 300]) for (const ty of [Y, Y + 216]) s += `<circle cx="${tx}" cy="${ty}" r="13" fill="url(#hatch2)" stroke="${oc}" stroke-width="1.6"/>`;
    g += s + `</g>`; }
  g += parterre(1090, 600, 220, 150, "broderie") + trees(1080, 590, 1080, 1060, 10, 1.8) + trees(1320, 590, 1320, 1060, 10, 1.8);
  g += bosquet(700, 360, 150, 150) + bosquet(870, 360, 150, 150) + bosquet(1380, 360, 150, 150) + bosquet(1550, 360, 150, 150);
  g += bosquet(700, 600, 150, 150) + bosquet(870, 600, 150, 150) + bosquet(1380, 600, 150, 150) + bosquet(1550, 600, 150, 150);
  g += parterre(700, 800, 320, 120, "grid") + parterre(1380, 800, 320, 120, "grid") + parterre(700, 950, 320, 110, "broderie") + parterre(1380, 950, 320, 110, "broderie");

  // ── ⛲ The Common Grounds: the walled square with the fountain, the Board Room and the Party Room ──
  g += `<g class="cp-grounds"><rect x="1040" y="780" width="320" height="400" fill="url(#gravel)" stroke="${INK}" stroke-width="1.8"/><rect x="1048" y="788" width="304" height="384" fill="${PAPER}" fill-opacity=".001" stroke="${INK}" stroke-width=".6" stroke-dasharray="4 4"/>`;
  g += `<circle cx="1200" cy="860" r="38" fill="url(#waterfill)" stroke="${INK}" stroke-width="1.8"/><circle cx="1200" cy="860" r="46" fill="none" stroke="${INK}" stroke-width=".7"/><circle cx="1200" cy="860" r="10" fill="${PAPER}" stroke="${INK}" stroke-width="1"/>`;
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g += line(1200 + Math.cos(a) * 12, 860 + Math.sin(a) * 12, 1200 + Math.cos(a) * 34, 860 + Math.sin(a) * 34, .6); }
  g += `<rect x="1090" y="795" width="220" height="20" fill="${PAPER}"/><text x="1200" y="810" text-anchor="middle" class="cp-yard">⛲ The Common Grounds</text></g>`;
  g += `<g ${open("board")}>${parterre(1150, 955, 100, 100, "chess")}</g>`;
  g += `<g ${open("party")}><circle cx="1200" cy="1128" r="40" fill="none" stroke="${INK}" stroke-width="1.4"/><circle cx="1200" cy="1128" r="28" fill="url(#hatch2)" stroke="${INK}" stroke-width="1.8"/><circle cx="1200" cy="1128" r="15" fill="${PAPER}" stroke="${INK}" stroke-width="1"/>`;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g += `<circle cx="${n(1200 + Math.cos(a) * 34)}" cy="${n(1128 + Math.sin(a) * 34)}" r="2.4" fill="${INK}"/>`; }
  g += `<path d="${star(1200, 1128, 9, 3.5, 5)}" fill="${INK}"/></g>`;
  // ── I · The Arcade (2026-12-16): a round pavilion on the east bank, off the Common Grounds square by its own walk ──
  g += `<path d="M1360 1150H1486" stroke="${INK}" stroke-width="18"/><path d="M1360 1150H1486" stroke="${PAPER}" stroke-width="16"/>` + trees(1366, 1137, 1480, 1137, 10, 1.5) + trees(1366, 1163, 1480, 1163, 10, 1.5);
  g += `<g ${open("arcade")}><circle cx="1530" cy="1150" r="56" fill="${PAPER}" stroke="${col("arcade")}" stroke-width="1.2" stroke-dasharray="2 4"/><circle cx="1530" cy="1150" r="44" fill="url(#hatch2)" stroke="${col("arcade")}" stroke-width="2"/><circle cx="1530" cy="1150" r="30" fill="${PAPER}" stroke="${col("arcade")}" stroke-width="1"/>`;
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; g += `<circle cx="${n(1530 + Math.cos(a) * 50)}" cy="${n(1150 + Math.sin(a) * 50)}" r="3" fill="${col("arcade")}"/>`; }
  g += `</g>`;
  // ── G · The Battle Grounds: the tilting yard south of the rond-point, between the roads ──
  g += `<g ${open("battle")}>${parterre(1110, 1380, 180, 150, "lists")}</g>`;

  // Letters, name plaques, highlights and seals over the drawing.
  let over = "";
  for (const p of pl) {
    const tw = textW(p.name), x0 = p.ax - (tw + 30) / 2;
    over += `<g class="cp-hot${p.open ? " open" : " shut"}${p.here ? " here" : ""}" data-place="${p.id}" tabindex="${p.open && !p.here ? 0 : -1}" role="button" aria-label="${esc(p.name)}${p.here ? ", you are here" : p.open ? "" : ", locked"}" style="--acc:${p.accent}">`;
    over += `<circle class="cp-halo" cx="${p.ax}" cy="${p.ay}" r="${p.hall ? 50 : 80}"/>`;
    over += `<g class="cp-tag"><rect class="cp-plq" x="${n(x0 - 6)}" y="${p.ly - 25}" width="${n(tw + 48)}" height="34" rx="4"/><circle cx="${n(x0 + 9)}" cy="${p.ly - 8}" r="12"/><text x="${n(x0 + 9)}" y="${p.ly - 3}" text-anchor="middle" class="cp-let">${p.letter}</text>`;
    over += `<text x="${n(x0 + 28)}" y="${p.ly}" class="cp-lab">${esc(p.name.replace(/^The /, ""))}</text></g>`;
    if (!p.open) over += seal(p.ax, p.ay); else over += crest(p);
    const yy = p.open ? p.ay - (p.hall ? 26 : 34) - 22 : p.ay; // "you are here" sits on top of the crest
    if (p.here) over += `<g class="cp-you"><circle cx="${p.ax}" cy="${yy}" r="9"/><circle class="cp-ring" cx="${p.ax}" cy="${yy}" r="9"/></g>`;
    over += `</g>`;
  }

  return `<svg class="cp-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Plan of the Oracle's Castle">
  <defs>
    <pattern id="hatch" width="3.5" height="3.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V3.5" stroke="${INK}" stroke-width=".55" opacity=".7"/></pattern>
    <pattern id="hatch2" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V3M0 0H3" stroke="${INK}" stroke-width=".5" opacity=".75"/></pattern>
    <pattern id="rows" width="6" height="4" patternUnits="userSpaceOnUse"><path d="M0 2H6" stroke="${INK}" stroke-width=".5" opacity=".55"/></pattern>
    <pattern id="woods" width="12" height="10" patternUnits="userSpaceOnUse"><path d="M1 7q2.5-5 5 0M7 3q2.5-5 5 0M3 10q2-4 4 0M9 9v-3M2 3v-2" fill="none" stroke="${INK}" stroke-width=".6" opacity=".85"/></pattern>
    ${[0, 30, 60, 90, 120, 150].map((a) => `<pattern id="furrow${a}" width="7" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(${a})"><path d="M0 2.5H7" stroke="${INK}" stroke-width=".45" opacity=".55"/></pattern>`).join("")}
    <pattern id="gravel" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r=".5" fill="${INK}" opacity=".35"/><circle cx="6.5" cy="7" r=".5" fill="${INK}" opacity=".3"/></pattern>
    <pattern id="waterp" width="18" height="7" patternUnits="userSpaceOnUse"><path d="M0 3.5q4.5-3 9 0t9 0" fill="none" stroke="${INK}" stroke-width=".55" opacity=".45"/></pattern>
    <radialGradient id="waterfill"><stop offset="0" stop-color="#d9ccae"/><stop offset="1" stop-color="#cbbd9c"/></radialGradient>
    <radialGradient id="paper" cx="50%" cy="46%" r="78%"><stop offset="0" stop-color="#f6eed9"/><stop offset=".65" stop-color="${PAPER}"/><stop offset=".92" stop-color="#ddc9a2"/><stop offset="1" stop-color="#c8ad7f"/></radialGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .36  0 0 0 0 .22  0 0 0 .35 -.05"/></filter>
    <filter id="foxing" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="4" seed="11"/><feColorMatrix values="0 0 0 0 .62  0 0 0 0 .48  0 0 0 0 .28  0 0 0 1.4 -.75"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#paper)"/>
  <rect width="${W}" height="${H}" filter="url(#grain)" opacity=".55"/>
  <rect width="${W}" height="${H}" filter="url(#foxing)" opacity=".5"/>
  <path d="M${W / 2} 0V${H}M0 ${H / 2}H${W}" stroke="#8a7350" stroke-width="1.2" opacity=".22"/><path d="M${W / 2 + 2} 0V${H}M0 ${H / 2 + 2}H${W}" stroke="#fff8e6" stroke-width="1" opacity=".5"/>
  <rect x="22" y="22" width="${W - 44}" height="${H - 44}" fill="none" stroke="#b9a684" stroke-width="1.5" opacity=".7"/>
  <rect x="30" y="30" width="${W - 60}" height="${H - 60}" fill="none" stroke="${INK}" stroke-width="2.6"/>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="${INK}" stroke-width=".8"/>
  <g>${g}</g>
  <g transform="translate(450 318) scale(1.2)">${cartouche(pl, esc)}</g>
  <g transform="translate(-28 1290) scale(1.5)">${compass(160, 120)}</g>
  ${over}
</svg>`;
}

export const CASTLE_PLAN_CSS = `
.table.castle{background:#2a2118;display:flex;align-items:center;justify-content:center;padding:4px}
.cp-svg{width:100%;height:100%;max-height:100%}
.cp-title{font:italic 700 26px "Cormorant Garamond",Georgia,serif;fill:${INK}}
.cp-sub{font:italic 600 15px "Cormorant Garamond",Georgia,serif;fill:${INK}}
.cp-leg{font:italic 600 14px "Cormorant Garamond",Georgia,serif;fill:${INK}}.cp-leg.shut{fill:#9a8d74}.cp-legl{font-style:normal;font-weight:700}
.cp-n{font:700 16px Cinzel,serif;fill:${INK}}
.cp-town{font:italic 600 18px "Cormorant Garamond",Georgia,serif;fill:${INK}}
.cp-yard{font:italic 700 15px "Cormorant Garamond",Georgia,serif;fill:${INK};letter-spacing:.04em}
.cp-plq{fill:${PAPER};fill-opacity:.88;stroke:${INK};stroke-width:.8}
.cp-lab{font:italic 700 25px "Cormorant Garamond",Georgia,serif;fill:${INK}}
.cp-let{font:700 14px Cinzel,serif;fill:${PAPER}}
.cp-tag circle{fill:var(--acc);stroke:${INK};stroke-width:.8}
.cp-hot.shut .cp-tag circle{fill:${DIM}}.cp-hot.shut .cp-lab{fill:#9a8d74}.cp-hot.shut .cp-plq{stroke:${DIM}}
.cp-hot{cursor:pointer;outline:none}.cp-hot.shut{cursor:not-allowed}
.cp-halo{fill:var(--acc);opacity:0;mix-blend-mode:multiply;transition:opacity .25s}
.cp-hot.open .cp-halo{opacity:.16}.cp-hot.open:hover .cp-halo,.cp-hot.open:focus-visible .cp-halo{opacity:.42}
.cp-place.shut{opacity:.45}
.cp-you circle{fill:#b0302a;stroke:${PAPER};stroke-width:2}.cp-you .cp-ring{fill:none;stroke:#b0302a;animation:cp-ping 1.8s ease-out infinite;transform-origin:center;transform-box:fill-box}
@keyframes cp-ping{from{stroke-width:3;opacity:1;transform:scale(1)}to{stroke-width:1;opacity:0;transform:scale(4)}}
.cp-crest{pointer-events:none}.cp-bob{animation:cp-bob 4.2s ease-in-out infinite var(--d,0s)}
@keyframes cp-bob{50%{transform:translateY(-7px)}}
.cp-glow{fill:var(--acc);opacity:.28;animation:cp-glow 3s ease-in-out infinite var(--d,0s)}@keyframes cp-glow{50%{opacity:.08}}
.cp-turn{animation:cp-turn 24s linear infinite;transform-origin:center;transform-box:fill-box}@keyframes cp-turn{to{transform:rotate(360deg)}}
.cp-hot.open:hover .cp-glow,.cp-hot.open:focus-visible .cp-glow{opacity:.6;animation:none}
@media (prefers-reduced-motion: reduce){.cp-you .cp-ring,.cp-bob,.cp-glow,.cp-turn{animation:none}}
`;
