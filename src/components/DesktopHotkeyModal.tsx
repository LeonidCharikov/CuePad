import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Contrast,
  Download,
  Gauge,
  Headphones,
  Image as ImageIcon,
  Keyboard,
  Mic,
  Moon,
  Palette,
  Play,
  Radio,
  RefreshCw,
  Scissors,
  Star,
  Sun,
  Terminal,
  Usb,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  AudioInputDevice,
  AudioOutputDevice,
  GlobalHotkeyBridgeStatus,
  HardwareDeviceSummary,
  MicPassthroughStatus,
  PadVisualStyle,
  ThemeMode,
} from '../types/soundpad';
import { formatHotkeyDisplay, keyboardEventToAccelerator } from '../utils/audioMath';
import {
  audioEngine,
  isVirtualCableInputLabel,
  isVirtualCableOutputLabel,
} from '../services/audioEngine';
import { globalHotkeyBridge } from '../services/globalHotkeyService';
import { hardwareInputService } from '../services/hardwareInputService';
import { updaterService, type UpdaterState } from '../services/updaterService';
import { useI18n } from '../i18n/I18nContext';

export type DesktopModalTab = 'appearance' | 'audio' | 'hotkeys' | 'hardware' | 'updates';

interface DesktopHotkeyModalProps {
  settings: AppSettings;
  bridgeStatus: GlobalHotkeyBridgeStatus;
  hardwareStatus: HardwareDeviceSummary;
  updaterState: UpdaterState;
  micStatus: MicPassthroughStatus;
  initialTab?: DesktopModalTab;
  soundCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onBatchNormalizeLufs: (targetLufs: number) => Promise<number>;
  onClose: () => void;
}

export const DesktopHotkeyModal: React.FC<DesktopHotkeyModalProps> = ({
  settings,
  bridgeStatus,
  hardwareStatus,
  updaterState,
  micStatus,
  initialTab = 'appearance',
  soundCount,
  onUpdateSettings,
  onBatchNormalizeLufs,
  onClose,
}) => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<DesktopModalTab>(initialTab);
  const [devices, setDevices] = useState<AudioOutputDevice[]>([
    { deviceId: 'default', label: t('settings.defaultOutput') },
  ]);
  const [inputDevices, setInputDevices] = useState<AudioInputDevice[]>([
    { deviceId: 'default', label: t('settings.defaultMic') },
  ]);
  const [recordingKeyFor, setRecordingKeyFor] = useState<'stop' | 'ptt' | null>(null);
  const [wsUrl, setWsUrl] = useState(settings.companionWsUrl);
  const [hardwareNotice, setHardwareNotice] = useState<string | null>(null);
  const [autoSetupNotice, setAutoSetupNotice] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const micMeterRef = useRef<HTMLDivElement | null>(null);

  const supportsRouting = audioEngine.supportsOutputRouting();

  const refreshDevices = async (unlockLabels = false) => {
    if (unlockLabels) {
      await audioEngine.unlockDeviceLabels();
    }
    const [outList, inList] = await Promise.all([
      audioEngine.listOutputDevices(),
      audioEngine.listInputDevices(),
    ]);
    setDevices(outList);
    setInputDevices(inList);
  };

  useEffect(() => {
    void refreshDevices(false);
  }, []);

  // Live ref-driven Mic VU meter inside Audio tab (zero React re-renders)
  useEffect(() => {
    const bar = micMeterRef.current;
    if (activeTab !== 'audio' || !micStatus.active) {
      if (bar) bar.style.transform = 'scaleX(0)';
      return;
    }
    let rafId = 0;
    const loop = () => {
      const level = audioEngine.getMicLevel();
      const el = micMeterRef.current;
      if (el) {
        el.style.transform = `scaleX(${Math.max(0, Math.min(1, level))})`;
        el.style.backgroundColor =
          level > 0.85 ? 'var(--accent-warn)' : 'var(--accent-playing)';
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [activeTab, micStatus.active]);

  const detectedCableOutput = useMemo(
    () => devices.find((d) => isVirtualCableOutputLabel(d.label)) ?? null,
    [devices]
  );

  const selectedOutputDevice = useMemo(
    () => devices.find((d) => d.deviceId === settings.outputDeviceId) ?? null,
    [devices, settings.outputDeviceId]
  );

  const selectedInputDevice = useMemo(
    () => inputDevices.find((d) => d.deviceId === settings.micInputDeviceId) ?? null,
    [inputDevices, settings.micInputDeviceId]
  );

  const labelsHidden = useMemo(
    () =>
      devices.length > 0 &&
      devices.every(
        (d) => d.label === 'System Default Output' || /^Audio Output \d+$/.test(d.label)
      ),
    [devices]
  );

  const outputIsVirtualCable = Boolean(
    selectedOutputDevice && isVirtualCableOutputLabel(selectedOutputDevice.label)
  );

  const inputIsVirtualLoopback = Boolean(
    selectedInputDevice && isVirtualCableInputLabel(selectedInputDevice.label)
  );

  const handleOneClickDiscordSetup = async () => {
    setAutoSetupNotice(null);
    await audioEngine.unlockDeviceLabels();
    const [outList, inList] = await Promise.all([
      audioEngine.listOutputDevices(),
      audioEngine.listInputDevices(),
    ]);
    setDevices(outList);
    setInputDevices(inList);

    const cable = outList.find((d) => isVirtualCableOutputLabel(d.label));
    if (!cable) return;

    const physicalMic =
      inList.find(
        (d) =>
          d.deviceId !== 'default' &&
          d.deviceId !== 'communications' &&
          !isVirtualCableInputLabel(d.label)
      ) ??
      inList.find((d) => !isVirtualCableInputLabel(d.label)) ??
      { deviceId: 'default', label: t('settings.defaultMic') };

    const headphoneMonitor =
      outList.find(
        (d) => d.deviceId === 'default' && !isVirtualCableOutputLabel(d.label)
      ) ??
      outList.find((d) => !isVirtualCableOutputLabel(d.label)) ??
      { deviceId: 'default', label: t('settings.defaultOutput') };

    onUpdateSettings({
      outputDeviceId: cable.deviceId,
      enableMonitor: true,
      monitorDeviceId: headphoneMonitor.deviceId,
      micPassthroughEnabled: true,
      micInputDeviceId: physicalMic.deviceId,
    });

    setAutoSetupNotice(t('settings.autoSetupDone', { cable: cable.label }));
  };

  useEffect(() => {
    if (!recordingKeyFor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const acc = keyboardEventToAccelerator(e);
      if (!acc) return;
      if (recordingKeyFor === 'stop') {
        onUpdateSettings({ stopAllHotkey: acc });
      } else {
        onUpdateSettings({ pttKey: acc });
      }
      setRecordingKeyFor(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingKeyFor, onUpdateSettings]);

  const modeLabel =
    bridgeStatus.mode === 'tauri'
      ? t('settings.modeTauri')
      : bridgeStatus.mode === 'companion'
      ? t('settings.modeCompanion')
      : t('settings.modeBrowser');

  const handleConnectMidi = async () => {
    setHardwareNotice(null);
    const res = await hardwareInputService.connectMidi();
    setHardwareNotice(res.ok ? t('settings.midiConnected') : res.error ?? t('settings.midiFail'));
  };

  const handleConnectStreamDeck = async () => {
    setHardwareNotice(null);
    const res = await hardwareInputService.connectStreamDeck();
    setHardwareNotice(
      res.ok ? t('settings.streamDeckConnected') : res.error ?? t('settings.streamDeckFail')
    );
  };

  const handleRunBatchLufs = async () => {
    setBatchBusy(true);
    setBatchNotice(null);
    try {
      const updatedCount = await onBatchNormalizeLufs(settings.targetLufs);
      setBatchNotice(
        t('settings.matchedNotice', { count: updatedCount, target: settings.targetLufs })
      );
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.title')}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-3.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-sm font-semibold">{t('settings.title')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)]"
            aria-label={t('settings.close')}
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
          </button>
        </div>

        {/* Segmented Tab Bar */}
        <div
          className="px-5 py-2.5 border-b flex items-center gap-1 overflow-x-auto"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {(
            [
              { id: 'appearance', label: t('settings.tab.appearance') },
              { id: 'audio', label: t('settings.tab.audio') },
              { id: 'hotkeys', label: t('settings.tab.hotkeys') },
              { id: 'hardware', label: t('settings.tab.hardware') },
              { id: 'updates', label: t('settings.tab.updates') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap"
              style={{
                backgroundColor:
                  activeTab === tab.id ? 'var(--bg-elevated)' : 'transparent',
                color:
                  activeTab === tab.id ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Viewport */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {activeTab === 'appearance' && (
            <>
              <section className="space-y-3.5">
                <div>
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                    {t('settings.appearanceHeading')}
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.appearanceDesc')}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        id: 'waveform' as PadVisualStyle,
                        title: t('settings.style.waveform.title'),
                        desc: t('settings.style.waveform.desc'),
                      },
                      {
                        id: 'cover-controls' as PadVisualStyle,
                        title: t('settings.style.coverControls.title'),
                        desc: t('settings.style.coverControls.desc'),
                      },
                      {
                        id: 'cover-hover' as PadVisualStyle,
                        title: t('settings.style.coverHover.title'),
                        desc: t('settings.style.coverHover.desc'),
                      },
                    ] as const
                  ).map((option) => {
                    const selected = settings.padVisualStyle === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => onUpdateSettings({ padVisualStyle: option.id })}
                        className="text-left rounded-xl border p-3 flex flex-col gap-2.5 transition-colors"
                        style={{
                          backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                          borderColor: selected ? 'var(--accent-primary)' : 'var(--border-subtle)',
                        }}
                      >
                        {/* Live Schematic Mini-Preview */}
                        <div
                          className="w-full h-24 rounded-lg border overflow-hidden flex flex-col justify-between p-2"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          {option.id === 'waveform' && (
                            <>
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className="h-2 w-14 rounded-sm"
                                  style={{ backgroundColor: 'var(--text-muted)' }}
                                />
                                <span
                                  className="h-3.5 px-1 rounded text-[8px] font-mono flex items-center"
                                  style={{
                                    backgroundColor: 'var(--keycap-bg)',
                                    color: 'var(--text-muted)',
                                  }}
                                >
                                  F1
                                </span>
                              </div>
                              <div className="flex items-center justify-center gap-0.5 h-7 px-1 rounded" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                                {[35, 70, 50, 90, 60, 80, 40, 75, 45, 65, 30].map((h, i) => (
                                  <span
                                    key={i}
                                    className="w-1 rounded-full"
                                    style={{
                                      height: `${h}%`,
                                      backgroundColor: i < 5 ? 'var(--accent-primary)' : 'var(--wave-idle)',
                                    }}
                                  />
                                ))}
                              </div>
                              <div className="flex items-center justify-between" style={{ color: 'var(--text-muted)' }}>
                                <Play className="w-2.5 h-2.5 fill-current" />
                                <span className="h-1 flex-1 mx-2 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
                                <div className="flex items-center gap-1">
                                  <Star className="w-2.5 h-2.5" />
                                  <Scissors className="w-2.5 h-2.5" />
                                </div>
                              </div>
                            </>
                          )}

                          {option.id === 'cover-controls' && (
                            <>
                              <div
                                className="flex-1 rounded-md flex items-center justify-center relative overflow-hidden"
                                style={{ backgroundColor: 'var(--bg-elevated)' }}
                              >
                                <ImageIcon className="w-5 h-5 opacity-55" style={{ color: 'var(--accent-primary)' }} />
                                <span
                                  className="absolute bottom-1 left-1.5 h-1.5 w-12 rounded-sm"
                                  style={{ backgroundColor: 'var(--text-secondary)' }}
                                />
                              </div>
                              <div className="flex items-center justify-between pt-1.5" style={{ color: 'var(--text-muted)' }}>
                                <Play className="w-2.5 h-2.5 fill-current" />
                                <span className="h-1 flex-1 mx-1.5 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
                                <div className="flex items-center gap-1">
                                  <Star className="w-2.5 h-2.5" />
                                  <Scissors className="w-2.5 h-2.5" />
                                </div>
                              </div>
                            </>
                          )}

                          {option.id === 'cover-hover' && (
                            <div
                              className="w-full h-full rounded-md relative overflow-hidden flex items-center justify-center"
                              style={{ backgroundColor: 'var(--bg-elevated)' }}
                            >
                              <ImageIcon className="w-7 h-7 opacity-25" style={{ color: 'var(--text-muted)' }} />
                              <div
                                className="absolute inset-0 flex flex-col justify-between p-1.5"
                                style={{ backgroundColor: 'rgba(10,12,16,0.45)' }}
                              >
                                <div className="flex justify-end">
                                  <Star className="w-2.5 h-2.5 text-amber-400 fill-current" />
                                </div>
                                <div className="flex justify-center">
                                  <span className="w-6 h-6 rounded-full bg-white text-black flex items-center justify-center">
                                    <Play className="w-3 h-3 fill-current ml-0.5" />
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-white/80">
                                  <span className="h-1 w-10 rounded-full bg-white/50" />
                                  <Scissors className="w-2.5 h-2.5" />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold">{option.title}</span>
                            {selected && (
                              <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                            )}
                          </div>
                          <p className="text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                            {option.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('settings.tipImages')}
                </p>
              </section>

              <hr style={{ borderColor: 'var(--border-subtle)' }} />

              <section className="space-y-3">
                <div>
                  <h3 className="text-xs font-semibold">{t('settings.themeHeading')}</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.themeDesc')}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'dark' as ThemeMode, label: t('header.theme.dark'), Icon: Moon },
                      { id: 'oled' as ThemeMode, label: t('header.theme.oled'), Icon: Contrast },
                      { id: 'light' as ThemeMode, label: t('header.theme.light'), Icon: Sun },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = settings.theme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdateSettings({ theme: id })}
                        className="h-9 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                          color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                        }}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {activeTab === 'audio' && (
            <>
              {/* Audio Output Routing */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                      {t('settings.audioHeading')}
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.audioDesc')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {labelsHidden && (
                      <button
                        type="button"
                        onClick={() => void refreshDevices(true)}
                        className="h-7 px-2.5 rounded-md border text-xs flex items-center gap-1.5 hover:bg-[var(--bg-hover)] whitespace-nowrap"
                        style={{
                          borderColor: 'var(--accent-primary)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        {t('settings.unlockDevices')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void refreshDevices(false)}
                      className="h-7 px-2.5 rounded-md border text-xs flex items-center gap-1.5 hover:bg-[var(--bg-hover)] whitespace-nowrap"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                    >
                      <RefreshCw className="w-3 h-3" />
                      {t('common.refresh')}
                    </button>
                  </div>
                </div>

                {!supportsRouting && (
                  <p className="text-xs" style={{ color: 'var(--accent-warn)' }}>
                    {t('settings.routingUnsupported')}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.primaryOutput')}
                    </label>
                    <select
                      value={settings.outputDeviceId}
                      onChange={(e) => onUpdateSettings({ outputDeviceId: e.target.value })}
                      disabled={!supportsRouting}
                      className="w-full h-9 px-2.5 text-xs rounded-lg border outline-none disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {devices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-medium flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                        <Headphones className="w-3 h-3" />
                        {t('settings.localMonitor')}
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.enableMonitor}
                          onChange={(e) => onUpdateSettings({ enableMonitor: e.target.checked })}
                          disabled={!supportsRouting}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span>{t('common.enable')}</span>
                      </label>
                    </div>
                    <select
                      value={settings.monitorDeviceId}
                      onChange={(e) => onUpdateSettings({ monitorDeviceId: e.target.value })}
                      disabled={!supportsRouting || !settings.enableMonitor}
                      className="w-full h-9 px-2.5 text-xs rounded-lg border outline-none disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {devices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              <hr style={{ borderColor: 'var(--border-subtle)' }} />

              {/* Built-in Discord & Game Voice Chat Mixer (Mic Passthrough) */}
              <section className="space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                      {t('settings.micMixerHeading')}
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.micMixerDesc')}
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={settings.micPassthroughEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        onUpdateSettings({ micPassthroughEnabled: checked });
                        if (checked) {
                          void refreshDevices(false);
                        }
                      }}
                      className="accent-[var(--accent-primary)] w-4 h-4"
                    />
                    <span>{t('common.enabled')}</span>
                  </label>
                </div>

                {/* VB-Cable Detection & 1-Click Auto-Setup Banner */}
                <div
                  className="p-3.5 rounded-lg border space-y-2.5 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: detectedCableOutput
                      ? 'var(--accent-playing)'
                      : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="font-medium flex items-center gap-1.5"
                      style={{
                        color: detectedCableOutput
                          ? 'var(--accent-playing)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {detectedCableOutput ? (
                        <Check className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertTriangle
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--accent-warn)' }}
                        />
                      )}
                      <span>
                        {detectedCableOutput
                          ? t('settings.cableDetected', { name: detectedCableOutput.label })
                          : t('settings.cableMissing')}
                      </span>
                    </span>

                    {detectedCableOutput && (
                      <button
                        type="button"
                        onClick={() => void handleOneClickDiscordSetup()}
                        className="h-7 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                        style={{
                          backgroundColor: 'var(--accent-primary)',
                          color: 'var(--accent-primary-fg)',
                        }}
                      >
                        <Wand2 className="w-3 h-3" />
                        {t('settings.autoSetupBtn')}
                      </button>
                    )}
                  </div>

                  {!detectedCableOutput && (
                    <div
                      className="space-y-1 text-[11px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <p>{t('settings.cableGuideStep1')}</p>
                      <p>{t('settings.cableGuideStep2')}</p>
                      <p>{t('settings.cableGuideStep3')}</p>
                    </div>
                  )}

                  {autoSetupNotice && (
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--accent-playing)' }}>
                      {autoSetupNotice}
                    </p>
                  )}
                </div>

                {/* Real Microphone Picker & Gain Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      className="block text-[11px] font-medium mb-1"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('settings.micInputLabel')}
                    </label>
                    <select
                      value={settings.micInputDeviceId}
                      onChange={(e) => onUpdateSettings({ micInputDeviceId: e.target.value })}
                      disabled={!settings.micPassthroughEnabled}
                      className="w-full h-9 px-2.5 text-xs rounded-lg border outline-none disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {inputDevices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                        {t('settings.micGainLabel')}
                      </span>
                      <span className="font-mono tabular-nums">
                        {Math.round(settings.micVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      disabled={!settings.micPassthroughEnabled}
                      value={settings.micVolume}
                      onChange={(e) =>
                        onUpdateSettings({ micVolume: parseFloat(e.target.value) })
                      }
                      className="studio-slider w-full mt-2 disabled:opacity-45"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label
                    className="flex items-center gap-2 text-xs cursor-pointer select-none"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <input
                      type="checkbox"
                      disabled={!settings.micPassthroughEnabled}
                      checked={settings.micNoiseSuppression}
                      onChange={(e) =>
                        onUpdateSettings({ micNoiseSuppression: e.target.checked })
                      }
                      className="accent-[var(--accent-primary)]"
                    />
                    <span>{t('settings.micNoiseCancel')}</span>
                  </label>

                  {/* Live Mic VU Meter */}
                  {settings.micPassthroughEnabled && (
                    <div className="flex items-center gap-2 min-w-[160px] flex-1 max-w-[220px]">
                      <span
                        className="text-[11px] whitespace-nowrap"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t('settings.micLevelLabel')}
                      </span>
                      <div
                        className="flex-1 h-1.5 rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--bg-elevated)' }}
                      >
                        <div
                          ref={micMeterRef}
                          className="h-full origin-left will-change-transform"
                          style={{
                            transform: 'scaleX(0)',
                            backgroundColor: 'var(--accent-playing)',
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Feedback / Loopback Safety Warnings */}
                {settings.micPassthroughEnabled && inputIsVirtualLoopback && (
                  <p className="text-xs flex items-start gap-1.5" style={{ color: 'var(--accent-danger)' }}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{t('settings.micLoopWarning')}</span>
                  </p>
                )}

                {settings.micPassthroughEnabled && !outputIsVirtualCable && (
                  <p className="text-xs flex items-start gap-1.5" style={{ color: 'var(--accent-warn)' }}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{t('settings.micEchoWarning')}</span>
                  </p>
                )}

                {micStatus.error && (
                  <p className="text-xs" style={{ color: 'var(--accent-danger)' }}>
                    {micStatus.error}
                  </p>
                )}

                {micStatus.active && outputIsVirtualCable && !inputIsVirtualLoopback && (
                  <p className="text-xs flex items-center gap-1.5" style={{ color: 'var(--accent-playing)' }}>
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('settings.micActiveNote')}</span>
                  </p>
                )}

                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t('settings.discordHint')}
                </p>
              </section>

              <hr style={{ borderColor: 'var(--border-subtle)' }} />

              {/* Perceptual Loudness Normalization (ITU-R BS.1770-4 LUFS) */}
              <section className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold flex items-center gap-1.5">
                      <Gauge className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                      {t('settings.lufsHeading')}
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.lufsDesc')}
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={settings.autoNormalizeLoudness}
                      onChange={(e) =>
                        onUpdateSettings({ autoNormalizeLoudness: e.target.checked })
                      }
                      className="accent-[var(--accent-primary)] w-4 h-4"
                    />
                    <span>{t('common.enabled')}</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.targetLufs')}
                    </label>
                    <select
                      value={settings.targetLufs}
                      onChange={(e) => onUpdateSettings({ targetLufs: Number(e.target.value) })}
                      className="h-9 px-3 text-xs font-mono rounded-lg border outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value={-12}>{t('settings.lufs12')}</option>
                      <option value={-14}>{t('settings.lufs14')}</option>
                      <option value={-16}>{t('settings.lufs16')}</option>
                      <option value={-18}>{t('settings.lufs18')}</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={batchBusy || soundCount === 0}
                    onClick={() => void handleRunBatchLufs()}
                    className="h-9 px-4 rounded-lg text-xs font-medium transition-colors disabled:opacity-45 whitespace-nowrap"
                    style={{
                      backgroundColor: 'var(--accent-primary)',
                      color: 'var(--accent-primary-fg)',
                    }}
                  >
                    {batchBusy
                      ? t('settings.analyzing')
                      : t('settings.autoLevelAll', {
                          count: soundCount,
                          target: settings.targetLufs,
                        })}
                  </button>
                </div>

                {batchNotice && (
                  <p className="text-xs flex items-center gap-1.5" style={{ color: 'var(--accent-playing)' }}>
                    <Check className="w-3.5 h-3.5" />
                    {batchNotice}
                  </p>
                )}
              </section>
            </>
          )}

          {activeTab === 'hotkeys' && (
            <>
              {/* Auto-PTT Injection */}
              <section className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                      {t('settings.pttHeading')}
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.pttDesc')}
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={settings.autoPttEnabled}
                      onChange={(e) => onUpdateSettings({ autoPttEnabled: e.target.checked })}
                      className="accent-[var(--accent-primary)] w-4 h-4"
                    />
                    <span>{t('common.enabled')}</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.pttKey')}
                    </label>
                    <button
                      type="button"
                      disabled={!settings.autoPttEnabled}
                      onClick={() =>
                        setRecordingKeyFor((prev) => (prev === 'ptt' ? null : 'ptt'))
                      }
                      className="w-full h-9 px-3 rounded-lg border text-xs font-mono flex items-center justify-between disabled:opacity-45"
                      style={{
                        backgroundColor:
                          recordingKeyFor === 'ptt' ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                        borderColor:
                          recordingKeyFor === 'ptt'
                            ? 'var(--accent-primary)'
                            : 'var(--border-subtle)',
                        color:
                          recordingKeyFor === 'ptt'
                            ? 'var(--accent-primary)'
                            : 'var(--text-primary)',
                      }}
                    >
                      <span>
                        {recordingKeyFor === 'ptt'
                          ? t('settings.pressPttKey')
                          : formatHotkeyDisplay(settings.pttKey)}
                      </span>
                      <Keyboard className="w-3.5 h-3.5 opacity-75" />
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1.5">
                      <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                        {t('settings.releaseTail')}
                      </span>
                      <span className="font-mono tabular-nums">
                        {settings.pttReleaseDelayMs} ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={600}
                      step={20}
                      disabled={!settings.autoPttEnabled}
                      value={settings.pttReleaseDelayMs}
                      onChange={(e) =>
                        onUpdateSettings({ pttReleaseDelayMs: Number(e.target.value) })
                      }
                      className="studio-slider w-full mt-2 disabled:opacity-45"
                    />
                  </div>
                </div>
              </section>

              <hr style={{ borderColor: 'var(--border-subtle)' }} />

              {/* Stop-All Hotkey */}
              <section className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <Keyboard className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                    {t('settings.stopAllHeading')}
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.stopAllDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRecordingKeyFor((prev) => (prev === 'stop' ? null : 'stop'))}
                  className="h-9 px-3.5 rounded-lg border text-xs font-mono whitespace-nowrap"
                  style={{
                    backgroundColor:
                      recordingKeyFor === 'stop' ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    borderColor:
                      recordingKeyFor === 'stop' ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    color:
                      recordingKeyFor === 'stop' ? 'var(--accent-primary)' : 'var(--text-primary)',
                  }}
                >
                  {recordingKeyFor === 'stop'
                    ? t('common.pressKey')
                    : formatHotkeyDisplay(settings.stopAllHotkey)}
                </button>
              </section>

              <hr style={{ borderColor: 'var(--border-subtle)' }} />

              {/* OS-Wide Bridge */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                    {t('settings.bridgeHeading')}
                  </h3>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.runtimeLabel')}{' '}
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {modeLabel}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono tabular-nums">
                      {t('settings.bindingsSynced', { count: bridgeStatus.registeredCount })}
                    </span>
                  </p>
                </div>

                {bridgeStatus.error && (
                  <p className="text-xs" style={{ color: 'var(--accent-warn)' }}>
                    {bridgeStatus.error}
                  </p>
                )}

                {bridgeStatus.mode !== 'tauri' && (
                  <div
                    className="p-3.5 rounded-lg border space-y-2.5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.bridgeInfo')}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={wsUrl}
                        onChange={(e) => setWsUrl(e.target.value)}
                        placeholder="ws://127.0.0.1:41905"
                        className="flex-1 min-w-[200px] h-8 px-2.5 font-mono text-xs rounded-md border outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      {bridgeStatus.mode === 'companion' ? (
                        <button
                          type="button"
                          onClick={() => globalHotkeyBridge.disconnectCompanion()}
                          className="h-8 px-3 rounded-md border text-xs font-medium whitespace-nowrap"
                          style={{
                            borderColor: 'var(--accent-danger)',
                            color: 'var(--accent-danger)',
                          }}
                        >
                          {t('common.disconnect')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSettings({ companionWsUrl: wsUrl });
                            globalHotkeyBridge.connectCompanion(wsUrl);
                          }}
                          className="h-8 px-3 rounded-md text-xs font-medium whitespace-nowrap"
                          style={{
                            backgroundColor: 'var(--accent-primary)',
                            color: 'var(--accent-primary-fg)',
                          }}
                        >
                          {t('settings.connectCompanion')}
                        </button>
                      )}
                    </div>

                    <div className="text-[11px] font-mono pt-1" style={{ color: 'var(--text-muted)' }}>
                      {t('settings.desktopBuild')}{' '}
                      <span style={{ color: 'var(--text-secondary)' }}>npx tauri build</span>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === 'hardware' && (
            <>
              {/* WebMIDI Controllers */}
              <section className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold flex items-center gap-1.5">
                      <Usb className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                      {t('settings.midiHeading')}
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.midiDesc')}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!hardwareStatus.midiSupported}
                    onClick={() => void handleConnectMidi()}
                    className="h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap disabled:opacity-45"
                    style={{
                      backgroundColor: hardwareStatus.midiEnabled
                        ? 'var(--bg-elevated)'
                        : 'var(--accent-primary)',
                      color: hardwareStatus.midiEnabled
                        ? 'var(--text-primary)'
                        : 'var(--accent-primary-fg)',
                    }}
                  >
                    {hardwareStatus.midiEnabled ? t('settings.rescanMidi') : t('settings.enableMidi')}
                  </button>
                </div>

                <div
                  className="p-3 rounded-lg border text-xs space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>{t('settings.detectedInputs')}</span>
                    <span className="font-mono tabular-nums">
                      {hardwareStatus.midiInputs.length > 0
                        ? hardwareStatus.midiInputs.join(', ')
                        : hardwareStatus.midiEnabled
                        ? t('settings.noneConnected')
                        : t('settings.notEnabled')}
                    </span>
                  </div>

                  <label className="flex items-center justify-between pt-1 cursor-pointer">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.midiLed')}
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.midiLedFeedback}
                      onChange={(e) => onUpdateSettings({ midiLedFeedback: e.target.checked })}
                      className="accent-[var(--accent-primary)]"
                    />
                  </label>
                </div>
              </section>

              <hr style={{ borderColor: 'var(--border-subtle)' }} />

              {/* Elgato Stream Deck (WebHID) */}
              <section className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold flex items-center gap-1.5">
                      <Usb className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                      {t('settings.streamDeckHeading')}
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {t('settings.streamDeckDesc')}
                    </p>
                  </div>

                  {hardwareStatus.streamDeckConnected ? (
                    <button
                      type="button"
                      onClick={() => hardwareInputService.disconnectStreamDeck()}
                      className="h-8 px-3.5 rounded-lg border text-xs font-medium whitespace-nowrap"
                      style={{
                        borderColor: 'var(--accent-danger)',
                        color: 'var(--accent-danger)',
                      }}
                    >
                      {t('common.disconnect')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!hardwareStatus.hidSupported}
                      onClick={() => void handleConnectStreamDeck()}
                      className="h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap disabled:opacity-45"
                      style={{
                        backgroundColor: 'var(--accent-primary)',
                        color: 'var(--accent-primary-fg)',
                      }}
                    >
                      {t('settings.connectStreamDeck')}
                    </button>
                  )}
                </div>

                <div
                  className="p-3 rounded-lg border text-xs flex items-center justify-between"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <span style={{ color: 'var(--text-secondary)' }}>{t('settings.deviceStatus')}</span>
                  <span className="font-mono">
                    {hardwareStatus.streamDeckConnected
                      ? hardwareStatus.streamDeckName
                      : hardwareStatus.hidSupported
                      ? t('settings.notConnected')
                      : t('settings.webHidUnavailable')}
                  </span>
                </div>

                {hardwareStatus.lastEventLabel && (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t('settings.lastHardwareInput')}{' '}
                    <span className="font-mono" style={{ color: 'var(--text-primary)' }}>
                      {hardwareStatus.lastEventLabel}
                    </span>
                  </p>
                )}

                {hardwareNotice && (
                  <p className="text-xs" style={{ color: 'var(--accent-primary)' }}>
                    {hardwareNotice}
                  </p>
                )}
              </section>
            </>
          )}

          {activeTab === 'updates' && (
            <section className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                    {t('settings.updatesHeading')}
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {t('settings.updatesDesc')}
                  </p>
                </div>

                {updaterState.isDesktop && (
                  <button
                    type="button"
                    disabled={
                      updaterState.status === 'checking' || updaterState.status === 'downloading'
                    }
                    onClick={() => void updaterService.checkForUpdate(false)}
                    className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] disabled:opacity-45 whitespace-nowrap"
                    style={{
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${updaterState.status === 'checking' ? 'animate-spin' : ''}`}
                    />
                    {updaterState.status === 'checking'
                      ? t('settings.checking')
                      : t('settings.checkUpdates')}
                  </button>
                )}
              </div>

              <div
                className="p-3.5 rounded-lg border space-y-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-secondary)' }}>{t('settings.installedVersion')}</span>
                  <span className="font-mono tabular-nums font-medium">
                    v{updaterState.currentVersion}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-secondary)' }}>{t('settings.runtime')}</span>
                  <span className="font-mono">
                    {updaterState.isDesktop
                      ? t('settings.runtimeDesktop')
                      : t('settings.runtimeWeb')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-secondary)' }}>{t('settings.updateStatus')}</span>
                  <span
                    className="font-mono"
                    style={{
                      color:
                        updaterState.status === 'available'
                          ? 'var(--accent-primary)'
                          : updaterState.status === 'up-to-date'
                          ? 'var(--accent-playing)'
                          : updaterState.status === 'error'
                          ? 'var(--accent-danger)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {updaterState.status === 'available' && updaterState.availableUpdate
                      ? t('settings.statusAvailable', {
                          version: updaterState.availableUpdate.version,
                        })
                      : updaterState.status === 'downloading'
                      ? updaterState.progressPercent !== null
                        ? t('settings.statusDownloadingPct', {
                            percent: updaterState.progressPercent,
                          })
                        : t('settings.statusDownloading')
                      : updaterState.status === 'up-to-date'
                      ? t('settings.statusUpToDate')
                      : updaterState.status === 'checking'
                      ? t('settings.statusChecking')
                      : updaterState.status === 'web-only'
                      ? t('settings.statusWebOnly')
                      : updaterState.status === 'error'
                      ? t('settings.statusError')
                      : t('common.ready')}
                  </span>
                </div>
              </div>

              {updaterState.status === 'downloading' && (
                <div className="space-y-1.5">
                  <div
                    className="w-full h-2 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-elevated)' }}
                  >
                    <div
                      className="h-full transition-transform duration-150 origin-left"
                      style={{
                        transform: `scaleX(${Math.max(0.05, (updaterState.progressPercent ?? 10) / 100)})`,
                        backgroundColor: 'var(--accent-primary)',
                      }}
                    />
                  </div>
                  <p className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {t('settings.downloadingPkg')}
                  </p>
                </div>
              )}

              {updaterState.status === 'available' && updaterState.availableUpdate && (
                <div
                  className="p-3.5 rounded-lg border space-y-3"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-primary)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      CuePad v{updaterState.availableUpdate.version}
                    </span>
                    <button
                      type="button"
                      onClick={() => void updaterService.installUpdate()}
                      className="h-8 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                      style={{
                        backgroundColor: 'var(--accent-primary)',
                        color: 'var(--accent-primary-fg)',
                      }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      {t('settings.downloadRestart')}
                    </button>
                  </div>
                  {updaterState.availableUpdate.notes && (
                    <p
                      className="text-xs whitespace-pre-wrap leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {updaterState.availableUpdate.notes}
                    </p>
                  )}
                </div>
              )}

              {updaterState.error && (
                <p className="text-xs" style={{ color: 'var(--accent-danger)' }}>
                  {updaterState.error}
                </p>
              )}

              {!updaterState.isDesktop && (
                <div
                  className="p-3.5 rounded-lg border text-xs space-y-1.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <p>{t('settings.webUpdatesNote')}</p>
                </div>
              )}
            </section>
          )}
        </div>

        <div
          className="flex justify-end px-5 py-3 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg text-xs font-medium"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-fg)',
            }}
          >
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
};
