// Peer-to-peer room for the Milestone 0 test.
//
// One player makes a room and becomes the host. Everyone else joins with the
// 4-letter code. The host passes everyone's position on to everyone else.
// A free matchmaking server only introduces the players; after that they
// talk to each other directly.

import { Peer } from 'peerjs';
import { CODE_CHARS, ROOM_PREFIX, peerOptions, planMatch, cleanLook, cleanSettings, DEFAULT_SETTINGS, SCORE, RESULTS_MS } from './config.js';

const round2 = (n) => Math.round(n * 100) / 100;
const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Player';

export class Net {
  // handlers: onStatus(text, level), onRoom(code), onLink(state, detail),
  // onPlayerJoined(id, name), onPlayerLeft(id), onState(id, p, r), onPing(ms), onReset()
  constructor(handlers) {
    this.h = handlers;
    this.look = cleanLook({}); // how I look; set by the page before hosting or joining
    this.seed = 0; // which set of paintings the room is using; the host decides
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
    this.gstat = new Map();    // host only: this round, guard id -> { catches, fakes }
    this.ending = false; this.endTimer = null;
    this.cans = new Set();     // host only: knocked-over cans this round
    this.round = null; // the round in play: { n, of, guards, forgers, secs }
    this.pos = new Map(); this.evid = new Map(); this.hidden = new Map(); this.frozenUntil = new Map(); this.arrested = new Set(); // host only: the referee's notes
    this.bank = new Map(); // host only: player id -> painting slots loaded into their van
    this.walls = new Map(); // host only: painting slot -> { state, img } for every painting that is not on its wall as the original
    this.looks = new Map(); // host only: id -> look
    this.settings = { ...DEFAULT_SETTINGS };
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
    this.hostId = this.myId;
    this.names.set(this.myId, name);
    this.looks.set(this.myId, cleanLook(this.look));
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
    if (d.t === 'can') {
      if (this.names.has(conn.peer)) this._can(Number(d.i), Number(d.x), Number(d.z));
      return;
    }
    if (d.t === 'hello') {
      const name = cleanName(d.name);
      const look = cleanLook(d.look);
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
        walls: [...this.walls].map(([slot, w]) => ({ slot, state: w.state, img: w.img })),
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
    } else if (d.t === 'arrest') {
      if (this.names.has(conn.peer)) this.arrestAttempt(conn.peer, d.target);
    } else if (d.t === 'search') {
      if (this.names.has(conn.peer)) this.searchAttempt(conn.peer, d.target);
    } else if (d.t === 'inspect') {
      if (this.names.has(conn.peer)) this.inspectAttempt(conn.peer, d.slot);
    } else if (d.t === 'bank') {
      if (!this.names.has(conn.peer)) return;
      this.claimBank(conn.peer, d.slots);
    } else if (d.t === 'act') {
      if (!this.names.has(conn.peer)) return;
      this.claimWall(d.slot, d.state, d.img, conn.peer);
    } else if (d.t === 'look') {
      if (!this.names.has(conn.peer)) return;
      const look = cleanLook(d.look);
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
    if (this.round) this.round = { ...this.round, guards: this.round.guards.filter((g) => g !== id), forgers: this.round.forgers.filter((g) => g !== id) };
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
    if (d.t === 'welcome') {
      this.connected = true;
      clearTimeout(this.joinTimer);
      this.hostId = d.hostId;
      this.seed = d.seed || 0;
      this.started = !!d.started;
      this.h.onSeed?.(this.seed);
      this.settings = cleanSettings(d.settings);
      this.h.onSettings?.(this.settings);
      for (const p of d.players) {
        if (p.id === this.myId) continue;
        this.h.onPlayerJoined(p.id, p.name, cleanLook(p.look));
        if (p.ready) this.h.onReady?.(p.id, true);
      }
      this.h.onRoom(this.code);
      this.h.onStatus('You are in the room.', 'ok');
      if (this.started) this.h.onStart?.();
      this.round = d.round || null;
      if (this.round) this.h.onRound?.(this.round);
      for (const w of d.walls || []) this.h.onWall?.(w.slot, w.state, w.img, null);
      this.h.onLink('ok', 'Connected to the host');
      this.pingTimer = setInterval(() => {
        if (this.hostConn && this.hostConn.open) this.hostConn.send({ t: 'ping', ts: performance.now() });
      }, 2000);
    } else if (d.t === 'join') {
      this.h.onPlayerJoined(d.id, d.name, cleanLook(d.look));
    } else if (d.t === 'look') {
      this.h.onPlayerLooked?.(d.id, cleanLook(d.look));
    } else if (d.t === 'settings') {
      this.settings = cleanSettings(d.s);
      this.h.onSettings?.(this.settings);
    } else if (d.t === 'left') {
      this.h.onPlayerLeft(d.id);
    } else if (d.t === 's') {
      this.h.onState(d.id, d.p, d.r, d.f, d.c);
    } else if (d.t === 'ready') {
      this.h.onReady?.(d.id, !!d.ready);
    } else if (d.t === 'name') {
      this.h.onPlayerRenamed?.(d.id, cleanName(d.name));
    } else if (d.t === 'caught') {
      this.h.onCaught?.(d.id, d.by, d.how, d.what);
    } else if (d.t === 'wrong') {
      this.h.onWrong?.(d.by, d.ms);
    } else if (d.t === 'clean') {
      this.h.onClean?.(d.id, d.by);
    } else if (d.t === 'found') {
      this.h.onFound?.(d.slot);
    } else if (d.t === 'ai') {
      this.h.onAi?.(d.p, d.r, d.m);
    } else if (d.t === 'banked') {
      this.h.onBanked?.(d.id, d.slots);
    } else if (d.t === 'wall') {
      this.h.onWall?.(d.slot, d.state, d.img, d.by);
    } else if (d.t === 'round') {
      this.round = { n: d.n, of: d.of, guards: d.guards || [], forgers: d.forgers || [], secs: d.secs };
      this.h.onRound?.(this.round);
    } else if (d.t === 'canned') {
      this.h.onCan?.(d.i, d.x, d.z);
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
    const plan = planMatch([...this.names.keys()], this.settings);
    this.match = { n: 0, of: plan.of, guardsOf: plan.guardsOf };
    this.scores = new Map([...this.names.keys()].map((id) => [id, 0]));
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
    const rows = [];
    for (const id of r.forgers) {
      const banked = (this.bank.get(id) || []).length;
      const gained = banked * SCORE.paint;
      rows.push({ id, name: this.names.get(id) || 'Player', role: 'forger', banked, caught: this.arrested.has(id), gained });
    }
    for (const id of r.guards) {
      const g = this.gstat.get(id) || { catches: 0, fakes: 0 };
      rows.push({ id, name: this.names.get(id) || 'Player', role: 'guard', catches: g.catches, fakes: g.fakes, gained: g.catches * SCORE.catch + g.fakes * SCORE.fake });
    }
    for (const row of rows) this.scores.set(row.id, (this.scores.get(row.id) || 0) + row.gained);
    for (const row of rows) row.total = this.scores.get(row.id);
    rows.sort((a, b) => b.gained - a.gained);
    const awards = [];
    const fs = rows.filter((x) => x.role === 'forger');
    const top = fs.slice().sort((a, b) => b.banked - a.banked)[0];
    if (top && top.banked > 0) awards.push({ title: 'Master Thief', name: top.name, note: `${top.banked} ${top.banked === 1 ? 'painting' : 'paintings'} in the van` });
    const gs = rows.filter((x) => x.role === 'guard').sort((a, b) => b.gained - a.gained)[0];
    if (gs && gs.gained > 0) awards.push({ title: 'Eagle Eyes', name: gs.name, note: `${gs.catches} caught, ${gs.fakes} fake${gs.fakes === 1 ? '' : 's'} found` });
    if (!r.guards.length && [...this.arrested].length) awards.push({ title: 'Eagle Eyes', name: 'The AI guard', note: `${this.arrested.size} caught` });
    if (fs.length && fs.every((x) => !x.caught) && fs.some((x) => x.banked > 0)) awards.push({ title: 'Ghosts', name: 'The forgers', note: 'Nobody was caught' });
    const res = { n: r.n, of: r.of, rows, awards, last: !this.match || this.match.n >= this.match.of, ms: RESULTS_MS };
    this._broadcast({ t: 'results', ...res });
    this.h.onResults?.(res);
    clearTimeout(this.endTimer);
    this.endTimer = setTimeout(() => this.nextRound(), RESULTS_MS);
    return true;
  }

  // Host only: the next round, or the end of the game after the last one.
  nextRound() {
    const m = this.match;
    if (this.role !== 'host' || !m) return false;
    if (m.n >= m.of) {
      this.round = null;
      this.match = null;
      const board = this._board();
      this._broadcast({ t: 'over', board });
      this.h.onOver?.(board);
      return false;
    }
    const guards = m.guardsOf(m.n);
    m.n++;
    const forgers = [...this.names.keys()].filter((id) => !guards.includes(id));
    this.walls.clear(); // a fresh museum every round
    this.arrested.clear(); this.evid.clear(); this.hidden.clear(); this.frozenUntil.clear(); this.pos.clear();
    this.bank.clear(); this.gstat.clear(); this.cans.clear(); this.ending = false;
    this.round = { n: m.n, of: m.of, guards, forgers, secs: this.settings.minutes * 60 };
    this._broadcast({ t: 'round', ...this.round });
    this.h.onRound?.(this.round);
    return true;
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
    return !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) <= range;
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
  sendAi(x, z, yaw, moving) {
    if (this.role === 'host') this._broadcast({ t: 'ai', p: [round2(x), round2(z)], r: round2(yaw), m: moving ? 1 : 0 });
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

  // Host only: after the last round, back to the lobby for another go.
  backToLobby() {
    if (this.role !== 'host') return;
    this.started = false;
    this.round = null;
    this.match = null;
    clearTimeout(this.endTimer); this.ending = false;
    this.ready.clear();
    this._broadcast({ t: 'lobby' });
    this.h.onLobby?.();
  }

  // Host only: change the rules. Everyone else sees the new rules straight away.
  setSettings(patch) {
    if (this.role !== 'host' || this.started) return false;
    this.settings = cleanSettings({ ...this.settings, ...patch });
    this._broadcast({ t: 'settings', s: this.settings });
    this.h.onSettings?.(this.settings);
    return true;
  }

  setLook(look) {
    this.look = cleanLook(look);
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

  sendState(x, z, yaw, flags = 0, carry, hidden = 0) {
    if (!this.role) return;
    const p = [round2(x), round2(z)];
    const r = round2(yaw);
    if (this.role === 'host') {
      this._noteState(this.myId, p, flags, carry, hidden);
      this._broadcast({ t: 's', id: this.myId, p, r, f: flags, c: carry });
    } else if (this.connected && this.hostConn && this.hostConn.open) {
      this.hostConn.send({ t: 's', p, r, f: flags, c: carry, h: hidden });
    }
  }

  leave() {
    clearTimeout(this.endTimer);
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
