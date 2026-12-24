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

// a closed outline from the right half of a symmetric shape (points from top centre, down the figure's left side)
const mirrorHalf = (half, cx = 256) => [...half, ...half.slice().reverse().map(([x, y]) => [2 * cx - x, y])];

// "Nova the spacewalker": the drawing Figure Lab opens with. Drawn the way the Draw for 3D guide asks: A-pose,
// flat colours, a separate part for each limb, hands and boots as their own parts so they get their own bones.
export function sampleNova() {
  const suit = "#e9edf2", trim = "#f07a2b", dark = "#323b46", visor = "#16212d";
  const torso = mirrorHalf([[256, 168], [282, 170], [306, 180], [322, 196], [322, 224], [312, 252], [302, 288], [300, 316], [308, 342], [306, 364], [282, 376], [262, 378]]);
  return {
    name: "Nova the spacewalker",
    parts: [
      { name: "Body", kind: "body", color: suit, layer: 0, outline: torso },
      { name: "Helmet", kind: "head", color: suit, layer: 0.3, outline: ellipse(256, 116, 50, 54, 48) },
      { name: "Visor", kind: "other", color: visor, layer: 0.8, outline: ellipse(256, 122, 34, 25, 40) },
      { name: "Arm R", kind: "arm", color: suit, layer: 0.6, outline: capsule([214, 200], [158, 336], 19, 14) },
      { name: "Arm L", kind: "arm", color: suit, layer: 0.6, outline: capsule([298, 200], [354, 336], 19, 14) },
      { name: "Glove R", kind: "other", color: dark, layer: 0.7, outline: ellipse(152, 354, 17, 21, 32) },
      { name: "Glove L", kind: "other", color: dark, layer: 0.7, outline: ellipse(360, 354, 17, 21, 32) },
      { name: "Leg R", kind: "leg", color: suit, layer: -0.3, outline: capsule([230, 352], [224, 556], 27, 20) },
      { name: "Leg L", kind: "leg", color: suit, layer: -0.3, outline: capsule([282, 352], [288, 556], 27, 20) },
      { name: "Boot R", kind: "other", color: trim, layer: -0.2, outline: mirrorHalf([[222, 548], [244, 552], [250, 576], [250, 604], [222, 610]], 222).map(([x, y]) => [x, y]) },
      { name: "Boot L", kind: "other", color: trim, layer: -0.2, outline: mirrorHalf([[290, 548], [312, 552], [318, 576], [318, 604], [290, 610]], 290) }
    ],
    details: [
      // chest panel, belt, knee pads and the orange arm bands
      { color: dark, width: 4, pts: [[232, 214], [280, 214], [284, 256], [228, 256], [232, 214]] },
      { color: trim, width: 7, pts: [[244, 228], [268, 228]] },
      { color: dark, width: 6, pts: [[204, 328], [232, 334], [256, 336], [280, 334], [308, 328]] },
      { color: trim, width: 8, pts: [[180, 262], [196, 270]] },
      { color: trim, width: 8, pts: [[316, 270], [332, 262]] },
      { color: dark, width: 5, pts: [[212, 452], [240, 452]] },
      { color: dark, width: 5, pts: [[272, 452], [300, 452]] },
      { color: "#ffffff", width: 4, pts: [[236, 110], [248, 104]] }
    ],
    // side view for Turnaround: helmet, chest with its life-support pack, legs, boots
    side: mirrorHalf([[256, 62], [286, 70], [304, 96], [306, 134], [292, 166], [300, 186], [330, 196], [338, 250], [330, 312], [296, 350], [288, 420], [284, 548], [300, 580], [304, 608], [256, 610]])
      .map(([x, y], i, a) => (i >= a.length / 2 ? [x + (y > 180 && y < 330 ? -26 : y > 330 ? 4 : 0), y] : [x, y]))
  };
}
