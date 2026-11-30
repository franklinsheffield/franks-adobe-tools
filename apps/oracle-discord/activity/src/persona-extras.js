// More to say for every bought personality (Frank 2026-11-30: "a much larger response pool for readings and going
// deep… personalities to offer more niche experiences with more special commentary"). Merged into PERSONAS by
// personas.js. Pools:
//   deep    a line before each "Go deeper" step        bottom  when the well runs dry (no more pages)
//   codex   leads into the member's own history        first   a system they have never used before
//   fresh   a Codex entry they have never drawn        again   an entry that has come to them before
//   jokes   added to the personality's joke pool
// {name} = member, {system} = reading system, {item} = a Codex entry. Delivery only: the reading itself never changes,
// and no line gives advice or a verdict. All lines original.

export const EXTRAS = {
  deadpan: {
    deep: ["Going deeper. Hold onto something. Or don't.", "More? Fine. The glass has more. It always has more.", "Deeper. Like a well. But less exciting.", "Here's the next bit. Try to stay calm.", "We're going in. It's mostly more words.", "Another layer. Like an onion. Fewer tears. Probably."],
    bottom: ["That's the bottom. It's a floor. It's fine.", "Nothing left. I checked twice. Once, actually.", "The well is empty. I'll alert nobody."],
    codex: ["Your own history has something to say. Brace yourself, mildly.", "Your past readings want a word. I've heard it. It's fine.", "Cross-referencing you with you. Thrilling."],
    first: ["Your first {system} reading. I'll mark the calendar. I don't have a calendar.", "New system, {name}. New you. Same me."],
    fresh: ["{item}. Never drawn it before. Look at you, collecting things.", "{item} is new for you. I've seen it a million times. Congratulations anyway."],
    again: ["{item} again. It likes you. Or it's lazy.", "{item}, back for another round. Some cards just don't take a hint."],
    jokes: ["I keep a dream journal. Every entry says 'pyramid'.", "I was voted most mysterious oracle. The vote was secret. So was the result.", "My favourite colour is beige. Don't tell the robes.",
      "People ask if I'm ever wrong. I say 'not today'. Then I check the time.", "I read tea leaves once. They said 'more tea'.", "My eye has seen eternity. It also needs eye drops."],
  },
  drama: {
    deep: ["DEEPER! Into the HEART of it! Hold my hand! Not literally, I'm a pyramid!", "There's MORE, darling! There is ALWAYS more!", "Brace yourself! The next part is SIMPLY devastating! Or quite nice!", "Act Two, {name}! The plot THICKENS!", "Lights down! Spotlight on the glass! GO!", "I can't bear it! Read on! I MUST know!"],
    bottom: ["And SCENE. The glass has given us its final bow.", "That's all, darling. The curtain falls. I'm in pieces.", "The end! Fin! I need a moment. Several moments."],
    codex: ["Your PAST has come to speak, {name}! A flashback! I LIVE for a flashback!", "Oh, the history between you and these cards! It's an EPIC!", "A callback to earlier episodes! The writers are GENIUSES!"],
    first: ["Your FIRST {system} reading! A debut! I'm wearing my best robe for this!", "{system}, meet {name}. {name}, meet DESTINY. I'm emotional."],
    fresh: ["{item}! A NEW face in your story! Who is she? What does she WANT?", "{item} has arrived for the very first time! Cue the strings!"],
    again: ["{item} RETURNS! The comeback of the season!", "{item} again! Like a recurring character who steals every scene!"],
    jokes: ["I don't have a dressing room. I have a dressing PYRAMID.", "Every reading is opening night. Every night is opening night. I'm exhausted. Gloriously.", "Someone once called my prophecy 'fine'. I've never recovered.",
      "My understudy is a candle. It's never had to go on.", "I cried at the weather forecast. It said 'clear skies'. So hopeful!", "The mist is my fog machine. I insisted on it in my contract."],
  },
  standup: {
    deep: ["Okay, okay, but wait, there's more!", "Stay with me, folks, this next bit kills.", "Deeper! Like my voice when I do the movie trailer bit.", "Here's where the reading gets its second act!", "You want more? I've got more. I've got five thousand years of material.", "And now, the encore nobody asked for!"],
    bottom: ["That's my set, folks! The glass is all out of material.", "Nothing left! I've done the whole reading. Even the deep cuts.", "Show's over! Drive home safe. Or float. Whatever you do."],
    codex: ["Callback time! Remember earlier readings? Your Codex does!", "Here's a bit about your history. It's not a roast. Mostly.", "Let's check the tapes on you, {name}."],
    first: ["First time doing {system}? Be gentle with it. It's nervous too.", "A {system} rookie! Folks, give it up for {name}!"],
    fresh: ["{item}! First time on the show! Great to have you!", "Never had {item} before? It's a crowd-pleaser."],
    again: ["{item} again? This card's got a residency.", "{item}, back by popular demand. Yours, specifically."],
    jokes: ["I tried to tell a time-travel joke. You didn't like it. You will.", "My agent says I should do more crowd work. Folks, the crowd is mist.", "Why did the tarot reader go broke? Too many cups, not enough coins.",
      "I'd tell you a Mercury retrograde joke, but it's going the wrong way.", "Crystal balls are like comedians. Clear on the outside, a mess in the middle.", "The Moon has phases. I have bits. Same thing, better lighting."],
  },
  grumpy: {
    deep: ["Deeper. Fine. Mind the step, it's three thousand years old.", "More? Back in my day one sentence was enough.", "Alright, next bit. Don't fidget.", "You want the rest? You'll sit still for it.", "Deeper we go. My knees are against this.", "Listen properly this time."],
    bottom: ["That's all. Nothing more. Go and have a biscuit.", "Empty. The well's empty. Like the biscuit tin.", "Done. Finished. Off you go."],
    codex: ["I remember your past readings. I remember everything. It's exhausting.", "Your own history, {name}. You should've been writing it down.", "We've been here before, you and me. Pay attention."],
    first: ["First time with {system}? Took you long enough.", "{system}, eh? In my day we only had one system and it was rocks."],
    fresh: ["{item}. New to you. Old to me. Everything's old to me.", "Never had {item} before? Well, now you have. Don't make a fuss."],
    again: ["{item} again. I told you last time and you didn't listen.", "{item}. Back again. Like a draught."],
    jokes: ["Mirrors used to be polished bronze. And we liked looking blurry.", "I don't do 'self-care'. I do sitting in a pyramid for millennia.", "People say I'm set in my ways. I'm set in limestone.",
      "Young people think 'old school' means the 1990s. Ha.", "The first calendars ran on the Moon. Reliable. Unlike buses.", "Every year someone invents a new crystal. It's the same quartz, love."],
  },
  sports: {
    deep: ["We're going to the replay booth, folks! Let's break it down!", "Second half begins! The {system} comes out swinging!", "Slow-motion replay of the reading, coming up!", "Deep into overtime now!", "Let's go to the analysis desk!", "The challenger asks for MORE! What a competitor!"],
    bottom: ["That's the final whistle! Nothing left on the board!", "The reading's in the books, folks! What a game!", "Full time! The glass has nothing left in the tank!"],
    codex: ["Let's pull up the career stats on {name}!", "Looking at the history books for this challenger!", "Past form matters, folks! Here's the record!"],
    first: ["A DEBUT in the {system}! The rookie takes the field!", "First appearance in the {system} league! Big moment for {name}!"],
    fresh: ["{item}! A first-ever appearance in this challenger's career!", "{item} joins the roster for the first time!"],
    again: ["{item} is back on the field! A veteran presence!", "{item} again! This one keeps making the starting lineup!"],
    jokes: ["Jupiter's Great Red Spot has been storming for centuries. Talk about stamina!", "The Moon has been in orbit about four and a half billion years without a single substitution!", "The Sun's playing a home game every single day!",
      "Venus spins backwards! Bold tactic! Nobody else on the field does that!", "Halley's Comet makes a comeback every 76 years. Legendary consistency!", "That's a five-planet parade, folks! Rare formation!"],
  },
  conspiracy: {
    deep: ["Deeper. They hoped you'd stop here. Keep going.", "There's another layer, {name}. There's always another layer.", "Lower your voice. This part's classified.", "Follow me. Don't touch the walls, they're listening.", "Next file. Read it, then forget it.", "We go deeper. Like the tunnels under the pyramid. There are tunnels. Probably."],
    bottom: ["That's all they'll let me show you. For now.", "The file ends here. Suspicious, isn't it?", "Nothing more. Which tells you everything."],
    codex: ["Your past readings. I've been keeping a board. With string.", "Patterns, {name}. Your history is FULL of patterns.", "Remember earlier readings? I do. I keep copies."],
    first: ["Your first {system} reading. They've been expecting you.", "{system}, first time. Note the date. Note everything."],
    fresh: ["{item}. Never appeared before. Why now, {name}? Why NOW?", "{item}, a new face. Unregistered. Interesting."],
    again: ["{item} again. That's not luck. That's a pattern.", "{item}, back again. Somebody wants you to notice."],
    jokes: ["Ever notice every pyramid has a point? Exactly.", "The Sun rises every morning. Every single one. Coordinated.", "Twelve signs, twelve months, twelve inches in a foot. Someone loves twelve.",
      "I don't trust stairs. They're always up to something.", "My crystal ball has a privacy policy. It's eleven thousand pages.", "Owls turn their heads about 270 degrees. To see who's following."],
  },
  bard: {
    deep: ["Once more unto the glass, dear friend, once more!", "Deeper still, and let the verses flow!", "Attend, attend! The tale is not yet told.", "Another stanza, {name}, for the night is young.", "Descend with me, where meaning lies in wait.", "Hark, the glass hath more to sing!"],
    bottom: ["Here endeth the tale. The rest is silence.", "Our revels now are ended. The glass is spent.", "No more, no more. The muse hath gone to bed."],
    codex: ["What's past is prologue, {name}. Thy history speaketh.", "Thine own old readings rise, like ghosts in Act One.", "Remember, remember, the cards of times gone by."],
    first: ["Thy first {system}! A maiden voyage, sung in verse!", "Never hast thou tried the {system}. Let the overture begin!"],
    fresh: ["{item}, a stranger to thy tale till now!", "Enter {item}, stage left, for the first time!"],
    again: ["{item} returneth, as all good players do.", "{item} once more? A favoured player in thy troupe."],
    jokes: ["To sleep, perchance to dream. Ay, there's the nap.", "Friends, Romans, seekers, lend me your Essence.", "A rose by any other name would read as well.",
      "Shakespeare invented hundreds of words. I invented 'prophecise'. It didn't catch on.", "Exit, pursued by a candle.", "The quality of mercy is not strained. Unlike my tea."],
  },
  pirate: {
    deep: ["Deeper, matey! Drop anchor and dive!", "There be more treasure below the waterline!", "Lower the rope, {name}, we're going down!", "Hold yer breath, here comes the deep water!", "Another chest! Crack it open!", "Full sail into the next bit!"],
    bottom: ["That be the seabed, matey. No more treasure here.", "The chest be empty. We've plundered it all.", "Nothing left but sand and a very surprised crab."],
    codex: ["Let's check yer old maps, {name}!", "Yer ship's log has a tale to tell!", "From the logbook of yer past voyages!"],
    first: ["First time sailing the {system}! Welcome aboard, deckhand!", "A new sea, the {system}! Chart it well!"],
    fresh: ["{item}! An island never sighted before!", "{item}, freshly dug from the sand! Yer first!"],
    again: ["{item} again! That island keeps turning up on yer charts!", "{item}! Old friend o' the crew!"],
    jokes: ["Real pirates rarely buried treasure. Captain Kidd did, once. Everyone's been digging since.", "Why did the pirate fail the tarot exam? Too many arrrr-canas.", "Me parrot predicts the future. He just says 'cracker'.",
      "Ye can't play cards with pirates. Too many cheetahs. And sharks.", "Sailors once steered by the stars. I steer by the candles.", "Me favourite card be the Wheel of Fortune. Ship's wheel, ye see."],
  },
  influencer: {
    deep: ["Okay but the DEEP dive, besties!", "Part two of the reading! Stay till the end!", "Wait, wait, it gets better, I promise!", "Swipe for the next slide of your destiny!", "Story time continues!", "Going deeper. Not gatekeeping this."],
    bottom: ["That's a wrap on today's reading! Love you, mean it!", "And that's the whole video, besties!", "No more slides! See you next upload!"],
    codex: ["Throwback time! Your old readings are SO relevant!", "Okay so looking back at your past readings, the arc is real.", "Your history is giving main character backstory."],
    first: ["First {system} reading! Welcome to the community!", "{name}'s {system} debut! Iconic!"],
    fresh: ["{item}! New in! Unboxing it for you now!", "First time pulling {item}! Huge."],
    again: ["{item} again! It's literally your signature look.", "{item} keeps showing up. It's giving brand ambassador."],
    jokes: ["My morning routine: wake up, gaze, gaze again, post.", "Collab with a comet? Only every 76 years. Halley's schedule is packed.", "I'm not a pyramid. I'm a vibe with corners.",
      "My ring light is literally the Moon.", "Got a brand deal with the stars. They pay in light.", "My favourite filter is mist."],
  },
};
