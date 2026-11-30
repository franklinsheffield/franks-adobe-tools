// The Essence store by House (store.js houseStore): Shared plus one tab per House, every shelf filed somewhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, registerShelf, houseStore, houseOf } from "../activity/src/store.js";
import { HOSTS } from "../activity/src/hosts/index.js";

// A few rooms' shelves, tagged with their room as main.js does.
registerShelf({ kind: "zz-alc", label: "⚗️ Alchemy test", items: [{ id: "zz-alc-1", name: "a", price: 5 }] }, { room: "alchemy" });
registerShelf({ kind: "zz-pos", label: "👻 Possession test", items: [{ id: "zz-pos-1", name: "p", price: 5 }] }, { room: "possession" });
registerShelf({ kind: "zz-hub", label: "♟ Hub-only test", items: [{ id: "zz-hub-1", name: "h", price: 5 }] }, { room: "boardroom" });
registerShelf({ kind: "zz-loose", label: "? Loose", items: [{ id: "zz-loose-1", name: "l", price: 5 }] });
HOSTS.forEach((h) => (h.shelves || []).forEach((sh) => registerShelf(sh, { host: h.id })));

test("store opens with Shared, then the Oracle Chamber, then the four Houses", () => {
  const hs = houseStore(HOSTS);
  assert.deepEqual(hs.map((h) => h.id), ["shared", "oracle", "alchemist", "observatory", "parlour", "scriptorium"]);
  for (const h of hs) assert.ok(h.accent && h.groups.every((g) => g.kinds.length), h.id + " has a colour and no empty sections");
});

test("every shelf lands in at least one House", () => {
  const hs = houseStore(HOSTS), all = new Set(hs.flatMap((h) => h.kinds));
  for (const [k] of KINDS) assert.ok(all.has(k), k + " has a House");
});

test("host shelves sit with their host, room shelves with every House that holds the room", () => {
  const hs = houseStore(HOSTS), H = (id) => hs.find((h) => h.id === id);
  assert.ok(H("alchemist").groups[0].kinds.includes("coat") && !H("oracle").kinds.includes("coat"));
  assert.ok(H("observatory").kinds.includes("obssky") && H("scriptorium").kinds.includes("ink") && H("parlour").kinds.includes("gown"));
  assert.ok(H("alchemist").kinds.includes("zz-alc") && !H("oracle").kinds.includes("zz-alc"));
  for (const id of ["alchemist", "observatory", "parlour", "scriptorium"]) assert.ok(H(id).kinds.includes("zz-pos"), "possession in " + id);
  assert.ok(H("oracle").groups.find((g) => g.label.includes("Game rooms")).kinds.includes("zz-hub"), "rooms only the Oracle holds stay in the Chamber");
  assert.ok(H("oracle").kinds.includes("zz-loose") && H("oracle").kinds.includes("outfit") && H("oracle").kinds.includes("moon"));
  assert.ok(H("shared").kinds.includes("featured") && H("shared").kinds.includes("cardback"));
});

test("a shelf in several Houses opens in the House you're browsing", () => {
  const hs = houseStore(HOSTS);
  assert.equal(houseOf("zz-pos", hs, "scriptorium").id, "scriptorium");
  assert.equal(houseOf("zz-pos", hs, "oracle").id, "alchemist");
  assert.equal(houseOf("outfit", hs, "alchemist").id, "oracle");
});
