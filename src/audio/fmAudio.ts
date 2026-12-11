/**
 * 2-Operator FM Web Audio Synthesizer adapted from:
 * JamesIV4/art-pipeline/techniques/fm-synth-audio.md
 *
 * - Warm AdLib-inspired carrier + modulator sine synthesis with gentle low-pass warmth
 *   (no harsh raw square waves).
 * - Fixed bell chime ladder for Origami Stars (never climbs in pitch per pickup).
 * - Velocity- and updraft-mapped filtered air rush bed.
 * - Optional lighthearted FM celesta gliding melody loop.
 */

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface FmVoiceSpec {
  midi: number;
  duration: number;
  modRatio: number;
  modIndex: number;
  gain: number;
  attack?: number;
  pitchEndMidi?: number;
}

/**
 * Makes a noise buffer loop without a click: blends the last `fade` samples into the first
 * `fade` (equal power) and returns the sample index to end the loop at. After this,
 * data[0] equals the original data[loopEnd], so wrapping around is continuous.
 */
export function makeSeamlessLoop(data: Float32Array, fade: number): number {
  const f = Math.max(1, Math.min(Math.floor(fade), Math.floor(data.length / 2)));
  const loopEnd = data.length - f;
  for (let i = 0; i < f; i++) {
    const t = i / f;
    data[i] = data[loopEnd + i] * Math.cos(t * Math.PI * 0.5) + data[i] * Math.sin(t * Math.PI * 0.5);
  }
  return loopEnd;
}

export class FmAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private muted = false;
  private musicEnabled = true;
  private melodyTimer: number | null = null;
  private melodyStep = 0;

  // Lighthearted sunlit C-major / F-lydian celesta motif (original melody)
  private readonly melodyNotes: (number | null)[] = [
    72, 76, 79, 84, 79, 76, 74, null,
    69, 72, 76, 81, 79, 76, 72, null,
    65, 69, 72, 77, 76, 72, 74, null,
    67, 71, 74, 79, 76, 74, 72, null,
  ];

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Gentle low-pass filter for warm AdLib / storybook acoustic character
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.value = 5400;
    warmth.Q.value = 0.6;
    this.warmthFilter = warmth;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.42;
    this.masterGain = master;

    warmth.connect(master);
    master.connect(ctx.destination);

    this.initWindBed(ctx, warmth);
    this.startMelodyLoop();
  }

  private initWindBed(ctx: AudioContext, dest: AudioNode): void {
    // 2-second seamless noise buffer filtered softly into breeze
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.2;
    }
    // Make the loop seamless (audit B23: first and last samples differed, so the breeze ticked
    // every 2 s). Blend the buffer's last 0.1 s into its first 0.1 s (equal power), then loop
    // only up to where that tail starts: the sample after the loop point, data[0], now equals
    // the original data[loopEnd], so the waveform continues without a jump.
    const loopEndSample = makeSeamlessLoop(data, Math.floor(ctx.sampleRate * 0.1));

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = loopEndSample / ctx.sampleRate;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start();

    this.windFilter = filter;
    this.windGain = gain;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  /** Suspends all sound while the tab is hidden (audit B14); resumes when it's visible again. */
  public setSuspended(suspended: boolean): void {
    if (!this.ctx) return;
    if (suspended && this.ctx.state === 'running') void this.ctx.suspend();
    else if (!suspended && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
  }

  public updateWind(airspeed: number, inUpdraft: boolean, active: boolean): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const speedNorm = Math.max(0, Math.min(1, (airspeed - 4.5) / 13.0));
    const targetGain = 0.04 + speedNorm * 0.12 + (inUpdraft ? 0.07 : 0);
    const targetFreq = 320 + speedNorm * 680 + (inUpdraft ? 260 : 0);

    this.windGain.gain.setTargetAtTime(targetGain, now, 0.09);
    this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.09);
  }

  private playFmVoice(spec: FmVoiceSpec, delaySec = 0): void {
    if (!this.ctx || !this.warmthFilter || this.muted) return;
    const now = this.ctx.currentTime + delaySec;
    const carrierFreq = midiToHz(spec.midi);

    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(carrierFreq, now);
    if (typeof spec.pitchEndMidi === 'number') {
      carrier.frequency.exponentialRampToValueAtTime(
        Math.max(40, midiToHz(spec.pitchEndMidi)),
        now + spec.duration
      );
    }

    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(carrierFreq * spec.modRatio, now);

    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(carrierFreq * spec.modIndex, now);
    modGain.gain.exponentialRampToValueAtTime(1.0, now + spec.duration);

    const env = this.ctx.createGain();
    const attack = spec.attack ?? 0.008;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(spec.gain, now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + spec.duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(this.warmthFilter);

    carrier.start(now);
    mod.start(now);
    carrier.stop(now + spec.duration + 0.02);
    mod.stop(now + spec.duration + 0.02);
  }

  /** Fixed 3-note bell chime ladder (no rising-pitch spam per pickup!) */
  public playStarPickup(): void {
    this.playFmVoice({ midi: 74, duration: 0.16, modRatio: 3.0, modIndex: 1.4, gain: 0.22 }, 0);
    this.playFmVoice({ midi: 78, duration: 0.18, modRatio: 3.0, modIndex: 1.2, gain: 0.2 }, 0.055);
    this.playFmVoice({ midi: 81, duration: 0.28, modRatio: 3.0, modIndex: 1.0, gain: 0.24 }, 0.11);
  }

  /** Glassy shimmer arpeggio for Wind Hoops */
  public playRingBoost(): void {
    const notes = [81, 85, 88, 93];
    notes.forEach((m, i) => {
      this.playFmVoice(
        { midi: m, duration: 0.24, modRatio: 4.0, modIndex: 1.8, gain: 0.18 },
        i * 0.042
      );
    });
  }

  /** Elastic rubber-band pickup chime */
  public playRubberBandPickup(): void {
    this.playFmVoice({ midi: 64, pitchEndMidi: 76, duration: 0.18, modRatio: 2.0, modIndex: 2.2, gain: 0.22 }, 0);
  }

  /** Crisp rubber-band snap boost */
  public playBoostSnap(): void {
    this.playFmVoice({ midi: 57, pitchEndMidi: 74, duration: 0.24, modRatio: 1.5, modIndex: 2.8, gain: 0.26 }, 0);
    this.playFmVoice({ midi: 79, duration: 0.2, modRatio: 3.0, modIndex: 1.0, gain: 0.14 }, 0.06);
  }

  /** Gentle paper flutter tap or resonant Toy Drum boing */
  public playBounce(kind: 'soft' | 'drum'): void {
    if (kind === 'drum') {
      this.playFmVoice({ midi: 48, pitchEndMidi: 65, duration: 0.34, modRatio: 1.41, modIndex: 3.2, gain: 0.34 }, 0);
      this.playFmVoice({ midi: 60, pitchEndMidi: 72, duration: 0.22, modRatio: 2.0, modIndex: 1.5, gain: 0.18 }, 0.04);
    } else {
      this.playFmVoice({ midi: 58, pitchEndMidi: 52, duration: 0.12, modRatio: 2.5, modIndex: 1.2, gain: 0.16 }, 0);
    }
  }

  /** Soft paper fold thud on Classic crash */
  public playCrash(): void {
    this.playFmVoice({ midi: 52, pitchEndMidi: 36, duration: 0.3, modRatio: 1.7, modIndex: 4.0, gain: 0.28 }, 0);
  }

  /** Warm sunlit room entry chord */
  public playRoomEnter(): void {
    this.playFmVoice({ midi: 67, duration: 0.42, modRatio: 2.0, modIndex: 0.8, gain: 0.14 }, 0);
    this.playFmVoice({ midi: 71, duration: 0.42, modRatio: 2.0, modIndex: 0.8, gain: 0.13 }, 0.06);
    this.playFmVoice({ midi: 74, duration: 0.55, modRatio: 2.0, modIndex: 0.7, gain: 0.16 }, 0.12);
  }

  /** Joyful victory celebration fanfare */
  public playVictory(): void {
    const notes = [72, 76, 79, 84, 88, 91];
    notes.forEach((m, i) => {
      this.playFmVoice(
        { midi: m, duration: 0.45, modRatio: 3.0, modIndex: 1.3, gain: 0.22 },
        i * 0.08
      );
    });
  }

  private startMelodyLoop(): void {
    if (this.melodyTimer !== null) return;
    this.melodyTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || !this.musicEnabled) return;
      const note = this.melodyNotes[this.melodyStep % this.melodyNotes.length];
      this.melodyStep += 1;
      if (note !== null) {
        this.playFmVoice({
          midi: note,
          duration: 0.36,
          modRatio: 2.0,
          modIndex: 0.55,
          gain: 0.065,
          attack: 0.015,
        });
      }
    }, 340);
  }

  public dispose(): void {
    if (this.melodyTimer !== null) {
      clearInterval(this.melodyTimer);
      this.melodyTimer = null;
    }
    void this.ctx?.close();
  }
}
