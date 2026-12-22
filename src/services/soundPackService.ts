import JSZip from 'jszip';
import type { Category, PackManifest, PackManifestSound, SoundItem } from '../types/soundpad';
import { clamp, createId, getFileExtension } from '../utils/audioMath';
import { getImageExtensionFromMime, getMimeFromImageFilename } from '../utils/imageUtils';
import { audioEngine } from './audioEngine';
import { getAudioBlob, getImageBlob, saveAudioBlob, saveImageBlob } from './idbStorage';

export interface ExportPackOptions {
  packName: string;
  sounds: SoundItem[];
  categories: Category[];
}

export interface ImportPackResult {
  packName: string;
  importedSounds: SoundItem[];
  newCategories: Category[];
  skippedCount: number;
}

/**
 * Exports a portable .cuepack archive (ZIP containing manifest.json + /audio/* + optional /images/* files).
 */
export async function exportSoundPack(options: ExportPackOptions): Promise<Blob> {
  const zip = new JSZip();
  const categoryNameById = new Map(options.categories.map((c) => [c.id, c.name]));
  const usedCategories = new Set<string>();
  const manifestSounds: PackManifestSound[] = [];

  for (const sound of options.sounds) {
    const blob = await getAudioBlob(sound.id);
    if (!blob) continue;

    const ext = sound.extension || getFileExtension(sound.name, sound.mimeType);
    const audioFile = `audio/${sound.id}.${ext}`;
    const categoryName = categoryNameById.get(sound.categoryId) ?? 'Imported';
    usedCategories.add(categoryName);

    zip.file(audioFile, blob);

    let imageFile: string | undefined;
    if (sound.hasImage) {
      const imgBlob = await getImageBlob(sound.id);
      if (imgBlob) {
        const imgExt = getImageExtensionFromMime(imgBlob.type);
        imageFile = `images/${sound.id}.${imgExt}`;
        zip.file(imageFile, imgBlob);
      }
    }

    manifestSounds.push({
      id: sound.id,
      name: sound.name,
      categoryName,
      tags: sound.tags,
      hotkey: sound.hotkey,
      hardwareBinding: sound.hardwareBinding ?? null,
      triggerMode: sound.triggerMode ?? 'trigger',
      volume: sound.volume,
      fadeIn: sound.fadeIn,
      fadeOut: sound.fadeOut,
      trimStart: sound.trimStart,
      trimEnd: sound.trimEnd,
      duration: sound.duration,
      playbackRate: sound.playbackRate,
      loop: sound.loop,
      favorite: sound.favorite,
      measuredLufs: sound.measuredLufs ?? null,
      mimeType: sound.mimeType,
      extension: ext,
      audioFile,
      imageFile,
    });
  }

  const manifest: PackManifest = {
    format: 'cuepad-pack',
    version: 1,
    name: options.packName.trim() || 'CuePad Sound Pack',
    exportedAt: new Date().toISOString(),
    categories: Array.from(usedCategories),
    sounds: manifestSounds,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

/**
 * Imports a .cuepack / .zip archive into IndexedDB and returns normalized SoundItems & Categories.
 */
export async function importSoundPack(
  file: File,
  existingCategories: Category[],
  existingHotkeys: Set<string>,
  options?: { keepHotkeys?: boolean }
): Promise<ImportPackResult> {
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) {
    throw new Error('Invalid sound pack: missing manifest.json');
  }

  const rawText = await manifestFile.async('string');
  const parsed = JSON.parse(rawText) as Partial<PackManifest>;

  if (parsed.format !== 'cuepad-pack' || !Array.isArray(parsed.sounds)) {
    throw new Error('Unsupported pack format. Expected a CuePad .cuepack archive.');
  }

  const categoryByName = new Map<string, Category>();
  for (const cat of existingCategories) {
    categoryByName.set(cat.name.toLowerCase(), cat);
  }

  const newCategories: Category[] = [];
  const ensureCategory = (name: string): string => {
    const clean = name.trim() || 'Imported';
    const existing = categoryByName.get(clean.toLowerCase());
    if (existing) return existing.id;

    const created: Category = {
      id: createId('cat'),
      name: clean,
      createdAt: Date.now() + newCategories.length,
    };
    categoryByName.set(clean.toLowerCase(), created);
    newCategories.push(created);
    return created.id;
  };

  const importedSounds: SoundItem[] = [];
  const claimedHotkeys = new Set(existingHotkeys);
  let skippedCount = 0;

  for (const entry of parsed.sounds) {
    if (!entry || typeof entry.audioFile !== 'string') {
      skippedCount++;
      continue;
    }

    const audioZipEntry = zip.file(entry.audioFile);
    if (!audioZipEntry) {
      skippedCount++;
      continue;
    }

    try {
      const arrayBuf = await audioZipEntry.async('arraybuffer');
      const mimeType = entry.mimeType || 'audio/wav';
      const blob = new Blob([arrayBuf], { type: mimeType });
      const decoded = await audioEngine.decodeBlob(blob);

      const newId = createId('snd');
      await saveAudioBlob(newId, blob);

      let hasImage = false;
      let imageUpdatedAt: number | undefined;
      if (typeof entry.imageFile === 'string' && entry.imageFile.trim()) {
        const imgZipEntry = zip.file(entry.imageFile);
        if (imgZipEntry) {
          const imgBuf = await imgZipEntry.async('arraybuffer');
          const imgBlob = new Blob([imgBuf], {
            type: getMimeFromImageFilename(entry.imageFile),
          });
          await saveImageBlob(newId, imgBlob);
          hasImage = true;
          imageUpdatedAt = Date.now();
        }
      }

      let assignedHotkey = '';
      if (options?.keepHotkeys !== false && typeof entry.hotkey === 'string' && entry.hotkey.trim()) {
        if (!claimedHotkeys.has(entry.hotkey)) {
          assignedHotkey = entry.hotkey;
          claimedHotkeys.add(assignedHotkey);
        }
      }

      const trimStart = clamp(entry.trimStart ?? 0, 0, Math.max(0, decoded.duration - 0.05));
      const trimEnd = clamp(
        entry.trimEnd && entry.trimEnd > trimStart ? entry.trimEnd : decoded.duration,
        trimStart + 0.05,
        decoded.duration
      );

      importedSounds.push({
        id: newId,
        name: entry.name?.trim() || 'Imported Sound',
        categoryId: ensureCategory(entry.categoryName || parsed.name || 'Imported'),
        tags: Array.isArray(entry.tags) ? entry.tags.filter((t): t is string => typeof t === 'string') : [],
        hotkey: assignedHotkey,
        hardwareBinding: entry.hardwareBinding ?? null,
        triggerMode: entry.triggerMode ?? 'trigger',
        volume: clamp(entry.volume ?? 1, 0, 2),
        fadeIn: clamp(entry.fadeIn ?? 0, 0, 10),
        fadeOut: clamp(entry.fadeOut ?? 0, 0, 10),
        trimStart,
        trimEnd,
        duration: decoded.duration,
        playbackRate: clamp(entry.playbackRate ?? 1, 0.5, 2),
        loop: Boolean(entry.loop),
        favorite: Boolean(entry.favorite),
        hasImage,
        imageUpdatedAt,
        measuredLufs: decoded.lufs,
        mimeType,
        extension: entry.extension || getFileExtension(entry.audioFile, mimeType),
        peaks: decoded.peaks,
        createdAt: Date.now() + importedSounds.length,
        lastPlayedAt: null,
        playCount: 0,
      });
    } catch {
      skippedCount++;
    }
  }

  return {
    packName: parsed.name || file.name.replace(/\.[^/.]+$/, ''),
    importedSounds,
    newCategories,
    skippedCount,
  };
}

/**
 * Triggers a clean browser file download for a Blob.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
