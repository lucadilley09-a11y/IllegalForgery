// Stamina, afflictions and passing out. The bar IS your health: afflictions each take a coloured bite out of its maximum,
// and when they fill the whole bar you pass out. Resting, food and medicine are how you win bar space back.
import { CFG } from './config.js';
import { clamp } from './rng.js';

export const AFFLICTIONS = {
  injury: { label: 'Injury', color: '#e53935', icon: '✚' },
  hunger: { label: 'Hunger', color: '#f2c230', icon: '●' },
  cold: { label: 'Cold', color: '#7ed0f5', icon: '❄' },
  hot: { label: 'Heat', color: '#ff8a2a', icon: '♨' },
  poison: { label: 'Poison', color: '#8e4cc9', icon: '☠' },
  drowsy: { label: 'Drowsy', color: '#ff8fc4', icon: 'z' },
  weight: { label: 'Weight', color: '#8a7f72', icon: '▲' },
};

export class Survival {
  constructor() { this.reset(true); }
  reset(full = true) {
    this.aff = { injury: 0, hunger: full ? 0 : this.aff.hunger * 0.5, cold: 0, hot: 0, poison: 0, drowsy: 0, weight: this.aff?.weight || 0 };
    this.stamina = 100; this.reserve = 0; this.delay = 0; this.exhausted = false; this.poisonTime = 0; this.lastCause = '';
  }
  get total() { let s = 0; for (const k in this.aff) s += this.aff[k]; return s; }
  get usableMax() { return clamp(100 - this.total, 0, 100); }
  get passedOut() { return this.total >= 99.5; }
  get effective() { return this.stamina + this.reserve; }       // what you can still spend: the normal bar plus any bonus stamina
  get canExert() { return !this.exhausted && this.effective > 0.01; }

  add(kind, amount) { this.aff[kind] = clamp(this.aff[kind] + amount, 0, 100); if (amount > 0) this.lastCause = kind; }
  cure(kind, amount) { this.aff[kind] = clamp(this.aff[kind] - amount, 0, 100); }
  addReserve(a) { this.reserve = clamp(this.reserve + a, 0, 100); }

  // Bonus stamina is spent first (like the real game), and the normal bar only starts to go down once it is gone. It does not refill on its own.
  spend(a) { this.delay = CFG.stamina.regenDelay; const fromRes = Math.min(this.reserve, a); this.reserve -= fromRes; a -= fromRes; if (a > 0) this.stamina = Math.max(0, this.stamina - a); }
  drain(perSecond, dt) { this.spend(perSecond * dt); }

  // ctx: { exerting, regenMul, nearFire, coldRate, hotRate, hungerPaused, weight }
  update(dt, ctx) {
    const S = CFG.stamina, a = this.aff;
    a.weight = clamp(ctx.weight * CFG.weight.perPoint, 0, 60);
    if (!ctx.hungerPaused) a.hunger = Math.min(CFG.hunger.cap, a.hunger + CFG.hunger.rate * dt);
    if (this.poisonTime > 0) { this.poisonTime -= dt; a.poison = clamp(a.poison + CFG.poison.perSecond * dt, 0, 100); }
    else a.poison = Math.max(0, a.poison - CFG.poison.decay * dt);
    // Cold only leaves near a flame or with a warming item; it does not wear off by itself.
    a.cold = clamp(a.cold + (ctx.coldRate || 0) * dt - (ctx.nearFire ? CFG.cold.fire * dt : 0), 0, 100);
    a.hot = clamp(a.hot + (ctx.hotRate || 0) * dt - (ctx.hotRate > 0 ? 0 : CFG.hot.decay * dt), 0, 100);
    a.drowsy = clamp(a.drowsy + (ctx.drowsyRate || 0) * dt - (ctx.drowsyRate > 0 ? 0 : CFG.drowsyDecay * dt), 0, 100);       // (the Gloom's purple fog keeps adding, and the usual wearing-off stops while you are in it)
    this.delay = Math.max(0, this.delay - dt);
    const max = this.usableMax;
    if (!ctx.exerting && this.delay <= 0) this.stamina += (S.regen * (ctx.regenMul ?? 1) * (ctx.nearFire ? 1.25 : 1)) * dt;
    this.stamina = clamp(this.stamina, 0, max);
    if (this.effective <= 0.01) this.exhausted = true; else if (this.exhausted && this.stamina >= S.exhaustedUntil) this.exhausted = false;
  }
}
