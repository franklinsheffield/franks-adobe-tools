// The Scholar's Path sigil (app icon, 2026-12-04): an open book at the foot of a road that climbs past the five House
// doors, in each House's accent, inside the gold ring. Writes brand/scholars-path/icon.svg + icon-1024.png.
import { writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
const DOORS = [["#FF4FB3", 150, 330, 0.8], ["#E89A55", 362, 330, 0.8], ["#8FB8FF", 186, 220, 0.62], ["#C3A6FF", 326, 220, 0.62], ["#E8483B", 256, 150, 0.5]];
const door = ([c, x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-40 60V-10A40 40 0 0 1 40 -10V60Z" fill="#120a26" stroke="${c}" stroke-width="7"/><path d="M-26 60V-6A26 26 0 0 1 26 -6V60" fill="${c}" opacity=".28"/><circle cx="16" cy="24" r="5" fill="${c}"/></g>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs><radialGradient id="sky" cx="50%" cy="38%" r="65%"><stop offset="0" stop-color="#3a1f72"/><stop offset=".6" stop-color="#1b0f3a"/><stop offset="1" stop-color="#07050F"/></radialGradient>
<linearGradient id="road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FADE8C" stop-opacity=".25"/><stop offset="1" stop-color="#F2B63C"/></linearGradient>
<clipPath id="disc"><circle cx="256" cy="256" r="238"/></clipPath></defs>
<g clip-path="url(#disc)"><rect width="512" height="512" fill="url(#sky)"/>
${Array.from({ length: 40 }, (_, i) => { let s = (i * 7919) % 997; const x = 30 + (s * 13) % 452, y = 30 + (s * 29) % 220; return `<circle cx="${x}" cy="${y}" r="${1 + (s % 3) * 0.6}" fill="#F4F1FF" opacity="${0.3 + (s % 5) / 10}"/>`; }).join("")}
<path d="M226 400 C236 300 250 240 252 150 L260 150 C262 240 276 300 286 400Z" fill="url(#road)"/>
<path d="M256 400 C258 330 256 250 256 158" stroke="#07050F" stroke-width="2" stroke-dasharray="8 10" opacity=".5"/>
${DOORS.map(door).join("")}
<g transform="translate(256 410)"><path d="M0 -6C-40 -26 -92 -22 -120 -6V42C-92 26 -40 22 0 42Z" fill="#F1E4C6" stroke="#E2B04A" stroke-width="4"/><path d="M0 -6C40 -26 92 -22 120 -6V42C92 26 40 22 0 42Z" fill="#F8EED6" stroke="#E2B04A" stroke-width="4"/>
${[0, 1, 2].map((i) => `<path d="M-100 ${6 + i * 10}C-74 ${-4 + i * 10} -36 ${-2 + i * 10} -14 ${8 + i * 10}M14 ${8 + i * 10}C36 ${-2 + i * 10} 74 ${-4 + i * 10} 100 ${6 + i * 10}" stroke="#8a6a4a" stroke-width="2" fill="none" opacity=".6"/>`).join("")}<path d="M0 -6V42" stroke="#E2B04A" stroke-width="3"/></g>
</g>
<circle cx="256" cy="256" r="244" fill="none" stroke="#E2B04A" stroke-width="10"/><circle cx="256" cy="256" r="230" fill="none" stroke="#E2B04A" stroke-width="2.4" opacity=".8"/>
</svg>`;
writeFileSync(new URL("../brand/scholars-path/icon.svg", import.meta.url), svg);
const png = new Resvg(svg, { fitTo: { mode: "width", value: 1024 } }).render().asPng();
writeFileSync(new URL("../brand/scholars-path/icon-1024.png", import.meta.url), png);
console.log("icon-1024.png", png.length, "bytes");
