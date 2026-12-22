import { clamp } from './audioMath';

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/**
 * Computes ITU-R BS.1770-4 Stage 1 K-weighting high-shelf pre-filter coefficients
 * for an arbitrary sample rate via bilinear transform.
 */
function computeStage1HighShelf(sampleRate: number): BiquadCoeffs {
  const db = 3.999843853973347;
  const f0 = 1681.974450955533;
  const Q = 0.7071752369554196;

  const K = Math.tan((Math.PI * f0) / sampleRate);
  const Vh = Math.pow(10, db / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);

  const a0 = 1 + K / Q + K * K;
  const b0 = (Vh + (Vb * K) / Q + K * K) / a0;
  const b1 = (2 * (K * K - Vh)) / a0;
  const b2 = (Vh - (Vb * K) / Q + K * K) / a0;
  const a1 = (2 * (K * K - 1)) / a0;
  const a2 = (1 - K / Q + K * K) / a0;

  return { b0, b1, b2, a1, a2 };
}

/**
 * Computes ITU-R BS.1770-4 Stage 2 Revised Low-frequency B-weighting (RLB) high-pass filter.
 */
function computeStage2HighPass(sampleRate: number): BiquadCoeffs {
  const f0 = 38.13547087602444;
  const Q = 0.5003270373238773;
  const K = Math.tan((Math.PI * f0) / sampleRate);

  const a0 = 1 + K / Q + K * K;
  const b0 = 1 / a0;
  const b1 = -2 / a0;
  const b2 = 1 / a0;
  const a1 = (2 * (K * K - 1)) / a0;
  const a2 = (1 - K / Q + K * K) / a0;

  return { b0, b1, b2, a1, a2 };
}

function applyBiquadInPlace(samples: Float32Array, c: BiquadCoeffs): void {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let i = 0; i < samples.length; i++) {
    const x0 = samples[i];
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    samples[i] = y0;
  }
}

/**
 * Returns the ITU-R BS.1770-4 channel loudness weight for a given channel index & total channels.
 * - Mono (1 ch): weight 2.0 because Web Audio speaker up-mixing sends mono equally to both L & R (+3 dB).
 * - Stereo (2 ch): L=1.0, R=1.0.
 * - 5.1 / Multi-channel: L/R/C=1.0, LFE (idx 3 when >=6ch)=0.0, Surrounds=1.41.
 */
function getChannelWeight(channelIndex: number, totalChannels: number): number {
  if (totalChannels === 1) return 2.0;
  if (totalChannels === 2) return 1.0;
  if (totalChannels >= 6) {
    if (channelIndex === 3) return 0; // LFE excluded per BS.1770-4
    if (channelIndex >= 4) return 1.41; // Ls, Rs surround weight
    return 1.0; // L, R, C
  }
  return 1.0;
}

/**
 * Detects out-of-phase / inverted-polarity stereo audio (L ≈ -R) that cancels out
 * to near-silence when summed to mono in Discord or in-game voice chat.
 * If strong negative correlation (< -0.35) is detected, flips Channel 1 polarity in-place.
 */
export function fixPhaseInversionInPlace(buffer: AudioBuffer): boolean {
  if (buffer.numberOfChannels !== 2 || buffer.length < 256) {
    return false;
  }

  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const step = Math.max(1, Math.floor(buffer.length / 48000));

  let dot = 0;
  let sumL2 = 0;
  let sumR2 = 0;

  for (let i = 0; i < buffer.length; i += step) {
    const l = left[i];
    const r = right[i];
    dot += l * r;
    sumL2 += l * l;
    sumR2 += r * r;
  }

  const denom = Math.sqrt(sumL2 * sumR2);
  if (denom < 1e-6) {
    return false;
  }

  const correlation = dot / denom;
  if (correlation < -0.35) {
    for (let i = 0; i < right.length; i++) {
      right[i] = -right[i];
    }
    return true;
  }

  return false;
}

export interface LoudnessMeasurement {
  /** Gated integrated loudness in LUFS (ITU-R BS.1770-4 / EBU R128) */
  integratedLufs: number;
  /** Maximum sample peak in dBFS */
  peakDbfs: number;
  /** Linear peak amplitude (0..1+) */
  peakLinear: number;
}

/**
 * Measures Perceptual Integrated Loudness (LUFS) per ITU-R BS.1770-4 / EBU R128
 * across the specified AudioBuffer (or trimmed window).
 * Handles mono, stereo, multi-channel (5.1), and ultra-short SFX clips (< 400ms) accurately.
 */
export function measureIntegratedLufs(
  buffer: AudioBuffer,
  options?: { trimStart?: number; trimEnd?: number }
): LoudnessMeasurement {
  const sampleRate = buffer.sampleRate;
  const numChannels = Math.min(6, buffer.numberOfChannels);
  const startSec = clamp(options?.trimStart ?? 0, 0, buffer.duration);
  const endSec = clamp(options?.trimEnd ?? buffer.duration, startSec + 0.01, buffer.duration);

  const startSample = Math.floor(startSec * sampleRate);
  const endSample = Math.min(buffer.length, Math.ceil(endSec * sampleRate));
  const frameCount = Math.max(1, endSample - startSample);

  const stage1 = computeStage1HighShelf(sampleRate);
  const stage2 = computeStage2HighPass(sampleRate);

  const filteredChannels: Array<{ data: Float32Array; weight: number }> = [];
  let peakLinear = 0;

  for (let c = 0; c < numChannels; c++) {
    const raw = buffer.getChannelData(c).slice(startSample, endSample);
    for (let i = 0; i < raw.length; i++) {
      const a = Math.abs(raw[i]);
      if (a > peakLinear) peakLinear = a;
    }
    const weight = getChannelWeight(c, buffer.numberOfChannels);
    if (weight <= 0) continue;
    applyBiquadInPlace(raw, stage1);
    applyBiquadInPlace(raw, stage2);
    filteredChannels.push({ data: raw, weight });
  }

  const peakDbfs = peakLinear > 1e-7 ? 20 * Math.log10(peakLinear) : -120;

  // Compute mean square energy in 400ms blocks with 75% overlap (100ms hop)
  const blockSamples = Math.max(1, Math.round(0.4 * sampleRate));
  const hopSamples = Math.max(1, Math.round(0.1 * sampleRate));

  const blockLoudnesses: number[] = [];
  const blockEnergies: number[] = [];

  if (frameCount < blockSamples) {
    // Short SFX (< 400ms): compute K-weighted mean square over entire clip
    let sumEnergy = 0;
    for (const ch of filteredChannels) {
      let chSum = 0;
      for (let i = 0; i < frameCount; i++) {
        chSum += ch.data[i] * ch.data[i];
      }
      sumEnergy += ch.weight * (chSum / frameCount);
    }
    const lufs = sumEnergy > 1e-12 ? -0.691 + 10 * Math.log10(sumEnergy) : -70;
    return {
      integratedLufs: Number(clamp(lufs, -70, 0).toFixed(1)),
      peakDbfs: Number(clamp(peakDbfs, -120, 6).toFixed(1)),
      peakLinear,
    };
  }

  for (let pos = 0; pos + blockSamples <= frameCount; pos += hopSamples) {
    let blockEnergy = 0;
    for (const ch of filteredChannels) {
      let chSum = 0;
      for (let i = pos; i < pos + blockSamples; i++) {
        chSum += ch.data[i] * ch.data[i];
      }
      blockEnergy += ch.weight * (chSum / blockSamples);
    }
    const blockLufs = blockEnergy > 1e-12 ? -0.691 + 10 * Math.log10(blockEnergy) : -120;
    blockLoudnesses.push(blockLufs);
    blockEnergies.push(blockEnergy);
  }

  // Gate 1: Absolute threshold (-70 LUFS)
  let absSum = 0;
  let absCount = 0;
  for (let i = 0; i < blockLoudnesses.length; i++) {
    if (blockLoudnesses[i] > -70) {
      absSum += blockEnergies[i];
      absCount++;
    }
  }

  if (absCount === 0) {
    return {
      integratedLufs: -70,
      peakDbfs: Number(clamp(peakDbfs, -120, 6).toFixed(1)),
      peakLinear,
    };
  }

  const ungatedLufs = -0.691 + 10 * Math.log10(absSum / absCount);
  const relativeThreshold = ungatedLufs - 10;

  // Gate 2: Relative threshold (-10 LU below ungated average)
  let relSum = 0;
  let relCount = 0;
  for (let i = 0; i < blockLoudnesses.length; i++) {
    if (blockLoudnesses[i] > -70 && blockLoudnesses[i] > relativeThreshold) {
      relSum += blockEnergies[i];
      relCount++;
    }
  }

  const finalEnergy = relCount > 0 ? relSum / relCount : absSum / absCount;
  const integratedLufs = finalEnergy > 1e-12 ? -0.691 + 10 * Math.log10(finalEnergy) : -70;

  return {
    integratedLufs: Number(clamp(integratedLufs, -70, 0).toFixed(1)),
    peakDbfs: Number(clamp(peakDbfs, -120, 6).toFixed(1)),
    peakLinear,
  };
}

/**
 * Computes linear gain multiplier to bring a clip from measuredLufs to targetLufs,
 * capped safely within [-24 dB, +22 dB] (0.063x to 12.6x) so even very quiet user clips
 * match louder clips cleanly behind CuePad's true-peak limiter.
 */
export function computeLufsGainMultiplier(measuredLufs: number, targetLufs = -14): number {
  if (!Number.isFinite(measuredLufs) || measuredLufs <= -68) {
    return 1;
  }
  const deltaDb = clamp(targetLufs - measuredLufs, -24, 22);
  return Math.pow(10, deltaDb / 20);
}

/**
 * Smooth hyperbolic-tangent soft limiter above knee threshold (e.g. -1.0 dBTP = 0.891)
 * so LUFS loudness boosts preserve dynamics without harsh digital clipping.
 */
export function softLimitSample(sample: number, ceiling = 0.89125): number {
  const abs = Math.abs(sample);
  const knee = ceiling * 0.85;
  if (abs <= knee) return sample;
  const excess = abs - knee;
  const headroom = Math.max(0.001, ceiling - knee);
  const compressed = knee + headroom * Math.tanh(excess / headroom);
  return sample < 0 ? -compressed : compressed;
}
