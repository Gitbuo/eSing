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
  type: 'Lead Vocal' | 'Backing Vocal' | 'Pitched' | 'Robotic';
  color: 'Bright' | 'Clean' | 'Ambient' | 'Cute' | 'Dark';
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
    harmony: true,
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
    harmony: true,
    espeakBasePitch: 55,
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
    id: 'cute-idol',
    name: 'Cute Idol',
    type: 'Pitched',
    color: 'Cute',
    formantShift: 4.8,
    breathiness: 0.2,
    vibrato: 0.48,
    legato: 0.45,
    reverb: 0.32,
    robotMode: false,
    octaveShift: 0,
    harmony: true,
    espeakBasePitch: 76,
  },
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
    harmony: true,
    espeakBasePitch: 58,
  },
  {
    id: 'angel-choir',
    name: 'Angel Choir',
    type: 'Backing Vocal',
    color: 'Ambient',
    formantShift: 2.2,
    breathiness: 0.52,
    vibrato: 0.64,
    legato: 0.85,
    reverb: 0.82,
    robotMode: false,
    octaveShift: 0,
    harmony: true,
    espeakBasePitch: 64,
  },
  {
    id: 'deep-bass',
    name: 'Deep Bass',
    type: 'Backing Vocal',
    color: 'Dark',
    formantShift: -4.2,
    breathiness: 0.08,
    vibrato: 0.25,
    legato: 0.4,
    reverb: 0.24,
    robotMode: false,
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

const TYPES = ['All', 'Lead Vocal', 'Backing Vocal', 'Pitched', 'Robotic'] as const;
const COLORS = ['All', 'Bright', 'Clean', 'Ambient', 'Cute', 'Dark'] as const;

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
    <aside className="w-[262px] shrink-0 bg-[#252525] border-l border-[#111111] flex flex-col overflow-hidden select-none">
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
                <div className="max-h-28 overflow-y-auto v-scroll">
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
