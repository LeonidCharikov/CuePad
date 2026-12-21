import React, { useEffect, useState } from 'react';
import { Mic, Radio, Square, Usb, Volume2, VolumeX } from 'lucide-react';
import type {
  ActiveVoiceProgress,
  AppSettings,
  GlobalHotkeyBridgeStatus,
  HardwareDeviceSummary,
} from '../types/soundpad';
import { formatHotkeyDisplay } from '../utils/audioMath';
import { audioEngine } from '../services/audioEngine';

interface MasterDeckProps {
  settings: AppSettings;
  activeVoices: ActiveVoiceProgress[];
  bridgeStatus: GlobalHotkeyBridgeStatus;
  hardwareStatus: HardwareDeviceSummary;
  pttHolding: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onStopAll: () => void;
  onOpenDesktopModal: () => void;
}

export const MasterDeck: React.FC<MasterDeckProps> = ({
  settings,
  activeVoices,
  bridgeStatus,
  hardwareStatus,
  pttHolding,
  onUpdateSettings,
  onStopAll,
  onOpenDesktopModal,
}) => {
  const [level, setLevel] = useState(0);
  const activeCount = activeVoices.length;

  useEffect(() => {
    if (activeCount === 0) {
      setLevel(0);
      return;
    }

    let rafId = 0;
    const loop = () => {
      setLevel(audioEngine.getMasterLevel());
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => cancelAnimationFrame(rafId);
  }, [activeCount]);

  const hotkeyModeShort =
    bridgeStatus.mode === 'tauri'
      ? 'OS Hotkeys'
      : bridgeStatus.mode === 'companion'
      ? 'Companion'
      : 'Audio & MIDI';

  const hasHardwareConnected =
    hardwareStatus.streamDeckConnected || hardwareStatus.midiInputs.length > 0;

  return (
    <footer
      className="h-14 shrink-0 border-t px-4 lg:px-6 flex items-center justify-between gap-4"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Left: Stop All + Playback Mode Segmented Control */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onStopAll}
          disabled={activeCount === 0}
          className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-45"
          style={{
            backgroundColor: activeCount > 0 ? 'var(--accent-danger-soft)' : 'var(--bg-elevated)',
            borderColor: activeCount > 0 ? 'var(--accent-danger)' : 'var(--border-subtle)',
            color: activeCount > 0 ? 'var(--accent-danger)' : 'var(--text-secondary)',
          }}
        >
          <Square className="w-3 h-3 fill-current" />
          <span>Stop All</span>
          <span className="font-mono text-[10px] opacity-80">
            {formatHotkeyDisplay(settings.stopAllHotkey)}
          </span>
        </button>

        <div
          className="hidden sm:flex items-center p-0.5 rounded-lg border"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
          role="group"
          aria-label="Playback voice mode"
        >
          <button
            type="button"
            onClick={() => onUpdateSettings({ playbackMode: 'overlap' })}
            className="h-7 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap"
            style={{
              backgroundColor:
                settings.playbackMode === 'overlap' ? 'var(--bg-elevated)' : 'transparent',
              color:
                settings.playbackMode === 'overlap'
                  ? 'var(--text-primary)'
                  : 'var(--text-muted)',
            }}
          >
            Overlap
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ playbackMode: 'single' })}
            className="h-7 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap"
            style={{
              backgroundColor:
                settings.playbackMode === 'single' ? 'var(--bg-elevated)' : 'transparent',
              color:
                settings.playbackMode === 'single'
                  ? 'var(--text-primary)'
                  : 'var(--text-muted)',
            }}
          >
            Single Voice
          </button>
        </div>

        {/* Quiet Auto-PTT live state button when enabled */}
        {settings.autoPttEnabled && (
          <button
            type="button"
            onClick={onOpenDesktopModal}
            className="hidden xl:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-mono whitespace-nowrap transition-colors"
            style={{
              backgroundColor: pttHolding ? 'var(--accent-playing-soft)' : 'transparent',
              borderColor: pttHolding ? 'var(--accent-playing)' : 'var(--border-subtle)',
              color: pttHolding ? 'var(--accent-playing)' : 'var(--text-muted)',
            }}
            title="Auto Push-to-Talk injection settings"
          >
            <Mic className="w-3 h-3" />
            <span>{pttHolding ? `PTT Holding ${settings.pttKey}` : `PTT ${settings.pttKey}`}</span>
          </button>
        )}
      </div>

      {/* Center: Live Master Level Bar */}
      <div className="hidden md:flex items-center gap-3 flex-1 max-w-xs">
        <span
          className="text-[11px] font-mono tabular-nums whitespace-nowrap"
          style={{ color: 'var(--text-muted)' }}
        >
          {activeCount > 0 ? `${activeCount} playing` : 'Ready'}
        </span>
        <div
          className="flex-1 h-1.5 rounded-full overflow-hidden"
          style={{ backgroundColor: 'var(--bg-elevated)' }}
          aria-hidden="true"
        >
          <div
            className="h-full origin-left transition-transform duration-75"
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, level))})`,
              backgroundColor: level > 0.85 ? 'var(--accent-warn)' : 'var(--accent-playing)',
            }}
          />
        </div>
      </div>

      {/* Right: Master Volume + Audio/Hardware Setup Button */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ muted: !settings.muted })}
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: settings.muted ? 'var(--accent-danger)' : 'var(--text-secondary)' }}
            aria-label={settings.muted ? 'Unmute master output' : 'Mute master output'}
            title={settings.muted ? 'Unmute' : 'Mute'}
          >
            {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={settings.muted ? 0 : settings.masterVolume}
            onChange={(e) =>
              onUpdateSettings({
                masterVolume: parseFloat(e.target.value),
                muted: false,
              })
            }
            aria-label="Master volume"
            className="studio-slider w-24 sm:w-28"
          />

          <span
            className="w-9 text-right text-xs font-mono tabular-nums shrink-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            {settings.muted ? '0%' : `${Math.round(settings.masterVolume * 100)}%`}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenDesktopModal}
          className="h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
          style={{
            borderColor: hasHardwareConnected ? 'var(--accent-primary)' : 'var(--border-subtle)',
            color: hasHardwareConnected ? 'var(--accent-primary)' : 'var(--text-secondary)',
          }}
          title="Audio routing, Auto-PTT, MIDI & Stream Deck"
        >
          {hasHardwareConnected ? (
            <Usb className="w-3.5 h-3.5" />
          ) : (
            <Radio className="w-3.5 h-3.5" />
          )}
          <span className="hidden lg:inline">
            {hasHardwareConnected ? 'Hardware Ready' : hotkeyModeShort}
          </span>
        </button>
      </div>
    </footer>
  );
};
