// The painted look: the scene (and the arms, drawn over it) is rendered into a buffer, then one full-screen pass adds
//  - dark outlines wherever depth jumps (silhouettes of rocks, trees, arms, items), a little thicker up close
//  - teal-leaning shadows and slightly richer colour, a gentle contrast curve
//  - a soft vignette and a faint paper grain, like a hand-painted picture
// It costs one extra pass (5 depth reads, 1 colour read). Turned off automatically by the quality ladder on slow machines.
import * as THREE from 'three';

const FRAG = `
precision highp float;
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform vec2 uPx; uniform float uNear; uniform float uFar; uniform float uThick; uniform float uTime; uniform float uLine; uniform float uCell; uniform float uBloom; uniform float uBloomR; uniform vec3 uFog; uniform float uLite;
varying vec2 vUv;
float lin(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  float dep = texture2D(tDepth, vUv).x; float z0 = lin(dep); float notSky = 1.0 - step(0.99995, dep);
  // ---- aerial perspective: far things go soft and fade toward the stage's haze colour, like looking through damp air
  float farK = smoothstep(45.0, 250.0, z0) * notSky;
  if (farK > 0.01 && uLite < 0.5) { vec3 s = (texture2D(tColor, vUv + vec2(uPx.x * 3.0, 0.0)).rgb + texture2D(tColor, vUv - vec2(uPx.x * 3.0, 0.0)).rgb + texture2D(tColor, vUv + vec2(0.0, uPx.y * 3.0)).rgb + texture2D(tColor, vUv - vec2(0.0, uPx.y * 3.0)).rgb) * 0.25; c = mix(c, s, farK * 0.65); }
  c = mix(c, uFog, farK * 0.20);
  // ---- outlines: silhouettes where depth jumps (a little thicker up close) ...
  float th = uThick * mix(2.2, 0.9, clamp(z0 / 80.0, 0.0, 1.0));
  vec2 o = uPx * th;
  float z1 = lin(texture2D(tDepth, vUv + vec2(o.x, 0.0)).x), z2 = lin(texture2D(tDepth, vUv - vec2(o.x, 0.0)).x);
  float z3 = lin(texture2D(tDepth, vUv + vec2(0.0, o.y)).x), z4 = lin(texture2D(tDepth, vUv - vec2(0.0, o.y)).x);
  float zm = min(min(z1, z2), min(z3, z4));
  float e = smoothstep(0.03, 0.08, (z0 - zm) / max(z0, 0.05));
  // ... and creases inside a shape (where two faces meet): flat surfaces have a straight 1/depth, bends do not
  float i0 = 1.0 / z0, lap = ((1.0 / z1 + 1.0 / z2 + 1.0 / z3 + 1.0 / z4) * 0.25 - i0) / i0;
  float crease = smoothstep(0.010, 0.032, abs(lap)) * (1.0 - smoothstep(22.0, 60.0, z0)) * 0.5;
  e = max(e, crease * 0.0);
  // ---- colour: ink-blue shadows, warm lights, richer colour, soft contrast
  c = c * 0.95 + vec3(0.010, 0.020, 0.024);   // lifted blacks: the darkest tone is a teal-grey, not black
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float sh = 1.0 - smoothstep(0.02, 0.32, l);
  c = mix(c, c * vec3(0.78, 0.96, 1.12) + vec3(0.0, 0.012, 0.028), sh * 0.8);
  c += vec3(0.022, 0.012, 0.0) * smoothstep(0.5, 1.0, l);
  c = mix(vec3(l), c, 1.04);
  c = (c - 0.18) * 1.06 + 0.18;
  // ---- painted: lightness falls into soft bands, like flat brush colour
  float bl = sqrt(max(l, 1e-4)); float band = floor(bl * 6.0 + 0.5) / 6.0; float k = (bl + (band - bl) * 0.2); c *= clamp(k * k / max(l, 1e-4), 0.82, 1.18);
  if (uLite < 0.5) {
  // ---- halftone dots in the shadows (the dot-screen print look of the references)
  vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * (gl_FragCoord.xy / uCell);
  float dd = length(fract(q) - 0.5), rad = sh * 0.62, ink = 1.0 - smoothstep(rad - 0.08, rad + 0.08, dd);
  c *= 1.0 - ink * 0.04 * clamp(sh * 1.5, 0.0, 1.0);
  // ---- brush grain: long soft strokes, plus a faint paper tooth
  vec2 bp = mat2(0.92, -0.39, 0.39, 0.92) * gl_FragCoord.xy;
  float st = vn(vec2(bp.x * 0.020, bp.y * 0.085)) * 0.6 + vn(vec2(bp.x * 0.07, bp.y * 0.30)) * 0.4;
  c *= 1.0 + (st - 0.5) * 0.06;
  c *= 1.0 + (hash(floor(gl_FragCoord.xy / 2.0)) - 0.5) * 0.03;
  }
  vec2 u = vUv - 0.5; c *= 1.0 - 0.14 * pow(dot(u, u) * 2.0, 1.4);
  // ---- bloom ONLY on emissive things: flames, lava and glowing items are drawn brighter than white, everything else stays under it
  vec3 glow = vec3(0.0);
  if (uLite < 0.5) for (int i = 0; i < 8; i++) { float a = float(i) * 0.785398; vec2 d = vec2(cos(a), sin(a)); glow += max(texture2D(tColor, vUv + d * uPx * uBloomR).rgb - 1.6, 0.0) + max(texture2D(tColor, vUv + d * uPx * uBloomR * 2.6).rgb - 1.6, 0.0) * 0.6; }
  c += glow * 0.16 * uBloom;
  c = mix(c, vec3(0.16, 0.22, 0.21), e * uLine);
  gl_FragColor = vec4(max(c, 0.0), 1.0);
  #include <colorspace_fragment>
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer; this.enabled = true; this.rt = null; this.lite = false;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uNear: { value: 0.08 }, uFar: { value: 420 }, uThick: { value: 1 }, uTime: { value: 0 }, uLine: { value: 0.22 }, uCell: { value: 4.6 }, uBloom: { value: 1.0 }, uBloomR: { value: 7.0 }, uLite: { value: 0 }, uFog: { value: new THREE.Color(0.6, 0.7, 0.7) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  setLite(v) { this.lite = !!v; this.mat.uniforms.uLite.value = v ? 1 : 0; }
  resize() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, s.x | 0), h = Math.max(2, s.y | 0);
    if (this.rt && this.rt.width === w && this.rt.height === h && this.rtLite === this.lite) return; this.rtLite = this.lite;
    this.rt?.dispose(); this.rt?.depthTexture?.dispose();
    const rt = new THREE.WebGLRenderTarget(w, h, { type: this.lite ? THREE.UnsignedByteType : THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    rt.depthTexture = new THREE.DepthTexture(w, h); rt.depthTexture.type = THREE.UnsignedIntType; this.rt = rt;
    this.mat.uniforms.uPx.value.set(1 / w, 1 / h); this.mat.uniforms.uThick.value = Math.max(0.8, h / 1080 * 1.35); this.mat.uniforms.uCell.value = Math.max(3.2, h / 1080 * 4.8); this.mat.uniforms.uBloomR.value = Math.max(4, h / 1080 * 8);
  }
  render(scene, overlay, camera, time = 0) {
    const r = this.r; this.resize(); if (scene.fog) this.mat.uniforms.uFog.value.copy(scene.fog.color); this.mat.uniforms.uNear.value = camera.near; this.mat.uniforms.uFar.value = camera.far; this.mat.uniforms.uTime.value = time;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    if (overlay) { r.clearDepth(); r.render(overlay, camera); }
    r.setRenderTarget(null); this.mat.uniforms.tColor.value = this.rt.texture; this.mat.uniforms.tDepth.value = this.rt.depthTexture;
    r.clear(); r.render(this.scene, this.cam);
  }
}
