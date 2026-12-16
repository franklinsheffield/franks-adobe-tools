# Lab licence client (Labs 2.0)

Licence keys sold by the Lab Store (private repo `lab-store`, `src/lib/licence-key.ts`) unlock the Labs:
Lab Studio (Pixel or Proof key), Material Lab, Mosh Lab and the Proof Lab Photoshop panel.

- `licence.js`: key check (Ed25519 via TweetNaCl, offline), trial clock, online activation (3 computers),
  30-day re-check, refunds turn a key off. Works in Electron and UXP.
- `licence-ui.js`: Licence button, trial banner and Licence window for the Electron apps, plus the
  "LAB TRIAL" mark (`markRGBA` for pixels, `markIndex` for GIF palette frames).
- Copies: `node tools/sync-licence.js` (tests/lab-licence.js fails if a copy is stale).

**Shipped OFF.** `PUBLIC_KEY_PEM` is empty, so there is no trial clock, no banner and no mark until the store
is live. To turn licensing on: generate `LICENCE_PRIVATE_KEY` for the store, paste its public key
(GET /api/licence/public-key) into `PUBLIC_KEY_PEM`, run `node tools/sync-licence.js`, rebuild the apps.

Policy (`POLICY.mode`): `trial-watermark` (14-day full trial, then exports are marked), `watermark`, `lock`,
`reminder`. Proof Lab records are never marked: past the trial an unlicensed panel cannot start new records.
Headless checks: `LAB_LICENCE_FORCE_MARK=1` (mark on), `LAB_LICENCE_OPEN=1` (open the window).
