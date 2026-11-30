// Codex Clash: a room of the Oracle Chamber, in The Board Room (row "board"). Houses compete by category on real
// flashcards (7 decks, 1,451 cards, each deck naming its sources). Pick a category, answer its next card; miss it and
// the next House may steal for half. Most right answers in a category claims it; a majority of claims wins.
// Modes: Study (spaced repetition, this browser), vs the Oracle, pass-and-play, and Houses in a call (host runs it).
// Rewards: ✦ only, never 💎 (Board Room games pay no Essence).
import { HOUSES, HOUSE_IDS, POWER_DEFS, POWER_INFO, SECS, PTS, codex, room as ccOf, settleGame } from "./logic.js";
import * as sfx from "../cipherdesk/sfx.js";
import { tick } from "../inscriptions/sfx.js";
import { joinTable } from "../net.js";
import { host } from "../hosts/index.js";
import { reportResult } from "../rivals.js";

const GAME = "codexclash", DAY = 86400000, SRS_KEY = "oracle-codex-srs";
/** Board Room music for practice and games on one screen, Battle Grounds music for a House vs House game in a call (main.js). */
const music = (mode) => { try { dispatchEvent(new CustomEvent("chamber:music", { detail: { mode } })); } catch { /* not in a page */ } };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ELEM = { fire: "M50 12 L90 84 L10 84 Z", water: "M10 16 L90 16 L50 88 Z", air: "M50 12 L90 84 L10 84 Z M22 60 L78 60", earth: "M10 16 L90 16 L50 88 Z M22 40 L78 40" };
const DIFF = { 1: "Easy", 2: "Medium", 3: "Hard" };

/** The cards are a separate chunk (~190 KB), fetched the first time the room opens. */
export function loadCodex() { return (loadCodex.p ||= import("./cards.gen.js").then((m) => codex(m.DECKS)).catch((e) => { loadCodex.p = null; throw e; })); }

// Study boxes stay in this browser: { cardId: [box, dueDay] }. (The saved progress has a 32 KB cap.)
export function srsLoad() { try { const o = JSON.parse(localStorage.getItem(SRS_KEY) || "{}"); return Object.fromEntries(Object.entries(o).map(([k, [b, d]]) => [k, { b, due: d * DAY }])); } catch { return {}; } }
export function srsSave(srs) { try { localStorage.setItem(SRS_KEY, JSON.stringify(Object.fromEntries(Object.entries(srs).map(([k, v]) => [k, [v.b, Math.floor(v.due / DAY)]])))); } catch {} }

const CSS = () => `
.table.codexclash{background:radial-gradient(ellipse at 50% 0%,#2E1E68 0%,#120c2a 60%,#07050f 100%);display:flex;flex-direction:column;gap:10px;padding:12px;overflow:auto}
.cc-houses{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.cc-h{border:2px solid var(--hc);border-radius:10px;padding:4px 10px;background:#0c0820cc;color:var(--fg);font:600 13px var(--body);display:flex;gap:6px;align-items:center}
.cc-h.on{box-shadow:0 0 0 2px var(--hc),0 0 18px var(--hc)}
.cc-h b{font-family:var(--display)}.cc-h small{color:var(--muted)}
.cc-board{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:8px}
.cc-cat{border:1px solid var(--line);border-radius:12px;padding:8px;background:#161030e6;text-align:center;color:var(--fg);position:relative}
.cc-cat .g{font:34px/1.1 "Noto Sans Runic","DejaVu Sans",serif;color:var(--gold2)}
.cc-cat b{display:block;font:600 12px var(--display);margin-top:2px}
.cc-cat .pips{font-size:11px;color:var(--muted);margin-top:3px;letter-spacing:.1em}
.cc-cat.claimed{border:2px solid var(--hc);box-shadow:inset 0 0 22px color-mix(in srgb,var(--hc) 45%,transparent)}
.cc-cat.sealed{opacity:.55}.cc-cat .who{font-size:11px;color:var(--hc)}
.cc-cat.live{outline:2px solid var(--gold);outline-offset:2px}
.cc-card{margin:0 auto;max-width:520px;width:100%;border:1px solid var(--gold);border-radius:16px;padding:14px;background:linear-gradient(160deg,#1e1640,#0f0a24);text-align:center;color:var(--fg)}
.cc-card .meta{display:flex;justify-content:space-between;font:12px var(--body);color:var(--muted)}
.cc-card .glyph{font:72px/1.15 "Noto Sans Runic","DejaVu Sans",serif;color:var(--gold2);margin:6px 0}
.cc-card .glyph svg{width:84px;height:84px;color:var(--gold2)}
.cc-card .q{font:600 17px var(--display);margin:4px 0}
.cc-flag{display:inline-block;margin:4px 3px 0;padding:1px 8px;border-radius:999px;background:#E2B04A22;border:1px solid var(--gold);color:var(--gold2);font-size:12px}
.cc-unv{display:inline-block;font:700 10px var(--body);letter-spacing:.08em;color:#1a1300;background:var(--gold);border-radius:4px;padding:1px 6px;margin-right:6px}
#ui .cc-ch.glyphs{font:30px/1.1 "Noto Sans Runic","DejaVu Sans",serif;min-width:64px}
#ui .cc-ch.right{border-color:var(--teal);box-shadow:0 0 0 2px var(--teal)}#ui .cc-ch.wrong{opacity:.45;text-decoration:line-through}
.cc-reveal{border-left:3px solid var(--gold);padding:6px 10px;margin:6px 0;background:#E2B04A12;border-radius:6px;font-size:14px}
.cc-reveal .src{color:var(--muted);font-size:12px;margin-top:3px}
.cc-clock{height:6px;border-radius:3px;background:#3a2f6e;overflow:hidden;margin:6px 0}.cc-clock i{display:block;height:100%;background:var(--gold);transition:width 1s linear}
.cc-seat{border:2px solid var(--hc)!important}
@media (max-width:560px){.cc-h{font-size:11px;padding:2px 6px}.cc-h small{display:block}.cc-board{grid-template-columns:repeat(auto-fit,minmax(76px,1fr));gap:5px}.cc-cat{padding:5px}.cc-cat .g{font-size:24px}.cc-cat b{font-size:10px}.cc-card{padding:8px}.cc-card .glyph{font-size:44px}.cc-card .glyph svg{width:52px;height:52px}.cc-card .q{font-size:14px}}.cc-seat.mine{box-shadow:0 0 14px var(--hc)}
`;
const styleOnce = () => { if (document.getElementById("cc-style")) return; const s = document.createElement("style"); s.id = "cc-style"; s.textContent = CSS(); document.head.append(s); };

export const codexclash = {
  id: GAME, label: "Codex Clash", emoji: "🗂️", row: "board",
  blurb: "House vs House flashcards: claim categories, steal misses, study between games",
  open(ctx) {
    const { $, esc, say, ui, cap, clearReading, state, saveProgress, showStats, chime, greet, award, tableEl } = ctx;
    styleOnce();
    const P = () => state.prog, R = () => ccOf(P());
    const alive = () => tableEl.classList.contains("codexclash");
    const spark = () => { const tp = $("table-pane"); if (tp) { tp.classList.remove("sparkle"); void tp.offsetWidth; tp.classList.add("sparkle"); } };
    const myHouse = () => (HOUSES[host().id] ? host().id : "oracle");
    let C = null, G = null, table = null, net = null, timers = [];
    const later = (fn, ms) => timers.push(setTimeout(() => alive() && fn(), ms));
    const stopAll = () => { timers.forEach(clearTimeout); timers = []; if (net && net.clock) clearInterval(net.clock); };
    const opt = { cats: ["runes", "stars", "alchemy", "tarot", "zodiac"], per: 4, mystical: true };

    // ---- drawing ----
    const glyphHtml = (c) => (c.gs ? `<svg viewBox="0 0 100 100" aria-label="${c.gs} symbol"><path d="${ELEM[c.gs]}" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/></svg>` : c.g ? esc(c.g) : "");
    const hc = (h) => `--hc:${HOUSES[h].color}`;
    const nameOf = (s, pid) => { const pl = s.players.find((x) => x.id === pid); if (!pl) return "?"; const H = HOUSES[pl.house];
      if (pl.ai) return `🔮 The Oracle (${H.short})`;
      if (G && G.mode === "call") { const who = Object.entries(net.seats).filter(([, h]) => h === pl.house).map(([id]) => table.nameOf(id)); return `${H.emoji} ${H.short}${who.length ? ` (${who.join(", ")})` : ""}`; }
      if (G && G.mode === "ai") return `${H.emoji} ${state.name}`;
      return `${H.emoji} ${H.short}`; };
    function draw(s) {
      tableEl.className = "table codexclash";
      const st = C.standings(s), act = s.phase === "done" ? null : C.actor(s);
      const houses = `<div class="cc-houses">${st.map((x) => `<span class="cc-h${x.id === act ? " on" : ""}" style="${hc(x.house)}"><b>${HOUSES[x.house].emoji} ${esc(HOUSES[x.house].short)}</b><small>${x.claims} claimed · ${x.score} pts</small></span>`).join("")}</div>`;
      const board = `<div class="cc-board">${s.cats.map((cat) => { const d = C.DECKS[cat], cl = s.claimed[cat], owner = cl && cl !== "sealed" ? s.players.find((x) => x.id === cl) : null;
        const left = s.queue[cat], pips = (Array.isArray(left) ? left : []).map((x) => "●".repeat(typeof x === "number" ? x : C.CARD[x].d)).join(" ");
        return `<div class="cc-cat${owner ? " claimed" : cl === "sealed" ? " sealed" : ""}${s.cur && s.cur.cat === cat ? " live" : ""}" ${owner ? `style="${hc(owner.house)}"` : ""}><div class="g">${esc(d.glyph)}</div><b>${esc(d.name)}</b>
          <div class="pips">${owner ? `<span class="who">${HOUSES[owner.house].emoji} claimed</span>` : cl === "sealed" ? "🔒 sealed (tie)" : pips || "—"}</div></div>`; }).join("")}</div>`;
      let card = "";
      if (s.cur) { const c = C.CARD[s.cur.card], flags = [s.cur.steal ? `⚡ steal: ${esc(nameOf(s, s.cur.answerer))}` : "", s.cur.mult > 1 ? "✶ Starlight: double" : "", s.cur.echo ? "🔔 Echo: full steal" : "", s.cur.rewrite ? "✎ Rewrite ready" : ""].filter(Boolean);
        card = `<div class="cc-card"><div class="meta"><span>${esc(C.DECKS[s.cur.cat].name)}</span><span>${DIFF[c.d]} · ${PTS[c.d]} pts</span></div><div class="glyph">${glyphHtml(c)}</div><div class="q">${esc(c.q)}</div>${flags.map((f) => `<span class="cc-flag">${f}</span>`).join("")}</div>`; }
      tableEl.innerHTML = houses + card + board;
    }
    const revealHtml = (s) => { const L = s.last; if (!L) return ""; const c = C.CARD[L.card];
      return `<div class="cc-reveal"><div><b>Answer:</b> ${esc(c.a)} · ${L.scorer ? `${esc(nameOf(s, L.scorer))} scores ${L.pts}` : "nobody scores"}${L.claimed ? ` · ${L.claimed === "sealed" ? `🔒 ${esc(C.DECKS[c.cat].name)} is sealed` : `🏛️ ${esc(nameOf(s, L.claimed))} claims ${esc(C.DECKS[c.cat].name)}`}` : ""}</div>
        ${c.n ? `<div>${esc(c.n)}</div>` : ""}${c.unv ? `<div><span class="cc-unv">DISPUTED</span>${esc(c.unv)}</div>` : ""}<div class="src">Source: ${esc(C.DECKS[c.cat].sources)}</div></div>`; };
    const choicesHtml = (s, live) => { const c = C.CARD[s.cur.card];
      return `<div class="choices col">${s.cur.choices.map((t, i) => `<button class="c cc-ch${c.glyphAnswers ? " glyphs" : ""}${s.cur.removed.includes(i) ? " wrong" : ""}" type="button" data-i="${i}" ${!live || s.cur.removed.includes(i) ? "disabled" : ""}>${c.glyphAnswers ? "" : `<b>${"ABCD"[i]}</b> `}${esc(t)}</button>`).join("")}</div>`; };

    // ---- one screen for every mode: who may act decides what the buttons do ----
    const mayAct = (s, pid) => { const pl = s.players.find((x) => x.id === pid); if (!pl || pl.ai) return false;
      if (G.mode === "call") return net.seats[table.me.id] === pid; return true; };
    function screen() {
      const s = G.mode === "call" && !table.isHost() ? net.view : G.s; if (!s) return;
      stopLocalClock(); draw(s);
      if (s.phase === "done") return finish(s);
      const p = C.actor(s), mine = mayAct(s, p), who = esc(nameOf(s, p));
      const clock = G.mode === "call" && s.phase === "answer" && net.left != null ? `<div class="cc-clock"><i id="cc-tbar" style="width:${(100 * net.left) / SECS}%"></i></div>` : "";
      const top = `<div class="cx-top"><b>🗂️ Codex Clash</b> · ${s.mystical ? "Mystical" : "Classic"} · card ${s.n + (s.cur ? 1 : 0)} · first to ${Math.floor(s.cats.length / 2) + 1} claims</div>`;
      if (s.phase === "pick") {
        const moves = mine ? C.legalMoves(s, p) : [];
        say(mine ? `${who}, pick a category.` : `${who} is choosing…`);
        ui(`${top}${revealHtml(s)}<div class="group">${mine ? "Pick a category" : `Waiting for ${who}`}</div><div class="choices">${s.cats.map((cat) => { const ok = moves.some((m) => m.cat === cat), d = C.DECKS[cat];
          return `<button class="c" type="button" data-cat="${cat}" ${ok ? "" : "disabled"}>${esc(d.glyph)} ${esc(d.name)}</button>`; }).join("")}</div>${leaveBtn()}`);
        $("ui").querySelectorAll("[data-cat]").forEach((b) => (b.onclick = () => { sfx.click(); send({ type: "pick", cat: b.dataset.cat }); }));
      } else {
        const moves = mine ? C.legalMoves(s, p) : [], pw = moves.filter((m) => m.type === "power").map((m) => m.id), canPass = moves.some((m) => m.type === "pass");
        say(mine ? (s.cur.steal ? `${who}, steal it for half, or pass.` : `${who}, your card.`) : `${who} is answering…`);
        ui(`${top}${clock}${choicesHtml(s, mine)}<div class="choices">${pw.map((id) => `<button class="c small" type="button" data-pw="${id}" title="${esc(POWER_INFO[id].text)}">✦ ${esc(POWER_INFO[id].name)}: ${esc(POWER_INFO[id].text)}</button>`).join("")}${canPass ? `<button class="c small" type="button" id="cc-pass">Pass</button>` : ""}</div>${leaveBtn()}`);
        $("ui").querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => send({ type: "answer", choice: +b.dataset.i })));
        $("ui").querySelectorAll("[data-pw]").forEach((b) => (b.onclick = () => { sfx.decode(2); send({ type: "power", id: b.dataset.pw }); }));
        if ($("cc-pass")) $("cc-pass").onclick = () => send({ type: "pass" });
        if (G.mode === "call") startLocalClock();
      }
      if ($("cc-leave")) $("cc-leave").onclick = () => (G.mode === "call" ? leaveCall() : lobby(false));
      if (G.mode !== "call" || table.isHost()) aiTurn();
    }
    const leaveBtn = () => `<div class="choices"><button class="c small" type="button" id="cc-leave">${G.mode === "call" ? "Leave the table" : "End game"}</button></div>`;
    let lc = null;
    const stopLocalClock = () => { if (lc) clearInterval(lc); lc = null; };
    function startLocalClock() { const t0 = Date.now(), from = net.left; lc = setInterval(() => { if (!alive()) return stopLocalClock(); const l = Math.max(0, from - (Date.now() - t0) / 1000), b = $("cc-tbar"); if (b) b.style.width = (100 * l) / SECS + "%"; if (l <= 5 && l > 0) tick(l <= 2); }, 1000); }

    function send(mv) {
      if (G.mode === "call" && !table.isHost()) { table.up({ k: "mv", mv }); return; }
      move(mv);
    }
    function move(mv) {
      const before = G.s; let s;
      try { s = C.apply(G.s, mv); } catch { return; } // a stale tap
      G.s = s;
      if (mv.type === "answer") { const L = s.last; if (L && L.scorer) { sfx.scratch(); if (L.claimed && L.claimed !== "sealed") chime(1); } else if (s.cur && s.cur.card === before.cur.card) sfx.click(); }
      if (G.mode === "call") broadcast();
      screen();
    }
    function aiTurn() {
      const s = G.s; if (!s || s.phase === "done") return; const p = C.actor(s), pl = s.players.find((x) => x.id === p);
      if (!pl || !pl.ai || G.aiBusy) return; G.aiBusy = true;
      later(() => { G.aiBusy = false; if (G.s !== s) return; const mv = C.aiMove(s, p); if (mv) move(mv); }, s.phase === "pick" ? 1100 : 1800);
    }

    // ---- local games ----
    function startLocal(mode, houses) {
      stopAll(); clearReading();
      const players = mode === "ai" ? [{ id: "p1", house: myHouse() }, { id: "p2", house: HOUSE_IDS.find((h) => h !== myHouse()), ai: true }] : houses.map((h, i) => ({ id: "p" + (i + 1), house: h }));
      music(mode === "call" ? "battle" : "board"); G = { mode, s: C.newGame({ seed: (Math.random() * 2 ** 31) >>> 0, mystical: opt.mystical, perCat: opt.per, cats: opt.cats, players }) };
      cap("🗂️ Codex Clash"); sfx.unfold();
      screen();
    }
    function finish(s) {
      stopLocalClock(); if (G.finished) return; G.finished = true;
      const res = C.result(s), mineIds = G.mode === "call" ? [net.seats[table.me.id]] : G.mode === "ai" ? ["p1"] : [], won = res.winner && mineIds.includes(res.winner);
      const played = G.mode === "pp" || mineIds[0] != null, r = settleGame(R(), { won, draw: res.draw, online: G.mode === "call" });
      if (played) { award(r.xp, 0); saveProgress(); showStats(); }
      const rv = record(s, res, mineIds[0]);
      const w = res.winner && s.players.find((x) => x.id === res.winner);
      if (won || (G.mode === "pp" && w)) { spark(); chime(3); sfx.finale(true); ctx.banter?.("win"); } else if (mineIds[0] != null && !res.draw) { sfx.finale(false); ctx.banter?.("lose"); }
      say((res.draw ? "A dead heat. The Codex is shared." : w ? `${nameOf(s, w.id)} wins Codex Clash${res.kind === "claims" ? " on claims" : " on points"}!` : "The game is over.") + (rv && rv.line ? " " + rv.line : ""));
      ui(`<div class="cx-top"><b>🏆 Final standings</b> · ${res.kind === "claims" ? "won on claims" : "decided on points"}</div>${revealHtml(s)}
        <ol class="in-rank">${res.standings.map((x) => `<li>${esc(nameOf(s, x.id))} · ${x.claims} claimed · ${x.score} pts${x.id === res.winner ? " 🏆" : ""}</li>`).join("")}</ol>
        ${played ? `<div class="reward"><div><b>+${r.xp} ✦</b> · Board Room games pay no 💎</div></div>` : ""}
        <div class="choices">${G.mode === "call" ? `${table && table.isHost() ? `<button class="c main" type="button" id="cc-again">🗂️ New game at this table</button>` : ""}<button class="c" type="button" id="cc-leave2">Leave the table</button>`
          : `<button class="c main" type="button" id="cc-again">🗂️ Play again</button><button class="c" type="button" id="cc-lobby">↩ Codex Clash</button>`}</div>`);
      if ($("cc-again")) $("cc-again").onclick = () => (G.mode === "call" ? callLobby() : startLocal(G.mode, G.s.players.map((x) => x.house)));
      if ($("cc-lobby")) $("cc-lobby").onclick = () => lobby(false);
      if ($("cc-leave2")) $("cc-leave2").onclick = leaveCall;
    }

    /** Wins and losses for Your Grimoire (rivals.js). In a call each person seated with another House is an opponent;
     *  head to head goes by final standing. Games against the Oracle's seat are practice; one screen counts as played. */
    function record(s, res, mine) {
      const outcome = (a, b) => { const ia = res.standings.findIndex((x) => x.id === a), ib = res.standings.findIndex((x) => x.id === b), A = res.standings[ia], B = res.standings[ib];
        if (!A || !B || (A.claims === B.claims && A.score === B.score)) return "draw"; return ia < ib ? "win" : "loss"; };
      const overall = res.draw ? "draw" : res.winner === mine ? "win" : "loss", matchId = `cc-${s.seed}-${s.players.map((x) => x.id).join("")}`;
      if (G.mode === "pp") return reportResult(ctx, { game: GAME, matchId, vs: "local", result: "draw" });
      if (mine == null) return null; // watching
      if (G.mode === "call") {
        const opp = Object.entries(net.seats || {}).filter(([id, h]) => h !== mine && id !== table?.me?.id).map(([id, h]) => ({ id, name: table?.nameOf(id), house: h, result: outcome(mine, h) }));
        if (opp.length) return reportResult(ctx, { game: GAME, matchId, vs: "people", result: overall, opponents: opp });
      }
      return reportResult(ctx, { game: GAME, matchId, vs: "ai", result: overall }); // against the Oracle's seat only
    }

    // ---- lobby ----
    function settingsHtml() {
      return `<div class="group">Categories (${opt.cats.length}, first to ${Math.floor(opt.cats.length / 2) + 1} claims)</div><div class="choices">${Object.entries(C.DECKS).map(([id, d]) => `<button class="c small${opt.cats.includes(id) ? " on" : ""}" type="button" data-dk="${id}" aria-pressed="${opt.cats.includes(id)}">${esc(d.glyph)} ${esc(d.name)}</button>`).join("")}</div>
        <div class="choices"><button class="c small${opt.mystical ? " on" : ""}" type="button" id="cc-myst" aria-pressed="${opt.mystical}">${opt.mystical ? "✦ Mystical: House powers on" : "Classic: no powers"}</button>${[3, 4, 5].map((n) => `<button class="c small${opt.per === n ? " on" : ""}" type="button" data-per="${n}">${n} cards each</button>`).join("")}</div>`;
    }
    function wireSettings(redraw) {
      $("ui").querySelectorAll("[data-dk]").forEach((b) => (b.onclick = () => { const id = b.dataset.dk; if (opt.cats.includes(id)) { if (opt.cats.length > 3) opt.cats = opt.cats.filter((x) => x !== id); else say("Keep at least 3 categories."); } else opt.cats.push(id); redraw(); }));
      $("cc-myst").onclick = () => { opt.mystical = !opt.mystical; redraw(); };
      $("ui").querySelectorAll("[data-per]").forEach((b) => (b.onclick = () => { opt.per = +b.dataset.per; redraw(); }));
    }
    function boardPreview() {
      tableEl.className = "table codexclash";
      tableEl.innerHTML = `<div class="cc-card"><div class="meta"><span>The Board Room</span><span>${Object.values(C.DECKS).reduce((n, d) => n + d.cards.length, 0).toLocaleString()} cards</span></div><div class="glyph">🗂️</div><div class="q">Codex Clash</div></div>
        <div class="cc-board">${Object.values(C.DECKS).map((d) => `<div class="cc-cat"><div class="g">${esc(d.glyph)}</div><b>${esc(d.name)}</b><div class="pips">${d.cards.length} cards</div></div>`).join("")}</div>`;
    }
    function lobby(first) {
      stopAll(); clearReading(); G = null; cap("🗂️ Codex Clash"); boardPreview(); sfx.unfold();
      const r = R();
      say(first && !r.plays ? `Codex Clash, ${state.name}. Houses take turns picking a category and answering its next card. Miss, and the next House can steal it for half. Win the most cards in a category to claim it.`
        : pick([`Cards are shuffled, ${state.name}. Which House takes the first category?`, "Seven decks, every card from a real source. Pick your battle.", "The Board Room is open. Study first, or straight into a clash?"]));
      ui(`<div class="cx-top"><b>🗂️ Codex Clash</b> · ${r.games} games · ${r.wins} wins · ${r.studied} cards studied</div>${settingsHtml()}
        <div class="choices col"><button class="c main" type="button" id="cc-call"><b>⚔️ Houses in this call</b><br><small>Everyone sits with a House; teammates answer together. 20 s clock.</small></button>
        <button class="c" type="button" id="cc-ai"><b>🔮 Clash with the Oracle</b><br><small>Your House against hers</small></button>
        <button class="c" type="button" id="cc-pp"><b>🎲 One screen, many Houses</b><br><small>Pass-and-play, or screen-share on game night</small></button>
        <button class="c" type="button" id="cc-study"><b>📖 Study the cards</b><br><small>Spaced repetition: what you miss comes back sooner</small></button></div>
        <div class="choices"><button class="c" type="button" id="cc-br">♟️ The Board Room</button><button class="c" type="button" id="back">✦ Back</button></div>`);
      wireSettings(() => lobby(false));
      $("cc-ai").onclick = () => startLocal("ai");
      $("cc-pp").onclick = () => ppSetup([myHouse(), HOUSE_IDS.find((h) => h !== myHouse())]);
      $("cc-study").onclick = () => studySetup();
      $("cc-call").onclick = () => callLobby();
      $("cc-br").onclick = () => ctx.go("boardroom");
      $("back").onclick = () => { stopAll(); greet(); };
    }
    function ppSetup(sel) {
      say("Which Houses are at the table? Two to five.");
      ui(`<div class="cx-top"><b>🎲 One screen</b> · ${sel.length} Houses</div><div class="choices">${HOUSE_IDS.map((h) => `<button class="c cc-seat${sel.includes(h) ? " mine on" : ""}" style="${hc(h)}" type="button" data-h="${h}">${HOUSES[h].emoji} ${esc(HOUSES[h].short)}</button>`).join("")}</div>
        <div class="choices"><button class="c main" type="button" id="cc-go" ${sel.length < 2 ? "disabled" : ""}>Start</button><button class="c" type="button" id="cc-lobby">↩ Back</button></div>`);
      $("ui").querySelectorAll("[data-h]").forEach((b) => (b.onclick = () => { const h = b.dataset.h; ppSetup(sel.includes(h) ? sel.filter((x) => x !== h) : [...sel, h]); }));
      $("cc-go").onclick = () => startLocal("pp", sel);
      $("cc-lobby").onclick = () => lobby(false);
    }

    // ---- study: Leitner boxes (0,1,3,7,16,35 days), kept in this browser ----
    function studySetup() {
      const srs = srsLoad(), now = Date.now();
      say("Choose decks to study. Due cards come first, then new ones, easiest first.");
      ui(`<div class="cx-top"><b>📖 Study</b> · boxes kept in this browser</div><div class="choices col">${Object.entries(C.DECKS).map(([id, d]) => { const due = d.cards.filter((c) => srs[c.id] && srs[c.id].due <= now).length;
        return `<button class="c" type="button" data-sd="${id}"><b>${esc(d.glyph)} ${esc(d.name)}</b> <span class="note">${Math.round(C.mastery(id, srs) * 100)}% mastered${due ? ` · ${due} due` : ""}</span></button>`; }).join("")}
        <button class="c main" type="button" id="cc-sall">All decks</button></div><div class="note">Right answers come back tomorrow, then in 3, 7, 16 and 35 days. A miss returns later this session.</div>
        <div class="choices"><button class="c" type="button" id="cc-lobby">↩ Codex Clash</button></div>`);
      $("ui").querySelectorAll("[data-sd]").forEach((b) => (b.onclick = () => study([b.dataset.sd])));
      $("cc-sall").onclick = () => study(Object.keys(C.DECKS));
      $("cc-lobby").onclick = () => lobby(false);
    }
    function study(cats) {
      stopAll(); clearReading(); cap("📖 Codex Clash study");
      const srs = srsLoad(), q = C.studyQueue(cats, srs, Date.now(), 15), missed = new Set(); let right = 0, seen = 0;
      if (!q.length) { say("Nothing due in those decks right now. Come back tomorrow."); return studySetup(); }
      const show = () => {
        if (!q.length) return studyDone();
        const id = q[0], c = C.CARD[id], { choices, correct } = C.choicesFor(id, (Math.random() * 2 ** 31) >>> 0);
        tableEl.className = "table codexclash";
        tableEl.innerHTML = `<div class="cc-card"><div class="meta"><span>${esc(C.DECKS[c.cat].name)}</span><span>${DIFF[c.d]} · box ${srs[id] ? srs[id].b : 0}</span></div><div class="glyph">${glyphHtml(c)}</div><div class="q">${esc(c.q)}</div></div>`;
        say(pick(["Take your time.", "What do you think?", "No clock in the study."]));
        ui(`<div class="cx-top"><b>📖 Study</b> · ${q.length} left · ${right} right</div><div class="choices col">${choices.map((t, i) => `<button class="c cc-ch${c.glyphAnswers ? " glyphs" : ""}" type="button" data-i="${i}">${c.glyphAnswers ? "" : `<b>${"ABCD"[i]}</b> `}${esc(t)}</button>`).join("")}</div>
          <div class="choices"><button class="c small" type="button" id="cc-sstop">Stop</button></div>`);
        $("ui").querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => {
          const ok = +b.dataset.i === correct; seen++; q.shift();
          if (!missed.has(id)) { srs[id] = C.grade(srs[id], ok, Date.now()); srsSave(srs); }
          if (ok) { right++; sfx.scratch(); } else { sfx.click(); if (!missed.has(id)) { missed.add(id); q.push(id); } }
          $("ui").querySelectorAll("[data-i]").forEach((x) => { x.disabled = true; if (+x.dataset.i === correct) x.classList.add("right"); else if (x === b) x.classList.add("wrong"); });
          const box = document.createElement("div"); box.className = "cc-reveal";
          box.innerHTML = `<div><b>${ok ? "✓ Right" : "✗ Not quite"}:</b> ${esc(c.a)}</div>${c.n ? `<div>${esc(c.n)}</div>` : ""}${c.unv ? `<div><span class="cc-unv">DISPUTED</span>${esc(c.unv)}</div>` : ""}<div class="src">Source: ${esc(C.DECKS[c.cat].sources)}</div>`;
          const nx = document.createElement("div"); nx.className = "choices"; nx.innerHTML = `<button class="c main" type="button" id="cc-next">Next card</button>`;
          $("ui").append(box, nx); $("cc-next").onclick = show; $("cc-next").focus();
        }));
        $("cc-sstop").onclick = studyDone;
      };
      const studyDone = () => {
        const r = R(); r.studied += seen; r.plays++; const xp = Math.min(15, right);
        if (seen) { award(xp, 0); saveProgress(); showStats(); } if (right >= 10) chime(1);
        say(seen ? `${right} of ${seen} right. The ones you missed come back first next time.` : "Study closed.");
        ui(`<div class="reward"><div><b>+${seen ? xp : 0} ✦</b> · ${right} / ${seen} right</div></div><div class="note">${cats.map((k) => `${esc(C.DECKS[k].name)} ${Math.round(C.mastery(k, srsLoad()) * 100)}% mastered`).join(" · ")}</div>
          <div class="choices"><button class="c main" type="button" id="cc-smore">📖 Study more</button><button class="c" type="button" id="cc-lobby">↩ Codex Clash</button></div>`);
        $("cc-smore").onclick = () => study(cats); $("cc-lobby").onclick = () => lobby(false);
      };
      show();
    }

    // ---- Houses in a call: the host's client runs the game; members send moves; seats are by House ----
    function callTop() { return `<div class="cx-top">⚔️ Codex Clash table · ${table ? table.members.length : 0} in the call${table && table.host ? ` · host ${esc(table.nameOf(table.host))}` : ""}</div>`; }
    async function callLobby() {
      stopAll();
      if (!table) {
        say("Setting out the decks…"); ui(`<div class="note">Joining the call's table…</div>`);
        try { table = await joinTable(GAME, state); net = { seats: {}, ai: null, view: null, left: null }; wire(); }
        catch (e) { table = null; say(e.message || "House games need a Discord voice call."); ui(`<div class="note">You can still clash with the Oracle or play on one screen.</div><div class="choices"><button class="c" type="button" id="cc-lobby">↩ Codex Clash</button></div>`); $("cc-lobby").onclick = () => lobby(false); return; }
        if (!table.isHost()) table.up({ k: "seat", house: myHouse() }); else net.seats[table.me.id] = myHouse();
      }
      G = null; pushLobby(); seatScreen();
    }
    function seatScreen() {
      if (!table) return lobby(false);
      const isHost = table.isHost(), mine = net.seats[table.me.id], taken = new Set(Object.values(net.seats).concat(net.ai ? [net.ai] : []));
      clearReading(); boardPreview();
      say(isHost ? `You're hosting, ${state.name}. Everyone sits with a House; two people in one House play as a team.` : `Sit with a House. ${table.nameOf(table.host)} starts the game.`);
      ui(`${callTop()}<div class="group">Seats</div><div class="choices col">${HOUSE_IDS.map((h) => { const who = Object.entries(net.seats).filter(([, x]) => x === h).map(([id]) => table.nameOf(id)).concat(net.ai === h ? ["🔮 the Oracle"] : []);
          return `<button class="c cc-seat${mine === h ? " mine on" : ""}" style="${hc(h)}" type="button" data-seat="${h}"><b>${HOUSES[h].emoji} ${esc(HOUSES[h].name)}</b> <span class="note">${who.length ? esc(who.join(", ")) : "empty"}</span></button>`; }).join("")}</div>
        ${isHost ? settingsHtml() + `<div class="choices"><button class="c small" type="button" id="cc-addai">${net.ai ? "Remove the Oracle" : "🔮 Seat the Oracle too"}</button></div>` : ""}
        <div class="choices">${isHost ? `<button class="c main" type="button" id="cc-start" ${taken.size < 2 ? "disabled" : ""}>⚔️ Start (${taken.size} Houses)</button>` : ""}<button class="c" type="button" id="cc-leave3">Leave</button></div>`);
      $("ui").querySelectorAll("[data-seat]").forEach((b) => (b.onclick = () => { const h = b.dataset.seat; if (h === net.ai) return say("The Oracle sits there."); sfx.click();
        if (isHost) { net.seats[table.me.id] = h; pushLobby(); seatScreen(); } else table.up({ k: "seat", house: h }); }));
      if (isHost) { wireSettings(() => { pushLobby(); seatScreen(); });
        $("cc-addai").onclick = () => { net.ai = net.ai ? null : HOUSE_IDS.find((h) => !Object.values(net.seats).includes(h)) || null; pushLobby(); seatScreen(); };
        $("cc-start").onclick = hostStart; }
      $("cc-leave3").onclick = leaveCall;
    }
    const pushLobby = () => { if (table && table.isHost()) table.to("*", { k: "lobby", seats: net.seats, ai: net.ai }); };
    function hostStart() {
      const houses = HOUSE_IDS.filter((h) => Object.values(net.seats).includes(h) || net.ai === h);
      if (houses.length < 2) return say("Two Houses at least.");
      const s = C.newGame({ seed: (Math.random() * 2 ** 31) >>> 0, mystical: opt.mystical, perCat: opt.per, cats: opt.cats, players: houses.map((h) => ({ id: h, house: h, ai: h === net.ai && !Object.values(net.seats).includes(h) })) });
      G = { mode: "call", s }; music("battle"); broadcast(); cap("🗂️ Codex Clash"); sfx.unfold(); screen();
      net.clock = setInterval(hostClock, 1000);
    }
    function hostClock() {
      if (!G || !G.s || !table || !table.isHost()) return; const s = G.s;
      if (s.phase !== "answer") { net.deadline = null; return; }
      const p = C.actor(s), pl = s.players.find((x) => x.id === p); if (pl && pl.ai) return;
      if (Date.now() >= net.deadline) move({ type: "answer", choice: -1 });
    }
    function broadcast() {
      const s = G.s; if (s.phase === "answer") { const key = s.cur.card + ":" + s.cur.answerer + ":" + s.cur.removed.length; if (net.key !== key) { net.key = key; net.deadline = Date.now() + SECS * 1000; } net.left = Math.max(0, Math.round((net.deadline - Date.now()) / 1000)); } else net.left = null;
      table.to("*", { k: "state", v: C.view(s), seats: net.seats, ai: net.ai, left: net.left });
      table.snap({ s, seats: net.seats, ai: net.ai });
    }
    function wire() {
      table.on("members", ({ members }) => {
        if (table.isHost()) { const ids = new Set(members.map((m) => m.id)); for (const id of Object.keys(net.seats)) if (!ids.has(id)) delete net.seats[id]; pushLobby(); if (G && G.s) broadcast(); }
        if (alive() && !G) seatScreen();
      });
      table.on("host", (snap) => { // the old host left: this client runs the game now
        if (snap && snap.s && snap.s.phase !== "done") { net.seats = snap.seats || {}; net.ai = snap.ai || null; G = { mode: "call", s: snap.s }; music("battle"); net.key = null; if (net.clock) clearInterval(net.clock); net.clock = setInterval(hostClock, 1000); say("You're the host now. The game carries on."); broadcast(); screen(); }
        else if (alive() && !G) { net.seats[table.me.id] ||= myHouse(); pushLobby(); seatScreen(); }
      });
      table.on("msg", ({ from, m }) => {
        if (!m || typeof m !== "object") return;
        if (table.isHost()) {
          if (m.k === "seat" && HOUSES[m.house] && m.house !== net.ai && !(G && G.s && G.s.phase !== "done")) { net.seats[from] = m.house; pushLobby(); if (alive() && !G) seatScreen(); }
          else if (m.k === "mv" && G && G.s && m.mv && typeof m.mv === "object") { const p = C.actor(G.s); if (p && net.seats[from] === p) move({ type: String(m.mv.type), cat: m.mv.cat, choice: m.mv.choice, id: m.mv.id }); }
          return;
        }
        if (from !== table.host) return;
        if (m.k === "lobby") { net.seats = m.seats || {}; net.ai = m.ai || null; if (alive() && (!G || G.finished)) { G = null; seatScreen(); } }
        else if (m.k === "state" && m.v) { net.view = m.v; net.seats = m.seats || net.seats; net.ai = m.ai || null; net.left = m.left;
          if (!G || G.finished) { G = { mode: "call" }; music("battle"); cap("🗂️ Codex Clash"); }
          if (alive()) screen(); }
      });
      table.on("close", () => { table = null; if (G && G.mode === "call" && !G.finished) { say("The table closed."); lobby(false); } });
    }
    function leaveCall() { if (table) table.leave(); table = null; net = null; stopAll(); lobby(false); }

    // ---- open ----
    tableEl.className = "table codexclash"; tableEl.innerHTML = `<div class="cc-card"><div class="glyph">🗂️</div><div class="q">Shuffling the decks…</div></div>`;
    ui(`<div class="note">Opening the card boxes…</div>`);
    loadCodex().then((c) => { C = c; if (alive()) (ctx.arg && ctx.arg.mode === "call" ? callLobby() : lobby(true)); })
      .catch(() => { say("The card boxes wouldn't open. Check the connection and try again."); ui(`<div class="choices"><button class="c" type="button" id="back">✦ Back</button></div>`); $("back").onclick = greet; });
  },
};

/** Codex page line. */
export function codexclashCodex(p, esc) {
  const r = ccOf(p);
  return `<div class="note">🗂️ Codex Clash: ${r.games} games · ${r.wins} wins · ${r.calls} in a call · ${r.studied} cards studied</div>`;
}
