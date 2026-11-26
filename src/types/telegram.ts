export interface TelegramUserSummary {
  id: number;
  firstName: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
}

export interface TelegramEnvironmentState {
  isTelegram: boolean;
  isDevelopmentFallback: boolean;
  platform: string;
  colorScheme: 'light' | 'dark';
  initDataPresent: boolean;
  user: TelegramUserSummary | null;
  viewportHeight: number;
}
