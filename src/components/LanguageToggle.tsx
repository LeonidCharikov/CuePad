import React from 'react';
import type { Language } from '../types/soundpad';
import { useI18n } from '../i18n/I18nContext';

interface LanguageToggleProps {
  language: Language;
  onToggle: (next: Language) => void;
}

const UkFlagSvg: React.FC = () => (
  <svg
    viewBox="0 0 60 40"
    className="w-[18px] h-[13px] rounded-[2px] shrink-0 overflow-hidden"
    aria-hidden="true"
  >
    <rect width="60" height="40" fill="#012169" />
    <path d="M0,0 L60,40 M60,0 L0,40" stroke="#FFFFFF" strokeWidth="7" />
    <path d="M0,0 L60,40 M60,0 L0,40" stroke="#C8102E" strokeWidth="3.5" />
    <path d="M30,0 V40 M0,20 H60" stroke="#FFFFFF" strokeWidth="11" />
    <path d="M30,0 V40 M0,20 H60" stroke="#C8102E" strokeWidth="6.5" />
  </svg>
);

const RuFlagSvg: React.FC = () => (
  <svg
    viewBox="0 0 60 40"
    className="w-[18px] h-[13px] rounded-[2px] shrink-0 overflow-hidden ring-1 ring-inset ring-black/15"
    aria-hidden="true"
  >
    <rect width="60" height="13.34" y="0" fill="#FFFFFF" />
    <rect width="60" height="13.34" y="13.33" fill="#0039A6" />
    <rect width="60" height="13.34" y="26.66" fill="#D52B1E" />
  </svg>
);

export const LanguageToggle: React.FC<LanguageToggleProps> = ({ language, onToggle }) => {
  const { t } = useI18n();
  const next: Language = language === 'en' ? 'ru' : 'en';
  const label =
    language === 'en' ? t('header.switchLanguageToRu') : t('header.switchLanguageToEn');

  return (
    <button
      type="button"
      onClick={() => onToggle(next)}
      className="w-8 h-8 rounded-lg border flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)] shrink-0"
      style={{
        borderColor: 'var(--border-subtle)',
      }}
      title={label}
      aria-label={label}
    >
      {language === 'en' ? <UkFlagSvg /> : <RuFlagSvg />}
    </button>
  );
};
