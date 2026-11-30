import { GENERAL, BY_SYSTEM } from "./jokes.js";
// The Oracle answers: reads the tone of a reading and tells the member what the data shows and what it may mean,
// in her voice. House rule: she interprets, she does not instruct. No yes/no verdicts and no advice; she says how
// the reading leans, what may be concluded, and what it leaves open. Jokes (quip) are separate and untouched.
// No network and no AI: everything comes from the reading itself, so the answer always matches what was drawn.

export const plain = (s) => String(s || "").replace(/\*\*|__|\*|`/g, "").replace(/^>\s?/gm, "").replace(/\s*\n+\s*/g, " ").trim();
const sentences = (t) => (plain(t).match(/[^.!?…]+[.!?…]+["”’)]*|[^.!?…]+$/g) || []).map((s) => s.trim()).filter((s) => s.length > 2);

// Small word lists for the tone of a reading. Each hit counts once per word.
const GOOD = ["success", "succeed", "fortune", "favourable", "favorable", "auspicious", "growth", "grow", "prosper", "gain", "joy", "harmony",
  "open", "opening", "breakthrough", "supreme", "blessing", "abundance", "clear", "flourish", "rise", "rising", "victory", "creative",
  "strength", "progress", "advance", "reward", "peace", "union", "yes", "begin", "start", "ignition", "luck", "light", "bright", "fertile", "momentum"];
const BAD = ["danger", "obstruction", "obstacle", "wait", "waiting", "misfortune", "restrain", "restraint", "decline", "loss", "lose",
  "stagnation", "conflict", "careful", "caution", "difficult", "difficulty", "trouble", "retreat", "darkness", "dark", "delay", "not yet",
  "harm", "stuck", "blocked", "struggle", "patience", "patient", "limit", "danger", "storm", "burden", "pause", "hold back", "no rain"];

/** Tone of a reading, -3..3: positive means go, negative means wait. */
export function tone(text) {
  const t = " " + plain(text).toLowerCase() + " ";
  const hits = (list) => new Set(list.filter((w) => t.includes(" " + w) || t.includes(w + " "))).size;
  const s = hits(GOOD) - hits(BAD);
  return Math.max(-3, Math.min(3, Math.round(s / 2)));
}

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const pick = (arr, seed) => arr[seed % arr.length];

/** How a reading leans, in words. Never a verdict: a description of the evidence. */
export const lean = (t) => (t >= 2 ? "leans toward openness and movement" : t === 1 ? "leans gently toward movement" : t === 0 ? "is evenly balanced, with no clear lean" : t === -1 ? "leans gently toward caution" : "leans toward caution and delay");

// The ways the Oracle opens an answer. Each says how the reading leans (bold) and never gives a verdict or advice.
const YESNO_Q = [
  (n, t) => `I read evidence, not verdicts, ${n}. This reading **${lean(t)}**.`,
  (n, t) => `Yes or no isn't mine to give, ${n}. What I can tell you is that this reading **${lean(t)}**.`,
  (n, t) => `The glass doesn't nod or shake its head, ${n}. It shows weight, and this reading **${lean(t)}**.`,
  (n, t) => `No verdicts in this Chamber, ${n}. Only evidence, and the evidence **${lean(t)}**.`,
  (n, t) => `A reading is a picture, not a ruling, ${n}. This picture **${lean(t)}**.`,
  (n, t) => `I won't decide for you, ${n}. I'll describe it: this reading **${lean(t)}**.`,
  (n, t) => `The cards keep their opinions to themselves, ${n}. Their pattern, though, **${lean(t)}**.`,
  (n, t) => `Here's the honest part, ${n}: no reading says yes or no. This one **${lean(t)}**.`,
];
const WHEN_Q = [
  (n, t) => `When? No reading keeps a calendar, ${n}. What this one shows is that it ${lean(t)}.`,
  (n, t) => `Time isn't something the glass can tell, ${n}. What it can show is that this reading ${lean(t)}.`,
  (n, t) => `No date is written here, ${n}. The reading ${lean(t)}, and that's the part I can read.`,
  (n, t) => `The cards don't wear watches, ${n}. This reading ${lean(t)}.`,
  (n, t) => `I can't give you a day, ${n}. I can give you the mood of the reading: it ${lean(t)}.`,
  (n, t) => `Timing is the one thing every tradition is honest about, ${n}: it doesn't know. This reading ${lean(t)}.`,
];
const OR_Q = [
  (n, t, c) => `Of the two? The choosing stays with you, ${n}. This reading ${lean(t)}, which sits nearer ${c} than the other.`,
  (n, t, c) => `Between those two, the choice is yours, ${n}. The reading ${lean(t)}, closer to ${c}.`,
  (n, t, c) => `I won't choose for you, ${n}. I'll only say the reading ${lean(t)}, and that leans toward ${c}.`,
  (n, t, c) => `Two roads, ${n}, and you walk whichever you like. The reading ${lean(t)}, nearer ${c}.`,
  (n, t, c) => `The decision stays in your hands, ${n}. If you want the reading's lean: it ${lean(t)}, toward ${c}.`,
];
const OPEN_Q = [
  () => "You asked, so here is what the reading supports:", (n) => `Here is what the reading has to say about that, ${n}:`, (n) => `Your question, ${n}, meets this reading:`,
  () => "Set your question beside the reading, and this is what lines up:", (n) => `I'll answer with what's actually here, ${n}:`, () => "What the reading offers on that:",
];
const OPEN_NONE = [
  (n) => `Here is what the reading shows, ${n}.`, (n) => `No question, ${n}? Then let the reading speak for itself.`, (n) => `Let's look at what came up, ${n}.`,
  (n) => `Without a question, a reading is a portrait, ${n}. Here's yours.`, (n) => `Here is the shape of it, ${n}.`, (n) => `Listen to what the reading holds, ${n}.`,
];
const EMPTY = [(n) => `Sit with it, ${n}. The meaning ripens slowly.`, (n) => `Some readings speak quietly, ${n}. This is one of them.`, (n) => `Let it settle, ${n}. Not every reading talks at once.`];

const YESNO = /^(should|shall|will|would|is|are|am|can|could|do|does|did|was|were|has|have|had|may|might|must)\b/i;

/** The first full sentence of the reading's own text (used when a reading carries no analysis). */
export function coreLine(text) {
  const line = (sentences(text)[0] || "").replace(/^[^:]{0,40}:\s*/, "");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * The Oracle's reply to a question: how the reading leans, one thing that may be concluded, and one open question.
 * analysis is the reading's { data, patterns, conclusions, questions, method } (src/insight.js) when it has one.
 */
export function answer(question, text, name = "traveller", analysis = null) {
  const q = String(question || "").trim().replace(/\s+/g, " "), t = tone(text), seed = hash(q + text.length);
  const concl = analysis?.conclusions || [], open = analysis?.questions || [], pats = analysis?.patterns || [];
  const c = concl.length ? pick(q ? concl : concl.slice(0, 1), seed) : coreLine(text), ask = open.length ? pick(open, seed) : "";
  const tail = [pats[0] ? `The data: ${pats[0]}` : "", c, ask ? `It leaves this open: ${ask}` : ""].filter(Boolean).join(" ");
  const say = (pool) => pick(pool, seed >>> 3)(name, t);
  if (!q) return { tone: t, line: tail ? `${say(OPEN_NONE)} ${tail}` : say(EMPTY) };
  const body = q.replace(/[?.!]+$/, "");
  const or = body.split(/\s+or\s+/i);
  if (or.length === 2 && YESNO.test(or[0])) {
    const a = or[0].replace(YESNO, "").replace(/^\s*(i|we|you|they|it|he|she)\s+/i, "").trim(), b = or[1].trim();
    const choice = t >= 0 ? a : b;
    return { tone: t, line: `${pick(OR_Q, seed >>> 3)(name, t, `**${choice.charAt(0).toUpperCase() + choice.slice(1)}**`)} ${tail}` };
  }
  if (/^when\b/i.test(body)) return { tone: t, line: `${say(WHEN_Q)} ${tail}` };
  if (YESNO.test(body)) return { tone: t, line: `${say(YESNO_Q)} ${tail}` };
  return { tone: t, line: `${say(OPEN_Q)} ${tail || "Less than you hoped, which is also data."}` };
}

// Branded asides (jokes.js). A member hears every joke before any repeat: `heard` is their list of joke ids.
export function quip(key, name, heard = []) {
  const ids = [...(BY_SYSTEM[key] || []).map((_, i) => key + i), ...GENERAL.map((_, i) => "g" + i)];
  let fresh = ids.filter((id) => !heard.includes(id));
  if (!fresh.length) { for (const id of ids) { const i = heard.indexOf(id); if (i >= 0) heard.splice(i, 1); } fresh = ids; }
  // Favour this system's own jokes a little, then anything new.
  const own = fresh.filter((id) => id.startsWith(key)), pool = own.length && Math.random() < 0.35 ? own : fresh;
  const id = pool[Math.floor(Math.random() * pool.length)];
  heard.push(id);
  const text = id.startsWith("g") && !id.startsWith(key) && /^g\d+$/.test(id) ? GENERAL[+id.slice(1)] : BY_SYSTEM[key][+id.slice(key.length)];
  return text.replace(/\{name\}/g, name);
}

const DEEPER_LEADS = ["Look closer.", "There's more.", "Listen.", "Deeper still…", "Now this part.", "Mark this.", "Hmm… and here.", "Lean in.", "The glass clears a little.", "Under that, this.",
  "Keep this one.", "Now the quieter part.", "And beneath it.", "This is where it turns.", "Notice this.", "The mist shifts.", "Follow the thread.", "One more layer.", "Stay with me here.",
  "The candles lean in for this.", "Here the reading speaks softly.", "This part is easy to miss.", "Hold this next to the last thing.", "And then, this."];

/** When Go deeper runs out (the classic Oracle; personalities have their own, persona-extras.js). */
const BOTTOM = [(n) => `That's everything the glass will show me, ${n}. Any more and I'd be making it up, and I have standards.`,
  (n) => `The well is dry, ${n}. Everything this reading holds, you now hold too.`, (n) => `That's the last of it, ${n}. The rest is yours to think over.`,
  (n) => `Nothing more in the glass tonight, ${n}. A reading this full deserves a little quiet.`, (n) => `We've reached the bottom, ${n}. Every word the reading had, I've said.`];
export const bottomLine = (name = "traveller", rand = Math.random) => BOTTOM[Math.floor(rand() * BOTTOM.length)](name);
const long = (txt, max = 300) => { if (txt.length <= max) return [txt]; const res = []; let cur = ""; for (const part of txt.split(" · ")) { if (cur && (cur + " · " + part).length > max) { res.push(cur); cur = ""; } cur = cur ? cur + " · " + part : part; } if (cur) res.push(cur); return res; };
/**
 * Everything the Oracle can say when asked to go deeper, as short pages. The evidence comes first (the member's own
 * Codex history in `lore`, then the reading's data, patterns, possible conclusions, open questions and method),
 * then the written reading field by field.
 */
export function deeperPages(r, question, lore = []) {
  const out = []; let n = 0;
  const chunk = (txt, max = 300) => { const res = []; let cur = ""; for (const s of sentences(txt)) { if ((cur + " " + s).length > max && cur) { res.push(cur); cur = ""; } cur = cur ? cur + " " + s : s; } if (cur) res.push(cur); return res; };
  lore.forEach((l) => out.push(l)); // personal examinations first, one per "Go deeper" (out.exams)
  const A = r.analysis;
  if (A) {
    (A.data || []).forEach((d, i) => long(d).forEach((c, j) => out.push(!i && !j ? `The data first. ${c}` : c)));
    (A.patterns || []).forEach((d, i) => out.push(i ? d : `Patterns in it. ${d}`));
    (A.conclusions || []).forEach((d, i) => out.push(i ? d : `What may be concluded. ${d}`));
    (A.questions || []).forEach((d, i) => out.push(i ? d : `What it leaves open. ${d}`));
    (A.method || []).forEach((d, i) => out.push(i ? d : `How this was produced. ${d}`));
  }
  for (const e of r.embeds) {
    if (A && /Reading the data/.test(e.title || "")) continue;
    const desc = plain(e.description).replace(/^Question:\s*[^.?!]*[.?!]?\s*/i, "");
    if (desc && !(question && desc.includes(question))) chunk(desc).forEach((c) => out.push(`${DEEPER_LEADS[n++ % DEEPER_LEADS.length]} ${c}`));
    for (const f of e.fields || []) {
      const name = plain(f.name).replace(/^[^\p{L}\p{N}]+/u, "").trim(), parts = chunk(f.value);
      if (!parts.length) continue;
      out.push(`${DEEPER_LEADS[n++ % DEEPER_LEADS.length]} ${name}: ${parts[0]}`);
      parts.slice(1).forEach((c) => out.push(c));
    }
  }
  out.exams = lore.length;
  return out;
}
