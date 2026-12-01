// A lobby list with no server of our own.
//
// Several browser tabs act as "directories" at once (up to four fixed slots on the free matchmaking server). Each one
// claims the first free slot id and keeps the public lobbies in memory. Every tab, and every public host, connects to
// ALL the other slots, sends its lobby to each of them and merges the lists it gets back. So the list survives any one
// directory tab closing, and a tab that is not a directory yet keeps trying to become one.

import { Peer } from 'peerjs';
import { peerOptions } from './broker.js';

const DIR_PREFIX = 'artforger-lobby-directory-v2-';
const SLOTS = 4;
const STALE_MS = 20000;   // a lobby that has not checked in for this long is gone
const BEAT_MS = 4000;
const PROMOTE_MS = 25000; // a plain client looks again for a free directory slot this often

const slotId = (i) => DIR_PREFIX + i;

export class Directory {
  // onList(lobbies, state): lobbies = [{ code, host, players, max, started }], state = 'looking' | 'ready' | 'offline'
  constructor(onList) {
    this.onList = onList;
    this.entries = new Map();   // directory slots only: key -> { info, seen }
    this.mine = null;           // the lobby this tab hosts publicly, if any
    this.peer = null; this.slot = -1;
    this.links = new Map();     // slot index -> { conn, list, seen }
    this.timer = null; this.retry = null; this.promote = null; this.stopped = true; this.state = 'looking';
    this.fails = 0;
  }

  get isDir() { return this.slot >= 0; }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this._connect();
    this.timer = setInterval(() => this._beat(), BEAT_MS);
    this.promote = setInterval(() => { if (!this.stopped && !this.isDir && this.peer) this._connect(); }, PROMOTE_MS);
    this._unload = () => { try { this.mine = null; this._beat(); } catch { /* ignore */ } };
    window.addEventListener('pagehide', this._unload);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer); clearInterval(this.promote); clearTimeout(this.retry);
    if (this._unload) window.removeEventListener('pagehide', this._unload);
    this._drop();
    this.entries.clear();
  }

  // Publish (or update) the lobby this tab hosts. Pass null to take it off the list.
  setMine(info) {
    this.mine = info || null;
    if (!this.stopped) this._beat();
  }

  // Ask every directory for a fresh list right now (the Refresh button).
  refresh() { this._beat(); }

  _drop() {
    for (const l of this.links.values()) { try { l.conn.close(); } catch { /* ignore */ } }
    this.links.clear();
    try { this.peer && this.peer.destroy(); } catch { /* ignore */ }
    this.peer = null; this.slot = -1;
  }

  _again(ms = 4000) {
    if (this.stopped) return;
    this._drop();
    this._setState('looking');
    clearTimeout(this.retry);
    this.fails++;
    this.retry = setTimeout(() => this._connect(), Math.min(30000, ms * Math.min(4, this.fails)) + Math.random() * 2000);
  }

  _setState(s) { this.state = s; this._emit(); }

  _local() {
    const now = Date.now();
    const out = [];
    for (const [k, e] of this.entries) {
      if (now - e.seen > STALE_MS) { this.entries.delete(k); continue; }
      out.push(e.info);
    }
    return out;
  }

  // Everything we know: our own directory's lobbies, every other directory's list, and our own lobby. One row per code.
  _merged() {
    const byCode = new Map();
    const add = (i) => { if (i && i.code && !byCode.has(i.code)) byCode.set(i.code, i); };
    if (this.mine) add(this.mine);
    for (const i of this._local()) add(i);
    const now = Date.now();
    for (const l of this.links.values()) if (l.list && now - l.seen < STALE_MS) for (const i of l.list) add(i);
    return [...byCode.values()];
  }

  _emit() { this.onList(this._merged(), this.state); }

  // Claim the first free directory slot; if every slot is taken, be a plain client.
  _connect(slot = 0) {
    if (this.stopped) return;
    if (slot === 0) this._drop();
    if (slot >= SLOTS) { this._open(-1); return; }
    let peer;
    try { peer = new Peer(slotId(slot), peerOptions()); } catch { this._again(8000); return; }
    let settled = false;
    peer.on('open', () => { if (settled) return; settled = true; try { this.peer && this.peer !== peer && this.peer.destroy(); } catch { /* ignore */ } for (const l of this.links.values()) { try { l.conn.close(); } catch { /* ignore */ } } this.links.clear(); this.peer = peer; this._open(slot); });
    peer.on('error', (err) => {
      if (settled) { if (this.peer === peer && err && err.type !== 'peer-unavailable') this._again(6000); return; }
      settled = true;
      try { peer.destroy(); } catch { /* ignore */ }
      if (err && err.type === 'unavailable-id') this._connect(slot + 1);
      else this._again(8000);
    });
  }

  // The peer is ready (as directory slot `slot`, or -1 for a plain client): accept registrations and link to the other slots.
  _open(slot) {
    if (this.stopped) return;
    const go = (peer) => {
      this.peer = peer; this.slot = slot; this.fails = 0;
      peer.on('disconnected', () => { if (this.peer === peer) this._again(3000); });
      if (slot >= 0) {
        peer.on('connection', (c) => {
          c.on('data', (d) => {
            if (!d || typeof d !== 'object') return;
            if (d.t === 'reg' && d.info) {
              const i = d.info;
              this.entries.set(c.peer, { seen: Date.now(), info: { code: String(i.code || '').slice(0, 4), host: String(i.host || '').slice(0, 14), players: Number(i.players) || 1, max: Number(i.max) || 8, started: !!i.started } });
            } else if (d.t === 'unreg') this.entries.delete(c.peer);
            else if (d.t === 'list') { try { c.send({ t: 'list', list: this.mine ? [...this._local(), this.mine] : this._local() }); } catch { /* ignore */ } }
            this._emit();
          });
          c.on('close', () => { this.entries.delete(c.peer); this._emit(); });
        });
      }
      this._setState('ready');
      this._link();
      this._beat();
    };
    if (slot >= 0) { go(this.peer); return; }
    let peer;
    try { peer = new Peer(undefined, peerOptions()); } catch { this._again(8000); return; }
    peer.on('open', () => { if (this.stopped) { try { peer.destroy(); } catch { /* ignore */ } return; } go(peer); });
    peer.on('error', (err) => { if (this.peer === peer && err && err.type === 'peer-unavailable') return; this._again(6000); });
  }

  // Keep a connection open to every other directory slot (cheap: a failed one is just retried on the next beat).
  _link() {
    if (this.stopped || !this.peer) return;
    for (let i = 0; i < SLOTS; i++) {
      if (i === this.slot) continue;
      const have = this.links.get(i);
      if (have && (have.conn.open || Date.now() - have.tried < 9000)) continue;
      if (have) { try { have.conn.close(); } catch { /* ignore */ } }
      let conn;
      try { conn = this.peer.connect(slotId(i), { reliable: true }); } catch { continue; }
      const link = { conn, list: null, seen: 0, tried: Date.now() };
      this.links.set(i, link);
      conn.on('open', () => { try { conn.send(this.mine ? { t: 'reg', info: this.mine } : { t: 'unreg' }); conn.send({ t: 'list' }); } catch { /* ignore */ } });
      conn.on('data', (d) => { if (d && d.t === 'list' && Array.isArray(d.list)) { link.list = d.list.slice(0, 40); link.seen = Date.now(); this._emit(); } });
      conn.on('close', () => { if (this.links.get(i) === link) { this.links.delete(i); this._emit(); } });
      conn.on('error', () => { /* the next beat tries again */ });
    }
  }

  _beat() {
    if (this.stopped || !this.peer) return;
    this._link();
    for (const l of this.links.values()) {
      if (!l.conn.open) continue;
      try {
        l.conn.send(this.mine ? { t: 'reg', info: this.mine } : { t: 'unreg' });
        l.conn.send({ t: 'list' });
      } catch { /* ignore */ }
    }
    this._emit();
  }
}
