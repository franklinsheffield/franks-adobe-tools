// Copies three.js addons into renderer/vendor (electron-builder drops node_modules/*/examples).
import { cpSync, rmSync } from 'node:fs';
const src = new URL('../node_modules/three/examples/jsm/', import.meta.url);
const dst = new URL('../renderer/vendor/three-addons/', import.meta.url);
rmSync(dst, { recursive: true, force: true });
cpSync(src, dst, { recursive: true });
console.log('vendored three addons');
