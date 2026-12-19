// All sound is synthesised with WebAudio — no files, no network. The engine
// is a pair of detuned oscillators through a low-pass filter plus filtered
// noise for wind; events (ring, warning, touchdown, crash) are short
// envelopes. Audio only starts after the first user gesture.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(ctx.destination);

    // Engine: saw + square sub, pitch follows RPM.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    const oscB = ctx.createOscillator();
    oscB.type = 'square';
    oscA.connect(filter); oscB.connect(filter);
    filter.connect(engineGain); engineGain.connect(this.master);
    oscA.start(); oscB.start();

    // Wind: looped noise buffer through a band-pass, gain follows airspeed.
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(2);
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.master);
    noise.start();

    this.engine = { oscA, oscB, filter, engineGain, windGain, windFilter };
  }

  noiseBuffer(seconds) {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      // Pinkish noise: integrate white noise a little so it sounds like air.
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 2.4;
    }
    return buffer;
  }

  // Called every frame with the flight state.
  update({ throttle, speed, engineOn, stalled }) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = engineOn ? 0.25 + throttle * 0.75 : 0;
    const freq = 42 + rpm * 96 + (stalled ? Math.sin(t * 31) * 4 : 0);
    this.engine.oscA.frequency.setTargetAtTime(freq, t, 0.08);
    this.engine.oscB.frequency.setTargetAtTime(freq * 0.5 + 1.5, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(300 + rpm * 900, t, 0.1);
    this.engine.engineGain.gain.setTargetAtTime(engineOn ? 0.05 + throttle * 0.11 : 0, t, 0.12);
    this.engine.windGain.gain.setTargetAtTime(Math.min(0.16, speed / 620), t, 0.15);
    this.engine.windFilter.frequency.setTargetAtTime(420 + speed * 11, t, 0.15);
  }

  tone(freq, dur, { type = 'sine', gain = 0.18, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  ringChime(combo = 1) {
    const base = 660 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0.34, { type: 'sine', gain: 0.2 });
    this.tone(base * 1.5, 0.42, { type: 'sine', gain: 0.16, delay: 0.07 });
    this.tone(base * 2, 0.5, { type: 'triangle', gain: 0.1, delay: 0.14 });
  }

  stallBeep() { this.tone(1180, 0.11, { type: 'square', gain: 0.05 }); }
  click() { this.tone(520, 0.06, { type: 'triangle', gain: 0.08 }); }
  gearThunk() { this.tone(96, 0.22, { type: 'sine', gain: 0.3, slideTo: 48 }); }

  touchdown(soft = true) {
    this.gearThunk();
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.4);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = soft ? 500 : 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(soft ? 0.12 : 0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.38);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
  }

  crash() {
    this.tone(70, 0.9, { type: 'sawtooth', gain: 0.32, slideTo: 30 });
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(1.1);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.05);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) =>
      this.tone(f, 0.55, { type: 'triangle', gain: 0.16, delay: i * 0.13 }));
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.55;
  }
}
