"use strict";
// Proof Lab 1.0 (PF-13): the process record. Host-neutral: Photoshop, Lab Studio and the Verify page all
// use this file. A record is a hash chain of steps (each step names the one before it), a hash of the
// finished artwork, and an Ed25519 signature by the artist's own key.
//
// Wording rule: this is a PROCESS RECORD, evidence of how a piece was built. It is not "proof of human",
// not tamper-proof and not an AI detector. LIMITS below is shown on the Verify page.
(function (root) {
  const req = typeof require === "function" && typeof module !== "undefined";
  const SHA = req ? require("./sha256.js") : root.ProofSHA;
  const Zip = req ? require("./zipstore.js") : root.ProofZip;
  const nacl = req ? require("./nacl-fast.js") : root.nacl;
  const AI = req ? require("./aiuse.js") : root.ProofAI;

  const FORMAT = "proof-lab/1";
  const IDLE_GAP_S = 300;   // gaps longer than 5 minutes do not count as active time
  const LIMITS = [
    "It shows the steps recorded on the artist's machine; it cannot show what happened off-screen.",
    "Someone could hand-copy or trace an AI image while recording. The steps would still look human.",
    "The signature shows the record comes from this artist key and was not changed after signing. It does not show who holds the key.",
    "Times come from the artist's computer clock.",
  ];

  // ---------- bytes ----------
  const b64chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function b64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      s += b64chars[n >> 18] + b64chars[(n >> 12) & 63] + (i + 1 < bytes.length ? b64chars[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? b64chars[n & 63] : "=");
    }
    return s;
  }
  function unb64(s) {
    s = String(s).replace(/[^A-Za-z0-9+/]/g, "");
    const out = new Uint8Array(Math.floor((s.length * 3) / 4));
    let o = 0;
    for (let i = 0; i < s.length; i += 4) {
      const n = (b64chars.indexOf(s[i]) << 18) | (b64chars.indexOf(s[i + 1]) << 12) | ((b64chars.indexOf(s[i + 2]) & 63) << 6) | (b64chars.indexOf(s[i + 3]) & 63);
      out[o++] = n >> 16; if (i + 2 < s.length) out[o++] = (n >> 8) & 255; if (i + 3 < s.length) out[o++] = n & 255;
    }
    return out.subarray(0, o);
  }
  // canonical JSON: sorted keys, so the same step always hashes the same in every host
  function canon(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  }

  // ---------- artist key ----------
  const B32 = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // no I, L, O, 0, 1
  function artistId(publicKeyB64) {
    const h = SHA.sha256(unb64(publicKeyB64));
    let s = "";
    for (let i = 0; i < 8; i++) s += B32[h[i] % B32.length];
    return "PF-" + s.slice(0, 4) + "-" + s.slice(4);
  }
  // seed: optional Uint8Array(32) (tests, or a host without a random source). Returns { publicKey, secretKey } in base64.
  function newKey(seed) {
    const kp = seed ? nacl.sign.keyPair.fromSeed(seed) : nacl.sign.keyPair();
    return { publicKey: b64(kp.publicKey), secretKey: b64(kp.secretKey) };
  }
  // hosts without crypto.getRandomValues (some UXP builds) give a seed from their own entropy
  function seedFrom(entropyText) { return SHA.sha256(String(entropyText)); }

  // ---------- recording ----------
  function genesis(publicKey, startedAt) { return SHA.sha256hex(FORMAT + "|" + publicKey + "|" + startedAt); }
  // hist (2.0): the host's history position, when it has one (Photoshop). Optional: canon() drops undefined,
  // so 1.0 records hash exactly as before.
  function stepCore(s) { return { i: s.i, t: s.t, kind: s.kind, name: s.name, layers: s.layers, w: s.w, h: s.h, hist: s.hist, back: s.back, snap: s.snap, snapHash: s.snapHash, prev: s.prev }; }
  function stepHash(s) { return SHA.sha256hex(canon(stepCore(s))); }
  // aiUse (2.1): the artist's AI-use statement is signed too. A record without one signs exactly as before; the
  // different start keeps the two kinds apart, so a statement cannot be added, changed or removed afterwards.
  function signedText(m) { return (m.aiUse === undefined ? FORMAT : FORMAT + "+ai|" + SHA.sha256hex(canon(m.aiUse))) + "|" + m.chainHead + "|" + (m.final ? m.final.hash : "") + "|" + (m.title || ""); }
  function snapName(i, type) { return "snaps/" + String(i).padStart(5, "0") + (type === "image/webp" ? ".webp" : type === "image/jpeg" ? ".jpg" : ".png"); }

  // opts: { key:{publicKey,secretKey}, title, app, appVersion, host, now?:()=>Date }
  function createSession(opts) {
    const now = opts.now || (() => new Date());
    if (opts.restore) return resume(opts, now);
    const startedAt = now().toISOString();
    const m = {
      format: FORMAT, title: opts.title || "Untitled", app: opts.app || "Proof Lab", appVersion: opts.appVersion || "1.0.0",
      host: opts.host || "", artistKey: opts.key.publicKey, artistId: artistId(opts.key.publicKey),
      startedAt, steps: [], final: null, chainHead: genesis(opts.key.publicKey, startedAt), signature: null,
    };
    return session(m, {}, false, opts, now);
  }
  // continue an unfinished record after Photoshop or the app restarted (the journal in the data folder)
  function resume(opts, now) {
    const m = opts.restore.manifest, snaps = opts.restore.snaps || {};
    if (m.format !== FORMAT || m.final || m.artistKey !== opts.key.publicKey) throw new Error("that record cannot be continued");
    let prev = genesis(m.artistKey, m.startedAt);
    for (const st of m.steps) { if (st.prev !== prev || stepHash(st) !== st.hash) throw new Error("the saved record is damaged"); prev = st.hash; }
    if (prev !== m.chainHead) throw new Error("the saved record is damaged");
    const last = m.steps[m.steps.length - 1];
    return session(m, snaps, !!last && last.kind === "pause", opts, now);
  }
  function session(m, snaps, paused, opts, now) {
    let finished = false;
    function push(kind, info, snap) {
      if (finished) throw new Error("record is finished");
      info = info || {};
      const s = { i: m.steps.length, t: now().toISOString(), kind, name: String(info.name || kind).slice(0, 120),
        layers: info.layers | 0, w: info.w | 0, h: info.h | 0, prev: m.chainHead };
      if (info.hist != null && isFinite(info.hist)) s.hist = info.hist | 0;
      if (info.back > 0) s.back = info.back | 0;   // undo moves the host saw since the step before (between snapshots)
      if (snap) {
        s.snapHash = SHA.sha256hex(snap.bytes);
        s.snap = snapName(s.i, snap.type);
        snaps[s.snap] = snap.bytes;
      }
      s.hash = stepHash(s);
      m.steps.push(s);
      m.chainHead = s.hash;
      if (opts.onStep) opts.onStep(s, snap ? snap.bytes : null, m);
      return s;
    }
    return {
      manifest: m,
      get paused() { return paused; },
      // a history step / save. snap: { bytes: Uint8Array, type: "image/png"|"image/webp"|"image/jpeg" }
      step(info, snap) { if (paused) return null; return push("step", info, snap); },
      pause() { if (!paused) { push("pause", { name: "Paused" }); paused = true; } },
      resume() { if (paused) { paused = false; push("resume", { name: "Resumed" }); } },
      // artwork: Uint8Array of the exported file the artist will post
      finish(artwork, info) {
        if (paused) this.resume();
        m.final = { hash: SHA.sha256hex(artwork), bytes: artwork.length, w: (info && info.w) | 0, h: (info && info.h) | 0, t: now().toISOString() };
        const ai = AI.clean(info && info.aiUse);
        if (ai) m.aiUse = ai; else delete m.aiUse;
        m.signature = b64(nacl.sign.detached(SHA.utf8(signedText(m)), unb64(opts.key.secretKey)));
        finished = true;
        return m;
      },
      pack() { if (!finished) throw new Error("finish the record first"); return pack(m, snaps); },
      snaps,
    };
  }

  function pack(m, snaps) {
    const files = [{ name: "manifest.json", data: JSON.stringify(m, null, 1) }, { name: "README.txt", data: readme(m) }];
    if (m.aiUse) files.push({ name: "AI-USE.txt", data: AI.sheet(m.aiUse, m.title) });
    Object.keys(snaps).sort().forEach((k) => files.push({ name: k, data: snaps[k] }));
    return Zip.write(files);
  }
  function readme(m) {
    return "Proof Lab process record (" + FORMAT + ")\n\n\"" + m.title + "\" by artist key " + m.artistId + "\n" +
      m.steps.length + " recorded steps from " + m.startedAt + ".\n" + (m.aiUse ? "The artist's own AI-use statement: " + AI.wording(m.aiUse) + "\n" : "") + "\nOpen this file in the Proof Lab Verify page to check it and play the build-up.\n\n" +
      "What a record cannot show:\n- " + LIMITS.join("\n- ") + "\n";
  }

  // ---------- verifying ----------
  // proofBytes: the .proof zip. artwork (optional): the posted image file, to confirm it is the recorded one.
  function verify(proofBytes, artwork) {
    const checks = [];
    const add = (id, ok, detail) => { checks.push({ id, ok, detail }); return ok; };
    let files, m;
    try { files = Zip.read(proofBytes); } catch (e) { add("file", false, "Not a readable .proof file: " + e.message); return done(); }
    try { m = JSON.parse(Zip.fromUtf8(files["manifest.json"])); } catch (e) { add("file", false, "manifest.json is missing or broken"); return done(); }
    if (m.format !== FORMAT) { add("file", false, "Unknown format " + m.format); return done(); }
    add("file", true, "Readable " + FORMAT + " record");

    // chain
    let prev = genesis(m.artistKey, m.startedAt), chainOk = true, snapsOk = true, orderOk = true, badAt = -1, lastT = "";
    m.steps.forEach((s, i) => {
      if (s.i !== i || s.prev !== prev || stepHash(s) !== s.hash) { if (chainOk) badAt = i; chainOk = false; }
      if (s.t < lastT) orderOk = false;
      lastT = s.t;
      if (s.snap || s.snapHash) { const b = s.snap && files[s.snap]; if (!b || SHA.sha256hex(b) !== s.snapHash) { snapsOk = false; if (badAt < 0) badAt = i; } }
      prev = s.hash;
    });
    if (prev !== m.chainHead) chainOk = false;
    add("chain", chainOk, chainOk ? "All " + m.steps.length + " entries (steps, pauses and resumes) link up in order" : "The step chain breaks at step " + (badAt + 1) + ": steps were edited, removed or reordered");
    add("snapshots", snapsOk, snapsOk ? "Every snapshot matches its recorded hash" : "A snapshot was changed or is missing (step " + (badAt + 1) + ")");
    add("clock", orderOk, orderOk ? "Step times run forward" : "Step times go backwards somewhere");

    // signature
    let sigOk = false;
    try { sigOk = !!m.final && nacl.sign.detached.verify(SHA.utf8(signedText(m)), unb64(m.signature), unb64(m.artistKey)); } catch (e) { sigOk = false; }
    add("signature", sigOk, sigOk ? "Signed by artist key " + artistId(m.artistKey) : "The signature does not match: the record was changed after signing, or never finished");
    if (m.artistId && m.artistId !== artistId(m.artistKey)) add("artist", false, "Artist ID label does not match the key");

    // artwork
    if (artwork) {
      const ok = !!m.final && SHA.sha256hex(artwork) === m.final.hash;
      add("artwork", ok, ok ? "This image is the exact file the record ends with" : "This image is not the file the record ends with (edited, resized or re-saved?)");
    }
    return done();

    function done() {
      const ok = checks.length > 0 && checks.every((c) => c.ok);
      return { ok, checks, manifest: m || null, stats: m ? stats(m) : null, files: files || {}, limits: LIMITS.slice() };
    }
  }

  function stats(m) {
    const steps = m.steps || [];
    let active = 0, pauses = 0, sessions = steps.length ? 1 : 0, maxLayers = 0;
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1], b = steps[i];
      const gap = (Date.parse(b.t) - Date.parse(a.t)) / 1000;
      if (a.kind === "pause") { pauses++; sessions++; continue; }
      if (gap > IDLE_GAP_S) sessions++; else if (gap > 0) active += gap;
    }
    steps.forEach((s) => { if (s.layers > maxLayers) maxLayers = s.layers; });
    const work = steps.filter((s) => s.kind === "step");
    return {
      steps: work.length, snapshots: steps.filter((s) => s.snap).length, activeSeconds: Math.round(active), sessions, pauses, maxLayers,
      process: processStats(m),
      first: steps.length ? steps[0].t : m.startedAt, last: m.final ? m.final.t : steps.length ? steps[steps.length - 1].t : m.startedAt,
    };
  }
  // ---------- process stats (2.0) ----------
  // What an AI "speed art" fake tends to lack: undos, erasing, layer work and tool changes. Counted from step
  // names and the history position; a folder-watch record (no history) reports undos as null.
  const ERASE = /eras|^clear|cut pixels|delete selection|content-aware fill|^delete$/i;
  const PAINT = /brush|pencil|smudge|clone stamp|healing|paint bucket|gradient|dodge|burn|sponge|blur tool|sharpen tool|history brush|^stroke/i;
  function processStats(m) {
    const steps = (m.steps || []).filter((s) => s.kind === "step");
    let undos = 0, erases = 0, paint = 0, layerAdds = 0, layerRemoves = 0, hasHist = false, prevHist = null, prevLayers = null;
    const tools = new Set();
    steps.forEach((s) => {
      if (s.back > 0) { hasHist = true; undos += s.back; }
      else if (s.hist != null) { hasHist = true; if (prevHist != null && s.hist < prevHist) undos++; }
      if (s.hist != null) { hasHist = true; prevHist = s.hist; }
      if (/^(undo|step backward)/i.test(s.name)) undos++;
      if (ERASE.test(s.name)) erases++;
      if (PAINT.test(s.name)) paint++;
      if (prevLayers != null && s.layers) { if (s.layers > prevLayers) layerAdds += s.layers - prevLayers; else if (s.layers < prevLayers) layerRemoves += prevLayers - s.layers; }
      if (s.layers) prevLayers = s.layers;
      const tool = String(s.name).replace(/^Saved .*/, "Save").trim();
      if (tool) tools.add(tool);
    });
    return { undos: hasHist || undos ? undos : null, erases, paint, layerAdds, layerRemoves, layerChanges: layerAdds + layerRemoves, tools: tools.size };
  }
  function fmtDuration(s) { const h = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60); return h ? h + " h " + mm + " min" : mm + " min"; }

  const api = { FORMAT, LIMITS, IDLE_GAP_S, createSession, verify, stats, processStats, newKey, seedFrom, artistId, canon, b64, unb64, fmtDuration, stepHash };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ProofRecord = api;
})(typeof self !== "undefined" ? self : this);
