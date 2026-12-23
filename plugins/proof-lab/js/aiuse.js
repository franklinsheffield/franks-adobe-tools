"use strict";
// Proof Lab 2.1: the AI-use sheet. The artist says what AI did in a piece; the sheet turns that into wording to
// post and what each platform asks for. It is the artist's own statement: Proof Lab does not check it.
// PLATFORM RULES were read on RULES_READ from the pages in `url`. When you change a rule, read the page again and
// change the date.
(function (root) {
  const RULES_READ = "2026-12-21";
  const NOT_ADVICE = "This is a plain-language summary, not legal advice. Platforms change their rules, so open the page before you post.";
  // say: goes into the sentence "AI was used for ..."
  const USES = [
    { id: "ideas", label: "Ideas or planning", say: "ideas and planning", help: "Brainstorming, mood references, outlines or a draft title. Nothing AI made is in the finished piece." },
    { id: "fixes", label: "Small fixes", say: "small technical fixes", help: "Clean-up such as noise removal, upscaling, sharpening or colour correction." },
    { id: "parts", label: "Parts of the picture", say: "parts of the picture", help: "AI made or changed part of the image or video, such as a background, a fill or an added object." },
    { id: "whole", label: "The whole picture", say: "making the picture from prompts", help: "The image or video itself came from an AI generator." },
    { id: "voice", label: "Voice", say: "the voice", help: "Speech or singing made by AI. Choose this for a copy of your own voice too, and say so in the note." },
    { id: "music", label: "Music", say: "the music", help: "AI made the music or part of it." },
    { id: "person", label: "A real person", say: "changing how a real person looks or sounds", help: "AI makes a real person appear to say or do something they did not, or swaps a face." },
  ];
  const has = (a, ...ids) => ids.some((i) => a.uses.includes(i));
  // ask: "yes" = the platform asks for a label, "maybe" = depends or is only encouraged, "no" = not asked for
  const PLATFORMS = [
    { id: "youtube", name: "YouTube", url: "https://support.google.com/youtube/answer/14328491", how: "YouTube Studio, on upload: Attributes, AI use, Yes.",
      rule(a) {
        if (has(a, "person")) return ["yes", "YouTube asks for this when a real person appears to say or do something they did not."];
        if (has(a, "music")) return ["yes", "YouTube asks for this when AI music is the main focus of the video."];
        if (a.realistic && has(a, "parts", "whole")) return ["yes", "YouTube asks for this when AI-made or altered content looks real."];
        if (a.realistic && has(a, "voice")) return ["yes", "YouTube asks for this when AI content sounds real. A copy of your own voice for a voice-over is exempt."];
        return ["no", "YouTube does not ask for this for planning help, small fixes or content that is clearly not real."];
      } },
    { id: "tiktok", name: "TikTok", url: "https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content", how: "Before posting: More options (Post settings for photos), AI-generated content, on.",
      rule(a) {
        if (has(a, "person")) return ["yes", "TikTok asks for a label. It does not allow the likeness of anyone under 18, or of a private person without permission, even with a label."];
        if (a.realistic && has(a, "parts", "whole", "voice", "music")) return ["yes", "TikTok asks for a label on AI-generated content with realistic images, audio or video."];
        if (has(a, "parts", "whole", "voice", "music")) return ["maybe", "TikTok encourages a label when a post is fully made or significantly edited by AI, even if it does not look real."];
        return ["no", "TikTok does not ask for a label for small corrections."];
      } },
    { id: "meta", name: "Instagram and Facebook", url: "https://help.instagram.com/761121959519495", how: "Before sharing: Label as made with AI, on.",
      rule(a) {
        if (has(a, "person") || (a.realistic && has(a, "parts", "whole", "voice", "music"))) return ["yes", "Instagram asks for a label when someone could mistake AI content for a real photo, video or recording (photos since December 2026). Meta's help page still lists only video and sound."];
        if (has(a, "music", "voice")) return ["maybe", "Meta asks for a label on songs with AI vocals and on realistic AI voices."];
        return ["no", "Meta does not ask for a label on clearly stylised work or on small edits."];
      } },
    { id: "etsy", name: "Etsy", url: "https://www.etsy.com/legal/creativity", how: "Put the wording above in the listing description.",
      rule(a) {
        if (has(a, "parts", "whole", "voice", "music", "person")) return ["yes", "Etsy asks sellers to say so in the listing description when an item is created with AI. AI work cannot be sold as handmade, AI-made patterns, recipes and instructions are not allowed, and each listing needs one unedited photo of the real item."];
        return ["maybe", "Etsy asks for this when an item is created with AI and does not say where planning help or small fixes fall. Saying so is the safe choice."];
      } },
  ];

  // any input -> { uses, realistic, note } in a fixed order, or null when nothing was stated. uses: [] = "no AI".
  function clean(v) {
    if (!v || !Array.isArray(v.uses)) return null;
    const uses = USES.map((u) => u.id).filter((id) => v.uses.includes(id));
    if (!uses.length && v.uses.length) return null;
    return { uses, realistic: uses.length > 0 && !!v.realistic, note: String(v.note || "").replace(/\s+/g, " ").trim().slice(0, 200) };
  }
  function join(list) { return list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1]; }
  function wording(v) {
    const a = clean(v); if (!a) return "";
    const s = a.uses.length ? "AI was used for " + join(USES.filter((u) => a.uses.includes(u.id)).map((u) => u.say)) + " in this piece." : "No AI was used to make this piece.";
    return s + (a.note ? " " + a.note + (/[.!?]$/.test(a.note) ? "" : ".") : "");
  }
  function advice(v) {
    const a = clean(v); if (!a) return [];
    return PLATFORMS.map((p) => {
      const r = a.uses.length ? p.rule(a) : ["no", "Nothing to label when no AI was used."];
      return { id: p.id, name: p.name, ask: r[0], text: r[1], how: r[0] === "no" ? "" : p.how, url: p.url };
    });
  }
  const ASK = { yes: "Label it", maybe: "Your call", no: "No label asked for" };
  function sheet(v, title) {
    const a = clean(v); if (!a) return "";
    return "AI-use sheet" + (title ? ": " + title : "") + "\n\nWording to post\n" + wording(a) + "\n\nWhat each platform asks for (rules read " + RULES_READ + ")\n\n" +
      advice(a).map((p) => p.name + ": " + ASK[p.ask] + "\n" + p.text + (p.how ? "\nWhere: " + p.how : "") + "\n" + p.url).join("\n\n") +
      "\n\nThis is the artist's own statement. Proof Lab does not check it.\n" + NOT_ADVICE + "\n";
  }
  const api = { RULES_READ, NOT_ADVICE, USES, PLATFORMS, ASK, clean, wording, advice, sheet };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ProofAI = api;
})(typeof self !== "undefined" ? self : this);
