// Each bought personality's own after-reading experience (Frank 2026-11-30: "personalities offer more niche
// experiences with more special commentary"). A button appears under a finished reading; pressing it plays a short
// routine in that personality's style, built from the member's real data: this reading, their Codex history (what
// has come up and how often), their streak and their birth charts. Nothing is invented about the member and no line
// gives advice. Pure: special(id, ctx, rand) returns the pages to speak.
//   ctx = { name, sys: { key, label }, result, items: [Codex entries in this reading], prog, themeOf(key, entry) }

const pickR = (xs, rand) => xs[Math.floor(rand() * xs.length) % xs.length];
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
const andList = (a) => (a.length < 3 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/** The member's history, flattened: every Codex entry with its system, how often it came up, and its themes. */
export function history(prog = {}, themeOf = () => []) {
  const out = [];
  for (const [key, list] of Object.entries(prog.codex || {})) for (const name of list) out.push({ key, name, n: ((prog.seen || {})[key] || {})[name] || 1, kw: themeOf(key, name) || [] });
  return out;
}
/** Themes that turn up across more than one entry, most frequent first: [[theme, [entries]]]. */
export function threads(hist) {
  const by = new Map(); for (const h of hist) for (const k of h.kw) { const w = String(k).toLowerCase(); if (!by.has(w)) by.set(w, []); by.get(w).push(h.name); }
  return [...by.entries()].filter(([, xs]) => new Set(xs).size > 1).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

// Grumpy's history lessons: one real, checkable fact about where each reading tradition comes from.
export const ORIGINS = {
  tarot: "Tarot cards began in 15th-century Italy as a card game, tarocchi. Fortune-telling with them only caught on in 1780s France.",
  lenormand: "The Lenormand deck is named after Marie Anne Lenormand, a Paris fortune teller who died in 1843. The 36-card deck came out after her death.",
  iching: "The core of the I Ching, the Zhou yi, dates to the Western Zhou, around 1000 to 750 BC. People cast it with yarrow stalks long before coins.",
  runes: "The Elder Futhark has 24 runes and was in use from about AD 150 to 800. It was an alphabet. Casting runes for answers is mostly a modern practice.",
  oraclebones: "Shang kings around 1250 to 1046 BC heated ox bones and turtle shells and read the cracks. The questions carved on them are the oldest Chinese writing we have.",
  ifa: "Ifá is the Yoruba system of 256 Odù, cast with an opele chain or palm nuts. UNESCO recognised it as world heritage in 2005.",
  astrology: "The twelve equal zodiac signs go back to Babylon, around the 5th century BC. Birth-chart astrology grew up in Hellenistic Egypt after that.",
  humandesign: "Human Design was created in 1987 by Ra Uru Hu, after an experience he described on Ibiza. It mixes astrology, the I Ching and the chakras.",
  numerology: "Life Path numerology as people use it today was popularised in the early 1900s. Pythagoras gets the credit, but he never wrote any of it down.",
  chinesezodiac: "The twelve animals of the Chinese zodiac already appear on Qin-era bamboo slips from about the 3rd century BC.",
  mayan: "The 260-day sacred calendar is still kept today by Maya daykeepers in the highlands of Guatemala.",
  egyptian: "The Egyptian birthday zodiac of gods is a modern invention. The real Dendera zodiac, carved around 50 BC, shows Babylonian and Greek signs.",
  celtic: "The Celtic tree calendar comes from Robert Graves's book The White Goddess, from 1948. He built it on the ogham tree alphabet.",
  magicdeck: "The Magic Deck is Science is Magic's own: each card pairs a piece of real science with an old symbol.",
};

const ROAST = [
  "The {system} looked at you, {name}, and said {result}. It's never said that to me. I'm hurt.",
  "{result}? You came all this way for {result}? You could've got that from a fortune cookie. A really good one, though.",
  "I've seen a lot of {system} readings. This one has real {result} energy. That's not a compliment or an insult. That's the bit.",
  "Big night for {result}. Somebody tell it to stop showing off.",
];
const COUPLETS = [
  ["The {system} turned, and lo, it gave", "{result}, and so the tale is brave."],
  ["Of {result} the old glass doth sing,", "and to thy door its tidings bring."],
  ["Hear now, {name}, the verdict of the night:", "{result}, set down in candlelight."],
  ["When {system} speaketh, wise ones lean in near:", "it murmured {result}, plain and clear."],
];
const SPEECH = ["I'd like to thank the {system}, without whom none of this would be possible.", "I'd like to thank {result}, for showing up looking ABSOLUTELY radiant.", "And {name}, darling, for asking. For daring to ASK."];

/** The routines. Each has a button label, a short pitch for the store and run(ctx, rand) -> pages. */
export const SPECIALS = {
  deadpan: { button: "📋 Rate this reading", pitch: "Scores your reading out of ten, flatly",
    lines: { intro: ["Here's my official rating. Please hold your applause."], outro: ["Overall: fine. That's my highest score.", "Final verdict: it happened. Well done."] },
    run(c, rand) {
      const H = history(c.prog, c.themeOf), mine = c.items.map((i) => H.find((h) => h.key === c.sys.key && h.name === i)).filter(Boolean);
      const seenMost = mine.sort((a, b) => b.n - a.n)[0];
      return [pickR(this.lines.intro, rand),
        `Familiarity: ${seenMost ? `${Math.min(10, seenMost.n + 3)} out of 10. ${seenMost.name} has come to you ${times(seenMost.n)}. It knows where you live.` : "2 out of 10. We've never met. Lovely."}`,
        `Commitment: ${Math.min(10, (c.prog.streak || 1) + 2)} out of 10. A ${c.prog.streak || 1}-day streak. ${(c.prog.streak || 1) > 3 ? "Impressive. I'm not impressed, but it is." : "It's a start. Starts are fine."}`,
        `Range: ${Math.min(10, Object.keys(c.prog.systems || {}).length + 1)} out of 10. You've read with ${Object.keys(c.prog.systems || {}).length || 1} system${Object.keys(c.prog.systems || {}).length === 1 ? "" : "s"}.`,
        pickR(this.lines.outro, rand)];
    } },
  drama: { button: "🏆 Acceptance speech", pitch: "Accepts an award on your reading's behalf",
    lines: { intro: ["*taps glass* Thank you. THANK you. I wasn't expecting this. I had a speech prepared just in case."], outro: ["They're playing me off! I LOVE you all! GOODNIGHT!"] },
    run(c, rand) {
      const H = history(c.prog, c.themeOf), top = [...H].sort((a, b) => b.n - a.n)[0];
      return [this.lines.intro[0], ...SPEECH.map((s) => fill(s, { system: c.sys.label, result: c.result, name: c.name })),
        top && top.n > 1 ? `And to ${top.name}, who has stood by you ${times(top.n)}. We did it. WE DID IT.` : `And to every card still waiting in the wings. Your time will come!`,
        this.lines.outro[0]];
    } },
  standup: { button: "🎤 Roast my reading", pitch: "A tight five on your reading and your history",
    lines: { intro: ["Alright, alright, {name}'s in the house! Let's roast this reading."], outro: ["I kid, I kid! Great reading. Tip your Oracle!"] },
    run(c, rand) {
      const H = history(c.prog, c.themeOf), top = [...H].sort((a, b) => b.n - a.n)[0];
      return [fill(this.lines.intro[0], c), fill(pickR(ROAST, rand), { system: c.sys.label, result: c.result, name: c.name }),
        top && top.n > 2 ? `And ${top.name} has turned up for you ${times(top.n)}. At this point it should be paying rent.` : `Your history's pretty short so far. Don't worry, I'll workshop it.`,
        this.lines.outro[0]];
    } },
  grumpy: { button: "📜 Back in my day", pitch: "A real history lesson on your reading's tradition",
    lines: { intro: ["Sit down. You young people never ask where any of this comes from.", "Hmph. You want the history? Fine. Here's the history."], outro: ["There. Now you know more than most. Don't show off about it.", "That's the truth of it. Look it up if you don't believe me. I'll wait. I'm good at waiting."] },
    run(c, rand) { return [pickR(this.lines.intro, rand), ORIGINS[c.sys.key] || "Every tradition here has a real history. This one too. Read up on it.", pickR(this.lines.outro, rand)]; } },
  sports: { button: "📊 Post-game stats", pitch: "The full stat sheet for your reading career",
    lines: { intro: ["Let's go to the stat sheet, folks!"], outro: ["What a career so far! Back to you in the studio!"] },
    run(c) {
      const p = c.prog, n = (p.systems || {})[c.sys.key] || 1, entries = ((p.codex || {})[c.sys.key] || []).length, fresh = c.items.filter((i) => !(((p.seen || {})[c.sys.key] || {})[i] > 1));
      return [this.lines.intro[0], `${c.name}: ${p.readings || 1} readings all-time, ${n} of them in the ${c.sys.label}.`,
        `Current streak: ${p.streak || 1} day${(p.streak || 1) === 1 ? "" : "s"}. Personal best: ${Math.max(p.best || 1, p.streak || 1)}.`,
        `Collection: ${entries} different ${c.sys.label} entries so far${fresh.length ? `, with ${andList(fresh)} new tonight` : ""}!`,
        this.lines.outro[0]];
    } },
  conspiracy: { button: "🧵 Connect the dots", pitch: "Red string between this reading and your whole history",
    lines: { intro: ["Get the string. The red one. Here's what connects, {name}."], none: ["No threads yet. Which is EXACTLY what they'd want. Do more readings."], outro: ["Coincidence? It's literally the same word, {name}. Burn this after reading."] },
    run(c, rand) {
      const H = history(c.prog, c.themeOf), here = new Set(c.items.flatMap((i) => (c.themeOf(c.sys.key, i) || []).map((w) => String(w).toLowerCase())));
      const T = threads(H).filter(([w]) => here.has(w)).slice(0, 3);
      if (!T.length) return [fill(this.lines.intro[0], c), this.lines.none[0]];
      return [fill(this.lines.intro[0], c), ...T.map(([w, xs]) => `"${w}" links ${andList([...new Set(xs)].slice(0, 4))}. All in your readings. All pointing at ${w}.`), fill(this.lines.outro[0], c)];
    } },
  bard: { button: "🪶 A couplet for thee", pitch: "Your reading, set down in verse",
    lines: { intro: ["Ahem. A couplet, composed this very moment, for {name}:"], outro: ["Applause is welcome. Coins, also."] },
    run(c, rand) { const [a, b] = pickR(COUPLETS, rand); const v = { system: c.sys.label, result: c.result, name: c.name }; return [fill(this.lines.intro[0], c), `${fill(a, v)} ${fill(b, v)}`, this.lines.outro[0]]; } },
  pirate: { button: "🗺️ Treasure map", pitch: "Your reading history charted as a treasure map",
    lines: { intro: ["Unroll the map, matey! Here be yer voyage so far."], outro: ["X marks tonight: {result}. Dig there, and see what ye find."] },
    run(c) {
      const H = history(c.prog, c.themeOf), top = [...H].sort((a, b) => b.n - a.n)[0], fresh = c.items.find((i) => !(((c.prog.seen || {})[c.sys.key] || {})[i] > 1));
      return [this.lines.intro[0], top ? `Skull Rock: ${top.name}, where ye've landed ${times(top.n)}.` : "Skull Rock: not charted yet. Every captain starts somewhere.",
        fresh ? `Uncharted isle: ${fresh}, sighted for the first time tonight.` : "No new islands tonight. Familiar waters.",
        `Days at sea: ${c.prog.streak || 1}. Ports visited: ${Object.keys(c.prog.systems || {}).length || 1} systems.`, fill(this.lines.outro[0], c)];
    } },
  influencer: { button: "📱 Recap reel", pitch: "Your top themes, as a recap reel",
    lines: { intro: ["Okay besties, it's recap time for {name}!"], outro: ["Like and save if this is so you!"] },
    run(c) {
      const T = threads(history(c.prog, c.themeOf)).slice(0, 3);
      return [fill(this.lines.intro[0], c), T.length ? `Your top themes: ${andList(T.map(([w]) => w))}. That's your whole aesthetic.` : "Your feed's just getting started. Every icon starts with one post.",
        `Tonight's look: ${c.result}. Serving.`, this.lines.outro[0]];
    } },
};

/** The pages for a personality's special, or null for the classic mystic. */
export const special = (id, ctx, rand = Math.random) => (SPECIALS[id] ? SPECIALS[id].run({ items: [], prog: {}, themeOf: () => [], ...ctx }, rand) : null);
