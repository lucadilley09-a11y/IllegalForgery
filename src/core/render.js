// Rendering helpers any three.js game can reuse: fewer draw calls, and the thin black outline look.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Meshes under an object with userData.noMerge = true are left alone (things that move, hide or change colour).
export function underNoMerge(o) {
  for (let p = o; p; p = p.parent) if (p.userData && p.userData.noMerge) return true;
  return false;
}

// Glue every static piece that shares a material into one mesh. A room of a few hundred small boxes
// costs a few hundred draw calls; merged it costs a handful. Call once after building the level.
export function mergeScene(scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  scene.traverse((o) => {
    if (!o.isMesh || underNoMerge(o)) return;
    const k = o.material.uuid;
    if (!groups.has(k)) groups.set(k, { mat: o.material, list: [] });
    groups.get(k).list.push(o);
  });
  for (const { mat, list } of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      return g;
    });
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    list.forEach((m) => { m.removeFromParent(); });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.renderOrder = mat.transparent ? 1 : 0;
    scene.add(mesh);
  }
}

export function makeOutlineMaterial(color = 0x0b0810) {
  return new THREE.LineBasicMaterial({ color });
}

// A thin line along every hard edge of the static world, drawn as one batch (a single draw call).
export function outlineScene(scene, material) {
  const parts = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh || !o.material || underNoMerge(o) || o.material.transparent || o.material.blending === THREE.AdditiveBlending) return;
    if (o.material.isMeshBasicMaterial) return; // lights and signs
    const e = new THREE.EdgesGeometry(o.geometry, 35);
    e.applyMatrix4(o.matrixWorld);
    parts.push(e);
  });
  if (!parts.length) return;
  const geo = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  if (!geo) return;
  const lines = new THREE.LineSegments(geo, material);
  lines.frustumCulled = false;
  scene.add(lines);
}

// Outline for a moving character: each big part gets a line set that is shared by geometry.
const edgeCache = new Map();
export function outlineChar(root, material) {
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && !o.material.transparent) meshes.push(o); });
  for (const o of meshes) {
    o.geometry.computeBoundingBox();
    const sz = o.geometry.boundingBox.getSize(new THREE.Vector3());
    if (Math.max(sz.x, sz.y, sz.z) < 0.42 || Math.min(sz.x, sz.y, sz.z) < 0.04) continue; // small bits and flat decals stay clean
    let e = edgeCache.get(o.geometry.uuid);
    if (!e) { e = new THREE.EdgesGeometry(o.geometry, 35); edgeCache.set(o.geometry.uuid, e); }
    const l = new THREE.LineSegments(e, material);
    l.userData.shared = true;
    o.add(l);
  }
}
