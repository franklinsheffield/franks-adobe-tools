// Chance and countdown icons, one per House (Board Room playtest 03/12/2026, fix 22: "candles everywhere"). Wherever a
// game counts down lost chances, the icon follows the House you are playing in: the Séance Parlour keeps its candles,
// the Scriptorium burns through round wax seals with an embossed quill, the Oracle's moons wane, Vell's flasks drain and
// Altair's comets burn out. Halls and unknown Houses keep the classic candle.

/** Per House: the icon, its words, what losing one does, and the sound it makes. */
export const CHANCE = {
  oracle:      { id: "moon",   one: "moon",     many: "moons",     lose: "wanes",       lost: "waned",   mini: "🌙" },
  alchemist:   { id: "flask",  one: "flask",    many: "flasks",    lose: "drains",      lost: "drained", mini: "🧪" },
  observatory: { id: "comet",  one: "comet",    many: "comets",    lose: "burns out",   lost: "burnt out", mini: "☄️" },
  parlour:     { id: "candle", one: "candle",   many: "candles",   lose: "snuffs out",  lost: "snuffed", mini: "🕯️" },
  scriptorium: { id: "seal",   one: "wax seal", many: "wax seals", lose: "cracks",      lost: "cracked", mini: "seal" },
};
/** The chance set for a House id; anything else (the Board Room, the Party Room) keeps candles. */
export const chanceFor = (houseId) => CHANCE[houseId] || CHANCE.parlour;

// Small inline drawings. Candles keep the old markup so equipped candle colours (--cw1/--cf1) still apply.
const SEAL_EDGE = (() => { let d = ""; for (let k = 0; k < 24; k++) { const a = (k * Math.PI * 2) / 24, r = k % 2 ? 10.2 : 11.4; d += (k ? "L" : "M") + (12 + r * Math.cos(a)).toFixed(2) + " " + (12 + r * Math.sin(a)).toFixed(2); } return d + "Z"; })();
const ART = {
  moon: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ci-glow" cx="12" cy="12" r="11" fill="#F7E7B4" opacity=".25"/><circle cx="12" cy="12" r="8.5" fill="#F7E7B4"/><circle cx="9" cy="10" r="1.6" fill="#E2CF8E"/><circle cx="14.5" cy="15" r="1.1" fill="#E2CF8E"/><circle class="ci-shade" cx="12" cy="12" r="8.7" fill="#14102A"/><circle cx="12" cy="12" r="8.6" fill="none" stroke="#F7E7B4" stroke-width=".8" opacity=".45"/></svg>`,
  flask: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 2.5h5v6.2l5 8.6a3 3 0 0 1-2.6 4.6H7.1a3 3 0 0 1-2.6-4.6l5-8.6z" fill="rgba(200,240,255,.18)" stroke="#CFE9F2" stroke-width="1.2"/><path class="ci-liquid" d="M7 14.5h10l2.2 3.6a2 2 0 0 1-1.7 3H6.5a2 2 0 0 1-1.7-3z" fill="#3EE6A8"/><circle class="ci-bub" cx="11" cy="17" r=".9" fill="#E8FFF6"/><circle class="ci-bub b2" cx="13.6" cy="18.4" r=".6" fill="#E8FFF6"/></svg>`,
  comet: `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="ci-tail" d="M15 9 2 3.5 13 12.5z" fill="#22E5FF" opacity=".55"/><path class="ci-tail" d="M15 9 5 9.5 13.5 13z" fill="#9FF3FF" opacity=".6"/><circle class="ci-head" cx="16" cy="12" r="4.6" fill="#E8FDFF"/><circle cx="16" cy="12" r="2.2" fill="#fff"/></svg>`,
  seal: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SEAL_EDGE}" fill="#A3201A"/><circle cx="12" cy="12" r="8" fill="#C0392B"/><circle cx="12" cy="12" r="6.6" fill="none" stroke="#7E1712" stroke-width=".9"/><path d="M15.6 6.8c-2.6.6-5.4 3.6-6.6 8.2l.9.4c.6-1.4 1.4-2.6 2.2-3.4 1.6-.3 2.9-1.4 3.5-3.3-.7.4-1.5.6-2.2.6.9-.6 1.6-1.5 2.2-2.5z" fill="#7E1712"/><path d="M15.2 6.4c-2.6.6-5.4 3.6-6.6 8.2" fill="none" stroke="#E8746A" stroke-width=".5" opacity=".8"/><ellipse cx="9" cy="8" rx="2.4" ry="1.2" fill="#fff" opacity=".22" transform="rotate(-30 9 8)"/><path class="ci-crack" d="M5 10l3.5 1.5-1 3 4 1-1.5 3.5" fill="none" stroke="#2B0705" stroke-width="1.1" stroke-linecap="round"/></svg>`,
};

/** One icon in a row. state: "on" | "out" (already lost) | "lose" (being lost now, animated). i = its place, for staggers. */
export function chanceIcon(houseId, state = "on", i = 0) {
  const C = chanceFor(houseId), cls = state === "on" ? "" : state === "lose" ? " snuff" : " out";
  if (C.id === "candle") return `<span class="gm-candle ci ci-candle${cls}" style="--i:${i}"><i class="gm-flame"></i><b></b></span>`;
  return `<span class="ci ci-${C.id}${cls}" style="--i:${i}">${ART[C.id]}</span>`;
}
/** A row of `of` icons with `left` still on; `losing` (an index) plays the lose animation on that one. */
export function chanceRow(houseId, left, of, losing = -1, cls = "gm-candles") {
  const C = chanceFor(houseId);
  return `<div class="${cls} ci-row" data-chance="${C.id}" aria-label="${left} of ${of} ${C.many} left">${Array.from({ length: of }, (_, i) =>
    chanceIcon(houseId, i < left ? "on" : i === losing ? "lose" : "out", i)).join("")}</div>`;
}
/** A one-glyph token for counters in text: an emoji, or a tiny wax seal for the Scriptorium (no emoji exists). */
export function chanceMini(houseId) {
  const C = chanceFor(houseId);
  return C.mini === "seal" ? `<span class="ci-mini">${ART.seal}</span>` : C.mini;
}
/** Swap the candle words in a line for this House's: "candle" → "wax seal", "snuffs a candle" → "cracks a wax seal". */
export function chanceWords(line, houseId) {
  const C = chanceFor(houseId); if (C.id === "candle" || typeof line !== "string") return line;
  return line
    .replace(/snuffs a candle/g, `costs a ${C.one}`)
    .replace(/snuffed candle/g, `${C.lost} ${C.one}`)
    .replace(/candles burn out/g, `${C.many} are gone`)
    .replace(/candles still lit/g, `${C.many} left`).replace(/candles lit/g, `${C.many} left`)
    .replace(/Relights/g, "Restores")
    .replace(/The last candle gutters out/g, `The last ${C.one} ${C.lose}`)
    .replace(/by candle stub/g, `with one ${C.one} to spare`).replace(/with the wax running low/g, `with your ${C.many} running low`)
    .replace(/the candles barely flickered/g, `you barely lost a ${C.one}`).replace(/Keep more candles lit/g, `Keep more ${C.many}`)
    .replace(/One more candle burns/g, `One ${C.one} comes back`).replace(/Relight and deal again/g, "Deal again")
    .replace(/keep them lit/g, "keep them")
    .replace(/All the candles are out/g, `Every ${C.one} is gone`)
    .replace(/relight the candles/g, `try again`)
    .replace(/One candle left/g, `One ${C.one} left`).replace(/Two candles left/g, `Two ${C.many} left`)
    .replace(/\bcandles\b/g, C.many).replace(/\bcandle\b/g, C.one);
}

/** CSS for every icon but the candle (the candle keeps Memory's gm-candle rules). */
export const CHANCE_CSS = `
.ci-row{align-items:center}
.ci:not(.ci-candle){position:relative;display:inline-flex;width:clamp(18px,4vw,30px);height:clamp(18px,4vw,30px)}
.ci svg{width:100%;height:100%;overflow:visible}.ci-moon svg{overflow:hidden;border-radius:50%}
.ci-mini{display:inline-flex;width:1.05em;height:1.05em;vertical-align:-.15em}.ci-mini svg{width:100%;height:100%}.ci-mini .ci-crack{display:none}
.ci-moon .ci-shade{transform:translateX(18px);transition:transform .6s ease-in}.ci-moon .ci-glow{animation:ci-pulse 2.6s ease-in-out calc(var(--i) * -300ms) infinite}
.ci-moon.out .ci-shade{transform:none}.ci-moon.out .ci-glow{display:none}
.ci-moon.snuff .ci-shade{animation:ci-wane .9s ease-in forwards}.ci-moon.snuff .ci-glow{animation:ci-fade .9s forwards}
@keyframes ci-wane{from{transform:translateX(18px)}to{transform:none}}
.ci-flask .ci-bub{animation:ci-bubble 1.8s ease-in calc(var(--i) * -400ms) infinite}.ci-flask .b2{animation-duration:2.3s}
.ci-flask .ci-liquid{transform-origin:50% 100%;transition:transform .5s}
.ci-flask.out .ci-liquid{transform:scaleY(0)}.ci-flask.out .ci-bub{display:none}
.ci-flask.snuff .ci-liquid{animation:ci-drain .9s ease-in forwards}.ci-flask.snuff{animation:ci-shake .3s 2}
@keyframes ci-drain{to{transform:scaleY(0)}}
@keyframes ci-bubble{0%{transform:translateY(0);opacity:0}30%{opacity:1}100%{transform:translateY(-5px);opacity:0}}
.ci-comet .ci-tail{animation:ci-flick 1.2s ease-in-out calc(var(--i) * -200ms) infinite;transform-origin:16px 12px}
.ci-comet.out{filter:grayscale(1) brightness(.45)}.ci-comet.out .ci-tail{display:none}
.ci-comet.snuff{animation:ci-fall .9s ease-in forwards}
@keyframes ci-fall{to{transform:translate(-6px,10px) scale(.4);opacity:.25;filter:grayscale(1)}}
.ci-seal .ci-crack{opacity:0}.ci-seal{filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}
.ci-seal.out{filter:grayscale(.6) brightness(.55)}.ci-seal.out .ci-crack{opacity:1}
.ci-seal.snuff{animation:ci-shake .25s 2}.ci-seal.snuff .ci-crack{animation:ci-crack .5s .2s ease-out forwards;stroke-dasharray:24;stroke-dashoffset:24;opacity:1}
@keyframes ci-crack{to{stroke-dashoffset:0}}
@keyframes ci-shake{25%{transform:translateX(-2px) rotate(-4deg)}75%{transform:translateX(2px) rotate(4deg)}}
@keyframes ci-pulse{50%{opacity:.5}}@keyframes ci-fade{to{opacity:0}}@keyframes ci-flick{50%{transform:scaleX(.85)}}
@media (prefers-reduced-motion:reduce){.ci *,.ci{animation:none!important;transition:none!important}}
`;
