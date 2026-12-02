// The airport lobby: a bright terminal hall where players gather before the flight. It has its own scene, a simple walking
// controller (flat floor, boxes to bump into) and two things to use: the invite kiosk (shows the room code and who has
// joined) and the boarding gate (the host takes everyone to the mountain).
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { buildScoutmaster, animateScoutmaster, buildPlush } from './avatar.js';
import { mulberry32 } from './rng.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { planePart, solidMesh } from './intro.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The Blender-made lobby props (assets/lobby.glb): benches, check-in desks, luggage, trolleys, palms, vending machines, bins and the airliner outside.
// Every placed copy is merged into one mesh per colour, so the whole set costs only a dozen draw calls. If the file cannot load, the plain hall is used.
const PRO = {};
export async function loadLobbyModels() {
  try { const g = await new GLTFLoader().loadAsync(new URL('./assets/lobby.glb', import.meta.url).href); g.scene.updateMatrixWorld(true); for (const n of ['bench', 'desk', 'suitcase', 'suitcase_s', 'duffel', 'trunk', 'briefcase', 'hatbox', 'rucksack', 'trolley', 'palm', 'vending', 'bin', 'plane']) { const o = g.scene.getObjectByName(n); if (o) PRO[n] = o; } }
  catch (e) { console.warn('lobby models failed to load, using the plain hall', e); }
}
class Dress {
  constructor() { this.buckets = new Map(); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); }
  place(name, x, y, z, ry = 0, sc = 1, recolor = []) {
    const proto = PRO[name]; if (!proto) return false;
    const m4 = this.M.compose(new THREE.Vector3(x, y, z), this.Q.setFromEuler(this.E.set(0, ry, 0)), new THREE.Vector3(sc, sc, sc)).clone();
    proto.traverse((o) => { if (!o.isMesh) return; const g = o.geometry.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.applyMatrix4(m4.clone().multiply(o.matrixWorld)); let c = o.material.color.clone(); for (const [from, to] of recolor) { const f = new THREE.Color(from); if (Math.abs(f.r - c.r) + Math.abs(f.g - c.g) + Math.abs(f.b - c.b) < 0.02) c = new THREE.Color(to); }
      const op = o.material.opacity < 0.999 ? o.material.opacity : 1, key = c.getHex() + '|' + op; let b = this.buckets.get(key); if (!b) this.buckets.set(key, (b = { c, op, list: [] })); b.list.push(g); });
    return true;
  }
  flush(scene) { for (const b of this.buckets.values()) { const m = new THREE.Mesh(mergeGeometries(b.list, false), toonMat({ color: b.c, transparent: b.op < 1, opacity: b.op })); m.frustumCulled = false; scene.add(m); } this.buckets.clear(); }
}

const mat = (c, o = {}) => toonMat({ color: c, ...o });
const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const tex = (cv, rx = 1, ry = 1) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t; };
// every picture is drawn at 2x (or 4x for the big tiling floor and carpet) resolution; the drawing code keeps using the logical size
const canvas = (w, h, S = 2) => { const c = document.createElement('canvas'); c.width = w * S; c.height = h * S; const g = c.getContext('2d'); g.scale(S, S); return [c, g]; };
const PA = ['Flight 7 to the island is now boarding at Gate 7.', 'Please keep your bags with you at all times.', 'Last call for Scout Troop 7: Gate 7.', 'The island flight is a little bumpy today. Keep your seat belt on.'];
const HALL = { x0: -18, x1: 18, z0: -14, z1: 14, h: 9 };

function checkerTexture() {
  const [c, g] = canvas(256, 256, 4), rnd = mulberry32(31);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {            // polished stone tiles, each a touch different
    const d = (i + j) % 2, k = (rnd() - 0.5) * 8; g.fillStyle = `rgb(${(d ? 248 : 222) + k},${(d ? 243 : 213) + k},${(d ? 229 : 190) + k})`; g.fillRect(i * 64, j * 64, 64, 64);
    const gr = g.createLinearGradient(i * 64, j * 64, i * 64 + 64, j * 64 + 64); gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(120,100,70,0.08)'); g.fillStyle = gr; g.fillRect(i * 64, j * 64, 64, 64);
    g.strokeStyle = 'rgba(150,130,95,0.16)'; g.lineWidth = 0.6; for (let v = 0; v < 2; v++) { g.beginPath(); let x = i * 64 + rnd() * 64, y = j * 64 + rnd() * 64; g.moveTo(x, y); for (let s = 0; s < 4; s++) { x += (rnd() - 0.3) * 18; y += (rnd() - 0.3) * 18; g.lineTo(x, y); } g.stroke(); }   // faint veins
  }
  for (let n = 0; n < 900; n++) { g.fillStyle = rnd() < 0.5 ? 'rgba(120,100,75,0.16)' : 'rgba(255,255,255,0.32)'; g.fillRect(rnd() * 256, rnd() * 256, 0.5 + rnd() * 0.9, 0.5 + rnd() * 0.9); }      // terrazzo flecks
  g.strokeStyle = '#bfb396'; g.lineWidth = 1.4; for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, 256); g.moveTo(0, k * 64); g.lineTo(256, k * 64); g.stroke(); }   // grout lines
  g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 0.5; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(k * 64 + 1.2, 0); g.lineTo(k * 64 + 1.2, 256); g.moveTo(0, k * 64 + 1.2); g.lineTo(256, k * 64 + 1.2); g.stroke(); }
  const t = tex(c, 5, 4); t.anisotropy = 8; return t;
}
function carpetTexture() {
  const [c, g] = canvas(256, 256, 4), rnd = mulberry32(37); g.fillStyle = '#2d68ad'; g.fillRect(0, 0, 256, 256);
  for (let n = 0; n < 5200; n++) { g.strokeStyle = rnd() < 0.5 ? 'rgba(20,60,120,0.16)' : 'rgba(110,170,225,0.12)'; g.lineWidth = 0.6; const x = rnd() * 256, y = rnd() * 256, a = rnd() * 6.28; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3); g.stroke(); }      // woven fibres
  for (const [x, y] of [[64, 64], [192, 64], [64, 192], [192, 192], [128, 128]]) for (let r = 14; r < 62; r += 14) { g.strokeStyle = '#1f4f8c'; g.lineWidth = 6; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.strokeStyle = 'rgba(120,175,230,0.35)'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, r + 2.6, 0, 7); g.stroke(); g.strokeStyle = 'rgba(10,40,90,0.3)'; g.beginPath(); g.arc(x, y, r - 2.6, 0, 7); g.stroke(); }
  const t = tex(c, 2, 8); t.anisotropy = 8; return t;
}
function signTexture(text, { w = 512, h = 128, bg = '#2a2118', fg = '#f2e8c8', size = 54 } = {}) { const [c, g] = canvas(w, h); g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill(); g.strokeStyle = '#b9a173'; g.lineWidth = 6; g.stroke(); g.fillStyle = fg; g.font = `400 ${size}px 'Darumadrop One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 3); return tex(c); }

export class LobbyPlayer {
  constructor() { this.pos = new THREE.Vector3(-10, 0, 8); this.vel = new THREE.Vector3(); this.yaw = -0.9; this.pitch = 0; this.mode = 'ground'; this.flags = {}; this.eyeH = 1.6; this.climbUp = new THREE.Vector3(0, 1, 0); this.climbRight = new THREE.Vector3(1, 0, 0); this.cn = new THREE.Vector3(0, 0, 1); this.rope = null; this.events = []; this.stepDist = 0; }
  get chest() { return new THREE.Vector3(this.pos.x, this.pos.y + 1.05, this.pos.z); }
}

export class Lobby {
  constructor(game) {
    this.g = game; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0xbfe0ee); this.scene.fog = new THREE.Fog(0xcfe6f0, 40, 90);
    this.solids = []; this.player = new LobbyPlayer(); this.t = 0; this.members = []; this.code = ''; this.isHost = true; this.offline = true;
    this._build();
  }
  _solid(x, z, w, d) { this.solids.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }); }
  _build() {
    const s = this.scene, { x0, x1, z0, z1, h } = HALL, W = x1 - x0, D = z1 - z0;
    s.add(new THREE.HemisphereLight(0xf2f8ff, 0xd8dde4, 1.9)); const sun = new THREE.DirectionalLight(0xfff3dc, 1.6); sun.position.set(-12, 22, 8); s.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xffffff, { map: checkerTexture() })); floor.rotation.x = -Math.PI / 2; s.add(floor);
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(13, D - 2), mat(0xffffff, { map: carpetTexture() })); carpet.rotation.x = -Math.PI / 2; carpet.position.set(-10, 0.012, 0); s.add(carpet);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xf4f1ea)); ceil.rotation.x = Math.PI / 2; ceil.position.y = h; s.add(ceil);
    // glass roof held up by white steel trusses (main beams across the hall, diagonal braces between them)
    const glassRoof = new THREE.Mesh(new THREE.PlaneGeometry(W - 2, D - 2), basic(0xcfeaf6)); glassRoof.rotation.x = Math.PI / 2; glassRoof.position.y = h - 0.03; s.add(glassRoof);
    const steel = basic(0xf7f6f2), steelShade = mat(0xe9e7e0);
    for (let i = 0; i <= 6; i++) { const x = x0 + 1 + i * (W - 2) / 6; const beam = box(0.35, 0.55, D, steelShade); beam.position.set(x, h - 0.35, 0); s.add(beam);
      if (i < 6) for (let k = 0; k < 6; k++) { const z = z0 + 2 + k * (D - 4) / 6, dx = (W - 2) / 6, len = Math.hypot(dx, (D - 4) / 6); const br = box(0.16, 0.16, len, steel); br.position.set(x + dx / 2, h - 0.5, z + (D - 4) / 12); br.rotation.y = Math.atan2(dx, (D - 4) / 6) * (k % 2 ? 1 : -1); s.add(br); } }
    for (let k = 0; k <= 4; k++) { const z = z0 + 1 + k * (D - 2) / 4; const purlin = box(W, 0.3, 0.3, steelShade); purlin.position.set(0, h - 0.45, z); s.add(purlin); }
    // walls: cream above a blue band; the left wall is mostly window
    const wallM = mat(0xefe9d9), bandM = mat(0x2f62a6);
    const back = box(W, h, 0.4, wallM); back.position.set(0, h / 2, z0); s.add(back); const bandB = box(W, 1.1, 0.5, bandM); bandB.position.set(0, 0.55, z0 + 0.05); s.add(bandB);
    const front = box(W, h, 0.4, wallM); front.position.set(0, h / 2, z1); s.add(front); const bandF = box(W, 1.1, 0.5, bandM); bandF.position.set(0, 0.55, z1 - 0.05); s.add(bandF);
    const right = box(0.4, h, D, wallM); right.position.set(x1, h / 2, 0); s.add(right);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(D, h - 1), basic(0xa9d9ec, { transparent: true, opacity: 0.55, side: THREE.DoubleSide })); glass.rotation.y = Math.PI / 2; glass.position.set(x0, h / 2 + 0.5, 0); s.add(glass);
    for (let i = 0; i <= 7; i++) { const m = box(0.3, h, 0.3, mat(0xf6f3ea)); m.position.set(x0, h / 2, z0 + i * (D / 7)); s.add(m); } const sill = box(0.5, 1, D, bandM); sill.position.set(x0, 0.5, 0); s.add(sill);
    const out = new THREE.Mesh(new THREE.PlaneGeometry(120, 60), basic(0xbfe3f2)); out.rotation.y = Math.PI / 2; out.position.set(x0 - 30, 12, 0); s.add(out);
    // columns, benches, palms
    for (const [x, z] of [[-3, -9], [-3, 9], [9, -9], [9, 9]]) { const c = box(1.1, h, 1.1, mat(0xf3efe3)); c.position.set(x, h / 2, z); s.add(c); const cap = box(1.5, 0.35, 1.5, bandM); cap.position.set(x, 0.5, z); s.add(cap); this._solid(x, z, 1.5, 1.5); }
    if (!PRO.bench) for (const [x, z, r] of [[-12, -12, 0], [-8, 12, 0], [13, 12, 0], [13, -3, 1.57]]) { const b = new THREE.Group(); const seat = box(3.2, 0.25, 0.9, mat(0x2f62a6)); seat.position.y = 0.55; const back2 = box(3.2, 0.7, 0.18, mat(0x2a5594)); back2.position.set(0, 0.95, 0.4); b.add(seat, back2); for (const lx of [-1.4, 1.4]) { const leg = box(0.12, 0.55, 0.7, mat(0x333b46)); leg.position.set(lx, 0.27, 0); b.add(leg); } b.position.set(x, 0, z); b.rotation.y = r; s.add(b); this._solid(x, z, r ? 1.2 : 3.3, r ? 3.3 : 1.2); }
    const palm = (x, z) => { const g = new THREE.Group(), pot = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.65, 0.7, 10), mat(0x2f62a6)); pot.position.y = 0.35; g.add(pot); const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.08, 10), mat(0x4a3a2a)); soil.position.y = 0.72; g.add(soil);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 3.2, 8), mat(0x6b4a32)); tr.position.y = 2.3; tr.rotation.z = 0.08; g.add(tr);
      for (let i = 0; i < 13; i++) { const a = i * 0.483, up = i % 3 === 0 ? 0.7 : 1.2; const f = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 5), mat(i % 2 ? 0x2a8a4a : 0x3aa858)); f.scale.set(0.42, 0.08, 1.6); f.position.set(0.12 + Math.cos(a) * 0.9, 3.75 - (up - 0.7) * 0.4, Math.sin(a) * 0.9); f.rotation.set(0, -a + Math.PI / 2, 0); f.rotateX(-up * 0.45); g.add(f); } g.position.set(x, 0, z); s.add(g); this._solid(x, z, 1.7, 1.7); };
    if (!PRO.palm) { palm(-16.2, -12); palm(-16.2, 12); palm(16, -12); palm(16, 6); }
    // hanging signs and boards
    // Hanging signs: the top sign hangs from the ceiling; signs stacked under it hang from the sign above (short rods), so no rod crosses a sign.
    const hang = (text, x, y, z, w = 4.4, ry = 0, from = h, o = {}) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), basic(0xffffff, { map: signTexture(text, o), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.y = ry; s.add(m);
      for (const dx of [-w * 0.4, w * 0.4]) { const len = from - (y + w / 8), r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 4), mat(0x333b46)); r.position.set(x + dx * Math.cos(ry), y + w / 8 + len / 2, z - dx * Math.sin(ry)); s.add(r); } };
    hang('Gate 7 Departure →', 4, 6.6, -2, 5); hang('← SHOPS', 4, 5.42, -2, 3.6, 0, 6.6 - 5 / 8); hang('Gates 8-16 ↑', 4, 4.42, -2, 3.6, 0, 5.42 - 3.6 / 8);
    const gateBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.6), basic(0xffffff, { map: (() => { const [c, g] = canvas(180, 260); g.fillStyle = '#f7f1e0'; g.fillRect(0, 0, 180, 260); g.strokeStyle = '#3a342a'; g.lineWidth = 6; g.strokeRect(5, 5, 170, 250); g.fillStyle = '#3a342a'; g.font = "400 40px 'Darumadrop One', sans-serif"; g.textAlign = 'center'; g.fillText('GATE', 90, 60); g.font = "400 150px 'Darumadrop One', sans-serif"; g.fillText('7', 90, 200); return tex(c); })() })); gateBoard.position.set(10.5, 4.2, -13.55); s.add(gateBoard);
    const dep = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.4), basic(0xffffff, { map: (() => { const [c, g] = canvas(420, 240); g.fillStyle = '#1d4fc4'; g.fillRect(0, 0, 420, 240); g.fillStyle = '#cfe0ff'; g.font = "400 26px 'Darumadrop One', sans-serif"; g.fillText('DEPARTURES', 16, 36); const r = mulberry32(4); for (let i = 0; i < 6; i++) { g.fillStyle = i === 0 ? '#ffd84a' : '#9fc0ff'; g.fillRect(16, 56 + i * 28, 120 + r() * 160, 12); g.fillRect(330, 56 + i * 28, 70, 12); } return tex(c); })() })); dep.position.set(-17.7, 3.4, -6); dep.rotation.y = Math.PI / 2; s.add(dep);
    // conveyor walkway (decor)
    const belt = box(2, 0.25, 9, mat(0x2b2f36)); belt.position.set(5.5, 0.12, 4); s.add(belt); const rail = box(0.12, 1, 9, mat(0x8a8f99)); for (const dx of [-1.05, 1.05]) { const r2 = rail.clone(); r2.position.set(5.5 + dx, 0.6, 4); s.add(r2); } this._solid(5.5, 4, 2.4, 9);
    if (PRO.bench) this._dress(hang);
    this._kiosk(); this._gate(); this._characters(); this._mergeStatic(); this._travellers(); this._tarmac();
  }
  // The hall is built from a lot of separate boxes; those that share a look (same colour and texture) are merged into one mesh each, so the lobby costs far fewer draw calls.
  _mergeStatic() {
    const groups = new Map(), drop = [];
    for (const o of this.scene.children) { if (!o.isMesh || !o.geometry || !o.material || Array.isArray(o.material)) continue; const m = o.material, g = o.geometry; if (!g.attributes.position || !g.attributes.normal || !g.attributes.uv || !g.index) continue;
      const key = [m.type, m.color ? m.color.getHex() : 0, m.map ? m.map.uuid : '', m.transparent ? m.opacity : 1, m.side, m.fog].join('|'); (groups.get(key) || groups.set(key, []).get(key)).push(o); }
    for (const list of groups.values()) { if (list.length < 2) continue; const geos = list.map((o) => { o.updateMatrix(); const g = o.geometry.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); g.applyMatrix4(o.matrix); return g; });
      const merged = new THREE.Mesh(mergeGeometries(geos, false), list[0].material); merged.frustumCulled = false; this.scene.add(merged); drop.push(...list); }
    for (const o of drop) this.scene.remove(o);
  }
  // the furnished hall: everything from lobby.glb, merged
  _dress(hang) {
    const s = this.scene, d = new Dress(), PI = Math.PI;
    const CASES = [0xc9372c, 0x2f62a6, 0xf2c14e, 0x3aa6a0, 0x7a4a2e, 0x4a8a4a], RED = [[0xc9372c, 0]];
    const bag = (n, x, y, z, ry, col, sc = 1) => d.place(n, x, y, z, ry, sc, [[0xc9372c, col]]);
    // benches: against the walls, and a row facing the windows
    for (const [x, z, r] of [[-12, -12.6, 0], [-8, 12.6, PI], [13, 12.6, PI], [16.9, -3, -PI / 2], [-16.6, -5, PI / 2], [-16.6, 5, PI / 2]]) { d.place('bench', x, 0, z, r); this._solid(x, z, Math.abs(Math.cos(r)) > 0.5 ? 3 : 1, Math.abs(Math.cos(r)) > 0.5 ? 1 : 3); }
    // check-in desks along the back wall, each with a belt and a scale
    for (const x of [-14.2, -8.6]) { d.place('desk', x, 0, -12.5, 0); this._solid(x + 0.9, -12.5, 5, 2.4); }
    hang('CHECK-IN', -10.6, 6.4, -12.2, 4.4);
    // luggage: piles waiting at the desks and by the benches, bags on trolleys along the right wall. Every piece is a different kind, size, colour and angle.
    const rnd = mulberry32(11), KINDS = ['suitcase', 'suitcase', 'suitcase_s', 'suitcase_s', 'duffel', 'duffel', 'rucksack', 'briefcase', 'hatbox', 'trunk'];
    const bagAt = (x, z, y = 0, yaw = null) => { const n = KINDS[(rnd() * KINDS.length) | 0], c = CASES[(rnd() * CASES.length) | 0], sc = 0.85 + rnd() * 0.35; return bag(n, x, y, z, yaw === null ? rnd() * 6.28 : yaw + (rnd() - 0.5) * 0.5, c, sc); };
    for (const [cx, cz, n] of [[-11.6, -10.6, 4], [-6.4, -10.8, 3], [-6.2, 11.2, 4], [-9.8, 11.5, 2], [15.4, 11.0, 3], [-15.0, -2.6, 2], [-15.1, 7.6, 2], [14.2, -5.2, 2]]) {
      for (let i = 0; i < n; i++) { const x = cx + (rnd() - 0.5) * 1.6, z = cz + (rnd() - 0.5) * 1.1; if (i > 1 && rnd() < 0.5) bagAt(x, z, 0.42 + (rnd() - 0.5) * 0.05); else bagAt(x, z); }
    }
    for (const [x, z] of [[16.8, 6.5], [16.8, 8.4]]) { d.place('trolley', x, 0, z, PI / 2); bagAt(x, z, 0.25, PI / 2); if (rnd() < 0.7) bagAt(x + 0.05, z + 0.1, 0.62, PI / 2); this._solid(x, z, 1, 1.1); }
    // vending machines, bins and palms
    for (const z of [-6.6, -5.3]) { d.place('vending', 17.2, 0, z, -PI / 2); } this._solid(17.2, -5.95, 1.1, 2.6);
    for (const [x, z] of [[-4.6, 12.9], [4.0, -13.0], [16.9, 10.2], [-16.9, 1]]) d.place('bin', x, 0, z, 0);
    for (const [x, z] of [[-16.2, -12], [-16.2, 12], [16, -12], [16, 6]]) { d.place('palm', x, 0, z, x * 0.31, 0.85); this._solid(x, z, 1.5, 1.5); }
    // the airliner parked outside the window, on a tarmac
    const tar = new THREE.Mesh(new THREE.PlaneGeometry(90, 100), mat(0x80858d)); tar.rotation.x = -Math.PI / 2; tar.position.set(-62, -0.03, 0); s.add(tar);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 100), mat(0xf2c14e)); line.rotation.x = -Math.PI / 2; line.position.set(-24, -0.02, 0); s.add(line);
    d.place('plane', -34, 0, -4, 0, 1.5); d.place('plane', -50, 0, 34, 0.15, 1.1);
    d.flush(s);
  }
  // ---- life in the hall: queues at the check-in desks, people crossing the floor, a baggage tug out on the tarmac, and announcements --------------------------
  _travellers() {
    this.trav = []; const body = planePart('trav'), lL = planePart('travLegL'), lR = planePart('travLegR'); if (!body || !lL || !lR) return;
    const SKIN = [0xf0c8a0, 0xd9a273, 0xb57a50, 0x8a5636, 0x6a3f27, 0xe8b894], SHIRT = [0xc9372c, 0x2f62a6, 0xf2c14e, 0x3aa6a0, 0x7a4a8c, 0x4a8a4a, 0xe8e2d0, 0xe0793a], HAT = [0x2f62a6, 0xc9372c, 0xf2c14e, 0x3aa6a0, 0x2b2f36], PACK = [0xd9692e, 0x4a8a4a, 0x2f62a6, 0x7a4a2e, 0xc9372c], PANTS = [0x24364d, 0x4a4036, 0x2b2f36, 0x5a6a50];
    const rnd = mulberry32(2024), pick = (a) => a[(rnd() * a.length) | 0];
    const make = (x, z, yaw, route, speed) => {
      const rc = { 0xe0a070: pick(SKIN), 0xc9372c: pick(SHIRT), 0x2f62a6: pick(HAT), 0xd9692e: pick(PACK), 0x24364d: pick(PANTS) }, g = new THREE.Group(), sc = 0.88 + rnd() * 0.22;
      const b = solidMesh(body, rc), l = solidMesh(lL, rc), r = solidMesh(lR, rc); const hipY = 0.46; l.position.set(-0.12, hipY, 0); r.position.set(0.12, hipY, 0); b.userData.base = 0; g.add(b, l, r);
      g.position.set(x, 0, z); g.rotation.y = yaw; g.scale.setScalar(sc); this.scene.add(g);
      const n = { g, b, l, r, route, speed, wp: 0, dir: 1, wait: rnd() * 2, ph: rnd() * 6, sc, face: yaw, idleT: rnd() * 6 }; this.trav.push(n); return n;
    };
    // standing in line at the two check-in desks
    for (const [dx, n] of [[-14.2, 3], [-8.6, 2]]) for (let i = 0; i < n; i++) make(dx + 0.9 + (rnd() - 0.5) * 0.3, -9.9 + i * 1.05, (rnd() - 0.5) * 0.3, null, 0);
    // two chatting by the windows
    make(-15.3, -0.6, -1.1, null, 0); make(-15.3, 0.7, -2.0, null, 0);
    // walking about (they keep to the open floor between the furniture)
    make(-4, 8, 0, [[-4, 8], [3, 4], [8.5, 9], [2, 11], [-5, 6]], 1.25);
    make(9, -9, 0, [[9, -9], [4, -5], [-3, -6], [-7, -2], [-6, 4]], 1.05);
    make(13, 2, 0, [[13, 2], [9, 8], [1.5, 7], [-2.5, 1.5], [3, -7], [12, -6]], 1.35);
    make(-2, 11, 0, [[-2, 11], [-10, 9], [-11.5, 5]], 0.95);
  }
  // a tug and two luggage carts shuttling along the tarmac outside the glass
  _tarmac() {
    const tug = planePart('tug'), cart = planePart('cart'); if (!tug || !cart) return;
    const g = new THREE.Group(); g.add(solidMesh(tug)); for (const z of [-3.1, -5.7]) { const c = solidMesh(cart); c.position.z = z; g.add(c); }
    g.position.set(-27.5, 0, -30); this.scene.add(g); this.tug = g;
  }
  _life(dt) {
    const t = this.t;
    for (const n of this.trav || []) {
      const g = n.g; let moving = false;
      if (n.route) {
        if (n.wait > 0) n.wait -= dt;
        else {
          const [tx, tz] = n.route[n.wp], dx = tx - g.position.x, dz = tz - g.position.z, d = Math.hypot(dx, dz);
          if (d < 0.25) { n.wp += n.dir; if (n.wp >= n.route.length || n.wp < 0) { n.dir = -n.dir; n.wp += n.dir * 2; } n.wait = 0.4 + Math.random() * 2.6; }
          else { g.position.x += dx / d * n.speed * dt; g.position.z += dz / d * n.speed * dt; n.face = Math.atan2(-dx, -dz); moving = true; }
        }
        let dy = n.face - g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); g.rotation.y += dy * Math.min(1, dt * 6);
      }
      n.ph += dt * (moving ? n.speed * 6.2 : 0); n.idleT += dt; const sw = moving ? Math.sin(n.ph) : 0;
      n.l.rotation.x = sw * 0.55; n.r.rotation.x = -sw * 0.55; n.b.position.y = moving ? Math.abs(Math.cos(n.ph)) * 0.035 : Math.sin(n.idleT * 1.6) * 0.006; n.b.rotation.z = moving ? Math.sin(n.ph) * 0.04 : Math.sin(n.idleT * 0.7) * 0.015; n.b.rotation.x = moving ? -0.07 : 0;
      if (!n.route && Math.sin(n.idleT * 0.5 + n.sc * 9) > 0.93) g.rotation.y += Math.sin(n.idleT * 3) * 0.003;     // a shift of weight while waiting
    }
    if (this.tug) { this.tug.position.z += 3.6 * dt; if (this.tug.position.z > 36) this.tug.position.z = -36; }
    // announcements over the speakers
    this.paT = (this.paT ?? 14) - dt; if (this.paT <= 0 && this.g.mode === 'lobby') {
      this.paT = 38 + Math.random() * 20; const A = this.g.audio, msg = PA[this.paI = ((this.paI ?? -1) + 1) % PA.length];
      if (A.ctx) { A._tone(784, 0.5, 0.06, 'sine'); setTimeout(() => A._tone(622, 0.8, 0.06, 'sine'), 260); } this.g.hud.toast(msg);
    }
  }
  _kiosk() {
    const s = this.scene, g = new THREE.Group(); g.position.set(0, 0, -2);
    const base = box(1.3, 1.55, 1.1, mat(0x3a4f9c)); base.position.y = 0.78; g.add(base);
    const [bc, bg] = canvas(256, 256); bg.fillStyle = '#3f55b4'; bg.fillRect(0, 0, 256, 256); bg.strokeStyle = '#2d3f8c'; bg.lineWidth = 5; for (const [x, y] of [[64, 64], [192, 64], [64, 192], [192, 192]]) for (let r = 12; r < 54; r += 14) { bg.beginPath(); bg.arc(x, y, r, 0, 7); bg.stroke(); }
    const patt = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.35), basic(0xffffff, { map: tex(bc) })); patt.position.set(0, 0.8, 0.56); g.add(patt);
    const top = box(1.5, 0.12, 1.3, mat(0xf4efe0)); top.position.y = 1.58; g.add(top);
    const pad = box(0.7, 0.04, 0.5, mat(0x5a6fd8)); pad.position.set(0, 1.66, 0.12); g.add(pad);
    const stem = box(0.3, 0.3, 0.16, mat(0xf4efe0)); stem.position.set(0, 1.72, -0.18); g.add(stem); // behind the screen, not through it
    const frame = box(1.42, 1.9, 0.14, mat(0xf4efe0)); frame.position.set(0, 2.75, 0); g.add(frame);
    this.screen = document.createElement('canvas'); this.screen.width = 1024; this.screen.height = 1400; this.screenTex = new THREE.CanvasTexture(this.screen); this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 1.72), basic(0xffffff, { map: this.screenTex })); scr.position.set(0, 2.75, 0.08); g.add(scr);
    const head = box(1.5, 0.5, 0.16, mat(0xf4efe0)); head.position.set(0, 4.0, 0); g.add(head);
    const [hc, hg] = canvas(512, 180); hg.fillStyle = '#f7f2e6'; hg.fillRect(0, 0, 512, 180); hg.fillStyle = '#3f55b4'; hg.font = "400 52px 'Darumadrop One', sans-serif"; hg.textAlign = 'center'; hg.textBaseline = 'middle'; hg.fillText('TRAILHEAD', 256, 66); hg.font = "400 30px 'Darumadrop One', sans-serif"; hg.fillText('AIRLINES', 256, 120);
    const hs = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.4), basic(0xffffff, { map: tex(hc) })); hs.position.set(0, 4.0, 0.09); g.add(hs);
    // glowing orange outline around both panels
    const glow = basic(0xffa63d); for (const [w2, h2, y] of [[1.58, 2.02, 2.75], [1.62, 0.62, 4.0]]) { const t = 0.045; for (const [bw, bh, bx, by] of [[w2, t, 0, y + h2 / 2], [w2, t, 0, y - h2 / 2], [t, h2, -w2 / 2, y], [t, h2, w2 / 2, y]]) { const e = box(bw, bh, 0.05, glow); e.position.set(bx, by, 0.11); g.add(e); } }
    const light = new THREE.PointLight(0xffb868, 3, 8, 1.6); light.position.set(0, 2.8, 1.2); g.add(light);
    s.add(g); this.kiosk = g; this._solid(0, -2, 1.7, 1.5); this.redraw();
  }
  _gate() {
    const s = this.scene, g = new THREE.Group(); g.position.set(10.5, 0, -13.5);
    for (const dx of [-1.5, 1.5]) { const p = box(0.4, 3.6, 0.5, mat(0x2f62a6)); p.position.set(dx, 1.8, 0.1); g.add(p); } const lintel = box(3.4, 0.45, 0.5, mat(0x2f62a6)); lintel.position.set(0, 3.8, 0.1); g.add(lintel);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.5), basic(0xfff1c8)); door.position.set(0, 1.78, 0.05); g.add(door); this.door = door;
    const [c, gg] = canvas(512, 128); gg.fillStyle = '#18323f'; gg.fillRect(0, 0, 512, 128); gg.fillStyle = '#ffd84a'; gg.font = "400 62px 'Darumadrop One', sans-serif"; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText('BOARDING NOW', 256, 68);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), basic(0xffffff, { map: tex(c) })); sign.position.set(0, 4.45, 0.4); g.add(sign);
    const desk = box(2.8, 1.1, 0.9, mat(0xefe9d9)); desk.position.set(-3.2, 0.55, 3); g.add(desk); const dtop = box(3, 0.1, 1.1, mat(0x2f62a6)); dtop.position.set(-3.2, 1.15, 3); g.add(dtop);
    s.add(g); this.gate = g; this._solid(7.3, -10.5, 2.9, 1.1);
  }
  _characters() {
    this.meyers = buildScoutmaster(); this.meyers.position.set(13.4, 0, -9.6); this.meyers.rotation.y = -0.5; this.meyers.scale.setScalar(0.9); this.scene.add(this.meyers); this._solid(13.4, -9.6, 1, 1);
    this.plush = buildPlush(); this.plush.position.set(-8.4, 0.62, 11.7); this.plush.rotation.y = Math.PI + 0.3; this.plush.scale.setScalar(0.8); this.scene.add(this.plush);
  }
  // The kiosk screen: gate title, who is here, the code to share.
  redraw() {
    const c = this.screen, g = c.getContext('2d'); g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 512, 700); g.fillStyle = '#f7f2e6'; g.fillRect(0, 0, 512, 700);
    g.fillStyle = '#3f55b4'; g.beginPath(); g.roundRect(30, 28, 452, 350, 22); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.font = "400 34px 'Darumadrop One', sans-serif"; g.fillText('GATE 7', 54, 78); g.fillText('MEMBERS', 54, 116);
    g.setLineDash([8, 6]); g.strokeStyle = '#cfd8ff'; g.lineWidth = 3; g.beginPath(); g.moveTo(54, 134); g.lineTo(458, 134); g.stroke(); g.setLineDash([]);
    g.font = "400 26px 'Darumadrop One', sans-serif"; const list = this.members.length ? this.members : [{ name: 'You' }]; list.slice(0, 4).forEach((m, i) => { g.fillStyle = ['#ffb04a', '#7fe0d8', '#ff8fb8', '#ffe46a'][i % 4]; g.beginPath(); g.arc(70, 168 + i * 40, 11, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(m.name + (m.host ? '  (host)' : ''), 94, 177 + i * 40); });
    g.fillStyle = '#cfd8ff'; g.font = "400 22px 'Darumadrop One', sans-serif"; g.fillText(this.offline ? 'Playing offline' : 'Flight code', 54, 352); if (!this.offline) { g.fillStyle = '#fff'; g.font = "400 40px 'Darumadrop One', sans-serif"; g.fillText(this.code, 250, 354); }
    g.strokeStyle = '#3f55b4'; g.lineWidth = 4; g.setLineDash([12, 8]); g.beginPath(); g.roundRect(34, 410, 444, 120, 16); g.stroke(); g.setLineDash([]); g.fillStyle = '#3f55b4'; g.font = "400 34px 'Darumadrop One', sans-serif"; g.textAlign = 'center'; g.fillText(this.offline ? 'START ALONE' : 'ADD MEMBERS', 256, 483);
    g.fillStyle = '#7a86c9'; g.font = "400 22px 'Darumadrop One', sans-serif"; g.fillText('Share the code with up to 3 friends', 256, 600); this.screenTex.needsUpdate = true;
  }
  setRoom({ offline, code, isHost, members }) { this.offline = offline; this.code = code || ''; this.isHost = isHost; this.members = members || []; this.redraw(); }

  // walking: flat floor, wall and box collision
  update(dt, inp) {
    this.t += dt; const P = this.player, sp = (inp.sprint ? 7.4 : 4.3);
    P.yaw -= inp.lookX; P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch - inp.lookY));
    const f = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)), r = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)), w = new THREE.Vector3().addScaledVector(f, inp.move.z).addScaledVector(r, inp.move.x);
    if (w.lengthSq() > 1) w.normalize(); P.vel.x += (w.x * sp - P.vel.x) * Math.min(1, dt * 12); P.vel.z += (w.z * sp - P.vel.z) * Math.min(1, dt * 12);
    P.flags.moving = w.lengthSq() > 0.01; P.flags.sprinting = inp.sprint && P.flags.moving;
    const R = 0.4; let nx = P.pos.x + P.vel.x * dt, nz = P.pos.z + P.vel.z * dt;
    nx = Math.max(HALL.x0 + R + 0.2, Math.min(HALL.x1 - R - 0.2, nx)); nz = Math.max(HALL.z0 + R + 0.2, Math.min(HALL.z1 - R - 0.2, nz));
    for (const b of this.solids) { // push out of boxes along the axis of least overlap
      if (nx > b.x0 - R && nx < b.x1 + R && nz > b.z0 - R && nz < b.z1 + R) { const dx = Math.min(nx - (b.x0 - R), b.x1 + R - nx), dz = Math.min(nz - (b.z0 - R), b.z1 + R - nz); if (dx < dz) nx = nx - b.x0 < b.x1 - nx ? b.x0 - R : b.x1 + R; else nz = nz - b.z0 < b.z1 - nz ? b.z0 - R : b.z1 + R; }
    }
    P.pos.x = nx; P.pos.z = nz; P.pos.y = 0;
    if (P.flags.moving) { P.stepDist += Math.hypot(P.vel.x, P.vel.z) * dt; if (P.stepDist > (P.flags.sprinting ? 2.6 : 1.9)) { P.stepDist = 0; this.g.audio.step('stone', P.flags.sprinting); } }
    this.door.material.color.setRGB(1, 0.93 + Math.sin(this.t * 2) * 0.03, 0.78); this._life(dt);
    animateScoutmaster(this.meyers, this.t); this.plush.userData.head.rotation.set(Math.sin(this.t * 0.8) * 0.06, Math.sin(this.t * 0.5) * 0.25, Math.sin(this.t * 0.6) * 0.05);
  }
  target() { // what the player is looking at, if close enough
    const P = this.player, look = new THREE.Vector3(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)), eye = new THREE.Vector3(P.pos.x, 1.6, P.pos.z), v = new THREE.Vector3();
    const test = (type, x, y, z, max, text) => { v.set(x - eye.x, y - eye.y, z - eye.z); const d = v.length(); if (d > max) return null; if (v.dot(look) / d < 0.7 && d > 1.6) return null; return { type, text, d }; };
    const k = test('kiosk', 0, 2.3, -2, 4.2, [this.offline ? 'see the flight' : 'invite friends', 'invite kiosk']), gt = test('gate', 10.5, 1.8, -13, 5.5, [this.isHost ? 'board the flight' : 'waiting for the host', 'boarding gate']);
    return k && gt ? (k.d < gt.d ? k : gt) : k || gt;
  }
}
