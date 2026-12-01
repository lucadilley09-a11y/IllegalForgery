// The lobby stage: a little museum podium far away from the real map, with every player in the room standing on it.
// It adds no lights (so the game never has to recompile its shaders): the set glows through emissive colours,
// additive spotlight cones and floor pools, the same trick the museum uses.

import * as THREE from 'three';
import { makePaintingTexture } from './paintings.js';
import { poseCharacter } from './character.js';
import { mergeScene } from './core/render.js';

export const STAGE_X = 300;
const GOLD = 0xc9a24a, VELVET = [0x6e1f2e, 0x5a1a28, 0x7a2434];

const lamCache = new Map();
// Materials are shared by colour so the static set can be merged into a few draw calls.
const lam = (color, emissive = 0) => { const k = color + ':' + emissive; let m = lamCache.get(k); if (!m) { m = new THREE.MeshLambertMaterial({ color, flatShading: true, emissive }); lamCache.set(k, m); } return m; };

function poolTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(255,236,190,0.9)'); grd.addColorStop(0.6, 'rgba(255,214,140,0.28)'); grd.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function badgeSprite(text, bg, fg = '#2b2433') {
  const c = document.createElement('canvas'); c.width = 192; c.height = 56;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.strokeStyle = '#2b2433'; g.lineWidth = 5;
  g.beginPath(); g.roundRect(5, 5, 182, 46, 12); g.fill(); g.stroke();
  g.fillStyle = fg; g.font = '700 26px "Fredoka Variable", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 96, 30, 170);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, fog: false, depthWrite: false }));
  s.scale.set(0.95, 0.28, 1);
  return s;
}

// The stage lives on camera layer 1 and the real map on layer 0, so while the menu shows the stage the whole museum is skipped by the renderer.
export const STAGE_LAYER = 1;
const onStage = (o) => o.traverse((c) => c.layers.set(STAGE_LAYER));

export function createLobbyStage({ scene, makeAvatar, disposeAvatar }) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // ---- the set (merged into a handful of meshes once built) ----
  const set = new THREE.Group(); group.add(set);
  const floorMat = lam(0x3a3344, 0x1a1622);
  const podium = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.6, 0.3, 28), floorMat); podium.position.y = -0.15; set.add(podium);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 0.04, 28), lam(0x463d52, 0x201b2a)); inner.position.y = 0.01; set.add(inner);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(7.5, 0.1, 5, 40), lam(GOLD, 0x403010)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.02; set.add(rim);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(6.25, 0.05, 5, 40), lam(GOLD, 0x403010)); rim2.rotation.x = Math.PI / 2; rim2.position.y = 0.05; set.add(rim2);
  const step = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.5, 3.4), lam(0x383040, 0x13101a)); step.position.set(0, 0.25, -3.1); set.add(step);
  const stepTrim = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.06, 0.1), lam(GOLD, 0x403010)); stepTrim.position.set(0, 0.5, -1.4); set.add(stepTrim);

  // velvet curtain wall, a gold valance and a row of framed paintings
  for (let i = 0; i < 25; i++) {
    const x = (i - 12) * 0.74;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.78, 7.6, 0.3 + (i % 2) * 0.22), lam(VELVET[i % 3], 0x240812));
    m.position.set(x, 3.8, -7.2 - (i % 2) * 0.12 + Math.abs(x) * 0.05);
    set.add(m);
  }
  const valance = new THREE.Mesh(new THREE.BoxGeometry(19, 0.7, 0.6), lam(GOLD, 0x30240c)); valance.position.set(0, 7.2, -6.7); set.add(valance);
  [-9, 9].forEach((x) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 7.8, 8), lam(0x3a2f26, 0x120e0a)); p.position.set(x, 3.9, -6.5); set.add(p); const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.9), lam(GOLD, 0x30240c)); cap.position.set(x, 7.85, -6.5); set.add(cap); });
  const frames = [];
  [-6.2, -2.1, 2.1, 6.2].forEach((x, i) => {
    const fg = new THREE.Group(); fg.position.set(x, 4.3, -6.95);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.2, 0.16), lam(GOLD, 0x3a2c0c)); fg.add(frame);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.85), new THREE.MeshBasicMaterial({ color: 0xffffff })); art.position.z = 0.09; fg.add(art);
    set.add(fg); frames.push(art);
  });
  let artSeed = 0;
  const repaint = () => {
    artSeed = (Math.random() * 1e6) | 0;
    frames.forEach((art, i) => { if (art.material.map) art.material.map.dispose(); art.material.map = makePaintingTexture(artSeed + i * 7919, 1.35); art.material.needsUpdate = true; art.material.color.setScalar(0.85); });
  };
  repaint();

  // stanchion posts with a rope at both sides
  const postGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.95, 8), baseGeo = new THREE.CylinderGeometry(0.2, 0.24, 0.06, 10);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x = side * (6.6 - i * 0.2), z = 1.2 + i * 1.9;
    const post = new THREE.Mesh(postGeo, lam(GOLD, 0x30240c)); post.position.set(x, 0.5, z); set.add(post);
    const base = new THREE.Mesh(baseGeo, lam(GOLD, 0x30240c)); base.position.set(x, 0.04, z); set.add(base);
    if (i < 2) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.9), lam(0x8c1f33, 0x2a0810)); r.position.set(x - side * 0.1, 0.85, z + 0.95); set.add(r); }
  }
  mergeScene(set);

  // ---- per-slot spot pools and cones (shown only where someone stands) ----
  const poolTex = poolTexture();
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const coneGeo = new THREE.ConeGeometry(1.15, 7, 14, 1, true).translate(0, -3.5, 0);
  const coneMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const slots = [];
  for (let i = 0; i < 10; i++) {
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), poolMat); pool.rotation.x = -Math.PI / 2; pool.renderOrder = 1;
    const cone = new THREE.Mesh(coneGeo, coneMat); cone.renderOrder = 2;
    pool.visible = cone.visible = false;
    group.add(pool, cone);
    slots.push({ pool, cone });
  }

  // floating dust in the light
  const N = 110, dustPos = new Float32Array(N * 3), dustSeed = new Float32Array(N);
  for (let i = 0; i < N; i++) { dustPos[i * 3] = (Math.random() - 0.5) * 14; dustPos[i * 3 + 1] = Math.random() * 6; dustPos[i * 3 + 2] = -5 + Math.random() * 11; dustSeed[i] = Math.random() * 6.28; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffe9bd, size: 0.06, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  dust.frustumCulled = false; group.add(dust);

  // ---- the people ----
  const folks = new Map(); // id -> { key, avatar, badge, badgeKey, slot, x, y, z, ready, i }
  let limbGlow = null;
  const glowUp = (avatar) => avatar.traverse((o) => {
    const m = o.material;
    if (o.isMesh && m && m.vertexColors) { // the merged limbs share one material: give the stage its own, lightly glowing copy
      if (!limbGlow) { limbGlow = m.clone(); limbGlow.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * 0.3;'); };
      limbGlow.customProgramCacheKey = () => 'limbglow'; limbGlow.userData.shared = true; }
      o.material = limbGlow; return;
    }
    if (!o.isMesh || !m || m.isMeshBasicMaterial || m.side === THREE.BackSide || !m.color || !m.emissive) return;
    m.emissive.copy(m.color).multiplyScalar(0.3);
  });

  // Where each person stands: 1 to 4 in a single row, more in two rows (the back row on the raised step).
  function layout(n) {
    const front = n <= 4 ? n : Math.ceil(n / 2), back = n - front;
    const out = [];
    const row = (count, z, y, gap) => { for (let i = 0; i < count; i++) out.push({ x: (i - (count - 1) / 2) * gap, y, z }); };
    row(front, 0.9, 0, 1.6);
    row(back, -2.9, 0.5, 1.6);
    return out;
  }

  let count = 0;
  function setPlayers(rows) {
    // me first, then the host, then everyone else: me lands in the middle of the front row
    const ordered = rows.slice(0, 10);
    count = ordered.length;
    const spots = layout(count);
    // the front row is filled centre-out, so the first people stand in the middle
    const frontN = count <= 4 ? count : Math.ceil(count / 2);
    const centreOut = (k) => { const idx = []; const c = (k - 1) / 2; for (let i = 0; i < k; i++) idx.push(i); idx.sort((a, b) => Math.abs(a - c) - Math.abs(b - c) || a - b); return idx; };
    const order = [...centreOut(frontN), ...centreOut(count - frontN).map((i) => i + frontN)];
    const seen = new Set();
    ordered.forEach((r, i) => {
      seen.add(r.id);
      const key = r.name + '|' + JSON.stringify(r.look);
      let f = folks.get(r.id);
      if (!f || f.key !== key) {
        const prev = f ? { x: f.x, y: f.y, z: f.z } : null; // changing your look rebuilds the model: it stays exactly where it stood
        if (f) { group.remove(f.avatar); disposeAvatar(f.avatar); if (f.badge) { f.badge.material.map.dispose(); f.badge.material.dispose(); } }
        const avatar = makeAvatar(r.id, r.name, r.look, 'forger');
        group.add(avatar); // moves it out of the world scene
        onStage(avatar);
        glowUp(avatar);
        if (avatar.userData.tag) avatar.userData.tag.scale.multiplyScalar(0.8);
        f = { key, avatar, badge: null, badgeKey: '', x: 0, y: 0, z: 0, i };
        const sp = spots[order[i]]; if (prev) { f.x = prev.x; f.y = prev.y; f.z = prev.z; } else { f.x = sp.x; f.y = sp.y; f.z = sp.z + 3; } // new people walk in from the front
        avatar.position.set(f.x, f.y, f.z); avatar.rotation.y = Math.PI;
        folks.set(r.id, f);
      }
      f.i = i; f.ready = !!r.ready; f.slot = order[i]; f.you = !!r.you; f.target = spots[order[i]];
      const bk = r.none ? 'NONE' : r.host ? 'HOST' : r.ready ? 'READY' : 'WAITING';
      if (f.badgeKey !== bk) {
        if (f.badge) { f.avatar.remove(f.badge); f.badge.material.map.dispose(); f.badge.material.dispose(); f.badge = null; }
        if (bk !== 'NONE') f.badge = badgeSprite(bk === 'WAITING' ? 'not ready' : bk, bk === 'HOST' ? '#f2b632' : bk === 'READY' ? '#8fe0a8' : '#d7d1c4');
        if (f.badge) { f.badge.position.y = f.avatar.userData.tagY + 0.3; f.badge.scale.multiplyScalar(0.85); f.avatar.add(f.badge); f.badge.layers.set(STAGE_LAYER); }
        f.badgeKey = bk;
      }
    });
    for (const [id, f] of folks) if (!seen.has(id)) { group.remove(f.avatar); disposeAvatar(f.avatar); if (f.badge) { f.badge.material.map.dispose(); f.badge.material.dispose(); } folks.delete(id); }
    slots.forEach((s, i) => { const on = i < count; s.pool.visible = s.cone.visible = on; });
    // light follows the final standing spots
    ordered.forEach((r) => { const f = folks.get(r.id); const sp = f.target; const s = slots[f.slot]; s.pool.position.set(sp.x, sp.y + 0.09, sp.z); s.cone.position.set(sp.x, sp.y + 7.08, sp.z); });
  }

  let t = 0;
  function update(dt) {
    if (!group.visible) return;
    t += dt;
    for (const f of folks.values()) {
      const tg = f.target;
      if (!tg) continue;
      const k = 1 - Math.exp(-6 * dt);
      const dx = tg.x - f.x, dz = tg.z - f.z;
      const walking = Math.hypot(dx, dz) > 0.05;
      f.x += dx * k; f.z += dz * k; f.y += (tg.y - f.y) * k;
      const a = f.avatar;
      const hop = 0;
      a.position.set(f.x, f.y + hop + Math.sin(t * 1.7 + f.i) * 0.012, f.z);
      a.rotation.y = Math.PI - f.x * 0.07 + (walking ? 0 : Math.sin(t * 0.6 + f.i) * 0.06);
      const r = a.userData.rig;
      a.userData.phase = (a.userData.phase || 0) + (walking ? dt * 11 : 0);
      poseCharacter(a, a.userData.phase, walking ? 1 : 0);
      if (!walking) {
        r.armL.rotation.x = Math.sin(t * 1.3 + f.i) * 0.05;
        r.armR.rotation.x = f.you ? -0.2 + Math.sin(t * 1.1) * 0.05 : Math.sin(t * 1.3 + f.i + 1) * 0.05;
        r.head.rotation.z = Math.sin(t * 0.9 + f.i * 2) * 0.05;
        r.head.rotation.y = Math.sin(t * 0.5 + f.i) * 0.12;
      }
    }
    const p = dustGeo.attributes.position.array;
    for (let i = 0; i < N; i++) { p[i * 3 + 1] += dt * 0.08; p[i * 3] += Math.sin(t * 0.3 + dustSeed[i]) * dt * 0.05; if (p[i * 3 + 1] > 6.5) p[i * 3 + 1] = 0; }
    dustGeo.attributes.position.needsUpdate = true;
  }

  group.position.set(STAGE_X, 0, 0); // placed last: the set above was merged in its own space
  onStage(group);
  return {
    group,
    get count() { return count; },
    show(on) { if (group.visible !== on) { group.visible = on; if (on) repaint(); } },
    setPlayers,
    update,
    positions() { return [...folks.entries()].map(([id, f]) => [id, +f.x.toFixed(2), +f.y.toFixed(2), +f.z.toFixed(2)]); },
    // Where the camera should be for the current crowd: a slow sway, further back for bigger groups.
    cameraPose(time) {
      const n = Math.max(1, count);
      const z = 4.8 + 0.75 * Math.min(n - 1, 4) + 0.15 * Math.max(0, n - 5);
      return { x: STAGE_X + Math.sin(time * 0.22) * 0.7, y: 1.7 + Math.sin(time * 0.17) * 0.06, z, lx: STAGE_X, ly: 1.25 + (count > 4 ? 0.3 : 0), lz: -0.5 };
    },
  };
}
