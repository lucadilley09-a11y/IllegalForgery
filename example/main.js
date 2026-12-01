// Tag Yard: the smallest useful game on the shared core. It shows the four things a new game supplies:
//   1. a config object (room prefix, settings, how to clean a "look"),
//   2. a RoomNet subclass with the game's rules (who is chasing, what a tag is worth),
//   3. a draw loop,
//   4. input that sends position with net.sendState().
// Everything else (rooms, codes, names, lobby, rounds, results, scoreboard) comes from the core.

import { RoomNet } from '../src/core/room-net.js';
import { planMatch } from '../src/core/match.js';

const COLORS = ['#ef6a45', '#4a9be0', '#f2b632', '#55b57a', '#a67bd6', '#ee7aa8'];
const cleanLook = (l) => ({ c: Math.max(0, Math.min(COLORS.length - 1, Math.floor(Number(l && l.c) || 0))) });
const cleanSettings = (s) => ({ guard: 'player', guards: 1, minutes: Math.max(1, Math.min(5, Math.floor(Number(s && s.minutes) || 1))) });

class TagNet extends RoomNet {
  constructor(handlers) {
    super(handlers, { prefix: 'extag-', defaults: { guard: 'player', guards: 1, minutes: 1 }, cleanSettings, cleanLook, planMatch, resultsMs: 6000 });
  }
  _resetGame() { this.tagged = new Set(); }
  roundRoles(m, ids) { const chasers = m.guardsOf(m.n); return { chasers, runners: ids.filter((i) => !chasers.includes(i)) }; }
  clearRound() { this.tagged.clear(); }
  hostMessage(id, d) {
    if (d.t !== 'tag') return false;
    this.tag(id, d.target);
    return true;
  }
  clientMessage(d) { if (d.t === 'tagged') { this.h.onTagged(d.id); return true; } return false; }
  tag(by, target) {
    if (this.role !== 'host' || !this.round || !this.round.chasers.includes(by) || this.tagged.has(target)) return;
    this.tagged.add(target);
    this._broadcast({ t: 'tagged', id: target });
    this.h.onTagged(target);
  }
  scoreRound(r) {
    const rows = [...r.chasers.map((id) => ({ id, name: this.names.get(id), gained: this.tagged.size * 100 })),
      ...r.runners.map((id) => ({ id, name: this.names.get(id), gained: this.tagged.has(id) ? 0 : 100 }))];
    return { rows, awards: [] };
  }
}

const $ = (id) => document.getElementById(id);
const players = new Map(); // id -> { x, y, color, name }
const me = { x: 60 + Math.random() * 520, y: 40 + Math.random() * 340 };
const keys = new Set();
let tagged = new Set();
const say = (t) => { $('msg').textContent = t; };

const net = new TagNet({
  onStatus: (t, level) => { if (level !== 'ok') say(t); }, onLink: () => {}, onReset: () => players.clear(), onPing: () => {},
  onRoom: (code) => { say('Room code: ' + code + ' (share it)'); if (net.role === 'host') $('start').hidden = false; },
  onPlayerJoined: (id, name, look) => players.set(id, { x: 320, y: 210, name, color: COLORS[look.c] }),
  onPlayerLeft: (id) => players.delete(id),
  onState: (id, p) => { const q = players.get(id); if (q) { q.x = p[0]; q.y = p[1]; } },
  onStart: () => {},
  onRound: (r) => { tagged = new Set(); say(`Round ${r.n}/${r.of}: you are ${r.chasers.includes(net.myId) ? 'the CHASER' : 'a runner'}`); },
  onTagged: (id) => { tagged.add(id); if (id === net.myId) say('You were tagged!'); },
  onResults: (res) => say('Round over. ' + res.rows.map((r) => `${r.name} ${r.total}`).join(' · ')),
  onOver: (board) => say('Game over. ' + board.map((r) => `${r.name} ${r.total}`).join(' · ')),
});
net.look = { c: Math.floor(Math.random() * COLORS.length) };

$('host').onclick = () => net.host('Host');
$('join').onclick = () => net.join($('code').value, 'Guest');
$('start').onclick = () => { net.start(); net.startMatch(); $('start').hidden = true; };
addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));

let last = performance.now(), sendT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const dx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const dy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  if (!tagged.has(net.myId)) { me.x = Math.max(10, Math.min(630, me.x + dx * 200 * dt)); me.y = Math.max(10, Math.min(410, me.y + dy * 200 * dt)); }
  sendT += dt;
  if (net.role && sendT > 1 / 15) {
    sendT = 0;
    net.sendState(me.x, me.y, 0);
    if (net.round && net.round.chasers.includes(net.myId)) {
      for (const [id, p] of players) if (Math.hypot(p.x - me.x, p.y - me.y) < 22) net.role === 'host' ? net.tag(net.myId, id) : net.sendToHost({ t: 'tag', target: id });
    }
  }
  const g = $('c').getContext('2d');
  g.clearRect(0, 0, 640, 420);
  const draw = (x, y, color, name, out) => { g.globalAlpha = out ? 0.3 : 1; g.fillStyle = color; g.fillRect(x - 10, y - 10, 20, 20); g.strokeStyle = '#000'; g.strokeRect(x - 10, y - 10, 20, 20); g.fillStyle = '#fff'; g.fillText(name, x - 14, y - 14); g.globalAlpha = 1; };
  for (const [id, p] of players) draw(p.x, p.y, p.color, p.name, tagged.has(id));
  if (net.role) draw(me.x, me.y, COLORS[net.look.c], 'you', tagged.has(net.myId));
}
requestAnimationFrame(frame);
