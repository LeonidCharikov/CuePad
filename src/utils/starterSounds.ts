import type { Category, SoundItem } from '../types/soundpad';
import { clamp, createId } from './audioMath';

interface SynthPreset {
  name: string;
  categoryKey: 'gaming' | 'alerts' | 'reactions';
  tags: string[];
  hotkey: string;
  fadeIn: number;
  fadeOut: number;
  favorite: boolean;
  durationSec: number;
  sampleFn: (t: number, duration: number) => number;
}

const SAMPLE_RATE = 44100;

/**
 * Synthesizes a 16-bit mono PCM WAV Blob and waveform peaks offline with zero network calls.
 */
function renderSynthToWav(
  durationSec: number,
  sampleFn: (t: number, duration: number) => number
): { blob: Blob; peaks: number[] } {
  const frameCount = Math.floor(durationSec * SAMPLE_RATE);
  const samples = new Float32Array(frameCount);
  let maxAbs = 0.001;

  for (let i = 0; i < frameCount; i++) {
    const t = i / SAMPLE_RATE;
    const raw = sampleFn(t, durationSec);
    samples[i] = raw;
    const a = Math.abs(raw);
    if (a > maxAbs) maxAbs = a;
  }

  // Normalize to -1 dB ceiling
  const norm = 0.88 / maxAbs;
  const bucketCount = 120;
  const bucketSize = Math.max(1, Math.floor(frameCount / bucketCount));
  const peaks: number[] = [];

  for (let b = 0; b < bucketCount; b++) {
    const start = b * bucketSize;
    const end = Math.min(frameCount, start + bucketSize);
    let peak = 0;
    for (let i = start; i < end; i += 4) {
      const v = Math.abs(samples[i] * norm);
      if (v > peak) peak = v;
    }
    peaks.push(Number(clamp(peak, 0.04, 1).toFixed(3)));
  }

  const dataBytes = frameCount * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let pos = 44;
  for (let i = 0; i < frameCount; i++) {
    const s = clamp(samples[i] * norm, -1, 1);
    view.setInt16(pos, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
    pos += 2;
  }

  return {
    blob: new Blob([buffer], { type: 'audio/wav' }),
    peaks,
  };
}

function deterministicNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

const STARTER_PRESETS: SynthPreset[] = [
  {
    name: 'Victory Fanfare',
    categoryKey: 'gaming',
    tags: ['win', 'chime', 'clutch'],
    hotkey: 'Alt+1',
    fadeIn: 0,
    fadeOut: 0.25,
    favorite: true,
    durationSec: 1.45,
    sampleFn: (t, d) => {
      // Bright C5 -> E5 -> G5 -> C6 arpeggio chord
      const notes = [
        { freq: 523.25, start: 0.0 },
        { freq: 659.25, start: 0.14 },
        { freq: 783.99, start: 0.28 },
        { freq: 1046.5, start: 0.42 },
      ];
      let out = 0;
      for (const n of notes) {
        if (t >= n.start) {
          const dt = t - n.start;
          const env = Math.exp(-dt * 2.8) * Math.min(1, dt * 80);
          out +=
            (Math.sin(2 * Math.PI * n.freq * dt) * 0.65 +
              Math.sin(2 * Math.PI * n.freq * 2 * dt) * 0.2 +
              Math.sin(2 * Math.PI * n.freq * 3 * dt) * 0.08) *
            env;
        }
      }
      const tail = t > d - 0.12 ? Math.max(0, (d - t) / 0.12) : 1;
      return out * tail;
    },
  },
  {
    name: 'Arena Airhorn',
    categoryKey: 'reactions',
    tags: ['hype', 'loud', 'meme'],
    hotkey: 'Alt+2',
    fadeIn: 0.02,
    fadeOut: 0.18,
    favorite: true,
    durationSec: 1.2,
    sampleFn: (t, d) => {
      // Stacked detuned brassy sawtooth waves
      const pitchBend = t < 0.06 ? 0.92 + (t / 0.06) * 0.08 : 1.0;
      const freqs = [392.0, 493.88, 587.33, 591.5];
      let out = 0;
      for (const f of freqs) {
        const phase = (t * f * pitchBend) % 1;
        const saw = 2 * phase - 1;
        out += Math.tanh(saw * 1.8) * 0.28;
      }
      const attack = Math.min(1, t / 0.02);
      const release = t > d - 0.2 ? Math.max(0, (d - t) / 0.2) : 1;
      return out * attack * release;
    },
  },
  {
    name: 'Clean Ping Alert',
    categoryKey: 'alerts',
    tags: ['ping', 'subtle', 'stream'],
    hotkey: 'Alt+3',
    fadeIn: 0,
    fadeOut: 0.1,
    favorite: false,
    durationSec: 0.65,
    sampleFn: (t) => {
      const env1 = Math.exp(-t * 9.5) * Math.min(1, t * 200);
      const env2 = t > 0.09 ? Math.exp(-(t - 0.09) * 8) * Math.min(1, (t - 0.09) * 200) : 0;
      return (
        Math.sin(2 * Math.PI * 880 * t) * 0.6 * env1 +
        Math.sin(2 * Math.PI * 1318.5 * Math.max(0, t - 0.09)) * 0.55 * env2
      );
    },
  },
  {
    name: 'Wrong Buzzer',
    categoryKey: 'reactions',
    tags: ['fail', 'buzzer', 'funny'],
    hotkey: 'Alt+4',
    fadeIn: 0,
    fadeOut: 0.08,
    favorite: false,
    durationSec: 0.78,
    sampleFn: (t, d) => {
      const f1 = 146.83;
      const f2 = 155.56;
      const wave =
        Math.sign(Math.sin(2 * Math.PI * f1 * t)) * 0.35 +
        Math.sign(Math.sin(2 * Math.PI * f2 * t)) * 0.35 +
        Math.sin(2 * Math.PI * 73.4 * t) * 0.3;
      const release = t > d - 0.1 ? Math.max(0, (d - t) / 0.1) : 1;
      return Math.tanh(wave * 1.4) * release;
    },
  },
  {
    name: 'Rimshot Sting',
    categoryKey: 'reactions',
    tags: ['joke', 'drums', 'comedy'],
    hotkey: 'Alt+5',
    fadeIn: 0,
    fadeOut: 0.15,
    favorite: true,
    durationSec: 1.15,
    sampleFn: (t) => {
      let out = 0;
      // Snare hit 1 (0.0s)
      if (t < 0.16) {
        const env = Math.exp(-t * 28);
        out += (Math.sin(2 * Math.PI * (190 - t * 300) * t) * 0.6 + deterministicNoise(t * 44100) * 0.55) * env;
      }
      // Snare hit 2 (0.2s)
      if (t >= 0.2 && t < 0.38) {
        const dt = t - 0.2;
        const env = Math.exp(-dt * 26);
        out += (Math.sin(2 * Math.PI * (220 - dt * 280) * dt) * 0.55 + deterministicNoise(t * 44100) * 0.6) * env;
      }
      // Crash cymbal (0.42s)
      if (t >= 0.42) {
        const dt = t - 0.42;
        const env = Math.exp(-dt * 4.2) * Math.min(1, dt * 150);
        const metallic =
          Math.sin(2 * Math.PI * 3180 * dt) * 0.15 +
          Math.sin(2 * Math.PI * 4620 * dt) * 0.15 +
          deterministicNoise(t * 44100) * 0.7;
        out += metallic * env * 0.7;
      }
      return out;
    },
  },
  {
    name: 'Sub Bass Impact',
    categoryKey: 'gaming',
    tags: ['cinematic', 'bass', 'drop'],
    hotkey: 'Alt+6',
    fadeIn: 0.01,
    fadeOut: 0.35,
    favorite: false,
    durationSec: 1.6,
    sampleFn: (t, d) => {
      const freq = 135 * Math.exp(-t * 2.4) + 34;
      const phase = 2 * Math.PI * (34 * t + (135 / 2.4) * (1 - Math.exp(-2.4 * t)));
      const sub = Math.sin(phase) * Math.exp(-t * 1.45);
      const click = t < 0.04 ? deterministicNoise(t * 44100) * Math.exp(-t * 90) * 0.4 : 0;
      const tail = t > d - 0.2 ? Math.max(0, (d - t) / 0.2) : 1;
      return Math.tanh((sub * 1.25 + click) * tail);
    },
  },
];

export function generateStarterLibrary(): {
  categories: Category[];
  sounds: SoundItem[];
  blobs: Map<string, Blob>;
} {
  const now = Date.now();
  const gamingCat: Category = { id: 'cat_gaming', name: 'Gaming', createdAt: now };
  const reactionsCat: Category = { id: 'cat_reactions', name: 'Reactions', createdAt: now + 1 };
  const alertsCat: Category = { id: 'cat_alerts', name: 'Stream Alerts', createdAt: now + 2 };

  const catIdMap: Record<SynthPreset['categoryKey'], string> = {
    gaming: gamingCat.id,
    reactions: reactionsCat.id,
    alerts: alertsCat.id,
  };

  const blobs = new Map<string, Blob>();
  const sounds: SoundItem[] = STARTER_PRESETS.map((preset, index) => {
    const id = createId('snd');
    const { blob, peaks } = renderSynthToWav(preset.durationSec, preset.sampleFn);
    blobs.set(id, blob);

    return {
      id,
      name: preset.name,
      categoryId: catIdMap[preset.categoryKey],
      tags: preset.tags,
      hotkey: preset.hotkey,
      volume: 1.0,
      fadeIn: preset.fadeIn,
      fadeOut: preset.fadeOut,
      trimStart: 0,
      trimEnd: preset.durationSec,
      duration: preset.durationSec,
      playbackRate: 1.0,
      loop: false,
      favorite: preset.favorite,
      mimeType: 'audio/wav',
      extension: 'wav',
      peaks,
      createdAt: now + index * 10,
      lastPlayedAt: null,
      playCount: 0,
    };
  });

  return {
    categories: [gamingCat, reactionsCat, alertsCat],
    sounds,
    blobs,
  };
}
