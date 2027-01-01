import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
  Eraser,
  LayoutGrid,
  Minus,
  MousePointer2,
  PanelRight,
  Pencil,
  Play,
  Plus,
  Redo2,
  Repeat,
  Scissors,
  Sliders,
  Square,
  Timer,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import { ArrangerStrip } from './components/ArrangerStrip';
import { MenuBar } from './components/MenuBar';
import { MixerConsole } from './components/MixerConsole';
import { PianoRoll } from './components/PianoRoll';
import {
  SingerPartPanel,
  STYLE_PRESETS,
  type StylePresetItem,
} from './components/SingerPartPanel';
import { TempoModal } from './components/TempoModal';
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
  getMaxBeatsUnderOneHour,
  LANGUAGE_OPTIONS,
  MAX_MIDI,
  MIN_MIDI,
  nextNoteId,
  resolveNoteOverlaps,
  SCALE_LABELS,
  snapMidiToScale,
  SONG_PRESETS,
  TRACK_COLORS,
  type PianoRollTool,
  type PitchPoint,
  type ScaleId,
  type SvsEngineMode,
  type SvsLanguageCode,
  type SvsNote,
  type SvsParams,
  type SvsTrack,
  type TempoEvent,
} from './lib/svsTypes';

type EditorTab = 'musical' | 'voice' | 'style';

const DEFAULT_PRESET = SONG_PRESETS.find((p) => p.id === 'twinkle') || SONG_PRESETS[0];

function createTrackFromPreset(
  name: string,
  color: string,
  notes: SvsNote[],
  pitchCurve: PitchPoint[],
  lyricsText: string,
  language: SvsLanguageCode
): SvsTrack {
  return {
    id: nextNoteId('trk'),
    name,
    color,
    notes: notes.map((n) => ({ ...n })),
    pitchCurve: pitchCurve.map((p) => ({ ...p })),
    lyricsText,
    muted: false,
    solo: false,
    volume: 0.85,
    pan: 0,
    language,
    mode: 'formant',
    formantShift: 3.2,
    octaveShift: 0,
    styleId: 'bright-air',
  };
}

function formatLedCounter(beat: number, beatsPerBar = 4): string {
  const bpb = Math.max(1, beatsPerBar);
  const bar = Math.floor(beat / bpb) + 1;
  const sub = Math.floor(beat % bpb) + 1;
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

function generateRandomMelody(scale: ScaleId, totalBeats: number, lyrics: string): SvsNote[] {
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
  return notes;
}

const INITIAL_TRACK = createTrackFromPreset(
  'Main Vocal',
  TRACK_COLORS[0],
  DEFAULT_PRESET.notes,
  DEFAULT_PRESET.pitchCurve ?? [],
  DEFAULT_PRESET.lyricsText,
  DEFAULT_PRESET.language
);

export default function App() {
  const [editorTab, setEditorTab] = useState<EditorTab>('musical');
  const [tracks, setTracks] = useState<SvsTrack[]>([INITIAL_TRACK]);
  const [activeTrackId, setActiveTrackId] = useState<string>(INITIAL_TRACK.id);
  const [scale, setScale] = useState<ScaleId>(DEFAULT_PRESET.scale);
  const [tool, setTool] = useState<PianoRollTool>('select');
  const [quantize, setQuantize] = useState<number>(0.25);

  // Panel & push/pull layout state (auto-fits viewport)
  const [showArranger, setShowArranger] = useState(true);
  const [arrangerHeight, setArrangerHeight] = useState(() =>
    typeof window !== 'undefined' && window.innerHeight < 720 ? 124 : 156
  );
  const [arrangerCollapsed, setArrangerCollapsed] = useState(false);
  const [showMixer, setShowMixer] = useState(true);
  const [mixerHeight, setMixerHeight] = useState(() =>
    typeof window !== 'undefined' && window.innerHeight < 720 ? 102 : 120
  );
  const [showInspector, setShowInspector] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [inspectorWidth, setInspectorWidth] = useState(258);
  const [showPitchLane, setShowPitchLane] = useState(true);
  const [showPitchCurve, setShowPitchCurve] = useState(true);
  const [showWaveform, setShowWaveform] = useState(false);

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
    harmony: false,
    backingPad: false,
    robotMode: false,
    octaveShift: 0,
    volume: 0.85,
    espeakRate: 145,
    espeakBasePitch: 68,
    pitchCurve: DEFAULT_PRESET.pitchCurve ?? [],
  });

  const [tempoEvents, setTempoEvents] = useState<TempoEvent[]>([]);
  const [timeSigLabel, setTimeSigLabel] = useState('4/4');
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [tempoModalOpen, setTempoModalOpen] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [loop, setLoop] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [playheadBeat, setPlayheadBeat] = useState(0);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const historyRef = useRef<SvsTrack[][]>([]);
  const futureRef = useRef<SvsTrack[][]>([]);
  const tapTimesRef = useRef<number[]>([]);
  const inspectorResizeRef = useRef<{ startX: number; startW: number } | null>(null);
  const mixerResizeRef = useRef<{ startY: number; startH: number } | null>(null);
  selectedIdRef.current = selectedNoteId;

  const activeTrack = tracks.find((t) => t.id === activeTrackId) || tracks[0];

  const cloneTracks = useCallback(
    (list: SvsTrack[]): SvsTrack[] =>
      list.map((t) => ({
        ...t,
        notes: t.notes.map((n) => ({ ...n })),
        pitchCurve: t.pitchCurve.map((p) => ({ ...p })),
      })),
    []
  );

  const pushHistory = useCallback(
    (snapshot: SvsTrack[]) => {
      historyRef.current.push(cloneTracks(snapshot));
      if (historyRef.current.length > 40) historyRef.current.shift();
      futureRef.current = [];
      setCanUndo(historyRef.current.length > 0);
      setCanRedo(false);
    },
    [cloneTracks]
  );

  const runtimeParams: SvsParams = {
    ...params,
    tempoEvents,
    beatsPerBar,
    metronome: metronomeEnabled,
  };

  // Merged params reflecting the currently selected track for SingerPart & preview
  const activeParams: SvsParams = {
    ...runtimeParams,
    mode: activeTrack.mode,
    language: activeTrack.language,
    formantShift: activeTrack.formantShift,
    octaveShift: activeTrack.octaveShift,
    pitchCurve: activeTrack.pitchCurve,
    harmony: false,
    backingPad: false,
  };

  const updateTrack = useCallback((id: string, patch: Partial<SvsTrack>) => {
    setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const updateActiveTrack = useCallback(
    (patch: Partial<SvsTrack>) => {
      updateTrack(activeTrack.id, patch);
    },
    [activeTrack.id, updateTrack]
  );

  const handleToggleSolo = useCallback((id: string) => {
    setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, solo: !t.solo } : t)));
  }, []);

  const handleAddTrack = useCallback(() => {
    const idx = tracks.length;
    const color = TRACK_COLORS[idx % TRACK_COLORS.length];
    const nextTrack = createTrackFromPreset(
      `Track ${idx + 1}`,
      color,
      [],
      [],
      '',
      activeTrack.language
    );
    setTracks((prev) => [...prev, nextTrack]);
    setActiveTrackId(nextTrack.id);
    setSelectedNoteId(null);
    if (arrangerCollapsed) setArrangerCollapsed(false);
  }, [tracks.length, activeTrack.language, arrangerCollapsed]);

  const handleDuplicateTrack = useCallback(
    (id: string) => {
      const src = tracks.find((t) => t.id === id);
      if (!src) return;
      const color = TRACK_COLORS[tracks.length % TRACK_COLORS.length];
      const copy: SvsTrack = {
        ...src,
        id: nextNoteId('trk'),
        name: `${src.name} (Copy)`,
        color,
        notes: src.notes.map((n) => ({ ...n, id: nextNoteId('n') })),
        pitchCurve: src.pitchCurve.map((p) => ({ ...p })),
      };
      setTracks((prev) => [...prev, copy]);
      setActiveTrackId(copy.id);
    },
    [tracks]
  );

  const handleDeleteTrack = useCallback(
    (id: string) => {
      if (tracks.length <= 1) return;
      const remaining = tracks.filter((t) => t.id !== id);
      setTracks(remaining);
      if (activeTrackId === id) {
        setActiveTrackId(remaining[0].id);
        setSelectedNoteId(null);
      }
    },
    [tracks, activeTrackId]
  );

  const flashToast = useCallback((msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast((c) => (c === msg ? null : c)), 3000);
  }, []);

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    futureRef.current.push(cloneTracks(tracks));
    setTracks(prev);
    if (!prev.some((t) => t.id === activeTrackId)) {
      setActiveTrackId(prev[0].id);
    }
    setCanUndo(historyRef.current.length > 0);
    setCanRedo(futureRef.current.length > 0);
    flashToast('Undo');
  }, [tracks, activeTrackId, cloneTracks, flashToast]);

  const handleRedo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    historyRef.current.push(cloneTracks(tracks));
    setTracks(next);
    if (!next.some((t) => t.id === activeTrackId)) {
      setActiveTrackId(next[0].id);
    }
    setCanUndo(historyRef.current.length > 0);
    setCanRedo(futureRef.current.length > 0);
    flashToast('Redo');
  }, [tracks, activeTrackId, cloneTracks, flashToast]);

  const handleSetBaseBpm = useCallback((rawBpm: number) => {
    const nextBpm = Math.max(40, Math.min(260, Math.round(rawBpm) || 120));
    setParams((p) => {
      const maxBeats = getMaxBeatsUnderOneHour(nextBpm);
      return {
        ...p,
        bpm: nextBpm,
        totalBeats: Math.min(p.totalBeats, maxBeats),
      };
    });
  }, []);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-6);
    if (tapTimesRef.current.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < tapTimesRef.current.length; i++) {
        diffs.push(tapTimesRef.current[i] - tapTimesRef.current[i - 1]);
      }
      const avgMs = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const estimated = Math.round(60000 / Math.max(200, avgMs));
      handleSetBaseBpm(estimated);
      flashToast(`Tap Tempo: ${Math.max(40, Math.min(260, estimated))} BPM`);
    } else {
      flashToast('Tap again to set BPM…');
    }
  }, [handleSetBaseBpm, flashToast]);

  const handleTranspose = useCallback(
    (semitones: number) => {
      if (activeTrack.notes.length === 0) return;
      pushHistory(tracks);
      const nextNotes = activeTrack.notes.map((n) => ({
        ...n,
        pitch: Math.max(MIN_MIDI, Math.min(MAX_MIDI, n.pitch + semitones)),
      }));
      updateActiveTrack({ notes: nextNotes });
      flashToast(`Transposed ${semitones > 0 ? `+${semitones}` : semitones} st`);
    },
    [activeTrack.notes, pushHistory, tracks, updateActiveTrack, flashToast]
  );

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
    const totalNotes = tracks.reduce((sum, t) => sum + t.notes.length, 0);
    if (totalNotes === 0) {
      flashToast('No notes on any track yet.');
      return;
    }
    setIsPlaying(true);
    const startAt = playheadBeat >= params.totalBeats - 0.25 ? 0 : playheadBeat;
    try {
      const { usedFallback } = await svsAudioEngine.playTracks(tracks, runtimeParams, {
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
  }, [isPlaying, handleStop, tracks, runtimeParams, playheadBeat, loop, flashToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handlePlayToggle();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdRef.current) {
        e.preventDefault();
        const delId = selectedIdRef.current;
        pushHistory(tracks);
        setTracks((prev) =>
          prev.map((t) =>
            t.id === activeTrackId ? { ...t, notes: t.notes.filter((n) => n.id !== delId) } : t
          )
        );
        setSelectedNoteId(null);
      } else if (e.key === '1') setTool('select');
      else if (e.key === '2') setTool('draw');
      else if (e.key === '3') setTool('pitch');
      else if (e.key === '4') setTool('erase');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePlayToggle, handleUndo, handleRedo, pushHistory, tracks, activeTrackId]);

  useEffect(() => () => svsAudioEngine.dispose(), []);

  // Push live tempo, metronome, volume, mute/solo changes directly to the running lookahead scheduler
  useEffect(() => {
    if (!isPlaying) return;
    svsAudioEngine.updateLivePlayback(tracks, {
      ...params,
      tempoEvents,
      beatsPerBar,
      metronome: metronomeEnabled,
    });
  }, [isPlaying, tracks, params, tempoEvents, beatsPerBar, metronomeEnabled]);

  // Automatically keep workspace panels proportional to the current screen size
  useEffect(() => {
    const handleResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setArrangerHeight((h) => Math.max(88, Math.min(h, Math.floor(vh * 0.36))));
      setInspectorWidth((w) => Math.max(220, Math.min(w, Math.floor(vw * 0.32))));
      if (vw < 960) {
        setShowInspector(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleApplyStyle = (style: StylePresetItem) => {
    updateActiveTrack({
      styleId: style.id,
      formantShift: style.formantShift,
      octaveShift: style.octaveShift,
    });
    setParams((prev) => ({
      ...prev,
      formantShift: style.formantShift,
      breathiness: style.breathiness,
      vibrato: style.vibrato,
      legato: style.legato,
      reverb: style.reverb,
      robotMode: style.robotMode,
      octaveShift: style.octaveShift,
      espeakBasePitch: style.espeakBasePitch,
    }));
  };

  const handleLoadPreset = (id: string) => {
    const found = SONG_PRESETS.find((p) => p.id === id);
    if (!found) return;
    handleStop();
    updateActiveTrack({
      name: found.name,
      notes: found.notes.map((n) => ({ ...n })),
      pitchCurve: found.pitchCurve ? [...found.pitchCurve] : [],
      lyricsText: found.lyricsText,
      language: found.language,
    });
    setScale(found.scale);
    setTempoEvents([]);
    setBeatsPerBar(4);
    setTimeSigLabel('4/4');
    setParams((prev) => ({
      ...prev,
      bpm: found.bpm,
      totalBeats: found.totalBeats,
      language: found.language,
    }));
  };

  const handleNewProject = () => {
    handleStop();
    const fresh = createTrackFromPreset('Track 1', TRACK_COLORS[0], [], [], '', 'en');
    setTracks([fresh]);
    setActiveTrackId(fresh.id);
    setTempoEvents([]);
    setBeatsPerBar(4);
    setTimeSigLabel('4/4');
    setParams((prev) => ({ ...prev, totalBeats: 16 }));
    setSelectedNoteId(null);
    flashToast('Created new project.');
  };

  const handleImportFiles = async (files: File[]) => {
    if (files.length === 0) return;
    handleStop();
    try {
      const incomingTracks: SvsTrack[] = [];
      let importedBpm = params.bpm;
      let importedTempoEvents: TempoEvent[] | undefined;
      let importedBeatsPerBar: number | undefined;
      let maxBeatsNeeded = params.totalBeats;
      let totalNotesCount = 0;

      for (const file of files) {
        const proj = await importProjectFile(file);
        const nextBpm = Math.max(40, Math.min(260, proj.bpm || importedBpm));
        importedBpm = nextBpm;
        if (proj.tempoEvents && proj.tempoEvents.length > 0 && !importedTempoEvents) {
          importedTempoEvents = proj.tempoEvents;
        }
        if (proj.beatsPerBar && proj.beatsPerBar >= 1 && !importedBeatsPerBar) {
          importedBeatsPerBar = proj.beatsPerBar;
        }
        const maxBeats = getMaxBeatsUnderOneHour(nextBpm);

        const rawTracks =
          proj.tracks && proj.tracks.length > 0
            ? proj.tracks
            : [
                {
                  name: proj.name,
                  notes: proj.notes,
                  pitchCurve: proj.pitchCurve || [],
                  language: proj.language || activeTrack.language,
                },
              ];

        for (const rt of rawTracks) {
          const validNotes = resolveNoteOverlaps(rt.notes.filter((n) => n.start < maxBeats));
          if (validNotes.length === 0 && rawTracks.length > 1) continue;
          const endBeat =
            validNotes.length > 0
              ? Math.max(...validNotes.map((n) => n.start + n.duration))
              : 16;
          maxBeatsNeeded = Math.max(
            maxBeatsNeeded,
            Math.min(maxBeats, Math.ceil(endBeat / 4) * 4)
          );
          totalNotesCount += validNotes.length;
          const colorIdx = (tracks.length + incomingTracks.length) % TRACK_COLORS.length;
          incomingTracks.push({
            id: nextNoteId('trk'),
            name: rt.name || file.name,
            color: TRACK_COLORS[colorIdx],
            notes: validNotes,
            pitchCurve: rt.pitchCurve || [],
            lyricsText: validNotes.map((n) => n.lyric).join(' '),
            muted: Boolean(rt.muted),
            solo: false,
            volume: rt.volume ?? 0.85,
            pan: rt.pan ?? 0,
            language: rt.language || activeTrack.language,
            mode: rt.mode === 'espeak' ? 'espeak' : 'formant',
            formantShift: rt.formantShift ?? 3.2,
            octaveShift: rt.octaveShift ?? 0,
            styleId: 'bright-air',
          });
        }
      }

      if (incomingTracks.length === 0) {
        flashToast('No notes found in selected file(s).');
        return;
      }

      const maxAllowed = getMaxBeatsUnderOneHour(importedBpm);
      setParams((prev) => ({
        ...prev,
        bpm: importedBpm,
        totalBeats: Math.max(16, Math.min(maxAllowed, maxBeatsNeeded)),
      }));
      if (importedTempoEvents) {
        setTempoEvents(importedTempoEvents);
      } else {
        setTempoEvents([]);
      }
      if (importedBeatsPerBar) {
        setBeatsPerBar(importedBeatsPerBar);
        setTimeSigLabel(importedBeatsPerBar === 6 || importedBeatsPerBar === 7 ? `${importedBeatsPerBar}/8` : `${importedBeatsPerBar}/4`);
      }

      // If single empty track exists, replace it cleanly; otherwise append all imported tracks
      if (tracks.length === 1 && tracks[0].notes.length === 0) {
        setTracks(incomingTracks);
      } else {
        setTracks((prev) => [...prev, ...incomingTracks]);
      }
      setActiveTrackId(incomingTracks[0].id);
      setSelectedNoteId(null);
      flashToast(
        `Imported ${incomingTracks.length} ${incomingTracks.length === 1 ? 'track' : 'tracks'} (${totalNotesCount} notes).`
      );
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Failed to read project file.');
    }
  };

  const handleExportProject = (format: ExportFormatId) => {
    const safe = activeTrack.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'esing';
    const { notes, pitchCurve, name, language } = activeTrack;
    if (format === 'ust') {
      triggerDownload(new Blob([exportUst(notes, params.bpm, name)], { type: 'text/plain;charset=utf-8' }), `${safe}.ust`);
    } else if (format === 'ustx') {
      triggerDownload(new Blob([exportUstx(notes, params.bpm, pitchCurve, name)], { type: 'text/yaml;charset=utf-8' }), `${safe}.ustx`);
    } else if (format === 'svp') {
      triggerDownload(new Blob([exportSvp(notes, params.bpm, pitchCurve, name)], { type: 'application/json' }), `${safe}.svp`);
    } else if (format === 'vsqx') {
      triggerDownload(new Blob([exportVsqx(notes, params.bpm, name)], { type: 'application/xml' }), `${safe}.vsqx`);
    } else if (format === 'vpr') {
      triggerDownload(new Blob([exportVpr(notes, params.bpm, name)], { type: 'application/json' }), `${safe}.vpr`);
    } else if (format === 'musicxml') {
      triggerDownload(new Blob([exportMusicXml(notes, params.bpm, name)], { type: 'application/xml' }), `${safe}.musicxml`);
    } else if (format === 'mid') {
      triggerDownload(exportMidiBlob(notes, params.bpm, pitchCurve), `${safe}.mid`);
    } else if (format === 'esing') {
      triggerDownload(
        new Blob(
          [
            JSON.stringify(
              {
                version: 2,
                name,
                bpm: params.bpm,
                tempoEvents,
                beatsPerBar,
                language,
                notes,
                pitchCurve,
                tracks,
              },
              null,
              2
            ),
          ],
          { type: 'application/json' }
        ),
        `${safe}.esing.json`
      );
    }
    flashToast(`Exported ${safe}.${format}`);
  };

  const handleExportWav = async () => {
    const totalNotes = tracks.reduce((sum, t) => sum + t.notes.length, 0);
    if (totalNotes === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await svsAudioEngine.renderTracksWav(tracks, runtimeParams, (s) => {
        if (s) setStatusToast(s);
      });
      triggerDownload(blob, `${activeTrack.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'esing'}.wav`);
      flashToast('Exported Audio Mixdown (.wav)');
    } catch {
      flashToast('Failed to render WAV (project may be too long for browser RAM).');
    } finally {
      setIsExporting(false);
    }
  };

  const handleAssignLyrics = () => {
    const tokens = activeTrack.lyricsText.trim().replace(/[.,!?;:"()]/g, ' ').split(/\s+/).filter(Boolean);
    if (tokens.length === 0 || activeTrack.notes.length === 0) return;
    const updatedNotes = [...activeTrack.notes]
      .sort((a, b) => a.start - b.start)
      .map((n, i) => ({ ...n, lyric: tokens[i % tokens.length] }));
    updateActiveTrack({ notes: updatedNotes });
    flashToast(`Assigned ${tokens.length} syllables.`);
  };

  const handleRandomMelody = () => {
    handleStop();
    const nextNotes = generateRandomMelody(scale, params.totalBeats, activeTrack.lyricsText);
    updateActiveTrack({ notes: nextNotes });
    flashToast('Generated random melody.');
  };

  const startInspectorResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    inspectorResizeRef.current = { startX: e.clientX, startW: inspectorWidth };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveInspectorResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!inspectorResizeRef.current) return;
    // Dragging left increases right-sidebar width
    const next = inspectorResizeRef.current.startW + (inspectorResizeRef.current.startX - e.clientX);
    const maxW = Math.min(420, Math.floor(window.innerWidth * 0.36));
    setInspectorWidth(Math.max(220, Math.min(maxW, next)));
  };

  const endInspectorResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!inspectorResizeRef.current) return;
    inspectorResizeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const startMixerResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    mixerResizeRef.current = { startY: e.clientY, startH: mixerHeight };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveMixerResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!mixerResizeRef.current) return;
    const next = mixerResizeRef.current.startH + (mixerResizeRef.current.startY - e.clientY);
    setMixerHeight(Math.max(82, Math.min(210, next)));
  };

  const endMixerResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!mixerResizeRef.current) return;
    mixerResizeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const toolButtonClass = (active: boolean, activeColor = 'bg-[#1D72A8] border-[#4AB3F4] text-white') =>
    `h-6 w-7 inline-flex items-center justify-center rounded-[2px] border transition-colors ${
      active ? activeColor : 'bg-[#1F1F1F] border-[#404040] text-[#B8B8B8] hover:text-white hover:bg-[#333333]'
    }`;

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-[#1B1B1B] text-[#E5E7EB]">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".ust,.ustx,.svp,.vsqx,.vsq,.vpr,.musicxml,.xml,.mid,.midi,.json"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) handleImportFiles(files);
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
          updateActiveTrack({ notes: [] });
          setSelectedNoteId(null);
        }}
        onClearPitch={() => updateActiveTrack({ pitchCurve: [] })}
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

      {/* Row 2: Transport Bar */}
      <div className="h-12 shrink-0 bg-[#252525] border-b border-[#0E0E0E] px-3 flex items-center justify-between gap-4 select-none overflow-x-auto">
        <div className="flex items-center gap-4 shrink-0">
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

          <div className="flex flex-col gap-0.5">
            <div className="v-bracket-label">CONTROL</div>
            <div className="v-group-frame flex items-center gap-1">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className={`${toolButtonClass(false)} disabled:opacity-35`}
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className={`${toolButtonClass(false)} disabled:opacity-35`}
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMetronomeEnabled((v) => !v)}
                title="Toggle Metronome Click"
                aria-label="Metronome"
                className={toolButtonClass(metronomeEnabled, 'bg-[#1D72A8] border-[#4AB3F4] text-white')}
              >
                <Timer className="w-3.5 h-3.5" />
              </button>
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

          <div className="h-9 bg-[#121212] border border-[#3E3E3E] rounded-[2px] px-3 flex items-center gap-3 shrink-0">
            <span className="font-mono text-base font-medium tracking-wider text-[#29B6F6] tabular-nums">
              {formatLedCounter(playheadBeat, beatsPerBar)}
            </span>
            <div className="flex items-center gap-1 border-l border-[#2E2E2E] pl-2.5">
              <button
                type="button"
                onClick={() => handleSetBaseBpm(params.bpm - 1)}
                title="Decrease BPM by 1"
                aria-label="Decrease BPM"
                className="w-4 h-5 inline-flex items-center justify-center rounded-[2px] text-[#7D7D7D] hover:text-white hover:bg-[#222222]"
              >
                <Minus className="w-2.5 h-2.5" />
              </button>
              <div className="flex flex-col items-center leading-tight">
                <input
                  type="number"
                  min={40}
                  max={260}
                  value={params.bpm}
                  onChange={(e) => handleSetBaseBpm(Number(e.target.value) || 120)}
                  aria-label="Tempo BPM"
                  className="w-10 bg-transparent text-center font-mono text-xs text-[#29B6F6] focus:outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setTempoModalOpen(true)}
                  title="Open Tempo Map & Markers"
                  className="text-[7px] tracking-widest text-[#7D7D7D] hover:text-[#29B6F6]"
                >
                  TEMPO{tempoEvents.length > 0 ? ` (${tempoEvents.length})` : ''}
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleSetBaseBpm(params.bpm + 1)}
                title="Increase BPM by 1"
                aria-label="Increase BPM"
                className="w-4 h-5 inline-flex items-center justify-center rounded-[2px] text-[#7D7D7D] hover:text-white hover:bg-[#222222]"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={handleTapTempo}
                title="Tap Tempo"
                className="h-5 px-1.5 ml-0.5 bg-[#1E1E1E] hover:bg-[#1D72A8] border border-[#3C3C3C] hover:border-[#4AB3F4] rounded-[2px] text-[8px] font-mono font-semibold text-[#D4D4D4] hover:text-white transition-colors"
              >
                TAP
              </button>
            </div>
            <button
              type="button"
              onClick={() => setTempoModalOpen(true)}
              title="Click to edit Time Signature & Tempo Map"
              className="flex flex-col items-center leading-tight border-l border-[#2E2E2E] pl-2.5 hover:opacity-90"
            >
              <span className="font-mono text-xs text-[#29B6F6]">{timeSigLabel}</span>
              <span className="text-[7px] tracking-widest text-[#7D7D7D]">SIGNATURE</span>
            </button>
          </div>

          {statusToast && (
            <span className="text-[11px] font-mono text-[#FBBF24] truncate max-w-[260px]">
              {statusToast}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowArranger((v) => !v)}
            title="Toggle Track Panel"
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

      {/* Main Middle Area: (OpenUtau Track Arranger + Musical Editor) | Push/Pull Splitter | SingerPart Inspector */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {showArranger && (
            <ArrangerStrip
              tracks={tracks}
              activeTrackId={activeTrack.id}
              totalBeats={params.totalBeats}
              bpm={params.bpm}
              beatsPerBar={beatsPerBar}
              tempoEvents={tempoEvents}
              playheadBeat={playheadBeat}
              activeNoteId={activeNoteId}
              selectedNoteId={selectedNoteId}
              height={arrangerHeight}
              collapsed={arrangerCollapsed}
              onHeightChange={setArrangerHeight}
              onToggleCollapsed={() => setArrangerCollapsed((c) => !c)}
              onSelectTrack={(id) => {
                setActiveTrackId(id);
                setSelectedNoteId(null);
              }}
              onAddTrack={handleAddTrack}
              onDuplicateTrack={handleDuplicateTrack}
              onDeleteTrack={handleDeleteTrack}
              onUpdateTrack={updateTrack}
              onToggleSolo={handleToggleSolo}
              onTotalBeatsChange={(beats) => setParams((p) => ({ ...p, totalBeats: beats }))}
              onSeekBeat={(b) => setPlayheadBeat(b)}
              onOpenTempoModal={() => setTempoModalOpen(true)}
            />
          )}

          {/* Editor Tabs */}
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
                {editorTab === t.id && (
                  <span className="w-1.5 h-1.5" style={{ backgroundColor: activeTrack.color }} />
                )}
                <span>{t.label}</span>
              </button>
            ))}
            <span className="ml-auto mb-1 text-[9px] font-mono text-[#737373] truncate max-w-[200px]">
              Editing: <span className="text-[#D4D4D4]">{activeTrack.name}</span>
            </span>
          </div>

          {/* Editor Contextual Toolbar */}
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
                  title="Toggle Waveform Overlay"
                  className={toolButtonClass(showWaveform)}
                >
                  <AudioWaveform className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowPitchLane((v) => !v)}
                  title="Toggle Parameter Lane"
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
                value={activeTrack.language}
                onChange={(e) => {
                  const lang = e.target.value as SvsLanguageCode;
                  updateActiveTrack({ language: lang });
                  setParams((p) => ({ ...p, language: lang }));
                }}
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
                value={activeTrack.styleId}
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

            <div className="flex flex-col gap-0.5 min-w-[115px] shrink-0">
              <div className="v-bracket-label">SCALE</div>
              <select
                aria-label="Quick Scale Lock"
                value={scale}
                onChange={(e) => setScale(e.target.value as ScaleId)}
                className="h-6 bg-[#171717] border border-[#3E3E3E] rounded-[2px] px-1.5 text-[10px] text-[#29B6F6] focus:border-[#2395D8] focus:outline-none"
              >
                {(Object.keys(SCALE_LABELS) as ScaleId[]).map((s) => (
                  <option key={s} value={s}>
                    {SCALE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-0.5 shrink-0">
              <div className="v-bracket-label">TRANSPOSE</div>
              <div className="v-group-frame flex items-center gap-0.5">
                {[-12, -1, 1, 12].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleTranspose(st)}
                    title={`Transpose active track ${st > 0 ? `+${st}` : st} semitones`}
                    className="h-6 px-1.5 bg-[#1F1F1F] hover:bg-[#1D72A8] border border-[#404040] hover:border-[#4AB3F4] rounded-[2px] text-[9px] font-mono text-[#D4D4D4] hover:text-white transition-colors"
                  >
                    {st > 0 ? `+${st}` : st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-0.5 min-w-[130px] flex-1 max-w-[200px]">
              <div className="v-bracket-label">PART NAME</div>
              <input
                type="text"
                value={activeTrack.name}
                onChange={(e) => updateActiveTrack({ name: e.target.value })}
                className="h-6 bg-[#171717] border border-[#3E3E3E] rounded-[2px] px-2 text-[10px] text-white focus:border-[#2395D8] focus:outline-none"
              />
            </div>
          </div>

          {/* Active Editor Viewport */}
          {editorTab === 'musical' ? (
            <PianoRoll
              notes={activeTrack.notes}
              pitchCurve={activeTrack.pitchCurve}
              totalBeats={params.totalBeats}
              beatsPerBar={beatsPerBar}
              isPlaying={isPlaying}
              scale={scale}
              language={activeTrack.language}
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
                pushHistory(tracks);
                const n: SvsNote = { id: nextNoteId('n'), pitch, start, duration, lyric: 'la' };
                updateActiveTrack({ notes: resolveNoteOverlaps([...activeTrack.notes, n], n.id) });
                setSelectedNoteId(n.id);
              }}
              onUpdateNote={(id, patch) => {
                if (patch.pitch !== undefined || patch.start !== undefined || patch.duration !== undefined) {
                  pushHistory(tracks);
                }
                const mapped = activeTrack.notes.map((n) => (n.id === id ? { ...n, ...patch } : n));
                const shouldResolve = patch.start !== undefined || patch.duration !== undefined;
                updateActiveTrack({
                  notes: shouldResolve ? resolveNoteOverlaps(mapped, id) : mapped,
                });
              }}
              onDeleteNote={(id) => {
                pushHistory(tracks);
                updateActiveTrack({ notes: activeTrack.notes.filter((n) => n.id !== id) });
                if (selectedNoteId === id) setSelectedNoteId(null);
              }}
              onUpdatePitchCurve={(curve: PitchPoint[]) =>
                updateActiveTrack({ pitchCurve: curve })
              }
              onPreviewPitch={(pitch, lyric) =>
                svsAudioEngine.previewNote(pitch, lyric || 'la', activeParams)
              }
              onSeekBeat={(b) => setPlayheadBeat(b)}
              onExtendBars={() =>
                setParams((p) => ({
                  ...p,
                  totalBeats: Math.min(getMaxBeatsUnderOneHour(p.bpm), p.totalBeats + 16),
                }))
              }
              onDropFiles={handleImportFiles}
            />
          ) : editorTab === 'voice' ? (
            <div className="flex-1 bg-[#222222] p-6 overflow-y-auto v-scroll">
              <div className="max-w-xl space-y-5">
                <h2 className="text-sm font-semibold text-white">
                  Voice &amp; Language Settings — {activeTrack.name}
                </h2>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => updateActiveTrack({ mode: 'formant' as SvsEngineMode })}
                    className={`p-3 border rounded-[2px] text-left ${
                      activeTrack.mode === 'formant'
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
                    onClick={() => updateActiveTrack({ mode: 'espeak' as SvsEngineMode })}
                    className={`p-3 border rounded-[2px] text-left ${
                      activeTrack.mode === 'espeak'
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
                      value={activeTrack.lyricsText}
                      onChange={(e) => updateActiveTrack({ lyricsText: e.target.value })}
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
                      activeTrack.styleId === s.id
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

        {/* Vertical Push/Pull Splitter for SingerPart Inspector */}
        {showInspector ? (
          <>
            <div
              onPointerDown={startInspectorResize}
              onPointerMove={moveInspectorResize}
              onPointerUp={endInspectorResize}
              onPointerCancel={endInspectorResize}
              className="w-[8px] shrink-0 bg-[#1B1B1B] hover:bg-[#24323D] border-l border-r border-[#111111] flex flex-col items-center justify-center gap-1 cursor-col-resize group transition-colors select-none"
              title="Drag left/right to resize SingerPart"
            >
              <div className="h-10 w-[3px] rounded-full bg-[#404040] group-hover:bg-[#2395D8] transition-colors" />
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowInspector(false);
                }}
                className="w-[8px] py-1 inline-flex items-center justify-center text-[#737373] hover:text-white"
                title="Collapse SingerPart"
                aria-label="Collapse SingerPart"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
            <div className="shrink-0 flex" style={{ width: `${inspectorWidth}px` }}>
              <SingerPartPanel
                partName={activeTrack.name}
                onPartNameChange={(name) => updateActiveTrack({ name })}
                params={activeParams}
                selectedStyleId={activeTrack.styleId}
                lyricsLine={activeTrack.lyricsText}
                onLyricsLineChange={(text) => updateActiveTrack({ lyricsText: text })}
                onAssignLyrics={handleAssignLyrics}
                onApplyStyle={handleApplyStyle}
                onUpdateParams={(patch) => {
                  const trackPatch: Partial<SvsTrack> = {};
                  if (patch.language !== undefined) trackPatch.language = patch.language;
                  if (patch.formantShift !== undefined) trackPatch.formantShift = patch.formantShift;
                  if (patch.octaveShift !== undefined) trackPatch.octaveShift = patch.octaveShift;
                  if (Object.keys(trackPatch).length > 0) updateActiveTrack(trackPatch);
                  setParams((p) => ({ ...p, ...patch }));
                }}
                onModeChange={(mode) => {
                  if (isPlaying) handleStop();
                  updateActiveTrack({ mode });
                }}
                onClose={() => setShowInspector(false)}
              />
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setShowInspector(true)}
            className="w-5 shrink-0 bg-[#1F1F1F] hover:bg-[#2B2B2B] border-l border-[#111111] flex items-center justify-center text-[#9CA3AF] hover:text-white select-none"
            title="Expand SingerPart"
            aria-label="Expand SingerPart"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Bottom Dock: Resizable OpenUtau-aligned Track Mixer Console */}
      {showMixer && (
        <>
          <div
            onPointerDown={startMixerResize}
            onPointerMove={moveMixerResize}
            onPointerUp={endMixerResize}
            onPointerCancel={endMixerResize}
            className="h-[6px] shrink-0 bg-[#1B1B1B] hover:bg-[#24323D] border-t border-[#0E0E0E] flex items-center justify-center cursor-row-resize group"
            title="Drag up/down to resize Mixer Console"
          >
            <div className="w-10 h-[2px] rounded-full bg-[#404040] group-hover:bg-[#2395D8]" />
          </div>
          <MixerConsole
            tracks={tracks}
            activeTrackId={activeTrack.id}
            masterVolume={params.volume}
            isPlaying={isPlaying}
            height={mixerHeight}
            onSelectTrack={(id) => {
              setActiveTrackId(id);
              setSelectedNoteId(null);
            }}
            onUpdateTrack={updateTrack}
            onToggleSolo={handleToggleSolo}
            onMasterVolumeChange={(v) => setParams((p) => ({ ...p, volume: v }))}
          />
        </>
      )}
      <TempoModal
        open={tempoModalOpen}
        bpm={params.bpm}
        beatsPerBar={beatsPerBar}
        timeSigLabel={timeSigLabel}
        totalBeats={params.totalBeats}
        playheadBeat={playheadBeat}
        tempoEvents={tempoEvents}
        onClose={() => setTempoModalOpen(false)}
        onBaseBpmChange={handleSetBaseBpm}
        onTimeSigChange={(label, bpb) => {
          setTimeSigLabel(label);
          setBeatsPerBar(bpb);
        }}
        onTempoEventsChange={setTempoEvents}
      />
    </div>
  );
}
