"use strict";
// Pixel Scape 3D text and logos: the bevel sweep, fonts, SVG logos, colours and saving.   TEST_ONLY="3D text" node tests/run.js
const path = require("path"), fs = require("fs"), assert = require("assert");
const ROOT = path.resolve(__dirname, ".."), J = path.join(ROOT, "plugins/worlds-brew/js"), FONTS = path.join(ROOT, "apps/worlds-brew-app/fonts");

module.exports = async function (t) {
  const K = require(J + "/skeleton.js"), O = require(J + "/outline.js"), T = require(J + "/text3d.js"), S = require(J + "/scene.js");
  const list = JSON.parse(fs.readFileSync(path.join(FONTS, "fonts.json"), "utf8")), faces = {}, face = (n) => faces[n] || (faces[n] = T.readFont(fs.readFileSync(path.join(FONTS, list.find((f) => f.name === n).file))));
  const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, (m || "") + " " + a + " should be " + b);
  // every edge used equally often in both directions; volume
  function check(P, F) {
    const m = new Map(); let v = 0; const n = P.length;
    for (let i = 0; i < F.length; i += 3) { for (let k = 0; k < 3; k++) { const h = F[i + k] * n + F[i + (k + 1) % 3]; m.set(h, (m.get(h) || 0) + 1); } const [a, b, c] = [P[F[i]], P[F[i + 1]], P[F[i + 2]]]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
    let open = 0; for (const [h, c] of m) if (m.get((h % n) * n + Math.floor(h / n)) !== c) open++; return { open, v };
  }
  const solid = (sh, o) => { const s = K.solid(sh, o), r = check(s.P, s.T); assert.strictEqual(r.open, 0, "sealed"); return Object.assign(s, { v: r.v }); };
  // finished models have doubled points at hard edges: join them by place before checking
  const whole = (m) => { const id = new Map(), P = [], at = []; for (let i = 0; i < m.v.length; i += 3) { const p = [m.v[i], m.v[i + 1], m.v[i + 2]], k = p.join(); if (!id.has(k)) { id.set(k, P.length); P.push(p); } at.push(id.get(k)); } return check(P, Array.from(m.f, (i) => at[i])); };
  const sq = [[[0, 0], [1, 0], [1, 1], [0, 1]]], svg = (body, vb) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb || "0 0 100 100"}">${body}</svg>`;

  await t("3D text: bevelled solids have the exact volume, for every edge style, with and without a bevelled back", () => {
    near(solid(sq, { depth: 1, bevel: { profile: "Flat", size: 0.1, height: 0.1 } }).v, 0.9 + 0.1 * (1 + 0.64 + 0.8) / 3, 1e-9, "flat bevel");
    near(solid(sq, { depth: 1, backBevel: true, bevel: { profile: "Flat", size: 0.1, height: 0.1 } }).v, 0.8 + 0.2 * (1 + 0.64 + 0.8) / 3, 1e-9, "both sides");
    near(solid(sq, { depth: 1, slope: 0.4, bevel: { profile: "Chisel" } }).v, 0.8 + 0.2 / 3, 1e-9, "chisel = a pyramid on a slab");
    near(solid(sq, { depth: 1, bevel: { profile: "Step", size: 0.2, height: 0.2 } }).v, 0.8 + 0.1 * 0.64 + 0.1 * 0.36, 1e-9, "step");
    near(solid(sq, { depth: 1 }).v, 1, 1e-9, "no bevel"); near(K.deepest([[[0, 0], [3, 0], [3, 1], [0, 1]]]), 0.5, 1e-9);
    const L = [[[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]]], ring = [[[0, 0], [3, 0], [3, 3], [0, 3]], [[1, 1], [1, 2], [2, 2], [2, 1]]], plus = [[[1, 0], [2, 0], [2, 1], [3, 1], [3, 2], [2, 2], [2, 3], [1, 3], [1, 2], [0, 2], [0, 1], [1, 1]]];
    for (const sh of [sq, L, ring, plus]) for (const profile of T.BEVELS) for (const size of [0.1, 0.5, 0.8]) for (const backBevel of [false, true]) { const s = solid(sh, { depth: 1, slope: 0.3, backBevel, bevel: { profile, size, height: 0.1, steps: 4 } }); assert.ok(!s.limited, profile + " " + size); }
  });

  await t("3D text: every letter in the bundled fonts builds sealed, with the full bevel", () => {
    const text = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789&@#$%?!+*éüß"; let n = 0;
    list.forEach((f, i) => { for (const l of O.textPaths(face(f.name), { text, quality: "Draft" }).letters) for (const sh of O.shapes(l.paths)) { const s = solid(sh, { depth: 0.3, slope: 0.4, bevel: { profile: ["Round", "Chisel"][(n + i) % 2], size: 0.06, height: 0.05, steps: 3 } }); assert.ok(!s.limited, f.name + " " + l.ch); n++; } });
    assert.ok(n > 550, n + " shapes");
  });

  await t("3D text: layout (kerning, spacing, lines, alignment, arc), missing letters, touching letters join", () => {
    const f = face("Anton"), w = (o) => T.build(Object.assign({ text: "AVA", quality: "Draft", bevel: "None" }, o), f);
    assert.ok(w({ kerning: false }).size[0] > w({}).size[0], "kerning tightens AVA"); near(w({ tracking: 100 }).size[0] - w({}).size[0], 0.2, 1e-4, "two gaps of 100/1000");
    near(w({ text: "A\nA", leading: 1.5 }).size[1] - w({ text: "A" }).size[1], 1.5, 1e-4, "line distance");
    const left = (align) => { const r = w({ text: "HHHH\nH", align, letters: true }).letters; return r[4].x; }; assert.ok(left("Left") < left("Center") && left("Center") < left("Right"));
    assert.ok(w({ text: "HHHHHHHH", arc: 180 }).size[1] > w({ text: "HHHHHHHH" }).size[1] * 1.8, "bent into a half circle"); assert.ok(w({ text: "HHHHHHHH", arc: -180 }).size[1] > 1.1);
    const m = w({ text: "A\u4e2d" }); assert.ok(/has no \u4e2d/.test(m.notes[0])); assert.ok(whole(m.model).open === 0);
    const sep = O.shapes(O.union(O.textPaths(face("Pacifico"), { text: "ll" }).letters.flatMap((l) => l.paths))); assert.strictEqual(sep.length, 1, "script letters join up");
    assert.throws(() => T.build({ text: "  " }, f), /Type some words/); assert.throws(() => T.build({ text: "A" }), /Choose a font/); assert.throws(() => T.readFont(new Uint8Array(64)), /isn't a font/);
    assert.throws(() => T.readFont(Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(60)])), /woff2/);
  });

  await t("3D text: a font inside a .ttc collection reads the same as the font alone", () => {
    const one = fs.readFileSync(path.join(ROOT, "fonts/Orbitron-Bold.ttf")), two = fs.readFileSync(path.join(ROOT, "fonts/Orbitron-Regular.ttf")), head = Buffer.alloc(20); head.write("ttcf"); head.writeUInt32BE(0x10000, 4); head.writeUInt32BE(2, 8); head.writeUInt32BE(20, 12); head.writeUInt32BE(20 + one.length, 16);
    const move = (b, by) => { const o = Buffer.from(b), n = o.readUInt16BE(4); for (let i = 0; i < n; i++) o.writeUInt32BE(o.readUInt32BE(12 + i * 16 + 8) + by, 12 + i * 16 + 8); return o; };
    const ttc = Buffer.concat([head, move(one, 20), move(two, 20 + one.length)]); assert.strictEqual(T.fontCount(ttc), 2); assert.strictEqual(T.fontCount(one), 1);
    const len = (f) => T.build({ text: "Lab", bevel: "None" }, f).size[0]; near(len(T.readFont(ttc, 0)), len(T.readFont(one)), 1e-9); near(len(T.readFont(ttc, 1)), len(T.readFont(two)), 1e-9); assert.notStrictEqual(len(T.readFont(ttc, 0)), len(T.readFont(ttc, 1)));
  });

  await t("3D text: the finished model (parts, crisp edges, texture place, letters apart, safe settings)", () => {
    const r = T.build({ text: "Lab 3", letters: true }, face("Inter ExtraBold")), m = r.model; assert.strictEqual(whole(m).open, 0);
    assert.strictEqual(m.part.length, m.tris); assert.deepStrictEqual([...new Set(m.part)].sort(), [0, 1, 2, 3]); assert.ok(!m.tc, "no colours unless asked"); assert.strictEqual(m.uv.length, m.f.length * 2);
    const n = require(J + "/models.js").vertexNormals(m.v, m.f); for (let i = 0; i < m.tris; i++) if (m.part[i] === 0) for (let k = 0; k < 3; k++) near(n[m.f[i * 3 + k] * 3 + 2], 1, 1e-5, "the face shades flat");
    assert.strictEqual(r.letters.map((l) => l.ch).join(""), "Lab3");
    for (const l of r.letters) { assert.strictEqual(whole(l.model).open, 0); for (let i = 0; i < l.model.v.length; i += 3) for (const [k, o] of [[0, l.x], [1, l.y], [2, l.z]]) assert.ok(Math.abs(l.model.v[i + k] * l.s + o) < 1 + 1e-6); }
    const lo = Math.min(...r.letters.map((l) => l.x - l.s * Math.max(...l.model.v.filter((_, i) => i % 3 === 0)))); near(lo, -1, 1e-5, "the letters fill the whole");
    const c = T.build({ text: "A", colours: { face: "#ff0000", side: "#00f" } }, face("Anton")).model, at = (p) => Array.from(c.tc.slice(c.part.indexOf(p) * 3, c.part.indexOf(p) * 3 + 3)); assert.deepStrictEqual([at(0), at(1), at(2)], [[255, 0, 0], [255, 0, 0], [0, 0, 255]]);
    const s = T.settings({ depth: "x", bevel: "nope", arc: 9999, colours: { face: "javascript:" }, quality: null }); assert.deepStrictEqual([s.depth, s.bevel, s.arc, s.colours.face, s.quality], [0.25, "Round", 340, null, "Normal"]);
    for (const k in T.LOOKS) assert.strictEqual(whole(T.build(Object.assign({ text: "Go" }, T.LOOKS[k]), face("Bebas Neue")).model).open, 0, k);
    assert.throws(() => T.build({ text: "i", weight: -0.1 }, face("Pacifico")), /thicker/);
  });

  await t("3D text: changing the words keeps letter size and baseline; settings and parts survive save and open", () => {
    const f = face("Anton"), r = T.build({ text: "LAB" }, f), sc = S.loadPreset("Chrome Garden"), o = T.attach(S.meshObj(r.model, 0, 0, 2 * r.half, "Gold"), r); sc.objs = [o];
    const foot = () => o.y - o.mesh.hy * o.s; near(foot(), 0, 1e-6); const tall = o.mesh.hy * o.s;
    T.refit(o, T.build(Object.assign({}, o.text, { text: "LABLAB" }), f)); near(foot(), 0, 1e-6, "still on the ground"); near(o.mesh.hy * o.s, tall, 1e-6, "same height"); assert.ok(o.s > 2 * r.half * 1.8);
    T.refit(o, T.build(Object.assign({}, o.text, { text: "LAB, g" }), f)); assert.ok(foot() < -0.05, "a comma hangs below the baseline");
    const b = S.fromJSON(S.toJSON(sc)).objs[0]; assert.strictEqual(b.text.text, "LAB, g"); assert.deepStrictEqual(Array.from(b.mesh.part), Array.from(o.mesh.part));
    T.refit(b, T.build(b.text, f)); near(b.s, o.s, 1e-6); near(b.y, o.y, 1e-6);
  });

  await t("3D logos: SVG shapes, transforms, styles, strokes, use, arcs and holes measure up", () => {
    const area = (body, vb) => { const r = O.readSVG(svg(body, vb), { quality: "High" }); return r.items.map((i) => O.shapes(i.paths).reduce((s, sh) => s + sh.reduce((q, L) => q + K.area2(L), 0), 0)); };
    near(area('<rect x="10" y="10" width="40" height="20"/>')[0], 2, 1e-6, "scaled so the short side is 1"); near(area('<circle cx="50" cy="50" r="30"/>')[0], Math.PI / 4, 2e-3);
    near(area('<path d="M20 50a30 30 0 1 0 60 0a30 30 0 1 0 -60 0z"/>')[0], Math.PI / 4, 2e-3); near(area('<path d="M20 50a30 30 0 1060 0 30 30 0 10-60 0z"/>')[0], Math.PI / 4, 2e-3, "arc flags without gaps");
    near(area('<g transform="translate(5 5) rotate(90) scale(2 1)"><rect width="10" height="40"/></g>')[0], 2, 1e-6);
    near(area('<path fill-rule="evenodd" d="M0 0H100V100H0zM25 25H75V75H25z"/>')[0], 0.75, 1e-6, "hole"); near(area('<path d="M0 0H100V100H0zM25 25H75V75H25z"/>')[0], 1, 1e-6, "nonzero, same turn: filled"); near(area('<path d="M0 0H100V100H0zM25 25V75H75V25z"/>')[0], 0.75, 1e-6);
    near(area('<path d="M10 50H90" fill="none" stroke="#000" stroke-width="10"/>')[0], 8, 1e-3, "a line becomes a bar"); near(area('<circle cx="50" cy="50" r="40" fill="none" stroke="red" stroke-width="20"/>')[0], Math.PI * 0.25 * (1 - 0.36), 3e-3);
    near(area('<defs><rect id="a" width="10" height="10"/></defs><use href="#a" x="5"/><use xlink:href="#a" x="50"/>').length, 2, 0);
    near(area('<rect width="50%" height="50"/>', "0 0 200 100")[0], 2, 1e-6);
    const c = O.readSVG(svg('<style>.a,.b{fill:#f00}.b{fill:rgb(0,128,255)}</style><rect class="a" width="10" height="10"/><rect class="b" x="20" width="10" height="10"/><g fill="gold"><rect x="40" width="10" height="10"/><rect x="60" width="10" height="10" style="fill:hsl(120,100%,50%)"/></g><rect x="80" width="10" height="10" display="none"/>')); assert.deepStrictEqual(c.items.map((i) => i.colour), ["#ff0000", "#0080ff", "#ffd700", "#00ff00"]);
    const g = O.readSVG(svg('<linearGradient id="g"><stop stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><rect width="100" height="100"/><circle cx="50" cy="50" r="20" fill="url(#g)"/><text>Hi</text>')); assert.deepStrictEqual(g.items.map((i) => i.colour), ["#808080"], "backing rectangle left out"); assert.ok(g.notes.some((n) => /outlines/.test(n)) && g.notes.some((n) => /Gradients/.test(n)));
    assert.throws(() => O.readSVG("<html></html>"), /isn't an SVG/); assert.throws(() => O.readSVG(svg("")), /no shapes/); assert.throws(() => O.readSVG(svg('<path d="M0 0 L"/>')), /no shapes/);
  });

  await t("3D logos: upper shapes cut into lower ones, colours stay, layers lift, a colour can be left out", () => {
    const two = svg('<circle cx="50" cy="50" r="50" fill="#123456"/><rect x="30" y="30" width="40" height="40" fill="#ff8800"/>'), r = T.build({ kind: "logo", svg: two, bevel: "None", depth: 0.2 });
    assert.strictEqual(whole(r.model).open, 0); near(whole(r.model).v * r.half ** 3, Math.PI / 4 * 0.2, 2e-3, "nothing overlaps");
    const col = (p) => new Set(Array.from({ length: r.model.tris }, (_, i) => (r.model.part[i] === p ? Array.from(r.model.tc.slice(i * 3, i * 3 + 3)).join() : "")).filter(Boolean)); assert.deepStrictEqual([...col(0)].sort(), ["18,52,86", "255,136,0"]);
    near(T.build({ kind: "logo", svg: two, raise: 0.5, depth: 0.2 }).size[2], 0.3, 1e-6, "the upper layer stands higher"); assert.ok(!T.build({ kind: "logo", svg: two, logoColours: false }).model.tc);
    const hole = T.build({ kind: "logo", svg: two, skip: ["#ff8800"], bevel: "None", depth: 0.2 }); near(whole(hole.model).v * hole.half ** 3, (Math.PI / 4 - 0.16) * 0.2, 2e-3, "an open window"); assert.deepStrictEqual(T.logoColours(two).map((c) => c.colour), ["#123456", "#ff8800"]);
    // rings, grids and rounded outlines: strokes of even width, where a whole side of the bevel closes at once
    for (const b of ['<circle cx="50" cy="50" r="40" fill="none" stroke="#000" stroke-width="4"/>', '<rect x="10" y="10" width="80" height="50" rx="12" fill="none" stroke="#000" stroke-width="5"/>', '<path d="M10 0V100M50 0V100M90 0V100M0 10H100M0 50H100M0 90H100" stroke="#000" stroke-width="6"/>', '<polygon points="50,5 95,80 5,80" fill="none" stroke="#000" stroke-width="7"/>'])
      for (const bevel of ["Round", "Chisel"]) { const q = T.build({ kind: "logo", svg: svg(b), bevel, bevelSize: 0.08 }); assert.strictEqual(whole(q.model).open, 0, b); assert.deepStrictEqual(q.notes, [], b); }
  });
};
