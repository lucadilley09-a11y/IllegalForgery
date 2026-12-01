// PEAK: the game loop. Everything else lives in its own module; this file only connects them.
import '@fontsource-variable/nunito';
import '@fontsource-variable/fredoka';
import * as THREE from 'three';
import { CFG } from './config.js';
import { hashString, dailySeedName, clamp, lerp } from './rng.js';
import { World } from './world.js';
import { Survival } from './survival.js';
import { Player } from './player.js';
import { Inventory, ITEMS, makeItem, renderIcons, itemName } from './items.js';
import { Hands } from './hands.js';
import { Hud } from './hud.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { Badges } from './badges.js';
import { Post } from './post.js';
import { Menu } from './menu.js';

const params = new URLSearchParams(location.search);
const seedName = params.get('seed') || dailySeedName();
const DEBUG = params.has('debug');
const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem('peak.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('peak.' + k, JSON.stringify(v)); } catch { /* storage may be blocked */ } } };

const QUALITY = [ // [pixel ratio cap, shadows, view distance scale, painted post pass]. Resolution is the LAST thing to give.
  [1.25, true, 1, true],      // 0 full
  [1.25, true, 0.85, true],   // 1 a little less far
  [1.25, false, 0.85, true],  // 2 no shadows
  [1.25, false, 0.7, true],   // 3 nearer horizon
  [1.25, false, 0.7, false],  // 4 no painted pass
  [1, false, 0.6, false],     // 5 only now: resolution
  [0.8, false, 0.5, false],
];

class Game {
  _applyQuality() {
    const [pr, sh, view, painted] = QUALITY[this.qLevel], dpr = devicePixelRatio || 1; this.post.enabled = painted && !params.has('flat');
    this.pixelRatio = Math.min(dpr, pr); this._resize();
    this.world.setShadows(sh && this.settings.shadows); this.world.viewScale = view;
  }

  async boot() {
    const canvas = this.canvas = $('c');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(devicePixelRatio || 1, 1.25); r.setPixelRatio(this.pixelRatio); r.autoClear = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; // re-rendered only when the sun's view moves (see World.update)
    this.scene = new THREE.Scene(); this.handScene = new THREE.Scene(); this.post = new Post(r); this.post.enabled = !params.has('flat');
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.08, 420); this.camera.position.set(0, 3, 30);
    this.settings = Object.assign({ sens: 1, fov: 75, vol: 0.8, mus: 0.5, shadows: true, invert: false }, store.get('settings', {}));
    this.seedName = seedName; this.seed = hashString(seedName);
    const bar = (f, m) => { this.hud?.progress(f, m); const i = document.querySelector('#load .lb i'); if (i) i.style.width = f * 100 + '%'; };
    bar(0.02, "Shaping today's mountain…");
    this.world = new World(this.scene, this.seed);
    const T0 = performance.now(); const lg = (m) => DEBUG && console.info('[boot]', m, Math.round(performance.now() - T0) + 'ms');
    await this.world.init((f) => { lg('progress ' + f.toFixed(2)); bar(f * 0.9, f < 0.65 ? 'Raising the cliffs…' : f < 0.9 ? 'Planting trees…' : 'Packing the luggage…'); });
    lg('world ready');
    bar(0.93, 'Drawing item icons…'); await new Promise((r2) => setTimeout(r2, 0));
    this.icons = renderIcons(); lg('icons'); this.hud = new Hud(this.icons);
    this.badges = new Badges((t) => this.hud.toast(t)); this.survival = new Survival(); this.inv = new Inventory(); this.input = new Input(canvas); this.audio = new AudioSys();
    this.player = new Player(this.world, this.survival, this.inv); this.hands = new Hands(this.handScene, this.world);
    this.player.world = this.world;
    this.useProgress = 0; this.useTarget = null; this.shake = 0; this.stats = { falls: 0, time: 0, deaths: 0, items: 0 };
    this.qLevel = 0; this.running = false; this.paused = false; this.won = false; this.winT = 0; this.downT = 0; this.target = null; this.fps = { frames: 0, t: 0, ms: 16 };
    this.respawn(true); this.world.update(0.001, this); this._bindUI(); this._settings();
    $('seedline').textContent = `Today's mountain: ${seedName}. Climb it. Rest at camps. Light the summit beacon.`;
    $('load').classList.remove('on'); this._resize(); addEventListener('resize', () => this._resize());
    this.last = performance.now(); this.camera.rotation.order = 'YXZ'; this.mode = 'run';
    if (DEBUG) this.start(); else this.enterMenu();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---- main menu ------------------------------------------------------------------------------------------------------
  enterMenu() {
    this.mode = 'menu'; this.running = false; document.body.classList.add('menu', 'inmenu'); $('start').classList.remove('on');
    const c = this.world.camps[0]; this.menuCam = { pos: new THREE.Vector3(c.x - 0.6, c.y + 1.7, c.z + 8.5), yaw: 0.08 };
    this.menu = new Menu(this, [
      { label: 'HOST GAME', big: true, icons: 4, go: () => this.enterLobby('host') },
      { label: 'PLAY OFFLINE', go: () => this.enterLobby('offline') },
      { label: 'JOIN GAME', go: () => this.showJoin(true) },
      { label: 'SETTINGS', go: () => this.openSettings() },
      { label: 'ACCOLADES', go: () => this.showBadges(true) },
      { label: 'ALL GAMES', go: () => { location.href = '../'; } },
    ]);
    this.menu.place({ yaw: this.menuCam.yaw }, this.menuCam.pos); this.menu.show(true);
    this.hands.arms.forEach((a) => { a.group.visible = false; }); this.hands.heldGroup.visible = false; this.camera.fov = 60; this.camera.updateProjectionMatrix();
    $('ver').textContent = 'v' + __VERSION__ + '  ·  ' + seedName; $('note').textContent = `Today's mountain is ready. Climb it, rest at camps, and light the summit beacon.`;
    const tick = () => { const n = new Date(), next = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1), s = Math.max(0, Math.floor((next - n) / 1000)); $('cd').textContent = `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m ${s % 60}s`; };
    tick(); this._cd = setInterval(tick, 1000);
  }
  menuTick(dt) {
    const t = (this.menuT = (this.menuT || 0) + dt), mc = this.menuCam, cam = this.camera;
    cam.position.set(mc.pos.x + Math.sin(t * 0.21) * 0.22, mc.pos.y + Math.sin(t * 0.33) * 0.04, mc.pos.z); cam.rotation.set(0.1 + Math.sin(t * 0.17) * 0.008, mc.yaw + Math.sin(t * 0.13) * 0.015, 0, 'YXZ');
    this.world.update(dt, this); this.menu.update(dt, cam);
  }
  leaveMenu() { this.menu?.show(false); clearInterval(this._cd); document.body.classList.remove('menu', 'inmenu'); this.camera.fov = this.settings.fov; this.camera.updateProjectionMatrix(); }
  enterLobby(kind, code) { this.beginRun(); }
  beginRun() { this.leaveMenu(); this.mode = 'run'; this.canvas.requestPointerLock?.(); this.start(); }
  showJoin(on) { $('joinbox').classList.toggle('on', on); if (on) { $('joinmsg').textContent = ''; $('joincode').value = ''; $('joincode').focus(); } }
  showBadges(on) {
    $('badgescr').classList.toggle('on', on); if (!on) return;
    $('bprog').textContent = `${this.badges.have.size} / ${this.badges.total}`;
    $('bstrip').innerHTML = this.badges.list().map((b) => `<div class="bdg ${b.have ? '' : 'lock'}" title="${b.desc}"><i style="background:hsl(${b.hue} 72% 56%)"><svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" fill="#fff8e2" stroke="#18200f" stroke-width="1.6" stroke-linejoin="round"/></svg></i>${b.name}<small>${b.desc}</small></div>`).join('');
  }
  openSettings() { $('pause').classList.add('on'); this._syncSettingsUI(); $('toCamp').style.display = this.mode === 'menu' ? 'none' : ''; $('resume').textContent = this.mode === 'menu' ? 'Back' : 'Resume'; }

  _resize() { const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(this.pixelRatio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  _bindUI() {
    const lock = () => { if (DEBUG) { this.start(); return; } this.canvas.requestPointerLock?.(); };
    $('play').addEventListener('click', () => { this.audio.init(); lock(); this.start(); });
    $('resume').addEventListener('click', () => { if (this.mode === 'menu') { $('pause').classList.remove('on'); return; } lock(); });
    $('joinback').addEventListener('click', () => this.showJoin(false)); $('bback').addEventListener('click', () => this.showBadges(false));
    $('joingo').addEventListener('click', () => { const c = $('joincode').value.trim().toUpperCase(); if (c.length !== 4) { $('joinmsg').textContent = 'Codes have 4 letters.'; return; } this.showJoin(false); this.enterLobby('join', c); });
    $('joincode').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('joingo').click(); });
    $('toCamp').addEventListener('click', () => { this.respawn(false); lock(); });
    $('again').addEventListener('click', () => location.reload());
    this.canvas.addEventListener('click', () => { if (this.running && !this.paused && !DEBUG && document.pointerLockElement !== this.canvas) this.canvas.requestPointerLock?.(); });
    document.addEventListener('pointerlockchange', () => {
      const on = document.pointerLockElement === this.canvas; this.input.locked = on;
      if (on) { this.running = true; this.paused = false; $('start').classList.remove('on'); $('pause').classList.remove('on'); }
      else if (this.running && !this.won && !DEBUG) { this.paused = true; this.openSettings(); $('badges').innerHTML = this.badges.html(); $('badgecount').textContent = this.badges.have.size + ' / ' + this.badges.total; }
    });
  }
  start() { this.running = true; document.body.classList.remove('menu'); $('start').classList.remove('on'); this.audio.init(); this.hud.banner(this.world.env.biome?.name || 'Driftwood Shore', 'Reach the summit beacon'); this.hud.toast('Find the backpack by the fire. Open luggage with E.'); }

  _settings() {
    const S = this.settings, $r = (id) => $(id);
    this._syncSettingsUI = () => { $r('sSens').value = S.sens; $r('sFov').value = S.fov; $r('sVol').value = S.vol; $r('sMus').value = S.mus; $r('sShadow').checked = S.shadows; $r('sInvert').checked = S.invert; };
    const apply = () => { this.input.sens = S.sens; this.input.invert = S.invert; this.audio.setVolume(S.vol); this.audio.setMusic(S.mus); this.world.setShadows(S.shadows && QUALITY[this.qLevel][1]); store.set('settings', S); };
    for (const [id, key, num] of [['sSens', 'sens', 1], ['sFov', 'fov', 1], ['sVol', 'vol', 1], ['sMus', 'mus', 1]]) $r(id).addEventListener('input', (e) => { S[key] = +e.target.value; apply(); });
    $r('sShadow').addEventListener('change', (e) => { S.shadows = e.target.checked; apply(); }); $r('sInvert').addEventListener('change', (e) => { S.invert = e.target.checked; apply(); });
    this._syncSettingsUI(); apply();
  }

  respawn(first) {
    const c = this.world.checkpoint || this.world.camps[0], P = this.player;
    const ox = first ? 0.5 : 1.8, oz = first ? 3.5 : 2.0;
    P.spawn(c.x + ox, c.y + 0.6, c.z + oz, 0); P.wake(); this.survival.reset(first);
    this.world.resolveBody(P.pos, P.c); this.useProgress = 0; this.downT = 0; $('downscr').classList.remove('on'); this.hud.el.fade.style.opacity = 0;
    if (!first) { this.stats.deaths++; this.hud.toast('You wake at camp'); }
  }

  // ---- interactions -----------------------------------------------------------------------------------------------------
  aim(maxD) { // first surface along the view ray
    const P = this.player, o = new THREE.Vector3(P.pos.x, P.pos.y + P.eyeH, P.pos.z), d = P.look(new THREE.Vector3()), out = {};
    for (let t = 0.3; t < maxD; t += 0.2) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (this.world.nearest(x, y, z, 0.3, out) && out.dist < 0.22) return { x: out.x, y: out.y, z: out.z, nx: out.nx, ny: out.ny, nz: out.nz, t }; }
    return null;
  }
  findTarget() {
    const P = this.player, W = this.world, L = P.look(new THREE.Vector3()), eye = new THREE.Vector3(P.pos.x, P.pos.y + P.eyeH, P.pos.z), v = new THREE.Vector3();
    let best = null, bs = 1e9; const held = this.inv.held();
    const consider = (type, obj, x, y, z, maxD, text) => { v.set(x - eye.x, y - eye.y, z - eye.z); const d = v.length(); if (d > maxD) return; const dot = d > 0.01 ? v.dot(L) / d : 1; if (dot < 0.8 && d > 1.4) return; const s = d - dot * 1.5; if (s < bs) { bs = s; best = { type, obj, text }; } };
    for (const it of W.items) consider('item', it, it.x, it.y + 0.15, it.z, 3.1, ['pick up', itemName(it.inst)]);
    for (const c of W.crates) if (!c.opened) consider('crate', c, c.x, c.y, c.z, 3.1, ['open', 'luggage']);
    for (const c of W.camps) {
      const d = Math.hypot(c.x - P.pos.x, c.z - P.pos.z); if (d > 5) continue;
      if (!c.lit) consider('fire', c, c.x, c.y + 0.4, c.z, 5, ['light', 'campfire']);
      else if (held && ITEMS[held.id].cook) consider('cook', c, c.x, c.y + 0.5, c.z, 5, ['cook ' + itemName(held).toLowerCase(), 'campfire']);
      if (c.beacon && !c.beacon.lit) { const b = c.beacon.pos; if (held && held.id === 'flare') consider('beacon', c, b.x, b.y + 1.5, b.z, 5, ['light the flare', 'summit beacon']); else if (Math.hypot(b.x - P.pos.x, b.z - P.pos.z) < 6) consider('beaconHint', c, b.x, b.y + 1.5, b.z, 6, ['', 'summit beacon: needs a flare']); }
    }
    return best;
  }
  interact(t) {
    const W = this.world, P = this.player; if (!t) return;
    if (t.type === 'item') { const it = t.obj; if (this.inv.add(it.inst)) { W.removeItemEntity(it); this.audio.pickup(); this.stats.items++; this.hud.toast('Picked up ' + itemName(it.inst)); } else this.hud.toast('Your hands are full'); }
    else if (t.type === 'crate') { W.openCrate(t.obj); this.audio.open(); this.badges.add('luggage', 1, 10, 'luggage10'); }
    else if (t.type === 'fire') { W.lightCamp(t.obj); this.badges.award('fire'); this.audio.ignite(); this.hud.toast(t.obj.wall ? 'The fire catches. The fog ahead begins to lift.' : 'The fire catches.'); this.checkpointToast(t.obj); }
    else if (t.type === 'cook') { const h = this.inv.held(); if (h.cooked < 3) { h.cooked++; this.badges.award('cook'); this.audio.eat(); this.hud.toast(h.cooked === 1 ? 'Cooked: twice as filling' : h.cooked === 2 ? 'Overdone' : 'Burnt to a crisp'); } }
    else if (t.type === 'beacon') { const h = this.inv.held(); this.inv.removeHeld(); t.obj.beacon.lit = true; t.obj.beacon.flame.visible = true; this.won = true; this.badges.award('summit'); this.winT = 0; this.audio.ignite(); this.audio.win(); this.hud.toast('The beacon is lit!'); void h; }
  }
  checkpointToast(c) { if (c.id !== 'base') this.hud.toast('Checkpoint saved'); }

  heldKind() { const h = this.inv.held(); return h ? ITEMS[h.id].kind : ''; }
  useHeld(inp, dt) {
    const h = this.inv.held(), P = this.player; if (!h || P.mode === 'down' || P.mode === 'tumble') { this.useProgress = 0; return; }
    const d = ITEMS[h.id];
    if (d.kind === 'rope' || d.kind === 'piton' || d.kind === 'flare') {
      if (!inp.usePressed) return;
      if (d.kind === 'flare') { h.lit = !h.lit; this.hud.toast(h.lit ? 'Flare lit' : 'Flare out'); this.audio.ignite(); return; }
      const hit = this.aim(d.kind === 'rope' ? 9 : 3.2); if (!hit) { this.hud.toast('Nothing to attach to'); return; }
      if (d.kind === 'rope') { this.world.placeRope(hit.x + hit.nx * 0.2, hit.y, hit.z + hit.nz * 0.2, d.length); this.audio.rope(); this.badges.award('rope'); this.hud.toast('Rope fixed'); this.inv.removeHeld(); }
      else { this.world.placePiton(hit.x, hit.y, hit.z, new THREE.Vector3(hit.nx, hit.ny, hit.nz)); this.audio.piton(); this.badges.award('piton'); h.uses--; this.hud.toast('Piton set. Hang from it to rest.'); if (h.uses <= 0) this.inv.removeHeld(); }
      return;
    }
    if (inp.use && d.useTime > 0) {
      this.useProgress += dt / d.useTime; if (Math.floor(this.useProgress * 12) !== this._lastTick) { this._lastTick = Math.floor(this.useProgress * 12); if (d.kind === 'food') this.audio._burst?.(1200 + Math.random() * 700, 1.5, 0.04, 0.12, 'bandpass'); }
      if (this.useProgress >= 1) { this.useProgress = 0; this.applyItem(h, d); }
    } else this.useProgress = 0;
  }
  applyItem(h, d) {
    const sv = this.survival; let consumed = true;
    if (d.kind === 'food') {
      const mult = [1, 2, 1, 0.2][Math.min(3, h.cooked)]; sv.cure('hunger', d.hunger * mult); const res = (d.reserve || 0) * (h.cooked === 1 ? 1.5 : 1) + (h.cooked === 1 ? 10 : 0); if (res) sv.addReserve(res);
      if (d.poison && !(d.cookRemovesPoison && h.cooked >= 1)) { sv.poisonTime += d.poison; this.hud.toast('That tasted wrong…'); }
      if (h.cooked >= 3) { sv.poisonTime += 3; this.hud.toast('Charred and bitter'); }
      this.audio.eat();
    } else if (d.kind === 'drink') { sv.addReserve(d.reserve); sv.add('drowsy', d.drowsy); this.audio.drink(); this.hud.toast('Energy! (the crash will follow)'); }
    else if (d.kind === 'heal') {
      if (d.injury) { sv.cure('injury', d.injury); this.badges.award('bandage'); } if (d.curePoison) { sv.aff.poison = 0; sv.poisonTime = 0; } if (d.cold) sv.cure('cold', d.cold);
      this.audio.heal(); if (d.uses > 1) { h.uses--; consumed = h.uses <= 0; }
    } else if (d.kind === 'pack') { this.inv.backpack = true; this.badges.award('pack'); this.hud.toast('Backpack on: four more slots (Z X C V)'); this.audio.pickup(); }
    if (consumed) this.inv.removeHeld();
  }
  dropHeld(throwIt = false) {
    const h = this.inv.held(), P = this.player; if (!h) return; this.inv.removeHeld(); const L = P.look(new THREE.Vector3()), s = throwIt ? 9 : 3;
    this.world.dropItem(h, P.pos.x + L.x * 0.9, P.pos.z + L.z * 0.9, false, { x: L.x * s + P.vel.x * 0.3, y: throwIt ? 3.5 + L.y * 5 : 2.2, z: L.z * s + P.vel.z * 0.3 }, P.pos.y + P.eyeH - 0.3); this.audio.drop();
  }

  // ---- per-frame --------------------------------------------------------------------------------------------------------
  update(dt) {
    const W = this.world, P = this.player, sv = this.survival, inp = this.input.frame(), F = P.flags;
    if (this.mode === 'menu') { this.menuTick(dt); return inp; }
    if (inp.debug) { this.hud.el.stats.style.display = this.hud.el.stats.style.display === 'block' ? 'none' : 'block'; }
    if (this.paused || !this.running) { W.update(dt * 0.0, this); return inp; }
    this.stats.time += dt;
    if (this.won) { this.winT += dt; if (this.winT > 4 && !$('winscr').classList.contains('on')) { $('winmsg').textContent = `You reached the summit in ${Math.floor(this.stats.time / 60)} min ${Math.floor(this.stats.time % 60)} s, with ${this.stats.falls} hard falls and ${this.stats.deaths} blackouts. Mountain: ${this.seedName}.`; $('winscr').classList.add('on'); document.exitPointerLock?.(); } }
    // inventory controls
    if (inp.select >= 0) this.inv.select(inp.select);
    if (inp.wheel) this.inv.select((this.inv.sel + (inp.wheel > 0 ? 1 : 2)) % 3);
    if (inp.pack >= 0 && this.inv.backpack) { this.inv.swapWithPack(inp.pack); this.audio.pickup(); }
    if (this.input.keys.KeyQ) { this.qT = (this.qT || 0) + dt; if (this.qT > 0.45 && !this.qDone && this.inv.held()) { this.dropHeld(true); this.qDone = true; } }
    else { if (this.qT > 0 && this.qT <= 0.45 && !this.qDone) this.dropHeld(false); this.qT = 0; this.qDone = false; }
    if (P.mode !== 'down') this.useHeld(inp, dt);
    // pointing at things
    this.target = P.mode === 'down' ? null : this.findTarget();
    const p = this.hud.el.prompt; if (this.target) { const tt = this.target.text; p.innerHTML = this.target.type === 'beaconHint' ? `<div class="nm">${tt[1]}</div>` : `<div class="nm">${tt[1]}</div><div class="ac"><span class="key">E</span>${tt[0].trim()}</div>`; p.classList.add('on'); } else p.classList.remove('on');
    if (inp.interact && this.target) this.interact(this.target);
    // the player
    P.update(dt, inp, this);
    // survival
    const near = W.nearestCamp(P.pos, 60), nf = near && near.camp.lit && near.d < 10, id = W.env.biome.id;
    let coldRate = 0, hotRate = 0;
    if (id === 'frost') coldRate = CFG.cold.base + W.weather.snow * CFG.cold.blizzard * (W.weather.snow > 0.5 ? 1 : 0.1); else if (id === 'crown') coldRate = CFG.cold.base * 2 + W.weather.gust * 0.9;
    if (id === 'ember') { hotRate = W.weather.heat * CFG.hot.base; for (const l of W.lava) { const d = Math.hypot(l.x - P.pos.x, l.z - P.pos.z) - l.r; if (d < 7) hotRate += CFG.hot.lava * (1 - Math.max(0, d) / 7); } }
    const regenMul = F.rest ? 0.6 : 1; // hanging from a piton is a rest, but a slower one than sitting on the ground
    sv.update(dt, { exerting: F.exert || P.mode === 'air' || P.mode === 'tumble' || P.mode === 'mantle', regenMul, nearFire: nf, coldRate: nf ? 0 : coldRate, hotRate, weight: this.inv.weight() });
    if (near && near.camp.lit && near.d < 8 && W.checkpoint !== near.camp && near.camp.id !== 'base') { W.checkpoint = near.camp; this.hud.toast('Checkpoint saved'); }
    if (sv.passedOut && P.mode !== 'down' && !this.won) { P.goDown(); this.downT = CFG.downSeconds; $('downscr').classList.add('on'); }
    if (P.mode === 'down') { this.downT -= dt; $('downtimer').textContent = Math.max(0, Math.ceil(this.downT)); if (this.downT <= 0 || (CFG.downSeconds - this.downT > 4 && inp.respawn)) this.respawn(false); }
    if (this.paused) return inp;
    if (P.climbing) { const dy = P.pos.y - (this._climbY ?? P.pos.y); if (dy > 0) this.badges.add('climbed', dy, 50, 'climb50'); this._climbY = P.pos.y; } else this._climbY = P.pos.y;
    if (W.env.index >= 1) this.badges.award('stage' + (W.env.index + 1));
    // player events -> sound and feedback
    for (const e of P.events) {
      const a = this.audio;
      if (e.type === 'step') a.step(W.surfaceAt(P.pos.x, P.pos.z), e.sprint);
      else if (e.type === 'jump') a.jump(); else if (e.type === 'land') a.land(e.fall);
      else if (e.type === 'hardLanding') { a.hard(e.fall); this.hud.flash('vigRed', 0.9, 700); this.shake = Math.min(1, 0.4 + e.fall * 0.05); this.stats.falls++; this.badges.award('fall'); this.hud.toast('Ouch: injury'); }
      else if (e.type === 'grab') a.grab(e.kind); else if (e.type === 'release') a.release(); else if (e.type === 'handhold') a.handhold();
      else if (e.type === 'lunge') { a.lunge(); this.badges.award('lunge'); } else if (e.type === 'gripLost') { a.gripLost(); this.hud.toast('Your grip is going!'); } else if (e.type === 'scrape') a.scrape(); else if (e.type === 'mantle') a.mantle();
      else if (e.type === 'hurt') { a.hurt(e.kind); this.hud.flash(e.kind === 'lava' ? 'vigHot' : 'vigRed', 0.8, 600); this.shake = 0.5; this.hud.toast(e.kind === 'lava' ? 'Burned by lava!' : 'Thorns!'); }
      else if (e.type === 'passedOut') { a.passOut(); this.badges.award('faint'); }
    }
    P.events.length = 0;
    // world, camera, hands, hud, audio
    W.update(dt, this);
    this.updateCamera(dt, inp);
    this.hands.update(dt, this);
    const lowSt = sv.stamina < 25 || sv.exhausted ? 1 - sv.stamina / 25 : 0;
    this.audio.update(dt, { altitude: P.pos.y, wind: W.weather.wind, rain: W.weather.rain, snow: W.weather.snow, fireDist: near && near.camp.lit ? near.d : 99, lowStamina: clamp(lowSt, 0, 1), climbing: P.climbing, biome: id });
    this.hud.update(this);
    this.hud.el.cross.classList.toggle('on', P.climbing || !!this.target);
    this.hud.progBar.style.width = (this.useProgress * 100) + '%'; this.hud.el.prog.style.opacity = this.useProgress > 0 ? 1 : 0;
    return inp;
  }

  updateCamera(dt, inp) {
    const P = this.player, cam = this.camera, F = P.flags, S = this.settings;
    const bobAmt = P.mode === 'ground' && F.moving ? (F.sprinting ? 0.045 : 0.025) : 0; P.bob += dt * (F.sprinting ? 12 : 8.5) * (bobAmt ? 1 : 0);
    const by = Math.abs(Math.sin(P.bob)) * bobAmt, bx = Math.sin(P.bob * 0.5) * bobAmt * 0.6;
    this.shake = Math.max(0, this.shake - dt * 1.6); const sh = this.shake * this.shake;
    let y = P.eyeH + by - P.dip * 0.22; if (P.mode === 'tumble') y -= 0.5 * Math.sin(Math.min(1, P.roll / 6)) * 0.5;
    const t = this.world.time;
    cam.position.set(P.pos.x + bx * Math.cos(P.yaw), P.pos.y + y, P.pos.z - bx * Math.sin(P.yaw));
    let roll = Math.sin(P.roll) * 0.6 + sh * Math.sin(t * 60) * 0.03, pitch = P.pitch + sh * Math.sin(t * 71) * 0.03 + (P.mode === 'tumble' ? Math.cos(P.roll) * 0.35 : 0);
    P.lean += (((P.mode === 'climb' ? inp.move.x : 0) * 0.045) - P.lean) * Math.min(1, dt * 6); roll -= P.lean;   // lean into a sideways reach
    if (P.mode === 'climb') {
      const tired = clamp(1 - this.survival.stamina / 28, 0, 1);                                              // arms start to shake as stamina runs low
      cam.position.addScaledVector(P.climbRight, Math.sin(t * 1.3) * 0.006 + Math.sin(t * 41) * 0.004 * tired);
      roll += Math.sin(t * 0.9) * 0.004 + Math.sin(t * 37) * 0.006 * tired; pitch += Math.sin(t * 29) * 0.004 * tired;
      if (P.slipping) { pitch += Math.sin(t * 55) * 0.012; roll += Math.sin(t * 47) * 0.01; }
    }
    if (P.mode === 'down') { roll += 0.9; pitch = -0.3; }
    cam.rotation.set(pitch, P.yaw, roll, 'YXZ');
    const speedFov = clamp((Math.hypot(P.vel.x, P.vel.z) - 5) * 0.9, 0, 5) + (P.mode === 'air' ? clamp(-P.vel.y - 8, 0, 14) * 0.5 : 0) + (P.mode === 'climb' || P.mode === 'rope' ? CFG.camera.climbFov : 0);
    const fov = S.fov + speedFov; cam.fov += (fov - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix();
  }

  frame(now) {
    const dt = Math.max(0, Math.min(0.033, (now - this.last) / 1000)); this.last = now; // never negative: the first frame can predate boot
    this.update(dt);
    const r = this.renderer; if (this.world.shadowDirty) { r.shadowMap.needsUpdate = true; this.world.shadowDirty = false; }
    if (this.post.enabled) this.post.render(this.scene, this.handScene, this.camera, this.world.time);
    else { r.setRenderTarget(null); r.clear(); r.render(this.scene, this.camera); r.clearDepth(); r.render(this.handScene, this.camera); }
    // Keep the frame rate smooth. If frames run long, step down a quality ladder (resolution, then shadows, then view distance);
    // when there is plenty of room again, step back up. Two slow windows to go down, three fast ones to go up, so it never flaps.
    const f = this.fps; f.frames++; f.t += dt; if (f.t > 1.2) {
      f.ms = f.t / f.frames * 1000; f.frames = 0; f.t = 0;
      if (!params.has('scale') && this.running && !this.paused) {
        f.slow = f.ms > 20.5 ? (f.slow || 0) + 1 : 0; f.fast = f.ms < 12.5 ? (f.fast || 0) + 1 : 0;
        if (f.slow >= 2 && this.qLevel < QUALITY.length - 1) { this.qLevel++; f.slow = 0; this._applyQuality(); }
        else if (f.fast >= 3 && this.qLevel > 0) { this.qLevel--; f.fast = 0; this._applyQuality(); }
      }
      if (this.hud.el.stats.style.display === 'block') { const i = r.info.render; this.hud.el.stats.textContent = `${(1000 / f.ms).toFixed(0)} fps  ${f.ms.toFixed(1)} ms\ncalls ${i.calls}  tris ${(i.triangles / 1000).toFixed(0)}k\nquality ${this.qLevel}  scale ${this.pixelRatio.toFixed(2)}  mode ${this.player.mode}\npos ${this.player.pos.x.toFixed(0)} ${this.player.pos.y.toFixed(0)} ${this.player.pos.z.toFixed(0)}`; }
    }
    requestAnimationFrame((t) => this.frame(t));
  }
}

const game = new Game();
window.__peak = game;
game.boot().catch((e) => { console.error(e); const m = document.getElementById('loadmsg'); if (m) m.textContent = 'Could not start: ' + e.message; });
