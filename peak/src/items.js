// Every item: a model, a description, a weight and an effect that really changes the game. Icons are rendered from the models.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const mat = (c, o = {}) => toonMat({ color: c, flatShading: true, ...o });
const mesh = (geo, c, x = 0, y = 0, z = 0, o) => { const m = new THREE.Mesh(geo, mat(c, o)); m.position.set(x, y, z); return m; };
const G = (...c) => { const g = new THREE.Group(); g.add(...c); return g; };
const sph = (r, s = 8) => new THREE.SphereGeometry(r, s, Math.max(5, s - 2));
const cyl = (r, h, s = 10) => new THREE.CylinderGeometry(r, r, h, s);

export const ITEMS = {
  trailberry: { name: 'Trailberry', weight: 0.3, kind: 'food', hunger: 12, cook: true, useTime: 0.8, desc: 'Sweet and common. Cooking makes it twice as filling.',
    model: () => G(...[[0, 0, 0], [0.09, 0.02, 0.05], [-0.07, 0.03, 0.06], [0.02, 0.07, -0.05]].map(([x, y, z]) => mesh(sph(0.07), 0xd23a52, x, y + 0.07, z))) },
  sourberry: { name: 'Sourberry', weight: 0.3, kind: 'food', hunger: 6, poison: 7, cook: true, cookRemovesPoison: true, useTime: 0.8, desc: 'Looks tempting. Raw, it poisons you. Cooked, it is safe.',
    model: () => G(...[[0, 0, 0], [0.09, 0.02, 0.05], [-0.07, 0.03, 0.06]].map(([x, y, z]) => mesh(sph(0.075), 0x5a4ac2, x, y + 0.07, z))) },
  sunfruit: { name: 'Sunfruit', weight: 0.8, kind: 'food', hunger: 22, cook: true, useTime: 1.1, desc: 'A heavy, juicy fruit. One of the best raw foods.',
    model: () => G(mesh(sph(0.16, 10), 0xf29a2e, 0, 0.16, 0), mesh(new THREE.ConeGeometry(0.05, 0.12, 4), 0x3f8a3a, 0.02, 0.34, 0, {})) },
  glowcap: { name: 'Glowcap', weight: 0.3, kind: 'food', hunger: 8, reserve: 8, cook: true, useTime: 0.7, desc: 'A mushroom that gives a little extra stamina when eaten.',
    model: () => G(mesh(cyl(0.035, 0.16, 6), 0xeadfc6, 0, 0.08), mesh(new THREE.SphereGeometry(0.12, 9, 6, 0, 6.283, 0, 1.4), 0x5aa8d8, 0, 0.17)) },
  marshmallow: { name: 'Marshmallow', weight: 0.2, kind: 'food', hunger: 10, reserve: 4, cook: true, useTime: 0.6, desc: 'Fluffy. Toast it over a fire for a real boost.',
    model: () => G(mesh(cyl(0.07, 0.14, 10), 0xf6f1ea, 0, 0.07), mesh(cyl(0.01, 0.35, 5), 0x8a6a46, 0, 0.12)) },
  hotdog: { name: 'Hot Dog', weight: 0.3, kind: 'food', hunger: 16, reserve: 3, cook: true, useTime: 0.9, desc: 'On a stick, ready for the fire. Better hot.',
    model: () => { const m = mesh(cyl(0.05, 0.3, 10), 0xc8663a, 0, 0.1); m.rotation.z = Math.PI / 2; return G(m, mesh(cyl(0.01, 0.4, 5), 0x8a6a46, 0, 0.1)); } },
  sparkdrink: { name: 'Spark Drink', weight: 0.6, kind: 'drink', reserve: 50, drowsy: 28, useTime: 1.0, desc: 'Reserve stamina on demand, then a drowsy crash.',
    model: () => G(mesh(cyl(0.07, 0.24, 12), 0x39c6d6, 0, 0.12), mesh(cyl(0.072, 0.06, 12), 0xf0f4f6, 0, 0.12), mesh(cyl(0.05, 0.02, 12), 0xcfd6da, 0, 0.25)) },
  bandage: { name: 'Bandage', weight: 0.2, kind: 'heal', injury: 35, useTime: 1.4, desc: 'Mends injury. Falls leave marks only this removes.',
    model: () => G(mesh(cyl(0.1, 0.1, 14), 0xf1ece0, 0, 0.05).rotateX(Math.PI / 2), mesh(new THREE.BoxGeometry(0.2, 0.03, 0.03), 0xd23a3a, 0, 0.1, 0.0)) },
  medkit: { name: 'First Aid Kit', weight: 1.4, kind: 'heal', injury: 65, curePoison: true, useTime: 2.2, desc: 'Heals badly hurt scouts and clears poison.',
    model: () => G(mesh(new THREE.BoxGeometry(0.34, 0.22, 0.14), 0xc9372c, 0, 0.11), mesh(new THREE.BoxGeometry(0.1, 0.03, 0.15), 0xf4f1ea, 0, 0.12), mesh(new THREE.BoxGeometry(0.03, 0.1, 0.15), 0xf4f1ea, 0, 0.12)) },
  antidote: { name: 'Antidote', weight: 0.3, kind: 'heal', curePoison: true, useTime: 1.0, desc: 'Cures poison at once.',
    model: () => G(mesh(cyl(0.05, 0.2, 8), 0x5fe09a, 0, 0.1, 0, { transparent: true, opacity: 0.9 }), mesh(cyl(0.035, 0.07, 8), 0x7a5a3a, 0, 0.23)) },
  warmstone: { name: 'Warm Stone', weight: 1.0, kind: 'heal', cold: 60, uses: 3, useTime: 0.8, desc: 'Holds heat for a while. Wipes cold from the bar. Three uses.',
    model: () => G(mesh(sph(0.1), 0xe4772e)) },
  rope: { name: 'Rope Spool', weight: 2, kind: 'rope', length: 12.5, useTime: 0, desc: 'Fix it to the wall you are looking at and the rope drops 12 m below it.',
    model: () => G(mesh(new THREE.TorusGeometry(0.13, 0.06, 7, 14), 0xc9a066, 0, 0.14, 0).rotateX(Math.PI / 2), mesh(new THREE.TorusGeometry(0.1, 0.05, 7, 14), 0xb88d52, 0, 0.2, 0).rotateX(Math.PI / 2)) },
  piton: { name: 'Piton', weight: 0.5, kind: 'piton', uses: 3, useTime: 0, desc: 'Hammer one into a wall. Hang from it and your stamina comes back.',
    model: () => G(mesh(new THREE.TorusGeometry(0.05, 0.015, 5, 10), 0xaeb6bd, 0, 0.3, 0), mesh(new THREE.ConeGeometry(0.025, 0.3, 5), 0xaeb6bd, 0, 0.13).rotateX(Math.PI)) },
  flare: { name: 'Summit Flare', weight: 0.8, kind: 'flare', useTime: 0, desc: 'Light it at the summit beacon to call for rescue. Burns bright when lit.',
    model: () => G(mesh(cyl(0.035, 0.34, 7), 0xd9362b, 0, 0.17), mesh(cyl(0.04, 0.06, 7), 0x2a2a2a, 0, 0.02)) },
  backpack: { name: 'Backpack', weight: 1, kind: 'pack', useTime: 0.5, desc: 'Four more slots. Wear it with its slot key.',
    model: () => G(mesh(new THREE.BoxGeometry(0.36, 0.46, 0.2), 0x3f7a4c, 0, 0.25), mesh(new THREE.BoxGeometry(0.28, 0.2, 0.08), 0x2f5c3a, 0, 0.16, 0.14), mesh(new THREE.BoxGeometry(0.4, 0.06, 0.24), 0x2f5c3a, 0, 0.5)) },
};
ITEMS.warmstone.model = () => { const m = mesh(new THREE.IcosahedronGeometry(0.14, 0), 0xe4772e, 0, 0.12); m.scale.set(1.2, 0.8, 1); return G(m, mesh(new THREE.IcosahedronGeometry(0.06, 0), 0xffc27a, 0.03, 0.2, 0.05)); };

const COOKED = [new THREE.Color(1, 1, 1), new THREE.Color(0.78, 0.5, 0.28), new THREE.Color(0.55, 0.32, 0.2), new THREE.Color(0.14, 0.1, 0.09)];
// The Blender-made item models (assets/items.glb). Each item is a node named after its id; if the file cannot load, the plain built-in shapes below are used instead.
const BLENDER = {}, toonCache = new Map();
export async function loadItemModels() {
  try { const g = await new GLTFLoader().loadAsync(new URL('./assets/items.glb', import.meta.url).href); g.scene.updateMatrixWorld(true); for (const id of Object.keys(ITEMS)) { const n = g.scene.getObjectByName(id); if (n) BLENDER[id] = n; } }
  catch (e) { console.warn('item models failed to load, using the built-in shapes', e); }
}
function fromBlender(id) {
  const g = BLENDER[id].clone(true);
  g.traverse((o) => { if (!o.isMesh) return; const m = o.material, k = m.color.getHex() + '|' + m.opacity; let t = toonCache.get(k);
    if (!t) { t = toonMat({ color: m.color.clone(), transparent: m.opacity < 0.999 || m.transparent, opacity: m.opacity }); toonCache.set(k, t); }
    o.material = t.clone(); o.castShadow = true; });
  return g;
}
export function buildItemModel(id, cooked = 0) {
  const g = BLENDER[id] ? fromBlender(id) : ITEMS[id].model();
  if (cooked > 0) g.traverse((o) => { if (o.isMesh) o.material.color.multiply(COOKED[Math.min(3, cooked)]); });
  g.userData.id = id;
  return g;
}

// The glowing outline shown around the item you are looking at (like the backpack in the reference): a slightly larger copy of each part drawn inside-out in a hot
// yellow-orange. Hidden until the item is targeted.
const HULL = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.45, 0.35), side: THREE.BackSide, fog: false });
export function addHull(group) {
  const parts = []; group.traverse((o) => { if (o.isMesh) parts.push(o); }); const hulls = [];
  for (const o of parts) { const h = new THREE.Mesh(o.geometry, HULL); h.position.copy(o.position); h.quaternion.copy(o.quaternion); h.scale.copy(o.scale).multiplyScalar(1.16); h.visible = false; h.renderOrder = -1; o.parent.add(h); hulls.push(h); }
  return hulls;
}
export const makeItem = (id) => ({ id, uses: ITEMS[id].uses || 1, cooked: 0 });
export const itemName = (inst) => { const d = ITEMS[inst.id]; return (inst.cooked === 1 ? 'Cooked ' : inst.cooked === 2 ? 'Overdone ' : inst.cooked >= 3 ? 'Charred ' : '') + d.name; };

// Renders each item once into a small image for the inventory.
export function renderIcons(size = 96) {
  const out = {};
  try {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setSize(size, size); r.setPixelRatio(1);
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.05, 10);
    sc.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.5)); const d = new THREE.DirectionalLight(0xfff0d8, 2.2); d.position.set(1.5, 2.5, 2); sc.add(d);
    const box = new THREE.Box3(), ctr = new THREE.Vector3(), sz = new THREE.Vector3();
    for (const id of Object.keys(ITEMS)) {
      const m = buildItemModel(id); m.rotation.set(0.35, -0.7, 0); sc.add(m);
      box.setFromObject(m); box.getCenter(ctr); box.getSize(sz);
      const dist = Math.max(sz.x, sz.y, sz.z) * 2.6 + 0.2;
      cam.position.set(ctr.x, ctr.y + sz.y * 0.1, ctr.z + dist); cam.lookAt(ctr);
      r.setClearColor(0x000000, 0); r.render(sc, cam); out[id] = r.domElement.toDataURL('image/png'); sc.remove(m);
    }
    r.dispose();
  } catch (e) { console.warn('icons failed', e); }
  return out;
}

export class Inventory {
  constructor() { this.slots = [null, null, null]; this.pack = [null, null, null, null]; this.backpack = false; this.sel = 0; }
  held() { return this.sel >= 0 ? this.slots[this.sel] || null : null; }
  select(i) { this.sel = this.sel === i ? -1 : i; } // press the same number again to put the item away
  add(inst) {
    for (let i = 0; i < 3; i++) if (!this.slots[i]) { this.slots[i] = inst; if (this.sel < 0 || !this.slots[this.sel]) this.sel = i; return true; }
    if (this.backpack) for (let i = 0; i < 4; i++) if (!this.pack[i]) { this.pack[i] = inst; return true; }
    return false;
  }
  removeHeld() { if (this.sel < 0) return null; const h = this.slots[this.sel]; this.slots[this.sel] = null; return h; }
  swapWithPack(i) { if (!this.backpack || this.sel < 0) return; const t = this.slots[this.sel]; this.slots[this.sel] = this.pack[i]; this.pack[i] = t; }
  swapSlots(a, b) { const t = this.slots[a]; this.slots[a] = this.slots[b]; this.slots[b] = t; }
  weight() { let w = this.backpack ? 1 : 0; for (const s of [...this.slots, ...this.pack]) if (s) w += ITEMS[s.id].weight * (s.id === 'warmstone' ? 1 : 1); return w; }
}

// How each item is held: always in BOTH hands, one palm on each side of it. w = half the item's width (so the hands sit just outside it), y = how far the
// model's origin sits below the point between the hands (about its centre height), rx tips it toward you, ry turns it.
export const HOLD = {
  _: { w: 0.08, y: -0.1, rx: 0.3, ry: -0.3, scale: 0.9 },
  trailberry: { w: 0.15, y: -0.1, rx: 0.3, ry: -0.3, scale: 1.1 }, sourberry: { w: 0.15, y: -0.1, rx: 0.3, ry: -0.3, scale: 1.1 }, sunfruit: { w: 0.15, y: -0.15, rx: 0.15, ry: 0, scale: 0.95 },
  glowcap: { w: 0.13, y: -0.13, rx: 0.3, ry: 0, scale: 1.1 }, marshmallow: { w: 0.07, y: -0.1, rx: 0.4, ry: 0, scale: 1 }, hotdog: { w: 0.07, y: -0.1, rx: 0.4, ry: 0, scale: 1 }, sparkdrink: { w: 0.07, y: -0.12, rx: 0.2, ry: 0.4, scale: 1 },
  bandage: { w: 0.11, y: -0.06, rx: 0.35, ry: 0, scale: 1.1 }, antidote: { w: 0.05, y: -0.1, rx: 0.25, ry: 0.4, scale: 1 }, warmstone: { w: 0.17, y: -0.12, rx: 0.1, ry: 0, scale: 1 },
  piton: { w: 0.07, y: -0.17, rx: 0.5, ry: 0, scale: 1.2 }, flare: { w: 0.04, y: -0.17, rx: 0.5, ry: 0, scale: 1 },
  rope: { w: 0.15, y: -0.14, rx: 0.35, ry: 0, scale: 0.8 }, medkit: { w: 0.13, y: -0.08, rx: 0.4, ry: 0, scale: 0.72 }, backpack: { w: 0.11, y: -0.14, rx: 0.25, ry: 0, scale: 0.55 },
};
