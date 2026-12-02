// A small tileable grain texture, sampled from three directions (triplanar) so rock and ground get fine detail
// on every slope without needing UVs or any downloaded image.
import * as THREE from 'three';

// 1 = full grain (eight texture reads per pixel), 0 = only the broad painted blotches (two reads): the quality ladder flips this on slow GPUs
export const grainLevel = { value: 1 };
// The 1024 x 1024 painted detail texture is made once, offline (assets/detail.png): broad brush blotches, chunky variation, fine grit and faint stone cracks, all tiling
// seamlessly. It is loaded before the world is built; if it cannot load, the small texture made below is used instead.
let HI = null;
export async function loadDetailTexture() {
  if (new URLSearchParams(location.search).has('lowtex')) return;
  try { const t = await new THREE.TextureLoader().loadAsync(new URL('./assets/detail.png', import.meta.url).href); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; HI = t; }
  catch (e) { console.warn('detail texture failed to load, using the small one', e); }
}
export function makeDetailTexture(size = 256) {
  if (HI) return HI;
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d'), img = g.createImageData(size, size);
  let s = 90210; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const oct = [[8, 0.5], [16, 0.28], [32, 0.14], [64, 0.08]];
  const grids = oct.map(([n]) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; });
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0;
    for (let k = 0; k < oct.length; k++) {
      const n = oct[k][0], fx = (x / size) * n, fy = (y / size) * n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0), a = grids[k];
      const at = (i, j) => a[((j % n + n) % n) * n + ((i % n + n) % n)];
      v += oct[k][1] * ((at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty);
    }
    const c = Math.max(0, Math.min(255, Math.round(v * 255))), o = (y * size + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = c; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

// Adds triplanar grain to a Lambert material: one coarse and one fine sample, fading out with distance.
export function addGrain(material, tex, strength = 1, flat = false) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: tex }; sh.uniforms.grain = { value: strength }; sh.uniforms.grainLevel = grainLevel;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNor = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNor;\nuniform sampler2D detailMap;\nuniform float grain;\nuniform float grainLevel;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float fade = 1.0 - smoothstep(35.0, 120.0, length(vViewPosition)), m = 1.0;
        if (grainLevel > 0.5 && fade > 0.01) {
          vec3 gn = ${flat ? 'normalize(cross(dFdx(vWPos), dFdy(vWPos)))' : 'normalize(vWNor)'};
          vec3 w = pow(abs(gn), vec3(4.0)); w /= (w.x + w.y + w.z);
          float a = texture2D(detailMap, vWPos.zy * 0.085).r * w.x + texture2D(detailMap, vWPos.xz * 0.085).r * w.y + texture2D(detailMap, vWPos.xy * 0.085).r * w.z;
          float b = texture2D(detailMap, vWPos.zy * 0.55).r * w.x + texture2D(detailMap, vWPos.xz * 0.55).r * w.y + texture2D(detailMap, vWPos.xy * 0.55).r * w.z;
          m = (0.62 + 0.9 * a) * (0.8 + 0.4 * b);
        }
        // broad painted blotches: patches of the surface a little lighter or darker, as if laid in with a wide brush
        float mot = texture2D(detailMap, vWPos.xz * 0.011 + vWPos.y * 0.006).r, mot2 = texture2D(detailMap, vWPos.xz * 0.037 - vWPos.y * 0.02).r;
        float farFade = 1.0 - smoothstep(70.0, 260.0, length(vViewPosition));
        diffuseColor.rgb *= mix(1.0, (0.80 + 0.46 * mot) * (0.92 + 0.16 * mot2), grain * farFade);
        diffuseColor.rgb *= mix(1.0, m, grain * fade);
      }`);
  };
  material.customProgramCacheKey = () => 'grain';
  return material;
}
