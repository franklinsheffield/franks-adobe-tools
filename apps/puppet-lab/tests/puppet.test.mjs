import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import http from "node:http";
import { anglesOf, toPose, lipsOf, PoseTracker, NEUTRAL } from "../src/face/mapping.mjs";
import { VoiceMouth, blockOf } from "../src/face/voice.mjs";
import { warp, grid } from "../src/warp.js";
import { Animator, EXPRESSIONS, alphaOf } from "../src/animator.js";
import { pose } from "../src/engine.js";
import { startServer, readCommand } from "../src/server.js";
import { readTake } from "../scripts/play-take.mjs";

const rig = JSON.parse(readFileSync(new URL("../puppets/oracle/puppet.json", import.meta.url)));
const RAD = Math.PI / 180, REST = { ...NEUTRAL, lean: 0, breath: 0 };
const settle = (a, target, opts, s = 1.5) => { let F; for (let i = 0; i < s * 60; i++) F = a.step(1 / 60, target, opts); return F; };

test("head angles come out of MediaPipe's matrix with the right signs", () => {
  const y = 20 * RAD, yaw = [Math.cos(y), 0, -Math.sin(y), 0, 0, 1, 0, 0, Math.sin(y), 0, Math.cos(y), 0, 0, 0, -40, 1];
  assert.ok(Math.abs(anglesOf(yaw).yaw - 20) < 1e-6 && Math.abs(anglesOf(yaw).pitch) < 1e-6);
  const up = [1, 0, 0, 0, 0, Math.cos(y), -Math.sin(y), 0, 0, Math.sin(y), Math.cos(y), 0, 0, 0, -40, 1]; assert.ok(Math.abs(anglesOf(up).pitch - 20) < 1e-6);
  const cw = [Math.cos(y), -Math.sin(y), 0, 0, Math.sin(y), Math.cos(y), 0, 0, 0, 0, 1, 0, 0, 0, -40, 1]; assert.ok(Math.abs(anglesOf(cw).roll - 20) < 1e-6);
});

test("mirror flips the turn, the tilt and the winking eye", () => {
  const raw = { yaw: 20, pitch: 5, roll: 8, tx: 3, ty: 0, tz: -40, blinkOwnL: 0.6, blinkOwnR: 0.05, gazeX: 0.3, gazeY: 0, brow: 0, jaw: 0, wide: 0, round: 0, smile: 0, lip: 0.01, lipW: 0.3 };
  const rest = { ...raw, yaw: 0, pitch: 0, roll: 0, tx: 0, blinkOwnL: 0.05, gazeX: 0 }, m = toPose(raw, rest, { mirror: true }), n = toPose(raw, rest, { mirror: false });
  assert.equal(m.yaw, -20); assert.equal(n.yaw, 20); assert.equal(m.roll, -8); assert.equal(m.blinkL, 1); assert.equal(m.blinkR, 0); assert.equal(n.blinkR, 1); assert.equal(m.jaw, 0);
});

test("lip gap is measured in 3D, so it reads the same on a turned head", () => {
  const P = Array.from({ length: 478 }, () => ({ x: 0, y: 0, z: 0 })), set = (i, x, y, z = 0) => { P[i] = { x, y, z }; };
  set(10, 0, -0.5); set(152, 0, 0.5); set(13, 0, 0.2); set(14, 0, 0.3); set(82, -0.05, 0.2); set(87, -0.05, 0.3); set(312, 0.05, 0.2); set(317, 0.05, 0.3); set(78, -0.15, 0.25); set(308, 0.15, 0.25);
  const front = lipsOf(P), a = 50 * RAD, turned = lipsOf(P.map((p) => ({ x: p.x * Math.cos(a), y: p.y, z: -p.x * Math.sin(a) })));
  assert.ok(Math.abs(front.lip - 0.1) < 1e-9 && Math.abs(turned.lip - front.lip) < 1e-9 && Math.abs(turned.lipW - front.lipW) < 1e-9);
});

test("a real talking face makes the character talk, blink and turn", () => {
  const { fps, raws } = readTake(), T = new PoseTracker({ mirror: false }), A = new Animator(rig), out = raws.map((r, i) => A.step(1 / fps, T.next(r, (i * 1000) / fps)));
  const crossings = (get, hi, lo) => { let n = 0, on = false; for (const F of out) { const v = get(F); if (!on && v > hi) { on = true; n++; } else if (on && v < lo) on = false; } return n; };
  const talks = crossings((F) => F.mouth.open, 0.4, 0.2), blinks = crossings((F) => F.eyes[0].shut, 0.7, 0.3);
  assert.ok(talks >= 6, talks + " mouth openings"); assert.ok(blinks >= 3 && blinks <= 9, blinks + " blinks");
  const yaw = out.map((F) => F.body.yaw); assert.ok(Math.min(...yaw.slice(0, 100).map(Math.abs)) < 3); assert.ok(Math.max(...yaw) > 25, "turns " + Math.max(...yaw));
  const open = out.filter((F) => F.eyes[0].shut < 0.3).length / out.length; assert.ok(open > 0.7, "eye open " + open); // not stuck half shut on the turned view
});

test("a neutral pose leaves the drawing exactly as drawn", () => {
  for (const L of rig.layers) { const g = grid(L.box, 24); for (let i = 0; i < g.pts.length; i += 2) { const q = warp(rig, L, REST, g.pts[i], g.pts[i + 1]); assert.ok(Math.abs(q[0] - g.pts[i]) < 1e-3 && Math.abs(q[1] - g.pts[i + 1]) < 1e-3, L.id); } }
});

test("no part of the drawing folds over itself at the limits of the head turn", () => {
  const A = rig.limits;
  for (const L of rig.layers.filter((l) => l.follow !== 0)) for (const [yaw, pitch, roll] of [[A.yaw, 0, 0], [-A.yaw, 0, 0], [0, A.pitch, 0], [0, -A.pitch, 0], [A.yaw, A.pitch, A.roll], [-A.yaw, -A.pitch, A.roll]]) {
    const g = grid(L.box, L.cell || rig.cell), P = []; for (let i = 0; i < g.pts.length; i += 2) P.push(warp(rig, L, { ...REST, yaw, pitch, roll }, g.pts[i], g.pts[i + 1]));
    let bad = 0; for (let i = 0; i < g.idx.length; i += 3) { const [a, b, c] = [P[g.idx[i]], P[g.idx[i + 1]], P[g.idx[i + 2]]]; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0) bad++; }
    assert.ok(bad === 0, `${L.id} at ${yaw}/${pitch}/${roll}: ${bad} of ${g.idx.length / 3} triangles`);
  }
});

test("near parts slide further than far parts, and the floor never moves", () => {
  const p = { ...REST, yaw: 30 }, by = (id) => { const L = rig.layers.find((l) => l.id === id); return warp(rig, L, p, 200, 150)[0] - 200; };
  assert.ok(by("monocle") > by("robe") && by("robe") > 5); const floor = warp(rig, rig.layers.find((l) => l.id === "robe"), { ...p, lean: 9 }, 200, 400); assert.ok(Math.abs(floor[0] - 200) < 1e-6);
});

test("mouth, lids and closed line swap at the right moments", () => {
  const A = (p, o) => settle(new Animator(rig), { ...NEUTRAL, ...p }, o), L = (id) => rig.layers.find((l) => l.id === id);
  const shut = A({}), open = A({ jaw: 0.8 }); assert.equal(alphaOf(L("mouth"), shut), 0); assert.equal(alphaOf(L("mouth-line"), shut), 1); assert.equal(alphaOf(L("mouth"), open), 1); assert.equal(alphaOf(L("mouth-line"), open), 0);
  const low = (F) => { const l = L("mouth"), g = grid(l.box, 6); return Math.max(...pose(rig, l, F, g.pts, new Float32Array(g.pts.length)).filter((_, i) => i % 2)); };
  assert.ok(low(open) - low(A({ jaw: 0.2 })) > 8, "jaw drops");
  for (const id of Object.keys(EXPRESSIONS)) assert.notDeepEqual(A({}, { expression: id }).mouth.smile + A({}, { expression: id }).eyes[0].shut + A({}, { expression: id }).eyes[0].wide, shut.mouth.smile + shut.eyes[0].shut + shut.eyes[0].wide, id);
});

test("with nobody there it idles: blinks by itself, same seed same show, springs come to rest", () => {
  const run = () => { const a = new Animator(rig), o = []; for (let i = 0; i < 900; i++) o.push(a.step(1 / 60, null)); return o; }, x = run();
  assert.deepEqual(x.at(-1), run().at(-1)); assert.ok(x.some((F) => F.eyes[0].shut > 0.95)); assert.ok(x.every((F) => F.mouth.open < 0.01));
  const a = new Animator(rig); settle(a, { ...NEUTRAL, yaw: 40 }, {}, 0.15); const kick = Math.abs(a.springs.tip.a); settle(a, { ...NEUTRAL, yaw: 40 }, {}, 6); assert.ok(kick > 0.02 && Math.abs(a.springs.tip.a) < kick / 8, `${kick} ${a.springs.tip.a}`);
});

test("voice only: silence stays shut, and quiet and loud microphones both open the mouth", () => {
  const talk = (level) => { const m = new VoiceMouth(); let max = 0, r; for (let i = 0; i < 600; i++) { const on = i > 120 && i % 24 < 14; r = m.next({ rms: 0.001 + (on ? level : 0), low: 1, high: 0.1 }, 1 / 60); if (i > 300) max = Math.max(max, r.jaw); } return max; };
  assert.ok(talk(0.02) > 0.5, "quiet " + talk(0.02)); assert.ok(talk(0.3) > 0.5); const m = new VoiceMouth(); let j = 0; for (let i = 0; i < 300; i++) j = Math.max(j, m.next({ rms: 0.002, low: 1, high: 1 }, 1 / 60).jaw); assert.ok(j < 0.05, "silence " + j);
  const b = blockOf(new Float32Array(8).fill(0.5), new Float32Array(512).fill(-60), 48000); assert.equal(b.rms, 0.5); assert.ok(b.high > b.low);
});

test("the output server is local, read-only and passes frames on", async () => {
  const s = await startServer({ port: 0 });
  const get = (path, headers = {}, method = "GET") => new Promise((ok, no) => http.request({ host: "127.0.0.1", port: s.port, path, headers, method }, (r) => { let b = ""; r.on("data", (d) => (b += d)); r.on("end", () => ok({ code: r.statusCode, h: r.headers, b })); }).on("error", no).end());
  try {
    const page = await get("/output"); assert.equal(page.code, 200); assert.match(page.h["content-security-policy"], /connect-src 'self'/);
    for (const bad of ["/main.cjs", "/package.json", "/src/../main.cjs", "/src/%2e%2e/package.json", "/src/..%2fmain.cjs", "/%"]) assert.notEqual((await get(bad)).code, 200, bad);
    assert.equal((await get("/output", { host: "evil.example" })).code, 403); assert.equal((await get("/events", {}, "POST")).code, 405);
    const got = await new Promise((ok, no) => { const r = http.get({ host: "127.0.0.1", port: s.port, path: "/events" }, (res) => { let b = ""; res.on("data", (d) => { b += d; if (b.includes('"e":"wow"')) { r.destroy(); ok(b); } }); setTimeout(() => s.send({ p: null, m: "face", e: "wow" }), 20); }); r.on("error", (e) => e.code !== "ECONNRESET" && no(e)); });
    assert.match(got, /data: \{"p":null/);
  } finally { await s.close(); }
});

test("Cast Spells can press the buttons, a web page can't", async () => {
  const got = [], s = await startServer({ port: 0, onCommand: (c) => got.push(c), status: () => ({ source: "camera", live: true, app: "something else" }) });
  const ask = (path, { headers = {}, body } = {}) => new Promise((ok, no) => { const r = http.request({ host: "127.0.0.1", port: s.port, path, headers, method: body === undefined ? "GET" : "POST" }, (x) => { let b = ""; x.on("data", (d) => (b += d)); x.on("end", () => ok({ code: x.statusCode, h: x.headers, b })); }); r.on("error", no); r.end(body); });
  const key = { "x-puppet-lab": "1" };
  try {
    const st = await ask("/status"), j = JSON.parse(st.b); assert.equal(j.app, "puppet-lab"); assert.equal(j.source, "camera"); assert.equal(j.viewers, 0); assert.equal(st.h["access-control-allow-origin"], undefined);
    assert.equal((await ask("/command", { headers: key, body: '{"do":"expression","value":"happy","junk":1}' })).code, 202); assert.deepEqual(got, [{ do: "expression", value: "happy" }]);
    assert.equal((await ask("/command", { body: '{"do":"neutral"}' })).code, 403, "no header"); assert.equal((await ask("/command", { headers: { ...key, origin: "https://evil.example" }, body: '{"do":"neutral"}' })).code, 403, "a web page");
    assert.equal((await ask("/command", { headers: { ...key, host: "evil.example" }, body: '{"do":"neutral"}' })).code, 403, "another name");
    for (const bad of ["", "[]", "null", '{"do":"quit"}', '{"do":"source","value":"video"}', '{"do":"expression","value":"<b>"}', '{"do":"expression"}', '{"do":"neutral","x":"' + "a".repeat(5000) + '"}']) assert.equal((await ask("/command", { headers: key, body: bad })).code, 400, bad.slice(0, 40));
    assert.equal(got.length, 1);
    const page = await ask("/"), csp = page.h["content-security-policy"]; assert.match(csp, /script-src 'self' 'sha256-[^']+' 'wasm-unsafe-eval'/); assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
  } finally { await s.close(); }
});

test("every layer picture is there", () => { for (const L of rig.layers) { assert.ok(existsSync(new URL("../puppets/oracle/" + L.file, import.meta.url)), L.id); if (L.clip) assert.ok(rig.layers.some((x) => x.id === L.clip)); if (L.spring) assert.ok(rig.springs.some((x) => x.id === L.spring)); } });
