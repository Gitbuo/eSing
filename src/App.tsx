import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  Eraser,
  LayoutGrid,
  MousePointer2,
  PanelRight,
  Pencil,
  Play,
  Repeat,
  Scissors,
  Sliders,
  Square,
  TrendingUp,
} from 'lucide-react';
import { ArrangerStrip, type ArrangerTrackId } from './components/ArrangerStrip';
import { MenuBar } from './components/MenuBar';
import { MixerConsole } from './components/MixerConsole';
import { PianoRoll } from './components/PianoRoll';
import {
  SingerPartPanel,
  STYLE_PRESETS,
  type StylePresetItem,
} from './components/SingerPartPanel';
import { svsAudioEngine } from './lib/svsAudioEngine';
import {
  exportMidiBlob,
  exportMusicXml,
  exportSvp,
  exportUst,
  exportUstx,
  exportVpr,
  exportVsqx,
  importProjectFile,
  type ExportFormatId,
} from './lib/svsFormats';
import {
  LANGUAGE_OPTIONS,
  nextNoteId,
  SCALE_LABELS,
  snapMidiToScale,
  SONG_PRESETS,
  type BackingChord,
  type PianoRollTool,
  type PitchPoint,
  type ScaleId,
  type SvsEngineMode,
  type SvsLanguageCode,
  type SvsNote,
  type SvsParams,
} from './lib/svsTypes';

type EditorTab = 'musical' | 'voice' | 'style';

const DEFAULT_PRESET = SONG_PRESETS.find((p) => p.id === 'twinkle') || SONG_PRESETS[0];

function formatLedCounter(beat: number): string {
  const bar = Math.floor(beat / 4) + 1;
  const sub = Math.floor(beat % 4) + 1;
  const tick = Math.floor((beat % 1) * 96) + 1;
  return `${String(bar).padStart(5, '0')}:${String(sub).padStart(3, '0')}:${String(tick).padStart(2, '0')}`;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function generateRandomMelody(scale: ScaleId, totalBeats: number, lyrics: string): {
  notes: SvsNote[];
  chords: BackingChord[];
} {
  const words = lyrics.trim().split(/\s+/).filter(Boolean);
  const pool =
    scale === 'a_minor'
      ? [57, 60, 62, 64, 67, 69, 72]
      : scale === 'g_major'
        ? [55, 59, 62, 64, 67, 69, 71]
        : [60, 62, 64, 67, 69, 72];
  const notes: SvsNote[] = [];
  let cursor = 0;
  let idx = 0;
  let pIdx = 2;
  while (cursor < totalBeats - 0.5 && idx < 28) {
    const rem = totalBeats - cursor;
    const durChoices = rem >= 2 ? [0.5, 1, 1, 1.5, 2] : [0.5, 1];
    const duration = durChoices[Math.floor(Math.random() * durChoices.length)];
    pIdx = Math.max(0, Math.min(pool.length - 1, pIdx + [-2, -1, 0, 1, 2][Math.floor(Math.random() * 5)]));
    notes.push({
      id: nextNoteId('gen'),
      pitch: snapMidiToScale(pool[pIdx], scale),
      start: cursor,
      duration,
      lyric: words.length > 0 ? words[idx % words.length] : 'la',
    });
    cursor += duration;
    if (Math.random() < 0.14 && cursor < totalBeats - 1) cursor += 0.5;
    idx += 1;
  }
  const base =
    scale === 'a_minor'
      ? [[45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50]]
      : [[48, 52, 55], [45, 48, 52], [41, 45, 48], [43, 47, 50]];
  const chords: BackingChord[] = [];
  for (let b = 0; b < totalBeats; b += 4) {
    chords.push({ start: b, duration: 4, notes: base[(b / 4) % base.length] });
  }
  return { notes, chords };
}

export default function App() {
  const [editorTab, setEditorTab] = useState<EditorTab>('musical');
  const [partName, setPartName] = useState<string>('Main Vocal');
  const [notes, setNotes] = useState<SvsNote[]>(DEFAULT_PRESET.notes);
  const [chords, setChords] = useState<BackingChord[]>(DEFAULT_PRESET.chords);
  const [lyricsLine, setLyricsLine] = useState<string>(DEFAULT_PRESET.lyricsText);
  const [scale, setScale] = useState<ScaleId>(DEFAULT_PRESET.scale);
  const [tool, setTool] = useState<PianoRollTool>('select');
  const [quantize, setQuantize] = useState<number>(0.25);
  const [selectedStyleId, setSelectedStyleId] = useState<string>('bright-air');

  // Panel & overlay toggles matching Screenshots 1-5
  const [showArranger, setShowArranger] = useState(true);
  const [showMixer, setShowMixer] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showPitchLane, setShowPitchLane] = useState(true);
  const [showPitchCurve, setShowPitchCurve] = useState(true);
  const [showWaveform, setShowWaveform] = useState(false);

  // Track mute & solo toggles
  const [vocalMuted, setVocalMuted] = useState(false);
  const [harmonyMuted, setHarmonyMuted] = useState(false);
  const [padMuted, setPadMuted] = useState(false);
  const [soloTrack, setSoloTrack] = useState<ArrangerTrackId | null>(null);

  const [params, setParams] = useState<SvsParams>({
    mode: 'formant',
    language: DEFAULT_PRESET.language,
    bpm: DEFAULT_PRESET.bpm,
    totalBeats: DEFAULT_PRESET.totalBeats,
    formantShift: 3.2,
    vibrato: 0.52,
    legato: 0.6,
    breathiness: 0.28,
    reverb: 0.45,
    harmony: true,
    backingPad: true,
    robotMode: false,
    octaveShift: 0,
    volume: 0.85,
    espeakRate: 145,
    espeakBasePitch: 68,
    pitchCurve: DEFAULT_PRESET.pitchCurve ?? [],
  });

  const [loop, setLoop] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [playheadBeat, setPlayheadBeat] = useState(0);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedNoteId;

  const isVocalAudible = soloTrack ? soloTrack === 'vocal' : !vocalMuted;
  const isHarmonyAudible = params.harmony && (soloTrack ? soloTrack === 'harmony' : !harmonyMuted);
  const isPadAudible = params.backingPad && (soloTrack ? soloTrack === 'pad' : !padMuted);

  const effectiveParams: SvsParams = {
    ...params,
    volume: isVocalAudible ? params.volume : 0,
    harmony: isHarmonyAudible,
    backingPad: isPadAudible,
  };

  const handleToggleSolo = (track: ArrangerTrackId) => {
    setSoloTrack((cur) => (cur === track ? null : track));
  };

  const flashToast = useCallback((msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast((c) => (c === msg ? null : c)), 3000);
  }, []);

  const handleStop = useCallback(() => {
    svsAudioEngine.stop();
    setIsPlaying(false);
    setActiveNoteId(null);
    setPlayheadBeat(0);
  }, []);

  const handlePlayToggle = useCallback(async () => {
    if (isPlaying) {
      handleStop();
      return;
    }
    if (notes.length === 0) {
      flashToast('No notes on the Piano Roll yet.');
      return;
    }
    setIsPlaying(true);
    const startAt = playheadBeat >= params.totalBeats - 0.25 ? 0 : playheadBeat;
    try {
      const { usedFallback } = await svsAudioEngine.play(notes, chords, effectiveParams, {
        startBeat: startAt,
        loop,
        onBeat: (b) => setPlayheadBeat(b),
        onNoteActive: (id) => setActiveNoteId(id),
        onStatus: (s) => {
          if (s) setStatusToast(s);
        },
        onEnded: () => {
          setIsPlaying(false);
          setActiveNoteId(null);
        },
      });
      if (usedFallback) flashToast('espeakng.js CDN unavailable — falling back to Formant SVS.');
    } catch {
      setIsPlaying(false);
      flashToast('Could not initialize Web Audio.');
    }
  }, [isPlaying, handleStop, notes, chords, effectiveParams, params.totalBeats, playheadBeat, loop, flashToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handlePlayToggle();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdRef.current) {
        e.preventDefault();
        const delId = selectedIdRef.current;
        setNotes((prev) => prev.filter((n) => n.id !== delId));
        setSelectedNoteId(null);
      } else if (e.key === '1') setTool('select');
      else if (e.key === '2') setTool('draw');
      else if (e.key === '3') setTool('pitch');
      else if (e.key === '4') setTool('erase');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePlayToggle]);

  useEffect(() => () => svsAudioEngine.stop(), []);

  const handleApplyStyle = (style: StylePresetItem) => {
    setSelectedStyleId(style.id);
    setParams((prev) => ({
      ...prev,
      formantShift: style.formantShift,
      breathiness: style.breathiness,
      vibrato: style.vibrato,
      legato: style.legato,
      reverb: style.reverb,
      robotMode: style.robotMode,
      octaveShift: style.octaveShift,
      harmony: style.harmony,
      espeakBasePitch: style.espeakBasePitch,
    }));
  };

  const handleLoadPreset = (id: string) => {
    const found = SONG_PRESETS.find((p) => p.id === id);
    if (!found) return;
    handleStop();
    setPartName(found.name);
    setNotes(found.notes.map((n) => ({ ...n })));
    setChords(found.chords.map((c) => ({ ...c })));
    setLyricsLine(found.lyricsText);
    setScale(found.scale);
    setParams((prev) => ({
      ...prev,
      bpm: found.bpm,
      totalBeats: found.totalBeats,
      language: found.language,
      pitchCurve: found.pitchCurve ? [...found.pitchCurve] : [],
    }));
  };

  const handleNewProject = () => {
    handleStop();
    setPartName('NewPart');
    setNotes([]);
    setLyricsLine('');
    setParams((prev) => ({ ...prev, pitchCurve: [], totalBeats: 16 }));
    setSelectedNoteId(null);
    flashToast('Created new project.');
  };

  const handleImportFile = async (file: File) => {
    try {
      handleStop();
      const proj = await importProjectFile(file);
      const maxEnd =
        proj.notes.length > 0 ? Math.max(...proj.notes.map((n) => n.start + n.duration)) : 16;
      const nextBeats = Math.max(16, Math.min(128, Math.ceil(maxEnd / 4) * 4));
      setNotes(proj.notes);
      setPartName(proj.name);
      if (proj.chords && proj.chords.length > 0) setChords(proj.chords);
      setLyricsLine(proj.notes.map((n) => n.lyric).join(' '));
      setParams((prev) => ({
        ...prev,
        bpm: Math.max(60, Math.min(200, proj.bpm || 120)),
        totalBeats: nextBeats,
        language: proj.language || prev.language,
        pitchCurve: proj.pitchCurve || [],
      }));
      flashToast(`Imported ${proj.format} (${proj.notes.length} notes).`);
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Failed to read project file.');
    }
  };

  const handleExportProject = (format: ExportFormatId) => {
    const safe = partName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'esing';
    if (format === 'ust') {
      triggerDownload(new Blob([exportUst(notes, params.bpm, partName)], { type: 'text/plain;charset=utf-8' }), `${safe}.ust`);
    } else if (format === 'ustx') {
      triggerDownload(new Blob([exportUstx(notes, params.bpm, params.pitchCurve, partName)], { type: 'text/yaml;charset=utf-8' }), `${safe}.ustx`);
    } else if (format === 'svp') {
      triggerDownload(new Blob([exportSvp(notes, params.bpm, params.pitchCurve, partName)], { type: 'application/json' }), `${safe}.svp`);
    } else if (format === 'vsqx') {
      triggerDownload(new Blob([exportVsqx(notes, params.bpm, partName)], { type: 'application/xml' }), `${safe}.vsqx`);
    } else if (format === 'vpr') {
      triggerDownload(new Blob([exportVpr(notes, params.bpm, partName)], { type: 'application/json' }), `${safe}.vpr`);
    } else if (format === 'musicxml') {
      triggerDownload(new Blob([exportMusicXml(notes, params.bpm, partName)], { type: 'application/xml' }), `${safe}.musicxml`);
    } else if (format === 'mid') {
      triggerDownload(exportMidiBlob(notes, params.bpm, params.pitchCurve), `${safe}.mid`);
    } else if (format === 'esing') {
      triggerDownload(
        new Blob(
          [JSON.stringify({ version: 1, name: partName, bpm: params.bpm, language: params.language, notes, chords, pitchCurve: params.pitchCurve }, null, 2)],
          { type: 'application/json' }
        ),
        `${safe}.esing.json`
      );
    }
    flashToast(`Exported ${safe}.${format}`);
  };

  const handleExportWav = async () => {
    if (notes.length === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await svsAudioEngine.renderWav(notes, chords, effectiveParams, (s) => {
        if (s) setStatusToast(s);
      });
      triggerDownload(blob, `${partName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'esing'}.wav`);
      flashToast('Exported Audio Mixdown (.wav)');
    } catch {
      flashToast('Failed to render WAV.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleAssignLyrics = () => {
    const tokens = lyricsLine.trim().replace(/[.,!?;:"()]/g, ' ').split(/\s+/).filter(Boolean);
    if (tokens.length === 0 || notes.length === 0) return;
    setNotes((prev) =>
      [...prev]
        .sort((a, b) => a.start - b.start)
        .map((n, i) => ({ ...n, lyric: tokens[i % tokens.length] }))
    );
    flashToast(`Assigned ${tokens.length} syllables.`);
  };

  const handleRandomMelody = () => {
    handleStop();
    const res = generateRandomMelody(scale, params.totalBeats, lyricsLine);
    setNotes(res.notes);
    setChords(res.chords);
    flashToast('Generated random melody.');
  };

  const toolButtonClass = (active: boolean, activeColor = 'bg-[#1D72A8] border-[#4AB3F4] text-white') =>
    `h-6 w-7 inline-flex items-center justify-center rounded-[2px] border transition-colors ${
      active ? activeColor : 'bg-[#1F1F1F] border-[#404040] text-[#B8B8B8] hover:text-white hover:bg-[#333333]'
    }`;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#1B1B1B] text-[#E5E7EB]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".ust,.ustx,.svp,.vsqx,.vsq,.vpr,.musicxml,.xml,.mid,.midi,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportFile(f);
          e.target.value = '';
        }}
      />

      {/* Row 1: Top Menu Bar */}
      <MenuBar
        onNewProject={handleNewProject}
        onImportClick={() => fileInputRef.current?.click()}
        onExportProject={handleExportProject}
        onExportWav={handleExportWav}
        onLoadPreset={handleLoadPreset}
        onRandomMelody={handleRandomMelody}
        onClearNotes={() => {
          handleStop();
          setNotes([]);
          setSelectedNoteId(null);
        }}
        onClearPitch={() => setParams((p) => ({ ...p, pitchCurve: [] }))}
        onPlayToggle={handlePlayToggle}
        onStop={handleStop}
        onToggleLoop={() => setLoop((v) => !v)}
        showArranger={showArranger}
        showMixer={showMixer}
        showInspector={showInspector}
        showPitchLane={showPitchLane}
        showWaveform={showWaveform}
        onToggleArranger={() => setShowArranger((v) => !v)}
        onToggleMixer={() => setShowMixer((v) => !v)}
        onToggleInspector={() => setShowInspector((v) => !v)}
        onTogglePitchLane={() => setShowPitchLane((v) => !v)}
        onToggleWaveform={() => setShowWaveform((v) => !v)}
      />

      {/* Row 2: Transport Bar (Screenshot 1 & 5) */}
      <div className="h-12 shrink-0 bg-[#252525] border-b border-[#0E0E0E] px-3 flex items-center justify-between gap-4 select-none overflow-x-auto">
        <div className="flex items-center gap-4 shrink-0">
          {/* TOOL bracket */}
          <div className="flex flex-col gap-0.5">
            <div className="v-bracket-label">TOOL</div>
            <div className="v-group-frame flex items-center gap-1">
              <button type="button" onClick={() => setTool('select')} title="Select (1)" className={toolButtonClass(tool === 'select')}>
                <MousePointer2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setTool('draw')} title="Pencil Draw Note (2)" className={toolButtonClass(tool === 'draw')}>
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTool('pitch')}
                title="Draw Pitch Bend (3)"
                className={toolButtonClass(tool === 'pitch', 'bg-[#C97B16] border-[#FBBF24] text-black')}
              >
                <TrendingUp className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setTool('erase')} title="Eraser / Cut (4)" className={toolButtonClass(tool === 'erase')}>
                <Scissors className="w-3.5 h-3.5" />
              </button>
              <select
                aria-label="Quantize"
                value={quantize}
                onChange={(e) => setQuantize(Number(e.target.value))}
                className="h-6 bg-[#171717] border border-[#404040] rounded-[2px] px-1.5 text-[10px] font-mono text-[#29B6F6] focus:outline-none"
              >
                <option value={1}>1/4</option>
                <option value={0.5}>1/8</option>
                <option value={0.25}>1/16</option>
                <option value={0}>OFF</option>
              </select>
            </div>
          </div>

          {/* CONTROL bracket */}
          <div className="flex flex-col gap-0.5">
            <div className="v-bracket-label">CONTROL</div>
            <div className="v-group-frame flex items-center gap-1">
              <button type="button" onClick={() => setLoop((v) => !v)} title="Loop" className={toolButtonClass(loop)}>
                <Repeat className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={handleStop} title="Stop" className={toolButtonClass(false)}>
                <Square className="w-3 h-3 fill-current" />
              </button>
              <button
                type="button"
                onClick={handlePlayToggle}
                title="Play (Space)"
                className={`h-6 w-9 inline-flex items-center justify-center rounded-[2px] border transition-colors ${
                  isPlaying
                    ? 'bg-[#2395D8] border-[#7DD3FC] text-white'
                    : 'bg-[#1F1F1F] border-[#404040] text-[#E5E7EB] hover:bg-[#333333]'
                }`}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
              </button>
            </div>
          </div>

          {/* Authentic Cyan LED Digital Counter */}
          <div className="h-9 bg-[#121212] border border-[#3E3E3E] rounded-[2px] px-3 flex items-center gap-4 shrink-0">
            <span className="font-mono text-base font-medium tracking-wider text-[#29B6F6] tabular-nums">
              {formatLedCounter(playheadBeat)}
            </span>
            <div className="flex flex-col items-center leading-tight border-l border-[#2E2E2E] pl-3">
              <input
                type="number"
                min={60}
                max={200}
                value={params.bpm}
                onChange={(e) =>
                  setParams((p) => ({
                    ...p,
                    bpm: Math.max(60, Math.min(200, Number(e.target.value) || 120)),
                  }))
                }
                aria-label="Tempo BPM"
                className="w-10 bg-transparent text-center font-mono text-xs text-[#29B6F6] focus:outline-none tabular-nums"
              />
              <span className="text-[7px] tracking-widest text-[#7D7D7D]">TEMPO</span>
            </div>
            <div className="flex flex-col items-center leading-tight border-l border-[#2E2E2E] pl-3">
              <span className="font-mono text-xs text-[#29B6F6]">4/4</span>
              <span className="text-[7px] tracking-widest text-[#7D7D7D]">SIGNATURE</span>
            </div>
          </div>

          {statusToast && (
            <span className="text-[11px] font-mono text-[#FBBF24] truncate max-w-[260px]">
              {statusToast}
            </span>
          )}
        </div>

        {/* Right Panel Toggles */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowArranger((v) => !v)}
            title="Toggle Track Arranger"
            className={toolButtonClass(showArranger)}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowMixer((v) => !v)}
            title="Toggle Mixer Console"
            className={toolButtonClass(showMixer)}
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            title="Toggle SingerPart Inspector"
            className={toolButtonClass(showInspector)}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Middle Area: (Arranger + Musical Editor) | Right SingerPart Inspector */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {showArranger && (
            <ArrangerStrip
              notes={notes}
              chords={chords}
              totalBeats={params.totalBeats}
              partName={partName}
              playheadBeat={playheadBeat}
              activeNoteId={activeNoteId}
              selectedNoteId={selectedNoteId}
              harmonyEnabled={params.harmony}
              backingEnabled={params.backingPad}
              vocalMuted={vocalMuted}
              harmonyMuted={harmonyMuted}
              padMuted={padMuted}
              soloTrack={soloTrack}
              onToggleVocalMute={() => setVocalMuted((v) => !v)}
              onToggleHarmonyMute={() => setHarmonyMuted((v) => !v)}
              onTogglePadMute={() => setPadMuted((v) => !v)}
              onToggleSolo={handleToggleSolo}
              onToggleHarmony={() => setParams((p) => ({ ...p, harmony: !p.harmony }))}
              onToggleBacking={() => setParams((p) => ({ ...p, backingPad: !p.backingPad }))}
              onTotalBeatsChange={(beats) => setParams((p) => ({ ...p, totalBeats: beats }))}
              onSeekBeat={(b) => setPlayheadBeat(b)}
            />
          )}

          {/* Editor Tabs: MUSICAL EDITOR | VOICE | STYLE (Screenshots 1-4) */}
          <div className="h-7 bg-[#1F1F1F] border-b border-[#111111] flex items-end px-2 gap-1 shrink-0 select-none">
            {[
              { id: 'musical' as const, label: 'MUSICAL EDITOR' },
              { id: 'voice' as const, label: 'VOICE' },
              { id: 'style' as const, label: 'STYLE' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setEditorTab(t.id)}
                className={`px-3 h-6 text-[10px] font-semibold tracking-wider border-t border-l border-r rounded-t-[2px] flex items-center gap-1.5 transition-colors ${
                  editorTab === t.id
                    ? 'bg-[#2B2B2B] border-[#4A4A4A] text-white'
                    : 'bg-[#1A1A1A] border-[#2C2C2C] text-[#8E8E8E] hover:text-[#CCCCCC]'
                }`}
              >
                {editorTab === t.id && <span className="w-1.5 h-1.5 bg-[#2395D8]" />}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* Editor Contextual Toolbar (Matches Screenshots 1-4 exactly!) */}
          <div className="h-11 shrink-0 bg-[#2B2B2B] border-b border-[#111111] px-3 flex items-center gap-4 overflow-x-auto select-none">
            <div className="flex flex-col gap-0.5 shrink-0">
              <div className="v-bracket-label">TOOL</div>
              <div className="v-group-frame flex items-center gap-1">
                <button type="button" onClick={() => setTool('select')} className={toolButtonClass(tool === 'select')}>
                  <MousePointer2 className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => setTool('draw')} className={toolButtonClass(tool === 'draw')}>
                  <Pencil className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setTool('pitch')}
                  className={toolButtonClass(tool === 'pitch', 'bg-[#C97B16] border-[#FBBF24] text-black')}
                >
                  <TrendingUp className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => setTool('erase')} className={toolButtonClass(tool === 'erase')}>
                  <Eraser className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-0.5 shrink-0">
              <div className="v-bracket-label">CONTROL</div>
              <div className="v-group-frame flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowWaveform((v) => !v)}
                  title="Toggle Waveform Overlay (Screenshot 2)"
                  className={toolButtonClass(showWaveform)}
                >
                  <AudioWaveform className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowPitchLane((v) => !v)}
                  title="Toggle Parameter Lane (Screenshot 4)"
                  className={toolButtonClass(showPitchLane)}
                >
                  <Sliders className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowPitchCurve((v) => !v)}
                  title="Toggle Orange Pitch Curve"
                  className={toolButtonClass(showPitchCurve, 'bg-[#C97B16] border-[#FBBF24] text-black')}
                >
                  <Activity className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-0.5 min-w-[125px] shrink-0">
              <div className="v-bracket-label">VOICE</div>
              <select
                aria-label="Voice language"
                value={params.language}
                onChange={(e) => setParams((p) => ({ ...p, language: e.target.value as SvsLanguageCode }))}
                className="h-6 bg-[#171717] border border-[#3E3E3E] rounded-[2px] px-2 text-[10px] text-white focus:border-[#2395D8] focus:outline-none"
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name} ({l.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-0.5 min-w-[120px] shrink-0">
              <div className="v-bracket-label">STYLE</div>
              <select
                aria-label="Style preset"
                value={selectedStyleId}
                onChange={(e) => {
                  const s = STYLE_PRESETS.find((x) => x.id === e.target.value);
                  if (s) handleApplyStyle(s);
                }}
                className="h-6 bg-[#171717] border border-[#3E3E3E] rounded-[2px] px-2 text-[10px] text-white focus:border-[#2395D8] focus:outline-none"
              >
                {STYLE_PRESETS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-0.5 min-w-[130px] flex-1 max-w-[200px]">
              <div className="v-bracket-label">PART NAME</div>
              <input
                type="text"
                value={partName}
                onChange={(e) => setPartName(e.target.value)}
                className="h-6 bg-[#171717] border border-[#3E3E3E] rounded-[2px] px-2 text-[10px] text-white focus:border-[#2395D8] focus:outline-none"
              />
            </div>
          </div>

          {/* Active Editor Tab Viewport */}
          {editorTab === 'musical' ? (
            <PianoRoll
              notes={notes}
              pitchCurve={params.pitchCurve}
              totalBeats={params.totalBeats}
              scale={scale}
              language={params.language}
              tool={tool}
              quantize={quantize}
              showPitchCurve={showPitchCurve}
              showWaveform={showWaveform}
              showPitchLane={showPitchLane}
              vibrato={params.vibrato}
              legato={params.legato}
              playheadBeat={playheadBeat}
              activeNoteId={activeNoteId}
              selectedNoteId={selectedNoteId}
              onSelectNote={setSelectedNoteId}
              onCreateNote={(pitch, start, duration) => {
                const n: SvsNote = { id: nextNoteId('n'), pitch, start, duration, lyric: 'la' };
                setNotes((prev) => [...prev, n]);
                setSelectedNoteId(n.id);
              }}
              onUpdateNote={(id, patch) =>
                setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)))
              }
              onDeleteNote={(id) => {
                setNotes((prev) => prev.filter((n) => n.id !== id));
                if (selectedNoteId === id) setSelectedNoteId(null);
              }}
              onUpdatePitchCurve={(curve: PitchPoint[]) =>
                setParams((p) => ({ ...p, pitchCurve: curve }))
              }
              onPreviewPitch={(pitch, lyric) =>
                svsAudioEngine.previewNote(pitch, lyric || 'la', effectiveParams)
              }
              onSeekBeat={(b) => setPlayheadBeat(b)}
              onDropFile={handleImportFile}
            />
          ) : editorTab === 'voice' ? (
            <div className="flex-1 bg-[#222222] p-6 overflow-y-auto v-scroll">
              <div className="max-w-xl space-y-5">
                <h2 className="text-sm font-semibold text-white">Voice &amp; Language Settings</h2>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setParams((p) => ({ ...p, mode: 'formant' as SvsEngineMode }))}
                    className={`p-3 border rounded-[2px] text-left ${
                      params.mode === 'formant'
                        ? 'bg-[#173E58] border-[#29B6F6] text-white'
                        : 'bg-[#1A1A1A] border-[#3C3C3C] text-[#A3A3A3]'
                    }`}
                  >
                    <div className="text-xs font-semibold">Formant SVS</div>
                    <div className="text-[10px] opacity-80 mt-0.5">
                      4-band Klatt vocal tract morphing driven by IPA
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setParams((p) => ({ ...p, mode: 'espeak' as SvsEngineMode }))}
                    className={`p-3 border rounded-[2px] text-left ${
                      params.mode === 'espeak'
                        ? 'bg-[#4E3810] border-[#FBBF24] text-white'
                        : 'bg-[#1A1A1A] border-[#3C3C3C] text-[#A3A3A3]'
                    }`}
                  >
                    <div className="text-xs font-semibold">eSpeak Vocal</div>
                    <div className="text-[10px] opacity-80 mt-0.5">
                      Real espeakng.js CDN syllables pitch-shifted to notes
                    </div>
                  </button>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                    Scale Lock
                  </label>
                  <select
                    value={scale}
                    onChange={(e) => setScale(e.target.value as ScaleId)}
                    className="w-full h-8 bg-[#171717] border border-[#3E3E3E] rounded-[2px] px-2 text-xs text-white"
                  >
                    {(Object.keys(SCALE_LABELS) as ScaleId[]).map((s) => (
                      <option key={s} value={s}>{SCALE_LABELS[s]}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                    Lyric Sequence
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={lyricsLine}
                      onChange={(e) => setLyricsLine(e.target.value)}
                      className="flex-1 h-8 bg-[#171717] border border-[#3E3E3E] rounded-[2px] px-2.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAssignLyrics}
                      className="h-8 px-4 bg-[#1D72A8] hover:bg-[#2395D8] text-white text-xs font-medium rounded-[2px]"
                    >
                      Assign to Notes
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 bg-[#222222] p-6 overflow-y-auto v-scroll">
              <div className="max-w-xl grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {STYLE_PRESETS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleApplyStyle(s)}
                    className={`p-3 border rounded-[2px] text-left transition-colors ${
                      selectedStyleId === s.id
                        ? 'bg-[#173E58] border-[#29B6F6] text-white'
                        : 'bg-[#1A1A1A] border-[#3C3C3C] text-[#D4D4D4] hover:border-[#666666]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{s.name}</div>
                    <div className="text-[9px] text-[#9CA3AF] mt-1">{s.type} · {s.color}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: SingerPart Inspector (renamed from AI PART in Screenshot 5!) */}
        {showInspector && (
          <SingerPartPanel
            partName={partName}
            onPartNameChange={setPartName}
            params={params}
            selectedStyleId={selectedStyleId}
            lyricsLine={lyricsLine}
            onLyricsLineChange={setLyricsLine}
            onAssignLyrics={handleAssignLyrics}
            onApplyStyle={handleApplyStyle}
            onUpdateParams={(patch) => setParams((p) => ({ ...p, ...patch }))}
            onModeChange={(mode) => {
              if (isPlaying) handleStop();
              setParams((p) => ({ ...p, mode }));
            }}
            onClose={() => setShowInspector(false)}
          />
        )}
      </div>

      {/* Bottom Dock: Mixer Console (Screenshot 5) */}
      {showMixer && (
        <MixerConsole
          masterVolume={params.volume}
          harmonyEnabled={params.harmony}
          backingEnabled={params.backingPad}
          vocalMuted={vocalMuted}
          harmonyMuted={harmonyMuted}
          padMuted={padMuted}
          isPlaying={isPlaying}
          onMasterVolumeChange={(v) => setParams((p) => ({ ...p, volume: v }))}
          onToggleHarmony={() => setParams((p) => ({ ...p, harmony: !p.harmony }))}
          onToggleBacking={() => setParams((p) => ({ ...p, backingPad: !p.backingPad }))}
          onToggleVocalMute={() => setVocalMuted((v) => !v)}
          onToggleHarmonyMute={() => setHarmonyMuted((v) => !v)}
          onTogglePadMute={() => setPadMuted((v) => !v)}
        />
      )}
    </div>
  );
}
