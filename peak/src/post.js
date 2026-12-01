// The painted look: the scene (and the arms, drawn over it) is rendered into a buffer, then one full-screen pass adds
//  - dark outlines wherever depth jumps (silhouettes of rocks, trees, arms, items), a little thicker up close
//  - teal-leaning shadows and slightly richer colour, a gentle contrast curve
//  - a soft vignette and a faint paper grain, like a hand-painted picture
// It costs one extra pass (5 depth reads, 1 colour read). Turned off automatically by the quality ladder on slow machines.
import * as THREE from 'three';

const FRAG = `
precision highp float;
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform vec2 uPx; uniform float uNear; uniform float uFar; uniform float uThick; uniform float uTime; uniform float uLine;
varying vec2 vUv;
float lin(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  float z0 = lin(texture2D(tDepth, vUv).x);
  // outline: compare this pixel's depth with four neighbours; a big relative jump is an edge
  float th = uThick * mix(2.2, 0.9, clamp(z0 / 80.0, 0.0, 1.0));
  vec2 o = uPx * th; float e = 0.0;
  float z1 = lin(texture2D(tDepth, vUv + vec2(o.x, 0.0)).x), z2 = lin(texture2D(tDepth, vUv - vec2(o.x, 0.0)).x);
  float z3 = lin(texture2D(tDepth, vUv + vec2(0.0, o.y)).x), z4 = lin(texture2D(tDepth, vUv - vec2(0.0, o.y)).x);
  float zm = min(min(z1, z2), min(z3, z4)), zx = max(max(z1, z2), max(z3, z4));
  e = max(smoothstep(0.03, 0.08, (z0 - zm) / max(z0, 0.05)), smoothstep(0.045, 0.11, (zx - z0) / max(zx, 0.05)) * 0.0);
  // colour: teal shadows, richer colour, soft contrast
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float sh = 1.0 - smoothstep(0.0, 0.32, l);
  c = mix(c, c * vec3(0.82, 1.0, 1.08) + vec3(0.0, 0.010, 0.020), sh * 0.75);
  c = mix(vec3(l), c, 1.16);
  c = (c - 0.16) * 1.07 + 0.16;
  // vignette and paper grain
  vec2 q = vUv - 0.5; c *= 1.0 - 0.30 * pow(dot(q, q) * 2.0, 1.4);
  c *= 1.0 + (hash(floor(vUv / uPx / 2.0)) - 0.5) * 0.035;
  c = mix(c, vec3(0.055, 0.085, 0.080), e * uLine);
  gl_FragColor = vec4(max(c, 0.0), 1.0);
  #include <colorspace_fragment>
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer; this.enabled = true; this.rt = null;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uNear: { value: 0.08 }, uFar: { value: 420 }, uThick: { value: 1 }, uTime: { value: 0 }, uLine: { value: 1.0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  resize() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, s.x | 0), h = Math.max(2, s.y | 0);
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    this.rt?.dispose(); this.rt?.depthTexture?.dispose();
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    rt.depthTexture = new THREE.DepthTexture(w, h); rt.depthTexture.type = THREE.UnsignedIntType; this.rt = rt;
    this.mat.uniforms.uPx.value.set(1 / w, 1 / h); this.mat.uniforms.uThick.value = Math.max(0.8, h / 1080 * 1.35);
  }
  render(scene, overlay, camera, time = 0) {
    const r = this.r; this.resize(); this.mat.uniforms.uNear.value = camera.near; this.mat.uniforms.uFar.value = camera.far; this.mat.uniforms.uTime.value = time;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    if (overlay) { r.clearDepth(); r.render(overlay, camera); }
    r.setRenderTarget(null); this.mat.uniforms.tColor.value = this.rt.texture; this.mat.uniforms.tDepth.value = this.rt.depthTexture;
    r.clear(); r.render(this.scene, this.cam);
  }
}
