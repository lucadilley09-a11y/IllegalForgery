// The on-screen interface: the stamina bar (with each affliction as a coloured bite out of it), reserve stamina, item slots,
// backpack, prompts, toasts, zone banners and the damage overlays.
import { AFFLICTIONS } from './survival.js';
import { ITEMS, itemName } from './items.js';
import { BIOMES } from './biomes.js';

const $ = (id) => document.getElementById(id);
const SVG = (path, color) => `<svg viewBox="0 0 24 24"><path d="${path}" fill="${color}" stroke="#18200f" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
const ICON = {
  injury: (c) => SVG('M12 21 3.5 12.6A5.2 5.2 0 0 1 12 6.4a5.2 5.2 0 0 1 8.5 6.2z', c),
  hunger: (c) => SVG('M12 5c3 0 6 2 6 6 0 5-3 9-6 9s-6-4-6-9c0-4 3-6 6-6zM12 5c0-2 1-3 3-3', c),
  cold: (c) => SVG('M12 2v20M3.5 7l17 10M3.5 17l17-10', c).replace('fill="' + c + '"', 'fill="none" stroke="' + c + '"'),
  hot: (c) => SVG('M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 3-7 1 1 2 2 3-5z', c),
  poison: (c) => SVG('M12 2c4 6 7 9 7 13a7 7 0 0 1-14 0c0-4 3-7 7-13z', c),
  drowsy: (c) => SVG('M5 5h9l-9 9h9M16 12h5l-5 5h5', c).replace('fill="' + c + '"', 'fill="none" stroke="' + c + '"'),
  weight: (c) => SVG('M4 20 8 8h8l4 12zM9.5 8a2.5 2.5 0 0 1 5 0', c),
};
const MOUSE = (right) => `<svg viewBox="0 0 18 24"><rect x="2" y="2" width="14" height="20" rx="7" fill="none" stroke="#3a3426" stroke-width="2.2"/><path d="${right ? 'M9 2h0a7 7 0 0 1 7 7H9z' : 'M9 2a7 7 0 0 0-7 7h7z'}" fill="#3a3426"/></svg>`;
const BACKPACK = '<svg viewBox="0 0 64 64"><path d="M20 16c0-6 5-10 12-10s12 4 12 10" fill="none" stroke="#18200f" stroke-width="5"/><rect x="12" y="14" width="40" height="44" rx="13" fill="#d9692e" stroke="#18200f" stroke-width="3.5"/><rect x="19" y="36" width="26" height="16" rx="6" fill="#b9501f" stroke="#18200f" stroke-width="3"/><path d="M12 28c-6 0-8 6-6 12M52 28c6 0 8 6 6 12" fill="none" stroke="#c9382c" stroke-width="5" stroke-linecap="round"/></svg>';

export class Hud {
  constructor(icons) {
    this.icons = icons; this.el = {};
    for (const id of ['fill', 'segs', 'chips', 'extra', 'prog', 'biome', 'hint', 'altv', 'slots', 'slotname', 'slotdesc', 'pack', 'prompt', 'toasts', 'banner', 'cross', 'vigRed', 'vigCold', 'vigHot', 'vigPoison', 'vigDark', 'fade', 'stats', 'downscr', 'downtimer', 'winscr', 'winmsg', 'start', 'pause', 'load', 'loadmsg']) this.el[id] = $(id);
    this.el.alt = $('alt'); this.altBar = this.el.alt.querySelector('.m i'); this.extraBar = this.el.extra.querySelector('i'); this.acts = $('acts'); this.progBar = this.el.prog.querySelector('i');
    this.slotEls = [];
    for (let i = 0; i < 3; i++) this.slotEls.push(this._slot(this.el.slots, String(i + 1)));
    this.bagEl = document.createElement('div'); this.bagEl.className = 'slot pack off'; this.bagEl.innerHTML = BACKPACK + '<div class="dia"><span>0</span></div><b>4</b>'; this.el.slots.appendChild(this.bagEl);
    this.bagCount = this.bagEl.querySelector('.dia span'); this.packEls = [];
    this.chips = {}; this.segs = {};
    for (const k in AFFLICTIONS) {
      const s = document.createElement('div'); s.className = 'seg'; s.style.backgroundColor = AFFLICTIONS[k].color; s.style.width = '0'; this.el.segs.appendChild(s); this.segs[k] = s;
      const c = document.createElement('div'); c.className = 'chip'; c.innerHTML = ICON[k](AFFLICTIONS[k].color); c.style.display = 'none'; this.el.chips.appendChild(c); this.chips[k] = c;
    }
    this.last = {}; this.biomeShown = ''; this.prevAff = {}; this.shakeT = 0; this.ringP = $('ringp'); this.ring = $('ring');
  }
  _slot(parent, label) { const s = document.createElement('div'); s.className = 'slot'; s.innerHTML = '<b>' + label + '</b>'; parent.appendChild(s); return s; }
  progress(f, msg) { this.el.load.querySelector('.lb i').style.width = (f * 100) + '%'; if (msg) this.el.loadmsg.textContent = msg; }
  toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; this.el.toasts.appendChild(t); setTimeout(() => t.remove(), 3700); while (this.el.toasts.children.length > 4) this.el.toasts.firstChild.remove(); }
  banner(title, sub) { const b = this.el.banner; b.innerHTML = title + '<small>' + sub + '</small>'; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
  flash(id, strength = 0.8, ms = 450) { const e = this.el[id]; e.style.transition = 'none'; e.style.opacity = strength; void e.offsetWidth; e.style.transition = 'opacity ' + ms + 'ms ease-out'; e.style.opacity = this.base?.[id] || 0; }
  show(id, on) { this.el[id].classList.toggle('on', on); }

  update(g) {
    const sv = g.survival, inv = g.inv, e = this.el, W = g.world;
    // stamina bar: the fill is what you have; afflictions stack from the right edge
    const st = sv.stamina; if (Math.abs((this.last.st ?? -9) - st) > 0.05) { e.fill.style.width = st + '%'; this.last.st = st; }
    e.fill.classList.toggle('low', st < 20 && sv.reserve < 1 && !sv.exhausted); e.fill.classList.toggle('empty', sv.exhausted || sv.effective < 0.5);
    $('bar').classList.toggle('low', sv.effective < 15 && sv.usableMax > 0 && !sv.passedOut); $('extra').classList.toggle('low', sv.reserve > 0 && sv.reserve < 20);
    let right = 0;
    for (const k in AFFLICTIONS) {
      const v = sv.aff[k], key = Math.round(v * 4) + ':' + Math.round(right * 4);
      if (this.last['a' + k] !== key) { // only touch the page when this bite of the bar actually changed
        this.last['a' + k] = key; const seg = this.segs[k], chip = this.chips[k];
        seg.style.width = v + '%'; seg.style.left = (100 - right - v) + '%'; seg.style.display = v > 0.2 ? 'block' : 'none';
        chip.style.display = v > 0.6 ? 'grid' : 'none'; chip.style.left = (100 - right - v / 2) + '%';
      }
      right += v;
      if (v - (this.prevAff[k] ?? v) > 2.5) { const ch = this.chips[k]; ch.classList.remove('pop'); void ch.offsetWidth; ch.classList.add('pop'); } // a fresh hit makes its icon jump
      this.prevAff[k] = v;
    }
    this.extraBar.style.width = sv.reserve + '%';
    // trying to sprint, jump or grab with nothing left shakes the bar, so you know why nothing happened
    this.shakeT -= 1 / 60; const inp = g.input, k2 = inp.keys;
    if (sv.exhausted && this.shakeT <= 0 && (k2.ShiftLeft && (k2.KeyW || k2.KeyA || k2.KeyS || k2.KeyD) || k2.Space || inp.buttons[0])) { this.shakeT = 0.9; for (const el of [$('bar'), $('xrow')]) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }
    const up = g.useProgress || 0; this.ring.classList.toggle('on', up > 0.01); if (up > 0.01) this.ringP.style.strokeDashoffset = 239 * (1 - Math.min(1, up));
    // slots
    for (let i = 0; i < 3; i++) this._setSlot(this.slotEls[i], inv.slots[i], i === inv.sel);
    this.bagEl.classList.toggle('off', !inv.backpack); const bc = inv.pack.filter(Boolean).length; if (this.last.bc !== bc + ':' + inv.backpack) { this.last.bc = bc + ':' + inv.backpack; this.bagCount.textContent = bc; this.bagEl.querySelector('.dia').style.display = inv.backpack ? 'grid' : 'none'; }
    const h = inv.held(); const nm = h ? itemName(h) : '', ds = h ? ITEMS[h.id].desc : '';
    if (nm !== this.last.nm) { e.slotname.textContent = nm; this.last.nm = nm; }
    this._acts(g, h);
    // place
    const b = W.env.biome; if (b && b.name !== this.biomeShown) { if (this.biomeShown) this.banner(b.name, 'Stage ' + (W.env.index + 1) + ' of ' + BIOMES.length); this.biomeShown = b.name; e.biome.textContent = b.name; }
    const alt = Math.max(0, Math.round(g.player.pos.y)); if (alt !== this.last.alt) { e.altv.textContent = alt + ' m'; this.last.alt = alt; this.altBar.style.width = Math.min(100, (g.player.pos.y / 330) * 100) + '%'; }
    let hint = ''; if (sv.exhausted) hint = 'Out of breath: rest to grab again'; else if (g.player.flags.atPiton) hint = 'Resting on a piton'; else if (sv.aff.hunger > 40) hint = 'You are hungry'; else if (sv.aff.cold > 30) hint = 'You are freezing: find a fire'; else if (sv.aff.hot > 30) hint = 'You are overheating'; else if (sv.aff.poison > 8) hint = 'Poisoned';
    if (hint !== this.last.hint) { e.hint.textContent = hint; this.last.hint = hint; }
    // overlays
    const o = (id, v) => { const q = Math.round(v * 20) / 20; if (this.last[id] !== q) { this.last[id] = q; e[id].style.opacity = q; } };
    o('vigCold', Math.min(0.9, sv.aff.cold / 60)); o('vigHot', Math.min(0.8, sv.aff.hot / 60)); o('vigPoison', Math.min(0.7, sv.aff.poison / 50));
    const dark = g.player.mode === 'down' ? 0.85 : Math.min(0.7, Math.max(0, (sv.aff.injury - 30) / 100) + (sv.total > 85 ? 0.3 : 0)); o('vigDark', dark);
  }
  // The buttons that do something right now, listed on the right edge.
  _acts(g, h) {
    const P = g.player, key = (g.heldKind() || '') + '|' + !!h + '|' + P.mode + '|' + (g.survival.aff.injury > 1) + '|' + (g.survival.aff.poison > 1);
    if (key === this.last.acts) return; this.last.acts = key;
    const rows = []; const k = g.heldKind(), sv = g.survival;
    if (h) {
      const use = { food: 'eat', drink: 'drink', rope: 'fix rope', piton: 'set piton', flare: 'light flare', pack: 'wear' }[k] || (k === 'heal' ? (ITEMS[h.id].cold ? 'warm up' : ITEMS[h.id].curePoison && !ITEMS[h.id].injury ? 'cure poison' : 'heal injuries') : '');
      if (use) rows.push(`<div class="act">${use}<span class="key">${MOUSE(true)}</span></div>`);
      rows.push('<div class="act">drop<span class="key">Q</span></div>', '<div class="act"><div>throw<small>hold</small></div><span class="key">Q</span></div>');
    }
    if (P.mode === 'climb') rows.push('<div class="act">lunge<span class="key">Space</span></div>');
    this.acts.innerHTML = rows.join('');
  }
  _setSlot(el, inst, sel) {
    const id = inst ? inst.id + ':' + inst.cooked + ':' + inst.uses + ':' + sel : '';
    if (el._id !== id) { el._id = id; el.querySelectorAll('img,em,.use,.nm').forEach((n) => n.remove()); if (inst && sel) { const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = itemName(inst); el.appendChild(nm); } if (inst) { const im = document.createElement('img'); im.src = this.icons[inst.id] || ''; if (inst.cooked) im.style.filter = 'sepia(' + Math.min(1, inst.cooked * 0.5) + ') brightness(' + (1 - inst.cooked * 0.18) + ')'; el.prepend(im); if (ITEMS[inst.id].uses > 1) { const us = document.createElement('div'); us.className = 'use'; us.style.width = (inst.uses / ITEMS[inst.id].uses * 90) + '%'; el.appendChild(us); } } }
    el.classList.toggle('sel', sel);
  }
}
