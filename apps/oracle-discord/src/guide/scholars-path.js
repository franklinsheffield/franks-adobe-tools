// Scholar's Path numbers for the House guide (/guide). The Path bot's live config is NOT in this repo: it is
// discord/scholars-path-bot/config.json in the project files. This is a copy of the parts the guide quotes,
// taken 2026-12-01. When the bot's config changes (tiers, points, limits), update this file in the same week:
// the guide quotes these numbers to members word for word.
export const PATH = {
  snapshot: "2026-12-01",
  // Path ranks (Discord roles). Magus also needs 3 presentations. Thresholds doubled by Frank 2026-11-26.
  tiers: [
    { name: "Neophyte", points: 10, presentations: 0 },
    { name: "Acolyte", points: 50, presentations: 0 },
    { name: "Adept", points: 200, presentations: 0 },
    { name: "Magus", points: 600, presentations: 3 },
  ],
  // What each thing is worth, and the daily limits on the repeatable ones.
  points: { intro: 5, library_review: 10, finished_read: 5, lab_thread: 5, reply: 3, event: 5, presentation: 25, add_source: 15, kudos: 2, streak: 20 },
  limits: { reply_per_day: 5, lab_thread_per_day: 3, intro_min_words: 15, review_min_words: 30, review_min_sentences: 3, reply_min_words: 8, lab_min_words: 15, streak_weeks: 4 },
  kudosEmoji: "🧠",
  // The bot scans once a day in the evening (Phoenix time), so points land the same night, not instantly.
  scan: "once a day, in the evening",
};
