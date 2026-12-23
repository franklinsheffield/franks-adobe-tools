# Proof Lab 2.1 (PF-13)

A **process record** of how a piece was made, for artists who get asked "was this AI?". Spec (gate 1, approved
2026-12-16): https://claude.ai/artifact/MVkrSk5VaCrMCs6kR4kxKs

It is evidence of the process, not a certificate. The Verify page and the panel both list what a record cannot show.

## Parts

| Part | Where | What it does |
|---|---|---|
| Photoshop panel | `plugins/proof-lab` (UXP, PS 24.4+) | Start / Pause / Finish. Every history step is listed; a composite snapshot (max 1024 px) is kept at most once per snapshot gap. Finish exports a PNG (or uses your own exported file), signs the record and saves `<title>.proof` (Save to: ask every time, or straight into "My Proof Lab folder", picked once, with the date in the file names). |
| Lab Studio Proof mode | `apps/lab-studio/renderer/proof.js` | Watches the folder Procreate, Krita, Affinity or Clip Studio saves to. Every save is a step (file hash in the step name); image saves also keep a snapshot. |
| Verify page | `verify/proof-lab-verify.html` (one file, offline) | Drop a `.proof` (and optionally the posted image): checks the chain, snapshots, clock order, signature and final image, then plays the build-up. Saves a process card PNG and a step list CSV. |

## How a record works

- `js/record.js`: each step = time, name, layer count, snapshot hash and the previous step's hash (SHA-256, `js/sha256.js`).
  Editing, removing or reordering any step breaks the chain.
- An Ed25519 artist key (TweetNaCl, `js/nacl-fast.js`, public domain) is made on first run and kept in the plugin's data
  folder. It signs `format | chain head | final image hash | title`. The short artist ID (`PF-XXXX-XXXX`) is a hash of the public key.
  Back up the key from the panel to use the same ID on every computer.
- The unfinished record is journalled to the data folder after every step, so a Photoshop crash or restart can continue it.
- `.proof` = a plain zip (`js/zipstore.js`): `manifest.json`, `README.txt`, `snaps/*.png`.

## Develop

```
node tools/build-proof-verify.js     # rebuild the Verify page after editing js/ or verify/
node tools/sync-core.js              # after editing shared/
TEST_ONLY="Proof Lab" node tests/run.js
cd apps/lab-studio && npm run sync && npm test
```

Lab Studio headless check of Proof mode: `LS_SELFTEST=out.png LS_MODE=proof LS_IMAGE=<png> LS_WATCH=<empty dir> xvfb-run -a npx electron . --no-sandbox`.

## New in 2.1: the AI-use sheet

- **AI use** card (panel and Lab Studio): the artist picks Not stated, No AI used or Some AI used, ticks what AI did, and
  gets wording to post plus what YouTube, TikTok, Instagram/Facebook and Etsy ask for. "Save AI-use sheet" writes a text file.
- On Finish the answer goes into the record as `aiUse` and is signed with it (`signedText` in `js/record.js`), so adding,
  changing or removing it breaks the signature. It is the artist's own statement: nothing checks that it is true, and the
  Verify page says so. It is cleared after each piece, never reused.
- Records without a sheet are byte-for-byte what 2.0 made. Records **with** a sheet need a 2.1 Verify page: an older copy
  reports the signature as not matching.
- The rules live in `js/aiuse.js`, dated `RULES_READ`. They were read from the platforms' help pages (YouTube, TikTok, Meta,
  Etsy House Rules and Etsy's 22 October 2026 seller update). Instagram's December 2026 rule for photos comes from press
  reports that quote it (TechCrunch, PetaPixel), because Instagram's own post needs a login. Read the pages again before each release.

## New in 2.0

- **Signed replay video** (Verify page and Lab Studio: "Save replay video"): a WebM timelapse made from the record. Every frame shows its step number, time, name and step code (first 8 characters of the step hash); the end card shows the chain head and final-image hash. Anyone can match the frames to the .proof on the Verify page. Long records are sampled to about a minute.
- **Process stats** on the Verify page and process card: undos (Photoshop history position, counted even between snapshots), erases, paint steps, layer changes, step types. Folder-watch records show undos as not tracked.
- Records stay format `proof-lab/1`: the new optional step fields (`hist`, `back`) are left out of 1.0 records, so old records hash and verify exactly as before.

Not yet: Content Credentials (C2PA) export (needs a signing certificate), trusted timestamps, hosted verify site, Illustrator/AE recording.
