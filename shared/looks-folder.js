"use strict";
// The shared looks folder (Documents/Lab/Looks) for Adobe's UXP panels, which may only open folders the user picked once.
//   const F = createLooksFolder({ fsys, looks, load(): token or null, save(token or null) })
//   await F.start(); F.on; await F.connect(); await F.stop(); await F.read("crt-phaser"); await F.write("crt-phaser", list)
// Canonical copy: shared/. tools/sync-core.js copies it into the Photoshop panels, tools/build-premiere-console.js into the Premiere console.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LabLooksFolder = api;
})(typeof self !== "undefined" ? self : this, function () {
  function createLooksFolder(o) {
    let dir = null;
    const entry = async (d, name) => { try { return (await d.getEntries()).find((e) => e.name.toLowerCase() === name.toLowerCase()) || null; } catch (e) { return null; } };
    const sub = async (d, name) => (await entry(d, name)) || d.createFolder(name);
    // Documents, Documents/Lab or Documents/Lab/Looks: each of them ends in the same folder
    async function looksIn(d) {
      const name = String(d.name).toLowerCase(); if (name === "looks") return d;
      let at = d; for (const n of name === "lab" ? o.looks.FOLDER.slice(1) : o.looks.FOLDER) at = await sub(at, n);
      return at;
    }
    const api = {
      get on() { return !!dir; },
      // back to the folder picked earlier; false when there is none or it is gone
      async start() {
        dir = null; const token = await o.load(); if (!token) return false;
        try { dir = await o.fsys.getEntryForPersistentToken(token); await dir.getEntries(); } catch (e) { dir = null; }
        return !!dir;
      },
      async connect() { const d = await o.fsys.getFolder(); if (!d) return false; const at = await looksIn(d); await o.save(await o.fsys.createPersistentToken(at)); dir = at; return true; },
      async stop() { dir = null; await o.save(null); },
      async read(tool, as) {
        const f = await entry(dir, tool + ".json"); if (!f) return [];
        const s = await f.read(); try { return o.looks.parse(s, as || tool); } catch (e) { throw new Error(tool + ".json in Documents/Lab/Looks can't be read. Fix it or move it away."); }
      },
      async write(tool, list) { const f = await dir.createFile(tool + ".json", { overwrite: true }); await f.write(o.looks.write(list)); }
    };
    return api;
  }
  return { createLooksFolder };
});
