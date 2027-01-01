import { useMemo } from 'react';
import { MAX_MIDI, MIN_MIDI, type SvsNote } from '../lib/svsTypes';

interface ArrangerStripProps {
  notes: SvsNote[];
  totalBeats: number;
  bpm: number;
  partName: string;
  playheadBeat: number;
  harmonyEnabled: boolean;
  backingEnabled: boolean;
  vocalMuted: boolean;
  harmonyMuted: boolean;
  padMuted: boolean;
  onToggleVocalMute: () => void;
  onToggleHarmonyMute: () => void;
  onTogglePadMute: () => void;
  onSeekBeat: (beat: number) => void;
}

export function ArrangerStrip({
  notes,
  totalBeats,
  bpm,
  partName,
  playheadBeat,
  harmonyEnabled,
  backingEnabled,
  vocalMuted,
  harmonyMuted,
  padMuted,
  onToggleVocalMute,
  onToggleHarmonyMute,
  onTogglePadMute,
  onSeekBeat,
}: ArrangerStripProps) {
  const totalBars = Math.max(4, Math.ceil(totalBeats / 4));
  const sparkPath = useMemo(() => {
    if (notes.length === 0) return '';
    const sorted = [...notes].sort((a, b) => a.start - b.start);
    return sorted
      .map((n) => {
        const x1 = (n.start / totalBeats) * 100;
        const x2 = ((n.start + n.duration) / totalBeats) * 100;
        const y = 100 - ((n.pitch - MIN_MIDI) / Math.max(1, MAX_MIDI - MIN_MIDI)) * 80 - 10;
        return `M ${x1.toFixed(2)} ${y.toFixed(1)} L ${x2.toFixed(2)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [notes, totalBeats]);

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeekBeat(ratio * totalBeats);
  };

  return (
    <div className="bg-[#1C1C1C] border-b border-[#0E0E0E] flex shrink-0 overflow-hidden select-none">
      {/* Left Track Headers */}
      <div className="w-[152px] shrink-0 border-r border-[#333333] bg-[#242424] flex flex-col">
        <div className="h-5 px-2 flex items-center justify-between border-b border-[#333333] text-[9px] font-mono text-[#9CA3AF]">
          <span>TEMPO</span>
          <span className="text-[#29B6F6] font-semibold tabular-nums">{bpm}</span>
        </div>

        {/* Track 1: Main Vocal */}
        <div className="h-10 flex items-center border-b border-[#333333]">
          <div className="w-4 h-full bg-[#1E88C7] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
            1
          </div>
          <div className="flex-1 min-w-0 px-2 flex items-center justify-between gap-1">
            <span className="text-[10px] font-medium text-[#E5E7EB] truncate">
              {partName || 'Main Vocal'}
            </span>
            <button
              type="button"
              onClick={onToggleVocalMute}
              className={`w-4 h-4 text-[9px] font-bold rounded-[2px] border ${
                vocalMuted
                  ? 'bg-[#D97706] border-[#FBBF24] text-black'
                  : 'bg-[#191919] border-[#404040] text-[#9CA3AF] hover:text-white'
              }`}
              title="Mute Main Vocal"
            >
              M
            </button>
          </div>
        </div>

        {/* Track 2: Harmony */}
        <div className="h-7 flex items-center border-b border-[#333333]">
          <div className="w-4 h-full bg-[#C9A227] text-black text-[9px] font-bold flex items-center justify-center shrink-0">
            2
          </div>
          <div className="flex-1 min-w-0 px-2 flex items-center justify-between gap-1">
            <span className={`text-[10px] truncate ${harmonyEnabled ? 'text-[#D4D4D4]' : 'text-[#666666]'}`}>
              Harmony
            </span>
            <button
              type="button"
              onClick={onToggleHarmonyMute}
              className={`w-4 h-4 text-[9px] font-bold rounded-[2px] border ${
                harmonyMuted || !harmonyEnabled
                  ? 'bg-[#D97706] border-[#FBBF24] text-black'
                  : 'bg-[#191919] border-[#404040] text-[#9CA3AF] hover:text-white'
              }`}
              title="Mute Harmony"
            >
              M
            </button>
          </div>
        </div>

        {/* Track 3: Chord Pad */}
        <div className="h-7 flex items-center">
          <div className="w-4 h-full bg-[#2E7D5B] text-white text-[9px] font-bold flex items-center justify-center shrink-0">
            3
          </div>
          <div className="flex-1 min-w-0 px-2 flex items-center justify-between gap-1">
            <span className={`text-[10px] truncate ${backingEnabled ? 'text-[#D4D4D4]' : 'text-[#666666]'}`}>
              Chord Pad
            </span>
            <button
              type="button"
              onClick={onTogglePadMute}
              className={`w-4 h-4 text-[9px] font-bold rounded-[2px] border ${
                padMuted || !backingEnabled
                  ? 'bg-[#D97706] border-[#FBBF24] text-black'
                  : 'bg-[#191919] border-[#404040] text-[#9CA3AF] hover:text-white'
              }`}
              title="Mute Chord Pad"
            >
              M
            </button>
          </div>
        </div>
      </div>

      {/* Right Timeline Track Clips */}
      <div
        onClick={handleSeekClick}
        className="relative flex-1 min-w-0 bg-[#141414] cursor-pointer"
      >
        {/* Bar Ruler */}
        <div className="h-5 border-b border-[#333333] bg-[#202020] flex">
          {Array.from({ length: totalBars }).map((_, i) => (
            <div
              key={i}
              className="flex-1 border-l border-[#3C3C3C] pl-1 text-[9px] font-mono text-[#9CA3AF] flex items-center"
            >
              {i + 1}
            </div>
          ))}
        </div>

        {/* Vertical Bar Lines */}
        <div className="pointer-events-none absolute inset-x-0 top-5 bottom-0 flex">
          {Array.from({ length: totalBars }).map((_, i) => (
            <div key={i} className="flex-1 border-l border-[#262626]" />
          ))}
        </div>

        {/* Main Vocal Part Clip */}
        <div className="relative h-10 border-b border-[#252525] p-[2px]">
          <div className="relative h-full w-full bg-[#104A6E]/90 border border-[#2395D8] rounded-[2px] overflow-hidden">
            <span className="absolute left-1.5 top-0.5 text-[9px] text-[#B9E5FB] font-medium z-10 pointer-events-none">
              {partName || 'Main Vocal'}
            </span>
            <svg
              className="w-full h-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <path
                d={sparkPath}
                stroke="#38BDF8"
                strokeWidth={2.5}
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
        </div>

        {/* Harmony Part Clip */}
        <div className="relative h-7 border-b border-[#252525] p-[2px]">
          <div
            className={`h-full w-full rounded-[2px] border flex items-center px-1.5 text-[9px] ${
              harmonyEnabled && !harmonyMuted
                ? 'bg-[#6D5A13]/85 border-[#C9A227] text-[#FDE68A]'
                : 'bg-[#252218]/60 border-[#4A4223] text-[#6E6748]'
            }`}
          >
            Harmony (+3rd / Oct)
          </div>
        </div>

        {/* Chord Pad Clip */}
        <div className="relative h-7 p-[2px]">
          <div
            className={`h-full w-full rounded-[2px] border flex items-center px-1.5 text-[9px] ${
              backingEnabled && !padMuted
                ? 'bg-[#194E37]/85 border-[#2E7D5B] text-[#A7F3D0]'
                : 'bg-[#18241E]/60 border-[#283E34] text-[#5B7569]'
            }`}
          >
            Backing Chord Pad
          </div>
        </div>

        {/* White Playhead */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-[1px] bg-white z-20"
          style={{ left: `${Math.max(0, Math.min(100, (playheadBeat / totalBeats) * 100))}%` }}
        />
      </div>
    </div>
  );
}
