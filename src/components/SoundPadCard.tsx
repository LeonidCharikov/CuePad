import React, { useState } from 'react';
import { Music2, Play, Repeat, Scissors, Shuffle, Square, Star, Volume2 } from 'lucide-react';
import type { PadVisualStyle, SoundItem } from '../types/soundpad';
import { formatDuration, formatHotkeyDisplay, getEffectiveDuration } from '../utils/audioMath';
import { MiniWaveform } from './MiniWaveform';
import { useI18n } from '../i18n/I18nContext';
import { useSoundImageUrl } from '../services/imageCacheService';

interface SoundPadCardProps {
  sound: SoundItem;
  categoryName: string;
  visualStyle: PadVisualStyle;
  playProgress: number | null;
  isRecordingHotkey: boolean;
  onPressStart: (sound: SoundItem) => void;
  onPressEnd: (sound: SoundItem) => void;
  onStop: (soundId: string) => void;
  onEdit: (sound: SoundItem) => void;
  onToggleFavorite: (soundId: string) => void;
  onVolumeChange: (soundId: string, volume: number) => void;
  onStartHotkeyCapture: (soundId: string) => void;
  onTagClick: (tag: string) => void;
  onDragStartSound: (soundId: string) => void;
  onReorderSound: (draggedSoundId: string, targetSoundId: string) => void;
}

export const SoundPadCard: React.FC<SoundPadCardProps> = React.memo(
  ({
    sound,
    categoryName,
    visualStyle,
    playProgress,
    isRecordingHotkey,
    onPressStart,
    onPressEnd,
    onStop,
    onEdit,
    onToggleFavorite,
    onVolumeChange,
    onStartHotkeyCapture,
    onTagClick,
    onDragStartSound,
    onReorderSound,
  }) => {
    const { t } = useI18n();
    const [isDragOver, setIsDragOver] = useState(false);
    const isCoverMode = visualStyle !== 'waveform';
    const imageUrl = useSoundImageUrl(
      sound.id,
      isCoverMode && Boolean(sound.hasImage),
      sound.imageUpdatedAt
    );

    const isPlaying = playProgress !== null;
    const effectiveDur = getEffectiveDuration(sound);
    const hasFade = sound.fadeIn > 0 || sound.fadeOut > 0;
    const isHoldMode = sound.triggerMode === 'hold';
    const isToggleMode = sound.triggerMode === 'toggle';
    const variationCount = sound.variations?.length ?? 0;
    const hasCustomFx = Boolean(sound.fxPreset && sound.fxPreset !== 'off');

    const dragTargetProps = {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes('text/cuepad-sound-id')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (!isDragOver) setIsDragOver(true);
        }
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDragOver(false);
        }
      },
      onDrop: (e: React.DragEvent) => {
        const draggedId = e.dataTransfer.getData('text/cuepad-sound-id');
        setIsDragOver(false);
        if (draggedId && draggedId !== sound.id) {
          e.preventDefault();
          e.stopPropagation();
          onReorderSound(draggedId, sound.id);
        }
      },
    };

    const triggerButtonProps = isHoldMode
      ? {
          onPointerDown: (e: React.PointerEvent) => {
            if (e.button !== 0) return;
            onPressStart(sound);
          },
          onPointerUp: () => onPressEnd(sound),
          onPointerLeave: () => {
            if (isPlaying) onPressEnd(sound);
          },
          onPointerCancel: () => onPressEnd(sound),
        }
      : {
          onClick: () => onPressStart(sound),
        };

    // ─── Mode 1: Clean Square Picture + Hover Overlay Controls (Discord-inspired) ───
    if (visualStyle === 'cover-hover') {
      return (
        <article
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/cuepad-sound-id', sound.id);
            e.dataTransfer.effectAllowed = 'move';
            onDragStartSound(sound.id);
          }}
          {...dragTargetProps}
          className="group relative aspect-square rounded-xl border overflow-hidden select-none transition-colors duration-150"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: isDragOver
              ? 'var(--accent-primary)'
              : isPlaying
              ? 'var(--accent-playing)'
              : 'var(--border-subtle)',
            boxShadow: isDragOver ? 'inset 0 0 0 1px var(--accent-primary)' : undefined,
          }}
        >
          {/* Full-bleed Cover Image or Studio Fallback */}
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={sound.name}
              referrerPolicy="no-referrer"
              draggable={false}
              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
          ) : (
            <div
              className="w-full h-full flex flex-col items-center justify-center p-4"
              style={{
                backgroundColor: isPlaying ? 'var(--bg-elevated)' : 'var(--bg-surface)',
              }}
            >
              <Music2
                className="w-8 h-8 opacity-40 mb-5"
                style={{ color: isPlaying ? 'var(--accent-playing)' : 'var(--text-muted)' }}
              />
            </div>
          )}

          {/* Idle Title Scrim (always legible over any picture) */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 pt-10 pb-2.5 px-3 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0"
            style={{
              background: imageUrl
                ? 'linear-gradient(to top, rgba(0,0,0,0.84) 0%, rgba(0,0,0,0.42) 55%, rgba(0,0,0,0) 100%)'
                : 'none',
            }}
          >
            <h3
              className="text-xs font-semibold leading-snug truncate"
              style={{ color: imageUrl ? '#ffffff' : 'var(--text-primary)' }}
            >
              {sound.name}
            </h3>
            <div
              className="mt-0.5 flex items-center gap-1.5 text-[10px] font-mono tabular-nums truncate"
              style={{ color: imageUrl ? 'rgba(255,255,255,0.74)' : 'var(--text-muted)' }}
            >
              <span>{formatDuration(effectiveDur)}</span>
              {sound.hotkey && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{formatHotkeyDisplay(sound.hotkey)}</span>
                </>
              )}
              {sound.loop && <Repeat className="w-2.5 h-2.5 shrink-0" />}
              {variationCount > 0 && (
                <span className="inline-flex items-center gap-0.5 shrink-0">
                  <Shuffle className="w-2.5 h-2.5" />
                  <span>{variationCount + 1}</span>
                </span>
              )}
              {hasCustomFx && <span className="shrink-0">FX</span>}
            </div>
          </div>

          {/* Idle Favorite Indicator */}
          {sound.favorite && (
            <div
              className="pointer-events-none absolute top-2 right-2 w-6 h-6 rounded-md flex items-center justify-center transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0"
              style={{
                backgroundColor: imageUrl ? 'rgba(0,0,0,0.52)' : 'var(--bg-elevated)',
                color: 'var(--accent-warn)',
              }}
            >
              <Star className="w-3.5 h-3.5 fill-current" />
            </div>
          )}

          {/* Hover / Focus Overlay with Play, Favorite, Hotkey, Cut & Volume */}
          <div
            className={`absolute inset-0 flex flex-col justify-between p-2.5 transition-opacity duration-150 ${
              isRecordingHotkey
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
            }`}
            style={{
              backgroundColor: 'rgba(10, 12, 16, 0.68)',
              backdropFilter: 'blur(2px)',
            }}
          >
            {/* Top Overlay Row: Hotkey + Favorite */}
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartHotkeyCapture(sound.id);
                }}
                className="h-6 px-2 rounded-md border text-[10px] font-mono tabular-nums transition-colors whitespace-nowrap max-w-[110px] truncate"
                style={{
                  backgroundColor: isRecordingHotkey
                    ? 'var(--accent-primary)'
                    : 'rgba(20, 22, 28, 0.85)',
                  borderColor: isRecordingHotkey
                    ? 'var(--accent-primary)'
                    : 'rgba(255,255,255,0.18)',
                  color: '#ffffff',
                }}
                title={t('pad.assignHotkey')}
              >
                {isRecordingHotkey
                  ? t('common.pressShort')
                  : sound.hotkey
                  ? formatHotkeyDisplay(sound.hotkey)
                  : t('common.addKey')}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(sound.id);
                }}
                className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-white/15"
                style={{ color: sound.favorite ? 'var(--accent-warn)' : '#ffffff' }}
                aria-label={sound.favorite ? t('pad.favorited') : t('pad.favorite')}
                title={sound.favorite ? t('pad.favorited') : t('pad.favorite')}
              >
                <Star className={`w-4 h-4 ${sound.favorite ? 'fill-current' : ''}`} />
              </button>
            </div>

            {/* Center Trigger Area: Large Play / Stop */}
            <div className="flex-1 flex flex-col items-center justify-center gap-1.5 min-h-0">
              {isPlaying && !isHoldMode ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStop(sound.id);
                  }}
                  className="w-11 h-11 rounded-full flex items-center justify-center transition-transform duration-150 hover:scale-105 active:scale-95 shadow-lg"
                  style={{
                    backgroundColor: 'var(--accent-playing)',
                    color: '#ffffff',
                  }}
                  aria-label={`${t('pad.stop')} ${sound.name}`}
                  title={t('pad.stop')}
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  {...triggerButtonProps}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isHoldMode) onPressStart(sound);
                  }}
                  className="w-11 h-11 rounded-full flex items-center justify-center transition-transform duration-150 hover:scale-105 active:scale-95 shadow-lg"
                  style={{
                    backgroundColor: isPlaying ? 'var(--accent-playing)' : 'rgba(255,255,255,0.94)',
                    color: isPlaying ? '#ffffff' : '#0c0d10',
                  }}
                  aria-label={isHoldMode ? t('pad.holdToPlay') : `${t('pad.play')} ${sound.name}`}
                  title={isHoldMode ? t('pad.holdToPlay') : t('pad.play')}
                >
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </button>
              )}
              <span className="text-[11px] font-medium text-white truncate max-w-full px-1">
                {sound.name}
              </span>
            </div>

            {/* Bottom Overlay Row: Volume Slider + Cut/Edit */}
            <div className="flex items-center gap-1.5">
              <div className="flex-1 flex items-center gap-1 min-w-0">
                <Volume2 className="w-3.5 h-3.5 shrink-0 text-white/80" />
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={sound.volume}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onVolumeChange(sound.id, parseFloat(e.target.value))}
                  aria-label={`${t('list.colVolume')}: ${sound.name}`}
                  className="studio-slider flex-1 min-w-0"
                />
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(sound);
                }}
                className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-white/15 text-white shrink-0"
                aria-label={`${t('list.colEdit')}: ${sound.name}`}
                title={t('pad.editTooltip')}
              >
                <Scissors className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Live Playback Progress Bar */}
          {isPlaying && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/40">
              <div
                className="h-full origin-left transition-transform duration-75"
                style={{
                  transform: `scaleX(${Math.max(0.02, playProgress ?? 0)})`,
                  backgroundColor: 'var(--accent-playing)',
                }}
              />
            </div>
          )}
        </article>
      );
    }

    // ─── Mode 2: Square Picture + Pinned Bottom Controls (Play, Volume, Favorite, Cut) ───
    if (visualStyle === 'cover-controls') {
      return (
        <article
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/cuepad-sound-id', sound.id);
            e.dataTransfer.effectAllowed = 'move';
            onDragStartSound(sound.id);
          }}
          {...dragTargetProps}
          className="group relative flex flex-col rounded-xl border overflow-hidden transition-colors duration-150 select-none"
          style={{
            backgroundColor: isPlaying ? 'var(--bg-elevated)' : 'var(--bg-surface)',
            borderColor: isDragOver
              ? 'var(--accent-primary)'
              : isPlaying
              ? 'var(--accent-playing)'
              : 'var(--border-subtle)',
            boxShadow: isDragOver ? 'inset 0 0 0 1px var(--accent-primary)' : undefined,
          }}
        >
          {/* Clickable / Holdable Square Cover Image */}
          <div className="relative aspect-square w-full overflow-hidden">
            <button
              type="button"
              {...triggerButtonProps}
              className="w-full h-full block text-left focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
              aria-label={isHoldMode ? `Hold to play ${sound.name}` : `Trigger ${sound.name}`}
              title={isHoldMode ? t('pad.holdToPlay') : t('pad.play')}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={sound.name}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
              ) : (
                <div
                  className="w-full h-full flex flex-col items-center justify-center p-4"
                  style={{ backgroundColor: 'var(--bg-canvas)' }}
                >
                  <Music2
                    className="w-9 h-9 opacity-35 mb-4"
                    style={{ color: isPlaying ? 'var(--accent-playing)' : 'var(--text-muted)' }}
                  />
                </div>
              )}

              {/* Bottom Title & Metadata Scrim */}
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 pt-10 pb-2.5 px-3"
                style={{
                  background: imageUrl
                    ? 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.4) 60%, rgba(0,0,0,0) 100%)'
                    : 'none',
                }}
              >
                <h3
                  className="text-xs font-semibold leading-snug truncate"
                  style={{ color: imageUrl ? '#ffffff' : 'var(--text-primary)' }}
                >
                  {sound.name}
                </h3>
                <div
                  className="mt-0.5 flex items-center gap-1.5 text-[10px] truncate"
                  style={{ color: imageUrl ? 'rgba(255,255,255,0.75)' : 'var(--text-muted)' }}
                >
                  <span className="truncate">{categoryName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatDuration(effectiveDur)}
                  </span>
                  {isHoldMode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{t('pad.hold')}</span>
                    </>
                  )}
                  {sound.loop && <Repeat className="w-2.5 h-2.5 shrink-0 inline" />}
                  {variationCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5 shrink-0 font-mono">
                        <Shuffle className="w-2.5 h-2.5" />
                        <span>{variationCount + 1}</span>
                      </span>
                    </>
                  )}
                  {hasCustomFx && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono shrink-0">FX</span>
                    </>
                  )}
                </div>
              </div>
            </button>

            {/* Top-Right Hotkey Keycap */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onStartHotkeyCapture(sound.id);
              }}
              className="absolute top-2 right-2 h-6 px-2 rounded-md border text-[10px] font-mono tabular-nums transition-colors whitespace-nowrap max-w-[110px] truncate"
              style={{
                backgroundColor: isRecordingHotkey
                  ? 'var(--accent-primary)'
                  : imageUrl
                  ? 'rgba(15, 17, 22, 0.78)'
                  : 'var(--keycap-bg)',
                borderColor: isRecordingHotkey
                  ? 'var(--accent-primary)'
                  : imageUrl
                  ? 'rgba(255,255,255,0.2)'
                  : 'var(--keycap-border)',
                color: isRecordingHotkey
                  ? '#ffffff'
                  : imageUrl
                  ? '#ffffff'
                  : sound.hotkey
                  ? 'var(--text-primary)'
                  : 'var(--text-muted)',
              }}
              title={t('pad.assignHotkey')}
            >
              {isRecordingHotkey
                ? t('common.pressShort')
                : sound.hotkey
                ? formatHotkeyDisplay(sound.hotkey)
                : t('common.addKey')}
            </button>

            {/* Live Playback Progress Bar */}
            {isPlaying && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/35">
                <div
                  className="h-full origin-left transition-transform duration-75"
                  style={{
                    transform: `scaleX(${Math.max(0.02, playProgress ?? 0)})`,
                    backgroundColor: 'var(--accent-playing)',
                  }}
                />
              </div>
            )}
          </div>

          {/* Pinned Bottom Control Bar: Play/Stop + Volume + Favorite + Cut */}
          <div
            className="flex items-center justify-between gap-1.5 px-2.5 py-2 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center shrink-0">
              {isPlaying && !isHoldMode ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStop(sound.id);
                  }}
                  className="w-7 h-7 rounded-md flex items-center justify-center transition-colors"
                  style={{
                    backgroundColor: 'var(--accent-playing-soft)',
                    color: 'var(--accent-playing)',
                  }}
                  aria-label={`${t('pad.stop')} ${sound.name}`}
                  title={t('pad.stop')}
                >
                  <Square className="w-3 h-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  {...triggerButtonProps}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isHoldMode) onPressStart(sound);
                  }}
                  className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: isPlaying ? 'var(--accent-playing-soft)' : 'transparent',
                    color: isPlaying ? 'var(--accent-playing)' : 'var(--text-primary)',
                  }}
                  aria-label={isHoldMode ? t('pad.holdToPlay') : t('pad.play')}
                  title={isHoldMode ? t('pad.holdToPlay') : t('pad.play')}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                </button>
              )}
            </div>

            <div className="flex-1 flex items-center gap-1 min-w-0">
              <Volume2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={sound.volume}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => onVolumeChange(sound.id, parseFloat(e.target.value))}
                aria-label={`${t('list.colVolume')}: ${sound.name}`}
                className="studio-slider flex-1 min-w-0"
              />
              <span
                className="w-7 text-right text-[10px] font-mono tabular-nums shrink-0"
                style={{ color: 'var(--text-muted)' }}
              >
                {Math.round(sound.volume * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(sound.id);
                }}
                className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  color: sound.favorite ? 'var(--accent-warn)' : 'var(--text-muted)',
                }}
                aria-label={sound.favorite ? t('pad.favorited') : t('pad.favorite')}
                title={sound.favorite ? t('pad.favorited') : t('pad.favorite')}
              >
                <Star className={`w-3.5 h-3.5 ${sound.favorite ? 'fill-current' : ''}`} />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(sound);
                }}
                className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
                aria-label={`${t('list.colEdit')}: ${sound.name}`}
                title={t('pad.editTooltip')}
              >
                <Scissors className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </article>
      );
    }

    // ─── Mode 3: Classic Studio Waveform Pad Card (Default) ───
    return (
      <article
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/cuepad-sound-id', sound.id);
          e.dataTransfer.effectAllowed = 'move';
          onDragStartSound(sound.id);
        }}
        {...dragTargetProps}
        className="group relative flex flex-col justify-between rounded-xl border p-4 transition-colors duration-150 select-none"
        style={{
          backgroundColor: isPlaying ? 'var(--bg-elevated)' : 'var(--bg-surface)',
          borderColor: isDragOver
            ? 'var(--accent-primary)'
            : isPlaying
            ? 'var(--accent-playing)'
            : 'var(--border-subtle)',
          boxShadow: isDragOver ? 'inset 0 0 0 1px var(--accent-primary)' : undefined,
        }}
      >
        {/* Top Row: Title + Hotkey Keycap */}
        <div className="flex items-start justify-between gap-2.5">
          <button
            type="button"
            {...triggerButtonProps}
            className="flex-1 min-w-0 text-left focus-visible:outline-none"
            title={isHoldMode ? t('pad.holdToPlay') : t('pad.play')}
          >
            <h3 className="text-sm font-semibold leading-snug truncate group-hover:text-[var(--accent-primary)] transition-colors">
              {sound.name}
            </h3>
            <div
              className="mt-1 flex items-center gap-1.5 text-[11px] truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              <span className="truncate">{categoryName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums shrink-0">{formatDuration(effectiveDur)}</span>
              {isHoldMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0" style={{ color: 'var(--accent-primary)' }}>
                    {t('pad.hold')}
                  </span>
                </>
              )}
              {isToggleMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0">{t('pad.toggle')}</span>
                </>
              )}
              {hasFade && !isHoldMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums shrink-0">
                    F {sound.fadeIn.toFixed(1)}/{sound.fadeOut.toFixed(1)}s
                  </span>
                </>
              )}
              {sound.hardwareBinding && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono shrink-0">{sound.hardwareBinding.label}</span>
                </>
              )}
              {sound.loop && (
                <>
                  <span aria-hidden="true">·</span>
                  <Repeat className="w-3 h-3 shrink-0 inline" />
                </>
              )}
              {variationCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className="inline-flex items-center gap-0.5 font-mono shrink-0"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    <Shuffle className="w-2.5 h-2.5" />
                    <span>{variationCount + 1}</span>
                  </span>
                </>
              )}
              {hasCustomFx && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono shrink-0" style={{ color: 'var(--accent-primary)' }}>
                    FX
                  </span>
                </>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onStartHotkeyCapture(sound.id);
            }}
            className="shrink-0 h-6 px-2 rounded-md border text-[11px] font-mono tabular-nums transition-colors whitespace-nowrap"
            style={{
              backgroundColor: isRecordingHotkey ? 'var(--accent-soft)' : 'var(--keycap-bg)',
              borderColor: isRecordingHotkey ? 'var(--accent-primary)' : 'var(--keycap-border)',
              color: isRecordingHotkey
                ? 'var(--accent-primary)'
                : sound.hotkey
                ? 'var(--text-primary)'
                : 'var(--text-muted)',
            }}
            title={t('pad.assignHotkey')}
          >
            {isRecordingHotkey
              ? t('common.pressKey')
              : sound.hotkey
              ? formatHotkeyDisplay(sound.hotkey)
              : t('common.addKey')}
          </button>
        </div>

        {/* Clickable / Holdable Waveform Trigger Area */}
        <button
          type="button"
          {...triggerButtonProps}
          className="my-3.5 w-full rounded-lg px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
          style={{ backgroundColor: 'var(--bg-canvas)' }}
          aria-label={isHoldMode ? `Hold to play ${sound.name}` : `Trigger ${sound.name}`}
        >
          <MiniWaveform
            peaks={sound.peaks}
            duration={sound.duration}
            trimStart={sound.trimStart}
            trimEnd={sound.trimEnd}
            playProgress={playProgress}
            height={34}
          />
        </button>

        {/* Quiet inline tags row */}
        {sound.tags.length > 0 && (
          <div
            className="mb-3 flex items-center gap-1.5 overflow-hidden text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {sound.tags.slice(0, 4).map((tag, idx) => (
              <React.Fragment key={tag}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTagClick(tag);
                  }}
                  className="hover:underline truncate transition-colors hover:text-[var(--text-primary)]"
                >
                  #{tag}
                </button>
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Bottom Controls: Play/Stop + Volume + Favorite + Trim/Edit */}
        <div
          className="flex items-center justify-between gap-2 pt-2.5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-1.5">
            {isPlaying && !isHoldMode ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStop(sound.id);
                }}
                className="w-7 h-7 rounded-md flex items-center justify-center transition-colors"
                style={{
                  backgroundColor: 'var(--accent-playing-soft)',
                  color: 'var(--accent-playing)',
                }}
                aria-label={`${t('pad.stop')} ${sound.name}`}
                title={t('pad.stop')}
              >
                <Square className="w-3 h-3 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                {...triggerButtonProps}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isHoldMode) onPressStart(sound);
                }}
                className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: isPlaying ? 'var(--accent-playing-soft)' : 'transparent',
                  color: isPlaying ? 'var(--accent-playing)' : 'var(--text-primary)',
                }}
                aria-label={isHoldMode ? t('pad.holdToPlay') : t('pad.play')}
                title={isHoldMode ? t('pad.holdToPlay') : t('pad.play')}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
              </button>
            )}
          </div>

          {/* Per-Sound Volume Slider */}
          <div className="flex-1 flex items-center gap-1.5 min-w-0 max-w-[130px]">
            <Volume2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={sound.volume}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onVolumeChange(sound.id, parseFloat(e.target.value))}
              aria-label={`${t('list.colVolume')}: ${sound.name}`}
              className="studio-slider flex-1 min-w-0"
            />
            <span
              className="w-8 text-right text-[11px] font-mono tabular-nums shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              {Math.round(sound.volume * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(sound.id);
              }}
              className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                color: sound.favorite ? 'var(--accent-warn)' : 'var(--text-muted)',
              }}
              aria-label={sound.favorite ? t('pad.favorited') : t('pad.favorite')}
              title={sound.favorite ? t('pad.favorited') : t('pad.favorite')}
            >
              <Star className={`w-3.5 h-3.5 ${sound.favorite ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(sound);
              }}
              className="w-7 h-7 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
              aria-label={`${t('list.colEdit')}: ${sound.name}`}
              title={t('pad.editTooltip')}
            >
              <Scissors className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </article>
    );
  }
);

SoundPadCard.displayName = 'SoundPadCard';
