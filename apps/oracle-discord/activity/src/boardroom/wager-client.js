// The Activity's side of Battle Grounds House wagers (wagers.js holds the rules, worker.mjs /api/wager* the books).
// One Board Room with a Ranked switch (playtest 03/12/2026, fix 15, Frank chose option A): ranked games stake House
// points. The switch starts on when the Activity opens in #⚔️-battle-grounds, off everywhere else.
import { api } from "../discord.js";
import { host } from "../hosts/index.js";
import { WAGER } from "./wagers.js";
import { rankedOn } from "./ranked.js";
import { freshDeal, matched, waitingOn, otherSeat } from "./deal.js";

export const rankedDefault = () => host().hall === "battle";
export const isRanked = () => rankedOn(rankedDefault());
const call = async (state, path, body) => {
  if (!state.token) return { error: "sign in to play ranked" };
  try {
    const r = await fetch(api(path), { method: body ? "POST" : "GET", headers: { authorization: "Bearer " + state.token, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return await r.json().catch(() => ({ error: "no answer" }));
  } catch { return { error: "the books could not be reached" }; }
};
/** Your House points: { balance, earned, stakedToday, dailyLeft, tiers[], rank, settled[] }. */
export const wagerView = (state) => call(state, "/api/wager");
export const wagerJoin = (state, b) => call(state, "/api/wager/join", b);
export const wagerResult = (state, b) => call(state, "/api/wager/result", b);

/** The stake row in a ranked lobby. The host picks from the tiers they may stake; everyone sees the stake. */
/** The ranked wager panel (Frank 03/12/2026: both sides set and accept the wager before play). deal: deal.js state;
 *  mine: your seat or null (watching); view: your House points from /api/wager; names: { w, b } of the seated players. */
export function dealHtml({ deal, mine, view, esc, names, sameHouse }) {
  const d = deal || freshDeal(), pts = view && !view.error ? `Your House points: ${view.balance} (earned ${view.earned}). Staked today ${view.stakedToday} of ${WAGER.dailyMax}.` : view && view.error ? esc(view.error) : "Checking your House points…";
  const tiers = view && view.tiers ? view.tiers : [0], coin = (n) => (n ? `🪙 ${n}` : "no stake");
  const row = (s) => `<span>${s === "w" ? "☀️" : "🌙"} ${esc(names[s] || (s === "w" ? "Sol" : "Luna"))}: ${d.offer[s] == null ? "<i>not set</i>" : `<b>${coin(d.offer[s])}</b>`}${d.ok[s] ? " ✅ accepted" : ""}</span>`;
  const theirs = mine ? d.offer[otherSeat(mine)] : null;
  const pick = mine ? `<div class="note">Set your wager (each player stakes the same):</div><div class="choices">${tiers.map((t) => `<button class="c${d.offer[mine] === t ? " main" : ""}" type="button" data-offer="${t}">${t ? `🪙 ${t}` : "No stake"}</button>`).join("")}</div>
    ${theirs != null && theirs !== d.offer[mine] && tiers.includes(theirs) ? `<div class="choices"><button class="c" type="button" data-offer="${theirs}">🤝 Match their ${coin(theirs)}</button></div>` : ""}
    ${matched(d) && !d.ok[mine] ? `<div class="choices"><button class="c main" type="button" id="fr-accept">✅ Accept ${coin(d.offer.w)} each</button></div>` : ""}` : "";
  const wait = waitingOn(d, names);
  return `<div class="group">⚔️ Ranked wager · House against House</div><div class="fr-deal">${row("w")} · ${row("b")}</div>${pick}
    <div class="note">${wait ? esc(wait) : `Agreed: ${coin(d.offer.w)} each. ${d.offer.w ? `The winner takes both, plus ${WAGER.winPoints} for the win. A draw returns both.` : `A win still earns ${WAGER.winPoints} House points.`}`}</div>
    <div class="note">House points are earned only. They are never bought, and never turn into 💎 Essence.</div>
    <div class="note">${pts}</div>${sameHouse ? `<div class="note">Both seats are the same House. Ranked games need two different Houses.</div>` : ""}`;
}
/** Kael's line when a ranked result is settled (or still waiting for the other player's report). */
export function settledLine(r) {
  if (!r || r.error) return r && r.error ? `Kael: the books say "${r.error}".` : "";
  const s = r.settled; if (!s) return "Kael: result noted. It settles when your opponent's result is in.";
  if (s.outcome === "win") return `Kael: match to you. +${s.delta} House points${s.houseDelta ? `, and ${s.houseDelta} to your House` : ""}.`;
  if (s.outcome === "loss") return "Kael: the match goes the other way. Your stake goes to their House.";
  if (s.outcome === "draw") return "Kael: a draw. Stakes returned.";
  return "Kael: the two results don't match. Stakes returned, and staff will take a look.";
}
