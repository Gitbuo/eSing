import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { textToIpa } from '../lib/ipaConverter';
import {
  isBlackKey,
  MAX_MIDI,
  midiToNoteName,
  MIN_MIDI,
  samplePitchOffset,
  snapMidiToScale,
  type PianoRollTool,
  type PitchPoint,
  type ScaleId,
  type SvsLanguageCode,
  type SvsNote,
} from '../lib/svsTypes';

interface PianoRollProps {
  notes: SvsNote[];
  pitchCurve: PitchPoint[];
  totalBeats: number;
  beatsPerBar?: number;
  isPlaying?: boolean;
  scale: ScaleId;
  language: SvsLanguageCode;
  tool: PianoRollTool;
  quantize: number;
  showPitchCurve: boolean;
  showWaveform: boolean;
  showPitchLane: boolean;
  vibrato: number;
  legato: number;
  playheadBeat: number;
  activeNoteId: string | null;
  selectedNoteId: string | null;
  onSelectNote: (id: string | null) => void;
  onCreateNote: (pitch: number, startBeat: number, duration: number) => void;
  onUpdateNote: (id: string, patch: Partial<SvsNote>) => void;
  onDeleteNote: (id: string) => void;
  onUpdatePitchCurve: (curve: PitchPoint[]) => void;
  onPreviewPitch: (pitch: number, lyric?: string) => void;
  onSeekBeat: (beat: number) => void;
  onExtendBars?: () => void;
  onDropFiles?: (files: File[]) => void;
}

const KEY_WIDTH = 62;
const MIN_BEAT_W = 20;
const MAX_BEAT_W = 160;
const MIN_ROW_H = 12;
const MAX_ROW_H = 36;
const MIN_LANE_H = 48;
const MAX_LANE_H = 200;
const MAX_BEND = 6;

interface DragNoteState {
  noteId: string;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  originStart: number;
  originDuration: number;
  originPitch: number;
}

interface DrawNoteState {
  pitch: number;
  startBeat: number;
  endBeat: number;
}

function mergePitchStroke(existing: PitchPoint[], stroke: PitchPoint[]): PitchPoint[] {
  if (stroke.length === 0) return existing;
  const minBeat = Math.min(...stroke.map((p) => p.beat)) - 0.04;
  const maxBeat = Math.max(...stroke.map((p) => p.beat)) + 0.04;
  const kept = existing.filter((p) => p.beat < minBeat || p.beat > maxBeat);
  const merged = [...kept, ...stroke].sort((a, b) => a.beat - b.beat);
  const thinned: PitchPoint[] = [];
  for (const p of merged) {
    if (thinned.length === 0 || p.beat - thinned[thinned.length - 1].beat >= 0.03) {
      thinned.push({
        beat: Number(p.beat.toFixed(3)),
        offset: Number(Math.max(-MAX_BEND, Math.min(MAX_BEND, p.offset)).toFixed(2)),
      });
    } else {
      thinned[thinned.length - 1] = {
        beat: Number(p.beat.toFixed(3)),
        offset: Number(Math.max(-MAX_BEND, Math.min(MAX_BEND, p.offset)).toFixed(2)),
      };
    }
  }
  return thinned;
}

function buildNoteWaveformPath(
  noteId: string,
  x: number,
  yCenter: number,
  width: number,
  height: number
): string {
  const seed = noteId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const steps = Math.max(12, Math.floor(width / 2.5));
  const top: string[] = [];
  const bot: string[] = [];
  const maxAmp = height * 0.85;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const env =
      t < 0.14
        ? Math.pow(t / 0.14, 0.7)
        : t > 0.86
          ? Math.pow((1 - t) / 0.14, 0.8)
          : 0.78 + 0.22 * Math.sin(t * 22 + seed);
    const ripple =
      0.72 + 0.28 * Math.abs(Math.sin(i * 1.9 + seed) * Math.cos(i * 0.7 + seed * 0.3));
    const amp = Math.max(1.5, maxAmp * env * ripple);
    const px = x + t * width;
    top.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${(yCenter - amp).toFixed(1)}`);
    bot.unshift(`L ${px.toFixed(1)} ${(yCenter + amp).toFixed(1)}`);
  }
  return `${top.join(' ')} ${bot.join(' ')} Z`;
}

export function PianoRoll({
  notes,
  pitchCurve,
  totalBeats,
  beatsPerBar = 4,
  isPlaying = false,
  scale,
  language,
  tool,
  quantize,
  showPitchCurve,
  showWaveform,
  showPitchLane,
  vibrato,
  legato,
  playheadBeat,
  activeNoteId,
  selectedNoteId,
  onSelectNote,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onUpdatePitchCurve,
  onPreviewPitch,
  onSeekBeat,
  onExtendBars,
  onDropFiles,
}: PianoRollProps) {
  const safeBpb = Math.max(1, beatsPerBar);
  const [beatWidth, setBeatWidth] = useState(64);
  const [rowHeight, setRowHeight] = useState(20);
  const [laneHeight, setLaneHeight] = useState(82);
  const [followPlayhead, setFollowPlayhead] = useState(true);

  const [drag, setDrag] = useState<DragNoteState | null>(null);
  const [drawGhost, setDrawGhost] = useState<DrawNoteState | null>(null);
  const [isErasing, setIsErasing] = useState(false);
  const [isDrawingPitch, setIsDrawingPitch] = useState(false);
  const [laneParam, setLaneParam] = useState<'pitch' | 'air' | 'dynamics'>('pitch');
  const pitchStrokeRef = useRef<PitchPoint[]>([]);
  const pitchOriginRef = useRef<number>(60);
  const laneResizeRef = useRef<{ startY: number; startH: number } | null>(null);

  const [isDragOverFile, setIsDragOverFile] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [hoveredKey, setHoveredKey] = useState<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [viewBounds, setViewBounds] = useState({ left: 0, width: 1200 });
  const hasAutoScrolledRef = useRef(false);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const sync = () => setViewBounds({ left: el.scrollLeft, width: el.clientWidth || 1200 });
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-center vertically on the track's melody (or C4) across C0–C8
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const targetMidi =
      notes.length > 0
        ? Math.round(notes.reduce((sum, n) => sum + n.pitch, 0) / notes.length)
        : 60;
    const centerY = (MAX_MIDI - targetMidi) * rowHeight;
    const scrollTarget = Math.max(0, centerY - el.clientHeight * 0.42);
    if (!hasAutoScrolledRef.current || el.scrollTop === 0) {
      el.scrollTop = scrollTarget;
      hasAutoScrolledRef.current = true;
    }
  }, [notes.length > 0 ? notes[0]?.id : 'empty', rowHeight]);

  // Keep the playhead smoothly in view during playback
  useEffect(() => {
    if (!isPlaying || !followPlayhead) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const playheadX = playheadBeat * beatWidth;
    const visibleW = Math.max(120, el.clientWidth - KEY_WIDTH);
    if (playheadX < el.scrollLeft + 20 || playheadX > el.scrollLeft + visibleW - 60) {
      el.scrollLeft = Math.max(0, playheadX - visibleW * 0.25);
    }
  }, [isPlaying, followPlayhead, playheadBeat, beatWidth]);

  const snapStep = quantize > 0 ? quantize : 0.125;

  const visStartBeat = Math.max(0, Math.floor((viewBounds.left - KEY_WIDTH) / beatWidth) - 4);
  const visEndBeat = Math.min(totalBeats, Math.ceil((viewBounds.left + viewBounds.width) / beatWidth) + 4);

  const pitches = useMemo(() => {
    const arr: number[] = [];
    for (let m = MAX_MIDI; m >= MIN_MIDI; m--) arr.push(m);
    return arr;
  }, []);

  const gridWidth = totalBeats * beatWidth;
  const gridHeight = pitches.length * rowHeight;

  const activeNotePitch = useMemo(() => {
    if (!activeNoteId) return null;
    return notes.find((n) => n.id === activeNoteId)?.pitch ?? null;
  }, [activeNoteId, notes]);

  const ipaMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of notes) {
      const res = textToIpa(n.lyric || 'la', language);
      const tok = res.tokens.find((t) => !t.isPunctuation);
      map.set(n.id, tok ? tok.ipa : '');
    }
    return map;
  }, [notes, language]);

  const visibleNotes = useMemo(
    () => notes.filter((n) => n.start + n.duration >= visStartBeat && n.start <= visEndBeat),
    [notes, visStartBeat, visEndBeat]
  );

  const pitchCurvePath = useMemo(() => {
    if (!showPitchCurve || visibleNotes.length === 0) return '';
    const sorted = [...visibleNotes].sort((a, b) => a.start - b.start);
    const segments: string[] = [];

    for (let i = 0; i < sorted.length; i++) {
      const note = sorted[i];
      const prev = i > 0 ? sorted[i - 1] : null;
      const xStart = note.start * beatWidth;
      const xEnd = (note.start + note.duration) * beatWidth;
      const baseY = (MAX_MIDI - note.pitch) * rowHeight + rowHeight / 2;

      const isLegato =
        prev !== null &&
        Math.abs(note.start - (prev.start + prev.duration)) <= 0.45;

      const pts: string[] = [];
      const stepPx = 3;
      for (let x = xStart; x <= xEnd; x += stepPx) {
        const beat = x / beatWidth;
        const progressPx = x - xStart;
        const norm = progressPx / Math.max(1, xEnd - xStart);

        let y = baseY;
        if (isLegato && prev && legato > 0.02) {
          const glidePx = Math.min((xEnd - xStart) * 0.35, 16 + legato * 28);
          if (progressPx < glidePx) {
            const prevY = (MAX_MIDI - prev.pitch) * rowHeight + rowHeight / 2;
            const t = progressPx / Math.max(1, glidePx);
            y = prevY + (baseY - prevY) * (t * t * (3 - 2 * t));
          }
        }

        const onsetRamp = Math.max(0, Math.min(1, (norm - 0.16) / 0.3));
        const vibAmp = vibrato * (rowHeight * 0.25) * onsetRamp * (note.duration >= 0.7 ? 1 : 0.28);
        const vibY = Math.sin(progressPx * 0.33) * vibAmp;
        const bendOffset = samplePitchOffset(pitchCurve, beat);
        const bendY = -bendOffset * rowHeight;

        pts.push(`${pts.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${(y + vibY + bendY).toFixed(1)}`);
      }
      segments.push(pts.join(' '));
    }
    return segments.join(' ');
  }, [visibleNotes, pitchCurve, vibrato, legato, showPitchCurve, beatWidth, rowHeight]);

  const lanePath = useMemo(() => {
    if (pitchCurve.length === 0) return '';
    const midY = laneHeight / 2;
    const scaleY = (laneHeight * 0.42) / MAX_BEND;
    const parts: string[] = [];
    for (let i = 0; i < pitchCurve.length; i++) {
      const p = pitchCurve[i];
      if (p.beat < visStartBeat - 2 || p.beat > visEndBeat + 2) continue;
      const prev = i > 0 ? pitchCurve[i - 1] : null;
      const x = p.beat * beatWidth;
      const y = midY - p.offset * scaleY;
      const isBreak = !prev || p.beat - prev.beat > 0.75 || parts.length === 0;
      parts.push(`${isBreak ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return parts.join(' ');
  }, [pitchCurve, visStartBeat, visEndBeat, beatWidth, laneHeight]);

  const visibleRulerBeats = useMemo(() => {
    const out: number[] = [];
    const start = Math.max(0, Math.floor(visStartBeat));
    const end = Math.min(totalBeats - 1, Math.ceil(visEndBeat));
    for (let b = start; b <= end; b++) out.push(b);
    return out;
  }, [visStartBeat, visEndBeat, totalBeats]);

  const handleFitView = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const availW = Math.max(240, el.clientWidth - KEY_WIDTH - 24);
    const availH = Math.max(160, el.clientHeight - 28 - (showPitchLane ? laneHeight : 0));

    if (notes.length === 0) {
      setBeatWidth(Math.max(MIN_BEAT_W, Math.min(MAX_BEAT_W, Math.floor(availW / Math.min(16, totalBeats)))));
      setRowHeight(20);
      el.scrollLeft = 0;
      el.scrollTop = Math.max(0, (MAX_MIDI - 60) * 20 - availH * 0.45);
      return;
    }

    const minStart = Math.min(...notes.map((n) => n.start));
    const maxEnd = Math.max(...notes.map((n) => n.start + n.duration));
    const spanBeats = Math.max(4, maxEnd - minStart + 1);
    const nextBW = Math.max(MIN_BEAT_W, Math.min(MAX_BEAT_W, Math.floor(availW / spanBeats)));

    const minP = Math.min(...notes.map((n) => n.pitch));
    const maxP = Math.max(...notes.map((n) => n.pitch));
    const spanP = Math.max(10, maxP - minP + 4);
    const nextRH = Math.max(MIN_ROW_H, Math.min(MAX_ROW_H, Math.floor(availH / spanP)));

    setBeatWidth(nextBW);
    setRowHeight(nextRH);

    window.requestAnimationFrame(() => {
      el.scrollLeft = Math.max(0, minStart * nextBW - 24);
      const midP = (minP + maxP) / 2;
      el.scrollTop = Math.max(0, (MAX_MIDI - midP) * nextRH - availH * 0.45);
    });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 8 : -8;
      setBeatWidth((w) => Math.max(MIN_BEAT_W, Math.min(MAX_BEAT_W, w + delta)));
    } else if (e.altKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 2 : -2;
      setRowHeight((h) => Math.max(MIN_ROW_H, Math.min(MAX_ROW_H, h + delta)));
    }
  };

  const getNearestNotePitch = (beat: number, fallback: number) => {
    const active = notes.find((n) => beat >= n.start && beat <= n.start + n.duration);
    return active ? active.pitch : fallback;
  };

  const handleGridPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (editingNoteId) {
      commitEdit();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const beat = Math.max(0, Math.min(totalBeats, x / beatWidth));
    const rowIdx = Math.floor(y / rowHeight);
    const rawPitch = Math.max(MIN_MIDI, Math.min(MAX_MIDI, MAX_MIDI - rowIdx));

    if (tool === 'pitch') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const origin = getNearestNotePitch(beat, rawPitch);
      pitchOriginRef.current = origin;
      const exactPitchFloat = MAX_MIDI - y / rowHeight + 0.5;
      const offset = Math.max(-MAX_BEND, Math.min(MAX_BEND, exactPitchFloat - origin));
      pitchStrokeRef.current = [{ beat, offset }];
      setIsDrawingPitch(true);
      onUpdatePitchCurve(mergePitchStroke(pitchCurve, pitchStrokeRef.current));
      return;
    }

    if (tool === 'erase') {
      setIsErasing(true);
      return;
    }

    if (tool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const snappedBeat = Math.max(0, Math.min(totalBeats - snapStep, Math.floor(beat / snapStep) * snapStep));
      const snappedPitch = snapMidiToScale(rawPitch, scale);
      setDrawGhost({
        pitch: snappedPitch,
        startBeat: snappedBeat,
        endBeat: Math.min(totalBeats, snappedBeat + Math.max(0.5, snapStep)),
      });
      return;
    }

    if (e.target === e.currentTarget) {
      const snappedBeat = Math.max(0, Math.min(totalBeats - 0.5, Math.floor(beat / 0.5) * 0.5));
      const snappedPitch = snapMidiToScale(rawPitch, scale);
      onCreateNote(snappedPitch, snappedBeat, 1);
      onPreviewPitch(snappedPitch, 'la');
    }
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(gridWidth, e.clientX - rect.left));
    const y = Math.max(0, Math.min(gridHeight, e.clientY - rect.top));

    if (isDrawingPitch) {
      const beat = x / beatWidth;
      const exactPitchFloat = MAX_MIDI - y / rowHeight + 0.5;
      const offset = Math.max(-MAX_BEND, Math.min(MAX_BEND, exactPitchFloat - pitchOriginRef.current));
      pitchStrokeRef.current.push({ beat, offset });
      onUpdatePitchCurve(mergePitchStroke(pitchCurve, pitchStrokeRef.current));
      return;
    }

    if (drawGhost) {
      const rawBeat = x / beatWidth;
      const nextNote = notes
        .filter((n) => n.start >= drawGhost.startBeat + 0.01)
        .sort((a, b) => a.start - b.start)[0];
      const maxEnd = nextNote ? nextNote.start : totalBeats;
      const snappedEnd = Math.max(
        drawGhost.startBeat + snapStep,
        Math.min(maxEnd, Math.ceil(rawBeat / snapStep) * snapStep)
      );
      setDrawGhost({ ...drawGhost, endBeat: Math.min(totalBeats, snappedEnd) });
      return;
    }

    if (drag) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const beatDelta = Math.round(dx / (beatWidth * snapStep)) * snapStep;
      if (drag.mode === 'move') {
        const pitchDelta = -Math.round(dy / rowHeight);
        const nextStart = Math.max(0, Math.min(totalBeats - drag.originDuration, drag.originStart + beatDelta));
        const rawPitch = Math.max(MIN_MIDI, Math.min(MAX_MIDI, drag.originPitch + pitchDelta));
        onUpdateNote(drag.noteId, { start: nextStart, pitch: snapMidiToScale(rawPitch, scale) });
      } else {
        const nextNeighbor = notes
          .filter((n) => n.id !== drag.noteId && n.start >= drag.originStart + 0.01)
          .sort((a, b) => a.start - b.start)[0];
        const maxDur = nextNeighbor
          ? Math.max(snapStep, nextNeighbor.start - drag.originStart)
          : totalBeats - drag.originStart;
        const nextDur = Math.max(snapStep, Math.min(maxDur, drag.originDuration + beatDelta));
        onUpdateNote(drag.noteId, { duration: nextDur });
      }
    }
  };

  const handleGridPointerUp = () => {
    if (isDrawingPitch) {
      setIsDrawingPitch(false);
      pitchStrokeRef.current = [];
    }
    if (isErasing) setIsErasing(false);
    if (drawGhost) {
      const dur = Math.max(snapStep, drawGhost.endBeat - drawGhost.startBeat);
      onCreateNote(drawGhost.pitch, drawGhost.startBeat, dur);
      onPreviewPitch(drawGhost.pitch, 'la');
      setDrawGhost(null);
    }
    if (drag) {
      const note = notes.find((n) => n.id === drag.noteId);
      if (note && drag.mode === 'move' && note.pitch !== drag.originPitch) {
        onPreviewPitch(note.pitch, note.lyric);
      }
      setDrag(null);
    }
  };

  const handleLanePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const beat = Math.max(0, Math.min(totalBeats, (e.clientX - rect.left) / beatWidth));
    const normY = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / laneHeight));
    const offset = (normY * 2 - 1) * MAX_BEND;
    pitchStrokeRef.current = [{ beat, offset }];
    setIsDrawingPitch(true);
    onUpdatePitchCurve(mergePitchStroke(pitchCurve, pitchStrokeRef.current));
  };

  const handleLanePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingPitch) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const beat = Math.max(0, Math.min(totalBeats, (e.clientX - rect.left) / beatWidth));
    const normY = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / laneHeight));
    const offset = (normY * 2 - 1) * MAX_BEND;
    pitchStrokeRef.current.push({ beat, offset });
    onUpdatePitchCurve(mergePitchStroke(pitchCurve, pitchStrokeRef.current));
  };

  const handleNotePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    note: SvsNote,
    mode: 'move' | 'resize'
  ) => {
    if (tool === 'pitch') return;
    e.stopPropagation();
    if (e.button === 2 || tool === 'erase') {
      onDeleteNote(note.id);
      setIsErasing(tool === 'erase');
      return;
    }
    onSelectNote(note.id);
    if (editingNoteId === note.id) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({
      noteId: note.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      originStart: note.start,
      originDuration: note.duration,
      originPitch: note.pitch,
    });
  };

  const startEditing = (note: SvsNote) => {
    setEditingNoteId(note.id);
    setEditingValue(note.lyric);
    onSelectNote(note.id);
  };

  const commitEdit = () => {
    if (!editingNoteId) return;
    onUpdateNote(editingNoteId, { lyric: editingValue.trim() || 'la' });
    setEditingNoteId(null);
  };

  const startLaneResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    laneResizeRef.current = { startY: e.clientY, startH: laneHeight };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveLaneResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!laneResizeRef.current) return;
    const next = laneResizeRef.current.startH + (laneResizeRef.current.startY - e.clientY);
    setLaneHeight(Math.max(MIN_LANE_H, Math.min(MAX_LANE_H, next)));
  };

  const endLaneResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!laneResizeRef.current) return;
    laneResizeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const totalHeight = 20 + gridHeight + (showPitchLane ? laneHeight + 6 : 0);

  return (
    <div
      className={`relative flex-1 min-h-0 flex flex-col bg-[#222222] overflow-hidden select-none ${
        isDragOverFile ? 'ring-2 ring-inset ring-[#29B6F6]' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOverFile(true);
      }}
      onDragLeave={() => setIsDragOverFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOverFile(false);
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length > 0 && onDropFiles) onDropFiles(files);
      }}
    >
      {isDragOverFile && (
        <div className="pointer-events-none absolute inset-0 z-50 bg-[#0D3B56]/80 flex items-center justify-center">
          <div className="border border-[#38BDF8] bg-[#141414] px-5 py-2.5 text-xs font-semibold text-white">
            Drop one or more .ust / .ustx / .svp / .vsqx / .vpr / .musicxml / .mid files
          </div>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onWheel={handleWheel}
        onScroll={(e) => {
          const el = e.currentTarget;
          setViewBounds({ left: el.scrollLeft, width: el.clientWidth || 1200 });
        }}
        className="flex-1 overflow-auto v-scroll"
        onPointerUp={handleGridPointerUp}
        onPointerCancel={handleGridPointerUp}
      >
        <div className="relative" style={{ width: KEY_WIDTH + gridWidth, height: totalHeight }}>
          {/* Top-left corner */}
          <div
            className="sticky top-0 left-0 z-30 bg-[#2A2A2A] border-b border-r border-[#111111] flex items-center justify-center text-[8px] font-mono text-[#8A8A8A]"
            style={{ width: KEY_WIDTH, height: 20 }}
          >
            C0–C8
          </div>

          {/* Sky-Blue Measure Ruler */}
          <div
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              onSeekBeat(Math.max(0, Math.min(totalBeats, (e.clientX - rect.left) / beatWidth)));
            }}
            className="sticky top-0 z-20 cursor-pointer bg-[#6DA4CC] border-b border-[#141414]"
            style={{
              marginLeft: KEY_WIDTH,
              marginTop: -20,
              width: gridWidth,
              height: 20,
            }}
          >
            {visibleRulerBeats.map((beat) => {
              const isBar = beat % safeBpb === 0;
              return (
                <div
                  key={beat}
                  className={`absolute top-0 bottom-0 flex items-center pl-1 text-[10px] font-mono tabular-nums pointer-events-none ${
                    isBar
                      ? 'border-l border-[#2D4F69] text-[#0F2433] font-bold'
                      : 'border-l border-[#558CB5] text-[#1A3D57]/70'
                  }`}
                  style={{ left: beat * beatWidth, width: beatWidth }}
                >
                  {isBar ? beat / safeBpb + 1 : ''}
                </div>
              );
            })}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-white will-change-transform"
              style={{ transform: `translateX(${playheadBeat * beatWidth}px)` }}
            >
              <div className="w-2 h-2 -ml-[3.5px] bg-white rotate-45 -mt-1" />
            </div>
          </div>

          {/* Piano Keyboard (C0–C8) */}
          <div
            className="sticky left-0 z-20 bg-[#181818] border-r border-[#111111]"
            style={{ width: KEY_WIDTH, height: gridHeight }}
          >
            {pitches.map((midi) => {
              const black = isBlackKey(midi);
              const isC = midi % 12 === 0;
              const isActive = activeNotePitch === midi || hoveredKey === midi;
              return (
                <button
                  key={midi}
                  type="button"
                  onPointerEnter={() => setHoveredKey(midi)}
                  onPointerLeave={() => setHoveredKey(null)}
                  onClick={() => onPreviewPitch(midi, 'la')}
                  className={`relative w-full border-b border-[#5A5A5A] flex items-center justify-end pr-1.5 text-[9px] font-mono transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#29B6F6] text-black font-bold'
                      : black
                        ? 'bg-[#EFEFEF] text-[#333333]'
                        : 'bg-[#F3F3F3] text-[#222222] hover:bg-[#DCEEFB]'
                  }`}
                  style={{ height: rowHeight }}
                >
                  {black && (
                    <span
                      className={`absolute left-0 top-[2px] bottom-[2px] w-[62%] rounded-r-[2px] border border-[#0A0A0A] ${
                        isActive ? 'bg-[#0284C7]' : 'bg-[#121212]'
                      }`}
                    />
                  )}
                  <span className="relative z-10">{isC ? midiToNoteName(midi) : ''}</span>
                </button>
              );
            })}
          </div>

          {/* Piano Roll Grid */}
          <div
            onPointerDown={handleGridPointerDown}
            onPointerMove={handleGridPointerMove}
            onContextMenu={(e) => e.preventDefault()}
            className={`relative ${
              tool === 'draw'
                ? 'cursor-crosshair'
                : tool === 'pitch'
                  ? 'cursor-cell'
                  : tool === 'erase'
                    ? 'cursor-not-allowed'
                    : 'cursor-default'
            }`}
            style={{
              marginLeft: KEY_WIDTH,
              marginTop: -gridHeight,
              width: gridWidth,
              height: gridHeight,
            }}
          >
            {pitches.map((midi, idx) => {
              const black = isBlackKey(midi);
              const isC = midi % 12 === 0;
              return (
                <div
                  key={midi}
                  className={`pointer-events-none absolute left-0 right-0 border-b ${
                    isC ? 'border-[#4D5258]' : 'border-[#383838]'
                  } ${black ? 'bg-[#242424]' : 'bg-[#2E2E2E]'}`}
                  style={{ top: idx * rowHeight, height: rowHeight }}
                />
              );
            })}

            <div
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage: `repeating-linear-gradient(to right, #545A62 0px, #545A62 1px, transparent 1px, transparent ${beatWidth * safeBpb}px), repeating-linear-gradient(to right, #3B3B3B 0px, #3B3B3B 1px, transparent 1px, transparent ${beatWidth}px), repeating-linear-gradient(to right, #313131 0px, #313131 1px, transparent 1px, transparent ${beatWidth / 2}px)`,
              }}
            />

            {showWaveform && visibleNotes.length > 0 && (
              <svg
                className="pointer-events-none absolute inset-0 z-[5] overflow-visible"
                width={gridWidth}
                height={gridHeight}
              >
                {visibleNotes.map((note) => {
                  const x = note.start * beatWidth;
                  const w = Math.max(16, note.duration * beatWidth);
                  const yCenter = (MAX_MIDI - note.pitch) * rowHeight + rowHeight / 2;
                  return (
                    <path
                      key={note.id}
                      d={buildNoteWaveformPath(note.id, x, yCenter, w, rowHeight)}
                      fill="#23B2E8"
                      fillOpacity={0.68}
                    />
                  );
                })}
              </svg>
            )}

            {drawGhost && (
              <div
                className="pointer-events-none absolute z-20 border border-dashed border-[#7DD3FC] bg-[#2395D8]/45"
                style={{
                  left: drawGhost.startBeat * beatWidth,
                  top: (MAX_MIDI - drawGhost.pitch) * rowHeight + 1,
                  width: Math.max(18, (drawGhost.endBeat - drawGhost.startBeat) * beatWidth),
                  height: rowHeight - 2,
                }}
              />
            )}

            {visibleNotes.map((note) => {
              const x = note.start * beatWidth;
              const w = Math.max(18, note.duration * beatWidth - 1);
              const y = (MAX_MIDI - note.pitch) * rowHeight + 1;
              const isSelected = selectedNoteId === note.id;
              const isActive = activeNoteId === note.id;
              const isEditing = editingNoteId === note.id;
              const ipa = ipaMap.get(note.id) || '';

              return (
                <div
                  key={note.id}
                  onPointerDown={(e) => handleNotePointerDown(e, note, 'move')}
                  onPointerEnter={() => {
                    if (isErasing && tool === 'erase') onDeleteNote(note.id);
                  }}
                  onDoubleClick={(e) => {
                    if (tool === 'pitch') return;
                    e.stopPropagation();
                    startEditing(note);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onDeleteNote(note.id);
                  }}
                  className={`absolute z-10 ${
                    tool === 'pitch' ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'
                  }`}
                  style={{ left: x, top: y, width: w, height: Math.max(10, rowHeight - 2) }}
                >
                  <div
                    className={`relative w-full h-full flex items-center px-1.5 overflow-hidden border ${
                      showWaveform
                        ? isSelected
                          ? 'border-dashed border-white bg-transparent'
                          : 'border-dashed border-white/55 bg-transparent'
                        : isActive
                          ? 'bg-[#29B6F6] border-[#E0F2FE]'
                          : isSelected
                            ? 'bg-[#2878AD] border-[#7DD3FC]'
                            : 'bg-[#2B5A7A]/90 border-[#4B8DB8]/70 hover:bg-[#316A91]'
                    }`}
                  >
                    {isEditing ? (
                      <input
                        autoFocus
                        value={editingValue}
                        onChange={(e) => setEditingValue(e.target.value)}
                        onBlur={commitEdit}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') commitEdit();
                          if (e.key === 'Escape') setEditingNoteId(null);
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        className="w-full h-[14px] px-1 text-[10px] bg-[#111111] text-white outline-none"
                      />
                    ) : (
                      rowHeight >= 15 && (
                        <span className="font-mono text-[9px] text-[#DCEEF9]/90 truncate pointer-events-none">
                          {ipa}
                        </span>
                      )
                    )}

                    {tool !== 'pitch' && tool !== 'erase' && (
                      <div
                        onPointerDown={(e) => handleNotePointerDown(e, note, 'resize')}
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/30"
                      />
                    )}
                  </div>

                  {!isEditing && (
                    <span
                      className="pointer-events-none absolute left-0.5 text-[10px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] whitespace-nowrap"
                      style={{ top: rowHeight - 1 }}
                    >
                      {note.lyric}
                    </span>
                  )}
                </div>
              );
            })}

            {pitchCurvePath && (
              <svg
                className="pointer-events-none absolute inset-0 z-20 overflow-visible"
                width={gridWidth}
                height={gridHeight}
              >
                <path
                  d={pitchCurvePath}
                  fill="none"
                  stroke="#E89226"
                  strokeWidth={1.65}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}

            <div
              className="pointer-events-none absolute top-0 bottom-0 z-30 w-[1.5px] bg-white will-change-transform"
              style={{ transform: `translateX(${playheadBeat * beatWidth}px)` }}
            />
          </div>

          {/* Resizable Bottom Parameter Lane */}
          {showPitchLane && (
            <>
              <div
                onPointerDown={startLaneResize}
                onPointerMove={moveLaneResize}
                onPointerUp={endLaneResize}
                onPointerCancel={endLaneResize}
                className="sticky left-0 z-30 bg-[#1B1B1B] hover:bg-[#24323D] border-t border-b border-[#0C0C0C] h-[6px] cursor-row-resize flex items-center justify-center"
                style={{ width: KEY_WIDTH + gridWidth }}
                title="Drag up/down to resize parameter lane"
              >
                <div className="sticky left-1/2 w-10 h-[2px] bg-[#4A4A4A] rounded-full" />
              </div>

              <div
                className="sticky left-0 z-20 bg-[#252525] border-r border-[#111111] p-1.5 flex flex-col justify-between"
                style={{ width: KEY_WIDTH, height: laneHeight }}
              >
                <select
                  value={laneParam}
                  onChange={(e) => setLaneParam(e.target.value as 'pitch' | 'air' | 'dynamics')}
                  aria-label="Automation Parameter"
                  className="w-full h-5 bg-[#161616] border border-[#444444] rounded-[2px] text-[9px] text-[#E5E7EB] px-0.5 focus:outline-none"
                >
                  <option value="pitch">Pitch</option>
                  <option value="air">Air</option>
                  <option value="dynamics">Dyn</option>
                </select>
                <div className="flex flex-col items-end text-[8px] font-mono text-[#7D7D7D] leading-tight">
                  <span>+{MAX_BEND}st</span>
                  <span>0</span>
                  <span>-{MAX_BEND}st</span>
                </div>
              </div>

              <div
                onPointerDown={handleLanePointerDown}
                onPointerMove={handleLanePointerMove}
                className="relative bg-[#141414] cursor-crosshair"
                style={{
                  marginLeft: KEY_WIDTH,
                  marginTop: -laneHeight,
                  width: gridWidth,
                  height: laneHeight,
                }}
                title="Drag to draw Pitch Bend automation"
              >
                <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-[#2E2E2E]" />
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage: `repeating-linear-gradient(to right, #333333 0px, #333333 1px, transparent 1px, transparent ${beatWidth * safeBpb}px), repeating-linear-gradient(to right, #202020 0px, #202020 1px, transparent 1px, transparent ${beatWidth}px)`,
                  }}
                />
                <svg className="pointer-events-none absolute inset-0" width={gridWidth} height={laneHeight}>
                  {lanePath && (
                    <path
                      d={lanePath}
                      fill="none"
                      stroke={laneParam === 'pitch' ? '#29B6F6' : '#E89226'}
                      strokeWidth={1.8}
                    />
                  )}
                </svg>
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-white will-change-transform"
                  style={{ transform: `translateX(${playheadBeat * beatWidth}px)` }}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Zoom & Extend Status Bar (VOCALOID / OpenUtau style) */}
      <div className="h-6 shrink-0 bg-[#1D1D1D] border-t border-[#0E0E0E] px-2.5 flex items-center justify-between gap-3 text-[9px] font-mono text-[#9CA3AF]">
        <div className="flex items-center gap-2">
          <span>{notes.length} notes</span>
          <span className="text-[#404040]">|</span>
          <span>Ctrl+Wheel: H-Zoom · Alt+Wheel: V-Zoom</span>
          <button
            type="button"
            onClick={() => setFollowPlayhead((v) => !v)}
            className={`px-1.5 h-4 border rounded-[2px] transition-colors ${
              followPlayhead
                ? 'bg-[#173E58] border-[#29B6F6] text-[#7DD3FC]'
                : 'bg-[#262626] border-[#3E3E3E] text-[#9CA3AF] hover:text-white'
            }`}
            title="Auto-scroll Piano Roll to follow playhead during playback"
          >
            Follow
          </button>
          {onExtendBars && (
            <button
              type="button"
              onClick={onExtendBars}
              className="ml-1 px-1.5 h-4 bg-[#262626] hover:bg-[#333333] border border-[#3E3E3E] rounded-[2px] text-[#29B6F6]"
              title="Extend timeline by +4 bars"
            >
              +4 bars
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Vertical zoom */}
          <div className="flex items-center gap-1" title="Vertical zoom (pitch height)">
            <span className="text-[#6B7280]">V</span>
            <button
              type="button"
              onClick={() => setRowHeight((h) => Math.max(MIN_ROW_H, h - 2))}
              className="w-4 h-4 rounded-[2px] bg-[#262626] hover:bg-[#383838] inline-flex items-center justify-center"
              aria-label="Zoom out vertically"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <span className="w-6 text-center tabular-nums">{rowHeight}</span>
            <button
              type="button"
              onClick={() => setRowHeight((h) => Math.min(MAX_ROW_H, h + 2))}
              className="w-4 h-4 rounded-[2px] bg-[#262626] hover:bg-[#383838] inline-flex items-center justify-center"
              aria-label="Zoom in vertically"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
          </div>

          {/* Horizontal zoom */}
          <div className="flex items-center gap-1" title="Horizontal zoom (time width)">
            <span className="text-[#6B7280]">H</span>
            <button
              type="button"
              onClick={() => setBeatWidth((w) => Math.max(MIN_BEAT_W, w - 10))}
              className="w-4 h-4 rounded-[2px] bg-[#262626] hover:bg-[#383838] inline-flex items-center justify-center"
              aria-label="Zoom out horizontally"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <input
              type="range"
              min={MIN_BEAT_W}
              max={MAX_BEAT_W}
              step={2}
              value={beatWidth}
              onChange={(e) => setBeatWidth(Number(e.target.value))}
              className="v-slider w-16"
              aria-label="Horizontal zoom slider"
            />
            <button
              type="button"
              onClick={() => setBeatWidth((w) => Math.min(MAX_BEAT_W, w + 10))}
              className="w-4 h-4 rounded-[2px] bg-[#262626] hover:bg-[#383838] inline-flex items-center justify-center"
              aria-label="Zoom in horizontally"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleFitView}
            className="h-4 px-1.5 bg-[#2A2A2A] hover:bg-[#1D72A8] border border-[#3E3E3E] hover:border-[#4AB3F4] text-[#E5E7EB] rounded-[2px] inline-flex items-center gap-1"
            title="Fit all notes on screen"
          >
            <Maximize2 className="w-2.5 h-2.5" />
            Fit
          </button>
        </div>
      </div>
    </div>
  );
}
