// Keyboard + mouse input for Cinder Bay Circuit.
// Arrow keys / WASD drive, Space drifts, P pauses, R restarts, M mutes,
// Enter starts. Mouse clicks hit the on-screen buttons; the game reads
// this state once a frame and never touches the DOM itself.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, clicked: false, down: false };
    this._pressed = new Set();
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this._pressed.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      this.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
      this.mouse.down = true;
      this.mouse.clicked = true;
    });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
    window.addEventListener('blur', () => { this.keys.clear(); });
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  // True once, on the frame the key went down (consumed by the game).
  pressed(...names) {
    for (const n of names) {
      if (this._pressed.has(n)) { this._pressed.delete(n); return true; }
    }
    return false;
  }

  clicked() {
    const c = this.mouse.clicked;
    this.mouse.clicked = false;
    return c;
  }

  // The driving controls, as a { steer, throttle, brake, drift } bundle.
  drive() {
    const steer = (this.down('ArrowRight', 'd') ? 1 : 0) - (this.down('ArrowLeft', 'a') ? 1 : 0);
    const throttle = this.down('ArrowUp', 'w') ? 1 : 0;
    const brake = this.down('ArrowDown', 's') ? 1 : 0;
    return { steer, throttle, brake, drift: this.down(' ') };
  }
}
