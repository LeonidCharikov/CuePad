import type { FxPresetId } from '../types/soundpad';

export const FX_PRESET_IDS: readonly FxPresetId[] = [
  'off',
  'radio',
  'bass-boost',
  'reverb',
  'megaphone',
  'telephone',
] as const;

export interface FxChainHandle {
  input: AudioNode;
  output: AudioNode;
  dispose: () => void;
}

const reverbImpulseCache = new WeakMap<AudioContext, AudioBuffer>();
const shaperCurveCache = new Map<number, Float32Array<ArrayBuffer>>();

function getDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const existing = shaperCurveCache.get(amount);
  if (existing) return existing;

  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  shaperCurveCache.set(amount, curve);
  return curve;
}

/**
 * Generates and caches a smooth stereo hall reverb impulse response per AudioContext
 * using decorrelated exponential decay noise with high-frequency damping.
 */
function getReverbImpulse(ctx: AudioContext): AudioBuffer {
  const cached = reverbImpulseCache.get(ctx);
  if (cached) return cached;

  const sampleRate = ctx.sampleRate;
  const durationSec = 1.75;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, sampleRate);

  // Deterministic PRNG for clean, repeatable offline studio reverb
  let seed = 0x517cc1b7;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const decay = Math.pow(1 - t, 2.75);
      // Simple one-pole low-pass for warm room absorption
      lp = lp * 0.62 + nextRand() * 0.38;
      // Gentle pre-delay fade-in over first 18ms
      const attack = i < sampleRate * 0.018 ? i / (sampleRate * 0.018) : 1;
      data[i] = lp * decay * attack;
    }
  }

  reverbImpulseCache.set(ctx, impulse);
  return impulse;
}

/**
 * Builds an offline, zero-dependency Web Audio DSP FX chain for a given preset.
 * Always call handle.dispose() when swapping presets or ending a voice.
 */
export function buildFxChain(ctx: AudioContext, preset: FxPresetId): FxChainHandle {
  const nodes: AudioNode[] = [];
  const track = <T extends AudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const dispose = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    }
    nodes.length = 0;
  };

  if (preset === 'off') {
    const pass = track(ctx.createGain());
    pass.gain.value = 1.0;
    return { input: pass, output: pass, dispose };
  }

  if (preset === 'radio') {
    // Tactical Walkie-Talkie / Comms Radio
    const hpf = track(ctx.createBiquadFilter());
    hpf.type = 'highpass';
    hpf.frequency.value = 560;
    hpf.Q.value = 0.85;

    const midPeak = track(ctx.createBiquadFilter());
    midPeak.type = 'peaking';
    midPeak.frequency.value = 1480;
    midPeak.Q.value = 1.6;
    midPeak.gain.value = 6.5;

    const lpf = track(ctx.createBiquadFilter());
    lpf.type = 'lowpass';
    lpf.frequency.value = 2850;
    lpf.Q.value = 0.9;

    const shaper = track(ctx.createWaveShaper());
    shaper.curve = getDistortionCurve(16);
    shaper.oversample = '2x';

    const out = track(ctx.createGain());
    out.gain.value = 1.15;

    hpf.connect(midPeak);
    midPeak.connect(lpf);
    lpf.connect(shaper);
    shaper.connect(out);

    return { input: hpf, output: out, dispose };
  }

  if (preset === 'bass-boost') {
    // Heavy Bass Boost (tamed safely downstream by CuePad's true-peak limiter)
    const lowShelf = track(ctx.createBiquadFilter());
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 115;
    lowShelf.gain.value = 11.5;

    const subPunch = track(ctx.createBiquadFilter());
    subPunch.type = 'peaking';
    subPunch.frequency.value = 64;
    subPunch.Q.value = 1.05;
    subPunch.gain.value = 7.5;

    const shaper = track(ctx.createWaveShaper());
    shaper.curve = getDistortionCurve(12);
    shaper.oversample = '2x';

    const out = track(ctx.createGain());
    out.gain.value = 0.88;

    lowShelf.connect(subPunch);
    subPunch.connect(shaper);
    shaper.connect(out);

    return { input: lowShelf, output: out, dispose };
  }

  if (preset === 'reverb') {
    // Lush Hall / Cathedral Reverb (parallel dry + wet blend)
    const input = track(ctx.createGain());
    const dryGain = track(ctx.createGain());
    dryGain.gain.value = 0.78;

    const convolver = track(ctx.createConvolver());
    convolver.buffer = getReverbImpulse(ctx);

    const wetGain = track(ctx.createGain());
    wetGain.gain.value = 0.5;

    const out = track(ctx.createGain());
    out.gain.value = 1.0;

    input.connect(dryGain);
    dryGain.connect(out);

    input.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(out);

    return { input, output: out, dispose };
  }

  if (preset === 'megaphone') {
    // Crunchy Stadium Megaphone
    const hpf = track(ctx.createBiquadFilter());
    hpf.type = 'highpass';
    hpf.frequency.value = 720;
    hpf.Q.value = 0.9;

    const nasal = track(ctx.createBiquadFilter());
    nasal.type = 'peaking';
    nasal.frequency.value = 1900;
    nasal.Q.value = 2.0;
    nasal.gain.value = 9.5;

    const lpf = track(ctx.createBiquadFilter());
    lpf.type = 'lowpass';
    lpf.frequency.value = 3400;
    lpf.Q.value = 0.85;

    const shaper = track(ctx.createWaveShaper());
    shaper.curve = getDistortionCurve(38);
    shaper.oversample = '2x';

    const out = track(ctx.createGain());
    out.gain.value = 0.82;

    hpf.connect(nasal);
    nasal.connect(lpf);
    lpf.connect(shaper);
    shaper.connect(out);

    return { input: hpf, output: out, dispose };
  }

  // 'telephone' — Classic Lo-Fi Phone Line
  const hpf = track(ctx.createBiquadFilter());
  hpf.type = 'highpass';
  hpf.frequency.value = 380;
  hpf.Q.value = 1.1;

  const lpf = track(ctx.createBiquadFilter());
  lpf.type = 'lowpass';
  lpf.frequency.value = 2950;
  lpf.Q.value = 1.1;

  const shaper = track(ctx.createWaveShaper());
  shaper.curve = getDistortionCurve(8);
  shaper.oversample = '2x';

  const out = track(ctx.createGain());
  out.gain.value = 1.22;

  hpf.connect(lpf);
  lpf.connect(shaper);
  shaper.connect(out);

  return { input: hpf, output: out, dispose };
}
