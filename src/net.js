// Art Forger's rules on top of the reusable room: who may be caught, what counts as evidence,
// the walls and vans, paint cans, the AI guard's calls, and how a round is scored.

import { RoomNet } from './core/room-net.js';
import { ROOM_PREFIX, cleanLook, cleanSettings, DEFAULT_SETTINGS, planMatch, SCORE, RESULTS_MS, MAP_IDS } from './config.js';

const round2 = (n) => Math.round(n * 100) / 100; // eslint-disable-line no-unused-vars

// Twelve seconds to vote. Automated tests (and ?votems=) shorten it.
function voteLength() {
  try {
    const q = Number(new URLSearchParams(location.search).get('votems'));
    if (q >= 200) return q;
    if (navigator.webdriver) return 250;
  } catch { /* not in a browser */ }
  return 12000;
}

export class Net extends RoomNet {
  constructor(handlers) {
    super(handlers, { prefix: ROOM_PREFIX, defaults: DEFAULT_SETTINGS, cleanSettings, cleanLook, planMatch, resultsMs: RESULTS_MS, noStealPenalty: SCORE.noSteal, voteOptions: MAP_IDS, voteMs: voteLength(), voteWonMs: voteLength() < 12000 ? 80 : 1300 });
  }

  _resetGame() {
    this.gstat = new Map();    // host only: this round, guard id -> { catches, fakes }
    this.cans = new Set();     // host only: knocked-over cans this round
    this.pos = new Map(); this.evid = new Map(); this.hidden = new Map(); this.frozenUntil = new Map(); this.arrested = new Set(); // the referee's notes
    this.bank = new Map();     // host only: player id -> painting slots loaded into their van
    this.walls = new Map();    // host only: painting slot -> { state, img } for every painting that is not its original
  }

  // ---- Hooks the room calls ----

  hostMessage(id, d) {
    switch (d.t) {
      case 'can': this._can(Number(d.i), Number(d.x), Number(d.z)); return true;
      case 'arrest': this.arrestAttempt(id, d.target); return true;
      case 'search': this.searchAttempt(id, d.target); return true;
      case 'inspect': this.inspectAttempt(id, d.slot); return true;
      case 'bank': this.claimBank(id, d.slots); return true;
      case 'act': this.claimWall(d.slot, d.state, d.img, id); return true;
      default: return false;
    }
  }

  clientMessage(d) {
    switch (d.t) {
      case 'caught': this.h.onCaught?.(d.id, d.by, d.how, d.what); return true;
      case 'wrong': this.h.onWrong?.(d.by, d.ms); return true;
      case 'clean': this.h.onClean?.(d.id, d.by); return true;
      case 'found': this.h.onFound?.(d.slot); return true;
      case 'ai': this.h.onAi?.(d.p, d.r, d.m); return true;
      case 'banked': this.h.onBanked?.(d.id, d.slots); return true;
      case 'wall': this.h.onWall?.(d.slot, d.state, d.img, d.by); return true;
      case 'canned': this.h.onCan?.(d.i, d.x, d.z); return true;
      default: return false;
    }
  }

  welcomeExtra() { return { walls: [...this.walls].map(([slot, w]) => ({ slot, state: w.state, img: w.img })) }; }
  clientWelcome(d) { for (const w of d.walls || []) this.h.onWall?.(w.slot, w.state, w.img, null); }

  playerDropped(id) {
    if (this.round) this.round = { ...this.round, guards: this.round.guards.filter((g) => g !== id), forgers: this.round.forgers.filter((g) => g !== id) };
  }

  roundRoles(m, ids) {
    const guards = m.guardsOf(m.n);
    return { guards, forgers: ids.filter((id) => !guards.includes(id)) };
  }

  clearRound() { // a fresh museum every round
    this.walls.clear(); this.arrested.clear(); this.evid.clear(); this.hidden.clear(); this.frozenUntil.clear(); this.pos.clear();
    this.bank.clear(); this.gstat.clear(); this.cans.clear();
  }

  scoreRound(r) {
    const rows = [];
    for (const id of r.forgers) {
      const banked = (this.bank.get(id) || []).length;
      rows.push({ id, name: this.names.get(id) || 'Player', role: 'forger', banked, caught: this.arrested.has(id), gained: banked * SCORE.paint });
    }
    for (const id of r.guards) {
      const g = this.gstat.get(id) || { catches: 0, fakes: 0 };
      rows.push({ id, name: this.names.get(id) || 'Player', role: 'guard', catches: g.catches, fakes: g.fakes, gained: g.catches * SCORE.catch + g.fakes * SCORE.fake });
    }
    const awards = [];
    const fs = rows.filter((x) => x.role === 'forger');
    const top = fs.slice().sort((a, b) => b.banked - a.banked)[0];
    if (top && top.banked > 0) awards.push({ title: 'Master Thief', name: top.name, note: `${top.banked} ${top.banked === 1 ? 'painting' : 'paintings'} in the van` });
    const gs = rows.filter((x) => x.role === 'guard').sort((a, b) => b.gained - a.gained)[0];
    if (gs && gs.gained > 0) awards.push({ title: 'Eagle Eyes', name: gs.name, note: `${gs.catches} caught, ${gs.fakes} fake${gs.fakes === 1 ? '' : 's'} found` });
    if (!r.guards.length && this.arrested.size) awards.push({ title: 'Eagle Eyes', name: 'The AI guard', note: `${this.arrested.size} caught` });
    if (fs.length && fs.every((x) => !x.caught) && fs.some((x) => x.banked > 0)) awards.push({ title: 'Ghosts', name: 'The forgers', note: 'Nobody was caught' });
    return { rows, awards };
  }

  // Host decides who gets a painting. The first request for a painting that is still on its wall wins.
  claimWall(slot, state, img, by) {
    if (this.role !== 'host') return false;
    slot = Math.floor(Number(slot));
    if (!(slot >= 0 && slot < 200) || (state !== 'fake' && state !== 'missing') || this.walls.has(slot)) return false;
    img = state === 'fake' && typeof img === 'string' && img.length < 90000 && img.startsWith('data:image/') ? img : null;
    if (state === 'fake' && !img) state = 'missing';
    this.walls.set(slot, { state, img });
    this._broadcast({ t: 'wall', slot, state, img, by });
    this.h.onWall?.(slot, state, img, by);
    return true;
  }

  // ---- The referee (host only): who has been seen doing what, and who may be caught ----

  _noteState(id, p, f, c, h) {
    if (!this.round || !Array.isArray(p)) return;
    this.pos.set(id, p);
    if (h !== undefined) this.hidden.set(id, Math.max(0, Math.min(5, Number(h) || 0)));
    if (!this.round.forgers.includes(id)) return;
    f = Number(f) || 0;
    const what = f & 1 ? 'sketching' : f & 2 ? 'taking a painting' : Array.isArray(c) && c.length ? 'carrying a painting' : null;
    if (what) this.evid.set(id, { t: Date.now(), what });
  }

  _guardOk(by, target, range) {
    if (this.role !== 'host' || !this.round || !this.round.guards.includes(by)) return false;
    if ((this.frozenUntil.get(by) || 0) > Date.now()) return false;
    if (!this.round.forgers.includes(target) || this.arrested.has(target)) return false;
    const a = this.pos.get(by), b = this.pos.get(target);
    return !!a && !!b && (a[2] | 0) === (b[2] | 0) && Math.hypot(a[0] - b[0], a[1] - b[1]) <= range;
  }

  _caught(id, by, how, what) {
    this.arrested.add(id);
    if (by !== 'ai') { const g = this.gstat.get(by) || { catches: 0, fakes: 0 }; g.catches++; this.gstat.set(by, g); }
    this._broadcast({ t: 'caught', id, by, how, what });
    this.h.onCaught?.(id, by, how, what);
    // Everyone is out: no point waiting for the clock.
    if (this.round && this.round.forgers.every((f) => this.arrested.has(f)) && !this.ending) setTimeout(() => this.endRound(), 3000);
  }

  // The guard tags someone. It only counts if that forger was doing something in the last few seconds.
  arrestAttempt(by, target) {
    if (!this._guardOk(by, target, 3.8)) return false;
    const ev = this.evid.get(target);
    if (ev && Date.now() - ev.t < 8000) { this._caught(target, by, 'arrest', ev.what); return true; }
    const ms = 10000;
    this.frozenUntil.set(by, Date.now() + ms);
    this._broadcast({ t: 'wrong', by, ms });
    this.h.onWrong?.(by, ms);
    return false;
  }

  // The guard pats someone down. A painting hidden under the coat is being caught with it.
  searchAttempt(by, target) {
    if (!this._guardOk(by, target, 3.4)) return false;
    if ((this.hidden.get(target) || 0) > 0) { this._caught(target, by, 'search', 'a hidden painting'); return true; }
    this._broadcast({ t: 'clean', id: target, by });
    this.h.onClean?.(target, by);
    return false;
  }

  // The guard studies a painting on the wall. A fake comes down, and nobody is told who hung it.
  inspectAttempt(by, slot) {
    if (this.role !== 'host' || !this.round || !this.round.guards.includes(by)) return false;
    return this._foundFake(slot, by);
  }

  _foundFake(slot, by) {
    const w = this.walls.get(slot);
    if (!w || w.state !== 'fake') return false;
    this.walls.set(slot, { state: 'missing', img: null });
    if (by) { const g = this.gstat.get(by) || { catches: 0, fakes: 0 }; g.fakes++; this.gstat.set(by, g); }
    this._broadcast({ t: 'wall', slot, state: 'missing', img: null, by: null });
    this._broadcast({ t: 'found', slot });
    this.h.onWall?.(slot, 'missing', null, null);
    this.h.onFound?.(slot);
    return true;
  }

  // A paint can gets kicked over. Everyone hears it; the host decides it counts once.
  knockCan(i, x, z) {
    if (this.role === 'host') return this._can(i, x, z);
    if (this.role === 'client' && this.connected && this.hostConn && this.hostConn.open) this.hostConn.send({ t: 'can', i, x, z });
    return false;
  }
  _can(i, x, z) {
    if (!this.round || this.cans.has(i) || !(i >= 0 && i < 40) || !Number.isFinite(x) || !Number.isFinite(z)) return false;
    this.cans.add(i);
    this._broadcast({ t: 'canned', i, x, z });
    this.h.onCan?.(i, x, z);
    return true;
  }

  // The AI guard (host only). It is held to the same rules: a catch needs something seen, a search needs a hidden painting.
  aiCatch(id, what) {
    if (this.role !== 'host' || !this.round || !this.round.forgers.includes(id) || this.arrested.has(id)) return false;
    this._caught(id, 'ai', 'arrest', what);
    return true;
  }
  aiSearch(id) {
    if (this.role !== 'host' || !this.round || !this.round.forgers.includes(id) || this.arrested.has(id)) return false;
    if ((this.hidden.get(id) || 0) > 0) { this._caught(id, 'ai', 'search', 'a hidden painting'); return true; }
    this._broadcast({ t: 'clean', id, by: 'ai' });
    this.h.onClean?.(id, 'ai');
    return false;
  }
  aiFoundFake(slot) { return this.role === 'host' && !!this.round && this._foundFake(slot, null); }
  sendAi(x, z, yaw, moving, fl = 0) {
    if (this.role === 'host') this._broadcast({ t: 'ai', p: [round2(x), round2(z), fl | 0], r: round2(yaw), m: moving ? 1 : 0 });
  }

  // Calls the guard's client makes.
  arrest(target) { this._guardCall('arrest', { target }, () => this.arrestAttempt(this.myId, target)); }
  search(target) { this._guardCall('search', { target }, () => this.searchAttempt(this.myId, target)); }
  inspect(slot) { this._guardCall('inspect', { slot }, () => this.inspectAttempt(this.myId, slot)); }
  _guardCall(t, body, local) {
    if (this.role === 'host') local();
    else if (this.role === 'client' && this.connected && this.hostConn && this.hostConn.open) this.hostConn.send({ t, ...body });
  }

  // Host keeps count of what each forger has loaded into their van.
  claimBank(id, slots) {
    if (this.role !== 'host' || !Array.isArray(slots)) return false;
    const clean = [...new Set(slots.map((s) => Math.floor(Number(s))).filter((s) => s >= 0 && s < 200))].slice(0, 60);
    this.bank.set(id, clean);
    this._broadcast({ t: 'banked', id, slots: clean });
    this.h.onBanked?.(id, clean);
    return true;
  }

  actBank(slots) {
    if (this.role === 'client' && this.connected && this.hostConn && this.hostConn.open) this.hostConn.send({ t: 'bank', slots });
  }

  // A guest asks the host for a painting.
  actWall(slot, state, img) {
    if (this.role === 'client' && this.connected && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ t: 'act', slot, state, img });
    }
  }

}
