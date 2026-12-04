// The 🎭 Party Room (Frank 2026-12-01): the one place in the Chamber to play House games WITH other people. The House
// wings are solo (net.js setMultiHere); here, in ⛲ The Common Grounds, Juno Morrow (hosts/hall.js) lays out the
// multiplayer side of every House's games, grouped by House. A member plays only the Houses their picks have opened
// (levels.js openHouses: home House at L1, second at L2, third at L3, so three by L4's Common Grounds); the rest show
// locked with the level that opens them. With the House gate off every House is open (today's behaviour).
// Party games pay what their rooms pay. Wagers never happen here: they live only in the Battle Grounds.
import { HOUSE_IDS, openHouses, unlockHint } from "../levels.js";

/** The multiplayer modes, by House. room: the Chamber room it opens; how: what you play there together. A room two
 *  Houses share (the Herbalist's Grimoire) is listed under both, and opens if either House is open. */
export const PARTY_GAMES = {
  every: [
    { room: "possession", emoji: "👻", name: "Possession", how: "Take turns possessing the host and tell a tale together, then vote" },
    { room: "fate", emoji: "🎴", name: "Decks of Fate", how: "A Festival against a friend, or trade cards card for card" },
  ],
  alchemist: [
    { room: "alchemy", emoji: "⚗️", name: "Alchemist's Lab", how: "Lab race against everyone in the call" },
    { room: "duel", emoji: "⚛️", name: "Element Duel", how: "Duel a friend with real compounds, or play Fact or Fib" },
    { room: "fireworks", emoji: "🎆", name: "Fireworks Workshop", how: "Show Night with the whole call" },
    { room: "flametest", emoji: "🔥", name: "Flame Test Lab", how: "Flame race, or the Flame Show studio" },
    { room: "leadgold", emoji: "⚛️", name: "Lead into Gold", how: "Co-op chain with the call" },
    { room: "grimoire", emoji: "🌿", name: "Herbalist's Grimoire", how: "Fact or Fib about real herbs" },
  ],
  observatory: [
    { room: "rummy", emoji: "🃏", name: "Constellation Rummy", how: "Play rummy with real stars against each other" },
  ],
  parlour: [
    { room: "seance", emoji: "🕯️", name: "Séance: Guess the Ghost", how: "Group séance, or find the Impostor at the table" },
    { room: "darkseance", emoji: "🕯️", name: "The Dark Séance", how: "Committee night with friends" },
    { room: "mentalist", emoji: "🎩", name: "The Mentalist", how: "The two-person act with a partner" },
    { room: "phantasmagoria", emoji: "🏮", name: "Phantasmagoria", how: "Show night with friends" },
    { room: "casefiles", emoji: "🗂️", name: "Case Files", how: "Fact or Fib about real hoaxes" },
  ],
  scriptorium: [
    { room: "blackchamber", emoji: "🕯️", name: "Black Chamber", how: "Cipher duel against friends" },
    { room: "cipherdesk", emoji: "🗝️", name: "Cipher Desk", how: "Split Key with the call" },
    { room: "inscriptions", emoji: "🔎", name: "Inscription Tray", how: "Script race against friends" },
    { room: "memory", emoji: "🃏", name: "Grimoire Memory", how: "Memory duel against a friend" },
    { room: "grimoire", emoji: "🌿", name: "Herbalist's Grimoire", how: "Fact or Fib about real herbs" },
  ],
};
/** Every room reachable from the Party Room (Juno's rooms list). */
export const PARTY_ROOMS = [...new Set(Object.values(PARTY_GAMES).flat().map((g) => g.room))];

/** The Houses this member may play here: every House with the gate off, else the Houses their picks opened. */
export const partyHouses = (prog, gateOn) => (gateOn ? openHouses(prog) : [...HOUSE_IDS]);
/** May this member open this room from the Party Room? */
export function partyCanPlay(room, prog, gateOn) {
  const open = partyHouses(prog, gateOn);
  return Object.entries(PARTY_GAMES).some(([h, gs]) => (h === "every" || open.includes(h)) && gs.some((g) => g.room === room));
}

const CSS = `
.table.partyroom{background:radial-gradient(ellipse at 50% 8%,#5a1446 0%,#24082a 52%,#0E0B1A 100%);display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px;overflow:auto}
.pr-sign{font:900 clamp(18px,3.4vw,30px)/1.1 var(--display);letter-spacing:.08em;color:#F2B63C;text-shadow:0 0 18px #FF3DB888;text-align:center}
.pr-host{font:600 12px var(--body);letter-spacing:.14em;text-transform:uppercase;color:#FF3DB8;text-align:center}
.pr-sub{font:13px var(--body);color:var(--muted);text-align:center;max-width:620px}
.pr-houses{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:6px;width:100%;max-width:640px}
.pr-h{border:1px solid var(--acc);border-radius:12px;padding:6px;background:#161030e6;text-align:center;color:var(--fg)}
.pr-h .e{font-size:22px}.pr-h b{display:block;font:600 12px var(--display);margin-top:2px}.pr-h i{font:700 10px var(--body);letter-spacing:.08em;color:var(--acc)}
.pr-h.shut{opacity:.45;border-style:dashed;filter:grayscale(.6)}
.pr-group{margin-top:6px;font:700 12px var(--body);letter-spacing:.1em;text-transform:uppercase;color:var(--acc,#F2B63C)}
.pr-locked{font:12px var(--body);color:var(--muted);padding:2px 0}
`;
const styleOnce = () => { if (document.getElementById("pr-style")) return; const s = document.createElement("style"); s.id = "pr-style"; s.textContent = CSS; document.head.append(s); };

/** hosts: HOSTS from hosts/index.js (for House names, emoji and colours). */
export function partyRoom(hosts) {
  const H = (id) => hosts.find((h) => h.id === id) || { id, house: id, emoji: "✦", accent: "#F2B63C" };
  return {
    id: "partyroom", label: "The Party Room", emoji: "🎭", row: "party",
    blurb: "Play the Houses' games together, in a call",
    open(ctx) {
      const { $, esc, say, ui, cap, clearReading, state, tableEl } = ctx;
      styleOnce(); clearReading(); cap("🎭 The Party Room");
      const gate = !!state.gate, open = partyHouses(state.prog, gate);
      const houses = HOUSE_IDS.filter((h) => (PARTY_GAMES[h] || []).length);
      tableEl.className = "table partyroom";
      tableEl.innerHTML = `<div class="pr-sign">🎭 THE PARTY ROOM</div><div class="pr-host">House games, together · hosted by Juno Morrow</div>
        <div class="pr-sub">Every House plays solo in its own wing. Here, everyone in the call plays together. Your House picks decide which tables you can sit at.</div>
        <div class="pr-houses">${houses.map((h) => { const x = H(h), ok = open.includes(h);
          return `<div class="pr-h${ok ? "" : " shut"}" style="--acc:${x.accent}"><div class="e">${x.emoji}</div><b>${esc(x.house.replace(/^The /, ""))}</b><i>${ok ? `${PARTY_GAMES[h].length} games` : "🔒 Locked"}</i></div>`; }).join("")}</div>`;
      const btn = (g) => `<button class="c" type="button" data-pg="${g.room}"><b>${g.emoji} ${esc(g.name)}</b><br><small>${esc(g.how)}</small></button>`;
      const lockLine = (h) => { const u = unlockHint(state.prog, h), x = H(h);
        return `<div class="pr-locked">🔒 ${x.emoji} ${esc(x.house)}: ${u.now ? "pick it at the Five Doors to open its tables" : u.level ? `opens with your House pick at Level ${u.level}${u.name ? ` (${esc(u.name)})` : ""}` : "opens with a later House pick"}</div>`; };
      say(`Welcome to the Party Room, ${state.name}! I'm Juno. Grab a seat: everyone who opens this table in the call plays together.`);
      ui(`<div class="cx-top"><b>🎭 The Party Room</b> · ${open.length} of ${HOUSE_IDS.length} Houses open to you</div>
        <div class="pr-group" style="--acc:#F2B63C">✦ Every House</div><div class="choices col">${PARTY_GAMES.every.map(btn).join("")}</div>
        ${houses.filter((h) => open.includes(h)).map((h) => { const x = H(h); return `<div class="pr-group" style="--acc:${x.accent}">${x.emoji} ${esc(x.house)}</div><div class="choices col">${PARTY_GAMES[h].map(btn).join("")}</div>`; }).join("")}
        ${houses.filter((h) => !open.includes(h)).map(lockLine).join("")}
        <div class="note">Party games pay what their rooms pay. No wagers here: House stakes live only in #⚔️-battle-grounds.</div>
        <div class="choices">${ctx.map ? `<button class="c" type="button" id="pr-map">🏰 Castle map</button>` : ""}</div>`);
      $("ui").querySelectorAll("[data-pg]").forEach((b) => (b.onclick = () => ctx.go(b.dataset.pg)));
      if ($("pr-map")) $("pr-map").onclick = () => ctx.map();
    },
  };
}

export function partyroomCodex() { return `<div class="note">🎭 The Party Room: ${PARTY_ROOMS.length} House games to play together in a call, open by your House picks</div>`; }
