import React, { createContext, useCallback, useContext, useMemo } from 'react';
import type { Language } from '../types/soundpad';
import { TRANSLATIONS, type TranslationKey } from './translations';

type TranslateParams = Record<string, string | number>;

interface I18nContextValue {
  language: Language;
  t: (key: TranslationKey, params?: TranslateParams) => string;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  t: (key) => TRANSLATIONS.en[key],
});

interface I18nProviderProps {
  language: Language;
  children: React.ReactNode;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({ language, children }) => {
  const t = useCallback(
    (key: TranslationKey, params?: TranslateParams): string => {
      const dict = TRANSLATIONS[language] ?? TRANSLATIONS.en;
      let text = dict[key] ?? TRANSLATIONS.en[key];
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replaceAll(`{${k}}`, String(v));
        }
      }
      return text;
    },
    [language]
  );

  const value = useMemo<I18nContextValue>(() => ({ language, t }), [language, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
