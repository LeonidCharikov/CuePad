import React, { useEffect, useRef } from 'react';
import { Mic, MicOff, Radio, Sliders, Square, Usb, Volume2, VolumeX } from 'lucide-react';
import type {
  ActiveVoiceProgress,
  AppSettings,
  GlobalHotkeyBridgeStatus,
  HardwareDeviceSummary,
  MicPassthroughStatus,
} from '../types/soundpad';
import { formatHotkeyDisplay } from '../utils/audioMath';
import { audioEngine } from '../services/audioEngine';
import { useI18n } from '../i18n/I18nContext';

interface MasterDeckProps {
  settings: AppSettings;
  activeVoices: ActiveVoiceProgress[];
  bridgeStatus: GlobalHotkeyBridgeStatus;
  hardwareStatus: HardwareDeviceSummary;
  micStatus: MicPassthroughStatus;
  pttHolding: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onStopAll: () => void;
  onOpenFxModal: () => void;
  onOpenDesktopModal: () => void;
}

export const MasterDeck: React.FC<MasterDeckProps> = ({
  settings,
  activeVoices,
  bridgeStatus,
  hardwareStatus,
  micStatus,
  pttHolding,
  onUpdateSettings,
  onStopAll,
  onOpenFxModal,
  onOpenDesktopModal,
}) => {
  const { t } = useI18n();
  const meterBarRef = useRef<HTMLDivElement | null>(null);
  const activeCount = activeVoices.length;

  useEffect(() => {
    const bar = meterBarRef.current;
    if (activeCount === 0) {
      if (bar) {
        bar.style.transform = 'scaleX(0)';
        bar.style.backgroundColor = 'var(--accent-playing)';
      }
      return;
    }

    let rafId = 0;
    const loop = () => {
      const level = audioEngine.getMasterLevel();
      const el = meterBarRef.current;
      if (el) {
        el.style.transform = `scaleX(${Math.max(0, Math.min(1, level))})`;
        el.style.backgroundColor =
          level > 0.85 ? 'var(--accent-warn)' : 'var(--accent-playing)';
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => cancelAnimationFrame(rafId);
  }, [activeCount]);

  const hotkeyModeShort =
    bridgeStatus.mode === 'tauri'
      ? t('deck.osHotkeys')
      : bridgeStatus.mode === 'companion'
      ? t('deck.companion')
      : t('deck.audioMidi');

  const hasHardwareConnected =
    hardwareStatus.streamDeckConnected || hardwareStatus.midiInputs.length > 0;

  const hasActiveFx =
    settings.micFxPreset !== 'off' ||
    settings.soundFxPreset !== 'off' ||
    settings.autoDuckingEnabled;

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
          <span>{t('deck.stopAll')}</span>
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
          aria-label={t('deck.voiceModeAria')}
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
            {t('deck.overlap')}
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
            {t('deck.singleVoice')}
          </button>
        </div>

        {/* Quick Live FX Rack Toggle Button */}
        <button
          type="button"
          onClick={onOpenFxModal}
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            backgroundColor: hasActiveFx ? 'var(--accent-soft)' : 'transparent',
            borderColor: hasActiveFx ? 'var(--accent-primary)' : 'var(--border-subtle)',
            color: hasActiveFx ? 'var(--accent-primary)' : 'var(--text-secondary)',
          }}
          title={t('deck.fxTooltip')}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>{t('deck.fxBtn')}</span>
        </button>

        {/* Quick Mic Passthrough Live Toggle when routed to virtual cable or active */}
        {(settings.micPassthroughEnabled || settings.outputDeviceId !== 'default') && (
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ micPassthroughEnabled: !settings.micPassthroughEnabled })
            }
            className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors"
            style={{
              backgroundColor: micStatus.active ? 'var(--accent-playing-soft)' : 'transparent',
              borderColor: micStatus.active ? 'var(--accent-playing)' : 'var(--border-subtle)',
              color: micStatus.active ? 'var(--accent-playing)' : 'var(--text-muted)',
            }}
            title={t('deck.micMixTooltip')}
          >
            {micStatus.active ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            <span>{micStatus.active ? t('deck.micLive') : t('deck.micMixOff')}</span>
          </button>
        )}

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
            title={t('deck.pttTooltip')}
          >
            <Mic className="w-3 h-3" />
            <span>
              {pttHolding
                ? t('deck.pttHolding', { key: settings.pttKey })
                : t('deck.pttIdle', { key: settings.pttKey })}
            </span>
          </button>
        )}
      </div>

      {/* Center: Live Master Level Bar */}
      <div className="hidden md:flex items-center gap-3 flex-1 max-w-xs">
        <span
          className="text-[11px] font-mono tabular-nums whitespace-nowrap"
          style={{ color: 'var(--text-muted)' }}
        >
          {activeCount > 0 ? t('deck.playingCount', { count: activeCount }) : t('common.ready')}
        </span>
        <div
          className="flex-1 h-1.5 rounded-full overflow-hidden"
          style={{ backgroundColor: 'var(--bg-elevated)' }}
          aria-hidden="true"
        >
          <div
            ref={meterBarRef}
            className="h-full origin-left will-change-transform"
            style={{
              transform: 'scaleX(0)',
              backgroundColor: 'var(--accent-playing)',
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
            aria-label={settings.muted ? t('deck.unmute') : t('deck.mute')}
            title={settings.muted ? t('deck.unmute') : t('deck.mute')}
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
            aria-label={t('deck.masterVolume')}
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
          title={t('deck.setupTooltip')}
        >
          {hasHardwareConnected ? (
            <Usb className="w-3.5 h-3.5" />
          ) : (
            <Radio className="w-3.5 h-3.5" />
          )}
          <span className="hidden lg:inline">
            {hasHardwareConnected ? t('deck.hardwareReady') : hotkeyModeShort}
          </span>
        </button>
      </div>
    </footer>
  );
};
