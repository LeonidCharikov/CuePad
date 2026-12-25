import type { SoundItem, SoundSortKey } from '../types/soundpad';
import { softLimitSample } from './lufsNormalizer';

/**
 * Generates a compact random ID without external dependencies.
 */
export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  const stamp = Date.now().toString(36).slice(-4);
  return `${prefix}_${stamp}${rand}`;
}

/**
 * Clamps a numeric value between min and max.
 */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Formats seconds as concise studio timecode: "1.4s" or "01:14.2"
 */
export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  if (safe < 60) {
    return `${safe.toFixed(1)}s`;
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toFixed(1).padStart(4, '0')}`;
}

/**
 * Formats seconds with millisecond precision for the trimmer: "00:02.35"
 */
export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

/**
 * Extracts normalized peak amplitudes (0..1) from an AudioBuffer for waveform rendering.
 */
export function extractWaveformPeaks(buffer: AudioBuffer, bucketCount = 120): number[] {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  if (length === 0 || channels === 0) {
    return Array.from({ length: bucketCount }, () => 0.05);
  }

  const samplesPerBucket = Math.max(1, Math.floor(length / bucketCount));
  const peaks: number[] = new Array<number>(bucketCount);
  let globalMax = 0.001;

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(buffer.getChannelData(c));
  }

  for (let i = 0; i < bucketCount; i++) {
    const start = i * samplesPerBucket;
    const end = i === bucketCount - 1 ? length : Math.min(length, start + samplesPerBucket);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let bucketMax = 0;

    for (let s = start; s < end; s += step) {
      let mono = 0;
      for (let c = 0; c < channels; c++) {
        mono += Math.abs(channelData[c][s]);
      }
      mono /= channels;
      if (mono > bucketMax) {
        bucketMax = mono;
      }
    }

    peaks[i] = bucketMax;
    if (bucketMax > globalMax) {
      globalMax = bucketMax;
    }
  }

  return peaks.map((p) => Number(clamp(p / globalMax, 0.04, 1).toFixed(3)));
}

/**
 * Encodes an AudioBuffer (with optional trim range, peak or LUFS normalization) into a 16-bit PCM WAV Blob.
 */
export function encodeAudioBufferToWav(
  buffer: AudioBuffer,
  options?: {
    trimStart?: number;
    trimEnd?: number;
    normalize?: boolean;
    /** Explicit linear gain multiplier (e.g., from LUFS loudness calculation) */
    gainMultiplier?: number;
    /** Enable smooth true-peak limiter at -1.0 dBTP when boosting gain */
    softLimit?: boolean;
    fadeIn?: number;
    fadeOut?: number;
  }
): Blob {
  const sampleRate = buffer.sampleRate;
  const srcChannels = buffer.numberOfChannels;
  const numChannels = Math.min(2, srcChannels);
  const startSec = clamp(options?.trimStart ?? 0, 0, buffer.duration);
  const endSec = clamp(options?.trimEnd ?? buffer.duration, startSec + 0.02, buffer.duration);

  const startSample = Math.floor(startSec * sampleRate);
  const endSample = Math.min(buffer.length, Math.ceil(endSec * sampleRate));
  const frameCount = Math.max(1, endSample - startSample);

  const channels: Float32Array[] = [];
  let maxAbs = 0.0001;

  if (srcChannels > 2) {
    // ITU-R BS.775 stereo downmix so Center dialogue & Surrounds are preserved
    const outL = new Float32Array(frameCount);
    const outR = new Float32Array(frameCount);
    const fl = buffer.getChannelData(0);
    const fr = buffer.getChannelData(1);
    const fc = buffer.getChannelData(2);
    const sl = srcChannels >= 5 ? buffer.getChannelData(srcChannels >= 6 ? 4 : 3) : null;
    const sr = srcChannels >= 6 ? buffer.getChannelData(5) : null;

    for (let i = 0; i < frameCount; i++) {
      const idx = startSample + i;
      const center = (fc[idx] ?? 0) * 0.7071;
      const lVal = (fl[idx] ?? 0) + center + (sl ? (sl[idx] ?? 0) * 0.7071 : 0);
      const rVal = (fr[idx] ?? 0) + center + (sr ? (sr[idx] ?? 0) * 0.7071 : 0);
      outL[i] = lVal;
      outR[i] = rVal;
      if (options?.normalize) {
        const aL = Math.abs(lVal);
        const aR = Math.abs(rVal);
        if (aL > maxAbs) maxAbs = aL;
        if (aR > maxAbs) maxAbs = aR;
      }
    }
    channels.push(outL, outR);
  } else {
    for (let c = 0; c < numChannels; c++) {
      const slice = buffer.getChannelData(c).slice(startSample, endSample);
      channels.push(slice);
      if (options?.normalize) {
        for (let i = 0; i < slice.length; i++) {
          const v = Math.abs(slice[i]);
          if (v > maxAbs) maxAbs = v;
        }
      }
    }
  }

  const gainScale =
    options?.gainMultiplier !== undefined
      ? options.gainMultiplier
      : options?.normalize
      ? Math.min(4, 0.96 / maxAbs)
      : 1;
  const useSoftLimit = Boolean(options?.softLimit);
  const fadeInSamples = Math.min(
    Math.floor((options?.fadeIn ?? 0) * sampleRate),
    Math.floor(frameCount / 2)
  );
  const fadeOutSamples = Math.min(
    Math.floor((options?.fadeOut ?? 0) * sampleRate),
    Math.floor(frameCount / 2)
  );

  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteLength = frameCount * blockAlign;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(wavBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    let envelope = 1;
    if (fadeInSamples > 0 && i < fadeInSamples) {
      envelope *= i / fadeInSamples;
    }
    if (fadeOutSamples > 0 && i >= frameCount - fadeOutSamples) {
      envelope *= (frameCount - 1 - i) / fadeOutSamples;
    }

    for (let c = 0; c < numChannels; c++) {
      let scaled = channels[c][i] * gainScale * envelope;
      if (useSoftLimit) {
        scaled = softLimitSample(scaled, 0.89125);
      }
      const sample = clamp(scaled, -1, 1);
      const int16 = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Blob([wavBuffer], { type: 'audio/wav' });
}

const MODIFIER_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

/**
 * Converts a browser KeyboardEvent into a canonical accelerator string compatible with Tauri global shortcuts.
 * Returns null if only a modifier key was pressed.
 */
export function keyboardEventToAccelerator(event: KeyboardEvent): string | null {
  if (MODIFIER_CODES.has(event.code)) {
    return null;
  }

  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Super');

  const keyName = normalizeKeyCode(event.code, event.key);
  if (!keyName) return null;

  parts.push(keyName);
  return parts.join('+');
}

function normalizeKeyCode(code: string, key: string): string | null {
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3).toUpperCase();
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5);
  }
  if (code.startsWith('Numpad')) {
    const suffix = code.slice(6);
    if (suffix === 'Add') return 'NumpadAdd';
    if (suffix === 'Subtract') return 'NumpadSubtract';
    if (suffix === 'Multiply') return 'NumpadMultiply';
    if (suffix === 'Divide') return 'NumpadDivide';
    if (suffix === 'Decimal') return 'NumpadDecimal';
    if (suffix === 'Enter') return 'NumpadEnter';
    return `Numpad${suffix}`;
  }
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) {
    return code;
  }

  const specialMap: Record<string, string> = {
    Space: 'Space',
    Escape: 'Escape',
    Enter: 'Enter',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backquote: '`',
  };

  if (specialMap[code]) {
    return specialMap[code];
  }

  if (key.length === 1) {
    return key.toUpperCase();
  }

  return null;
}

/**
 * Formats an accelerator for crisp display inside a UI keycap.
 */
export function formatHotkeyDisplay(hotkey: string): string {
  if (!hotkey) return 'Unassigned';
  return hotkey
    .replace(/Numpad/g, 'Num ')
    .replace(/Super/g, 'Cmd')
    .replace(/\+/g, ' + ');
}

/**
 * Checks whether a sound's trimmed playback duration is valid and returns effective duration in seconds.
 */
export function getEffectiveDuration(sound: Pick<SoundItem, 'trimStart' | 'trimEnd' | 'duration' | 'playbackRate'>): number {
  const start = clamp(sound.trimStart, 0, sound.duration);
  const end = clamp(sound.trimEnd > start ? sound.trimEnd : sound.duration, start, sound.duration);
  const rate = clamp(sound.playbackRate || 1, 0.5, 2.0);
  return Math.max(0.05, (end - start) / rate);
}

/**
 * Derives a clean display title from an audio filename.
 */
export function cleanAudioTitle(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  return withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled Clip';
}

/**
 * Extracts file extension from filename or MIME type.
 */
export function getFileExtension(filename: string, mimeType: string): string {
  const match = filename.toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  if (match) return match[1];
  if (mimeType.includes('mpeg')) return 'mp3';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('flac')) return 'flac';
  if (mimeType.includes('webm')) return 'webm';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
  return 'wav';
}

/**
 * Filters and sorts sound items cleanly for the library viewport.
 */
export function filterAndSortSounds(
  sounds: SoundItem[],
  options: {
    selectedCategory: string; // 'all' | 'favorites' | categoryId
    selectedTags: string[];
    searchQuery: string;
    sortBy: SoundSortKey;
  }
): SoundItem[] {
  const q = options.searchQuery.trim().toLowerCase();

  const filtered = sounds.filter((sound) => {
    if (options.selectedCategory === 'favorites' && !sound.favorite) {
      return false;
    }
    if (
      options.selectedCategory !== 'all' &&
      options.selectedCategory !== 'favorites' &&
      sound.categoryId !== options.selectedCategory
    ) {
      return false;
    }

    if (options.selectedTags.length > 0) {
      const lowerTags = new Set(sound.tags.map((t) => t.toLowerCase()));
      for (const reqTag of options.selectedTags) {
        if (!lowerTags.has(reqTag.toLowerCase())) {
          return false;
        }
      }
    }

    if (q.length > 0) {
      const inName = sound.name.toLowerCase().includes(q);
      const inHotkey = sound.hotkey.toLowerCase().includes(q);
      const inTags = sound.tags.some((t) => t.toLowerCase().includes(q));
      if (!inName && !inHotkey && !inTags) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  switch (options.sortBy) {
    case 'name':
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'duration':
      sorted.sort((a, b) => getEffectiveDuration(a) - getEffectiveDuration(b));
      break;
    case 'recent':
      sorted.sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));
      break;
    case 'hotkey':
      sorted.sort((a, b) => {
        if (a.hotkey && !b.hotkey) return -1;
        if (!a.hotkey && b.hotkey) return 1;
        return a.hotkey.localeCompare(b.hotkey);
      });
      break;
    case 'order':
    default:
      sorted.sort((a, b) => {
        const oa = a.sortOrder ?? a.createdAt;
        const ob = b.sortOrder ?? b.createdAt;
        return oa - ob;
      });
      break;
  }

  return sorted;
}

/**
 * Collects unique tags with counts across all sounds.
 */
export function getTagSummary(sounds: SoundItem[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const s of sounds) {
    for (const raw of s.tags) {
      const clean = raw.trim();
      if (!clean) continue;
      counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
