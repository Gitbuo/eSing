import { useEffect, useState } from 'react';
import { svsAudioEngine } from '../lib/svsAudioEngine';

interface MixerConsoleProps {
  masterVolume: number;
  harmonyEnabled: boolean;
  backingEnabled: boolean;
  vocalMuted: boolean;
  harmonyMuted: boolean;
  padMuted: boolean;
  isPlaying: boolean;
  onMasterVolumeChange: (v: number) => void;
  onToggleHarmony: () => void;
  onToggleBacking: () => void;
  onToggleVocalMute: () => void;
  onToggleHarmonyMute: () => void;
  onTogglePadMute: () => void;
}

function gainToDb(g: number): string {
  if (g <= 0.01) return '-∞';
  const db = 20 * Math.log10(g);
  return db >= 0 ? `+${db.toFixed(1)}` : db.toFixed(1);
}

interface StripProps {
  label: string;
  barColor: string;
  volume: number;
  muted: boolean;
  level: number;
  onVolumeChange?: (v: number) => void;
  onToggleMute?: () => void;
  isMaster?: boolean;
}

function ChannelStrip({
  label,
  barColor,
  volume,
  muted,
  level,
  onVolumeChange,
  onToggleMute,
  isMaster = false,
}: StripProps) {
  const meterPct = muted ? 0 : Math.min(100, Math.round(level * volume * 100));

  return (
    <div
      className={`w-[86px] shrink-0 h-full bg-[#242424] border-r border-[#141414] flex flex-col justify-between ${
        isMaster ? 'border-l border-[#3C3C3C] bg-[#282828]' : ''
      }`}
    >
      <div className="px-1.5 pt-1 flex items-center justify-between text-[8px] font-mono text-[#9CA3AF]">
        <span>{isMaster ? 'OUTPUT' : 'MAIN'}</span>
        {onToggleMute && (
          <button
            type="button"
            onClick={onToggleMute}
            className={`px-1 rounded-[1px] text-[8px] font-bold border ${
              muted
                ? 'bg-[#D97706] border-[#FBBF24] text-black'
                : 'bg-[#191919] border-[#404040] text-[#9CA3AF] hover:text-white'
            }`}
          >
            M
          </button>
        )}
      </div>

      {/* Vertical Fader + Peak Meter */}
      <div className="flex-1 min-h-0 flex items-center justify-center gap-2 py-1.5 px-2">
        {/* Meter track */}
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

        {/* Vertical-feel fader */}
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
            className="absolute w-[64px] -rotate-90 v-slider"
          />
        </div>
      </div>

      {/* dB Readout */}
      <div className="px-1 text-center font-mono text-[9px] text-[#9CA3AF] tabular-nums">
        {gainToDb(volume)} dB
      </div>

      {/* Channel Color Strip Label */}
      <div
        className="h-4 mt-1 flex items-center justify-center text-[9px] font-semibold truncate px-1"
        style={{ backgroundColor: barColor, color: isMaster ? '#FFFFFF' : '#0B0B0B' }}
      >
        {label}
      </div>
    </div>
  );
}

export function MixerConsole({
  masterVolume,
  harmonyEnabled,
  backingEnabled,
  vocalMuted,
  harmonyMuted,
  padMuted,
  isPlaying,
  onMasterVolumeChange,
  onToggleHarmony,
  onToggleBacking,
  onToggleVocalMute,
  onToggleHarmonyMute,
  onTogglePadMute,
}: MixerConsoleProps) {
  const [peak, setPeak] = useState(0);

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
    <div className="h-[132px] shrink-0 bg-[#1B1B1B] border-t border-[#0E0E0E] flex items-stretch justify-between overflow-x-auto v-scroll select-none">
      <div className="flex items-stretch">
        <ChannelStrip
          label="Main Vocal"
          barColor="#2395D8"
          volume={masterVolume}
          muted={vocalMuted}
          level={peak}
          onVolumeChange={onMasterVolumeChange}
          onToggleMute={onToggleVocalMute}
        />
        <ChannelStrip
          label="Harmony"
          barColor="#C9A227"
          volume={harmonyEnabled ? masterVolume * 0.72 : 0}
          muted={!harmonyEnabled || harmonyMuted}
          level={peak * 0.78}
          onToggleMute={() => {
            if (!harmonyEnabled) onToggleHarmony();
            else onToggleHarmonyMute();
          }}
        />
        <ChannelStrip
          label="Chord Pad"
          barColor="#2E7D5B"
          volume={backingEnabled ? masterVolume * 0.65 : 0}
          muted={!backingEnabled || padMuted}
          level={peak * 0.62}
          onToggleMute={() => {
            if (!backingEnabled) onToggleBacking();
            else onTogglePadMute();
          }}
        />
      </div>

      <div className="flex-1 bg-[#1B1B1B] hidden md:flex items-center justify-center px-4">
        <span className="text-[10px] font-mono text-[#525252] tracking-wider">
          eSing Audio Engine · 44.1 kHz Stereo Mixdown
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
