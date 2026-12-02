// Badges: small goals that persist between runs (kept in this browser's local storage). They are earned by doing things,
// never by waiting, and each one pops up when it is won.
const LIST = [
  ['fire', 'Fire Starter', 'Light a campfire'],
  ['cook', 'Camp Cook', 'Cook food over a fire'],
  ['pack', 'Packed Up', 'Put on the backpack'],
  ['bandage', 'Patched Up', 'Heal an injury'],
  ['fall', 'Hard Landing', 'Take a bad fall'],
  ['faint', 'Lights Out', 'Pass out'],
  ['rope', 'Rope Access', 'Fix a rope to a wall'],
  ['piton', 'Piton Rest', 'Set a piton and hang from it'],
  ['lunge', 'Leap of Faith', 'Lunge up a wall'],
  ['climb50', 'Climber', 'Climb 50 m of wall in total'],
  ['statue', 'Ancient Help', 'Wake a fallen friend at a statue'],
  ['stage2', 'Into the Canopy', 'Reach the second stage'],
  ['stage3', 'Cold Feet', 'Reach the Frostline'],
  ['stage4', 'Hot Ground', 'Reach the Caldera'],
  ['stage5', 'Into the Kiln', 'Reach the Kiln'],
  ['stage6', 'The Last Stretch', 'Reach the Peak'],
  ['summit', 'Rescued!', 'Light the summit beacon'],
  ['luggage10', 'Luggage Hunter', 'Open 10 pieces of luggage'],
];
const KEY = 'peak.badges';

export class Badges {
  constructor(toast) {
    this.toast = toast; this.have = new Set(); this.count = {};
    try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); (s.have || []).forEach((b) => this.have.add(b)); this.count = s.count || {}; } catch { /* storage unavailable */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify({ have: [...this.have], count: this.count })); } catch { /* storage unavailable */ } }
  award(id) { if (this.have.has(id)) return; const b = LIST.find((x) => x[0] === id); if (!b) return; this.have.add(id); this.save(); this.toast('Badge earned: ' + b[1]); }
  add(counter, n, at, badge) { this.count[counter] = (this.count[counter] || 0) + n; if (this.count[counter] >= at) this.award(badge); }
  html() { return LIST.map(([id, name, d]) => `<li class="${this.have.has(id) ? 'got' : ''}" title="${d}"><b>${this.have.has(id) ? '★' : '☆'}</b> ${name}<small>${d}</small></li>`).join(''); }
  get total() { return LIST.length; }
  list() { return LIST.map(([id, name, desc], i) => ({ id, name, desc, have: this.have.has(id), hue: (i * 47 + 20) % 360 })); }
}
