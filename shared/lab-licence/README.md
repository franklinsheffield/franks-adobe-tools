# Lab licence client

Licence keys sold by the Lab Store (private repo `lab-store`, `src/lib/licence-key.ts`) unlock the Labs:
Lab Studio (Pixel or Proof key), Material Lab, Mosh Lab, the Proof Lab panel and the nine Photoshop effect panels.

- `licence.js`: key check (Ed25519 via TweetNaCl, offline), trial clock, online activation (3 computers),
  30-day re-check, refunds turn a key off. Works in Electron and UXP.
- `licence-ui.js`: Licence button, trial banner and Licence window for the Electron apps, plus the
  "LAB TRIAL" mark (`markRGBA` for pixels, `markIndex` for GIF palette frames).
- `gate.js`: the free week, the Licence card and the check in front of Apply for the Photoshop panels.
- Copies: `node tools/sync-licence.js` (tests/lab-licence.js fails if a copy is stale).

**Off in this repo.** `PUBLIC_KEY_PEM` is empty, so private builds have no trial clock, no card and no mark.
Store builds get the key at build time, never in git:

    node tools/build-store.js public-key.pem out/        # ten Photoshop .ccx files, with the store's plugin ids
    node tools/build-store.js --apps public-key.pem      # then npm run dist:mac / dist:win in each app, then git checkout apps

Policy (`POLICY`): everything works for 7 days from first open, with no card and no account, and nothing renews.
After that the apps mark exports (`trial-watermark`), the Photoshop panels stop applying but still preview
(`trial-lock`), and Proof Lab cannot start new records but still finishes and verifies old ones.
A key works on 3 computers. The computer id is a hash of the home folder and memory size, the same in every Lab.
Headless checks: `LAB_LICENCE_FORCE_MARK=1` (mark on), `LAB_LICENCE_OPEN=1` (open the window).
