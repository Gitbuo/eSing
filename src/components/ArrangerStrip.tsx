import { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Minus,
  Plus,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  formatDurationCompact,
  getMaxBeatsUnderOneHour,
  MAX_MIDI,
  MIN_MIDI,
  type SvsTrack,
  type TempoEvent,
} from '../lib/svsTypes';

interface ArrangerStripProps {
  tracks: SvsTrack[];
  activeTrackId: string;
  totalBeats: number;
  bpm: number;
  beatsPerBar?: number;
  tempoEvents?: TempoEvent[];
  playheadBeat: number;
  activeNoteId: string | null;
  selectedNoteId: string | null;
  height: number;
  collapsed: boolean;
  onHeightChange: (h: number) => void;
  onToggleCollapsed: () => void;
  onSelectTrack: (id: string) => void;
  onAddTrack: () => void;
  onDuplicateTrack: (id: string) => void;
  onDeleteTrack: (id: string) => void;
  onUpdateTrack: (id: string, patch: Partial<SvsTrack>) => void;
  onToggleSolo: (id: string) => void;
  onTotalBeatsChange: (beats: number) => void;
  onSeekBeat: (beat: number) => void;
  onOpenTempoModal?: () => void;
}

const MIN_HEADER_W = 196;
const MAX_HEADER_W = 340;
const MIN_PANEL_H = 88;
const MAX_PANEL_H = 420;

function gainToDbShort(g: number): string {
  if (g <= 0.01) return '-∞';
  const db = 20 * Math.log10(g);
  return db >= 0 ? `+${db.toFixed(1)}` : db.toFixed(1);
}

function formatPanShort(pan: number): string {
  if (Math.abs(pan) < 0.04) return 'C';
  return pan < 0 ? `L${Math.round(Math.abs(pan) * 100)}` : `R${Math.round(pan * 100)}`;
}

function getRulerStride(totalBars: number): number {
  const candidates = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512];
  for (const step of candidates) {
    if (totalBars / step <= 18) return step;
  }
  return 512;
}

export function ArrangerStrip({
  tracks,
  activeTrackId,
  totalBeats,
  bpm,
  beatsPerBar = 4,
  tempoEvents = [],
  playheadBeat,
  activeNoteId,
  selectedNoteId,
  height,
  collapsed,
  onHeightChange,
  onToggleCollapsed,
  onSelectTrack,
  onAddTrack,
  onDuplicateTrack,
  onDeleteTrack,
  onUpdateTrack,
  onToggleSolo,
  onTotalBeatsChange,
  onSeekBeat,
  onOpenTempoModal,
}: ArrangerStripProps) {
  const [headerWidth, setHeaderWidth] = useState(240);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingBars, setEditingBars] = useState(false);
  const [barsInput, setBarsInput] = useState('');

  const timelineRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const colResizingRef = useRef<{ startX: number; startW: number } | null>(null);
  const rowResizingRef = useRef<{ startY: number; startH: number } | null>(null);

  const safeBpb = Math.max(1, beatsPerBar);
  const maxBeats = getMaxBeatsUnderOneHour(bpm);
  const maxBars = Math.max(4, Math.floor(maxBeats / safeBpb));
  const safeTotalBeats = Math.max(safeBpb, Math.min(maxBeats, totalBeats));
  const totalBars = Math.max(1, Math.ceil(safeTotalBeats / safeBpb));
  const playheadPct = Math.max(0, Math.min(100, (playheadBeat / safeTotalBeats) * 100));
  const hasSolo = tracks.some((t) => t.solo);

  const rulerMarks = useMemo(() => {
    const stride = getRulerStride(totalBars);
    const marks: number[] = [];
    for (let bar = 0; bar < totalBars; bar += stride) {
      marks.push(bar);
    }
    return marks;
  }, [totalBars]);

  const barStepPct = (1 / totalBars) * 100;
  const gridBgStyle = useMemo(() => {
    if (totalBars > 64) {
      return {
        backgroundImage: `repeating-linear-gradient(to right, #262626 0px, #262626 1px, transparent 1px, transparent ${Math.max(4, barStepPct * getRulerStride(totalBars))}%)`,
      };
    }
    return {
      backgroundImage: `repeating-linear-gradient(to right, #2B2B2B 0px, #2B2B2B 1px, transparent 1px, transparent ${barStepPct}%)`,
    };
  }, [totalBars, barStepPct]);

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

  const startHeaderResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    colResizingRef.current = { startX: e.clientX, startW: headerWidth };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveHeaderResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!colResizingRef.current) return;
    const next = colResizingRef.current.startW + (e.clientX - colResizingRef.current.startX);
    setHeaderWidth(Math.max(MIN_HEADER_W, Math.min(MAX_HEADER_W, next)));
  };

  const endHeaderResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!colResizingRef.current) return;
    colResizingRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const startHeightResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    rowResizingRef.current = { startY: e.clientY, startH: collapsed ? MIN_PANEL_H : height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveHeightResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rowResizingRef.current) return;
    const next = rowResizingRef.current.startH + (e.clientY - rowResizingRef.current.startY);
    if (collapsed && next > MIN_PANEL_H + 8) {
      onToggleCollapsed();
    }
    const maxViewportH = Math.min(MAX_PANEL_H, Math.floor(window.innerHeight * 0.45));
    onHeightChange(Math.max(MIN_PANEL_H, Math.min(maxViewportH, next)));
  };

  const endHeightResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rowResizingRef.current) return;
    rowResizingRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const startRename = (track: SvsTrack) => {
    setEditingTrackId(track.id);
    setEditingName(track.name);
  };

  const commitRename = () => {
    if (editingTrackId && editingName.trim()) {
      onUpdateTrack(editingTrackId, { name: editingName.trim() });
    }
    setEditingTrackId(null);
  };

  const commitBarsInput = () => {
    const parsed = parseInt(barsInput, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      const clampedBars = Math.max(2, Math.min(maxBars, parsed));
      onTotalBeatsChange(clampedBars * safeBpb);
    }
    setEditingBars(false);
  };

  return (
    <div className="shrink-0 flex flex-col select-none bg-[#181818]">
      {collapsed ? (
        <div className="h-7 px-2.5 bg-[#1F1F1F] border-b border-[#111111] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#BDBDBD]">
              Tracks ({tracks.length})
            </span>
            <span className="text-[9px] font-mono text-[#737373]">
              {totalBars} bars · {formatDurationCompact(safeTotalBeats, bpm)}
            </span>
            <button
              type="button"
              onClick={onAddTrack}
              className="h-5 px-2 bg-[#1D72A8] hover:bg-[#2395D8] text-white text-[9px] font-medium rounded-[2px] inline-flex items-center gap-1"
            >
              <Plus className="w-2.5 h-2.5" />
              Add Track
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="h-5 px-2 bg-[#2B2B2B] hover:bg-[#383838] border border-[#444444] rounded-[2px] text-[9px] text-[#D4D4D4] inline-flex items-center gap-1"
            title="Expand Track Panel"
          >
            <ChevronDown className="w-3 h-3" />
            Expand
          </button>
        </div>
      ) : (
        <div
          className="flex flex-col overflow-hidden border-b border-[#111111]"
          style={{ height: `${height}px` }}
        >
          {/* Sticky Top Bar: Track Toolbar (Left) + Adaptive Bar Ruler (Right) */}
          <div className="h-7 shrink-0 flex border-b border-[#303030] bg-[#1F1F1F]">
            <div
              className="shrink-0 px-2 flex items-center justify-between gap-1 border-r border-[#303030]"
              style={{ width: `${headerWidth}px` }}
            >
              <button
                type="button"
                onClick={onAddTrack}
                className="h-5 px-1.5 bg-[#1D72A8] hover:bg-[#2395D8] text-white text-[9px] font-semibold rounded-[2px] inline-flex items-center gap-0.5 shrink-0 transition-colors"
                title="Add new vocal track"
              >
                <Plus className="w-3 h-3" />
                Track
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    const step = e.shiftKey ? 64 : 4;
                    onTotalBeatsChange(Math.max(8, safeTotalBeats - step));
                  }}
                  disabled={safeTotalBeats <= 8}
                  className="w-4 h-4 inline-flex items-center justify-center rounded-[2px] bg-[#2A2A2A] border border-[#3E3E3E] text-[#BDBDBD] hover:text-white hover:bg-[#363636] disabled:opacity-35"
                  title="Remove 1 bar (Shift: 16 bars)"
                  aria-label="Remove bar"
                >
                  <Minus className="w-2.5 h-2.5" />
                </button>
                {editingBars ? (
                  <input
                    autoFocus
                    type="number"
                    min={2}
                    max={maxBars}
                    value={barsInput}
                    onChange={(e) => setBarsInput(e.target.value)}
                    onBlur={commitBarsInput}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitBarsInput();
                      if (e.key === 'Escape') setEditingBars(false);
                    }}
                    className="w-12 h-4 bg-[#111111] border border-[#2395D8] rounded-[2px] text-[9px] font-mono text-white text-center focus:outline-none tabular-nums"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setBarsInput(String(totalBars));
                      setEditingBars(true);
                    }}
                    title={`Click to set bars (max ${maxBars} bars / under 1 hour)`}
                    className="text-[9px] font-mono text-[#D4D4D4] hover:text-[#29B6F6] tabular-nums min-w-[44px] text-center"
                  >
                    {totalBars}b · {formatDurationCompact(safeTotalBeats, bpm)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    const step = e.shiftKey ? 64 : 4;
                    onTotalBeatsChange(Math.min(maxBeats, safeTotalBeats + step));
                  }}
                  disabled={safeTotalBeats >= maxBeats}
                  className="w-4 h-4 inline-flex items-center justify-center rounded-[2px] bg-[#2A2A2A] border border-[#3E3E3E] text-[#BDBDBD] hover:text-white hover:bg-[#363636] disabled:opacity-35"
                  title="Add 1 bar (Shift: 16 bars, max under 1 hour)"
                  aria-label="Add bar"
                >
                  <Plus className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            <div
              onPointerDown={startHeaderResize}
              onPointerMove={moveHeaderResize}
              onPointerUp={endHeaderResize}
              onPointerCancel={endHeaderResize}
              className="w-[4px] shrink-0 cursor-col-resize bg-[#252525] hover:bg-[#2395D8] transition-colors"
              title="Drag to resize track header width"
            />

            {/* Adaptive Bar Ruler (fast even for 59:59 tracks!) */}
            <div
              ref={timelineRef}
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              onPointerCancel={handleTimelinePointerUp}
              className="relative flex-1 min-w-0 cursor-ew-resize overflow-hidden"
              style={gridBgStyle}
              title="Click or drag to move playhead"
            >
              {rulerMarks.map((barIdx) => (
                <div
                  key={barIdx}
                  className="absolute top-0 bottom-0 border-l border-[#3E3E3E] pl-1 pt-0.5 text-[9px] font-mono font-medium text-[#CFCFCF] leading-none pointer-events-none"
                  style={{ left: `${(barIdx / totalBars) * 100}%` }}
                >
                  {barIdx + 1}
                </div>
              ))}

              {tempoEvents.map((ev) => {
                if (ev.beat < 0 || ev.beat > safeTotalBeats) return null;
                const leftPct = (ev.beat / safeTotalBeats) * 100;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTempoModal?.();
                    }}
                    title={`Tempo change: ${ev.bpm} BPM at bar ${Math.floor(ev.beat / safeBpb) + 1} (click to edit)`}
                    className="absolute bottom-[1px] z-10 h-[13px] px-1 bg-[#14374D] hover:bg-[#1D72A8] border border-[#29B6F6]/80 rounded-[2px] text-[8px] font-mono text-[#7DD3FC] hover:text-white leading-none flex items-center cursor-pointer"
                    style={{ left: `${leftPct}%` }}
                  >
                    ♩={ev.bpm}
                  </button>
                );
              })}

              <div
                className="pointer-events-none absolute top-0 bottom-0 z-20"
                style={{ left: `${playheadPct}%` }}
              >
                <div className="absolute top-0 -left-[4.5px] w-0 h-0 border-l-[4.5px] border-r-[4.5px] border-t-[6px] border-l-transparent border-r-transparent border-t-white" />
                <div className="absolute top-0 bottom-0 -left-[0.5px] w-[1px] bg-white/95" />
              </div>
            </div>
          </div>

          {/* Scrollable Track List */}
          <div className="flex-1 min-h-0 overflow-y-auto v-scroll flex">
            <div
              className="shrink-0 bg-[#222222] divide-y divide-[#171717]"
              style={{ width: `${headerWidth}px` }}
            >
              {tracks.map((track, idx) => {
                const isActive = track.id === activeTrackId;
                const audible = hasSolo ? track.solo : !track.muted;

                return (
                  <div
                    key={track.id}
                    onClick={() => onSelectTrack(track.id)}
                    className={`h-[64px] flex transition-colors cursor-pointer ${
                      isActive ? 'bg-[#2C3238]' : 'bg-[#222222] hover:bg-[#272727]'
                    }`}
                  >
                    <div
                      className="w-5 shrink-0 flex items-center justify-center text-[10px] font-bold text-black/85"
                      style={{
                        backgroundColor: track.color,
                        opacity: audible ? 1 : 0.45,
                      }}
                    >
                      {idx + 1}
                    </div>

                    <div className="flex-1 min-w-0 px-2 py-1 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-1">
                        {editingTrackId === track.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onBlur={commitRename}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename();
                              if (e.key === 'Escape') setEditingTrackId(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="flex-1 min-w-0 h-4 bg-[#141414] border border-[#2395D8] rounded-[2px] px-1 text-[10px] text-white focus:outline-none"
                          />
                        ) : (
                          <span
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              startRename(track);
                            }}
                            title="Double-click to rename track"
                            className={`text-[11px] font-semibold truncate ${
                              audible ? 'text-[#F3F4F6]' : 'text-[#6B7280]'
                            }`}
                          >
                            {track.name}
                          </span>
                        )}

                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onDuplicateTrack(track.id)}
                            className="w-4 h-4 rounded-[2px] text-[#7D7D7D] hover:text-white hover:bg-[#3A3A3A] inline-flex items-center justify-center"
                            title="Duplicate track"
                            aria-label="Duplicate track"
                          >
                            <Copy className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTrack(track.id)}
                            disabled={tracks.length <= 1}
                            className="w-4 h-4 rounded-[2px] text-[#7D7D7D] hover:text-[#F87171] hover:bg-[#3A3A3A] inline-flex items-center justify-center disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-[#7D7D7D]"
                            title="Delete track"
                            aria-label="Delete track"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>

                      <div
                        className="flex items-center justify-between gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTrack(track.id, {
                              mode: track.mode === 'formant' ? 'espeak' : 'formant',
                            })
                          }
                          className={`h-[16px] px-1.5 rounded-[2px] border text-[8px] font-mono uppercase tracking-wide transition-colors truncate ${
                            track.mode === 'espeak'
                              ? 'bg-[#4E3810] border-[#D97706] text-[#FDE68A]'
                              : 'bg-[#172C3A] border-[#2395D8]/70 text-[#7DD3FC]'
                          }`}
                          title="Click to toggle Formant SVS / eSpeak Vocal"
                        >
                          {track.mode === 'espeak' ? 'eSpeak' : 'Formant'} · {track.language.toUpperCase()}
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <span className="text-[8px] font-mono text-[#737373] mr-1">
                            {track.notes.length}n
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                            className={`w-[18px] h-[16px] text-[8px] font-bold rounded-[2px] border transition-colors ${
                              track.muted
                                ? 'bg-[#D97706] border-[#FBBF24] text-black'
                                : 'bg-[#181818] border-[#3C3C3C] text-[#9CA3AF] hover:text-white'
                            }`}
                            title="Mute Track"
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleSolo(track.id)}
                            className={`w-[18px] h-[16px] text-[8px] font-bold rounded-[2px] border transition-colors ${
                              track.solo
                                ? 'bg-[#2395D8] border-[#7DD3FC] text-white'
                                : 'bg-[#181818] border-[#3C3C3C] text-[#9CA3AF] hover:text-white'
                            }`}
                            title="Solo Track"
                          >
                            S
                          </button>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1 flex-1 min-w-0">
                          <Volume2 className="w-2.5 h-2.5 text-[#7D7D7D] shrink-0" />
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={track.volume}
                            onChange={(e) =>
                              onUpdateTrack(track.id, { volume: Number(e.target.value) })
                            }
                            aria-label={`${track.name} volume`}
                            className="v-slider flex-1 min-w-0"
                          />
                          <span className="text-[8px] font-mono text-[#9CA3AF] tabular-nums w-[26px] text-right shrink-0">
                            {gainToDbShort(track.volume)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 w-[58px] shrink-0">
                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.05}
                            value={track.pan}
                            onChange={(e) =>
                              onUpdateTrack(track.id, { pan: Number(e.target.value) })
                            }
                            aria-label={`${track.name} pan`}
                            className="v-slider flex-1 min-w-0"
                          />
                          <span className="text-[8px] font-mono text-[#9CA3AF] tabular-nums w-[20px] text-right shrink-0">
                            {formatPanShort(track.pan)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              onPointerDown={startHeaderResize}
              onPointerMove={moveHeaderResize}
              onPointerUp={endHeaderResize}
              onPointerCancel={endHeaderResize}
              className="w-[4px] shrink-0 cursor-col-resize bg-[#252525] hover:bg-[#2395D8] transition-colors"
              title="Drag to resize track header width"
            />

            <div
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              onPointerCancel={handleTimelinePointerUp}
              className="relative flex-1 min-w-0 bg-[#141414] divide-y divide-[#1E1E1E] cursor-pointer"
              style={gridBgStyle}
            >
              {tracks.map((track) => {
                const isActive = track.id === activeTrackId;
                const audible = hasSolo ? track.solo : !track.muted;

                const hasNotes = track.notes.length > 0;
                const minStart = hasNotes ? Math.min(...track.notes.map((n) => n.start)) : 0;
                const maxEnd = hasNotes
                  ? Math.max(...track.notes.map((n) => n.start + n.duration))
                  : 0;
                const spanBeats = Math.max(0.01, maxEnd - minStart);
                const leftPct = (minStart / safeTotalBeats) * 100;
                const widthPct = Math.min(100, (spanBeats / safeTotalBeats) * 100);

                let minP = MIN_MIDI;
                let maxP = MAX_MIDI;
                if (hasNotes) {
                  minP = Math.min(...track.notes.map((n) => n.pitch)) - 2;
                  maxP = Math.max(...track.notes.map((n) => n.pitch)) + 2;
                }
                const pSpan = Math.max(6, maxP - minP);
                // Cap DOM note bars inside the tiny overview clip so massive MIDI files stay instant
                const previewNotes =
                  track.notes.length > 240
                    ? track.notes.filter((_, i) => i % Math.ceil(track.notes.length / 240) === 0)
                    : track.notes;

                return (
                  <div
                    key={track.id}
                    onClick={() => onSelectTrack(track.id)}
                    className={`relative h-[64px] transition-colors ${
                      isActive ? 'bg-[#1D242B]/50' : ''
                    }`}
                  >
                    {hasNotes ? (
                      <div
                        className={`absolute top-[4px] bottom-[4px] rounded-[3px] border overflow-hidden transition-opacity ${
                          audible ? 'opacity-100' : 'opacity-40'
                        }`}
                        style={{
                          left: `${leftPct}%`,
                          width: `max(18px, ${widthPct}%)`,
                          borderColor: isActive ? track.color : `${track.color}99`,
                          backgroundColor: `${track.color}24`,
                        }}
                      >
                        <div
                          className="h-[14px] px-1.5 flex items-center text-[9px] font-medium truncate"
                          style={{
                            backgroundColor: isActive ? `${track.color}CC` : `${track.color}88`,
                            color: '#0A0A0A',
                          }}
                        >
                          {track.name}
                        </div>

                        <div className="relative flex-1 h-[calc(100%-14px)]">
                          {previewNotes.map((n) => {
                            const relLeft = ((n.start - minStart) / spanBeats) * 100;
                            const relWidth = (n.duration / spanBeats) * 100;
                            const topPct = 82 - ((n.pitch - minP) / pSpan) * 70;
                            const notePlaying = n.id === activeNoteId;
                            const noteSelected = n.id === selectedNoteId && isActive;
                            return (
                              <div
                                key={n.id}
                                className="absolute h-[4px] rounded-[1px]"
                                style={{
                                  left: `${relLeft}%`,
                                  width: `max(3px, ${Math.max(0.5, relWidth - 0.35)}%)`,
                                  top: `${topPct}%`,
                                  backgroundColor: notePlaying
                                    ? '#FFFFFF'
                                    : noteSelected
                                      ? '#FDE047'
                                      : track.color,
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="h-full flex items-center pl-3 text-[9px] font-mono text-[#4B4B4B] pointer-events-none">
                        Empty track — select &amp; draw notes in Piano Roll
                      </div>
                    )}
                  </div>
                );
              })}

              <div
                className="pointer-events-none absolute top-0 bottom-0 w-[1px] bg-white/95 z-20"
                style={{ left: `${playheadPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Horizontal Push/Pull Resize Splitter */}
      <div
        onPointerDown={startHeightResize}
        onPointerMove={moveHeightResize}
        onPointerUp={endHeightResize}
        onPointerCancel={endHeightResize}
        className="h-[9px] bg-[#1C1C1C] hover:bg-[#24323D] border-b border-[#0C0C0C] flex items-center justify-center gap-2 cursor-row-resize group transition-colors"
        title="Drag up/down to resize Track Panel"
      >
        <div className="w-12 h-[3px] rounded-full bg-[#404040] group-hover:bg-[#2395D8] transition-colors" />
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapsed();
          }}
          className="h-[9px] px-1 inline-flex items-center justify-center text-[#737373] hover:text-white"
          title={collapsed ? 'Expand Track Panel' : 'Collapse Track Panel'}
          aria-label={collapsed ? 'Expand Track Panel' : 'Collapse Track Panel'}
        >
          {collapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
        </button>
      </div>
    </div>
  );
}
