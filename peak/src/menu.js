// The main menu is a signpost standing in the scene: hand-painted wooden arrow signs you point at and click.
// Hovered signs turn yellow; the title, the countdown tag and the note are drawn over the 3D view.
import * as THREE from 'three';
import { mulberry32 } from './rng.js';

function signTexture(label, { w = 512, h = 128, hot = false, icons = 0, seed = 1 } = {}) {
  const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const g = cv.getContext('2d'); g.scale(2, 2); const rnd = mulberry32(seed * 77 + label.length);
  const tip = h * 0.42, base = hot ? '#f4c52c' : '#c8a375', dark = hot ? '#d19a14' : '#a47f55';
  const path = () => { g.beginPath(); g.moveTo(10, 14); g.lineTo(w - tip, 8); g.lineTo(w - 8, h / 2); g.lineTo(w - tip, h - 12); g.lineTo(12, h - 8); g.closePath(); };
  path(); g.fillStyle = base; g.fill();
  g.save(); path(); g.clip();                                        // wood grain
  for (let i = 0; i < 38; i++) { g.strokeStyle = `rgba(${hot ? '150,100,10' : '110,80,45'},${0.07 + rnd() * 0.1})`; g.lineWidth = 1 + rnd() * 2.5; g.beginPath(); const y = rnd() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 14, w * 0.6, y + (rnd() - 0.5) * 14, w, y + (rnd() - 0.5) * 8); g.stroke(); }
  g.fillStyle = dark; g.globalAlpha = 0.25; g.fillRect(0, h * 0.78, w, h); g.globalAlpha = 1; g.restore();
  path(); g.lineWidth = 7; g.strokeStyle = '#3a2a16'; g.lineJoin = 'round'; g.stroke();
  g.fillStyle = '#3a2a16'; g.font = `400 ${hot ? 48 : 52}px 'Darumadrop One', sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
  let x = 32; for (const ch of label) { g.save(); g.translate(x, h / 2 + 3 + (rnd() - 0.5) * 4); g.rotate((rnd() - 0.5) * 0.07); g.fillText(ch, 0, 0); g.restore(); x += g.measureText(ch).width + 1.5; }
  for (let i = 0; i < icons; i++) { const ix = w - tip - 26 - (icons - 1 - i) * 28, iy = h / 2; g.strokeStyle = '#3a2a16'; g.fillStyle = '#3a2a16'; g.lineWidth = 3.4; g.lineCap = 'round'; // little hikers
    g.beginPath(); g.arc(ix, iy - 20, 5, 0, 7); g.fill(); g.beginPath(); g.moveTo(ix, iy - 14); g.lineTo(ix, iy + 6); g.moveTo(ix, iy - 8); g.lineTo(ix + 8, iy + 2); g.moveTo(ix, iy + 6); g.lineTo(ix - 6, iy + 19); g.moveTo(ix, iy + 6); g.lineTo(ix + 7, iy + 19); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Menu {
  constructor(game, items) {
    this.g = game; this.group = new THREE.Group(); this.signs = []; this.hover = null; this.mouse = new THREE.Vector2(9, 9); this.ray = new THREE.Raycaster(); this.t = 0; this.items = items;
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a6a42, flatShading: true });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.3, 8), wood); post.position.y = 1.55; this.group.add(post);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 5), wood); top.position.y = 3.22; this.group.add(top);
    let y = 2.45; const rnd = mulberry32(5);       // the whole stack stays well above the ground, even the last sign
    items.forEach((it, i) => {
      const w = it.big ? 1.6 : 1.16 - i * 0.03, h = w * 0.25, tex = signTexture(it.label, { hot: !!it.big, icons: it.icons || 0, seed: i }), texHot = signTexture(it.label, { hot: true, icons: it.icons || 0, seed: i });
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, fog: false });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); const dir = i % 2 ? -1 : 1;
      m.position.set(w * 0.5 - 0.03, y, 0.088 * (i % 2 ? -1 : 1));       // the sign's end overlaps the post and sits flush against it m.rotation.z = (rnd() - 0.5) * 0.08 + (it.big ? 0.02 : 0);
      m.userData = { it, tex, texHot, mat, baseScale: 1, w, h }; this.group.add(m); this.signs.push(m); const nail = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), new THREE.MeshLambertMaterial({ color: 0x2a2018 })); nail.position.set(0.02, y, 0.1 * (i % 2 ? -1 : 1)); this.group.add(nail); y -= it.big ? 0.43 : 0.37;
    });
    addEventListener('mousemove', this._move = (e) => { this.mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); });
    addEventListener('click', this._click = () => { if (this.active && this.hover) { this.g.audio.init(); this.g.audio.uiClick(); this.hover.userData.it.go(); } });
    this.active = false; this.group.visible = false; game.scene.add(this.group);
  }
  place(cam, base) { // stand the post in front of the camera, slightly left
    const f = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), cam.yaw), r = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), cam.yaw);
    this.group.position.copy(base).addScaledVector(f, 4.3).addScaledVector(r, -1.55); this.group.position.y = this.g.world.terrain.heightAt(this.group.position.x, this.group.position.z) + 0.02;
    this.group.rotation.y = cam.yaw + 0.14;
  }
  show(on) {
    this.active = on; this.group.visible = on; if (!on) this._set(null);
    // loose items and luggage near the post would show through between the signs: tuck them away while the menu is up
    const gp = this.group.position, near = (o) => Math.hypot(o.x - gp.x, o.z - gp.z) < 4.2;
    for (const it of this.g.world.items) it.hidden = on && near(it);
    for (const cr of this.g.world.crates) cr.hidden = on && near(cr);
  }
  _set(s) { if (s === this.hover) return; if (this.hover) { const d = this.hover.userData; d.mat.map = d.it.big ? d.texHot : d.tex; d.mat.needsUpdate = true; this.hover.scale.setScalar(1); }
    this.hover = s; document.body.style.cursor = s ? 'pointer' : ''; if (s) { const d = s.userData; d.mat.map = d.texHot; d.mat.needsUpdate = true; s.scale.setScalar(1.06); this.g.audio.ctx && this.g.audio._tone?.(700, 0.04, 0.03, 'square'); } }
  update(dt, cam) {
    if (!this.active) return; this.t += dt; this.ray.setFromCamera(this.mouse, cam);
    const hit = this.ray.intersectObjects(this.signs, false)[0]; this._set(hit ? hit.object : null);
    this.signs.forEach((s, i) => { s.rotation.z += (Math.sin(this.t * 0.8 + i) * 0.0008); });
  }
}
