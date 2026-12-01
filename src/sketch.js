// The sketchpad a forger pulls out to draw a copy, and the check of how close the copy came.

import { paintingCanvasSize } from './paintings.js';

export const PAPER = '#f6f1e4';
const COLORS = ['#2b2433', '#ffffff', '#c8553d', '#e8b64a', '#f2d8a7', '#6b8f71', '#2e4a62', '#7fb7d9', '#8a6a9e', '#d97a9b', '#8a5634', '#8d99ae'];
const SIZES = [['Fine', 4], ['Medium', 11], ['Fat', 26]];
const W = 480;

// Score a copy from 0 to 100 by comparing coarse patches of colour, so a loose, blocky copy
// still scores well and only the layout and the main colours matter.
export function similarity(drawn, original) {
  const cols = 24, rows = 18;
  const sample = (src, paper) => {
    const c = document.createElement('canvas');
    c.width = cols; c.height = rows;
    const g = c.getContext('2d');
    if (paper) { g.fillStyle = PAPER; g.fillRect(0, 0, cols, rows); }
    g.imageSmoothingEnabled = true;
    g.drawImage(src, 0, 0, cols, rows);
    return g.getImageData(0, 0, cols, rows).data;
  };
  const a = sample(drawn, true), b = sample(original, false);
  // Measured against a blank page, so a pale painting does not hand out free marks for an empty sheet.
  const paper = document.createElement('canvas');
  paper.width = 1; paper.height = 1;
  const pg = paper.getContext('2d');
  pg.fillStyle = PAPER; pg.fillRect(0, 0, 1, 1);
  const pp = pg.getImageData(0, 0, 1, 1).data;
  let total = 0, blank = 0;
  for (let i = 0; i < a.length; i += 4) {
    total += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]) / 441.67;
    blank += Math.hypot(pp[0] - b[i], pp[1] - b[i + 1], pp[2] - b[i + 2]) / 441.67;
  }
  const d = total / (cols * rows);
  const worst = Math.max(0.14, (blank / (cols * rows)) * 1.1);
  return Math.max(0, Math.min(100, Math.round(100 * (1 - d / worst))));
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class SketchPad {
  // root: the overlay element. handlers: onSubmit(canvas, key), onClose()
  constructor(root, handlers) {
    this.root = root;
    this.h = handlers;
    this.drafts = new Map();
    this.key = null;
    this.tool = 'brush';
    this.color = COLORS[0];
    this.size = SIZES[1][1];
    this.history = [];
    this.drawing = false;
    this._build();
  }

  get isOpen() { return !this.root.hidden; }

  _build() {
    const card = el('div', 'pad-card');
    this.titleEl = el('p', 'pad-title');
    this.canvas = el('canvas', 'pad-canvas');
    this.canvas.width = W;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });

    const side = el('div', 'pad-side');
    const mk = (label, fn, cls) => { const b = el('button', 'btn small ' + (cls || ''), label); b.type = 'button'; b.addEventListener('click', fn); return b; };

    this.toolBtns = {};
    const tools = el('div', 'seg seg-sm pad-tools');
    for (const [id, label] of [['brush', 'Brush'], ['fill', 'Fill'], ['erase', 'Eraser']]) {
      const b = el('button', 'seg-btn', label);
      b.type = 'button';
      b.addEventListener('click', () => this._setTool(id));
      this.toolBtns[id] = b;
      tools.append(b);
    }

    const sw = el('div', 'pad-swatches');
    this.swatchBtns = COLORS.map((c) => {
      const b = el('button', 'swatch');
      b.type = 'button';
      b.style.background = c;
      b.setAttribute('aria-label', 'Colour ' + c);
      b.addEventListener('click', () => { this.color = c; if (this.tool === 'erase') this._setTool('brush'); this._paint(); });
      sw.append(b);
      return b;
    });

    const sizes = el('div', 'seg seg-sm pad-sizes');
    this.sizeBtns = SIZES.map(([label, px]) => {
      const b = el('button', 'seg-btn', label);
      b.type = 'button';
      b.addEventListener('click', () => { this.size = px; this._paint(); });
      sizes.append(b);
      return b;
    });

    const row = el('div', 'pad-row');
    row.append(mk('Undo', () => this.undo()), mk('Clear', () => this.clear()));
    const note = el('p', 'pad-note', 'The painting is not shown here. Draw what you remember.');
    const go = mk('Hand it in', () => this._submit(), 'primary');
    const keep = mk('Keep it for later', () => this.close(), 'ghost');
    side.append(tools, sw, sizes, row, note, go, keep);
    card.append(this.titleEl, el('div', 'pad-body'));
    card.lastChild.append(this.canvas, side);
    this.root.append(card);

    this.canvas.addEventListener('pointerdown', (e) => this._down(e));
    this.canvas.addEventListener('pointermove', (e) => this._move(e));
    for (const t of ['pointerup', 'pointercancel']) this.canvas.addEventListener(t, (e) => this._up(e));
    this._paint();
  }

  _setTool(t) { this.tool = t; this._paint(); }

  _paint() {
    for (const [id, b] of Object.entries(this.toolBtns)) b.setAttribute('aria-pressed', String(this.tool === id));
    this.swatchBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(COLORS[i] === this.color && this.tool !== 'erase')));
    this.sizeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(SIZES[i][1] === this.size)));
  }

  open({ key, title, aspect }) {
    this.key = key;
    this.titleEl.textContent = `Copying “${title}”`;
    const [, h] = paintingCanvasSize(aspect);
    const H = Math.round((W * h) / 256);
    this.canvas.height = H;
    this.canvas.style.aspectRatio = `${W} / ${H}`;
    this.ctx.fillStyle = PAPER;
    this.ctx.fillRect(0, 0, W, H);
    const draft = this.drafts.get(key);
    if (draft && draft.width === W && draft.height === H) this.ctx.putImageData(draft, 0, 0);
    this.history = [];
    this.root.hidden = false;
  }

  close() {
    if (!this.isOpen) return;
    this.drawing = false;
    this.drafts.set(this.key, this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height));
    this.root.hidden = true;
    this.h.onClose?.();
  }

  _submit() {
    this.drafts.delete(this.key);
    this.root.hidden = true;
    this.drawing = false;
    this.h.onSubmit?.(this.canvas, this.key);
    this.h.onClose?.();
  }

  _snapshot() {
    this.history.push(this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height));
    if (this.history.length > 20) this.history.shift();
  }

  undo() {
    const s = this.history.pop();
    if (s) this.ctx.putImageData(s, 0, 0);
  }

  clear() {
    this._snapshot();
    this.ctx.fillStyle = PAPER;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  _pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * this.canvas.width, ((e.clientY - r.top) / r.height) * this.canvas.height];
  }

  _down(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const [x, y] = this._pos(e);
    this._snapshot();
    if (this.tool === 'fill') { this._fill(Math.floor(x), Math.floor(y), this.color); return; }
    this.drawing = true;
    this.last = [x, y];
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* fine without capture */ }
    this._stroke(x, y, x, y);
  }

  _move(e) {
    if (!this.drawing) return;
    const [x, y] = this._pos(e);
    this._stroke(this.last[0], this.last[1], x, y);
    this.last = [x, y];
  }

  _up() { this.drawing = false; }

  _stroke(x0, y0, x1, y1) {
    const g = this.ctx;
    g.strokeStyle = g.fillStyle = this.tool === 'erase' ? PAPER : this.color;
    g.lineWidth = this.size;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    if (x0 === x1 && y0 === y1) { g.beginPath(); g.arc(x0, y0, this.size / 2, 0, Math.PI * 2); g.fill(); }
  }

  // Flood fill: paints the connected area of similar colour.
  _fill(sx, sy, color) {
    const w = this.canvas.width, h = this.canvas.height;
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;
    const img = this.ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const n = parseInt(color.slice(1), 16);
    const fr = n >> 16, fg = (n >> 8) & 255, fb = n & 255;
    const at = (x, y) => (y * w + x) * 4;
    const i0 = at(sx, sy);
    const tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2];
    if (Math.abs(tr - fr) + Math.abs(tg - fg) + Math.abs(tb - fb) < 6) return;
    const near = (i) => Math.abs(d[i] - tr) + Math.abs(d[i + 1] - tg) + Math.abs(d[i + 2] - tb) <= 60;
    const seen = new Uint8Array(w * h);
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop(), x0 = stack.pop();
      let x = x0;
      while (x >= 0 && !seen[y * w + x] && near(at(x, y))) x--;
      x++;
      let up = false, down = false;
      while (x < w && !seen[y * w + x] && near(at(x, y))) {
        const i = at(x, y);
        d[i] = fr; d[i + 1] = fg; d[i + 2] = fb; d[i + 3] = 255;
        seen[y * w + x] = 1;
        if (y > 0) { const ok = !seen[(y - 1) * w + x] && near(at(x, y - 1)); if (ok && !up) { stack.push(x, y - 1); up = true; } else if (!ok) up = false; }
        if (y < h - 1) { const ok = !seen[(y + 1) * w + x] && near(at(x, y + 1)); if (ok && !down) { stack.push(x, y + 1); down = true; } else if (!ok) down = false; }
        x++;
      }
    }
    this.ctx.putImageData(img, 0, 0);
  }
}
