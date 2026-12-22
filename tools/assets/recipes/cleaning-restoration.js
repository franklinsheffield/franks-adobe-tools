"use strict";
const { P, X, fillet, rect, ring, curve, shrink, skin, lathe, slab, rbox, cyl, donut, sweep, rod, plate, lift, place } = require("../kit.js");
const lying = (m) => X.transform(m, [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0]);   // turn a front-facing plate to face the side

module.exports = {
  industry: "cleaning-restoration",
  assets: {
    "spray-bottle": { name: "Trigger spray bottle", vibes: ["swiss", "playful"], tags: ["cleaner", "spray", "bottle", "disinfect", "housekeeping", "supplies"],
      build(k) {
        const wall = fillet([[0.043, 0.118], [0.0315, 0.150], [0.036, 0.172], [0.0165, 0.206], [0.0145, 0.222]], [0.02, 0.018, 0.016, 0.02, 0], { open: true, seg: 7 });   // a thin shell, so what is inside shows through
        k.add("glass", lathe([...fillet([[0, 0], [0.043, 0], [0.043, 0.112]], [0, 0.009, 0], { open: true, seg: 7 }), ...wall, ...wall.slice().reverse().map(([r, y]) => [r - 0.0014, y]), ...fillet([[0.0416, 0.112], [0.0416, 0.0014], [0, 0.0014]], [0, 0.008, 0], { open: true, seg: 7 })], 56));
        k.add("fill", place(lathe(fillet([[0, 0.002], [0.0409, 0.002], [0.0409, 0.112], [0, 0.112]], [0, 0.008, 0.002, 0], { open: true }), 56), {}));
        k.add("paper", lathe([[0.0428, 0.03], [0.0436, 0.03], [0.0436, 0.098], [0.0428, 0.098]], 56, { loop: true }));
        k.add("alt", lathe([[0.0432, 0.036], [0.0441, 0.036], [0.0441, 0.052], [0.0432, 0.052]], 56, { loop: true }));
        const drop = fillet([[0, 0.024], [-0.0085, 0.008], [-0.006, -0.002], [0.006, -0.002], [0.0085, 0.008]], [0.0005, 0.008, 0.007, 0.007, 0.008]).reverse(); k.add("accent", plate(drop.reverse(), 0.004, 0.001), { at: [0, 0.063, 0.0427] });
        k.add("paper", sweep([[0, 0.01, 0], [0, 0.22, 0]], 0.0024, { sides: 10 }));
        k.add("body", lathe(fillet([[0, 0.207], [0.0205, 0.207], [0.0205, 0.226], [0.012, 0.234], [0, 0.234]], [0, 0.0015, 0.003, 0.002, 0], { open: true }), 40)); for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * Math.PI; k.add("body", rbox(0.0022, 0.015, 0.0022, 0.0008), { at: [0.0203 * Math.cos(a), 0.2085, 0.0203 * Math.sin(a)] }); }
        const head = fillet([[-0.030, 0.234], [-0.012, 0.229], [0.013, 0.229], [0.016, 0.246], [0.040, 0.251], [0.040, 0.268], [0.018, 0.274], [-0.026, 0.272], [-0.038, 0.262]], [0.006, 0.004, 0.004, 0.006, 0.002, 0.003, 0.006, 0.008, 0.007], { seg: 6 });
        k.add("body", plate(head, 0.024, 0.006, 5));
        k.add("accent", cyl(0.0095, 0.012, 0.002, 6), { at: [0.039, 0.2595, 0], turn: [0, 0, -90] }); k.add("dark", cyl(0.0028, 0.002, 0.0004, 20), { at: [0.0505, 0.2595, 0], turn: [0, 0, -90] });
        const lever = [[0.0175, 0.25], [0.026, 0.25], [0.0295, 0.232], [0.029, 0.214], [0.0365, 0.198], [0.032, 0.195], [0.0235, 0.211], [0.0225, 0.231]].reverse();
        k.add("accent", plate(fillet(lever, 0.003), 0.013, 0.003));
      } },
    "mop-bucket": { name: "Mop bucket with wringer", vibes: ["industrial", "playful"], tags: ["mop", "bucket", "janitor", "wringer", "floor", "cleaning"],
      build(k) {
        const at = (w, d, r, y) => rect(w, d, r, 6).map(([a, b]) => [a, y, -b]);
        const tub = skin([at(0.40, 0.25, 0.05, 0.075), at(0.43, 0.275, 0.06, 0.09), at(0.50, 0.335, 0.07, 0.40), at(0.53, 0.365, 0.08, 0.405), at(0.53, 0.365, 0.08, 0.425), at(0.485, 0.32, 0.065, 0.425), at(0.42, 0.262, 0.055, 0.10), at(0.39, 0.23, 0.05, 0.095)]);
        k.add("body", tub, { smooth: 50 }); k.add("fill", slab(rect(0.468, 0.302, 0.06, 6), 0.008, 0.002), { at: [0, 0.30, 0] });
        k.add("alt", skin([at(0.462, 0.302, 0.066, 0.20), at(0.476, 0.314, 0.068, 0.20), at(0.487, 0.324, 0.07, 0.26), at(0.473, 0.312, 0.068, 0.26)], { loop: true, caps: false }), { smooth: 50 });
        for (const x of [-0.17, 0.17]) for (const z of [-0.1, 0.1]) k.group((g) => { g.add("metal", rbox(0.036, 0.012, 0.036, 0.006), { at: [0, 0.066, 0] }); g.add("metal", rod([0, 0.045, 0], [0, 0.07, 0], 0.007)); for (const s of [-1, 1]) g.add("metal", rbox(0.004, 0.04, 0.022, 0.0015), { at: [s * 0.014, 0.024, 0.008] }); g.add("dark", cyl(0.028, 0.022, 0.004, 32), { at: [0.011, 0.028, 0.012], turn: [0, 0, 90] }); g.add("metal", cyl(0.006, 0.034, 0.001, 16), { at: [0.017, 0.028, 0.012], turn: [0, 0, 90] }); }, { at: [x, 0, z], turn: [0, x * z > 0 ? 25 : -20, 0] });
        // the wringer sits over one end
        k.group((g) => { const w = (a, d, y, r) => rect(a, d, r || 0.02, 5).map(([p, q]) => [p, y, -q]);
          g.add("accent", skin([w(0.19, 0.24, 0.40), w(0.22, 0.29, 0.56), w(0.235, 0.305, 0.565), w(0.235, 0.305, 0.58), w(0.205, 0.275, 0.58), w(0.172, 0.222, 0.415)]), { smooth: 50 });
          for (let i = 0; i < 5; i++) for (const s of [-1, 1]) g.add("dark", rbox(0.012, 0.075, 0.003, 0.0012), { at: [-0.07 + i * 0.035, 0.45, s * 0.139], turn: [s * 8.5, 0, 0] });
          g.add("metal", rod([0, 0.545, 0.15], [0, 0.545, 0.185], 0.011)); g.add("metal", sweep(curve([[0, 0.545, 0.178], [0.02, 0.62, 0.178], [0.05, 0.74, 0.178], [0.055, 0.80, 0.178]], 6), 0.0085)); g.add("dark", sweep([[0.053, 0.775, 0.178], [0.06, 0.87, 0.178]], 0.0135));
        }, { at: [-0.13, 0, 0] });
        // the mop leans in the tub
        k.group((g) => { g.add("paper", rod([0, 0.04, 0], [0, 1.16, 0], 0.0125, { sides: 18 })); g.add("dark", sweep([[0, 1.05, 0], [0, 1.2, 0]], 0.0155, { sides: 18 })); g.add("alt", lathe(fillet([[0, -0.01], [0.042, -0.01], [0.036, 0.03], [0.017, 0.05], [0.0155, 0.10], [0, 0.10]], [0, 0.004, 0.01, 0.01, 0.002, 0], { open: true }), 32));
          for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = 0.012 + 0.026 * Math.sqrt((i + 0.5) / 26), out = r * 2.1; g.add("pad", sweep(curve([[r * Math.cos(a), 0, r * Math.sin(a)], [out * Math.cos(a), -0.07, out * Math.sin(a)], [out * 1.12 * Math.cos(a + 0.2), -0.15, out * 1.12 * Math.sin(a + 0.2)], [out * 0.95 * Math.cos(a + 0.4), -0.215, out * 0.95 * Math.sin(a + 0.4)]], 4), 0.0088, { sides: 7 })); }
        }, { at: [0.12, 0.335, 0.0], turn: [6, 0, -13] });
      } },
    "air-mover": { name: "Restoration air mover", vibes: ["industrial", "techy"], tags: ["fan", "blower", "water damage", "drying", "flood", "restoration"],
      build(k) {
        const spiral = Array.from({ length: 41 }, (_, i) => { const t = i / 40, a = (-90 + 285 * t) * Math.PI / 180, r = 0.225 - 0.055 * t; return [r * Math.cos(a), 0.25 + r * Math.sin(a)]; });   // the snail: from under the drum round to the mouth
        const shape = [[-0.01, 0.025], ...spiral.slice(1, -1), [-0.21, 0.19], [-0.37, 0.165], [-0.37, 0.025]], outline = shape;
        const drum = plate(fillet(outline, outline.map((_, i) => (i === 0 || i > 39 ? 0.012 : 0)), { seg: 4 }), 0.33, 0.03, 5);
        let shell = k.cut(drum, lift(plate(rect(0.2, 0.108, 0.012), 0.285, 0), 0.0955, -0.33, 0)); const hole = lift(plate(ring(0.118, 56), 0.5, 0), 0.25, 0.012, 0), core = lift(plate(ring(0.128, 56), 0.27, 0), 0.25, 0.012, 0); shell = k.cut(shell, hole, core);
        k.add("body", shell, { smooth: 32 });
        k.add("dark", lift(plate(ring(0.05, 40), 0.24, 0.01), 0.25, 0.012, 0)); for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * Math.PI; k.add("dark", rbox(0.004, 0.036, 0.24, 0.0015), { at: [0.012 + 0.088 * Math.cos(a), 0.25 + 0.088 * Math.sin(a), 0].map((v, j) => (j === 1 ? v - 0.018 : v)), turn: [0, 0, a * 180 / Math.PI + 60] }); }
        for (const s of [-1, 1]) { k.add("accent", donut(0.123, 0.0085, 56, 12), { at: [0.012, 0.25, s * 0.165], turn: [90, 0, 0] }); for (const r of [0.032, 0.056, 0.08, 0.102]) k.add("metal", donut(r, 0.0021, 44, 8), { at: [0.012, 0.25, s * 0.168], turn: [90, 0, 0] }); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI; k.add("metal", rod([0.012 + 0.12 * Math.cos(a), 0.25 + 0.12 * Math.sin(a), s * 0.165], [0.012 - 0.12 * Math.cos(a), 0.25 - 0.12 * Math.sin(a), s * 0.165], 0.0022, { sides: 8 })); } k.add("alt", cyl(0.023, 0.007, 0.002, 32), { at: [0.012, 0.25, s * 0.168 + (s < 0 ? -0.007 : 0)], turn: [90, 0, 0] }); }
        for (let i = -2; i <= 2; i++) k.add("metal", rod([-0.366, 0.042, i * 0.047], [-0.366, 0.149, i * 0.047], 0.0025, { sides: 8 })); for (const y of [0.075, 0.115]) k.add("metal", rod([-0.366, y, -0.142], [-0.366, y, 0.142], 0.0025, { sides: 8 }));
        k.add("dark", sweep(curve([[-0.075, 0.452, 0], [-0.07, 0.505, 0], [-0.04, 0.525, 0], [0.05, 0.525, 0], [0.08, 0.505, 0], [0.085, 0.45, 0]], 6), 0.0135)); k.add("accent", rbox(0.11, 0.012, 0.09, 0.01), { at: [0.195, 0.33, 0], turn: [0, 0, -65] });
        k.add("dark", cyl(0.018, 0.016, 0.003, 28), { at: [0.206, 0.348, 0.018], turn: [0, 0, -65] }); k.add("glow", cyl(0.006, 0.012, 0.002, 18), { at: [0.206, 0.348, -0.022], turn: [0, 0, -65] });
        for (const x of [-0.28, 0.12]) for (const z of [-0.12, 0.12]) k.add("dark", cyl(0.02, 0.03, 0.004, 24), { at: [x, 0, z] });
      } },
    "wet-floor-sign": { name: "Folding floor sign", vibes: ["swiss", "industrial"], tags: ["caution", "wet floor", "slip", "safety", "janitor", "sign"],
      build(k) {
        const board = fillet([[-0.15, 0], [-0.105, 0], [-0.085, 0.045], [0.085, 0.045], [0.105, 0], [0.15, 0], [0.098, 0.62], [-0.098, 0.62]], [0.012, 0.01, 0.02, 0.02, 0.01, 0.012, 0.03, 0.03], { seg: 6 });
        for (const s of [1, -1]) k.group((g) => {
          g.add("accent", k.cut(plate(board, 0.012, 0.003), lift(plate(rect(0.085, 0.024, 0.0115, 6), 0.1, 0), 0.588)));
          g.add("dark", k.cut(plate(fillet([[-0.105, 0.15], [0.105, 0.15], [0, 0.345]], 0.018), 0.017, 0.002), lift(plate(fillet([[-0.078, 0.166], [0.078, 0.166], [0, 0.311]], 0.01), 0.1, 0), 0)));
          g.add("dark", plate(fillet([[-0.0085, 0.215], [-0.0055, 0.205], [0.0055, 0.205], [0.0085, 0.215], [0.0105, 0.268], [-0.0105, 0.268]], 0.003), 0.017, 0.002)); g.add("dark", cyl(0.0085, 0.017, 0.002, 24), { at: [0, 0.187, -0.0085], turn: [90, 0, 0] });
          for (const [y, w] of [[0.49, 0.13], [0.44, 0.16], [0.395, 0.1]]) g.add("dark", plate(rect(w, y > 0.45 ? 0.034 : 0.018, 0.006), 0.016, 0.002), { at: [0, y, 0] });
          for (const x of [-0.128, 0.128]) g.add("dark", rbox(0.04, 0.008, 0.02, 0.004), { at: [x, -0.004, 0] });
        }, { at: [0, 0.006, s * 0.13], turn: [-11.5, s > 0 ? 0 : 180, 0] });
        k.add("dark", rod([-0.085, 0.622, 0], [0.085, 0.622, 0], 0.0085)); 
        for (const x of [-0.125, 0.125]) k.add("metal", rod([x, 0.2, -0.09], [x, 0.2, 0.09], 0.003, { sides: 10 }));
      } },
  },
};
