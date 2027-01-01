export interface EspeakVoice {
  name: string;
  identifier: string;
  languages: Array<{ priority: number; name: string }>;
}

export interface WordEvent {
  type: string;
  text_position: number;
  word_length: number;
  audio_position: number;
}

export interface SynthesisResult {
  samples: Float32Array;
  sampleRate: number;
  durationSec: number;
  wordEvents: WordEvent[];
}

interface RawEspeakInstance {
  ready: boolean;
  worker: Worker;
  list_voices: (cb: (voices: EspeakVoice[]) => void) => void;
  get_rate: (cb: (rate: number) => void) => void;
  get_pitch: (cb: (pitch: number) => void) => void;
  set_rate: (rate: number) => void;
  set_pitch: (pitch: number) => void;
  set_voice: (voice: string) => void;
  synthesize: (text: string, cb: (samples?: ArrayBuffer, events?: WordEvent[]) => void) => void;
}

declare global {
  interface Window {
    eSpeakNG?: new (workerPath: string, readyCb: () => void) => RawEspeakInstance;
  }
}

const CDN_BASE = 'https://cdn.jsdelivr.net/espeakng.js/latest/';
const SCRIPT_URL = `${CDN_BASE}espeakng.min.js`;

let scriptPromise: Promise<void> | null = null;

function ensureCdnScriptLoaded(): Promise<void> {
  if (typeof window !== 'undefined' && typeof window.eSpeakNG === 'function') {
    return Promise.resolve();
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${SCRIPT_URL}"]`
    );
    if (existing) {
      if (typeof window.eSpeakNG === 'function') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Không thể tải thư viện espeakng.min.js từ CDN.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Không thể tải thư viện espeakng.min.js từ CDN.'));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

function createWorkerBlobUrl(): string {
  // Wrap the CDN worker script so locateFile resolves espeakng.worker.data
  // against jsDelivr and avoids cross-origin Worker restrictions.
  const workerSource = [
    `self.Module = {`,
    `  locateFile: function(path) { return "${CDN_BASE}" + path; },`,
    `  locateFilePackage: function(path) { return "${CDN_BASE}" + path; }`,
    `};`,
    `importScripts("${CDN_BASE}espeakng.worker.js");`,
  ].join('\n');

  const blob = new Blob([workerSource], { type: 'application/javascript' });
  return URL.createObjectURL(blob);
}

class EspeakEngine {
  private instance: RawEspeakInstance | null = null;
  private workerUrl: string | null = null;
  private initPromise: Promise<void> | null = null;
  private sampleRate = 22050;
  private voicesCache: EspeakVoice[] = [];
  private activeQueue: Promise<unknown> = Promise.resolve();

  async init(): Promise<void> {
    if (this.instance && this.instance.ready) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      await ensureCdnScriptLoaded();
      if (typeof window.eSpeakNG !== 'function') {
        throw new Error('Không tìm thấy hàm khởi tạo eSpeakNG từ CDN.');
      }

      this.workerUrl = createWorkerBlobUrl();

      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          reject(
            new Error(
              'Hết thời gian tải dữ liệu giọng nói espeakng.js. Vui lòng kiểm tra kết nối mạng.'
            )
          );
        }, 25000);

        try {
          const ESpeakCtor = window.eSpeakNG!;
          const tts = new ESpeakCtor(this.workerUrl!, () => {
            window.clearTimeout(timeout);
            this.instance = tts;
            resolve();
          });

          tts.worker.addEventListener('error', (err) => {
            window.clearTimeout(timeout);
            reject(
              new Error(
                `Lỗi Web Worker của espeakng.js: ${err.message || 'Không thể khởi tạo'}`
              )
            );
          });
        } catch (err) {
          window.clearTimeout(timeout);
          reject(err);
        }
      });

      this.sampleRate = await this.querySampleRate();
      this.voicesCache = await this.fetchVoices();
    })().catch((err) => {
      this.initPromise = null;
      if (this.workerUrl) {
        URL.revokeObjectURL(this.workerUrl);
        this.workerUrl = null;
      }
      throw err;
    });

    return this.initPromise;
  }

  private querySampleRate(): Promise<number> {
    return new Promise((resolve) => {
      const tts = this.instance;
      if (!tts) {
        resolve(22050);
        return;
      }
      const cbName = `_sr_${Math.random().toString(36).slice(2)}`;
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(22050);
        }
      }, 1500);

      const handler = (evt: MessageEvent) => {
        if (evt.data && evt.data.callback === cbName) {
          tts.worker.removeEventListener('message', handler);
          window.clearTimeout(timer);
          if (!settled) {
            settled = true;
            const sr = Array.isArray(evt.data.result) ? Number(evt.data.result[0]) : 22050;
            resolve(Number.isFinite(sr) && sr > 4000 ? sr : 22050);
          }
        }
      };

      tts.worker.addEventListener('message', handler);
      tts.worker.postMessage({ method: 'get_samplerate', args: [], callback: cbName });
    });
  }

  private fetchVoices(): Promise<EspeakVoice[]> {
    return new Promise((resolve) => {
      if (!this.instance) {
        resolve([]);
        return;
      }
      this.instance.list_voices((voices) => {
        resolve(Array.isArray(voices) ? voices : []);
      });
    });
  }

  getVoices(): EspeakVoice[] {
    return this.voicesCache;
  }

  getSampleRate(): number {
    return this.sampleRate;
  }

  synthesize(
    text: string,
    voice: string,
    rate: number,
    pitch: number
  ): Promise<SynthesisResult> {
    const cleanText = text.trim();
    if (!cleanText) {
      return Promise.reject(new Error('Vui lòng nhập văn bản cần đọc.'));
    }

    const run = async (): Promise<SynthesisResult> => {
      await this.init();
      const tts = this.instance;
      if (!tts) {
        throw new Error('Engine espeakng.js chưa sẵn sàng.');
      }

      const clampedRate = Math.max(80, Math.min(450, Math.round(rate)));
      const clampedPitch = Math.max(0, Math.min(99, Math.round(pitch)));

      // Web Worker processes messages strictly FIFO.
      tts.set_voice(voice);
      tts.set_rate(clampedRate);
      tts.set_pitch(clampedPitch);

      return new Promise<SynthesisResult>((resolve, reject) => {
        const chunks: Float32Array[] = [];
        const wordEvents: WordEvent[] = [];
        let totalMonoSamples = 0;

        const timeout = window.setTimeout(() => {
          reject(new Error('Quá thời gian tổng hợp âm thanh. Hãy thử đoạn văn ngắn hơn.'));
        }, 30000);

        tts.synthesize(cleanText, (samplesBuffer, events) => {
          if (samplesBuffer === undefined) {
            window.clearTimeout(timeout);
            const merged = new Float32Array(totalMonoSamples);
            let offset = 0;
            for (const chunk of chunks) {
              merged.set(chunk, offset);
              offset += chunk.length;
            }
            resolve({
              samples: merged,
              sampleRate: this.sampleRate,
              durationSec: merged.length / this.sampleRate,
              wordEvents,
            });
            return;
          }

          if (samplesBuffer instanceof ArrayBuffer && samplesBuffer.byteLength > 0) {
            // espeakng.worker.js emits interleaved stereo Float32 (L === R).
            const interleaved = new Float32Array(samplesBuffer);
            const monoLength = Math.floor(interleaved.length / 2);
            const mono = new Float32Array(monoLength);
            for (let i = 0; i < monoLength; i++) {
              mono[i] = interleaved[i * 2];
            }
            chunks.push(mono);
            totalMonoSamples += monoLength;
          }

          if (Array.isArray(events)) {
            for (const ev of events) {
              if (ev.type === 'word') {
                wordEvents.push(ev);
              }
            }
          }
        });
      });
    };

    const next = this.activeQueue.then(run, run);
    this.activeQueue = next.catch(() => {});
    return next;
  }

  dispose(): void {
    if (this.instance?.worker) {
      this.instance.worker.terminate();
    }
    this.instance = null;
    this.initPromise = null;
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
  }
}

export const espeakEngine = new EspeakEngine();

/**
 * Encodes mono Float32 PCM samples (-1..1) into a standard 16-bit PCM WAV Blob.
 */
export function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Audio format = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
