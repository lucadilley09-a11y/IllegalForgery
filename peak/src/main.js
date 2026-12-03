// PEAK: the game loop. Everything else lives in its own module; this file only connects them.
import '@fontsource-variable/nunito';
import '@fontsource/darumadrop-one';
import * as THREE from 'three';
import { CFG } from './config.js';
import { hashString, dailySeedName, msToNextMountain, clamp, lerp } from './rng.js';
import { World } from './world.js';
import { Survival } from './survival.js';
import { Player } from './player.js';
import { Inventory, ITEMS, makeItem, renderIcons, itemName, loadItemModels } from './items.js';
import { Hands } from './hands.js';
import { Hud } from './hud.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { Badges } from './badges.js';
import { Post } from './post.js';
import { Menu } from './menu.js';
import { Net } from './net.js';
import { Lobby, loadLobbyModels } from './lobby.js';
import { Intro, loadPlaneModels, hasPlane, wakePose } from './intro.js';
import { loadPropModels } from './props.js';
import { loadDetailTexture } from './detail.js';
import { Party } from './party.js';
import { Avatar, SKINS } from './avatar.js';
import { grainLevel } from './detail.js';
import { loadArmRigs } from './armrig.js';
import { parseModel, buildSpec, saveCustom, loadSavedCustom, toB64, fromB64, MAX_BYTES, MAX_SHARE } from './customchar.js';

const params = new URLSearchParams(location.search);
const seedName = params.get('seed') || dailySeedName();
const DEBUG = params.has('debug');
const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem('peak.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('peak.' + k, JSON.stringify(v)); } catch { /* storage may be blocked */ } } };

// [pixel ratio cap, shadows, view distance, post pass (2 full, 1 light, 0 none), detail distance scale (terrain, scouts), fine grain on the ground, metres within which trees and rocks get full detail]
// The ladder gives up the expensive, least-noticed things first and resolution last. Level 4 is where a Chromebook (or any weak integrated GPU) starts.
const QUALITY = [
  [1.25, true, 1, 2, 1, 1, 100],       // 0 everything
  [1.25, true, 0.85, 2, 0.85, 1, 85],  // 1 a little less far
  [1.25, false, 0.85, 2, 0.75, 1, 75], // 2 no shadows
  [1, false, 0.75, 1, 0.6, 0, 50],     // 3 light painted pass (no bloom, haze), simpler ground, native resolution
  [1, false, 0.65, 1, 0.5, 0, 28],     // 4 Chromebook start: full-detail trees and rocks only close by
  [1, false, 0.55, 0, 0.42, 0, 18],    // 5 no painted pass at all
  [0.85, false, 0.5, 0, 0.38, 0, 12],
  [0.7, false, 0.45, 0, 0.35, 0, 8],
];

class Game {
  _applyQuality() {
    const [pr, sh, view, post, lod, grain, propNear] = QUALITY[this.qLevel], dpr = devicePixelRatio || 1; this.post.enabled = post > 0 && !params.has('flat'); this.post.setLite(post === 1);
    this.pixelRatio = Math.min(dpr, pr); this._resize(); grainLevel.value = grain; this.world.lodScale = lod; this.world.propNear = propNear;
    this.world.setShadows(sh && this.settings.shadows); this.world.viewScale = view; this.fps.skip = 2;     // ignore the next two timing windows: switching things on and off stalls for a moment
  }
  // Where the quality ladder starts: ?q=N to force, else what worked last time on this device, else a guess from the hardware (Chromebooks and small integrated GPUs start low).
  _startLevel() {
    if (params.has('q')) return clamp(+params.get('q') | 0, 0, QUALITY.length - 1);
    const saved = store.get('q', null); if (typeof saved === 'number' && saved >= 0 && saved < QUALITY.length) return saved;
    let weak = /CrOS/.test(navigator.userAgent) || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
    try { const gl = this.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      if (/SwiftShader|llvmpipe/i.test(name)) weak = false; else if (/Intel.*(HD|UHD|Iris)|Mali|Adreno|PowerVR|Vivante|Mesa DRI Intel/i.test(name) && !/Arc|Iris Xe|Iris Plus/i.test(name)) weak = true; } catch { /* no debug info */ }
    return weak ? 4 : 0;
  }

  async boot() {
    // The Blender-made rigged arms (armrig.js) are switched off for now: the game's own smooth arms and mitten hands are used. Turn on with ?blenderarms=1 to try them.
    if (params.has('blenderarms')) await loadArmRigs();
    await loadItemModels();
    await loadLobbyModels(); await loadPlaneModels();
    await loadPropModels();
    await loadDetailTexture();
    const canvas = this.canvas = $('c');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(devicePixelRatio || 1, 1.25); r.setPixelRatio(this.pixelRatio); r.autoClear = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; // re-rendered only when the sun's view moves (see World.update)
    this.scene = new THREE.Scene(); this.handScene = new THREE.Scene(); this.post = new Post(r); this.post.enabled = !params.has('flat');
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.08, 420); this.camera.position.set(0, 3, 30);
    this.settings = Object.assign({ sens: 1, fov: 75, vol: 0.8, mus: 0.5, shadows: true, invert: false }, store.get('settings', {}));
    this.seedName = seedName; this.seed = hashString(seedName);
    const bar = (f, m) => { this.hud?.progress(f, m); const i = document.querySelector('#load .lb i'); if (i) i.style.width = f * 100 + '%'; };
    bar(0.02, "Shaping today's mountain…");
    try { await document.fonts.load("32px 'Darumadrop One'"); } catch { /* falls back to the system font */ }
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
    this.qLevel = this._startLevel(); this.running = false; this.paused = false; this.won = false; this.winT = 0; this.downT = 0; this.target = null; this.fps = { frames: 0, t: 0, ms: 16 };
    this.respawn(true); this.world.update(0.001, this); this._bindUI(); this._settings(); this._applyQuality(); this._initCustom();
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
    const tick = () => { const s = Math.floor(msToNextMountain() / 1000); $('cd').textContent = `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m ${s % 60}s`; if (s <= 0 && this.mode === 'menu' && !params.get('seed')) location.reload(); };       // a new mountain at 6 am: the menu reloads itself
    tick(); this._cd = setInterval(tick, 1000);
    try { const msg = sessionStorage.getItem('peak.msg'); if (msg) { sessionStorage.removeItem('peak.msg'); setTimeout(() => this.hud.toast(msg), 600); } } catch { /* storage blocked */ }
    if (params.get('join')) this.enterLobby('join', params.get('join').toUpperCase());
  }
  menuTick(dt) {
    const t = (this.menuT = (this.menuT || 0) + dt), mc = this.menuCam, cam = this.camera;
    cam.position.set(mc.pos.x + Math.sin(t * 0.21) * 0.22, mc.pos.y + Math.sin(t * 0.33) * 0.04, mc.pos.z); cam.rotation.set(0.1 + Math.sin(t * 0.17) * 0.008, mc.yaw + Math.sin(t * 0.13) * 0.015, 0, 'YXZ');
    this.world.update(dt, this); this.menu.update(dt, cam);
  }
  leaveMenu() { this.menu?.show(false); clearInterval(this._cd); document.body.classList.remove('menu', 'inmenu'); this.camera.fov = this.settings.fov; this.camera.updateProjectionMatrix(); }
  _lock() { try { const p = this.canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* needs a click first */ } }
  // ---- lobby and co-op ------------------------------------------------------------------------------------------------
  playerName() { let n = store.get('name', null); if (!n) { n = 'Scout ' + (10 + ((Math.random() * 90) | 0)); store.set('name', n); } return n; }
  async enterLobby(kind, code) {
    this.leaveMenu(); this.mode = 'lobby'; this.lobby ||= new Lobby(this); this.party ||= new Party(); this.party.setScene(this.lobby.scene);
    this.camera.fov = this.settings.fov; this.camera.updateProjectionMatrix(); this._lock();
    this.hands.arms.forEach((a) => { a.group.visible = true; });
    this._proxy = { camera: this.camera, player: this.lobby.player, inv: this.inv, survival: this.survival, useProgress: 0, input: this.input, audio: this.audio, heldKind: () => '' };
    const name = this.playerName(); this.audio.init();
    if (kind === 'offline') { this.net = null; this.lobby.setRoom({ offline: true, code: '', isHost: true, members: [{ name, host: true }] }); this.hud.toast('Welcome to Gate 7'); return; }
    const net = this.net = new Net();
    net.on('roster', (r) => { this.party.sync(r, net.idx); this.hands.setSkin(SKINS[(net.idx || 0) % 4]); if (this.cRec) setTimeout(() => this.shareCustom(), 700); this.world.idPrefix = 'p' + net.idx + '_'; this.lobby.setRoom({ offline: false, code: net.code, isHost: net.isHost, members: r.map((p) => ({ name: p.name, host: p.idx === 0 })) }); })
      .on('msg', (m) => this.onNet(m)).on('left', () => this.hud.toast('A player left'))
      .on('closed', () => { this.hud.toast('The host left the game'); try { sessionStorage.setItem('peak.msg', 'The host left the game'); } catch { /* storage blocked */ } setTimeout(() => { const u = new URL(location.href); u.searchParams.delete('join'); location.href = u.toString(); }, 1800); }).on('error', (e) => console.warn('net', e.type || e));
    try {
      if (kind === 'host') { const c = await net.host(name, seedName); this.party.sync(net.roster, 0); this.lobby.setRoom({ offline: false, code: c, isHost: true, members: [{ name, host: true }] }); this.hud.toast('Your flight code is ' + c); }
      else {
        const r = await net.join(code, name);
        if (r.seed !== seedName) { location.search = '?join=' + code + '&seed=' + encodeURIComponent(r.seed) + (params.get('broker') ? '&broker=' + params.get('broker') : ''); return; } // join the same mountain as the host
        this.hud.toast('Joined ' + (r.players[0]?.name || 'the host') + "'s flight");
      }
    } catch (e) { this.hud.toast(e.message || 'Could not connect'); this.net = null; try { sessionStorage.setItem('peak.msg', e.message || 'Could not connect'); } catch { /* storage blocked */ } setTimeout(() => { const u = new URL(location.href); u.searchParams.delete('join'); location.href = u.toString(); }, 2200); }
  }
  lobbyTick(dt, inp) {
    const L = this.lobby, P = L.player, cam = this.camera, t = (this.lobbyT = (this.lobbyT || 0) + dt);
    if (this.paused || this._invite) { this.input.frame(); return; }
    L.update(dt, inp);
    const bob = P.flags.moving ? Math.abs(Math.sin(t * (P.flags.sprinting ? 12 : 8.5))) * (P.flags.sprinting ? 0.04 : 0.022) : 0;
    cam.position.set(P.pos.x, 1.6 + bob, P.pos.z); cam.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
    this.party.update(dt, this.world, this.camera); this.hands.update(dt, this._proxy);
    const tg = L.target(), pr = this.hud.el.prompt;
    if (tg) { pr.innerHTML = `<div class="nm">${tg.text[1]}</div><div class="ac"><span class="key">E</span>${tg.text[0]}</div>`; pr.classList.add('on'); } else pr.classList.remove('on');
    if (inp.interact && tg) { if (tg.type === 'kiosk') this.showInvite(true); else if (L.isHost) this.startFlight(); else this.hud.toast('Waiting for the host to board'); }
    this.netTick(dt, { x: P.pos.x, y: 0, z: P.pos.z, yaw: P.yaw, mode: 'ground' });
    this.audio.update(dt, { altitude: 0, wind: 0.04, rain: 0, snow: 0, fireDist: 99, lowStamina: 0, climbing: false, biome: 'shore' });
    this.hud.update(this); this.hud.el.cross.classList.toggle('on', !!tg);
  }
  showInvite(on) {
    this._invite = on; $('invitebox').classList.toggle('on', on);
    if (on) { document.exitPointerLock?.(); const c = this.lobby.code, link = location.origin + location.pathname + '?join=' + c + (params.get('seed') ? '&seed=' + params.get('seed') : '') + (params.get('broker') ? '&broker=' + params.get('broker') : ''); $('invcode').textContent = c || '----'; $('invlink').textContent = c ? link : 'You are playing offline. Host a game from the menu to invite friends.'; this._link = link; $('invcopy').style.display = c ? '' : 'none'; }
    else this._lock();
  }
  startFlight() { this.net?.send({ t: 'start' }); this.beginRun(); }
  // A lit campfire welcomes everyone near it, as in the real game: 25 bonus stamina, 20 injury healed, and no hunger while you stay.
  _fireBoon(c) { const sv = this.survival; sv.addReserve(25); sv.cure('injury', 20); this.hud.toast('The fire warms everyone: +25 bonus stamina, 20 injury healed'); }
  // Boarding: play the flight (unless ?nointro=1, debug mode, or the plane file is missing), then wake up on the beach.
  beginRun() {
    if (DEBUG || params.has('nointro') || !hasPlane()) { this._enterRun(false); return; }
    this.leaveMenu(); document.body.classList.add('intro'); this.mode = 'intro'; this.intro = new Intro(this); this.audio.init(); this.paused = false;
    this.hands.arms.forEach((a) => { a.group.visible = false; }); this.hands.heldGroup.visible = false; this.camera.fov = this.intro.cam.fov; this.camera.updateProjectionMatrix();
    if (this.intro.done) { this._enterRun(false); return; }
    this._lock(); document.getElementById('introskip')?.classList.add('on');
  }
  _enterRun(wake) {
    this.leaveMenu(); document.body.classList.remove('intro'); this.mode = 'run'; this.party?.setScene(this.scene); this.respawn(true); this.player.pos.x += (this.net?.idx || 0) * 1.4;
    this.world.resolveBody(this.player.pos, this.player.c); this._lock(); this.start();
    this.wakeT = wake ? 0 : 99;      // wake > 0: eyes open on the sand, then you stand up (see wakeTick)
  }
  introTick(dt, inp) {
    const I = this.intro, cam = this.camera, c = I.cam;
    if ((inp.interact || inp.jumpPressed || this.input.buttons[0]) && I.t > 1.2 && !I.skipped) { I.skip(); }
    I.update(dt);
    cam.position.set(c.x, c.y, c.z); cam.rotation.set(c.pitch, c.yaw, c.roll, 'YXZ');
    this.audio.update(dt, { altitude: 0, wind: 0, rain: 0, snow: 0, fireDist: 99, lowStamina: 0, climbing: false, biome: 'shore' });
    if (I.done) { I.dispose(); this.intro = null; this._enterRun(true); const f = this.hud.el.fade; f.style.opacity = '1'; f.style.background = '#000'; }
  }
  // The first seconds after the crash: you lie on the sand, the world swims into focus, you get up. Movement is locked until you are standing.
  wakeTick(dt, inp) {
    this.wakeT += dt; const w = wakePose(this.wakeT, (this._wp ||= {})), cam = this.camera, f = this.hud.el.fade;
    cam.position.y += w.drop; cam.rotation.z += w.roll; cam.rotation.x = Math.max(-1.5, cam.rotation.x + w.pitch * 0.5); cam.rotation.y += w.yaw; cam.position.x += w.sway;
    f.style.transition = 'none'; f.style.background = '#000'; f.style.opacity = String(w.lids);
    if (this.wakeT >= 3.8) { this.wakeT = 99; f.style.opacity = '0'; f.style.transition = ''; }
  }
  // How the scout's face looks right now, from how they are doing.
  faceCode() { const P = this.player, a = this.survival.aff, em = this.selfAv?.emote; return P.mode === 'down' ? 'out' : P.mode === 'air' && P.vel.y < -9 ? 'scream' : P.mode === 'air' && P.vel.y < -4.5 ? 'surprised' : this.survival.exhausted ? 'strain' : a.poison > 8 ? 'sick' : a.drowsy > 12 ? 'drowsy' : a.injury > 50 ? 'sad' : (em === 'cheer' || em === 'dance' || em === 'wave') ? 'happy' : P.mode === 'climb' && this.survival.stamina < 45 ? 'determined' : ''; }
  netTick(dt, s) { // report where we are about twelve times a second, and move teammates
    if (!this.net) return; this._nt = (this._nt || 0) + dt;
    if (this._nt > 1 / 12) { this._nt = 0; const h = this.inv.held(); this.net.send({ t: 's', x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), yaw: +s.yaw.toFixed(2), mode: s.mode, held: h ? h.id : '', f: this.faceCode(), bd: this.badges.have.size, em: this.selfAv?.emote || '', u: +this.useProgress.toFixed(2) }); }
  }
  onNet(m) {
    if (m.t === 's') this.party?.state(m);
    else if (m.t === 'start' && this.mode === 'lobby') { this.hud.toast('Boarding!'); this.beginRun(); }
    else if (m.t === 'ev') this.applyEv(m);
    else if (m.t === 'cm') this.onCustomMsg(m);
  }
  // Something happened for a teammate: show it here too (never re-sent, so no echo).
  applyEv(m) {
    const W = this.world, P = this.player;
    if (m.k === 'crate') { const c = W.crates[m.i]; if (c) { W.openCrate(c); this.audio.open(); } }
    else if (m.k === 'pick') { const it = W.itemById(m.id); if (it) W.removeItemEntity(it); }
    else if (m.k === 'drop') W.dropItem(m.item, m.x, m.z, false, { x: m.vx, y: m.vy, z: m.vz }, m.y, m.id);
    else if (m.k === 'statue') { const c = W.camps[m.i]; if (c) c.statueUsed = true; }
    else if (m.k === 'fire') { const c = W.camps[m.i]; if (c && !c.lit) { if (Math.hypot(P.pos.x - c.x, P.pos.z - c.z) < 19.2) this._fireBoon(c); W.lightCamp(c, this.net?.roster?.length || 1); this.audio.ignite(); this.hud.toast('A teammate lit the fire'); } }
    else if (m.k === 'rope') { W.placeRope(m.x, m.y, m.z, m.len); this.party?.av.get(m.from)?.kick(); }
    else if (m.k === 'piton') { this.party?.av.get(m.from)?.kick(); W.placePiton(m.x, m.y, m.z, new THREE.Vector3(m.nx, m.ny, m.nz)); }
    else if (m.k === 'win') { const c = W.camps.find((c) => c.beacon); if (c) { c.beacon.lit = true; c.beacon.flame.visible = true; } this.won = true; this.winT = 0; this.badges.award('summit'); }
    else if (m.k === 'revive' && m.to === this.net?.idx && P.mode === 'down') { P.wake(); const a = this.survival.aff; a.injury = Math.min(a.injury, 35); a.cold = a.hot = a.poison = 0; a.hunger = m.statue ? 30 : Math.min(a.hunger, 30); this.downT = 0; $('downscr').classList.remove('on'); this.hud.toast('A teammate revived you!'); this.audio.heal(); }
  }
  showJoin(on) { $('joinbox').classList.toggle('on', on); if (on) { $('joinmsg').textContent = ''; $('joincode').value = ''; $('joincode').focus(); } }
  showBadges(on) {
    $('badgescr').classList.toggle('on', on); if (!on) return;
    $('bprog').textContent = `${this.badges.have.size} / ${this.badges.total}`;
    $('bstrip').innerHTML = this.badges.list().map((b) => `<div class="bdg ${b.have ? '' : 'lock'}" title="${b.desc}"><i style="background:hsl(${b.hue} 72% 56%)"><svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" fill="#fff8e2" stroke="#18200f" stroke-width="1.6" stroke-linejoin="round"/></svg></i>${b.name}<small>${b.desc}</small></div>`).join('');
  }
  openSettings() { $('pause').classList.add('on'); this._syncSettingsUI(); $('toCamp').style.display = this.mode === 'menu' ? 'none' : ''; $('toMenu').style.display = this.mode === 'run' ? '' : 'none'; $('toMenu').textContent = 'Main menu'; $('toCamp').textContent = this.mode === 'lobby' ? 'Leave lobby' : 'Return to camp'; $('resume').textContent = this.mode === 'menu' ? 'Back' : 'Resume'; }

  _resize() { const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(this.pixelRatio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  _bindUI() {
    const lock = () => { if (DEBUG) { this.start(); return; } this._lock(); };
    $('play').addEventListener('click', () => { this.audio.init(); lock(); this.start(); });
    $('resume').addEventListener('click', () => { if (this.mode === 'menu') { $('pause').classList.remove('on'); return; } lock(); });
    $('invclose').addEventListener('click', () => this.showInvite(false)); $('invcopy').addEventListener('click', () => { navigator.clipboard?.writeText(this._link).then(() => this.hud.toast('Link copied'), () => this.hud.toast('Copy the link by hand')); });
    $('joinback').addEventListener('click', () => this.showJoin(false)); $('bback').addEventListener('click', () => this.showBadges(false));
    $('joingo').addEventListener('click', () => { const c = $('joincode').value.trim().toUpperCase(); if (c.length !== 4) { $('joinmsg').textContent = 'Codes have 4 letters.'; return; } this.showJoin(false); this.enterLobby('join', c); });
    $('joincode').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('joingo').click(); });
    // Main menu: leave the game (any run in progress is lost, so the button asks twice) and start fresh at the signpost.
    $('cchar').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await this.setCustomFile(f.name, new Uint8Array(await f.arrayBuffer()), 0); });
    $('cturn').addEventListener('click', () => { if (this.cRec) this.setCustomFile(this.cRec.name, this.cRec.bytes, ((this.cRec.quarter || 0) + 1) % 4); });
    $('creset').addEventListener('click', () => this.resetCustom());
    $('toMenu').addEventListener('click', () => { const b = $('toMenu'); if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Really leave? Click again'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Main menu'; }, 3000); return; } this.net?.close(); location.href = location.pathname; });
    $('toCamp').addEventListener('click', () => { if (this.mode === 'lobby') { this.net?.close(); location.reload(); return; } this.respawn(false); lock(); });
    $('again').addEventListener('click', () => location.reload());
    this.canvas.addEventListener('click', () => { if ((this.running || this.mode === 'lobby') && !this.paused && !this._invite && !DEBUG && document.pointerLockElement !== this.canvas) this._lock(); });
    document.addEventListener('pointerlockchange', () => {
      const on = document.pointerLockElement === this.canvas; this.input.locked = on;
      if (on) { this.running = true; this.paused = false; $('start').classList.remove('on'); $('pause').classList.remove('on'); }
      else if ((this.running || this.mode === 'lobby') && !this.won && !DEBUG && !this._invite) { this.paused = true; this.openSettings(); $('badges').innerHTML = this.badges.html(); $('badgecount').textContent = this.badges.have.size + ' / ' + this.badges.total; }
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
    this.world.terrain.preload(c.x + ox, c.z + oz, 280);       // build the ground and trees around the camp before you arrive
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
    if (this.party) for (const [idx, a] of this.party.down()) consider('revive', { idx }, a.root.position.x, a.root.position.y + 0.4, a.root.position.z, 3.6, [held && ITEMS[held.id].kind === 'heal' ? 'revive' : 'needs a healing item', a.name]);
    for (const c of W.camps) {
      const d = Math.hypot(c.x - P.pos.x, c.z - P.pos.z); if (d > 5) continue;
      if (c.statue && c.lit && !c.statueUsed) consider('statue', c, c.statue.x, c.statue.y + 1.5, c.statue.z, 4.5, [this.party && this.party.down().length ? 'revive fallen friends' : 'take its gift', 'ancient statue']);
      if (!c.lit) consider('fire', c, c.x, c.y + 0.4, c.z, 5, ['light', 'campfire']);
      else if (held && ITEMS[held.id].cook) consider('cook', c, c.x, c.y + 0.5, c.z, 5, ['cook ' + itemName(held).toLowerCase(), 'campfire']);
      if (c.beacon && !c.beacon.lit) { const b = c.beacon.pos; if (held && held.id === 'flare') consider('beacon', c, b.x, b.y + 1.5, b.z, 5, ['light the flare', 'summit beacon']); else if (Math.hypot(b.x - P.pos.x, b.z - P.pos.z) < 6) consider('beaconHint', c, b.x, b.y + 1.5, b.z, 6, ['', 'summit beacon: needs a flare']); }
    }
    return best;
  }
  interact(t) {
    const W = this.world, P = this.player; if (!t) return;
    if (t.type === 'item') { const it = t.obj; if (this.inv.add(it.inst)) { this.net?.send({ t: 'ev', k: 'pick', id: it.id }); W.removeItemEntity(it); this.audio.pickup(); this.stats.items++; this.hud.toast('Picked up ' + itemName(it.inst)); } else this.hud.toast('Your hands are full'); }
    else if (t.type === 'crate') { W.openCrate(t.obj); this.net?.send({ t: 'ev', k: 'crate', i: W.crates.indexOf(t.obj) }); this.audio.open(); this.badges.add('luggage', 1, 10, 'luggage10'); }
    else if (t.type === 'fire') {
      const c = t.obj, away = this.party ? [...this.party.av.values()].filter((a) => !a.fresh && Math.hypot(a.root.position.x - c.x, a.root.position.z - c.z) > 19.2).length : 0;
      if (away) { this.hud.toast(away === 1 ? 'One friend is still too far from the fire (stay within 19 m)' : away + ' friends are still too far from the fire (stay within 19 m)'); return; }
      this._fireBoon(c); W.lightCamp(t.obj, this.net?.roster?.length || 1); this.net?.send({ t: 'ev', k: 'fire', i: W.camps.indexOf(t.obj) }); this.badges.award('fire'); this.audio.ignite(); this.hud.toast(t.obj.wall ? 'The fire catches. The fog ahead begins to lift.' : 'The fire catches.'); this.checkpointToast(t.obj); }
    else if (t.type === 'statue') {
      const c = t.obj, down = this.party ? this.party.down() : []; c.statueUsed = true;       // it crumbles after one use (the picture stays, the power is spent)
      if (down.length) { for (const [idx] of down) this.net?.send({ t: 'ev', k: 'revive', to: idx, statue: 1 }); this.audio.heal(); this.badges.award('statue'); this.hud.toast('The statue crumbles. Your friends wake up, hungry and weak.'); }
      else { const tab = [['rope', 3], ['medkit', 2], ['sparkdrink', 3], ['antidote', 2], ['warmstone', 2], ['piton', 2]]; let r = Math.random() * 14, id = 'rope'; for (const [n, w] of tab) { if ((r -= w) <= 0) { id = n; break; } } this.world.dropItem(makeItem(id), c.statue.x, c.statue.z + 1.6, true); this.audio.heal(); this.hud.toast('The statue crumbles and leaves a gift'); }
      this.net?.send({ t: 'ev', k: 'statue', i: W.camps.indexOf(c) });
    }
    else if (t.type === 'cook') { const h = this.inv.held(); if (h.cooked < 3) { h.cooked++; this.badges.award('cook'); this.audio.eat(); this.hud.toast(h.cooked === 1 ? 'Cooked: twice as filling' : h.cooked === 2 ? 'Overdone' : 'Burnt to a crisp'); } }
    else if (t.type === 'revive') { const h = this.inv.held(); if (h && ITEMS[h.id].kind === 'heal') { this.inv.removeHeld(); this.net?.send({ t: 'ev', k: 'revive', to: t.obj.idx }); this.audio.heal(); this.hud.toast('You helped them up'); } else this.hud.toast('Hold a bandage or first aid kit to revive'); }
    else if (t.type === 'beacon') { const h = this.inv.held(); this.inv.removeHeld(); t.obj.beacon.lit = true; t.obj.beacon.flame.visible = true; this.won = true; this.net?.send({ t: 'ev', k: 'win' }); this.badges.award('summit'); this.winT = 0; this.audio.ignite(); this.audio.win(); this.hud.toast('The beacon is lit!'); void h; }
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
      if (d.kind === 'rope') { this.world.placeRope(hit.x + hit.nx * 0.2, hit.y, hit.z + hit.nz * 0.2, d.length); this.net?.send({ t: 'ev', k: 'rope', x: hit.x + hit.nx * 0.2, y: hit.y, z: hit.z + hit.nz * 0.2, len: d.length }); this.audio.rope(); this.badges.award('rope'); this.hud.toast('Rope fixed'); this.inv.removeHeld(); }
      else { this.world.placePiton(hit.x, hit.y, hit.z, new THREE.Vector3(hit.nx, hit.ny, hit.nz)); this.net?.send({ t: 'ev', k: 'piton', x: hit.x, y: hit.y, z: hit.z, nx: hit.nx, ny: hit.ny, nz: hit.nz }); this.audio.piton(); this.badges.award('piton'); h.uses--; this.hud.toast('Piton set. Hang from it to rest.'); if (h.uses <= 0) this.inv.removeHeld(); }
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
    const v = { x: L.x * s + P.vel.x * 0.3, y: throwIt ? 3.5 + L.y * 5 : 2.2, z: L.z * s + P.vel.z * 0.3 }, x = P.pos.x + L.x * 0.9, z = P.pos.z + L.z * 0.9, y = P.pos.y + P.eyeH - 0.3;
    const e = this.world.dropItem(h, x, z, false, v, y); this.audio.drop();
    this.net?.send({ t: 'ev', k: 'drop', id: e.id, item: { id: h.id, cooked: h.cooked, uses: h.uses }, x, y, z, vx: v.x, vy: v.y, vz: v.z });
  }

  // ---- per-frame --------------------------------------------------------------------------------------------------------
  update(dt) {
    const W = this.world, P = this.player, sv = this.survival, inp = this.input.frame(), F = P.flags;
    if (this.mode === 'menu') { this.menuTick(dt); return inp; }
    if (this.mode === 'lobby') { this.lobbyTick(dt, inp); return inp; }
    if (this.mode === 'intro') { this.introTick(dt, inp); return inp; }
    if (this.wakeT < 99) { inp.move.x = inp.move.z = 0; inp.sprint = inp.jumpPressed = inp.jumpHeld = inp.grab = inp.use = inp.usePressed = inp.interact = inp.crouch = false; }       // still lying on the sand
    if (this.mode === 'run') this.emoteTick(inp);
    if (inp.persp && this.mode === 'run') { this.thirdPerson = !this.thirdPerson; $('downscr').classList.toggle('thirdp', this.thirdPerson); this.hud.toast(this.thirdPerson ? 'Third-person view (F5 to go back)' : 'First-person view'); }
    if (inp.debug) { this.hud.el.stats.style.display = this.hud.el.stats.style.display === 'block' ? 'none' : 'block'; }
    if (this.paused || !this.running) { W.update(dt * 0.0, this); return inp; }
    this.stats.time += dt;
    if (this.won) { this.winT += dt; if (this.winT > 4 && !$('winscr').classList.contains('on')) { $('winmsg').textContent = `You reached the summit in ${Math.floor(this.stats.time / 60)} min ${Math.floor(this.stats.time % 60)} s, with ${this.stats.falls} hard falls and ${this.stats.deaths} blackouts. Mountain: ${this.seedName}.`; $('winscr').classList.add('on'); document.exitPointerLock?.(); } }
    // inventory controls
    if (inp.select >= 0) this.inv.select(inp.select);
    if (inp.wheel) this.inv.sel = ((this.inv.sel < 0 ? 0 : this.inv.sel) + (inp.wheel > 0 ? 1 : 2)) % 3;
    if (inp.pack >= 0 && this.inv.backpack) { this.inv.swapWithPack(inp.pack); this.audio.pickup(); }
    if (this.input.keys.KeyQ) { this.qT = (this.qT || 0) + dt; if (this.qT > 0.45 && !this.qDone && this.inv.held()) { this.dropHeld(true); this.qDone = true; } }
    else { if (this.qT > 0 && this.qT <= 0.45 && !this.qDone) this.dropHeld(false); this.qT = 0; this.qDone = false; }
    if (P.mode !== 'down') this.useHeld(inp, dt);
    // pointing at things
    this.target = P.mode === 'down' ? null : this.findTarget();
    for (const it of W.items) if (it.hull) { const on = !!this.target && this.target.type === 'item' && this.target.obj === it; for (const h of it.hull) h.visible = on; }   // glowing outline on the item you are looking at
    const p = this.hud.el.prompt; if (this.target) { const tt = this.target.text; p.innerHTML = this.target.type === 'beaconHint' ? `<div class="nm">${tt[1]}</div>` : `<div class="nm">${tt[1]}</div><div class="ac"><span class="key">E</span>${tt[0].trim()}</div>`; p.classList.add('on'); } else p.classList.remove('on');
    if (inp.interact && this.target) this.interact(this.target);
    // the player
    P.update(dt, inp, this);
    // survival
    const near = W.nearestCamp(P.pos, 60), nf = near && near.camp.lit && near.d < 10, id = W.env.biome.id;
    let coldRate = 0, hotRate = 0;
    if (id === 'frost') coldRate = CFG.cold.base + W.weather.snow * CFG.cold.blizzard * (W.weather.snow > 0.5 ? 1 : 0.1); else if (id === 'crown') coldRate = CFG.cold.base * 2 + W.weather.gust * 0.9;
    if (id === 'mesa') { P._shade = W.inShade(P.pos); hotRate = W.weather.heat * CFG.hot.base * 0.8 * (P._shade ? 0.2 : 1); }
    if (id === 'ember' || id === 'kiln') { hotRate = W.weather.heat * CFG.hot.base; for (const l of W.lava) { const d = Math.hypot(l.x - P.pos.x, l.z - P.pos.z) - l.r; if (d < 7) hotRate += CFG.hot.lava * (1 - Math.max(0, d) / 7); } }
    let drowsyRate = 0;
    if (id === 'gloom' && W.gloom?.inFog(P.pos)) { drowsyRate = 2.5 / 2.75; if (!this._gloomWarned) { this._gloomWarned = true; this.hud.toast('The purple fog is making you sleepy: get above it, or reach a belltower'); } }       // Sleepy Gloom: +2.5 every 2.75 s (the data pack's numbers)
    const regenMul = F.rest ? 0.6 : 1; // hanging from a piton is a rest, but a slower one than sitting on the ground
    sv.update(dt, { exerting: F.exert || P.mode === 'air' || P.mode === 'tumble' || P.mode === 'mantle', regenMul, nearFire: nf, coldRate: nf ? 0 : coldRate, hotRate, drowsyRate, weight: this.inv.weight() });
    if (near && near.camp.lit && near.d < 8 && W.checkpoint !== near.camp && near.camp.id !== 'base') { W.checkpoint = near.camp; this.hud.toast('Checkpoint saved'); }
    if (sv.passedOut && P.mode !== 'down' && !this.won) { P.goDown(); this.downT = CFG.downSeconds; $('downscr').classList.add('on'); }
    if (P.mode === 'down') { this.downT -= dt; $('downtimer').textContent = Math.max(0, Math.ceil(this.downT)); if (this.downT <= 0 || (CFG.downSeconds - this.downT > 4 && inp.respawn)) this.respawn(false); }
    if (this.paused) return inp;
    if (P.climbing) { const dy = P.pos.y - (this._climbY ?? P.pos.y); if (dy > 0) this.badges.add('climbed', dy, 50, 'climb50'); this._climbY = P.pos.y; } else this._climbY = P.pos.y;
    if (W.env.index >= 1) this.badges.award('stage' + (W.env.index + 1));
    // player events -> sound and feedback
    for (const e of P.events) {
      const a = this.audio;
      if (e.type === 'land' || e.type === 'hardLanding') this.selfAv?.land(Math.min(1, 0.3 + e.fall * 0.07));   // squash your own body (third-person view)
      if (e.type === 'step') a.step(W.surfaceAt(P.pos.x, P.pos.z), e.sprint);
      else if (e.type === 'jump') a.jump(); else if (e.type === 'land') a.land(e.fall);
      else if (e.type === 'hardLanding') { a.hard(e.fall); this.hud.flash('vigRed', 0.9, 700); this.shake = Math.min(1, 0.4 + e.fall * 0.05); this.stats.falls++; this.badges.award('fall'); this.hud.toast('Ouch: injury'); }
      else if (e.type === 'grab') a.grab(e.kind); else if (e.type === 'release') a.release(); else if (e.type === 'handhold') a.handhold();
      else if (e.type === 'lunge') { a.lunge(); this.badges.award('lunge'); } else if (e.type === 'gripLost') { a.gripLost(); this.hud.toast('Your grip is going!'); } else if (e.type === 'scrape') a.scrape(); else if (e.type === 'mantle') a.mantle();
      else if (e.type === 'hurt') { a.hurt(e.kind); this.hud.flash(e.kind === 'lava' ? 'vigHot' : 'vigRed', 0.8, 600); this.shake = 0.5; this.hud.toast({ lava: 'Burned by lava!', jelly: 'A jellyfish! You slip', urchin: 'Sea urchin spines!', bee: 'Bee sting!', scorpion: 'Scorpion sting!', boom: 'The bush blew up!', flytrap: 'A flytrap snapped at you!', ghost: 'A cold hand: you feel sleepy', trap: 'A trap got you!' }[e.kind] || 'Thorns!'); }
      else if (e.type === 'passedOut') { a.passOut(); this.badges.award('faint'); }
    }
    P.events.length = 0;
    // world, camera, hands, hud, audio
    W.update(dt, this);
    for (const e of W.events) if (e.type === 'thud') { const d = Math.hypot(e.x - P.pos.x, e.z - P.pos.z); if (d < 25) this.audio._burst?.(260 + Math.random() * 200, 0.8, 0.09, Math.min(0.3, e.v * 0.05) * (1 - d / 25), 'lowpass'); }
    W.events.length = 0;
    this.updateCamera(dt, inp); if (this.wakeT < 99) this.wakeTick(dt, inp);
    this.hands.update(dt, this);
    const lowSt = sv.effective < 25 || sv.exhausted ? 1 - sv.effective / 25 : 0;
    this.audio.update(dt, { altitude: P.pos.y, wind: W.weather.wind, rain: W.weather.rain, snow: W.weather.snow, fireDist: near && near.camp.lit ? near.d : 99, lowStamina: clamp(lowSt, 0, 1), climbing: P.climbing, biome: id });
    this.netTick(dt, { x: P.pos.x, y: P.pos.y, z: P.pos.z, yaw: P.yaw, mode: P.mode }); this.party?.update(dt, this.world, this.camera); this.selfAvatarTick(dt);
    this.hud.update(this);
    this.hud.el.cross.classList.toggle('on', P.climbing || !!this.target);
    return inp;
  }

  // Your own body, shown in the third-person view: posed like a teammate's, and it goes limp (ragdoll) when you tumble or pass out.
  // ---- custom character models (see customchar.js) ----
  async _initCustom() { try { const rec = await loadSavedCustom(); if (rec) await this.setCustomFile(rec.name, rec.bytes, rec.quarter || 0, true); } catch (e) { console.warn('saved custom model failed', e); } }
  _cstat(t) { const el = $('cstat'); if (el) el.textContent = t; }
  async setCustomFile(name, bytes, quarter, quiet) {
    try {
      if (bytes.length > MAX_BYTES) throw new Error('That file is too big (over 40 MB).');
      this._cstat('Loading…'); const obj = await parseModel(name, bytes), spec = buildSpec(obj, quarter);
      this.cRec = { name, bytes, quarter }; this.cSpec = spec; this._applyCustomSelf(); saveCustom(this.cRec);
      this._cstat(spec.ok ? 'Custom: ' + name : 'Custom: ' + name + ' (one piece: arms and legs not found)'); if (!quiet) this.hud.toast(spec.ok ? 'Custom character on' : 'Custom character on (it moves as one piece)');
      this.shareCustom();
    } catch (e) { console.warn(e); this._cstat(/too big|No model|no meshes/i.test(String(e.message)) ? String(e.message).slice(0, 80) : 'Could not read that file as a model'); if (!quiet) this.hud.toast('Could not load that model'); }
  }
  _applyCustomSelf() { this.hands.setCustomArms(this.cSpec || null); this.ensureSelfAv().setCustom(this.cSpec || null); }
  resetCustom() { this.cRec = null; this.cSpec = null; this._applyCustomSelf(); saveCustom(null); this._cstat('Default scout'); this.net?.send({ t: 'cm', reset: true }); }
  // Send the model file to teammates in small pieces (up to 3.5 MB); the host passes them on.
  shareCustom() {
    const r = this.cRec; if (!this.net || !r) return; if (r.bytes.length > MAX_SHARE) { this.hud.toast('Model too big to share (3.5 MB max); only you see it'); return; }
    const CH = 12288, n = Math.ceil(r.bytes.length / CH), id = (Math.random() * 1e9) | 0;
    for (let i = 0; i < n; i++) setTimeout(() => this.net?.send({ t: 'cm', id, n, i, d: toB64(r.bytes.subarray(i * CH, (i + 1) * CH)), nm: r.name, q: r.quarter }), i * 25);
  }
  async onCustomMsg(m) {
    if (m.reset) { this.party?.setCustom(m.from, null); return; }
    this._cm ||= {}; let s = this._cm[m.from]; if (!s || s.id !== m.id) s = this._cm[m.from] = { id: m.id, n: m.n, p: [], nm: m.nm, q: m.q || 0 };
    s.p[m.i] = m.d; if (s.p.filter(Boolean).length !== s.n) return; delete this._cm[m.from];
    try { const spec = buildSpec(await parseModel(s.nm, fromB64(s.p.join(''))), s.q); this.party?.setCustom(m.from, spec); } catch (e) { console.warn('teammate model failed', e); }
  }
  // Emotes (G wave, H cheer, J point, K dance): standing still on the ground; the camera steps back so you can see yourself, then returns.
  emoteTick(inp) {
    const P = this.player, a = this.selfAv;
    if (inp.emote && P.mode === 'ground' && !this.paused) { const av = a || this.ensureSelfAv(); av.S.mode = 'ground'; av.S.spd = Math.hypot(P.vel.x, P.vel.z); if (Math.hypot(P.vel.x, P.vel.z) < 1 && av.play(inp.emote)) { if (!this.thirdPerson) { this._emCam = true; this.setThird(true); } } }
    if (a && a.emote && (inp.move.x || inp.move.z || P.mode !== 'ground')) a.stopEmote();
    if (this._emCam && !(a && a.emote)) { this._emCam = false; this.setThird(false); }
  }
  setThird(v) { this.thirdPerson = v; $('downscr').classList.toggle('thirdp', v); }
  ensureSelfAv() { return this.selfAv ||= (() => { const n = new Avatar(this.net?.idx || 0, 'You'); n.label.visible = false; this.scene.add(n.root); return n; })(); }
  selfAvatarTick(dt) {
    const P = this.player, av = this.selfAv;
    if (!this.thirdPerson) { if (av) av.root.visible = false; return; }
    const a = this.ensureSelfAv(); if (!a.groundFn) { a.groundFn = (x, z) => this.world.terrain.heightAt(x, z); a.wallFn = (x, y, z, d, o) => this.world.nearest(x, y, z, d, o); }
    a.setHeld(this.inv.held()?.id || ''); a.useP = this.useProgress;
    a.root.visible = true; if (a.root.parent !== this.scene) this.scene.add(a.root);
    if (P.mode === 'tumble' || P.mode === 'down') { a.setFace(this.faceCode() || 'scream'); if (!a.ragdoll) { a.root.position.copy(P.pos); a.root.rotation.y = P.yaw; a.startRagdoll(P.vel); } a.ragdollStep(dt, this.world, P.pos); return; }
    a.setFace(this.faceCode()); a.setBadges(this.badges.have.size);
    a.root.position.copy(P.pos); a.root.rotation.y = P.yaw; const cm = P.mode === 'climb' || P.mode === 'rope' || P.mode === 'mantle'; a.pose(dt, cm ? P.vel.length() : Math.hypot(P.vel.x, P.vel.z), cm ? 'climb' : P.mode === 'air' ? 'air' : 'ground', P.vel.y);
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
      const tired = clamp(1 - this.survival.effective / 28, 0, 1);                                              // arms start to shake as stamina runs low
      cam.position.addScaledVector(P.climbRight, Math.sin(t * 1.3) * 0.006 + Math.sin(t * 41) * 0.004 * tired);
      roll += Math.sin(t * 0.9) * 0.004 + Math.sin(t * 37) * 0.006 * tired; pitch += Math.sin(t * 29) * 0.004 * tired;
      if (P.slipping) { pitch += Math.sin(t * 55) * 0.012; roll += Math.sin(t * 47) * 0.01; }
    }
    if (P.mode === 'down' && !this.thirdPerson) { roll += 0.9; pitch = -0.3; }
    cam.rotation.set(pitch, P.yaw, roll, 'YXZ');
    if (this.thirdPerson) { // pull the camera back behind the head, stopping short of rock and ground
      cam.updateMatrixWorld(); const d = new THREE.Vector3(), e = cam.position.clone(), o = {}; cam.getWorldDirection(d); let t = 3.4;
      for (let s = 0.3; s <= 3.4; s += 0.25) { if (this.world.terrain.closest(e.x - d.x * s, e.y - d.y * s + 0.5 * s / 3.4, e.z - d.z * s, 0.4, o) && o.dist < 0.35) { t = Math.max(0.5, s - 0.25); break; } }
      cam.position.set(e.x - d.x * t, e.y - d.y * t + 0.5 * t / 3.4, e.z - d.z * t);
    }
    const speedFov = clamp((Math.hypot(P.vel.x, P.vel.z) - 5) * 0.9, 0, 5) + (P.mode === 'air' ? clamp(-P.vel.y - 8, 0, 14) * 0.5 : 0) + (P.mode === 'climb' || P.mode === 'rope' ? CFG.camera.climbFov : 0);
    const fov = S.fov + speedFov; cam.fov += (fov - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix();
  }

  frame(now) {
    const dt = Math.max(0, Math.min(0.033, (now - this.last) / 1000)); this.last = now; // never negative: the first frame can predate boot
    this.update(dt);
    const r = this.renderer; if (this.world.shadowDirty) { r.shadowMap.needsUpdate = true; this.world.shadowDirty = false; }
    const sc = this.mode === 'lobby' ? this.lobby.scene : this.mode === 'intro' && this.intro ? this.intro.scene : this.scene;
    if (this.post.enabled) this.post.render(sc, this.handScene, this.camera, this.world.time);
    else { r.setRenderTarget(null); r.clear(); r.render(sc, this.camera); r.clearDepth(); r.render(this.handScene, this.camera); }
    // Keep the frame rate smooth. If frames run long, step down a quality ladder (resolution, then shadows, then view distance);
    // when there is plenty of room again, step back up. Two slow windows to go down, three fast ones to go up, so it never flaps.
    const f = this.fps; f.frames++; f.t += dt; if (f.t > 1.2) {
      f.ms = f.t / f.frames * 1000; f.frames = 0; f.t = 0;
      if (!params.has('scale') && this.running && !this.paused) {
        if (f.skip > 0) f.skip--;
        else {
          f.slow = f.ms > 19 ? (f.slow || 0) + 1 : 0; f.fast = f.ms < 12.5 ? (f.fast || 0) + 1 : 0;
          if (f.slow >= 2 && this.qLevel < QUALITY.length - 1) { this.qLevel++; f.slow = 0; this._applyQuality(); store.set('q', this.qLevel); }
          else if (f.fast >= 4 && this.qLevel > 0) { this.qLevel--; f.fast = 0; this._applyQuality(); store.set('q', this.qLevel); }
        }
      }
      if (this.hud.el.stats.style.display === 'block') { const i = r.info.render; this.hud.el.stats.textContent = `${(1000 / f.ms).toFixed(0)} fps  ${f.ms.toFixed(1)} ms\ncalls ${i.calls}  tris ${(i.triangles / 1000).toFixed(0)}k\nquality ${this.qLevel}  scale ${this.pixelRatio.toFixed(2)}  mode ${this.player.mode}\npos ${this.player.pos.x.toFixed(0)} ${this.player.pos.y.toFixed(0)} ${this.player.pos.z.toFixed(0)}`; }
    }
    requestAnimationFrame((t) => this.frame(t));
  }
}

const game = new Game();
window.__peak = game;
game.boot().catch((e) => { console.error(e); const m = document.getElementById('loadmsg'); if (m) m.textContent = 'Could not start: ' + e.message; });
