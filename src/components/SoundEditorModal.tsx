import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Gauge,
  ImagePlus,
  Keyboard,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Shuffle,
  Sliders,
  Sparkles,
  Square,
  Tag,
  Trash2,
  Usb,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ActiveVoiceProgress,
  Category,
  FxPresetId,
  HardwareBinding,
  NormalizeMode,
  SoundItem,
  SoundVariation,
  TriggerMode,
} from '../types/soundpad';
import {
  clamp,
  cleanAudioTitle,
  createId,
  formatDuration,
  formatHotkeyDisplay,
  formatTimecode,
  getFileExtension,
  keyboardEventToAccelerator,
} from '../utils/audioMath';
import { FX_PRESET_IDS } from '../utils/dspFxChain';
import { computeLufsGainMultiplier, type LoudnessMeasurement } from '../utils/lufsNormalizer';
import { extractAudioAndCoverFromVideo, isVideoFile } from '../utils/videoToAudio';
import { audioEngine } from '../services/audioEngine';
import { deleteAudioBlob, saveAudioBlob } from '../services/idbStorage';
import {
  removeSoundImageBlob,
  setSoundImageBlob,
  useSoundImageUrl,
} from '../services/imageCacheService';
import { processSoundCoverImage } from '../utils/imageUtils';
import {
  hardwareBindingsEqual,
  hardwareInputService,
} from '../services/hardwareInputService';
import { useI18n } from '../i18n/I18nContext';

interface SoundEditorModalProps {
  sound: SoundItem;
  categories: Category[];
  allSounds: SoundItem[];
  allTags: string[];
  activeVoices: ActiveVoiceProgress[];
  targetLufs: number;
  autoNormalizeLoudness: boolean;
  onSave: (updated: SoundItem) => void;
  onDelete: (soundId: string) => void;
  onClose: () => void;
}

type DragTarget = 'start' | 'end' | 'scrub' | null;

export const SoundEditorModal: React.FC<SoundEditorModalProps> = ({
  sound,
  categories,
  allSounds,
  allTags,
  activeVoices,
  targetLufs,
  autoNormalizeLoudness,
  onSave,
  onDelete,
  onClose,
}) => {
  const { t } = useI18n();
  const [name, setName] = useState(sound.name);
  const [categoryId, setCategoryId] = useState(sound.categoryId);
  const [hotkey, setHotkey] = useState(sound.hotkey);
  const [hardwareBinding, setHardwareBinding] = useState<HardwareBinding | null>(
    sound.hardwareBinding ?? null
  );
  const [triggerMode, setTriggerMode] = useState<TriggerMode>(sound.triggerMode ?? 'trigger');
  const [recordingHotkey, setRecordingHotkey] = useState(false);
  const [learningHardware, setLearningHardware] = useState(false);
  const [volume, setVolume] = useState(sound.volume);
  const [fadeIn, setFadeIn] = useState(sound.fadeIn);
  const [fadeOut, setFadeOut] = useState(sound.fadeOut);
  const [trimStart, setTrimStart] = useState(sound.trimStart);
  const [trimEnd, setTrimEnd] = useState(
    sound.trimEnd > sound.trimStart ? sound.trimEnd : sound.duration
  );
  const [duration, setDuration] = useState(sound.duration);
  const [peaks, setPeaks] = useState<number[]>(sound.peaks);
  const [playbackRate, setPlaybackRate] = useState(sound.playbackRate || 1);
  const [loop, setLoop] = useState(sound.loop);
  const [fxPreset, setFxPreset] = useState<FxPresetId>(sound.fxPreset ?? 'off');
  const [variations, setVariations] = useState<SoundVariation[]>(sound.variations ?? []);
  const [isAddingVariations, setIsAddingVariations] = useState(false);
  const [tags, setTags] = useState<string[]>(sound.tags);
  const [tagInput, setTagInput] = useState('');
  const [previewVoiceId, setPreviewVoiceId] = useState<string | null>(null);
  const [isCropping, setIsCropping] = useState(false);
  const [normalizeMode, setNormalizeMode] = useState<NormalizeMode>('lufs');
  const [bakeFadesOnCrop, setBakeFadesOnCrop] = useState(false);
  const [loudness, setLoudness] = useState<LoudnessMeasurement | null>(
    sound.measuredLufs !== undefined && sound.measuredLufs !== null
      ? { integratedLufs: sound.measuredLufs, peakDbfs: -1, peakLinear: 0.9 }
      : null
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const existingImageUrl = useSoundImageUrl(sound.id, sound.hasImage, sound.imageUpdatedAt);
  const [pendingImageAction, setPendingImageAction] = useState<'keep' | 'replace' | 'remove'>('keep');
  const [pendingImageBlob, setPendingImageBlob] = useState<Blob | null>(null);
  const [pendingImagePreviewUrl, setPendingImagePreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragTargetRef = useRef<DragTarget>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const variationInputRef = useRef<HTMLInputElement | null>(null);
  const addedVariationIdsRef = useRef<string[]>([]);
  const removedVariationIdsRef = useRef<string[]>([]);
  const savedRef = useRef(false);

  const displayedImageUrl =
    pendingImageAction === 'remove'
      ? null
      : pendingImageAction === 'replace'
      ? pendingImagePreviewUrl
      : existingImageUrl;

  useEffect(() => {
    return () => {
      if (pendingImagePreviewUrl) {
        URL.revokeObjectURL(pendingImagePreviewUrl);
      }
    };
  }, [pendingImagePreviewUrl]);

  const handleSelectImageFile = async (file: File) => {
    setImageError(null);
    try {
      const processed = await processSoundCoverImage(file);
      const preview = URL.createObjectURL(processed);
      setPendingImagePreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return preview;
      });
      setPendingImageBlob(processed);
      setPendingImageAction('replace');
    } catch {
      setImageError(t('editor.imageErr'));
    }
  };

  const handleRemoveImage = () => {
    setImageError(null);
    setPendingImageBlob(null);
    setPendingImagePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPendingImageAction('remove');
  };

  const activePreview = useMemo(
    () => activeVoices.find((v) => v.soundId === sound.id),
    [activeVoices, sound.id]
  );

  const isPlaying = Boolean(activePreview);

  const hotkeyConflict = useMemo(() => {
    if (!hotkey) return null;
    return allSounds.find((s) => s.id !== sound.id && s.hotkey === hotkey) ?? null;
  }, [allSounds, hotkey, sound.id]);

  const hardwareConflict = useMemo(() => {
    if (!hardwareBinding) return null;
    return (
      allSounds.find(
        (s) => s.id !== sound.id && hardwareBindingsEqual(s.hardwareBinding, hardwareBinding)
      ) ?? null
    );
  }, [allSounds, hardwareBinding, sound.id]);

  const trimmedLength = Math.max(0.05, trimEnd - trimStart);
  const effectivePlaySeconds = trimmedLength / clamp(playbackRate, 0.5, 2.0);
  const maxFadeAllowed = Number(Math.min(5, Math.max(0.1, effectivePlaySeconds)).toFixed(2));

  // Measure ITU-R BS.1770-4 LUFS for the current trimmed range
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void audioEngine.measureSoundLufs(sound.id, trimStart, trimEnd).then((res) => {
        if (!cancelled && res) {
          setLoudness(res);
        }
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sound.id, trimStart, trimEnd, duration]);

  // Cancel hardware learn cleanly on unmount
  useEffect(() => {
    return () => {
      hardwareInputService.cancelLearn();
    };
  }, []);

  // Capture keyboard hotkey when recording
  useEffect(() => {
    if (!recordingHotkey) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.code === 'Escape') {
        setRecordingHotkey(false);
        return;
      }

      if (e.code === 'Backspace' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        setHotkey('');
        setRecordingHotkey(false);
        return;
      }

      const acc = keyboardEventToAccelerator(e);
      if (acc) {
        setHotkey(acc);
        setRecordingHotkey(false);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingHotkey]);

  // Close on Escape when not recording hotkey
  useEffect(() => {
    if (recordingHotkey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        hardwareInputService.cancelLearn();
        audioEngine.stopSound(sound.id);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [recordingHotkey, onClose, sound.id]);

  const handleToggleLearnHardware = () => {
    if (learningHardware) {
      hardwareInputService.cancelLearn();
      setLearningHardware(false);
      return;
    }
    setRecordingHotkey(false);
    setLearningHardware(true);
    hardwareInputService.startLearn((binding) => {
      setHardwareBinding(binding);
      setLearningHardware(false);
      setStatusNotice(t('editor.hardwareBound', { label: binding.label }));
    });
  };

  // Draw interactive high-DPI waveform + trim masks + fade envelopes + playhead
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(300, Math.floor(rect.width));
    const height = Math.max(120, Math.floor(rect.height));

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const styles = getComputedStyle(document.documentElement);
    const bgCanvas = styles.getPropertyValue('--bg-canvas').trim() || '#0c0d10';
    const borderSubtle = styles.getPropertyValue('--border-subtle').trim() || '#232732';
    const waveIdle = styles.getPropertyValue('--wave-idle').trim() || '#384052';
    const waveActive = styles.getPropertyValue('--wave-active').trim() || '#3b82f6';
    const wavePlayed = styles.getPropertyValue('--wave-played').trim() || '#10b981';
    const trimMask = styles.getPropertyValue('--wave-trim-mask').trim() || 'rgba(12,13,16,0.68)';

    ctx.fillStyle = bgCanvas;
    ctx.fillRect(0, 0, width, height);

    const midY = height / 2;
    ctx.strokeStyle = borderSubtle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    const safeDur = Math.max(0.01, duration);
    const startX = (trimStart / safeDur) * width;
    const endX = (trimEnd / safeDur) * width;
    const playheadX = activePreview ? (activePreview.currentTime / safeDur) * width : null;

    const count = peaks.length || 120;
    const barSlot = width / count;
    const barW = Math.max(1.5, barSlot - 1.5);

    for (let i = 0; i < count; i++) {
      const amp = clamp(peaks[i] ?? 0.08, 0.04, 1);
      const x = i * barSlot;
      const barH = Math.max(4, amp * (height - 26));
      const inSelection = x + barW >= startX && x <= endX;

      if (playheadX !== null && inSelection && x <= playheadX) {
        ctx.fillStyle = wavePlayed;
      } else if (inSelection) {
        ctx.fillStyle = waveActive;
      } else {
        ctx.fillStyle = waveIdle;
      }

      ctx.globalAlpha = inSelection ? 0.92 : 0.34;
      ctx.fillRect(x, midY - barH / 2, barW, barH);
    }

    ctx.globalAlpha = 1;

    ctx.fillStyle = trimMask;
    if (startX > 0) ctx.fillRect(0, 0, startX, height);
    if (endX < width) ctx.fillRect(endX, 0, width - endX, height);

    const selWidth = Math.max(1, endX - startX);
    const fadeInPx = Math.min(selWidth * 0.5, ((fadeIn * playbackRate) / safeDur) * width);
    const fadeOutPx = Math.min(selWidth * 0.5, ((fadeOut * playbackRate) / safeDur) * width);

    if (fadeInPx > 2) {
      ctx.beginPath();
      ctx.moveTo(startX, height);
      ctx.lineTo(startX + fadeInPx, 10);
      ctx.lineTo(startX, 10);
      ctx.closePath();
      ctx.fillStyle = 'rgba(59, 130, 246, 0.14)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(startX, height - 6);
      ctx.lineTo(startX + fadeInPx, 10);
      ctx.strokeStyle = waveActive;
      ctx.lineWidth = 1.75;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (fadeOutPx > 2) {
      ctx.beginPath();
      ctx.moveTo(endX, height);
      ctx.lineTo(endX - fadeOutPx, 10);
      ctx.lineTo(endX, 10);
      ctx.closePath();
      ctx.fillStyle = 'rgba(59, 130, 246, 0.14)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(endX - fadeOutPx, 10);
      ctx.lineTo(endX, height - 6);
      ctx.strokeStyle = waveActive;
      ctx.lineWidth = 1.75;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const drawHandle = (x: number, isLeft: boolean) => {
      ctx.strokeStyle = waveActive;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();

      const gripW = 10;
      const gripH = 22;
      const gx = isLeft ? Math.min(x, width - gripW) : Math.max(0, x - gripW);
      ctx.fillStyle = waveActive;
      ctx.fillRect(gx, 0, gripW, gripH);
    };

    drawHandle(startX, true);
    drawHandle(endX, false);

    if (playheadX !== null) {
      ctx.strokeStyle = wavePlayed;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, height);
      ctx.stroke();
    }

    ctx.restore();
  }, [peaks, duration, trimStart, trimEnd, fadeIn, fadeOut, playbackRate, activePreview]);

  const timeFromClientX = useCallback(
    (clientX: number): number => {
      const canvas = canvasRef.current;
      if (!canvas) return 0;
      const rect = canvas.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      return ratio * duration;
    },
    [duration]
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const startX = (trimStart / Math.max(0.01, duration)) * rect.width;
    const endX = (trimEnd / Math.max(0.01, duration)) * rect.width;

    const distStart = Math.abs(x - startX);
    const distEnd = Math.abs(x - endX);

    if (distStart <= 14 && distStart <= distEnd) {
      dragTargetRef.current = 'start';
    } else if (distEnd <= 14) {
      dragTargetRef.current = 'end';
    } else if (x < startX) {
      dragTargetRef.current = 'start';
      setTrimStart(clamp(timeFromClientX(e.clientX), 0, Math.max(0, trimEnd - 0.1)));
    } else if (x > endX) {
      dragTargetRef.current = 'end';
      setTrimEnd(clamp(timeFromClientX(e.clientX), Math.min(duration, trimStart + 0.1), duration));
    } else {
      dragTargetRef.current = 'scrub';
      const clickedSec = timeFromClientX(e.clientX);
      void audioEngine.playSound(sound, {
        blobId: sound.id,
        trimStart: clickedSec,
        trimEnd,
        fadeIn: 0,
        fadeOut,
        volume,
        playbackRate,
        loop: false,
        fxPreset,
        forceSingle: true,
      });
    }

    canvas.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const target = dragTargetRef.current;
    if (!target || target === 'scrub') return;
    const sec = timeFromClientX(e.clientX);
    if (target === 'start') {
      setTrimStart(Number(clamp(sec, 0, Math.max(0, trimEnd - 0.1)).toFixed(2)));
    } else if (target === 'end') {
      setTrimEnd(Number(clamp(sec, Math.min(duration, trimStart + 0.1), duration).toFixed(2)));
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragTargetRef.current = null;
    if (canvasRef.current?.hasPointerCapture(e.pointerId)) {
      canvasRef.current.releasePointerCapture(e.pointerId);
    }
  };

  const handleTogglePreview = async () => {
    if (isPlaying) {
      audioEngine.stopSound(sound.id);
      setPreviewVoiceId(null);
      return;
    }
    const id = await audioEngine.playSound(sound, {
      blobId: sound.id,
      trimStart,
      trimEnd,
      fadeIn,
      fadeOut,
      volume,
      playbackRate,
      loop,
      fxPreset,
      forceSingle: true,
    });
    setPreviewVoiceId(id);
  };

  const handleAddVariations = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setIsAddingVariations(true);
    try {
      const added: SoundVariation[] = [];
      for (const file of list) {
        const isVid = isVideoFile(file);
        const isAud =
          file.type.startsWith('audio/') ||
          /\.(mp3|wav|ogg|flac|m4a|aac|webm|opus)$/i.test(file.name);
        if (!isVid && !isAud) continue;

        try {
          const varId = createId('var');
          if (isVid) {
            const extracted = await extractAudioAndCoverFromVideo(file, (buf) =>
              audioEngine.decodeArrayBuffer(buf)
            );
            await saveAudioBlob(varId, extracted.audioBlob);
            addedVariationIdsRef.current.push(varId);
            added.push({
              id: varId,
              name: cleanAudioTitle(file.name),
              duration: extracted.duration,
              measuredLufs: extracted.lufs,
              mimeType: 'audio/wav',
              extension: 'wav',
            });
          } else {
            const decoded = await audioEngine.decodeBlob(file);
            await saveAudioBlob(varId, file);
            addedVariationIdsRef.current.push(varId);
            added.push({
              id: varId,
              name: cleanAudioTitle(file.name),
              duration: decoded.duration,
              measuredLufs: decoded.lufs,
              mimeType: file.type || 'audio/wav',
              extension: getFileExtension(file.name, file.type),
            });
          }
        } catch {
          // Skip unreadable files gracefully
        }
      }
      if (added.length > 0) {
        setVariations((prev) => [...prev, ...added]);
        setStatusNotice(t('editor.variationsAdded', { count: added.length }));
      }
    } finally {
      setIsAddingVariations(false);
    }
  };

  const handleRemoveVariation = (varId: string) => {
    setVariations((prev) => prev.filter((v) => v.id !== varId));
    removedVariationIdsRef.current.push(varId);
  };

  const handlePreviewVariation = async (varId: string) => {
    audioEngine.stopSound(sound.id);
    const id = await audioEngine.playSound(sound, {
      blobId: varId,
      fadeIn,
      fadeOut,
      volume,
      playbackRate,
      loop: false,
      fxPreset,
      forceSingle: true,
    });
    setPreviewVoiceId(id);
  };

  const handleAutoLevelLufs = () => {
    if (!loudness) return;
    const clampedVol = autoNormalizeLoudness
      ? 1.0
      : Number(clamp(computeLufsGainMultiplier(loudness.integratedLufs, targetLufs), 0.1, 2.0).toFixed(2));
    setVolume(clampedVol);
    setStatusNotice(
      t('editor.autoLevelNotice', {
        percent: Math.round(clampedVol * 100),
        target: targetLufs,
      })
    );
  };

  const handleApplyDestructiveCrop = async () => {
    setIsCropping(true);
    setStatusNotice(null);
    audioEngine.stopSound(sound.id);
    try {
      const rendered = await audioEngine.renderCroppedWav(sound.id, {
        trimStart,
        trimEnd,
        normalizeMode,
        targetLufs,
        bakeFades: bakeFadesOnCrop,
        fadeIn,
        fadeOut,
      });
      if (!rendered) {
        setStatusNotice(t('editor.cropDecodeErr'));
        return;
      }

      await saveAudioBlob(sound.id, rendered.blob);
      setDuration(rendered.duration);
      setPeaks(rendered.peaks);
      setTrimStart(0);
      setTrimEnd(rendered.duration);
      setLoudness({ integratedLufs: rendered.lufs, peakDbfs: -1, peakLinear: 0.89 });
      if (normalizeMode === 'lufs') {
        setVolume(1.0);
      }
      if (bakeFadesOnCrop) {
        setFadeIn(0);
        setFadeOut(0);
      }

      const updated: SoundItem = {
        ...sound,
        name: name.trim() || sound.name,
        categoryId,
        hotkey,
        hardwareBinding,
        triggerMode,
        volume: normalizeMode === 'lufs' ? 1.0 : volume,
        fadeIn: bakeFadesOnCrop ? 0 : fadeIn,
        fadeOut: bakeFadesOnCrop ? 0 : fadeOut,
        trimStart: 0,
        trimEnd: rendered.duration,
        duration: rendered.duration,
        playbackRate,
        loop,
        tags,
        peaks: rendered.peaks,
        measuredLufs: rendered.lufs,
        mimeType: 'audio/wav',
        extension: 'wav',
      };
      onSave(updated);
      setStatusNotice(
        normalizeMode === 'lufs'
          ? t('editor.cropLufsDone', { lufs: rendered.lufs.toFixed(1) })
          : normalizeMode === 'peak'
          ? t('editor.cropPeakDone')
          : t('editor.cropPlainDone')
      );
    } catch {
      setStatusNotice(t('editor.cropFail'));
    } finally {
      setIsCropping(false);
    }
  };

  const handleAddTag = (raw: string) => {
    const clean = raw.trim().toLowerCase().replace(/\s+/g, '-');
    if (!clean) return;
    if (!tags.includes(clean)) {
      setTags([...tags, clean]);
    }
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const suggestedTags = useMemo(() => {
    const existing = new Set(tags.map((t) => t.toLowerCase()));
    return allTags.filter((t) => !existing.has(t.toLowerCase())).slice(0, 6);
  }, [allTags, tags]);

  const handleCommitSave = async () => {
    savedRef.current = true;
    hardwareInputService.cancelLearn();
    audioEngine.stopSound(sound.id);

    let nextHasImage = Boolean(sound.hasImage);
    let nextImageUpdatedAt = sound.imageUpdatedAt;

    if (pendingImageAction === 'replace' && pendingImageBlob) {
      await setSoundImageBlob(sound.id, pendingImageBlob);
      nextHasImage = true;
      nextImageUpdatedAt = Date.now();
    } else if (pendingImageAction === 'remove') {
      await removeSoundImageBlob(sound.id);
      nextHasImage = false;
      nextImageUpdatedAt = Date.now();
    }

    // Delete any variations the user explicitly removed before saving
    for (const removedId of removedVariationIdsRef.current) {
      audioEngine.invalidateCache(removedId);
      void deleteAudioBlob(removedId);
    }

    onSave({
      ...sound,
      name: name.trim() || sound.name,
      categoryId,
      hotkey,
      hardwareBinding,
      triggerMode,
      volume,
      fadeIn,
      fadeOut,
      trimStart,
      trimEnd,
      duration,
      playbackRate,
      loop,
      fxPreset,
      variations: variations.length > 0 ? variations : undefined,
      hasImage: nextHasImage,
      imageUpdatedAt: nextImageUpdatedAt,
      tags,
      peaks,
      measuredLufs: loudness?.integratedLufs ?? sound.measuredLufs ?? null,
    });
    onClose();
  };

  // Clean up orphan newly-uploaded variation blobs if the modal is closed without saving
  useEffect(() => {
    return () => {
      if (!savedRef.current && addedVariationIdsRef.current.length > 0) {
        for (const orphanId of addedVariationIdsRef.current) {
          audioEngine.invalidateCache(orphanId);
          void deleteAudioBlob(orphanId);
        }
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewVoiceId) {
        audioEngine.stopVoice(previewVoiceId);
      }
    };
  }, [previewVoiceId]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={t('editor.title')}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-4 px-5 py-3.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Scissors className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-sm font-semibold truncate">{t('editor.title')}</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              hardwareInputService.cancelLearn();
              audioEngine.stopSound(sound.id);
              onClose();
            }}
            className="p-1.5 rounded-md transition-colors hover:bg-[var(--bg-hover)]"
            aria-label={t('editor.close')}
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Row 1: Cover Picture + Title & Category */}
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            {/* Square Cover Picture Picker */}
            <div className="shrink-0 flex items-center sm:flex-col gap-3 sm:gap-1.5">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleSelectImageFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingImage(true);
                }}
                onDragLeave={() => setIsDraggingImage(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingImage(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleSelectImageFile(file);
                }}
                className="group relative w-20 h-20 rounded-xl border overflow-hidden flex flex-col items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: isDraggingImage ? 'var(--accent-primary)' : 'var(--border-subtle)',
                  borderStyle: displayedImageUrl ? 'solid' : 'dashed',
                }}
                title={t('editor.imageHint')}
                aria-label={t('editor.coverImage')}
              >
                {displayedImageUrl ? (
                  <>
                    <img
                      src={displayedImageUrl}
                      alt={name || sound.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-center justify-center">
                      <ImagePlus className="w-5 h-5 text-white" />
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-1 px-1 text-center" style={{ color: 'var(--text-muted)' }}>
                    <ImagePlus className="w-5 h-5" />
                    <span className="text-[10px] leading-tight">{t('editor.chooseImage')}</span>
                  </div>
                )}
              </button>

              <div className="flex sm:justify-center items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="hover:underline whitespace-nowrap"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  {displayedImageUrl ? t('editor.changeImage') : t('editor.coverImage')}
                </button>
                {displayedImageUrl && (
                  <>
                    <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>·</span>
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="hover:underline whitespace-nowrap"
                      style={{ color: 'var(--accent-danger)' }}
                    >
                      {t('editor.removeImage')}
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 w-full space-y-2">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                <div className="md:col-span-7">
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                    {t('editor.soundTitle')}
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-9 px-3 text-sm rounded-lg border outline-none focus:border-[var(--accent-primary)]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="md:col-span-5">
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                    {t('editor.category')}
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm rounded-lg border outline-none focus:border-[var(--accent-primary)]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {imageError ? (
                <p className="text-[11px]" style={{ color: 'var(--accent-danger)' }}>
                  {imageError}
                </p>
              ) : (
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('editor.imageHint')}
                </p>
              )}
            </div>
          </div>

          {/* Row 2: Hotkey + MIDI / Stream Deck + Trigger Mode */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-4">
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                {t('editor.keyboardHotkey')}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setLearningHardware(false);
                    hardwareInputService.cancelLearn();
                    setRecordingHotkey((prev) => !prev);
                  }}
                  className="flex-1 h-9 px-2.5 rounded-lg border text-xs font-mono flex items-center justify-between gap-2 transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor: recordingHotkey ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    borderColor: recordingHotkey ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    color: recordingHotkey ? 'var(--accent-primary)' : 'var(--text-primary)',
                  }}
                >
                  <span className="truncate">
                    {recordingHotkey ? t('common.pressKey') : formatHotkeyDisplay(hotkey)}
                  </span>
                  <Keyboard className="w-3.5 h-3.5 shrink-0 opacity-75" />
                </button>
                {hotkey && (
                  <button
                    type="button"
                    onClick={() => setHotkey('')}
                    className="h-9 px-2 rounded-lg border text-xs hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                    title={t('editor.clearHotkey')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {hotkeyConflict && (
                <p className="mt-1 flex items-center gap-1 text-[11px]" style={{ color: 'var(--accent-warn)' }}>
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span className="truncate">{t('editor.usedBy', { name: hotkeyConflict.name })}</span>
                </p>
              )}
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                {t('editor.hardwarePad')}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleLearnHardware}
                  className="flex-1 h-9 px-2.5 rounded-lg border text-xs font-mono flex items-center justify-between gap-2 transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor: learningHardware ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    borderColor: learningHardware ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    color: learningHardware ? 'var(--accent-primary)' : 'var(--text-primary)',
                  }}
                >
                  <span className="truncate">
                    {learningHardware
                      ? t('editor.pressHardware')
                      : hardwareBinding
                      ? hardwareBinding.label
                      : t('editor.learnHardware')}
                  </span>
                  <Usb className="w-3.5 h-3.5 shrink-0 opacity-75" />
                </button>
                {hardwareBinding && (
                  <button
                    type="button"
                    onClick={() => setHardwareBinding(null)}
                    className="h-9 px-2 rounded-lg border text-xs hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                    title={t('editor.clearHardware')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {hardwareConflict && (
                <p className="mt-1 flex items-center gap-1 text-[11px]" style={{ color: 'var(--accent-warn)' }}>
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span className="truncate">{t('editor.usedBy', { name: hardwareConflict.name })}</span>
                </p>
              )}
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                {t('editor.triggerBehavior')}
              </label>
              <div
                className="h-9 p-0.5 rounded-lg border grid grid-cols-3 gap-0.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {(
                  [
                    { id: 'trigger', label: t('pad.oneShot') },
                    { id: 'hold', label: t('pad.hold') },
                    { id: 'toggle', label: t('pad.toggle') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTriggerMode(opt.id)}
                    className="rounded-md text-xs font-medium transition-colors whitespace-nowrap px-1 truncate"
                    style={{
                      backgroundColor:
                        triggerMode === opt.id ? 'var(--bg-elevated)' : 'transparent',
                      color:
                        triggerMode === opt.id ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {triggerMode === 'hold' && (
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('editor.holdHint')}
                </p>
              )}
            </div>
          </div>

          {/* Interactive Waveform Trimmer */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {t('editor.waveformTrimmer')}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatTimecode(trimStart)} — {formatTimecode(trimEnd)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                  {trimmedLength.toFixed(2)}s
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTrimStart(0);
                    setTrimEnd(duration);
                  }}
                  className="h-7 px-2.5 rounded-md border text-xs flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  <RotateCcw className="w-3 h-3" />
                  {t('editor.resetTrim')}
                </button>

                <button
                  type="button"
                  onClick={() => void handleTogglePreview()}
                  className="h-7 px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor: isPlaying ? 'var(--accent-danger)' : 'var(--accent-primary)',
                    color: 'var(--accent-primary-fg)',
                  }}
                >
                  {isPlaying ? (
                    <Square className="w-3 h-3 fill-current" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                  {isPlaying ? t('editor.stopPreview') : t('editor.previewSelection')}
                </button>
              </div>
            </div>

            <div
              className="rounded-lg border overflow-hidden"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                className="w-full h-36 block cursor-ew-resize touch-none"
              />
            </div>

            {/* Perceptual LUFS Readout & Quick Auto-Level Strip */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                <Gauge className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                <span>{t('editor.integratedLoudness')}</span>
                <span className="font-mono tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {loudness ? `${loudness.integratedLufs.toFixed(1)} LUFS` : t('editor.measuring')}
                </span>
                {loudness && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {t('editor.peak', { val: loudness.peakDbfs.toFixed(1) })}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                disabled={!loudness}
                onClick={handleAutoLevelLufs}
                className="h-7 px-2.5 rounded-md border text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45 whitespace-nowrap"
                style={{
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                {t('editor.autoLevel', { target: targetLufs })}
              </button>
            </div>

            {/* Precision Trim Numeric Inputs & Destructive Crop Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <span>{t('editor.inSec')}</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={Math.max(0, Number((trimEnd - 0.1).toFixed(2)))}
                    value={Number(trimStart.toFixed(2))}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) {
                        setTrimStart(clamp(val, 0, Math.max(0, trimEnd - 0.1)));
                      }
                    }}
                    className="w-20 h-7 px-2 font-mono tabular-nums rounded-md border outline-none focus:border-[var(--accent-primary)]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>

                <label className="flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <span>{t('editor.outSec')}</span>
                  <input
                    type="number"
                    step="0.05"
                    min={Number(Math.min(duration, trimStart + 0.1).toFixed(2))}
                    max={Number(duration.toFixed(2))}
                    value={Number(trimEnd.toFixed(2))}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) {
                        setTrimEnd(clamp(val, Math.min(duration, trimStart + 0.1), duration));
                      }
                    }}
                    className="w-20 h-7 px-2 font-mono tabular-nums rounded-md border outline-none focus:border-[var(--accent-primary)]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <select
                  value={normalizeMode}
                  onChange={(e) => setNormalizeMode(e.target.value as NormalizeMode)}
                  aria-label={t('editor.normModeAria')}
                  className="h-7 px-2 rounded-md border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="lufs">{t('editor.normLufs', { target: targetLufs })}</option>
                  <option value="peak">{t('editor.normPeak')}</option>
                  <option value="none">{t('editor.normNone')}</option>
                </select>

                <label
                  className="flex items-center gap-1.5 cursor-pointer select-none"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <input
                    type="checkbox"
                    checked={bakeFadesOnCrop}
                    onChange={(e) => setBakeFadesOnCrop(e.target.checked)}
                    className="accent-[var(--accent-primary)]"
                  />
                  {t('editor.bakeFades')}
                </label>

                <button
                  type="button"
                  disabled={isCropping}
                  onClick={() => void handleApplyDestructiveCrop()}
                  className="h-7 px-3 rounded-md border text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {isCropping ? t('editor.processing') : t('editor.cropBakeWav')}
                </button>
              </div>
            </div>

            {statusNotice && (
              <p className="text-xs flex items-center gap-1.5" style={{ color: 'var(--accent-playing)' }}>
                <Check className="w-3.5 h-3.5" />
                {statusNotice}
              </p>
            )}
          </div>

          {/* Audio Envelope & Playback Sliders */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 pt-4 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  <Volume2 className="w-3.5 h-3.5" />
                  {t('editor.individualVolume')}
                </span>
                <span className="font-mono tabular-nums font-medium">
                  {Math.round(volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  <Sliders className="w-3.5 h-3.5" />
                  {t('editor.speedPitch')}
                </span>
                <span className="font-mono tabular-nums font-medium">
                  {playbackRate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={playbackRate}
                onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {t('editor.fadeIn')}
                </span>
                <span className="font-mono tabular-nums font-medium">{fadeIn.toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={maxFadeAllowed}
                step={0.05}
                value={Math.min(fadeIn, maxFadeAllowed)}
                onChange={(e) => setFadeIn(parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {t('editor.fadeOut')}
                </span>
                <span className="font-mono tabular-nums font-medium">{fadeOut.toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={maxFadeAllowed}
                step={0.05}
                value={Math.min(fadeOut, maxFadeAllowed)}
                onChange={(e) => setFadeOut(parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </div>
          </div>

          {/* Per-Sound DSP FX Preset */}
          <div className="pt-4 border-t space-y-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                {t('editor.padFxHeading')}
              </label>
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('editor.padFxHint')}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {FX_PRESET_IDS.map((preset) => {
                const active = fxPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFxPreset(preset)}
                    className="h-8 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap truncate"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {t(`fx.preset.${preset}` as const)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Clip Randomizer Variations */}
          <div
            className="pt-4 border-t space-y-2.5"
            style={{ borderColor: 'var(--border-subtle)' }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                e.stopPropagation();
              }
            }}
            onDrop={(e) => {
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                e.preventDefault();
                e.stopPropagation();
                void handleAddVariations(e.dataTransfer.files);
              }
            }}
          >
            <input
              ref={variationInputRef}
              type="file"
              multiple
              accept="audio/*,video/*,.mp3,.wav,.ogg,.flac,.m4a,.webm,.mp4,.mov,.mkv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void handleAddVariations(e.target.files);
                }
                e.target.value = '';
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  <Shuffle className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                  <span>{t('editor.variationsHeading')}</span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    ({variations.length + 1})
                  </span>
                </h3>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {t('editor.variationsDesc')}
                </p>
              </div>

              <button
                type="button"
                disabled={isAddingVariations}
                onClick={() => variationInputRef.current?.click()}
                className="h-7 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {isAddingVariations ? t('editor.processing') : t('editor.addVariationsBtn')}
                </span>
              </button>
            </div>

            {variations.length > 0 && (
              <div
                className="rounded-lg border divide-y overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {variations.map((v, idx) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="font-mono text-[10px] tabular-nums shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        #{idx + 2}
                      </span>
                      <span className="truncate font-medium">{v.name}</span>
                      <span
                        className="font-mono text-[11px] tabular-nums shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatDuration(v.duration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePreviewVariation(v.id)}
                        className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: 'var(--text-primary)' }}
                        title={t('pad.play')}
                        aria-label={`${t('pad.play')} ${v.name}`}
                      >
                        <Play className="w-3 h-3 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveVariation(v.id)}
                        className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--accent-danger-soft)]"
                        style={{ color: 'var(--accent-danger)' }}
                        title={t('editor.removeVariation')}
                        aria-label={`${t('editor.removeVariation')} ${v.name}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tags & Loop Row */}
          <div
            className="pt-4 border-t flex flex-col sm:flex-row sm:items-start justify-between gap-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex-1 space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                <Tag className="w-3.5 h-3.5" />
                {t('editor.tagsLabel')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={tagInput}
                  placeholder={t('editor.tagsPlaceholder')}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      handleAddTag(tagInput);
                    }
                  }}
                  className="flex-1 h-8 px-2.5 text-xs rounded-lg border outline-none focus:border-[var(--accent-primary)]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleAddTag(tagInput)}
                  className="h-8 px-3 rounded-lg border text-xs font-medium hover:bg-[var(--bg-hover)] whitespace-nowrap"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  {t('editor.addTag')}
                </button>
              </div>

              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded border transition-colors hover:border-[var(--accent-danger)]"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                      title={t('editor.removeTag', { tag })}
                    >
                      <span>{tag}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}

              {suggestedTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span>{t('editor.quickAdd')}</span>
                  {suggestedTags.map((tTag) => (
                    <button
                      key={tTag}
                      type="button"
                      onClick={() => handleAddTag(tTag)}
                      className="hover:underline"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      +{tTag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:w-48 shrink-0 pt-5">
              <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={loop}
                  onChange={(e) => setLoop(e.target.checked)}
                  className="accent-[var(--accent-primary)] w-3.5 h-3.5"
                />
                <span>{t('editor.loopPlayback')}</span>
              </label>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className="flex items-center justify-between gap-4 px-5 py-3.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={() => {
              hardwareInputService.cancelLearn();
              audioEngine.stopSound(sound.id);
              onDelete(sound.id);
              onClose();
            }}
            className="h-9 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors hover:bg-[var(--accent-danger-soft)] whitespace-nowrap"
            style={{ color: 'var(--accent-danger)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t('editor.deleteSound')}
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                hardwareInputService.cancelLearn();
                audioEngine.stopSound(sound.id);
                onClose();
              }}
              className="h-9 px-4 rounded-lg border text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleCommitSave()}
              className="h-9 px-4 rounded-lg text-xs font-medium transition-colors whitespace-nowrap"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-fg)',
              }}
            >
              {t('common.saveChanges')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
