// "Pip the courier": the example character Figure Lab opens with, drawn as part outlines on a 512 x 640 page.
export const PAGE = { w: 512, h: 640 };

const ellipse = (cx, cy, rx, ry, n = 40, wob = 0) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, r = 1 + wob * Math.sin(a * 3 + 1);
  return [cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r];
});
// a limb as a rounded capsule from a to b with radius r
const capsule = (a, b, r0, r1 = r0, n = 14) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, px = -uy, py = ux, out = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 + (i / n) * Math.PI; out.push([a[0] + (Math.cos(t) * ux + Math.sin(t) * px) * -r0 * -1, a[1] + (Math.cos(t) * uy + Math.sin(t) * py) * -r0 * -1]); }
  for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + (i / n) * Math.PI; out.push([b[0] + (Math.cos(t) * ux + Math.sin(t) * px) * r1, b[1] + (Math.cos(t) * uy + Math.sin(t) * py) * r1]); }
  return out;
};

export function samplePip() {
  return {
    name: "Pip the courier",
    parts: [
      { name: "Body", kind: "body", color: "#5aa9d6", layer: 0, outline: ellipse(256, 330, 78, 108, 48, 0.03) },
      { name: "Head", kind: "head", color: "#f2d0a4", layer: 0.4, outline: ellipse(256, 168, 66, 62, 44) },
      { name: "Arm R", kind: "arm", color: "#5aa9d6", layer: 0.9, outline: capsule([196, 270], [150, 410], 24, 20) },
      { name: "Arm L", kind: "arm", color: "#5aa9d6", layer: 0.9, outline: capsule([316, 270], [376, 170], 24, 20) },
      { name: "Leg R", kind: "leg", color: "#2c3e57", layer: -0.3, outline: capsule([222, 400], [214, 596], 30, 26) },
      { name: "Leg L", kind: "leg", color: "#2c3e57", layer: -0.3, outline: capsule([290, 400], [298, 596], 30, 26) }
    ],
    // detail lines drawn on top of the colours (eyes, mouth, belt, satchel strap)
    details: [
      { color: "#101418", width: 7, pts: [[232, 160], [233, 172]] },
      { color: "#101418", width: 7, pts: [[280, 160], [281, 172]] },
      { color: "#101418", width: 4, pts: [[238, 196], [250, 204], [262, 206], [274, 202], [282, 194]] },
      { color: "#ffd23f", width: 9, pts: [[196, 262], [236, 312], [280, 360], [318, 400]] },
      { color: "#101418", width: 5, pts: [[182, 372], [220, 380], [256, 382], [292, 380], [330, 372]] }
    ]
  };
}
