// build/icon.png: white glyph (a marionette cross-bar holding the Oracle's eye), lime glow, black tile, thin white stroke.
import { writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
const g = `<path d="M150 150 H362 M256 118 V182" stroke-width="22"/><path d="M160 150 L142 300 M256 182 V262 M352 150 L370 300" stroke-width="7"/><path d="M118 322 Q256 226 394 322 Q256 418 118 322Z" stroke-width="18"/><circle cx="256" cy="322" r="30" fill="#fff" stroke="none"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><filter id="b" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="16"/></filter></defs><rect x="26" y="26" width="460" height="460" rx="104" fill="#000" stroke="#fff" stroke-opacity=".85" stroke-width="5"/><g fill="none" stroke="#baff29" stroke-linecap="round" stroke-linejoin="round" filter="url(#b)">${g.replaceAll("#fff", "#baff29")}</g><g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${g}</g></svg>`;
writeFileSync(new URL("../build/icon.png", import.meta.url), new Resvg(svg, { fitTo: { mode: "width", value: 1024 } }).render().asPng());
