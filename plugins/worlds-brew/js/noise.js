"use strict";
// Frank's Worlds Brew: deterministic value noise shared by terrains, clouds, water and textures.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function hash2(i, j) { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, oct, pers) { let a = 1, f = 1, s = 0, n = 0; for (let o = 0; o < oct; o++) { s += a * vnoise(x * f, y * f); n += a; a *= pers; f *= 2.03; } return s / n; }
// layered noise that repeats: x and y run 0..per and the edges match, for pictures that are tiled
function tileNoise(x, y, per) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, w = (n) => ((n % per) + per) % per;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1);
  const a = hash2(x0, y0), b = hash2(x1, y0), c = hash2(x0, y1), d = hash2(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function tileFbm(x, y, per, oct, pers) { let a = 1, f = 1, s = 0, n = 0; for (let o = 0; o < oct; o++) { s += a * tileNoise(x * f, y * f, per * f); n += a; a *= pers; f *= 2; } return s / n; }

module.exports = { clamp, hash2, vnoise, fbm, tileFbm };
