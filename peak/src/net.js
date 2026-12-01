// Co-op networking over PeerJS (browser to browser, no server of ours). The host creates a room whose id is a 4-letter code
// and relays every message to the other players (a star). Up to 4 players. Messages are small JSON objects:
//   hello / roster / start    room management
//   s                         a player's state (position, look, mode), about 12 times a second
//   ev                        something that happened in the world (crate opened, fire lit, item picked up...)
import { Peer } from 'peerjs';

const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0 or 1: they are mixed up when read aloud
const params = new URLSearchParams(location.search);
export const MAX_PLAYERS = 4;
const PREFIX = 'peakgame-';

function peerOptions() {
  const c = params.get('broker'); if (!c) return { debug: 0 };
  const [host, port] = c.split(':'); return { host, port: Number(port) || 9000, path: '/', secure: params.get('secure') === '1', debug: 0 };
}

export class Net {
  constructor() { addEventListener('pagehide', () => this.close()); this.peer = null; this.conns = new Map(); this.isHost = false; this.code = ''; this.idx = 0; this.roster = []; this.h = {}; this.hostConn = null; this.seed = ''; this.name = ''; }
  on(ev, fn) { (this.h[ev] ||= []).push(fn); return this; }
  emit(ev, ...a) { for (const f of this.h[ev] || []) f(...a); }

  host(name, seed) {
    this.isHost = true; this.name = name; this.seed = seed; this.roster = [{ idx: 0, name, id: 'host' }];
    return new Promise((resolve, reject) => {
      let tries = 0;
      const attempt = () => {
        const code = Array.from({ length: 4 }, () => CHARS[(Math.random() * CHARS.length) | 0]).join('');
        const peer = new Peer(PREFIX + code, peerOptions()); let done = false;
        const timer = setTimeout(() => { if (!done) { done = true; peer.destroy(); reject(new Error('Could not reach the matchmaking server.')); } }, 9000);
        peer.on('open', () => { if (done) return; done = true; clearTimeout(timer); this.peer = peer; this.code = code; this._watch(); peer.on('connection', (c) => this._incoming(c)); peer.on('error', (e) => this.emit('error', e)); resolve(code); });
        peer.on('error', (e) => { if (done) return; if (e.type === 'unavailable-id' && ++tries < 6) { done = true; clearTimeout(timer); peer.destroy(); attempt(); } else { done = true; clearTimeout(timer); reject(new Error(e.type === 'network' || e.type === 'server-error' ? 'Could not reach the matchmaking server.' : e.message || e.type)); } });
      };
      attempt();
    });
  }
  _watch() { // drop anyone who has gone quiet (their tab froze or the network dropped)
    clearInterval(this._hb); this._hb = setInterval(() => { const now = Date.now(); if (this.isHost) { for (const c of [...this.conns.values()]) if (now - (c._last || now) > 12000) { c.close(); this._drop(c); } } else if (this.hostConn && now - (this._lastHost || now) > 15000) { clearInterval(this._hb); this.emit('closed'); } }, 3000); }
  _incoming(conn) {
    conn.on('data', (m) => { conn._last = Date.now(); this._hostData(conn, m); }); conn.on('close', () => this._drop(conn)); conn.on('error', () => this._drop(conn));
  }
  _hostData(conn, m) {
    if (m.t === 'hello') {
      if (this.roster.length >= MAX_PLAYERS) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 200); return; }
      let idx = 1; while (this.roster.some((p) => p.idx === idx)) idx++;
      conn._idx = idx; this.conns.set(conn.peer, conn); this.roster.push({ idx, name: String(m.name || 'Scout').slice(0, 14), id: conn.peer }); this._roster(); return;
    }
    if (conn._idx === undefined) return; m.from = conn._idx;
    for (const [id, c] of this.conns) if (c !== conn && c.open) c.send(m);   // relay to the others
    this.emit('msg', m);
  }
  _roster() { const m = { t: 'roster', players: this.roster, seed: this.seed }; for (const c of this.conns.values()) if (c.open) c.send(m); this.emit('roster', this.roster); }
  _drop(conn) { if (conn._idx === undefined) return; this.conns.delete(conn.peer); this.roster = this.roster.filter((p) => p.idx !== conn._idx); conn._idx = undefined; this._roster(); this.emit('left'); }

  join(code, name) {
    this.name = name; this.code = code;
    return new Promise((resolve, reject) => {
      const peer = new Peer(undefined, peerOptions()); let done = false;
      const fail = (msg) => { if (done) return; done = true; clearTimeout(timer); try { peer.destroy(); } catch { /* already gone */ } reject(new Error(msg)); };
      const timer = setTimeout(() => fail('Could not reach that game.'), 12000);
      peer.on('error', (e) => fail(e.type === 'peer-unavailable' ? 'No game with that code.' : e.type === 'network' || e.type === 'server-error' ? 'Could not reach the matchmaking server.' : e.message || e.type));
      peer.on('open', () => {
        const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        conn.on('open', () => { this.peer = peer; this.hostConn = conn; this._lastHost = Date.now(); this._watch(); conn.send({ t: 'hello', name }); });
        conn.on('data', (m) => {
          this._lastHost = Date.now();
          if (m.t === 'full') return fail('That game is full (4 players).');
          if (m.t === 'roster') { this.roster = m.players; this.seed = m.seed; const me = m.players.find((p) => p.id === peer.id); if (me) this.idx = me.idx; if (!done) { done = true; clearTimeout(timer); resolve(m); } this.emit('roster', this.roster); return; }
          this.emit('msg', m);
        });
        conn.on('close', () => { this.emit('closed'); });
      });
    });
  }
  // Send to everyone else (the host relays for clients).
  send(m) { m.from = this.idx; if (this.isHost) { for (const c of this.conns.values()) if (c.open) c.send(m); } else if (this.hostConn?.open) this.hostConn.send(m); }
  get others() { return this.roster.filter((p) => p.idx !== this.idx); }
  close() { clearInterval(this._hb); try { this.peer?.destroy(); } catch { /* already gone */ } this.peer = null; }
}
