import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Contrast,
  LayoutGrid,
  List,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActiveVoiceProgress,
  AppSettings,
  Category,
  GlobalHotkeyBridgeStatus,
  HardwareDeviceSummary,
  MicPassthroughStatus,
  SoundItem,
  SoundSortKey,
  ThemeMode,
} from './types/soundpad';
import {
  clamp,
  cleanAudioTitle,
  createId,
  filterAndSortSounds,
  getFileExtension,
  getTagSummary,
  keyboardEventToAccelerator,
} from './utils/audioMath';
import { computeLufsGainMultiplier } from './utils/lufsNormalizer';
import { generateStarterLibrary } from './utils/starterSounds';
import { extractAudioAndCoverFromVideo, isVideoFile } from './utils/videoToAudio';
import {
  DEFAULT_SETTINGS,
  deleteAudioBlob,
  isLibraryInitialized,
  loadCategories,
  loadSettings,
  loadSounds,
  markLibraryInitialized,
  saveAudioBlob,
  saveCategories,
  saveSettings,
  saveSounds,
} from './services/idbStorage';
import { audioEngine } from './services/audioEngine';
import { removeSoundImageBlob, setSoundImageBlob } from './services/imageCacheService';
import { globalHotkeyBridge } from './services/globalHotkeyService';
import {
  hardwareBindingsEqual,
  hardwareInputService,
} from './services/hardwareInputService';
import { updaterService, type UpdaterState } from './services/updaterService';
import { importSoundPack } from './services/soundPackService';
import { Sidebar } from './components/Sidebar';
import { SoundPadCard } from './components/SoundPadCard';
import { SoundListRow } from './components/SoundListRow';
import { MasterDeck } from './components/MasterDeck';
import { SoundEditorModal } from './components/SoundEditorModal';
import { SoundPackModal } from './components/SoundPackModal';
import { DesktopHotkeyModal, type DesktopModalTab } from './components/DesktopHotkeyModal';
import { FxRackModal } from './components/FxRackModal';
import { MicRecorderModal } from './components/MicRecorderModal';
import { WindowControls } from './components/WindowControls';
import { LanguageToggle } from './components/LanguageToggle';
import { toggleMaximizeWindow } from './services/windowControlService';
import { I18nProvider } from './i18n/I18nContext';
import { TRANSLATIONS, type TranslationKey } from './i18n/translations';

const THEME_ORDER: ThemeMode[] = ['dark', 'oled', 'light'];

export default function App() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [sounds, setSounds] = useState<SoundItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SoundSortKey>('order');

  const [activeVoices, setActiveVoices] = useState<ActiveVoiceProgress[]>([]);
  const [bridgeStatus, setBridgeStatus] = useState<GlobalHotkeyBridgeStatus>(() =>
    globalHotkeyBridge.getStatus()
  );
  const [hardwareStatus, setHardwareStatus] = useState<HardwareDeviceSummary>(() =>
    hardwareInputService.getStatus()
  );
  const [updaterState, setUpdaterState] = useState<UpdaterState>(() =>
    updaterService.getState()
  );
  const [micStatus, setMicStatus] = useState<MicPassthroughStatus>(() =>
    audioEngine.getMicStatus()
  );
  const [pttHolding, setPttHolding] = useState(false);

  const [editingSoundId, setEditingSoundId] = useState<string | null>(null);
  const [recordingHotkeySoundId, setRecordingHotkeySoundId] = useState<string | null>(null);
  const [showPackModal, setShowPackModal] = useState(false);
  const [showDesktopModal, setShowDesktopModal] = useState(false);
  const [desktopModalTab, setDesktopModalTab] = useState<DesktopModalTab>('audio');
  const [showFxModal, setShowFxModal] = useState(false);
  const [showMicModal, setShowMicModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pttReleaseTimerRef = useRef<number | null>(null);
  const pttActiveRef = useRef(false);
  const soundsRef = useRef<SoundItem[]>(sounds);
  soundsRef.current = sounds;

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>): string => {
      const dict = TRANSLATIONS[settings.language] ?? TRANSLATIONS.en;
      let text = dict[key] ?? TRANSLATIONS.en[key];
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replaceAll(`{${k}}`, String(v));
        }
      }
      return text;
    },
    [settings.language]
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  // Initialize local library (or synthesize built-in starter clips on very first run)
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      try {
        if (!isLibraryInitialized()) {
          const starter = generateStarterLibrary();
          for (const [id, blob] of starter.blobs.entries()) {
            await saveAudioBlob(id, blob);
          }
          if (cancelled) return;
          setCategories(starter.categories);
          setSounds(starter.sounds);
          saveCategories(starter.categories);
          saveSounds(starter.sounds);
          markLibraryInitialized();
        } else {
          const loadedCats = loadCategories();
          const loadedSounds = loadSounds();
          if (cancelled) return;
          if (loadedCats.length === 0) {
            const fallbackCat: Category = {
              id: 'cat_general',
              name: 'General',
              createdAt: Date.now(),
            };
            setCategories([fallbackCat]);
            saveCategories([fallbackCat]);
          } else {
            setCategories(loadedCats);
          }
          setSounds(loadedSounds);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingLibrary(false);
        }
      }
    };

    void bootstrap();
    void hardwareInputService.reconnectKnownStreamDeck();
    return () => {
      cancelled = true;
    };
  }, []);

  // Apply semantic theme & active language to documentElement
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.lang = settings.language;
    if (settings.theme === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  }, [settings.theme, settings.language]);

  // Keep audio engine & MIDI LED preference synced with settings
  useEffect(() => {
    audioEngine.configure({
      masterVolume: settings.masterVolume,
      muted: settings.muted,
      playbackMode: settings.playbackMode,
      outputDeviceId: settings.outputDeviceId,
      monitorDeviceId: settings.monitorDeviceId,
      enableMonitor: settings.enableMonitor,
      autoNormalizeLoudness: settings.autoNormalizeLoudness,
      targetLufs: settings.targetLufs,
      micFxPreset: settings.micFxPreset,
      soundFxPreset: settings.soundFxPreset,
      autoDuckingEnabled: settings.autoDuckingEnabled,
      autoDuckingDepth: settings.autoDuckingDepth,
    });
    hardwareInputService.setLedFeedbackEnabled(settings.midiLedFeedback);
    saveSettings(settings);
  }, [settings]);

  // Keep Mic Passthrough Mixer synced with settings
  useEffect(() => {
    void audioEngine.configureMicPassthrough({
      enabled: settings.micPassthroughEnabled,
      deviceId: settings.micInputDeviceId,
      volume: settings.micVolume,
      noiseSuppression: settings.micNoiseSuppression,
    });
  }, [
    settings.micPassthroughEnabled,
    settings.micInputDeviceId,
    settings.micVolume,
    settings.micNoiseSuppression,
  ]);

  // Subscribe to active voices, mic passthrough, hotkey bridge, hardware status, and desktop auto-updater
  useEffect(() => {
    const unsubVoices = audioEngine.subscribeVoices(setActiveVoices);
    const unsubMic = audioEngine.subscribeMicStatus(setMicStatus);
    const unsubStatus = globalHotkeyBridge.subscribeStatus(setBridgeStatus);
    const unsubHardware = hardwareInputService.subscribeStatus(setHardwareStatus);
    const unsubUpdater = updaterService.subscribe(setUpdaterState);
    void globalHotkeyBridge.initTauriListener();
    void updaterService.init(true);
    return () => {
      unsubVoices();
      unsubMic();
      unsubStatus();
      unsubHardware();
      unsubUpdater();
      audioEngine.stopMicPassthrough();
    };
  }, []);

  // Auto-PTT Injection lifecycle synced with active playing voices
  useEffect(() => {
    const hasVoices = activeVoices.length > 0;

    if (!settings.autoPttEnabled || !settings.pttKey) {
      if (pttActiveRef.current) {
        pttActiveRef.current = false;
        setPttHolding(false);
        void globalHotkeyBridge.sendPttState(false, settings.pttKey);
      }
      return;
    }

    if (hasVoices) {
      if (pttReleaseTimerRef.current !== null) {
        window.clearTimeout(pttReleaseTimerRef.current);
        pttReleaseTimerRef.current = null;
      }
      if (!pttActiveRef.current) {
        pttActiveRef.current = true;
        setPttHolding(true);
        void globalHotkeyBridge.sendPttState(true, settings.pttKey);
      }
    } else if (pttActiveRef.current) {
      if (pttReleaseTimerRef.current !== null) {
        window.clearTimeout(pttReleaseTimerRef.current);
      }
      const delay = Math.max(0, settings.pttReleaseDelayMs);
      pttReleaseTimerRef.current = window.setTimeout(() => {
        pttReleaseTimerRef.current = null;
        pttActiveRef.current = false;
        setPttHolding(false);
        void globalHotkeyBridge.sendPttState(false, settings.pttKey);
      }, delay);
    }
  }, [activeVoices.length, settings.autoPttEnabled, settings.pttKey, settings.pttReleaseDelayMs]);

  // Release Auto-PTT cleanly on page unload
  useEffect(() => {
    return () => {
      if (pttReleaseTimerRef.current !== null) {
        window.clearTimeout(pttReleaseTimerRef.current);
      }
      if (pttActiveRef.current) {
        void globalHotkeyBridge.sendPttState(false, settings.pttKey);
      }
    };
  }, [settings.pttKey]);

  // Sync MIDI LED pad colors whenever active voices or sound bindings change
  useEffect(() => {
    if (!settings.midiLedFeedback || !hardwareStatus.midiEnabled) return;
    const playingIds = new Set(activeVoices.map((v) => v.soundId));
    const midiBindings = sounds
      .filter((s) => s.hardwareBinding?.type === 'midi')
      .map((s) => ({
        binding: s.hardwareBinding!,
        isPlaying: playingIds.has(s.id),
      }));
    if (midiBindings.length > 0) {
      hardwareInputService.syncMidiLeds(midiBindings);
    }
  }, [activeVoices, sounds, settings.midiLedFeedback, hardwareStatus.midiEnabled]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const persistSounds = useCallback((updater: (prev: SoundItem[]) => SoundItem[]) => {
    setSounds((prev) => {
      const next = updater(prev);
      saveSounds(next);
      return next;
    });
  }, []);

  const persistCategories = useCallback((updater: (prev: Category[]) => Category[]) => {
    setCategories((prev) => {
      const next = updater(prev);
      saveCategories(next);
      return next;
    });
  }, []);

  const handlePlaySound = useCallback(
    async (sound: SoundItem) => {
      try {
        await audioEngine.playSound(sound);
        persistSounds((prev) =>
          prev.map((item) =>
            item.id === sound.id
              ? { ...item, lastPlayedAt: Date.now(), playCount: item.playCount + 1 }
              : item
          )
        );
      } catch {
        showToast(t('toast.playErr', { name: sound.name }));
      }
    },
    [persistSounds, showToast, t]
  );

  // Unified Trigger Press & Release handler (supports One-Shot, Hold-to-Play, and Toggle)
  const handleTriggerPress = useCallback(
    (sound: SoundItem) => {
      const mode = sound.triggerMode ?? 'trigger';
      if (mode === 'toggle' && audioEngine.isSoundPlaying(sound.id)) {
        audioEngine.releaseSound(sound.id, sound.fadeOut);
        return;
      }
      if (mode === 'hold' && audioEngine.isSoundPlaying(sound.id)) {
        return;
      }
      void handlePlaySound(sound);
    },
    [handlePlaySound]
  );

  const handleTriggerRelease = useCallback((sound: SoundItem) => {
    if ((sound.triggerMode ?? 'trigger') === 'hold') {
      audioEngine.releaseSound(sound.id, sound.fadeOut);
    }
  }, []);

  const handleStopSound = useCallback((soundId: string) => {
    audioEngine.stopSound(soundId);
  }, []);

  const handleStopAll = useCallback(() => {
    audioEngine.stopAll();
    if (pttActiveRef.current) {
      if (pttReleaseTimerRef.current !== null) {
        window.clearTimeout(pttReleaseTimerRef.current);
        pttReleaseTimerRef.current = null;
      }
      pttActiveRef.current = false;
      setPttHolding(false);
      void globalHotkeyBridge.sendPttState(false, settings.pttKey);
    }
  }, [settings.pttKey]);

  // Wire global hotkey trigger handler (press + release for Hold-to-Play in-game!)
  useEffect(() => {
    globalHotkeyBridge.setTriggerHandler((targetId, pressed) => {
      if (targetId === '__STOP_ALL__') {
        if (pressed) handleStopAll();
        return;
      }
      const sound = soundsRef.current.find((s) => s.id === targetId);
      if (!sound) return;
      if (pressed) {
        handleTriggerPress(sound);
      } else {
        handleTriggerRelease(sound);
      }
    });
  }, [handleTriggerPress, handleTriggerRelease, handleStopAll]);

  // Wire WebMIDI & Elgato Stream Deck hardware triggers (press + release for Hold-to-Play!)
  useEffect(() => {
    return hardwareInputService.subscribeEvents(({ binding, pressed }) => {
      const matched = soundsRef.current.find((s) =>
        hardwareBindingsEqual(s.hardwareBinding, binding)
      );
      if (!matched) return;
      if (pressed) {
        handleTriggerPress(matched);
      } else {
        handleTriggerRelease(matched);
      }
    });
  }, [handleTriggerPress, handleTriggerRelease]);

  // Sync registered hotkey list to Tauri / Companion bridge
  useEffect(() => {
    const entries = sounds
      .filter((s) => Boolean(s.hotkey))
      .map((s) => ({ accelerator: s.hotkey, soundId: s.id }));

    if (settings.stopAllHotkey) {
      entries.push({ accelerator: settings.stopAllHotkey, soundId: '__STOP_ALL__' });
    }

    void globalHotkeyBridge.syncBindings(entries);
  }, [sounds, settings.stopAllHotkey]);

  // In-window keyboard listener (keydown + keyup for Hold-to-Play) + inline hotkey capture
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (recordingHotkeySoundId) {
        e.preventDefault();
        e.stopPropagation();

        if (e.code === 'Escape') {
          setRecordingHotkeySoundId(null);
          return;
        }
        if (e.code === 'Backspace' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
          persistSounds((prev) =>
            prev.map((s) => (s.id === recordingHotkeySoundId ? { ...s, hotkey: '' } : s))
          );
          setRecordingHotkeySoundId(null);
          showToast(t('toast.hotkeyCleared'));
          return;
        }

        const acc = keyboardEventToAccelerator(e);
        if (!acc) return;

        const conflict = soundsRef.current.find(
          (s) => s.id !== recordingHotkeySoundId && s.hotkey === acc
        );

        persistSounds((prev) =>
          prev.map((s) => {
            if (s.id === recordingHotkeySoundId) return { ...s, hotkey: acc };
            if (conflict && s.id === conflict.id) return { ...s, hotkey: '' };
            return s;
          })
        );
        setRecordingHotkeySoundId(null);
        showToast(
          conflict
            ? t('toast.hotkeyMoved', { acc, name: conflict.name })
            : t('toast.hotkeyAssigned', { acc })
        );
        return;
      }

      if (editingSoundId || showPackModal || showDesktopModal || showFxModal || showMicModal) return;

      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const acc = keyboardEventToAccelerator(e);
      if (!acc) return;

      if (acc === settings.stopAllHotkey && !isEditable) {
        e.preventDefault();
        handleStopAll();
        return;
      }

      if (isEditable) return;

      const matched = soundsRef.current.find((s) => s.hotkey === acc);
      if (matched) {
        e.preventDefault();
        // Ignore OS key-repeat for Hold-to-Play and Toggle modes
        if (e.repeat && (matched.triggerMode === 'hold' || matched.triggerMode === 'toggle')) {
          return;
        }
        handleTriggerPress(matched);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (
        recordingHotkeySoundId ||
        editingSoundId ||
        showPackModal ||
        showDesktopModal ||
        showFxModal ||
        showMicModal
      ) {
        return;
      }

      const acc = keyboardEventToAccelerator(e);
      if (!acc) {
        // If modifier key was released while holding a Hold-to-Play combo, release all active hold sounds
        for (const s of soundsRef.current) {
          if (s.triggerMode === 'hold' && audioEngine.isSoundPlaying(s.id)) {
            handleTriggerRelease(s);
          }
        }
        return;
      }

      const matched = soundsRef.current.find((s) => s.hotkey === acc);
      if (matched && matched.triggerMode === 'hold') {
        handleTriggerRelease(matched);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [
    recordingHotkeySoundId,
    editingSoundId,
    showPackModal,
    showDesktopModal,
    showFxModal,
    showMicModal,
    settings.stopAllHotkey,
    persistSounds,
    handleTriggerPress,
    handleTriggerRelease,
    handleStopAll,
    showToast,
  ]);

  const handleBatchNormalizeLufs = useCallback(
    async (targetLufs: number): Promise<number> => {
      const current = soundsRef.current;
      const updates = new Map<string, { volume: number; measuredLufs: number }>();

      for (const s of current) {
        const res = await audioEngine.measureSoundLufs(s.id, s.trimStart, s.trimEnd);
        if (!res) continue;
        // When live Auto-Normalize is active, reset individual trims to 1.0 (100%) so real-time
        // LUFS leveling brings every clip cleanly to targetLufs without double-scaling.
        const nextVol = settings.autoNormalizeLoudness
          ? 1.0
          : Number(clamp(computeLufsGainMultiplier(res.integratedLufs, targetLufs), 0.1, 2.0).toFixed(2));
        updates.set(s.id, {
          volume: nextVol,
          measuredLufs: res.integratedLufs,
        });
      }

      if (updates.size > 0) {
        persistSounds((prev) =>
          prev.map((item) => {
            const patch = updates.get(item.id);
            return patch ? { ...item, ...patch } : item;
          })
        );
      }

      showToast(t('toast.lufsMatched', { count: updates.size, target: targetLufs }));
      return updates.size;
    },
    [persistSounds, settings.autoNormalizeLoudness, showToast, t]
  );

  const defaultCategoryIdForAdd = useMemo(() => {
    if (selectedCategory !== 'all' && selectedCategory !== 'favorites') {
      return selectedCategory;
    }
    return categories[0]?.id ?? 'cat_general';
  }, [selectedCategory, categories]);

  const handleIngestFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      let addedAudioCount = 0;
      let addedVideoCount = 0;
      let importedPackCount = 0;
      let failedCount = 0;

      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.cuepack') || lower.endsWith('.zip')) {
          try {
            const existingHotkeys = new Set(soundsRef.current.map((s) => s.hotkey).filter(Boolean));
            const res = await importSoundPack(file, categories, existingHotkeys, {
              keepHotkeys: true,
            });
            if (res.newCategories.length > 0) {
              persistCategories((prev) => [...prev, ...res.newCategories]);
            }
            if (res.importedSounds.length > 0) {
              persistSounds((prev) => [...prev, ...res.importedSounds]);
              importedPackCount += res.importedSounds.length;
            }
          } catch {
            failedCount++;
          }
          continue;
        }

        const isExplicitAudio = file.type.startsWith('audio/');
        const treatAsVideo = !isExplicitAudio && isVideoFile(file);

        if (treatAsVideo) {
          try {
            const extracted = await extractAudioAndCoverFromVideo(file, (buf) =>
              audioEngine.decodeArrayBuffer(buf)
            );
            const id = createId('snd');
            await saveAudioBlob(id, extracted.audioBlob);
            if (extracted.coverBlob) {
              await setSoundImageBlob(id, extracted.coverBlob);
            }

            const item: SoundItem = {
              id,
              name: cleanAudioTitle(file.name),
              categoryId: defaultCategoryIdForAdd,
              tags: [],
              hotkey: '',
              hardwareBinding: null,
              triggerMode: 'trigger',
              volume: 1.0,
              fadeIn: 0,
              fadeOut: 0,
              trimStart: 0,
              trimEnd: extracted.duration,
              duration: extracted.duration,
              playbackRate: 1.0,
              loop: false,
              favorite: false,
              hasImage: Boolean(extracted.coverBlob),
              imageUpdatedAt: extracted.coverBlob ? Date.now() : undefined,
              measuredLufs: extracted.lufs,
              mimeType: 'audio/wav',
              extension: 'wav',
              peaks: extracted.peaks,
              createdAt: Date.now() + addedAudioCount + addedVideoCount,
              lastPlayedAt: null,
              playCount: 0,
            };

            persistSounds((prev) => [...prev, item]);
            addedVideoCount++;
          } catch {
            failedCount++;
          }
          continue;
        }

        const isAudio =
          isExplicitAudio || /\.(mp3|wav|ogg|flac|m4a|aac|webm|opus)$/i.test(file.name);

        if (!isAudio) {
          failedCount++;
          continue;
        }

        try {
          const decoded = await audioEngine.decodeBlob(file);
          const id = createId('snd');
          await saveAudioBlob(id, file);

          const item: SoundItem = {
            id,
            name: cleanAudioTitle(file.name),
            categoryId: defaultCategoryIdForAdd,
            tags: [],
            hotkey: '',
            hardwareBinding: null,
            triggerMode: 'trigger',
            volume: 1.0,
            fadeIn: 0,
            fadeOut: 0,
            trimStart: 0,
            trimEnd: decoded.duration,
            duration: decoded.duration,
            playbackRate: 1.0,
            loop: false,
            favorite: false,
            measuredLufs: decoded.lufs,
            mimeType: file.type || 'audio/wav',
            extension: getFileExtension(file.name, file.type),
            peaks: decoded.peaks,
            createdAt: Date.now() + addedAudioCount + addedVideoCount,
            lastPlayedAt: null,
            playCount: 0,
          };

          persistSounds((prev) => [...prev, item]);
          addedAudioCount++;
        } catch {
          failedCount++;
        }
      }

      const totalAdded = addedAudioCount + addedVideoCount;
      if (totalAdded > 0 && importedPackCount > 0) {
        showToast(
          t('toast.addedMixed', { audio: totalAdded, pack: importedPackCount })
        );
      } else if (addedVideoCount > 0 && addedAudioCount === 0) {
        showToast(t('toast.addedVideo', { count: addedVideoCount }));
      } else if (totalAdded > 0) {
        showToast(t('toast.addedAudio', { count: totalAdded }));
      } else if (importedPackCount > 0) {
        showToast(t('toast.importedPack', { count: importedPackCount }));
      } else if (failedCount > 0) {
        showToast(t('toast.unsupportedFile'));
      }
    },
    [categories, defaultCategoryIdForAdd, persistCategories, persistSounds, showToast, t]
  );

  const handleRecordedClip = useCallback(
    async (blob: Blob, title: string, categoryId: string) => {
      const decoded = await audioEngine.decodeBlob(blob);
      const id = createId('snd');
      await saveAudioBlob(id, blob);

      const newSound: SoundItem = {
        id,
        name: title,
        categoryId: categoryId || defaultCategoryIdForAdd,
        tags: ['recorded'],
        hotkey: '',
        hardwareBinding: null,
        triggerMode: 'trigger',
        volume: 1.0,
        fadeIn: 0,
        fadeOut: 0.05,
        trimStart: 0,
        trimEnd: decoded.duration,
        duration: decoded.duration,
        playbackRate: 1.0,
        loop: false,
        favorite: false,
        measuredLufs: decoded.lufs,
        mimeType: blob.type || 'audio/webm',
        extension: 'webm',
        peaks: decoded.peaks,
        createdAt: Date.now(),
        lastPlayedAt: null,
        playCount: 0,
      };

      persistSounds((prev) => [...prev, newSound]);
      showToast(t('toast.recordedClip', { title }));
      setEditingSoundId(id);
    },
    [defaultCategoryIdForAdd, persistSounds, showToast, t]
  );

  const handleSaveEditedSound = useCallback(
    (updated: SoundItem) => {
      persistSounds((prev) =>
        prev.map((s) => {
          if (s.id === updated.id) return updated;
          let next = s;
          if (updated.hotkey && next.hotkey === updated.hotkey) {
            next = { ...next, hotkey: '' };
          }
          if (
            updated.hardwareBinding &&
            hardwareBindingsEqual(next.hardwareBinding, updated.hardwareBinding)
          ) {
            next = { ...next, hardwareBinding: null };
          }
          return next;
        })
      );
      showToast(t('toast.savedSound', { name: updated.name }));
    },
    [persistSounds, showToast, t]
  );

  const handleDeleteSound = useCallback(
    (soundId: string) => {
      const target = soundsRef.current.find((s) => s.id === soundId);
      audioEngine.stopSound(soundId);
      audioEngine.invalidateCache(soundId);
      void deleteAudioBlob(soundId);
      void removeSoundImageBlob(soundId);
      if (target?.variations) {
        for (const v of target.variations) {
          audioEngine.invalidateCache(v.id);
          void deleteAudioBlob(v.id);
        }
      }
      persistSounds((prev) => prev.filter((s) => s.id !== soundId));
      showToast(t('toast.deletedSound'));
    },
    [persistSounds, showToast, t]
  );

  const handleReorderSound = useCallback(
    (draggedSoundId: string, targetSoundId: string) => {
      if (draggedSoundId === targetSoundId) return;
      persistSounds((prev) => {
        const ordered = [...prev].sort(
          (a, b) => (a.sortOrder ?? a.createdAt) - (b.sortOrder ?? b.createdAt)
        );
        const fromIdx = ordered.findIndex((s) => s.id === draggedSoundId);
        const toIdx = ordered.findIndex((s) => s.id === targetSoundId);
        if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;

        const [moved] = ordered.splice(fromIdx, 1);
        ordered.splice(toIdx, 0, moved);
        return ordered.map((item, idx) => ({
          ...item,
          sortOrder: idx + 1,
        }));
      });
      setSortBy('order');
    },
    [persistSounds]
  );

  const handleToggleFavorite = useCallback(
    (soundId: string) => {
      persistSounds((prev) =>
        prev.map((s) => (s.id === soundId ? { ...s, favorite: !s.favorite } : s))
      );
    },
    [persistSounds]
  );

  const handleVolumeChange = useCallback(
    (soundId: string, volume: number) => {
      persistSounds((prev) =>
        prev.map((s) => (s.id === soundId ? { ...s, volume } : s))
      );
    },
    [persistSounds]
  );

  const handleCreateCategory = useCallback(
    (name: string) => {
      const created: Category = {
        id: createId('cat'),
        name,
        createdAt: Date.now(),
      };
      persistCategories((prev) => [...prev, created]);
      setSelectedCategory(created.id);
      showToast(t('toast.createdCategory', { name }));
    },
    [persistCategories, showToast, t]
  );

  const handleRenameCategory = useCallback(
    (id: string, name: string) => {
      persistCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)));
    },
    [persistCategories]
  );

  const handleDeleteCategory = useCallback(
    (id: string) => {
      const remaining = categories.filter((c) => c.id !== id);
      if (remaining.length === 0) return;
      const fallbackId = remaining[0].id;

      persistCategories(() => remaining);
      persistSounds((prev) =>
        prev.map((s) => (s.categoryId === id ? { ...s, categoryId: fallbackId } : s))
      );
      if (selectedCategory === id) {
        setSelectedCategory('all');
      }
      showToast(t('toast.removedCategory', { name: remaining[0].name }));
    },
    [categories, persistCategories, persistSounds, selectedCategory, showToast, t]
  );

  const handleMoveSoundToCategory = useCallback(
    (soundId: string, categoryId: string) => {
      const cat = categories.find((c) => c.id === categoryId);
      persistSounds((prev) =>
        prev.map((s) => (s.id === soundId ? { ...s, categoryId } : s))
      );
      if (cat) {
        showToast(t('toast.movedCategory', { name: cat.name }));
      }
    },
    [categories, persistSounds, showToast, t]
  );

  const handleToggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }, []);

  const handleEditSound = useCallback((sound: SoundItem) => {
    setEditingSoundId(sound.id);
  }, []);

  const handleStartHotkeyCapture = useCallback((soundId: string) => {
    setRecordingHotkeySoundId((prev) => (prev === soundId ? null : soundId));
  }, []);

  const handleNoopDragStart = useCallback(() => {}, []);

  const cycleTheme = () => {
    const idx = THEME_ORDER.indexOf(settings.theme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    updateSettings({ theme: next });
  };

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const tagSummary = useMemo(() => getTagSummary(sounds), [sounds]);
  const allTagNames = useMemo(() => tagSummary.map((t) => t.tag), [tagSummary]);

  const visibleSounds = useMemo(
    () =>
      filterAndSortSounds(sounds, {
        selectedCategory,
        selectedTags,
        searchQuery,
        sortBy,
      }),
    [sounds, selectedCategory, selectedTags, searchQuery, sortBy]
  );

  const voiceProgressBySoundId = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of activeVoices) {
      map.set(v.soundId, v.progress);
    }
    return map;
  }, [activeVoices]);

  const editingSound = useMemo(
    () => sounds.find((s) => s.id === editingSoundId) ?? null,
    [sounds, editingSoundId]
  );

  const activeViewHeading =
    selectedCategory === 'all'
      ? t('header.allSounds')
      : selectedCategory === 'favorites'
      ? t('header.favorites')
      : categoryNameById.get(selectedCategory) ?? t('header.sounds');

  const ThemeIcon =
    settings.theme === 'light' ? Sun : settings.theme === 'oled' ? Contrast : Moon;

  const themeLabel =
    settings.theme === 'light'
      ? t('header.theme.light')
      : settings.theme === 'oled'
      ? t('header.theme.oled')
      : t('header.theme.dark');

  return (
    <I18nProvider language={settings.language}>
      <div
        className="h-screen w-screen flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDraggingFiles(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDraggingFiles(false);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setIsDraggingFiles(false);
          void handleIngestFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden multi-file picker */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,video/*,.mp3,.wav,.ogg,.flac,.m4a,.webm,.mp4,.mov,.mkv,.m4v,.ogv,.cuepack,.zip"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void handleIngestFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Desktop Sidebar */}
        <div className="hidden md:flex h-full">
          <Sidebar
            categories={categories}
            sounds={sounds}
            selectedCategory={selectedCategory}
            selectedTags={selectedTags}
            tagSummary={tagSummary}
            onSelectCategory={(cat) => {
              setSelectedCategory(cat);
              setMobileMenuOpen(false);
            }}
            onToggleTag={handleToggleTag}
            onClearTags={() => setSelectedTags([])}
            onCreateCategory={handleCreateCategory}
            onRenameCategory={handleRenameCategory}
            onDeleteCategory={handleDeleteCategory}
            onDropSoundToCategory={handleMoveSoundToCategory}
            onOpenPackModal={() => setShowPackModal(true)}
            onOpenMicModal={() => setShowMicModal(true)}
            onOpenDesktopModal={() => {
              setDesktopModalTab('appearance');
              setShowDesktopModal(true);
            }}
            availableUpdateVersion={
              updaterState.status === 'available' ? updaterState.availableUpdate?.version ?? null : null
            }
            onOpenUpdates={() => {
              setDesktopModalTab('updates');
              setShowDesktopModal(true);
            }}
          />
        </div>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 md:hidden flex">
            <div className="relative z-10 h-full">
              <Sidebar
                categories={categories}
                sounds={sounds}
                selectedCategory={selectedCategory}
                selectedTags={selectedTags}
                tagSummary={tagSummary}
                onSelectCategory={(cat) => {
                  setSelectedCategory(cat);
                  setMobileMenuOpen(false);
                }}
                onToggleTag={handleToggleTag}
                onClearTags={() => setSelectedTags([])}
                onCreateCategory={handleCreateCategory}
                onRenameCategory={handleRenameCategory}
                onDeleteCategory={handleDeleteCategory}
                onDropSoundToCategory={handleMoveSoundToCategory}
                onOpenPackModal={() => {
                  setMobileMenuOpen(false);
                  setShowPackModal(true);
                }}
                onOpenMicModal={() => {
                  setMobileMenuOpen(false);
                  setShowMicModal(true);
                }}
                onOpenDesktopModal={() => {
                  setMobileMenuOpen(false);
                  setDesktopModalTab('appearance');
                  setShowDesktopModal(true);
                }}
                availableUpdateVersion={
                  updaterState.status === 'available'
                    ? updaterState.availableUpdate?.version ?? null
                    : null
                }
                onOpenUpdates={() => {
                  setMobileMenuOpen(false);
                  setDesktopModalTab('updates');
                  setShowDesktopModal(true);
                }}
              />
            </div>
            <button
              type="button"
              className="flex-1 bg-black/55"
              onClick={() => setMobileMenuOpen(false)}
              aria-label={t('header.closeMenu')}
            />
          </div>
        )}

        {/* Right Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Top Workspace Header (Seamless draggable Tauri titlebar region) */}
          <header
            data-tauri-drag-region
            onDoubleClick={(e) => {
              if (e.target === e.currentTarget) {
                void toggleMaximizeWindow();
              }
            }}
            className="h-14 shrink-0 px-4 lg:px-5 border-b flex items-center justify-between gap-4 select-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div data-tauri-drag-region className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)]"
                aria-label={t('header.openCategories')}
              >
                <Menu className="w-4 h-4" />
              </button>

              <div
                data-tauri-drag-region
                className="flex items-baseline gap-2 min-w-0"
              >
                <h1 className="text-sm font-semibold truncate pointer-events-none">
                  {activeViewHeading}
                </h1>
                <span
                  className="text-xs font-mono tabular-nums shrink-0 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {visibleSounds.length}
                </span>
              </div>
            </div>

            {/* Live Search */}
            <div className="flex-1 max-w-md relative">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('header.searchPlaceholder')}
                className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border outline-none focus:border-[var(--accent-primary)] transition-colors"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--bg-hover)]"
                  aria-label={t('header.clearSearch')}
                >
                  <X className="w-3 h-3" style={{ color: 'var(--text-muted)' }} />
                </button>
              )}
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SoundSortKey)}
                aria-label={t('header.sortAria')}
                className="hidden lg:block h-8 px-2.5 text-xs rounded-lg border outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <option value="order">{t('header.sort.order')}</option>
                <option value="name">{t('header.sort.name')}</option>
                <option value="hotkey">{t('header.sort.hotkey')}</option>
                <option value="duration">{t('header.sort.duration')}</option>
                <option value="recent">{t('header.sort.recent')}</option>
              </select>

              <div
                className="hidden sm:flex items-center p-0.5 rounded-lg border"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <button
                  type="button"
                  onClick={() => updateSettings({ viewMode: 'grid' })}
                  className="w-7 h-7 rounded-md flex items-center justify-center transition-colors"
                  style={{
                    backgroundColor:
                      settings.viewMode === 'grid' ? 'var(--bg-elevated)' : 'transparent',
                    color:
                      settings.viewMode === 'grid' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                  aria-label={t('header.gridViewAria')}
                  title={t('header.gridView')}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ viewMode: 'list' })}
                  className="w-7 h-7 rounded-md flex items-center justify-center transition-colors"
                  style={{
                    backgroundColor:
                      settings.viewMode === 'list' ? 'var(--bg-elevated)' : 'transparent',
                    color:
                      settings.viewMode === 'list' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                  aria-label={t('header.listViewAria')}
                  title={t('header.listView')}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>

              <LanguageToggle
                language={settings.language}
                onToggle={(next) => updateSettings({ language: next })}
              />

              <button
                type="button"
                onClick={cycleTheme}
                className="w-8 h-8 rounded-lg border flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
                title={t('header.themeTooltip', { theme: themeLabel })}
                aria-label={t('header.switchTheme')}
              >
                <ThemeIcon className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-fg)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('header.addAudio')}</span>
              </button>

              <WindowControls />
            </div>
          </header>

          {/* Active Tag Filter Strip */}
          {selectedTags.length > 0 && (
            <div
              className="px-4 lg:px-6 py-2 border-b flex items-center justify-between gap-3 text-xs"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center flex-wrap gap-2">
                <span style={{ color: 'var(--text-muted)' }}>{t('board.filteredByTags')}</span>
                {selectedTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleToggleTag(tag)}
                    className="inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded border"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-primary)',
                      color: 'var(--accent-primary)',
                    }}
                  >
                    <span>#{tag}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTags([])}
                className="text-xs hover:underline whitespace-nowrap"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('board.clearFilters')}
              </button>
            </div>
          )}

          {/* Scrollable Soundboard Viewport */}
          <main className="flex-1 overflow-y-auto p-4 lg:p-6">
            {isLoadingLibrary ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-44 rounded-xl border animate-pulse"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                ))}
              </div>
            ) : visibleSounds.length === 0 ? (
              <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center max-w-md mx-auto">
                <div
                  className="w-11 h-11 rounded-xl border flex items-center justify-center mb-3.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <Upload className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-semibold">
                  {sounds.length === 0 ? t('board.emptyTitle') : t('board.noMatchesTitle')}
                </h2>
                <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {sounds.length === 0 ? t('board.emptyDesc') : t('board.noMatchesDesc')}
                </p>
                <div className="mt-4 flex items-center gap-2.5">
                  {(searchQuery || selectedTags.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedTags([]);
                      }}
                      className="h-8 px-3.5 rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    >
                      {t('board.resetFilters')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-4 rounded-lg text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--accent-primary)',
                      color: 'var(--accent-primary-fg)',
                    }}
                  >
                    {t('board.addAudioFiles')}
                  </button>
                </div>
              </div>
            ) : settings.viewMode === 'grid' ? (
              <div
                className={
                  settings.padVisualStyle === 'cover-hover'
                    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5'
                    : settings.padVisualStyle === 'cover-controls'
                    ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4'
                    : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
                }
              >
                {visibleSounds.map((sound) => (
                  <SoundPadCard
                    key={sound.id}
                    sound={sound}
                    categoryName={categoryNameById.get(sound.categoryId) ?? t('common.general')}
                    visualStyle={settings.padVisualStyle}
                    playProgress={voiceProgressBySoundId.get(sound.id) ?? null}
                    isRecordingHotkey={recordingHotkeySoundId === sound.id}
                    onPressStart={handleTriggerPress}
                    onPressEnd={handleTriggerRelease}
                    onStop={handleStopSound}
                    onEdit={handleEditSound}
                    onToggleFavorite={handleToggleFavorite}
                    onVolumeChange={handleVolumeChange}
                    onStartHotkeyCapture={handleStartHotkeyCapture}
                    onTagClick={handleToggleTag}
                    onDragStartSound={handleNoopDragStart}
                    onReorderSound={handleReorderSound}
                  />
                ))}
              </div>
            ) : (
              <div
                className="rounded-xl border overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className={`grid items-center gap-3 px-3.5 py-2 border-b text-[11px] font-medium ${
                    settings.padVisualStyle !== 'waveform'
                      ? 'grid-cols-[44px_minmax(180px,2fr)_96px_76px_124px_70px]'
                      : 'grid-cols-[36px_minmax(150px,1.5fr)_minmax(110px,1fr)_96px_76px_124px_70px]'
                  }`}
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span />
                  <span>{t('list.colSound')}</span>
                  {settings.padVisualStyle === 'waveform' && <span>{t('list.colWaveform')}</span>}
                  <span className="text-right">{t('list.colHotkey')}</span>
                  <span className="text-right">{t('list.colLength')}</span>
                  <span className="text-right">{t('list.colVolume')}</span>
                  <span className="text-right">{t('list.colEdit')}</span>
                </div>

                {visibleSounds.map((sound) => (
                  <SoundListRow
                    key={sound.id}
                    sound={sound}
                    categoryName={categoryNameById.get(sound.categoryId) ?? t('common.general')}
                    visualStyle={settings.padVisualStyle}
                    playProgress={voiceProgressBySoundId.get(sound.id) ?? null}
                    isRecordingHotkey={recordingHotkeySoundId === sound.id}
                    onPressStart={handleTriggerPress}
                    onPressEnd={handleTriggerRelease}
                    onStop={handleStopSound}
                    onEdit={handleEditSound}
                    onToggleFavorite={handleToggleFavorite}
                    onVolumeChange={handleVolumeChange}
                    onStartHotkeyCapture={handleStartHotkeyCapture}
                    onTagClick={handleToggleTag}
                    onDragStartSound={handleNoopDragStart}
                    onReorderSound={handleReorderSound}
                  />
                ))}
              </div>
            )}
          </main>
        </div>

        {/* Full-Window Drag-and-Drop Overlay */}
        {isDraggingFiles && (
          <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/55 backdrop-blur-[2px]">
            <div
              className="px-8 py-7 rounded-xl border-2 border-dashed text-center"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--accent-primary)',
              }}
            >
              <Upload className="w-7 h-7 mx-auto mb-2" style={{ color: 'var(--accent-primary)' }} />
              <p className="text-sm font-semibold">{t('board.dropTitle')}</p>
              <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                {t('board.dropSubtitle')}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Master Transport Deck */}
      <MasterDeck
        settings={settings ?? DEFAULT_SETTINGS}
        activeVoices={activeVoices}
        bridgeStatus={bridgeStatus}
        hardwareStatus={hardwareStatus}
        micStatus={micStatus}
        pttHolding={pttHolding}
        onUpdateSettings={updateSettings}
        onStopAll={handleStopAll}
        onOpenFxModal={() => setShowFxModal(true)}
        onOpenDesktopModal={() => {
          setDesktopModalTab('audio');
          setShowDesktopModal(true);
        }}
      />

      {/* Sound Editor & Waveform Trimmer Modal */}
      {editingSound && (
        <SoundEditorModal
          sound={editingSound}
          categories={categories}
          allSounds={sounds}
          allTags={allTagNames}
          activeVoices={activeVoices}
          targetLufs={settings.targetLufs}
          autoNormalizeLoudness={settings.autoNormalizeLoudness}
          onSave={handleSaveEditedSound}
          onDelete={handleDeleteSound}
          onClose={() => setEditingSoundId(null)}
        />
      )}

      {/* Sound Pack Export / Import Modal */}
      {showPackModal && (
        <SoundPackModal
          sounds={sounds}
          categories={categories}
          onImportComplete={(res) => {
            if (res.newCategories.length > 0) {
              persistCategories((prev) => [...prev, ...res.newCategories]);
            }
            if (res.sounds.length > 0) {
              persistSounds((prev) => [...prev, ...res.sounds]);
            }
            showToast(
              t('toast.importedNamedPack', { count: res.sounds.length, name: res.packName })
            );
          }}
          onClose={() => setShowPackModal(false)}
        />
      )}

      {/* Audio, Auto-PTT, MIDI, Stream Deck & Updates Modal */}
      {showDesktopModal && (
        <DesktopHotkeyModal
          settings={settings}
          bridgeStatus={bridgeStatus}
          hardwareStatus={hardwareStatus}
          updaterState={updaterState}
          micStatus={micStatus}
          initialTab={desktopModalTab}
          soundCount={sounds.length}
          onUpdateSettings={updateSettings}
          onBatchNormalizeLufs={handleBatchNormalizeLufs}
          onClose={() => setShowDesktopModal(false)}
        />
      )}

      {/* Live Voice & Sound FX Rack Modal */}
      {showFxModal && (
        <FxRackModal
          settings={settings}
          micStatus={micStatus}
          onUpdateSettings={updateSettings}
          onOpenAudioSettings={() => {
            setShowFxModal(false);
            setDesktopModalTab('audio');
            setShowDesktopModal(true);
          }}
          onClose={() => setShowFxModal(false)}
        />
      )}

      {/* Quick Mic Recorder Modal */}
      {showMicModal && (
        <MicRecorderModal
          categories={categories}
          defaultCategoryId={defaultCategoryIdForAdd}
          onRecordedBlob={handleRecordedClip}
          onClose={() => setShowMicModal(false)}
        />
      )}

      {/* Minimal Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-16 right-5 z-50 px-3.5 py-2 rounded-lg border text-xs font-medium shadow-lg"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
    </I18nProvider>
  );
}
