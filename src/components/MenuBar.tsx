import { useEffect, useRef, useState } from 'react';
import { EXPORT_FORMATS, type ExportFormatId } from '../lib/svsFormats';
import { SONG_PRESETS } from '../lib/svsTypes';

interface MenuBarProps {
  onNewProject: () => void;
  onImportClick: () => void;
  onExportProject: (format: ExportFormatId) => void;
  onExportWav: () => void;
  onLoadPreset: (id: string) => void;
  onRandomMelody: () => void;
  onClearNotes: () => void;
  onClearPitch: () => void;
  onPlayToggle: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  showArranger: boolean;
  showMixer: boolean;
  showInspector: boolean;
  showPitchLane: boolean;
  showWaveform: boolean;
  onToggleArranger: () => void;
  onToggleMixer: () => void;
  onToggleInspector: () => void;
  onTogglePitchLane: () => void;
  onToggleWaveform: () => void;
}

type MenuId = 'file' | 'edit' | 'job' | 'transport' | 'view' | null;

export function MenuBar({
  onNewProject,
  onImportClick,
  onExportProject,
  onExportWav,
  onLoadPreset,
  onRandomMelody,
  onClearNotes,
  onClearPitch,
  onPlayToggle,
  onStop,
  onToggleLoop,
  showArranger,
  showMixer,
  showInspector,
  showPitchLane,
  showWaveform,
  onToggleArranger,
  onToggleMixer,
  onToggleInspector,
  onTogglePitchLane,
  onToggleWaveform,
}: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<MenuId>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const menuBtn = (id: Exclude<MenuId, null>, label: string) => (
    <button
      type="button"
      onClick={() => setOpenMenu((curr) => (curr === id ? null : id))}
      onMouseEnter={() => {
        if (openMenu !== null) setOpenMenu(id);
      }}
      className={`px-2.5 h-full text-[11px] transition-colors whitespace-nowrap shrink-0 ${
        openMenu === id
          ? 'bg-[#3A3A3A] text-white'
          : 'text-[#CCCCCC] hover:bg-[#2F2F2F] hover:text-white'
      }`}
    >
      {label}
    </button>
  );

  const item = (label: string, onClick: () => void, shortcut?: string, danger = false) => (
    <button
      type="button"
      onClick={() => {
        setOpenMenu(null);
        onClick();
      }}
      className={`w-full px-3 py-1.5 text-left text-[11px] flex items-center justify-between gap-6 transition-colors ${
        danger
          ? 'text-red-300 hover:bg-red-900/50'
          : 'text-[#DCDCDC] hover:bg-[#1E72A8] hover:text-white'
      }`}
    >
      <span>{label}</span>
      {shortcut && <span className="text-[10px] text-[#8A8A8A] font-mono">{shortcut}</span>}
    </button>
  );

  return (
    <div
      ref={barRef}
      className="relative z-50 h-7 bg-[#1A1A1A] border-b border-[#0E0E0E] flex items-center px-2 select-none"
    >
      <div className="flex items-center gap-1.5 pr-3 mr-1 border-r border-[#333333]">
        <img
          src="./assets/aistudio/E_fe28cdcc.png"
          alt="eSing logo"
          className="w-5 h-5 rounded-[3px] object-cover border border-[#383838] shrink-0"
        />
        <span className="text-[11px] font-semibold text-white whitespace-nowrap shrink-0">
          eSing SVS
        </span>
      </div>

      {/* File Menu */}
      <div className="relative h-full">
        {menuBtn('file', 'File')}
        {openMenu === 'file' && (
          <div className="absolute left-0 top-7 w-56 bg-[#242424] border border-[#444444] shadow-2xl py-1">
            {item('New Project', onNewProject, 'Ctrl+N')}
            {item('Import File (.ust / .svp / .vsqx / .mid)…', onImportClick, 'Ctrl+O')}
            <div className="my-1 border-t border-[#3A3A3A]" />
            <div className="px-3 py-0.5 text-[9px] uppercase tracking-wider text-[#7D7D7D]">
              Export Format
            </div>
            {EXPORT_FORMATS.map((fmt) => (
              <div key={fmt.id}>{item(fmt.label, () => onExportProject(fmt.id))}</div>
            ))}
            <div className="my-1 border-t border-[#3A3A3A]" />
            {item('Audio Mixdown (.wav)…', onExportWav, 'Ctrl+E')}
          </div>
        )}
      </div>

      {/* Edit Menu */}
      <div className="relative h-full">
        {menuBtn('edit', 'Edit')}
        {openMenu === 'edit' && (
          <div className="absolute left-0 top-7 w-48 bg-[#242424] border border-[#444444] shadow-2xl py-1">
            {item('Generate Random Melody', onRandomMelody)}
            <div className="my-1 border-t border-[#3A3A3A]" />
            {item('Clear Pitch Bend Curve', onClearPitch)}
            {item('Clear All Notes', onClearNotes, undefined, true)}
          </div>
        )}
      </div>

      {/* Job / Presets Menu */}
      <div className="relative h-full">
        {menuBtn('job', 'Job')}
        {openMenu === 'job' && (
          <div className="absolute left-0 top-7 w-52 bg-[#242424] border border-[#444444] shadow-2xl py-1">
            <div className="px-3 py-0.5 text-[9px] uppercase tracking-wider text-[#7D7D7D]">
              Load Song Preset
            </div>
            {SONG_PRESETS.map((p) => (
              <div key={p.id}>{item(p.name, () => onLoadPreset(p.id))}</div>
            ))}
          </div>
        )}
      </div>

      {/* Transport Menu */}
      <div className="relative h-full">
        {menuBtn('transport', 'Transport')}
        {openMenu === 'transport' && (
          <div className="absolute left-0 top-7 w-44 bg-[#242424] border border-[#444444] shadow-2xl py-1">
            {item('Play / Pause', onPlayToggle, 'Space')}
            {item('Stop & Return', onStop)}
            {item('Toggle Loop', onToggleLoop)}
          </div>
        )}
      </div>

      {/* View Menu */}
      <div className="relative h-full">
        {menuBtn('view', 'View')}
        {openMenu === 'view' && (
          <div className="absolute left-0 top-7 w-52 bg-[#242424] border border-[#444444] shadow-2xl py-1">
            {item(`${showArranger ? '✓ ' : '   '}Track Arranger`, onToggleArranger)}
            {item(`${showPitchLane ? '✓ ' : '   '}Parameter Lane`, onTogglePitchLane)}
            {item(`${showWaveform ? '✓ ' : '   '}Waveform Overlay`, onToggleWaveform)}
            {item(`${showMixer ? '✓ ' : '   '}Mixer Console`, onToggleMixer)}
            {item(`${showInspector ? '✓ ' : '   '}SingerPart Panel`, onToggleInspector)}
          </div>
        )}
      </div>
    </div>
  );
}
