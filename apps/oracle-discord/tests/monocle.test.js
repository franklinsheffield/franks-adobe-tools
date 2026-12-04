// House monocles (Frank approved 2026-12-04): one per House host, each its own shape, on a loose chain with the shared
// crescent clasp (a tap target for the disguise ring clue). The Oracle's face is amethyst now; gold is Magister Vell's.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { monocleSvg, MONOCLE_HOSTS, SHAPES, MONOCLE_CSS, rimOnly } from "../src/oracle/monocle.js";
import { HOST_IDS } from "../activity/src/hosts/disguise.js";
import { figureSvg, portraitSvg } from "../src/oracle/figure.js";
import { AVATAR_LOOK } from "../activity/src/looks.js";

test("every House host has a monocle; hosts outside the Houses do not", () => {
  assert.deepEqual([...MONOCLE_HOSTS].sort(), [...HOST_IDS].sort());
  for (const h of MONOCLE_HOSTS) {
    const s = monocleSvg(h, { id: "x", alts: true });
    for (const part of ["mn-lens", "mn-chain", "mn-chain-drop", "mn-charm", "mn-glint", "mn-fog", 'data-tap="ring"', "mn-alt3"]) assert.ok(s.includes(part), `${h} lacks ${part}`);
    assert.ok(s.includes('id="x-mn-rim"') && s.includes('id="x-mn-glass"'), `${h}: ids carry the svg prefix`);
  }
  assert.equal(monocleSvg("ilsa"), "");
});

test("each House's lens has its own outline", () => {
  const outlines = MONOCLE_HOSTS.map((h) => rimOnly(h));
  assert.equal(new Set(outlines).size, MONOCLE_HOSTS.length);
  for (const h of MONOCLE_HOSTS) { // the lens covers the eye (x 160..240 at y 152)
    const [l] = SHAPES[h](Math.PI), [r] = SHAPES[h](0);
    assert.ok(l <= 158 && r >= 242, `${h} lens too narrow`);
  }
});

test("glass and rim follow the host's shelves; Rook's glass is tinted black", () => {
  assert.ok(monocleSvg("alchemist", { glass: "#123456" }).includes('stop-color="#123456"'));
  assert.ok(monocleSvg("observatory", { rim: "#C9CED8" }).includes('stop-color="#C9CED8"'));
  assert.match(monocleSvg("parlour"), /stop-color="#05030a" stop-opacity="0\.9"/);
});

test("the monocle drops on wow and dizzy, and calms down for reduced motion", () => {
  for (const m of ["wow", "dizzy"]) assert.ok(MONOCLE_CSS.includes(`[data-mood="${m}"] .h-monocle .mn-lens`));
  assert.ok(MONOCLE_CSS.includes("prefers-reduced-motion"));
});

test("the Oracle's face is amethyst (figure, classic look, portrait with monocle); the twins keep gold", () => {
  assert.ok(figureSvg().includes("#A87BE6") && !figureSvg().includes("#E9B947"));
  assert.deepEqual(AVATAR_LOOK.classic.face, ["#EBD9FF", "#A87BE6", "#3A1A6E"]);
  assert.ok(portraitSvg().includes("mn-oracle"));
  assert.ok(readFileSync(new URL("../activity/src/hosts/hall.js", import.meta.url), "utf8").includes('stops("face", ["#FFE7A0"'));
});

test("Vell's goggle and Altair's eyepiece are replaced by their monocles", () => {
  const A = readFileSync(new URL("../activity/src/hosts/alchemist.js", import.meta.url), "utf8"), O = readFileSync(new URL("../activity/src/hosts/observatory.js", import.meta.url), "utf8");
  assert.ok(!A.includes('class="hv-goggle"') && A.includes("monocle: (p)"));
  assert.ok(!O.includes('class="ha-piece"') && O.includes("monocle: (p)"));
});

test("rename: the game is The Scholar's Path, the Oracle's host is Oracle Iris, other Houses rename her", async () => {
  const { HOSTS } = await import("../activity/src/hosts/index.js");
  const html = readFileSync(new URL("../activity/src/index.html", import.meta.url), "utf8");
  assert.ok(html.includes("<title>The Scholar's Path</title>") && html.includes("ORACLE IRIS"));
  assert.equal(HOSTS.find((h) => h.id === "oracle").name, "Oracle Iris");
  for (const h of HOSTS.filter((x) => x.rename)) assert.equal(h.rename("Ask Oracle Iris."), `Ask ${h.name}.`);
});
