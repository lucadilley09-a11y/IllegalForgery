// PEAK, restart: a gray baseplate and a walking camera. Nothing else yet.
import * as THREE from 'three';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c4d4);
scene.fog = new THREE.Fog(0xa9c4d4, 60, 200);
const cam = new THREE.PerspectiveCamera(75, 1, 0.1, 400);
scene.add(new THREE.HemisphereLight(0xdfe8ee, 0x6d6a66, 1.2));
const sun = new THREE.DirectionalLight(0xffe6c0, 1.8); sun.position.set(-26, 50, 34); scene.add(sun);

// Baseplate: 200 m square, mid gray, lightly mottled, with a faint 4 m grid.
{
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#8d9094'; g.fillRect(0, 0, 512, 512);
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 260; i++) {
    const v = 120 + Math.floor(rnd() * 40);
    g.fillStyle = `rgba(${v},${v + 2},${v + 6},${0.05 + rnd() * 0.09})`;
    g.beginPath(); g.ellipse(rnd() * 512, rnd() * 512, 10 + rnd() * 60, 8 + rnd() * 40, rnd() * 3, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(40,44,50,0.28)'; g.lineWidth = 2; g.strokeRect(1, 1, 510, 510);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(50, 50);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ map: tex }));
  plate.rotation.x = -Math.PI / 2; scene.add(plate);
}

const me = { x: 0, z: 6, yaw: 0, pitch: 0 }, keys = {};
addEventListener('keydown', (e) => { keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('click', () => canvas.requestPointerLock?.());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  me.yaw -= e.movementX * 0.0025;
  me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * 0.0025));
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const sp = (keys.ShiftLeft ? 8 : 5) * dt, sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
  me.x = Math.max(-99, Math.min(99, me.x + (-sin * f + cos * s) * sp));
  me.z = Math.max(-99, Math.min(99, me.z + (-cos * f - sin * s) * sp));
  cam.position.set(me.x, 1.65, me.z);
  cam.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  renderer.render(scene, cam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
