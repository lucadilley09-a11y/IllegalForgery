// Procedural abstract paintings. Every painting is a seed: the same seed always gives the same
// picture, so everyone in a room sees the same walls, and a new seed gives a whole new gallery.
// Each seed picks one of 14 styles and one of 14 palettes, then rolls its own composition,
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

const STYLES = [];
const style = (weight, fn) => { for (let i = 0; i < weight; i++) STYLES.push(fn); };

// Soft stacked fields of colour.
style(1, (g, W, H, r, c, dark) => {
  const bg = dark ? c[5] : pick(r, [c[1], c[2], c[4]]);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const n = 2 + Math.floor(r() * 2);
  let y = H * between(r, 0.08, 0.16);
  for (let i = 0; i < n; i++) {
    const h = (H * (0.78 - (n - 2) * 0.1)) / n * between(r, 0.85, 1.1);
    const col = pick(r, [c[0], c[3], c[1], c[2], c[4]].filter((x) => x !== bg));
    const x0 = W * between(r, 0.08, 0.14), x1 = W * between(r, 0.86, 0.92);
    for (let k = 7; k >= 0; k--) {
      g.fillStyle = rgba(col, k === 0 ? 0.92 : 0.1);
      g.fillRect(x0 - k * 2, y - k * 2, x1 - x0 + k * 4, h + k * 4);
    }
    y += h + H * 0.04;
  }
});

// Circles, triangles and lines on a pale ground, in a loose diagonal.
style(2, (g, W, H, r, c, dark) => {
  g.fillStyle = dark ? c[5] : c[0];
  g.fillRect(0, 0, W, H);
  const n = 11 + Math.floor(r() * 9);
  for (let i = 0; i < n; i++) {
    const x = W * r(), y = H * r(), s = Math.min(W, H) * between(r, 0.06, 0.3);
    const col = pick(r, [c[1], c[2], c[3], c[4]]);
    g.fillStyle = col; g.strokeStyle = dark ? c[0] : c[5];
    g.lineWidth = between(r, 1.5, 4);
    const kind = Math.floor(r() * 5);
    g.beginPath();
    if (kind === 0) { g.arc(x, y, s, 0, TAU); g.fill(); }
    else if (kind === 1) { g.arc(x, y, s, 0, TAU); g.stroke(); }
    else if (kind === 2) {
      const a = r() * TAU;
      g.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
      g.lineTo(x + Math.cos(a + 2.1) * s, y + Math.sin(a + 2.1) * s);
      g.lineTo(x + Math.cos(a + 4.2) * s, y + Math.sin(a + 4.2) * s);
      g.closePath(); g.fill();
    } else if (kind === 3) {
      g.save(); g.translate(x, y); g.rotate(r() * TAU);
      g.fillRect(-s * 0.5, -s * 0.25, s, s * 0.5); g.restore();
    } else {
      g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * W * 0.7, y + (r() - 0.5) * H * 0.7); g.stroke();
    }
  }
});

// A grid of blocks split by heavy ink lines.
style(1, (g, W, H, r, c) => {
  g.fillStyle = c[0];
  g.fillRect(0, 0, W, H);
  const cells = [];
  const split = (x, y, w, h, d) => {
    if (d === 0 || (w < W * 0.18 && h < H * 0.18) || r() < 0.12) { cells.push([x, y, w, h]); return; }
    if (w > h * (0.8 + r() * 0.5)) { const k = w * between(r, 0.3, 0.7); split(x, y, k, h, d - 1); split(x + k, y, w - k, h, d - 1); }
    else { const k = h * between(r, 0.3, 0.7); split(x, y, w, k, d - 1); split(x, y + k, w, h - k, d - 1); }
  };
  split(0, 0, W, H, 4);
  for (const [x, y, w, h] of cells) {
    if (r() < 0.45) { g.fillStyle = pick(r, [c[1], c[2], c[3], c[4]]); g.fillRect(x, y, w, h); }
  }
  g.strokeStyle = c[5];
  g.lineWidth = between(r, 5, 8);
  for (const [x, y, w, h] of cells) g.strokeRect(x, y, w, h);
});

// Poured and flung paint.
style(2, (g, W, H, r, c, dark) => {
  g.fillStyle = dark ? c[5] : c[0];
  g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = rgba(pick(r, [c[1], c[2], c[3], c[4], dark ? c[0] : c[5]]), 0.85);
    g.lineWidth = between(r, 1, 3.4);
    g.beginPath();
    let x = W * r(), y = H * r();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      const nx = x + (r() - 0.5) * W * 0.6, ny = y + (r() - 0.5) * H * 0.6;
      g.quadraticCurveTo(x + (r() - 0.5) * W * 0.5, y + (r() - 0.5) * H * 0.5, nx, ny);
      x = nx; y = ny;
    }
    g.stroke();
  }
  for (let i = 0; i < 90; i++) {
    g.fillStyle = rgba(pick(r, [c[1], c[2], c[3], c[4]]), 0.9);
    g.beginPath(); g.arc(W * r(), H * r(), between(r, 0.8, 4.5), 0, TAU); g.fill();
  }
});

// Concentric rings.
style(1, (g, W, H, r, c, dark) => {
  g.fillStyle = dark ? c[5] : c[0];
  g.fillRect(0, 0, W, H);
  const cx = W * between(r, 0.35, 0.65), cy = H * between(r, 0.35, 0.65);
  const cols = [c[1], c[2], c[3], c[4], dark ? c[0] : c[5]];
  let rad = Math.hypot(W, H) * 0.55;
  let i = Math.floor(r() * 5);
  while (rad > 6) {
    g.fillStyle = cols[i++ % cols.length];
    g.beginPath(); g.arc(cx, cy, rad, 0, TAU); g.fill();
    rad -= between(r, 8, 26);
  }
});

// Slanting bands, one block of them turned the other way.
style(1, (g, W, H, r, c) => {
  g.fillStyle = c[0];
  g.fillRect(0, 0, W, H);
  const bands = (x, y, w, h, ang, cols) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.translate(x + w / 2, y + h / 2); g.rotate(ang);
    const L = Math.hypot(W, H);
    let p = -L / 2, i = Math.floor(r() * cols.length);
    while (p < L / 2) {
      const t = between(r, 6, 26);
      g.fillStyle = cols[i++ % cols.length];
      g.fillRect(-L / 2, p, L, t);
      p += t;
    }
    g.restore();
  };
  const a = between(r, -0.9, 0.9);
  bands(0, 0, W, H, a, [c[0], c[1], c[0], c[2]]);
  bands(W * between(r, 0.2, 0.4), H * between(r, 0.2, 0.4), W * 0.4, H * 0.45, a + 1.4, [c[3], c[5], c[4], c[0]]);
});

// Cut-paper blobs.
style(2, (g, W, H, r, c, dark) => {
  g.fillStyle = dark ? c[5] : c[0];
  g.fillRect(0, 0, W, H);
  const n = 6 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const cx = W * between(r, 0.1, 0.9), cy = H * between(r, 0.1, 0.9), R = Math.min(W, H) * between(r, 0.12, 0.34);
    const pts = 7 + Math.floor(r() * 4);
    const ring = [];
    for (let k = 0; k < pts; k++) {
      const a = (k / pts) * TAU, rr = R * between(r, 0.55, 1.15);
      ring.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    g.fillStyle = pick(r, [c[1], c[2], c[3], c[4]]);
    g.beginPath();
    for (let k = 0; k < pts; k++) {
      const p0 = ring[k], p1 = ring[(k + 1) % pts];
      const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
      if (k === 0) g.moveTo(mx, my);
      const p2 = ring[(k + 1) % pts], p3 = ring[(k + 2) % pts];
      g.quadraticCurveTo(p2[0], p2[1], (p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2);
    }
    g.closePath(); g.fill();
  }
});

// Big sweeping brushstrokes.
style(2, (g, W, H, r, c, dark) => {
  g.fillStyle = dark ? c[5] : c[0];
  g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  const flow = between(r, -0.7, 0.7);
  for (let i = 0; i < 46; i++) {
    const x = W * between(r, -0.1, 1.1), y = H * between(r, -0.1, 1.1);
    const len = between(r, 0.2, 0.55) * W, a = flow + (r() - 0.5) * 0.7;
    g.strokeStyle = rgba(pick(r, [c[1], c[2], c[3], c[4], c[0], dark ? c[0] : c[5]]), between(r, 0.45, 0.85));
    g.lineWidth = between(r, 10, 34);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (r() - 0.5) * 30, y + Math.sin(a) * len * 0.5 + (r() - 0.5) * 30, x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
});

// Cubist shards: the canvas cut by random lines, every piece a different colour.
style(2, (g, W, H, r, c) => {
  const cut = (poly, px, py, nx, ny) => {
    const a = [], b = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const dp = (p[0] - px) * nx + (p[1] - py) * ny, dq = (q[0] - px) * nx + (q[1] - py) * ny;
      (dp >= 0 ? a : b).push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq), m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        a.push(m); b.push(m);
      }
    }
    return [a, b];
  };
  let polys = [[[0, 0], [W, 0], [W, H], [0, H]]];
  const n = 11 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) {
    const idx = Math.floor(r() * polys.length), poly = polys[idx];
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    const ang = r() * Math.PI;
    const [a, b] = cut(poly, cx + (r() - 0.5) * 20, cy + (r() - 0.5) * 20, Math.cos(ang), Math.sin(ang));
    if (a.length > 2 && b.length > 2) { polys.splice(idx, 1, a, b); }
  }
  g.lineJoin = 'round';
  for (const poly of polys) {
    g.fillStyle = shade(pick(r, [c[0], c[1], c[2], c[3], c[4]]), between(r, 0.82, 1.1));
    g.strokeStyle = c[5];
    g.lineWidth = between(r, 2, 3.5);
    g.beginPath();
    poly.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath(); g.fill(); g.stroke();
  }
});

// Halftone dots.
style(1, (g, W, H, r, c, dark) => {
  g.fillStyle = dark ? c[5] : c[0];
  g.fillRect(0, 0, W, H);
  const step = between(r, 14, 22), fx = W * r(), fy = H * r();
  const col = pick(r, [c[1], c[2], c[3]]), col2 = pick(r, [c[4], c[3]]);
  for (let y = step / 2; y < H; y += step) {
    for (let x = step / 2; x < W; x += step) {
      const d = Math.hypot(x - fx, y - fy) / Math.hypot(W, H);
      g.fillStyle = (x + y) % (step * 4) < step * 2 ? col : col2;
      g.beginPath(); g.arc(x, y, step * 0.5 * Math.max(0.12, 1 - d * 1.6), 0, TAU); g.fill();
    }
  }
});

// Layered waves.
style(1, (g, W, H, r, c, dark) => {
  g.fillStyle = dark ? c[5] : c[0];
  g.fillRect(0, 0, W, H);
  const layers = 8 + Math.floor(r() * 4);
  const cols = [c[2], c[1], c[3], c[4]];
  for (let i = 0; i < layers; i++) {
    const base = H * (0.16 + (i / layers) * 0.84), amp = H * between(r, 0.04, 0.1), f = between(r, 1, 3), ph = r() * TAU;
    g.fillStyle = shade(cols[i % cols.length], 0.7 + (i / layers) * 0.45);
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) g.lineTo(x, base + Math.sin((x / W) * TAU * f + ph) * amp);
    g.lineTo(W, H); g.closePath(); g.fill();
  }
});

// A fractured face, the way a cubist would do it.
style(1, (g, W, H, r, c) => {
  g.fillStyle = pick(r, [c[0], c[3], c[4]]); g.fillRect(0, 0, W, H);
  const cx = W * between(r, 0.45, 0.55), top = H * 0.12, hh = H * 0.62, hw = hh * 0.34;
  const skin = pick(r, [c[0], c[3], c[4], '#e8c9a0']);
  g.fillStyle = pick(r, [c[2], c[1]]);
  g.fillRect(cx - hw * 1.8, top + hh * 0.85, hw * 3.6, H);
  g.fillStyle = c[5];
  g.beginPath(); g.ellipse(cx, top + hh * 0.18, hw * 1.1, hh * 0.22, 0, Math.PI, TAU); g.fill();
  g.fillStyle = skin; g.strokeStyle = c[5]; g.lineWidth = 3;
  g.beginPath(); g.ellipse(cx, top + hh / 2, hw, hh / 2, 0, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = shade(skin, 0.78);
  g.beginPath(); g.ellipse(cx, top + hh / 2, hw, hh / 2, 0, -Math.PI / 2, Math.PI / 2); g.fill();
  const eye = (x, y, s) => {
    g.fillStyle = '#f7f1e3'; g.beginPath(); g.ellipse(x, y, s * 1.4, s, between(r, -0.4, 0.4), 0, TAU); g.fill(); g.stroke();
    g.fillStyle = c[5]; g.beginPath(); g.arc(x + s * 0.2, y, s * 0.5, 0, TAU); g.fill();
  };
  eye(cx - hw * 0.45, top + hh * 0.42, hw * between(r, 0.13, 0.2));
  eye(cx + hw * 0.5, top + hh * between(r, 0.36, 0.5), hw * between(r, 0.1, 0.18));
  g.fillStyle = shade(skin, 0.6);
  g.beginPath(); g.moveTo(cx, top + hh * 0.42); g.lineTo(cx + hw * 0.32, top + hh * 0.62); g.lineTo(cx - hw * 0.05, top + hh * 0.64); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = pick(r, [c[1], c[4]]); g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(cx - hw * 0.4, top + hh * 0.78); g.quadraticCurveTo(cx, top + hh * between(r, 0.74, 0.9), cx + hw * 0.45, top + hh * 0.76); g.stroke();
});

// Bottle and fruit on a table.
style(1, (g, W, H, r, c, dark) => {
  g.fillStyle = dark ? c[5] : c[0]; g.fillRect(0, 0, W, H);
  g.fillStyle = shade(pick(r, [c[3], c[1], c[4]]), 0.85);
  g.fillRect(0, H * 0.68, W, H * 0.32);
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.ellipse(W * 0.5, H * 0.8, W * 0.34, H * 0.05, 0, 0, TAU); g.fill();
  g.strokeStyle = c[5]; g.lineWidth = 2.5;
  const bx = W * between(r, 0.3, 0.45), bw = W * 0.11;
  g.fillStyle = pick(r, [c[2], c[1]]);
  g.beginPath(); g.roundRect(bx - bw / 2, H * 0.34, bw, H * 0.4, 8); g.fill(); g.stroke();
  g.fillRect(bx - bw * 0.2, H * 0.16, bw * 0.4, H * 0.2); g.strokeRect(bx - bw * 0.2, H * 0.16, bw * 0.4, H * 0.2);
  for (let i = 0; i < 3; i++) {
    const fx = W * (0.55 + i * 0.1 + r() * 0.04), fy = H * (0.7 + (i % 2) * 0.04), fr = H * between(r, 0.06, 0.09);
    g.fillStyle = pick(r, [c[1], c[3], c[4]]);
    g.beginPath(); g.arc(fx, fy, fr, 0, TAU); g.fill(); g.stroke();
  }
});

// The odd gentle landscape, kept rare so the walls are not all sunsets.
style(1, (g, W, H, r, c) => {
  g.fillStyle = pick(r, [c[0], c[3]]); g.fillRect(0, 0, W, H);
  g.fillStyle = c[1];
  g.beginPath(); g.arc(W * between(r, 0.2, 0.8), H * between(r, 0.2, 0.34), H * between(r, 0.08, 0.14), 0, TAU); g.fill();
  for (let i = 0; i < 4; i++) {
    g.fillStyle = shade(pick(r, [c[2], c[4], c[5]]), 0.8 + i * 0.1);
    const y = H * (0.5 + i * 0.14);
    g.beginPath(); g.moveTo(0, H); g.lineTo(0, y);
    for (let x = 0; x <= W; x += W / 6) g.lineTo(x, y + (r() - 0.5) * H * 0.2);
    g.lineTo(W, H); g.closePath(); g.fill();
  }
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
  for (let i = 0; i < 520; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(20,10,0,0.06)';
    g.fillRect(Math.floor(r() * W), Math.floor(r() * H), 1 + Math.floor(r() * 3), 1);
  }
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
  v.addColorStop(0, 'rgba(30,15,0,0)');
  v.addColorStop(1, 'rgba(30,15,0,0.28)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}

// Pixel size a painting is drawn at. Copies are compared against the original at this size.
export function paintingCanvasSize(aspect) {
  return [256, Math.max(128, Math.round(256 / aspect))];
}

const TITLE_A = ['Quiet', 'Loud', 'Sleeping', 'Broken', 'Orange', 'Blue', 'Long', 'Late', 'Small', 'Nervous', 'Golden', 'Second', 'Borrowed', 'Slow', 'Winter', 'Sunday'];
const TITLE_B = ['Squares', 'Weather', 'Harbour', 'Argument', 'Noon', 'Hills', 'Orchard', 'Confession', 'Circles', 'Afternoon', 'Rooms', 'Static', 'Ferry', 'Lullaby', 'Fields', 'Parade'];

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
