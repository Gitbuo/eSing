import { useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  nextNoteId,
  TIME_SIGNATURES,
  type TempoEvent,
} from '../lib/svsTypes';

interface TempoModalProps {
  open: boolean;
  bpm: number;
  beatsPerBar: number;
  timeSigLabel: string;
  totalBeats: number;
  playheadBeat: number;
  tempoEvents: TempoEvent[];
  onClose: () => void;
  onBaseBpmChange: (bpm: number) => void;
  onTimeSigChange: (label: string, beatsPerBar: number) => void;
  onTempoEventsChange: (events: TempoEvent[]) => void;
}

export function TempoModal({
  open,
  bpm,
  beatsPerBar,
  timeSigLabel,
  totalBeats,
  playheadBeat,
  tempoEvents,
  onClose,
  onBaseBpmChange,
  onTimeSigChange,
  onTempoEventsChange,
}: TempoModalProps) {
  const [newBar, setNewBar] = useState(() => String(Math.floor(playheadBeat / beatsPerBar) + 1));
  const [newBpm, setNewBpm] = useState(() => String(bpm));
  const tapTimesRef = useRef<number[]>([]);

  if (!open) return null;

  const sorted = [...tempoEvents].sort((a, b) => a.beat - b.beat);
  const maxBars = Math.max(1, Math.ceil(totalBeats / beatsPerBar));

  const handleTapTempo = () => {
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
      onBaseBpmChange(Math.max(40, Math.min(260, estimated)));
    }
  };

  const handleAddEvent = () => {
    const barNum = Math.max(1, Math.min(maxBars, parseInt(newBar, 10) || 1));
    const beatPos = (barNum - 1) * beatsPerBar;
    const evBpm = Math.max(40, Math.min(260, parseInt(newBpm, 10) || bpm));
    if (beatPos === 0) {
      onBaseBpmChange(evBpm);
      return;
    }
    const filtered = sorted.filter((e) => Math.abs(e.beat - beatPos) >= 0.01);
    onTempoEventsChange(
      [...filtered, { id: nextNoteId('tmp'), beat: beatPos, bpm: evBpm }].sort(
        (a, b) => a.beat - b.beat
      )
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#252525] border border-[#444444] rounded-[3px] shadow-2xl overflow-hidden select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="h-9 px-3 bg-[#1B1B1B] border-b border-[#111111] flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-white">
            Tempo Map &amp; Time Signature
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[#9CA3AF] hover:text-white p-0.5"
            aria-label="Close Tempo Map"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Base Tempo + Tap Tempo */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[9px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                Base Tempo (Bar 1)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={40}
                  max={260}
                  value={bpm}
                  onChange={(e) =>
                    onBaseBpmChange(Math.max(40, Math.min(260, Number(e.target.value) || 120)))
                  }
                  className="w-20 h-7 bg-[#151515] border border-[#3E3E3E] rounded-[2px] px-2 font-mono text-xs text-[#29B6F6] focus:border-[#2395D8] focus:outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleTapTempo}
                  className="flex-1 h-7 bg-[#2E2E2E] hover:bg-[#1D72A8] border border-[#444444] hover:border-[#4AB3F4] rounded-[2px] text-[10px] font-semibold text-white transition-colors"
                >
                  TAP
                </button>
              </div>
              <input
                type="range"
                min={40}
                max={260}
                step={1}
                value={bpm}
                onChange={(e) => onBaseBpmChange(Number(e.target.value))}
                className="v-slider mt-2"
              />
            </div>

            <div>
              <label className="block text-[9px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                Time Signature
              </label>
              <div className="grid grid-cols-3 gap-1">
                {TIME_SIGNATURES.map((sig) => (
                  <button
                    key={sig.label}
                    type="button"
                    onClick={() => onTimeSigChange(sig.label, sig.beatsPerBar)}
                    className={`h-7 rounded-[2px] border font-mono text-[11px] transition-colors ${
                      timeSigLabel === sig.label
                        ? 'bg-[#1D72A8] border-[#4AB3F4] text-white font-semibold'
                        : 'bg-[#181818] border-[#3C3C3C] text-[#BDBDBD] hover:text-white'
                    }`}
                  >
                    {sig.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Add Tempo Change Marker */}
          <div className="border-t border-[#353535] pt-3">
            <div className="text-[9px] uppercase tracking-wider text-[#9CA3AF] mb-1.5">
              Add Tempo Change Marker
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[8px] text-[#7D7D7D] mb-0.5">Bar #</label>
                <input
                  type="number"
                  min={1}
                  max={maxBars}
                  value={newBar}
                  onChange={(e) => setNewBar(e.target.value)}
                  className="w-full h-7 bg-[#151515] border border-[#3E3E3E] rounded-[2px] px-2 font-mono text-xs text-white focus:border-[#2395D8] focus:outline-none tabular-nums"
                />
              </div>
              <div className="flex-1">
                <label className="block text-[8px] text-[#7D7D7D] mb-0.5">New BPM</label>
                <input
                  type="number"
                  min={40}
                  max={260}
                  value={newBpm}
                  onChange={(e) => setNewBpm(e.target.value)}
                  className="w-full h-7 bg-[#151515] border border-[#3E3E3E] rounded-[2px] px-2 font-mono text-xs text-[#29B6F6] focus:border-[#2395D8] focus:outline-none tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleAddEvent}
                className="h-7 px-3 bg-[#1D72A8] hover:bg-[#2395D8] text-white text-[11px] font-medium rounded-[2px] inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>
          </div>

          {/* Tempo Event List */}
          <div className="bg-[#181818] border border-[#353535] rounded-[2px] max-h-40 overflow-y-auto v-scroll divide-y divide-[#242424]">
            <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-mono">
              <span className="text-[#9CA3AF]">Bar 1 (Base)</span>
              <span className="text-[#29B6F6] font-semibold">♩ = {bpm} BPM</span>
            </div>
            {sorted.map((ev) => (
              <div
                key={ev.id}
                className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-mono"
              >
                <span className="text-[#E5E7EB]">
                  Bar {Math.floor(ev.beat / beatsPerBar) + 1}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={40}
                    max={260}
                    value={ev.bpm}
                    onChange={(e) => {
                      const v = Math.max(40, Math.min(260, Number(e.target.value) || bpm));
                      onTempoEventsChange(
                        sorted.map((item) => (item.id === ev.id ? { ...item, bpm: v } : item))
                      );
                    }}
                    className="w-14 h-5 bg-[#121212] border border-[#383838] rounded-[2px] px-1 text-right text-[#29B6F6] focus:outline-none tabular-nums"
                  />
                  <span className="text-[9px] text-[#737373]">BPM</span>
                  <button
                    type="button"
                    onClick={() =>
                      onTempoEventsChange(sorted.filter((item) => item.id !== ev.id))
                    }
                    className="text-[#7D7D7D] hover:text-[#F87171]"
                    title="Delete tempo marker"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
            {sorted.length === 0 && (
              <div className="px-2.5 py-3 text-center text-[10px] text-[#666666]">
                No tempo changes yet — add markers above for accelerando or ritardando.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
