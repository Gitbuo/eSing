import { espeakEngine } from './espeakEngine';
import { analyzeSyllable, type FormantFrame } from './svsFormants';
import {
  beatToSeconds,
  getEspeakVoiceCode,
  midiToFreq,
  samplePitchOffset,
  secondsToBeat,
  type BackingChord,
  type SvsNote,
  type SvsParams,
  type SvsTrack,
} from './svsTypes';

function createRosenbergWave(ctx: BaseAudioContext): PeriodicWave {
  const harmonics = 32;
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);

  for (let n = 1; n <= harmonics; n++) {
    // Smooth glottal pulse spectral envelope (~ -9 dB/octave with slight chest boost)
    const rolloff = Math.pow(n, -1.38);
    const chest = n <= 3 ? 1.15 : 1.0;
    imag[n] = -rolloff * chest;
    real[n] = 0;
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createNoiseBuffer(ctx: BaseAudioContext, durationSec = 2): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Mild pink-ish weighted noise for softer breath and consonants
  let b0 = 0;
  let b1 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.992 * b0 + white * 0.055;
    b1 = 0.96 * b1 + white * 0.095;
    data[i] = Math.max(-1, Math.min(1, b0 + b1 + white * 0.35));
  }
  return buffer;
}

function createPlateReverbBuffer(ctx: BaseAudioContext, durationSec = 2.1): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Fast pre-delay swell + smooth exponential decay
      const env = Math.min(1, i / (ctx.sampleRate * 0.015)) * Math.pow(1 - t, 2.8);
      const raw = (Math.random() * 2 - 1) * env;
      // Gentle high-frequency damping for lush studio vocal tail
      lp = lp * 0.55 + raw * 0.45;
      channelData[i] = lp;
    }
  }
  return impulse;
}

function scheduleFormantNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  glottalWave: PeriodicWave,
  noiseBuffer: AudioBuffer,
  note: SvsNote,
  prevNote: SvsNote | null,
  startTime: number,
  durationSec: number,
  params: SvsParams,
  pitchOffsetSemitones = 0,
  gainMultiplier = 1,
  panValue = 0,
  activeSources?: Set<AudioScheduledSourceNode>
) {
  const plan = analyzeSyllable(note.lyric, params.language);
  const formantRatio = Math.pow(2, params.formantShift / 12);
  const targetMidi = note.pitch + params.octaveShift * 12 + pitchOffsetSemitones;
  const targetFreq = midiToFreq(targetMidi);

  const isLegatoFromPrev =
    prevNote !== null &&
    params.legato > 0.05 &&
    Math.abs(note.start - (prevNote.start + prevNote.duration)) <= 0.35;

  const safeDur = Math.max(0.03, durationSec);
  const glideTime = isLegatoFromPrev
    ? Math.max(0.006, Math.min(safeDur * 0.28, 0.018 + params.legato * 0.075))
    : Math.min(0.01, safeDur * 0.15);
  const startFreq = isLegatoFromPrev
    ? midiToFreq(prevNote.pitch + params.octaveShift * 12 + pitchOffsetSemitones)
    : targetFreq * (params.robotMode ? 1 : 0.99);

  // Per-note panner & tight rhythmic envelope so fast notes snap crisply on the beat
  const envGain = ctx.createGain();
  const attack = Math.min(0.018, safeDur * 0.16);
  const release = Math.min(0.042, safeDur * 0.18);
  const peak = 0.38 * (note.velocity ?? 0.9) * gainMultiplier;

  envGain.gain.setValueAtTime(0.0001, startTime);
  envGain.gain.linearRampToValueAtTime(peak, startTime + attack);
  envGain.gain.setValueAtTime(peak * 0.94, Math.max(startTime + attack, startTime + safeDur - release));
  envGain.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.012);

  let outputNode: AudioNode = envGain;
  if ('createStereoPanner' in ctx && Math.abs(panValue) > 0.01) {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(panValue, startTime);
    envGain.connect(panner);
    outputNode = panner;
  }
  outputNode.connect(destination);

  const trackSrc = (node: AudioScheduledSourceNode) => {
    if (!activeSources) return;
    activeSources.add(node);
    node.onended = () => {
      activeSources.delete(node);
    };
  };

  // Glottal oscillator
  const osc = ctx.createOscillator();
  if (params.robotMode) {
    osc.type = 'sawtooth';
  } else {
    osc.setPeriodicWave(glottalWave);
  }
  osc.frequency.setValueAtTime(startFreq, startTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, targetFreq), startTime + glideTime);

  // Apply user-drawn freehand pitch bend curve (Tempo-Map accurate)
  if (params.pitchCurve && params.pitchCurve.length > 0) {
    const steps = Math.max(3, Math.min(32, Math.ceil(safeDur / 0.035)));
    const noteStartSec = beatToSeconds(note.start, params.bpm, params.tempoEvents);
    osc.detune.setValueAtTime(
      samplePitchOffset(params.pitchCurve, note.start) * 100,
      startTime
    );
    for (let s = 1; s <= steps; s++) {
      const frac = s / steps;
      const t = startTime + frac * safeDur;
      const beatAt = secondsToBeat(noteStartSec + frac * safeDur, params.bpm, params.tempoEvents);
      const cents = samplePitchOffset(params.pitchCurve, beatAt) * 100;
      osc.detune.linearRampToValueAtTime(Math.max(-1200, Math.min(1200, cents)), t);
    }
  }

  // Subtle delayed vibrato LFO (only on longer notes so fast runs stay crisp)
  if (params.vibrato > 0.02 && safeDur > 0.22) {
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(params.robotMode ? 8.2 : 5.3 + Math.random() * 0.5, startTime);
    const vibratoCents = params.vibrato * (params.robotMode ? 22 : 34);
    const vibDelay = Math.min(safeDur * 0.35, 0.14);
    lfoGain.gain.setValueAtTime(0, startTime);
    lfoGain.gain.linearRampToValueAtTime(0, startTime + vibDelay);
    lfoGain.gain.linearRampToValueAtTime(vibratoCents, startTime + Math.min(safeDur, vibDelay + 0.2));
    lfo.connect(lfoGain);
    lfoGain.connect(osc.detune);
    lfo.start(startTime);
    lfo.stop(startTime + safeDur + 0.02);
    trackSrc(lfo);
  }

  // Mix subtle breathiness noise directly into the vocal tract excitation
  const excitation = ctx.createGain();
  excitation.gain.setValueAtTime(1.0, startTime);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(1.0, startTime);
  osc.connect(oscGain);
  oscGain.connect(excitation);

  if (params.breathiness > 0.01) {
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = noiseBuffer;
    breathSrc.loop = true;
    const breathFilter = ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.setValueAtTime(1950 * formantRatio, startTime);
    breathFilter.Q.setValueAtTime(0.9, startTime);
    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(params.breathiness * 0.42, startTime);
    breathSrc.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(excitation);
    breathSrc.start(startTime, Math.random() * 1.2);
    breathSrc.stop(startTime + safeDur + 0.02);
    trackSrc(breathSrc);
  }

  // 4-band parallel Klatt-inspired formant resonator bank
  const formantMix = ctx.createGain();
  formantMix.gain.setValueAtTime(0.92, startTime);

  const onsetOffset = Math.min(safeDur * 0.2, plan.onset.durationSec);
  const codaDur = plan.coda.formant ? Math.min(safeDur * 0.32, plan.coda.durationSec) : 0;
  const vowelStartTime = startTime + onsetOffset;
  const vowelEndTime = Math.max(vowelStartTime + 0.03, startTime + safeDur - codaDur);

  const applyFrame = (
    filter: BiquadFilterNode,
    gainNode: GainNode,
    frame: FormantFrame,
    idx: number,
    atTime: number,
    ramp: boolean
  ) => {
    const freq = Math.max(90, Math.min(ctx.sampleRate * 0.42, frame.f[idx] * formantRatio));
    const bw = Math.max(35, frame.bw[idx] * (0.7 + formantRatio * 0.3));
    const q = Math.max(1.2, Math.min(18, freq / bw));
    const g = frame.g[idx];
    if (ramp) {
      filter.frequency.linearRampToValueAtTime(freq, atTime);
      filter.Q.linearRampToValueAtTime(q, atTime);
      gainNode.gain.linearRampToValueAtTime(g, atTime);
    } else {
      filter.frequency.setValueAtTime(freq, atTime);
      filter.Q.setValueAtTime(q, atTime);
      gainNode.gain.setValueAtTime(g, atTime);
    }
  };

  for (let i = 0; i < 4; i++) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const bandGain = ctx.createGain();

    applyFrame(bp, bandGain, plan.vowelStart, i, startTime, false);
    if (vowelEndTime > vowelStartTime + 0.02) {
      applyFrame(bp, bandGain, plan.vowelEnd, i, vowelEndTime, true);
    }
    if (plan.coda.formant) {
      applyFrame(bp, bandGain, plan.coda.formant, i, startTime + safeDur, true);
    }

    excitation.connect(bp);
    bp.connect(bandGain);
    bandGain.connect(formantMix);
  }

  // Soft lowpass warmth trim so high harmonics never hiss
  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowpass';
  warmth.frequency.setValueAtTime(params.robotMode ? 6500 : 4800 * Math.min(1.25, formantRatio), startTime);
  warmth.Q.setValueAtTime(0.6, startTime);

  formantMix.connect(warmth);
  warmth.connect(envGain);

  // Consonant noise burst for clear Vietnamese / English articulation
  if (plan.onset.kind !== 'none' && plan.onset.durationSec > 0 && gainMultiplier >= 0.7) {
    const consSrc = ctx.createBufferSource();
    consSrc.buffer = noiseBuffer;
    const consFilter = ctx.createBiquadFilter();
    consFilter.type = 'bandpass';
    consFilter.frequency.setValueAtTime(plan.onset.noiseFreq, startTime);
    consFilter.Q.setValueAtTime(plan.onset.noiseQ, startTime);

    const consGain = ctx.createGain();
    const cDur = Math.min(safeDur * 0.3, plan.onset.durationSec);
    consGain.gain.setValueAtTime(0.0001, startTime);
    consGain.gain.linearRampToValueAtTime(plan.onset.gain * gainMultiplier, startTime + 0.008);
    consGain.gain.exponentialRampToValueAtTime(0.0001, startTime + cDur);

    consSrc.connect(consFilter);
    consFilter.connect(consGain);
    consGain.connect(destination);

    consSrc.start(startTime, Math.random() * 0.8);
    consSrc.stop(startTime + cDur + 0.01);
    trackSrc(consSrc);
  }

  osc.start(startTime);
  osc.stop(startTime + safeDur + 0.02);
  trackSrc(osc);
}

function scheduleEspeakNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  buffer: AudioBuffer,
  note: SvsNote,
  startTime: number,
  durationSec: number,
  params: SvsParams,
  pitchOffsetSemitones = 0,
  gainMultiplier = 1,
  panValue = 0,
  activeSources?: Set<AudioScheduledSourceNode>
) {
  const safeDur = Math.max(0.04, durationSec);
  const targetMidi = note.pitch + params.octaveShift * 12 + pitchOffsetSemitones;
  // Approximate eSpeak base speaking fundamental pitch (~125 Hz male base at pitch 50)
  const basePitchHz = 95 + (params.espeakBasePitch / 99) * 115;
  const targetFreq = midiToFreq(targetMidi);
  const rawRate = targetFreq / Math.max(70, basePitchHz);
  // Keep playbackRate musically legible inside [0.45 .. 2.8]
  const clampedRate = Math.max(0.45, Math.min(2.8, rawRate));

  const trackSrc = (node: AudioScheduledSourceNode) => {
    if (!activeSources) return;
    activeSources.add(node);
    node.onended = () => {
      activeSources.delete(node);
    };
  };

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.setValueAtTime(clampedRate, startTime);

  if (params.pitchCurve && params.pitchCurve.length > 0) {
    const steps = Math.max(3, Math.min(32, Math.ceil(safeDur / 0.035)));
    const noteStartSec = beatToSeconds(note.start, params.bpm, params.tempoEvents);
    src.detune.setValueAtTime(
      samplePitchOffset(params.pitchCurve, note.start) * 100,
      startTime
    );
    for (let s = 1; s <= steps; s++) {
      const frac = s / steps;
      const t = startTime + frac * safeDur;
      const beatAt = secondsToBeat(noteStartSec + frac * safeDur, params.bpm, params.tempoEvents);
      const cents = samplePitchOffset(params.pitchCurve, beatAt) * 100;
      src.detune.linearRampToValueAtTime(Math.max(-1200, Math.min(1200, cents)), t);
    }
  }

  if (params.vibrato > 0.02 && safeDur > 0.22) {
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.4, startTime);
    lfoGain.gain.setValueAtTime(0, startTime);
    lfoGain.gain.linearRampToValueAtTime(params.vibrato * 28, startTime + Math.min(safeDur * 0.5, 0.22));
    lfo.connect(lfoGain);
    lfoGain.connect(src.detune);
    lfo.start(startTime);
    lfo.stop(startTime + safeDur + 0.02);
    trackSrc(lfo);
  }

  const envGain = ctx.createGain();
  const peak = 0.65 * (note.velocity ?? 0.9) * gainMultiplier;
  const attack = Math.min(0.012, safeDur * 0.2);
  const release = Math.min(0.035, safeDur * 0.22);
  envGain.gain.setValueAtTime(0.0001, startTime);
  envGain.gain.linearRampToValueAtTime(peak, startTime + attack);
  envGain.gain.setValueAtTime(peak * 0.9, Math.max(startTime + attack, startTime + safeDur - release));
  envGain.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.01);

  let out: AudioNode = envGain;
  if ('createStereoPanner' in ctx && Math.abs(panValue) > 0.01) {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(panValue, startTime);
    envGain.connect(panner);
    out = panner;
  }

  src.connect(envGain);
  out.connect(destination);

  src.start(startTime);
  src.stop(startTime + safeDur + 0.015);
  trackSrc(src);
}

function scheduleBackingChord(
  ctx: BaseAudioContext,
  destination: AudioNode,
  chord: BackingChord,
  startTime: number,
  durationSec: number
) {
  const safeDur = Math.max(0.2, durationSec);
  const chordGain = ctx.createGain();
  chordGain.gain.setValueAtTime(0.0001, startTime);
  chordGain.gain.linearRampToValueAtTime(0.11, startTime + 0.14);
  chordGain.gain.setValueAtTime(0.095, Math.max(startTime + 0.15, startTime + safeDur - 0.25));
  chordGain.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.08);

  const lpf = ctx.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(880, startTime);
  lpf.Q.setValueAtTime(0.7, startTime);

  chordGain.connect(lpf);
  lpf.connect(destination);

  for (const midi of chord.notes) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi), startTime);
    osc.detune.setValueAtTime((Math.random() - 0.5) * 6, startTime);
    osc.connect(chordGain);
    osc.start(startTime);
    osc.stop(startTime + safeDur + 0.12);
  }
}

class SvsAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private wetBus: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private glottalWave: PeriodicWave | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private espeakBuffers = new Map<string, { samples: Float32Array; sampleRate: number }>();

  private activeStopFlag = false;
  private isPlayingState = false;
  private startCtxTime = 0;
  private songDurationSec = 0;
  private rafId: number | null = null;
  private stopTimer: number | null = null;
  private schedulerTimer: number | null = null;
  private activeSources = new Set<AudioScheduledSourceNode>();
  private liveTracks: SvsTrack[] = [];
  private liveParams: SvsParams | null = null;
  private liveUsedFallback = false;
  private trackCursors = new Map<string, number>();
  private trackSortedNotes = new Map<string, SvsNote[]>();
  private trackGainNodes = new Map<string, GainNode>();
  private nextMetroBeat = 0;
  private playAnchorCtxTime = 0;
  private playAnchorSongSec = 0;
  private playbackSessionId = 0;
  private lastActiveNoteId: string | null = null;

  private ensureContext(): AudioContext {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.82;

      this.dryBus = this.ctx.createGain();
      this.wetBus = this.ctx.createGain();
      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = createPlateReverbBuffer(this.ctx, 2.0);

      this.dryBus.connect(this.masterGain);
      this.wetBus.connect(this.convolver);
      this.convolver.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this.glottalWave = createRosenbergWave(this.ctx);
      this.noiseBuffer = createNoiseBuffer(this.ctx, 2.0);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  private async ensureEspeakSyllables(
    notes: SvsNote[],
    params: SvsParams,
    onProgress?: (label: string) => void
  ): Promise<boolean> {
    if (params.mode !== 'espeak') return false;
    try {
      await espeakEngine.init();
    } catch {
      return false;
    }

    const uniqueLyrics = Array.from(
      new Set(notes.map((n) => n.lyric.trim() || 'la'))
    );

    const voiceCode = getEspeakVoiceCode(params.language);
    for (let i = 0; i < uniqueLyrics.length; i++) {
      const syl = uniqueLyrics[i];
      const key = `${params.language}|${params.espeakBasePitch}|${syl}`;
      if (this.espeakBuffers.has(key)) continue;
      onProgress?.(`Synthesizing syllable ${i + 1}/${uniqueLyrics.length}: "${syl}"`);
      try {
        const res = await espeakEngine.synthesize(
          syl,
          voiceCode,
          Math.max(100, Math.min(220, params.espeakRate)),
          params.espeakBasePitch
        );
        // Trim leading/trailing silence so note attacks land tight on the beat!
        const trimmed = trimSilence(res.samples, res.sampleRate);
        this.espeakBuffers.set(key, {
          samples: trimmed,
          sampleRate: res.sampleRate,
        });
      } catch {
        return false;
      }
    }
    return true;
  }

  private buildEspeakAudioBuffer(
    ctx: BaseAudioContext,
    lyric: string,
    params: SvsParams
  ): AudioBuffer | null {
    const syl = lyric.trim() || 'la';
    const key = `${params.language}|${params.espeakBasePitch}|${syl}`;
    const cached = this.espeakBuffers.get(key);
    if (!cached || cached.samples.length === 0) return null;
    const buf = ctx.createBuffer(1, cached.samples.length, cached.sampleRate);
    buf.getChannelData(0).set(cached.samples);
    return buf;
  }

  async previewNote(pitch: number, lyric: string, params: SvsParams): Promise<void> {
    const ctx = this.ensureContext();
    if (!this.dryBus || !this.wetBus || !this.masterGain || !this.glottalWave || !this.noiseBuffer) {
      return;
    }
    const now = ctx.currentTime + 0.01;
    this.masterGain.gain.setValueAtTime(params.volume, now);
    this.dryBus.gain.setValueAtTime(1.0, now);
    this.wetBus.gain.setValueAtTime(params.reverb * 0.45, now);

    const previewNote: SvsNote = {
      id: 'preview',
      pitch,
      start: 0,
      duration: 0.65,
      lyric: lyric.trim() || 'la',
    };

    const bus = ctx.createGain();
    bus.connect(this.dryBus);
    bus.connect(this.wetBus);

    if (params.mode === 'espeak') {
      const syl = previewNote.lyric;
      const key = `${params.language}|${params.espeakBasePitch}|${syl}`;
      if (this.espeakBuffers.has(key)) {
        const buf = this.buildEspeakAudioBuffer(ctx, syl, params);
        if (buf) {
          scheduleEspeakNote(ctx, bus, buf, previewNote, now, 0.48, params, 0, 1, 0);
          return;
        }
      }
    }

    scheduleFormantNote(
      ctx,
      bus,
      this.glottalWave,
      this.noiseBuffer,
      previewNote,
      null,
      now,
      0.48,
      params,
      0,
      1,
      0
    );
  }

  async play(
    notes: SvsNote[],
    chords: BackingChord[],
    params: SvsParams,
    options: {
      startBeat?: number;
      loop?: boolean;
      onBeat?: (beat: number) => void;
      onNoteActive?: (noteId: string | null) => void;
      onStatus?: (status: string | null) => void;
      onEnded?: () => void;
    } = {}
  ): Promise<{ usedFallback: boolean }> {
    this.stop();
    const ctx = this.ensureContext();
    this.activeStopFlag = false;

    const sortedNotes = [...notes].sort((a, b) => a.start - b.start);
    let usedFallback = false;

    if (params.mode === 'espeak' && sortedNotes.length > 0) {
      const ok = await this.ensureEspeakSyllables(sortedNotes, params, options.onStatus);
      options.onStatus?.(null);
      if (!ok) usedFallback = true;
    }

    if (this.activeStopFlag) return { usedFallback };

    const secPerBeat = 60 / Math.max(40, params.bpm);
    const totalSec = params.totalBeats * secPerBeat;
    const startOffsetBeat = Math.max(0, Math.min(params.totalBeats - 0.1, options.startBeat ?? 0));
    const startOffsetSec = startOffsetBeat * secPerBeat;

    this.songDurationSec = totalSec - startOffsetSec;
    this.isPlayingState = true;
    this.startCtxTime = ctx.currentTime + 0.04;

    if (this.masterGain && this.dryBus && this.wetBus) {
      this.masterGain.gain.setValueAtTime(params.volume, this.startCtxTime);
      this.dryBus.gain.setValueAtTime(1.0, this.startCtxTime);
      this.wetBus.gain.setValueAtTime(params.reverb * 0.55, this.startCtxTime);

      const vocalBus = ctx.createGain();
      vocalBus.gain.setValueAtTime(1.0, this.startCtxTime);
      vocalBus.connect(this.dryBus);
      vocalBus.connect(this.wetBus);

      if (params.backingPad && chords.length > 0) {
        const padBus = ctx.createGain();
        padBus.connect(this.dryBus);
        padBus.connect(this.wetBus);
        for (const chord of chords) {
          const chordEndBeat = chord.start + chord.duration;
          if (chordEndBeat <= startOffsetBeat) continue;
          const t = this.startCtxTime + (Math.max(chord.start, startOffsetBeat) - startOffsetBeat) * secPerBeat;
          const d = (chordEndBeat - Math.max(chord.start, startOffsetBeat)) * secPerBeat;
          scheduleBackingChord(ctx, padBus, chord, t, d);
        }
      }

      const harmonyInterval = params.octaveShift < 0 ? 7 : 4;
      for (let i = 0; i < sortedNotes.length; i++) {
        const note = sortedNotes[i];
        const prev = i > 0 ? sortedNotes[i - 1] : null;
        if (note.start + note.duration <= startOffsetBeat) continue;

        const clippedStart = Math.max(note.start, startOffsetBeat);
        const noteTime = this.startCtxTime + (clippedStart - startOffsetBeat) * secPerBeat;
        const noteDur = (note.start + note.duration - clippedStart) * secPerBeat;

        const useEspeak = params.mode === 'espeak' && !usedFallback;
        if (useEspeak) {
          const buf = this.buildEspeakAudioBuffer(ctx, note.lyric, params);
          if (buf) {
            scheduleEspeakNote(ctx, vocalBus, buf, note, noteTime, noteDur, params, 0, 1, 0);
            if (params.harmony) {
              scheduleEspeakNote(ctx, vocalBus, buf, note, noteTime, noteDur, params, harmonyInterval, 0.36, -0.35);
              scheduleEspeakNote(ctx, vocalBus, buf, note, noteTime, noteDur, params, -12, 0.24, 0.35);
            }
            continue;
          }
        }

        if (this.glottalWave && this.noiseBuffer) {
          scheduleFormantNote(
            ctx,
            vocalBus,
            this.glottalWave,
            this.noiseBuffer,
            note,
            prev,
            noteTime,
            noteDur,
            params,
            0,
            1,
            0
          );
          if (params.harmony) {
            scheduleFormantNote(
              ctx,
              vocalBus,
              this.glottalWave,
              this.noiseBuffer,
              note,
              prev,
              noteTime,
              noteDur,
              params,
              harmonyInterval,
              0.38,
              -0.38
            );
            scheduleFormantNote(
              ctx,
              vocalBus,
              this.glottalWave,
              this.noiseBuffer,
              note,
              prev,
              noteTime,
              noteDur,
              params,
              -12,
              0.24,
              0.38
            );
          }
        }
      }
    }

    const tick = () => {
      if (!this.isPlayingState || !this.ctx) return;
      const elapsedSec = Math.max(0, this.ctx.currentTime - this.startCtxTime);
      const currentBeat = startOffsetBeat + elapsedSec / secPerBeat;
      options.onBeat?.(Math.min(params.totalBeats, currentBeat));

      const activeNote = sortedNotes.find(
        (n) => currentBeat >= n.start && currentBeat < n.start + n.duration
      );
      options.onNoteActive?.(activeNote ? activeNote.id : null);

      if (elapsedSec < this.songDurationSec + 0.15) {
        this.rafId = window.requestAnimationFrame(tick);
      }
    };
    this.rafId = window.requestAnimationFrame(tick);

    this.stopTimer = window.setTimeout(() => {
      if (!this.isPlayingState) return;
      if (options.loop && !this.activeStopFlag) {
        this.play(notes, chords, params, { ...options, startBeat: 0 }).catch(() => {});
        return;
      }
      this.stop();
      options.onNoteActive?.(null);
      options.onBeat?.(0);
      options.onEnded?.();
    }, (this.songDurationSec + 0.25) * 1000);

    return { usedFallback };
  }

  private stopAllSources(): void {
    this.activeSources.forEach((node) => {
      try {
        node.onended = null;
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    this.activeSources.clear();
  }

  private clearTrackBuses(): void {
    this.trackGainNodes.forEach((g) => {
      try {
        g.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    });
    this.trackGainNodes.clear();
  }

  private findFirstNoteIndexAtOrAfter(sorted: SvsNote[], beat: number): number {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid].start + sorted[mid].duration <= beat + 0.0001) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  private findActiveNoteIdAt(beat: number): string | null {
    const hasSolo = this.liveTracks.some((t) => t.solo);
    for (const track of this.liveTracks) {
      const audible = hasSolo ? track.solo : !track.muted;
      if (!audible) continue;
      const sorted = this.trackSortedNotes.get(track.id);
      if (!sorted || sorted.length === 0) continue;
      let lo = 0;
      let hi = sorted.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const n = sorted[mid];
        if (beat < n.start) hi = mid - 1;
        else if (beat >= n.start + n.duration) lo = mid + 1;
        else return n.id;
      }
    }
    return null;
  }

  updateLivePlayback(tracks: SvsTrack[], baseParams: SvsParams): void {
    if (!this.isPlayingState || !this.ctx || !this.liveParams) return;
    const ctx = this.ctx;
    const prev = this.liveParams;
    const elapsed = Math.max(0, ctx.currentTime - this.playAnchorCtxTime);
    const currentBeat = secondsToBeat(this.playAnchorSongSec + elapsed, prev.bpm, prev.tempoEvents);

    const tempoChanged =
      prev.bpm !== baseParams.bpm ||
      JSON.stringify(prev.tempoEvents || []) !== JSON.stringify(baseParams.tempoEvents || []);

    this.liveTracks = tracks;
    this.liveParams = baseParams;

    // Update live gain & reverb immediately
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(baseParams.volume, ctx.currentTime, 0.015);
    }
    if (this.wetBus) {
      this.wetBus.gain.setTargetAtTime(baseParams.reverb * 0.55, ctx.currentTime, 0.02);
    }
    const hasSolo = tracks.some((t) => t.solo);
    for (const track of tracks) {
      const g = this.trackGainNodes.get(track.id);
      if (g) {
        const audible = hasSolo ? track.solo : !track.muted;
        g.gain.setTargetAtTime(
          audible ? Math.max(0, Math.min(1.5, track.volume)) : 0,
          ctx.currentTime,
          0.012
        );
      }
    }

    if (tempoChanged) {
      this.stopAllSources();
      this.playAnchorCtxTime = ctx.currentTime + 0.025;
      this.playAnchorSongSec = beatToSeconds(currentBeat, baseParams.bpm, baseParams.tempoEvents);
      this.songDurationSec = Math.max(
        0.1,
        beatToSeconds(baseParams.totalBeats, baseParams.bpm, baseParams.tempoEvents) -
          this.playAnchorSongSec
      );
      this.nextMetroBeat = Math.ceil(currentBeat - 0.001);
      for (const track of tracks) {
        const sorted = this.trackSortedNotes.get(track.id) || [];
        this.trackCursors.set(track.id, this.findFirstNoteIndexAtOrAfter(sorted, currentBeat));
      }
    }
  }

  stop(): void {
    this.playbackSessionId += 1;
    this.activeStopFlag = true;
    this.isPlayingState = false;
    this.lastActiveNoteId = null;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.stopTimer !== null) {
      window.clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this.stopAllSources();
    this.clearTrackBuses();
    this.trackCursors.clear();
  }

  dispose(): void {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.analyser = null;
      this.masterGain = null;
      this.dryBus = null;
      this.wetBus = null;
      this.convolver = null;
      this.glottalWave = null;
      this.noiseBuffer = null;
    }
  }

  async renderWav(
    notes: SvsNote[],
    chords: BackingChord[],
    params: SvsParams,
    onStatus?: (label: string | null) => void
  ): Promise<Blob> {
    const sortedNotes = [...notes].sort((a, b) => a.start - b.start);
    let usedFallback = false;

    if (params.mode === 'espeak' && sortedNotes.length > 0) {
      const ok = await this.ensureEspeakSyllables(sortedNotes, params, (s) => onStatus?.(s));
      if (!ok) usedFallback = true;
    }

    onStatus?.('Rendering 44.1 kHz stereo WAV…');
    const sampleRate = 44100;
    const secPerBeat = 60 / Math.max(40, params.bpm);
    const tailSec = 1.6;
    const totalLengthSec = params.totalBeats * secPerBeat + tailSec;
    const offline = new OfflineAudioContext(
      2,
      Math.ceil(totalLengthSec * sampleRate),
      sampleRate
    );

    const masterGain = offline.createGain();
    masterGain.gain.setValueAtTime(params.volume, 0);

    const dryBus = offline.createGain();
    dryBus.gain.setValueAtTime(1.0, 0);

    const wetBus = offline.createGain();
    wetBus.gain.setValueAtTime(params.reverb * 0.55, 0);

    const convolver = offline.createConvolver();
    convolver.buffer = createPlateReverbBuffer(offline, 2.0);

    dryBus.connect(masterGain);
    wetBus.connect(convolver);
    convolver.connect(masterGain);
    masterGain.connect(offline.destination);

    const vocalBus = offline.createGain();
    vocalBus.connect(dryBus);
    vocalBus.connect(wetBus);

    if (params.backingPad && chords.length > 0) {
      const padBus = offline.createGain();
      padBus.connect(dryBus);
      padBus.connect(wetBus);
      for (const chord of chords) {
        scheduleBackingChord(
          offline,
          padBus,
          chord,
          chord.start * secPerBeat,
          chord.duration * secPerBeat
        );
      }
    }

    const glottalWave = createRosenbergWave(offline);
    const noiseBuffer = createNoiseBuffer(offline, 2.0);
    const harmonyInterval = params.octaveShift < 0 ? 7 : 4;

    for (let i = 0; i < sortedNotes.length; i++) {
      const note = sortedNotes[i];
      const prev = i > 0 ? sortedNotes[i - 1] : null;
      const t = note.start * secPerBeat;
      const d = note.duration * secPerBeat;

      const useEspeak = params.mode === 'espeak' && !usedFallback;
      if (useEspeak) {
        const buf = this.buildEspeakAudioBuffer(offline, note.lyric, params);
        if (buf) {
          scheduleEspeakNote(offline, vocalBus, buf, note, t, d, params, 0, 1, 0);
          if (params.harmony) {
            scheduleEspeakNote(offline, vocalBus, buf, note, t, d, params, harmonyInterval, 0.36, -0.35);
            scheduleEspeakNote(offline, vocalBus, buf, note, t, d, params, -12, 0.24, 0.35);
          }
          continue;
        }
      }

      scheduleFormantNote(offline, vocalBus, glottalWave, noiseBuffer, note, prev, t, d, params, 0, 1, 0);
      if (params.harmony) {
        scheduleFormantNote(offline, vocalBus, glottalWave, noiseBuffer, note, prev, t, d, params, harmonyInterval, 0.38, -0.38);
        scheduleFormantNote(offline, vocalBus, glottalWave, noiseBuffer, note, prev, t, d, params, -12, 0.24, 0.38);
      }
    }

    const rendered = await offline.startRendering();
    onStatus?.(null);
    return encodeStereoWav(rendered);
  }

  async playTracks(
    tracks: SvsTrack[],
    baseParams: SvsParams,
    options: {
      startBeat?: number;
      loop?: boolean;
      onBeat?: (beat: number) => void;
      onNoteActive?: (noteId: string | null) => void;
      onStatus?: (status: string | null) => void;
      onEnded?: () => void;
    } = {}
  ): Promise<{ usedFallback: boolean }> {
    this.stop();
    const sessionId = this.playbackSessionId;
    const ctx = this.ensureContext();
    this.activeStopFlag = false;

    // Wait briefly for browser audio thread to wake up so beat timing never drags at start
    if (ctx.state === 'suspended') {
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise<void>((resolve) => window.setTimeout(resolve, 120)),
      ]);
    }
    if (this.activeStopFlag || sessionId !== this.playbackSessionId) {
      return { usedFallback: false };
    }

    const hasSolo = tracks.some((t) => t.solo);
    const audibleTracks = tracks.filter((t) => (hasSolo ? t.solo : !t.muted) && t.notes.length > 0);

    let usedFallback = false;
    for (const track of audibleTracks) {
      if (track.mode === 'espeak') {
        const trackParams: SvsParams = {
          ...baseParams,
          mode: track.mode,
          language: track.language,
          formantShift: track.formantShift,
          octaveShift: track.octaveShift,
          pitchCurve: track.pitchCurve,
        };
        const ok = await this.ensureEspeakSyllables(track.notes, trackParams, options.onStatus);
        if (!ok) usedFallback = true;
      }
    }
    options.onStatus?.(null);
    if (this.activeStopFlag || sessionId !== this.playbackSessionId) {
      return { usedFallback };
    }

    const startOffsetBeat = Math.max(0, Math.min(baseParams.totalBeats - 0.05, options.startBeat ?? 0));
    const startOffsetSec = beatToSeconds(startOffsetBeat, baseParams.bpm, baseParams.tempoEvents);
    const totalSec = beatToSeconds(baseParams.totalBeats, baseParams.bpm, baseParams.tempoEvents);

    this.liveTracks = tracks;
    this.liveParams = baseParams;
    this.liveUsedFallback = usedFallback;
    this.playAnchorSongSec = startOffsetSec;
    this.playAnchorCtxTime = ctx.currentTime + 0.025;
    this.startCtxTime = this.playAnchorCtxTime;
    this.songDurationSec = Math.max(0.1, totalSec - startOffsetSec);
    this.isPlayingState = true;
    this.nextMetroBeat = Math.ceil(startOffsetBeat - 0.001);
    this.lastActiveNoteId = null;

    this.trackSortedNotes.clear();
    this.trackCursors.clear();
    this.clearTrackBuses();

    if (this.masterGain && this.dryBus && this.wetBus) {
      this.masterGain.gain.setValueAtTime(baseParams.volume, ctx.currentTime);
      this.dryBus.gain.setValueAtTime(1.0, ctx.currentTime);
      this.wetBus.gain.setValueAtTime(baseParams.reverb * 0.55, ctx.currentTime);

      for (const track of tracks) {
        const trackBus = ctx.createGain();
        const audible = hasSolo ? track.solo : !track.muted;
        trackBus.gain.setValueAtTime(
          audible ? Math.max(0, Math.min(1.5, track.volume)) : 0,
          ctx.currentTime
        );
        trackBus.connect(this.dryBus);
        trackBus.connect(this.wetBus);
        this.trackGainNodes.set(track.id, trackBus);

        const sorted = [...track.notes].sort((a, b) => a.start - b.start);
        this.trackSortedNotes.set(track.id, sorted);
        this.trackCursors.set(track.id, this.findFirstNoteIndexAtOrAfter(sorted, startOffsetBeat));
      }
    }

    // Precision lookahead scheduler: keeps only ~0.45s of nodes alive so playback never lags!
    const LOOKAHEAD_SEC = 0.45;
    const scheduleWindow = () => {
      if (!this.isPlayingState || !this.ctx || !this.liveParams || sessionId !== this.playbackSessionId) {
        return;
      }
      const lp = this.liveParams;
      const tempoEvents = lp.tempoEvents;
      const beatsPerBar = Math.max(1, lp.beatsPerBar ?? 4);
      const nowCtx = this.ctx.currentTime;
      const elapsedSec = Math.max(0, nowCtx - this.playAnchorCtxTime);
      const windowEndSongSec = this.playAnchorSongSec + elapsedSec + LOOKAHEAD_SEC;
      const windowEndBeat = secondsToBeat(windowEndSongSec, lp.bpm, tempoEvents);
      const currentBeatNow = secondsToBeat(
        this.playAnchorSongSec + elapsedSec,
        lp.bpm,
        tempoEvents
      );

      // End-of-song check
      if (currentBeatNow >= lp.totalBeats) {
        if (options.loop && !this.activeStopFlag) {
          this.playTracks(this.liveTracks, lp, { ...options, startBeat: 0 }).catch(() => {});
          return;
        }
        this.stop();
        options.onNoteActive?.(null);
        options.onBeat?.(0);
        options.onEnded?.();
        return;
      }

      // Schedule metronome clicks inside lookahead window
      if (lp.metronome && this.masterGain) {
        const lastMetro = Math.min(Math.floor(lp.totalBeats - 0.01), Math.floor(windowEndBeat));
        while (this.nextMetroBeat <= lastMetro) {
          const b = this.nextMetroBeat++;
          const clickSongSec = beatToSeconds(b, lp.bpm, tempoEvents);
          const clickTime = Math.max(
            nowCtx,
            this.playAnchorCtxTime + (clickSongSec - this.playAnchorSongSec)
          );
          const isDownbeat = ((b % beatsPerBar) + beatsPerBar) % beatsPerBar === 0;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(isDownbeat ? 1420 : 960, clickTime);
          gain.gain.setValueAtTime(0.0001, clickTime);
          gain.gain.linearRampToValueAtTime(isDownbeat ? 0.34 : 0.2, clickTime + 0.002);
          gain.gain.exponentialRampToValueAtTime(0.0001, clickTime + 0.036);
          osc.connect(gain);
          gain.connect(this.masterGain);
          osc.start(clickTime);
          osc.stop(clickTime + 0.04);
          this.activeSources.add(osc);
          osc.onended = () => this.activeSources.delete(osc);
        }
      } else {
        this.nextMetroBeat = Math.max(this.nextMetroBeat, Math.ceil(currentBeatNow - 0.001));
      }

      // Schedule vocal notes per track inside lookahead window (O(notes in window)!)
      for (const track of this.liveTracks) {
        const trackBus = this.trackGainNodes.get(track.id);
        const sorted = this.trackSortedNotes.get(track.id);
        if (!trackBus || !sorted || sorted.length === 0) continue;

        let cursor = this.trackCursors.get(track.id) ?? 0;
        const trackParams: SvsParams = {
          ...lp,
          mode: track.mode,
          language: track.language,
          formantShift: track.formantShift,
          octaveShift: track.octaveShift,
          pitchCurve: track.pitchCurve,
          harmony: false,
          backingPad: false,
        };

        while (cursor < sorted.length && sorted[cursor].start <= windowEndBeat) {
          const note = sorted[cursor];
          const prev = cursor > 0 ? sorted[cursor - 1] : null;
          cursor += 1;

          if (note.start + note.duration <= currentBeatNow - 0.02) continue;

          const clippedStart = Math.max(note.start, currentBeatNow);
          const noteStartSec = beatToSeconds(clippedStart, lp.bpm, tempoEvents);
          const noteEndSec = beatToSeconds(note.start + note.duration, lp.bpm, tempoEvents);
          const noteTime = Math.max(
            nowCtx,
            this.playAnchorCtxTime + (noteStartSec - this.playAnchorSongSec)
          );
          const noteDur = Math.max(0.02, noteEndSec - noteStartSec);

          const useEspeak = track.mode === 'espeak' && !this.liveUsedFallback;
          if (useEspeak) {
            const buf = this.buildEspeakAudioBuffer(this.ctx, note.lyric, trackParams);
            if (buf) {
              scheduleEspeakNote(
                this.ctx,
                trackBus,
                buf,
                note,
                noteTime,
                noteDur,
                trackParams,
                0,
                1,
                track.pan,
                this.activeSources
              );
              continue;
            }
          }

          if (this.glottalWave && this.noiseBuffer) {
            scheduleFormantNote(
              this.ctx,
              trackBus,
              this.glottalWave,
              this.noiseBuffer,
              note,
              prev,
              noteTime,
              noteDur,
              trackParams,
              0,
              1,
              track.pan,
              this.activeSources
            );
          }
        }
        this.trackCursors.set(track.id, cursor);
      }
    };

    // Prime first window immediately, then pump every 35ms
    scheduleWindow();
    this.schedulerTimer = window.setInterval(scheduleWindow, 35);

    const tick = () => {
      if (!this.isPlayingState || !this.ctx || !this.liveParams || sessionId !== this.playbackSessionId) {
        return;
      }
      const lp = this.liveParams;
      const elapsedSec = Math.max(0, this.ctx.currentTime - this.playAnchorCtxTime);
      const currentBeat = Math.min(
        lp.totalBeats,
        secondsToBeat(this.playAnchorSongSec + elapsedSec, lp.bpm, lp.tempoEvents)
      );
      options.onBeat?.(currentBeat);

      const nextActiveId = this.findActiveNoteIdAt(currentBeat);
      if (nextActiveId !== this.lastActiveNoteId) {
        this.lastActiveNoteId = nextActiveId;
        options.onNoteActive?.(nextActiveId);
      }

      if (this.isPlayingState) {
        this.rafId = window.requestAnimationFrame(tick);
      }
    };
    this.rafId = window.requestAnimationFrame(tick);

    return { usedFallback };
  }

  async renderTracksWav(
    tracks: SvsTrack[],
    baseParams: SvsParams,
    onStatus?: (label: string | null) => void
  ): Promise<Blob> {
    const hasSolo = tracks.some((t) => t.solo);
    const audibleTracks = tracks.filter((t) => (hasSolo ? t.solo : !t.muted) && t.notes.length > 0);

    let usedFallback = false;
    for (const track of audibleTracks) {
      if (track.mode === 'espeak') {
        const trackParams: SvsParams = {
          ...baseParams,
          mode: track.mode,
          language: track.language,
          formantShift: track.formantShift,
          octaveShift: track.octaveShift,
          pitchCurve: track.pitchCurve,
        };
        const ok = await this.ensureEspeakSyllables(track.notes, trackParams, (s) => onStatus?.(s));
        if (!ok) usedFallback = true;
      }
    }

    onStatus?.('Rendering 44.1 kHz stereo WAV…');
    const tempoEvents = baseParams.tempoEvents;
    const sampleRate = 44100;
    const tailSec = 1.6;
    const totalLengthSec = beatToSeconds(baseParams.totalBeats, baseParams.bpm, tempoEvents) + tailSec;
    const offline = new OfflineAudioContext(2, Math.ceil(totalLengthSec * sampleRate), sampleRate);

    const masterGain = offline.createGain();
    masterGain.gain.setValueAtTime(baseParams.volume, 0);

    const dryBus = offline.createGain();
    dryBus.gain.setValueAtTime(1.0, 0);

    const wetBus = offline.createGain();
    wetBus.gain.setValueAtTime(baseParams.reverb * 0.55, 0);

    const convolver = offline.createConvolver();
    convolver.buffer = createPlateReverbBuffer(offline, 2.0);

    dryBus.connect(masterGain);
    wetBus.connect(convolver);
    convolver.connect(masterGain);
    masterGain.connect(offline.destination);

    const glottalWave = createRosenbergWave(offline);
    const noiseBuffer = createNoiseBuffer(offline, 2.0);

    for (const track of audibleTracks) {
      const trackBus = offline.createGain();
      trackBus.gain.setValueAtTime(Math.max(0, Math.min(1.5, track.volume)), 0);
      trackBus.connect(dryBus);
      trackBus.connect(wetBus);

      const trackParams: SvsParams = {
        ...baseParams,
        mode: track.mode,
        language: track.language,
        formantShift: track.formantShift,
        octaveShift: track.octaveShift,
        pitchCurve: track.pitchCurve,
        harmony: false,
        backingPad: false,
      };

      const sorted = [...track.notes].sort((a, b) => a.start - b.start);
      for (let i = 0; i < sorted.length; i++) {
        const note = sorted[i];
        const prev = i > 0 ? sorted[i - 1] : null;
        const t = beatToSeconds(note.start, baseParams.bpm, tempoEvents);
        const endT = beatToSeconds(note.start + note.duration, baseParams.bpm, tempoEvents);
        const d = Math.max(0.02, endT - t);

        const useEspeak = track.mode === 'espeak' && !usedFallback;
        if (useEspeak) {
          const buf = this.buildEspeakAudioBuffer(offline, note.lyric, trackParams);
          if (buf) {
            scheduleEspeakNote(offline, trackBus, buf, note, t, d, trackParams, 0, 1, track.pan);
            continue;
          }
        }
        scheduleFormantNote(offline, trackBus, glottalWave, noiseBuffer, note, prev, t, d, trackParams, 0, 1, track.pan);
      }
    }

    const rendered = await offline.startRendering();
    onStatus?.(null);
    return encodeStereoWav(rendered);
  }
}

function trimSilence(samples: Float32Array, sampleRate: number): Float32Array {
  const threshold = 0.015;
  let start = 0;
  let end = samples.length - 1;
  while (start < samples.length && Math.abs(samples[start]) < threshold) start++;
  while (end > start && Math.abs(samples[end]) < threshold) end--;
  const pad = Math.floor(sampleRate * 0.01);
  start = Math.max(0, start - pad);
  end = Math.min(samples.length, end + pad);
  if (end <= start) return samples;
  return samples.slice(start, end);
}

function encodeStereoWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bitsPerSample = 16;
  const blockAlign = numChannels * 2;
  const dataSize = length * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const left = buffer.getChannelData(0);
  const right = numChannels > 1 ? buffer.getChannelData(1) : left;

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const r = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([out], { type: 'audio/wav' });
}

export const svsAudioEngine = new SvsAudioEngine();
