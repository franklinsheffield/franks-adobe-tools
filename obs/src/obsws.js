"use strict";
// Small obs-websocket v5 client (OBS 28+ has the server built in: Tools > WebSocket Server Settings).
// No dependencies, so the dock works as one HTML file opened from disk or from a web host.

// SHA-256 (bytes in, bytes out): crypto.subtle is missing on some file:// pages, so carry our own
function sha256(bytes) {
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb,
    0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f,
    0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const len = bytes.length, total = Math.ceil((len + 9) / 64) * 64, m = new Uint8Array(total);
  m.set(bytes); m[len] = 0x80;
  const bits = len * 8;
  for (let i = 0; i < 8; i++) m[total - 1 - i] = Math.floor(bits / Math.pow(2, 8 * i)) & 255;
  const W = new Uint32Array(64), rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = (m[o + i * 4] << 24) | (m[o + i * 4 + 1] << 16) | (m[o + i * 4 + 2] << 8) | m[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) { out[i * 4] = H[i] >>> 24; out[i * 4 + 1] = (H[i] >>> 16) & 255; out[i * 4 + 2] = (H[i] >>> 8) & 255; out[i * 4 + 3] = H[i] & 255; }
  return out;
}
function utf8(s) { return new TextEncoder().encode(s); }
function b64(bytes) { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); }
// obs-websocket v5 auth string: base64(sha256(base64(sha256(password + salt)) + challenge))
function authString(password, salt, challenge) {
  const secret = b64(sha256(utf8(password + salt)));
  return b64(sha256(utf8(secret + challenge)));
}

const OP = { Hello: 0, Identify: 1, Identified: 2, Event: 5, Request: 6, RequestResponse: 7 };

class ObsSocket {
  constructor(WS) { this.WS = WS || (typeof WebSocket !== "undefined" ? WebSocket : null); this.ws = null; this.pending = new Map(); this.handlers = {}; this.n = 0; this.ready = false; }
  on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); }
  emit(ev, d) { for (const fn of this.handlers[ev] || []) { try { fn(d); } catch (e) { console.error(e); } } }
  connect(url, password) {
    this.close();
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err, v) => { if (settled) return; settled = true; err ? reject(err) : resolve(v); };
      const ws = new this.WS(url);
      this.ws = ws;
      ws.onerror = () => done(new Error("Can't reach OBS at " + url + ". Is OBS open with the WebSocket server on?"));
      ws.onclose = (e) => {
        const was = this.ready;
        this.ready = false;
        for (const p of this.pending.values()) p.reject(new Error("Connection closed"));
        this.pending.clear();
        if (e && e.code === 4009) done(new Error("Wrong WebSocket password."));
        else done(new Error("OBS closed the connection" + (e && e.code ? " (" + e.code + ")" : "") + "."));
        if (was) this.emit("closed", e);
      };
      ws.onmessage = (msg) => {
        let m; try { m = JSON.parse(msg.data); } catch (e) { return; }
        if (m.op === OP.Hello) {
          const d = { rpcVersion: 1, eventSubscriptions: 2047 };
          if (m.d.authentication) {
            if (!password) { done(new Error("OBS asks for a password: enter the one from Tools > WebSocket Server Settings.")); ws.close(); return; }
            d.authentication = authString(password, m.d.authentication.salt, m.d.authentication.challenge);
          }
          this.hello = m.d;
          ws.send(JSON.stringify({ op: OP.Identify, d }));
        } else if (m.op === OP.Identified) {
          this.ready = true; done(null, this.hello);
        } else if (m.op === OP.RequestResponse) {
          const p = this.pending.get(m.d.requestId);
          if (!p) return;
          this.pending.delete(m.d.requestId);
          if (m.d.requestStatus && m.d.requestStatus.result) p.resolve(m.d.responseData || {});
          else p.reject(new Error((m.d.requestStatus && m.d.requestStatus.comment) || m.d.requestType + " failed"));
        } else if (m.op === OP.Event) {
          this.emit(m.d.eventType, m.d.eventData || {});
          this.emit("*", m.d);
        }
      };
    });
  }
  call(requestType, requestData) {
    if (!this.ws || !this.ready) return Promise.reject(new Error("Not connected to OBS"));
    const requestId = "lab" + (++this.n);
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      this.ws.send(JSON.stringify({ op: OP.Request, d: { requestType, requestId, requestData: requestData || {} } }));
    });
  }
  close() { if (this.ws) { const ws = this.ws; this.ws = null; this.ready = false; try { ws.onclose = null; ws.close(); } catch (e) { /* closed */ } } }
}

if (typeof module !== "undefined") module.exports = { sha256, authString, ObsSocket, b64, utf8 };
