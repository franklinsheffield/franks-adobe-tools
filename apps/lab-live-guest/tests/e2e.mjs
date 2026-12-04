// End-to-end: receiver page + guest page (fake camera/mic) through `wrangler dev`.
// Usage: BASE=http://127.0.0.1:8799 node tests/e2e.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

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

// Receiver reload (Lab Live restart) -> guest reconnects automatically.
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
console.log(process.exitCode ? "E2E FAILED" : "E2E PASS: video+audio, status, tally, talkback, room chat (filter, host, chat-only, mute, remove), reconnect, wrong key refused");
