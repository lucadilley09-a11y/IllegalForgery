// Procedural abstract paintings. Every painting is a seed: the same seed always gives the same
// picture, so everyone in a room sees the same walls, and a new seed gives a whole new gallery.
// Each seed picks one of 20 simple compositions and one of 22 palettes, then rolls its own composition,
// which makes the pool effectively endless.

import * as THREE from 'three';
import { seededRandom } from './config.js';

// ground, four colours, ink
const PALETTES = [
  ['#e9dcc0', '#c8553d', '#2e4a62', '#e8b64a', '#6b8f71', '#2a2230'],
  ['#1f2a3a', '#e9c46a', '#e76f51', '#2a9d8f', '#f4e9d8', '#101820'],
  ['#f2e6d0', '#b23a48', '#2f5d62', '#d9a441', '#8a6a9e', '#2b2430'],
  ['#d9cbb0', '#3d5a80', '#ee6c4d', '#98c1d9', '#293241', '#1b1b24'],
  ['#efe3cf', '#7a9e7e', '#e07a5f', '#3d405b', '#f2cc8f', '#25222b'],
  ['#2b2d42', '#ef233c', '#edf2f4', '#8d99ae', '#d90429', '#14141c'],
  ['#f4ecd8', '#588157', '#a3b18a', '#bc6c25', '#dda15e', '#283618'],
  ['#e7d9c4', '#6d597a', '#b56576', '#e56b6f', '#eaac8b', '#2d2233'],
  ['#14213d', '#fca311', '#e5e5e5', '#fb8500', '#8ecae6', '#0b132b'],
  ['#efe6dd', '#8e9aaf', '#cbc0d3', '#dfbbb1', '#b56b6b', '#322a3a'],
  ['#c9b79c', '#264653', '#e9c46a', '#e76f51', '#f4a261', '#1c2b30'],
  ['#f1e9da', '#d62828', '#003049', '#f77f00', '#fcbf49', '#1a1a1a'],
  ['#d8e2dc', '#e5989b', '#6d6875', '#ffb4a2', '#b5838d', '#2b2a33'],
  ['#22223b', '#c9ada7', '#9a8c98', '#f2e9e4', '#4a4e69', '#14131f'],
  ['#f6f1e7', '#1d3557', '#e63946', '#a8dadc', '#457b9d', '#14202e'],
  ['#e8e1d3', '#386641', '#bc4749', '#f2e8cf', '#a7c957', '#1f2a1c'],
  ['#2d3142', '#ef8354', '#bfc0c0', '#4f5d75', '#ffffff', '#16181f'],
  ['#fdf0d5', '#c1121f', '#669bbc', '#780000', '#003049', '#1a1010'],
  ['#e0e1dd', '#415a77', '#778da9', '#1b263b', '#e07a5f', '#0d1b2a'],
  ['#f8edeb', '#d8a47f', '#9d8189', '#fec89a', '#6d6875', '#2a2430'],
  ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51', '#10222a'],
  ['#faf0ca', '#0d3b66', '#ee964b', '#f95738', '#f4d35e', '#0b2239'],
];

const TAU = Math.PI * 2;
const pick = (r, a) => a[Math.floor(r() * a.length)];
const between = (r, a, b) => a + r() * (b - a);

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// ---- Styles. Each draws onto g, a W x H canvas context. c = [ground, a, b, c, d, ink] ----
// Kept deliberately simple: a plain ground and two to four big flat shapes in strong colours, so a player with the
// sketchpad can get close enough to fool someone. Variety comes from 20 compositions x 22 palettes x the dice.

const STYLES = [];
const style = (fn) => STYLES.push(fn);
const cols = (r, c, dark, n) => {
  const pool = [c[1], c[2], c[3], c[4]];
  const out = [];
  while (out.length < n) { const k = pick(r, pool.filter((x) => !out.includes(x))); out.push(k); }
  return out;
};
const ground = (g, W, H, c, dark) => { g.fillStyle = dark ? c[5] : c[0]; g.fillRect(0, 0, W, H); };

// 1-2. Horizontal / vertical bands
for (const horizontal of [true, false]) {
  style((g, W, H, r, c, dark) => {
    ground(g, W, H, c, dark);
    const n = 3 + Math.floor(r() * 2), k = cols(r, c, dark, 3);
    for (let i = 0; i < n; i++) {
      g.fillStyle = k[i % 3];
      if (horizontal) g.fillRect(0, (H * i) / n, W, H / n + 1); else g.fillRect((W * i) / n, 0, W / n + 1, H);
    }
  });
}
// 3. One big circle
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  g.fillStyle = cols(r, c, dark, 1)[0];
  g.beginPath(); g.arc(W * between(r, 0.4, 0.6), H * 0.5, H * between(r, 0.28, 0.38), 0, TAU); g.fill();
});
// 4. Two circles
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.beginPath(); g.arc(W * 0.33, H * 0.5, H * 0.3, 0, TAU); g.fill();
  g.fillStyle = k[1]; g.beginPath(); g.arc(W * 0.68, H * 0.5, H * 0.22, 0, TAU); g.fill();
});
// 5. Diagonal split
style((g, W, H, r, c, dark) => {
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.fillRect(0, 0, W, H);
  g.fillStyle = k[1]; g.beginPath(); g.moveTo(W, 0); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
});
// 6. Sun over two hills
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 3);
  g.fillStyle = k[0]; g.beginPath(); g.arc(W * between(r, 0.3, 0.7), H * 0.32, H * 0.15, 0, TAU); g.fill();
  g.fillStyle = k[1]; g.fillRect(0, H * 0.62, W, H * 0.38);
  g.fillStyle = k[2]; g.beginPath(); g.moveTo(0, H * 0.62); g.quadraticCurveTo(W * 0.5, H * 0.3, W, H * 0.62); g.closePath(); g.fill();
});
// 7. Square in a square
style((g, W, H, r, c, dark) => {
  const k = cols(r, c, dark, 3);
  g.fillStyle = k[0]; g.fillRect(0, 0, W, H);
  g.fillStyle = k[1]; g.fillRect(W * 0.14, H * 0.14, W * 0.72, H * 0.72);
  g.fillStyle = k[2]; g.fillRect(W * 0.3, H * 0.3, W * 0.4, H * 0.4);
});
// 8. Four blocks
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 4);
  [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j], n) => { g.fillStyle = k[n]; g.fillRect(W * (0.08 + i * 0.44), H * (0.08 + j * 0.44), W * 0.4, H * 0.4); });
});
// 9. Big triangle
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  g.fillStyle = cols(r, c, dark, 1)[0];
  g.beginPath(); g.moveTo(W * 0.5, H * 0.12); g.lineTo(W * 0.85, H * 0.88); g.lineTo(W * 0.15, H * 0.88); g.closePath(); g.fill();
});
// 10. Plus sign
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  g.fillStyle = cols(r, c, dark, 1)[0];
  g.fillRect(W * 0.42, H * 0.1, W * 0.16, H * 0.8); g.fillRect(W * 0.2, H * 0.4, W * 0.6, H * 0.2);
});
// 11. Arch
style((g, W, H, r, c, dark) => {
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.fillRect(0, 0, W, H);
  g.fillStyle = k[1]; g.beginPath(); g.arc(W * 0.5, H * 0.52, H * 0.34, Math.PI, 0); g.lineTo(W * 0.5 + H * 0.34, H * 0.9); g.lineTo(W * 0.5 - H * 0.34, H * 0.9); g.closePath(); g.fill();
});
// 12. Circle and bar
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.fillRect(0, H * 0.66, W, H * 0.14);
  g.fillStyle = k[1]; g.beginPath(); g.arc(W * between(r, 0.3, 0.7), H * 0.38, H * 0.22, 0, TAU); g.fill();
});
// 13. Stripe across
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.beginPath(); g.moveTo(0, H * 0.7); g.lineTo(W, H * 0.2); g.lineTo(W, H * 0.45); g.lineTo(0, H * 0.95); g.closePath(); g.fill();
  g.fillStyle = k[1]; g.beginPath(); g.arc(W * 0.22, H * 0.26, H * 0.12, 0, TAU); g.fill();
});
// 14. Checker 2x2 with a dot
style((g, W, H, r, c, dark) => {
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.fillRect(0, 0, W, H);
  g.fillStyle = k[1]; g.fillRect(0, 0, W / 2, H / 2); g.fillRect(W / 2, H / 2, W / 2, H / 2);
  g.fillStyle = dark ? c[0] : c[5]; g.beginPath(); g.arc(W * 0.5, H * 0.5, H * 0.1, 0, TAU); g.fill();
});
// 15. Three circles in a row
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 3);
  for (let i = 0; i < 3; i++) { g.fillStyle = k[i]; g.beginPath(); g.arc(W * (0.2 + i * 0.3), H * 0.5, H * 0.14, 0, TAU); g.fill(); }
});
// 16. Wide band with a square above
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.fillRect(0, H * 0.55, W, H * 0.3);
  g.fillStyle = k[1]; g.fillRect(W * between(r, 0.25, 0.55), H * 0.15, W * 0.2, H * 0.3);
});
// 17. Half and half with a circle on the line
style((g, W, H, r, c, dark) => {
  const k = cols(r, c, dark, 3);
  g.fillStyle = k[0]; g.fillRect(0, 0, W / 2, H);
  g.fillStyle = k[1]; g.fillRect(W / 2, 0, W / 2, H);
  g.fillStyle = k[2]; g.beginPath(); g.arc(W / 2, H * 0.5, H * 0.24, 0, TAU); g.fill();
});
// 18. Corner quarter circle
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.beginPath(); g.moveTo(0, H); g.arc(0, H, H * 0.85, -Math.PI / 2, 0); g.closePath(); g.fill();
  g.fillStyle = k[1]; g.beginPath(); g.moveTo(W, 0); g.arc(W, 0, H * 0.4, Math.PI / 2, Math.PI); g.closePath(); g.fill();
});
// 19. Two tall bars
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  const k = cols(r, c, dark, 2);
  g.fillStyle = k[0]; g.fillRect(W * 0.2, H * 0.12, W * 0.2, H * 0.76);
  g.fillStyle = k[1]; g.fillRect(W * 0.55, H * 0.3, W * 0.25, H * 0.58);
});
// 20. Diamond
style((g, W, H, r, c, dark) => {
  ground(g, W, H, c, dark);
  g.fillStyle = cols(r, c, dark, 1)[0];
  g.beginPath(); g.moveTo(W * 0.5, H * 0.08); g.lineTo(W * 0.78, H * 0.5); g.lineTo(W * 0.5, H * 0.92); g.lineTo(W * 0.22, H * 0.5); g.closePath(); g.fill();
});

// ---- Public ----

// Draw painting number `seed` onto a canvas. Safe to call again on the same canvas with a new seed.
export function drawPainting(canvas, seed) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const r = seededRandom((seed * 2654435761) >>> 0);
  r(); r();
  const pal = pick(r, PALETTES);
  const dark = r() < 0.28;
  g.save();
  g.clearRect(0, 0, W, H);
  g.lineCap = 'butt'; g.lineJoin = 'miter'; g.globalAlpha = 1;
  pick(r, STYLES)(g, W, H, r, pal, dark);
  g.restore();

  // Age and canvas: grain, a few light flecks, darker edges.
  for (let i = 0; i < 90; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(20,10,0,0.06)';
    g.fillRect(Math.floor(r() * W), Math.floor(r() * H), 1 + Math.floor(r() * 3), 1);
  }
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
  v.addColorStop(0, 'rgba(30,15,0,0)');
  v.addColorStop(1, 'rgba(30,15,0,0.12)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}

// Pixel size a painting is drawn at. Copies are compared against the original at this size.
export function paintingCanvasSize(aspect) {
  return [256, Math.max(128, Math.round(256 / aspect))];
}

const TITLE_A = ['Quiet', 'Loud', 'Sleeping', 'Broken', 'Orange', 'Blue', 'Long', 'Late', 'Small', 'Nervous', 'Golden', 'Second', 'Borrowed', 'Slow', 'Winter', 'Sunday', 'Pale', 'Red', 'Green', 'Distant', 'Tender', 'Fading', 'Open', 'Last'];
const TITLE_B = ['Squares', 'Weather', 'Harbour', 'Argument', 'Noon', 'Hills', 'Orchard', 'Confession', 'Circles', 'Afternoon', 'Rooms', 'Static', 'Ferry', 'Lullaby', 'Fields', 'Parade', 'Garden', 'Window', 'Bridge', 'Shadow', 'Market', 'Tide', 'Harvest', 'Echo'];

// A name for the label beside the frame. Same seed, same name.
export function paintingTitle(seed) {
  const r = seededRandom((seed * 40503 + 7) >>> 0);
  r();
  return `${pick(r, TITLE_A)} ${pick(r, TITLE_B)}`;
}

export function makePaintingTexture(seed, aspect) {
  const c = document.createElement('canvas');
  const [cw, ch] = paintingCanvasSize(aspect);
  c.width = cw;
  c.height = ch;
  drawPainting(c, seed);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.shared = true; // also drawn on carried paintings; never disposed with a character
  return t;
}

export const PAINTING_STYLES = STYLES.length;
