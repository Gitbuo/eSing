export type SvsEngineMode = 'formant' | 'espeak';

export type SvsLanguageCode =
  | 'vi'
  | 'en'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'fr'
  | 'es'
  | 'de'
  | 'it'
  | 'pt'
  | 'ru'
  | 'th'
  | 'id';

export interface LanguageOption {
  code: SvsLanguageCode;
  name: string;
  espeakCode: string;
  sampleLyric: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en', name: 'English', espeakCode: 'en', sampleLyric: 'Twin kle twin kle lit tle star how I won der what you are' },
  { code: 'vi', name: 'Vietnamese', espeakCode: 'vi', sampleLyric: 'Nắng sớm lên rồi ta cùng hát vang bài ca bình minh' },
  { code: 'ja', name: 'Japanese', espeakCode: 'ja', sampleLyric: 'さ く ら さ く は る の か ぜ う た お う' },
  { code: 'ko', name: 'Korean', espeakCode: 'ko', sampleLyric: '사 랑 해 요 노 래 해 요 오 늘 도 빛 나' },
  { code: 'zh', name: 'Chinese', espeakCode: 'cmn', sampleLyric: 'ni hao shi jie yi qi chang ge dao ming tian' },
  { code: 'fr', name: 'French', espeakCode: 'fr', sampleLyric: 'Bon jour la vie chan tons en sem ble sous le ciel' },
  { code: 'es', name: 'Spanish', espeakCode: 'es', sampleLyric: 'Ho la a mi go can ta conmigo hoy a qui' },
  { code: 'de', name: 'German', espeakCode: 'de', sampleLyric: 'Gu ten Mor gen lass uns sin gen in der Son ne' },
  { code: 'it', name: 'Italian', espeakCode: 'it', sampleLyric: 'Can ta bel la me lo di a nel la not te' },
  { code: 'pt', name: 'Portuguese', espeakCode: 'pt', sampleLyric: 'Can ta jun to nes se di a tão bo ni to' },
  { code: 'ru', name: 'Russian', espeakCode: 'ru', sampleLyric: 'При вет мир по ём мы вмес те пес ню но ву ю' },
  { code: 'th', name: 'Thai', espeakCode: 'th', sampleLyric: 'sa wat dee ma rong phleng kan wan nee' },
  { code: 'id', name: 'Indonesian', espeakCode: 'id', sampleLyric: 'Se la mat pa gi ma ri ber nya nyi ber sa ma' },
];

export type ScaleId = 'free' | 'c_major' | 'a_minor' | 'c_pentatonic' | 'g_major';

export type PianoRollTool = 'select' | 'draw' | 'pitch' | 'erase';

export interface PitchPoint {
  beat: number; // Position in quarter-note beats (0 .. totalBeats)
  offset: number; // Pitch deviation in semitones (-6 .. +6)
}

export interface TempoEvent {
  id: string;
  beat: number; // 0-based beat position
  bpm: number; // 40 .. 260
}

export interface TimeSignatureOption {
  label: string;
  beatsPerBar: number;
  beatUnit: number;
}

export const TIME_SIGNATURES: TimeSignatureOption[] = [
  { label: '4/4', beatsPerBar: 4, beatUnit: 4 },
  { label: '3/4', beatsPerBar: 3, beatUnit: 4 },
  { label: '6/8', beatsPerBar: 6, beatUnit: 8 },
  { label: '2/4', beatsPerBar: 2, beatUnit: 4 },
  { label: '5/4', beatsPerBar: 5, beatUnit: 4 },
  { label: '7/8', beatsPerBar: 7, beatUnit: 8 },
];

export interface SvsNote {
  id: string;
  pitch: number; // MIDI note number (e.g. 60 = C4)
  start: number; // In beats (quarter notes, 0-based)
  duration: number; // In beats
  lyric: string;
  velocity?: number; // 0..1
}

export interface BackingChord {
  start: number; // In beats
  duration: number; // In beats
  notes: number[]; // MIDI notes
}

export interface VoiceCharacter {
  id: string;
  name: string;
  desc: string;
  formantShift: number; // Semitones
  breathiness: number; // 0..1
  vibrato: number; // 0..1
  octaveShift: number; // -1, 0, +1
  harmonyInterval: number;
  robotMode?: boolean;
  espeakBasePitch: number; // 0..99
}

export interface SvsParams {
  mode: SvsEngineMode;
  language: SvsLanguageCode;
  bpm: number;
  totalBeats: number;
  formantShift: number; // -6 .. +6 semitones
  vibrato: number; // 0 .. 1
  legato: number; // 0 .. 1
  breathiness: number; // 0 .. 1
  reverb: number; // 0 .. 1
  harmony: boolean;
  backingPad: boolean;
  robotMode: boolean;
  octaveShift: number; // -1, 0, 1
  volume: number; // 0 .. 1
  espeakRate: number;
  espeakBasePitch: number;
  pitchCurve: PitchPoint[]; // Freehand pitch bend automation (sorted by beat)
  tempoEvents?: TempoEvent[];
  beatsPerBar?: number;
  metronome?: boolean;
}

function buildSortedTempoMap(baseBpm: number, events?: TempoEvent[]): Array<{ beat: number; bpm: number }> {
  const safeBase = Math.max(40, Math.min(260, baseBpm || 120));
  const map: Array<{ beat: number; bpm: number }> = [{ beat: 0, bpm: safeBase }];
  if (events && events.length > 0) {
    const sorted = [...events]
      .filter((e) => Number.isFinite(e.beat) && e.beat >= 0 && Number.isFinite(e.bpm))
      .sort((a, b) => a.beat - b.beat);
    for (const ev of sorted) {
      const bpm = Math.max(40, Math.min(260, ev.bpm));
      if (ev.beat <= 0.001) {
        map[0] = { beat: 0, bpm };
      } else {
        const prev = map[map.length - 1];
        if (Math.abs(prev.beat - ev.beat) < 0.001) prev.bpm = bpm;
        else map.push({ beat: ev.beat, bpm });
      }
    }
  }
  return map;
}

/** Convert a beat coordinate into elapsed seconds respecting Tempo Map events */
export function beatToSeconds(beat: number, baseBpm: number, events?: TempoEvent[]): number {
  const target = Math.max(0, beat);
  const map = buildSortedTempoMap(baseBpm, events);
  let sec = 0;
  for (let i = 0; i < map.length; i++) {
    const segStart = map[i].beat;
    const segEnd = i + 1 < map.length ? map[i + 1].beat : Infinity;
    if (target <= segStart) break;
    const span = Math.min(target, segEnd) - segStart;
    if (span > 0) sec += (span * 60) / map[i].bpm;
    if (target <= segEnd) break;
  }
  return sec;
}

/** Convert elapsed seconds back into a beat coordinate respecting Tempo Map events */
export function secondsToBeat(seconds: number, baseBpm: number, events?: TempoEvent[]): number {
  const target = Math.max(0, seconds);
  const map = buildSortedTempoMap(baseBpm, events);
  let elapsed = 0;
  for (let i = 0; i < map.length; i++) {
    const segStart = map[i].beat;
    const segEnd = i + 1 < map.length ? map[i + 1].beat : Infinity;
    const secPerBeat = 60 / map[i].bpm;
    const maxSegSec = Number.isFinite(segEnd) ? (segEnd - segStart) * secPerBeat : Infinity;
    if (target <= elapsed + maxSegSec) {
      return segStart + (target - elapsed) / secPerBeat;
    }
    elapsed += maxSegSec;
  }
  return map[map.length - 1].beat;
}

export interface SongPreset {
  id: string;
  name: string;
  language: SvsLanguageCode;
  bpm: number;
  totalBeats: number;
  scale: ScaleId;
  lyricsText: string;
  chords: BackingChord[];
  notes: SvsNote[];
  pitchCurve?: PitchPoint[];
}

export const TRACK_COLORS = [
  '#2395D8', // Sky Blue
  '#E06C75', // Coral Rose
  '#2E9E72', // Emerald
  '#D19A66', // Warm Amber
  '#9C7AD8', // Violet
  '#2BBAC5', // Cyan Teal
] as const;

export interface SvsTrack {
  id: string;
  name: string;
  color: string;
  notes: SvsNote[];
  pitchCurve: PitchPoint[];
  lyricsText: string;
  muted: boolean;
  solo: boolean;
  volume: number; // 0..1
  pan: number; // -1..1
  language: SvsLanguageCode;
  mode: SvsEngineMode;
  formantShift: number;
  octaveShift: number;
  styleId: string;
}

export const MIN_MIDI = 12; // C0
export const MAX_MIDI = 108; // C8

/** Maximum 4-beat bar-aligned length strictly under 1 hour at the given BPM */
export function getMaxBeatsUnderOneHour(bpm: number): number {
  const safeBpm = Math.max(40, Math.min(300, bpm || 120));
  return Math.max(16, Math.floor((safeBpm * 59.95) / 4) * 4);
}

/** Format beats as MM:SS or H:MM:SS for long timelines */
export function formatDurationCompact(beats: number, bpm: number): string {
  const totalSec = Math.max(0, Math.round((beats * 60) / Math.max(40, bpm || 120)));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Enforce monophonic non-overlapping vocal notes on a single track.
 * When `priorityId` is supplied (user created/moved/resized that note), neighbors
 * are cleanly trimmed or removed if completely swallowed so notes never stack.
 */
export function resolveNoteOverlaps(notes: SvsNote[], priorityId?: string): SvsNote[] {
  if (notes.length <= 1) return notes;
  const MIN_DUR = 0.125;

  if (priorityId) {
    const target = notes.find((n) => n.id === priorityId);
    if (!target) return resolveNoteOverlaps(notes);
    const tStart = Math.max(0, target.start);
    const tEnd = tStart + Math.max(MIN_DUR, target.duration);
    const normalizedTarget: SvsNote = { ...target, start: tStart, duration: tEnd - tStart };

    const adjusted: SvsNote[] = [normalizedTarget];
    for (const n of notes) {
      if (n.id === priorityId) continue;
      const nStart = Math.max(0, n.start);
      const nEnd = nStart + Math.max(MIN_DUR, n.duration);

      // No overlap
      if (nEnd <= tStart + 0.001 || nStart >= tEnd - 0.001) {
        adjusted.push({ ...n, start: nStart, duration: nEnd - nStart });
        continue;
      }
      // Existing note completely swallowed by target -> drop it
      if (nStart >= tStart - 0.001 && nEnd <= tEnd + 0.001) {
        continue;
      }
      // Existing note spans over target -> keep the longer tail cleanly after target
      if (nStart < tStart && nEnd > tEnd) {
        const leftDur = tStart - nStart;
        const rightDur = nEnd - tEnd;
        if (leftDur >= MIN_DUR) {
          adjusted.push({ ...n, start: nStart, duration: Number(leftDur.toFixed(4)) });
        }
        if (rightDur >= MIN_DUR) {
          adjusted.push({
            ...n,
            id: leftDur >= MIN_DUR ? nextNoteId('n') : n.id,
            start: Number(tEnd.toFixed(4)),
            duration: Number(rightDur.toFixed(4)),
          });
        }
        continue;
      }
      // Existing note overlaps target start -> trim its right edge
      if (nStart < tStart && nEnd > tStart) {
        const trimmed = tStart - nStart;
        if (trimmed >= MIN_DUR) {
          adjusted.push({ ...n, start: nStart, duration: Number(trimmed.toFixed(4)) });
        }
        continue;
      }
      // Existing note overlaps target end -> push its left edge forward
      if (nStart >= tStart && nStart < tEnd && nEnd > tEnd) {
        const remaining = nEnd - tEnd;
        if (remaining >= MIN_DUR) {
          adjusted.push({
            ...n,
            start: Number(tEnd.toFixed(4)),
            duration: Number(remaining.toFixed(4)),
          });
        }
      }
    }
    return adjusted.sort((a, b) => a.start - b.start);
  }

  // General left-to-right monophonic cleanup (used on import / generation)
  const sorted = [...notes]
    .map((n) => ({ ...n, start: Math.max(0, n.start), duration: Math.max(MIN_DUR, n.duration) }))
    .sort((a, b) => a.start - b.start || b.duration - a.duration);

  const out: SvsNote[] = [];
  for (const curr of sorted) {
    if (out.length === 0) {
      out.push(curr);
      continue;
    }
    const prev = out[out.length - 1];
    // Duplicate stacked at nearly the same beat -> keep the first one
    if (Math.abs(curr.start - prev.start) < 0.04) {
      continue;
    }
    const prevEnd = prev.start + prev.duration;
    if (prevEnd > curr.start) {
      const trimmed = curr.start - prev.start;
      if (trimmed < MIN_DUR) {
        out[out.length - 1] = curr;
        continue;
      }
      prev.duration = Number(trimmed.toFixed(4));
    }
    out.push(curr);
  }
  return out;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_KEY_OFFSETS = new Set([1, 3, 6, 8, 10]);

export function midiToNoteName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${octave}`;
}

export function isBlackKey(midi: number): boolean {
  return BLACK_KEY_OFFSETS.has(((midi % 12) + 12) % 12);
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function samplePitchOffset(curve: PitchPoint[], beat: number): number {
  if (!curve || curve.length === 0) return 0;
  if (beat <= curve[0].beat) return Math.abs(beat - curve[0].beat) < 0.12 ? curve[0].offset : 0;
  const last = curve[curve.length - 1];
  if (beat >= last.beat) return Math.abs(beat - last.beat) < 0.12 ? last.offset : 0;

  let lo = 0;
  let hi = curve.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (curve[mid].beat <= beat) lo = mid;
    else hi = mid;
  }
  const a = curve[lo];
  const b = curve[hi];
  // Do not interpolate across large gaps where the user lifted the brush
  if (b.beat - a.beat > 0.75) {
    return 0;
  }
  const t = (beat - a.beat) / Math.max(0.0001, b.beat - a.beat);
  return a.offset + (b.offset - a.offset) * t;
}

export const SCALE_INTERVALS: Record<ScaleId, number[] | null> = {
  free: null,
  c_major: [0, 2, 4, 5, 7, 9, 11],
  a_minor: [9, 11, 0, 2, 4, 5, 7],
  c_pentatonic: [0, 2, 4, 7, 9],
  g_major: [7, 9, 11, 0, 2, 4, 6],
};

export const SCALE_LABELS: Record<ScaleId, string> = {
  free: 'Chromatic (Free)',
  c_major: 'C Major',
  a_minor: 'A Minor',
  c_pentatonic: 'C Pentatonic',
  g_major: 'G Major',
};

export function snapMidiToScale(midi: number, scale: ScaleId): number {
  const intervals = SCALE_INTERVALS[scale];
  if (!intervals) return Math.max(MIN_MIDI, Math.min(MAX_MIDI, midi));
  const clamped = Math.max(MIN_MIDI, Math.min(MAX_MIDI, midi));
  if (intervals.includes(clamped % 12)) return clamped;
  for (let delta = 1; delta <= 6; delta++) {
    if (clamped + delta <= MAX_MIDI && intervals.includes((clamped + delta) % 12)) {
      return clamped + delta;
    }
    if (clamped - delta >= MIN_MIDI && intervals.includes((clamped - delta) % 12)) {
      return clamped - delta;
    }
  }
  return clamped;
}

export function isNoteInScale(midi: number, scale: ScaleId): boolean {
  const intervals = SCALE_INTERVALS[scale];
  if (!intervals) return true;
  return intervals.includes(((midi % 12) + 12) % 12);
}

export const VOICE_CHARACTERS: VoiceCharacter[] = [
  {
    id: 'soprano',
    name: 'Bright Soprano',
    desc: 'Clear and soaring high register',
    formantShift: 3.2,
    breathiness: 0.22,
    vibrato: 0.52,
    octaveShift: 0,
    harmonyInterval: 4,
    espeakBasePitch: 68,
  },
  {
    id: 'alto',
    name: 'Warm Alto',
    desc: 'Soft and breathy tone',
    formantShift: 1.4,
    breathiness: 0.34,
    vibrato: 0.45,
    octaveShift: 0,
    harmonyInterval: 3,
    espeakBasePitch: 56,
  },
  {
    id: 'baritone',
    name: 'Deep Baritone',
    desc: 'Rich and classic low timbre',
    formantShift: -2.6,
    breathiness: 0.14,
    vibrato: 0.4,
    octaveShift: -1,
    harmonyInterval: 7,
    espeakBasePitch: 36,
  },
  {
    id: 'cyber',
    name: 'Cyber Robot',
    desc: 'Crisp synthesized robotic vocal',
    formantShift: 4.5,
    breathiness: 0.04,
    vibrato: 0.15,
    octaveShift: 0,
    harmonyInterval: 7,
    robotMode: true,
    espeakBasePitch: 60,
  },
  {
    id: 'angel',
    name: 'Angel Choir',
    desc: 'Lush, airy, and spacious',
    formantShift: 2.2,
    breathiness: 0.46,
    vibrato: 0.62,
    octaveShift: 0,
    harmonyInterval: 4,
    espeakBasePitch: 62,
  },
];

let uidCounter = 1;
export function nextNoteId(prefix = 'n'): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

export function getEspeakVoiceCode(lang: SvsLanguageCode): string {
  return LANGUAGE_OPTIONS.find((l) => l.code === lang)?.espeakCode || lang;
}

export const SONG_PRESETS: SongPreset[] = [
  {
    id: 'binh-minh',
    name: 'Sunrise (VI)',
    language: 'vi',
    bpm: 112,
    totalBeats: 16,
    scale: 'c_major',
    lyricsText: 'Nắng sớm lên rồi ta cùng hát vang bài ca bình minh',
    chords: [
      { start: 0, duration: 4, notes: [48, 52, 55] },
      { start: 4, duration: 4, notes: [45, 48, 52] },
      { start: 8, duration: 4, notes: [41, 45, 48] },
      { start: 12, duration: 4, notes: [43, 47, 50] },
    ],
    notes: [
      { id: 'bm-1', pitch: 60, start: 0, duration: 1, lyric: 'Nắng' },
      { id: 'bm-2', pitch: 64, start: 1, duration: 1, lyric: 'sớm' },
      { id: 'bm-3', pitch: 67, start: 2, duration: 1.5, lyric: 'lên' },
      { id: 'bm-4', pitch: 64, start: 3.5, duration: 0.5, lyric: 'rồi' },
      { id: 'bm-5', pitch: 69, start: 4, duration: 1, lyric: 'ta' },
      { id: 'bm-6', pitch: 67, start: 5, duration: 1, lyric: 'cùng' },
      { id: 'bm-7', pitch: 64, start: 6, duration: 2, lyric: 'hát' },
      { id: 'bm-8', pitch: 65, start: 8, duration: 1, lyric: 'vang' },
      { id: 'bm-9', pitch: 64, start: 9, duration: 1, lyric: 'bài' },
      { id: 'bm-10', pitch: 62, start: 10, duration: 1, lyric: 'ca' },
      { id: 'bm-11', pitch: 64, start: 11, duration: 1, lyric: 'bình' },
      { id: 'bm-12', pitch: 62, start: 12, duration: 1.5, lyric: 'minh' },
      { id: 'bm-13', pitch: 67, start: 13.5, duration: 2.5, lyric: 'ơi' },
    ],
    pitchCurve: [
      { beat: 13.5, offset: -0.6 },
      { beat: 13.9, offset: 0.35 },
      { beat: 14.3, offset: 0 },
      { beat: 14.7, offset: 0.2 },
      { beat: 15.2, offset: 0 },
    ],
  },
  {
    id: 'sakura',
    name: 'Sakura (JA)',
    language: 'ja',
    bpm: 96,
    totalBeats: 16,
    scale: 'a_minor',
    lyricsText: 'さ く ら さ く ら や よ い の そ ら は',
    chords: [
      { start: 0, duration: 4, notes: [45, 48, 52] },
      { start: 4, duration: 4, notes: [45, 48, 52] },
      { start: 8, duration: 4, notes: [41, 45, 48] },
      { start: 12, duration: 4, notes: [40, 44, 47] },
    ],
    notes: [
      { id: 'sk-1', pitch: 69, start: 0, duration: 1, lyric: 'さ' },
      { id: 'sk-2', pitch: 69, start: 1, duration: 1, lyric: 'く' },
      { id: 'sk-3', pitch: 71, start: 2, duration: 2, lyric: 'ら' },
      { id: 'sk-4', pitch: 69, start: 4, duration: 1, lyric: 'さ' },
      { id: 'sk-5', pitch: 69, start: 5, duration: 1, lyric: 'く' },
      { id: 'sk-6', pitch: 71, start: 6, duration: 2, lyric: 'ら' },
      { id: 'sk-7', pitch: 69, start: 8, duration: 1, lyric: 'や' },
      { id: 'sk-8', pitch: 71, start: 9, duration: 1, lyric: 'よ' },
      { id: 'sk-9', pitch: 72, start: 10, duration: 1, lyric: 'い' },
      { id: 'sk-10', pitch: 71, start: 11, duration: 1, lyric: 'の' },
      { id: 'sk-11', pitch: 69, start: 12, duration: 1, lyric: 'そ' },
      { id: 'sk-12', pitch: 71, start: 13, duration: 1, lyric: 'ら' },
      { id: 'sk-13', pitch: 69, start: 14, duration: 2, lyric: 'は' },
    ],
  },
  {
    id: 'chuc-mung',
    name: 'Happy Birthday (VI)',
    language: 'vi',
    bpm: 120,
    totalBeats: 16,
    scale: 'c_major',
    lyricsText: 'Chúc mừng sinh nhật bạn nhé chúc mừng bạn mãi vui tươi',
    chords: [
      { start: 0, duration: 4, notes: [48, 52, 55] },
      { start: 4, duration: 4, notes: [43, 47, 50] },
      { start: 8, duration: 4, notes: [43, 47, 50] },
      { start: 12, duration: 4, notes: [48, 52, 55] },
    ],
    notes: [
      { id: 'cm-1', pitch: 60, start: 0, duration: 0.75, lyric: 'Chúc' },
      { id: 'cm-2', pitch: 60, start: 0.75, duration: 0.5, lyric: 'mừng' },
      { id: 'cm-3', pitch: 62, start: 1.25, duration: 1, lyric: 'sinh' },
      { id: 'cm-4', pitch: 60, start: 2.25, duration: 1, lyric: 'nhật' },
      { id: 'cm-5', pitch: 65, start: 3.25, duration: 1, lyric: 'bạn' },
      { id: 'cm-6', pitch: 64, start: 4.25, duration: 2, lyric: 'nhé' },
      { id: 'cm-7', pitch: 60, start: 6.5, duration: 0.75, lyric: 'chúc' },
      { id: 'cm-8', pitch: 60, start: 7.25, duration: 0.5, lyric: 'mừng' },
      { id: 'cm-9', pitch: 62, start: 7.75, duration: 1, lyric: 'bạn' },
      { id: 'cm-10', pitch: 60, start: 8.75, duration: 1, lyric: 'mãi' },
      { id: 'cm-11', pitch: 67, start: 9.75, duration: 1, lyric: 'vui' },
      { id: 'cm-12', pitch: 65, start: 10.75, duration: 2, lyric: 'tươi' },
      { id: 'cm-13', pitch: 64, start: 13, duration: 1, lyric: 'ha' },
      { id: 'cm-14', pitch: 60, start: 14, duration: 2, lyric: 'nha' },
    ],
  },
  {
    id: 'twinkle',
    name: 'Twinkle Star (EN)',
    language: 'en',
    bpm: 108,
    totalBeats: 16,
    scale: 'c_major',
    lyricsText: 'Twin kle twin kle lit tle star how I won der what you are',
    chords: [
      { start: 0, duration: 4, notes: [48, 52, 55] },
      { start: 4, duration: 4, notes: [41, 45, 48] },
      { start: 8, duration: 4, notes: [48, 52, 55] },
      { start: 12, duration: 4, notes: [43, 47, 50] },
    ],
    notes: [
      { id: 'tw-1', pitch: 60, start: 0, duration: 1, lyric: 'Twin' },
      { id: 'tw-2', pitch: 60, start: 1, duration: 1, lyric: 'kle' },
      { id: 'tw-3', pitch: 67, start: 2, duration: 1, lyric: 'twin' },
      { id: 'tw-4', pitch: 67, start: 3, duration: 1, lyric: 'kle' },
      { id: 'tw-5', pitch: 69, start: 4, duration: 1, lyric: 'lit' },
      { id: 'tw-6', pitch: 69, start: 5, duration: 1, lyric: 'tle' },
      { id: 'tw-7', pitch: 67, start: 6, duration: 2, lyric: 'star' },
      { id: 'tw-8', pitch: 65, start: 8, duration: 1, lyric: 'how' },
      { id: 'tw-9', pitch: 65, start: 9, duration: 1, lyric: 'I' },
      { id: 'tw-10', pitch: 64, start: 10, duration: 1, lyric: 'won' },
      { id: 'tw-11', pitch: 64, start: 11, duration: 1, lyric: 'der' },
      { id: 'tw-12', pitch: 62, start: 12, duration: 1, lyric: 'what' },
      { id: 'tw-13', pitch: 62, start: 13, duration: 1, lyric: 'you' },
      { id: 'tw-14', pitch: 60, start: 14, duration: 2, lyric: 'are' },
    ],
  },
  {
    id: 'arirang-ko',
    name: 'Shining Song (KO)',
    language: 'ko',
    bpm: 102,
    totalBeats: 16,
    scale: 'c_pentatonic',
    lyricsText: '사 랑 해 요 노 래 해 요 오 늘 도 빛 나 라',
    chords: [
      { start: 0, duration: 4, notes: [48, 52, 55] },
      { start: 4, duration: 4, notes: [45, 48, 52] },
      { start: 8, duration: 4, notes: [41, 45, 48] },
      { start: 12, duration: 4, notes: [43, 47, 50] },
    ],
    notes: [
      { id: 'ko-1', pitch: 64, start: 0, duration: 1, lyric: '사' },
      { id: 'ko-2', pitch: 67, start: 1, duration: 1, lyric: '랑' },
      { id: 'ko-3', pitch: 69, start: 2, duration: 1, lyric: '해' },
      { id: 'ko-4', pitch: 67, start: 3, duration: 1, lyric: '요' },
      { id: 'ko-5', pitch: 64, start: 4, duration: 1, lyric: '노' },
      { id: 'ko-6', pitch: 62, start: 5, duration: 1, lyric: '래' },
      { id: 'ko-7', pitch: 60, start: 6, duration: 2, lyric: '해' },
      { id: 'ko-8', pitch: 62, start: 8, duration: 1, lyric: '오' },
      { id: 'ko-9', pitch: 64, start: 9, duration: 1, lyric: '늘' },
      { id: 'ko-10', pitch: 67, start: 10, duration: 2, lyric: '도' },
      { id: 'ko-11', pitch: 64, start: 12, duration: 1, lyric: '빛' },
      { id: 'ko-12', pitch: 62, start: 13, duration: 1, lyric: '나' },
      { id: 'ko-13', pitch: 60, start: 14, duration: 2, lyric: '라' },
    ],
  },
];
