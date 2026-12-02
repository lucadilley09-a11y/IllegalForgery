// The toon look: every lit surface uses one shared 3-band colour ramp (a warm lit tone, a mid tone, a cool blue-violet shadow tone)
// with soft edges between the bands. Shadows are tinted, never black. Specular is absent.
import * as THREE from 'three';

let ramp = null;
export function toonRamp() {
  if (ramp) return ramp;
  const W = 256, data = new Uint8Array(W * 4), lit = [255, 247, 232], mid = [214, 218, 240], shade = [138, 150, 212], sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < W; i++) {
    const x = i / (W - 1), a = sm(0.40, 0.50, x), b = sm(0.58, 0.68, x);               // two soft steps: shadow -> mid -> lit
    for (let k = 0; k < 3; k++) data[i * 4 + k] = shade[k] + (mid[k] - shade[k]) * a + (lit[k] - mid[k]) * b; data[i * 4 + 3] = 255;
  }
  ramp = new THREE.DataTexture(data, W, 1, THREE.RGBAFormat); ramp.colorSpace = THREE.SRGBColorSpace; ramp.minFilter = ramp.magFilter = THREE.LinearFilter; ramp.needsUpdate = true; return ramp;
}
export const toonMat = (params = {}) => new THREE.MeshToonMaterial({ gradientMap: toonRamp(), ...params });
