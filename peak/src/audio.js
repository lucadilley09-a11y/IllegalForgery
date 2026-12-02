// All sound is synthesised in the browser (no files to download): footsteps that change with the ground, climbing scrapes,
// wind and weather that follow the biome and your height, a crackling fire you can hear getting closer, and a sparse score.
const SCALES = { kiln: [0, 1, 5, 6, 10], shore: [0, 2, 4, 7, 9], canopy: [0, 2, 3, 7, 10], frost: [0, 3, 5, 7, 10], ember: [0, 1, 5, 6, 10], crown: [0, 2, 4, 7, 11] };

export class AudioSys {
  constructor() { this.ctx = null; this.vol = 0.8; this.music = 0.5; this.nextNote = 6; this.nextCrackle = 0; this.breathT = 0; this.t = 0; }
  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C(); this.master = ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.music * 0.35; this.musicBus.connect(this.master);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noise = buf;
    const loop = (type, f, q) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(); return { g, fl }; };
    this.wind = loop('bandpass', 500, 0.7); this.rain = loop('highpass', 2600, 0.5); this.rumble = loop('lowpass', 180, 0.7); this.snowhiss = loop('highpass', 4200, 0.4);
    const echo = ctx.createDelay(1.5); echo.delayTime.value = 0.55; const fb = ctx.createGain(); fb.gain.value = 0.42; echo.connect(fb); fb.connect(echo); echo.connect(this.musicBus); this.echo = echo;
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  setMusic(v) { this.music = v; if (this.musicBus) this.musicBus.gain.value = v * 0.35; }
  _burst(freq, q, dur, gain, type = 'bandpass', slide = 0, pan = 0) {
    const ctx = this.ctx; if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.5;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), ctx.currentTime + dur);
    const g = ctx.createGain(); const t = ctx.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); let out = g; if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; } out.connect(this.master); s.start(t, Math.random(), dur + 0.05);
  }
  _tone(freq, dur, gain, type = 'sine', slide = 0, bus = null) {
    const ctx = this.ctx; if (!ctx) return; const o = ctx.createOscillator(); o.type = type; const t = ctx.currentTime; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(bus || this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  step(surface, sprint) {
    const k = sprint ? 1.3 : 1;
    switch (surface) {
      case 'sand': this._burst(900, 0.6, 0.12, 0.22 * k, 'bandpass', 0.7); break;
      case 'wet': this._burst(500, 0.8, 0.14, 0.26 * k, 'lowpass', 0.6); this._burst(2400, 1, 0.05, 0.05 * k); break;
      case 'grass': this._burst(1500, 0.5, 0.1, 0.17 * k, 'bandpass'); this._burst(300, 0.8, 0.07, 0.14 * k, 'lowpass'); break;
      case 'snow': this._burst(2800, 0.7, 0.13, 0.2 * k, 'highpass'); this._burst(400, 0.7, 0.08, 0.16 * k, 'lowpass'); break;
      case 'ash': this._burst(700, 0.5, 0.11, 0.2 * k, 'bandpass', 0.7); break;
      default: this._burst(1700, 1.2, 0.07, 0.26 * k, 'bandpass', 0.6); this._burst(240, 0.9, 0.06, 0.2 * k, 'lowpass'); // rock / stone
    }
  }
  jump() { this._burst(500, 0.6, 0.12, 0.12, 'bandpass', 1.6); }
  land(fall) { const k = Math.min(1, 0.25 + fall * 0.07); this._burst(180, 0.8, 0.22, 0.5 * k, 'lowpass'); this._burst(1200, 0.7, 0.12, 0.2 * k); }
  hard(fall) { this.land(fall + 6); this._tone(110, 0.35, 0.3, 'sawtooth', 0.5); this._burst(260, 0.6, 0.5, 0.35, 'lowpass'); }
  grab(kind) { this._burst(kind === 'tree' ? 900 : 2200, 1.2, 0.09, 0.28, 'bandpass'); this._burst(260, 1, 0.1, 0.22, 'lowpass'); }
  handhold() { this._burst(2400, 1.4, 0.06, 0.16, 'bandpass', 0.6); this._burst(300, 1, 0.05, 0.1, 'lowpass'); }
  release() { this._burst(1200, 0.6, 0.18, 0.1, 'bandpass', 0.5); }
  lunge() { this._burst(700, 0.5, 0.25, 0.22, 'bandpass', 2.2); this._tone(200, 0.18, 0.06, 'triangle', 1.8); }
  gripLost() { this._tone(330, 0.4, 0.14, 'triangle', 0.5); }
  scrape() { this._burst(1600, 0.8, 0.12, 0.2, 'bandpass', 0.5); this._burst(280, 0.8, 0.1, 0.12, 'lowpass'); }
  mantle() { this._burst(500, 0.6, 0.3, 0.25, 'lowpass', 1.4); this._burst(1800, 1, 0.1, 0.12); }
  eat() { for (let i = 0; i < 4; i++) setTimeout(() => this._burst(1400 + Math.random() * 800, 1.5, 0.05, 0.22, 'bandpass'), i * 120); }
  drink() { for (let i = 0; i < 3; i++) setTimeout(() => this._tone(220 + i * 40, 0.12, 0.08, 'sine', 1.5), i * 150); }
  heal() { this._tone(520, 0.22, 0.12, 'triangle', 1.2); setTimeout(() => this._tone(780, 0.3, 0.1, 'triangle', 1.1), 110); }
  pickup() { this._tone(620, 0.1, 0.1, 'triangle', 1.5); this._burst(2600, 1, 0.05, 0.1); }
  drop() { this._burst(400, 1, 0.1, 0.14, 'lowpass'); }
  open() { this._burst(900, 2, 0.2, 0.16, 'bandpass', 1.7); this._tone(180, 0.2, 0.08, 'square', 1.4); }
  piton() { for (let i = 0; i < 3; i++) setTimeout(() => { this._tone(2400 + i * 200, 0.12, 0.18, 'square', 0.7); this._burst(3500, 2, 0.04, 0.2); }, i * 130); }
  rope() { this._burst(500, 1, 0.5, 0.2, 'bandpass', 0.5); }
  ignite() { this._burst(900, 0.5, 0.9, 0.3, 'bandpass', 2.5); this._tone(98, 1.2, 0.12, 'sawtooth', 1.5); }
  hurt(kind) { if (kind === 'boom') { this._burst(160, 0.7, 0.45, 0.5, 'lowpass', 0.4); this._burst(1800, 0.6, 0.2, 0.25, 'highpass'); this._tone(70, 0.4, 0.3, 'sine', 0.5); } else if (kind === 'bee') { this._tone(420, 0.12, 0.1, 'sawtooth', 1.3); this._burst(3200, 2, 0.08, 0.15); } else if (kind === 'lava') { this._burst(3000, 0.6, 0.5, 0.35, 'highpass'); this._tone(160, 0.4, 0.2, 'sawtooth', 0.4); } else { this._burst(2400, 1, 0.1, 0.2); this._tone(240, 0.18, 0.12, 'square', 0.6); } }
  passOut() { this._tone(180, 1.4, 0.25, 'sine', 0.35); this._burst(200, 0.6, 1.2, 0.35, 'lowpass'); }
  win() { [0, 4, 7, 12].forEach((s, i) => setTimeout(() => this._tone(262 * Math.pow(2, s / 12), 1.6, 0.16, 'triangle', 1, this.musicBus), i * 260)); }
  uiClick() { this._tone(900, 0.05, 0.06, 'square', 0.8); }

  // Called every frame: keeps the ambience in line with where you are and what is happening.
  update(dt, s) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime; this.t += dt;
    const ramp = (p, v, k = 0.15) => p.setTargetAtTime(v, t, k);
    const alt = Math.min(1, s.altitude / 300);
    ramp(this.wind.g.gain, Math.min(0.4, 0.04 + s.wind * 0.16 + alt * 0.08 + (s.climbing ? 0.03 : 0)), 0.3);
    this.wind.fl.frequency.setTargetAtTime(350 + s.wind * 600 + Math.sin(this.t * 0.4) * 160 + Math.sin(this.t * 1.1) * 60, t, 0.4);
    ramp(this.rain.g.gain, s.rain * 0.12, 0.4); ramp(this.snowhiss.g.gain, s.snow * 0.05, 0.4);
    const fire = s.fireDist < 26 ? (1 - s.fireDist / 26) : 0; ramp(this.rumble.g.gain, fire * 0.1, 0.2);
    if (fire > 0 && (this.nextCrackle -= dt) < 0) { this.nextCrackle = 0.04 + Math.random() * 0.25; this._burst(2000 + Math.random() * 3000, 2, 0.03, 0.13 * fire * (0.5 + Math.random()), 'bandpass', 1, 0); }
    // heavy breathing when stamina is nearly gone
    if (s.lowStamina > 0.01 && (this.breathT -= dt) < 0) { this.breathT = 1.3 - s.lowStamina * 0.6; this._burst(900, 0.5, 0.4, 0.22 * s.lowStamina, 'bandpass', 0.6); }
    // a sparse score: a few soft notes now and then, in a scale that suits the stage
    if ((this.nextNote -= dt) < 0 && this.music > 0.01) {
      this.nextNote = 9 + Math.random() * 14; const sc = SCALES[s.biome] || SCALES.shore, root = s.biome === 'ember' || s.biome === 'kiln' ? 110 : s.biome === 'frost' ? 146.8 : 130.8, n = 1 + ((Math.random() * 3) | 0);
      for (let i = 0; i < n; i++) { const semi = sc[(Math.random() * sc.length) | 0] + (Math.random() < 0.3 ? 12 : 0), f = root * Math.pow(2, semi / 12); setTimeout(() => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = f; const tt = ctx.currentTime; g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(0.28, tt + 1.4); g.gain.exponentialRampToValueAtTime(0.0001, tt + 5.5); o.connect(g); g.connect(this.musicBus); g.connect(this.echo); o.start(tt); o.stop(tt + 6); }, i * 900); }
    }
  }
}
