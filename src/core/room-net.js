// Peer-to-peer room, reusable by any party game.
//
// One player makes a room and becomes the host. Everyone else joins with the
// 4-letter code. The host passes everyone's position on to everyone else and
// keeps the rules (rounds, scores). A free matchmaking server only introduces
// the players; after that they talk to each other directly.
//
// A game extends this class and overrides the hooks marked HOOK below.

import { Peer } from 'peerjs';
import { CODE_CHARS, peerOptions } from './broker.js';

const round2 = (n) => Math.round(n * 100) / 100;
const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Player';

export class RoomNet {
  // handlers: onStatus(text, level), onRoom(code), onLink(state, detail),
  // onPlayerJoined(id, name), onPlayerLeft(id), onState(id, p, r), onPing(ms), onReset()
  // cfg: { prefix, defaults, cleanSettings(s), cleanLook(l), planMatch(ids, settings), resultsMs }
  constructor(handlers, cfg) {
    this.h = handlers;
    this.cfg = cfg;
    this.look = cfg.cleanLook({}); // how I look; set by the page before hosting or joining
    this.seed = 0; // the host's random seed for the room (paintings, layouts...)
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
    this.hostId = null;
    this.ready = new Map(); // host only: id -> true when that player readied up
    this.started = false;
    this.match = null; // host only: { n, of, guardsOf }
    this.scores = new Map();   // host only: id -> total points
    this.stolen = new Map();   // host only: id -> paintings banked over the whole game (forgers only)
    this.ending = false; this.endTimer = null;
    this.round = null; // the round in play: { n, of, secs, ...whatever the game adds }
    this.looks = new Map(); // host only: id -> look
    this.settings = { ...this.cfg.defaults };
    this.pingTimer = null;
    this.joinTimer = null;
    this._resetGame();
  }

  // HOOK: set up the game's own host-side state. Called whenever the room is cleared.
  _resetGame() {}
  // HOOK: handle a game message. Return true if it was yours.
  hostMessage() { return false; }
  clientMessage() { return false; }
  // HOOK: extra fields for a joining player's welcome, and what to do with them.
  welcomeExtra() { return {}; }
  clientWelcome() {}
  // HOOK: a position/state update arrived at the host.
  _noteState() {}
  // HOOK: a player left the room (host side).
  playerDropped() {}
  // HOOK: who plays what this round, e.g. { guards, forgers }.
  roundRoles(m, ids) { return {}; }
  // HOOK: forget everything from the last round.
  clearRound() {}
  // HOOK: score the round: return { rows: [{ id, name, gained, ... }], awards: [{ title, name, note }] }.
  scoreRound() { return { rows: [], awards: [] }; }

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
        this.peer = await this._openPeer(this.cfg.prefix + code);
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
    this.hostId = this.myId;
    this.names.set(this.myId, name);
    this.looks.set(this.myId, this.cfg.cleanLook(this.look));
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
    if (this.names.has(conn.peer) && this.hostMessage(conn.peer, d)) return;
    if (d.t === 'votecast') { this._takeVote(conn.peer, d.pick); return; }
    if (d.t === 'hello') {
      if (this.names.size >= (this.cfg.maxPlayers || 10)) { try { conn.send({ t: 'full' }); } catch { /* ignore */ } setTimeout(() => { try { conn.close(); } catch { /* ignore */ } }, 300); return; }
      const name = cleanName(d.name);
      const look = this.cfg.cleanLook(d.look);
      this.names.set(conn.peer, name);
      this.looks.set(conn.peer, look);
      conn.send({
        t: 'welcome',
        id: conn.peer,
        hostId: this.myId,
        players: [...this.names].map(([id, n]) => ({ id, name: n, ready: !!this.ready.get(id), look: this.looks.get(id) })),
        started: this.started,
        seed: this.seed,
        settings: this.settings,
        round: this.round,
        ...this.welcomeExtra(),
      });
      this._broadcast({ t: 'join', id: conn.peer, name, look }, conn.peer);
      this.h.onPlayerJoined(conn.peer, name, look);
      this.h.onLink('ok', `Connected: ${this.conns.size} other player${this.conns.size === 1 ? '' : 's'} in the room`);
      this.h.onStatus(`${name} joined the room.`, 'ok');
    } else if (d.t === 's') {
      this._noteState(conn.peer, d.p, d.f, d.c, d.h);
      this.h.onState(conn.peer, d.p, d.r, d.f, d.c);
      this._broadcast({ t: 's', id: conn.peer, p: d.p, r: d.r, f: d.f, c: d.c }, conn.peer);
    } else if (d.t === 'ready') {
      if (!this.names.has(conn.peer) || this.started) return;
      const ready = !!d.ready;
      this.ready.set(conn.peer, ready);
      this._broadcast({ t: 'ready', id: conn.peer, ready });
      this.h.onReady?.(conn.peer, ready);
    } else if (d.t === 'name') {
      if (!this.names.has(conn.peer)) return;
      const name = cleanName(d.name);
      this.names.set(conn.peer, name);
      this._broadcast({ t: 'name', id: conn.peer, name }, conn.peer);
      this.h.onPlayerRenamed?.(conn.peer, name);
    } else if (d.t === 'look') {
      if (!this.names.has(conn.peer)) return;
      const look = this.cfg.cleanLook(d.look);
      this.looks.set(conn.peer, look);
      this._broadcast({ t: 'look', id: conn.peer, look }, conn.peer);
      this.h.onPlayerLooked?.(conn.peer, look);
    } else if (d.t === 'ping') {
      conn.send({ t: 'pong', ts: d.ts });
    }
  }

  _hostDrop(id) {
    this.ready.delete(id);
    this.looks.delete(id);
    this.playerDropped(id);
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
    const conn = this.peer.connect(this.cfg.prefix + code, { reliable: true });
    this.hostConn = conn;

    this.joinTimer = setTimeout(() => {
      if (!this.connected) {
        this._failJoin('Found the matchmaking server but could not connect to the host. A school network may be blocking direct connections.');
      }
    }, 15000);

    conn.on('open', () => conn.send({ t: 'hello', name, look: this.look }));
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
    if (d.t !== 'welcome' && this.clientMessage(d)) return;
    if (d.t === 'full') { clearTimeout(this.joinTimer); this.h.onStatus('That room is full (10 players).', 'bad'); this.leave?.(); return; }
    if (d.t === 'welcome') {
      this.connected = true;
      clearTimeout(this.joinTimer);
      this.hostId = d.hostId;
      this.seed = d.seed || 0;
      this.started = !!d.started;
      this.h.onSeed?.(this.seed);
      this.settings = this.cfg.cleanSettings(d.settings);
      this.h.onSettings?.(this.settings);
      for (const p of d.players) {
        if (p.id === this.myId) continue;
        this.h.onPlayerJoined(p.id, p.name, this.cfg.cleanLook(p.look));
        if (p.ready) this.h.onReady?.(p.id, true);
      }
      this.h.onRoom(this.code);
      this.h.onStatus('You are in the room.', 'ok');
      if (this.started) this.h.onStart?.();
      this.round = d.round || null;
      if (this.round) this.h.onRound?.(this.round);
      this.clientWelcome(d);
      this.h.onLink('ok', 'Connected to the host');
      this.pingTimer = setInterval(() => {
        if (this.hostConn && this.hostConn.open) this.hostConn.send({ t: 'ping', ts: performance.now() });
      }, 2000);
    } else if (d.t === 'join') {
      this.h.onPlayerJoined(d.id, d.name, this.cfg.cleanLook(d.look));
    } else if (d.t === 'look') {
      this.h.onPlayerLooked?.(d.id, this.cfg.cleanLook(d.look));
    } else if (d.t === 'settings') {
      this.settings = this.cfg.cleanSettings(d.s);
      this.h.onSettings?.(this.settings);
    } else if (d.t === 'left') {
      this.h.onPlayerLeft(d.id);
    } else if (d.t === 's') {
      this.h.onState(d.id, d.p, d.r, d.f, d.c);
    } else if (d.t === 'ready') {
      this.h.onReady?.(d.id, !!d.ready);
    } else if (d.t === 'name') {
      this.h.onPlayerRenamed?.(d.id, cleanName(d.name));
    } else if (d.t === 'round') {
      const { t, ...rest } = d; this.round = rest;
      this.h.onRound?.(this.round);
    } else if (d.t === 'vote') {
      this.h.onVote?.(d.opts || [], d.ms || 12000, {}, d.n, d.of);
    } else if (d.t === 'tally') {
      this.h.onTally?.(d.tally || {});
    } else if (d.t === 'voted') {
      this.h.onVoted?.(d.map, d.tally || {});
    } else if (d.t === 'results') {
      this.h.onResults?.(d);
    } else if (d.t === 'over') {
      this.round = null;
      this.h.onOver?.(d.board || []);
    } else if (d.t === 'lobby') {
      this.started = false;
      this.round = null;
      this.h.onLobby?.();
    } else if (d.t === 'start') {
      this.started = true;
      this.h.onStart?.();
    } else if (d.t === 'pong') {
      this.h.onPing(Math.round(performance.now() - d.ts));
    }
  }

  // ---- Lobby ----

  // A guest tells the host they are ready (or not). The host's own button is "Start game".
  setReady(ready) {
    if (this.role === 'client' && this.connected && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ t: 'ready', ready: !!ready });
    }
  }

  // Host only: everyone moves into the museum together.
  start() {
    if (this.role !== 'host' || this.started) return false;
    this.started = true;
    this._broadcast({ t: 'start' });
    return true;
  }

  // Host only: work out who guards when, then open round one.
  startMatch() {
    if (this.role !== 'host') return false;
    const plan = this.cfg.planMatch([...this.names.keys()], this.settings);
    this.match = { n: 0, of: plan.of, guardsOf: plan.guardsOf };
    this.scores = new Map([...this.names.keys()].map((id) => [id, 0]));
    this.stolen = new Map();
    return this.nextRound();
  }

  _board() {
    return [...this.scores].map(([id, total]) => ({ id, name: this.names.get(id) || 'Player', total })).sort((a, b) => b.total - a.total);
  }

  // Host only: the round is over. Score it, show everyone the results, then move on.
  endRound() {
    if (this.role !== 'host' || !this.round || this.ending) return false;
    this.ending = true;
    const r = this.round;
    const { rows, awards } = this.scoreRound(r);
    for (const row of rows) {
      this.scores.set(row.id, (this.scores.get(row.id) || 0) + row.gained);
      if (row.role === 'forger') this.stolen.set(row.id, (this.stolen.get(row.id) || 0) + (row.banked || 0)); // who ever tried to steal, and how much
    }
    for (const row of rows) row.total = this.scores.get(row.id);
    rows.sort((a, b) => b.gained - a.gained);
    const res = { n: r.n, of: r.of, rows, awards, last: !this.match || this.match.n >= this.match.of, ms: this.cfg.resultsMs };
    this._broadcast({ t: 'results', ...res });
    this.h.onResults?.(res);
    clearTimeout(this.endTimer);
    this.inResults = true;
    this.endTimer = setTimeout(() => this.nextRound(), this.cfg.resultsMs);
    return true;
  }

  // Host only: skip the rest of the round-results screen.
  skipResults() {
    if (this.role !== 'host' || !this.inResults) return false;
    clearTimeout(this.endTimer);
    return this.nextRound();
  }

  // Host only: the next round, or the end of the game after the last one.
  nextRound() {
    const m = this.match;
    if (this.role !== 'host' || !m) return false;
    this.inResults = false;
    if (m.n >= m.of) {
      this.round = null;
      this.match = null;
      // Playing forger all game and never getting a painting into a van costs points.
      const pen = this.settings.penalty === false ? 0 : (this.cfg.noStealPenalty || 0);
      const penalised = new Set();
      if (pen) for (const [id, n] of this.stolen) if (n === 0) { this.scores.set(id, (this.scores.get(id) || 0) - pen); penalised.add(id); }
      const board = this._board();
      for (const row of board) if (penalised.has(row.id)) row.penalty = pen;
      this._broadcast({ t: 'over', board });
      this.h.onOver?.(board);
      return false;
    }
    const opts = this.cfg.voteOptions;
    const fixed = this.settings.map;
    if (fixed && fixed !== 'vote' && opts && opts.includes(fixed)) return this._openRound(fixed);   // the host picked one map for the whole game
    if (opts && opts.length > 1 && !this.voting) return this._openVote(opts);
    return this._openRound(this.pendingMap);
  }

  // Host only: everyone picks the map for the next round. Most votes wins, a tie is settled at random.
  _openVote(opts) {
    const ms = this.cfg.voteMs || 12000;
    this.voting = { opts: [...opts], picks: new Map(), until: Date.now() + ms };
    this._broadcast({ t: 'vote', opts: this.voting.opts, ms, n: this.match.n + 1, of: this.match.of });
    this.h.onVote?.(this.voting.opts, ms, this._tally(), this.match.n + 1, this.match.of);
    clearTimeout(this.voteTimer);
    this.voteTimer = setTimeout(() => this._closeVote(), ms);
    return true;
  }

  _tally() {
    const v = this.voting, t = {};
    if (!v) return t;
    for (const o of v.opts) t[o] = 0;
    for (const pick of v.picks.values()) if (pick in t) t[pick]++;
    return t;
  }

  // A vote from a player (host or guest). Everyone sees the running count.
  castVote(pick) {
    if (this.role === 'host') return this._takeVote(this.myId, pick);
    this.sendToHost({ t: 'votecast', pick });
    return true;
  }

  _takeVote(id, pick) {
    const v = this.voting;
    if (!v || !v.opts.includes(pick) || !this.names.has(id)) return false;
    v.picks.set(id, pick);
    const tally = this._tally();
    this._broadcast({ t: 'tally', tally });
    this.h.onTally?.(tally, id, pick);
    if (v.picks.size >= this.names.size) { clearTimeout(this.voteTimer); this.voteTimer = setTimeout(() => this._closeVote(), 900); }
    return true;
  }

  _closeVote() {
    const v = this.voting;
    if (!v) return;
    clearTimeout(this.voteTimer);
    const tally = this._tally();
    const top = Math.max(...Object.values(tally));
    const tied = v.opts.filter((o) => tally[o] === top);
    const map = tied[Math.floor(Math.random() * tied.length)];
    this.voting = null;
    this.pendingMap = map;
    this._broadcast({ t: 'voted', map, tally });
    this.h.onVoted?.(map, tally);
    this.voteTimer = setTimeout(() => { if (this.match) this._openRound(map); }, this.cfg.voteWonMs ?? 1300);
  }

  _openRound(map) {
    const m = this.match;
    const ids = [...this.names.keys()];
    const roles = this.roundRoles(m, ids);
    m.n++;
    this.clearRound();
    this.ending = false;
    this.round = { n: m.n, of: m.of, secs: this.settings.minutes * 60, ...(map ? { map } : {}), ...roles };
    this.pendingMap = null;
    this._broadcast({ t: 'round', ...this.round });
    this.h.onRound?.(this.round);
    return true;
  }


  // A guest sends the host a game message (the host's hostMessage hook receives it).
  sendToHost(msg) {
    if (this.role === 'client' && this.connected && this.hostConn && this.hostConn.open) this.hostConn.send(msg);
  }

  // Host only: after the last round, back to the lobby for another go.
  backToLobby() {
    if (this.role !== 'host') return;
    this.started = false;
    this.round = null;
    this.match = null;
    clearTimeout(this.endTimer); clearTimeout(this.voteTimer); this.voting = null; this.ending = false;
    this.ready.clear();
    this._broadcast({ t: 'lobby' });
    this.h.onLobby?.();
  }

  // Host only: change the rules. Everyone else sees the new rules straight away.
  setSettings(patch) {
    if (this.role !== 'host' || this.started) return false;
    this.settings = this.cfg.cleanSettings({ ...this.settings, ...patch });
    this._broadcast({ t: 'settings', s: this.settings });
    this.h.onSettings?.(this.settings);
    return true;
  }

  setLook(look) {
    this.look = this.cfg.cleanLook(look);
    if (this.role === 'host') {
      this.looks.set(this.myId, this.look);
      this._broadcast({ t: 'look', id: this.myId, look: this.look });
    } else if (this.role === 'client' && this.connected && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ t: 'look', look: this.look });
    }
  }

  rename(name) {
    name = cleanName(name);
    this.name = name;
    if (this.role === 'host') {
      this.names.set(this.myId, name);
      this._broadcast({ t: 'name', id: this.myId, name });
    } else if (this.role === 'client' && this.connected && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ t: 'name', name });
    }
  }

  // ---- Both ----

  // Position, facing, a few flag bits, what I carry, and one private number only the host sees.
  sendState(x, z, yaw, flags = 0, carry, hidden = 0, fl = 0) {
    if (!this.role) return;
    const p = [round2(x), round2(z), fl | 0];
    const r = round2(yaw);
    if (this.role === 'host') {
      this._noteState(this.myId, p, flags, carry, hidden);
      this._broadcast({ t: 's', id: this.myId, p, r, f: flags, c: carry });
    } else if (this.connected && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ t: 's', p, r, f: flags, c: carry, h: hidden });
    }
  }

  leave() {
    clearTimeout(this.endTimer); clearTimeout(this.voteTimer); this.voting = null;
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
