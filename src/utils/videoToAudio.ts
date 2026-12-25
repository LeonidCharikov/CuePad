import { encodeAudioBufferToWav, extractWaveformPeaks } from './audioMath';
import { fixPhaseInversionInPlace, measureIntegratedLufs } from './lufsNormalizer';

const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|m4v|ogv)$/i;

/**
 * Checks whether a dropped or selected File is a supported local video container
 * for offline Video-to-Sound extraction.
 */
export function isVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(file.name);
}

/**
 * Captures a crisp 384x384 center-cropped square cover image from a local video File
 * (seeking slightly past frame 0 to skip black fade-ins). Returns null gracefully if
 * the browser cannot render video frames (e.g., audio-only container).
 */
export async function captureVideoCoverThumbnail(file: File): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video metadata timeout')), 5000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Video failed to load'));
      };
    });

    if (!video.videoWidth || !video.videoHeight) {
      return null;
    }

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const seekTarget = duration > 0.35 ? Math.min(0.85, Math.max(0.15, duration * 0.18)) : 0;

    if (seekTarget > 0) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 2500);
        video.onseeked = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        video.onerror = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        try {
          video.currentTime = seekTarget;
        } catch {
          window.clearTimeout(timeout);
          resolve();
        }
      });
    } else if (video.readyState < 2) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 2000);
        video.onloadeddata = () => {
          window.clearTimeout(timeout);
          resolve();
        };
      });
    }

    const size = 384;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    const minSide = Math.min(srcW, srcH);
    const sx = (srcW - minSide) / 2;
    const sy = (srcH - minSide) / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, sx, sy, minSide, minSide, 0, 0, size, size);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b) {
            resolve(b);
            return;
          }
          canvas.toBlob((jpg) => resolve(jpg), 'image/jpeg', 0.86);
        },
        'image/webp',
        0.86
      );
    });

    return blob;
  } catch {
    return null;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export interface ExtractedVideoSound {
  audioBlob: Blob;
  coverBlob: Blob | null;
  duration: number;
  peaks: number[];
  lufs: number;
}

/**
 * Extracts the audio track from a local video File (MP4, MOV, WebM, MKV, etc.) completely offline
 * using Web Audio decoding, encodes a clean compact WAV audio blob (stripping heavy video data),
 * and captures a square cover frame thumbnail in parallel.
 */
export async function extractAudioAndCoverFromVideo(
  file: File,
  decodeAudioBuffer: (arrayBuffer: ArrayBuffer) => Promise<AudioBuffer>
): Promise<ExtractedVideoSound> {
  const [arrayBuffer, coverBlob] = await Promise.all([
    file.arrayBuffer(),
    captureVideoCoverThumbnail(file),
  ]);

  const buffer = await decodeAudioBuffer(arrayBuffer.slice(0));
  fixPhaseInversionInPlace(buffer);

  const peaks = extractWaveformPeaks(buffer, 120);
  const { integratedLufs } = measureIntegratedLufs(buffer);
  const audioBlob = encodeAudioBufferToWav(buffer);

  return {
    audioBlob,
    coverBlob,
    duration: buffer.duration,
    peaks,
    lufs: integratedLufs,
  };
}
