// Pages served by the Cast Spells guest relay. Plain HTML + JS, no build step.

export const COMMON_JS = String.raw`
// Shared by the guest and receiver pages.
export const ICE = [{ urls: "stun:stun.cloudflare.com:3478" }, { urls: "stun:stun.l.google.com:19302" }];

export function roomFromPath() {
  return location.pathname.split("/").filter(Boolean)[1] || "";
}

export function keyFromHash() {
  return decodeURIComponent((location.hash || "").replace(/^#/, ""));
}

// WebSocket that reconnects on its own (1 s, doubling to 10 s).
export function socket(path, onMessage, onState) {
  let ws = null, wait = 1000, closed = false;
  const url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + path;
  function open() {
    ws = new WebSocket(url);
    ws.onopen = () => { wait = 1000; onState && onState("online"); };
    ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    ws.onclose = (e) => {
      onState && onState(e.code === 4000 ? "replaced" : "offline");
      if (closed || e.code === 4000) return;
      setTimeout(open, wait);
      wait = Math.min(wait * 2, 10000);
    };
  }
  open();
  return {
    send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); },
    close() { closed = true; if (ws) ws.close(); },
  };
}

export function signal(room, role, key, onMessage, onState) {
  return socket("/ws/" + encodeURIComponent(room) + "?role=" + role + "&key=" + encodeURIComponent(key), onMessage, onState);
}

// Studio chat panel. el = container; returns nothing. Works without a camera.
export function mountChat(el, studio, room, key, getName) {
  el.innerHTML = '<div class="chat-log" aria-live="polite"></div><div class="chat-row"><input class="chat-in" maxlength="500" placeholder="Message the room (start with @Oracle to ask the Oracle)"><button class="chat-send">Send</button><button class="chat-talk" title="Hold and ask the Oracle out loud">Hold to ask Oracle</button></div><div class="chat-note"></div>';
  const log = el.querySelector(".chat-log"), input = el.querySelector(".chat-in"), note = el.querySelector(".chat-note");
  const colours = ["#7cc8ff", "#ffb347", "#9be59b", "#ff8fb1", "#c7a6ff", "#ffe066", "#66e0c8"];
  const colourFor = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return colours[h % colours.length]; };
  const add = (m) => {
    const row = document.createElement("div"); row.className = "chat-msg" + (m.role === "host" ? " host" : m.role === "oracle" ? " oracle" : "");
    const who = document.createElement("b"); who.textContent = m.name + (m.role === "host" ? " (host)" : "");
    who.style.color = m.role === "oracle" ? "#c79bff" : m.role === "host" ? "#fff" : colourFor(m.room || m.name);
    const t = document.createElement("span"); t.textContent = " " + m.text;
    row.append(who, t); log.appendChild(row); log.scrollTop = log.scrollHeight;
  };
  const chat = socket("/chat/" + encodeURIComponent(studio) + "?room=" + encodeURIComponent(room) + "&key=" + encodeURIComponent(key), (msg) => {
    if (msg.type === "history") { log.innerHTML = ""; msg.messages.forEach(add); note.textContent = msg.muted ? "The host muted your chat." : ""; }
    if (msg.type === "chat") { add(msg.message); if (msg.message.role === "oracle" && note.textContent === "The Oracle is thinking...") note.textContent = ""; }
    if (msg.type === "oracle" && msg.thinking) note.textContent = "The Oracle is thinking...";
    if (msg.type === "cleared") log.innerHTML = "";
    if (msg.type === "muted") note.textContent = msg.muted ? "The host muted your chat." : "";
  }, (st) => { if (st === "offline") note.textContent = "Chat reconnecting..."; if (st === "online" && note.textContent === "Chat reconnecting...") note.textContent = ""; });
  const send = () => { const text = input.value.trim(); if (!text) return; chat.send({ type: "chat", text, name: getName() }); input.value = ""; };
  el.querySelector(".chat-send").onclick = send;
  // Push-to-talk question for the Oracle (browser speech recognition; only while the button is held).
  const talk = el.querySelector(".chat-talk");
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) talk.style.display = "none";
  else {
    let rec = null, heard = "";
    const startTalk = (e) => {
      e.preventDefault(); if (rec) return;
      heard = ""; rec = new SR(); rec.lang = navigator.language || "en-US"; rec.interimResults = true; rec.continuous = true;
      rec.onresult = (ev) => { heard = Array.from(ev.results).map((r) => r[0].transcript).join(" ").trim(); note.textContent = "Asking: " + heard; };
      rec.onend = () => { const q = heard.replace(/^\s*(hey\s+)?oracle\b[\s,]*/i, "").trim(); rec = null; talk.classList.remove("on");
        if (q) { chat.send({ type: "chat", text: "@Oracle " + q, name: getName() }); note.textContent = ""; } else note.textContent = "Didn't catch that. Hold the button while you speak."; };
      rec.onerror = () => {};
      talk.classList.add("on"); note.textContent = "Listening..."; rec.start();
    };
    const stopTalk = () => { if (rec) rec.stop(); };
    talk.addEventListener("pointerdown", startTalk);
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) talk.addEventListener(ev, stopTalk);
  }
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
}
`;

const STYLE = `
  :root { color-scheme: dark; --line: rgba(255,255,255,.28); --glow: #7cc8ff; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #000; color: #f2f2f2; font: 15px/1.4 -apple-system, system-ui, "Segoe UI", sans-serif; }
`;

export const GUEST_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cast Spells guest</title>
<style>${STYLE}
  main { max-width: 720px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 20px; font-weight: 600; margin: 4px 0 12px; letter-spacing: .02em; }
  .stage { position: relative; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: #0b0b0b; aspect-ratio: 16/9; }
  .stage.live { border: 2px solid #ff3b3b; box-shadow: 0 0 18px rgba(255,59,59,.45); }
  video { width: 100%; height: 100%; object-fit: contain; display: block; transform: scaleX(-1); }
  .tally { position: absolute; top: 10px; left: 10px; padding: 3px 10px; border-radius: 6px; font-weight: 700; font-size: 13px; background: rgba(0,0,0,.6); border: 1px solid var(--line); }
  .live .tally { background: #ff3b3b; border-color: #ff3b3b; }
  .talk { position: absolute; left: 10px; right: 10px; bottom: 10px; padding: 10px 12px; border-radius: 8px; background: rgba(20,40,70,.92); border: 1px solid var(--glow); display: none; }
  label { display: block; margin: 12px 0 4px; font-size: 13px; opacity: .8; }
  input, select { width: 100%; padding: 10px; background: #000; color: #fff; border: 1px solid var(--line); border-radius: 8px; font: inherit; }
  .row { display: flex; gap: 10px; margin-top: 14px; }
  button { flex: 1; padding: 12px; background: #000; color: #fff; border: 1px solid var(--line); border-radius: 8px; font: inherit; font-weight: 600; cursor: pointer; }
  button:active { border-color: var(--glow); box-shadow: 0 0 12px var(--glow); }
  button:disabled { opacity: .4; }
  #status { margin-top: 12px; font-size: 13px; opacity: .85; min-height: 1.4em; }
  #chat { margin-top: 16px; border: 1px solid var(--line); border-radius: 10px; padding: 10px; }
  #chat h2 { font-size: 14px; margin: 0 0 8px; font-weight: 600; opacity: .85; }
  .chat-log { height: 220px; overflow-y: auto; font-size: 14px; display: flex; flex-direction: column; gap: 4px; }
  .chat-msg.host span { color: #fff; } .chat-msg.oracle span { color: #e6d6ff; } .chat-talk.on { box-shadow: 0 0 0 2px #c79bff, 0 0 14px #c79bff; }
  .chat-row { display: flex; gap: 8px; margin-top: 8px; } .chat-row input { flex: 1; } .chat-row button { flex: 0 0 auto; padding: 10px 16px; }
  .chat-note { font-size: 12px; opacity: .7; min-height: 1.2em; margin-top: 4px; }
  body.chat-only .cam-only { display: none; }
</style></head>
<body><main>
  <h1>Cast Spells guest</h1>
  <label for="name">Your name</label><input id="name" maxlength="60" autocomplete="name" placeholder="Name shown to the host and room">
  <div class="cam-only">
  <div class="stage" id="stage"><video id="preview" autoplay playsinline muted></video><div class="tally" id="tally">STANDBY</div><div class="talk" id="talk"></div></div>
  <label for="cam">Camera</label><select id="cam"></select>
  <label for="mic">Microphone</label><select id="mic"></select>
  <label for="quality">Quality</label>
  <select id="quality"><option value="720">720p (most connections)</option><option value="1080">1080p (fast connection)</option></select>
  <div class="row"><button id="join">Join</button><button id="leave" disabled>Leave</button></div>
  <div id="status">Pick your camera and microphone, then press Join.</div>
  </div>
  <div id="chat"><h2>Room chat</h2><div id="chatbox"></div></div>
</main>
<script type="module">
import { ICE, roomFromPath, keyFromHash, signal, mountChat } from "/common.js";
const $ = (id) => document.getElementById(id);
const room = roomFromPath(), key = keyFromHash();
const params = new URLSearchParams(location.search);
const chatOnly = params.get("chat") === "1";
let chatStarted = false;
function startChat(studio) {
  if (chatStarted || !studio || !key) return;
  chatStarted = true;
  mountChat($("chatbox"), studio, room, key, () => $("name").value || "Guest");
}
if (chatOnly) { document.body.classList.add("chat-only"); document.querySelector("h1").textContent = "Cast Spells room chat"; }
if (params.get("s")) startChat(params.get("s")); else document.getElementById("chat").style.display = "none";
let stream = null, pc = null, sig = null, peerHere = false, talkTimer = 0;
const say = (t) => { $("status").textContent = t; };

if (!key) say("This link is missing its key. Ask the host for the full link.");
$("name").value = localStorage.getItem("labLiveGuestName") || "";
$("name").addEventListener("change", () => localStorage.setItem("labLiveGuestName", $("name").value));

async function listDevices() {
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    for (const [sel, kind] of [[$("cam"), "videoinput"], [$("mic"), "audioinput"]]) {
      const keep = sel.value; sel.innerHTML = "";
      devs.filter((d) => d.kind === kind).forEach((d, i) => {
        const o = document.createElement("option");
        o.value = d.deviceId; o.textContent = d.label || (kind === "videoinput" ? "Camera " : "Microphone ") + (i + 1);
        sel.appendChild(o);
      });
      if (keep) sel.value = keep;
    }
  } catch (e) { console.error(e); }
}

async function startMedia() {
  const h = Number($("quality").value);
  const constraints = {
    video: { deviceId: $("cam").value ? { exact: $("cam").value } : undefined, height: { ideal: h }, width: { ideal: Math.round(h * 16 / 9) }, frameRate: { ideal: 30 } },
    audio: { deviceId: $("mic").value ? { exact: $("mic").value } : undefined, echoCancellation: true, noiseSuppression: true },
  };
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = await navigator.mediaDevices.getUserMedia(constraints);
  $("preview").srcObject = stream;
  await listDevices();
}

function closePc() { if (pc) { pc.onicecandidate = null; pc.onconnectionstatechange = null; pc.close(); pc = null; } }

async function offer(restart = false) {
  if (!stream || !peerHere || !sig) return;
  if (!pc || restart === "new") {
    closePc();
    pc = new RTCPeerConnection({ iceServers: ICE });
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    for (const s of pc.getSenders()) {
      if (s.track && s.track.kind === "video") {
        const p = s.getParameters(); p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}];
        p.encodings[0].maxBitrate = Number($("quality").value) >= 1080 ? 6000000 : 3000000;
        s.setParameters(p).catch(() => {});
      }
    }
    pc.onicecandidate = (e) => e.candidate && sig.send({ type: "ice", candidate: e.candidate });
    pc.onconnectionstatechange = () => {
      const st = pc && pc.connectionState;
      if (st === "connected") say("Connected. The host can see and hear you.");
      if (st === "disconnected") say("Connection unstable, holding on...");
      if (st === "failed") { say("Reconnecting..."); offer("new"); }
    };
  }
  const desc = await pc.createOffer({ iceRestart: !!restart });
  await pc.setLocalDescription(desc);
  sig.send({ type: "offer", sdp: pc.localDescription });
}

function onMessage(msg) {
  if (msg.type === "welcome") { startChat(msg.studio); document.getElementById("chat").style.display = ""; peerHere = msg.peer; setTally(msg.tally); sig.send({ type: "hello", name: $("name").value }); if (peerHere) offer("new"); else say("Waiting for the host's Cast Spells to open your slot..."); }
  if (msg.type === "peer-joined") { peerHere = true; offer("new"); }
  if (msg.type === "peer-left") { peerHere = false; closePc(); say("The host's Cast Spells disconnected. It will reconnect on its own."); }
  if (msg.type === "answer" && pc) pc.setRemoteDescription(msg.sdp).catch(console.error);
  if (msg.type === "ice" && pc) pc.addIceCandidate(msg.candidate).catch(() => {});
  if (msg.type === "restart") offer("new");
  if (msg.type === "tally") setTally(msg.on);
  if (msg.type === "talkback") showTalk(msg.text);
}

function setTally(on) { $("stage").classList.toggle("live", !!on); $("tally").textContent = on ? "LIVE" : "STANDBY"; }
function showTalk(text) {
  const el = $("talk"); el.textContent = "Host: " + text; el.style.display = "block";
  clearTimeout(talkTimer); talkTimer = setTimeout(() => { el.style.display = "none"; }, 15000);
}

$("join").onclick = async () => {
  if (!key) return;
  localStorage.setItem("labLiveGuestName", $("name").value);
  try { await startMedia(); } catch (e) { say("Camera or microphone blocked: " + e.message); return; }
  $("join").disabled = true; $("leave").disabled = false;
  say("Connecting...");
  sig = signal(room, "guest", key, onMessage, (st) => { if (st === "offline") say("Lost the connection, retrying..."); if (st === "replaced") say("You joined from another tab or device."); });
};
$("leave").onclick = () => {
  if (sig) { sig.send({ type: "bye" }); sig.close(); sig = null; }
  closePc(); peerHere = false;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null; $("preview").srcObject = null;
  $("join").disabled = false; $("leave").disabled = true; setTally(false); say("You left.");
};
for (const id of ["cam", "mic", "quality"]) $(id).onchange = async () => {
  if (!stream) return;
  try { await startMedia(); if (pc) { for (const s of pc.getSenders()) { const t = stream.getTracks().find((x) => s.track && x.kind === s.track.kind); if (t) await s.replaceTrack(t); } } } catch (e) { say(e.message); }
};
navigator.mediaDevices && navigator.mediaDevices.addEventListener && navigator.mediaDevices.addEventListener("devicechange", listDevices);
listDevices();
</script></body></html>`;

export const RECEIVER_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Cast Spells guest receiver</title>
<style>${STYLE}
  html, body { width: 100%; height: 100%; overflow: hidden; background: transparent; }
  video { position: fixed; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }
  #wait { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 4vh; color: rgba(255,255,255,.75); background: #000; }
</style></head>
<body><video id="v" autoplay playsinline></video><div id="wait">Waiting for guest</div>
<script type="module">
import { ICE, roomFromPath, keyFromHash, signal } from "/common.js";
const room = roomFromPath(), key = keyFromHash();
const v = document.getElementById("v"), wait = document.getElementById("wait");
let pc = null, guestName = "";
const showWait = (t) => { wait.textContent = t; wait.style.display = "flex"; };

function closePc() { if (pc) { pc.ontrack = null; pc.onicecandidate = null; pc.onconnectionstatechange = null; pc.close(); pc = null; } }

const sig = signal(room, "receiver", key, async (msg) => {
  if (msg.type === "welcome") { guestName = msg.name || ""; if (!msg.peer) showWait("Waiting for " + (guestName || "guest")); }
  if (msg.type === "hello") { guestName = msg.name || guestName; }
  if (msg.type === "offer") {
    if (!pc || pc.signalingState !== "stable" || pc.connectionState === "failed") {
      closePc();
      pc = new RTCPeerConnection({ iceServers: ICE });
      pc.ontrack = (e) => { v.srcObject = e.streams[0]; v.muted = false; v.play().catch(() => {}); wait.style.display = "none"; };
      pc.onicecandidate = (e) => e.candidate && sig.send({ type: "ice", candidate: e.candidate });
      pc.onconnectionstatechange = () => {
        if (!pc) return;
        if (pc.connectionState === "failed") sig.send({ type: "restart" });
        if (pc.connectionState === "closed") showWait("Waiting for " + (guestName || "guest"));
      };
    }
    await pc.setRemoteDescription(msg.sdp);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    sig.send({ type: "answer", sdp: pc.localDescription });
  }
  if (msg.type === "ice" && pc) pc.addIceCandidate(msg.candidate).catch(() => {});
  if (msg.type === "peer-left" || msg.type === "bye") { closePc(); v.srcObject = null; showWait((guestName || "Guest") + " left. Waiting..."); }
});
</script></body></html>`;
