import React, { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import {
  closeWindow,
  isDesktopWindow,
  isWindowMaximized,
  minimizeWindow,
  toggleMaximizeWindow,
} from '../services/windowControlService';
import { useI18n } from '../i18n/I18nContext';

export const WindowControls: React.FC = () => {
  const { t } = useI18n();
  const [isDesktop] = useState<boolean>(() => isDesktopWindow());
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isDesktop) return;
    let active = true;

    const syncMaximized = async () => {
      const state = await isWindowMaximized();
      if (active) setMaximized(state);
    };

    void syncMaximized();
    window.addEventListener('resize', syncMaximized);
    return () => {
      active = false;
      window.removeEventListener('resize', syncMaximized);
    };
  }, [isDesktop]);

  if (!isDesktop) return null;

  return (
    <div
      className="flex items-center pl-2.5 ml-1 border-l gap-0.5 shrink-0"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <button
        type="button"
        onClick={() => void minimizeWindow()}
        className="w-8 h-8 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
        style={{ color: 'var(--text-secondary)' }}
        aria-label={t('window.minimize')}
        title={t('window.minimize')}
      >
        <Minus className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={async () => {
          const next = await toggleMaximizeWindow();
          setMaximized(next);
        }}
        className="w-8 h-8 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
        style={{ color: 'var(--text-secondary)' }}
        aria-label={maximized ? t('window.restore') : t('window.maximize')}
        title={maximized ? t('window.restore') : t('window.maximize')}
      >
        {maximized ? (
          <Copy className="w-3 h-3 -scale-x-100" />
        ) : (
          <Square className="w-3 h-3" />
        )}
      </button>

      <button
        type="button"
        onClick={() => void closeWindow()}
        className="w-8 h-8 rounded-md flex items-center justify-center transition-colors hover:bg-[var(--accent-danger)] hover:text-white"
        style={{ color: 'var(--text-secondary)' }}
        aria-label={t('window.close')}
        title={t('window.close')}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
