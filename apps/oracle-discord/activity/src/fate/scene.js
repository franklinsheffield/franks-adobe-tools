// Decks of Fate drawing: the Festival stage. HTML and CSS only, no rules: room.js passes the game and the look.
// Top: the day and show, the Venue's audience seats and the day's tarot Event. Middle: the host's stage (face-down
// until each slot flips) and yours, with gear on each lecturer. Lite mode (perf.js) drops the looping animations.
import { BY_ID, HOUSES, TRICKS, GEAR_SLOTS, VENUE, RARITY } from "./cards.js";
import { EVENTS, TIMES } from "./events.js";
import { numbers, totals, SLOT_NAMES, peekSlots, eventText, twistOf } from "./logic.js";
import { cardBackSvg } from "../cardbacks.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const STAGES = {
  "df-hall": { bg: ["#3b2414", "#120a05"], floor: "#5a3a1e", name: "Lecture hall" },
  "df-tent": { bg: ["#5a1420", "#1a0508"], floor: "#7a5a2a", name: "Fairground tent" },
  "df-dome": { bg: ["#14203f", "#04070f"], floor: "#2b3548", name: "Observatory dome" },
  "df-parlour": { bg: ["#2a1838", "#0a0510"], floor: "#3a2430", name: "Séance parlour" },
  "df-scriptorium": { bg: ["#3a2a1a", "#100a05"], floor: "#4a3a28", name: "Scriptorium" },
  "df-temple": { bg: ["#3a3424", "#0d0b06"], floor: "#8a7a58", name: "Temple" },
};
export const CURTAINS = { "df-c-red": "#8e1b24", "df-c-blue": "#1b3a8e", "df-c-gold": "#b8862b", "df-c-black": "#1a1a1a" };

/** One card face. c: stage instance or { id }. n: numbers from logic.numbers (or the printed ones). */
export function cardHtml(id, { n = null, inst = null, small = false, extra = "" } = {}) {
  const k = BY_ID[id]; if (!k) return "";
  const H = HOUSES[k.house], R = RARITY[k.rarity] || RARITY.common, gem = `<span class="df-rar ${R.id}" title="${R.name}" style="color:${R.color}">${R.icon}</span>`, cls = ["df-card", small ? "sm" : "", inst?.exposed ? "exposed" : "", inst?.accident ? "accident" : "", inst?.sealed || k.trick === "seal" ? "sealed" : ""].filter(Boolean).join(" ");
  if (k.type === "gear") return `<div class="${cls} gear" style="--hc:${H.color}" title="${esc(k.fact)}"><b class="df-h">${gem}${H.emoji} ${esc(k.name)}</b><span class="df-tx">${gearText(k)}</span>${extra}</div>`;
  if (k.type === "spell") return `<div class="${cls} spell" style="--hc:${H.color}" title="${esc(k.fact)}"><b class="df-h">${gem}✨ ${esc(k.name)}</b><span class="df-tx">${esc(k.text)}${k.hazard ? ` · ⚠ ${esc(k.hazard)}` : ""}</span>${extra}</div>`;
  const w = n ? n.w : k.w, p = n ? n.p : k.p, hoax = n ? n.hoax : k.w - k.p >= 3, T = TRICKS[k.trick];
  return `<div class="${cls}${hoax ? " hoax" : ""}" style="--hc:${H.color}" title="${esc(k.fact)}">
    <b class="df-h">${gem}${H.emoji} ${esc(k.name)}</b>
    <span class="df-nums"><i class="w" title="Wonder">✨${w}</i><i class="p" title="Proof">🔬${p}</i></span>
    <span class="df-tags">${T ? `<em title="${esc(T.text)}">${T.icon} ${esc(T.name)}</em>` : ""}${k.hazard || inst?.hazardFrom ? `<em class="dz" title="Danger: an Accident if it meets another Danger card in the same slot">⚠ ${esc(k.hazard || inst.hazardFrom)}</em>` : ""}${k.year != null ? `<em class="yr">${k.year < 0 ? -k.year + " BC" : k.year}</em>` : ""}</span>
    ${inst?.exposed ? `<span class="df-stamp">EXPOSED</span>` : ""}${inst?.accident ? `<span class="df-stamp acc">ACCIDENT</span>` : ""}${extra}</div>`;
}
export function gearText(k) {
  const what = k.stat === "p" ? "Proof" : k.stat === "hoaxw" ? "Wonder to your hoaxes" : "Wonder";
  const sched = { steady: `+${k.amount} ${what} every turn`, warmup: `+${k.amount}, +${k.amount * 2}, +${k.amount * 3} ${what} over a show`, alternating: `+${k.amount} ${what} on turns 1 and 3`, countdown: "On the Finale of its last show: take 1 seat", seal: "Your Finale can't be Debunked" }[k.schedule];
  return `${esc(sched)}${k.time ? ` (${esc(k.time)} only)` : ""}${k.safe.length ? ` · safe from ${esc(k.safe.join(", "))}` : ""}${k.hazard ? ` · ⚠ ${esc(k.hazard)}` : ""} · lasts ${k.shows} show${k.shows > 1 ? "s" : ""}`;
}
/** The tarot Event card for the day. */
export function eventCardHtml(g) {
  const E = EVENTS[g.event];
  return `<div class="df-event${g.reversed ? " rev" : ""}"><span class="df-ev-num">${esc(E.num)}</span><span class="df-ev-sym">${esc(E.sym)}</span><b>${esc(E.name)}</b>
    <span class="df-ev-times">${TIMES.map((t, i) => `<i class="${i === g.show ? "on" : ""}">${t.emoji}</i>`).join("")}</span><small>${esc(eventText(g))}</small>${(() => { const t = twistOf(g); return t ? `<span class="df-twist" style="--sc:${t.color}" title="Twist for this show: a minor card">${esc(t.sym)} <b>${esc(t.name)}</b><br>${esc(t.text)}</span>` : ""; })()}</div>`;
}
const gearRow = (g, s, mini) => `<div class="df-gear${mini ? " mini" : ""}">${GEAR_SLOTS.map(([slot, name, icon]) => { const x = g[s].gear[slot], k = x && BY_ID[x.id];
  return `<span class="df-gs${k ? " on" : ""}" title="${k ? esc(k.name + ": " + gearText(k)) : name + ": empty"}">${icon}${k ? `<b>${esc(mini ? "" : k.name)}</b><small>${"●".repeat(x.left)}</small>` : ""}</span>`; }).join("")}</div>`;

/** The whole table. opts: { look, hostName, hostEmoji, seatWin, fx: { slot, kind } } */
export function stageHtml(g, { look = {}, hostName = "Host", hostEmoji = "🔮", seatWin = null, fx = null } = {}) {
  const st = STAGES[look.stage] || STAGES["df-hall"], cur = CURTAINS[look.curtain] || CURTAINS["df-c-red"], v = VENUE[g.venue], peek = peekSlots(g);
  const seats = g.seats.map((x, i) => `<span class="df-seat ${x === "W" ? "w" : "p"}${seatWin ? " " + (seatWin[i] || "none") : ""}" style="--d:${i * 0.12}s" title="${x === "W" ? "Wants Wonder" : "Wants Proof"}">${x === "W" ? "✨" : "🔬"}</span>`).join("");
  const T = { you: totals(g, "you"), ai: totals(g, "ai") };
  const slot = (s, i) => { const c = g[s].stage[i], sp = g[s].spells.filter((x) => x.slot === i), mine = s === "you";
    const flash = fx && fx.slot === i ? ` fx-${fx.kind}` : "", deb = g[s === "you" ? "ai" : "you"].debunks.includes(i) ? `<span class="df-deb" title="Debunk called on this card">🔍</span>` : "";
    const sb = sp.length ? `<span class="df-spell" title="${mine || c?.shown ? esc(sp.map((x) => BY_ID[x.id]?.name || "a Spell").join(", ")) : "A Spell, face down"}">✨${sp.length > 1 ? sp.length : ""}${(mine || c?.shown) && BY_ID[sp[0].id] ? " " + esc(BY_ID[sp[0].id].name) : ""}</span>` : "";
    let face;
    if (!c) face = `<div class="df-empty">${SLOT_NAMES[i]}</div>`;
    else if (c.shown) face = cardHtml(c.id, { n: numbers(g, s, i), inst: c });
    else if (mine) face = `<div class="df-down">${cardHtml(c.id, { inst: c })}</div>`;
    else if (peek.includes(i)) face = `<div class="df-down peek">${cardHtml(c.id, { inst: c })}<span class="df-peek">👁</span></div>`;
    else face = `<div class="df-back">${cardBackSvg(look.back) || `<div class="df-own"><span>🎴</span></div>`}</div>`;
    return `<div class="df-slot${c?.shown ? " shown" : ""}${flash}"><span class="df-sl">${SLOT_NAMES[i]}</span>${face}${sb}${deb}</div>`; };
  return `<div class="df-stage${look.lite ? " lite" : ""}" style="--bg1:${st.bg[0]};--bg2:${st.bg[1]};--floor:${st.floor};--cur:${cur}">
    <div class="df-curtain l"></div><div class="df-curtain r"></div>
    <div class="df-top"><span class="df-day">Day ${g.day + 1} of ${g.days} · ${TIMES[g.show].emoji} ${TIMES[g.show].name}</span><span class="df-laurels">🏅 You ${g.you.laurels} · ${esc(hostEmoji)} ${g.ai.laurels}</span></div>
    <div class="df-mid"><div class="df-venue"><b>${esc(v.name)}</b><div class="df-seats">${seats}</div><small>Ties go to the ${esc(HOUSES[v.tie].name)} House</small></div>${eventCardHtml(g)}</div>
    <div class="df-row ai"><div class="df-who">${esc(hostEmoji)} ${esc(hostName)} <span class="df-tot">✨${T.ai.w} 🔬${T.ai.p}</span>${gearRow(g, "ai", true)}</div><div class="df-slots">${[0, 1, 2].map((i) => slot("ai", i)).join("")}</div></div>
    <div class="df-row you"><div class="df-who">🎓 You <span class="df-tot">✨${T.you.w} 🔬${T.you.p}</span>${gearRow(g, "you", false)}</div><div class="df-slots">${[0, 1, 2].map((i) => slot("you", i)).join("")}</div></div>
  </div>`;
}
/** A pack being opened: cards 0..shown face up, the rest face down (shown = -1: the sealed pack). */
export function packHtml(house, got, shown) {
  const H = HOUSES[house];
  if (shown < 0) return `<div class="df-stage df-packbg" style="--hc:${H.color}"><div class="df-pack"><span>${H.emoji}</span><b>${esc(H.name)}</b><small>Decks of Fate</small></div></div>`;
  return `<div class="df-stage df-packbg" style="--hc:${H.color}"><div class="df-packrow">${got.map((x, i) => { const R = RARITY[BY_ID[x.id].rarity];
    return i <= shown ? `<div class="df-pc up ${R.id}" style="--rc:${R.color}">${cardHtml(x.id)}${x.isNew ? `<span class="df-new">NEW</span>` : x.unlocked ? `<span class="df-new two">×2</span>` : ""}</div>`
      : `<div class="df-pc down"><div class="df-own"><span>${H.emoji}</span></div></div>`; }).join("")}</div></div>`;
}
/** A small static stage for the store preview and the lobby. */
export function posterHtml(look = {}, title = "Decks of Fate") {
  const st = STAGES[look.stage] || STAGES["df-hall"], cur = CURTAINS[look.curtain] || CURTAINS["df-c-red"];
  return `<div class="df-stage poster" style="--bg1:${st.bg[0]};--bg2:${st.bg[1]};--floor:${st.floor};--cur:${cur}"><div class="df-curtain l"></div><div class="df-curtain r"></div>
    <div class="df-poster"><span>🎴</span><b>${esc(title)}</b><small>${esc(st.name)}</small></div></div>`;
}

export const CSS = () => `
.table.fate{padding:0;overflow:hidden}
.df-stage{position:relative;min-height:340px;padding:10px 12px 12px;background:radial-gradient(120% 90% at 50% 0%,var(--bg1),var(--bg2));color:#f4ead6;font-size:12px;border-radius:12px;overflow:hidden}
.df-stage:after{content:"";position:absolute;left:0;right:0;bottom:0;height:22%;background:linear-gradient(transparent,var(--floor));opacity:.55;pointer-events:none}
.df-curtain{position:absolute;top:0;bottom:0;width:7%;background:repeating-linear-gradient(90deg,var(--cur),color-mix(in srgb,var(--cur) 60%,#000) 6px,var(--cur) 12px);z-index:0;box-shadow:inset 0 -20px 30px #0008}
.df-curtain.l{left:0;transform-origin:left;animation:dfCurL 1.2s ease-out both}.df-curtain.r{right:0;transform-origin:right;animation:dfCurR 1.2s ease-out both}
@keyframes dfCurL{from{width:50%}to{width:7%}}@keyframes dfCurR{from{width:50%}to{width:7%}}
.df-stage>*:not(.df-curtain){position:relative;z-index:1}
.df-top{display:flex;justify-content:space-between;gap:8px;padding:0 6%;font-weight:700;letter-spacing:.02em}
.df-mid{display:flex;gap:10px;justify-content:center;align-items:stretch;margin:8px 7%}
.df-venue{flex:1;background:#0006;border:1px solid #fff3;border-radius:10px;padding:6px 8px;text-align:center}
.df-venue b{display:block;font-size:12px}.df-venue small{opacity:.7}
.df-seats{display:flex;gap:5px;justify-content:center;margin:5px 0}
.df-seat{width:24px;height:24px;border-radius:50% 50% 30% 30%;display:grid;place-items:center;font-size:12px;border:2px solid #fff4;background:#0008}
.df-seat.w{border-color:#ffd36a}.df-seat.p{border-color:#7fc4ff}
.df-seat.you{background:#1fa59a;box-shadow:0 0 10px #4ff0de;animation:dfSeat .5s var(--d) both}.df-seat.ai{background:#7a2b52;box-shadow:0 0 10px #ff7ac0;animation:dfSeat .5s var(--d) both}.df-seat.none{opacity:.45}
@keyframes dfSeat{0%{transform:scale(.4)}60%{transform:scale(1.3)}100%{transform:scale(1)}}
.df-event{width:112px;flex:none;background:linear-gradient(#f6ecd3,#dcc99c);color:#2a1d10;border:3px double #8a6a2a;border-radius:8px;padding:4px 5px;text-align:center;display:flex;flex-direction:column;gap:1px;animation:dfFlip .6s ease-out both}
.df-event.rev{transform:rotate(180deg)}.df-event.rev small{display:inline-block;transform:rotate(180deg)}
.df-ev-num{font-family:Georgia,serif;font-weight:700}.df-ev-sym{font-size:22px;line-height:1}.df-event b{font-size:11px}.df-event small{font-size:9.5px;line-height:1.2}
.df-ev-times i{font-style:normal;opacity:.35;margin:0 2px}.df-ev-times i.on{opacity:1;filter:drop-shadow(0 0 3px #c90)}
.df-row{margin:6px 7%;}.df-who{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:700;margin-bottom:3px}.df-tot{font-weight:400;opacity:.85}
.df-slots{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.df-slot{position:relative;min-height:104px;border:1px dashed #fff3;border-radius:8px;padding:12px 3px 3px;background:#0003}
.df-sl{position:absolute;top:1px;left:6px;font-size:9px;opacity:.6;text-transform:uppercase;letter-spacing:.06em}
.df-empty{display:grid;place-items:center;height:86px;opacity:.35}
.df-back{position:relative;height:88px;border-radius:6px;overflow:hidden;box-shadow:0 3px 8px #0008}
.df-own{position:absolute;inset:0;display:grid;place-items:center;font-size:22px;background:repeating-linear-gradient(45deg,#3b1f63 0 6px,#2a1548 6px 12px);border:2px solid #d9b45a;border-radius:6px}
.df-down{opacity:.55;filter:saturate(.6)}.df-down.peek{opacity:.8}.df-peek{position:absolute;top:12px;right:6px}
.df-card{position:relative;background:linear-gradient(#fbf5e6,#efe3c4);color:#231808;border:2px solid var(--hc);border-left-width:6px;border-radius:6px;padding:3px 4px;min-height:84px;display:flex;flex-direction:column;gap:2px;box-shadow:0 3px 8px #0007}
.df-slot.shown .df-card{animation:dfFlip .45s ease-out both}
@keyframes dfFlip{from{transform:rotateY(90deg)}to{transform:rotateY(0)}}
.df-card .df-h{font-size:10.5px;line-height:1.15}
.df-nums{display:flex;gap:4px}.df-nums i{font-style:normal;font-weight:800;font-size:13px;padding:0 4px;border-radius:5px}.df-nums .w{background:#ffe7a6}.df-nums .p{background:#cfe6ff}
.df-tags{display:flex;flex-wrap:wrap;gap:2px}.df-tags em{font-style:normal;font-size:9px;background:#0001;border-radius:4px;padding:0 3px}.df-tags .dz{background:#ffcf6a;color:#5a2a00;font-weight:700}.df-tags .yr{opacity:.65}
.df-card.hoax .df-nums .w{box-shadow:0 0 0 1px #c33 inset}
.df-card.sm{min-height:0}.df-card.gear,.df-card.spell{min-height:0}.df-card.spell{background:linear-gradient(#efe6ff,#d9c9ff)}.df-card.gear{background:linear-gradient(#e9f3ea,#cfe4d2)}
.df-tx{font-size:10px;line-height:1.2}
.df-stamp{position:absolute;inset:auto 0 18px 0;text-align:center;font-weight:900;font-size:13px;color:#c0102a;transform:rotate(-12deg);letter-spacing:.08em;text-shadow:0 0 2px #fff;animation:dfStamp .35s ease-out both}
.df-stamp.acc{color:#d65a00}
@keyframes dfStamp{from{transform:rotate(-12deg) scale(2.4);opacity:0}to{transform:rotate(-12deg) scale(1);opacity:1}}
.df-card.exposed{filter:grayscale(.6)}.df-card.exposed:before{content:"";position:absolute;inset:0;background:linear-gradient(120deg,transparent 46%,#5a3a2a 47%,transparent 49%),linear-gradient(60deg,transparent 60%,#5a3a2a 61%,transparent 62%);opacity:.6;border-radius:4px}
.df-card.accident{filter:sepia(.7) brightness(.8)}
.df-card.sealed:after{content:"🔏";position:absolute;top:2px;right:3px;font-size:11px}
.df-spell{position:absolute;bottom:-6px;right:4px;font-size:10px;background:#3b1f63;color:#f2e6ff;border-radius:8px;padding:0 5px;box-shadow:0 0 8px #b48cff}
.df-deb{position:absolute;top:-6px;right:-4px;font-size:15px;animation:dfBob 1s ease-in-out infinite alternate}
@keyframes dfBob{to{transform:translateY(-3px)}}
.df-slot.fx-exposed{animation:dfShake .45s}.df-slot.fx-accident{animation:dfShake .5s;box-shadow:0 0 18px #ff8a00}.df-slot.fx-spell{box-shadow:0 0 18px #b48cff}.df-slot.fx-gear{box-shadow:0 0 14px #6be08a}
@keyframes dfShake{20%{transform:translateX(-4px)}40%{transform:translateX(4px)}60%{transform:translateX(-3px)}80%{transform:translateX(2px)}}
.df-gear{display:flex;gap:3px;flex-wrap:wrap}.df-gs{font-size:10px;font-weight:400;background:#0005;border:1px solid #fff2;border-radius:6px;padding:0 4px;opacity:.5}.df-gs.on{opacity:1;border-color:#6be08a}.df-gs b{font-weight:600;margin-left:2px}.df-gs small{margin-left:3px;color:#6be08a;letter-spacing:-1px}
.df-gear.mini .df-gs{padding:0 2px}
html.lite .df-curtain,html.lite .df-deb,html.lite .df-event,.df-stage.lite .df-curtain,.df-stage.lite .df-deb,.df-stage.lite .df-slot.shown .df-card,.df-stage.lite .df-event{animation:none}
.df-stage.poster{min-height:180px;display:grid;place-items:center}.df-poster{text-align:center}.df-poster span{font-size:40px;display:block}.df-poster b{font-family:var(--display,Georgia);font-size:22px;color:#ffd98a;display:block}
.df-hand{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.df-hand .df-pick{all:unset;cursor:pointer;width:calc(33% - 6px);min-width:120px;flex:1 1 120px;border-radius:8px}
.df-hand .df-pick.sel .df-card{outline:3px solid #6be08a;outline-offset:1px}.df-hand .df-pick:focus-visible .df-card{outline:3px solid #9fd0ff}
.df-pick .df-card{min-height:72px}
.df-ctl{display:flex;flex-wrap:wrap;gap:4px;margin-top:2px}.df-ctl .c{padding:4px 8px;font-size:12px}
.df-log{font-size:12px;line-height:1.35;background:#0004;border-radius:8px;padding:6px 8px;margin:6px 0;max-height:150px;overflow:auto}
.df-log .you{color:#7ff0e2}.df-log .ai{color:#ff9fd0}
.df-rar{margin-right:2px;font-size:10px;text-shadow:0 0 2px #0008}
.df-twist{display:block;margin-top:3px;padding:2px 3px;border-top:1px dashed #8a6a2a;font-size:9px;line-height:1.2;color:#3a2a10}.df-twist b{color:#2a1d10}
.df-packbg{display:grid;place-items:center;min-height:300px;background:radial-gradient(80% 70% at 50% 40%,color-mix(in srgb,var(--hc) 45%,#120a05),#0a0605)}
.df-pack{width:150px;height:210px;border-radius:12px;border:3px solid #d9b45a;background:linear-gradient(160deg,var(--hc),#2a1548);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;box-shadow:0 0 30px var(--hc);animation:dfPack 1s ease-in-out infinite alternate}
.df-pack span{font-size:46px}.df-pack b{font-size:16px;color:#fff3d6}.df-pack small{opacity:.8;letter-spacing:.1em;text-transform:uppercase;font-size:9px}
@keyframes dfPack{from{transform:rotate(-2deg) scale(1)}to{transform:rotate(2deg) scale(1.04)}}
.df-packrow{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;width:94%}
.df-pc{position:relative;min-height:120px;border-radius:8px}.df-pc.down .df-own{position:relative;height:120px}
.df-pc.up{animation:dfFlip .45s ease-out both}.df-pc.up .df-card{min-height:116px}
.df-pc.rare .df-card{box-shadow:0 0 14px var(--rc)}.df-pc.legendary .df-card{box-shadow:0 0 22px var(--rc),0 0 40px var(--rc);animation:dfLeg 1.2s ease-in-out infinite alternate}
@keyframes dfLeg{to{filter:brightness(1.15)}}
.df-new{position:absolute;top:-7px;right:-4px;background:#e8483b;color:#fff;font-weight:800;font-size:9px;border-radius:6px;padding:1px 4px}.df-new.two{background:#1fa59a}
.df-colbg{min-height:200px}.df-deckline{margin:2px 6% 6px}.df-deckline small{opacity:.8}
.df-deckrow{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:5px;margin:0 6%}
.df-mini{all:unset;cursor:pointer;position:relative}.df-mini .df-card{min-height:56px;font-size:9px}.df-mini>i{position:absolute;top:-5px;right:-3px;background:#1fa59a;color:#fff;font-style:normal;font-size:10px;font-weight:800;border-radius:6px;padding:0 4px}
.df-own-n{font-size:9px;font-weight:700;opacity:.8}
.df-unk{cursor:default}.df-unk .df-card{background:#2a2335;color:#cfc6e0;min-height:72px;opacity:.75}
@media (max-width:520px){.df-packrow{grid-template-columns:repeat(3,1fr)}}
@media (prefers-reduced-motion: reduce){.df-stage *{animation:none!important}}
@media (max-width:520px){.df-mid{flex-direction:column;align-items:center}.df-event{width:100%;max-width:260px}.df-row,.df-mid,.df-top{margin-left:3%;margin-right:3%}.df-curtain{width:3%}.df-card .df-h{font-size:9.5px}}
.df-xlist{display:flex;flex-direction:column;gap:4px;max-height:240px;overflow:auto;margin:6px 0}
.df-xrow{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;border:1px solid #fff2;border-radius:8px;background:#0003}
.df-xrow small{opacity:.7}
.choices.col label select{max-width:100%;margin-left:6px}
`;
