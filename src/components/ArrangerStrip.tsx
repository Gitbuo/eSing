import { useMemo, useRef } from 'react';
import { Minus, Plus, Power } from 'lucide-react';
import {
  MAX_MIDI,
  MIN_MIDI,
  type BackingChord,
  type SvsNote,
} from '../lib/svsTypes';

export type ArrangerTrackId = 'vocal' | 'harmony' | 'pad';

interface ArrangerStripProps {
  notes: SvsNote[];
  chords: BackingChord[];
  totalBeats: number;
  partName: string;
  playheadBeat: number;
  activeNoteId: string | null;
  selectedNoteId: string | null;
  harmonyEnabled: boolean;
  backingEnabled: boolean;
  vocalMuted: boolean;
  harmonyMuted: boolean;
  padMuted: boolean;
  soloTrack: ArrangerTrackId | null;
  onToggleVocalMute: () => void;
  onToggleHarmonyMute: () => void;
  onTogglePadMute: () => void;
  onToggleSolo: (track: ArrangerTrackId) => void;
  onToggleHarmony: () => void;
  onToggleBacking: () => void;
  onTotalBeatsChange: (beats: number) => void;
  onSeekBeat: (beat: number) => void;
}

const NOTE_ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function detectChordName(midiNotes: number[]): string {
  if (!midiNotes || midiNotes.length === 0) return '—';
  const pcs = Array.from(new Set(midiNotes.map((n) => ((n % 12) + 12) % 12)));
  const root = pcs[0];
  const intervals = new Set(pcs.map((pc) => (pc - root + 12) % 12));
  const rootName = NOTE_ROOTS[root];
  if (intervals.has(3) && intervals.has(7)) return `${rootName}m`;
  if (intervals.has(4) && intervals.has(7)) return rootName;
  if (intervals.has(3) && intervals.has(6)) return `${rootName}dim`;
  if (intervals.has(4) && intervals.has(8)) return `${rootName}aug`;
  if (intervals.has(5) && intervals.has(7)) return `${rootName}sus4`;
  if (intervals.has(2) && intervals.has(7)) return `${rootName}sus2`;
  return rootName;
}

export function ArrangerStrip({
  notes,
  chords,
  totalBeats,
  partName,
  playheadBeat,
  activeNoteId,
  selectedNoteId,
  harmonyEnabled,
  backingEnabled,
  vocalMuted,
  harmonyMuted,
  padMuted,
  soloTrack,
  onToggleVocalMute,
  onToggleHarmonyMute,
  onTogglePadMute,
  onToggleSolo,
  onToggleHarmony,
  onToggleBacking,
  onTotalBeatsChange,
  onSeekBeat,
}: ArrangerStripProps) {
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);

  const safeTotalBeats = Math.max(4, totalBeats);
  const totalBars = Math.max(1, Math.ceil(safeTotalBeats / 4));
  const playheadPct = Math.max(0, Math.min(100, (playheadBeat / safeTotalBeats) * 100));

  const isVocalAudible = soloTrack ? soloTrack === 'vocal' : !vocalMuted;
  const isHarmonyAudible =
    harmonyEnabled && (soloTrack ? soloTrack === 'harmony' : !harmonyMuted);
  const isPadAudible =
    backingEnabled && (soloTrack ? soloTrack === 'pad' : !padMuted);

  const pitchRange = useMemo(() => {
    if (notes.length === 0) return { min: MIN_MIDI, max: MAX_MIDI };
    let min = notes[0].pitch;
    let max = notes[0].pitch;
    for (const n of notes) {
      if (n.pitch < min) min = n.pitch;
      if (n.pitch > max) max = n.pitch;
    }
    return {
      min: Math.max(MIN_MIDI - 2, min - 3),
      max: Math.min(MAX_MIDI + 2, max + 3),
    };
  }, [notes]);

  const vocalSpan = useMemo(() => {
    if (notes.length === 0) return null;
    const minStart = Math.min(...notes.map((n) => n.start));
    const maxEnd = Math.max(...notes.map((n) => n.start + n.duration));
    return {
      leftPct: Math.max(0, (minStart / safeTotalBeats) * 100),
      widthPct: Math.min(100, ((maxEnd - minStart) / safeTotalBeats) * 100),
      minStart,
      spanBeats: Math.max(0.01, maxEnd - minStart),
    };
  }, [notes, safeTotalBeats]);

  const chordItems = useMemo(() => {
    return chords
      .filter((c) => c.start < safeTotalBeats && c.duration > 0)
      .map((c, idx) => {
        const clampedEnd = Math.min(safeTotalBeats, c.start + c.duration);
        return {
          key: `${c.start}-${idx}`,
          leftPct: Math.max(0, (c.start / safeTotalBeats) * 100),
          widthPct: Math.max(0.5, ((clampedEnd - c.start) / safeTotalBeats) * 100),
          label: detectChordName(c.notes),
          count: c.notes.length,
        };
      });
  }, [chords, safeTotalBeats]);

  const seekFromClientX = (clientX: number) => {
    const el = timelineRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeekBeat(ratio * safeTotalBeats);
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    scrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    seekFromClientX(e.clientX);
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const pitchToTopPct = (midi: number) => {
    const span = Math.max(6, pitchRange.max - pitchRange.min);
    const norm = (midi - pitchRange.min) / span;
    return 82 - norm * 66;
  };

  return (
    <div className="bg-[#181818] border-b border-[#0C0C0C] flex shrink-0 overflow-hidden select-none">
      {/* Left Track Header Column */}
      <div className="w-[172px] shrink-0 border-r border-[#303030] bg-[#222222] flex flex-col">
        {/* Header Bar: Song Length Controls instead of redundant TEMPO */}
        <div className="h-6 px-2 flex items-center justify-between border-b border-[#303030] bg-[#1D1D1D]">
          <span className="text-[9px] font-semibold tracking-wider text-[#9CA3AF]">
            TRACKS
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onTotalBeatsChange(Math.max(8, safeTotalBeats - 4))}
              disabled={safeTotalBeats <= 8}
              className="w-4 h-4 inline-flex items-center justify-center rounded-[2px] bg-[#2A2A2A] border border-[#3E3E3E] text-[#BDBDBD] hover:text-white hover:bg-[#363636] disabled:opacity-35 disabled:cursor-not-allowed"
              title="Remove 1 bar (4 beats)"
              aria-label="Remove bar"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <span className="text-[9px] font-mono text-[#D4D4D4] tabular-nums min-w-[36px] text-center">
              {totalBars} bars
            </span>
            <button
              type="button"
              onClick={() => onTotalBeatsChange(Math.min(128, safeTotalBeats + 4))}
              disabled={safeTotalBeats >= 128}
              className="w-4 h-4 inline-flex items-center justify-center rounded-[2px] bg-[#2A2A2A] border border-[#3E3E3E] text-[#BDBDBD] hover:text-white hover:bg-[#363636] disabled:opacity-35 disabled:cursor-not-allowed"
              title="Add 1 bar (4 beats)"
              aria-label="Add bar"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>

        {/* Track 1: Main Vocal */}
        <div className="h-9 flex items-center border-b border-[#2C2C2C]">
          <div className="w-4 h-full bg-[#2395D8] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
            1
          </div>
          <div className="flex-1 min-w-0 px-2 flex items-center justify-between gap-1.5">
            <div className="min-w-0">
              <div className={`text-[10px] font-medium truncate leading-tight ${isVocalAudible ? 'text-[#F3F4F6]' : 'text-[#6B7280]'}`}>
                {partName || 'Main Vocal'}
              </div>
              <div className="text-[8px] font-mono text-[#737373] leading-tight">
                {notes.length} {notes.length === 1 ? 'note' : 'notes'}
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onToggleVocalMute}
                className={`w-[17px] h-[17px] text-[8px] font-bold rounded-[2px] border transition-colors ${
                  vocalMuted
                    ? 'bg-[#D97706] border-[#FBBF24] text-black'
                    : 'bg-[#181818] border-[#3C3C3C] text-[#9CA3AF] hover:text-white'
                }`}
                title="Mute Main Vocal"
              >
                M
              </button>
              <button
                type="button"
                onClick={() => onToggleSolo('vocal')}
                className={`w-[17px] h-[17px] text-[8px] font-bold rounded-[2px] border transition-colors ${
                  soloTrack === 'vocal'
                    ? 'bg-[#2395D8] border-[#7DD3FC] text-white'
                    : 'bg-[#181818] border-[#3C3C3C] text-[#9CA3AF] hover:text-white'
                }`}
                title="Solo Main Vocal"
              >
                S
              </button>
            </div>
          </div>
        </div>

        {/* Track 2: Harmony */}
        <div className="h-9 flex items-center border-b border-[#2C2C2C]">
          <div className={`w-4 h-full text-[9px] font-bold flex items-center justify-center shrink-0 transition-colors ${harmonyEnabled ? 'bg-[#C9A227] text-black' : 'bg-[#463C1A] text-[#9CA3AF]'}`}>
            2
          </div>
          <div className="flex-1 min-w-0 px-2 flex items-center justify-between gap-1.5">
            <div className="min-w-0 flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleHarmony}
                className={`w-4 h-4 rounded-[2px] border inline-flex items-center justify-center shrink-0 transition-colors ${
                  harmonyEnabled
                    ? 'bg-[#3B3212] border-[#C9A227] text-[#FDE68A]'
                    : 'bg-[#181818] border-[#3A3A3A] text-[#525252] hover:text-[#9CA3AF]'
                }`}
                title={harmonyEnabled ? 'Disable Harmony generator' : 'Enable Harmony generator'}
                aria-label="Toggle Harmony"
              >
                <Power className="w-2.5 h-2.5" />
              </button>
              <div className="min-w-0">
                <div className={`text-[10px] truncate leading-tight ${isHarmonyAudible ? 'text-[#E5E7EB]' : 'text-[#6B7280]'}`}>
                  Harmony
                </div>
                <div className="text-[8px] font-mono text-[#737373] leading-tight">
                  {harmonyEnabled ? '+3rd Voice' : 'Off'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onToggleHarmonyMute}
                disabled={!harmonyEnabled}
                className={`w-[17px] h-[17px] text-[8px] font-bold rounded-[2px] border transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                  harmonyMuted && harmonyEnabled
                    ? 'bg-[#D97706] border-[#FBBF24] text-black'
                    : 'bg-[#181818] border-[#3C3C3C] text-[#9CA3AF] hover:text-white'
                }`}
                title="Mute Harmony"
              >
                M
              </button>
              <button
                type="button"
                onClick={() => onToggleSolo('harmony')}
                disabled={!harmonyEnabled}
                className={`w-[17px] h-[17px] text-[8px] font-bold rounded-[2px] border transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                  soloTrack === 'harmony'
                    ? 'bg-[#2395D8] border-[#7DD3FC] text-white'
                    : 'bg-[#181818] border-[#3C3C3C] text-[#9CA3AF] hover:text-white'
                }`}
                title="Solo Harmony"
              >
                S
              </button>
            </div>
          </div>
        </div>

        {/* Track 3: Chord Pad */}
        <div className="h-9 flex items-center">
          <div className={`w-4 h-full text-[9px] font-bold flex items-center justify-center shrink-0 transition-colors ${backingEnabled ? 'bg-[#2E7D5B] text-white' : 'bg-[#18382B] text-[#9CA3AF]'}`}>
            3
          </div>
          <div className="flex-1 min-w-0 px-2 flex items-center justify-between gap-1.5">
            <div className="min-w-0 flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleBacking}
                className={`w-4 h-4 rounded-[2px] border inline-flex items-center justify-center shrink-0 transition-colors ${
                  backingEnabled
                    ? 'bg-[#143D2C] border-[#2E7D5B] text-[#6EE7B7]'
                    : 'bg-[#181818] border-[#3A3A3A] text-[#525252] hover:text-[#9CA3AF]'
                }`}
                title={backingEnabled ? 'Disable Chord Pad' : 'Enable Chord Pad'}
                aria-label="Toggle Chord Pad"
              >
                <Power className="w-2.5 h-2.5" />
              </button>
              <div className="min-w-0">
                <div className={`text-[10px] truncate leading-tight ${isPadAudible ? 'text-[#E5E7EB]' : 'text-[#6B7280]'}`}>
                  Chord Pad
                </div>
                <div className="text-[8px] font-mono text-[#737373] leading-tight">
                  {backingEnabled ? `${chordItems.length} chords` : 'Off'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onTogglePadMute}
                disabled={!backingEnabled}
                className={`w-[17px] h-[17px] text-[8px] font-bold rounded-[2px] border transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                  padMuted && backingEnabled
                    ? 'bg-[#D97706] border-[#FBBF24] text-black'
                    : 'bg-[#181818] border-[#3C3C3C] text-[#9CA3AF] hover:text-white'
                }`}
                title="Mute Chord Pad"
              >
                M
              </button>
              <button
                type="button"
                onClick={() => onToggleSolo('pad')}
                disabled={!backingEnabled}
                className={`w-[17px] h-[17px] text-[8px] font-bold rounded-[2px] border transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                  soloTrack === 'pad'
                    ? 'bg-[#2395D8] border-[#7DD3FC] text-white'
                    : 'bg-[#181818] border-[#3C3C3C] text-[#9CA3AF] hover:text-white'
                }`}
                title="Solo Chord Pad"
              >
                S
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Interactive Timeline */}
      <div
        ref={timelineRef}
        onPointerDown={handleTimelinePointerDown}
        onPointerMove={handleTimelinePointerMove}
        onPointerUp={handleTimelinePointerUp}
        onPointerCancel={handleTimelinePointerUp}
        className="relative flex-1 min-w-0 bg-[#141414] cursor-ew-resize"
        title="Click or drag to move playhead"
      >
        {/* Bar Ruler with Beat Sub-Ticks */}
        <div className="h-6 border-b border-[#303030] bg-[#1F1F1F] flex">
          {Array.from({ length: totalBars }).map((_, barIdx) => (
            <div
              key={barIdx}
              className="relative flex-1 border-l border-[#3E3E3E] flex flex-col justify-between"
            >
              <span className="pl-1.5 pt-0.5 text-[9px] font-mono font-medium text-[#BDBDBD] leading-none">
                {barIdx + 1}
              </span>
              <div className="flex h-1.5 w-full">
                {[0, 1, 2, 3].map((beatIdx) => (
                  <div
                    key={beatIdx}
                    className={`flex-1 ${beatIdx > 0 ? 'border-l border-[#333333]' : ''}`}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Vertical Bar Grid Lines */}
        <div className="pointer-events-none absolute inset-x-0 top-6 bottom-0 flex">
          {Array.from({ length: totalBars }).map((_, i) => (
            <div key={i} className="flex-1 border-l border-[#262626] flex">
              <div className="flex-1 border-r border-[#1B1B1B]" />
              <div className="flex-1 border-r border-[#1B1B1B]" />
              <div className="flex-1 border-r border-[#1B1B1B]" />
              <div className="flex-1" />
            </div>
          ))}
        </div>

        {/* Track 1: Main Vocal Mini Piano-Roll Region */}
        <div className="relative h-9 border-b border-[#222222]">
          {vocalSpan ? (
            <div
              className={`absolute top-[3px] bottom-[3px] rounded-[2px] border overflow-hidden transition-opacity ${
                isVocalAudible
                  ? 'bg-[#0F3F5E]/85 border-[#2395D8]/90 opacity-100'
                  : 'bg-[#1D2B35]/60 border-[#385161]/70 opacity-50'
              }`}
              style={{
                left: `${vocalSpan.leftPct}%`,
                width: `${Math.max(1, vocalSpan.widthPct)}%`,
              }}
            >
              {notes.map((n) => {
                const relLeft = ((n.start - vocalSpan.minStart) / vocalSpan.spanBeats) * 100;
                const relWidth = (n.duration / vocalSpan.spanBeats) * 100;
                const isActive = n.id === activeNoteId;
                const isSelected = n.id === selectedNoteId;
                return (
                  <div
                    key={n.id}
                    className={`absolute h-[4px] rounded-[1px] ${
                      isActive
                        ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)]'
                        : isSelected
                          ? 'bg-[#FDE047]'
                          : isVocalAudible
                            ? 'bg-[#38BDF8]'
                            : 'bg-[#64748B]'
                    }`}
                    style={{
                      left: `${relLeft}%`,
                      width: `max(3px, ${Math.max(0.4, relWidth - 0.35)}%)`,
                      top: `${pitchToTopPct(n.pitch)}%`,
                    }}
                  />
                );
              })}
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-[9px] font-mono text-[#525252] pointer-events-none">
              Use Pencil tool (2) on Piano Roll to draw vocal notes
            </div>
          )}
        </div>

        {/* Track 2: Harmony Mini Shifted Region */}
        <div className="relative h-9 border-b border-[#222222]">
          {vocalSpan && harmonyEnabled && (
            <div
              className={`absolute top-[3px] bottom-[3px] rounded-[2px] border overflow-hidden transition-opacity ${
                isHarmonyAudible
                  ? 'bg-[#4E3F10]/75 border-[#C9A227]/85 opacity-100'
                  : 'bg-[#262216]/60 border-[#4A4223]/60 opacity-45'
              }`}
              style={{
                left: `${vocalSpan.leftPct}%`,
                width: `${Math.max(1, vocalSpan.widthPct)}%`,
              }}
            >
              {notes.map((n) => {
                const relLeft = ((n.start - vocalSpan.minStart) / vocalSpan.spanBeats) * 100;
                const relWidth = (n.duration / vocalSpan.spanBeats) * 100;
                const isActive = n.id === activeNoteId && isHarmonyAudible;
                return (
                  <div
                    key={n.id}
                    className={`absolute h-[3px] rounded-[1px] ${
                      isActive
                        ? 'bg-[#FEF08A]'
                        : isHarmonyAudible
                          ? 'bg-[#EAB308]/90'
                          : 'bg-[#78716C]'
                    }`}
                    style={{
                      left: `${relLeft}%`,
                      width: `max(3px, ${Math.max(0.4, relWidth - 0.35)}%)`,
                      top: `${Math.max(10, pitchToTopPct(n.pitch + 4))}%`,
                    }}
                  />
                );
              })}
            </div>
          )}
          {!harmonyEnabled && (
            <div className="h-full flex items-center pl-2 text-[9px] font-mono text-[#4A4A4A] pointer-events-none">
              Harmony bypassed
            </div>
          )}
        </div>

        {/* Track 3: Chord Pad Real Blocks */}
        <div className="relative h-9">
          {backingEnabled ? (
            chordItems.length > 0 ? (
              chordItems.map((chord) => (
                <div
                  key={chord.key}
                  className={`absolute top-[3px] bottom-[3px] rounded-[2px] border px-1.5 flex items-center justify-between overflow-hidden transition-opacity ${
                    isPadAudible
                      ? 'bg-[#144330]/90 border-[#2E7D5B] text-[#A7F3D0] opacity-100'
                      : 'bg-[#192520]/60 border-[#2A3F36] text-[#5B7569] opacity-45'
                  }`}
                  style={{
                    left: `calc(${chord.leftPct}% + 1px)`,
                    width: `calc(${chord.widthPct}% - 2px)`,
                  }}
                >
                  <span className="text-[10px] font-mono font-semibold truncate">
                    {chord.label}
                  </span>
                  <div className="hidden sm:flex flex-col gap-[2px] opacity-65 shrink-0">
                    {Array.from({ length: Math.min(4, chord.count) }).map((_, i) => (
                      <span
                        key={i}
                        className={`block h-[2px] w-3 rounded-[1px] ${
                          isPadAudible ? 'bg-[#34D399]' : 'bg-[#4B5563]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <div className="h-full flex items-center pl-2 text-[9px] font-mono text-[#525252] pointer-events-none">
                No chords in progression
              </div>
            )
          ) : (
            <div className="h-full flex items-center pl-2 text-[9px] font-mono text-[#4A4A4A] pointer-events-none">
              Chord Pad bypassed
            </div>
          )}
        </div>

        {/* Playhead Cap + Vertical Cursor */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-20"
          style={{ left: `${playheadPct}%` }}
        >
          <div className="absolute top-0 -left-[4px] w-0 h-0 border-l-[4.5px] border-r-[4.5px] border-t-[6px] border-l-transparent border-r-transparent border-t-white" />
          <div className="absolute top-0 bottom-0 -left-[0.5px] w-[1px] bg-white/95" />
        </div>
      </div>
    </div>
  );
}
