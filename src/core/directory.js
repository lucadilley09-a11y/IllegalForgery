// A lobby list with no server of our own.
//
// One browser tab at a time acts as the "directory": it claims a fixed, well-known peer id on the free matchmaking
// server and keeps the list of public lobbies in memory. Everyone else (and every public host) connects to it,
// sends its lobby details every few seconds, and asks for the list. If the directory tab closes, the next browser
// to notice takes the id over and the lobbies re-appear within a few seconds.

import { Peer } from 'peerjs';
import { peerOptions } from './broker.js';

const DIR_ID = 'artforger-lobby-directory-v1';
const STALE_MS = 20000;   // a lobby that has not checked in for this long is gone
const BEAT_MS = 5000;

export class Directory {
  // onList(lobbies, state): lobbies = [{ code, host, players, max, started, map? }], state = 'looking' | 'ready' | 'offline'
  constructor(onList) {
    this.onList = onList;
    this.entries = new Map();   // directory tab only: key -> { info, seen }
    this.mine = null;           // the lobby this tab is hosting publicly, if any
    this.peer = null; this.conn = null; this.isDir = false;
    this.timer = null; this.retry = null; this.stopped = true; this.state = 'looking';
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this._connect();
    this.timer = setInterval(() => this._beat(), BEAT_MS);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer); clearTimeout(this.retry);
    this._drop();
    this.entries.clear();
  }

  // Publish (or update) the lobby this tab hosts. Pass null to take it off the list.
  setMine(info) {
    this.mine = info || null;
    if (!this.stopped) this._beat();
  }

  _drop() {
    try { this.conn && this.conn.close(); } catch { /* ignore */ }
    try { this.peer && this.peer.destroy(); } catch { /* ignore */ }
    this.conn = null; this.peer = null; this.isDir = false;
  }

  _again(ms = 4000) {
    if (this.stopped) return;
    this._drop();
    this._setState('looking');
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this._connect(), ms + Math.random() * 2000);
  }

  _setState(s) { this.state = s; this._emit(); }

  _list() {
    const now = Date.now();
    const out = [];
    for (const [k, e] of this.entries) {
      if (now - e.seen > STALE_MS) { this.entries.delete(k); continue; }
      out.push(e.info);
    }
    if (this.isDir && this.mine) out.push(this.mine);
    return out;
  }

  _emit() { this.onList(this.isDir ? this._list() : (this.remoteList || []), this.state); }

  // First try to become the directory; if the id is taken, connect to whoever holds it.
  _connect() {
    if (this.stopped) return;
    this._drop();
    let peer;
    try { peer = new Peer(DIR_ID, peerOptions()); } catch { this._again(8000); return; }
    this.peer = peer;
    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.isDir = true;
      this._setState('ready');
      peer.on('connection', (c) => {
        c.on('data', (d) => {
          if (!d || typeof d !== 'object') return;
          if (d.t === 'reg' && d.info) {
            const i = d.info;
            this.entries.set(c.peer, { seen: Date.now(), info: { code: String(i.code || '').slice(0, 4), host: String(i.host || '').slice(0, 14), players: Number(i.players) || 1, max: Number(i.max) || 8, started: !!i.started } });
          } else if (d.t === 'unreg') this.entries.delete(c.peer);
          else if (d.t === 'list') { try { c.send({ t: 'list', list: this._list() }); } catch { /* ignore */ } }
          this._emit();
        });
        c.on('close', () => { this.entries.delete(c.peer); this._emit(); });
      });
    });
    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (err && err.type === 'unavailable-id') this._asClient();
      else this._again(8000);
    });
    peer.on('disconnected', () => { if (this.peer === peer && this.isDir) this._again(3000); });
  }

  _asClient() {
    if (this.stopped) return;
    this._drop();
    let peer;
    try { peer = new Peer(undefined, peerOptions()); } catch { this._again(8000); return; }
    this.peer = peer;
    peer.on('open', () => {
      if (this.peer !== peer) return;
      const conn = peer.connect(DIR_ID, { reliable: true });
      this.conn = conn;
      const giveUp = setTimeout(() => { if (this.conn === conn && !conn.open) this._connect(); }, 6000); // the directory tab left: try to take over
      conn.on('open', () => { clearTimeout(giveUp); this._setState('ready'); this._beat(); });
      conn.on('data', (d) => { if (d && d.t === 'list' && Array.isArray(d.list)) { this.remoteList = d.list.slice(0, 40); this._emit(); } });
      conn.on('close', () => { if (this.conn === conn) this._connect(); });
      conn.on('error', () => { if (this.conn === conn) this._connect(); });
    });
    peer.on('error', () => { if (this.peer === peer) this._again(6000); });
  }

  _beat() {
    if (this.stopped) return;
    if (this.isDir) { this._emit(); return; }
    const c = this.conn;
    if (!c || !c.open) return;
    try {
      if (this.mine) c.send({ t: 'reg', info: this.mine }); else c.send({ t: 'unreg' });
      c.send({ t: 'list' });
    } catch { /* ignore */ }
  }
}
