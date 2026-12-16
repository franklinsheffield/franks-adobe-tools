// The castle map (Frank 2026-12-01: "a map level where a castle is mapped out showing all the different locations you
// can logically reach"). The Chamber is one castle: the Oracle's tower in the middle, a wing for each House, and the
// ⛲ Common Grounds courtyard with the Board Room, the Battle Grounds and the Party Room. Places you can reach are lit
// and take you there; locked wings stay dark and say what opens them. Each place is its own entry point with its own
// host, games, rewards and study (the House wings are solo; playing together happens in the courtyard rooms).
// Travelling reloads the Activity at that place (?house=<id>, read first by hosts/index.js hostFor).

/** Every place on the map. x, y: where it sits on the 400 x 300 drawing. hall: a courtyard room (open to every member). */
export const PLACES = [
  { id: "oracle", emoji: "🔮", name: "The Oracle Chamber", x: 200, y: 62, what: "Readings with the Oracle" },
  { id: "alchemist", emoji: "⚗️", name: "The Alchemist's House", x: 70, y: 96, what: "Chemistry and alchemy, solo" },
  { id: "observatory", emoji: "🔭", name: "The Observatory", x: 330, y: 96, what: "The sky and star lore, solo" },
  { id: "parlour", emoji: "🕯️", name: "The Séance Parlour", x: 70, y: 196, what: "Ghosts and stage magic, solo" },
  { id: "scriptorium", emoji: "🪶", name: "The Scriptorium", x: 330, y: 196, what: "Scripts and ciphers, solo" },
  { id: "party", emoji: "🎭", name: "The Party Room", x: 200, y: 214, hall: true, what: "Every House's games, together" },
  { id: "board", emoji: "♟️", name: "The Board Room", x: 148, y: 250, hall: true, what: "Board games, casual" },
  { id: "battle", emoji: "⚔️", name: "The Battle Grounds", x: 252, y: 250, hall: true, what: "Ranked, House against House" },
  { id: "arcade", emoji: "🕹️", name: "The Arcade", x: 316, y: 262, hall: true, room: "arcade", what: "Arcade games, solo high scores" },
];

/** Where each place stands for this member: { ...place, open, here, hint }. canEnter(id) and hint(id) come from levels.js. */
export function placesFor({ here, canEnter, hint }) {
  return PLACES.map((p) => ({ ...p, here: p.id === here && !p.room, open: p.hall || canEnter(p.id), hint: p.hall || canEnter(p.id) ? "" : hint(p.id) }));
}

const wall = "#3a2a5e", lit = "#F2B63C";
/** The castle drawing. places: placesFor(...). */
export function castleSvg(places, esc) {
  const P = Object.fromEntries(places.map((p) => [p.id, p]));
  const tower = (p, w, h, roof) => `<g class="cm-place${p.open ? " open" : " shut"}${p.here ? " here" : ""}" data-place="${p.id}" tabindex="${p.open && !p.here ? 0 : -1}" role="button" aria-label="${esc(p.name)}${p.here ? ", you are here" : p.open ? "" : ", locked"}">
    <rect x="${p.x - w / 2}" y="${p.y - h / 2}" width="${w}" height="${h}" rx="3" fill="#1b1236" stroke="${p.open ? lit : wall}" stroke-width="2"/>
    ${roof === "dome" ? `<path d="M${p.x - w / 2} ${p.y - h / 2}a${w / 2} ${w / 2.4} 0 0 1 ${w} 0z" fill="#241a48" stroke="${p.open ? lit : wall}" stroke-width="2"/>`
      : roof === "spire" ? `<path d="M${p.x - w / 2 - 4} ${p.y - h / 2}L${p.x} ${p.y - h / 2 - 34}L${p.x + w / 2 + 4} ${p.y - h / 2}z" fill="#241a48" stroke="${p.open ? lit : wall}" stroke-width="2"/>`
      : `<path d="M${p.x - w / 2} ${p.y - h / 2}v-8h8v8h${w / 2 - 12}v-8h8v8h${w / 2 - 12}v-8h8v8" fill="none" stroke="${p.open ? lit : wall}" stroke-width="2"/>`}
    <rect class="cm-win" x="${p.x - 5}" y="${p.y - 8}" width="10" height="14" rx="5"/>
    <text x="${p.x}" y="${p.y + h / 2 + 14}" text-anchor="middle" class="cm-lab">${p.open ? "" : "🔒 "}${esc(p.name.replace(/^The /, ""))}</text>
    ${p.here ? `<circle cx="${p.x}" cy="${p.y - h / 2 - (roof === "spire" ? 44 : 14)}" r="5" class="cm-here"/>` : ""}</g>`;
  const room = (p) => `<g class="cm-place cm-hall${p.open ? " open" : ""}${p.here ? " here" : ""}" data-place="${p.id}" tabindex="${p.here ? -1 : 0}" role="button" aria-label="${esc(p.name)}${p.here ? ", you are here" : ""}">
    <path d="M${p.x - 18} ${p.y + 12}v-16a18 18 0 0 1 36 0v16z" fill="#1b1236" stroke="${lit}" stroke-width="2"/><text x="${p.x}" y="${p.y + 8}" text-anchor="middle" font-size="14">${p.emoji}</text>
    <text x="${p.x}" y="${p.y + 24}" text-anchor="middle" class="cm-lab">${esc(p.name.replace(/^The /, ""))}</text>${p.here ? `<circle cx="${p.x}" cy="${p.y - 18}" r="5" class="cm-here"/>` : ""}</g>`;
  return `<svg class="cm-svg" viewBox="0 0 400 300" role="group" aria-label="The castle map">
    <defs><radialGradient id="cm-sky" cx="50%" cy="0%" r="90%"><stop offset="0" stop-color="#2A1A4A"/><stop offset="1" stop-color="#0E0B1A"/></radialGradient></defs>
    <rect width="400" height="300" fill="url(#cm-sky)"/>
    <path d="M70 96L200 62L330 96M70 196L200 214L330 196M70 96V196M330 96V196" fill="none" stroke="${wall}" stroke-width="6" stroke-linecap="round" opacity=".8"/>
    <path class="cm-path" d="M70 96L200 62L330 96M70 196L200 214L330 196M70 96V196M330 96V196M200 214L148 250M200 214L252 250" fill="none" stroke="${lit}" stroke-width="1" stroke-dasharray="3 5" opacity=".5"/>
    <ellipse cx="200" cy="244" rx="100" ry="40" fill="#7BD88F14" stroke="#7BD88F55" stroke-dasharray="4 6"/>
    <text x="200" y="296" text-anchor="middle" class="cm-yard">⛲ THE COMMON GROUNDS</text>
    ${tower(P.oracle, 44, 40, "spire")}${tower(P.alchemist, 52, 40)}${tower(P.observatory, 52, 40, "dome")}${tower(P.parlour, 52, 40)}${tower(P.scriptorium, 52, 40)}
    ${room(P.party)}${room(P.board)}${room(P.battle)}${P.arcade ? room(P.arcade) : ""}
  </svg>`;
}

export const CASTLE_CSS = `
.table.castle{background:#0E0B1A;display:flex;align-items:center;justify-content:center;padding:6px}
.cm-svg{width:100%;height:100%;max-height:100%}
.cm-lab{font:600 9px var(--body,sans-serif);fill:#F4F1FF;letter-spacing:.04em}.cm-yard{font:700 9px var(--body,sans-serif);fill:#7BD88F;letter-spacing:.18em}
.cm-place{cursor:pointer;outline:none}.cm-place.shut{cursor:not-allowed;opacity:.42}.cm-place.shut .cm-lab{fill:#9a90b8}
.cm-win{fill:#0E0B1A}.cm-place.open .cm-win{fill:#F2B63C;filter:drop-shadow(0 0 4px #F2B63C)}
.cm-place.open:hover>rect,.cm-place.open:focus-visible>rect,.cm-place.open:hover>path,.cm-place.open:focus-visible>path{stroke:#22E5FF}
.cm-here{fill:#FF3DB8;animation:cm-pulse 1.6s ease-in-out infinite}@keyframes cm-pulse{50%{opacity:.35}}
.cm-path{animation:cm-march 6s linear infinite}@keyframes cm-march{to{stroke-dashoffset:-48}}
@media (prefers-reduced-motion: reduce){.cm-here,.cm-path{animation:none}}
`;

/** House hosts rename "Oracle" in what they say (hosts/index.js rename); a word joiner keeps place names whole. */
export const keepName = (t) => String(t).replace(/Oracle/g, "Ora\u2060cle").replace(/Chamber/g, "Cham\u2060ber");

/** The URL that opens the Activity at a place (keeps Discord's own query parameters). */
export function travelUrl(href, id) { const u = new URL(href); u.searchParams.set("house", id); return u.toString(); }
