class SoundEffectsManager {
  private ctx: AudioContext | null = null;
  private enabled: boolean = true;
  private continuousOsc: OscillatorNode | null = null;
  private continuousGain: GainNode | null = null;

  constructor() {
    try {
      const saved = localStorage.getItem('tinkerblocks_sound_enabled');
      if (saved !== null) {
        this.enabled = saved === 'true';
      }
    } catch {
      this.enabled = true;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (!next) {
      this.stopContinuousTone();
    }
    try {
      localStorage.setItem('tinkerblocks_sound_enabled', String(next));
    } catch {
      // Ignore storage errors
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Playful light marimba pluck when picking up / dragging a block */
  public playDrag(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(510, now + 0.055);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /** Crisp warm two-note harmonic click when two blocks connect */
  public playConnect(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(523.25, now); // C5
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.linearRampToValueAtTime(0.09, now + 0.008);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.09);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(783.99, now + 0.032); // G5
    gain2.gain.setValueAtTime(0.001, now + 0.032);
    gain2.gain.linearRampToValueAtTime(0.085, now + 0.042);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.032);
    osc2.stop(now + 0.135);
  }

  /** Soft descending release pop when disconnecting blocks */
  public playDisconnect(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(430, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  /** Timed piezo buzzer tone for Virtual Circuit simulation */
  public playBuzzerTone(frequencyHz: number, durationSec: number): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const safeFreq = Math.max(80, Math.min(4000, frequencyHz || 440));
    const safeDur = Math.max(0.05, Math.min(2.5, durationSec || 0.25));
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'square';
    osc.frequency.setValueAtTime(safeFreq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3500, safeFreq * 3), now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.015);
    gain.gain.setValueAtTime(0.05, now + safeDur - 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + safeDur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + safeDur + 0.01);
  }

  /** Continuous piezo buzzer tone until stopContinuousTone() is called */
  public startContinuousTone(frequencyHz: number): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const safeFreq = Math.max(80, Math.min(4000, frequencyHz || 440));

    if (this.continuousOsc) {
      this.continuousOsc.frequency.setTargetAtTime(safeFreq, ctx.currentTime, 0.015);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'square';
    osc.frequency.setValueAtTime(safeFreq, ctx.currentTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.045, ctx.currentTime + 0.02);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();

    this.continuousOsc = osc;
    this.continuousGain = gain;
  }

  public stopContinuousTone(): void {
    if (this.continuousOsc && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.continuousGain?.gain.setTargetAtTime(0.0001, now, 0.015);
        this.continuousOsc.stop(now + 0.04);
      } catch {
        // Ignore already stopped
      }
    }
    this.continuousOsc = null;
    this.continuousGain = null;
  }

  /** Playful, kid-safe "pop/fizz" sound when Magic Smoke triggers on an overloaded component */
  public playMagicSmokePop(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Short snappy pop (pitch-dropped triangle transient)
    const osc = ctx.createOscillator();
    const popGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.09);
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.14, now + 0.006);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(popGain);
    popGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);

    // 2. Soft fizz hiss (band-passed noise burst)
    const dur = 0.28;
    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.42));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.Q.setValueAtTime(1.4, now);

    const fizzGain = ctx.createGain();
    fizzGain.gain.setValueAtTime(0.001, now + 0.02);
    fizzGain.gain.linearRampToValueAtTime(0.085, now + 0.045);
    fizzGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.03);

    noise.connect(filter);
    filter.connect(fizzGain);
    fizzGain.connect(ctx.destination);
    noise.start(now + 0.015);
    noise.stop(now + dur + 0.04);
  }
}

export const soundEffects = new SoundEffectsManager();
