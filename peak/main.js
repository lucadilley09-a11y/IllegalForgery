// PEAK AI, step 0: a baseplate, a tower to climb later, and a first-person body to walk and jump with.
import * as THREE from 'three';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ad0ea);
scene.fog = new THREE.Fog(0x9ad0ea, 40, 140);
const cam = new THREE.PerspectiveCamera(75, 1, 0.1, 300);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a70, 1.5));
const sun = new THREE.DirectionalLight(0xfff2d0, 1.6); sun.position.set(30, 60, 20); scene.add(sun);

const lam = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const solids = []; // axis-aligned boxes: { min, max }
function box(w, h, d, x, y, z, color) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(color));
  m.position.set(x, y, z); scene.add(m);
  solids.push({ min: new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2), max: new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2) });
}
box(200, 1, 200, 0, -0.5, 0, 0x9a9a9a);          // the gray baseplate
box(24, 40, 2, 0, 20, -14, 0x6c6c6c);             // the wall to climb

const R = 0.35, H = 1.7;
const me = { p: new THREE.Vector3(0, 0, 6), v: new THREE.Vector3(), yaw: 0, pitch: 0, ground: false };
const keys = {};
let grab = false;
const st = { cur: 100, max: 100, fallFrom: 0 };
const fill = document.getElementById('fill'), bar = document.getElementById('bar');
const lost = document.createElement('div');
lost.style.cssText = 'position:absolute;right:0;top:0;height:100%;background:#7a2a2a;';
bar.style.position = 'relative'; bar.appendChild(lost);
addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement === canvas) grab = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) grab = false; });
addEventListener('keydown', (e) => { keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('click', () => canvas.requestPointerLock?.());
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
  if (me.p.y < -30) { me.p.set(0, 0, 6); st.max = 100; st.cur = 100; }
  cam.position.set(me.p.x, me.p.y + 1.55, me.p.z);
  cam.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  renderer.render(scene, cam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__peak = { me, st };
