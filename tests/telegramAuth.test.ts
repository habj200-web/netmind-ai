import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { ApiRequestError, requestJson, type ApiRequestOptions } from '../src/services/apiClient.ts';
import { createNetworkService } from '../src/services/networkService.ts';
import {
  telegramAuthMiddleware,
  validateTelegramProductionConfig,
  verifyTelegramInitData,
} from '../server/telegramAuth.ts';

const FIXED_NOW_SEC = 1_700_000_000;

function withFixedNow<T>(callback: () => T): T {
  const originalNow = Date.now;
  Date.now = () => FIXED_NOW_SEC * 1000;
  try {
    return callback();
  } finally {
    Date.now = originalNow;
  }
}

function buildInitData(botToken: string, overrides: Record<string, string> = {}): string {
  const values: Record<string, string> = {
    auth_date: String(FIXED_NOW_SEC),
    query_id: 'test-query',
    user: JSON.stringify({ id: 123456, first_name: 'Test', username: 'tester' }),
    ...overrides,
  };
  const checkString = Object.entries(values)
    .filter(([key]) => key !== 'hash')
    .map(([key, value]) => `${key}=${value}`)
    .sort((a, b) => a.localeCompare(b))
    .join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secret).update(checkString).digest('hex');
  return new URLSearchParams({ ...values, hash }).toString();
}

function invokeMiddleware(initData?: string, token?: string) {
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;
  const previousNodeEnv = process.env.NODE_ENV;
  let status = 200;
  let body: unknown = null;
  let nextCalled = false;
  const req = {
    path: '/networks',
    header(name: string) {
      return name === 'X-Telegram-Init-Data' ? initData ?? '' : undefined;
    },
  } as unknown as Parameters<typeof telegramAuthMiddleware>[0];
  const res = {
    status(code: number) {
      status = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Parameters<typeof telegramAuthMiddleware>[1];

  try {
    if (token === undefined) {
      delete process.env.TELEGRAM_BOT_TOKEN;
    } else {
      process.env.TELEGRAM_BOT_TOKEN = token;
    }
    process.env.NODE_ENV = 'production';
    telegramAuthMiddleware(req, res, () => {
      nextCalled = true;
    });
  } finally {
    if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = previousToken;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
  return { status, body, nextCalled, req };
}

test('accepts valid Telegram init-data and derives the verified user ID', () => {
  const token = 'test-bot-token';
  const initData = buildInitData(token);
  withFixedNow(() => {
    assert.equal(verifyTelegramInitData(initData, token).valid, true);
    const result = invokeMiddleware(initData, token);
    assert.equal(result.nextCalled, true);
    assert.equal(result.req.telegramContext?.mode, 'telegram_verified');
    assert.equal(result.req.telegramContext?.userId, 123456);
  });
});

test('rejects invalid, forged, expired, missing, and future auth_date', () => {
  const token = 'test-bot-token';
  withFixedNow(() => {
    assert.equal(verifyTelegramInitData(buildInitData(token, { auth_date: '' }), token).reason, 'MISSING_AUTH_DATE');
    assert.equal(
      verifyTelegramInitData(buildInitData(token, { auth_date: String(FIXED_NOW_SEC - 86401) }), token).reason,
      'EXPIRED_INIT_DATA'
    );
    assert.equal(
      verifyTelegramInitData(buildInitData(token, { auth_date: String(FIXED_NOW_SEC + 60) }), token).reason,
      'FUTURE_AUTH_DATE'
    );

    const forged = buildInitData(token, { user: JSON.stringify({ id: 999999 }) });
    assert.equal(verifyTelegramInitData(forged, 'different-token').valid, false);
  });
});

test('accepts initData exactly 86,400 seconds old and rejects it at 86,401 seconds', () => {
  const token = 'boundary-test-bot-token';
  withFixedNow(() => {
    const boundary = buildInitData(token, {
      auth_date: String(FIXED_NOW_SEC - 86400),
    });
    const expired = buildInitData(token, {
      auth_date: String(FIXED_NOW_SEC - 86401),
    });
    assert.equal(verifyTelegramInitData(boundary, token).valid, true);
    assert.equal(verifyTelegramInitData(expired, token).reason, 'EXPIRED_INIT_DATA');
  });
});

test('rejects incorrect well-formed and malformed signatures safely', () => {
  const token = 'signature-test-bot-token';
  withFixedNow(() => {
    const validData = new URLSearchParams(buildInitData(token));
    validData.set('hash', 'a'.repeat(64));
    assert.equal(
      verifyTelegramInitData(validData.toString(), token).reason,
      'INVALID_SIGNATURE'
    );

    for (const hash of ['', 'not-hex', 'a'.repeat(63), 'a'.repeat(66)]) {
      const malformedData = new URLSearchParams(buildInitData(token));
      malformedData.set('hash', hash);
      assert.doesNotThrow(() => verifyTelegramInitData(malformedData.toString(), token));
      assert.equal(verifyTelegramInitData(malformedData.toString(), token).valid, false);
    }
  });
});

test('rejects missing or malformed signed user data at authentication', () => {
  const token = 'user-data-test-bot-token';
  withFixedNow(() => {
    const missingUser = new URLSearchParams(buildInitData(token));
    missingUser.delete('user');
    missingUser.delete('hash');
    const checkString = [...missingUser.entries()]
      .map(([key, value]) => `${key}=${value}`)
      .sort((a, b) => a.localeCompare(b))
      .join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
    const hash = crypto.createHmac('sha256', secret).update(checkString).digest('hex');
    missingUser.set('hash', hash);
    const missingResult = invokeMiddleware(missingUser.toString(), token);
    assert.equal(missingResult.status, 401);
    assert.equal(missingResult.nextCalled, false);
    assert.match(JSON.stringify(missingResult.body), /MISSING_USER_ID/);

    const malformedUser = buildInitData(token, { user: '{malformed-json' });
    const malformedResult = invokeMiddleware(malformedUser, token);
    assert.equal(malformedResult.status, 401);
    assert.equal(malformedResult.nextCalled, false);
    assert.match(JSON.stringify(malformedResult.body), /MALFORMED_INIT_DATA/);
  });
});

test('rejects missing, nonnumeric, zero, negative, and unsafe Telegram user IDs', () => {
  const token = 'user-id-test-bot-token';
  const invalidUsers = [
    '{}',
    JSON.stringify({ id: '123456' }),
    JSON.stringify({ id: 0 }),
    JSON.stringify({ id: -1 }),
    JSON.stringify({ id: Number.MAX_SAFE_INTEGER + 1 }),
  ];

  withFixedNow(() => {
    for (const user of invalidUsers) {
      const result = invokeMiddleware(buildInitData(token, { user }), token);
      assert.equal(result.status, 401);
      assert.equal(result.nextCalled, false);
      assert.match(JSON.stringify(result.body), /MISSING_USER_ID/);
    }
  });
});

test('reusing valid initData in multiple requests remains accepted (existing replay limitation)', () => {
  const token = 'replay-test-bot-token';
  const initData = buildInitData(token);
  withFixedNow(() => {
    const first = invokeMiddleware(initData, token);
    const second = invokeMiddleware(initData, token);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.req.telegramContext?.userId, 123456);
    assert.equal(second.req.telegramContext?.userId, 123456);
  });
});

test('authentication errors do not expose the bot token, signature, or raw initData', () => {
  const token = 'credential-redaction-test-token';
  const params = new URLSearchParams(buildInitData(token));
  const signature = 'b'.repeat(64);
  params.set('hash', signature);
  const initData = params.toString();

  withFixedNow(() => {
    const result = invokeMiddleware(initData, token);
    assert.equal(result.status, 401);
    const responseBody = JSON.stringify(result.body);
    assert.equal(responseBody.includes(token), false);
    assert.equal(responseBody.includes(signature), false);
    assert.equal(responseBody.includes(initData), false);
  });
});

test('expired initData returns the expected 401 authentication response', () => {
  const token = 'expired-response-test-token';
  const initData = buildInitData(token, {
    auth_date: String(FIXED_NOW_SEC - 86401),
  });

  withFixedNow(() => {
    const result = invokeMiddleware(initData, token);
    assert.equal(result.status, 401);
    assert.deepEqual(result.body, {
      errorCode: 'TELEGRAM_AUTH_FAILED',
      message: 'Telegram initData validation failed (EXPIRED_INIT_DATA)',
    });
  });
});

test('API client propagates authentication 401 without retrying or falling back to mock data', async () => {
  const initData = 'offline-sensitive-init-data';
  let fetchCount = 0;
  const fetchImpl: typeof fetch = async () => {
    fetchCount += 1;
    return new Response(JSON.stringify({
      errorCode: 'TELEGRAM_AUTH_FAILED',
      message: `Authentication failed for ${initData}.`,
    }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const request = <T>(path: string, options: ApiRequestOptions = {}) =>
    requestJson<T>(path, {
      ...options,
      fetchImpl,
      getInitData: () => initData,
    });
  const service = createNetworkService('real', request);

  await assert.rejects(service.fetchNetworks(), (error: unknown) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.status, 401);
    assert.equal(error.errorCode, 'TELEGRAM_AUTH_FAILED');
    assert.equal(error.message.includes(initData), false);
    return true;
  });
  assert.equal(fetchCount, 1);
});

test('requires init-data and bot token', () => {
  const missingInitData = invokeMiddleware(undefined, 'test-bot-token');
  assert.equal(missingInitData.status, 401);
  assert.equal(missingInitData.nextCalled, false);

  const missingToken = invokeMiddleware(buildInitData('test-bot-token'), undefined);
  assert.equal(missingToken.status, 401);
  assert.equal(missingToken.nextCalled, false);

  assert.throws(
    () => validateTelegramProductionConfig({ NODE_ENV: 'production', TELEGRAM_BOT_TOKEN: '' }),
    /TELEGRAM_BOT_TOKEN/
  );
});
