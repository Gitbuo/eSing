import { useEffect, useState } from 'react';
import { svsAudioEngine } from '../lib/svsAudioEngine';
import type { SvsTrack } from '../lib/svsTypes';

interface MixerConsoleProps {
  tracks: SvsTrack[];
  activeTrackId: string;
  masterVolume: number;
  isPlaying: boolean;
  height?: number;
  onSelectTrack: (id: string) => void;
  onUpdateTrack: (id: string, patch: Partial<SvsTrack>) => void;
  onToggleSolo: (id: string) => void;
  onMasterVolumeChange: (v: number) => void;
}

function gainToDb(g: number): string {
  if (g <= 0.01) return '-∞';
  const db = 20 * Math.log10(g);
  return db >= 0 ? `+${db.toFixed(1)}` : db.toFixed(1);
}

function formatPan(pan: number): string {
  if (Math.abs(pan) < 0.04) return 'C';
  return pan < 0 ? `L${Math.round(Math.abs(pan) * 100)}` : `R${Math.round(pan * 100)}`;
}

interface StripProps {
  label: string;
  barColor: string;
  volume: number;
  pan?: number;
  muted: boolean;
  solo?: boolean;
  isActive?: boolean;
  level: number;
  onSelect?: () => void;
  onVolumeChange?: (v: number) => void;
  onPanChange?: (p: number) => void;
  onToggleMute?: () => void;
  onToggleSolo?: () => void;
  isMaster?: boolean;
}

function ChannelStrip({
  label,
  barColor,
  volume,
  pan = 0,
  muted,
  solo = false,
  isActive = false,
  level,
  onSelect,
  onVolumeChange,
  onPanChange,
  onToggleMute,
  onToggleSolo,
  isMaster = false,
}: StripProps) {
  const meterPct = muted ? 0 : Math.min(100, Math.round(level * volume * 100));

  return (
    <div
      onClick={onSelect}
      className={`w-[92px] shrink-0 h-full border-r border-[#141414] flex flex-col justify-between transition-colors ${
        isMaster
          ? 'border-l border-[#3C3C3C] bg-[#282828]'
          : isActive
            ? 'bg-[#2C3136] cursor-pointer'
            : 'bg-[#222222] hover:bg-[#272727] cursor-pointer'
      }`}
    >
      {/* Top Output / M / S Row */}
      <div className="px-1.5 pt-1 flex items-center justify-between text-[8px] font-mono text-[#9CA3AF]">
        <span>{isMaster ? 'OUTPUT' : 'TRACK'}</span>
        {!isMaster && (
          <div className="flex items-center gap-0.5">
            {onToggleMute && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMute();
                }}
                className={`px-1 rounded-[1px] text-[8px] font-bold border ${
                  muted
                    ? 'bg-[#D97706] border-[#FBBF24] text-black'
                    : 'bg-[#191919] border-[#404040] text-[#9CA3AF] hover:text-white'
                }`}
                title="Mute"
              >
                M
              </button>
            )}
            {onToggleSolo && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSolo();
                }}
                className={`px-1 rounded-[1px] text-[8px] font-bold border ${
                  solo
                    ? 'bg-[#2395D8] border-[#7DD3FC] text-white'
                    : 'bg-[#191919] border-[#404040] text-[#9CA3AF] hover:text-white'
                }`}
                title="Solo"
              >
                S
              </button>
            )}
          </div>
        )}
      </div>

      {/* Pan Readout / Mini Control for Vocal Tracks */}
      {!isMaster && onPanChange && (
        <div
          className="px-1.5 pt-0.5 flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            min={-1}
            max={1}
            step={0.05}
            value={pan}
            onChange={(e) => onPanChange(Number(e.target.value))}
            aria-label={`${label} Pan`}
            className="v-slider flex-1"
          />
          <span className="text-[7px] font-mono text-[#9CA3AF] w-5 text-right tabular-nums">
            {formatPan(pan)}
          </span>
        </div>
      )}

      {/* Vertical Fader + Peak Meter */}
      <div
        className="flex-1 min-h-0 flex items-center justify-center gap-2 py-1 px-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative w-2 h-full bg-[#121212] border border-[#353535] rounded-[1px] overflow-hidden flex flex-col justify-end">
          <div
            className="w-full transition-all duration-75"
            style={{
              height: `${meterPct}%`,
              background:
                meterPct > 84
                  ? '#EF4444'
                  : meterPct > 65
                    ? '#EAB308'
                    : '#22C55E',
            }}
          />
        </div>

        <div className="relative h-full w-6 flex items-center justify-center">
          <div className="h-full w-[2px] bg-[#121212] border border-[#3A3A3A]" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => onVolumeChange?.(Number(e.target.value))}
            aria-label={`${label} Volume`}
            className="absolute w-[56px] -rotate-90 v-slider"
          />
        </div>
      </div>

      {/* dB Readout */}
      <div className="px-1 text-center font-mono text-[9px] text-[#9CA3AF] tabular-nums">
        {gainToDb(volume)} dB
      </div>

      {/* Channel Color Strip Label */}
      <div
        className="h-4 mt-0.5 flex items-center justify-center text-[9px] font-semibold truncate px-1"
        style={{ backgroundColor: barColor, color: isMaster ? '#FFFFFF' : '#0B0B0B' }}
      >
        {label}
      </div>
    </div>
  );
}

export function MixerConsole({
  tracks,
  activeTrackId,
  masterVolume,
  isPlaying,
  height,
  onSelectTrack,
  onUpdateTrack,
  onToggleSolo,
  onMasterVolumeChange,
}: MixerConsoleProps) {
  const [peak, setPeak] = useState(0);
  const hasSolo = tracks.some((t) => t.solo);

  useEffect(() => {
    if (!isPlaying) {
      setPeak(0);
      return;
    }
    let rafId = 0;
    const data = new Uint8Array(256);

    const tick = () => {
      const analyser = svsAudioEngine.getAnalyser();
      if (analyser) {
        analyser.getByteTimeDomainData(data);
        let maxAbs = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] / 128 - 1);
          if (v > maxAbs) maxAbs = v;
        }
        setPeak(Math.min(1, maxAbs * 2.4));
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  return (
    <div
      className="shrink-0 bg-[#1B1B1B] border-t border-[#0E0E0E] flex items-stretch justify-between overflow-x-auto v-scroll select-none"
      style={{ height: height ? `${height}px` : undefined }}
    >
      <div className="flex items-stretch">
        {tracks.map((track) => {
          const audible = hasSolo ? track.solo : !track.muted;
          return (
            <ChannelStrip
              key={track.id}
              label={track.name}
              barColor={track.color}
              volume={track.volume}
              pan={track.pan}
              muted={!audible}
              solo={track.solo}
              isActive={track.id === activeTrackId}
              level={track.notes.length > 0 ? peak : 0}
              onSelect={() => onSelectTrack(track.id)}
              onVolumeChange={(v) => onUpdateTrack(track.id, { volume: v })}
              onPanChange={(p) => onUpdateTrack(track.id, { pan: p })}
              onToggleMute={() => onUpdateTrack(track.id, { muted: !track.muted })}
              onToggleSolo={() => onToggleSolo(track.id)}
            />
          );
        })}
      </div>

      <div className="flex-1 bg-[#1B1B1B] hidden md:flex items-center justify-center px-4">
        <span className="text-[10px] font-mono text-[#525252] tracking-wider">
          eSing Audio Engine · {tracks.length} {tracks.length === 1 ? 'Track' : 'Tracks'} · 44.1 kHz Stereo
        </span>
      </div>

      <ChannelStrip
        label="MASTER"
        barColor="#3F3F46"
        volume={masterVolume}
        muted={false}
        level={peak}
        onVolumeChange={onMasterVolumeChange}
        isMaster
      />
    </div>
  );
}
