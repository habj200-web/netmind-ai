export type ApiRequestMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface ApiRequestErrorOptions {
  retryAfter?: string | null;
}

export class ApiRequestError extends Error {
  public readonly status: number;
  public readonly errorCode: string;
  public readonly retryAfter: string | null;

  constructor(
    message: string,
    status: number,
    errorCode: string,
    options: ApiRequestErrorOptions = {}
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.errorCode = errorCode;
    this.retryAfter = options.retryAfter ?? null;
  }
}

export interface ApiRequestOptions {
  method?: ApiRequestMethod;
  body?: unknown;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  getInitData?: () => string;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_LENGTH = 1_048_576;

function validateApiPath(path: string): void {
  if (!path.startsWith('/api/')) {
    throw new TypeError('API requests must use a same-origin /api/ path.');
  }

  const parsed = new URL(path, 'https://netmind.invalid');
  if (
    parsed.origin !== 'https://netmind.invalid' ||
    !parsed.pathname.startsWith('/api/') ||
    parsed.pathname === '/api/telegram/webhook'
  ) {
    throw new TypeError('The requested API path is not allowed.');
  }
}

function collectRequestSecrets(value: unknown): string[] {
  if (value === null || typeof value !== 'object') return [];

  const secrets: string[] = [];
  for (const [childKey, childValue] of Object.entries(value)) {
    if (
      typeof childValue === 'string' &&
      /password|secret|token|api[_-]?key|encryption[_-]?key/i.test(childKey) &&
      childValue.length > 0
    ) {
      secrets.push(childValue);
    } else if (childValue !== null && typeof childValue === 'object') {
      secrets.push(...collectRequestSecrets(childValue));
    }
  }
  return secrets;
}

function redactMessage(message: string, secrets: string[]): string {
  let safeMessage = message;
  for (const secret of secrets) {
    safeMessage = safeMessage.split(secret).join('[REDACTED]');
  }
  return safeMessage
    .replace(/\b\d{5,}:[A-Za-z0-9_-]{20,}\b/g, '[REDACTED]')
    .replace(/((?:password|secret|token|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .slice(0, 500);
}

function parseErrorPayload(text: string): { message?: string; errorCode?: string } {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const payload = parsed as Record<string, unknown>;
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : typeof payload.error === 'string'
          ? payload.error
          : undefined;
    return {
      message,
      errorCode: typeof payload.errorCode === 'string' ? payload.errorCode : undefined,
    };
  } catch {
    return { message: text || undefined };
  }
}

export async function requestJson<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  validateApiPath(path);

  const method = options.method ?? 'GET';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError('API request timeout must be a positive finite number.');
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const initData = options.getInitData
    ? options.getInitData()
    : (await import('./telegramService')).getTelegramInitData();
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const headers = new Headers({ Accept: 'application/json', 'Content-Type': 'application/json' });
  if (initData) headers.set('X-Telegram-Init-Data', initData);

  let body: string | undefined;
  try {
    body = options.body === undefined ? undefined : JSON.stringify(options.body);
    const response = await fetchImpl(path, {
      method,
      headers,
      body,
      signal: controller.signal,
      credentials: 'same-origin',
    });
    const responseText = await response.text();
    if (responseText.length > MAX_RESPONSE_LENGTH) {
      throw new ApiRequestError(
        'The server response exceeded the allowed size.',
        response.status,
        'INVALID_RESPONSE'
      );
    }

    if (!response.ok) {
      const payload = parseErrorPayload(responseText);
      const secrets = [
        ...collectRequestSecrets(options.body),
        ...(initData ? [initData] : []),
      ];
      const message = redactMessage(
        payload.message || `Request failed with status ${response.status}.`,
        secrets
      );
      const errorCode =
        payload.errorCode && /^[A-Z0-9_]{1,80}$/i.test(payload.errorCode)
          ? payload.errorCode
          : 'HTTP_ERROR';
      throw new ApiRequestError(message, response.status, errorCode, {
        retryAfter:
          response.status === 429 ? response.headers.get('Retry-After') : null,
      });
    }

    if (!responseText) return null as T;
    try {
      return JSON.parse(responseText) as T;
    } catch {
      throw new ApiRequestError(
        'The server returned an invalid JSON response.',
        response.status,
        'INVALID_RESPONSE'
      );
    }
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    if (controller.signal.aborted) {
      throw new ApiRequestError(
        timedOut ? 'The API request timed out.' : 'The API request was aborted.',
        0,
        timedOut ? 'TIMEOUT' : 'ABORTED'
      );
    }
    throw new ApiRequestError('Unable to reach the API.', 0, 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeout);
  }
}

export function simulateLatency(ms = 140): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
