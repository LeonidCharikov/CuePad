import type { AppSettings, Category, SoundItem } from '../types/soundpad';

const DB_NAME = 'cuepad_audio_store_v1';
const DB_VERSION = 2;
const AUDIO_STORE = 'audio_blobs';
const IMAGE_STORE = 'image_blobs';

const STORAGE_KEYS = {
  SOUNDS: 'cuepad_sounds_v1',
  CATEGORIES: 'cuepad_categories_v1',
  SETTINGS: 'cuepad_settings_v1',
  INITIALIZED: 'cuepad_initialized_v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  language: 'en',
  viewMode: 'grid',
  padVisualStyle: 'waveform',
  masterVolume: 1.0,
  muted: false,
  playbackMode: 'overlap',
  stopAllHotkey: 'Escape',
  outputDeviceId: 'default',
  monitorDeviceId: 'default',
  enableMonitor: false,
  companionWsUrl: 'ws://127.0.0.1:41905',
  companionAutoConnect: false,
  autoPttEnabled: false,
  pttKey: 'V',
  pttReleaseDelayMs: 180,
  targetLufs: -14,
  autoNormalizeLoudness: true,
  midiLedFeedback: true,
  micPassthroughEnabled: false,
  micInputDeviceId: 'default',
  micVolume: 1.0,
  micNoiseSuppression: false,
  micFxPreset: 'off',
  soundFxPreset: 'off',
  autoDuckingEnabled: false,
  autoDuckingDepth: 0.35,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE);
      }
      if (!db.objectStoreNames.contains(IMAGE_STORE)) {
        db.createObjectStore(IMAGE_STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

export async function saveAudioBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    tx.objectStore(AUDIO_STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio blob'));
  });
}

export async function getAudioBlob(id: string): Promise<Blob | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readonly');
    const req = tx.objectStore(AUDIO_STORE).get(id);
    req.onsuccess = () => {
      const result = req.result;
      resolve(result instanceof Blob ? result : null);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read audio blob'));
  });
}

export async function deleteAudioBlob(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    tx.objectStore(AUDIO_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete audio blob'));
  });
}

export async function clearAllAudioBlobs(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    tx.objectStore(AUDIO_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear audio blobs'));
  });
}

export async function saveImageBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMAGE_STORE, 'readwrite');
    tx.objectStore(IMAGE_STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save image blob'));
  });
}

export async function getImageBlob(id: string): Promise<Blob | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMAGE_STORE, 'readonly');
    const req = tx.objectStore(IMAGE_STORE).get(id);
    req.onsuccess = () => {
      const result = req.result;
      resolve(result instanceof Blob ? result : null);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read image blob'));
  });
}

export async function deleteImageBlob(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMAGE_STORE, 'readwrite');
    tx.objectStore(IMAGE_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete image blob'));
  });
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadCategories(): Category[] {
  const parsed = safeReadJson<unknown>(STORAGE_KEYS.CATEGORIES, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item): item is Category =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Category).id === 'string' &&
      typeof (item as Category).name === 'string'
  );
}

export function saveCategories(categories: Category[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(categories));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadSounds(): SoundItem[] {
  const parsed = safeReadJson<unknown>(STORAGE_KEYS.SOUNDS, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item): item is SoundItem =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as SoundItem).id === 'string' &&
      typeof (item as SoundItem).name === 'string'
  );
}

export function saveSounds(sounds: SoundItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SOUNDS, JSON.stringify(sounds));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadSettings(): AppSettings {
  const parsed = safeReadJson<Partial<AppSettings>>(STORAGE_KEYS.SETTINGS, {});
  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
  };
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function isLibraryInitialized(): boolean {
  return localStorage.getItem(STORAGE_KEYS.INITIALIZED) === '1';
}

export function markLibraryInitialized(): void {
  localStorage.setItem(STORAGE_KEYS.INITIALIZED, '1');
}
