// Synthesised sound for Cinder Bay Circuit — no audio files, everything
// is an oscillator or filtered noise built in code. Silent until the
// player first presses a key or clicks, as browsers require.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidSrc = null;
    this.skidGain = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      // Engine: a low sawtooth whose pitch follows speed, through a
      // low-pass so it hums instead of buzzing.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
      // Skid: looped white noise, band-passed, gain driven by drift.
      const len = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource();
      this.skidSrc.buffer = buf;
      this.skidSrc.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      bp.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(bp).connect(this.skidGain).connect(this.ctx.destination);
      this.skidSrc.start();
    } catch {
      this.ctx = null;
    }
  }

  setEngine(speedFrac, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + speedFrac * 0.05 : 0, t, 0.1);
    this.engineOsc.frequency.setTargetAtTime(52 + speedFrac * 165, t, 0.08);
  }

  setSkid(amount) {
    if (!this.ctx || this.muted) return;
    this.skidGain.gain.setTargetAtTime(amount * 0.09, this.ctx.currentTime, 0.06);
  }

  beep(freq, dur, type = 'sine', vol = 0.14) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + dur);
  }

  countdown(final) {
    this.beep(final ? 880 : 440, final ? 0.5 : 0.22, 'square', 0.12);
  }

  boost() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(300, t);
    o.frequency.exponentialRampToValueAtTime(1200, t + 0.35);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.4);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.4, 'triangle', 0.16), i * 130);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, t, 0.05);
    }
    return this.muted;
  }
}
