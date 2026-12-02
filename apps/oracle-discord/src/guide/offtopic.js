// What the guide says when a question has no answer in it (Frank 2026-12-02: "how does it handle questions out of
// scope? can we get a joke pool for that?"). Three kinds of miss, checked in this order:
//   crisis    words about self-harm or suicide (the same patterns as the reading-suggestion bot): a kind, joke-free reply
//             with 988 and findahelpline.com, in no House's voice. The question is never logged.
//   serious   sensitive topics (grief, abuse, harassment, illness, emergencies): no joke, point to the server's staff.
//             Never logged.
//   game      sounds like the game but the guide has no page yet: the House's "not yet" line. Logged, so we add it.
//   offtopic  anything else (the weather, pizza, the meaning of life): a House joke, then back to the topics. Logged too.
// Every joke is gentle, pokes fun at the House itself (never at the member or anyone's beliefs) and carries a real fact,
// like the House personalities in the game (activity/src/hosts/house-personas.js).

const CRISIS = [/\bkill(ing)? myself\b/, /\bsuicid/, /\bend(ing)? (it all|my life)\b/, /\bwant(ed)? to die\b/, /\bself[- ]?harm/, /\bcut(ting)? myself\b/,
  /\bhurt(ing)? myself\b/, /\bno reason to (live|go on)\b/, /\bbetter off (dead|without me)\b/, /\bdon'?t want to (be here|live|exist) anymore\b/,
  /\bcan'?t go on\b/, /\bnot worth living\b/, /\boverdose\b/];
const SERIOUS = [/\b(died|dying|death of|passed away|funeral|grief|grieving|bereave)/, /\b(abus(e|ed|ive)|assault(ed)?|rape|groom(ed|ing))\b/,
  /\b(harass(ed|ing|ment)?|bull(y|ied|ying)|threat(en|ened|s)?|stalk(ed|ing)?|doxx)/, /\b(depress(ed|ion)|anxiety|panic attack|lonely|hopeless)\b/,
  /\b(emergency|ambulance|hospital|cancer|diagnos(is|ed)|pregnan)/, /\b(scam(med)?|hacked|stolen account)\b/];
const GAME = /\b(game|games|play|playing|room|rooms|house|houses|oracle|essence|points?|rank|level|wager|bet|store|robe|avatar|trophy|trophies|codex|grimoire|reading|readings|activity|chamber|watcher|ilsa|kael|juno|vell|altair|rook|wren|scholar|path|magus|token|tokens|quest|daily|streak|card|cards|board|battle|party|commission|commissions|curio|curios)\b/;

/** Which kind of miss a question is: "crisis" | "serious" | "game" | "offtopic". */
export function missKind(question) {
  const q = String(question || "").toLowerCase().replace(/[’`]/g, "'");
  if (CRISIS.some((r) => r.test(q))) return "crisis";
  if (SERIOUS.some((r) => r.test(q))) return "serious";
  return GAME.test(q) ? "game" : "offtopic";
}

/** The crisis reply (same words as the reading-suggestion bot's, without a name). */
export const CRISIS_REPLY = "I'm really sorry you're carrying this, and I'm glad you said something. You don't have to go through it alone. If you're in the US you can call or text **988** (Suicide & Crisis Lifeline) any time; outside the US, <https://findahelpline.com> lists free, confidential lines for your country. If you're in immediate danger, please call your local emergency number. People here care, and we're listening if you want to talk.";
/** The serious reply: no House theatre, no joke. */
export const SERIOUS_REPLY = "That sounds like something a person should help with, not a game guide. Please message one of the server's staff or a moderator, who'll take it from here. If anyone is in danger, call your local emergency number.";

/** House jokes for off-topic questions. Each is about the House itself and carries a real fact. */
export const JOKES = {
  oracle: [
    "*The Oracle peers into the crystal.* It's showing me a crystal. Quartz is silicon dioxide, the second most common mineral in Earth's crust. Not helpful, but very common.",
    "My one eye sees all of the game. Everything else is outside my field of view, and a human's is only about 200 degrees anyway.",
    "The cards are silent on that. A standard tarot deck has 78 of them, and not one is about your question.",
    "The I Ching has 64 hexagrams and none of them covers this. I checked twice. That's 128.",
    "The stars say: ask me about the game. They're very focused. Light from the nearest one, besides the Sun, takes over 4 years to say anything at all.",
    "I foresaw you asking that. I did not foresee an answer. Prophecy has limits, and so does my guidebook.",
    "The Moon drifts about 3.8 cm farther from Earth every year. Your question has drifted even farther from my scrolls.",
    "*The mists swirl, then shrug.* Even ancient Delphi only took questions on certain days. I take game questions every day.",
  ],
  alchemist: [
    "That's outside my lab book. I can make gold, though only a few atoms at a time in a particle accelerator, at a cost far above the gold. Glenn Seaborg made gold from bismuth that way in 1980.",
    "I ran your question through the furnace. It came out as ash. Ash is mostly carbon and minerals, much like my sense of humour.",
    "Not my reagent. Alchemists spent centuries hunting the philosopher's stone. I've spent seconds hunting your answer. Their results were similar.",
    "Hennig Brand boiled down vats of urine in 1669 and found phosphorus. Your question, I'm afraid, found nothing.",
    "That one isn't on my periodic table. There are 118 elements, and none of them is the answer.",
    "Measure twice, ask once, and ask me about the game. Water boils at 100 °C at sea level, and my patience at about the same.",
    "Lavoisier proved mass is conserved in a reaction. Likewise, nothing in my notes can be created from nothing.",
    "My lab coat is fireproof. My knowledge of that subject is not.",
  ],
  observatory: [
    "Out of range of my telescope. Light from the Andromeda Galaxy takes 2.5 million years to reach us, and your answer is farther than that.",
    "I scanned the sky. No sign of that answer. There are about 9,000 stars visible to the naked eye, and none of them knows either.",
    "That's beyond my chart. A day on Venus is longer than its year, which is how long I'd need to research this.",
    "Logged as an unidentified object. Real astronomers log over 30,000 near-Earth asteroids; yours is my first unanswerable question today.",
    "Saturn would float in a big enough bathtub, being less dense than water. Your question, however, sinks right off my map.",
    "Houston, we have a question. It isn't in my logbook. Neutron stars spin up to 700 times a second, which is roughly how fast I'm flipping pages.",
    "Space is completely silent, because sound needs air. That's also my answer to this one.",
    "My scope only points at the game. Polaris won't be the pole star forever either: Earth's wobble hands the job to Vega in about 12,000 years.",
  ],
  parlour: [
    "*The candles gutter.* The spirits have no comment, darling, and they had a whole séance to think about it.",
    "Ah, a trick question! I know tricks. The Indian rope trick was likely invented by a Chicago newspaper in 1890. Your answer, I fear, was not invented at all.",
    "I asked the ghost. It rapped once for yes, twice for no, and three times for 'ask the Oracle about the game'.",
    "Even Houdini couldn't escape that question, and he once escaped a milk can full of water.",
    "*Madame Rook consults her cards with great drama.* Every one is the Joker. A sign, darling: back to the game.",
    "Faraday proved in 1853 that sitters moved the séance tables themselves. Likewise, the answer to that one will have to come from you.",
    "The show must go on, and this show is about the game! The Pepper's Ghost illusion is just glass and light, and so is my knowledge of that topic.",
    "Darling, I read minds, not search engines.",
  ],
  scriptorium: [
    "There is no page for that in my archive. The Voynich manuscript can't be read either, so you're in fine company.",
    "I searched every scroll. The Library of Alexandria may have held hundreds of thousands, and I suspect none of them had this either.",
    "A medieval scribe wrote in a margin, 'Writing is excessive drudgery.' Researching that would be worse. Ask me about the game.",
    "Not in my ledger. Champollion cracked hieroglyphs in 1822, 23 years after the Rosetta Stone turned up. Give me a game question and it takes 2 seconds.",
    "My quill hovers. My ink dries. Iron-gall ink was used for over a thousand years, and it still hasn't written your answer.",
    "Filed under 'mysteries, unsolved'. It shares the shelf with Linear A, which nobody has read since the Bronze Age.",
    "I only catalogue the game. The oldest dated printed book, the Diamond Sutra of 868 CE, is also silent on this.",
    "That question has no entry, no footnote, not even a marginal doodle. Medieval scribes drew snails fighting knights in margins. I've got nothing.",
  ],
};

/** The off-topic reply for a House: one joke (seed picks which) and the nudge back to the topics. */
export function offtopicLine(house, seed = Math.floor(Math.random() * 1e6)) {
  const pool = JOKES[house] || JOKES.oracle;
  const emoji = { oracle: "🔮", alchemist: "⚗️", observatory: "🔭", parlour: "🕯️", scriptorium: "🪶" }[house] || "🔮";
  return `${emoji} ${pool[Math.abs(seed) % pool.length]}\n✦ I only know the game. Pick a topic below, or ask me about playing, points or the Houses.`;
}
