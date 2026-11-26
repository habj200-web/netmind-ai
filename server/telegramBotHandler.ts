import crypto from 'node:crypto';
import express, { type Router } from 'express';
import { listNetworks, type PublicNetworkRecord } from './storage.ts';
import {
  TelegramBotApi,
  type TelegramInlineKeyboardMarkup,
} from './telegramBotApi.ts';

interface TelegramBotClient {
  sendMessage(
    chatId: string | number,
    text: string,
    options?: { replyMarkup?: TelegramInlineKeyboardMarkup }
  ): Promise<unknown>;
  answerCallbackQuery(callbackQueryId: string, text?: string): Promise<boolean>;
}

interface TelegramUser {
  id: number;
}

interface TelegramMessageUpdate {
  from: TelegramUser;
  text?: string;
}

interface TelegramCallbackUpdate {
  id: string;
  from: TelegramUser;
  data?: string;
}

interface TelegramUpdate {
  updateId: number;
  message?: TelegramMessageUpdate;
  callbackQuery?: TelegramCallbackUpdate;
}

interface UpdateCacheEntry {
  expiresAt: number;
  promise: Promise<void>;
  complete: boolean;
}

export interface TelegramWebhookRouterOptions {
  bot?: TelegramBotClient;
  webhookSecret?: string;
  miniAppUrl?: string;
  listNetworks?: (ownerTelegramUserId: string) => PublicNetworkRecord[];
  now?: () => number;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
}

const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_MAX_CACHE_ENTRIES = 10_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTelegramUser(value: unknown): value is TelegramUser {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    Number.isSafeInteger(value.id) &&
    value.id > 0
  );
}

function parseUpdate(value: unknown): TelegramUpdate | null {
  if (
    !isRecord(value) ||
    typeof value.update_id !== 'number' ||
    !Number.isSafeInteger(value.update_id) ||
    value.update_id < 0
  ) {
    return null;
  }

  const hasMessage = 'message' in value;
  const hasCallback = 'callback_query' in value;
  if (hasMessage && hasCallback) {
    return null;
  }
  if (!hasMessage && !hasCallback) {
    return { updateId: value.update_id };
  }
  if (hasMessage) {
    const message = value.message;
    if (!isRecord(message) || !isTelegramUser(message.from)) {
      return null;
    }
    if (
      message.text !== undefined &&
      (typeof message.text !== 'string' || message.text.length > 4096)
    ) {
      return null;
    }
    return {
      updateId: value.update_id,
      message: {
        from: { id: message.from.id },
        ...(typeof message.text === 'string' ? { text: message.text } : {}),
      },
    };
  }

  const callback = value.callback_query;
  if (
    !isRecord(callback) ||
    typeof callback.id !== 'string' ||
    callback.id.length === 0 ||
    callback.id.length > 256 ||
    /[\p{Cc}]/u.test(callback.id) ||
    !isTelegramUser(callback.from) ||
    (callback.data !== undefined &&
      (typeof callback.data !== 'string' ||
        callback.data.length > 64 ||
        /[\p{Cc}]/u.test(callback.data)))
  ) {
    return null;
  }
  return {
    updateId: value.update_id,
    callbackQuery: {
      id: callback.id,
      from: { id: callback.from.id },
      ...(typeof callback.data === 'string' ? { data: callback.data } : {}),
    },
  };
}

function safeWebhookSecret(secret: string | undefined): Buffer | null {
  if (
    typeof secret !== 'string' ||
    secret.length < 1 ||
    secret.length > 256 ||
    !/^[A-Za-z0-9_-]+$/.test(secret)
  ) {
    return null;
  }
  return Buffer.from(secret, 'utf8');
}

function isAuthorizedWebhookRequest(
  header: string | string[] | undefined,
  expectedSecret: Buffer | null
): boolean {
  if (!expectedSecret || typeof header !== 'string') return false;
  const supplied = Buffer.from(header, 'utf8');
  return (
    supplied.length === expectedSecret.length &&
    crypto.timingSafeEqual(supplied, expectedSecret)
  );
}

function configuredMiniAppUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) {
      return url.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function startKeyboard(miniAppUrl: string | undefined): TelegramInlineKeyboardMarkup {
  const url = configuredMiniAppUrl(miniAppUrl);
  return {
    inline_keyboard: [
      ...(url ? [[{ text: 'Open NetMind AI', web_app: { url } }]] : []),
      [
        { text: 'Networks', callback_data: 'networks' },
        { text: 'Status', callback_data: 'status' },
        { text: 'Help', callback_data: 'help' },
      ],
    ],
  };
}

function statusSummary(networks: PublicNetworkRecord[], includeCheckTime: boolean): string {
  if (networks.length === 0) {
    return includeCheckTime
      ? 'You have no saved networks. No live router check was performed.'
      : 'You have no saved networks.';
  }
  const lines = networks.slice(0, 30).map((network) => {
    const status = network.lastStatus;
    const checkedAt =
      includeCheckTime && network.lastCheckedAt
        ? ` (last recorded: ${network.lastCheckedAt})`
        : '';
    return `• ${network.name.replace(/[\p{Cc}]/gu, '').slice(0, 80)} — ${status}${checkedAt}`;
  });
  if (networks.length > 30) lines.push(`…and ${networks.length - 30} more.`);
  const heading = includeCheckTime
    ? 'Recorded status only (not a live router check):'
    : 'Your saved networks (recorded status only):';
  return `${heading}\n${lines.join('\n')}`;
}

function commandName(text: string): string | null {
  const match = /^\/(start|networks|status|help)(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.exec(text);
  return match?.[1]?.toLowerCase() ?? null;
}

export function createTelegramWebhookRouter(
  options: TelegramWebhookRouterOptions = {}
): Router {
  const bot = options.bot ?? new TelegramBotApi();
  const expectedSecret = safeWebhookSecret(
    options.webhookSecret ?? process.env.TELEGRAM_WEBHOOK_SECRET
  );
  const miniAppUrl = options.miniAppUrl ?? process.env.TELEGRAM_MINI_APP_URL;
  const getNetworks = options.listNetworks ?? listNetworks;
  const now = options.now ?? Date.now;
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const maxCacheEntries = options.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES;
  if (
    !Number.isSafeInteger(cacheTtlMs) ||
    cacheTtlMs < 1 ||
    !Number.isSafeInteger(maxCacheEntries) ||
    maxCacheEntries < 1
  ) {
    throw new Error('Telegram webhook cache configuration is invalid.');
  }
  const cache = new Map<number, UpdateCacheEntry>();
  const router = express.Router();

  const handleMessage = async (message: TelegramMessageUpdate): Promise<void> => {
    if (typeof message.text !== 'string') return;
    const command = commandName(message.text);
    if (!command) return;
    const ownerId = String(message.from.id);
    if (command === 'start') {
      await bot.sendMessage(
        ownerId,
        'Welcome to NetMind AI. Manage your saved network overview securely.',
        { replyMarkup: startKeyboard(miniAppUrl) }
      );
      return;
    }
    if (command === 'help') {
      await bot.sendMessage(
        ownerId,
        'Available commands:\n/start — Get started\n/networks — List your saved networks\n/status — View recorded status\n/help — Show this help'
      );
      return;
    }
    const networks = getNetworks(ownerId);
    await bot.sendMessage(
      ownerId,
      statusSummary(networks, command === 'status')
    );
  };

  const handleCallback = async (callback: TelegramCallbackUpdate): Promise<void> => {
    let handlingError: unknown;
    try {
      const ownerId = String(callback.from.id);
      if (callback.data === 'networks' || callback.data === 'status') {
        const networks = getNetworks(ownerId);
        await bot.sendMessage(
          ownerId,
          statusSummary(networks, callback.data === 'status')
        );
      } else if (callback.data === 'help') {
        await bot.sendMessage(
          ownerId,
          'Use /networks to list your saved networks, /status to view their recorded status, or /help for commands.'
        );
      }
    } catch (error) {
      handlingError = error;
    }
    try {
      await bot.answerCallbackQuery(callback.id);
    } catch (error) {
      if (handlingError === undefined) handlingError = error;
    }
    if (handlingError !== undefined) throw handlingError;
  };

  const processUpdate = async (update: TelegramUpdate): Promise<void> => {
    if (update.message) await handleMessage(update.message);
    if (update.callbackQuery) await handleCallback(update.callbackQuery);
  };

  const pruneCache = (currentTime: number): void => {
    for (const [updateId, entry] of cache) {
      if (entry.complete && entry.expiresAt <= currentTime) cache.delete(updateId);
    }
    while (cache.size >= maxCacheEntries) {
      const removable = [...cache].find(([, entry]) => entry.complete);
      if (!removable) break;
      cache.delete(removable[0]);
    }
  };

  router.post('/', async (req, res) => {
    if (!expectedSecret) {
      res.status(503).json({ errorCode: 'WEBHOOK_NOT_CONFIGURED' });
      return;
    }
    if (
      !isAuthorizedWebhookRequest(
        req.get('X-Telegram-Bot-Api-Secret-Token'),
        expectedSecret
      )
    ) {
      res.status(401).json({ errorCode: 'UNAUTHORIZED' });
      return;
    }
    const update = parseUpdate(req.body);
    if (!update) {
      res.status(400).json({ errorCode: 'INVALID_UPDATE' });
      return;
    }

    const currentTime = now();
    pruneCache(currentTime);
    const existing = cache.get(update.updateId);
    if (existing) {
      try {
        await existing.promise;
      } catch {
        res.status(500).json({ errorCode: 'UPDATE_FAILED' });
        return;
      }
      res.json({ ok: true, duplicate: true });
      return;
    }
    if (cache.size >= maxCacheEntries) {
      res.status(503).json({ errorCode: 'WEBHOOK_BUSY' });
      return;
    }
    const entry: UpdateCacheEntry = {
      expiresAt: currentTime + cacheTtlMs,
      promise: Promise.resolve(),
      complete: false,
    };
    cache.set(update.updateId, entry);
    entry.promise = processUpdate(update)
      .then(() => {
        entry.complete = true;
      })
      .catch((error: unknown) => {
        cache.delete(update.updateId);
        throw error;
      });
    try {
      await entry.promise;
      res.json({ ok: true });
    } catch {
      res.status(500).json({ errorCode: 'UPDATE_FAILED' });
    }
  });
  return router;
}

export interface NetworkStatusNotifierOptions {
  bot?: TelegramBotClient;
  listNetworks?: (ownerTelegramUserId: string) => PublicNetworkRecord[];
  now?: () => number;
  cooldownMs?: number;
  maxEntries?: number;
}

export function createNetworkStatusNotifier(
  options: NetworkStatusNotifierOptions = {}
): (ownerId: string, networkId: string, status: 'connected' | 'disconnected') => Promise<boolean> {
  const bot = options.bot ?? new TelegramBotApi();
  const getNetworks = options.listNetworks ?? listNetworks;
  const now = options.now ?? Date.now;
  const cooldownMs = options.cooldownMs ?? 5 * 60 * 1000;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_CACHE_ENTRIES;
  const recent = new Map<string, number>();
  if (
    !Number.isSafeInteger(cooldownMs) ||
    cooldownMs < 1 ||
    !Number.isSafeInteger(maxEntries) ||
    maxEntries < 1
  ) {
    throw new Error('Telegram notification cooldown configuration is invalid.');
  }

  return async (ownerId, networkId, status) => {
    if (!/^[1-9]\d{0,19}$/.test(ownerId) || !networkId || networkId.length > 128) {
      return false;
    }
    const network = getNetworks(ownerId).find(
      (candidate) => candidate.id === networkId
    );
    if (!network || network.lastStatus !== status) return false;

    const currentTime = now();
    for (const [key, expiresAt] of recent) {
      if (expiresAt <= currentTime) recent.delete(key);
    }
    const key = JSON.stringify([ownerId, networkId, status]);
    if ((recent.get(key) ?? 0) > currentTime) return false;
    while (recent.size >= maxEntries) {
      const oldest = recent.keys().next().value;
      if (oldest === undefined) break;
      recent.delete(oldest);
    }
    const expiresAt = currentTime + cooldownMs;
    recent.set(key, expiresAt);
    try {
      await bot.sendMessage(
        ownerId,
        `A saved network's recorded status changed to ${status}. This is not a live router check.`
      );
      return true;
    } catch {
      if (recent.get(key) === expiresAt) recent.delete(key);
      throw new Error('Unable to send the Telegram network status notification.');
    }
  };
}

export const notifyNetworkStatusChange = createNetworkStatusNotifier();
