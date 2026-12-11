/**
 * Procedural Web Audio API sound and chiptune music synthesizer
 * 100% code-generated, zero external audio asset 404 dependencies!
 */

import { loadLocalSettings } from './device.ts';

class SoundManager {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private soundGain: GainNode | null = null;
  private isMusicPlaying = false;
  private musicInterval: any = null;

  private soundEnabled = true;
  private musicEnabled = true;
  private soundVolume = 0.8;
  private musicVolume = 0.45;

  constructor() {
    const settings = loadLocalSettings();
    this.soundEnabled = settings.soundEnabled;
    this.musicEnabled = settings.musicEnabled;
    this.soundVolume = settings.soundVolume;
    this.musicVolume = settings.musicVolume;
    this.registerMobileUnlock();
  }

  private registerMobileUnlock() {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      try {
        this.initCtx();
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      } catch {
        // Abaikan pada browser yang memblokir AudioContext
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private initCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
          this.soundGain = this.ctx.createGain();
          this.soundGain.gain.value = this.soundEnabled ? this.soundVolume : 0;
          this.soundGain.connect(this.ctx.destination);

          this.musicGain = this.ctx.createGain();
          this.musicGain.gain.value = this.musicEnabled ? this.musicVolume : 0;
          this.musicGain.connect(this.ctx.destination);
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public updateSettings(sound: boolean, music: boolean, sVol: number, mVol: number) {
    this.soundEnabled = sound;
    this.musicEnabled = music;
    this.soundVolume = sVol;
    this.musicVolume = mVol;

    if (this.soundGain) {
      this.soundGain.gain.value = sound ? sVol : 0;
    }
    if (this.musicGain) {
      this.musicGain.gain.value = music ? mVol : 0;
    }
    if (!music && this.isMusicPlaying) {
      this.stopBGM();
    } else if (music && !this.isMusicPlaying) {
      this.startBGM();
    }
  }

  // --- Sound Effects ---

  public playThrow() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';

    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(700, now + 0.12);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.14);

    osc.connect(gain);
    gain.connect(this.soundGain);

    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playBombExplode() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const now = ctx.currentTime;

    // 1. Low punch
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(35, now + 0.35);

    gain.gain.setValueAtTime(0.6, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.38);

    osc.connect(gain);
    gain.connect(this.soundGain);
    osc.start(now);
    osc.stop(now + 0.4);

    // 2. Noise blast
    const bufferSize = ctx.sampleRate * 0.3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(80, now + 0.3);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.4, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.soundGain);

    noise.start(now);
    noise.stop(now + 0.32);
  }

  public playIceFreeze() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, now);
    osc.frequency.exponentialRampToValueAtTime(1600, now + 0.2);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);

    osc.connect(gain);
    gain.connect(this.soundGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playRockBounce() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.08);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.09);

    osc.connect(gain);
    gain.connect(this.soundGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playHit() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.15);

    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.16);

    osc.connect(gain);
    gain.connect(this.soundGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playCorrectFanfare() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const now = ctx.currentTime;
    // C5, E5, G5, C6 triumphant chime
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const startTime = now + idx * 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.3, startTime);
      gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.35);

      osc.connect(gain);
      gain.connect(this.soundGain!);
      osc.start(startTime);
      osc.stop(startTime + 0.36);
    });
  }

  public playWrongBuzz() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const now = ctx.currentTime;
    // Low double buzz
    const notes = [190, 160];
    notes.forEach((freq, idx) => {
      const startTime = now + idx * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.2, startTime);
      gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.12);

      osc.connect(gain);
      gain.connect(this.soundGain!);
      osc.start(startTime);
      osc.stop(startTime + 0.13);
    });
  }

  public playPotionBubble() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const startTime = now + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(400 + Math.random() * 400, startTime);
      osc.frequency.exponentialRampToValueAtTime(900 + Math.random() * 300, startTime + 0.08);

      gain.gain.setValueAtTime(0.25, startTime);
      gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.09);

      osc.connect(gain);
      gain.connect(this.soundGain);
      osc.start(startTime);
      osc.stop(startTime + 0.1);
    }
  }

  public playKnockoutStars() {
    const ctx = this.initCtx();
    if (!ctx || !this.soundEnabled || !this.soundGain) return;

    const now = ctx.currentTime;
    // Star chime arpeggio
    const freqs = [880, 1046, 1318, 1567, 1760];
    freqs.forEach((freq, i) => {
      const t = now + i * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);
      osc.connect(gain);
      gain.connect(this.soundGain!);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  // --- Cheerful Chiptune BGM ---

  public startBGM() {
    if (this.isMusicPlaying || !this.musicEnabled) return;
    const ctx = this.initCtx();
    if (!ctx || !this.musicGain) return;

    this.isMusicPlaying = true;
    let step = 0;

    // Upbeat pentatonic melody in C Major (C4, D4, E4, G4, A4, C5)
    const melody = [
      261.63, 329.63, 392.0, 523.25, 392.0, 329.63,
      293.66, 349.23, 440.0, 523.25, 440.0, 349.23,
      329.63, 392.0, 523.25, 659.25, 523.25, 392.0,
      392.0, 440.0, 523.25, 392.0, 329.63, 261.63,
    ];

    const bass = [
      130.81, 130.81, 174.61, 174.61, 196.0, 196.0, 130.81, 196.0,
    ];

    this.musicInterval = setInterval(() => {
      if (!this.isMusicPlaying || !this.musicGain || !this.ctx) return;

      const now = this.ctx.currentTime;
      const noteFreq = melody[step % melody.length];
      const bassFreq = bass[Math.floor(step / 3) % bass.length];

      // Lead note
      const leadOsc = this.ctx.createOscillator();
      const leadGain = this.ctx.createGain();
      leadOsc.type = 'triangle';
      leadOsc.frequency.setValueAtTime(noteFreq, now);
      leadGain.gain.setValueAtTime(0.18, now);
      leadGain.gain.exponentialRampToValueAtTime(0.01, now + 0.18);
      leadOsc.connect(leadGain);
      leadGain.connect(this.musicGain);
      leadOsc.start(now);
      leadOsc.stop(now + 0.2);

      // Bass note on every 3rd step
      if (step % 3 === 0) {
        const bassOsc = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bassOsc.type = 'square';
        bassOsc.frequency.setValueAtTime(bassFreq, now);
        bGain.gain.setValueAtTime(0.12, now);
        bGain.gain.exponentialRampToValueAtTime(0.01, now + 0.28);
        bassOsc.connect(bGain);
        bGain.connect(this.musicGain);
        bassOsc.start(now);
        bassOsc.stop(now + 0.3);
      }

      step++;
    }, 200);
  }

  public stopBGM() {
    this.isMusicPlaying = false;
    if (this.musicInterval) {
      clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
  }
}

export const soundManager = new SoundManager();
