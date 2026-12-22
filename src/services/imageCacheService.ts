import { useEffect, useState } from 'react';
import { deleteImageBlob, getImageBlob, saveImageBlob } from './idbStorage';

const urlCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();

/**
 * Loads and caches an object URL for a sound's cover image stored in IndexedDB.
 */
export async function getSoundImageUrl(soundId: string): Promise<string | null> {
  const cached = urlCache.get(soundId);
  if (cached) return cached;

  const existingPromise = inFlight.get(soundId);
  if (existingPromise) return existingPromise;

  const promise = getImageBlob(soundId)
    .then((blob) => {
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      urlCache.set(soundId, url);
      return url;
    })
    .catch(() => null)
    .finally(() => {
      inFlight.delete(soundId);
    });

  inFlight.set(soundId, promise);
  return promise;
}

/**
 * Saves a new cover image Blob to IndexedDB and immediately updates the in-memory URL cache.
 */
export async function setSoundImageBlob(soundId: string, blob: Blob): Promise<string> {
  await saveImageBlob(soundId, blob);
  const prev = urlCache.get(soundId);
  if (prev) {
    URL.revokeObjectURL(prev);
  }
  const nextUrl = URL.createObjectURL(blob);
  urlCache.set(soundId, nextUrl);
  return nextUrl;
}

/**
 * Deletes a sound's cover image Blob from IndexedDB and revokes its cached object URL.
 */
export async function removeSoundImageBlob(soundId: string): Promise<void> {
  const prev = urlCache.get(soundId);
  if (prev) {
    URL.revokeObjectURL(prev);
    urlCache.delete(soundId);
  }
  await deleteImageBlob(soundId);
}

/**
 * React hook returning the cached object URL for a sound's cover image (or null if none).
 */
export function useSoundImageUrl(
  soundId: string,
  hasImage?: boolean,
  imageUpdatedAt?: number
): string | null {
  const [url, setUrl] = useState<string | null>(() =>
    hasImage ? urlCache.get(soundId) ?? null : null
  );

  useEffect(() => {
    if (!hasImage) {
      setUrl(null);
      return;
    }

    const cached = urlCache.get(soundId);
    if (cached) {
      setUrl(cached);
      return;
    }

    let cancelled = false;
    void getSoundImageUrl(soundId).then((loaded) => {
      if (!cancelled) {
        setUrl(loaded);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [soundId, hasImage, imageUpdatedAt]);

  return url;
}
