const MAX_COVER_SIZE = 384;
const MAX_PASSTHROUGH_GIF_BYTES = 2 * 1024 * 1024;

/**
 * Prepares a user-selected image file into a lightweight square cover Blob for IndexedDB storage.
 * - Preserves animated GIFs under 2 MB as-is so meme GIFs stay animated on tiles.
 * - Center-crops and resizes PNG/JPG/WebP/SVG images into a crisp 384x384 WebP (or JPEG fallback).
 */
export async function processSoundCoverImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selected file is not a supported image.');
  }

  if (file.type === 'image/gif' && file.size <= MAX_PASSTHROUGH_GIF_BYTES) {
    return file.slice(0, file.size, 'image/gif');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (srcW <= 0 || srcH <= 0) {
      throw new Error('Could not decode image dimensions.');
    }

    const side = Math.min(srcW, srcH);
    const sx = Math.floor((srcW - side) / 2);
    const sy = Math.floor((srcH - side) / 2);
    const targetSize = Math.min(MAX_COVER_SIZE, side);

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

    const webp = await canvasToBlob(canvas, 'image/webp', 0.86);
    if (webp && webp.type === 'image/webp') {
      return webp;
    }

    const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.86);
    if (jpeg) {
      return jpeg;
    }

    throw new Error('Failed to encode cover image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image file.'));
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export function getImageExtensionFromMime(mimeType: string): string {
  if (mimeType === 'image/gif') return 'gif';
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/jpeg') return 'jpg';
  return 'webp';
}

export function getMimeFromImageFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/webp';
}
