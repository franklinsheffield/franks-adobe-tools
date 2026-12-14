// Pages served by the Cast Spells guest relay. Plain HTML + JS, no build step.

export const COMMON_JS = String.raw`
// Shared by the guest and receiver pages.
export const ICE = [{ urls: "stun:stun.cloudflare.com:3478" }, { urls: "stun:stun.l.google.com:19302" }];

// ICE servers from the relay (adds TURN when the relay has one, e.g. castrooms); falls back to public STUN.
export async function iceServers() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch("/api/ice", { signal: ctl.signal, cache: "no-store" });
    clearTimeout(t);
    const j = await r.json();
    if (Array.isArray(j.iceServers) && j.iceServers.length) return j.iceServers;
  } catch {}
  return ICE;
}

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
export function mountChat(el, studio, room, key, getName, onExtra) {
  el.innerHTML = '<div class="chat-log" aria-live="polite"></div><div class="chat-row"><input class="chat-in" maxlength="500" placeholder="Message the room (start with @Oracle to ask the Oracle)"><button class="chat-send">Send</button><button class="chat-talk" title="Hold and ask the Oracle out loud">Hold to ask Oracle</button></div><div class="chat-note"></div><label class="chat-opt"><input type="checkbox" class="chat-comments"> Show viewer comments from stream accounts</label>';
  const log = el.querySelector(".chat-log"), input = el.querySelector(".chat-in"), note = el.querySelector(".chat-note");
  const colours = ["#7cc8ff", "#ffb347", "#9be59b", "#ff8fb1", "#c7a6ff", "#ffe066", "#66e0c8"];
  const colourFor = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return colours[h % colours.length]; };
  const add = (m) => {
    const row = document.createElement("div"); row.className = "chat-msg" + (m.role === "host" ? " host" : m.role === "oracle" ? " oracle" : "");
    const who = document.createElement("b"); who.textContent = m.name + (m.role === "host" ? " (host)" : "");
    who.style.color = m.role === "oracle" ? "#c79bff" : m.role === "host" ? "#fff" : colourFor(m.room || m.name);
    const t = document.createElement("span"); t.textContent = " " + m.text;
    if (m.role === "system") { who.textContent = ""; t.textContent = m.text; row.className = "chat-msg system"; }
    row.append(who, t); log.appendChild(row); log.scrollTop = log.scrollHeight;
  };
  // Viewer comments from every connected stream account (Twitch, YouTube, Kick).
  const PLAT = { twitch: ["Twitch", "#a970ff"], youtube: ["YouTube", "#ff4e45"], kick: ["Kick", "#53fc18"] };
  let showComments = localStorage.getItem("labLiveComments") !== "0";
  const seenComments = new Set();
  const addComment = (c) => {
    if (seenComments.has(c.id)) return; seenComments.add(c.id);
    const row = document.createElement("div"); row.className = "chat-msg comment" + (c.system ? " system" : "");
    row.style.display = showComments ? "" : "none";
    const [label, colour] = PLAT[c.platform] || [c.platform, "#aaa"];
    const tag = document.createElement("span"); tag.className = "plat"; tag.textContent = label; tag.style.borderColor = colour; tag.style.color = colour;
    const who = document.createElement("b"); who.textContent = c.system ? "" : " " + c.name;
    const t = document.createElement("span"); t.textContent = " " + c.text;
    row.append(tag, who, t); log.appendChild(row); log.scrollTop = log.scrollHeight;
  };
  const chat = socket("/chat/" + encodeURIComponent(studio) + "?room=" + encodeURIComponent(room) + "&key=" + encodeURIComponent(key), (msg) => {
    if (msg.type === "history") { log.innerHTML = ""; msg.messages.forEach(add); note.textContent = msg.muted ? "The host muted your chat." : ""; }
    if (msg.type === "chat") { add(msg.message); if (msg.message.role === "oracle" && note.textContent === "The Oracle is thinking...") note.textContent = ""; }
    if (msg.type === "oracle" && msg.thinking) note.textContent = "The Oracle is thinking...";
    if (msg.type === "cleared") log.innerHTML = "";
    if (msg.type === "muted") note.textContent = msg.muted ? "The host muted your chat." : "";
    if (msg.type === "comments") { for (const c of msg.comments || []) addComment(c); }
    if (["stage", "states", "streams", "streams-error", "stream-status"].includes(msg.type) && onExtra) onExtra(msg);
  }, (st) => { if (st === "offline") note.textContent = "Chat reconnecting..."; if (st === "online" && note.textContent === "Chat reconnecting...") note.textContent = ""; });
  const send = () => { const text = input.value.trim(); if (!text) return; chat.send({ type: "chat", text, name: getName() }); input.value = ""; };
  el.querySelector(".chat-send").onclick = send;
  const cbox = el.querySelector(".chat-comments"); cbox.checked = showComments;
  cbox.onchange = () => { showComments = cbox.checked; localStorage.setItem("labLiveComments", showComments ? "1" : "0"); log.querySelectorAll(".comment").forEach((r) => { r.style.display = showComments ? "" : "none"; }); };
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
  return chat;
}

// Phones: front/back camera instead of a device list.
export const isPhone = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820);
`;

const STYLE = `
  :root { color-scheme: dark; --line: rgba(255,255,255,.28); --glow: #7cc8ff; --neon: #6e7bff; }
  h1, #chat h2, #controls h2 { color: var(--neon); text-shadow: 0 0 12px rgba(110,123,255,.7); letter-spacing: .04em; }
  button.on, button:focus-visible { border-color: var(--glow); box-shadow: 0 0 12px var(--glow); outline: none; }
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
  video { width: 100%; height: 100%; object-fit: contain; display: block; }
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
  .chat-msg.system { opacity: .7; font-style: italic; }
  .plat { display: inline-block; font-size: 11px; font-weight: 700; padding: 0 5px; border: 1px solid; border-radius: 4px; margin-right: 2px; font-style: normal; }
  .chat-opt { display: flex; gap: 8px; align-items: center; font-size: 12px; margin: 6px 0 0; } .chat-opt input { width: auto; }
  #streams { margin-top: 16px; border: 1px solid var(--line); border-radius: 10px; padding: 10px; display: none; }
  #streams h2 { font-size: 14px; margin: 0 0 4px; font-weight: 600; opacity: .85; }
  #streams .hint { font-size: 12px; opacity: .7; margin: 0 0 8px; }
  .acct { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid rgba(255,255,255,.12); font-size: 14px; }
  .acct .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .acct .st { font-size: 12px; opacity: .8; } .acct .st.live { color: #ff6b6b; opacity: 1; font-weight: 700; }
  .acct button { flex: 0 0 auto; padding: 6px 10px; font-weight: 500; }
  .acct input[type=checkbox] { width: auto; }
  #acctForm { display: none; margin-top: 8px; } #acctForm.open { display: block; }
  #acctNote { font-size: 12px; opacity: .8; min-height: 1.2em; margin-top: 6px; }
  .tools { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 10px; }
  .tools button.on { border-color: var(--glow); box-shadow: 0 0 12px var(--glow); }
  #controls { margin-top: 16px; border: 1px solid var(--line); border-radius: 10px; padding: 10px; display: none; }
  #controls h2 { font-size: 14px; margin: 0 0 8px; font-weight: 600; opacity: .85; }
  #layouts { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
  #layouts button.on { border-color: var(--glow); box-shadow: 0 0 10px var(--glow); }
  #ctlnote { font-size: 12px; opacity: .7; margin-top: 6px; }
  video.front { transform: scaleX(-1); } video { transform: none; }
  @media (max-width: 600px) { main { padding: 10px; } button { padding: 14px; font-size: 16px; } .tools { grid-template-columns: repeat(2, 1fr); } }
</style></head>
<body><main>
  <h1>Cast Spells guest</h1>
  <label for="name">Your name</label><input id="name" maxlength="60" autocomplete="name" placeholder="Name shown to the host and room">
  <div class="cam-only">
  <div class="stage" id="stage"><video id="preview" class="front" autoplay playsinline muted></video><div class="tally" id="tally">STANDBY</div><div class="talk" id="talk"></div></div>
  <div id="pickcam"><label for="cam">Camera</label><select id="cam"></select></div>
  <label for="mic">Microphone</label><select id="mic"></select>
  <label for="quality">Quality</label>
  <select id="quality"><option value="720">720p (most connections)</option><option value="1080">1080p (fast connection)</option></select>
  <div class="row"><button id="join">Join</button><button id="leave" disabled>Leave</button></div>
  <div class="tools" id="tools">
    <button id="flip" title="Switch between front and back camera">Flip camera</button>
    <button id="share" title="Show your screen instead of your camera">Share screen</button>
    <button id="hand" title="Let the host know you want to speak">Raise hand</button>
  </div>
  <div id="status">Pick your camera and microphone, then press Join.</div>
  </div>
  <div id="controls"><h2>Stage controls</h2><div id="layouts"></div>
    <label for="spot">Spotlight</label><select id="spot"></select>
    <label for="scene">Scene</label><select id="scene"></select>
    <div id="ctlnote"></div></div>
  <div id="streams"><h2>My stream accounts</h2>
    <p class="hint">Add up to 10 accounts. When the host goes live, the show is sent to every account you switch on, and their comments show up in the room chat. Keys are only used by the host's Cast Spells for this show and are deleted when you leave the room.</p>
    <div id="acctList"></div>
    <div class="row"><button id="acctAdd">Add account</button></div>
    <div id="acctForm">
      <label for="aPlat">Platform</label><select id="aPlat"><option value="youtube">YouTube</option><option value="twitch">Twitch</option><option value="facebook">Facebook</option><option value="kick">Kick</option><option value="tiktok">TikTok</option><option value="custom">Other (RTMP / SRT)</option></select>
      <label for="aName">Name</label><input id="aName" maxlength="40" placeholder="My YouTube">
      <label for="aServer">Server</label><input id="aServer" maxlength="300" placeholder="rtmp://..." autocomplete="off">
      <label for="aKey">Stream key</label><input id="aKey" type="password" maxlength="300" placeholder="From the platform's live dashboard" autocomplete="off">
      <div id="aChatWrap"><label for="aChat">Comments from (channel)</label><input id="aChat" maxlength="120" placeholder="" autocomplete="off"></div>
      <div class="row"><button id="aSave">Save</button><button id="aCancel">Cancel</button></div>
    </div>
    <div id="acctNote"></div>
  </div>
  <div id="chat"><h2>Room chat</h2><div id="chatbox"></div></div>
</main>
<script type="module">
import { iceServers, roomFromPath, keyFromHash, signal, mountChat, isPhone } from "/common.js";
const ICE_SERVERS = await iceServers();
const $ = (id) => document.getElementById(id);
const room = roomFromPath(), key = keyFromHash();
const params = new URLSearchParams(location.search);
const chatOnly = params.get("chat") === "1";
let chatStarted = false, chat = null, hand = false, sharing = false, screen = null, stage = null;
const phone = isPhone();
let facing = localStorage.getItem("labLiveFacing") || "user";
function startChat(studio) {
  if (chatStarted || !studio || !key) return;
  chatStarted = true;
  chat = mountChat($("chatbox"), studio, room, key, () => $("name").value || "Guest", onStage);
}
const sendState = () => chat && chat.send({ type: "state", hand, sharing });

// Stage controls (shown when the host lets this guest work them).
function onStage(msg) {
  if (msg.type === "streams" || msg.type === "streams-error" || msg.type === "stream-status") { $("streams").style.display = "block"; onStreams(msg); return; }
  if (msg.type === "states") { const me = msg.states[room]; if (me && !me.hand && hand) { hand = false; $("hand").classList.remove("on"); $("hand").textContent = "Raise hand"; } return; }
  stage = msg;
  $("controls").style.display = msg.canControl ? "block" : "none";
  if (!msg.canControl) return;
  const box = $("layouts"); box.innerHTML = "";
  for (const l of msg.layouts || []) {
    const b = document.createElement("button"); b.textContent = l.label; b.classList.toggle("on", l.id === msg.layout);
    b.onclick = () => chat.send({ type: "control", action: "layout", value: l.id }); box.appendChild(b);
  }
  const fill = (sel, items, current) => { sel.innerHTML = ""; for (const [v, t] of items) { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); } sel.value = current || ""; };
  fill($("spot"), [["", "Nobody (automatic)"], ...(msg.people || []).map((p) => [p.room, p.name])], msg.spotlight);
  fill($("scene"), (msg.scenes || []).map((x) => [x, x]), msg.scene);
  $("scene").parentElement && ($("scene").style.display = (msg.scenes || []).length ? "" : "none");
  $("ctlnote").textContent = msg.mode === "everyone" ? "Everyone in the room can work these controls." : "The host gave you the controls.";
}
// My stream accounts (up to 10). The relay keeps them while this guest holds a seat.
const PRESET = { youtube: "rtmp://a.rtmp.youtube.com/live2", twitch: "rtmp://live.twitch.tv/app", facebook: "rtmps://live-api-s.facebook.com:443/rtmp/", kick: "rtmps://fa723fc1b171.global-contribute.live-video.net:443/app/" };
const PLATNAME = { youtube: "YouTube", twitch: "Twitch", facebook: "Facebook", kick: "Kick", tiktok: "TikTok", custom: "Other" };
const CHATHINT = { youtube: "Your channel handle (@name) or the live video link", twitch: "Your Twitch channel name", kick: "Your Kick channel name" };
let accounts = [], acctStatus = {}, acctLive = false, editing = -1;
function drawAccounts() {
  const box = $("acctList"); box.innerHTML = "";
  accounts.forEach((a, i) => {
    const row = document.createElement("div"); row.className = "acct";
    const on = document.createElement("input"); on.type = "checkbox"; on.checked = a.on !== false; on.title = "Send the show here";
    on.onchange = () => { a.on = on.checked; saveAccounts(); };
    const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = a.name + " (" + (PLATNAME[a.platform] || a.platform) + ")" + (a.chat ? " + comments" : "");
    const st = document.createElement("span"); st.className = "st"; const s = acctStatus[a.id] || (acctLive && a.on !== false ? "Waiting" : ""); st.textContent = s; st.classList.toggle("live", s === "LIVE");
    const ed = document.createElement("button"); ed.textContent = "Edit"; ed.onclick = () => openForm(i);
    const rm = document.createElement("button"); rm.textContent = "Remove"; rm.onclick = () => { accounts.splice(i, 1); saveAccounts(); drawAccounts(); };
    row.append(on, nm, st, ed, rm); box.appendChild(row);
  });
  $("acctAdd").disabled = accounts.length >= 10;
  if (accounts.length >= 10) $("acctNote").textContent = "That's the 10-account limit.";
}
function chatHint() { const p = $("aPlat").value; $("aChatWrap").style.display = CHATHINT[p] ? "" : "none"; $("aChat").placeholder = CHATHINT[p] || ""; }
function openForm(i) {
  editing = i; const a = i >= 0 ? accounts[i] : { platform: "youtube", name: "", server: PRESET.youtube, key: "", chat: "" };
  $("aPlat").value = a.platform; $("aName").value = a.name; $("aServer").value = a.server; $("aKey").value = a.key; $("aChat").value = a.chat || "";
  chatHint(); $("acctForm").classList.add("open"); $("acctNote").textContent = "";
}
$("aPlat").onchange = () => { const p = $("aPlat").value; if (PRESET[p]) $("aServer").value = PRESET[p]; else if (Object.values(PRESET).includes($("aServer").value)) $("aServer").value = ""; if (!$("aName").value || Object.values(PLATNAME).includes($("aName").value)) $("aName").value = PLATNAME[p]; chatHint();
  if (p === "tiktok") $("acctNote").textContent = "TikTok shows the server and key in LIVE Studio when your account can stream with keys. TikTok comments can't be read yet.";
  else if (p === "facebook") $("acctNote").textContent = "Facebook comments can't be read yet (Facebook needs an approved business app)."; else $("acctNote").textContent = ""; };
$("acctAdd").onclick = () => openForm(-1);
$("aCancel").onclick = () => { $("acctForm").classList.remove("open"); editing = -1; };
$("aSave").onclick = () => {
  const a = { id: editing >= 0 ? accounts[editing].id : Math.random().toString(36).slice(2, 10), platform: $("aPlat").value, name: $("aName").value.trim() || PLATNAME[$("aPlat").value], server: $("aServer").value.trim(), key: $("aKey").value.trim(), chat: $("aChat").value.trim(), on: editing >= 0 ? accounts[editing].on : true };
  if (!/^(rtmps?|srt|rist):\\/\\//i.test(a.server)) { $("acctNote").textContent = "The server should start with rtmp://, rtmps:// or srt://."; return; }
  if (!a.key && !/^(srt|rist):/i.test(a.server)) { $("acctNote").textContent = "Paste the stream key from the platform."; return; }
  if (editing >= 0) accounts[editing] = a; else accounts.push(a);
  $("acctForm").classList.remove("open"); editing = -1; saveAccounts(); drawAccounts();
};
function saveAccounts() { if (!chat) return; chat.send({ type: "streams", list: accounts }); $("acctNote").textContent = "Saving..."; }
function onStreams(msg) {
  if (msg.type === "streams") { accounts = msg.list || []; if (msg.live !== undefined) acctLive = msg.live; if (msg.status) acctStatus = msg.status; if (msg.saved) $("acctNote").textContent = "Saved. The host's Cast Spells will use these when the show goes live."; drawAccounts(); }
  if (msg.type === "streams-error") $("acctNote").textContent = msg.error;
  if (msg.type === "stream-status") { acctLive = msg.live; acctStatus = msg.status || {}; drawAccounts(); }
}
$("spot").onchange = () => chat && chat.send({ type: "control", action: "spotlight", value: $("spot").value });
$("scene").onchange = () => chat && chat.send({ type: "control", action: "scene", value: $("scene").value });
if (chatOnly) { document.body.classList.add("chat-only"); document.querySelector("h1").textContent = "Cast Spells room chat"; }
if (params.get("s")) startChat(params.get("s")); else document.getElementById("chat").style.display = "none";
let stream = null, pc = null, sig = null, peerHere = false, talkTimer = 0;
const say = (t) => { $("status").textContent = t; };

if (!key) say("This link is missing its key. Ask the host for the full link.");
if (phone) $("pickcam").style.display = "none"; else if (!navigator.mediaDevices || !navigator.mediaDevices.getSupportedConstraints || !navigator.mediaDevices.getSupportedConstraints().facingMode) $("flip").style.display = "none";
if (phone || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) $("share").style.display = "none";
if (!params.get("s")) $("hand").style.display = "none";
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
  const pick = phone ? { facingMode: { ideal: facing } } : { deviceId: $("cam").value ? { exact: $("cam").value } : undefined };
  const constraints = {
    video: { ...pick, height: { ideal: h }, width: { ideal: Math.round(h * 16 / 9) }, frameRate: { ideal: 30 } },
    audio: { deviceId: $("mic").value ? { exact: $("mic").value } : undefined, echoCancellation: true, noiseSuppression: true },
  };
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = await navigator.mediaDevices.getUserMedia(constraints);
  const vt = stream.getVideoTracks()[0];
  const actual = vt && vt.getSettings ? vt.getSettings().facingMode : "";
  if (!sharing) { $("preview").srcObject = stream; $("preview").classList.toggle("front", (actual || facing) !== "environment"); }
  await listDevices();
}

// Swap the outgoing video (camera, flipped camera, or screen) without reconnecting.
async function sendVideo(track) {
  if (!pc || !track) return;
  for (const s of pc.getSenders()) if (s.track && s.track.kind === "video") await s.replaceTrack(track);
}

$("flip").onclick = async () => {
  facing = facing === "user" ? "environment" : "user";
  localStorage.setItem("labLiveFacing", facing);
  if (!stream) return;
  try { await startMedia(); if (!sharing) await sendVideo(stream.getVideoTracks()[0]); if (pc) { const a = stream.getAudioTracks()[0]; for (const s of pc.getSenders()) if (s.track && s.track.kind === "audio" && a) await s.replaceTrack(a); } }
  catch (e) { say("Couldn't switch camera: " + e.message); }
};

async function stopShare() {
  if (screen) screen.getTracks().forEach((t) => t.stop());
  screen = null; sharing = false; $("share").classList.remove("on"); $("share").textContent = "Share screen";
  if (stream) { $("preview").srcObject = stream; await sendVideo(stream.getVideoTracks()[0]); }
  sendState();
}
$("share").onclick = async () => {
  if (sharing) return stopShare();
  if (!stream) { say("Join first, then share your screen."); return; }
  try {
    screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: false });
    const t = screen.getVideoTracks()[0];
    t.onended = () => stopShare();
    await sendVideo(t);
    sharing = true; $("share").classList.add("on"); $("share").textContent = "Stop sharing";
    $("preview").srcObject = screen; $("preview").classList.remove("front");
    sendState(); say("Sharing your screen.");
  } catch (e) { if (e.name !== "NotAllowedError") say("Couldn't share: " + e.message); }
};
$("hand").onclick = () => {
  hand = !hand; $("hand").classList.toggle("on", hand); $("hand").textContent = hand ? "Lower hand" : "Raise hand"; sendState();
};

function closePc() { if (pc) { pc.onicecandidate = null; pc.onconnectionstatechange = null; pc.close(); pc = null; } }

async function offer(restart = false) {
  if (!stream || !peerHere || !sig) return;
  if (!pc || restart === "new") {
    closePc();
    pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    stream.getTracks().forEach((t) => pc.addTrack(t.kind === "video" && sharing && screen ? screen.getVideoTracks()[0] : t, stream));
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
  if (screen) screen.getTracks().forEach((t) => t.stop());
  screen = null; sharing = false; hand = false; sendState();
  $("share").classList.remove("on"); $("share").textContent = "Share screen"; $("hand").classList.remove("on"); $("hand").textContent = "Raise hand";
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null; $("preview").srcObject = null;
  $("join").disabled = false; $("leave").disabled = true; setTally(false); say("You left.");
};
for (const id of ["cam", "mic", "quality"]) $(id).onchange = async () => {
  if (!stream) return;
  try { await startMedia(); if (pc) { for (const s of pc.getSenders()) { if (sharing && s.track && s.track.kind === "video") continue; const t = stream.getTracks().find((x) => s.track && x.kind === s.track.kind); if (t) await s.replaceTrack(t); } } } catch (e) { say(e.message); }
};
navigator.mediaDevices && navigator.mediaDevices.addEventListener && navigator.mediaDevices.addEventListener("devicechange", listDevices);
listDevices().then(() => { if (params.get("auto") === "1" && key && !chatOnly) $("join").click(); });
</script></body></html>`;

export const JOIN_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Join the show</title>
<style>${STYLE}
  main { max-width: 520px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 22px; font-weight: 600; margin: 4px 0 4px; }
  .sub { opacity: .75; margin: 0 0 14px; font-size: 14px; }
  .stage { position: relative; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: #0b0b0b; aspect-ratio: 3/4; max-height: 52vh; margin: 0 auto; }
  @media (min-width: 700px) { .stage { aspect-ratio: 16/9; } }
  video { width: 100%; height: 100%; object-fit: cover; display: block; }
  video.front { transform: scaleX(-1); }
  label { display: block; margin: 14px 0 4px; font-size: 13px; opacity: .8; }
  input { width: 100%; padding: 12px; background: #000; color: #fff; border: 1px solid var(--line); border-radius: 10px; font: inherit; font-size: 16px; }
  .row { display: flex; gap: 10px; margin-top: 14px; }
  button { flex: 1; padding: 14px; background: #000; color: #fff; border: 1px solid var(--line); border-radius: 10px; font: inherit; font-size: 16px; font-weight: 600; cursor: pointer; }
  button.primary { border-color: var(--glow); }
  button:active { border-color: var(--glow); box-shadow: 0 0 12px var(--glow); }
  button:disabled { opacity: .4; }
  #status { margin-top: 14px; font-size: 15px; min-height: 1.4em; text-align: center; }
  .pulse { animation: pulse 1.6s ease-in-out infinite; } @keyframes pulse { 50% { opacity: .45; } }
</style></head>
<body><main>
  <h1>Join the show</h1>
  <p class="sub" id="sub">Check your camera, add your name, and ask to join. The host lets you in.</p>
  <div class="stage"><video id="preview" class="front" autoplay playsinline muted></video></div>
  <label for="name">Your name</label><input id="name" maxlength="60" autocomplete="name" placeholder="Name shown to the host and room">
  <div class="row"><button id="flip">Flip camera</button><button id="ask" class="primary">Ask to join</button></div>
  <div id="status"></div>
</main>
<script type="module">
import { socket, roomFromPath, keyFromHash } from "/common.js";
const $ = (id) => document.getElementById(id);
const studio = roomFromPath(), key = keyFromHash();
let facing = localStorage.getItem("labLiveFacing") || "user", stream = null, lobby = null, done = false;
const say = (t, wait) => { $("status").textContent = t; $("status").classList.toggle("pulse", !!wait); };
$("name").value = localStorage.getItem("labLiveGuestName") || "";
if (!key) { say("This link is missing its key. Scan the host's QR code again."); $("ask").disabled = true; }

async function preview() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: true });
    $("preview").srcObject = stream;
    const f = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
    $("preview").classList.toggle("front", (f || facing) !== "environment");
  } catch (e) { say("Allow the camera and microphone to join (" + e.message + ")."); }
}
$("flip").onclick = () => { facing = facing === "user" ? "environment" : "user"; localStorage.setItem("labLiveFacing", facing); preview(); };

$("ask").onclick = () => {
  const name = $("name").value.trim();
  if (!name) { say("Add your name first."); $("name").focus(); return; }
  localStorage.setItem("labLiveGuestName", name);
  $("ask").disabled = true; $("name").disabled = true;
  say("Waiting for the host to let you in...", true);
  lobby = socket("/lobby/" + encodeURIComponent(studio) + "?key=" + encodeURIComponent(key) + "&name=" + encodeURIComponent(name), (msg) => {
    if (msg.type === "waiting") { if (msg.studio) $("sub").textContent = "Waiting room for " + msg.studio + "."; say("Waiting for the host to let you in...", true); }
    if (msg.type === "admitted") {
      done = true; lobby.close(); say("You're in. Opening the studio...");
      if (stream) stream.getTracks().forEach((t) => t.stop());
      location.href = msg.link;
    }
    if (msg.type === "declined") {
      done = true; lobby.close();
      say(msg.reason === "closed" ? "The host closed the waiting room." : "The host can't take you right now.");
      $("ask").disabled = false; $("name").disabled = false;
    }
  }, (st) => {
    if (done) return;
    if (st === "offline") say("Can't reach the waiting room. It may be closed; retrying...", true);
  });
};
preview();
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
import { iceServers, roomFromPath, keyFromHash, signal } from "/common.js";
const ICE_SERVERS = await iceServers();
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
      pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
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
