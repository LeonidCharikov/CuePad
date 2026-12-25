export type ThemeMode = 'dark' | 'light' | 'oled';

export type Language = 'en' | 'ru';

export type ViewMode = 'grid' | 'list';

export type PadVisualStyle = 'waveform' | 'cover-controls' | 'cover-hover';

export type GlobalPlaybackMode = 'overlap' | 'single';

export type TriggerMode = 'trigger' | 'hold' | 'toggle';

export type SoundSortKey = 'order' | 'name' | 'duration' | 'recent' | 'hotkey';

export type NormalizeMode = 'lufs' | 'peak' | 'none';

export type FxPresetId = 'off' | 'radio' | 'bass-boost' | 'reverb' | 'megaphone' | 'telephone';

export interface SoundVariation {
  /** IndexedDB audio blob key for this variation clip */
  id: string;
  name: string;
  duration: number;
  measuredLufs?: number | null;
  mimeType: string;
  extension: string;
}

export interface MidiHardwareBinding {
  type: 'midi';
  channel: number;
  note: number;
  label: string;
}

export interface StreamDeckHardwareBinding {
  type: 'streamdeck';
  buttonIndex: number;
  label: string;
}

export type HardwareBinding = MidiHardwareBinding | StreamDeckHardwareBinding;

export interface Category {
  id: string;
  name: string;
  createdAt: number;
}

export interface SoundItem {
  id: string;
  name: string;
  categoryId: string;
  tags: string[];
  /** Normalized accelerator string, e.g. "Ctrl+Shift+1", "F1", "Numpad1", or "" */
  hotkey: string;
  /** Optional MIDI pad/note or Elgato Stream Deck button binding */
  hardwareBinding?: HardwareBinding | null;
  /** Playback trigger behavior: one-shot trigger, hold-to-play, or toggle */
  triggerMode?: TriggerMode;
  /** Individual volume multiplier: 0.0 to 2.0 (1.0 = 100%) */
  volume: number;
  /** Fade-in duration in seconds (0 to 10) */
  fadeIn: number;
  /** Fade-out duration in seconds (0 to 10) */
  fadeOut: number;
  /** Trim start in seconds */
  trimStart: number;
  /** Trim end in seconds (<= duration) */
  trimEnd: number;
  /** Full decoded audio duration in seconds */
  duration: number;
  /** Playback rate multiplier (0.5 to 2.0) */
  playbackRate: number;
  /** Loop clip until stopped */
  loop: boolean;
  /** Favorite flag for quick filtering */
  favorite: boolean;
  /** True when a custom cover image blob is stored in IndexedDB for this sound */
  hasImage?: boolean;
  /** Cache-busting timestamp whenever the cover image is added/updated */
  imageUpdatedAt?: number;
  /** Measured ITU-R BS.1770-4 integrated loudness in LUFS, or null if unmeasured */
  measuredLufs?: number | null;
  /** Original MIME type */
  mimeType: string;
  /** Original file extension (e.g. "wav", "mp3") */
  extension: string;
  /** Downsampled waveform peaks (0..1) for fast rendering */
  peaks: number[];
  /** Optional per-pad DSP FX preset (overrides 'off' master FX) */
  fxPreset?: FxPresetId;
  /** Additional audio clip variations for Multi-Clip Randomizer playback */
  variations?: SoundVariation[];
  /** Custom user drag-and-drop sort order */
  sortOrder?: number;
  /** Timestamp added */
  createdAt: number;
  /** Last played timestamp */
  lastPlayedAt: number | null;
  /** Total play count */
  playCount: number;
}

export interface AppSettings {
  theme: ThemeMode;
  language: Language;
  viewMode: ViewMode;
  /** Visual card/list presentation style: waveform bar, square picture + bar, or square picture + hover controls */
  padVisualStyle: PadVisualStyle;
  masterVolume: number;
  muted: boolean;
  playbackMode: GlobalPlaybackMode;
  stopAllHotkey: string;
  outputDeviceId: string;
  monitorDeviceId: string;
  enableMonitor: boolean;
  companionWsUrl: string;
  companionAutoConnect: boolean;
  /** Auto Push-To-Talk injection while sounds play */
  autoPttEnabled: boolean;
  /** In-game Push-To-Talk key to hold automatically (e.g., "V", "T", "CapsLock") */
  pttKey: string;
  /** Tail hold delay in ms after sound finishes before releasing PTT */
  pttReleaseDelayMs: number;
  /** Target integrated loudness in LUFS for perceptual normalization (default -14) */
  targetLufs: number;
  /** Automatically level every sound to targetLufs in real time during playback with safety limiter */
  autoNormalizeLoudness: boolean;
  /** Send LED Note-On feedback back to connected MIDI controllers */
  midiLedFeedback: boolean;
  /** Mix user's real microphone into Primary Output (e.g. VB-Cable) alongside soundboard clips */
  micPassthroughEnabled: boolean;
  /** Selected physical microphone input deviceId */
  micInputDeviceId: string;
  /** Real microphone passthrough gain multiplier (0.0 to 2.0, default 1.0) */
  micVolume: number;
  /** Apply browser noise suppression / echo cancellation on passthrough mic */
  micNoiseSuppression: boolean;
  /** Real-time DSP FX preset applied to live Mic Passthrough */
  micFxPreset: FxPresetId;
  /** Real-time DSP FX preset applied globally to Soundboard output */
  soundFxPreset: FxPresetId;
  /** Automatically duck soundboard clip volume while speaking into Mic Passthrough */
  autoDuckingEnabled: boolean;
  /** Ducking target level (0.15 to 0.75, default 0.35 = 35% clip level while speaking) */
  autoDuckingDepth: number;
}

export interface ActiveVoiceProgress {
  soundId: string;
  voiceId: string;
  /** 0 to 1 progress across trimmed region */
  progress: number;
  /** Current absolute time in seconds within the full audio buffer */
  currentTime: number;
  startedAt: number;
}

export interface PackManifestSound {
  id: string;
  name: string;
  categoryName: string;
  tags: string[];
  hotkey: string;
  hardwareBinding?: HardwareBinding | null;
  triggerMode?: TriggerMode;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  trimStart: number;
  trimEnd: number;
  duration: number;
  playbackRate: number;
  loop: boolean;
  favorite: boolean;
  measuredLufs?: number | null;
  fxPreset?: FxPresetId;
  sortOrder?: number;
  mimeType: string;
  extension: string;
  audioFile: string;
  imageFile?: string;
  variations?: Array<{
    id: string;
    name: string;
    duration: number;
    measuredLufs?: number | null;
    mimeType: string;
    extension: string;
    audioFile: string;
  }>;
}

export interface PackManifest {
  format: 'cuepad-pack';
  version: 1;
  name: string;
  exportedAt: string;
  categories: string[];
  sounds: PackManifestSound[];
}

export interface GlobalHotkeyBridgeStatus {
  mode: 'browser' | 'tauri' | 'companion';
  connected: boolean;
  registeredCount: number;
  error: string | null;
}

export interface HardwareDeviceSummary {
  midiSupported: boolean;
  midiEnabled: boolean;
  midiInputs: string[];
  midiOutputs: string[];
  hidSupported: boolean;
  streamDeckConnected: boolean;
  streamDeckName: string | null;
  lastEventLabel: string | null;
}

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export interface MicPassthroughStatus {
  active: boolean;
  deviceLabel: string | null;
  error: string | null;
}
