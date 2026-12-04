// The Oracle bot's reading and daily commands, as the guide describes them. tests/guide.test.js checks the names
// against src/registry.js MODULES (the modules themselves are too heavy for the bot's Worker to import).
// birth: needs birth details (/profile fills them in). kind "daily": the same for everyone each day.
export const READING_COMMANDS = [
  { name: "tarot", what: "shuffle the tarot and deal a spread" },
  { name: "lenormand", what: "the 36-card Lenormand, read in pairs" },
  { name: "magicdeck", what: "the Science is Magic deck: 44 cards, each with a real science fact" },
  { name: "runes", what: "draw Elder Futhark runes from the bag" },
  { name: "iching", what: "flip six coins for an I Ching hexagram" },
  { name: "oraclebones", what: "make a charge and read the crack, in the style of Shang oracle bones" },
  { name: "ifa", what: "an Ifá-inspired reflection: cast the chain and see which of the 256 Odù appears" },
  { name: "astrology", what: "your natal chart, or the sky right now", birth: true },
  { name: "humandesign", what: "your Human Design bodygraph from real planetary data", birth: true },
  { name: "numerology", what: "your core numbers from birth name and date", birth: true },
  { name: "chinesezodiac", what: "your animal, element and four pillars", birth: true },
  { name: "mayan", what: "your Maya day sign, tone and Long Count", birth: true },
  { name: "egyptian", what: "your Egyptian zodiac deity (a modern reconstruction)", birth: true },
  { name: "celtic", what: "your Celtic tree sign and ogham letter (a modern reconstruction)", birth: true },
  { name: "calendar", what: "today in the Maya, Egyptian and Celtic calendars, plus the next festival and eclipse", kind: "daily" },
  { name: "tonight", what: "tonight's real sky over your city", kind: "daily" },
  { name: "commission", what: "today's three Commissions from the Alchemist's House", kind: "daily" },
  { name: "booking", what: "Tonight's Bill from the Séance Parlour", kind: "daily" },
];
