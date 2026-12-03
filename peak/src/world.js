// The world around the player: terrain and props, camps with fires and fog walls, luggage, loose items, ropes and pitons,
// lava, weather, and the sky and light that change from one stage of the mountain to the next.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { CFG } from './config.js';
import { Terrain, tOfZ, zOfT, CHUNK_M } from './terrain.js';
import { LEN, SC } from './layout.js';
import { Props, collideProps, nearestProp } from './props.js';
import { Creatures } from './creatures.js';
import { makeSea, makeLavaMaterial, makeSwampMaterial } from './water.js';
import { wreckModel, mergeByColour, campPart, solidGroup } from './intro.js';
import { BIOMES, envAt } from './biomes.js';
import { poolFor, rollItem } from './loot.js';
import { buildTemple, buildChains } from './caldera.js';
import { buildGloom } from './gloom.js';
import { buildCitadel } from './citadel.js';
import { buildMesa } from './mesa.js';
import { ITEMS, makeItem, buildItemModel, addHull } from './items.js';
import { mulberry32, lerp, clamp, smoothstep } from './rng.js';
import { makeDetailTexture, addGrain, veinRange } from './detail.js';

const _tc = {}, _pc = {}, _n = new THREE.Vector3(), _ax = new THREE.Vector3(), _q = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _qt = new THREE.Quaternion(), _sc = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
const pick = (rnd, table) => { const tot = table.reduce((s, e) => s + e[1], 0); let r = rnd() * tot; for (const [id, w] of table) if ((r -= w) <= 0) return id; return table[0][0]; };

export class World {
  constructor(scene, seed) {
    this.scene = scene; this.seed = seed;
    this.terrain = new Terrain(seed); this.props = new Props(this.terrain, seed);
    this.items = []; this.lodScale = 1; this.propNear = 100; this.crates = []; this.idPrefix = 'g'; this._iid = 0; this.ropes = []; this.pitons = []; this.lava = []; this.swamp = []; this.camps = this.terrain.camps;
    this.env = {}; this.time = 0; this.events = []; this.weather = { rain: 0, snow: 0, gust: 0, wind: 0.3, heat: 0 };
    this.checkpoint = null; this.shadowsOn = true; this.viewScale = 1;
  }

  async init(onProgress) {
    const sc = this.scene, T = this.terrain;
    await T.generate(onProgress);
    if (BIOMES[3].id === 'gloom') veinRange.value.set(1e9, 1e9, zOfT(BIOMES[4].t0), zOfT(BIOMES[4].t1));       // the Citadel's rock has pale cracks; the Gloom has none (the glowing orange ones are the Kiln's)
    else veinRange.value.set(zOfT(BIOMES[4].t0), zOfT(BIOMES[4].t1), zOfT(BIOMES[3].t0), zOfT(BIOMES[3].t1));
    this.detail = makeDetailTexture(); this.terrainMat = addGrain(toonMat({ vertexColors: true }), this.detail, 1);
    T.setupMeshes(sc, this.terrainMat); this.props.setup(sc); T.onChunk = (cx, cz, on) => (on ? this.props.buildChunk(cx, cz) : this.props.dropChunk(cx, cz));       // the ground and its trees are built in pieces around you
    await new Promise((r) => setTimeout(r, 0));
    this._wreck();       // the wreck goes in first, so trees and rocks keep out of its way
    this._lights(); this._sky(); this._sea(); this._camps(); this._lava(); this._loot(); this._caldera(); if (BIOMES[2].id === 'mesa') buildMesa(this); this._weatherFx();
    this.creatures = new Creatures(this, this.seed); this.creatures.build(); this._naturalRopes();
    const c0 = this.camps[0]; T.preload(c0.x, c0.z, 300); this._streamAt = { x: c0.x, z: c0.z };
    onProgress?.(1);
  }

  // Ropes already hanging on some of the tall walls (like the fixed ropes and vines of the real mountain): at the hardest spot of about half the bands, never beside a camp
  _naturalRopes() {
    if (/[?&]nohaz=1/.test(location.search)) return; const T = this.terrain, rnd = mulberry32(this.seed ^ 0x40be5); let n = 0, tries = 0;
    while (n < 26 && tries++ < 900) {
      const z0 = zOfT(0.04 + rnd() * 0.9), x0 = T.lane(z0) + (rnd() - 0.5) * 140; if (Math.abs(x0) > T.limitX(z0) - 30) continue;
      if (this.camps.some((c) => Math.hypot(c.x - x0, c.z - z0) < 26 || (c.wallZ !== null && Math.abs(c.wallZ - z0) < 12)) || T.pools.some((q) => Math.hypot(q.x - x0, q.z - z0) < q.r + 8)) continue;
      // walk up the slope (toward smaller z) until the ground rises 9 m or more and then levels off: that is the top of a wall
      let h0 = T.heightAt(x0, z0), top = null;
      for (let d = 2; d < 40; d += 1.5) { const h = T.heightAt(x0, z0 - d), hn = T.heightAt(x0, z0 - d - 2); if (h - h0 >= 9 && Math.abs(hn - h) < 0.7) { top = { z: z0 - d, h }; break; } }
      if (!top || top.h - h0 > 17) continue; const z = top.z + 0.9; T.normalAt(x0, top.z - 2.5, _n); if (_n.y < 0.75 || !this.spotFree(x0, z, 0.5)) continue;
      this.placeRope(x0, T.heightAt(x0, z) + 0.15, z, Math.min(top.h - h0 + 1.2, 13)); this.props.reserve(x0, z, 1); n++;
    }
    this.naturalRopes = n;
  }
  // The crashed plane on the beach, a short walk from the first camp: a fuselage section, the tail and an engine, with colliders so you can walk round it and climb on it.
  _wreck() {
    const src = wreckModel(); if (!src) return;
    const c = this.camps[0], T = this.terrain, S = 1.25;
    // which side of the camp has the flatter ground for a plane-sized wreck (the beach falls away to the sea on one side)?
    const foot = (dir) => { const cx = c.x + dir * 17, cz = c.z + 3, yaw = dir * Math.PI / 2, cs = Math.cos(yaw), sn = Math.sin(yaw), hs = []; for (let lz = -5; lz <= 10.5; lz += 1.5) for (let lx = -2; lx <= 2; lx += 2) hs.push(T.heightAt(cx + (lx * cs + lz * sn) * S, cz + (-lx * sn + lz * cs) * S)); const mn = Math.min(...hs), mx = Math.max(...hs); return { dir, cx, cz, yaw, mn, spread: mx - mn, out: Math.abs(cx + dir * 12 * S) > 96 }; };
    const cand = [foot(1), foot(-1)].filter((f) => !f.out).sort((a, b) => a.spread - b.spread)[0] || foot(c.x > 0 ? -1 : 1);
    const { cx, cz, yaw, mn } = cand, cs = Math.cos(yaw), sn = Math.sin(yaw), W = (lx, lz) => [cx + (lx * cs + lz * sn) * S, cz + (-lx * sn + lz * cs) * S];
    const y0 = mn + 0.6, m = mergeByColour(src, [{ x: cx, y: y0, z: cz, ry: yaw, s: S }]); m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); this.scene.add(m); this.wreck = { x: cx, z: cz, y: y0, mesh: m };
    const sph = (lx, ly, lz, r) => { const [x, z] = W(lx, lz); this.props.addCollider({ type: 'sph', x, y: y0 + ly * S, z, r: r * S, group: 'wreck' }); };
    for (let lz = -4; lz <= 4.1; lz += 1.6) sph(0, 1.0, lz, 1.65);
    sph(0.5, 1.0, 6.4, 1.3); sph(0.8, 1.0, 8.4, 0.9); sph(0.9, 3.4, 9.3, 1.1); sph(0.9, 2.2, 9.3, 1.0); sph(-5.4, 0.8, 1.5, 0.9); sph(-5.4, 0.8, 2.6, 0.8);
  }

  _lights() {
    const sc = this.scene;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); sc.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2); this.sun.position.set(-40, 70, 30); this.sun.castShadow = true;
    const s = this.sun.shadow; s.mapSize.set(2048, 2048); s.camera.left = s.camera.bottom = -52; s.camera.right = s.camera.top = 52; s.camera.near = 10; s.camera.far = 220; s.bias = -0.0006; s.normalBias = 0.5;
    sc.add(this.sun, this.sun.target);
    this.fireLight = new THREE.PointLight(0xff9a4a, 0, 30, 1.6); sc.add(this.fireLight);
    sc.fog = new THREE.Fog(0xbfe0ee, 60, 300); sc.background = new THREE.Color(0xbfe0ee);
  }
  _sky() {
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, time: { value: 0 }, cloudiness: { value: 0.5 } },
      vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: ['uniform vec3 top;', 'uniform vec3 hor;', 'uniform float time;', 'uniform float cloudiness;', 'varying vec3 v;',
        'float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
        'float nz(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x), mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x), f.y); }',
        'void main(){',
        '  float h = clamp(v.y*1.6+0.08,0.0,1.0);',
        '  vec3 col = mix(hor, top, pow(h,0.7));',
        '  vec2 uv = v.xz / (abs(v.y) + 0.32) * 1.5 + vec2(time * 0.006, 0.0);',
        '  float c = 0.55*nz(uv) + 0.28*nz(uv*2.1+7.0) + 0.14*nz(uv*4.3+3.0);',
        '  float m = smoothstep(0.585 - cloudiness*0.12, 0.605 - cloudiness*0.12, c) * smoothstep(0.02, 0.22, v.y);',
        '  float under = smoothstep(0.66, 0.60, c);',
        '  vec3 cc = mix(vec3(0.97,0.96,0.92), vec3(0.74,0.79,0.84), under * 0.9);',
        '  col = mix(col, cc, m);',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <colorspace_fragment>', '}'].join('\n') });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 12), mat); this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky);
  }
  _sea() { const m = makeSea(this.terrain); this.scene.add(m); this.sea = m; }

  // ---- camps, fires, fog walls ---------------------------------------------------------------------------------
  _camps() {
    const sc = this.scene, T = this.terrain;
    const logM = toonMat({ color: 0x5c3d24, flatShading: true }), stoneM = toonMat({ color: 0x858a8e, flatShading: true });
    const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa23a).multiplyScalar(4.2), transparent: true, opacity: 0.9, fog: false }), flame2 = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe08a).multiplyScalar(4.2), transparent: true, opacity: 0.95, fog: false });
    const fogTex = this._fogTexture();
    for (const c of this.camps) {
      const g = new THREE.Group(); g.position.set(c.x, c.y, c.z); const stat = new THREE.Group(); g.add(stat); c.stat = stat;
      const MODELS = campPart('tent') && campPart('fire') && campPart('flagpole') && campPart('crates') && campPart('stump');
      if (!MODELS) { for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.2, 6), logM); l.rotation.set(Math.PI / 2 - 0.5, 0, 0); l.rotation.order = 'YXZ'; l.rotation.y = i * 2.1; l.position.y = 0.2; stat.add(l); }
      for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2 + (i % 3) * 0.04, 0), stoneM); s.position.set(Math.cos(a) * 0.85, 0.1, Math.sin(a) * 0.85); stat.add(s); } }
      else {
        // the camp as one mesh: fire ring, log seats, a tent with its door toward the fire, the flagpole and a stack of supplies (each camp turns them a little differently)
        const r0 = (this.camps.indexOf(c) * 1.37) % 6.28, face = (x, z) => Math.atan2(-(0 - x), -(0 - z)), pt = (a, d) => [Math.cos(a) * d, Math.sin(a) * d], put = (name, x, z, ry, s = 1) => ({ obj: campPart(name), x, y: this.terrain.heightAt(c.x + x, c.z + z) - c.y - 0.04, z, ry, s });
        const tx = -3.4 * Math.cos(r0) - -1.2 * Math.sin(r0), tz = -3.4 * Math.sin(r0) + -1.2 * Math.cos(r0), items = [put('fire', 0, 0, r0)];
        for (let k = 0; k < 3; k++) { const [x, z] = pt(r0 + 0.8 + k * 2.1, 1.75); items.push(put('stump', x, z, k)); }
        items.push(put('tent', tx, tz, Math.atan2(tx, tz) + Math.PI, 1.05), put('flagpole', 2.2, 1.0, r0 * 2), put('crates', -1.6 * Math.cos(r0 + 1), 3.9 * Math.sin(r0 + 1) + 1.5, r0 + 0.4));
        const sa = r0 + 3.4, sx = Math.cos(sa) * 4.6, sz = Math.sin(sa) * 4.6, ga = r0 + 5.2;
        items.push(put('statue', sx, sz, Math.atan2(-sx, -sz)), put('sign', Math.cos(ga) * 6.2, Math.sin(ga) * 6.2, ga + 1.2), put('lantern', 2.9 * Math.cos(r0 + 0.3), 2.9 * Math.sin(r0 + 0.3), r0));
        c.statue = { x: c.x + sx, z: c.z + sz, y: this.terrain.heightAt(c.x + sx, c.z + sz) };
        const col = (lx, ly, lz, r) => this.props.addCollider({ type: 'sph', x: c.x + lx, y: c.y + ly, z: c.z + lz, r, group: 'camp' }), dx = Math.sin(Math.atan2(tx, tz) + Math.PI), dz = Math.cos(Math.atan2(tx, tz) + Math.PI);
        col(tx + dx * 0.75, 0.75, tz + dz * 0.75, 0.95); col(tx - dx * 0.75, 0.75, tz - dz * 0.75, 0.95); col(sx, c.statue.y - c.y + 0.7, sz, 0.95); col(sx, c.statue.y - c.y + 1.7, sz, 0.55);
        const body = solidGroup(items); stat.add(body);
      }
      const fl = new THREE.Group(); fl.visible = false;
      for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.28 - i * 0.04, 1.0 + i * 0.2, 6), i % 2 ? flame2 : flameM); f.position.set((i - 1.5) * 0.08, 0.6, (i % 2 - 0.5) * 0.12); fl.add(f); }
      g.add(fl); c.flame = fl; c.group = g; c.lit = c.id === 'base' ? true : false; fl.visible = c.lit;
      // checkpoint flag
      if (!MODELS) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 3.2, 5), logM); pole.position.set(2.2, 1.6, 1.0); stat.add(pole); }
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), toonMat({ color: [0xd9622b, 0x3aa6a0, 0xe0b53a, 0xc43a4c, 0x7a5ac2, 0x2f62a6][this.camps.indexOf(c)], side: THREE.DoubleSide })); cloth.position.set(2.75, 2.85, 1.0); g.add(cloth); c.cloth = cloth;
      // a tent
      if (!MODELS) { const tent = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.8, 4), toonMat({ color: 0xc9a066, flatShading: true })); tent.position.set(-3.4, 0.9, -1.2); tent.rotation.y = 0.8; stat.add(tent); }
      sc.add(g); g.updateMatrixWorld(true); g.traverse((o) => { o.matrixAutoUpdate = false; });
      if (c.wallZ !== null) {
        const half = T.limitX(c.wallZ) + 40, wall = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, 420), new THREE.MeshBasicMaterial({ map: fogTex, transparent: true, opacity: 0.96, depthWrite: false, fog: false, side: THREE.DoubleSide, color: 0xffffff }));
        const wy = Math.max(T.heightAt(c.x, c.wallZ), T.heightAt(c.x - 30, c.wallZ), T.heightAt(c.x + 30, c.wallZ)); wall.position.set(0, wy + 150, c.wallZ); wall.renderOrder = 5; sc.add(wall); c.wall = wall; c.wallOpen = 0;
      }
      if (c.id === 'summit') { // the beacon the flare lights
        const b = new THREE.Group(); b.position.set(0, 0, -4);
        if (campPart('beacon')) b.add(solidGroup([{ obj: campPart('beacon') }])); else {
          const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 1.4, 6), stoneM); plinth.position.y = 0.7; b.add(plinth);
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.5, 0.4, 8), stoneM); bowl.position.y = 1.55; b.add(bowl); }
        const bf = new THREE.Group(); bf.visible = false; for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.4 - i * 0.04, 2.4 + i * 0.5, 6), i % 2 ? flame2 : flameM); f.position.set((i - 2) * 0.15, 2.8, 0); bf.add(f); } b.add(bf);
        g.add(b); c.beacon = { group: b, flame: bf, lit: false, pos: new THREE.Vector3(c.x, c.y, c.z - 4) };
      }
    }
    this.checkpoint = this.camps[0];
  }
  _fogTexture() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const g = cv.getContext('2d'); g.scale(2, 2);
    g.clearRect(0, 0, 512, 256); const rnd = mulberry32(5);
    for (let i = 0; i < 90; i++) { const x = rnd() * 512, y = rnd() * 256, r = 40 + rnd() * 80, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(235,240,245,0.55)'); gr.addColorStop(1, 'rgba(235,240,245,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    g.fillStyle = 'rgba(232,238,243,0.55)'; g.fillRect(0, 0, 512, 256);
    g.globalCompositeOperation = 'destination-in'; const fade = g.createLinearGradient(0, 0, 0, 256); fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.28, 'rgba(0,0,0,1)'); fade.addColorStop(0.78, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0.25)'); g.fillStyle = fade; g.fillRect(0, 0, 512, 256); g.globalCompositeOperation = 'source-over';
    const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(2.4, 1); t.offset.set(0.1, 0); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  // True when no tree, rock or bush collider is within r of the spot (used so crates, items and lava never spawn inside them).
  spotFree(x, z, r) { let ok = true; this.props.near(x, z, r + 4, (c) => { if (Math.hypot(c.x - x, c.z - z) < c.r + r) ok = false; }); return ok; }
  nearestCamp(p, maxD = 1e9) { let best = null, bd = maxD; for (const c of this.camps) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; best = c; } } return best ? { camp: best, d: bd } : null; }
  // Light a camp's fire. Like the real game, food is left stuck in the ground by the fire when it catches: a marshmallow or a hot dog for every player.
  lightCamp(c, players = 1) {
    if (c.lit && c.fed) return; c.lit = true; c.flame.visible = true; if (c.wall) c.opening = true; if (c.id !== 'base') this.checkpoint = c;
    if (c.fed) return; c.fed = true; const k = this.camps.indexOf(c), r = mulberry32(this.seed ^ (0xf00d + k * 77));
    for (let i = 0; i < Math.max(1, Math.min(4, players)); i++) { const a = 0.9 + i * 0.75 + (k * 1.37) % 6.28, d = 2.4 + r() * 0.4, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, kind = r() < 0.625 ? 'marshmallow' : 'hotdog'; if (!this.items.some((e) => e.id === 'cf' + k + '_' + i)) this.dropItem(makeItem(kind), x, z, true, null, undefined, 'cf' + k + '_' + i); }
  }
  fogWallBlocks(z) { // the first closed wall ahead: you cannot pass it until its camp's fire is lit
    for (const c of this.camps) if (c.wall && c.wallOpen < 0.98 && z < c.wallZ + 0.6 && z > c.wallZ - 40) return c.wallZ + 0.6;
    return null;
  }

  // ---- lava, loot -----------------------------------------------------------------------------------------------
  _lava() {
    const T = this.terrain, rnd = mulberry32(this.seed ^ 0x1a7a), lavaM = makeLavaMaterial(); this.lavaMat = lavaM; this.lavaLight = new THREE.PointLight(0xff6422, 0, 34, 1.3); this.scene.add(this.lavaLight);
    const rimM = toonMat({ color: 0x1e1615 });
    const swampM = makeSwampMaterial(); this.swampMat = swampM;
    for (const q of T.pools) {
      const x = q.x, z = q.z, r = q.r, y = q.y + 0.0;
      if (q.water) {      // a swamp pool of the Gloom: still, dark water you can wade through (slowly)
        const d = new THREE.Mesh(new THREE.CircleGeometry(r + 0.4, 28), swampM); d.rotation.x = -Math.PI / 2; d.position.set(x, y + 0.45, z); d.renderOrder = 2; this.scene.add(d); this.swamp.push({ x, z, y: y + 0.45, r, mesh: d }); continue;
      }
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 28), lavaM); d.rotation.x = -Math.PI / 2; d.position.set(x, y, z);
      const rim = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.6, 28), rimM); rim.rotation.x = -Math.PI / 2; rim.position.set(x, y + 0.02, z);
      this.scene.add(d, rim); d.add(rim); rim.position.set(0, 0, 0.02); rim.rotation.set(0, 0, 0); this.lava.push({ x, z, y, y0: y, r, mesh: d, kiln: !!q.kiln });
    }
  }
  // the Caldera's chains between towers and the temple (caldera.js), with a few crates on top of the temple like the real one
  // True when something blocks the sun from p: the ground rising toward the sun (a cliff or canyon wall) or an arch. The Mesa uses it: the heat is much milder in the shade.
  inShade(p) {
    const s = this.mesa?.shade; if (s) for (const a of s) if (Math.hypot(a.x - p.x, a.z - p.z) < a.r && p.y < this.terrain.heightAt(a.x, a.z) + 8) return true;
    const T = this.terrain, k = 1 / 86.5, sx = -40 * k, sy = 70 * k, sz = 30 * k;       // toward the sun (the key light's fixed direction)
    for (let d = 4; d <= 210; d += 6) if (T.heightAt(p.x + sx * d, p.z + sz * d) > p.y + sy * d + 0.5) return true;
    return false;
  }
  _caldera() {
    if (BIOMES[4].id === 'citadel') this.citadel = buildCitadel(this);       // the Citadel's floors and traps (the route with the Gloom)
    if (BIOMES[3].id === 'gloom') { this.gloom = buildGloom(this); return; }       // the other route: the Gloom's belltowers and ruined hall instead of the Caldera's chains and temple
    const tp = buildTemple(this, this.terrain.temple); buildChains(this);
    const rnd = mulberry32(this.seed ^ 0x7e3b2), top = tp.top; for (let k = 0; k < 3; k++) { const a = k * 2.094 + rnd() * 0.6, x = tp.x + Math.cos(a) * 6.2, z = tp.z + Math.sin(a) * 6.2; this._placeCrate(x, z, 'ember', top); this.props.reserve(x, z, 1.6); }
  }
  // one piece of luggage on the ground at (x, z) (or at height yy); the seeded rnd gives it its colour and turn
  _placeCrate(x, z, biomeId, forced, yy, rnd = this._crateRnd || (this._crateRnd = mulberry32(this.seed ^ 0x51c8)), suitcase = [0xb8503a, 0x3a6ea5, 0x4f8a4c, 0xc89b3c, 0x7a4a8c]) {
    const y = yy ?? this.terrain.heightAt(x, z); const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rnd() * 6.28;
    const c = suitcase[(rnd() * suitcase.length) | 0];
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 0.6), toonMat({ color: c, flatShading: true })); body.position.y = 0.23; g.add(body);
    const lid = new THREE.Group(); lid.position.set(0, 0.46, -0.3); const lm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.6), toonMat({ color: new THREE.Color(c).multiplyScalar(0.85), flatShading: true })); lm.position.set(0, 0.06, 0.3); lid.add(lm); g.add(lid);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.04), toonMat({ color: 0xd9c27a })); clasp.position.set(0, 0.45, 0.31); g.add(clasp);
    this.scene.add(g); g.updateMatrixWorld(true); g.traverse((o) => { if (o !== lid) o.matrixAutoUpdate = false; });
    this.crates.push({ x, y: y + 0.3, z, group: g, lid, opened: false, openT: 0, biome: biomeId, forced: forced || null, yaw: g.rotation.y });
  }
  _loot() {
    const T = this.terrain, rnd = mulberry32(this.seed ^ 0x100d);
    const suitcase = [0xb8503a, 0x3a6ea5, 0x4f8a4c, 0xc89b3c, 0x7a4a8c];
    const place = (x, z, biomeId, forced) => this._placeCrate(x, z, biomeId, forced, undefined, rnd, suitcase);
    const near = (x, z, cs) => cs.some((c) => Math.hypot(c.x - x, c.z - z) < 12);
    for (let bi = 0; bi < BIOMES.length; bi++) {
      const b = BIOMES[bi], len = (b.t1 - b.t0) * LEN; let n = Math.max(4, Math.round(len / 60)), tries = 0;       // about one piece of luggage every 60 m of the route, like the real island's ~120
      while (n > 0 && tries++ < 3000) {
        const t = b.t0 + 0.004 + rnd() * (b.t1 - b.t0 - 0.012), z = zOfT(t), x = (rnd() * 2 - 1) * (T.limitX(z) - 24); T.normalAt(x, z, _n);
        if (_n.y < 0.9 || near(x, z, this.camps) || T.pools.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + 3) || !this.spotFree(x, z, 1.1)) continue; place(x, z, b.id); this.props.reserve(x, z, 1.6); n--;
      }
    }
    // luggage at each camp, so a rest always means supplies
    const free = (x, z, r) => { for (let k = 0; k < 12; k++) { const a = k * 0.9, d = k * 0.35; if (this.spotFree(x + Math.cos(a) * d, z + Math.sin(a) * d, r)) return [x + Math.cos(a) * d, z + Math.sin(a) * d]; } return [x, z]; };
    for (const c of this.camps) place(...free(c.x + 4.2 + (rnd() - 0.5), c.z + 3.4, 1.1), c.id === 'base' ? 'shore' : c.id === 'summit' ? 'crown' : c.id, c.id === 'kiln' ? 'flare' : c.id === 'summit' ? 'flare' : null);
    // a backpack waits by every campfire, and the summit has its crate of flares
    for (const c of this.camps.slice(1, 5)) { const [bx, bz] = free(c.x - 3.6, c.z + 3.0, 0.5); this.dropItem(makeItem('backpack'), bx, bz, true); this.props.reserve(bx, bz, 1); }
    // the crash site: luggage by the plane (a regular one and a big one), and the flare and lantern-grade gear the real island leaves there
    if (this.wreck) { const w = this.wreck; for (const [dx, dz, f] of [[-6, 7, null], [-8.5, 5, null]]) { const [lx, lz] = free(w.x + dx, w.z + dz, 1.2); place(lx, lz, 'shore', f); this.props.reserve(lx, lz, 1.6); } const [fx, fz] = free(w.x + 3, w.z + 8, 0.5); this.dropItem(makeItem('flare'), fx, fz, true); this.props.reserve(fx, fz, 1); }
    // the first backpack and a little food lie near the start
    const b0 = this.camps[0];
    this.dropItem(makeItem('backpack'), b0.x - 2.6, b0.z + 2.6, true); this.dropItem(makeItem('trailberry'), b0.x - 1.2, b0.z + 3.4, true); this.dropItem(makeItem('bandage'), b0.x - 3.6, b0.z + 3.8, true);
    // loose food lying about
    for (const b of BIOMES.slice(0, 3)) for (let i = 0, n = Math.round((b.t1 - b.t0) * LEN / 70), tries = 0; i < n && tries++ < n * 40;) {
      const t = b.t0 + rnd() * (b.t1 - b.t0), z = zOfT(t), x = (rnd() * 2 - 1) * (T.limitX(z) - 20); T.normalAt(x, z, _n); if (_n.y < 0.92 || near(x, z, this.camps) || T.pools.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + 3) || !this.spotFree(x, z, 0.5)) continue;
      this.dropItem(makeItem(pick(rnd, b.id === 'shore' ? [['trailberry', 3], ['sunfruit', 2]] : b.id === 'canopy' || b.id === 'roots' ? [['trailberry', 3], ['sourberry', 3], ['glowcap', 2]] : [['marshmallow', 2], ['sunfruit', 1]])), x, z, true); this.props.reserve(x, z, 0.8); i++;
    }
    this._lootRnd = rnd;
  }
  dropItem(inst, x, z, onGround, vel, y, id) {
    const m = buildItemModel(inst.id, inst.cooked); const sc = ['rope', 'backpack', 'medkit'].includes(inst.id) ? 1.25 : 1.6; m.scale.setScalar(sc);
    const e = { id: id ?? this.idPrefix + (this._iid++), inst, mesh: m, x, z, y: y ?? this.terrain.heightAt(x, z) + 0.05, vx: vel?.x || 0, vy: vel?.y || 0, vz: vel?.z || 0, rest: !!onGround, spin: Math.random() * 6, age: 0, hull: addHull(m) };
    if (onGround) e.y = this.terrain.heightAt(x, z) + 0.08; m.rotation.y = Math.random() * 6.283; this.scene.add(m); this.items.push(e); return e;
  }
  // Loose items are little physical bodies: they fall, bounce, slide and roll down slopes, knock off trees and rocks,
  // tumble as they roll, and come to rest on gentle ground. Resting items cost nothing until something moves them.
  _itemPhysics(it, dt) {
    if (it.rest) return; const T = this.terrain, R = 0.13, steps = Math.max(1, Math.ceil(Math.hypot(it.vx, it.vy, it.vz) * dt / 0.15));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      it.vy -= 18 * h; it.x += it.vx * h; it.y += it.vy * h; it.z += it.vz * h;
      const g = T.heightAt(it.x, it.z) + R * 0.6;
      if (it.y < g) {
        T.normalAt(it.x, it.z, _n); it.y = g; const vn = it.vx * _n.x + it.vy * _n.y + it.vz * _n.z;
        if (vn < 0) { const e = vn < -3 ? 0.35 : 0; it.vx -= (1 + e) * vn * _n.x; it.vy -= (1 + e) * vn * _n.y; it.vz -= (1 + e) * vn * _n.z; if (vn < -3) this.events.push({ type: 'thud', x: it.x, z: it.z, v: -vn }); }
        it.vx += 18 * _n.y * _n.x * h; it.vy += (-18 + 18 * _n.y * _n.y) * h; it.vz += 18 * _n.y * _n.z * h; // gravity along the slope
        const fr = Math.max(0, 1 - h * (_n.y > 0.8 ? 4.5 : 1.2)); it.vx *= fr; it.vz *= fr;
        if (_n.y > 0.8 && Math.hypot(it.vx, it.vy, it.vz) < 0.35) { it.rest = true; it.vx = it.vy = it.vz = 0; break; }
      }
      if (collideProps(this.props, it.x, it.y, it.z, R, _pc)) { it.x += _pc.nx * _pc.pen; it.y += _pc.ny * _pc.pen; it.z += _pc.nz * _pc.pen; const vn = it.vx * _pc.nx + it.vy * _pc.ny + it.vz * _pc.nz; if (vn < 0) { it.vx -= 1.4 * vn * _pc.nx; it.vy -= 1.4 * vn * _pc.ny; it.vz -= 1.4 * vn * _pc.nz; } }
      if (it.y < CFG.seaLevel - 0.3 && it.z > 5) { it.vx *= 0.9; it.vz *= 0.9; it.vy = Math.max(it.vy, -0.5); }
    }
    const sp = Math.hypot(it.vx, it.vz); if (sp > 0.05) { _ax.set(it.vz, 0, -it.vx).normalize(); it.mesh.rotateOnWorldAxis(_ax, sp * dt / R * 0.6); }
    if (it.y < -40) { it.rest = true; }
  }
  removeItemEntity(e) { this.scene.remove(e.mesh); this.items.splice(this.items.indexOf(e), 1); }
  // What is inside a crate is decided by the seed and the crate's number, so every player sees (and can pick up) the same things.
  openCrate(c) {
    if (c.opened) return; c.opened = true;
    const idx = this.crates.indexOf(c), rnd = mulberry32(this.seed ^ (idx * 7919 + 13)), pool = poolFor(c.biome, c.y, c.z), n = 1 + ((rnd() * 2.4) | 0);
    const ids = []; if (c.forced) ids.push(c.forced); while (ids.length < n) ids.push(rollItem(rnd, pool));
    ids.forEach((id, i) => { const a = c.yaw + (i - (ids.length - 1) / 2) * 0.9 + rnd() * 0.3; this.dropItem(makeItem(id), c.x, c.z, false, { x: Math.sin(a) * 1.8, y: 4.2 + rnd(), z: Math.cos(a) * 1.8 }, c.y + 0.5, 'c' + idx + '_' + i); });
  }
  itemById(id) { return this.items.find((i) => i.id === id); }

  // ---- ropes and pitons -----------------------------------------------------------------------------------------
  // A rope is a chain of points under gravity (verlet), pinned at the top. It drapes over the rock, sways, and carries the
  // weight of whoever is hanging on it: pushing sideways makes it swing, and letting go keeps that swing.
  placeRope(x, y, z, length) {
    const n = Math.max(4, Math.round(length / 0.45)), seg = length / n, pts = [];
    for (let i = 0; i <= n; i++) { const py = y - i * seg; pts.push({ x, y: py, z, px: x, py, pz: z }); }
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6).translate(0, 0.5, 0), toonMat({ color: 0xc9a066 }), n); mesh.frustumCulled = false;
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), toonMat({ color: 0x8a6a40 })); knot.position.set(x, y, z);
    this.scene.add(mesh, knot);
    const r = { x, z, top: y, bottom: y - length, seg, n, pts, mesh, knot, hold: -1, push: new THREE.Vector3(), sleep: 0 };
    this.ropes.push(r); for (let k = 0; k < 90; k++) this._ropeStep(r, 1 / 60); r.bottom = Math.min(...pts.map((p) => p.y)); return r;
  }
  _ropeStep(r, dt) {
    const pts = r.pts, T = this.terrain, g = -18 * dt * dt, hold = r.hold, damp = 0.992;
    for (let i = 1; i < pts.length; i++) { const p = pts[i], vx = (p.x - p.px) * damp, vy = (p.y - p.py) * damp, vz = (p.z - p.pz) * damp; p.px = p.x; p.py = p.y; p.pz = p.z; p.x += vx; p.y += vy + g; p.z += vz;
      if (hold >= 0) { const k = Math.max(0, 1 - Math.abs(i - hold) / 2.5); if (k > 0) { p.x += r.push.x * dt * dt * k; p.y += r.push.y * dt * dt * k - 18 * dt * dt * 1.5 * k; p.z += r.push.z * dt * dt * k; } } }
    for (let it = 0; it < 12; it++) {
      pts[0].x = r.x; pts[0].y = r.top; pts[0].z = r.z;
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1e-6, diff = (d - r.seg) / d;
        // the held point is heavy: the rope moves around the climber more than the climber moves with the rope
        const wa = i === 0 ? 0 : Math.abs(i - hold) < 1 ? 0.12 : 1, wb = Math.abs(i + 1 - hold) < 1 ? 0.12 : 1, s = wa + wb || 1;
        a.x += dx * diff * wa / s; a.y += dy * diff * wa / s; a.z += dz * diff * wa / s; b.x -= dx * diff * wb / s; b.y -= dy * diff * wb / s; b.z -= dz * diff * wb / s; }
    }
    for (let i = 1; i < pts.length; i++) { const p = pts[i]; if (T.closest(p.x, p.y, p.z, 0.12, _tc) && _tc.dist < 0.06) { const k = 0.06 - _tc.dist; p.x += _tc.nx * k; p.y += _tc.ny * k; p.z += _tc.nz * k; p.px += (p.x - p.px) * 0.6; p.pz += (p.z - p.pz) * 0.6; } }
  }
  _ropeDraw(r) {
    for (let i = 0; i < r.n; i++) { const a = r.pts[i], b = r.pts[i + 1]; _q.set(b.x - a.x, b.y - a.y, b.z - a.z); const len = _q.length() || 1e-4; _qt.setFromUnitVectors(_Y, _q.divideScalar(len)); _m4.compose(_ax.set(a.x, a.y, a.z), _qt, _sc.set(1, len, 1)); r.mesh.setMatrixAt(i, _m4); }
    r.mesh.instanceMatrix.needsUpdate = true;
  }
  // Point on the rope at a (fractional) index.
  ropePoint(r, f, out) { const i = Math.max(0, Math.min(r.n - 1, Math.floor(f))), t = Math.min(1, f - i), a = r.pts[i], b = r.pts[i + 1]; return out.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); }
  ropeNear(p, y, maxD = 0.8) {
    let best = null, bd = maxD;
    for (const r of this.ropes) for (let i = 1; i <= r.n; i++) { const q = r.pts[i], d = Math.hypot(q.x - p.x, q.y - y, q.z - p.z); if (d < bd) { bd = d; best = { rope: r, i }; } }
    return best;
  }
  placePiton(x, y, z, n) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.25, 5), toonMat({ color: 0xaeb6bd })); spike.rotation.x = Math.PI / 2; spike.position.z = 0.06; g.add(spike);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 5, 10), toonMat({ color: 0xc9d0d6 })); ring.position.z = 0.19; g.add(ring);
    g.lookAt(x + n.x, y + n.y, z + n.z); this.scene.add(g); this.pitons.push({ x, y, z, mesh: g });
  }
  pitonNear(p, y) { for (const t of this.pitons) if (Math.hypot(t.x - p.x, t.z - p.z, t.y - y) < 1.5) return t; return null; }

  // ---- collision --------------------------------------------------------------------------------------------------
  // Pushes the body (three spheres) out of terrain and props. Fills c with ground / wall contact information.
  resolveBody(p, c) {
    const P = CFG.player, R = P.R, T = this.terrain;
    c.ground = false; c.wall = false; c.hazard = null; c.gy = 0; c.gnx = 0; c.gny = 1; c.gnz = 0; c.wnx = 0; c.wny = 0; c.wnz = 0;
    { const lx = T.limitX(p.z); p.x = clamp(p.x, -lx, lx); p.z = clamp(p.z, CFG.grid.Z0 + 6, 38); }
    const hh = T.heightAt(p.x, p.z); let clamped = false; if (p.y + 0.1 < hh) { p.y = hh; clamped = true; } // very fast falls can tunnel a little: put the body back on the surface
    for (let it = 0; it < 3; it++) {
      for (let s = 0; s < 3; s++) {
        const cy = p.y + P.offs[s];
        if (T.closest(p.x, cy, p.z, R, _tc) && _tc.dist < R) {
          let nx, ny, nz, amt;
          if (_tc.dist < 0) { nx = _tc.nx; ny = _tc.ny; nz = _tc.nz; amt = R - _tc.dist; }
          else { const inv = 1 / (_tc.dist || 1e-6); nx = (p.x - _tc.x) * inv; ny = (cy - _tc.y) * inv; nz = (p.z - _tc.z) * inv; amt = R - _tc.dist; }
          p.x += nx * amt; p.y += ny * amt; p.z += nz * amt;
          if (ny >= P.walkableNy && s < 2) { c.ground = true; c.gnx = nx; c.gny = ny; c.gnz = nz; } else if (ny < P.walkableNy) { c.wall = true; c.wnx = nx; c.wny = ny; c.wnz = nz; }
        }
        if (collideProps(this.props, p.x, cy, p.z, R, _pc)) {
          p.x += _pc.nx * _pc.pen; p.y += _pc.ny * _pc.pen; p.z += _pc.nz * _pc.pen;
          if (_pc.hazard) c.hazard = _pc.hazard;
          if (_pc.ny >= P.walkableNy && s < 2) { c.ground = true; c.gnx = _pc.nx; c.gny = _pc.ny; c.gnz = _pc.nz; } else if (_pc.ny < P.walkableNy) { c.wall = true; c.wnx = _pc.nx; c.wny = _pc.ny; c.wnz = _pc.nz; }
        }
      }
    }
    // ...and count that as touching the ground, otherwise a fast fall never lands (no damage, speed keeps building)
    if (clamped && !c.ground) { T.normalAt(p.x, p.z, _n); if (_n.y >= P.walkableNy) { c.ground = true; c.gnx = _n.x; c.gny = _n.y; c.gnz = _n.z; } else { c.wall = true; c.wnx = _n.x; c.wny = _n.y; c.wnz = _n.z; } }
    // thorns hurt on a brush, not only on a push
    if (!c.hazard) for (const h of this.props.hazards) { if (Math.abs(h.x - p.x) < 1.6 && Math.abs(h.z - p.z) < 1.6 && Math.hypot(h.x - p.x, h.z - p.z, (h.y) - (p.y + 0.8)) < h.r + 0.6) { c.hazard = h.hazard || 'thorn'; break; } }
    return c;
  }
  // Nearest climbable surface to a point: terrain or prop. out: dist, x,y,z, nx,ny,nz (outward, smoothed on terrain).
  nearest(px, py, pz, maxD, out) {
    let ok = false; out.dist = 1e9; out.kind = '';
    if (this.terrain.closest(px, py, pz, maxD + 0.5, _tc) && Math.abs(_tc.dist) <= maxD + 0.5) {
      ok = true; out.dist = _tc.dist; out.x = _tc.x; out.y = _tc.y; out.z = _tc.z; out.kind = 'rock';
      this.terrain.normalAt(_tc.x, _tc.z, _n);
      if (_tc.dist < 0) { out.nx = _tc.nx; out.ny = _tc.ny; out.nz = _tc.nz; } else {
        // blend the smooth normal with the real direction to the surface so hand placement stays stable on facets
        out.nx = (_n.x + _tc.nx) * 0.5; out.ny = (_n.y + _tc.ny) * 0.5; out.nz = (_n.z + _tc.nz) * 0.5; const l = 1 / Math.hypot(out.nx, out.ny, out.nz); out.nx *= l; out.ny *= l; out.nz *= l;
      }
    }
    if (nearestProp(this.props, px, py, pz, maxD, _pc) && _pc.dist < out.dist) { ok = true; out.dist = _pc.dist; out.x = _pc.x; out.y = _pc.y; out.z = _pc.z; out.nx = _pc.nx; out.ny = _pc.ny; out.nz = _pc.nz; out.kind = 'tree'; }
    return ok && out.dist <= maxD;
  }
  // What kind of ground is under a point, for footstep sounds.
  surfaceAt(x, z) {
    const t = tOfZ(z), b = BIOMES.findLast((bb) => t >= bb.t0) || BIOMES[0], y = this.terrain.heightAt(x, z);
    this.terrain.normalAt(x, z, _n);
    if (b.id === 'shore') return y < 1.2 ? 'wet' : _n.y < 0.8 ? 'rock' : 'sand';
    if (_n.y < 0.8) return 'rock';
    return b.id === 'canopy' || b.id === 'roots' ? 'grass' : b.id === 'frost' ? 'snow' : b.id === 'ember' || b.id === 'kiln' ? 'ash' : b.id === 'mesa' ? 'sand' : 'stone';
  }
  lavaAt(x, z) { for (const l of this.lava) if (Math.hypot(l.x - x, l.z - z) < l.r + 0.3) return l; return null; }
  // the swamp pool under a point (Gloom only), or null
  swampAt(x, z) { for (const l of this.swamp) if (Math.hypot(l.x - x, l.z - z) < l.r) return l; return null; }

  // ---- weather, light, per frame ----------------------------------------------------------------------------------
  _weatherFx() {
    const rnd = mulberry32(99); const N = 2600;
    const rp = new Float32Array(N * 6), sp = new Float32Array(1800 * 3);
    for (let i = 0; i < N; i++) { const x = (rnd() - 0.5) * 50, y = rnd() * 28, z = (rnd() - 0.5) * 50; rp.set([x, y, z, x, y - 0.9, z], i * 6); }
    for (let i = 0; i < 1800; i++) sp.set([(rnd() - 0.5) * 50, rnd() * 28, (rnd() - 0.5) * 50], i * 3);
    this.rainGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(this.rainGeo, new THREE.LineBasicMaterial({ color: 0xcfe0f0, transparent: true, opacity: 0.45, fog: false, depthWrite: false })); this.rain.frustumCulled = false; this.rain.visible = false;
    this.snowGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(this.snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, transparent: true, opacity: 0.85, fog: false, depthWrite: false })); this.snow.frustumCulled = false; this.snow.visible = false;
    this.scene.add(this.rain, this.snow);
  }

  update(dt, game) {
    this.time += dt; const p = game.player.pos, cam = game.camera;
    const t = tOfZ(p.z); envAt(t, this.env); const e = this.env, b = e.biome;
    // weather cycles
    const id = b.id; let rain = 0, snow = 0, gust = 0, heat = 0;
    if (id === 'canopy') rain = this.time % 70 < 46 ? 1 : 0;
    if (id === 'roots') rain = 0.35 + 0.15 * Math.sin(this.time * 0.2);
    if (id === 'mesa') heat = 0.85 + 0.15 * Math.sin(this.time * 0.15);
    if (id === 'frost') snow = (this.time % 60 < 32) ? 1 : 0.18;
    if (id === 'ember') heat = 1;
    if (id === 'kiln') heat = 1;
    if (id === 'crown') gust = clamp(0.35 + 0.65 * Math.sin(this.time * 0.37) * Math.sin(this.time * 0.11 + 1), 0, 1);
    const w = this.weather, k = Math.min(1, dt * 0.6);
    w.rain += (rain - w.rain) * k; w.snow += (snow - w.snow) * k; w.heat += (heat - w.heat) * k; w.gust += (gust - w.gust) * k; w.wind = e.wind * (0.6 + 0.4 * Math.sin(this.time * 0.5)) + w.gust;
    { const sa = this._streamAt || (this._streamAt = { x: cam.position.x, z: cam.position.z }); if (Math.hypot(sa.x - cam.position.x, sa.z - cam.position.z) > 140) { this.terrain.preload(cam.position.x, cam.position.z, 300); } sa.x = cam.position.x; sa.z = cam.position.z; this.terrain.stream(cam.position, 340, 1); }       // new ground is built as you walk (all at once after a jump)
    this.props.update(this.time, 0.4 + w.wind * 1.2); this.creatures?.update(dt, game);
    const far = this.scene.fog.far * 1.05 * this.viewScale; const ls = this.lodScale; this.terrain.updateLOD(cam.position, far, 70 * ls, 150 * ls, 250 * ls); this.props.lodD = this.propNear; this.props.lodS = ls; this.props.updateLOD(cam.position, far);
    // light & fog follow the environment
    const wetDim = 1 - w.rain * 0.18 - w.snow * 0.25;
    this.scene.fog.color.setRGB(...e.fogF).convertSRGBToLinear(); this.scene.fog.near = e.fogNear * (1 - w.snow * 0.5 - w.rain * 0.2); this.scene.fog.far = e.fogFar * (1 - w.snow * 0.55 - w.rain * 0.3) * this.viewScale;
    if (this.gloom && id === 'gloom') {       // the purple fog lies on the low ground: thick down there, clear above it and around the belltowers
      const h = cam.position.y - this.gloom.fogTop(cam.position.x, cam.position.z), k = Math.max(smoothstep(-3, 9, h), this.gloom.clearAt(p.x, p.z) * 0.9);
      this.scene.fog.near = lerp(this.scene.fog.near, 38, k); this.scene.fog.far = lerp(this.scene.fog.far, 250 * this.viewScale, k);
    }
    if (this.gloom) this.gloom.update(p);
    if (this.citadel) this.citadel.update(dt, game);
    this.scene.background.copy(this.scene.fog.color);
    this.sky.material.uniforms.hor.value.copy(this.scene.fog.color); this.sky.material.uniforms.top.value.setRGB(...e.skyF).convertSRGBToLinear();
    this.hemi.color.setRGB(...e.hemiSkyF).convertSRGBToLinear(); this.hemi.groundColor.setRGB(...e.hemiGroundF).convertSRGBToLinear(); this.hemi.intensity = e.hemiI * wetDim;
    this.sun.color.setRGB(...e.sunF).convertSRGBToLinear(); this.sun.intensity = e.sunI * wetDim;
    this.sky.position.copy(cam.position); this.sky.material.uniforms.time.value = this.time; this.sky.material.uniforms.cloudiness.value = 0.35 + this.weather.rain * 0.5 + this.weather.snow * 0.4;
    // shadow follows the player, snapped so it does not shimmer
    const sx = Math.round(p.x / 4) * 4, sy = Math.round(p.y / 4) * 4, sz = Math.round(p.z / 4) * 4;
    if (sx !== this._sx || sy !== this._sy || sz !== this._sz) { this._sx = sx; this._sy = sy; this._sz = sz; this.shadowDirty = true; }
    this._shT = (this._shT || 0) + dt; if (this._shT > 0.6) { this._shT = 0; this.shadowDirty = true; } // props sway, items fall: refresh a few times a second
    this.sun.target.position.set(sx, sy, sz); this.sun.position.set(sx - 40, sy + 70, sz + 30); this.sun.target.updateMatrixWorld();
    // precipitation
    const recenter = (obj, geo, speed, drift, n, stride, line) => {
      const a = geo.attributes.position.array; obj.position.set(cam.position.x, cam.position.y - 6, cam.position.z);
      for (let i = 0; i < n; i++) { const o = i * stride; a[o + 1] -= speed * dt; if (line) a[o + 4] = a[o + 1] - 0.9; a[o] += drift * dt; if (line) a[o + 3] = a[o]; if (a[o + 1] < -4) { a[o + 1] += 30; if (line) a[o + 4] = a[o + 1] - 0.9; } if (a[o] > 25) { a[o] -= 50; if (line) a[o + 3] = a[o]; } }
      geo.attributes.position.needsUpdate = true;
    };
    this.rain.visible = w.rain > 0.05; this.rain.material.opacity = 0.45 * w.rain; if (this.rain.visible) recenter(this.rain, this.rainGeo, 22, 3, 2600, 6, true);
    this.snow.visible = w.snow > 0.05; this.snow.material.opacity = 0.85 * Math.min(1, w.snow); if (this.snow.visible) recenter(this.snow, this.snowGeo, 2.6, 5 + w.snow * 6, 1800, 3, false);
    // fires, fog walls, flags
    let lightFire = null, ld = 40;
    for (const c of this.camps) {
      const d = Math.hypot(p.x - c.x, p.z - c.z), sway = Math.sin(this.time * 1.4 + c.x) * 0.15; if (d < 160) c.cloth.rotation.y = sway;
      if (c.lit) {
        if (d < 300) c.flame.children.forEach((f, i) => { const s = 0.85 + 0.25 * Math.sin(this.time * (9 + i * 2.3) + i * 1.7) + 0.1 * Math.sin(this.time * 23 + i); f.scale.set(1, s, 1); f.position.y = 0.55 + 0.1 * s; });
        if (d < ld) { ld = d; lightFire = c; }
      }
      if (c.opening) { c.wallOpen = Math.min(1, (c.wallOpen || 0) + dt * 0.28); c.wall.material.opacity = 0.96 * (1 - c.wallOpen); if (c.wallOpen >= 1) { c.wall.visible = false; c.opening = false; } }
      if (c.wall) { c.wall.material.map.offset.x += dt * 0.004; c.wall.material.color.setRGB(...e.fogF).lerp(new THREE.Color(1, 1, 1), 0.12); }
      if (c.beacon?.lit && d < 300) c.beacon.flame.children.forEach((f, i) => { const s = 0.85 + 0.3 * Math.sin(this.time * (8 + i * 2) + i); f.scale.set(1, s, 1); });
    }
    if (lightFire) { this.fireLight.position.set(lightFire.x, lightFire.y + 1.4, lightFire.z); this.fireLight.intensity = (3.2 + Math.sin(this.time * 17) * 0.5 + Math.sin(this.time * 7.3) * 0.4) * (1 - ld / 40); } else this.fireLight.intensity = 0;
    // distance culling for the many small objects: camps keep their flag and flame visible from afar so the route reads
    for (const c of this.camps) { const d = Math.hypot(p.x - c.x, p.z - c.z); c.stat.visible = d < 150; c.flame.visible = c.lit && d < 300; if (c.beacon) c.beacon.group.visible = d < 300; }
    for (const cr of this.crates) cr.group.visible = !cr.hidden && Math.hypot(p.x - cr.x, p.z - cr.z) < 110;
    for (const l of this.lava) l.mesh.visible = Math.hypot(p.x - l.x, p.z - l.z) < 260;
    for (const l of this.swamp) l.mesh.visible = Math.hypot(p.x - l.x, p.z - l.z) < 200;
    if (this.swampMat) this.swampMat.uniforms.uTime.value = this.time;
    for (const r of this.ropes) { const near = Math.hypot(p.x - r.x, p.z - r.z) < 160; r.mesh.visible = r.knot.visible = near; if (!near) continue; const moving = r.hold >= 0 || r.pts.some((q) => Math.abs(q.x - q.px) + Math.abs(q.y - q.py) + Math.abs(q.z - q.pz) > 1e-4); if (moving || (r.sleep += dt) < 1) { if (moving) r.sleep = 0; this._ropeStep(r, Math.min(dt, 1 / 30)); this._ropeDraw(r); } }
    // lava shimmer
    if (this.lavaMat) this.lavaMat.uniforms.uTime.value = this.time;
    for (const l of this.lava) if (!l.kiln) { l.y = l.y0 + 1.6 * Math.sin(this.time * 0.09 + l.x * 0.01) - 0.8; l.mesh.position.y = l.y; }       // the lava of the Caldera rises and falls
    // the warm glow lava throws on the rock around it: one light, moved to the pool nearest the player
    { let bl = null, bd = 60; for (const l of this.lava) { const d = Math.hypot(l.x - p.x, l.z - p.z) - l.r; if (d < bd) { bd = d; bl = l; } }
      if (bl) { this.lavaLight.position.set(bl.x + (p.x - bl.x) * 0.15, bl.y + 1.6 + bl.r * 0.2, bl.z + (p.z - bl.z) * 0.15); this.lavaLight.intensity = (8 + bl.r * 2.2) * (1 - bd / 60) * (0.85 + 0.15 * Math.sin(this.time * 2.3 + bl.x)); } else this.lavaLight.intensity = 0; }
    // loose items: fall, bob, spin
    for (const it of this.items) { it.age += dt; this._itemPhysics(it, dt); }
    for (const it of this.items) {
      it.mesh.visible = !it.hidden && Math.hypot(p.x - it.x, p.z - it.z) < 90;
      it.mesh.position.set(it.x, it.y, it.z);
    }
    for (const c of this.crates) if (c.opened && c.openT < 1) { c.openT = Math.min(1, c.openT + dt * 3); c.lid.rotation.x = -c.openT * 1.9; }
    // sea
    this.sea.material.uniforms.uTime.value = this.time; this.sea.position.y = CFG.seaLevel + Math.sin(this.time * 0.8) * 0.02;
  }
  setShadows(on) { this.shadowsOn = on; this.sun.castShadow = on; }
}
