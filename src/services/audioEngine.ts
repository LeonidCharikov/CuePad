import type {
  ActiveVoiceProgress,
  AudioInputDevice,
  AudioOutputDevice,
  FxPresetId,
  GlobalPlaybackMode,
  MicPassthroughStatus,
  NormalizeMode,
  SoundItem,
} from '../types/soundpad';
import { clamp, createId, encodeAudioBufferToWav, extractWaveformPeaks } from '../utils/audioMath';
import { buildFxChain, type FxChainHandle } from '../utils/dspFxChain';
import {
  computeLufsGainMultiplier,
  fixPhaseInversionInPlace,
  measureIntegratedLufs,
  type LoudnessMeasurement,
} from '../utils/lufsNormalizer';
import { getAudioBlob } from './idbStorage';

interface SinkAwareAudioContext extends AudioContext {
  setSinkId?: (sinkId: string) => Promise<void>;
}

interface ActiveVoice {
  voiceId: string;
  soundId: string;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  voiceFx?: FxChainHandle;
  monitorSource?: AudioBufferSourceNode;
  monitorGain?: GainNode;
  monitorVoiceFx?: FxChainHandle;
  contextStartTime: number;
  trimStart: number;
  trimEnd: number;
  playbackRate: number;
  loop: boolean;
  fadeOut: number;
  startedAtMs: number;
  releasing: boolean;
}

type VoiceListener = (voices: ActiveVoiceProgress[]) => void;
type MicStatusListener = (status: MicPassthroughStatus) => void;

const VIRTUAL_CABLE_OUT_RE = /(cable input|vb-audio|voicemeeter input|blackhole|virtual audio)/i;
const VIRTUAL_CABLE_IN_RE = /(cable output|vb-audio|voicemeeter out|blackhole)/i;

export function isVirtualCableOutputLabel(label: string): boolean {
  return VIRTUAL_CABLE_OUT_RE.test(label);
}

export function isVirtualCableInputLabel(label: string): boolean {
  return VIRTUAL_CABLE_IN_RE.test(label);
}

class CuePadAudioEngine {
  private ctx: SinkAwareAudioContext | null = null;
  private monitorCtx: SinkAwareAudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFxChain: FxChainHandle | null = null;
  private duckGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private monitorGain: GainNode | null = null;
  private monitorFxChain: FxChainHandle | null = null;
  private monitorDuckGain: GainNode | null = null;
  private monitorLimiter: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserScratch: Uint8Array<ArrayBuffer> | null = null;
  private bufferCache = new Map<string, { buffer: AudioBuffer; byteSize: number; lufs: number }>();
  private trimLufsCache = new Map<string, number>();
  private lastPlayedBlobBySoundId = new Map<string, string>();
  private cachedBytes = 0;
  private readonly maxCacheBytes = 64 * 1024 * 1024; // 64 MB decoded PCM cap
  private readonly maxCacheEntries = 48;
  private activeVoices = new Map<string, ActiveVoice>();
  private listeners = new Set<VoiceListener>();
  private micListeners = new Set<MicStatusListener>();
  private rafId: number | null = null;
  private lastEmitMs = 0;

  // Mic Passthrough Mixer state (routed ONLY into Primary Output, never Local Monitor)
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micGainNode: GainNode | null = null;
  private micFxChain: FxChainHandle | null = null;
  private micLimiter: DynamicsCompressorNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micScratch: Uint8Array<ArrayBuffer> | null = null;
  private micEnabled = false;
  private micInputDeviceId = 'default';
  private micVolume = 1.0;
  private micNoiseSuppression = false;
  private micFxPreset: FxPresetId = 'off';
  private micConfigToken = 0;
  private micStatus: MicPassthroughStatus = {
    active: false,
    deviceLabel: null,
    error: null,
  };

  // Real-time DSP FX & Auto-Ducking state
  private soundFxPreset: FxPresetId = 'off';
  private autoDuckingEnabled = false;
  private autoDuckingDepth = 0.35;
  private duckTimerId: number | null = null;
  private lastMicVoiceMs = 0;
  private isCurrentlyDucked = false;

  private masterVolume = 1.0;
  private muted = false;
  private playbackMode: GlobalPlaybackMode = 'overlap';
  private outputDeviceId = 'default';
  private monitorDeviceId = 'default';
  private enableMonitor = false;
  private autoNormalizeLoudness = true;
  private targetLufs = -14;

  private createSafetyLimiter(context: AudioContext): DynamicsCompressorNode {
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -2.0;
    limiter.knee.value = 6.0;
    limiter.ratio.value = 12.0;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
    return limiter;
  }

  private ensureContext(): SinkAwareAudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' }) as SinkAwareAudioContext;
      this.masterGain = this.ctx.createGain();
      this.masterFxChain = buildFxChain(this.ctx, this.soundFxPreset);
      this.duckGain = this.ctx.createGain();
      this.duckGain.gain.value = 1.0;
      this.masterLimiter = this.createSafetyLimiter(this.ctx);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;

      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.masterFxChain.input);
      this.masterFxChain.output.connect(this.duckGain);
      this.duckGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      if (this.outputDeviceId && this.outputDeviceId !== 'default') {
        void this.applySinkId(this.ctx, this.outputDeviceId);
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private ensureMonitorContext(): SinkAwareAudioContext | null {
    if (!this.enableMonitor) return null;
    if (this.monitorDeviceId === this.outputDeviceId) return null;

    if (!this.monitorCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.monitorCtx = new AudioCtx({ latencyHint: 'interactive' }) as SinkAwareAudioContext;
      this.monitorGain = this.monitorCtx.createGain();
      this.monitorFxChain = buildFxChain(this.monitorCtx, this.soundFxPreset);
      this.monitorDuckGain = this.monitorCtx.createGain();
      this.monitorDuckGain.gain.value = 1.0;
      this.monitorLimiter = this.createSafetyLimiter(this.monitorCtx);
      this.monitorGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.monitorGain.connect(this.monitorFxChain.input);
      this.monitorFxChain.output.connect(this.monitorDuckGain);
      this.monitorDuckGain.connect(this.monitorLimiter);
      this.monitorLimiter.connect(this.monitorCtx.destination);

      if (this.monitorDeviceId && this.monitorDeviceId !== 'default') {
        void this.applySinkId(this.monitorCtx, this.monitorDeviceId);
      }
    }

    if (this.monitorCtx.state === 'suspended') {
      void this.monitorCtx.resume();
    }

    return this.monitorCtx;
  }

  private rebuildMasterFxChains(): void {
    if (this.ctx && this.masterGain && this.duckGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore
      }
      this.masterFxChain?.dispose();
      this.masterFxChain = buildFxChain(this.ctx, this.soundFxPreset);
      this.masterGain.connect(this.masterFxChain.input);
      this.masterFxChain.output.connect(this.duckGain);
    }

    if (this.monitorCtx && this.monitorGain && this.monitorDuckGain) {
      try {
        this.monitorGain.disconnect();
      } catch {
        // Ignore
      }
      this.monitorFxChain?.dispose();
      this.monitorFxChain = buildFxChain(this.monitorCtx, this.soundFxPreset);
      this.monitorGain.connect(this.monitorFxChain.input);
      this.monitorFxChain.output.connect(this.monitorDuckGain);
    }
  }

  private rebuildMicFxChain(): void {
    if (!this.ctx || !this.micGainNode || !this.micLimiter) return;
    try {
      this.micGainNode.disconnect();
    } catch {
      // Ignore
    }
    this.micFxChain?.dispose();
    this.micFxChain = buildFxChain(this.ctx, this.micFxPreset);
    this.micGainNode.connect(this.micFxChain.input);
    this.micFxChain.output.connect(this.micLimiter);
  }

  private setDuckTarget(target: number, timeConstant: number): void {
    if (this.duckGain && this.ctx) {
      this.duckGain.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
    }
    if (this.monitorDuckGain && this.monitorCtx) {
      this.monitorDuckGain.gain.setTargetAtTime(target, this.monitorCtx.currentTime, timeConstant);
    }
  }

  private syncDuckingLoop(): void {
    const shouldRun = this.autoDuckingEnabled && this.micStatus.active;
    if (!shouldRun) {
      if (this.duckTimerId !== null) {
        window.clearInterval(this.duckTimerId);
        this.duckTimerId = null;
      }
      if (this.isCurrentlyDucked) {
        this.isCurrentlyDucked = false;
        this.setDuckTarget(1.0, 0.08);
      }
      return;
    }

    if (this.duckTimerId !== null) return;

    this.duckTimerId = window.setInterval(() => {
      if (!this.autoDuckingEnabled || !this.micStatus.active) {
        this.syncDuckingLoop();
        return;
      }
      const micLevel = this.getMicLevel();
      const now = performance.now();
      if (micLevel > 0.085) {
        this.lastMicVoiceMs = now;
        if (!this.isCurrentlyDucked) {
          this.isCurrentlyDucked = true;
          this.setDuckTarget(this.autoDuckingDepth, 0.035);
        }
      } else if (this.isCurrentlyDucked && now - this.lastMicVoiceMs > 320) {
        this.isCurrentlyDucked = false;
        this.setDuckTarget(1.0, 0.16);
      }
    }, 35);
  }

  private async applySinkId(context: SinkAwareAudioContext | null, sinkId: string): Promise<void> {
    if (!context || typeof context.setSinkId !== 'function') return;
    try {
      await context.setSinkId(sinkId === 'default' ? '' : sinkId);
    } catch {
      // Ignore unsupported sinkId or permission issues gracefully
    }
  }

  public supportsOutputRouting(): boolean {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Boolean(AudioCtx && 'setSinkId' in AudioCtx.prototype);
  }

  public async listOutputDevices(): Promise<AudioOutputDevice[]> {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
      return [{ deviceId: 'default', label: 'System Default Output' }];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices
        .filter((d) => d.kind === 'audiooutput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label:
            d.label ||
            (d.deviceId === 'default' ? 'System Default Output' : `Audio Output ${idx + 1}`),
        }));

      if (outputs.length === 0) {
        return [{ deviceId: 'default', label: 'System Default Output' }];
      }
      return outputs;
    } catch {
      return [{ deviceId: 'default', label: 'System Default Output' }];
    }
  }

  public async listInputDevices(): Promise<AudioInputDevice[]> {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
      return [{ deviceId: 'default', label: 'System Default Microphone' }];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label:
            d.label ||
            (d.deviceId === 'default' ? 'System Default Microphone' : `Microphone ${idx + 1}`),
        }));

      if (inputs.length === 0) {
        return [{ deviceId: 'default', label: 'System Default Microphone' }];
      }
      return inputs;
    } catch {
      return [{ deviceId: 'default', label: 'System Default Microphone' }];
    }
  }

  /**
   * Requests microphone permission briefly so WebView2/Chromium exposes real device names
   * (e.g. "CABLE Input (VB-Audio Virtual Cable)" and your physical microphone).
   */
  public async unlockDeviceLabels(): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      tempStream.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      return false;
    }
  }

  public getMicStatus(): MicPassthroughStatus {
    return this.micStatus;
  }

  public subscribeMicStatus(listener: MicStatusListener): () => void {
    this.micListeners.add(listener);
    listener(this.micStatus);
    return () => {
      this.micListeners.delete(listener);
    };
  }

  private emitMicStatus(next: MicPassthroughStatus): void {
    this.micStatus = next;
    for (const listener of this.micListeners) {
      listener(this.micStatus);
    }
    this.syncDuckingLoop();
  }

  public stopMicPassthrough(): void {
    this.micConfigToken++;
    this.micEnabled = false;
    this.teardownMicNodes();
    this.emitMicStatus({ active: false, deviceLabel: null, error: null });
  }

  private teardownMicNodes(): void {
    try {
      this.micSource?.disconnect();
      this.micGainNode?.disconnect();
      this.micFxChain?.dispose();
      this.micLimiter?.disconnect();
      this.micAnalyser?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.micSource = null;
    this.micGainNode = null;
    this.micFxChain = null;
    this.micLimiter = null;
    this.micAnalyser = null;

    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => track.stop());
      this.micStream = null;
    }
  }

  /**
   * Configures the built-in Mic Passthrough Mixer.
   * Mixes the user's real microphone ONLY into Primary Output (this.ctx -> e.g. VB-Cable Input),
   * never into Local Monitor headphones, so teammates hear Voice + Soundboard with zero self-echo.
   */
  public async configureMicPassthrough(options: {
    enabled: boolean;
    deviceId: string;
    volume: number;
    noiseSuppression: boolean;
  }): Promise<MicPassthroughStatus> {
    const clampedVol = clamp(options.volume, 0, 2.0);
    const needsRestart =
      options.enabled &&
      (!this.micStream ||
        !this.micEnabled ||
        options.deviceId !== this.micInputDeviceId ||
        options.noiseSuppression !== this.micNoiseSuppression);

    this.micVolume = clampedVol;
    this.micInputDeviceId = options.deviceId || 'default';
    this.micNoiseSuppression = options.noiseSuppression;

    if (!options.enabled) {
      this.stopMicPassthrough();
      return this.micStatus;
    }

    if (!needsRestart && this.micGainNode && this.ctx) {
      this.micGainNode.gain.setTargetAtTime(clampedVol, this.ctx.currentTime, 0.015);
      return this.micStatus;
    }

    const token = ++this.micConfigToken;
    this.micEnabled = true;
    this.teardownMicNodes();

    if (!navigator.mediaDevices?.getUserMedia) {
      const errStatus: MicPassthroughStatus = {
        active: false,
        deviceLabel: null,
        error: 'Microphone capture is unavailable in this environment.',
      };
      this.emitMicStatus(errStatus);
      return errStatus;
    }

    try {
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: options.noiseSuppression,
        noiseSuppression: options.noiseSuppression,
        autoGainControl: false,
      };
      if (this.micInputDeviceId && this.micInputDeviceId !== 'default') {
        audioConstraints.deviceId = { exact: this.micInputDeviceId };
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false,
      });

      if (token !== this.micConfigToken) {
        stream.getTracks().forEach((t) => t.stop());
        return this.micStatus;
      }

      const ctx = this.ensureContext();
      const source = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      gain.gain.value = clampedVol;

      const fxChain = buildFxChain(ctx, this.micFxPreset);
      const limiter = this.createSafetyLimiter(ctx);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;

      source.connect(gain);
      gain.connect(fxChain.input);
      fxChain.output.connect(limiter);
      limiter.connect(analyser);
      // Connect directly to Primary Output destination (bypasses soundboard mute & never hits monitorCtx)
      analyser.connect(ctx.destination);

      this.micStream = stream;
      this.micSource = source;
      this.micGainNode = gain;
      this.micFxChain = fxChain;
      this.micLimiter = limiter;
      this.micAnalyser = analyser;

      const track = stream.getAudioTracks()[0];
      if (track) {
        track.onended = () => {
          if (token === this.micConfigToken && this.micEnabled) {
            this.teardownMicNodes();
            this.emitMicStatus({
              active: false,
              deviceLabel: null,
              error: 'Microphone stream disconnected.',
            });
          }
        };
      }

      const okStatus: MicPassthroughStatus = {
        active: true,
        deviceLabel: track?.label || 'Microphone',
        error: null,
      };
      this.emitMicStatus(okStatus);
      return okStatus;
    } catch (err) {
      if (token !== this.micConfigToken) return this.micStatus;
      this.micEnabled = false;
      this.teardownMicNodes();
      const errStatus: MicPassthroughStatus = {
        active: false,
        deviceLabel: null,
        error:
          err instanceof Error
            ? err.message
            : 'Microphone permission was denied or device could not be opened.',
      };
      this.emitMicStatus(errStatus);
      return errStatus;
    }
  }

  public getMicLevel(): number {
    if (!this.micAnalyser || !this.micStatus.active) return 0;
    const binCount = this.micAnalyser.frequencyBinCount;
    if (!this.micScratch || this.micScratch.length !== binCount) {
      this.micScratch = new Uint8Array(new ArrayBuffer(binCount));
    }
    this.micAnalyser.getByteTimeDomainData(this.micScratch);
    let sumSq = 0;
    for (let i = 0; i < binCount; i++) {
      const norm = (this.micScratch[i] - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / binCount);
    return clamp(rms * 3.0, 0, 1);
  }

  public configure(options: {
    masterVolume?: number;
    muted?: boolean;
    playbackMode?: GlobalPlaybackMode;
    outputDeviceId?: string;
    monitorDeviceId?: string;
    enableMonitor?: boolean;
    autoNormalizeLoudness?: boolean;
    targetLufs?: number;
    micFxPreset?: FxPresetId;
    soundFxPreset?: FxPresetId;
    autoDuckingEnabled?: boolean;
    autoDuckingDepth?: number;
  }): void {
    if (options.masterVolume !== undefined) {
      this.masterVolume = clamp(options.masterVolume, 0, 1.5);
    }
    if (options.muted !== undefined) {
      this.muted = options.muted;
    }
    if (options.playbackMode !== undefined) {
      this.playbackMode = options.playbackMode;
    }
    if (options.autoNormalizeLoudness !== undefined) {
      this.autoNormalizeLoudness = options.autoNormalizeLoudness;
    }
    if (options.targetLufs !== undefined && Number.isFinite(options.targetLufs)) {
      this.targetLufs = clamp(options.targetLufs, -24, -6);
    }
    if (options.micFxPreset !== undefined && options.micFxPreset !== this.micFxPreset) {
      this.micFxPreset = options.micFxPreset;
      this.rebuildMicFxChain();
    }
    if (options.soundFxPreset !== undefined && options.soundFxPreset !== this.soundFxPreset) {
      this.soundFxPreset = options.soundFxPreset;
      this.rebuildMasterFxChains();
    }
    if (options.autoDuckingDepth !== undefined) {
      this.autoDuckingDepth = clamp(options.autoDuckingDepth, 0.1, 0.85);
      if (this.isCurrentlyDucked) {
        this.setDuckTarget(this.autoDuckingDepth, 0.05);
      }
    }
    if (options.autoDuckingEnabled !== undefined) {
      this.autoDuckingEnabled = options.autoDuckingEnabled;
      this.syncDuckingLoop();
    }

    const effectiveGain = this.muted ? 0 : this.masterVolume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(effectiveGain, this.ctx.currentTime, 0.015);
    }
    if (this.monitorGain && this.monitorCtx) {
      this.monitorGain.gain.setTargetAtTime(effectiveGain, this.monitorCtx.currentTime, 0.015);
    }

    if (options.outputDeviceId !== undefined && options.outputDeviceId !== this.outputDeviceId) {
      this.outputDeviceId = options.outputDeviceId;
      void this.applySinkId(this.ctx, this.outputDeviceId);
    }

    if (options.monitorDeviceId !== undefined && options.monitorDeviceId !== this.monitorDeviceId) {
      this.monitorDeviceId = options.monitorDeviceId;
      void this.applySinkId(this.monitorCtx, this.monitorDeviceId);
    }

    if (options.enableMonitor !== undefined) {
      this.enableMonitor = options.enableMonitor;
    }
  }

  private estimateBufferBytes(buffer: AudioBuffer): number {
    return buffer.length * buffer.numberOfChannels * 4;
  }

  private putCachedBuffer(soundId: string, buffer: AudioBuffer, lufs: number): void {
    const existing = this.bufferCache.get(soundId);
    if (existing) {
      this.cachedBytes -= existing.byteSize;
      this.bufferCache.delete(soundId);
    }

    const byteSize = this.estimateBufferBytes(buffer);
    this.bufferCache.set(soundId, { buffer, byteSize, lufs });
    this.cachedBytes += byteSize;

    // Evict least-recently-used idle buffers when memory budget is exceeded
    if (this.cachedBytes > this.maxCacheBytes || this.bufferCache.size > this.maxCacheEntries) {
      const playingIds = new Set<string>();
      for (const v of this.activeVoices.values()) {
        playingIds.add(v.soundId);
      }
      for (const [key, entry] of this.bufferCache.entries()) {
        if (this.cachedBytes <= this.maxCacheBytes && this.bufferCache.size <= this.maxCacheEntries) {
          break;
        }
        if (key === soundId || playingIds.has(key)) continue;
        this.bufferCache.delete(key);
        this.cachedBytes = Math.max(0, this.cachedBytes - entry.byteSize);
      }
    }
  }

  public invalidateCache(soundId: string): void {
    const existing = this.bufferCache.get(soundId);
    if (existing) {
      this.cachedBytes = Math.max(0, this.cachedBytes - existing.byteSize);
      this.bufferCache.delete(soundId);
    }
    for (const key of this.trimLufsCache.keys()) {
      if (key.startsWith(`${soundId}:`)) {
        this.trimLufsCache.delete(key);
      }
    }
  }

  public isSoundPlaying(soundId: string): boolean {
    for (const v of this.activeVoices.values()) {
      if (v.soundId === soundId && !v.releasing) return true;
    }
    return false;
  }

  public async decodeArrayBuffer(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    return ctx.decodeAudioData(arrayBuffer.slice(0));
  }

  public async decodeBlob(
    blob: Blob
  ): Promise<{ buffer: AudioBuffer; duration: number; peaks: number[]; lufs: number }> {
    const arrayBuffer = await blob.arrayBuffer();
    const buffer = await this.decodeArrayBuffer(arrayBuffer);
    // Auto-fix inverted-phase stereo files so they never cancel to silence in Discord/game mono voice chat
    fixPhaseInversionInPlace(buffer);
    const peaks = extractWaveformPeaks(buffer, 120);
    const { integratedLufs } = measureIntegratedLufs(buffer);
    return {
      buffer,
      duration: buffer.duration,
      peaks,
      lufs: integratedLufs,
    };
  }

  private async getBufferEntry(
    soundId: string
  ): Promise<{ buffer: AudioBuffer; lufs: number } | null> {
    const cached = this.bufferCache.get(soundId);
    if (cached) {
      // Refresh LRU position
      this.bufferCache.delete(soundId);
      this.bufferCache.set(soundId, cached);
      return { buffer: cached.buffer, lufs: cached.lufs };
    }

    const blob = await getAudioBlob(soundId);
    if (!blob) return null;

    const { buffer, lufs } = await this.decodeBlob(blob);
    this.putCachedBuffer(soundId, buffer, lufs);
    return { buffer, lufs };
  }

  public async getBuffer(soundId: string): Promise<AudioBuffer | null> {
    const entry = await this.getBufferEntry(soundId);
    return entry ? entry.buffer : null;
  }

  /**
   * Measures ITU-R BS.1770-4 Integrated Loudness (LUFS) for a sound or trimmed range.
   */
  public async measureSoundLufs(
    soundId: string,
    trimStart?: number,
    trimEnd?: number
  ): Promise<LoudnessMeasurement | null> {
    const buffer = await this.getBuffer(soundId);
    if (!buffer) return null;
    return measureIntegratedLufs(buffer, { trimStart, trimEnd });
  }

  public async playSound(
    sound: SoundItem,
    overrides?: {
      blobId?: string;
      trimStart?: number;
      trimEnd?: number;
      fadeIn?: number;
      fadeOut?: number;
      volume?: number;
      playbackRate?: number;
      loop?: boolean;
      fxPreset?: FxPresetId;
      forceSingle?: boolean;
    }
  ): Promise<string | null> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore resume errors in restricted contexts
      }
    }

    // Multi-Clip Randomizer: pick non-repeating variation unless an explicit blobId override was passed
    let targetBlobId = overrides?.blobId ?? sound.id;
    if (!overrides?.blobId && sound.variations && sound.variations.length > 0) {
      const pool = [sound.id, ...sound.variations.map((v) => v.id)];
      const lastPlayed = this.lastPlayedBlobBySoundId.get(sound.id);
      const candidates = pool.length > 1 && lastPlayed ? pool.filter((id) => id !== lastPlayed) : pool;
      targetBlobId = candidates[Math.floor(Math.random() * candidates.length)] ?? sound.id;
      this.lastPlayedBlobBySoundId.set(sound.id, targetBlobId);
    }

    const isPrimaryClip = targetBlobId === sound.id;
    const entry = await this.getBufferEntry(targetBlobId);
    if (!entry || !this.masterGain) return null;
    const { buffer, lufs: fullBufferLufs } = entry;

    if (this.playbackMode === 'single' || overrides?.forceSingle) {
      this.stopAll();
    }

    const trimStart = isPrimaryClip
      ? clamp(overrides?.trimStart ?? sound.trimStart, 0, Math.max(0, buffer.duration - 0.05))
      : 0;
    const rawEnd = isPrimaryClip ? (overrides?.trimEnd ?? sound.trimEnd) : buffer.duration;
    const trimEnd = clamp(rawEnd > trimStart ? rawEnd : buffer.duration, trimStart + 0.05, buffer.duration);
    const clipDuration = trimEnd - trimStart;
    const playbackRate = clamp(overrides?.playbackRate ?? sound.playbackRate ?? 1, 0.5, 2.0);
    const playDurationSec = clipDuration / playbackRate;
    const userVolume = clamp(overrides?.volume ?? sound.volume, 0, 2.0);
    const loop = overrides?.loop ?? sound.loop;
    const perVoiceFxPreset: FxPresetId = overrides?.fxPreset ?? sound.fxPreset ?? 'off';

    // Real-time perceptual LUFS auto-leveling so quiet and loud user clips match consistently
    let autoLufsGain = 1.0;
    if (this.autoNormalizeLoudness) {
      const isTrimmed = trimStart > 0.02 || trimEnd < buffer.duration - 0.02;
      let clipLufs = fullBufferLufs;
      if (isTrimmed) {
        const trimKey = `${targetBlobId}:${trimStart.toFixed(2)}:${trimEnd.toFixed(2)}`;
        const cachedTrimLufs = this.trimLufsCache.get(trimKey);
        if (cachedTrimLufs !== undefined) {
          clipLufs = cachedTrimLufs;
        } else {
          clipLufs = measureIntegratedLufs(buffer, { trimStart, trimEnd }).integratedLufs;
          if (this.trimLufsCache.size > 128) {
            this.trimLufsCache.clear();
          }
          this.trimLufsCache.set(trimKey, clipLufs);
        }
      }
      autoLufsGain = computeLufsGainMultiplier(clipLufs, this.targetLufs);
    }

    // Combined gain safely guarded by masterLimiter & monitorLimiter (-2 dBFS true-peak ceiling)
    const effectiveVolume = clamp(userVolume * autoLufsGain, 0, 16.0);

    const rawFadeIn = clamp(overrides?.fadeIn ?? sound.fadeIn, 0, playDurationSec);
    const rawFadeOut = clamp(overrides?.fadeOut ?? sound.fadeOut, 0, playDurationSec);

    let fadeIn = rawFadeIn;
    let fadeOut = rawFadeOut;
    if (fadeIn + fadeOut > playDurationSec && playDurationSec > 0) {
      const ratio = playDurationSec / (fadeIn + fadeOut);
      fadeIn *= ratio;
      fadeOut *= ratio;
    }

    const now = ctx.currentTime + 0.005;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = playbackRate;
    source.loop = loop;
    if (loop) {
      source.loopStart = trimStart;
      source.loopEnd = trimEnd;
    }

    const gainNode = ctx.createGain();
    this.scheduleEnvelope(gainNode, now, effectiveVolume, fadeIn, fadeOut, playDurationSec, loop);

    let voiceFx: FxChainHandle | undefined;
    if (perVoiceFxPreset !== 'off') {
      voiceFx = buildFxChain(ctx, perVoiceFxPreset);
      source.connect(voiceFx.input);
      voiceFx.output.connect(gainNode);
    } else {
      source.connect(gainNode);
    }
    gainNode.connect(this.masterGain);

    let monitorSource: AudioBufferSourceNode | undefined;
    let monitorGain: GainNode | undefined;
    let monitorVoiceFx: FxChainHandle | undefined;
    const monCtx = this.ensureMonitorContext();
    if (monCtx && this.monitorGain) {
      if (monCtx.state === 'suspended') {
        try {
          await monCtx.resume();
        } catch {
          // Ignore resume errors
        }
      }
      const monNow = monCtx.currentTime + 0.005;
      monitorSource = monCtx.createBufferSource();
      monitorSource.buffer = buffer;
      monitorSource.playbackRate.value = playbackRate;
      monitorSource.loop = loop;
      if (loop) {
        monitorSource.loopStart = trimStart;
        monitorSource.loopEnd = trimEnd;
      }
      monitorGain = monCtx.createGain();
      this.scheduleEnvelope(monitorGain, monNow, effectiveVolume, fadeIn, fadeOut, playDurationSec, loop);
      if (perVoiceFxPreset !== 'off') {
        monitorVoiceFx = buildFxChain(monCtx, perVoiceFxPreset);
        monitorSource.connect(monitorVoiceFx.input);
        monitorVoiceFx.output.connect(monitorGain);
      } else {
        monitorSource.connect(monitorGain);
      }
      monitorGain.connect(this.monitorGain);

      if (loop) {
        monitorSource.start(monNow, trimStart);
      } else {
        monitorSource.start(monNow, trimStart, clipDuration);
      }
    }

    const voiceId = createId('v');
    const voice: ActiveVoice = {
      voiceId,
      soundId: sound.id,
      source,
      gainNode,
      voiceFx,
      monitorSource,
      monitorGain,
      monitorVoiceFx,
      contextStartTime: now,
      trimStart,
      trimEnd,
      playbackRate,
      loop,
      fadeOut: rawFadeOut,
      startedAtMs: performance.now(),
      releasing: false,
    };

    this.activeVoices.set(voiceId, voice);

    source.onended = () => {
      this.cleanupVoice(voiceId);
    };

    if (loop) {
      source.start(now, trimStart);
    } else {
      source.start(now, trimStart, clipDuration);
    }

    this.startTicker();
    this.emitVoices();
    return voiceId;
  }

  private scheduleEnvelope(
    gainNode: GainNode,
    startTime: number,
    targetVolume: number,
    fadeIn: number,
    fadeOut: number,
    playDurationSec: number,
    loop: boolean
  ): void {
    const gain = gainNode.gain;
    gain.cancelScheduledValues(startTime);

    if (fadeIn > 0.008) {
      gain.setValueAtTime(0.0001, startTime);
      gain.linearRampToValueAtTime(targetVolume, startTime + fadeIn);
    } else {
      gain.setValueAtTime(targetVolume, startTime);
    }

    if (!loop && fadeOut > 0.008) {
      const fadeOutStart = Math.max(startTime + fadeIn, startTime + playDurationSec - fadeOut);
      gain.setValueAtTime(targetVolume, fadeOutStart);
      gain.linearRampToValueAtTime(0.0001, startTime + playDurationSec);
    }
  }

  /**
   * Smoothly fades out a sound on key/button release for Hold-to-Play mode.
   */
  public releaseSound(soundId: string, overrideFadeOutSec?: number): void {
    for (const voice of this.activeVoices.values()) {
      if (voice.soundId === soundId && !voice.releasing) {
        const releaseSec = clamp(
          overrideFadeOutSec ?? (voice.fadeOut > 0.03 ? voice.fadeOut : 0.09),
          0.03,
          4.0
        );
        this.fadeOutAndStopVoice(voice, releaseSec);
      }
    }
  }

  private fadeOutAndStopVoice(voice: ActiveVoice, releaseSec: number): void {
    voice.releasing = true;
    try {
      if (this.ctx) {
        const now = this.ctx.currentTime;
        const currentGain = Math.max(0.0001, voice.gainNode.gain.value);
        voice.gainNode.gain.cancelScheduledValues(now);
        voice.gainNode.gain.setValueAtTime(currentGain, now);
        voice.gainNode.gain.linearRampToValueAtTime(0.0001, now + releaseSec);
        voice.source.stop(now + releaseSec + 0.015);
      } else {
        voice.source.stop();
      }
    } catch {
      this.cleanupVoice(voice.voiceId);
    }

    if (voice.monitorSource && voice.monitorGain && this.monitorCtx) {
      try {
        const monNow = this.monitorCtx.currentTime;
        const monVal = Math.max(0.0001, voice.monitorGain.gain.value);
        voice.monitorGain.gain.cancelScheduledValues(monNow);
        voice.monitorGain.gain.setValueAtTime(monVal, monNow);
        voice.monitorGain.gain.linearRampToValueAtTime(0.0001, monNow + releaseSec);
        voice.monitorSource.stop(monNow + releaseSec + 0.015);
      } catch {
        // Ignore
      }
    }
  }

  public stopSound(soundId: string): void {
    for (const [voiceId, voice] of this.activeVoices.entries()) {
      if (voice.soundId === soundId) {
        this.stopVoice(voiceId);
      }
    }
  }

  public stopVoice(voiceId: string): void {
    const voice = this.activeVoices.get(voiceId);
    if (!voice) return;

    try {
      if (this.ctx) {
        const now = this.ctx.currentTime;
        voice.gainNode.gain.cancelScheduledValues(now);
        voice.gainNode.gain.setTargetAtTime(0.0001, now, 0.015);
        voice.source.stop(now + 0.04);
      } else {
        voice.source.stop();
      }
    } catch {
      // Source may already be stopped
    }

    if (voice.monitorSource && voice.monitorGain && this.monitorCtx) {
      try {
        const monNow = this.monitorCtx.currentTime;
        voice.monitorGain.gain.cancelScheduledValues(monNow);
        voice.monitorGain.gain.setTargetAtTime(0.0001, monNow, 0.015);
        voice.monitorSource.stop(monNow + 0.04);
      } catch {
        // Ignore
      }
    }

    this.cleanupVoice(voiceId);
  }

  public stopAll(): void {
    const ids = Array.from(this.activeVoices.keys());
    for (const id of ids) {
      this.stopVoice(id);
    }
  }

  private cleanupVoice(voiceId: string): void {
    const voice = this.activeVoices.get(voiceId);
    if (!voice) return;
    this.activeVoices.delete(voiceId);
    try {
      voice.source.disconnect();
      voice.voiceFx?.dispose();
      voice.gainNode.disconnect();
      voice.monitorSource?.disconnect();
      voice.monitorVoiceFx?.dispose();
      voice.monitorGain?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.emitVoices();
    if (this.activeVoices.size === 0 && this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public subscribeVoices(listener: VoiceListener): () => void {
    this.listeners.add(listener);
    listener(this.getActiveVoiceProgress());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getActiveVoiceProgress(): ActiveVoiceProgress[] {
    if (!this.ctx || this.activeVoices.size === 0) return [];
    const now = this.ctx.currentTime;
    const list: ActiveVoiceProgress[] = [];

    for (const voice of this.activeVoices.values()) {
      const elapsedAudioSec = Math.max(0, (now - voice.contextStartTime) * voice.playbackRate);
      const clipLen = Math.max(0.01, voice.trimEnd - voice.trimStart);
      const posInClip = voice.loop ? elapsedAudioSec % clipLen : Math.min(clipLen, elapsedAudioSec);
      list.push({
        soundId: voice.soundId,
        voiceId: voice.voiceId,
        progress: clamp(posInClip / clipLen, 0, 1),
        currentTime: voice.trimStart + posInClip,
        startedAt: voice.startedAtMs,
      });
    }

    return list;
  }

  public getMasterLevel(): number {
    if (!this.analyser || this.activeVoices.size === 0 || this.muted) return 0;
    const binCount = this.analyser.frequencyBinCount;
    if (!this.analyserScratch || this.analyserScratch.length !== binCount) {
      this.analyserScratch = new Uint8Array(new ArrayBuffer(binCount));
    }
    this.analyser.getByteTimeDomainData(this.analyserScratch);
    let sumSq = 0;
    for (let i = 0; i < binCount; i++) {
      const norm = (this.analyserScratch[i] - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / binCount);
    return clamp(rms * 2.4, 0, 1);
  }

  /**
   * Destructively crops & optionally normalizes (Perceptual LUFS or Peak) into a compact WAV Blob.
   */
  public async renderCroppedWav(
    soundId: string,
    options: {
      trimStart: number;
      trimEnd: number;
      normalizeMode: NormalizeMode;
      targetLufs?: number;
      bakeFades: boolean;
      fadeIn: number;
      fadeOut: number;
    }
  ): Promise<{ blob: Blob; duration: number; peaks: number[]; lufs: number } | null> {
    const buffer = await this.getBuffer(soundId);
    if (!buffer) return null;

    let gainMultiplier: number | undefined;
    let softLimit = false;

    if (options.normalizeMode === 'lufs') {
      const measured = measureIntegratedLufs(buffer, {
        trimStart: options.trimStart,
        trimEnd: options.trimEnd,
      });
      gainMultiplier = computeLufsGainMultiplier(measured.integratedLufs, options.targetLufs ?? -14);
      softLimit = true;
    }

    const wavBlob = encodeAudioBufferToWav(buffer, {
      trimStart: options.trimStart,
      trimEnd: options.trimEnd,
      normalize: options.normalizeMode === 'peak',
      gainMultiplier,
      softLimit,
      fadeIn: options.bakeFades ? options.fadeIn : 0,
      fadeOut: options.bakeFades ? options.fadeOut : 0,
    });

    const decoded = await this.decodeBlob(wavBlob);
    this.invalidateCache(soundId);
    this.putCachedBuffer(soundId, decoded.buffer, decoded.lufs);
    return {
      blob: wavBlob,
      duration: decoded.duration,
      peaks: decoded.peaks,
      lufs: decoded.lufs,
    };
  }

  private startTicker(): void {
    if (this.rafId !== null) return;
    this.lastEmitMs = 0;
    const tick = (nowMs: number) => {
      // Throttle UI progress snapshots to ~30 FPS to keep CPU minimal while gaming
      if (nowMs - this.lastEmitMs >= 33) {
        this.lastEmitMs = nowMs;
        this.emitVoices();
      }
      if (this.activeVoices.size > 0) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private emitVoices(): void {
    const snapshot = this.getActiveVoiceProgress();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const audioEngine = new CuePadAudioEngine();
