import React, { useRef, useState } from 'react';
import { Check, Download, Package, Upload, X } from 'lucide-react';
import type { Category, SoundItem } from '../types/soundpad';
import {
  exportSoundPack,
  importSoundPack,
  triggerBlobDownload,
} from '../services/soundPackService';
import { useI18n } from '../i18n/I18nContext';

interface SoundPackModalProps {
  sounds: SoundItem[];
  categories: Category[];
  onImportComplete: (imported: {
    sounds: SoundItem[];
    newCategories: Category[];
    packName: string;
    skippedCount: number;
  }) => void;
  onClose: () => void;
}

export const SoundPackModal: React.FC<SoundPackModalProps> = ({
  sounds,
  categories,
  onImportComplete,
  onClose,
}) => {
  const { t } = useI18n();
  const [packName, setPackName] = useState(() => t('pack.defaultName'));
  const [scope, setScope] = useState<string>('all');
  const [keepHotkeys, setKeepHotkeys] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const soundsForExport = sounds.filter((s) => {
    if (scope === 'all') return true;
    if (scope === 'favorites') return s.favorite;
    return s.categoryId === scope;
  });

  const handleExport = async () => {
    if (soundsForExport.length === 0) {
      setFeedback({ type: 'err', text: t('pack.noSoundsErr') });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const blob = await exportSoundPack({
        packName,
        sounds: soundsForExport,
        categories,
      });
      const slug = (packName.trim() || 'cuepad-pack')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const filename = `${slug || 'cuepad-pack'}.cuepack`;
      triggerBlobDownload(blob, filename);
      setFeedback({
        type: 'ok',
        text: t('pack.exportedOk', { count: soundsForExport.length, file: filename }),
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('pack.exportFail'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (file: File) => {
    setBusy(true);
    setFeedback(null);
    try {
      const existingHotkeys = new Set(sounds.map((s) => s.hotkey).filter(Boolean));
      const result = await importSoundPack(file, categories, existingHotkeys, { keepHotkeys });
      onImportComplete({
        sounds: result.importedSounds,
        newCategories: result.newCategories,
        packName: result.packName,
        skippedCount: result.skippedCount,
      });
      setFeedback({
        type: 'ok',
        text:
          result.skippedCount > 0
            ? t('pack.importedOkSkipped', {
                count: result.importedSounds.length,
                name: result.packName,
                skipped: result.skippedCount,
              })
            : t('pack.importedOk', {
                count: result.importedSounds.length,
                name: result.packName,
              }),
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('pack.importFail'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={t('pack.title')}
    >
      <div
        className="w-full max-w-xl rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-3.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-sm font-semibold">{t('pack.title')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)]"
            aria-label={t('pack.close')}
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Export Section */}
          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold">{t('pack.exportHeading')}</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {t('pack.exportDesc')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {t('pack.packName')}
                </label>
                <input
                  type="text"
                  value={packName}
                  onChange={(e) => setPackName(e.target.value)}
                  className="w-full h-9 px-3 text-xs rounded-lg border outline-none focus:border-[var(--accent-primary)]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {t('pack.includeSounds')}
                </label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border outline-none focus:border-[var(--accent-primary)]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="all">{t('pack.entireLibrary', { count: sounds.length })}</option>
                  <option value="favorites">
                    {t('pack.favoritesScope', { count: sounds.filter((s) => s.favorite).length })}
                  </option>
                  {categories.map((cat) => {
                    const count = sounds.filter((s) => s.categoryId === cat.id).length;
                    return (
                      <option key={cat.id} value={cat.id}>
                        {t('pack.categoryScope', { name: cat.name, count })}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || soundsForExport.length === 0}
              onClick={() => void handleExport()}
              className="h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-fg)',
              }}
            >
              <Download className="w-3.5 h-3.5" />
              {busy
                ? t('pack.packaging')
                : t('pack.exportBtn', { count: soundsForExport.length })}
            </button>
          </div>

          <hr style={{ borderColor: 'var(--border-subtle)' }} />

          {/* Import Section */}
          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold">{t('pack.importHeading')}</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {t('pack.importDesc')}
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer select-none" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={keepHotkeys}
                onChange={(e) => setKeepHotkeys(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              {t('pack.keepHotkeys')}
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept=".cuepack,.zip,application/zip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleImportFile(file);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-5 px-4 rounded-lg border border-dashed text-xs font-medium flex flex-col items-center justify-center gap-1.5 transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Upload className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
              <span>{t('pack.chooseFile')}</span>
            </button>
          </div>

          {feedback && (
            <div
              className="px-3 py-2.5 rounded-lg border text-xs flex items-center gap-2"
              style={{
                borderColor: feedback.type === 'ok' ? 'var(--accent-playing)' : 'var(--accent-danger)',
                backgroundColor:
                  feedback.type === 'ok' ? 'var(--accent-playing-soft)' : 'var(--accent-danger-soft)',
                color: feedback.type === 'ok' ? 'var(--accent-playing)' : 'var(--accent-danger)',
              }}
            >
              {feedback.type === 'ok' && <Check className="w-3.5 h-3.5 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
