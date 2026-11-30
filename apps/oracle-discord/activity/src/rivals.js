// Wins, losses and rivals (Frank 2026-11-30): "keep track of wins and losses in all games, and make the person they
// play against their rival". One results hook for every game in the Chamber (Board Room now, the Arcade later), and the
// "⚔️ Rivals" pages in Your Grimoire.
//   - Every game calls reportResult(ctx, { game, matchId, vs, result, opponents }) once when a game ends.
//   - vs "people": a game against other members. Counts toward the record and the head-to-head with each opponent.
//   - vs "ai": practice against The Watcher (or a game's own AI seat). Kept apart, never part of the record or rivals.
//   - vs "local": pass-and-play on one screen. Counted as played only (you play every side).
//   - Your Rival: the person you have played most. A tie goes to the closest head-to-head, then the most recent game.
// Results pay nothing: each game pays its own ✦, and games never pay 💎 Essence.
// Stored in prog.rooms.record (rooms plays keep it safe in game.js merge), kept small for the 32 KB progress cap.
import { BOARD_GAMES } from "./boardroom/room.js";

export const MAX_OPP = 30, SEEN = 16;
/** House colours and marks (the same five as the Board Room games). Gambit calls the Parlour "seance". */
export const HOUSE = {
  oracle: { e: "🔮", n: "Oracle Chamber", c: "#FF3DB8" }, alchemist: { e: "⚗️", n: "Alchemist's House", c: "#7BD88F" },
  observatory: { e: "🔭", n: "Observatory", c: "#22E5FF" }, parlour: { e: "🕯️", n: "Séance Parlour", c: "#B48CFF" },
  scriptorium: { e: "🪶", n: "Scriptorium", c: "#F2B63C" },
};
export const houseOf = (h) => HOUSE[h === "seance" ? "parlour" : h] || null;
const RES = { win: 0, loss: 1, draw: 2 };
const AI_NAME = { "alchemists-gambit": "The Watcher", codexclash: "the Oracle" };
/** A game's name and emoji, from the Board Room list (or the id, for a game not listed yet). */
export function gameInfo(id) {
  const g = BOARD_GAMES.find((x) => x.id === id || x.room === id);
  return g ? { name: g.name, emoji: g.emoji, ai: AI_NAME[g.id] || AI_NAME[g.room] || "The Watcher" } : { name: String(id || "a game").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), emoji: "🎲", ai: "The Watcher" };
}
/** Board Room ids and room ids name the same game: store by the Board Room id. */
export const gameKey = (id) => { const g = BOARD_GAMES.find((x) => x.id === id || x.room === id); return g ? g.id : String(id || "game").slice(0, 40); };

/** The record in a member's progress. g: { game: { p: [w,l,d] people, a: [w,l,d] AI, l: one-screen games } };
 *  o: { userId: { n name, h house, w, l, d, at, g: { game: [w,l,d] } } }; seen: recent match ids (no double counting). */
export function recordOf(p) {
  const r = ((p.rooms ||= {}).record ||= { plays: 0 });
  r.g ||= {}; r.o ||= {}; r.seen ||= []; r.plays ||= 0;
  return r;
}
const tally = () => [0, 0, 0];
const add = (arr, res) => { arr[RES[res]]++; return arr; };
/** Overall record against people: { w, l, d, n }. */
export function totals(rec) {
  const t = [0, 0, 0]; for (const g of Object.values(rec.g || {})) if (g.p) g.p.forEach((x, i) => (t[i] += x));
  return { w: t[0], l: t[1], d: t[2], n: t[0] + t[1] + t[2] };
}
/** Practice against the AI, all games: { w, l, d, n }. */
export function aiTotals(rec) {
  const t = [0, 0, 0]; for (const g of Object.values(rec.g || {})) if (g.a) g.a.forEach((x, i) => (t[i] += x));
  return { w: t[0], l: t[1], d: t[2], n: t[0] + t[1] + t[2] };
}
const games = (o) => o.w + o.l + o.d;

/** Your Rival: most games played; ties go to the closest head-to-head, then the most recent. null before any game. */
export function rivalOf(rec) {
  const list = Object.entries(rec.o || {}).map(([id, o]) => ({ id, ...o }));
  if (!list.length) return null;
  list.sort((a, b) => games(b) - games(a) || Math.abs(a.w - a.l) - Math.abs(b.w - b.l) || (b.at || 0) - (a.at || 0));
  return list[0];
}
/** Every opponent, most played first. */
export function opponents(rec) {
  return Object.entries(rec.o || {}).map(([id, o]) => ({ id, ...o })).sort((a, b) => games(b) - games(a) || (b.at || 0) - (a.at || 0));
}

/** Record one finished game. r = { game, matchId?, vs: "people"|"ai"|"local", result: "win"|"loss"|"draw",
 *  opponents?: [{ id, name, house?, result? }] (people only; result defaults to r.result), at? }.
 *  Returns { counted, rival, before, newRival }. */
export function recordResult(p, r) {
  const rec = recordOf(p), before = rivalOf(rec), at = r.at || Date.now();
  if (!r || !r.game || !["people", "ai", "local"].includes(r.vs)) return { counted: false, rival: before, before, newRival: false };
  if (r.matchId) { const m = String(r.matchId).slice(0, 48); if (rec.seen.includes(m)) return { counted: false, rival: before, before, newRival: false }; rec.seen.unshift(m); rec.seen.length = Math.min(rec.seen.length, SEEN); }
  const key = gameKey(r.game), g = (rec.g[key] ||= {});
  rec.plays++;
  if (r.vs === "local") { g.l = (g.l || 0) + 1; return { counted: true, rival: before, before, newRival: false }; }
  const res = RES[r.result] != null ? r.result : "draw";
  if (r.vs === "ai") { add((g.a ||= tally()), res); return { counted: true, rival: before, before, newRival: false }; }
  add((g.p ||= tally()), res);
  for (const x of r.opponents || []) {
    if (!x || !x.id) continue; const id = String(x.id).slice(0, 32), xr = RES[x.result] != null ? x.result : res;
    const o = (rec.o[id] ||= { n: "", w: 0, l: 0, d: 0, at: 0, g: {} });
    o.n = String(x.name || o.n || "a stargazer").slice(0, 32); if (x.house) o.h = String(x.house).slice(0, 16);
    o[xr === "win" ? "w" : xr === "loss" ? "l" : "d"]++; o.at = at; o.g ||= {}; add((o.g[key] ||= tally()), xr);
  }
  // keep the book small: drop the least-played, longest-ago opponents past MAX_OPP (never the rival)
  const ids = Object.keys(rec.o);
  if (ids.length > MAX_OPP) { const keep = rivalOf(rec);
    ids.filter((id) => !keep || id !== keep.id).sort((a, b) => games(rec.o[a]) - games(rec.o[b]) || rec.o[a].at - rec.o[b].at)
      .slice(0, ids.length - MAX_OPP).forEach((id) => delete rec.o[id]); }
  const rival = rivalOf(rec);
  return { counted: true, rival, before, newRival: !!rival && (!before || before.id !== rival.id) };
}

/** The results hook every game calls when a game ends. Records it, saves, writes the Journal and announces a new Rival.
 *  Returns recordResult's answer plus line: a short sentence the game may show (empty when nothing new). */
export function reportResult(ctx, r) {
  const out = recordResult(ctx.state.prog, r); out.line = "";
  if (!out.counted) return out;
  try { ctx.saveProgress && ctx.saveProgress(); } catch { /* offline */ }
  const gi = gameInfo(r.game), word = { win: "Won", loss: "Lost", draw: "Drew" }[r.result] || "Played";
  const who = r.vs === "ai" ? gi.ai : r.vs === "local" ? "on one screen" : (r.opponents || []).map((o) => o.name).filter(Boolean).join(", ") || "another seeker";
  if (ctx.logEvent) {
    const t = r.vs === "local" ? `${gi.name}: played on one screen` : `${gi.name}: ${word.toLowerCase()} against ${who}${r.vs === "ai" ? " (practice)" : ""}`;
    const rec = recordOf(ctx.state.prog), tot = totals(rec);
    ctx.logEvent("game", gi.emoji, t, null, [["Game", gi.name], ["Result", r.vs === "local" ? "One-screen game" : word], ["Against", who],
      ["Your record", r.vs === "people" ? `${tot.w} W · ${tot.l} L · ${tot.d} D` : ""], ["Rival", out.rival ? out.rival.n : ""]]);
  }
  if (out.newRival) {
    out.line = `⚔️ ${out.rival.n} is your Rival now. It's in Your Grimoire.`;
    try { ctx.bubble && ctx.bubble(out.line, 5200, "⚔️"); } catch { /* no bubble here */ }
    if (ctx.logEvent) ctx.logEvent("record", "⚔️", `New Rival: ${out.rival.n}`, null, [["Rival", out.rival.n], ["Head to head", `${out.rival.w} W · ${out.rival.l} L · ${out.rival.d} D`]]);
  }
  return out;
}

// ---- drawing: the ⚔️ Rivals pages of Your Grimoire ----
const wld = (x) => `${x.w} W · ${x.l} L · ${x.d} D`;
const pct = (x) => (x.n || games(x) ? Math.round((100 * x.w) / (x.n || games(x))) + "%" : "–");
/** "You lead by 2" / "They lead by 1" / "Dead even". */
export function standing(o, name = "They") {
  const d = o.w - o.l; return d > 0 ? `You lead by ${d}` : d < 0 ? `${name} lead${name === "They" ? "" : "s"} by ${-d}` : "Dead even";
}
const initial = (s) => (String(s || "?").trim().match(/\p{L}|\p{N}/u) || ["?"])[0].toUpperCase();

/** The branded Rival card, 340 x 220. o: the rival (null draws the empty card). */
export function rivalCardSvg(o, me, esc) {
  const H = o && houseOf(o.h), rc = H ? H.c : "#FF4FB3", gold = "#E2B04A", light = "#FADE8C";
  const eye = `<g transform="translate(170 34)"><path d="M-22 0 Q0 -15 22 0 Q0 15 -22 0Z" fill="none" stroke="${gold}" stroke-width="2"/><circle r="6" fill="${gold}"/><circle r="2.4" fill="#0E0B1A"/>
    <path d="M0 -26 L30 22 H-30Z" fill="none" stroke="${gold}" stroke-width="1" opacity=".55"/></g>`;
  const seal = (x, ch, c, label) => `<g transform="translate(${x} 104)"><circle r="31" fill="#0E0B1A" stroke="${c}" stroke-width="3"/><circle r="25" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="2 3" opacity=".8"/>
    <text y="10" text-anchor="middle" font-family="Cinzel,serif" font-size="27" font-weight="700" fill="${c}">${esc(ch)}</text>
    <text y="50" text-anchor="middle" font-family="Cinzel,serif" font-size="12" font-weight="700" fill="#F4F1FF">${esc(String(label).slice(0, 18))}</text></g>`;
  const body = o
    ? `${seal(72, initial(me), gold, me || "You")}${seal(268, initial(o.n), rc, o.n)}
       <text x="170" y="112" text-anchor="middle" font-family="Cinzel,serif" font-size="30" font-weight="900" fill="#FF4FB3" class="rv-vs">VS</text>
       <text x="170" y="168" text-anchor="middle" font-family="Cinzel,serif" font-size="20" font-weight="700" fill="${light}">${o.w} – ${o.l} – ${o.d}</text>
       <text x="170" y="183" text-anchor="middle" font-family="sans-serif" font-size="9.5" letter-spacing="2" fill="#F4F1FF" opacity=".7">WINS · LOSSES · DRAWS</text>
       <text x="170" y="199" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="700" fill="#66E0C8">${esc(standing(o, o.n))} · ${games(o)} game${games(o) === 1 ? "" : "s"}</text>`
    : `<text x="170" y="112" text-anchor="middle" font-family="Cinzel,serif" font-size="17" font-weight="700" fill="${light}">No rival yet</text>
       <text x="170" y="136" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#F4F1FF" opacity=".8">Play someone in a call. The one you face most</text>
       <text x="170" y="152" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#F4F1FF" opacity=".8">becomes your Rival.</text>`;
  return `<svg class="rv-card" viewBox="0 0 340 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${o ? esc(`Your Rival: ${o.n}, ${o.w} wins, ${o.l} losses, ${o.d} draws`) : "No rival yet"}">
    <defs><linearGradient id="rv-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2A1A4A"/><stop offset="1" stop-color="#0E0B1A"/></linearGradient>
      <radialGradient id="rv-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FF3DB8" stop-opacity=".35"/><stop offset="1" stop-color="#FF3DB8" stop-opacity="0"/></radialGradient></defs>
    <rect x="1" y="1" width="338" height="218" rx="14" fill="url(#rv-bg)"/>
    <rect x="7" y="7" width="326" height="206" rx="10" fill="none" stroke="${gold}" stroke-width="1.6"/>
    <rect x="12" y="12" width="316" height="196" rx="7" fill="none" stroke="${gold}" stroke-width=".7" stroke-dasharray="2 4" opacity=".7"/>
    <circle cx="170" cy="104" r="58" fill="url(#rv-glow)"/>
    ${eye}<text x="170" y="70" text-anchor="middle" font-family="Cinzel,serif" font-size="13" font-weight="700" letter-spacing="4" fill="${gold}">YOUR RIVAL</text>
    ${body}</svg>`;
}

export const RIVAL_CSS = `
.rv-card{width:100%;max-width:380px;display:block;margin:6px auto 10px;filter:drop-shadow(0 6px 16px #0008)}
@media (prefers-reduced-motion:no-preference){.rv-card .rv-vs{animation:rv-pulse 2.4s ease-in-out infinite}}
@keyframes rv-pulse{50%{opacity:.55}}
.rv-big{display:flex;gap:10px;flex-wrap:wrap;margin:6px 0}.rv-big div{flex:1 1 70px;text-align:center;border:1px solid currentColor;border-radius:10px;padding:4px;opacity:.95}
.rv-big b{display:block;font:700 22px var(--display,Cinzel,serif)}.rv-big small{font-size:11px;letter-spacing:.08em;text-transform:uppercase;opacity:.75}
.rv-t{width:100%;border-collapse:collapse;font-size:13px;margin:4px 0 8px}.rv-t th,.rv-t td{padding:3px 4px;text-align:left;border-bottom:1px dotted currentColor}
.rv-t td+td,.rv-t th+th{white-space:nowrap}.rv-t th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;opacity:.75}.rv-t tr.rv-on td{font-weight:700}
`;

/** [left, right] page HTML for Your Grimoire. me: the member's name. head: the book's page-heading helper. */
export function rivalPages(p, esc, me, head) {
  const rec = recordOf(p), t = totals(rec), ai = aiTotals(rec), rival = rivalOf(rec), opp = opponents(rec);
  const ids = Object.keys(rec.g), local = ids.reduce((n, k) => n + (rec.g[k].l || 0), 0);
  const row = (k) => { const g = rec.g[k], gi = gameInfo(k), pp = g.p || tally(), aa = g.a || tally();
    return `<tr><td>${gi.emoji} ${esc(gi.name)}</td><td>${pp[0]}–${pp[1]}–${pp[2]}</td><td>${aa[0]}–${aa[1]}–${aa[2]}</td><td>${g.l || 0}</td></tr>`; };
  const left = head("⚔️ Wins and losses", "Games against people. Practice against The Watcher is kept apart.")
    + `<div class="rv-big"><div><b>${t.w}</b><small>Wins</small></div><div><b>${t.l}</b><small>Losses</small></div><div><b>${t.d}</b><small>Draws</small></div><div><b>${pct(t)}</b><small>Win rate</small></div></div>`
    + (ids.length ? `<table class="rv-t"><tr><th>Game</th><th>People</th><th>AI</th><th>1 screen</th></tr>${ids.map(row).join("")}</table>` : `<p class="bk-empty">Finish a game in the Board Room to start your record.</p>`)
    + `<p class="bk-note">👁️ Practice against The Watcher and other AI seats: ${wld(ai)}${local ? ` · ${local} one-screen game${local === 1 ? "" : "s"}` : ""}. Wins are written W–L–D.</p>`
    + `<h4>Head to head</h4>` + (opp.length ? `<table class="rv-t"><tr><th>Opponent</th><th>W–L–D</th><th>Last game</th></tr>${opp.map((o) => { const H = houseOf(o.h);
      return `<tr class="${rival && o.id === rival.id ? "rv-on" : ""}"><td>${rival && o.id === rival.id ? "⚔️ " : H ? H.e + " " : ""}${esc(o.n)}</td><td>${o.w}–${o.l}–${o.d}</td><td>${o.at ? new Date(o.at).toLocaleDateString([], { day: "numeric", month: "short" }) : ""}</td></tr>`; }).join("")}</table>`
      : `<p class="bk-empty">Everyone you play in a call is listed here, with your record against them.</p>`);
  const per = rival ? Object.entries(rival.g || {}).map(([k, a]) => { const gi = gameInfo(k); return `<li>${gi.emoji} ${esc(gi.name)}: ${a[0]} W · ${a[1]} L · ${a[2]} D</li>`; }).join("") : "";
  const H = rival && houseOf(rival.h);
  const right = head("⚔️ Your Rival", rival ? `${esc(rival.n)}${H ? ` · ${H.e} ${esc(H.n)}` : ""}` : "Not yet chosen")
    + `<style>${RIVAL_CSS}</style>${rivalCardSvg(rival, me, esc)}`
    + (rival ? `<ul>${per}</ul><p class="bk-note">Last game ${new Date(rival.at).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}.</p>` : "")
    + `<p class="bk-note">Your Rival is the person you have played most. A tie goes to the closest record, then the most recent game. Games against The Watcher never count here.</p>`;
  return [left, right];
}
