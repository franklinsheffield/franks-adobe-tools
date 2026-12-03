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
 *  Each auditions a woman's, a man's and a gender-neutral take; Frank picks one. */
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
  // The Morrow Twins, Board Room and Battle Grounds hosts (hosts/hall.js; Frank 2026-11-30): siblings, so the two voices share an accent and age.
  board: { who: "Ilsa Morrow (she)", archetype: "the patient tutor twin", address: "friend", guidance: 35, settings: S(0.55, 0.3, 0.97),
    brief: brief("with a soft British accent", "Female, 35-40", "patient games tutor", "warm, encouraging, quietly witty", "Warm, clear, mid-pitched voice. Measured, unhurried pacing, a smile on the tip, slowing down to explain a rule."),
    alts: [brief("General American", "Female, 35-40", "friendly chess coach", "calm, kind, gently amused", "Soft, mellow timbre. Relaxed conversational pacing with small pauses before a hint."),
      brief("with a soft Scottish accent", "Female, 30-35", "games-club host", "bright, welcoming, playful", "Light, lively voice. Easy pacing that brightens when a move is clever.")],
    preview: "Pull up a chair, friend. Nothing here is ranked, so play to learn. [soft laugh] See that knight? It jumps, it never slides. Try a few moves against The Watcher, and if a rule trips you up, ask me. I'll walk you through it." },
  // Juno Morrow, Party Room emcee (Frank 2026-12-01): the twins' cousin. Brief only: no voice cast yet (needs Frank's pick).
  party: { who: "Juno Morrow (she)", archetype: "the party emcee cousin", address: "friend", guidance: 35, settings: S(0.5, 0.45),
    brief: brief("General American", "Female, 30-35", "party game emcee", "bright, teasing, warm", "Lively, bright voice with quick pacing, a playful lift on reveals and a laugh close to the surface."),
    alts: [brief("with a soft Scottish accent", "Female, 30-35", "ceilidh host", "warm, cheeky, welcoming", "Light, musical voice. Bouncy pacing that slows for the big reveal."),
      brief("with a soft British accent", "Female, 30-35", "quiz night host", "witty, quick, friendly", "Clear, crisp voice. Brisk pacing with a theatrical pause before the answer.")],
    preview: "Welcome to the Party Room, friend! Grab a seat. Everyone in the call plays together in here. [laughs] Pick a table: séances, cipher duels, star rummy. Your Houses decide where you can sit. Ready? Candle's lit." },
  battle: { who: "Kael Morrow (he)", archetype: "the neutral arbiter twin", address: "challenger", guidance: 35, settings: S(0.6, 0.35),
    brief: brief("with a soft British accent", "Male, 35-40", "tournament arbiter and herald", "steady, commanding, fair", "Clear, resonant, mid-low voice with crisp diction. Firm, even pacing, announcing each result with quiet authority."),
    alts: [brief("General American", "Male, 35-40", "arena announcer", "bold, measured, impartial", "Strong, clear baritone. Deliberate pacing with a lift on the announcement, never shouting."),
      brief("with a soft Scottish accent", "Male, 30-35", "fencing-match referee", "calm, precise, dry", "Smooth, even timbre. Short, exact sentences with a dry pause before the verdict.")],
    preview: "On the field, challenger. House against House, and every result is written down. [pause] Stakes are set. Both Houses, equal. I favour no one. Make your move… Match to the Observatory. Shake hands, and come back stronger." },
  // The Watcher: the Arcade's AI opponent and the eye on the logo. Speaks only its lines inside the board games (boardroom/arcade-voice.js).
  watcher: { who: "The Watcher (it)", archetype: "the all-seeing opponent", address: "player", guidance: 40, settings: S(0.7, 0.25, 0.92),
    brief: brief("General American", "Gender-neutral, 50-60, low and mid-pitched", "ancient all-seeing game master", "calm, amused, patient", "Low, smooth, resonant voice with precise diction. Slow, unhurried pacing, every sentence measured, quietly amused, never menacing."),
    alts: [brief("with a soft British accent", "Male, 60-65", "timeless watcher of games", "serene, dry, knowing", "Deep, velvety, quiet voice. Deliberate pacing with long, calm pauses and a dry smile."),
      brief("General American", "Female, 50-55", "ancient oracle of strategy", "composed, curious, faintly amused", "Cool, clear, low voice. Even, slow pacing, close and quiet, like speaking from behind a veil.")],
    preview: "I have watched ten thousand games. Show me one I have not seen. [pause] The board is set. I am already looking three moves ahead… are you? Well taken. I will remember that. The eye bows. Take your victory to your House." },
};
for (const v of ORACLE_VOICES) v.preview = ORACLE_PREVIEW;

// Frank 2026-11-30: more male and androgynous voices. Every Oracle voice and personality also auditions a man's take
// (`m`) and a gender-neutral take (`n`) on the same brief; the stand-up comic got all-new prompts in both.
const B = (lang, who, ...rest) => brief(lang, who, ...rest);
const ALTS = {
  "oracle-warm": [B("General American", "Male, 40-45", "wise fortune teller", "warm, knowing, amused", "Warm, mellow baritone with a smile behind the words. Relaxed storyteller pacing, gentle emphasis on the key word."),
    B("General American", "Gender-neutral, 35-40, warm and mid-pitched", "wise fortune teller", "warm, knowing, amused", "Mellow, rounded timbre. Relaxed storyteller pacing with an easy smile in the voice.")],
  "oracle-temple": [B("General American", "Male, 55-65", "ancient temple priest", "solemn, serene, assured", "Deep, resonant bass. Slow, deliberate pacing, drawn out as if savouring each word, never menacing."),
    B("General American", "Gender-neutral, 50-60, low and resonant", "ancient temple keeper", "solemn, serene, assured", "Deep, even, resonant timbre. Slow and deliberate, every word placed with care.")],
  "oracle-hush": [B("General American", "Male, 30-35", "secret-keeping seer", "intimate, curious, gentle", "Soft, low near-whisper with crisp diction. Calm, even pacing with small pauses before reveals."),
    B("General American", "Gender-neutral, 25-30, soft and airy", "secret-keeping seer", "intimate, curious, gentle", "Soft, breathy-light timbre, close and quiet. Even pacing, small pauses before reveals.")],
  "oracle-elder": [B("General American", "Elderly man in his 70s", "grandfatherly storyteller", "fond, dry, twinkling", "Slightly raspy, warm timbre with a gentle crackle. Unhurried, conversational pacing, a dry chuckle at his own jokes."),
    B("General American", "Gender-neutral, elderly, in their 70s", "old village storyteller", "fond, dry, twinkling", "Thin, warm, slightly raspy timbre. Unhurried pacing with a soft chuckle.")],
  "oracle-velvet": [B("General American", "Male, 40-45", "midnight radio host", "smooth, relaxed, teasing", "Buttery, smooth, low baritone. Relaxed, unhurried pacing with a teasing lilt, rich but never breathy."),
    B("General American", "Gender-neutral, 35-40, smooth and low", "midnight confidant", "smooth, relaxed, teasing", "Velvety, low-mid timbre. Unhurried pacing with a sly, teasing lilt.")],
  "oracle-bright": [B("General American", "Male, early 20s", "starry-eyed young oracle", "delighted, playful, curious", "Light, bright tenor. Quick, bouncy pacing that speeds up with excitement, warm laughter."),
    B("General American", "Gender-neutral, early 20s, light and bright", "starry-eyed young oracle", "delighted, playful, curious", "Clear, bright timbre. Quick, bouncy pacing and easy laughter.")],
  deadpan: [B("General American", "Male, 30-35", "unimpressed oracle", "dry, sarcastic, bored", "Flat, low monotone with almost no rise. Slow, deliberate pacing and perfectly timed pauses before each punchline."),
    B("General American", "Gender-neutral, 30-35, low and even", "unimpressed oracle", "dry, sarcastic, bored", "Flat, even-pitched delivery. Slow pacing with long, deadpan pauses.")],
  drama: [B("mid-Atlantic stage diction", "Male, 40-45", "theatrical stage star", "overwhelmed, ecstatic, tearful", "Rich, booming baritone that swoops from a gasp to a shout. Erratic pacing with sudden bursts and dramatic pauses."),
    B("mid-Atlantic stage diction", "Gender-neutral, 35-40, wide-ranging", "theatrical diva oracle", "overwhelmed, ecstatic, tearful", "Bright, expressive timbre that leaps in pitch. Erratic, breathless pacing and grand pauses.")],
  standup: [B("General American", "Male, 35-40", "club stand-up comedian", "loose, confident, mischievous", "Warm, slightly gravelly voice. Relaxed, conversational setups that speed into the punchline, a little laugh at his own jokes."),
    B("General American", "Gender-neutral, late 20s, mid-pitched", "observational comic", "wry, quick, playful", "Clear, lively timbre. Snappy pacing with a deadpan beat before each punchline.")],
  grumpy: [B("General American", "Elderly man in his 80s", "cranky ancient seer", "grumbling, impatient, secretly fond", "Gravelly, raspy, throaty voice. Slow, grumbling pacing with exasperated sighs, softening slightly at the end."),
    B("General American", "Gender-neutral, elderly, in their 80s", "cranky ancient seer", "grumbling, impatient, secretly fond", "Dry, crackly timbre. Slow, muttering pacing that softens at the end of a sentence.")],
  sports: [B("General American", "Male, 35-40", "play-by-play sports announcer", "energetic, excited, passionate", "Big, bright, projecting voice. Very quick pacing that builds to huge shouted calls."),
    B("General American", "Gender-neutral, 30-35, bright and strong", "sports commentator", "energetic, excited, passionate", "Clear, projecting timbre. Rapid pacing building to big calls.")],
  conspiracy: [B("General American", "Male, 40-45", "paranoid late-night theorist", "urgent, suspicious, excited", "Hushed, slightly nasal voice. Fast, darting pacing with abrupt pauses, dropping to a whisper on the secret parts."),
    B("General American", "Gender-neutral, 30-35, thin and quick", "paranoid late-night theorist", "urgent, suspicious, excited", "Quick, slightly reedy timbre. Darting pacing, whispering the secret parts.")],
  bard: [B("with a crisp British accent", "Male, 40-45", "Shakespearean stage actor", "grand, joyful, declamatory", "Rich, warm, resonant baritone. Measured, musical pacing with a sweeping rise and fall."),
    B("with a crisp British accent", "Gender-neutral, 30-35, clear and musical", "travelling minstrel", "grand, joyful, declamatory", "Clear, ringing timbre. Musical, lilting pacing, every line performed.")],
  pirate: [B("with a thick West Country English accent", "Male, 45-50", "jolly pirate captain", "boisterous, hearty, mischievous", "Husky, gravelly, low voice with rolling Rs. Lively, swaggering pacing and big hearty laughs."),
    B("with a thick West Country English accent", "Gender-neutral, 35-40, husky", "jolly pirate deckhand", "boisterous, hearty, mischievous", "Husky, mid-pitched timbre with rolling Rs. Swaggering pacing and hearty laughs.")],
  influencer: [B("General American", "Male, early 20s", "upbeat lifestyle vlogger", "bubbly, excited, gushing", "Bright, light voice. Fast, breezy pacing with rising sentence ends and lots of emphasis."),
    B("General American", "Gender-neutral, early 20s, bright and light", "upbeat lifestyle streamer", "bubbly, excited, gushing", "Light, bright timbre. Breezy pacing with rising sentence ends.")],
};
for (const v of ORACLE_VOICES) v.alts = ALTS[v.id];
for (const [id, v] of Object.entries(PERSONA_VOICES)) if (v) v.alts = ALTS[id];
PERSONA_VOICES.standup.preview = "Hey, folks, good to see you. So I asked the cards about my love life. The cards said, and I quote, nothing. They just lay there. Which, honestly, is also my love life. Anyway, the Tower came up for you tonight. Don't panic. It's renovations.";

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
