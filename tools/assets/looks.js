"use strict";
// A look gives every material slot a finish. "natural" is the everyday version; the others follow the vibe palettes of the web library.
// Finish: col, met (metal), rough, coat (lacquer), sheen (cloth), glass + ior, glow. set: the room it is photographed in.
const g = (col, more) => Object.assign({ col, rough: 0, glass: 1, ior: 1.45 }, more);
const LOOKS = {
  natural: { name: "Natural",
    body: { col: "#F1EFEA", rough: 0.34, coat: 0.35 }, alt: { col: "#2F6F8F", rough: 0.4, coat: 0.2 }, accent: { col: "#E2653B", rough: 0.38, coat: 0.3 }, metal: { col: "#C9CCD1", met: 1, rough: 0.24 }, dark: { col: "#22262B", rough: 0.55 },
    glass: g("#F2FAFC"), fill: { col: "#B9C4C9", rough: 0.5 }, paper: { col: "#FBFAF6", rough: 0.85 }, pad: { col: "#4C7F88", rough: 0.62, sheen: 0.3 }, glow: { col: "#FFE3B0", rough: 0.5, glow: 1.4 },
    set: { floor: "#EADCC4", sky: "Noon", key: "#FFF4E6", rim: "#DCEBFF" } },
  y2k: { name: "Y2K",
    body: { col: "#B8C2FF", rough: 0.12, coat: 1 }, alt: { col: "#E4E8F2", met: 1, rough: 0.08 }, accent: { col: "#FF4FD8", rough: 0.12, coat: 1 }, metal: { col: "#EEF1FA", met: 1, rough: 0.05 }, dark: { col: "#1D1A3A", rough: 0.2, coat: 0.8 },
    glass: g("#BDF6FF"), fill: { col: "#C59BFF", rough: 0.15, coat: 0.8 }, paper: { col: "#FFFFFF", rough: 0.4 }, pad: { col: "#FF9BE6", rough: 0.2, coat: 0.7 }, glow: { col: "#7CF7FF", rough: 0.4, glow: 2 },
    set: { floor: "#D9DEF5", sky: "Noon", key: "#FFFFFF", rim: "#FF9BE6" } },
  maximalist: { name: "Maximalist",
    body: { col: "#1B2CC1", rough: 0.25, coat: 0.8 }, alt: { col: "#FF3D7F", rough: 0.28, coat: 0.7 }, accent: { col: "#FFD400", rough: 0.3, coat: 0.6 }, metal: { col: "#FFC04D", met: 1, rough: 0.2 }, dark: { col: "#3A1457", rough: 0.4, coat: 0.4 },
    glass: g("#7FF0DF"), fill: { col: "#9B5DE5", rough: 0.35 }, paper: { col: "#FFF8E7", rough: 0.75 }, pad: { col: "#00C2A8", rough: 0.6, sheen: 0.6 }, glow: { col: "#FF8A3D", rough: 0.4, glow: 2 },
    set: { floor: "#FF7A59", sky: "Noon", key: "#FFF3DC", rim: "#FFD400" } },
  ethereal: { name: "Ethereal",
    body: { col: "#FBF7FF", rough: 0.42, coat: 0.5, sheen: 0.4 }, alt: { col: "#CDBDFF", rough: 0.4, coat: 0.4 }, accent: { col: "#F3B8C9", rough: 0.4, coat: 0.4 }, metal: { col: "#F0E3EC", met: 1, rough: 0.3 }, dark: { col: "#8F88A8", rough: 0.55 },
    glass: g("#F3EDFF", { rough: 0.22 }), fill: { col: "#A7D8DE", rough: 0.4 }, paper: { col: "#FFFFFF", rough: 0.8 }, pad: { col: "#EFE4FF", rough: 0.75, sheen: 0.9 }, glow: { col: "#E3C6FF", rough: 0.5, glow: 1.6 },
    set: { floor: "#E9E2F6", sky: "Dawn", key: "#FFF0F4", rim: "#CDBDFF" } },
  vaporwave: { name: "Vaporwave",
    body: { col: "#FFB8E4", rough: 0.3, coat: 0.6 }, alt: { col: "#01CDFE", rough: 0.28, coat: 0.6 }, accent: { col: "#B967FF", rough: 0.28, coat: 0.6 }, metal: { col: "#E9B7FF", met: 1, rough: 0.12 }, dark: { col: "#38204F", rough: 0.4, coat: 0.3 },
    glass: g("#9BE9FF"), fill: { col: "#8795E8", rough: 0.35 }, paper: { col: "#FFF1FB", rough: 0.7 }, pad: { col: "#05E896", rough: 0.55, sheen: 0.4 }, glow: { col: "#FF71CE", rough: 0.4, glow: 2.4 },
    set: { floor: "#7A4FB5", sky: "Dusk", key: "#FFD0EE", rim: "#01CDFE" } },
  "art-deco": { name: "Art deco",
    body: { col: "#111114", rough: 0.12, coat: 1 }, alt: { col: "#1F5F5B", rough: 0.2, coat: 0.9 }, accent: { col: "#E0B34A", met: 1, rough: 0.22 }, metal: { col: "#E3B95A", met: 1, rough: 0.16 }, dark: { col: "#26262C", rough: 0.4 },
    glass: g("#F6E7BE"), fill: { col: "#7A1F2B", rough: 0.3, coat: 0.6 }, paper: { col: "#F4ECD8", rough: 0.75 }, pad: { col: "#1F5F5B", rough: 0.8, sheen: 1 }, glow: { col: "#FFD68A", rough: 0.4, glow: 1.8 },
    set: { floor: "#C9B994", sky: "Noon", key: "#FFEBC4", rim: "#FFE3A6" } },
  swiss: { name: "Swiss",
    body: { col: "#F6F6F6", rough: 0.6 }, alt: { col: "#111111", rough: 0.5 }, accent: { col: "#E30613", rough: 0.5 }, metal: { col: "#B9BBBE", met: 1, rough: 0.38 }, dark: { col: "#1A1A1A", rough: 0.6 },
    glass: g("#FFFFFF"), fill: { col: "#8A8A8A", rough: 0.6 }, paper: { col: "#FFFFFF", rough: 0.85 }, pad: { col: "#E30613", rough: 0.7 }, glow: { col: "#FFFFFF", rough: 0.5, glow: 1.2 },
    set: { floor: "#E8E8E8", sky: "Noon", key: "#FFFFFF", rim: "#FFFFFF" } },
};
module.exports = { LOOKS, THIN: ["y2k", "maximalist", "ethereal", "vaporwave", "art-deco", "swiss"] };
