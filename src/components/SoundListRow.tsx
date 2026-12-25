import React, { useState } from 'react';
import { Music2, Play, Repeat, Scissors, Shuffle, Square, Star } from 'lucide-react';
import type { PadVisualStyle, SoundItem } from '../types/soundpad';
import { formatDuration, formatHotkeyDisplay, getEffectiveDuration } from '../utils/audioMath';
import { MiniWaveform } from './MiniWaveform';
import { useI18n } from '../i18n/I18nContext';
import { useSoundImageUrl } from '../services/imageCacheService';

interface SoundListRowProps {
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

export const SoundListRow: React.FC<SoundListRowProps> = React.memo(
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
    const isPictureList = visualStyle !== 'waveform';
    const imageUrl = useSoundImageUrl(
      sound.id,
      isPictureList && Boolean(sound.hasImage),
      sound.imageUpdatedAt
    );

    const isPlaying = playProgress !== null;
    const effectiveDur = getEffectiveDuration(sound);
    const isHoldMode = sound.triggerMode === 'hold';
    const variationCount = sound.variations?.length ?? 0;
    const hasCustomFx = Boolean(sound.fxPreset && sound.fxPreset !== 'off');

    const triggerProps = isHoldMode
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
          onClick: () => (isPlaying ? onStop(sound.id) : onPressStart(sound)),
        };

    return (
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/cuepad-sound-id', sound.id);
          e.dataTransfer.effectAllowed = 'move';
          onDragStartSound(sound.id);
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('text/cuepad-sound-id')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (!isDragOver) setIsDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsDragOver(false);
          }
        }}
        onDrop={(e) => {
          const draggedId = e.dataTransfer.getData('text/cuepad-sound-id');
          setIsDragOver(false);
          if (draggedId && draggedId !== sound.id) {
            e.preventDefault();
            e.stopPropagation();
            onReorderSound(draggedId, sound.id);
          }
        }}
        className={`group relative grid items-center gap-3 px-3.5 py-2 border-b text-xs transition-colors hover:bg-[var(--bg-hover)] select-none ${
          isPictureList
            ? 'grid-cols-[44px_minmax(180px,2fr)_96px_76px_124px_70px]'
            : 'grid-cols-[36px_minmax(150px,1.5fr)_minmax(110px,1fr)_96px_76px_124px_70px]'
        }`}
        style={{
          borderColor: isDragOver ? 'var(--accent-primary)' : 'var(--border-subtle)',
          backgroundColor: isDragOver
            ? 'var(--accent-soft)'
            : isPlaying
            ? 'var(--accent-playing-soft)'
            : 'transparent',
        }}
      >
        {/* Left Trigger: Square Cover Picture (Picture Mode) OR Play Button (Waveform Mode) */}
        {isPictureList ? (
          <button
            type="button"
            {...triggerProps}
            className="relative w-10 h-10 rounded-lg border overflow-hidden flex items-center justify-center shrink-0 transition-colors"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: isPlaying ? 'var(--accent-playing)' : 'var(--border-subtle)',
            }}
            aria-label={
              isHoldMode
                ? `Hold to play ${sound.name}`
                : isPlaying
                ? `Stop ${sound.name}`
                : `Play ${sound.name}`
            }
          >
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={sound.name}
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-full object-cover"
              />
            ) : (
              <Music2 className="w-4 h-4 opacity-50" style={{ color: 'var(--text-muted)' }} />
            )}
            <span
              className={`absolute inset-0 flex items-center justify-center transition-opacity duration-150 ${
                isPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
              style={{
                backgroundColor: isPlaying ? 'rgba(16, 185, 129, 0.78)' : 'rgba(10, 12, 16, 0.6)',
                color: '#ffffff',
              }}
            >
              {isPlaying && !isHoldMode ? (
                <Square className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </span>
          </button>
        ) : (
          <button
            type="button"
            {...triggerProps}
            className="w-7 h-7 rounded-md flex items-center justify-center transition-colors"
            style={{
              backgroundColor: isPlaying ? 'var(--accent-playing)' : 'var(--bg-elevated)',
              color: isPlaying ? '#ffffff' : 'var(--text-primary)',
            }}
            aria-label={
              isHoldMode
                ? `Hold to play ${sound.name}`
                : isPlaying
                ? `Stop ${sound.name}`
                : `Play ${sound.name}`
            }
          >
            {isPlaying && !isHoldMode ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
          </button>
        )}

        {/* Title + Category, Mode, Hardware & Tags */}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              {...triggerProps}
              className="font-medium truncate text-left hover:underline"
              style={{ color: 'var(--text-primary)' }}
            >
              {sound.name}
            </button>
            {sound.loop && (
              <Repeat className="w-3 h-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
            )}
            {variationCount > 0 && (
              <span
                className="inline-flex items-center gap-0.5 text-[10px] font-mono shrink-0"
                style={{ color: 'var(--accent-primary)' }}
              >
                <Shuffle className="w-3 h-3" />
                <span>{variationCount + 1}</span>
              </span>
            )}
            {hasCustomFx && (
              <span
                className="text-[10px] font-mono shrink-0"
                style={{ color: 'var(--accent-primary)' }}
              >
                FX
              </span>
            )}
          </div>
          <div
            className="flex items-center gap-1.5 text-[11px] truncate"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>{categoryName}</span>
            {isHoldMode && (
              <>
                <span aria-hidden="true">·</span>
                <span style={{ color: 'var(--accent-primary)' }}>{t('pad.hold')}</span>
              </>
            )}
            {sound.hardwareBinding && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{sound.hardwareBinding.label}</span>
              </>
            )}
            {sound.tags.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                {sound.tags.slice(0, 3).map((tag, idx) => (
                  <React.Fragment key={tag}>
                    {idx > 0 && <span aria-hidden="true">,</span>}
                    <button
                      type="button"
                      onClick={() => onTagClick(tag)}
                      className="hover:underline hover:text-[var(--text-primary)]"
                    >
                      #{tag}
                    </button>
                  </React.Fragment>
                ))}
              </>
            )}
          </div>
        </div>

        {/* Mini Waveform (Classic Waveform mode only) */}
        {!isPictureList && (
          <button
            type="button"
            {...triggerProps}
            className="w-full py-1"
            aria-label={`Play waveform for ${sound.name}`}
          >
            <MiniWaveform
              peaks={sound.peaks}
              duration={sound.duration}
              trimStart={sound.trimStart}
              trimEnd={sound.trimEnd}
              playProgress={playProgress}
              height={22}
            />
          </button>
        )}

        {/* Hotkey */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onStartHotkeyCapture(sound.id)}
            className="h-6 px-2 rounded border font-mono text-[11px] tabular-nums whitespace-nowrap max-w-full truncate"
            style={{
              backgroundColor: isRecordingHotkey ? 'var(--accent-soft)' : 'var(--keycap-bg)',
              borderColor: isRecordingHotkey ? 'var(--accent-primary)' : 'var(--keycap-border)',
              color: isRecordingHotkey
                ? 'var(--accent-primary)'
                : sound.hotkey
                ? 'var(--text-primary)'
                : 'var(--text-muted)',
            }}
          >
            {isRecordingHotkey
              ? t('common.pressShort')
              : sound.hotkey
              ? formatHotkeyDisplay(sound.hotkey)
              : t('common.addKey')}
          </button>
        </div>

        {/* Duration & LUFS */}
        <div className="text-right font-mono tabular-nums">
          <div style={{ color: 'var(--text-primary)' }}>{formatDuration(effectiveDur)}</div>
          {sound.measuredLufs !== undefined && sound.measuredLufs !== null && (
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {sound.measuredLufs.toFixed(0)} LUFS
            </div>
          )}
        </div>

        {/* Inline Volume */}
        <div className="flex items-center gap-1.5">
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={sound.volume}
            onChange={(e) => onVolumeChange(sound.id, parseFloat(e.target.value))}
            aria-label={`Volume for ${sound.name}`}
            className="studio-slider flex-1 min-w-0"
          />
          <span
            className="w-8 text-right font-mono text-[11px] tabular-nums shrink-0"
            style={{ color: 'var(--text-muted)' }}
          >
            {Math.round(sound.volume * 100)}%
          </span>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => onToggleFavorite(sound.id)}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-[var(--bg-elevated)]"
            style={{ color: sound.favorite ? 'var(--accent-warn)' : 'var(--text-muted)' }}
            aria-label={sound.favorite ? t('pad.favorited') : t('pad.favorite')}
          >
            <Star className={`w-3.5 h-3.5 ${sound.favorite ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => onEdit(sound)}
            className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-[var(--bg-elevated)]"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={`${t('list.colEdit')}: ${sound.name}`}
            title={t('pad.editTooltip')}
          >
            <Scissors className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Subtle bottom playback sweep bar in picture list mode */}
        {isPictureList && isPlaying && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5">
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
    );
  }
);

SoundListRow.displayName = 'SoundListRow';
