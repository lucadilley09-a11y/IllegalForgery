// PEAK AI, step 0: a baseplate, a tower to climb later, and a first-person body to walk and jump with.
import '@fontsource-variable/nunito';
import * as THREE from 'three';
import { buildScout, makeLimb, poseScout } from './scout.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c4d4);
scene.fog = new THREE.Fog(0xa9c4d4, 50, 170);
const cam = new THREE.PerspectiveCamera(75, 1, 0.1, 300);
scene.add(new THREE.HemisphereLight(0xdfe8ee, 0x6d6a66, 1.15));
const sun = new THREE.DirectionalLight(0xffe6c0, 1.9); sun.position.set(-26, 50, 34); scene.add(sun);

// First-person hands live in their own scene, drawn over the world so they never sink into the wall.
const handScene = new THREE.Scene();
handScene.add(new THREE.HemisphereLight(0xe8eef2, 0x77705a, 1.4));
const handKey = new THREE.DirectionalLight(0xffe6c0, 1.6); handKey.position.set(-1, 2, 1); handScene.add(handKey);
const handCam = new THREE.PerspectiveCamera(52, 1, 0.05, 10);
const SCOUT = 0xe3b23c;
const hands = [makeLimb(SCOUT, 0.05, 0.085), makeLimb(SCOUT, 0.05, 0.085)];
hands.forEach((h) => handScene.add(h.group));
renderer.autoClear = false;

// A second scout beside you copies what you do, so the full body and its animations can be judged.
const buddy = buildScout(0xd9674a);
scene.add(buddy);

const lam = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const solids = []; // axis-aligned boxes the player collides with: { min, max }
const solid = (w, h, d, x, y, z) => solids.push({ min: new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2), max: new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2) });

// Small deterministic random, so the wall looks the same every visit.
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// The baseplate: cool mid gray, mottled by hand, with a faint 4 m grid so distance and height read.
{
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#8d9094'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const v = 120 + Math.floor(rnd() * 40);
    g.fillStyle = `rgba(${v},${v + 2},${v + 6},${0.05 + rnd() * 0.09})`;
    g.beginPath(); g.ellipse(rnd() * 512, rnd() * 512, 10 + rnd() * 60, 8 + rnd() * 40, rnd() * 3, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(40,44,50,0.28)'; g.lineWidth = 2; g.strokeRect(1, 1, 510, 510);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(200 / 4 / 1, 200 / 4 / 1);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ map: tex }));
  plate.rotation.x = -Math.PI / 2; scene.add(plate);
  solid(200, 1, 200, 0, -0.5, 0);
}

// The wall: 24 m wide, 40 m tall, front face at z = -13. Built from irregular slabs, each a little recessed and a
// little different in tone, darker and grubbier near the ground. The collision is one flat box, so no slab ever sticks out.
{
  const W = 24, H = 40, FACE = -13, DEPTH = 2;
  solid(W, H, DEPTH, 0, H / 2, FACE - DEPTH / 2);
  const parts = [];
  const add = (w, h, d, x, y, z, r, g, b) => {
    const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    geo.translate(x, y, z);
    const n = geo.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.deleteAttribute('uv');
    parts.push(geo);
  };
  add(W, H, DEPTH - 0.3, 0, H / 2, FACE - DEPTH / 2 - 0.15, 0.1, 0.1, 0.11); // dark backing shows through the joints
  const tone = new THREE.Color();
  for (let y = 0; y < H;) {
    const rowH = 0.9 + rnd() * 0.9;
    const h = Math.min(rowH, H - y);
    for (let x = -W / 2; x < W / 2;) {
      const w = Math.min(1.1 + rnd() * 1.6, W / 2 - x);
      const sunk = rnd() * 0.22, gap = 0.05;
      const grime = Math.max(0, 1 - (y + h / 2) / 7); // dirt near the ground
      const warm = rnd() < 0.18 ? 0.04 : 0; // an occasional rust-tinted slab
      const l = 0.30 + rnd() * 0.1 - grime * 0.08;
      tone.setRGB(l + warm, l + warm * 0.4 + 0.008, l + 0.03);
      add(w - gap, h - gap, 0.5, x + w / 2, y + h / 2, FACE - sunk - 0.25, tone.r, tone.g, tone.b);
      x += w;
    }
    y += h;
  }
  const geo = mergeGeometries(parts);
  parts.forEach((q) => q.dispose());
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
}

const R = 0.35, H = 1.7;
const me = { p: new THREE.Vector3(0, 0, 6), v: new THREE.Vector3(), yaw: 0, pitch: 0, ground: false };
const keys = {};
let grab = false;
const st = { cur: 100, max: 100, fallFrom: 0 };
const anim = { t: 0, gait: 0, climb: 0, mode: 'idle', reach: 0, bob: 0 };
const fill = document.getElementById('fill'), lost = document.getElementById('lost');
const badgeBox = document.querySelector('.badges');
const injuryBadge = document.createElement('span'); injuryBadge.className = 'badge'; injuryBadge.textContent = '+'; badgeBox.appendChild(injuryBadge);
const slots = [...document.querySelectorAll('.slot')], slotName = document.getElementById('slotname');
let slotSel = -1;
const NAMES = ['', '', '', 'Backpack'];
function pickSlot(i) { slotSel = slotSel === i ? -1 : i; slots.forEach((el, k) => el.classList.toggle('sel', k === slotSel)); slotName.textContent = slotSel >= 0 ? NAMES[slotSel] : ''; }
addEventListener('keydown', (e) => { if (e.code >= 'Digit1' && e.code <= 'Digit4') pickSlot(+e.code.slice(5) - 1); });
const cross = document.getElementById('cross'), intro = document.getElementById('intro');
document.addEventListener('pointerlockchange', () => { intro.hidden = document.pointerLockElement === canvas; });
addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement === canvas) grab = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) grab = false; });
addEventListener('keydown', (e) => { keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('click', () => canvas.requestPointerLock?.());
intro.querySelector('button').addEventListener('click', () => canvas.requestPointerLock?.());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  me.yaw -= e.movementX * 0.0025;
  me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * 0.0025));
});

function overlaps(b) {
  return me.p.x + R > b.min.x && me.p.x - R < b.max.x && me.p.z + R > b.min.z && me.p.z - R < b.max.z && me.p.y + H > b.min.y && me.p.y < b.max.y;
}
function moveAxis(axis, d) {
  me.p[axis] += d;
  for (const b of solids) {
    if (!overlaps(b)) continue;
    if (axis === 'y') { if (d < 0) { me.p.y = b.max.y; me.ground = true; } else me.p.y = b.min.y - H; me.v.y = 0; }
    else me.p[axis] = d > 0 ? b[ 'min' ][axis] - R : b.max[axis] + R;
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const sp = (keys.ShiftLeft ? 8 : 5);
  const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
  const wantGrab = grab || keys.KeyE;
  // find a wall face right in front of us
  let wall = null;
  if (wantGrab && st.cur > 0) {
    let best = 0.3;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const facing = -(nx * -sin + nz * -cos); // looking toward the wall = against its normal
      if (facing < best) continue;
      me.p.x -= nx * 0.3; me.p.z -= nz * 0.3;
      const hit = solids.some(overlaps);
      me.p.x += nx * 0.3; me.p.z += nz * 0.3;
      if (hit) { wall = { nx, nz }; best = facing; }
    }
  }
  if (wall) {
    // hanging on the wall: no gravity, W/S go up/down, A/D go sideways along it
    me.v.set(0, 0, 0); me.ground = false; st.fallFrom = me.p.y;
    const f2 = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s2 = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const tx = wall.nz, tz = -wall.nx; // along the wall
    moveAxis('x', tx * s2 * 2 * dt - wall.nx * 0.5 * dt);
    moveAxis('z', tz * s2 * 2 * dt - wall.nz * 0.5 * dt);
    moveAxis('y', f2 * 2.2 * dt);
    st.cur -= (4 + (f2 || s2 ? 8 : 0)) * dt;
    if (keys.Space && !keys._jumped && st.cur > 15) { moveAxis('y', 1.6); st.cur -= 15; keys._jumped = true; }
    if (!keys.Space) keys._jumped = false;
  } else {
  let dx = (-sin * f + cos * s), dz = (-cos * f - sin * s);
  const len = Math.hypot(dx, dz) || 1;
  moveAxis('x', (dx / len) * sp * dt * (f || s ? 1 : 0));
  moveAxis('z', (dz / len) * sp * dt * (f || s ? 1 : 0));
  me.v.y -= 22 * dt;
  if (me.ground && keys.Space) me.v.y = 8;
  me.ground = false;
  moveAxis('y', me.v.y * dt);
  }
  // landing: a long drop injures (lowers max stamina); rest on the ground refills what is left
  if (me.ground) {
    const drop = st.fallFrom - me.p.y;
    if (drop > 6) st.max = Math.max(20, st.max - (drop - 6) * 3);
    st.fallFrom = me.p.y;
    st.cur = Math.min(st.max, st.cur + 25 * dt);
  } else if (!wall && me.p.y > st.fallFrom) st.fallFrom = me.p.y;
  st.cur = Math.max(0, Math.min(st.cur, st.max));
  fill.style.width = st.cur + '%'; lost.style.width = (100 - st.max) + '%';
  injuryBadge.style.right = ((100 - st.max) / 2) + '%'; injuryBadge.style.opacity = st.max < 100 ? 1 : 0;
  cross.classList.toggle('on', !!wall);
  if (me.p.y < -30) { me.p.set(0, 0, 6); st.max = 100; st.cur = 100; }
  cam.position.set(me.p.x, me.p.y + 1.55, me.p.z);
  cam.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  // ---- animation state ----
  anim.t += dt;
  const moving = !wall && (f || s) && me.ground;
  const hanging = !!wall;
  const falling = !wall && !me.ground && me.v.y < -3;
  anim.mode = hanging ? 'climb' : falling ? 'fall' : moving ? 'walk' : 'idle';
  if (moving) anim.gait += dt * (keys.ShiftLeft ? 11 : 8);
  if (hanging && (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD)) anim.climb += dt * 5 * (keys.KeyS ? -1 : 1);
  anim.reach += ((wantGrab && st.cur > 0 ? 1 : 0) - anim.reach) * Math.min(1, dt * 14); // hands lift toward the surface
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    const ph = anim.climb + (i ? Math.PI : 0), sw = anim.gait + (i ? Math.PI : 0);
    // resting: hands low and out front, swinging with the stride
    let hx = side * 0.2, hy = -0.27 + Math.abs(Math.cos(anim.gait)) * 0.02 * (moving ? 1 : 0) + Math.sin(anim.t * 1.8 + i) * 0.008, hz = -0.7 - (moving ? Math.sin(sw) * 0.1 : 0);
    // reaching/climbing: hands up and forward against the wall, alternating
    const cx = side * 0.17, cy = 0.0 + Math.sin(ph) * 0.1 * (hanging ? 1 : 0), cz = -0.8 + (hanging ? Math.cos(ph) * 0.03 : 0);
    hx += (cx - hx) * anim.reach; hy += (cy - hy) * anim.reach; hz += (cz - hz) * anim.reach;
    if (falling) { hx = side * 0.5; hy = 0.22 + Math.sin(anim.t * 14 + i * 2) * 0.05; hz = -0.5; }
    A.set(side * 0.2, -0.46, -0.1); B.set(hx, hy, hz);
    hands[i].set(A, B);
  }
  handCam.aspect = cam.aspect; handCam.updateProjectionMatrix();
  handCam.position.set(0, 0, 0); handCam.rotation.set(0, 0, 0);
  buddy.position.set(me.p.x - 1.6, me.p.y, me.p.z + (hanging ? 0 : 0.0)); buddy.rotation.y = me.yaw;
  poseScout(buddy, anim.mode, anim.t, anim.mode === 'climb' ? anim.climb : anim.gait);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.clearDepth();
  renderer.render(handScene, handCam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__peak = { me, st };
