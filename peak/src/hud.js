// The on-screen interface: the stamina bar (with each affliction as a coloured bite out of it), reserve stamina, item slots,
// backpack, prompts, toasts, zone banners and the damage overlays.
import { AFFLICTIONS } from './survival.js';
import { ITEMS, itemName } from './items.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor(icons) {
    this.icons = icons; this.el = {};
    for (const id of ['fill', 'segs', 'chips', 'extra', 'prog', 'biome', 'hint', 'altv', 'slots', 'slotname', 'slotdesc', 'pack', 'prompt', 'toasts', 'banner', 'cross', 'vigRed', 'vigCold', 'vigHot', 'vigPoison', 'vigDark', 'fade', 'stats', 'downscr', 'downtimer', 'winscr', 'winmsg', 'start', 'pause', 'load', 'loadmsg']) this.el[id] = $(id);
    this.el.alt = $('alt'); this.altBar = this.el.alt.querySelector('.m i'); this.extraBar = this.el.extra.querySelector('i'); this.progBar = this.el.prog.querySelector('i');
    this.slotEls = [];
    for (let i = 0; i < 3; i++) this.slotEls.push(this._slot(this.el.slots, String(i + 1)));
    this.bagEl = this._slot(this.el.slots, '4'); this.bagEl.classList.add('pack');
    this.bagEl.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34" fill="#f1d9c8"><path d="M9 2h6l1 3h1a3 3 0 0 1 3 3v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a3 3 0 0 1 3-3h1zm-2 12v3h10v-3z"/></svg><b>4</b>';
    this.packEls = []; for (const k of ['Z', 'X', 'C', 'V']) { const s = this._slot(this.el.pack, k); this.packEls.push(s); }
    this.chips = {}; this.segs = {};
    for (const k in AFFLICTIONS) {
      const s = document.createElement('div'); s.className = 'seg'; s.style.background = AFFLICTIONS[k].color; s.style.width = '0'; this.el.segs.appendChild(s); this.segs[k] = s;
      const c = document.createElement('div'); c.className = 'chip'; c.style.background = AFFLICTIONS[k].color; c.textContent = AFFLICTIONS[k].icon; c.style.display = 'none'; this.el.chips.appendChild(c); this.chips[k] = c;
    }
    this.last = {}; this.biomeShown = '';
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
    e.fill.classList.toggle('low', st < 20 || sv.exhausted);
    let right = 0;
    for (const k in AFFLICTIONS) {
      const v = sv.aff[k], key = Math.round(v * 4) + ':' + Math.round(right * 4);
      if (this.last['a' + k] !== key) { // only touch the page when this bite of the bar actually changed
        this.last['a' + k] = key; const seg = this.segs[k], chip = this.chips[k];
        seg.style.width = v + '%'; seg.style.left = (100 - right - v) + '%'; seg.style.display = v > 0.2 ? 'block' : 'none';
        chip.style.display = v > 0.6 ? 'grid' : 'none'; chip.style.left = (100 - right - v / 2) + '%';
      }
      right += v;
    }
    e.extra.classList.toggle('on', sv.reserve > 0.5); this.extraBar.style.width = sv.reserve + '%';
    // slots
    for (let i = 0; i < 3; i++) this._setSlot(this.slotEls[i], inv.slots[i], i === inv.sel);
    this.bagEl.classList.toggle('off', !inv.backpack); this.bagEl.style.opacity = inv.backpack ? 1 : 0.35;
    e.pack.classList.toggle('on', inv.backpack);
    for (let i = 0; i < 4; i++) this._setSlot(this.packEls[i], inv.pack[i], false);
    const h = inv.held(); const nm = h ? itemName(h) : '', ds = h ? ITEMS[h.id].desc : '';
    if (nm !== this.last.nm) { e.slotname.textContent = nm; e.slotdesc.textContent = ds; this.last.nm = nm; }
    // place
    const b = W.env.biome; if (b && b.name !== this.biomeShown) { if (this.biomeShown) this.banner(b.name, 'Stage ' + (W.env.index + 1) + ' of 5'); this.biomeShown = b.name; e.biome.textContent = b.name; }
    const alt = Math.max(0, Math.round(g.player.pos.y)); if (alt !== this.last.alt) { e.altv.textContent = alt + ' m'; this.last.alt = alt; this.altBar.style.width = Math.min(100, (g.player.pos.y / 330) * 100) + '%'; }
    let hint = ''; if (sv.exhausted) hint = 'Out of breath: rest to grab again'; else if (g.player.flags.atPiton) hint = 'Resting on a piton'; else if (sv.aff.hunger > 40) hint = 'You are hungry'; else if (sv.aff.cold > 30) hint = 'You are freezing: find a fire'; else if (sv.aff.hot > 30) hint = 'You are overheating'; else if (sv.aff.poison > 8) hint = 'Poisoned';
    if (hint !== this.last.hint) { e.hint.textContent = hint; this.last.hint = hint; }
    // overlays
    const o = (id, v) => { const q = Math.round(v * 20) / 20; if (this.last[id] !== q) { this.last[id] = q; e[id].style.opacity = q; } };
    o('vigCold', Math.min(0.9, sv.aff.cold / 60)); o('vigHot', Math.min(0.8, sv.aff.hot / 60)); o('vigPoison', Math.min(0.7, sv.aff.poison / 50));
    const dark = g.player.mode === 'down' ? 0.85 : Math.min(0.7, Math.max(0, (sv.aff.injury - 30) / 100) + (sv.total > 85 ? 0.3 : 0)); o('vigDark', dark);
  }
  _setSlot(el, inst, sel) {
    const id = inst ? inst.id + ':' + inst.cooked + ':' + inst.uses : '';
    if (el._id !== id) { el._id = id; el.querySelectorAll('img,em').forEach((n) => n.remove()); if (inst) { const im = document.createElement('img'); im.src = this.icons[inst.id] || ''; if (inst.cooked) im.style.filter = 'sepia(' + Math.min(1, inst.cooked * 0.5) + ') brightness(' + (1 - inst.cooked * 0.18) + ')'; el.prepend(im); if (ITEMS[inst.id].uses > 1) { const em = document.createElement('em'); em.textContent = inst.uses; el.appendChild(em); } } }
    el.classList.toggle('sel', sel);
  }
}
