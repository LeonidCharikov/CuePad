import React, { useEffect } from 'react';
import { Mic, RotateCcw, Sliders, Volume2, VolumeX, X } from 'lucide-react';
import type { AppSettings, FxPresetId, MicPassthroughStatus } from '../types/soundpad';
import { FX_PRESET_IDS } from '../utils/dspFxChain';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';

interface FxRackModalProps {
  settings: AppSettings;
  micStatus: MicPassthroughStatus;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenAudioSettings: () => void;
  onClose: () => void;
}

const FX_LABEL_KEYS: Record<FxPresetId, TranslationKey> = {
  off: 'fx.preset.off',
  radio: 'fx.preset.radio',
  'bass-boost': 'fx.preset.bass-boost',
  reverb: 'fx.preset.reverb',
  megaphone: 'fx.preset.megaphone',
  telephone: 'fx.preset.telephone',
};

export const FxRackModal: React.FC<FxRackModalProps> = ({
  settings,
  micStatus,
  onUpdateSettings,
  onOpenAudioSettings,
  onClose,
}) => {
  const { t } = useI18n();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const hasAnyActive =
    settings.micFxPreset !== 'off' ||
    settings.soundFxPreset !== 'off' ||
    settings.autoDuckingEnabled;

  const handleResetAll = () => {
    onUpdateSettings({
      micFxPreset: 'off',
      soundFxPreset: 'off',
      autoDuckingEnabled: false,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('fx.title')}
        className="w-full max-w-xl rounded-xl border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sliders className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-sm font-semibold truncate">{t('fx.title')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={t('fx.close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* 1. Live Microphone FX */}
          <section className="space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold flex items-center gap-1.5">
                  <Mic
                    className="w-3.5 h-3.5"
                    style={{
                      color: micStatus.active ? 'var(--accent-playing)' : 'var(--text-muted)',
                    }}
                  />
                  <span>{t('fx.micHeading')}</span>
                </h3>
                <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t('fx.micDesc')}
                </p>
              </div>
              {micStatus.active ? (
                <span
                  className="text-[11px] font-mono whitespace-nowrap shrink-0"
                  style={{ color: 'var(--accent-playing)' }}
                >
                  {t('deck.micLive')}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAudioSettings}
                  className="text-[11px] font-medium whitespace-nowrap shrink-0 hover:underline"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  {t('fx.openAudioSetup')}
                </button>
              )}
            </div>

            {!micStatus.active && (
              <p
                className="text-[11px] px-3 py-2 rounded-lg border leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {t('fx.micInactiveHint')}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {FX_PRESET_IDS.map((preset) => {
                const active = settings.micFxPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateSettings({ micFxPreset: preset })}
                    className="h-9 px-3 rounded-lg border text-xs font-medium text-left transition-colors whitespace-nowrap truncate"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {t(FX_LABEL_KEYS[preset])}
                  </button>
                );
              })}
            </div>
          </section>

          <hr style={{ borderColor: 'var(--border-subtle)' }} />

          {/* 2. Master Soundboard FX */}
          <section className="space-y-2.5">
            <div>
              <h3 className="text-xs font-semibold flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                <span>{t('fx.soundHeading')}</span>
              </h3>
              <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {t('fx.soundDesc')}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {FX_PRESET_IDS.map((preset) => {
                const active = settings.soundFxPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateSettings({ soundFxPreset: preset })}
                    className="h-9 px-3 rounded-lg border text-xs font-medium text-left transition-colors whitespace-nowrap truncate"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {t(FX_LABEL_KEYS[preset])}
                  </button>
                );
              })}
            </div>
          </section>

          <hr style={{ borderColor: 'var(--border-subtle)' }} />

          {/* 3. Voice Auto-Ducking */}
          <section
            className="p-3.5 rounded-lg border space-y-3"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: settings.autoDuckingEnabled
                ? 'var(--accent-primary)'
                : 'var(--border-subtle)',
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold flex items-center gap-1.5">
                  <VolumeX
                    className="w-3.5 h-3.5"
                    style={{
                      color: settings.autoDuckingEnabled
                        ? 'var(--accent-primary)'
                        : 'var(--text-muted)',
                    }}
                  />
                  <span>{t('fx.duckingHeading')}</span>
                </h3>
                <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t('fx.duckingDesc')}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ autoDuckingEnabled: !settings.autoDuckingEnabled })
                }
                className="h-7 px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: settings.autoDuckingEnabled
                    ? 'var(--accent-playing-soft)'
                    : 'var(--bg-surface)',
                  borderColor: settings.autoDuckingEnabled
                    ? 'var(--accent-playing)'
                    : 'var(--border-subtle)',
                  color: settings.autoDuckingEnabled
                    ? 'var(--accent-playing)'
                    : 'var(--text-secondary)',
                }}
              >
                {settings.autoDuckingEnabled ? t('common.enabled') : t('common.enable')}
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span style={{ color: 'var(--text-secondary)' }}>{t('fx.duckingLevel')}</span>
                <span
                  className="font-mono tabular-nums font-medium"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {Math.round(settings.autoDuckingDepth * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.85}
                step={0.05}
                value={settings.autoDuckingDepth}
                onChange={(e) =>
                  onUpdateSettings({ autoDuckingDepth: parseFloat(e.target.value) })
                }
                aria-label={t('fx.duckingLevel')}
                className="studio-slider w-full"
              />
            </div>
          </section>
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={handleResetAll}
            disabled={!hasAnyActive}
            className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap disabled:opacity-45"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('fx.resetAll')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg text-xs font-medium whitespace-nowrap"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-fg)',
            }}
          >
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
};
