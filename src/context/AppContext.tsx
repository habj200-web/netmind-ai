import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { translations, type Language, type TranslationDictionary } from '../i18n/translations';
import { initializeTelegramMiniApp } from '../services/telegramService';
import type { TelegramEnvironmentState } from '../types/telegram';

export type MainSection = 'networks' | 'monitoring' | 'assistant';
export type ThemeMode = 'light' | 'dark';

interface AppContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: TranslationDictionary;
  dir: 'rtl' | 'ltr';
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  activeSection: MainSection;
  setActiveSection: (section: MainSection) => void;
  selectedNetworkId: string | null;
  setSelectedNetworkId: (id: string | null) => void;
  telegram: TelegramEnvironmentState;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const STORAGE_LANG_KEY = 'netmind_language';
const STORAGE_THEME_KEY = 'netmind_theme';
const STORAGE_SELECTED_NETWORK_KEY = 'netmind_selected_network_id';

const LEGACY_STORAGE_LANG_KEY = 'snm_language';
const LEGACY_STORAGE_THEME_KEY = 'snm_theme';
const LEGACY_STORAGE_SELECTED_NETWORK_KEY = 'snm_selected_network_id';

function safeGetStorageItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorageItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or restricted WebView errors
  }
}

function safeRemoveStorageItem(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

function readMigratedStorageItem(newKey: string, legacyKey: string): string | null {
  const current = safeGetStorageItem(newKey);
  if (current !== null) {
    return current;
  }
  const legacy = safeGetStorageItem(legacyKey);
  if (legacy !== null) {
    safeSetStorageItem(newKey, legacy);
    return legacy;
  }
  return null;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = readMigratedStorageItem(STORAGE_LANG_KEY, LEGACY_STORAGE_LANG_KEY);
    return saved === 'en' ? 'en' : 'ar';
  });

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = readMigratedStorageItem(STORAGE_THEME_KEY, LEGACY_STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
    return 'light';
  });

  const [activeSection, setActiveSection] = useState<MainSection>('networks');

  const [selectedNetworkId, setSelectedNetworkIdState] = useState<string | null>(() => {
    return readMigratedStorageItem(
      STORAGE_SELECTED_NETWORK_KEY,
      LEGACY_STORAGE_SELECTED_NETWORK_KEY
    );
  });

  const [telegram, setTelegram] = useState<TelegramEnvironmentState>({
    isTelegram: false,
    isDevelopmentFallback: true,
    platform: 'unknown',
    colorScheme: 'light',
    initDataPresent: false,
    user: null,
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  const dir: 'rtl' | 'ltr' = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    safeSetStorageItem(STORAGE_LANG_KEY, language);
  }, [language, dir]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    safeSetStorageItem(STORAGE_THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const cleanup = initializeTelegramMiniApp((envState) => {
      setTelegram(envState);
      if (envState.isTelegram && !safeGetStorageItem(STORAGE_THEME_KEY) && !safeGetStorageItem(LEGACY_STORAGE_THEME_KEY)) {
        setThemeState(envState.colorScheme);
      }
    });
    return cleanup;
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState((prev) => (prev === 'ar' ? 'en' : 'ar'));
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setSelectedNetworkId = useCallback((id: string | null) => {
    setSelectedNetworkIdState(id);
    if (id) {
      safeSetStorageItem(STORAGE_SELECTED_NETWORK_KEY, id);
    } else {
      safeRemoveStorageItem(STORAGE_SELECTED_NETWORK_KEY);
    }
  }, []);

  const contextValue = useMemo<AppContextValue>(
    () => ({
      language,
      setLanguage,
      toggleLanguage,
      t: translations[language],
      dir,
      theme,
      setTheme,
      toggleTheme,
      activeSection,
      setActiveSection,
      selectedNetworkId,
      setSelectedNetworkId,
      telegram,
    }),
    [
      language,
      setLanguage,
      toggleLanguage,
      dir,
      theme,
      setTheme,
      toggleTheme,
      activeSection,
      selectedNetworkId,
      setSelectedNetworkId,
      telegram,
    ]
  );

  return (
    <AppContext.Provider value={contextValue}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
