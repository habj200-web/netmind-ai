import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  TelegramBotApi,
  TelegramBotApiError,
  type TelegramBotApiErrorCode,
} from '../server/telegramBotApi.ts';

const fakeToken = '123456:unit-test-token-never-used-outside-mock';

function messageResponse(
  overrides: Record<string, unknown> = {},
  status = 200
): Response {
  return new Response(
    JSON.stringify({
      ok: true,
      result: {
        message_id: 7,
        date: 1_700_000_000,
        chat: { id: 12345, type: 'private' },
        ...overrides,
      },
    }),
    {
      status,
      headers: { 'content-type': 'application/json' },
    }
  );
}

function createMockFetch(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
): { fetchImpl: typeof fetch; calls: Array<{ url: string; init?: RequestInit }> } {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return handler(input, init);
  };
  return { fetchImpl, calls };
}

async function assertBotApiError(
  action: () => Promise<unknown>,
  code: TelegramBotApiErrorCode
): Promise<TelegramBotApiError> {
  let caught: unknown;
  try {
    await action();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof TelegramBotApiError);
  assert.equal(caught.code, code);
  return caught;
}

test('sendMessage uses the Bot API with a fixed endpoint and returns a bounded message result', async () => {
  const mock = createMockFetch(async () => messageResponse());
  const bot = new TelegramBotApi({ token: fakeToken, fetchImpl: mock.fetchImpl });
  const replyMarkup = {
    inline_keyboard: [
      [{ text: 'Open app', web_app: { url: 'https://mini.example.invalid/app' } }],
      [{ text: 'Networks', callback_data: 'networks' }],
    ],
  };

  const result = await bot.sendMessage(12345, 'Hello from a unit test', {
    parseMode: 'HTML',
    disableNotification: true,
    replyMarkup,
  });

  assert.deepEqual(result, {
    message_id: 7,
    date: 1_700_000_000,
    chat: { id: 12345, type: 'private' },
  });
  assert.equal(mock.calls.length, 1);
  assert.equal(
    mock.calls[0].url,
    `https://api.telegram.org/bot${fakeToken}/sendMessage`
  );
  assert.equal(mock.calls[0].init?.method, 'POST');
  assert.deepEqual(JSON.parse(String(mock.calls[0].init?.body)), {
    chat_id: 12345,
    text: 'Hello from a unit test',
    parse_mode: 'HTML',
    disable_notification: true,
    reply_markup: replyMarkup,
  });
});

test('missing Bot API token fails with a safe configuration error before making a request', async () => {
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_BOT_TOKEN;
  const mock = createMockFetch(async () => messageResponse());
  try {
    const bot = new TelegramBotApi({ fetchImpl: mock.fetchImpl });
    const error = await assertBotApiError(
      () => bot.sendMessage(12345, 'No request should be sent'),
      'CONFIGURATION_ERROR'
    );
    assert.doesNotMatch(error.message, /token|123456/);
    assert.equal(mock.calls.length, 0);
  } finally {
    if (originalToken === undefined) {
      delete process.env.TELEGRAM_BOT_TOKEN;
    } else {
      process.env.TELEGRAM_BOT_TOKEN = originalToken;
    }
  }
});

test('malformed Bot API tokens fail before making a request', async () => {
  const mock = createMockFetch(async () => messageResponse());
  const bot = new TelegramBotApi({
    token: 'invalid/token',
    fetchImpl: mock.fetchImpl,
  });

  const error = await assertBotApiError(
    () => bot.sendMessage(12345, 'No request should be sent'),
    'CONFIGURATION_ERROR'
  );
  assert.equal(error.message, 'Telegram Bot API is not configured.');
  assert.equal(mock.calls.length, 0);
});

test('invalid inputs are rejected without an outbound request', async () => {
  const mock = createMockFetch(async () => messageResponse());
  const bot = new TelegramBotApi({ token: fakeToken, fetchImpl: mock.fetchImpl });

  for (const [chatId, text] of [
    ['', 'message'],
    [0, 'message'],
    ['https://example.test', 'message'],
    [12345, ''],
    [12345, ' '.repeat(2)],
    [12345, 'x'.repeat(4097)],
  ] as Array<[string | number, string]>) {
    await assertBotApiError(() => bot.sendMessage(chatId, text), 'INVALID_INPUT');
  }
  await assertBotApiError(
    () => bot.sendMessage(12345, 'message', { parseMode: 'unsupported' as 'HTML' }),
    'INVALID_INPUT'
  );
  assert.equal(mock.calls.length, 0);
});

test('timeouts abort the request and expose no URL or token details', async () => {
  const mock = createMockFetch(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })
  );
  const bot = new TelegramBotApi({
    token: fakeToken,
    fetchImpl: mock.fetchImpl,
    timeoutMs: 10,
  });

  const error = await assertBotApiError(() => bot.sendMessage(12345, 'Test'), 'TIMEOUT');
  assert.equal(error.message, 'Telegram Bot API request timed out.');
  assert.doesNotMatch(error.message, /api\.telegram\.org|unit-test-token/);
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].init?.signal?.aborted, true);
});

test('network and Telegram API failures are sanitized', async () => {
  const networkMock = createMockFetch(async () => {
    throw new Error(`request failed for bot${fakeToken}`);
  });
  const networkBot = new TelegramBotApi({
    token: fakeToken,
    fetchImpl: networkMock.fetchImpl,
  });
  const networkError = await assertBotApiError(
    () => networkBot.sendMessage(12345, 'Test'),
    'NETWORK_ERROR'
  );
  assert.equal(networkError.message, 'Unable to reach the Telegram Bot API.');
  assert.doesNotMatch(networkError.message, /unit-test-token/);

  const apiMock = createMockFetch(
    async () =>
      new Response(
        JSON.stringify({
          ok: false,
          description: `Rejected bot${fakeToken}`,
        }),
        { status: 400, headers: { 'content-type': 'application/json' } }
      )
  );
  const apiBot = new TelegramBotApi({ token: fakeToken, fetchImpl: apiMock.fetchImpl });
  const apiError = await assertBotApiError(
    () => apiBot.sendMessage(12345, 'Test'),
    'TELEGRAM_API_ERROR'
  );
  assert.equal(apiError.message, 'Telegram Bot API request failed.');
  assert.doesNotMatch(apiError.message, /unit-test-token|Rejected/);
});

test('response byte limits and malformed responses fail with safe errors', async () => {
  const largeMock = createMockFetch(
    async () =>
      new Response('x'.repeat(20), {
        headers: { 'content-length': '20' },
      })
  );
  const largeBot = new TelegramBotApi({
    token: fakeToken,
    fetchImpl: largeMock.fetchImpl,
    maxResponseBytes: 16,
  });
  const largeError = await assertBotApiError(
    () => largeBot.sendMessage(12345, 'Test'),
    'RESPONSE_TOO_LARGE'
  );
  assert.doesNotMatch(largeError.message, /token|api\.telegram\.org/i);

  const malformedMock = createMockFetch(async () => new Response('{not json'));
  const malformedBot = new TelegramBotApi({
    token: fakeToken,
    fetchImpl: malformedMock.fetchImpl,
  });
  const malformedError = await assertBotApiError(
    () => malformedBot.sendMessage(12345, 'Test'),
    'INVALID_RESPONSE'
  );
  assert.doesNotMatch(malformedError.message, /not json|token/i);

  const invalidMessageMock = createMockFetch(async () =>
    messageResponse({ message_id: 'invalid' })
  );
  const invalidMessageBot = new TelegramBotApi({
    token: fakeToken,
    fetchImpl: invalidMessageMock.fetchImpl,
  });
  await assertBotApiError(
    () => invalidMessageBot.sendMessage(12345, 'Test'),
    'TELEGRAM_API_ERROR'
  );
});

test('callback answers, webhook configuration, and getMe use fixed API methods', async () => {
  const responses = [
    new Response(JSON.stringify({ ok: true, result: true })),
    new Response(JSON.stringify({ ok: true, result: true })),
    new Response(
      JSON.stringify({
        ok: true,
        result: { id: 123456, is_bot: true, first_name: 'NetMind', username: 'netmind_bot' },
      })
    ),
  ];
  const mock = createMockFetch(async () => responses.shift()!);
  const bot = new TelegramBotApi({ token: fakeToken, fetchImpl: mock.fetchImpl });

  assert.equal(await bot.answerCallbackQuery('callback-123', 'Done.'), true);
  assert.equal(await bot.setWebhook('https://bot.example.invalid/api/telegram/webhook', 'secret_123'), true);
  assert.deepEqual(await bot.getMe(), {
    id: 123456,
    is_bot: true,
    first_name: 'NetMind',
    username: 'netmind_bot',
  });
  assert.deepEqual(
    mock.calls.map((call) => call.url),
    [
      `https://api.telegram.org/bot${fakeToken}/answerCallbackQuery`,
      `https://api.telegram.org/bot${fakeToken}/setWebhook`,
      `https://api.telegram.org/bot${fakeToken}/getMe`,
    ]
  );
  assert.deepEqual(JSON.parse(String(mock.calls[0].init?.body)), {
    callback_query_id: 'callback-123',
    text: 'Done.',
  });
  assert.deepEqual(JSON.parse(String(mock.calls[1].init?.body)), {
    url: 'https://bot.example.invalid/api/telegram/webhook',
    allowed_updates: ['message', 'callback_query'],
    secret_token: 'secret_123',
  });
});

test('webhook configuration rejects unsafe URLs and secrets without making a request', async () => {
  const mock = createMockFetch(async () => new Response('{"ok":true,"result":true}'));
  const bot = new TelegramBotApi({ token: fakeToken, fetchImpl: mock.fetchImpl });

  await assertBotApiError(
    () => bot.setWebhook('http://bot.example.invalid/webhook', 'secret'),
    'INVALID_INPUT'
  );
  await assertBotApiError(
    () => bot.setWebhook('https://bot.example.invalid/webhook', 'contains spaces'),
    'INVALID_INPUT'
  );
  assert.equal(mock.calls.length, 0);
});

test('new Bot API methods sanitize upstream errors and malformed results', async () => {
  const mock = createMockFetch(async () =>
    new Response(
      JSON.stringify({
        ok: false,
        description: `Rejected ${fakeToken} secret-do-not-echo`,
      }),
      { status: 400 }
    )
  );
  const bot = new TelegramBotApi({ token: fakeToken, fetchImpl: mock.fetchImpl });
  const error = await assertBotApiError(
    () => bot.answerCallbackQuery('callback-456'),
    'TELEGRAM_API_ERROR'
  );
  assert.doesNotMatch(error.message, /unit-test-token|secret-do-not-echo|Rejected/);

  const malformedMock = createMockFetch(async () =>
    new Response(JSON.stringify({ ok: true, result: { id: 'invalid' } }))
  );
  const malformedBot = new TelegramBotApi({
    token: fakeToken,
    fetchImpl: malformedMock.fetchImpl,
  });
  await assertBotApiError(() => malformedBot.getMe(), 'TELEGRAM_API_ERROR');
});
