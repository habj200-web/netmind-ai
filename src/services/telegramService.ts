import WebApp from '@twa-dev/sdk';
import type { TelegramEnvironmentState } from '../types/telegram';

interface TelegramSafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramRawWebApp {
  initData?: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
  };
  platform?: string;
  colorScheme?: 'light' | 'dark';
  viewportHeight?: number;
  viewportStableHeight?: number;
  safeAreaInset?: TelegramSafeAreaInset;
  contentSafeAreaInset?: TelegramSafeAreaInset;
  themeParams?: {
    bg_color?: string;
    secondary_bg_color?: string;
    text_color?: string;
    button_color?: string;
  };
  ready?: () => void;
  expand?: () => void;
  onEvent?: (eventType: string, cb: () => void) => void;
  offEvent?: (eventType: string, cb: () => void) => void;
  HapticFeedback?: {
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  };
}

function getRawWebApp(): TelegramRawWebApp | null {
  if (typeof window === 'undefined') return null;
  const globalTg = (window as unknown as { Telegram?: { WebApp?: TelegramRawWebApp } }).Telegram?.WebApp;
  return globalTg ?? (WebApp as unknown as TelegramRawWebApp);
}

export function getTelegramInitData(): string {
  const tg = getRawWebApp();
  return tg?.initData?.trim() || '';
}

export function triggerTelegramNotificationHaptic(
  type: 'error' | 'success' | 'warning'
): boolean {
  const tg = getRawWebApp();
  try {
    if (typeof tg?.HapticFeedback?.notificationOccurred === 'function') {
      tg.HapticFeedback.notificationOccurred(type);
      return true;
    }
  } catch {
    // Ignore when running outside a supported Telegram client
  }
  return false;
}

export function initializeTelegramMiniApp(
  onUpdate?: (state: TelegramEnvironmentState) => void
): () => void {
  const tg = getRawWebApp();
  const initData = tg?.initData?.trim() || '';
  const platform = tg?.platform || 'unknown';
  const isTelegram = Boolean(initData) || (platform !== 'unknown' && platform !== 'web');

  try {
    tg?.ready?.();
    tg?.expand?.();
  } catch {
    // Ignore outside Telegram client
  }

  const syncViewportCss = () => {
    const height = tg?.viewportStableHeight || tg?.viewportHeight || window.innerHeight;
    if (typeof document !== 'undefined') {
      const rootStyle = document.documentElement.style;
      if (height) {
        rootStyle.setProperty('--tg-viewport-height', `${height}px`);
      }
      const sysInset = tg?.safeAreaInset;
      const contentInset = tg?.contentSafeAreaInset;
      const topInset = Math.max(sysInset?.top ?? 0, contentInset?.top ?? 0);
      const bottomInset = Math.max(sysInset?.bottom ?? 0, contentInset?.bottom ?? 0);
      const leftInset = Math.max(sysInset?.left ?? 0, contentInset?.left ?? 0);
      const rightInset = Math.max(sysInset?.right ?? 0, contentInset?.right ?? 0);

      if (topInset > 0) {
        rootStyle.setProperty('--tg-safe-top', `max(${topInset}px, env(safe-area-inset-top, 0px))`);
      }
      if (bottomInset > 0) {
        rootStyle.setProperty(
          '--tg-safe-bottom',
          `max(${bottomInset}px, env(safe-area-inset-bottom, 0px))`
        );
      }
      if (leftInset > 0) {
        rootStyle.setProperty('--tg-safe-left', `max(${leftInset}px, env(safe-area-inset-left, 0px))`);
      }
      if (rightInset > 0) {
        rootStyle.setProperty(
          '--tg-safe-right',
          `max(${rightInset}px, env(safe-area-inset-right, 0px))`
        );
      }
    }
  };

  const buildState = (): TelegramEnvironmentState => {
    const rawUser = tg?.initDataUnsafe?.user;
    return {
      isTelegram,
      isDevelopmentFallback: !isTelegram,
      platform,
      colorScheme: tg?.colorScheme === 'dark' ? 'dark' : 'light',
      initDataPresent: Boolean(initData),
      user: rawUser
        ? {
            id: rawUser.id,
            firstName: rawUser.first_name,
            lastName: rawUser.last_name,
            username: rawUser.username,
            languageCode: rawUser.language_code,
          }
        : null,
      viewportHeight: tg?.viewportStableHeight || tg?.viewportHeight || window.innerHeight,
    };
  };

  syncViewportCss();
  onUpdate?.(buildState());

  const handleViewportChange = () => {
    syncViewportCss();
    onUpdate?.(buildState());
  };

  const handleThemeChange = () => {
    onUpdate?.(buildState());
  };

  try {
    tg?.onEvent?.('viewportChanged', handleViewportChange);
    tg?.onEvent?.('safeAreaChanged', handleViewportChange);
    tg?.onEvent?.('contentSafeAreaChanged', handleViewportChange);
    tg?.onEvent?.('themeChanged', handleThemeChange);
  } catch {
    // Fallback listener not needed outside Telegram
  }

  window.addEventListener('resize', handleViewportChange);

  return () => {
    try {
      tg?.offEvent?.('viewportChanged', handleViewportChange);
      tg?.offEvent?.('safeAreaChanged', handleViewportChange);
      tg?.offEvent?.('contentSafeAreaChanged', handleViewportChange);
      tg?.offEvent?.('themeChanged', handleThemeChange);
    } catch {
      // Ignore cleanup errors
    }
    window.removeEventListener('resize', handleViewportChange);
  };
}
