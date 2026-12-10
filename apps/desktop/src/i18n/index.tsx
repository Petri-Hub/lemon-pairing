import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { en, type Messages } from './en';
import { ptBR } from './pt-BR';

export type Locale = 'en' | 'pt-BR';
export type LanguagePreference = 'auto' | Locale;

export function detectSystemLocale(): Locale {
  const candidates =
    typeof navigator !== 'undefined'
      ? navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language]
      : [];
  for (const tag of candidates) {
    const lower = tag.toLowerCase();
    if (lower === 'pt' || lower.startsWith('pt-')) {
      return 'pt-BR';
    }
    if (lower === 'en' || lower.startsWith('en-')) {
      return 'en';
    }
  }
  return 'en';
}

export function resolveLocale(saved: string | null): Locale {
  if (saved === 'en') return 'en';
  if (saved === 'pt-BR' || saved === 'pt') return 'pt-BR';
  return detectSystemLocale();
}

const I18nContext = createContext<{ locale: Locale; t: Messages }>({
  locale: 'en',
  t: en,
});

export function I18nProvider({
  savedLanguage,
  children,
}: {
  savedLanguage: string | null;
  children: ReactNode;
}) {
  const value = useMemo(() => {
    const locale = resolveLocale(savedLanguage);
    return {
      locale,
      t: locale === 'pt-BR' ? ptBR : en,
    };
  }, [savedLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): { locale: Locale; t: Messages } {
  return useContext(I18nContext);
}

const STALE_MS = 7 * 24 * 60 * 60 * 1000;

export function formatThreadActivity(
  lastUsedAt: string | null,
  pairedAt: string,
  t: Messages,
): { label: string; stale: boolean } {
  if (!lastUsedAt) {
    const pairedMs = Date.parse(pairedAt);
    const stale =
      Number.isFinite(pairedMs) && Date.now() - pairedMs >= STALE_MS;
    return {
      label: stale
        ? `${t.home.activity.stalePrefix} · ${t.home.activity.neverUsed}`
        : t.home.activity.neverUsed,
      stale,
    };
  }

  const usedMs = Date.parse(lastUsedAt);
  if (!Number.isFinite(usedMs)) {
    return { label: t.home.activity.neverUsed, stale: false };
  }

  const diffMs = Math.max(0, Date.now() - usedMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 2) {
    return { label: t.home.activity.justNow, stale: false };
  }
  if (mins < 60) {
    return { label: t.home.activity.minutesAgo(mins), stale: false };
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return { label: t.home.activity.hoursAgo(hours), stale: false };
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return { label: t.home.activity.daysAgo(days), stale: false };
  }
  const weeks = Math.floor(days / 7);
  return {
    label: `${t.home.activity.stalePrefix} · ${t.home.activity.weeksAgo(weeks)}`,
    stale: true,
  };
}
