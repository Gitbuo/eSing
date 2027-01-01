import { textToIpa } from './ipaConverter';
import type { SvsLanguageCode } from './svsTypes';

export interface FormantFrame {
  f: [number, number, number, number]; // Center frequencies (Hz)
  bw: [number, number, number, number]; // Bandwidths (Hz)
  g: [number, number, number, number]; // Relative gains
}

export interface OnsetConsonant {
  kind: 'none' | 'fricative' | 'plosive' | 'nasal' | 'glide';
  durationSec: number;
  noiseFreq: number;
  noiseQ: number;
  gain: number;
}

export interface CodaConsonant {
  kind: 'none' | 'nasal' | 'stop' | 'glide';
  durationSec: number;
  formant: FormantFrame | null;
}

export interface SyllablePhoneticPlan {
  rawLyric: string;
  ipa: string;
  onset: OnsetConsonant;
  vowelStart: FormantFrame;
  vowelEnd: FormantFrame;
  coda: CodaConsonant;
}

const VOWEL_FORMANTS: Record<string, FormantFrame> = {
  i: { f: [280, 2250, 2900, 3550], bw: [55, 85, 130, 200], g: [1.0, 0.45, 0.28, 0.14] },
  ɪ: { f: [390, 1990, 2550, 3400], bw: [65, 95, 140, 210], g: [1.0, 0.48, 0.25, 0.12] },
  e: { f: [410, 2080, 2680, 3450], bw: [65, 95, 140, 210], g: [1.0, 0.52, 0.28, 0.14] },
  ɛ: { f: [560, 1840, 2550, 3400], bw: [75, 105, 150, 220], g: [1.0, 0.58, 0.28, 0.13] },
  æ: { f: [680, 1680, 2480, 3350], bw: [85, 110, 150, 220], g: [1.0, 0.62, 0.26, 0.12] },
  a: { f: [750, 1280, 2520, 3400], bw: [90, 110, 150, 220], g: [1.0, 0.68, 0.26, 0.13] },
  ɑ: { f: [730, 1120, 2480, 3350], bw: [90, 105, 150, 220], g: [1.0, 0.64, 0.24, 0.12] },
  ɔ: { f: [550, 900, 2460, 3350], bw: [80, 95, 145, 210], g: [1.0, 0.56, 0.22, 0.11] },
  o: { f: [430, 790, 2420, 3300], bw: [70, 85, 140, 210], g: [1.0, 0.48, 0.2, 0.1] },
  u: { f: [310, 740, 2300, 3250], bw: [60, 80, 130, 200], g: [1.0, 0.4, 0.18, 0.09] },
  ʊ: { f: [410, 1020, 2350, 3280], bw: [68, 92, 140, 210], g: [1.0, 0.44, 0.19, 0.1] },
  ɨ: { f: [330, 1420, 2400, 3350], bw: [65, 95, 140, 210], g: [1.0, 0.48, 0.22, 0.11] },
  ə: { f: [500, 1480, 2460, 3350], bw: [75, 100, 145, 210], g: [1.0, 0.52, 0.24, 0.11] },
  ʌ: { f: [620, 1280, 2480, 3350], bw: [80, 105, 145, 210], g: [1.0, 0.56, 0.23, 0.11] },
  ɜ: { f: [490, 1360, 1750, 3200], bw: [75, 100, 135, 210], g: [1.0, 0.5, 0.26, 0.12] },
  y: { f: [300, 1850, 2320, 3300], bw: [60, 90, 135, 200], g: [1.0, 0.45, 0.24, 0.12] },
  ø: { f: [410, 1520, 2360, 3300], bw: [68, 95, 140, 200], g: [1.0, 0.48, 0.22, 0.11] },
  m: { f: [260, 1180, 2240, 3200], bw: [70, 120, 180, 250], g: [0.85, 0.25, 0.12, 0.06] },
  n: { f: [270, 1450, 2350, 3250], bw: [70, 120, 180, 250], g: [0.85, 0.28, 0.14, 0.06] },
  ŋ: { f: [255, 1260, 2280, 3200], bw: [75, 130, 185, 250], g: [0.85, 0.24, 0.12, 0.06] },
};

const TONE_STRIP_REGEX = /[˧˨˩˦˥ˀʔˈˌːˑ̟̃̈̚͡]/g;

function cleanIpaPhonemes(ipa: string): string {
  return ipa
    .replace(/^\/|\/$/g, '')
    .replace(TONE_STRIP_REGEX, '')
    .replace(/ă/g, 'a')
    .replace(/ə̆/g, 'ə')
    .replace(/ɯ/g, 'ɨ')
    .replace(/ɐ/g, 'a')
    .trim();
}

function pickOnset(raw: string, cleanIpa: string): OnsetConsonant {
  const lower = raw.toLowerCase();
  if (
    /^(s|x|sh|ph|f|kh|h|th|ch|tr|gi|d|z|v|さ|し|す|せ|そ|は|ひ|ふ|へ|ほ|ㅅ|ㅆ|ㅎ)/.test(lower) ||
    /^(s|ʃ|ɕ|ʂ|f|ɸ|x|h|ç|tɕ|tʃ|z|v|θ|ð|ʒ|ʐ)/.test(cleanIpa)
  ) {
    let noiseFreq = 4200;
    let noiseQ = 2.6;
    let durationSec = 0.065;
    let gain = 0.22;

    if (/^(s|x|ɕ)/.test(cleanIpa) || /^(s|x)/.test(lower)) {
      noiseFreq = 5600;
      noiseQ = 3.2;
      durationSec = 0.075;
      gain = 0.24;
    } else if (/^(ʃ|tɕ|tʃ|ʂ|ʐ)/.test(cleanIpa) || /^(sh|ch|tr)/.test(lower)) {
      noiseFreq = 3200;
      noiseQ = 2.4;
      durationSec = 0.07;
      gain = 0.22;
    } else if (/^(h|x|ç)/.test(cleanIpa) || /^(h|kh)/.test(lower)) {
      noiseFreq = 1800;
      noiseQ = 1.4;
      durationSec = 0.06;
      gain = 0.18;
    } else if (/^(f|v|ɸ)/.test(cleanIpa) || /^(ph|f|v)/.test(lower)) {
      noiseFreq = 2600;
      noiseQ = 1.2;
      durationSec = 0.055;
      gain = 0.16;
    } else if (/^tʰ/.test(cleanIpa) || /^th/.test(lower)) {
      noiseFreq = 2900;
      noiseQ = 1.8;
      durationSec = 0.065;
      gain = 0.22;
    }
    return { kind: 'fricative', durationSec, noiseFreq, noiseQ, gain };
  }

  if (/^(p|t|k|c|b|ɓ|ɗ|đ|g|ɣ|d)/.test(lower) || /^(p|t|k|ɓ|b|ɗ|d|ɡ|ɣ)/.test(cleanIpa)) {
    let noiseFreq = 1600;
    if (/^(t|ɗ|đ)/.test(lower) || /^t|^ɗ/.test(cleanIpa)) noiseFreq = 2800;
    if (/^(p|b|ɓ)/.test(lower) || /^p|^ɓ/.test(cleanIpa)) noiseFreq = 900;
    return { kind: 'plosive', durationSec: 0.032, noiseFreq, noiseQ: 2.0, gain: 0.24 };
  }

  if (/^(m|n|nh|ng|ngh)/.test(lower) || /^(m|n|ɲ|ŋ|ɴ)/.test(cleanIpa)) {
    return { kind: 'nasal', durationSec: 0.05, noiseFreq: 600, noiseQ: 1.0, gain: 0.08 };
  }

  if (/^(l|r|w|qu|y|j)/.test(lower) || /^(l|ɾ|r|w|j)/.test(cleanIpa)) {
    return { kind: 'glide', durationSec: 0.045, noiseFreq: 900, noiseQ: 1.2, gain: 0.05 };
  }

  return { kind: 'none', durationSec: 0, noiseFreq: 1000, noiseQ: 1.0, gain: 0 };
}

function extractVowelFrames(cleanIpa: string): [FormantFrame, FormantFrame] {
  const found: FormantFrame[] = [];
  for (const ch of cleanIpa) {
    if (ch === 'i' || ch === 'j') found.push(VOWEL_FORMANTS.i);
    else if (ch === 'ɪ') found.push(VOWEL_FORMANTS.ɪ);
    else if (ch === 'e') found.push(VOWEL_FORMANTS.e);
    else if (ch === 'ɛ') found.push(VOWEL_FORMANTS.ɛ);
    else if (ch === 'æ') found.push(VOWEL_FORMANTS.æ);
    else if (ch === 'a') found.push(VOWEL_FORMANTS.a);
    else if (ch === 'ɑ') found.push(VOWEL_FORMANTS.ɑ);
    else if (ch === 'ɔ') found.push(VOWEL_FORMANTS.ɔ);
    else if (ch === 'o') found.push(VOWEL_FORMANTS.o);
    else if (ch === 'u' || ch === 'w') found.push(VOWEL_FORMANTS.u);
    else if (ch === 'ʊ') found.push(VOWEL_FORMANTS.ʊ);
    else if (ch === 'ɨ') found.push(VOWEL_FORMANTS.ɨ);
    else if (ch === 'ə') found.push(VOWEL_FORMANTS.ə);
    else if (ch === 'ʌ') found.push(VOWEL_FORMANTS.ʌ);
    else if (ch === 'ɜ') found.push(VOWEL_FORMANTS.ɜ);
    else if (ch === 'y') found.push(VOWEL_FORMANTS.y);
    else if (ch === 'ø') found.push(VOWEL_FORMANTS.ø);
  }

  if (found.length === 0) return [VOWEL_FORMANTS.a, VOWEL_FORMANTS.a];
  if (found.length === 1) return [found[0], found[0]];
  return [found[0], found[found.length - 1]];
}

function pickCoda(raw: string, cleanIpa: string): CodaConsonant {
  const lower = raw.toLowerCase();
  if (/(ng|nh|m|n|ん)$/.test(lower) || /[mnɲŋɴ]$/.test(cleanIpa)) {
    const key = cleanIpa.endsWith('m') || lower.endsWith('m')
      ? 'm'
      : cleanIpa.endsWith('n') || lower.endsWith('n')
        ? 'n'
        : 'ŋ';
    return { kind: 'nasal', durationSec: 0.085, formant: VOWEL_FORMANTS[key] };
  }
  if (/(p|t|c|ch|k)$/.test(lower) || /[ptk]$/.test(cleanIpa)) {
    return { kind: 'stop', durationSec: 0.035, formant: null };
  }
  if (/[jw]$/.test(cleanIpa)) {
    return {
      kind: 'glide',
      durationSec: 0.09,
      formant: cleanIpa.endsWith('j') ? VOWEL_FORMANTS.i : VOWEL_FORMANTS.u,
    };
  }
  return { kind: 'none', durationSec: 0, formant: null };
}

export function analyzeSyllable(rawLyric: string, language: SvsLanguageCode): SyllablePhoneticPlan {
  const trimmed = rawLyric.trim() || 'la';
  const ipaResult = textToIpa(trimmed, language);
  const token = ipaResult.tokens.find((t) => !t.isPunctuation);
  const rawIpa = token ? token.ipa : 'laː';
  const cleanIpa = cleanIpaPhonemes(rawIpa);

  const onset = pickOnset(trimmed, cleanIpa);
  const [vowelStart, vowelEnd] = extractVowelFrames(cleanIpa);
  const coda = pickCoda(trimmed, cleanIpa);

  return { rawLyric: trimmed, ipa: rawIpa, onset, vowelStart, vowelEnd, coda };
}
