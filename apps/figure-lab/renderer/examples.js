// The Example cast: finished, rigged characters (CC0, free for any use, including commercial) that open straight into
// Rig + Motion. They show what a good figure looks like and give every move, camera and export something worth seeing.
// Files: ../examples/*.glb (from web-pipeline-assets, unpacked so Figure Lab can read them). Credits: ../examples/CREDITS.md
import { exampleFigure, paintTexture, TEX } from "../src/example.js";

export const CAST = [
  { id: "spacesuit", name: "Spacewalker", note: "Suit, helmet and pack", by: "Quaternius" },
  { id: "sci-fi", name: "Pilot", note: "Sci-fi flight suit", by: "Quaternius" },
  { id: "adventurer", name: "Ranger", note: "Hood, boots and belt", by: "Quaternius" },
  { id: "cyberpunk", name: "Runner", note: "Cyberpunk jacket", by: "Quaternius" },
  { id: "rae-astronaut", name: "Rae", note: "Red panda astronaut", by: "Quaternius" },
  { id: "robot", name: "Bolt", note: "Expressive robot", by: "Tomás Laulhé (Quaternius)" }
];
export const LICENCE = "CC0 1.0: free for any use, including commercial. No credit needed, though we credit the makers.";

const fs = require("fs"), path = require("path"), { fileURLToPath } = require("url");
// examples/ sits next to renderer/ in the app folder (and inside the packaged app)
const dir = () => fileURLToPath(new URL("../examples/", import.meta.url));
export const thumbURL = (id) => new URL("../examples/thumbs/" + id + ".jpg", import.meta.url).href;

// a Figure Lab figure { mesh, rig, skin, texture, engine } for one member of the cast (or any humanoid .glb's bytes)
export async function loadExample(idOrBytes) {
  const bytes = typeof idOrBytes === "string" ? fs.readFileSync(path.join(dir(), idOrBytes + ".glb")) : idOrBytes;
  const e = exampleFigure(bytes);
  const c = document.createElement("canvas"); c.width = TEX; c.height = TEX;
  let img = null;
  if (e.paint.image) { try { img = await createImageBitmap(new Blob([e.paint.image.bytes], { type: e.paint.image.mime })); } catch (err) { img = null; } }
  paintTexture(c.getContext("2d"), e.paint, img);
  return { mesh: e.mesh, rig: e.rig, skin: e.skin, texture: c, engine: "example" };
}

// the picker: a sheet of cards over the window
export function openCast(onPick) {
  const old = document.getElementById("castSheet"); if (old) old.remove();
  const sheet = document.createElement("div"); sheet.id = "castSheet"; sheet.className = "cast-sheet";
  const box = document.createElement("div"); box.className = "cast-box card"; sheet.appendChild(box);
  const h = document.createElement("h2"); h.textContent = "Example cast"; box.appendChild(h);
  const p = document.createElement("p"); p.className = "hint"; p.textContent = "Finished, rigged characters. Pick one to pose it, give it moves from the library and export it. " + LICENCE; box.appendChild(p);
  const grid = document.createElement("div"); grid.className = "cast-grid"; box.appendChild(grid);
  for (const m of CAST) {
    const b = document.createElement("button"); b.className = "cast-card";
    const im = document.createElement("img"); im.src = thumbURL(m.id); im.alt = ""; im.onerror = () => { im.remove(); };
    const t = document.createElement("strong"); t.textContent = m.name;
    const s = document.createElement("span"); s.textContent = m.note + " · " + m.by;
    b.append(im, t, s); b.onclick = () => { sheet.remove(); onPick(m); };
    grid.appendChild(b);
  }
  const close = document.createElement("button"); close.textContent = "Close"; close.className = "cast-close"; close.onclick = () => sheet.remove(); box.appendChild(close);
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.remove(); });
  document.body.appendChild(sheet);
  return sheet;
}
