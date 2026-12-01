// Game-show moments any party game can reuse: little synth sounds (no audio files), a pop-up banner and confetti.

// makeSfx({ name: [notes, gap, wave, volume] }, storageKey) -> { play: { name() }, beep(), toggle(), muted }
export function makeSfx(defs, storageKey) {
  let audio = null;
  const api = { muted: false };
  try { api.muted = localStorage.getItem(storageKey) === '1'; } catch { /* storage can be blocked */ }
  api.beep = (notes, gap = 0.08, type = 'square', vol = 0.05) => {
    if (api.muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const t0 = audio.currentTime;
      notes.forEach((f, i) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(vol, t0 + i * gap);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * gap + gap * 1.6);
        o.connect(g); g.connect(audio.destination);
        o.start(t0 + i * gap); o.stop(t0 + i * gap + gap * 1.7);
      });
    } catch { /* sound is a bonus */ }
  };
  api.play = {};
  for (const [name, [notes, gap, type, vol]] of Object.entries(defs)) api.play[name] = () => api.beep(notes, gap, type, vol);
  api.toggle = () => {
    api.muted = !api.muted;
    try { localStorage.setItem(storageKey, api.muted ? '1' : '0'); } catch { /* fine */ }
    return api.muted;
  };
  return api;
}

let bannerTimer = 0;
export function announceBanner(el, text, hot = false) {
  el.textContent = text;
  el.className = hot ? 'hot' : '';
  el.hidden = false;
  void el.offsetWidth; // restart the animation
  el.classList.add('pop');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.hidden = true; }, 1950);
}

export function confetti(box, colors, n = 26) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 260;
    p.style.left = `calc(50% + ${Math.round((Math.random() - 0.5) * 60)}px)`;
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px');
    p.style.setProperty('--dy', Math.round(Math.sin(a) * d * 0.7 + 160) + 'px');
    p.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 900) + 'deg');
    box.append(p);
    setTimeout(() => p.remove(), 1400);
  }
}
