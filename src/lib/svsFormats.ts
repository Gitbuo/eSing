import {
  nextNoteId,
  type BackingChord,
  type PitchPoint,
  type SvsLanguageCode,
  type SvsNote,
  type TempoEvent,
} from './svsTypes';

export interface ImportedTrack {
  name: string;
  notes: SvsNote[];
  pitchCurve: PitchPoint[];
  language?: SvsLanguageCode;
  volume?: number;
  pan?: number;
  muted?: boolean;
  mode?: 'formant' | 'espeak';
  formantShift?: number;
  octaveShift?: number;
}

export interface ImportedProject {
  format: string;
  name: string;
  bpm: number;
  notes: SvsNote[];
  pitchCurve: PitchPoint[];
  language?: SvsLanguageCode;
  chords?: BackingChord[];
  tracks?: ImportedTrack[];
  tempoEvents?: TempoEvent[];
  beatsPerBar?: number;
}

export type ExportFormatId =
  | 'ust'
  | 'ustx'
  | 'svp'
  | 'vsqx'
  | 'vpr'
  | 'musicxml'
  | 'mid'
  | 'esing';

export const EXPORT_FORMATS: Array<{ id: ExportFormatId; ext: string; label: string }> = [
  { id: 'ust', ext: '.ust', label: 'UTAU (.ust)' },
  { id: 'ustx', ext: '.ustx', label: 'OpenUtau (.ustx)' },
  { id: 'svp', ext: '.svp', label: 'Synthesizer V (.svp)' },
  { id: 'vsqx', ext: '.vsqx', label: 'VOCALOID4 (.vsqx)' },
  { id: 'vpr', ext: '.vpr', label: 'VOCALOID5/6 (.vpr)' },
  { id: 'musicxml', ext: '.musicxml', label: 'MusicXML (.musicxml)' },
  { id: 'mid', ext: '.mid', label: 'MIDI (.mid)' },
  { id: 'esing', ext: '.esing.json', label: 'eSing Project (.esing.json)' },
];

const UST_TICKS_PER_BEAT = 480;
const SVP_BLICKS_PER_BEAT = 705_600_000;
const VSQX_TICKS_PER_BEAT = 480;

function detectLanguageFromLyrics(notes: SvsNote[]): SvsLanguageCode {
  const joined = notes.map((n) => n.lyric).join(' ');
  if (/[\u3040-\u30FF]/.test(joined)) return 'ja';
  if (/[\uAC00-\uD7A3]/.test(joined)) return 'ko';
  if (/[\u0400-\u04FF]/.test(joined)) return 'ru';
  if (/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(joined)) return 'vi';
  return 'en';
}

/* ===========================
 *  1. UTAU (.ust)
 * =========================== */
export function parseUst(text: string, filename = 'project.ust'): ImportedProject {
  const lines = text.split(/\r?\n/);
  let bpm = 120;
  let cursorTick = 0;
  const notes: SvsNote[] = [];

  let inSection = '';
  let length = 480;
  let lyric = 'a';
  let noteNum = 60;

  const flush = () => {
    if (!/^\d+$/.test(inSection)) return;
    if (lyric !== 'R' && lyric !== 'r' && lyric.trim() !== '') {
      notes.push({
        id: nextNoteId('ust'),
        pitch: Math.max(12, Math.min(108, noteNum)),
        start: Number((cursorTick / UST_TICKS_PER_BEAT).toFixed(4)),
        duration: Math.max(0.125, Number((length / UST_TICKS_PER_BEAT).toFixed(4))),
        lyric: lyric.trim(),
      });
    }
    cursorTick += Math.max(0, length);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('[#') && line.endsWith(']')) {
      flush();
      inSection = line.slice(2, -1);
      length = 480;
      lyric = 'a';
      noteNum = 60;
      continue;
    }
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();

    if (inSection === 'SETTING' && key === 'Tempo') {
      const parsed = parseFloat(val.replace(',', '.'));
      if (Number.isFinite(parsed) && parsed > 20) bpm = Math.round(parsed);
    } else if (/^\d+$/.test(inSection)) {
      if (key === 'Length') length = parseInt(val, 10) || 480;
      if (key === 'Lyric') lyric = val;
      if (key === 'NoteNum') noteNum = parseInt(val, 10) || 60;
    }
  }
  flush();

  return {
    format: 'UTAU (.ust)',
    name: filename.replace(/\.ust$/i, ''),
    bpm,
    notes,
    pitchCurve: [],
    language: detectLanguageFromLyrics(notes),
  };
}

export function exportUst(notes: SvsNote[], bpm: number, name = 'eSing'): string {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const out: string[] = [
    '[#VERSION]',
    'UST Version1.2',
    '[#SETTING]',
    `Tempo=${bpm.toFixed(2)}`,
    'Tracks=1',
    `ProjectName=${name}`,
    'VoiceDir=%VOICE%',
    'OutFile=output.wav',
    'Mode2=True',
  ];

  let cursorTick = 0;
  let index = 0;
  const pad = (n: number) => String(n).padStart(4, '0');

  for (const n of sorted) {
    const startTick = Math.round(n.start * UST_TICKS_PER_BEAT);
    const durTick = Math.max(60, Math.round(n.duration * UST_TICKS_PER_BEAT));
    if (startTick > cursorTick) {
      out.push(`[#${pad(index++)}]`);
      out.push(`Length=${startTick - cursorTick}`);
      out.push('Lyric=R');
      out.push('NoteNum=60');
      cursorTick = startTick;
    }
    out.push(`[#${pad(index++)}]`);
    out.push(`Length=${durTick}`);
    out.push(`Lyric=${n.lyric || 'la'}`);
    out.push(`NoteNum=${Math.round(n.pitch)}`);
    out.push('Intensity=100');
    out.push('Modulation=0');
    cursorTick = startTick + durTick;
  }

  out.push('[#TRACKEND]');
  return out.join('\r\n');
}

/* ===========================
 *  2. OpenUtau (.ustx)
 * =========================== */
export function parseUstx(text: string, filename = 'project.ustx'): ImportedProject {
  // OpenUtau supports JSON or YAML; try JSON first
  try {
    const data = JSON.parse(text);
    const res = Number(data?.resolution) > 0 ? Number(data.resolution) : UST_TICKS_PER_BEAT;
    const rawTempos = Array.isArray(data?.tempos) ? data.tempos : [];
    const sortedTempos = [...rawTempos]
      .filter((t) => Number.isFinite(Number(t?.bpm)))
      .sort((a, b) => Number(a?.position ?? 0) - Number(b?.position ?? 0));
    const bpm = Number(sortedTempos[0]?.bpm || data?.bpm || 120);
    const tempoEvents: TempoEvent[] = sortedTempos
      .filter((t) => Number(t?.position ?? 0) > 0)
      .map((t) => ({
        id: nextNoteId('tmp'),
        beat: Number(t.position) / res,
        bpm: Math.max(40, Math.min(260, Math.round(Number(t.bpm)))),
      }));
    const beatsPerBar = Number(data?.time_signatures?.[0]?.beat_per_bar) || 4;
    const parts = Array.isArray(data?.voice_parts) ? data.voice_parts : [];
    const importedTracks: ImportedTrack[] = [];

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const partOffset = Number(part?.position ?? 0) / res;
      const partNotes: SvsNote[] = [];
      for (const n of part?.notes || []) {
        partNotes.push({
          id: nextNoteId('ustx'),
          pitch: Math.max(12, Math.min(108, Number(n.tone ?? n.pitch ?? 60))),
          start: partOffset + Number(n.position ?? 0) / res,
          duration: Math.max(0.0625, Number(n.duration ?? res) / res),
          lyric: String(n.lyric ?? 'la'),
        });
      }
      if (partNotes.length > 0) {
        importedTracks.push({
          name: String(part?.name || `Part ${i + 1}`),
          notes: partNotes,
          pitchCurve: [],
          language: detectLanguageFromLyrics(partNotes),
        });
      }
    }

    if (importedTracks.length === 0 && Array.isArray(data?.notes)) {
      const partNotes: SvsNote[] = data.notes.map((n: Record<string, unknown>) => ({
        id: nextNoteId('ustx'),
        pitch: Math.max(12, Math.min(108, Number(n.tone ?? n.pitch ?? 60))),
        start: Number(n.position ?? 0) / res,
        duration: Math.max(0.0625, Number(n.duration ?? res) / res),
        lyric: String(n.lyric ?? 'la'),
      }));
      importedTracks.push({
        name: data?.name || filename.replace(/\.ustx$/i, ''),
        notes: partNotes,
        pitchCurve: [],
        language: detectLanguageFromLyrics(partNotes),
      });
    }

    const first = importedTracks[0];
    return {
      format: 'OpenUtau (.ustx)',
      name: data?.name || filename.replace(/\.ustx$/i, ''),
      bpm: Math.round(bpm),
      notes: first?.notes || [],
      pitchCurve: first?.pitchCurve || [],
      language: first?.language || 'en',
      tracks: importedTracks,
      tempoEvents,
      beatsPerBar,
    };
  } catch {
    // Parse standard OpenUtau YAML subset
    const bpmMatch = text.match(/bpm:\s*([0-9.]+)/i);
    const bpm = bpmMatch ? Math.round(parseFloat(bpmMatch[1])) : 120;
    const notes: SvsNote[] = [];
    const blocks = text.split(/\n\s*-\s*position:\s*/).slice(1);
    for (const block of blocks) {
      const posMatch = block.match(/^([0-9]+)/);
      const durMatch = block.match(/duration:\s*([0-9]+)/);
      const toneMatch = block.match(/tone:\s*([0-9]+)/);
      const lyricMatch = block.match(/lyric:\s*["']?([^"'\r\n]+)["']?/);
      if (posMatch && durMatch && toneMatch) {
        notes.push({
          id: nextNoteId('ustx'),
          start: parseInt(posMatch[1], 10) / UST_TICKS_PER_BEAT,
          duration: Math.max(0.125, parseInt(durMatch[1], 10) / UST_TICKS_PER_BEAT),
          pitch: parseInt(toneMatch[1], 10),
          lyric: (lyricMatch?.[1] || 'la').trim(),
        });
      }
    }
    return {
      format: 'OpenUtau (.ustx)',
      name: filename.replace(/\.ustx$/i, ''),
      bpm,
      notes,
      pitchCurve: [],
      language: detectLanguageFromLyrics(notes),
    };
  }
}

export function exportUstx(
  notes: SvsNote[],
  bpm: number,
  pitchCurve: PitchPoint[] = [],
  name = 'eSing'
): string {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const lines: string[] = [
    `name: "${name}"`,
    'comment: "Exported from eSing SVS"',
    'ustx_version: "0.6"',
    'resolution: 480',
    'tempos:',
    `  - position: 0`,
    `    bpm: ${bpm}`,
    'time_signatures:',
    '  - bar_position: 0',
    '    beat_per_bar: 4',
    '    beat_unit: 4',
    'voice_parts:',
    `  - name: "${name}"`,
    '    track_no: 0',
    '    position: 0',
    '    notes:',
  ];

  for (const n of sorted) {
    lines.push(`      - position: ${Math.round(n.start * UST_TICKS_PER_BEAT)}`);
    lines.push(`        duration: ${Math.max(60, Math.round(n.duration * UST_TICKS_PER_BEAT))}`);
    lines.push(`        tone: ${Math.round(n.pitch)}`);
    lines.push(`        lyric: "${(n.lyric || 'la').replace(/"/g, '\\"')}"`);
    lines.push('        pitch:');
    lines.push('          snap_first: true');
    lines.push('          data:');
    lines.push('            - {x: -40, y: 0, shape: io}');
    lines.push('            - {x: 40, y: 0, shape: io}');
  }

  if (pitchCurve.length > 0) {
    lines.push('    curves:');
    lines.push('      - xs:');
    for (const p of pitchCurve) lines.push(`          - ${Math.round(p.beat * UST_TICKS_PER_BEAT)}`);
    lines.push('        ys:');
    for (const p of pitchCurve) lines.push(`          - ${Math.round(p.offset * 100)}`);
    lines.push('        abbr: pitd');
  }

  return lines.join('\n');
}

/* ===========================
 *  3. Synthesizer V (.svp)
 * =========================== */
export function parseSvp(text: string, filename = 'project.svp'): ImportedProject {
  const data = JSON.parse(text);
  const rawTempos = Array.isArray(data?.time?.tempo) ? data.time.tempo : [];
  const sortedTempos = [...rawTempos]
    .filter((t) => Number.isFinite(Number(t?.bpm)))
    .sort((a, b) => Number(a?.position ?? 0) - Number(b?.position ?? 0));
  const bpm = Number(sortedTempos[0]?.bpm || 120);
  const tempoEvents: TempoEvent[] = sortedTempos
    .filter((t) => Number(t?.position ?? 0) > 0)
    .map((t) => ({
      id: nextNoteId('tmp'),
      beat: Number(t.position) / SVP_BLICKS_PER_BEAT,
      bpm: Math.max(40, Math.min(260, Math.round(Number(t.bpm)))),
    }));
  const beatsPerBar = Number(data?.time?.meter?.[0]?.numerator) || 4;
  const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
  const importedTracks: ImportedTrack[] = [];

  for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
    const tr = tracks[tIdx];
    const rawNotes = tr?.mainGroup?.notes || [];
    const trackNotes: SvsNote[] = [];
    for (const n of rawNotes) {
      trackNotes.push({
        id: nextNoteId('svp'),
        pitch: Math.max(12, Math.min(108, Number(n.pitch ?? 60))),
        start: Number(n.onset ?? 0) / SVP_BLICKS_PER_BEAT,
        duration: Math.max(0.0625, Number(n.duration ?? SVP_BLICKS_PER_BEAT) / SVP_BLICKS_PER_BEAT),
        lyric: String(n.lyrics ?? n.lyric ?? 'la'),
      });
    }
    const pitchCurve: PitchPoint[] = [];
    const pts = tr?.mainGroup?.parameters?.pitchDelta?.points;
    if (Array.isArray(pts) && pts.length >= 2) {
      for (let i = 0; i + 1 < pts.length; i += 2) {
        pitchCurve.push({
          beat: Number(pts[i]) / SVP_BLICKS_PER_BEAT,
          offset: Number(pts[i + 1]) / 100,
        });
      }
    }
    if (trackNotes.length > 0) {
      importedTracks.push({
        name: String(tr?.name || `Track ${tIdx + 1}`),
        notes: trackNotes,
        pitchCurve,
        language: detectLanguageFromLyrics(trackNotes),
      });
    }
  }

  const first = importedTracks[0];
  return {
    format: 'Synthesizer V (.svp)',
    name: first?.name || filename.replace(/\.svp$/i, ''),
    bpm: Math.round(bpm),
    notes: first?.notes || [],
    pitchCurve: first?.pitchCurve || [],
    language: first?.language || 'en',
    tracks: importedTracks,
    tempoEvents,
    beatsPerBar,
  };
}

export function exportSvp(
  notes: SvsNote[],
  bpm: number,
  pitchCurve: PitchPoint[] = [],
  name = 'eSing'
): string {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const flatPoints: number[] = [];
  for (const p of pitchCurve) {
    flatPoints.push(Math.round(p.beat * SVP_BLICKS_PER_BEAT));
    flatPoints.push(Math.round(p.offset * 100));
  }

  const project = {
    version: 147,
    time: {
      meter: [{ index: 0, numerator: 4, denominator: 4 }],
      tempo: [{ position: 0, bpm }],
    },
    library: [],
    tracks: [
      {
        name,
        dispColor: 'ff14b8a6',
        dispOrder: 0,
        renderEnabled: true,
        mixer: { gainDecibel: 0, pan: 0, mute: false, solo: false, display: true },
        mainGroup: {
          name: 'main',
          uuid: '00000000-0000-4000-8000-000000000001',
          parameters: {
            pitchDelta: { mode: 'cubic', points: flatPoints },
            vibratoEnv: { mode: 'cubic', points: [] },
            loudness: { mode: 'cubic', points: [] },
            tension: { mode: 'cubic', points: [] },
            breathiness: { mode: 'cubic', points: [] },
            voicing: { mode: 'cubic', points: [] },
            gender: { mode: 'cubic', points: [] },
          },
          notes: sorted.map((n) => ({
            onset: Math.round(n.start * SVP_BLICKS_PER_BEAT),
            duration: Math.max(Math.round(0.125 * SVP_BLICKS_PER_BEAT), Math.round(n.duration * SVP_BLICKS_PER_BEAT)),
            lyrics: n.lyric || 'la',
            phonemes: '',
            pitch: Math.round(n.pitch),
            detune: 0,
            attributes: {},
          })),
        },
        mainRef: {
          groupID: '00000000-0000-4000-8000-000000000001',
          blickAbsoluteBegin: 0,
          blickAbsoluteEnd: -1,
          blickOffset: 0,
          pitchOffset: 0,
          isInstrumental: false,
        },
        groups: [],
      },
    ],
    renderConfig: {
      destination: '',
      filename: name,
      numChannels: 2,
      aspirationFormat: 'noAspiration',
      bitDepth: 16,
      sampleRate: 44100,
      exportMixDown: true,
    },
  };

  return JSON.stringify(project, null, 2);
}

/* ===========================
 *  4. VOCALOID4 (.vsqx)
 * =========================== */
export function parseVsqx(text: string, filename = 'project.vsqx'): ImportedProject {
  const parser = new DOMParser();
  const xml = parser.parseFromString(text, 'application/xml');
  const tempoEl = xml.querySelector('tempo > v');
  const bpm = tempoEl ? Math.round(parseInt(tempoEl.textContent || '12000', 10) / 100) : 120;

  const partOffsetEl = xml.querySelector('vsPart > t');
  const partOffset = partOffsetEl ? parseInt(partOffsetEl.textContent || '0', 10) : 0;

  const notes: SvsNote[] = [];
  const noteEls = Array.from(xml.querySelectorAll('vsPart > note, musicalPart > note'));

  for (const el of noteEls) {
    const t = parseInt(el.querySelector('t')?.textContent || '0', 10);
    const dur = parseInt(el.querySelector('dur')?.textContent || '480', 10);
    const n = parseInt(el.querySelector('n')?.textContent || '60', 10);
    const y = el.querySelector('y')?.textContent?.trim() || 'la';
    notes.push({
      id: nextNoteId('vsqx'),
      start: Math.max(0, (t + partOffset) / VSQX_TICKS_PER_BEAT),
      duration: Math.max(0.125, dur / VSQX_TICKS_PER_BEAT),
      pitch: Math.max(12, Math.min(108, n)),
      lyric: y,
    });
  }

  // Shift so earliest note isn't miles down the bar timeline
  if (notes.length > 0) {
    const minStart = Math.min(...notes.map((n) => n.start));
    if (minStart >= 8) {
      const shift = Math.floor(minStart / 4) * 4;
      for (const n of notes) n.start = Number((n.start - shift).toFixed(4));
    }
  }

  return {
    format: 'VOCALOID (.vsqx)',
    name: filename.replace(/\.vsqx$/i, ''),
    bpm,
    notes,
    pitchCurve: [],
    language: detectLanguageFromLyrics(notes),
  };
}

export function exportVsqx(notes: SvsNote[], bpm: number, name = 'eSing'): string {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const totalTicks = Math.max(
    VSQX_TICKS_PER_BEAT * 16,
    ...sorted.map((n) => Math.round((n.start + n.duration) * VSQX_TICKS_PER_BEAT))
  );

  const noteXml = sorted
    .map((n) => {
      const t = Math.round(n.start * VSQX_TICKS_PER_BEAT);
      const dur = Math.max(60, Math.round(n.duration * VSQX_TICKS_PER_BEAT));
      return [
        '      <note>',
        `        <t>${t}</t>`,
        `        <dur>${dur}</dur>`,
        `        <n>${Math.round(n.pitch)}</n>`,
        '        <v>64</v>',
        `        <y><![CDATA[${n.lyric || 'la'}]]></y>`,
        `        <p><![CDATA[a]]></p>`,
        '      </note>',
      ].join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<vsq4 xmlns="http://www.yamaha.co.jp/vocaloid/schema/vsq4/" version="4.0.0.3">
  <vender><![CDATA[eSing]]></vender>
  <masterTrack>
    <seqName><![CDATA[${esc(name)}]]></seqName>
    <resolution>${VSQX_TICKS_PER_BEAT}</resolution>
    <preMeasure>0</preMeasure>
    <timeSig><m>0</m><nu>4</nu><de>4</de></timeSig>
    <tempo><t>0</t><v>${Math.round(bpm * 100)}</v></tempo>
  </masterTrack>
  <vsTrack>
    <tNo>0</tNo>
    <name><![CDATA[${esc(name)}]]></name>
    <vsPart>
      <t>0</t>
      <playTime>${totalTicks}</playTime>
      <name><![CDATA[Lead]]></name>
      <sPlug><id>ACA9C502-A04B-42b5-B2EB-5CEA36D16FCE</id><name>VOCALOID2 Compatible Style</name><version>3.0.0.1</version></sPlug>
      <pStyle><v id="accent">50</v><v id="bendDep">8</v><v id="bendLen">0</v><v id="decay">50</v><v id="fallPort">0</v><v id="opening">127</v><v id="risePort">0</v></pStyle>
${noteXml}
    </vsPart>
  </vsTrack>
</vsq4>`;
}

/* ===========================
 *  5. VOCALOID5/6 (.vpr)
 * =========================== */
export function parseVpr(text: string, filename = 'project.vpr'): ImportedProject {
  const data = JSON.parse(text);
  const tempoVal = data?.masterTrack?.tempo?.events?.[0]?.value ?? 12000;
  const bpm = Math.round(Number(tempoVal) / 100);
  const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
  const importedTracks: ImportedTrack[] = [];

  for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
    const tr = tracks[tIdx];
    const trackNotes: SvsNote[] = [];
    const parts = Array.isArray(tr?.parts) ? tr.parts : [];
    for (const part of parts) {
      const partPos = Number(part?.pos ?? 0);
      const rawNotes = Array.isArray(part?.notes) ? part.notes : [];
      for (const n of rawNotes) {
        trackNotes.push({
          id: nextNoteId('vpr'),
          start: Math.max(0, (Number(n.pos ?? 0) + partPos) / VSQX_TICKS_PER_BEAT),
          duration: Math.max(0.125, Number(n.duration ?? 480) / VSQX_TICKS_PER_BEAT),
          pitch: Math.max(12, Math.min(108, Number(n.number ?? 60))),
          lyric: String(n.lyric ?? 'la'),
        });
      }
    }
    if (trackNotes.length > 0) {
      importedTracks.push({
        name: String(tr?.name || `Track ${tIdx + 1}`),
        notes: trackNotes,
        pitchCurve: [],
        language: detectLanguageFromLyrics(trackNotes),
      });
    }
  }

  const first = importedTracks[0];
  return {
    format: 'VOCALOID5/6 (.vpr)',
    name: data?.title || filename.replace(/\.vpr$/i, ''),
    bpm,
    notes: first?.notes || [],
    pitchCurve: [],
    language: first?.language || 'en',
    tracks: importedTracks,
  };
}

export function exportVpr(notes: SvsNote[], bpm: number, name = 'eSing'): string {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const totalTicks = Math.max(
    VSQX_TICKS_PER_BEAT * 16,
    ...sorted.map((n) => Math.round((n.start + n.duration) * VSQX_TICKS_PER_BEAT))
  );

  return JSON.stringify(
    {
      version: { major: 5, minor: 0, revision: 0 },
      vender: 'eSing',
      title: name,
      masterTrack: {
        samplingRate: 44100,
        loop: { isEnabled: false, begin: 0, end: totalTicks },
        tempo: {
          isFolded: false,
          height: 0,
          global: { isEnabled: false, value: Math.round(bpm * 100) },
          events: [{ pos: 0, value: Math.round(bpm * 100) }],
        },
        timeSig: {
          isFolded: false,
          events: [{ bar: 0, numer: 4, denom: 4 }],
        },
      },
      tracks: [
        {
          type: 0,
          name,
          color: 0,
          busNo: 0,
          isFolded: false,
          height: 1,
          volume: { isFolded: false, height: 0, events: [{ pos: 0, value: 0 }] },
          panpot: { isFolded: false, height: 0, events: [{ pos: 0, value: 0 }] },
          isMuted: false,
          isSoloMode: false,
          parts: [
            {
              pos: 0,
              duration: totalTicks,
              styleName: 'No Effect',
              voice: { compID: 'default', langID: 0 },
              notes: sorted.map((n) => ({
                lyric: n.lyric || 'la',
                phoneme: 'a',
                isProtected: false,
                pos: Math.round(n.start * VSQX_TICKS_PER_BEAT),
                duration: Math.max(60, Math.round(n.duration * VSQX_TICKS_PER_BEAT)),
                number: Math.round(n.pitch),
                velocity: 64,
              })),
            },
          ],
        },
      ],
    },
    null,
    2
  );
}

/* ===========================
 *  6. MusicXML (.musicxml / .xml)
 * =========================== */
const STEP_TO_SEMITONE: Record<string, number> = {
  C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11,
};

export function parseMusicXml(text: string, filename = 'score.musicxml'): ImportedProject {
  const parser = new DOMParser();
  const xml = parser.parseFromString(text, 'application/xml');
  const tempoEl = xml.querySelector('sound[tempo]');
  const bpm = tempoEl ? Math.round(parseFloat(tempoEl.getAttribute('tempo') || '120')) : 120;

  let divisions = 1;
  let cursorBeat = 0;
  const notes: SvsNote[] = [];

  for (const measure of Array.from(xml.querySelectorAll('measure'))) {
    const divEl = measure.querySelector('attributes > divisions');
    if (divEl) divisions = Math.max(1, parseInt(divEl.textContent || '1', 10));

    for (const noteEl of Array.from(measure.querySelectorAll('note'))) {
      const dur = parseFloat(noteEl.querySelector('duration')?.textContent || '1') / divisions;
      const isRest = noteEl.querySelector('rest') !== null;
      const isChord = noteEl.querySelector('chord') !== null;

      if (!isRest) {
        const step = noteEl.querySelector('pitch > step')?.textContent?.trim() || 'C';
        const alter = parseInt(noteEl.querySelector('pitch > alter')?.textContent || '0', 10);
        const octave = parseInt(noteEl.querySelector('pitch > octave')?.textContent || '4', 10);
        const midi = (octave + 1) * 12 + (STEP_TO_SEMITONE[step] ?? 0) + alter;
        const lyric = noteEl.querySelector('lyric > text')?.textContent?.trim() || 'la';

        notes.push({
          id: nextNoteId('mxml'),
          pitch: midi,
          start: isChord && notes.length > 0 ? notes[notes.length - 1].start : cursorBeat,
          duration: Math.max(0.125, dur),
          lyric,
        });
      }
      if (!isChord) cursorBeat += Math.max(0, dur);
    }
  }

  return {
    format: 'MusicXML (.musicxml)',
    name: filename.replace(/\.(musicxml|xml)$/i, ''),
    bpm,
    notes,
    pitchCurve: [],
    language: detectLanguageFromLyrics(notes),
  };
}

export function exportMusicXml(notes: SvsNote[], bpm: number, name = 'eSing'): string {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const steps = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
  const alters = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  const div = 4;

  const noteXml = sorted
    .map((n) => {
      const m = Math.round(n.pitch);
      const semi = ((m % 12) + 12) % 12;
      const octave = Math.floor(m / 12) - 1;
      const dur = Math.max(1, Math.round(n.duration * div));
      const safeLyric = (n.lyric || 'la')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `      <note>
        <pitch><step>${steps[semi]}</step>${alters[semi] ? `<alter>${alters[semi]}</alter>` : ''}<octave>${octave}</octave></pitch>
        <duration>${dur}</duration>
        <lyric number="1"><text>${safeLyric}</text></lyric>
      </note>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>${name}</work-title></work>
  <part-list><score-part id="P1"><part-name>Vocal</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>${div}</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <sound tempo="${bpm}"/>
${noteXml}
    </measure>
  </part>
</score-partwise>`;
}

/* ===========================
 *  7. Standard MIDI (.mid)
 * =========================== */
function writeVlq(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

export function exportMidiBlob(notes: SvsNote[], bpm: number, pitchCurve: PitchPoint[] = []): Blob {
  const tpq = 480;
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const events: Array<{ tick: number; bytes: number[] }> = [];

  // Tempo meta event
  const mpqn = Math.round(60_000_000 / Math.max(30, bpm));
  events.push({
    tick: 0,
    bytes: [0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff],
  });

  const encoder = new TextEncoder();
  for (const n of sorted) {
    const startTick = Math.round(n.start * tpq);
    const endTick = startTick + Math.max(60, Math.round(n.duration * tpq));
    const lyricBytes = Array.from(encoder.encode(n.lyric || 'la'));
    events.push({ tick: startTick, bytes: [0xff, 0x05, ...writeVlq(lyricBytes.length), ...lyricBytes] });
    events.push({ tick: startTick, bytes: [0x90, Math.round(n.pitch) & 0x7f, 100] });
    events.push({ tick: endTick, bytes: [0x80, Math.round(n.pitch) & 0x7f, 0] });
  }

  for (const p of pitchCurve) {
    const tick = Math.round(p.beat * tpq);
    // Assume ±2 semitone pitch wheel range (clamped to 14-bit)
    const norm = Math.max(-1, Math.min(1, p.offset / 2));
    const val = Math.round(8192 + norm * 8191);
    events.push({ tick, bytes: [0xe0, val & 0x7f, (val >> 7) & 0x7f] });
  }

  events.sort((a, b) => a.tick - b.tick);

  const trackData: number[] = [];
  let prevTick = 0;
  for (const ev of events) {
    trackData.push(...writeVlq(ev.tick - prevTick), ...ev.bytes);
    prevTick = ev.tick;
  }
  trackData.push(0x00, 0xff, 0x2f, 0x00); // End of track

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00, // Format 0
    0x00, 0x01, // 1 track
    (tpq >> 8) & 0xff, tpq & 0xff,
  ];
  const len = trackData.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff,
  ];

  return new Blob([new Uint8Array([...header, ...trackHeader, ...trackData])], {
    type: 'audio/midi',
  });
}

export function parseMidiBuffer(buffer: ArrayBuffer, filename = 'track.mid'): ImportedProject {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let pos = 0;

  const readStr = (n: number) => {
    let s = '';
    for (let i = 0; i < n && pos < bytes.length; i++) s += String.fromCharCode(bytes[pos++]);
    return s;
  };
  const readVlq = () => {
    let val = 0;
    while (pos < bytes.length) {
      const b = bytes[pos++];
      val = (val << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return val;
  };

  if (readStr(4) !== 'MThd') {
    throw new Error('Invalid MIDI file (missing MThd header).');
  }
  const headerLen = view.getUint32(pos, false);
  pos += 4;
  pos += 2; // format
  const numTracks = view.getUint16(pos, false);
  pos += 2;
  const division = view.getUint16(pos, false);
  const tpq = division > 0 && (division & 0x8000) === 0 ? division : 480;
  pos = 8 + headerLen;

  const rawTempoEvents: Array<{ tick: number; bpm: number }> = [];
  let beatsPerBar = 4;
  const importedTracks: ImportedTrack[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });

  for (let tr = 0; tr < numTracks && pos + 8 <= bytes.length; tr++) {
    const chunkId = readStr(4);
    const chunkLen = view.getUint32(pos, false);
    pos += 4;
    const chunkEnd = Math.min(bytes.length, pos + chunkLen);
    if (chunkId !== 'MTrk') {
      pos = chunkEnd;
      continue;
    }

    let tick = 0;
    let runningStatus = 0;
    let trackName = '';
    const activeNotes = new Map<number, number>();
    const trackNotes: SvsNote[] = [];
    const pendingLyrics: Array<{ tick: number; text: string }> = [];

    while (pos < chunkEnd) {
      tick += readVlq();
      if (pos >= chunkEnd) break;
      let status = bytes[pos];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos += 1;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        const metaType = bytes[pos++];
        const len = readVlq();
        const data = bytes.slice(pos, pos + len);
        pos += len;
        if (metaType === 0x51 && len === 3) {
          const mpqn = (data[0] << 16) | (data[1] << 8) | data[2];
          if (mpqn > 0) {
            rawTempoEvents.push({
              tick,
              bpm: Math.max(40, Math.min(260, Math.round(60_000_000 / mpqn))),
            });
          }
        } else if (metaType === 0x58 && len >= 2 && data[0] >= 1 && data[0] <= 12) {
          beatsPerBar = data[0];
        } else if (metaType === 0x03) {
          const nameTxt = decoder.decode(data).trim();
          if (nameTxt && !trackName) trackName = nameTxt;
        } else if (metaType === 0x05 || metaType === 0x01) {
          const txt = decoder.decode(data).trim();
          if (txt) pendingLyrics.push({ tick, text: txt });
        }
      } else if (status === 0xf0 || status === 0xf7) {
        const len = readVlq();
        pos += len;
      } else {
        const type = status & 0xf0;
        if (type === 0x90) {
          const noteNum = bytes[pos++];
          const vel = bytes[pos++];
          if (vel > 0) {
            activeNotes.set(noteNum, tick);
          } else {
            const startTick = activeNotes.get(noteNum);
            if (startTick !== undefined) {
              activeNotes.delete(noteNum);
              const ly = pendingLyrics.find((l) => Math.abs(l.tick - startTick) <= tpq / 8)?.text || 'la';
              trackNotes.push({
                id: nextNoteId('mid'),
                pitch: Math.max(12, Math.min(108, noteNum)),
                start: startTick / tpq,
                duration: Math.max(0.0625, (tick - startTick) / tpq),
                lyric: ly,
              });
            }
          }
        } else if (type === 0x80) {
          const noteNum = bytes[pos++];
          pos++; // velocity
          const startTick = activeNotes.get(noteNum);
          if (startTick !== undefined) {
            activeNotes.delete(noteNum);
            const ly = pendingLyrics.find((l) => Math.abs(l.tick - startTick) <= tpq / 8)?.text || 'la';
            trackNotes.push({
              id: nextNoteId('mid'),
              pitch: Math.max(12, Math.min(108, noteNum)),
              start: startTick / tpq,
              duration: Math.max(0.0625, (tick - startTick) / tpq),
              lyric: ly,
            });
          }
        } else if (type === 0xc0 || type === 0xd0) {
          pos += 1;
        } else {
          pos += 2;
        }
      }
    }
    pos = chunkEnd;

    if (trackNotes.length > 0) {
      trackNotes.sort((a, b) => a.start - b.start);
      importedTracks.push({
        name: trackName || `${filename.replace(/\.(mid|midi)$/i, '')} #${importedTracks.length + 1}`,
        notes: trackNotes,
        pitchCurve: [],
        language: detectLanguageFromLyrics(trackNotes),
      });
    }
  }

  // Sort & deduplicate tempo events; earliest event defines base BPM
  rawTempoEvents.sort((a, b) => a.tick - b.tick);
  const bpm = rawTempoEvents[0]?.bpm ?? 120;
  const tempoEvents: TempoEvent[] = [];
  for (const ev of rawTempoEvents) {
    const beat = ev.tick / tpq;
    if (beat <= 0.001) continue;
    const prev = tempoEvents[tempoEvents.length - 1];
    if (prev && Math.abs(prev.beat - beat) < 0.01) {
      prev.bpm = ev.bpm;
    } else if (!prev || prev.bpm !== ev.bpm) {
      tempoEvents.push({ id: nextNoteId('tmp'), beat: Number(beat.toFixed(3)), bpm: ev.bpm });
    }
  }

  const first = importedTracks[0];
  return {
    format: 'MIDI (.mid)',
    name: first?.name || filename.replace(/\.(mid|midi)$/i, ''),
    bpm,
    notes: first?.notes || [],
    pitchCurve: [],
    language: first?.language || 'en',
    tracks: importedTracks,
    tempoEvents,
    beatsPerBar,
  };
}

/* ===========================
 *  Unified Importer
 * =========================== */
export async function importProjectFile(file: File): Promise<ImportedProject> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
    const buf = await file.arrayBuffer();
    return parseMidiBuffer(buf, file.name);
  }

  const text = await file.text();

  if (lower.endsWith('.ust')) return parseUst(text, file.name);
  if (lower.endsWith('.ustx')) return parseUstx(text, file.name);
  if (lower.endsWith('.svp')) return parseSvp(text, file.name);
  if (lower.endsWith('.vsqx') || lower.endsWith('.vsq')) return parseVsqx(text, file.name);
  if (lower.endsWith('.vpr')) return parseVpr(text, file.name);
  if (lower.endsWith('.musicxml') || lower.endsWith('.xml')) return parseMusicXml(text, file.name);

  if (lower.endsWith('.json')) {
    const parsed = JSON.parse(text);
    // Auto-detect Synthesizer V / VPR / eSing native JSON
    if (parsed?.tracks?.[0]?.mainGroup?.notes) return parseSvp(text, file.name);
    if (parsed?.tracks?.[0]?.parts?.[0]?.notes) return parseVpr(text, file.name);
    if (Array.isArray(parsed?.tracks) && parsed.tracks.length > 0) {
      const importedTracks: ImportedTrack[] = parsed.tracks
        .filter((tr: { notes?: unknown }) => Array.isArray(tr?.notes))
        .map((tr: Record<string, unknown>, idx: number) => ({
          name: String(tr.name || `Track ${idx + 1}`),
          notes: (tr.notes as Partial<SvsNote>[]).map((n) => ({
            id: n.id || nextNoteId('es'),
            pitch: Math.max(12, Math.min(108, Number(n.pitch ?? 60))),
            start: Number(n.start ?? 0),
            duration: Math.max(0.125, Number(n.duration ?? 1)),
            lyric: String(n.lyric ?? 'la'),
          })),
          pitchCurve: Array.isArray(tr.pitchCurve) ? (tr.pitchCurve as PitchPoint[]) : [],
          language: (tr.language as SvsLanguageCode) || parsed.language || 'en',
          volume: typeof tr.volume === 'number' ? tr.volume : 0.85,
          pan: typeof tr.pan === 'number' ? tr.pan : 0,
          muted: Boolean(tr.muted),
          mode: tr.mode === 'espeak' ? 'espeak' : 'formant',
          formantShift: typeof tr.formantShift === 'number' ? tr.formantShift : 3.2,
          octaveShift: typeof tr.octaveShift === 'number' ? tr.octaveShift : 0,
        }));
      const first = importedTracks[0];
      return {
        format: 'eSing (.esing.json)',
        name: parsed.name || file.name.replace(/\.json$/i, ''),
        bpm: Number(parsed.bpm || 112),
        notes: first?.notes || [],
        pitchCurve: first?.pitchCurve || [],
        language: first?.language || parsed.language || 'en',
        tracks: importedTracks,
        tempoEvents: Array.isArray(parsed.tempoEvents) ? parsed.tempoEvents : undefined,
        beatsPerBar: typeof parsed.beatsPerBar === 'number' ? parsed.beatsPerBar : undefined,
      };
    }
    if (Array.isArray(parsed?.notes)) {
      return {
        format: 'eSing (.esing.json)',
        name: parsed.name || file.name.replace(/\.json$/i, ''),
        bpm: Number(parsed.bpm || 112),
        notes: parsed.notes.map((n: Partial<SvsNote>) => ({
          id: n.id || nextNoteId('es'),
          pitch: Math.max(12, Math.min(108, Number(n.pitch ?? 60))),
          start: Number(n.start ?? 0),
          duration: Math.max(0.125, Number(n.duration ?? 1)),
          lyric: String(n.lyric ?? 'la'),
        })),
        pitchCurve: Array.isArray(parsed.pitchCurve) ? parsed.pitchCurve : [],
        language: parsed.language || 'en',
        chords: Array.isArray(parsed.chords) ? parsed.chords : undefined,
      };
    }
  }

  throw new Error(
    `Unsupported format "${file.name}". Supported: .ust, .ustx, .svp, .vsqx, .vpr, .musicxml, .mid, .esing.json.`
  );
}
