// The Living Server page (Your things): House Cup, the Great Work and its keepsakes, study partners, play by post and the
// Exhibition. Markup only; main.js loads /api/live and wires the buttons. Server side: src/live/ (all off until switched on).
import { HOSTS as LIVE_HOSTS } from "../../../src/live/core.js";
import { POST_GAMES, TABLES } from "../../../src/live/games.js";

const hostOf = (id) => LIVE_HOSTS.find((h) => h.id === id) || LIVE_HOSTS[0];
export const anyOn = (v) => !!(v && v.on && Object.values(v.on).some(Boolean));
/** Games waiting for this member's move, for the tile's badge. */
export const myTurns = (v) => (((v || {}).post || {}).mine || []).filter((g) => !g.result && g.turn === g.you).length;
const gameName = (g) => `${TABLES[g][0]} ${TABLES[g][1]}`;

export const LIVE_CSS = `
.lv{width:100%}.lv .group{margin-top:12px}
.lv-row{display:grid;grid-template-columns:1fr auto;gap:4px 10px;align-items:center;margin:6px 0}
.lv-bar{grid-column:1/-1;height:8px;border-radius:99px;background:#ffffff14;overflow:hidden}
.lv-bar>i{display:block;height:100%;width:100%;border-radius:99px;background:var(--lv,#F2B63C);transform-origin:left;transform:scaleX(var(--k,0));animation:lv-fill .9s cubic-bezier(.2,.8,.2,1) both}
@keyframes lv-fill{from{transform:scaleX(0)}}
.lv-work{margin:6px 0}.lv-work summary{cursor:pointer}.lv-pic{display:block;max-width:100%;max-height:260px;margin:8px auto;border:6px solid #6b4a1e;border-radius:4px;box-shadow:0 0 0 2px #E2B04A,0 10px 30px #000a}
.lv-hang{position:absolute;right:10px;bottom:10px;width:min(22%,120px);margin:0;text-align:center;font:600 11px var(--body);color:#F4F1FF;pointer-events:none}
.lv-hang img{width:100%;aspect-ratio:4/3;object-fit:cover;border:4px solid #6b4a1e;box-shadow:0 0 0 1px #E2B04A}
@media (prefers-reduced-motion: reduce){.lv-bar>i{animation:none}}`;

const bar = (k, color) => `<span class="lv-bar" aria-hidden="true"><i style="--k:${Math.max(0, Math.min(1, k)).toFixed(3)};--lv:${color}"></i></span>`;
function cupHtml(c, esc) {
  const top = Math.max(1, ...c.houses.map((h) => h.score)), keep = c.conch && hostOf(c.conch.house);
  return `<div class="group">🏆 The House Cup · Season ${c.season}</div>${c.started ? "" : `<div class="note">Season 1 starts on 01/01/2027.</div>`}
  ${c.houses.map((h) => { const x = hostOf(h.house); return `<div class="lv-row"><b>${x.emoji} ${esc(x.house)}</b><span>${h.score}</span>${bar(h.score / top, "#" + x.color.toString(16).padStart(6, "0"))}</div>`; }).join("")}
  <div class="note">Points per active member: a finished daily pays 1, a won daily 3, up to five a day. Arcade boards pay too. You've scored <b>${c.mine}</b>. ${keep ? `🐚 ${esc(keep.house)} holds the Conch of Dignity.` : "🐚 The Conch of Dignity is waiting for its first keeper."}</div>`;
}
function workHtml(w, esc) {
  return `<div class="group">✨ The Great Work</div>${w.now ? `<div class="lv-row"><b>${esc(w.now.name)}</b><span>${w.now.n} of ${w.now.goal}</span>${bar(w.now.n / w.now.goal, "#F2B63C")}</div><div class="note">${esc(w.now.ask)} There's no deadline.</div>` : `<div class="note">Every Great Work is finished. The castle remembers.</div>`}
  ${w.done.map((d) => `<details class="lv-work"><summary>${d.keepsake[0]} <b>${esc(d.keepsake[1])}</b> <span class="note">· ${esc(d.name)}</span></summary>${d.story.map((s) => `<p>${esc(s.replace(/\*/g, ""))}</p>`).join("")}</details>`).join("")}`;
}
const pactHtml = (p, esc) => `<div class="group">🤝 Study partners</div><div class="note">${p ? `You study with ${p.names.map((n) => `<b>${esc(n)}</b>`).join(", ")}. 🔥 Shared streak: <b>${p.streak}</b>${p.paused ? " (paused until you all play)" : ""} · best ${p.best}.` : "Share a streak with up to three friends. Start from the Choose your pings card in the server."}</div>`;
function postHtml(p, esc) {
  const vs = (g) => { const o = g.players.find((x) => x.id !== g.you); return o ? esc(o.name) : ""; };
  const state = (g) => (g.players.length < 2 ? "waiting for someone to accept" : g.result ? (g.result === "draw" ? "a draw" : g.result === g.you ? "you won" : "you lost") : g.turn === g.you ? "<b>your turn</b>" : "their turn");
  return `<div class="group">✉️ Play by post</div><div class="note">One move at a time, over days. You get a message when it's your turn. A week without a move ends the game.</div>
  <div class="choices col">${p.mine.map((g) => (g.players.length < 2 ? `<button class="c" type="button" data-pcancel="${g.id}">${gameName(g.game)} · ${state(g)}<br><small>Tap to take the challenge back</small></button>` : `<button class="c${g.turn === g.you && !g.result ? " main" : ""}" type="button" data-pgo="${g.id}" data-pgame="${g.game}">${gameName(g.game)} against ${vs(g)} · ${state(g)}</button>`)).join("")}
  ${p.open.filter((o) => !o.mine).map((o) => `<button class="c" type="button" data-pyes="${o.id}" data-pgame="${o.game}"><span>Accept <b>${esc(o.name)}</b>'s challenge · ${gameName(o.game)}</span></button>`).join("")}</div>
  <div class="note">Challenge anyone to:</div><div class="choices">${Object.keys(POST_GAMES).map((g) => `<button class="c small" type="button" data-pnew="${g}">${gameName(g)}</button>`).join("")}</div>`;
}
const exhibitHtml = (x, esc, src) => `<div class="group">🖼️ The Exhibition</div>${x ? `${x.img ? `<img class="lv-pic" src="${src}" alt="${esc(x.t)}">` : ""}<div class="note"><b>${esc(x.t)}</b> by <b>${esc(x.n)}</b>, chosen by the server.</div>` : `<div class="note">The frame is empty. Post something you made in the gallery: the vote opens on the 1st.</div>`}`;

export function liveHtml(v, esc, src) {
  const on = v.on;
  return `<div class="lv"><div class="cx-top"><b>🏰 The Living Server</b> · what everyone is doing together</div>${on.bypost ? postHtml(v.post, esc) : ""}${on.cup ? cupHtml(v.cup, esc) : ""}${on.greatwork ? workHtml(v.work, esc) : ""}${on.partners ? pactHtml(v.partners, esc) : ""}${on.exhibition ? exhibitHtml(v.exhibit, esc, src) : ""}<div class="choices"><button class="c" type="button" id="lv-back">✦ Back</button></div></div>`;
}
/** The winning picture, hung on the castle map with its maker's name. */
export const hangHtml = (v, esc, src) => (v && v.on && v.on.exhibition && v.exhibit && v.exhibit.img ? `<figure class="lv-hang"><img src="${src}" alt=""><figcaption>${esc(v.exhibit.t)}<br>${esc(v.exhibit.n)}</figcaption></figure>` : "");
