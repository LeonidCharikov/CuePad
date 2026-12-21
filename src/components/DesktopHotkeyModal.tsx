import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Gauge,
  Headphones,
  Keyboard,
  Mic,
  Radio,
  RefreshCw,
  Terminal,
  Usb,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  AudioOutputDevice,
  GlobalHotkeyBridgeStatus,
  HardwareDeviceSummary,
} from '../types/soundpad';
import { formatHotkeyDisplay, keyboardEventToAccelerator } from '../utils/audioMath';
import { audioEngine } from '../services/audioEngine';
import { globalHotkeyBridge } from '../services/globalHotkeyService';
import { hardwareInputService } from '../services/hardwareInputService';
import { updaterService, type UpdaterState } from '../services/updaterService';

export type DesktopModalTab = 'audio' | 'hotkeys' | 'hardware' | 'updates';

interface DesktopHotkeyModalProps {
  settings: AppSettings;
  bridgeStatus: GlobalHotkeyBridgeStatus;
  hardwareStatus: HardwareDeviceSummary;
  updaterState: UpdaterState;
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
  initialTab = 'audio',
  soundCount,
  onUpdateSettings,
  onBatchNormalizeLufs,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<DesktopModalTab>(initialTab);
  const [devices, setDevices] = useState<AudioOutputDevice[]>([
    { deviceId: 'default', label: 'System Default Output' },
  ]);
  const [recordingKeyFor, setRecordingKeyFor] = useState<'stop' | 'ptt' | null>(null);
  const [wsUrl, setWsUrl] = useState(settings.companionWsUrl);
  const [hardwareNotice, setHardwareNotice] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

  const supportsRouting = audioEngine.supportsOutputRouting();

  const refreshDevices = async () => {
    const list = await audioEngine.listOutputDevices();
    setDevices(list);
  };

  useEffect(() => {
    void refreshDevices();
  }, []);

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
      ? 'Native Desktop (OS-Wide Hotkeys & Auto-PTT Active)'
      : bridgeStatus.mode === 'companion'
      ? 'Local Companion Bridge Connected'
      : 'Browser Window Mode';

  const handleConnectMidi = async () => {
    setHardwareNotice(null);
    const res = await hardwareInputService.connectMidi();
    setHardwareNotice(
      res.ok ? 'WebMIDI connected. Press any MIDI pad in the Sound Editor to bind it.' : res.error ?? 'Failed to connect MIDI.'
    );
  };

  const handleConnectStreamDeck = async () => {
    setHardwareNotice(null);
    const res = await hardwareInputService.connectStreamDeck();
    setHardwareNotice(
      res.ok
        ? 'Elgato Stream Deck connected via WebHID. Open any sound to learn a button.'
        : res.error ?? 'Could not connect Stream Deck.'
    );
  };

  const handleRunBatchLufs = async () => {
    setBatchBusy(true);
    setBatchNotice(null);
    try {
      const updatedCount = await onBatchNormalizeLufs(settings.targetLufs);
      setBatchNotice(
        `Matched ${updatedCount} sound${updatedCount === 1 ? '' : 's'} to ${settings.targetLufs} LUFS.`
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
      aria-label="Audio Routing, Auto-PTT, and Hardware Controllers"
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
            <h2 className="text-sm font-semibold">Audio, Auto-PTT & Hardware Setup</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)]"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
          </button>
        </div>

        {/* Segmented Tab Bar */}
        <div
          className="px-5 py-2.5 border-b flex items-center gap-1"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {(
            [
              { id: 'audio', label: 'Audio & LUFS' },
              { id: 'hotkeys', label: 'Hotkeys & Auto-PTT' },
              { id: 'hardware', label: 'MIDI & Stream Deck' },
              { id: 'updates', label: 'Updates' },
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
          {activeTab === 'audio' && (
            <>
              {/* Audio Output Routing */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                      Audio Output Device (Virtual Cable / Game Mic)
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      Route CuePad into VB-Cable Input for voice chat while optionally monitoring on your headset.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshDevices()}
                    className="h-7 px-2.5 rounded-md border text-xs flex items-center gap-1.5 hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refresh
                  </button>
                </div>

                {!supportsRouting && (
                  <p className="text-xs" style={{ color: 'var(--accent-warn)' }}>
                    Per-device output routing requires Chromium/Edge or the native CuePad desktop build.
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Primary Output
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
                        Local Monitor Output
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.enableMonitor}
                          onChange={(e) => onUpdateSettings({ enableMonitor: e.target.checked })}
                          disabled={!supportsRouting}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span>Enable</span>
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

              {/* Perceptual Loudness Normalization (ITU-R BS.1770-4 LUFS) */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                    Perceptual Loudness Normalization (EBU R128 / LUFS)
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Uses K-weighted gated loudness measurement so quiet voice clips and loud sound effects play at consistent perceived volume.
                  </p>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Target Integrated Loudness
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
                      <option value={-12}>-12 LUFS (Punchy / Memes)</option>
                      <option value={-14}>-14 LUFS (Discord / Streaming Default)</option>
                      <option value={-16}>-16 LUFS (Voice / Podcast)</option>
                      <option value={-18}>-18 LUFS (Subtle / Broadcast)</option>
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
                      ? 'Analyzing Library...'
                      : `Auto-Level All (${soundCount}) to ${settings.targetLufs} LUFS`}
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
                      Auto-PTT (Push-to-Talk) Injection
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      Automatically holds your in-game or Discord Push-to-Talk key while any CuePad sound plays, then releases it after playback finishes.
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={settings.autoPttEnabled}
                      onChange={(e) => onUpdateSettings({ autoPttEnabled: e.target.checked })}
                      className="accent-[var(--accent-primary)] w-4 h-4"
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                      In-Game Push-to-Talk Key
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
                          ? 'Press PTT key...'
                          : formatHotkeyDisplay(settings.pttKey)}
                      </span>
                      <Keyboard className="w-3.5 h-3.5 opacity-75" />
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1.5">
                      <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Release Tail Delay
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
                    Stop All Sounds Hotkey
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Immediately silences all active voices and releases Auto-PTT.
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
                    ? 'Press key...'
                    : formatHotkeyDisplay(settings.stopAllHotkey)}
                </button>
              </section>

              <hr style={{ borderColor: 'var(--border-subtle)' }} />

              {/* OS-Wide Bridge */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                    In-Game System-Wide Bridge
                  </h3>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    Runtime:{' '}
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {modeLabel}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono tabular-nums">
                      {bridgeStatus.registeredCount} bindings synced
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
                      OS-level global hotkeys and native Auto-PTT keystrokes require either the included{' '}
                      <span className="font-mono" style={{ color: 'var(--text-primary)' }}>
                        src-tauri
                      </span>{' '}
                      desktop binary or a local Companion daemon:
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
                          Disconnect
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
                          Connect Companion
                        </button>
                      )}
                    </div>

                    <div className="text-[11px] font-mono pt-1" style={{ color: 'var(--text-muted)' }}>
                      Desktop build: <span style={{ color: 'var(--text-secondary)' }}>npx tauri build</span>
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
                      MIDI Controllers (Launchpad, Akai MPD, Keyboards)
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      Trigger pads via MIDI Note-On/Off (including Hold-to-Play) with optional LED feedback back to controller pads.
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
                    {hardwareStatus.midiEnabled ? 'Rescan MIDI' : 'Enable WebMIDI'}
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
                    <span style={{ color: 'var(--text-secondary)' }}>Detected Inputs</span>
                    <span className="font-mono tabular-nums">
                      {hardwareStatus.midiInputs.length > 0
                        ? hardwareStatus.midiInputs.join(', ')
                        : hardwareStatus.midiEnabled
                        ? 'None connected'
                        : 'Not enabled'}
                    </span>
                  </div>

                  <label className="flex items-center justify-between pt-1 cursor-pointer">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Send LED state feedback to MIDI outputs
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
                      Elgato Stream Deck (Direct WebHID)
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      Directly reads button press & release reports from Stream Deck Mini, Original, MK.2, XL, Plus, and Pedal without extra plugins.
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
                      Disconnect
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
                      Connect Stream Deck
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
                  <span style={{ color: 'var(--text-secondary)' }}>Device Status</span>
                  <span className="font-mono">
                    {hardwareStatus.streamDeckConnected
                      ? hardwareStatus.streamDeckName
                      : hardwareStatus.hidSupported
                      ? 'Not connected'
                      : 'WebHID unavailable in this browser'}
                  </span>
                </div>

                {hardwareStatus.lastEventLabel && (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Last hardware input received:{' '}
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
                    Desktop Auto-Updater (GitHub Releases)
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Verifies cryptographic signatures against <span className="font-mono">latest.json</span> from GitHub Releases and installs desktop updates in place.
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
                    {updaterState.status === 'checking' ? 'Checking...' : 'Check for Updates'}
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
                  <span style={{ color: 'var(--text-secondary)' }}>Installed Version</span>
                  <span className="font-mono tabular-nums font-medium">
                    v{updaterState.currentVersion}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-secondary)' }}>Runtime</span>
                  <span className="font-mono">
                    {updaterState.isDesktop ? 'Native Desktop (Tauri v2)' : 'Web Preview / Browser'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-secondary)' }}>Update Status</span>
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
                      ? `Update v${updaterState.availableUpdate.version} available`
                      : updaterState.status === 'downloading'
                      ? updaterState.progressPercent !== null
                        ? `Downloading ${updaterState.progressPercent}%`
                        : 'Downloading...'
                      : updaterState.status === 'up-to-date'
                      ? 'Up to date'
                      : updaterState.status === 'checking'
                      ? 'Checking GitHub Releases...'
                      : updaterState.status === 'web-only'
                      ? 'Active in desktop builds'
                      : updaterState.status === 'error'
                      ? 'Check failed'
                      : 'Ready'}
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
                    Downloading and verifying signed package...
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
                      Download & Restart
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
                  <p>
                    Signed automatic updates and GitHub Actions cross-platform auto-builds are configured in{' '}
                    <span className="font-mono" style={{ color: 'var(--text-primary)' }}>
                      .github/workflows/release.yml
                    </span>
                    . Push a tag such as <span className="font-mono">v0.2.0</span> to build Windows, macOS, and Linux installers and publish{' '}
                    <span className="font-mono">latest.json</span> automatically.
                  </p>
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
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
