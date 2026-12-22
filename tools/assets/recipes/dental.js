"use strict";
const { P, fillet, rect, ring, curve, skin, lathe, slab, rbox, cyl, ball, donut, sweep, rod, pad, plate } = require("../kit.js");

module.exports = {
  industry: "dental",
  assets: {
    // a dark tooth looks decayed, so it stays pale in the vibes with a dark main colour
    "tooth": { name: "Molar", inVibe: { "art-deco": { body: { col: "#FBF3DF", rough: 0.12, coat: 1 } }, maximalist: { body: { col: "#FFF8E7", rough: 0.14, coat: 1 } } }, vibes: ["ethereal", "kawaii"], tags: ["tooth", "molar", "teeth", "smile", "whitening", "clinic"],
      build(k) {
        let m = P.box(0.8, 0.62, 0.72); 
        m = P.subdivide(m, { levels: 1, smooth: false }).mesh; m = P.subdivide(m, { levels: 1, smooth: false }).mesh;
        const pts = (fn) => m.v.map((_, i) => i).filter((i) => fn(m.v[i])), near = (a, b) => Math.abs(a - b) < 1e-6;
        m = P.movePoints(m, pts((p) => near(p[1], 0.31)), (p) => { const cx = near(Math.abs(p[0]), 0.2), cz = near(Math.abs(p[2]), 0.18), mid = near(p[0], 0) || near(p[2], 0); return [p[0] * (cx ? 1.1 : 1), p[1] + (cx && cz ? 0.17 : mid && Math.abs(p[0]) < 0.3 && Math.abs(p[2]) < 0.3 ? -0.05 : 0.02), p[2] * (cz ? 1.1 : 1)]; }).mesh;   // four cusps and the groove between them
        m = P.movePoints(m, pts((p) => near(p[1], -0.31)), (p) => [p[0] * 0.8, p[1], p[2] * 0.8]).mesh;
        for (const s of [-1, 1]) { let sel = P.faceNormals(m).map((n, i) => i).filter((i) => P.faceNormals(m)[i][1] < -0.9 && P.faceCentre(m, i)[0] * s > 0.17 && P.faceCentre(m, i)[1] > -0.32);
          for (const [d, sh, dx] of [[0.26, 0.86, 0.02], [0.26, 0.74, 0.0], [0.2, 0.5, -0.05]]) { const r = P.extrude(m, sel, { distance: d }); m = r.mesh; sel = r.faces; const q = new Set(sel.flatMap((f) => m.f[f].v)), c = [...q].reduce((a, i) => [a[0] + m.v[i][0] / q.size, 0, a[2] + m.v[i][2] / q.size], [0, 0, 0]); m = P.movePoints(m, [...q], (p) => [c[0] + (p[0] - c[0]) * sh + dx * s, p[1], c[2] + (p[2] - c[2]) * sh]).mesh; } }
        k.add("body", P.subdivide(m, { levels: 3 }).mesh, { size: 0.022, smooth: 80 });
      }, look: { body: { col: "#FAF8F2", rough: 0.16, coat: 0.9 }, accent: { col: "#58B7C9", rough: 0.2, coat: 0.6 } } },
    "dental-chair": { name: "Dental chair with lamp", vibes: ["futuristic", "swiss"], tags: ["dentist", "chair", "operatory", "exam", "patient", "clinic"],
      build(k) {
        k.add("body", slab(rect(0.62, 0.9, 0.16, 8), 0.05, [0.006, 0.02], 4), { at: [0, 0, 0.05] }); k.add("dark", slab(rect(0.24, 0.36, 0.05), 0.28, 0.01), { at: [0, 0.05, 0.05] }); k.add("body", slab(rect(0.3, 0.46, 0.08, 7), 0.17, 0.02, 4), { at: [0, 0.21, 0.05] }); k.add("body", slab(rect(0.4, 0.95, 0.09, 6), 0.06, 0.022, 4), { at: [0, 0.38, 0.12] });
        k.add("pad", pad(0.56, 0.11, 0.56, 0.09), { at: [0, 0.44, 0.04] }); k.add("pad", pad(0.5, 0.1, 0.72, 0.12), { at: [0, 0.405, 0.63], turn: [9, 0, 0] });
        k.group((g) => { g.add("body", slab(rect(0.36, 0.74, 0.12, 7), 0.05, 0.02, 4), { at: [0, -0.03, -0.36] }); g.add("pad", pad(0.55, 0.11, 0.74, 0.14), { at: [0, 0.01, -0.36] }); g.add("metal", rod([-0.04, 0.02, -0.72], [-0.04, 0.02, -0.86], 0.008)); g.add("metal", rod([0.04, 0.02, -0.72], [0.04, 0.02, -0.86], 0.008)); g.add("pad", pad(0.3, 0.09, 0.2, 0.07), { at: [0, 0.03, -0.88] }); }, { at: [0, 0.46, -0.2], turn: [32, 0, 0] });
        for (const s of [-1, 1]) { k.add("metal", sweep(curve([[s * 0.24, 0.43, 0.06], [s * 0.345, 0.45, 0.04], [s * 0.35, 0.58, 0.0], [s * 0.35, 0.645, -0.02]], 5), 0.013)); k.add("dark", pad(0.075, 0.045, 0.34, 0.034), { at: [s * 0.35, 0.645, 0.02] }); }
        k.add("body", slab(rect(0.17, 0.2, 0.05, 6), 0.66, 0.02, 4), { at: [-0.5, 0, -0.32] }); k.add("body", rbox(0.36, 0.05, 0.12, 0.03), { at: [-0.34, 0.09, -0.3] });
        k.add("glass", lathe(fillet([[0.02, 0], [0.09, 0.01], [0.115, 0.05], [0.108, 0.052], [0.084, 0.018], [0.02, 0.008]], 0.004), 40, { loop: true }), { at: [-0.5, 0.67, -0.29] }); k.add("metal", sweep(curve([[-0.56, 0.65, -0.37], [-0.56, 0.80, -0.37], [-0.54, 0.825, -0.35], [-0.51, 0.81, -0.31]], 5), 0.007));
        k.add("body", sweep(curve([[-0.5, 0.6, -0.39], [-0.5, 1.35, -0.4], [-0.49, 1.6, -0.38], [-0.40, 1.72, -0.28]], 7), 0.021)); k.add("dark", ball(0.034), { at: [-0.395, 1.72, -0.275] }); k.add("body", sweep([[-0.395, 1.72, -0.275], [0.02, 1.6, 0.06]], 0.016)); k.add("dark", ball(0.028), { at: [0.02, 1.6, 0.06] }); k.add("body", sweep([[0.02, 1.6, 0.06], [0.03, 1.5, 0.09]], 0.012));
        k.group((g) => { g.add("body", slab(rect(0.3, 0.15, 0.06, 7), 0.055, 0.02, 4)); for (const x of [-0.085, 0, 0.085]) { g.add("glow", cyl(0.032, 0.006, 0.0015, 32), { at: [x, -0.004, 0] }); g.add("metal", donut(0.034, 0.003, 36, 8), { at: [x, 0.0, 0] }); } for (const s of [-1, 1]) g.add("metal", sweep(curve([[s * 0.145, 0.03, 0.03], [s * 0.185, 0.03, 0.035], [s * 0.19, 0.0, 0.05], [s * 0.19, -0.06, 0.05]], 4), 0.007)); }, { at: [0.03, 1.44, 0.1], turn: [22, 0, 0] });
        // the instrument tray on its arm
        k.add("body", sweep(curve([[-0.45, 0.55, -0.25], [-0.62, 0.72, 0.1], [-0.52, 0.86, 0.42], [-0.36, 0.88, 0.5]], 6), 0.017)); k.add("body", slab(rect(0.4, 0.26, 0.04, 6), 0.045, 0.012, 4), { at: [-0.24, 0.87, 0.52] }); k.add("metal", slab(rect(0.35, 0.13, 0.015), 0.006, 0.002), { at: [-0.24, 0.915, 0.49] });
        for (let i = 0; i < 4; i++) { const x = -0.37 + i * 0.087; k.add("dark", rbox(0.035, 0.03, 0.03, 0.008), { at: [x, 0.89, 0.645] }); k.add("metal", sweep([[x, 0.93, 0.655], [x, 0.85, 0.675]], 0.008)); k.add(i % 2 ? "alt" : "accent", sweep([[x, 0.93, 0.655], [x, 0.985, 0.640]], 0.0095)); k.add("dark", sweep(curve([[x, 0.85, 0.675], [x, 0.70, 0.67], [x + 0.01, 0.68, 0.58], [x + 0.005, 0.80, 0.54], [x, 0.875, 0.55]], 6), 0.004, { sides: 8 })); }
      } },
    "toothbrush-cup": { name: "Toothbrush and rinse cup", vibes: ["ethereal", "playful"], tags: ["toothbrush", "brushing", "hygiene", "bathroom", "cup", "toothpaste"],
      build(k) {
        k.add("glass", lathe(fillet([[0, 0], [0.031, 0], [0.037, 0.098], [0.0345, 0.098], [0.0285, 0.008], [0, 0.008]], [0, 0.004, 0.0012, 0.0012, 0.003, 0], { open: true }), 56));
        // a coloured lip and foot, so the clear cup still reads on a pale background
        k.add("alt", lathe(fillet([[0.0338, 0.0955], [0.0382, 0.0955], [0.0382, 0.1005], [0.0338, 0.1005]], 0.0016), 56, { loop: true })); k.add("alt", lathe(fillet([[0, 0], [0.0325, 0], [0.0338, 0.0088], [0, 0.0088]], [0, 0.0015, 0.0015, 0]), 56));
        const brush = (g, col) => { g.add(col, sweep(curve([[0, 0, 0], [0, 0.03, 0.0015], [0, 0.075, 0], [0, 0.112, -0.001], [0, 0.128, 0.0006], [0, 0.152, 0.0006]], 8), ring(0.0042, 16, 0.0056), { size: (t) => (t < 0.55 ? 1 : t < 0.8 ? 1 - (t - 0.55) * 1.7 : 0.6), up: [0, 0, 1] })); g.add(col, plate(rect(0.0125, 0.029, 0.006, 6), 0.005, 0.0018), { at: [0, 0.163, 0.0008] }); g.add("body", sweep([[0, 0.022, 0.0045], [0, 0.07, 0.0038]], ring(0.0024, 12), { sides: 12 }));
          for (let r = 0; r < 7; r++) for (let c = 0; c < 3; c++) g.add((r + c) % 3 === 0 ? "alt" : "paper", cyl(0.00155, 0.0105, 0.0004, 9), { at: [(c - 1) * 0.0036, 0.1525 + r * 0.0035, 0.003], turn: [90, 0, 0] }); };
        k.group((g) => brush(g, "accent"), { at: [-0.012, 0.0095, 0.004], turn: [-6, 24, 10] }); k.group((g) => brush(g, "pad"), { at: [0.013, 0.0095, -0.004], turn: [-5, -28, -11] });
        // a flat-lying tube of paste
        k.group((g) => { const n = 28, sec = (w, h, x) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return [x, h + h * Math.sin(a), -w * Math.cos(a)]; }); g.add("body", skin([sec(0.0215, 0.0012, -0.062), sec(0.0215, 0.0014, -0.054), sec(0.0205, 0.006, -0.028), sec(0.0185, 0.011, 0.01), sec(0.0165, 0.0142, 0.042), sec(0.0155, 0.0148, 0.047), sec(0.008, 0.008, 0.052).map(([x, y, z]) => [x, y + 0.0066, z])]), { smooth: 50 }); g.add("alt", skin([sec(0.0208, 0.0066, -0.026).map(([x, y, z]) => [x, y, z * 1.012]), sec(0.0191, 0.0112, 0.004).map(([x, y, z]) => [x, y, z * 1.012])]), { smooth: 50 }); g.add("accent", cyl(0.0092, 0.018, 0.0015, 24), { at: [0.051, 0.0146, 0], turn: [0, 0, -90] }); }, { at: [0.012, 0, 0.062], turn: [0, 14, 0] });
      } },
    "instrument-tray": { name: "Instrument tray with mirror and probe", vibes: ["swiss", "luxe-minimal"], tags: ["mirror", "probe", "scaler", "instruments", "checkup", "sterile"],
      build(k) {
        const at = (w, d, r, y) => rect(w, d, r, 6).map(([a, b]) => [a, y, -b]); k.add("metal", skin([at(0.236, 0.136, 0.014, 0), at(0.25, 0.15, 0.018, 0.012), at(0.262, 0.162, 0.022, 0.0125), at(0.262, 0.162, 0.022, 0.014), at(0.248, 0.148, 0.017, 0.014), at(0.234, 0.134, 0.013, 0.0016)]), { smooth: 40 });
        k.add("pad", slab(rect(0.226, 0.126, 0.01), 0.0016, 0.0005), { at: [0, 0.0014, 0] });
        const tool = (g, col, tip) => { g.add("metal", lathe(fillet([[0, -0.058], [0.0024, -0.058], [0.0036, -0.045], [0.0036, 0.045], [0.0024, 0.058], [0, 0.058]], [0, 0.0005, 0.004, 0.004, 0.0005, 0], { open: true }), 20)); for (const y of [-0.032, -0.026, -0.02, 0.02, 0.026, 0.032]) g.add(col, donut(0.0036, 0.0011, 22, 8), { at: [0, y, 0] }); tip(g); };
        k.group((g) => tool(g, "alt", (h) => { h.add("metal", sweep(curve([[0, 0.057, 0], [0, 0.071, -0.0005], [0, 0.078, -0.003]], 5), 0.0011, { sides: 10 })); h.add("metal", lathe(fillet([[0, 0], [0.0105, 0], [0.0118, 0.0014], [0.0112, 0.0026], [0.0104, 0.0022], [0, 0.0022]], 0.0004, { open: true }), 40), { at: [0, 0.0875, -0.0045], turn: [-72, 0, 0] }); h.add("paper", cyl(0.0102, 0.0006, 0.0002, 40), { at: [0, 0.0869, -0.0064], turn: [-72, 0, 0] }); }), { at: [-0.014, 0.008, -0.034], turn: [90, 90, 0] });
        k.group((g) => tool(g, "accent", (h) => { for (const s of [-1, 1]) h.add("metal", sweep(curve([[0, s * 0.057, 0], [0, s * 0.066, 0], [0.004, s * 0.074, 0], [0.003, s * 0.082, 0], [-0.003, s * 0.0845, 0]], 6), 0.0011, { sides: 10, size: (t) => 1 - 0.75 * t })); }), { at: [0, 0.0075, -0.012], turn: [90, 87, 0] });
        k.group((g) => tool(g, "fill", (h) => { h.add("metal", sweep(curve([[0, 0.057, 0], [0, 0.068, 0], [-0.005, 0.078, 0], [0.002, 0.088, 0]], 6), 0.0013, { sides: 10, size: (t) => 1 - 0.6 * t })); }), { at: [0.002, 0.0075, 0.01], turn: [90, 93, 0] });
        for (let i = 0; i < 3; i++) k.add("paper", cyl(0.0052, 0.034, 0.002, 22), { at: [-0.088 + i * 0.0002, 0.0082 + (i === 2 ? 0.0088 : 0), 0.038 + (i === 2 ? 0.0052 : i * 0.0106)], turn: [0, 0, -90] });
        k.add("glass", lathe(fillet([[0, 0], [0.013, 0], [0.0175, 0.012], [0.016, 0.012], [0.0115, 0.0018], [0, 0.0018]], 0.0006, { open: true }), 40), { at: [0.06, 0.003, 0.038] }); k.add("alt", lathe([[0, 0], [0.0118, 0], [0.0142, 0.0065], [0, 0.0072]], 36), { at: [0.06, 0.0052, 0.038] });
      } },
  },
};
