import React from 'react';
import { Play, Repeat, Scissors, Square, Star, Volume2 } from 'lucide-react';
import type { SoundItem } from '../types/soundpad';
import { formatDuration, formatHotkeyDisplay, getEffectiveDuration } from '../utils/audioMath';
import { MiniWaveform } from './MiniWaveform';
import { useI18n } from '../i18n/I18nContext';

interface SoundPadCardProps {
  sound: SoundItem;
  categoryName: string;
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
}

export const SoundPadCard: React.FC<SoundPadCardProps> = React.memo(
  ({
    sound,
    categoryName,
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
  }) => {
    const { t } = useI18n();
    const isPlaying = playProgress !== null;
    const effectiveDur = getEffectiveDuration(sound);
    const hasFade = sound.fadeIn > 0 || sound.fadeOut > 0;
    const isHoldMode = sound.triggerMode === 'hold';
    const isToggleMode = sound.triggerMode === 'toggle';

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

    return (
      <article
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/cuepad-sound-id', sound.id);
          e.dataTransfer.effectAllowed = 'move';
          onDragStartSound(sound.id);
        }}
        className="group relative flex flex-col justify-between rounded-xl border p-4 transition-colors duration-150 select-none"
        style={{
          backgroundColor: isPlaying ? 'var(--bg-elevated)' : 'var(--bg-surface)',
          borderColor: isPlaying ? 'var(--accent-playing)' : 'var(--border-subtle)',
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
