export interface TelegramSendMessageOptions {
  parseMode?: 'HTML' | 'Markdown' | 'MarkdownV2';
  disableNotification?: boolean;
  replyMarkup?: TelegramInlineKeyboardMarkup;
}

export type TelegramInlineKeyboardButton =
  | { text: string; callback_data: string }
  | { text: string; web_app: { url: string } };

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][];
}

export interface TelegramMessage {
  message_id: number;
  date: number;
  chat: {
    id: number;
    type: string;
  };
}

export interface TelegramBotUser {
  id: number;
  is_bot: true;
  first_name: string;
  username?: string;
}

export type TelegramBotApiErrorCode =
  | 'CONFIGURATION_ERROR'
  | 'INVALID_INPUT'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'RESPONSE_TOO_LARGE'
  | 'INVALID_RESPONSE'
  | 'TELEGRAM_API_ERROR';

export class TelegramBotApiError extends Error {
  constructor(public readonly code: TelegramBotApiErrorCode, message: string) {
    super(message);
    this.name = 'TelegramBotApiError';
  }
}

export interface TelegramBotApiOptions {
  token?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
}

const API_BASE_URL = 'https://api.telegram.org';
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_TIMEOUT_MS = 30000;
const DEFAULT_MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_MESSAGE_LENGTH = 4096;

function isSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function validateConfiguration(timeoutMs: number, maxResponseBytes: number): void {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new TelegramBotApiError(
      'CONFIGURATION_ERROR',
      `Telegram Bot API timeout must be between 1 and ${MAX_TIMEOUT_MS} milliseconds.`
    );
  }
  if (
    !Number.isInteger(maxResponseBytes) ||
    maxResponseBytes < 1 ||
    maxResponseBytes > MAX_RESPONSE_BYTES
  ) {
    throw new TelegramBotApiError(
      'CONFIGURATION_ERROR',
      `Telegram Bot API response limit must be between 1 and ${MAX_RESPONSE_BYTES} bytes.`
    );
  }
}

function validateMessage(
  chatId: string | number,
  text: string,
  options: TelegramSendMessageOptions
): void {
  const validChatId =
    (isSafeInteger(chatId) && chatId !== 0) ||
    (typeof chatId === 'string' &&
      chatId.length <= 128 &&
      (/^-?[1-9]\d*$/.test(chatId) || /^@[A-Za-z0-9_]{5,32}$/.test(chatId)));
  if (!validChatId) {
    throw new TelegramBotApiError('INVALID_INPUT', 'Telegram chat ID is invalid.');
  }
  if (
    typeof text !== 'string' ||
    text.trim().length === 0 ||
    text.length > MAX_MESSAGE_LENGTH
  ) {
    throw new TelegramBotApiError(
      'INVALID_INPUT',
      `Telegram message text must contain 1 to ${MAX_MESSAGE_LENGTH} characters.`
    );
  }
  if (
    options.parseMode !== undefined &&
    options.parseMode !== 'HTML' &&
    options.parseMode !== 'Markdown' &&
    options.parseMode !== 'MarkdownV2'
  ) {
    throw new TelegramBotApiError('INVALID_INPUT', 'Telegram message parse mode is invalid.');
  }
  if (
    options.disableNotification !== undefined &&
    typeof options.disableNotification !== 'boolean'
  ) {
    throw new TelegramBotApiError(
      'INVALID_INPUT',
      'Telegram notification option must be a boolean.'
    );
  }
  if (options.replyMarkup !== undefined) {
    validateReplyMarkup(options.replyMarkup);
  }
}

function validateReplyMarkup(markup: TelegramInlineKeyboardMarkup): void {
  if (
    typeof markup !== 'object' ||
    markup === null ||
    Object.keys(markup).length !== 1 ||
    !Array.isArray(markup.inline_keyboard) ||
    markup.inline_keyboard.length === 0 ||
    markup.inline_keyboard.length > 100
  ) {
    throw new TelegramBotApiError('INVALID_INPUT', 'Telegram reply markup is invalid.');
  }
  let buttonCount = 0;
  for (const row of markup.inline_keyboard) {
    if (!Array.isArray(row) || row.length === 0 || row.length > 8) {
      throw new TelegramBotApiError('INVALID_INPUT', 'Telegram reply markup is invalid.');
    }
    buttonCount += row.length;
    for (const button of row) {
      if (
        typeof button !== 'object' ||
        button === null ||
        typeof button.text !== 'string' ||
        button.text.trim().length === 0 ||
        button.text.length > 64
      ) {
        throw new TelegramBotApiError('INVALID_INPUT', 'Telegram reply markup is invalid.');
      }
      if ('callback_data' in button) {
        if (
          Object.keys(button).length !== 2 ||
          typeof button.callback_data !== 'string' ||
          button.callback_data.length === 0 ||
          Buffer.byteLength(button.callback_data, 'utf8') > 64
        ) {
          throw new TelegramBotApiError('INVALID_INPUT', 'Telegram reply markup is invalid.');
        }
      } else if (
        'web_app' in button &&
        Object.keys(button).length === 2 &&
        typeof button.web_app === 'object' &&
        button.web_app !== null &&
        Object.keys(button.web_app).length === 1 &&
        typeof button.web_app.url === 'string'
      ) {
        let url: URL;
        try {
          url = new URL(button.web_app.url);
        } catch {
          throw new TelegramBotApiError('INVALID_INPUT', 'Telegram reply markup is invalid.');
        }
        if (url.protocol !== 'https:' || url.username || url.password) {
          throw new TelegramBotApiError('INVALID_INPUT', 'Telegram reply markup is invalid.');
        }
      } else {
        throw new TelegramBotApiError('INVALID_INPUT', 'Telegram reply markup is invalid.');
      }
    }
  }
  if (buttonCount > 100) {
    throw new TelegramBotApiError('INVALID_INPUT', 'Telegram reply markup is invalid.');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<string> {
  const contentLength = response.headers.get('content-length');
  if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new TelegramBotApiError(
      'RESPONSE_TOO_LARGE',
      'Telegram Bot API response exceeded the allowed size.'
    );
  }

  if (!response.body) {
    return '';
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new TelegramBotApiError(
          'RESPONSE_TOO_LARGE',
          'Telegram Bot API response exceeded the allowed size.'
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(result);
}

export class TelegramBotApi {
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;

  constructor(options: TelegramBotApiOptions = {}) {
    this.token = (options.token ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
    validateConfiguration(this.timeoutMs, this.maxResponseBytes);
  }

  private validateToken(): void {
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(this.token)) {
      throw new TelegramBotApiError(
        'CONFIGURATION_ERROR',
        'Telegram Bot API is not configured.'
      );
    }
  }

  private async request(method: string, body: Record<string, unknown>): Promise<unknown> {
    this.validateToken();
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        reject(new TelegramBotApiError('TIMEOUT', 'Telegram Bot API request timed out.'));
      }, this.timeoutMs);
    });
    try {
      let response: Response;
      try {
        response = await Promise.race([
          this.fetchImpl(`${API_BASE_URL}/bot${this.token}/${method}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal,
          }),
          timeoutPromise,
        ]);
      } catch (error) {
        if (error instanceof TelegramBotApiError) throw error;
        throw new TelegramBotApiError(
          controller.signal.aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
          controller.signal.aborted
            ? 'Telegram Bot API request timed out.'
            : 'Unable to reach the Telegram Bot API.'
        );
      }

      let responseText: string;
      try {
        responseText = await Promise.race([
          readBoundedBody(response, this.maxResponseBytes),
          timeoutPromise,
        ]);
      } catch (error) {
        if (error instanceof TelegramBotApiError) throw error;
        throw new TelegramBotApiError(
          'NETWORK_ERROR',
          'Unable to read the Telegram Bot API response.'
        );
      }
      if (!response.ok) {
        throw new TelegramBotApiError(
          'TELEGRAM_API_ERROR',
          'Telegram Bot API request failed.'
        );
      }

      let payload: unknown;
      try {
        payload = JSON.parse(responseText);
      } catch {
        throw new TelegramBotApiError(
          'INVALID_RESPONSE',
          'Telegram Bot API returned an invalid response.'
        );
      }
      if (!isRecord(payload) || payload.ok !== true || !('result' in payload)) {
        throw new TelegramBotApiError(
          'TELEGRAM_API_ERROR',
          'Telegram Bot API request could not be completed.'
        );
      }
      return payload.result;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  async sendMessage(
    chatId: string | number,
    text: string,
    options: TelegramSendMessageOptions = {}
  ): Promise<TelegramMessage> {
    this.validateToken();
    validateMessage(chatId, text, options);

    const body = {
      chat_id: chatId,
      text,
      ...(options.parseMode ? { parse_mode: options.parseMode } : {}),
      ...(options.disableNotification !== undefined
        ? { disable_notification: options.disableNotification }
        : {}),
      ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
    };
    const result = await this.request('sendMessage', body);
    if (
      !isRecord(result) ||
      !isSafeInteger(result.message_id) ||
      !isSafeInteger(result.date) ||
      !isRecord(result.chat) ||
      !isSafeInteger(result.chat.id) ||
      typeof result.chat.type !== 'string'
    ) {
      throw new TelegramBotApiError(
        'TELEGRAM_API_ERROR',
        'Telegram Bot API could not send the message.'
      );
    }
    return {
      message_id: result.message_id,
      date: result.date,
      chat: { id: result.chat.id, type: result.chat.type },
    };
  }

  async answerCallbackQuery(
    callbackQueryId: string,
    text?: string
  ): Promise<boolean> {
    if (
      typeof callbackQueryId !== 'string' ||
      callbackQueryId.length === 0 ||
      callbackQueryId.length > 256 ||
      /[\p{Cc}]/u.test(callbackQueryId) ||
      (text !== undefined && (text.length > 200 || /[\p{Cc}]/u.test(text)))
    ) {
      throw new TelegramBotApiError('INVALID_INPUT', 'Telegram callback query is invalid.');
    }
    const result = await this.request('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      ...(text !== undefined ? { text } : {}),
    });
    if (typeof result !== 'boolean') {
      throw new TelegramBotApiError(
        'TELEGRAM_API_ERROR',
        'Telegram Bot API could not answer the callback query.'
      );
    }
    return result;
  }

  async setWebhook(url: string, secretToken?: string): Promise<boolean> {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new TelegramBotApiError('INVALID_INPUT', 'Telegram webhook URL is invalid.');
    }
    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.username ||
      parsedUrl.password ||
      (secretToken !== undefined &&
        (secretToken.length < 1 ||
          secretToken.length > 256 ||
          !/^[A-Za-z0-9_-]+$/.test(secretToken)))
    ) {
      throw new TelegramBotApiError('INVALID_INPUT', 'Telegram webhook configuration is invalid.');
    }
    const result = await this.request('setWebhook', {
      url: parsedUrl.toString(),
      allowed_updates: ['message', 'callback_query'],
      ...(secretToken ? { secret_token: secretToken } : {}),
    });
    if (typeof result !== 'boolean') {
      throw new TelegramBotApiError(
        'TELEGRAM_API_ERROR',
        'Telegram Bot API could not configure the webhook.'
      );
    }
    return result;
  }

  async getMe(): Promise<TelegramBotUser> {
    const result = await this.request('getMe', {});
    if (
      !isRecord(result) ||
      !isSafeInteger(result.id) ||
      result.is_bot !== true ||
      typeof result.first_name !== 'string' ||
      (result.username !== undefined && typeof result.username !== 'string')
    ) {
      throw new TelegramBotApiError(
        'TELEGRAM_API_ERROR',
        'Telegram Bot API returned invalid bot information.'
      );
    }
    return {
      id: result.id,
      is_bot: true,
      first_name: result.first_name,
      ...(typeof result.username === 'string' ? { username: result.username } : {}),
    };
  }
}
