// 全部用 Web Audio 即時合成，沒有音檔。
export class Sound {
  constructor() { this.muted = false; }
  start() { // 必須在點擊事件裡呼叫
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext ?? window.webkitAudioContext; if (!Ctx) return;
    const c = this.ctx = new Ctx();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.5; this.master.connect(c.destination);
    const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    this.engineGain = c.createGain(); this.engineGain.gain.value = 0;
    this.engineFilter = c.createBiquadFilter(); this.engineFilter.type = 'lowpass'; this.engineFilter.Q.value = 4;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.oscs = [['sawtooth', 1, 0.5], ['square', 0.5, 0.35], ['sawtooth', 2.02, 0.12]].map(([type, ratio, level]) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = type; g.gain.value = level; o.connect(g).connect(this.engineFilter); o.start(); return [o, ratio];
    });
    const wind = c.createBufferSource(); wind.buffer = buffer; wind.loop = true;
    this.windFilter = c.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.Q.value = 0.5;
    this.windGain = c.createGain(); this.windGain.gain.value = 0; wind.connect(this.windFilter).connect(this.windGain).connect(this.master); wind.start();
  }
  toggle() { this.muted = !this.muted; if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.03); return this.muted; }
  ride(speed, turbo, on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, gear = speed < 11 ? speed / 11 : speed < 21 ? 0.45 + (speed - 11) / 18 : 0.55 + (speed - 21) / 34, hz = 46 + gear * 88 + (turbo ? 14 : 0);
    for (const [o, r] of this.oscs) o.frequency.setTargetAtTime(hz * r, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(260 + gear * 900 + (turbo ? 700 : 0), t, 0.08);
    this.engineGain.gain.setTargetAtTime(on ? 0.13 + (turbo ? 0.05 : 0) : 0, t, 0.1);
    this.windFilter.frequency.setTargetAtTime(400 + speed * 26, t, 0.1); this.windGain.gain.setTargetAtTime(on ? Math.min(0.16, (speed / 42) ** 2 * 0.16) : 0, t, 0.1);
  }
  tone(freq, at = 0, len = 0.12, type = 'triangle', level = 0.25, to = freq) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(this.master); o.start(t); o.stop(t + len + 0.02);
  }
  burst(freq, len, level, to = freq) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); n.connect(f).connect(g).connect(this.master); n.start(t, Math.random()); n.stop(t + len);
  }
  play(e) {
    const T = {
      tea: () => { this.tone(e.high ? 988 : 784, 0, 0.09); this.tone(e.high ? 1568 : 1175, 0.07, 0.16); },
      near: () => { this.burst(1800, 0.3, 0.5, 500); this.tone(500 + e.combo * 70, 0.02, 0.12, 'square', 0.06); },
      crash: () => { this.burst(700, 0.6, 1.2, 90); this.tone(170, 0, 0.45, 'sawtooth', 0.35, 40); },
      gate: () => [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.09, 0.25)),
      jump: () => this.tone(260, 0, 0.25, 'sine', 0.3, 620), land: () => this.burst(180, 0.18, 0.7, 80),
      tick: () => this.tone(660, 0, 0.12, 'square', 0.1), go: () => this.tone(1320, 0, 0.45, 'square', 0.12),
      over: () => [523, 440, 349, 262].forEach((f, i) => this.tone(f, i * 0.17, 0.32)),
    };
    T[e.type]?.();
  }
}
