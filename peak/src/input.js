// Keyboard and mouse. Reads raw events into a per-frame snapshot the game consumes.
export class Input {
  constructor(canvas) {
    this.keys = {}; this.pressed = {}; this.buttons = {}; this.lookDX = 0; this.lookDY = 0; this.locked = false; this.sens = 1; this.invert = false; this.base = 0.0022; this.mute = 0;
    this.move = { x: 0, z: 0 }; this.out = { move: this.move };
    addEventListener('keydown', (e) => { if (e.repeat) return; this.keys[e.code] = true; this.pressed[e.code] = true; if (['Space', 'Tab', 'ControlLeft', 'F5'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; this.buttons = {}; });
    addEventListener('mousedown', (e) => { if (this.locked) this.buttons[e.button] = true; });
    addEventListener('mouseup', (e) => { this.buttons[e.button] = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    // Browsers sometimes report one enormous movement (right after the pointer is locked, or when the mouse leaves and re-enters the window). Those are glitches, not
    // turns, so they are dropped, and everything is ignored for a moment after locking.
    addEventListener('mousemove', (e) => { if (!this.locked || performance.now() < this.mute) return; const dx = e.movementX || 0, dy = e.movementY || 0; if (Math.abs(dx) > 240 || Math.abs(dy) > 240) return; this.lookDX += dx; this.lookDY += dy; });
    document.addEventListener('pointerlockchange', () => { this.lookDX = this.lookDY = 0; this.mute = performance.now() + 150; });
    addEventListener('blur', () => { this.lookDX = this.lookDY = 0; this.mute = performance.now() + 150; });
    addEventListener('wheel', (e) => { this.wheel = Math.sign(e.deltaY); });
  }
  // A snapshot for this frame. `pressed` keys are consumed.
  frame() {
    const k = this.keys, o = this.out, s = this.base * this.sens;
    this.move.x = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0); this.move.z = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
    o.lookX = Math.max(-0.45, Math.min(0.45, this.lookDX * s)); o.lookY = Math.max(-0.45, Math.min(0.45, this.lookDY * s * (this.invert ? -1 : 1))); this.lookDX = this.lookDY = 0;   // never more than ~26 degrees in one frame
    o.sprint = !!k.ShiftLeft; o.crouch = !!k.ControlLeft; o.jumpHeld = !!k.Space; o.jumpPressed = !!this.pressed.Space;
    o.grab = !!this.buttons[0] || !!k.KeyF; o.use = !!this.buttons[2]; o.usePressed = o.use && !this._use; this._use = o.use;
    o.interact = !!this.pressed.KeyE; o.drop = !!this.pressed.KeyQ; o.respawn = !!this.pressed.KeyR;
    o.select = this.pressed.Digit1 ? 0 : this.pressed.Digit2 ? 1 : this.pressed.Digit3 ? 2 : -1;
    if (this.wheel) { o.wheel = this.wheel; this.wheel = 0; } else o.wheel = 0;
    o.pack = this.pressed.KeyZ ? 0 : this.pressed.KeyX ? 1 : this.pressed.KeyC ? 2 : this.pressed.KeyV ? 3 : -1;
    o.emote = this.pressed.KeyG ? 'wave' : this.pressed.KeyH ? 'cheer' : this.pressed.KeyJ ? 'point' : this.pressed.KeyK ? 'dance' : '';
    o.debug = !!this.pressed.F3; o.persp = !!this.pressed.F5; this.pressed = {};
    return o;
  }
}
