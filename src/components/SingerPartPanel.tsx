import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, Wand2 } from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  type SvsEngineMode,
  type SvsLanguageCode,
  type SvsParams,
} from '../lib/svsTypes';

export interface StylePresetItem {
  id: string;
  name: string;
  type: 'Lead Vocal' | 'Backing Vocal' | 'Pitched' | 'Robotic' | 'Character';
  color: 'Bright' | 'Clean' | 'Ambient' | 'Cute' | 'Dark' | 'Power' | 'Vintage';
  formantShift: number;
  breathiness: number;
  vibrato: number;
  legato: number;
  reverb: number;
  robotMode: boolean;
  octaveShift: number;
  harmony: boolean;
  espeakBasePitch: number;
}

export const STYLE_PRESETS: StylePresetItem[] = [
  // Lead Vocals
  {
    id: 'bright-air',
    name: 'Bright Air',
    type: 'Lead Vocal',
    color: 'Bright',
    formantShift: 3.2,
    breathiness: 0.28,
    vibrato: 0.52,
    legato: 0.6,
    reverb: 0.45,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 68,
  },
  {
    id: 'clear-pop',
    name: 'Clear Pop',
    type: 'Lead Vocal',
    color: 'Clean',
    formantShift: 1.6,
    breathiness: 0.14,
    vibrato: 0.42,
    legato: 0.5,
    reverb: 0.28,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 60,
  },
  {
    id: 'soft-ballad',
    name: 'Soft Ballad',
    type: 'Lead Vocal',
    color: 'Ambient',
    formantShift: 0.8,
    breathiness: 0.44,
    vibrato: 0.68,
    legato: 0.82,
    reverb: 0.68,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 55,
  },
  {
    id: 'power-rock',
    name: 'Power Rock',
    type: 'Lead Vocal',
    color: 'Power',
    formantShift: 0.4,
    breathiness: 0.08,
    vibrato: 0.58,
    legato: 0.35,
    reverb: 0.32,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 52,
  },
  {
    id: 'soul-diva',
    name: 'Soul Diva',
    type: 'Lead Vocal',
    color: 'Power',
    formantShift: 2.1,
    breathiness: 0.18,
    vibrato: 0.78,
    legato: 0.76,
    reverb: 0.54,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 66,
  },
  {
    id: 'smooth-tenor',
    name: 'Smooth Tenor',
    type: 'Lead Vocal',
    color: 'Clean',
    formantShift: -1.1,
    breathiness: 0.18,
    vibrato: 0.48,
    legato: 0.66,
    reverb: 0.38,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 46,
  },
  {
    id: 'warm-baritone',
    name: 'Warm Baritone',
    type: 'Lead Vocal',
    color: 'Dark',
    formantShift: -2.8,
    breathiness: 0.16,
    vibrato: 0.38,
    legato: 0.55,
    reverb: 0.36,
    robotMode: false,
    octaveShift: -1,
    harmony: false,
    espeakBasePitch: 36,
  },
  {
    id: 'velvet-jazz',
    name: 'Velvet Jazz',
    type: 'Lead Vocal',
    color: 'Vintage',
    formantShift: -0.6,
    breathiness: 0.38,
    vibrato: 0.62,
    legato: 0.84,
    reverb: 0.52,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 48,
  },
  {
    id: 'acoustic-folk',
    name: 'Acoustic Folk',
    type: 'Lead Vocal',
    color: 'Clean',
    formantShift: 0.9,
    breathiness: 0.3,
    vibrato: 0.34,
    legato: 0.58,
    reverb: 0.34,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 57,
  },
  {
    id: 'indie-whisper',
    name: 'Indie Whisper',
    type: 'Lead Vocal',
    color: 'Ambient',
    formantShift: 2.0,
    breathiness: 0.68,
    vibrato: 0.28,
    legato: 0.72,
    reverb: 0.62,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 62,
  },
  // Pitched / Cute / Anime
  {
    id: 'cute-idol',
    name: 'Cute Idol',
    type: 'Pitched',
    color: 'Cute',
    formantShift: 4.6,
    breathiness: 0.2,
    vibrato: 0.48,
    legato: 0.45,
    reverb: 0.32,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 76,
  },
  {
    id: 'kawaii-high',
    name: 'Kawaii High',
    type: 'Pitched',
    color: 'Cute',
    formantShift: 5.8,
    breathiness: 0.24,
    vibrato: 0.4,
    legato: 0.5,
    reverb: 0.35,
    robotMode: false,
    octaveShift: 1,
    harmony: false,
    espeakBasePitch: 86,
  },
  {
    id: 'sweet-chibi',
    name: 'Sweet Chibi',
    type: 'Character',
    color: 'Cute',
    formantShift: 5.4,
    breathiness: 0.14,
    vibrato: 0.22,
    legato: 0.32,
    reverb: 0.22,
    robotMode: false,
    octaveShift: 1,
    harmony: false,
    espeakBasePitch: 90,
  },
  {
    id: 'crystal-soprano',
    name: 'Crystal Soprano',
    type: 'Pitched',
    color: 'Bright',
    formantShift: 3.9,
    breathiness: 0.18,
    vibrato: 0.72,
    legato: 0.78,
    reverb: 0.64,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 78,
  },
  {
    id: 'anime-hero',
    name: 'Anime Hero',
    type: 'Character',
    color: 'Power',
    formantShift: 1.8,
    breathiness: 0.12,
    vibrato: 0.52,
    legato: 0.42,
    reverb: 0.38,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 64,
  },
  // Dark / Deep / Character
  {
    id: 'gothic-alto',
    name: 'Gothic Alto',
    type: 'Character',
    color: 'Dark',
    formantShift: -1.8,
    breathiness: 0.36,
    vibrato: 0.66,
    legato: 0.75,
    reverb: 0.72,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 42,
  },
  {
    id: 'dark-operatic',
    name: 'Dark Operatic',
    type: 'Character',
    color: 'Power',
    formantShift: -3.2,
    breathiness: 0.1,
    vibrato: 0.88,
    legato: 0.8,
    reverb: 0.78,
    robotMode: false,
    octaveShift: -1,
    harmony: false,
    espeakBasePitch: 34,
  },
  {
    id: 'husky-narrator',
    name: 'Husky Story',
    type: 'Character',
    color: 'Vintage',
    formantShift: -2.2,
    breathiness: 0.52,
    vibrato: 0.2,
    legato: 0.48,
    reverb: 0.3,
    robotMode: false,
    octaveShift: -1,
    harmony: false,
    espeakBasePitch: 32,
  },
  {
    id: 'deep-bass',
    name: 'Deep Bass',
    type: 'Backing Vocal',
    color: 'Dark',
    formantShift: -4.8,
    breathiness: 0.08,
    vibrato: 0.25,
    legato: 0.4,
    reverb: 0.26,
    robotMode: false,
    octaveShift: -1,
    harmony: false,
    espeakBasePitch: 22,
  },
  // Backing / Ambient
  {
    id: 'angel-choir',
    name: 'Angel Choir',
    type: 'Backing Vocal',
    color: 'Ambient',
    formantShift: 2.2,
    breathiness: 0.52,
    vibrato: 0.64,
    legato: 0.85,
    reverb: 0.84,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 64,
  },
  {
    id: 'dreamy-falsetto',
    name: 'Dreamy Falsetto',
    type: 'Backing Vocal',
    color: 'Ambient',
    formantShift: 3.4,
    breathiness: 0.64,
    vibrato: 0.58,
    legato: 0.9,
    reverb: 0.76,
    robotMode: false,
    octaveShift: 1,
    harmony: false,
    espeakBasePitch: 74,
  },
  {
    id: 'ethereal-pad',
    name: 'Ethereal Pad',
    type: 'Backing Vocal',
    color: 'Ambient',
    formantShift: 0.6,
    breathiness: 0.74,
    vibrato: 0.7,
    legato: 0.95,
    reverb: 0.92,
    robotMode: false,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 56,
  },
  // Robotic / Synth
  {
    id: 'cyber-robot',
    name: 'Cyber Robot',
    type: 'Robotic',
    color: 'Bright',
    formantShift: 2.0,
    breathiness: 0.02,
    vibrato: 0.12,
    legato: 0.15,
    reverb: 0.25,
    robotMode: true,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 58,
  },
  {
    id: 'vocoder-retro',
    name: 'Vocoder Retro',
    type: 'Robotic',
    color: 'Vintage',
    formantShift: -0.8,
    breathiness: 0.05,
    vibrato: 0.22,
    legato: 0.28,
    reverb: 0.42,
    robotMode: true,
    octaveShift: 0,
    harmony: false,
    espeakBasePitch: 48,
  },
  {
    id: 'chiptune-8bit',
    name: '8-Bit Chip',
    type: 'Robotic',
    color: 'Cute',
    formantShift: 5.2,
    breathiness: 0,
    vibrato: 0.36,
    legato: 0.05,
    reverb: 0.12,
    robotMode: true,
    octaveShift: 1,
    harmony: false,
    espeakBasePitch: 80,
  },
  {
    id: 'mecha-synth',
    name: 'Mecha Bass',
    type: 'Robotic',
    color: 'Dark',
    formantShift: -3.6,
    breathiness: 0.03,
    vibrato: 0.08,
    legato: 0.2,
    reverb: 0.34,
    robotMode: true,
    octaveShift: -1,
    harmony: false,
    espeakBasePitch: 28,
  },
];

interface SingerPartPanelProps {
  partName: string;
  onPartNameChange: (name: string) => void;
  params: SvsParams;
  selectedStyleId: string;
  lyricsLine: string;
  onLyricsLineChange: (text: string) => void;
  onAssignLyrics: () => void;
  onApplyStyle: (style: StylePresetItem) => void;
  onUpdateParams: (patch: Partial<SvsParams>) => void;
  onModeChange: (mode: SvsEngineMode) => void;
  onClose?: () => void;
}

const TYPES = ['All', 'Lead Vocal', 'Backing Vocal', 'Pitched', 'Character', 'Robotic'] as const;
const COLORS = ['All', 'Bright', 'Clean', 'Ambient', 'Cute', 'Power', 'Vintage', 'Dark'] as const;

export function SingerPartPanel({
  partName,
  onPartNameChange,
  params,
  selectedStyleId,
  lyricsLine,
  onLyricsLineChange,
  onAssignLyrics,
  onApplyStyle,
  onUpdateParams,
  onModeChange,
  onClose,
}: SingerPartPanelProps) {
  const [openVoice, setOpenVoice] = useState(true);
  const [openPreset, setOpenPreset] = useState(true);
  const [openStyle, setOpenStyle] = useState(true);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [colorFilter, setColorFilter] = useState<string>('All');

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return STYLE_PRESETS.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q)) return false;
      if (typeFilter !== 'All' && item.type !== typeFilter) return false;
      if (colorFilter !== 'All' && item.color !== colorFilter) return false;
      return true;
    });
  }, [search, typeFilter, colorFilter]);

  const activeStyleName =
    STYLE_PRESETS.find((s) => s.id === selectedStyleId)?.name || 'Custom';

  return (
    <aside className="w-full h-full bg-[#252525] border-l border-[#111111] flex flex-col overflow-hidden select-none">
      {/* Header renamed strictly to SingerPart */}
      <div className="h-9 px-3 bg-[#1F1F1F] border-b border-[#111111] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center px-1.5 py-0.5 text-[9px] font-bold tracking-wide bg-[#2395D8] text-white rounded-[2px]">
            SP
          </span>
          <span className="text-xs font-semibold tracking-wide text-white">
            SingerPart
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-[#9CA3AF] hover:text-white px-1"
            title="Hide SingerPart Panel"
          >
            ×
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto v-scroll divide-y divide-[#181818]">
        {/* PART NAME */}
        <div className="p-2.5 flex items-center gap-2">
          <label
            htmlFor="singerpart-name"
            className="text-[9px] font-semibold uppercase tracking-wider text-[#9CA3AF] whitespace-nowrap"
          >
            PART NAME
          </label>
          <input
            id="singerpart-name"
            type="text"
            value={partName}
            onChange={(e) => onPartNameChange(e.target.value)}
            className="flex-1 h-6 bg-[#171717] border border-[#3C3C3C] rounded-[2px] px-2 text-[11px] text-white focus:border-[#2395D8] focus:outline-none"
          />
        </div>

        {/* VOICE SECTION */}
        <div>
          <button
            type="button"
            onClick={() => setOpenVoice((v) => !v)}
            className="w-full h-7 px-2.5 bg-[#2B2B2B] hover:bg-[#323232] flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#DCDCDC]"
          >
            {openVoice ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>VOICE</span>
          </button>
          {openVoice && (
            <div className="p-2.5 space-y-2.5 bg-[#222222]">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onModeChange('formant')}
                  className={`h-6 text-[10px] font-medium border rounded-[2px] transition-colors ${
                    params.mode === 'formant'
                      ? 'bg-[#1D72A8] border-[#4AB3F4] text-white'
                      : 'bg-[#171717] border-[#3C3C3C] text-[#A3A3A3] hover:text-white'
                  }`}
                >
                  Formant SVS
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('espeak')}
                  className={`h-6 text-[10px] font-medium border rounded-[2px] transition-colors ${
                    params.mode === 'espeak'
                      ? 'bg-[#C98816] border-[#FBBF24] text-black font-semibold'
                      : 'bg-[#171717] border-[#3C3C3C] text-[#A3A3A3] hover:text-white'
                  }`}
                >
                  eSpeak Vocal
                </button>
              </div>

              <div>
                <label className="block text-[9px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                  Language ({LANGUAGE_OPTIONS.length})
                </label>
                <select
                  value={params.language}
                  onChange={(e) =>
                    onUpdateParams({ language: e.target.value as SvsLanguageCode })
                  }
                  className="w-full h-6 bg-[#171717] border border-[#3C3C3C] rounded-[2px] px-1.5 text-[11px] text-white focus:border-[#2395D8] focus:outline-none"
                >
                  {LANGUAGE_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name} ({l.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[9px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                  Quick Lyrics
                </label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={lyricsLine}
                    onChange={(e) => onLyricsLineChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') onAssignLyrics();
                    }}
                    placeholder="Type lyrics…"
                    className="flex-1 min-w-0 h-6 bg-[#171717] border border-[#3C3C3C] rounded-[2px] px-1.5 text-[11px] text-white focus:border-[#2395D8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={onAssignLyrics}
                    title="Assign lyrics to notes"
                    className="h-6 px-2 bg-[#1D72A8] hover:bg-[#2395D8] text-white rounded-[2px] text-[10px] inline-flex items-center gap-1 shrink-0"
                  >
                    <Wand2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* STYLE PRESET SECTION (matches screenshot 5) */}
        <div>
          <button
            type="button"
            onClick={() => setOpenPreset((v) => !v)}
            className="w-full h-7 px-2.5 bg-[#2B2B2B] hover:bg-[#323232] flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#DCDCDC]"
          >
            {openPreset ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>STYLE PRESET</span>
          </button>
          {openPreset && (
            <div className="p-2.5 space-y-2 bg-[#222222]">
              <div className="relative">
                <Search className="w-3 h-3 text-[#737373] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search style..."
                  className="w-full h-6 pl-6 pr-2 bg-[#161616] border border-[#3C3C3C] rounded-[2px] text-[11px] text-white focus:border-[#2395D8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div className="bg-[#161616] border border-[#353535] rounded-[2px] overflow-hidden">
                  <div className="text-[8px] uppercase tracking-wider text-center py-0.5 bg-[#2A2A2A] text-[#A3A3A3]">
                    TYPE
                  </div>
                  <div className="max-h-20 overflow-y-auto v-scroll">
                    {TYPES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTypeFilter(t)}
                        className={`w-full px-1.5 py-0.5 text-left text-[10px] truncate ${
                          typeFilter === t
                            ? 'bg-[#1D72A8] text-white'
                            : 'text-[#BDBDBD] hover:bg-[#2A2A2A]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-[#161616] border border-[#353535] rounded-[2px] overflow-hidden">
                  <div className="text-[8px] uppercase tracking-wider text-center py-0.5 bg-[#2A2A2A] text-[#A3A3A3]">
                    COLOR
                  </div>
                  <div className="max-h-20 overflow-y-auto v-scroll">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColorFilter(c)}
                        className={`w-full px-1.5 py-0.5 text-left text-[10px] truncate ${
                          colorFilter === c
                            ? 'bg-[#1D72A8] text-white'
                            : 'text-[#BDBDBD] hover:bg-[#2A2A2A]'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-[#161616] border border-[#353535] rounded-[2px] overflow-hidden">
                <div className="text-[8px] uppercase tracking-wider text-center py-0.5 bg-[#2A2A2A] text-[#A3A3A3]">
                  STYLE PRESET
                </div>
                <div className="max-h-44 overflow-y-auto v-scroll">
                  {filteredPresets.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onApplyStyle(item)}
                      className={`w-full px-2 py-1 text-left text-[10px] flex items-center justify-between ${
                        selectedStyleId === item.id
                          ? 'bg-[#2395D8] text-white font-medium'
                          : 'text-[#D4D4D4] hover:bg-[#2A2A2A]'
                      }`}
                    >
                      <span className="truncate">{item.name}</span>
                      <span className="text-[9px] opacity-70">{item.color}</span>
                    </button>
                  ))}
                  {filteredPresets.length === 0 && (
                    <div className="py-3 text-center text-[10px] text-[#737373]">
                      No preset matched
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* STYLE PARAMETERS SECTION (matches screenshot 5 bottom right) */}
        <div>
          <button
            type="button"
            onClick={() => setOpenStyle((v) => !v)}
            className="w-full h-7 px-2.5 bg-[#2B2B2B] hover:bg-[#323232] flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#DCDCDC]"
          >
            {openStyle ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>STYLE</span>
          </button>
          {openStyle && (
            <div className="p-2.5 space-y-2.5 bg-[#222222]">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-[#9CA3AF] uppercase text-[9px]">STYLE NAME</span>
                <span className="text-white font-medium truncate max-w-[135px]">
                  {activeStyleName}
                </span>
              </div>

              <label className="flex items-center justify-between text-[10px] text-[#DCDCDC] cursor-pointer">
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={params.robotMode}
                    onChange={(e) => onUpdateParams({ robotMode: e.target.checked })}
                    className="accent-[#2395D8]"
                  />
                  <span>ROBOT VOICE</span>
                </span>
                <span className="text-[9px] font-mono text-[#9CA3AF]">
                  {params.robotMode ? 'Hard' : 'Normal'}
                </span>
              </label>

              <div>
                <div className="flex justify-between text-[9px] uppercase text-[#9CA3AF] mb-1">
                  <span>BREATH</span>
                  <span className="font-mono text-[#DCDCDC] tabular-nums">
                    {Math.round(params.breathiness * 100)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.01}
                  value={params.breathiness}
                  onChange={(e) => onUpdateParams({ breathiness: Number(e.target.value) })}
                  className="v-slider"
                />
                <div className="flex justify-between text-[8px] text-[#737373] mt-0.5">
                  <span>SOFT</span>
                  <span>HARD</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[9px] uppercase text-[#9CA3AF] mb-1">
                  <span>VIBRATO</span>
                  <span className="font-mono text-[#DCDCDC] tabular-nums">
                    {Math.round(params.vibrato * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={params.vibrato}
                  onChange={(e) => onUpdateParams({ vibrato: Number(e.target.value) })}
                  className="v-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-[9px] uppercase text-[#9CA3AF] mb-1">
                  <span>FORMANT</span>
                  <span className="font-mono text-[#DCDCDC] tabular-nums">
                    {params.formantShift > 0 ? '+' : ''}
                    {params.formantShift.toFixed(1)} st
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={0.1}
                  value={params.formantShift}
                  onChange={(e) => onUpdateParams({ formantShift: Number(e.target.value) })}
                  className="v-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-[9px] uppercase text-[#9CA3AF] mb-1">
                  <span>LEGATO</span>
                  <span className="font-mono text-[#DCDCDC] tabular-nums">
                    {Math.round(params.legato * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={params.legato}
                  onChange={(e) => onUpdateParams({ legato: Number(e.target.value) })}
                  className="v-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-[9px] uppercase text-[#9CA3AF] mb-1">
                  <span>REVERB</span>
                  <span className="font-mono text-[#DCDCDC] tabular-nums">
                    {Math.round(params.reverb * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={params.reverb}
                  onChange={(e) => onUpdateParams({ reverb: Number(e.target.value) })}
                  className="v-slider"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
