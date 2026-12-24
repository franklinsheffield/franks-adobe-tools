# Lab Link

How the Lab apps hand work to each other. Plain files in `Documents/Lab`: no server, no account, and every app still works alone.

| From | Button | To | Sent again |
| --- | --- | --- | --- |
| Figure Lab | Send to Pixel Scape | Pixel Scape scene | The character updates where it stands. Place, turn, finish, layers and moves stay |
| Material Lab | Send to Pixel Scape | Pixel Scape library, Shaders | Every object wearing it updates. Tiling, blend and dials you moved stay |
| Pixel Scape | Send to Lab Studio, Send to Mosh Lab (on a finished film; pictures go to Lab Studio with their passes) | Opens there | The clip updates. Effects or layers stay |
| Lab Studio | Send to Mosh Lab | Opens there | The clip updates. Layers stay |

The same thing is the same item because it keeps its id: in the `.figlab` file, in the material, in the `.wbscene` file (Save as
makes a new one), and for Lab Studio from the film it came from.

## Files

```
Documents/Lab/
  Library/Characters | Materials | Films | Pictures/<name>-<id>/
    lab.json          the card
    r1/ r2/ ...       the files of each version; the last 5 stay
  Inbox/<app>/<id>.json   "this item is for you"; the app deletes it when it has it
```

`lab.json`: `{ lab: 1, id, rev, kind, name, from: { app, version }, files: [{ role, file }], settings, sources: [{ id, rev }], meta, created, changed }`.
`lab` is the format number. A newer one is refused with a message and never overwritten. Fields a version doesn't know are kept.

| Kind | Roles |
| --- | --- |
| character | `model` (.glb with bones), `source` (.figlab) |
| material | `colour` `normal` `height` `rough` `metal` `ao`, `photo`; `settings` = the Material Lab dials |
| film | `film` (.mp4) |
| picture | `picture`, then its passes: `depth`, ... |

## Saved looks

`Documents/Lab/Looks/<tool>.json` = `[{ name, tool, p }]`, the file the Photoshop panels already export. One file per tool; stacks are in `stacks.json`.

| Where | How it takes part |
| --- | --- |
| Lab Studio, Mosh Lab, Material Lab | By themselves. Looks from before are copied in once; the old file stays |
| After Effects console | By itself |
| Photoshop panels, Premiere console | After **Share looks**: pick Documents once |
| OBS dock | **Load shared looks**: pick the files. It reads them, it doesn't save there |

- `halo-3.json` holds the Halo looks of After Effects, Premiere and OBS. Glow 4.0 (`mobglow.json`) has other dials.
- Two different looks with one name: the second is kept as "name (app)". Deleting a look deletes it for every app.
- Code: `shared/looks-shared.js` (the list work), `shared/looks-folder.js` (Adobe panels), `shared/lab-state/looks.js` (apps).
  Tests: `tests/shared-looks.js` in the suite, `tests/shared-looks-apps.js` in the real apps.

## Rules

- Files first, card last: the card is renamed into place, so a reader sees the old version or the new one, never a mix.
- An app looks in its inbox once a second, not while it renders, and also finds what was sent while it was closed.
- Opening something new over open work asks first (Open / Later). An update of what is already open does not ask.
- Undo in Pixel Scape brings the version before back. A character reshaped in Pixel Scape is never overwritten: the new version is added beside it.
- On a Mac the receiving app is brought to the front when it is installed. On other systems the message says which app to open.

## Changing it

Edit here, then `node tools/sync-lab-link.js` (copies into the five apps). `tests/lab-link.js` runs with the suite and fails on stale copies.
`tests/lab-link-apps.js` drives the five real apps through every route; how to run it is at its top.
`LAB_DOCS=<folder>` stands in for Documents and keeps apps from opening each other.

## Checks on a computer in use

`LAB_HIDDEN=1` starts any of the five apps with no window and no Dock icon, and keeps them from opening Finder or a browser. `tests/lab-link-apps.js` and `tests/shared-looks-apps.js` set it by themselves on a Mac (`LAB_SHOW=1` shows the windows).
