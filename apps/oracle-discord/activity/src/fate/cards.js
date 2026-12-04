// Decks of Fate: the card data. Every performer, Spell, piece of gear and Venue is real history (or a real hoax), with
// a one-line fact. Pure data, no DOM: logic.js plays it, scene.js draws it, tests check it, and the print edition
// (Phase 6) reads it too, so every effect is written to work on a table without a computer.
//
// Performer row: [id, name, year, wonder, proof, trick, hazard, fact]
//   trick: "" | react | predict | expose | seal | translate | omen | survive | honest | vproof | vwonder | finale | opening
//   hazard: "" or a hazard name (a Danger card). Danger cards carry about 2 more points than safe ones.
// A card is a hoax when its Wonder beats its Proof by 3 or more (logic.js isHoax).

export const HOUSES = {
  alchemist: { id: "alchemist", name: "Alchemist", host: "Magister Vell", emoji: "⚗️", color: "#E89A55", trick: "react", hazards: ["Fire", "Fumes"] },
  observatory: { id: "observatory", name: "Observatory", host: "Keeper Altair", emoji: "🔭", color: "#8FB8FF", trick: "predict", hazards: ["Glare", "Cold"] },
  parlour: { id: "parlour", name: "Séance Parlour", host: "Madame Rook", emoji: "🕯️", color: "#C3A6FF", trick: "expose", hazards: ["Panic", "Exposure"] },
  scriptorium: { id: "scriptorium", name: "Scriptorium", host: "Archivist Wren", emoji: "🪶", color: "#E8483B", trick: "seal", hazards: ["Poison", "Fire"] },
  oracle: { id: "oracle", name: "Oracle", host: "The Oracle", emoji: "🔮", color: "#FF4FB3", trick: "omen", hazards: ["Vapours", "Omen"] },
};
export const HOUSE_IDS = Object.keys(HOUSES);

export const TRICKS = {
  react: { name: "React", icon: "⚗️", text: "+1 Proof if a neighbouring slot holds an Alchemist card" },
  predict: { name: "Predict", icon: "🔭", text: "When you stage it, predict whether your opponent's Finale will be a hoax. If you are right, take 1 seat" },
  expose: { name: "Expose", icon: "🔦", text: "When it flips, the opposing card in the same slot is exposed if it is a hoax (a free Debunk that never costs a seat)" },
  seal: { name: "Seal", icon: "🔏", text: "Cannot be Debunked" },
  translate: { name: "Translate", icon: "📜", text: "Its Proof becomes the opposing card's Proof, if that is higher" },
  omen: { name: "Omen", icon: "👁️", text: "Your next card gets +3 Proof, or +3 Wonder if the opposing next card is a hoax" },
  survive: { name: "Survives", icon: "🎭", text: "A hoax: if it is not exposed by the end of the show, take 1 seat" },
  honest: { name: "Honest illusion", icon: "🪞", text: "A real trick of science: Debunking it always fails" },
  vproof: { name: "Learned crowd", icon: "🎓", text: "+2 Proof if the Venue has 3 or more Proof seats" },
  vwonder: { name: "Crowd-pleaser", icon: "🎪", text: "+2 Wonder if the Venue has 3 or more Wonder seats" },
  finale: { name: "Grand finale", icon: "🎆", text: "+2 Wonder in the Finale" },
  opening: { name: "Opening act", icon: "🎬", text: "+2 Proof in the Opening" },
};

const P = (house, rows) => rows.map(([id, name, year, w, p, trick, hazard, fact]) => ({ id: `${house.slice(0, 2)}-${id}`, house, type: "performer", name, year, w, p, trick, hazard, fact }));

export const PERFORMERS = [
  ...P("alchemist", [
    ["brand", "Hennig Brand finds phosphorus", 1669, 5, 4, "react", "Fire", "Brand boiled down huge amounts of urine looking for the philosopher's stone, and found phosphorus, which glows in the dark."],
    ["mary", "Mary the Jewess", null, 2, 5, "react", "", "The gentle water bath cooks still use is called a bain-marie, after her."],
    ["jabir", "The books of Jabir", null, 3, 4, "react", "", "Writings under Jabir ibn Hayyan's name described distillation and crystallisation; many were written by later authors."],
    ["paracelsus", "Paracelsus", 1530, 5, 3, "finale", "", "He is credited with the idea that the dose makes the poison, still at the heart of toxicology."],
    ["boyle", "Boyle's air pump", 1662, 2, 6, "vproof", "", "Boyle's law, that a gas's pressure rises as its volume shrinks, came from air-pump experiments with Robert Hooke."],
    ["lavoisier", "Lavoisier names oxygen", 1778, 2, 6, "react", "", "He showed that burning combines a substance with oxygen, and that mass is conserved in a reaction."],
    ["scheele", "Scheele's fire air", 1772, 3, 5, "react", "Fumes", "Scheele found oxygen before Priestley and also made chlorine. He was known to sniff and taste his chemicals."],
    ["priestley", "Priestley's soda water", 1767, 3, 5, "opening", "", "Priestley worked out how to dissolve carbon dioxide in water: the first artificial fizzy water."],
    ["davy", "Davy's potassium", 1807, 5, 5, "react", "Fire", "Davy split potassium out of potash with a huge battery; the metal burst into lilac flame on water."],
    ["candle", "Faraday's candle lectures", 1848, 4, 4, "vproof", "", "His Christmas lectures, The Chemical History of a Candle, were printed in 1861 and are still sold."],
    ["curie", "Marie Curie's radium", 1898, 4, 5, "react", "", "She won Nobel Prizes in both physics (1903) and chemistry (1911)."],
    ["mendeleev", "Mendeleev's periodic table", 1869, 1, 6, "vproof", "", "He left gaps for elements nobody had found yet and predicted gallium and germanium."],
    ["kekule", "Kekulé's snake dream", 1865, 4, 3, "finale", "", "Kekulé later said the ring shape of benzene came to him in a daydream of a snake biting its tail."],
    ["thermite", "Goldschmidt's thermite", 1895, 5, 4, "finale", "Fire", "Thermite burns at about 2,500 °C. Railways still use it to weld rails together."],
    ["stone", "The philosopher's stone", null, 8, 0, "survive", "", "Alchemists said it would turn base metals into gold. Nobody ever made one."],
    ["homunculus", "The homunculus in a flask", null, 7, 1, "", "", "A text credited to Paracelsus gave a recipe for growing a tiny man in a flask. It never worked."],
    ["elixir", "The elixir of life", null, 6, 2, "survive", "Fumes", "Several Chinese emperors are thought to have died from mercury-laced elixirs meant to make them immortal."],
    ["seaborg", "Gold from bismuth", 1980, 3, 6, "honest", "", "In 1980 Glenn Seaborg's team turned a few thousand atoms of bismuth into gold in a particle accelerator."],
    ["phlogiston", "Phlogiston", null, 6, 2, "", "", "Before Lavoisier, chemists thought burning released a substance called phlogiston. It doesn't exist."],
    ["alkahest", "The alkahest", null, 7, 0, "survive", "", "Alchemists hunted for a solvent that would dissolve anything. Nobody worked out what jar would hold it."],
    ["gunpowder", "The first gunpowder", 850, 4, 4, "vwonder", "Fire", "Chinese alchemists looking for elixirs of long life wrote the first known gunpowder recipes in the 800s."],
    ["laughing", "Laughing gas parties", 1799, 5, 4, "vwonder", "Fumes", "Davy tested nitrous oxide on himself and his friends in Bristol and called it laughing gas."],
    ["bunsen", "The Bunsen burner", 1855, 3, 5, "react", "", "Bunsen used its clean, hot flame to read the colours of elements, and found caesium and rubidium that way."],
    ["dalton", "Dalton's atoms", 1808, 2, 5, "vproof", "", "John Dalton proposed that every element is made of its own kind of atom with its own weight."],
  ]),
  ...P("observatory", [
    ["halley", "Halley's comet returns", 1758, 3, 5, "predict", "", "Halley predicted the comet would come back in 1758. It did, 16 years after he died."],
    ["galileo", "Galileo sees Jupiter's moons", 1610, 3, 6, "vproof", "", "In January 1610 he saw four moons circling Jupiter: proof that not everything goes round the Earth."],
    ["caroline", "Caroline Herschel's comets", 1786, 3, 5, "predict", "", "She found eight comets and was the first woman in Britain to be paid as a scientist."],
    ["uranus", "Herschel finds Uranus", 1781, 4, 5, "", "", "William Herschel first took it for a comet. It was the first planet found with a telescope."],
    ["leavitt", "Leavitt's Cepheid rule", 1912, 2, 5, "vproof", "", "Henrietta Leavitt's rule for Cepheid stars let astronomers measure the distance to other galaxies."],
    ["kepler", "Kepler's ellipses", 1609, 3, 6, "", "", "Using Tycho Brahe's measurements, Kepler showed that planets move in ellipses, not circles."],
    ["tycho", "Tycho's new star", 1572, 4, 4, "predict", "", "The supernova of 1572 showed that the heavens beyond the Moon could change."],
    ["eratosthenes", "Earth measured by a shadow", -240, 3, 4, "vproof", "", "Eratosthenes compared noon shadows in two Egyptian cities to work out the size of the Earth."],
    ["antikythera", "The Antikythera mechanism", -100, 5, 3, "predict", "", "A Greek gear machine found in a shipwreck in 1901. It predicted eclipses."],
    ["stonehenge", "Stonehenge at midsummer", -2500, 5, 3, "finale", "", "Its main stones line up with the midsummer sunrise and the midwinter sunset."],
    ["eddington", "Eddington's eclipse", 1919, 4, 6, "predict", "", "Starlight bending past the Sun during the 1919 eclipse backed Einstein's general relativity."],
    ["cannon", "Annie Jump Cannon's star classes", 1901, 2, 5, "vproof", "", "She sorted hundreds of thousands of stars into the classes O, B, A, F, G, K, M, still used today."],
    ["hubble", "Hubble's runaway galaxies", 1929, 4, 6, "", "", "Using Leavitt's Cepheids, Hubble showed that distant galaxies are moving away from us."],
    ["canals", "The canals of Mars", 1895, 7, 1, "survive", "", "Percival Lowell mapped canals on Mars. They turned out to be an optical illusion."],
    ["moonhoax", "The Great Moon Hoax", 1835, 7, 0, "", "", "The New York Sun claimed that bat-winged people had been seen on the Moon. Sales soared."],
    ["vulcan", "The planet Vulcan", 1859, 6, 2, "predict", "", "Le Verrier predicted a planet inside Mercury's orbit. It does not exist."],
    ["neptune", "Neptune found by maths", 1846, 3, 6, "predict", "", "Le Verrier worked out where Neptune should be, and Galle found it within a degree on the first night."],
    ["sunspots", "Sunspots on paper", 1612, 5, 6, "", "Glare", "Galileo's circle projected the Sun onto paper. Looking straight at the Sun can blind you."],
    ["maunakea", "A night on Mauna Kea", null, 5, 3, "vproof", "Cold", "Its telescopes sit about 4,200 m up, above much of the air, where nights are freezing."],
    ["ulughbeg", "Ulugh Beg's star catalogue", 1437, 3, 4, "vproof", "", "His observatory in Samarkand measured the places of about a thousand stars by eye."],
    ["pills", "Comet pills", 1910, 6, 1, "survive", "", "When Earth passed through Halley's tail in 1910, people bought comet pills against a poison gas that never came."],
    ["pulsar", "Jocelyn Bell's pulsar", 1967, 5, 5, "", "Cold", "Its pulses ticked so regularly it was nicknamed LGM-1, for Little Green Men."],
    ["aristarchus", "Aristarchus puts the Sun in the middle", -270, 3, 4, "opening", "", "He proposed a Sun-centred system about 1,800 years before Copernicus."],
    ["copernicus", "Copernicus's book", 1543, 3, 5, "", "", "De revolutionibus was printed in 1543, the year Copernicus died."],
  ]),
  ...P("parlour", [
    ["fox", "The Fox sisters' rappings", 1848, 9, 0, "survive", "", "In 1888 Margaret Fox confessed that the raps were made by cracking her toe joints."],
    ["pepper", "Pepper's Ghost", 1862, 7, 5, "honest", "", "A sheet of angled glass reflects a hidden actor onto the stage. Theme parks still use it."],
    ["houdini", "Houdini at the séance table", 1924, 3, 5, "expose", "", "Houdini exposed fake mediums in the 1920s, sometimes sitting in disguise."],
    ["davenport", "The Davenport brothers' cabinet", 1854, 7, 1, "survive", "", "Tied up inside a cabinet, they made instruments play. Stage magicians soon copied the trick."],
    ["home", "D. D. Home floats out of a window", 1868, 9, 1, "", "", "Witnesses said Home floated out of one window and in at another. The room was dark."],
    ["ectoplasm", "Ectoplasm", 1920, 8, 0, "", "", "Much of the ectoplasm in séance photographs was cheesecloth."],
    ["cottingley", "The Cottingley Fairies", 1917, 9, 1, "survive", "", "Two girls photographed paper cut-out fairies. Arthur Conan Doyle believed them."],
    ["phantasmagoria", "Robertson's Phantasmagoria", 1798, 6, 6, "honest", "", "In Paris, Robertson projected ghosts onto smoke and screens with a hidden magic lantern."],
    ["maskelyne", "Maskelyne at the Egyptian Hall", 1873, 3, 7, "expose", "", "John Nevil Maskelyne built a career on showing audiences how mediums' tricks were done."],
    ["mumler", "Mumler's spirit photographs", 1862, 7, 1, "", "", "William Mumler was tried for fraud in 1869. Double exposure explains his ghosts."],
    ["ouija", "The talking board", 1890, 9, 2, "", "Panic", "The Ouija board was patented in 1890. The ideomotor effect, tiny unconscious movements, steers the pointer."],
    ["crookes", "Crookes and Katie King", 1874, 4, 4, "", "", "The physicist William Crookes vouched for a spirit called Katie King. Critics thought she was the medium herself."],
    ["spr", "The Society for Psychical Research", 1882, 2, 8, "expose", "", "Founded in London to test séance claims scientifically. It still exists."],
    ["faraday", "Faraday tests table-turning", 1853, 2, 7, "vproof", "", "Faraday showed that table-turners were pushing the table without knowing it."],
    ["mesmer", "Mesmer's magnetic tub", 1784, 8, 2, "vwonder", "", "A French royal commission that included Benjamin Franklin found that the effects came from imagination."],
    ["dark", "A séance in the dark", null, 6, 5, "", "Panic", "Séances were held in near darkness, which hid wires, helpers and cheesecloth."],
    ["robert-houdin", "Robert-Houdin's heavy chest", 1856, 6, 5, "honest", "", "In Algeria he used a hidden electromagnet to make a small chest too heavy for a strong man to lift."],
    ["margery", "Margery the medium", 1924, 7, 1, "survive", "", "Houdini built a box to test her in 1924 and said she cheated."],
    ["slade", "Slade's slate writing", 1876, 9, 1, "", "", "Henry Slade's spirit messages on slates were exposed when a sceptic grabbed a slate before the message was due."],
    ["hope", "Hope's spirit photographs", 1922, 7, 1, "", "", "In 1922 Harry Price caught William Hope swapping the marked photographic plates."],
    ["grab", "Grabbing the ghost", null, 4, 8, "expose", "Exposure", "Sceptics sometimes seized a spirit in the middle of a séance and found the medium in a sheet."],
    ["confession", "Margaret Fox's confession", 1888, 2, 7, "expose", "", "She showed her toe-cracking raps on the stage of the New York Academy of Music."],
    ["spiritphone", "Edison's spirit phone", 1920, 9, 1, "survive", "", "Edison told an interviewer he was working on a machine to talk to the dead. None was ever found."],
    ["automatic", "Automatic writing", null, 7, 2, "", "", "Writers in a trance said spirits moved their pens. Tests pointed to the writers' own minds."],
  ]),
  ...P("scriptorium", [
    ["rosetta", "The Rosetta Stone", 1799, 4, 5, "translate", "", "Its decree is written in hieroglyphs, demotic and Greek, which gave Champollion his way in."],
    ["voynich", "The Voynich manuscript", 1420, 8, 1, "seal", "", "Its vellum is carbon-dated to the early 1400s. Nobody has read a word of it."],
    ["champollion", "Champollion reads hieroglyphs", 1822, 3, 6, "translate", "", "He is said to have shouted that he had it, then fainted."],
    ["gutenberg", "The Gutenberg Bible", 1455, 3, 5, "", "", "About 180 copies were printed. 49 are known to survive."],
    ["kells", "The Book of Kells", 800, 6, 4, "finale", "Poison", "Its painters used orpiment, a bright yellow made from an arsenic mineral."],
    ["enigma", "Enigma broken", 1940, 4, 6, "translate", "", "Bletchley Park's bombes searched for each day's Enigma settings."],
    ["linearb", "Linear B read", 1952, 3, 6, "translate", "", "Michael Ventris, an architect, showed that Linear B was an early form of Greek."],
    ["donation", "The Donation of Constantine", 1440, 7, 1, "", "", "Lorenzo Valla proved from its Latin that this imperial gift was a later forgery."],
    ["diaries", "The Hitler Diaries", 1983, 8, 0, "", "", "Stern magazine paid millions for them. Tests found post-war paper and glue within days."],
    ["vinland", "The Vinland Map", 1965, 7, 1, "survive", "", "Yale announced in 2021 that its ink contains titanium compounds from the 1920s or later."],
    ["ossian", "The poems of Ossian", 1760, 7, 1, "survive", "", "James Macpherson said he translated ancient Gaelic epics. He largely wrote them himself."],
    ["phaistos", "The Phaistos Disc", -1700, 6, 2, "seal", "", "Its signs were stamped into clay, an early kind of printing. It is still unread."],
    ["beale", "The Beale ciphers", 1885, 8, 0, "survive", "", "An 1885 pamphlet said they hide buried treasure. One of the three was solved with the Declaration of Independence."],
    ["deadsea", "The Dead Sea Scrolls", 1947, 3, 5, "", "", "Shepherds found the first scrolls in caves at Qumran."],
    ["cuneiform", "Cuneiform on clay", -3200, 4, 5, "translate", "", "Wedge-shaped writing pressed into clay in Mesopotamia, more than 5,000 years ago."],
    ["mary", "Mary, Queen of Scots' cipher", 1586, 5, 4, "opening", "", "Thomas Phelippes decoded her letters, and they were used against her at her trial."],
    ["kryptos", "Kryptos", 1990, 6, 3, "seal", "", "Three of the four messages on the sculpture at CIA headquarters have been solved."],
    ["zimmermann", "The Zimmermann telegram", 1917, 4, 6, "translate", "", "Britain's Room 40 decoded Germany's offer to Mexico, helping bring the USA into the war."],
    ["orpiment", "King's yellow", null, 6, 4, "", "Poison", "Orpiment is an arsenic sulfide. Illuminators prized its colour and handled it with care."],
    ["alexandria", "The Library of Alexandria", -280, 6, 3, "vwonder", "Fire", "Its loss is often blamed on one great fire, but historians think it declined over centuries."],
    ["copper", "The Copper Scroll", 1952, 6, 2, "survive", "", "This Dead Sea scroll, beaten from copper, lists hidden treasure. None has been found."],
    ["kircher", "Kircher reads hieroglyphs", 1652, 7, 1, "", "", "Athanasius Kircher published confident translations of hieroglyphs that were almost all wrong."],
    ["caesar", "Caesar's cipher", -50, 3, 4, "translate", "", "Suetonius wrote that Caesar shifted each letter three places along the alphabet."],
    ["alkindi", "Al-Kindi counts letters", 850, 2, 6, "vproof", "", "He described frequency analysis, the first known way to break substitution ciphers."],
  ]),
  ...P("oracle", [
    ["pythia", "The Pythia at Delphi", -600, 7, 1, "omen", "", "The priestess of Apollo gave prophecies at Delphi for about a thousand years."],
    ["vapours", "The vapours of Delphi", null, 8, 3, "", "Vapours", "Geologists found faults under the temple that may have let out sweet-smelling gas. The idea is still argued over."],
    ["nostradamus", "Nostradamus's prophecies", 1555, 9, 1, "survive", "", "His verses are vague enough that fans match them to events after they happen."],
    ["iching", "The I Ching", null, 4, 6, "omen", "", "Its 64 hexagrams are built from six lines, each broken or unbroken."],
    ["bones", "Shang oracle bones", -1200, 4, 5, "vproof", "", "Questions were carved on bone, which was heated until it cracked. They are China's oldest writing."],
    ["sibyl", "The Sibylline Books", -83, 8, 2, "omen", "", "Rome consulted these books of prophecy in a crisis. They burned in a temple fire in 83 BC."],
    ["tarocchi", "Tarot, the card game", 1440, 4, 6, "", "", "Tarot was played as a card game in Italy for about 300 years before anyone read fortunes with it."],
    ["gebelin", "Court de Gébelin's Egyptian tarot", 1781, 9, 1, "", "", "He claimed tarot held lost Egyptian wisdom. There is no evidence for it."],
    ["dee", "John Dee's black mirror", 1580, 6, 2, "omen", "", "Dee's scrying mirror, polished obsidian from Mexico, is in the British Museum."],
    ["kelley", "Edward Kelley's angels", 1583, 9, 0, "survive", "", "Kelley said angels spoke their language to Dee through a crystal. It is now called Enochian."],
    ["piacenza", "The Liver of Piacenza", -100, 5, 4, "", "", "A bronze Etruscan model of a sheep's liver, marked out for reading omens."],
    ["venus", "The Venus tablet", -1600, 4, 6, "vproof", "", "This Babylonian omen tablet also records real sightings of Venus rising and setting."],
    ["barnum", "The Barnum effect", 1948, 1, 7, "expose", "", "Forer gave students one identical personality reading. They rated it about 4.3 out of 5 for accuracy."],
    ["lenormand", "Mademoiselle Lenormand", 1814, 8, 2, "", "", "A famous Paris fortune-teller. The deck named after her was sold after she died in 1843."],
    ["cassandra", "Cassandra", null, 8, 2, "omen", "", "In Greek myth she saw the future truly but was cursed so that nobody believed her."],
    ["shipton", "Mother Shipton's rhyme", 1862, 9, 1, "survive", "", "Her famous rhyme about the world ending in 1881 was written by Charles Hindley in 1862."],
    ["cardano", "Cardano's royal horoscope", 1552, 3, 4, "", "", "Cardano predicted a long life for the boy king Edward VI, who died the next year."],
    ["dowsing", "Dowsing rods", null, 8, 1, "", "", "In controlled tests, dowsers find hidden water no better than chance."],
    ["maxims", "Know thyself", -500, 3, 5, "vproof", "", "Know thyself was carved at the entrance to Apollo's temple at Delphi."],
    ["sortes", "Opening Virgil at random", null, 5, 5, "omen", "", "People opened Virgil's poems at random and read the line as a prophecy."],
    ["blackcat", "A black cat crosses", null, 6, 6, "", "Omen", "In Britain and Japan a black cat crossing your path is often lucky. In the USA it is often unlucky."],
    ["zener", "Rhine's ESP cards", 1934, 4, 6, "expose", "", "Zener cards had five symbols. Later checks found the high scores came from loose test methods."],
    ["ptolemy", "Ptolemy's two books", 150, 4, 4, "opening", "", "Ptolemy wrote the Almagest on astronomy and the Tetrabiblos on astrology."],
    ["crystal", "The crystal ball", null, 9, 2, "", "Vapours", "Scrying in a ball of rock crystal was a Victorian parlour favourite. Good quartz balls were costly."],
  ]),
];

// Gear: [id, name, slot, schedule, amount, stat, shows, time, safe, hazard, fact]
//   slot: head | chest | hands | charm · schedule: steady | warmup | alternating | countdown | seal
//   stat: "w" | "p" | "hoaxw" (Wonder for your hoaxes only) · time: "" (any) | morning | midday | night
//   safe: hazards it cancels once per show · shows: how many shows it lasts
const G = (house, rows) => rows.map(([id, name, slot, schedule, amount, stat, shows, time, safe, hazard, fact]) => ({ id: `${house.slice(0, 2)}-g-${id}`, house, type: "gear", name, slot, schedule, amount, stat, shows, time, safe: safe ? safe.split(",") : [], hazard, fact }));
export const GEAR = [
  ...G("alchemist", [
    ["goggles", "Safety goggles", "head", "steady", 1, "p", 3, "", "Fire,Fumes", "", "Alchemists worked with bare eyes over open fires. Splashes and fumes took many of them."],
    ["apron", "Leather apron", "chest", "alternating", 3, "w", 3, "", "", "", "Leather aprons kept sparks and acids off the alchemist's clothes."],
    ["balance", "Lavoisier's balance", "hands", "steady", 1, "p", 2, "", "", "", "Lavoisier's balances were among the most precise of their day."],
    ["ring", "Ouroboros ring", "charm", "countdown", 1, "seat", 3, "", "", "", "The snake eating its tail stood for the alchemists' idea that all is one."],
  ]),
  ...G("observatory", [
    ["spectacles", "Smoked spectacles", "head", "warmup", 1, "p", 2, "", "Glare", "", "Smoked glass was the old way to look at the Sun. It isn't safe; proper solar filters are."],
    ["greatcoat", "Observer's greatcoat", "chest", "steady", 1, "p", 3, "", "Cold", "", "Observatory domes are left unheated so that warm air doesn't blur the view."],
    ["telescope", "Brass telescope", "hands", "alternating", 2, "p", 3, "", "", "", "Galileo's best telescope of 1610 magnified about 20 times."],
    ["astrolabe", "Brass astrolabe", "charm", "countdown", 1, "seat", 2, "", "", "", "An astrolabe tells the time from the height of the Sun or a star."],
  ]),
  ...G("parlour", [
    ["veil", "Spirit veil", "head", "steady", 2, "w", 2, "night", "", "", "Mediums often wore veils and dark clothes that disappeared in a dim room."],
    ["cloak", "Medium's cloak", "chest", "steady", 2, "hoaxw", 3, "", "", "Exposure", "Deep pockets and loose sleeves hid trumpets, gauze and reaching rods."],
    ["gloves", "Magician's white gloves", "hands", "alternating", 3, "w", 2, "", "", "", "White gloves made a magician's hands easy to watch, and the eye goes where you want it."],
    ["lamp", "Red séance lamp", "charm", "steady", 1, "p", 3, "", "Panic", "", "Mediums allowed only a dim red light, which hid a great deal."],
  ]),
  ...G("scriptorium", [
    ["stones", "Reading stones", "head", "warmup", 1, "p", 2, "", "", "", "Medieval readers magnified text with polished domes of glass or crystal laid on the page."],
    ["apron", "Scribe's apron", "chest", "steady", 1, "p", 3, "", "Poison,Fire", "", "Scribes kept ink, pigment and candle wax off their habits and their pages."],
    ["quill", "Quill and inkpot", "hands", "alternating", 2, "p", 3, "", "", "", "Goose feathers made most quills. Iron gall ink was mixed from oak galls and iron salts."],
    ["signet", "Signet ring", "charm", "seal", 0, "", 3, "", "", "", "A signet pressed into wax proved who sent a letter, and that nobody had opened it."],
  ]),
  ...G("oracle", [
    ["laurel", "Laurel wreath", "head", "steady", 1, "w", 3, "", "", "", "Laurel was sacred to Apollo, the god of the oracle at Delphi."],
    ["robe", "Priestess's robe", "chest", "steady", 1, "p", 3, "", "Vapours,Omen", "", "The Pythia was an ordinary woman of Delphi, chosen to serve the god."],
    ["mirror", "Scrying mirror", "hands", "alternating", 2, "w", 2, "", "", "", "Scryers looked into mirrors, water or crystal hoping to see visions."],
    ["watch", "Pocket watch", "charm", "countdown", 1, "seat", 2, "night", "", "", "Pocket watches spread in the 1600s, once the spring could keep them going."],
  ]),
];
export const GEAR_SLOTS = [["head", "Head", "🎩"], ["chest", "Chest", "🧥"], ["hands", "Hands", "🧤"], ["charm", "Charm", "📿"]];

// Spells: [id, name, op, value, hazard, text, fact]. op is read by logic.js castSpell.
const S = (house, rows) => rows.map(([id, name, op, value, hazard, text, fact]) => ({ id: `${house.slice(0, 2)}-s-${id}`, house, type: "spell", name, op, value, hazard, text, fact }));
export const SPELLS = [
  ...S("alchemist", [
    ["aquaregia", "Aqua regia", "dissolve", 0, "Fumes", "Dissolve one piece of your opponent's gear", "A mix of nitric and hydrochloric acids, named royal water because it dissolves gold."],
    ["distil", "Distillation", "add", { p: 2 }, "", "+2 Proof to your card below", "Distilling separates a mixture by boiling and cooling; alchemists improved the still."],
    ["calcine", "Calcination", "add", { w: 3 }, "Fire", "+3 Wonder to your card below", "Calcining means heating a substance hard in air until it changes, often to a powder."],
    ["coagula", "Solve et coagula", "allp", 1, "", "+1 Proof to each of your cards this show", "Dissolve and bind together: an alchemists' motto for taking things apart to remake them."],
    ["sand", "Sand bucket", "amulet", 0, "", "Cancel one Accident for you this show", "Sand smothers a chemical fire where water would make some of them worse."],
  ]),
  ...S("observatory", [
    ["starchart", "Star chart", "swapnext", 0, "", "Swap your two face-down cards", "Star charts let navigators and astronomers find their way across the sky."],
    ["ephemeris", "Ephemeris", "next", { p: 2 }, "", "+2 Proof to your next card", "An ephemeris is a table of where the planets will be, worked out in advance."],
    ["meteor", "Shooting star", "add", { w: 3 }, "", "+3 Wonder to your card below", "Shooting stars are grains of dust burning up in the air, most no bigger than sand."],
    ["clear", "Clear skies", "shieldall", 0, "", "Debunks against you fail this show", "Astronomers check the forecast for cloud and the seeing, how steady the air is."],
    ["eclipse", "Eclipse", "eclipse", 0, "", "Wonder and Proof seats swap for this show", "A solar eclipse happens only at new Moon, when the Moon passes in front of the Sun."],
  ]),
  ...S("parlour", [
    ["trumpet", "Spirit trumpet", "add", { w: 3 }, "", "+3 Wonder to your card below (it may become a hoax)", "Mediums' trumpets, light aluminium cones, seemed to float in the dark. Rods and helpers held them."],
    ["quickchange", "Quick change", "quickchange", 0, "", "Put on one piece of gear from your hand right now", "Quick-change artists swap whole costumes in seconds with hidden fastenings."],
    ["lightsout", "Lights out", "nodebunk", 0, "", "No Debunks for anyone this show", "Mediums insisted that light harmed the spirits. It certainly harmed the trick."],
    ["expose", "Exposé", "expose", 0, "", "Expose the opposing card below if it is a hoax", "Magicians such as Houdini and Maskelyne exposed fake mediums by doing their tricks openly."],
    ["smoke", "Smoke and mirrors", "seal", 0, "", "Your card below cannot be Debunked", "Phantasmagoria shows projected ghosts onto smoke so they seemed to float in the air."],
  ]),
  ...S("scriptorium", [
    ["abracadabra", "Abracadabra amulet", "amulet", 0, "", "Cancel one Accident for you this show", "The word first appears in a Roman medical poem by Serenus Sammonicus, written as a shrinking triangle."],
    ["palimpsest", "Palimpsest", "copyw", 0, "", "Your card below copies the opposing card's Wonder, if higher", "A palimpsest is a page scraped and written over. The Archimedes Palimpsest hid his lost work underneath."],
    ["waxseal", "Wax seal", "seal", 1, "", "Your card below cannot be Debunked, and gets +1 Proof", "Broken wax showed at once that a letter had been opened."],
    ["marginalia", "Marginalia", "add", { p: 2 }, "", "+2 Proof to your card below", "Scribes wrote notes and doodles in the margins, from complaints about the cold to cats."],
    ["forged", "Forged letter", "sub", { p: 2 }, "", "-2 Proof to the opposing card below", "Forgers aged ink and paper, but the wrong words for the period often gave them away."],
  ]),
  ...S("oracle", [
    ["lots", "Casting lots", "omen", 0, "", "Omen for your next card, then draw 1 card", "Casting lots, with marked stones, sticks or bones, is one of the oldest ways of asking the gods."],
    ["turn", "Turn the card", "reverse", 0, "", "The day's Event is Reversed for this show", "In tarot reading, a card drawn upside down is read as reversed."],
    ["augury", "Augury", "add", { w: 2 }, "", "+2 Wonder to your card below, +2 more at Night", "Roman augurs read the will of the gods from the flight of birds."],
    ["prophecy", "Self-fulfilling prophecy", "dominate", 0, "", "Take 1 seat if your card below beats the opposing one in both Wonder and Proof", "A prediction that makes itself come true: a term coined by the sociologist Robert K. Merton."],
    ["illomen", "Ill omen", "sub", { w: 2 }, "", "-2 Wonder to the opposing card below", "Roman generals would put off a battle if the sacred chickens would not eat."],
  ]),
];

// Venues: [id, name, seats (5 letters, W = wants Wonder, P = wants Proof), tie House, fact]
export const VENUES = [
  ["ri", "Royal Institution lecture theatre", "WPPPP", "alchemist", "Faraday started the Christmas Lectures for young people there in 1825."],
  ["prague", "Rudolf II's court in Prague", "WWWPP", "alchemist", "Emperor Rudolf II paid alchemists, astrologers and astronomers, Tycho Brahe and Kepler among them."],
  ["greenwich", "Royal Observatory, Greenwich", "WPPPP", "observatory", "It was founded in 1675 to help sailors find their longitude at sea."],
  ["uraniborg", "Uraniborg", "WWPPP", "observatory", "Tycho built his island observatory on Hven in the 1570s, before telescopes existed."],
  ["egyptian", "The Egyptian Hall, Piccadilly", "WWWPP", "parlour", "Maskelyne and Cooke performed magic there from 1873."],
  ["lilydale", "Lily Dale, New York", "WWWWP", "parlour", "A spiritualist community since 1879, where mediums still give readings."],
  ["bodleian", "The Bodleian Library", "WPPPP", "scriptorium", "New readers still promise not to bring fire or flame into the library."],
  ["bletchley", "Bletchley Park", "WWWPP", "scriptorium", "By 1945 about 9,000 people worked there, most of them women."],
  ["delphi", "The Temple of Apollo, Delphi", "WWWPP", "oracle", "People came from across the Greek world to put questions to the Pythia."],
  ["fair", "A travelling fair", "WWWWP", "oracle", "Fairs sold fortunes, curiosities and scientific marvels side by side."],
].map(([id, name, seats, tie, fact]) => ({ id, name, seats: seats.split(""), tie, fact }));

export const ALL_CARDS = [...PERFORMERS, ...GEAR, ...SPELLS];
export const BY_ID = Object.fromEntries(ALL_CARDS.map((c) => [c.id, c]));
export const VENUE = Object.fromEntries(VENUES.map((v) => [v.id, v]));

/** The two 20-card decks for a House: 12 performers + its 4 gear + 4 of its 5 Spells. */
export function houseDeck(house, which = "starter") {
  const perf = PERFORMERS.filter((c) => c.house === house), gear = GEAR.filter((c) => c.house === house), sp = SPELLS.filter((c) => c.house === house);
  const pick = which === "advanced" ? perf.filter((_, i) => i % 2) : which === "master" ? masterPick(perf) : perf.filter((_, i) => !(i % 2));
  return [...pick, ...gear, ...(which === "advanced" ? sp.slice(1, 5) : sp.slice(0, 4))].map((c) => c.id);
}
// The master deck: the 12 performers with the most points, hoaxes and honest cards mixed (used by hosts at level 3).
function masterPick(perf) { return [...perf].sort((a, b) => (b.w + b.p + (b.trick ? 1 : 0)) - (a.w + a.p + (a.trick ? 1 : 0))).slice(0, 12); }
export const DECKS = [["starter", "Starter deck"], ["advanced", "Second deck"]];
