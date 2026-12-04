// End-to-end: receiver page + guest page (fake camera/mic) through `wrangler dev`.
// Usage: BASE=http://127.0.0.1:8799 node tests/e2e.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
import http from "node:http";

// Stand-in for the Anthropic API (wrangler dev runs with ANTHROPIC_BASE_URL pointing here).
const MOCK_PORT = Number(process.env.ORACLE_MOCK_PORT || 8798);
const oracleCalls = [];
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    oracleCalls.push({ url: req.url, headers: req.headers, body: JSON.parse(body || "{}") });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "msg_mock", type: "message", role: "assistant", model: "claude-opus-5-5",
      content: [{ type: "text", text: "The next scene is the interview, in about two minutes." }],
      stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 120, output_tokens: 18 } }));
  });
});
await new Promise((r) => mock.listen(MOCK_PORT, "127.0.0.1", r));

const BASE = process.env.BASE || "http://127.0.0.1:8799";
const room = "e2e" + Math.random().toString(36).slice(2, 10);
const guestKey = "g".repeat(10) + Math.random().toString(36).slice(2, 12);
const hostKey = "h".repeat(10) + Math.random().toString(36).slice(2, 12);
const fail = (m) => { console.error("FAIL", m); process.exitCode = 1; };

const studio = "st" + Math.random().toString(36).slice(2, 10);
const studioKey = "s".repeat(10) + Math.random().toString(36).slice(2, 12);
const sh = { "x-host-key": studioKey };
if (!(await fetch(`${BASE}/api/studio`, { method: "POST", body: JSON.stringify({ studio, hostKey: studioKey, name: "Frank" }) })).ok) fail("studio register");
const reg = await fetch(`${BASE}/api/room`, { method: "POST", body: JSON.stringify({ room, guestKey, hostKey, name: "Test cam", studio }) });
await fetch(`${BASE}/api/studio/${studio}/guests`, { method: "POST", headers: sh, body: JSON.stringify({ room, guestKey, name: "Test cam" }) });
if (!reg.ok) fail("register " + reg.status);
const taken = await fetch(`${BASE}/api/room`, { method: "POST", body: JSON.stringify({ room, guestKey: "x".repeat(20), hostKey: "y".repeat(20) }) });
if (taken.status !== 409) fail("room takeover not refused: " + taken.status);

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ permissions: ["camera", "microphone"] });
const receiver = await ctx.newPage();
await receiver.goto(`${BASE}/r/${room}#${hostKey}`);
const guest = await ctx.newPage();
await guest.goto(`${BASE}/g/${room}?s=${studio}#${guestKey}`);
await guest.fill("#name", "Robin");
await guest.click("#join");

const gotVideo = await receiver.waitForFunction(() => {
  const v = document.getElementById("v");
  return v.srcObject && v.videoWidth > 0 && v.readyState >= 2;
}, null, { timeout: 20000 }).then(() => true, () => false);
if (!gotVideo) fail("receiver never got video");
const audioTracks = await receiver.evaluate(() => document.getElementById("v").srcObject?.getAudioTracks().length || 0);
if (audioTracks < 1) fail("no audio track");

const h = { "x-host-key": hostKey };
let status = await (await fetch(`${BASE}/api/room/${room}/status`, { headers: h })).json();
if (!status.guest || !status.receiver || status.guestName !== "Robin") fail("status " + JSON.stringify(status));

await fetch(`${BASE}/api/room/${room}/tally`, { method: "POST", headers: h, body: JSON.stringify({ on: true }) });
const live = await guest.waitForFunction(() => document.getElementById("tally").textContent === "LIVE", null, { timeout: 5000 }).then(() => true, () => false);
if (!live) fail("tally not shown");
await fetch(`${BASE}/api/room/${room}/talkback`, { method: "POST", headers: h, body: JSON.stringify({ text: "You're on in 10" }) });
const talk = await guest.waitForFunction(() => document.getElementById("talk").textContent.includes("on in 10"), null, { timeout: 5000 }).then(() => true, () => false);
if (!talk) fail("talkback not shown");

// Room chat: guest -> host, host -> guest, word filter, mute.
await guest.fill(".chat-in", "hello room, shit happens");
await guest.click(".chat-send");
let got = [];
for (let i = 0; i < 20 && !got.length; i++) {
  got = (await (await fetch(`${BASE}/api/studio/${studio}/messages?after=0`, { headers: sh })).json()).messages;
  if (!got.length) await new Promise((r) => setTimeout(r, 250));
}
if (!got.length || got[0].name !== "Robin" || !got[0].text.includes("s***")) fail("guest chat not received/filtered: " + JSON.stringify(got));
await fetch(`${BASE}/api/studio/${studio}/messages`, { method: "POST", headers: sh, body: JSON.stringify({ text: "Welcome Robin", name: "Frank" }) });
const hostSeen = await guest.waitForFunction(() => document.querySelector(".chat-log").textContent.includes("Welcome Robin"), null, { timeout: 5000 }).then(() => true, () => false);
if (!hostSeen) fail("host chat not shown to guest");
// The Oracle answers a guest's @Oracle question in the chat.
await guest.waitForTimeout(800); // guest chat rate limit
await guest.fill(".chat-in", "@Oracle what scene is next?");
await guest.click(".chat-send");
const oracleSeen = await guest.waitForFunction(() => document.querySelector(".chat-log").textContent.includes("The next scene is the interview"), null, { timeout: 10000 }).then(() => true, () => false);
if (!oracleSeen) fail("oracle answer not shown");
const call = oracleCalls.find((c) => c.url.startsWith("/v1/messages"));
if (!call) fail("oracle never called the API");
else {
  if (call.body.model !== "claude-opus-5-5") fail("oracle model " + call.body.model);
  if (call.headers["x-api-key"] !== "test-key" && call.headers.authorization !== "Bearer test-key") fail("oracle api key not sent");
  const prompt = JSON.stringify(call.body.messages);
  if (!prompt.includes("Welcome Robin") || !prompt.includes("what scene is next?")) fail("oracle prompt missing chat context");
}
const oracleMsg = (await (await fetch(`${BASE}/api/studio/${studio}/messages?after=0`, { headers: sh })).json()).messages.find((m) => m.role === "oracle");
if (!oracleMsg || oracleMsg.name !== "Oracle") fail("oracle message not stored for the host");
// Chat-only page (for SRT/NDI guests) sees the same history.
const chatOnly = await ctx.newPage();
await chatOnly.goto(`${BASE}/g/${room}?chat=1&s=${studio}#${guestKey}`);
const history = await chatOnly.waitForFunction(() => document.querySelector(".chat-log").textContent.includes("Welcome Robin") && getComputedStyle(document.querySelector(".cam-only")).display === "none", null, { timeout: 5000 }).then(() => true, () => false);
if (!history) fail("chat-only page");
await fetch(`${BASE}/api/studio/${studio}/mute`, { method: "POST", headers: sh, body: JSON.stringify({ room, muted: true }) });
await chatOnly.waitForTimeout(800);
await chatOnly.fill(".chat-in", "muted message");
await chatOnly.click(".chat-send");
await chatOnly.waitForTimeout(800);
const afterMute = (await (await fetch(`${BASE}/api/studio/${studio}/messages?after=0`, { headers: sh })).json()).messages;
if (afterMute.some((m) => m.text === "muted message")) fail("muted guest could still chat");
await chatOnly.close();

// A removed guest can no longer join the chat.
const room2 = "removeme" + Date.now(), key2 = "k".repeat(20);
await fetch(`${BASE}/api/studio/${studio}/guests`, { method: "POST", headers: sh, body: JSON.stringify({ room: room2, guestKey: key2, name: "Gone" }) });
await fetch(`${BASE}/api/studio/${studio}/guests`, { method: "POST", headers: sh, body: JSON.stringify({ room: room2, remove: true }) });
const removedJoin = await guest.evaluate(async ([s, r, k]) => new Promise((res) => {
  const ws = new WebSocket(location.origin.replace("http", "ws") + "/chat/" + s + "?room=" + r + "&key=" + k);
  ws.onopen = () => res(true); ws.onerror = () => res(false); ws.onclose = () => res(false);
}), [studio, room2, key2]);
if (removedJoin) fail("removed guest could still join chat");

// Raise hand + screen share reach the host as guest states.
await guest.click("#hand");
let states = {};
for (let i = 0; i < 20 && !states[room]?.hand; i++) {
  states = (await (await fetch(`${BASE}/api/studio/${studio}/messages?after=0`, { headers: sh })).json()).states || {};
  if (!states[room]?.hand) await new Promise((r) => setTimeout(r, 250));
}
if (!states[room]?.hand) fail("raised hand not seen by host");
const shared = await guest.evaluate(() => !!navigator.mediaDevices.getDisplayMedia);
if (!shared) fail("getDisplayMedia missing on desktop guest page");

// Stage controls: host only -> guest sees none; assigned -> guest can switch layouts.
const stageBody = (mode, controller) => JSON.stringify({ mode, controller, layouts: [{ id: "gallery", label: "Gallery" }, { id: "hotseat", label: "Hot seat" }], scenes: ["Cast Spells Stage"], people: [{ room, name: "Robin" }], layout: "gallery", scene: "Cast Spells Stage", spotlight: "" });
await fetch(`${BASE}/api/studio/${studio}/stage`, { method: "POST", headers: sh, body: stageBody("host", "") });
await guest.waitForTimeout(500);
if (await guest.evaluate(() => getComputedStyle(document.getElementById("controls")).display !== "none")) fail("controls shown in host-only mode");
await fetch(`${BASE}/api/studio/${studio}/stage`, { method: "POST", headers: sh, body: stageBody("assigned", room) });
const ctlShown = await guest.waitForFunction(() => document.querySelectorAll("#layouts button").length === 2, null, { timeout: 5000 }).then(() => true, () => false);
if (!ctlShown) fail("controls not shown to assigned guest");
await guest.click("#layouts button:nth-child(2)");
let cmds = [];
for (let i = 0; i < 20 && !cmds.length; i++) {
  cmds = (await (await fetch(`${BASE}/api/studio/${studio}/messages?after=0&cmd=0`, { headers: sh })).json()).commands || [];
  if (!cmds.length) await new Promise((r) => setTimeout(r, 250));
}
if (!cmds.length || cmds[0].action !== "layout" || cmds[0].value !== "hotseat" || cmds[0].room !== room) fail("control command not received: " + JSON.stringify(cmds));
await fetch(`${BASE}/api/studio/${studio}/stage`, { method: "POST", headers: sh, body: stageBody("host", "") });

// Waiting room: QR join page -> lobby -> host admits -> guest page joins on its own.
const joinKey = "j".repeat(12) + Math.random().toString(36).slice(2, 12);
await fetch(`${BASE}/api/studio/${studio}/lobby`, { method: "POST", headers: sh, body: JSON.stringify({ open: true, joinKey }) });
const qr = await (await fetch(`${BASE}/api/studio/${studio}/qr`, { headers: sh })).json();
if (!qr.svg?.startsWith("<svg") || !qr.link.endsWith(`/join/${studio}#${joinKey}`)) fail("qr " + JSON.stringify(qr).slice(0, 120));
const phoneCtx = await browser.newContext({ permissions: ["camera", "microphone"], viewport: { width: 390, height: 844 }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148" });
const phone = await phoneCtx.newPage();
await phone.goto(qr.link.replace(/^https?:\/\/[^/]+/, BASE));
await phone.fill("#name", "Phone Pat");
await phone.click("#ask");
let waiting = [];
for (let i = 0; i < 20 && !waiting.length; i++) {
  waiting = (await (await fetch(`${BASE}/api/studio/${studio}/lobby`, { headers: sh })).json()).waiting || [];
  if (!waiting.length) await new Promise((r) => setTimeout(r, 250));
}
if (waiting.length !== 1 || waiting[0].name !== "Phone Pat") fail("lobby " + JSON.stringify(waiting));
const room3 = "phone" + Math.random().toString(36).slice(2, 10), key3 = "p".repeat(10) + Math.random().toString(36).slice(2, 12), host3 = "q".repeat(10) + Math.random().toString(36).slice(2, 12);
await fetch(`${BASE}/api/room`, { method: "POST", body: JSON.stringify({ room: room3, guestKey: key3, hostKey: host3, name: "Phone Pat", studio }) });
const rx3 = await ctx.newPage();
await rx3.goto(`${BASE}/r/${room3}#${host3}`);
const admit = await fetch(`${BASE}/api/studio/${studio}/lobby/admit`, { method: "POST", headers: sh, body: JSON.stringify({ id: waiting[0].id, room: room3, guestKey: key3, link: `/g/${room3}?s=${studio}&auto=1#${key3}` }) });
if (!admit.ok) fail("admit " + admit.status);
const phoneVideo = await rx3.waitForFunction(() => { const v = document.getElementById("v"); return v.srcObject && v.videoWidth > 0; }, null, { timeout: 20000 }).then(() => true, () => false);
if (!phoneVideo) fail("admitted phone guest never reached the receiver");
if (!(await phone.evaluate(() => getComputedStyle(document.getElementById("pickcam")).display === "none" && getComputedStyle(document.getElementById("flip")).display !== "none"))) fail("phone layout (flip, no device list)");
await phone.screenshot({ path: (process.env.SHOT || "/tmp/lab-live-guest.png").replace(/\.png$/, "-phone.png") });
// Closing the waiting room turns away anyone still waiting.
const late = await phoneCtx.newPage();
await late.goto(qr.link.replace(/^https?:\/\/[^/]+/, BASE));
await late.fill("#name", "Late Lee");
await late.click("#ask");
await late.waitForTimeout(800);
await fetch(`${BASE}/api/studio/${studio}/lobby`, { method: "POST", headers: sh, body: JSON.stringify({ open: false }) });
const turned = await late.waitForFunction(() => document.getElementById("status").textContent.includes("closed the waiting room"), null, { timeout: 5000 }).then(() => true, () => false);
if (!turned) fail("closing the lobby did not tell waiting guests");
await phoneCtx.close();
await rx3.close();

// Receiver reload (Cast Spells restart) -> guest reconnects automatically.
await receiver.reload();
const again = await receiver.waitForFunction(() => { const v = document.getElementById("v"); return v.srcObject && v.videoWidth > 0; }, null, { timeout: 20000 }).then(() => true, () => false);
if (!again) fail("no video after receiver reload");

// Wrong key is refused.
const bad = await browser.newPage();
await bad.goto(`${BASE}/g/${room}#${"z".repeat(20)}`);
await bad.click("#join");
const refused = await bad.evaluate(async (r) => new Promise((res) => {
  const ws = new WebSocket(location.origin.replace("http", "ws") + "/ws/" + r + "?role=guest&key=" + "z".repeat(20));
  ws.onopen = () => res(false); ws.onerror = () => res(true); ws.onclose = () => res(true);
}), room);
if (!refused) fail("wrong key accepted");

await guest.screenshot({ path: process.env.SHOT || "/tmp/lab-live-guest.png" });
await browser.close();
mock.close();
console.log(process.exitCode ? "E2E FAILED" : "E2E PASS: video+audio, status, tally, talkback, room chat (filter, host, Oracle, chat-only, mute, remove), hand, stage controls, QR waiting room + phone guest, reconnect, wrong key refused");
