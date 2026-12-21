import type { EngineType } from '../types.ts';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private musicVolume = 0.45;
  private sfxVolume = 0.75;
  private unlocked = false;

  // Engine synth nodes
  private engineActive = false;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineOsc3: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  // Tire screech & nitro noise
  private noiseBuffer: AudioBuffer | null = null;
  private screechSource: AudioBufferSourceNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;

  private nitroSource: AudioBufferSourceNode | null = null;
  private nitroGain: GainNode | null = null;

  // Ambient weather noise
  private weatherSource: AudioBufferSourceNode | null = null;
  private weatherGain: GainNode | null = null;
  private weatherFilter: BiquadFilterNode | null = null;

  // Police siren
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;

  // Music sequencer
  private musicTimer: number | null = null;
  private musicMode: 'menu' | 'race' | 'off' = 'off';
  private musicStep = 0;

  private currentEngine: EngineType = 'v8';

  constructor(musicVol = 0.45, sfxVol = 0.75) {
    this.musicVolume = musicVol;
    this.sfxVolume = sfxVol;
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer(2.0);
      this.unlocked = true;
      if (this.musicMode !== 'off') this.startMusicLoop();
    } catch {
      // Ignore audio errors on unsupported devices
    }
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.05);
    if (this.sfxGain && this.ctx) this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.05);
  }

  private createNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const bufferSize = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  startEngine(engine: EngineType): void {
    this.currentEngine = engine;
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    if (this.engineActive) this.stopEngine();

    const ctx = this.ctx;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 320;
    this.engineFilter.Q.value = 2.5;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc3 = ctx.createOscillator();

    const profile = this.getEngineProfile(engine);
    this.engineOsc1.type = profile.wave1;
    this.engineOsc2.type = profile.wave2;
    this.engineOsc3.type = 'triangle';

    const g1 = ctx.createGain(); g1.gain.value = 0.45;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    const g3 = ctx.createGain(); g3.gain.value = 0.2;

    this.engineOsc1.connect(g1).connect(this.engineFilter);
    this.engineOsc2.connect(g2).connect(this.engineFilter);
    this.engineOsc3.connect(g3).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.sfxGain);

    this.engineOsc1.start();
    this.engineOsc2.start();
    this.engineOsc3.start();

    // Turbo whistle
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1800;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain).connect(this.sfxGain);
    this.turboOsc.start();

    // Tire screech
    this.screechSource = ctx.createBufferSource();
    this.screechSource.buffer = this.noiseBuffer;
    this.screechSource.loop = true;
    this.screechFilter = ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1400;
    this.screechFilter.Q.value = 8;
    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;
    this.screechSource.connect(this.screechFilter).connect(this.screechGain).connect(this.sfxGain);
    this.screechSource.start();

    // Nitro roar
    this.nitroSource = ctx.createBufferSource();
    this.nitroSource.buffer = this.noiseBuffer;
    this.nitroSource.loop = true;
    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 420;
    nitroFilter.Q.value = 0.8;
    this.nitroGain = ctx.createGain();
    this.nitroGain.gain.value = 0;
    this.nitroSource.connect(nitroFilter).connect(this.nitroGain).connect(this.sfxGain);
    this.nitroSource.start();

    // Weather ambience
    this.weatherSource = ctx.createBufferSource();
    this.weatherSource.buffer = this.noiseBuffer;
    this.weatherSource.loop = true;
    this.weatherFilter = ctx.createBiquadFilter();
    this.weatherFilter.type = 'bandpass';
    this.weatherFilter.frequency.value = 800;
    this.weatherFilter.Q.value = 0.7;
    this.weatherGain = ctx.createGain();
    this.weatherGain.gain.value = 0;
    this.weatherSource.connect(this.weatherFilter).connect(this.weatherGain).connect(this.sfxGain);
    this.weatherSource.start();

    // Police siren
    this.sirenOsc = ctx.createOscillator();
    this.sirenOsc.type = 'sawtooth';
    this.sirenOsc.frequency.value = 700;
    const sirenFilter = ctx.createBiquadFilter();
    sirenFilter.type = 'lowpass';
    sirenFilter.frequency.value = 1900;
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(sirenFilter).connect(this.sirenGain).connect(this.sfxGain);
    this.sirenOsc.start();

    this.engineActive = true;
  }

  private getEngineProfile(engine: EngineType): { baseFreq: number; harm2: number; wave1: OscillatorType; wave2: OscillatorType } {
    switch (engine) {
      case 'i6': return { baseFreq: 68, harm2: 1.5, wave1: 'sawtooth', wave2: 'triangle' };
      case 'v6': return { baseFreq: 64, harm2: 1.33, wave1: 'sawtooth', wave2: 'square' };
      case 'v8': return { baseFreq: 52, harm2: 2.0, wave1: 'sawtooth', wave2: 'sawtooth' };
      case 'v10': return { baseFreq: 78, harm2: 1.66, wave1: 'sawtooth', wave2: 'triangle' };
      case 'v12': return { baseFreq: 88, harm2: 2.0, wave1: 'sawtooth', wave2: 'sawtooth' };
      case 'w16': return { baseFreq: 60, harm2: 2.5, wave1: 'sawtooth', wave2: 'triangle' };
    }
  }

  updateEngine(params: {
    rpmNorm: number; // 0..1
    throttle: number; // 0..1
    driftIntensity: number; // 0..1
    nitroActive: boolean;
    weatherIntensity: number; // 0..1
    weatherType: 'rain' | 'wind' | 'none';
    policeIntensity: number; // 0..1
    dt: number;
  }): void {
    if (!this.engineActive || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineOsc3 || !this.engineFilter || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const p = this.getEngineProfile(this.currentEngine);
    const freq = p.baseFreq + params.rpmNorm * p.baseFreq * 3.8;
    this.engineOsc1.frequency.setTargetAtTime(freq, now, 0.03);
    this.engineOsc2.frequency.setTargetAtTime(freq * p.harm2, now, 0.03);
    this.engineOsc3.frequency.setTargetAtTime(freq * 0.5, now, 0.03);

    this.engineFilter.frequency.setTargetAtTime(220 + params.rpmNorm * 1400 + params.throttle * 650, now, 0.04);
    const targetVol = 0.075 + params.throttle * 0.095 + (params.nitroActive ? 0.05 : 0);
    this.engineGain.gain.setTargetAtTime(targetVol, now, 0.04);

    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.setTargetAtTime(1600 + params.rpmNorm * 2200, now, 0.05);
      this.turboGain.gain.setTargetAtTime(params.throttle * params.rpmNorm * 0.025, now, 0.06);
    }
    if (this.screechGain) {
      this.screechGain.gain.setTargetAtTime(params.driftIntensity * 0.14, now, 0.04);
    }
    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(params.nitroActive ? 0.18 : 0, now, 0.05);
    }
    if (this.weatherGain && this.weatherFilter) {
      if (params.weatherType === 'rain') {
        this.weatherFilter.frequency.setTargetAtTime(1200, now, 0.1);
        this.weatherGain.gain.setTargetAtTime(params.weatherIntensity * 0.11, now, 0.1);
      } else if (params.weatherType === 'wind') {
        this.weatherFilter.frequency.setTargetAtTime(420, now, 0.1);
        this.weatherGain.gain.setTargetAtTime(params.weatherIntensity * 0.1, now, 0.1);
      } else {
        this.weatherGain.gain.setTargetAtTime(0, now, 0.15);
      }
    }
    if (this.sirenOsc && this.sirenGain) {
      this.sirenPhase += params.dt * 2.8;
      const wail = 680 + Math.sin(this.sirenPhase) * 260;
      this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.04);
      this.sirenGain.gain.setTargetAtTime(params.policeIntensity * 0.048, now, 0.08);
    }
  }

  stopEngine(): void {
    const nodes = [this.engineOsc1, this.engineOsc2, this.engineOsc3, this.turboOsc, this.screechSource, this.nitroSource, this.weatherSource, this.sirenOsc];
    for (const n of nodes) {
      try {
        n?.stop();
        n?.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.engineOsc1 = this.engineOsc2 = this.engineOsc3 = this.turboOsc = this.sirenOsc = null;
    this.screechSource = this.nitroSource = this.weatherSource = null;
    this.engineGain = this.turboGain = this.screechGain = this.nitroGain = this.weatherGain = this.sirenGain = null;
    this.engineActive = false;
  }

  playGearShift(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Brief blow-off hiss
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.16);

    // Exhaust pop
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.11, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(og).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playCollision(intensity = 0.7): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const k = Math.max(0.2, Math.min(1, intensity));

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(600 + k * 900, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.25);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28 * k, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.3);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.26 * k, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(og).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playThunder(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 1.4);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 1.55);
  }

  playCountdown(go = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = go ? 880 : 440;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.42 : 0.18));
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (go ? 0.45 : 0.2));
  }

  playCheckpoint(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.055);
      g.gain.linearRampToValueAtTime(0.11, now + i * 0.055 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.24);
      osc.connect(g).connect(this.sfxGain!);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.26);
    });
  }

  playVictory(win: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = win ? [523.25, 659.25, 783.99, 1046.5] : [330, 293.66, 246.94];
    notes.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.12);
      g.gain.linearRampToValueAtTime(0.14, now + i * 0.12 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.5);
      osc.connect(g).connect(this.sfxGain!);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.55);
    });
  }

  playClick(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playCash(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [880, 1174.66].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.09, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.22);
      osc.connect(g).connect(this.sfxGain!);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.24);
    });
  }

  setMusicMode(mode: 'menu' | 'race' | 'off'): void {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.musicStep = 0;
    if (mode !== 'off' && this.unlocked) {
      this.startMusicLoop();
    }
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null || !this.ctx || !this.musicGain) return;
    const intervalMs = this.musicMode === 'race' ? 128 : 220;
    const bassLineRace = [55, 55, 55, 65.41, 73.42, 73.42, 65.41, 49, 55, 55, 55, 65.41, 82.41, 73.42, 65.41, 49];
    const bassLineMenu = [110, 0, 130.81, 0, 146.83, 0, 164.81, 0, 98, 0, 130.81, 0, 110, 0, 82.41, 0];
    const arpNotes = [220, 261.63, 329.63, 392, 440, 329.63, 261.63, 196];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.musicVolume <= 0.01) return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 16;
      this.musicStep += 1;

      if (this.musicMode === 'race') {
        // Kick on 0,4,8,12
        if (step % 4 === 0) {
          const kick = this.ctx.createOscillator();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(130, now);
          kick.frequency.exponentialRampToValueAtTime(38, now + 0.11);
          const kg = this.ctx.createGain();
          kg.gain.setValueAtTime(0.24, now);
          kg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
          kick.connect(kg).connect(this.musicGain);
          kick.start(now);
          kick.stop(now + 0.13);
        }
        // Driving bassline
        const bf = bassLineRace[step];
        const bass = this.ctx.createOscillator();
        bass.type = 'sawtooth';
        bass.frequency.value = bf;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 380;
        const bg = this.ctx.createGain();
        bg.gain.setValueAtTime(0.09, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        bass.connect(filter).connect(bg).connect(this.musicGain);
        bass.start(now);
        bass.stop(now + 0.13);

        // Synth arp
        if (step % 2 === 0) {
          const af = arpNotes[(step / 2) % arpNotes.length];
          const arp = this.ctx.createOscillator();
          arp.type = 'triangle';
          arp.frequency.value = af;
          const ag = this.ctx.createGain();
          ag.gain.setValueAtTime(0.045, now);
          ag.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          arp.connect(ag).connect(this.musicGain);
          arp.start(now);
          arp.stop(now + 0.15);
        }
      } else if (this.musicMode === 'menu') {
        const mf = bassLineMenu[step];
        if (mf > 0) {
          const pad = this.ctx.createOscillator();
          pad.type = 'sine';
          pad.frequency.value = mf;
          const pg = this.ctx.createGain();
          pg.gain.setValueAtTime(0.001, now);
          pg.gain.linearRampToValueAtTime(0.09, now + 0.08);
          pg.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
          pad.connect(pg).connect(this.musicGain);
          pad.start(now);
          pad.stop(now + 0.45);
        }
        if (step % 4 === 2) {
          const ch = this.ctx.createOscillator();
          ch.type = 'triangle';
          ch.frequency.value = arpNotes[step % arpNotes.length];
          const cg = this.ctx.createGain();
          cg.gain.setValueAtTime(0.03, now);
          cg.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
          ch.connect(cg).connect(this.musicGain);
          ch.start(now);
          ch.stop(now + 0.52);
        }
      }
    }, intervalMs);
  }
}
