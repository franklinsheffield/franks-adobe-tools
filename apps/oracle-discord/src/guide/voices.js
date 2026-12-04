// The five House voices of the guide (/guide). Each House dresses the same facts (./knowledge.js) its own way; a voice
// never adds, drops or changes a fact, so every House gives the same answer. $0 templates, no AI (Frank 2026-12-01).
// Hosts and colours match the game (activity/src/hosts/, levels.js HOUSE_ROLES). Frank, as Grand Mage, speaks for all
// five Houses and is never one of these voices.
// Brand bible: one emoji per line, at the start; end with an invitation to try something.

const pick = (list, seed) => list[Math.abs(seed) % list.length];
const bold = (s) => s.replace(/(?<![\w*#@:])(\d+(?:,\d{3})*(?:\.\d+)?%?)(?![\w*])/g, "**$1**"); // Altair: figures in bold
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);

export const VOICES = {
  oracle: {
    id: "oracle", emoji: "🔮", host: "Oracle Iris", house: "The Oracle Chamber", short: "Oracle", color: 0xff4fb3,
    open: ["*The Oracle's eye turns toward {title}.*", "*The crystal clouds, then clears: {title}.*", "*You asked, and the veil thins. {title}.*"],
    line: (t) => `✧ ${t}`,
    close: ["The rest the cards will show you in time. {next}", "Seek, and it is found. {next}"],
  },
  alchemist: {
    id: "alchemist", emoji: "⚗️", host: "Magister Vell", house: "The Alchemist's House", short: "Alchemist", color: 0xe89a55,
    open: ["**Magister Vell's method: {title}**", "**A recipe from the bench: {title}.** Follow it in order."],
    line: (t, i) => `${i + 1}. ${t}`,
    close: ["Measure twice, play once. {next}", "Good work keeps a clean bench. {next}"],
  },
  observatory: {
    id: "observatory", emoji: "🔭", host: "Keeper Altair", house: "The Observatory", short: "Observatory", color: 0x8fb8ff,
    open: ["**Keeper Altair's chart: {title}**", "**Logged at the eyepiece: {title}.** The figures are exact."],
    line: (t, i) => `${i + 1}. ${bold(t)}`,
    close: ["The sky is patient. You can be too. {next}", "Chart it, then go and look. {next}"],
  },
  parlour: {
    id: "parlour", emoji: "🕯️", host: "Madame Rook", house: "The Séance Parlour", short: "Parlour", color: 0xc3a6ff,
    open: ["*Madame Rook sweeps the curtain aside.* **{title}!**", "*The candles gutter. A voice from the dark:* **{title}, darling.**"],
    line: (t) => `🎭 ${t}`,
    close: ["*Curtain.* Now take the stage, darling. {next}", "*The lights come up.* Your cue. {next}"],
  },
  scriptorium: {
    id: "scriptorium", emoji: "🪶", host: "Archivist Wren", house: "The Scriptorium", short: "Scriptorium", color: 0xe8483b,
    open: ["**From the archive, set down by Archivist Wren: {title}**", "**Entered in the ledger: {title}.**"],
    line: (t) => `· ${t}`,
    close: ["Source: *{src}*. {next}", "As written in *{src}*. {next}"],
  },
};
export const HOUSE_ORDER = ["oracle", "alchemist", "observatory", "parlour", "scriptorium"];
export const voiceOf = (id) => VOICES[id] || VOICES.oracle;

/** The answer text for one entry in one House's voice. seed varies the opener/closer (same seed, same words). */
export function speak(entry, houseId, seed = hash(entry.id + houseId)) {
  const v = voiceOf(houseId), fill = (s) => s.replace("{title}", entry.title).replace("{next}", entry.next || "").replace("{src}", (entry.src || "the archive").replace(/\s*\([^)]*\)$/, "")).trim();
  return [`${v.emoji} ${fill(pick(v.open, seed))}`, ...entry.lines.map((t, i) => v.line(t, i)), fill(pick(v.close, seed >> 3))].join("\n");
}

/** The House's line when the guide has no answer yet (the question is logged so the guide can learn it). */
export const MISS = {
  oracle: "🔮 *The mists won't part on that one yet.* I've noted your question so the guide can learn it. Meanwhile, pick a topic below.",
  alchemist: "⚗️ That reagent isn't on my shelf yet. I've written your question in the lab book. Try a topic below.",
  observatory: "🔭 No reading for that yet. Your question is logged for the next chart. Try a topic below.",
  parlour: "🕯️ *Even the spirits are stumped, darling.* I've passed your question backstage. Pick a topic below.",
  scriptorium: "🪶 No page on that yet. I've added your question to the list for the archive. Try a topic below.",
};
/** The House's greeting on the topic menu. */
export const MENU = {
  oracle: "🔮 *Ask, seeker.* Type a question with `/guide`, or choose a topic.",
  alchemist: "⚗️ What are we working out today? Type a question with `/guide`, or pick a topic.",
  observatory: "🔭 Name your target. Type a question with `/guide`, or pick a topic.",
  parlour: "🕯️ *Welcome, darling.* Ask me anything with `/guide`, or choose a scene.",
  scriptorium: "🪶 The archive is open. Ask with `/guide`, or choose a shelf.",
};
