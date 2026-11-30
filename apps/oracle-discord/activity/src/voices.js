// The human voice cast (Frank 2026-11-30: "remove the non human voices, attach voice variations to personalities,
// and give each House archetype its own"). Every speaking role is a human actor voice recorded with ElevenLabs and
// played from pre-rendered clips (voicebank.js). Nothing here is synthesised in the browser.
//
// A role is who is talking: the Oracle in one of her voice variations, the Oracle in a bought personality, or a House
// host. `brief` is the casting note used to pick and sample the voice; `voiceId` is the approved ElevenLabs voice and
// stays null until Frank approves a sample (no clip is rendered for a role without one). `settings` are the ElevenLabs
// voice settings the lines are rendered with. `address` is the word said aloud where a line has {name}: the text box
// shows the member's real name, the recording says a fixed word, so one clip serves every member.

const S = (stability, style, speed = 1) => ({ stability, similarity_boost: 0.8, style, speed, use_speaker_boost: true });

// Every voice is made with ElevenLabs Voice Design from a `brief` in ElevenLabs' recommended prompt format (Frank
// 2026-11-30): "Native <language>. <Gender>, <age>. <quality>. Persona: <2-5 words>. Emotion: <2-3 adjectives>.
// <timbre, pacing, delivery>." No FX words (reverb, radio, phone), "accent" only for a real regional accent.
// `guidance` is the Voice Design guidance scale (%): higher holds the prompt tighter. `preview` is the performance
// script the design is auditioned with; it matches the prompt's mood and runs long enough to be stable.
const Q = "Studio quality";
const brief = (lang, who, persona, emotion, delivery) => `Native English, ${lang}. ${who}. ${Q}. Persona: ${persona}. Emotion: ${emotion}. ${delivery}`;

const ORACLE_PREVIEW = "Welcome back, seeker. [soft laugh] The candles leaned toward the door before you knocked, so I had a feeling. Sit down. Let's see what the glass has kept for you tonight… because it has kept something, and it's been waiting rather patiently.";

/** The Oracle's voice variations, sold on the store's Voices shelf (kind "voice"). The first is free. */
export const ORACLE_VOICES = [
  { id: "oracle-warm", name: "Warm Oracle", note: "Her own voice: warm, wise and a little amused", price: 0, guidance: 35, settings: S(0.5, 0.35),
    brief: brief("General American", "Female, 40-45", "wise fortune teller", "warm, knowing, amused", "Warm, mellow timbre with a smile behind the words. Relaxed storyteller pacing, gentle emphasis on the key word of each sentence.") },
  { id: "oracle-temple", name: "Temple Oracle", note: "Low and slow, like a voice from a stone hall", price: 80, guidance: 40, settings: S(0.65, 0.25, 0.92),
    brief: brief("General American", "Female, 50-60", "ancient temple priestess", "solemn, serene, assured", "Deep, resonant, low-pitched contralto. Slow and deliberate pacing, drawn out as if savouring each word, never menacing.") },
  { id: "oracle-hush", name: "Hushed Oracle", note: "Close and quiet, as if the walls might hear", price: 80, guidance: 35, settings: S(0.55, 0.3, 0.95),
    brief: brief("General American", "Female, 30-35", "secret-keeping seer", "intimate, curious, gentle", "Soft, airy near-whisper with crisp diction and forward proximity. Calm, even pacing with small pauses before reveals.") },
  { id: "oracle-elder", name: "Elder Oracle", note: "An old storyteller who has seen every omen twice", price: 100, guidance: 35, settings: S(0.45, 0.4, 0.94),
    brief: brief("General American", "Elderly woman in her 70s", "grandmotherly storyteller", "fond, dry, twinkling", "Slightly raspy, warm timbre with a gentle crackle. Unhurried, conversational pacing, a dry chuckle at her own jokes.") },
  { id: "oracle-velvet", name: "Velvet Oracle", note: "Smooth and low, candles burning down", price: 120, guidance: 35, settings: S(0.5, 0.45),
    brief: brief("General American", "Female, 40-45", "midnight confidante", "smooth, relaxed, teasing", "Buttery, smooth, lower-pitched voice. Relaxed, unhurried pacing with a teasing lilt, rich but never breathy.") },
  { id: "oracle-bright", name: "Starlit Oracle", note: "Bright, quick and delighted by everything", price: 120, guidance: 30, settings: S(0.4, 0.5, 1.05),
    brief: brief("General American", "Female, early 20s", "starry-eyed young oracle", "delighted, playful, curious", "Light, bright, clear timbre. Quick, bouncy pacing that speeds up with excitement, warm laughter.") },
];

/** Each personality speaks in its own voice, picked to suit its delivery. Bought with the personality, no extra cost.
 *  The Oracle is "she" in every personality, so every personality voice is a woman's voice. */
export const PERSONA_VOICES = {
  mystic: null, // the classic Oracle uses the equipped Oracle voice above
  deadpan: { address: "seeker", guidance: 40, settings: S(0.8, 0.1),
    brief: brief("General American", "Female, 30-35", "unimpressed oracle", "dry, sarcastic, bored", "Flat, low, even-pitched delivery with almost no rise. Slow, deliberate pacing and perfectly timed pauses before each punchline."),
    preview: "Hello, seeker. I foresaw this. I'm thrilled. This is me, thrilled. [pause] Five thousand years of prophecy, and I've only been surprised twice. Once was a duck. The other time, honestly, was also the duck." },
  drama: { address: "darling", guidance: 30, settings: S(0.3, 0.75),
    brief: brief("mid-Atlantic stage diction", "Female, 40-45", "theatrical diva oracle", "overwhelmed, ecstatic, tearful", "Rich, booming, wide-ranging voice that swoops from a gasp to a shout. Erratic pacing with sudden bursts and dramatic pauses."),
    preview: "Darling! FINALLY! I have waited CENTURIES for this moment! [gasps] Well… since lunch. But it FELT like centuries! The mist parted, the candles gasped, and YOU walked in. Iconic. I need to sit down. I'm already sitting. I need to sit down MORE!" },
  standup: { address: "folks", guidance: 35, settings: S(0.4, 0.6, 1.05),
    brief: brief("with a thick New York accent", "Female, 30-35", "stand-up comic", "cheeky, confident, playful", "Punchy, slightly raspy voice. Fast, rhythmic setup-and-punchline pacing, leaning hard on the last word of each joke."),
    preview: "Hey hey, folks! Great crowd tonight. Well, one of you. You're the crowd! Give it up for yourself! [laughs] So what's the deal with fortune cookies? You crack one open and it says 'you will eat a cookie.' I KNOW. I'm already eating the cookie!" },
  grumpy: { address: "young one", guidance: 35, settings: S(0.55, 0.45, 0.95),
    brief: brief("General American", "Elderly woman in her 80s", "cranky ancient seer", "grumbling, impatient, secretly fond", "Gravelly, raspy, throaty voice. Slow, grumbling pacing with exasperated sighs, softening slightly at the end of a sentence."),
    preview: "Hmph. Back again, young one. In MY day we consulted oracles once a century, and we were GRATEFUL. [sighs] Fine. Sit down. Wipe your feet first, these are ancient floors. And don't touch the candles. One of them is older than me." },
  sports: { address: "rookie", guidance: 25, settings: S(0.35, 0.7, 1.08),
    brief: brief("General American", "Female, 30-35", "play-by-play sports announcer", "energetic, excited, passionate", "Bright, powerful, projecting voice. Very quick pacing that builds to big shouted calls, fully immersed in the action."),
    preview: "AND HERE COMES THE ROOKIE, striding into the Chamber, and the crowd goes WILD! The cards are up in the air, look at that SPIN! Here's the windup… and the CAST! It's the Sun! WHAT A FINISH! They'll be talking about this one for YEARS, folks!" },
  conspiracy: { address: "friend", guidance: 35, settings: S(0.4, 0.55, 1.05),
    brief: brief("General American", "Female, 40-45", "paranoid late-night theorist", "urgent, suspicious, excited", "Hushed, slightly nasal voice. Fast, darting pacing with abrupt pauses, dropping to a whisper on the secret parts."),
    preview: "Friend. Get in, quickly. Were you followed? Doesn't matter, the pigeons already know. [whispers] Don't look at the candles directly, they're recording. Now listen. Twelve signs, twelve months, twelve inches in a foot. Someone loves twelve. Ask yourself who." },
  bard: { address: "good soul", guidance: 35, settings: S(0.5, 0.55, 0.96),
    brief: brief("with a crisp British accent", "Female, 40-45", "Shakespearean stage actress", "grand, joyful, declamatory", "Rich, warm, resonant voice. Measured, musical pacing with a sweeping rise and fall, every line performed to the back row."),
    preview: "Hail and well met, good soul! Prithee, sit, and let the Oracle's tale begin. What light through yonder mist doth break? 'Tis you, and thou art welcome! Speak thy question, and the glass shall answer thee in verse. Mostly. Verse is tiring." },
  pirate: { address: "matey", guidance: 30, settings: S(0.4, 0.65),
    brief: brief("with a thick West Country English accent", "Female, 40-45", "jolly pirate captain", "boisterous, hearty, mischievous", "Husky, gravelly, lower-pitched voice with rolling Rs. Lively, swaggering pacing and big hearty laughs."),
    preview: "Ahoy, matey! Welcome aboard the good ship Chamber! Mind the mist, it be slippery. [laughs] Ye've the look of someone hunting buried answers. Well, hoist the cards and let her fly! X marks the spot, and the spot says… treasure!" },
  influencer: { address: "bestie", guidance: 30, settings: S(0.4, 0.6, 1.05),
    brief: brief("General American", "Female, early 20s", "upbeat lifestyle vlogger", "bubbly, excited, gushing", "Bright, light voice with a little vocal fry. Fast, breezy pacing with rising sentence ends and lots of emphasis."),
    preview: "Heyyy besties! It's your girl, the Oracle, and we are going LIVE! Okay so today's video is literally your DESTINY, and I'm obsessed. [laughs] Don't forget to like, subscribe, and align your chakras. Okay, let's get into it!" },
};

/** Each House host's own voice: the House archetype in a person. `alts` are two more prompts sampled next to the first,
 *  so Frank hears three takes on the archetype and picks one. */
export const HOST_VOICES = {
  oracle: null, // the Oracle Chamber's host speaks in the equipped Oracle voice
  alchemist: { who: "Magister Vell (she)", archetype: "the experimental chemist", address: "apprentice", guidance: 35, settings: S(0.5, 0.4),
    brief: brief("with a crisp British accent", "Female, 50-55", "brisk laboratory mentor", "enthusiastic, precise, warm", "Clear, bright, slightly brassy voice. Brisk, energetic pacing, slowing down to stress every safety rule."),
    alts: [brief("with a soft Scottish accent", "Female, 40-45", "practical chemistry teacher", "energetic, encouraging, cheeky", "Warm, lively timbre. Quick, practical pacing with a laugh when something fizzes."),
      brief("with a crisp British accent", "Female, 60-65", "distinguished professor of chemistry", "dry, delighted, exacting", "Smooth, precise, mid-pitched voice. Measured pacing, crisp consonants, quietly thrilled by every reaction.")],
    preview: "Goggles on, apprentice. Gloves on. Curiosity on. Today we burn three salts and read their true colours. Sodium gives yellow, copper gives green, and lithium… [laughs] lithium gives the most beautiful crimson. And remember: acid to water, never water to acid." },
  observatory: { who: "Keeper Altair (he)", archetype: "the patient astronomer", address: "stargazer", guidance: 35, settings: S(0.6, 0.25, 0.95),
    brief: brief("General American", "Male, 50-55", "patient observatory keeper", "calm, gentle, quietly amazed", "Warm, mellow, low-pitched voice. Slow, relaxed pacing with soft wonder, as if speaking under a night sky."),
    alts: [brief("General American", "Male, 60-65", "planetarium narrator", "serene, reverent, kind", "Deep, smooth, resonant voice. Even, deliberate pacing, every pause leaving room for the stars."),
      brief("General American", "Male, early 30s", "enthusiastic amateur astronomer", "curious, friendly, excited", "Light, warm voice. Natural conversational pacing that speeds up when he spots something.")],
    preview: "Give your eyes twenty minutes in the dark, stargazer. The sky gets bigger. [pause] There. That bright one, low in the east? That's Jupiter. Steady light, no twinkle. And if you hold the binoculars very still, its four big moons are lined up tonight." },
  parlour: { who: "Madame Rook (she)", archetype: "the reformed stage medium", address: "darling", guidance: 35, settings: S(0.45, 0.6),
    brief: brief("with a crisp British accent", "Female, 50-55", "reformed stage medium", "theatrical, wry, conspiratorial", "Rich, velvety voice that drops to a confiding aside. Dramatic, slow pacing on the spooky line, then quick and dry on the reveal."),
    alts: [brief("with a London accent", "Female, 60-65", "old music-hall showwoman", "knowing, mischievous, warm", "Husky, slightly smoky timbre. Showy, rhythmic pacing with a knowing chuckle."),
      brief("with a slight British accent", "Female, 40-45", "sly cabaret host", "playful, teasing, sly", "Smooth, low, playful voice. Unhurried pacing with teasing pauses before the punchline.")],
    preview: "Do sit down, darling. Mind the table, it tilts. [whispers] Three knocks… lovely. [normal voice] That's my toe, I'm afraid. Nobody here talks to the dead. I show you exactly how the mediums did it, and then we perform it, openly, as tricks. Every ghost has a method." },
  scriptorium: { who: "Archivist Wren (they)", archetype: "the meticulous scribe", address: "reader", guidance: 40, settings: S(0.6, 0.3, 0.97),
    brief: brief("with a soft British accent", "Gender-neutral, 30-35, soft and mid-pitched", "meticulous manuscript archivist", "gentle, precise, delighted", "Light, clear, mid-pitched voice with crisp consonants. Quiet, measured pacing, brightening at small details."),
    alts: [brief("with a soft British accent", "Gender-neutral, 40-45, low and mid-pitched", "dry-witted librarian", "dry, calm, amused", "Smooth, even timbre. Library-quiet, steady pacing with a dry aside."),
      brief("with a soft British accent", "Gender-neutral, early 20s, light and airy", "earnest young scribe", "eager, warm, curious", "Light, warm timbre. Gentle pacing that quickens with excitement over a good find.")],
    preview: "Hello. Quietly, please, reader. This page is about eight hundred years old. [soft laugh] See the red heading at the top? That's a rubric. The word comes from the Latin for red, because scribes wrote their headings in red ink. Every mark means something." },
};
for (const v of ORACLE_VOICES) v.preview = ORACLE_PREVIEW;

/** Old saves owned the retired synthesised voices (blips, duck, kazoo and friends). Each moves to the human voice
 *  closest in spirit, owned for free, so nobody loses what they paid for. */
export const RETIRED_VOICES = {
  "classic-voice": "oracle-warm", cat: "oracle-bright", "meow-voice": "oracle-bright", ghost: "oracle-hush", "ghost-voice": "oracle-hush",
  whisper: "oracle-hush", deep: "oracle-temple", bell: "oracle-bright", robot: "oracle-temple", chipmunk: "oracle-bright", duck: "oracle-elder",
  goblin: "oracle-elder", kazoo: "oracle-velvet", wizard: "oracle-elder", alien: "oracle-velvet",
};

/** Every role that may own a line, most specific first: the personality, the House host, then the Oracle's voice. */
export function rolesFor({ host = "oracle", persona = "mystic", voice = "oracle-warm" } = {}) {
  const out = [];
  if (persona && PERSONA_VOICES[persona]) out.push("persona:" + persona);
  if (host && HOST_VOICES[host]) out.push("host:" + host);
  out.push("oracle:" + (ORACLE_VOICES.some((v) => v.id === voice) ? voice : ORACLE_VOICES[0].id));
  return out;
}

/** Casting details for a role id ("oracle:oracle-warm", "persona:pirate", "host:parlour"). */
export function castOf(role) {
  const [k, id] = String(role).split(":");
  if (k === "oracle") { const v = ORACLE_VOICES.find((x) => x.id === id); return v ? { ...v, address: "seeker" } : null; }
  if (k === "persona") return PERSONA_VOICES[id] || null;
  if (k === "host") return HOST_VOICES[id] || null;
  return null;
}

/** Every role in the cast, for the render and sample scripts. */
export const ROLES = [...ORACLE_VOICES.map((v) => "oracle:" + v.id), ...Object.keys(PERSONA_VOICES).filter((k) => PERSONA_VOICES[k]).map((k) => "persona:" + k),
  ...Object.keys(HOST_VOICES).filter((k) => HOST_VOICES[k]).map((k) => "host:" + k)];
