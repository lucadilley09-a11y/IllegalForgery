// Peer-to-peer room for the Milestone 0 test.
//
// One player makes a room and becomes the host. Everyone else joins with the
// 4-letter code. The host passes everyone's position on to everyone else.
// A free matchmaking server only introduces the players; after that they
// talk to each other directly.

import { Peer } from 'peerjs';
import { CODE_CHARS, ROOM_PREFIX, peerOptions } from './config.js';

const round2 = (n) => Math.round(n * 100) / 100;

export class Net {
  // handlers: onStatus(text, level), onRoom(code), onLink(state, detail),
  // onPlayerJoined(id, name), onPlayerLeft(id), onState(id, p, r), onPing(ms), onReset()
  constructor(handlers) {
    this.h = handlers;
    this._clear();
  }

  _clear() {
    this.peer = null;
    this.role = null; // 'host' | 'client' | null
    this.myId = null;
    this.code = null;
    this.name = 'Player';
    this.conns = new Map(); // host only: client id -> connection
    this.names = new Map(); // host only: id -> name
    this.hostConn = null; // client only
    this.connected = false;
    this.pingTimer = null;
    this.joinTimer = null;
  }

  _makeCode() {
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return code;
  }

  _explain(err) {
    switch (err && err.type) {
      case 'network':
      case 'server-error':
      case 'socket-error':
      case 'socket-closed':
        return 'Could not reach the matchmaking server. The network may be blocking it.';
      case 'browser-incompatible':
        return 'This browser cannot make direct connections.';
      case 'peer-unavailable':
        return 'No room with that code. Check the letters and try again.';
      case 'timeout':
        return err.message;
      default:
        return 'Connection problem: ' + ((err && (err.type || err.message)) || 'unknown');
    }
  }

  _openPeer(id) {
    return new Promise((resolve, reject) => {
      const peer = new Peer(id || undefined, peerOptions());
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { peer.destroy(); } catch { /* ignore */ }
        reject(Object.assign(new Error('Could not reach the matchmaking server within 10 seconds.'), { type: 'timeout' }));
      }, 10000);
      peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(peer);
      });
      peer.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { peer.destroy(); } catch { /* ignore */ }
        reject(err);
      });
    });
  }

  // ---- Host ----

  async host(name) {
    this.leave();
    this.role = 'host';
    this.name = name;
    this.h.onStatus('Contacting the matchmaking server…', 'info');
    this.h.onLink('pending', 'Making a room…');

    let lastError = null;
    for (let attempt = 0; attempt < 4 && !this.peer; attempt++) {
      const code = this._makeCode();
      try {
        this.peer = await this._openPeer(ROOM_PREFIX + code);
        this.code = code;
      } catch (err) {
        lastError = err;
        if (!(err && err.type === 'unavailable-id')) break;
      }
    }
    if (!this.peer) {
      const text = this._explain(lastError);
      this.role = null;
      this.h.onStatus(text, 'fail');
      this.h.onLink('fail', text);
      return false;
    }

    this.myId = this.peer.id;
    this.names.set(this.myId, name);
    this.peer.on('connection', (conn) => this._hostAccept(conn));
    this.peer.on('error', (err) => this.h.onStatus(this._explain(err), 'fail'));
    this.peer.on('disconnected', () => {
      // The matchmaking server dropped us. Players already connected keep working.
      try { this.peer.reconnect(); } catch { /* ignore */ }
    });
    this.h.onRoom(this.code);
    this.h.onStatus('Room is open. Send the code to a friend.', 'ok');
    this.h.onLink('warn', 'Room is open, waiting for a second player');
    return true;
  }

  _hostAccept(conn) {
    conn.on('open', () => this.conns.set(conn.peer, conn));
    conn.on('data', (d) => this._hostData(conn, d));
    conn.on('close', () => this._hostDrop(conn.peer));
    conn.on('error', () => this._hostDrop(conn.peer));
  }

  _hostData(conn, d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') {
      const name = String(d.name || 'Player').slice(0, 14);
      this.names.set(conn.peer, name);
      conn.send({
        t: 'welcome',
        id: conn.peer,
        hostId: this.myId,
        players: [...this.names].map(([id, n]) => ({ id, name: n })),
      });
      this._broadcast({ t: 'join', id: conn.peer, name }, conn.peer);
      this.h.onPlayerJoined(conn.peer, name);
      this.h.onLink('ok', `Connected: ${this.conns.size} other player${this.conns.size === 1 ? '' : 's'} in the room`);
      this.h.onStatus(`${name} joined the room.`, 'ok');
    } else if (d.t === 's') {
      this.h.onState(conn.peer, d.p, d.r);
      this._broadcast({ t: 's', id: conn.peer, p: d.p, r: d.r }, conn.peer);
    } else if (d.t === 'ping') {
      conn.send({ t: 'pong', ts: d.ts });
    }
  }

  _hostDrop(id) {
    const known = this.conns.delete(id) | this.names.delete(id);
    if (!known) return;
    this._broadcast({ t: 'left', id });
    this.h.onPlayerLeft(id);
    this.h.onStatus('A player left the room.', 'info');
    if (this.conns.size === 0) this.h.onLink('warn', 'Room is open, waiting for a second player');
  }

  _broadcast(msg, exceptId) {
    for (const [id, conn] of this.conns) {
      if (id !== exceptId && conn.open) conn.send(msg);
    }
  }

  // ---- Client ----

  async join(rawCode, name) {
    this.leave();
    const code = String(rawCode || '').trim().toUpperCase();
    if (code.length < 4) {
      this.h.onStatus('Type the 4-letter room code first.', 'fail');
      return false;
    }
    this.role = 'client';
    this.code = code;
    this.name = name;
    this.h.onStatus('Contacting the matchmaking server…', 'info');
    this.h.onLink('pending', 'Joining…');

    try {
      this.peer = await this._openPeer(null);
    } catch (err) {
      return this._failJoin(this._explain(err));
    }
    this.myId = this.peer.id;
    this.peer.on('error', (err) => this._failJoin(this._explain(err)));

    this.h.onStatus(`Looking for room ${code}…`, 'info');
    const conn = this.peer.connect(ROOM_PREFIX + code, { reliable: true });
    this.hostConn = conn;

    this.joinTimer = setTimeout(() => {
      if (!this.connected) {
        this._failJoin('Found the matchmaking server but could not connect to the host. A school network may be blocking direct connections.');
      }
    }, 15000);

    conn.on('open', () => conn.send({ t: 'hello', name }));
    conn.on('data', (d) => this._clientData(d));
    conn.on('close', () => {
      if (this.connected) {
        this.h.onStatus('The host left, so the room closed.', 'fail');
        this.h.onLink('fail', 'The host left the room');
        this.leave();
      }
    });
    return true;
  }

  _failJoin(text) {
    if (this.role !== 'client' || this.connected) return false;
    this.h.onStatus(text, 'fail');
    this.h.onLink('fail', text);
    this.leave();
    return false;
  }

  _clientData(d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'welcome') {
      this.connected = true;
      clearTimeout(this.joinTimer);
      for (const p of d.players) if (p.id !== this.myId) this.h.onPlayerJoined(p.id, p.name);
      this.h.onRoom(this.code);
      this.h.onStatus('You are in the room.', 'ok');
      this.h.onLink('ok', 'Connected to the host');
      this.pingTimer = setInterval(() => {
        if (this.hostConn && this.hostConn.open) this.hostConn.send({ t: 'ping', ts: performance.now() });
      }, 2000);
    } else if (d.t === 'join') {
      this.h.onPlayerJoined(d.id, d.name);
    } else if (d.t === 'left') {
      this.h.onPlayerLeft(d.id);
    } else if (d.t === 's') {
      this.h.onState(d.id, d.p, d.r);
    } else if (d.t === 'pong') {
      this.h.onPing(Math.round(performance.now() - d.ts));
    }
  }

  // ---- Both ----

  sendState(x, z, yaw) {
    if (!this.role) return;
    const p = [round2(x), round2(z)];
    const r = round2(yaw);
    if (this.role === 'host') {
      this._broadcast({ t: 's', id: this.myId, p, r });
    } else if (this.connected && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ t: 's', p, r });
    }
  }

  leave() {
    clearInterval(this.pingTimer);
    clearTimeout(this.joinTimer);
    const hadRoom = this.role !== null;
    try { if (this.hostConn) this.hostConn.close(); } catch { /* ignore */ }
    for (const conn of this.conns.values()) {
      try { conn.close(); } catch { /* ignore */ }
    }
    try { if (this.peer) this.peer.destroy(); } catch { /* ignore */ }
    this._clear();
    if (hadRoom) this.h.onReset();
  }
}
