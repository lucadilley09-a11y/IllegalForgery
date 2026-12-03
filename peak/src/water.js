// The sea. Colour follows how deep the water is over the sand (a baked depth map of the real terrain): pale turquoise over the shallows, clear teal, then deep blue. White foam
// breathes in and out along the shore, a second thin streak of foam runs just beyond it, light lines and sparkles drift over the surface. All painted, no reflections.
import * as THREE from 'three';
import { CFG } from './config.js';

const X0 = -560, X1 = 560, Z0 = -900, Z1 = 200, RES = 2, MAXD = 8;

export function makeSea(terrain) {
  const w = (X1 - X0) / RES, h = (Z1 - Z0) / RES, data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const z = Z0 + (j + 0.5) * RES;
    for (let i = 0; i < w; i++) {
      const x = X0 + (i + 0.5) * RES; let y;
      if (z <= 36) y = terrain.heightAt(x, z); else y = terrain.heightAt(x, 36) - (z - 36) * 0.12;         // past the end of the terrain the seabed keeps falling away
      data[j * w + i] = Math.max(0, Math.min(255, Math.round((CFG.seaLevel - y) / MAXD * 255)));
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uDepth: { value: tex }, uRect: { value: new THREE.Vector4(X0, Z0, X1 - X0, Z1 - Z0) },
    uShallow: { value: new THREE.Color(0x86d9cf) }, uMid: { value: new THREE.Color(0x3fa6bd) }, uDeep: { value: new THREE.Color(0x2b74a2) }, uFoam: { value: new THREE.Color(0xf4fbf6) }, uSun: { value: new THREE.Color(0xfff2c8) },
  }]);
  const mat = new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uDepth; uniform vec4 uRect; uniform vec3 uShallow, uMid, uDeep, uFoam, uSun; varying vec3 vW;
      #include <fog_pars_fragment>
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec2 p = vW.xz, uv = (p - uRect.xy) / uRect.zw; float d = ${MAXD.toFixed(1)};
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) d = texture2D(uDepth, uv).r * ${MAXD.toFixed(1)};
        float w1 = noise(p * 0.32 + vec2(uTime * 0.10, uTime * 0.06)), w2 = noise(p * 0.9 - vec2(uTime * 0.08, -uTime * 0.12));
        float dd = d + (w1 * 0.6 + w2 * 0.4 - 0.5) * 0.7;
        vec3 col = mix(uShallow, uMid, smoothstep(0.05, 2.0, dd)); col = mix(col, uDeep, smoothstep(1.8, 6.5, dd));
        // soft bands of light and shade drifting over the water, and thin bright caustic lines in the shallows
        col *= 0.93 + 0.14 * noise(p * 0.18 + uTime * 0.03);
        float cl = abs(noise(p * 1.15 + vec2(uTime * 0.18, -uTime * 0.13)) - 0.5); col += uSun * 0.2 * (1.0 - smoothstep(0.0, 0.04, cl)) * (1.0 - smoothstep(1.4, 4.2, dd));
        float sp = noise(p * 3.1 + vec2(uTime * 0.55, uTime * 0.3)) * noise(p * 2.3 - vec2(uTime * 0.35, uTime * 0.5)); col += uSun * 0.4 * smoothstep(0.43, 0.5, sp) * (1.0 - smoothstep(20.0, 90.0, length(vW - cameraPosition)));
        // surf: the edge breathes in and out; a second streak rolls in behind it
        float edge = 0.3 + 0.22 * sin(uTime * 0.9 + p.x * 0.23 + w1 * 6.0);
        float foam = 1.0 - smoothstep(edge - 0.04, edge + 0.14, dd);
        float streak = 1.0 - smoothstep(0.0, 0.07, abs(dd - (1.1 + 0.4 * sin(uTime * 0.7 + p.x * 0.17 + w2 * 4.0)))); streak *= 0.7 * (0.6 + 0.4 * noise(p * 1.7 + uTime * 0.2));
        float ft = clamp(foam + streak, 0.0, 1.0) * (0.78 + 0.22 * noise(p * 2.4 + uTime * 0.1));
        col = mix(col, uFoam, ft);
        float a = max(mix(0.42, 0.94, smoothstep(0.0, 2.4, dd)), ft);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6000, 7000, 1, 1), mat); m.rotation.x = -Math.PI / 2; m.position.set(0, CFG.seaLevel, 0); m.renderOrder = 2;
  return m;
}

// Lava: a thick, slow, molten surface. A dark red crust with bright yellow-orange channels flowing through it and a few pulses of brighter glow; the colours go above 1 so
// the glow blooms. One shared material for every pool (it uses world position, so each pool shows a different part of the pattern).
export function makeLavaMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } }, fog: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `uniform float uTime; varying vec3 vW;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }
      void main(){
        vec2 p = vW.xz * 0.55; float t = uTime * 0.06;
        vec2 q = vec2(fbm(p + vec2(t, 0.0)), fbm(p + vec2(0.0, -t) + 4.0));
        float n = fbm(p + q * 1.6 + vec2(t * 0.7, t * 0.4));
        float crack = 1.0 - smoothstep(0.0, 0.07, abs(n - 0.5));               // thin bright channels where the crust has split
        float crust = smoothstep(0.38, 0.62, fbm(p * 1.7 - q * 1.2 + 11.0));    // darker, cooler skin that drifts over the top
        vec3 base = mix(vec3(0.95, 0.20, 0.04), vec3(0.55, 0.07, 0.02), crust);
        vec3 col = base + vec3(1.0, 0.62, 0.12) * crack * (1.3 + 0.5 * sin(uTime * 1.3 + n * 9.0)) + vec3(0.9, 0.35, 0.05) * smoothstep(0.55, 0.9, n) * 0.5;
        col *= 1.9;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// Gloom water: a still, dark swamp surface. Murky green-black with drifting green duckweed, slow ripples and a faint violet sheen where the sky shows in it. Uses the scene fog, so the purple haze swallows it.
export function makeSwampMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]), fog: true, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; varying vec3 vW;
      #include <fog_pars_fragment>
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec2 p = vW.xz; float t = uTime;
        float rip = noise(p * 0.7 + vec2(t * 0.05, -t * 0.04)) * 0.6 + noise(p * 1.9 - vec2(t * 0.07, t * 0.03)) * 0.4;
        vec3 col = mix(vec3(0.075, 0.13, 0.12), vec3(0.13, 0.19, 0.17), rip);
        float weed = smoothstep(0.58, 0.72, noise(p * 0.55 + 3.0 + vec2(t * 0.01, 0.0)) * 0.7 + noise(p * 2.3) * 0.3);       // duckweed drifting in patches
        col = mix(col, vec3(0.24, 0.38, 0.16), weed * 0.85);
        float sheen = pow(noise(p * 0.35 + vec2(-t * 0.03, t * 0.02)), 3.0); col += vec3(0.20, 0.12, 0.30) * sheen * (1.0 - weed);          // violet sky in the still parts
        float glint = smoothstep(0.66, 0.7, noise(p * 4.0 + vec2(t * 0.25, t * 0.2))) * 0.12; col += vec3(0.7, 0.6, 0.9) * glint * (1.0 - weed);
        gl_FragColor = vec4(col, 0.93);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}
