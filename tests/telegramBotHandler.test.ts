import assert from 'node:assert/strict';
import express from 'express';
import { test } from 'node:test';
import {
  apiErrorHandler,
  createApiRateLimiter,
  securityHeaders,
} from '../server/apiSecurity.ts';
import {
  createNetworkStatusNotifier,
  createTelegramWebhookRouter,
  type TelegramWebhookRouterOptions,
} from '../server/telegramBotHandler.ts';
import type { PublicNetworkRecord } from '../server/storage.ts';
import type { TelegramInlineKeyboardMarkup } from '../server/telegramBotApi.ts';

const webhookSecret = 'test-secret-with-no-live-credentials';

interface SentMessage {
  chatId: string | number;
  text: string;
  options?: { replyMarkup?: TelegramInlineKeyboardMarkup };
}

function createMockBot(options: { sendError?: Error } = {}) {
  const sent: SentMessage[] = [];
  const answered: Array<{ id: string; text?: string }> = [];
  return {
    sent,
    answered,
    bot: {
      async sendMessage(
        chatId: string | number,
        text: string,
        sendOptions?: { replyMarkup?: TelegramInlineKeyboardMarkup }
      ) {
        if (options.sendError) throw options.sendError;
        sent.push({ chatId, text, options: sendOptions });
        return {};
      },
      async answerCallbackQuery(id: string, text?: string) {
        answered.push({ id, text });
        return true;
      },
    },
  };
}

function network(
  id: string,
  name: string,
  lastStatus: PublicNetworkRecord['lastStatus'] = 'connected'
): PublicNetworkRecord {
  return {
    id,
    name,
    host: 'router.example.invalid',
    port: 8729,
    username: 'router-user',
    useTls: true,
    lastStatus,
    lastCheckedAt: '2026-11-26T10:00:00.000Z',
    lastError: null,
    routerIdentity: null,
    routerVersion: null,
    createdAt: '2026-11-26T09:00:00.000Z',
    updatedAt: '2026-11-26T10:00:00.000Z',
  };
}

async function startTestServer(options: TelegramWebhookRouterOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use('/api', createApiRateLimiter({ strictLimit: 100 }));
  app.use(express.json({ limit: '256kb' }));
  app.use('/api/telegram/webhook', createTelegramWebhookRouter(options));
  app.use('/api', (_req, res) => res.status(401).json({ errorCode: 'MINI_APP_AUTH_REQUIRED' }));
  app.use(apiErrorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return {
    url: `http://127.0.0.1:${address.port}/api/telegram/webhook`,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
}

async function postUpdate(
  url: string,
  update: unknown,
  secret?: string
): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(secret ? { 'X-Telegram-Bot-Api-Secret-Token': secret } : {}),
    },
    body: JSON.stringify(update),
  });
}

test('webhook secret returns 503 when unconfigured, 401 when invalid, and 200 when valid', async (t) => {
  const noSecret = await startTestServer({ webhookSecret: '' });
  t.after(() => noSecret.close());
  const unavailable = await postUpdate(noSecret.url, { update_id: 1 });
  assert.equal(unavailable.status, 503);

  const mocked = createMockBot();
  const configured = await startTestServer({
    webhookSecret,
    bot: mocked.bot,
  });
  t.after(() => configured.close());
  const unauthorized = await postUpdate(
    configured.url,
    { update_id: 2 },
    'wrong-secret'
  );
  assert.equal(unauthorized.status, 401);
  const accepted = await postUpdate(
    configured.url,
    { update_id: 3, message: { from: { id: 101 }, text: '/help' } },
    webhookSecret
  );
  assert.equal(accepted.status, 200);
  assert.equal(mocked.sent.length, 1);
  assert.equal(accepted.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(accepted.headers.get('x-powered-by'), null);
});

test('webhook rejects malformed updates and deduplicates update IDs', async (t) => {
  const mocked = createMockBot();
  const server = await startTestServer({ webhookSecret, bot: mocked.bot });
  t.after(() => server.close());

  const malformed = await postUpdate(
    server.url,
    { update_id: 'not-an-integer', message: { from: { id: 5 }, text: '/help' } },
    webhookSecret
  );
  assert.equal(malformed.status, 400);

  const unsupported = await postUpdate(
    server.url,
    { update_id: 3, channel_post: { text: 'not handled' } },
    webhookSecret
  );
  assert.equal(unsupported.status, 200);

  const update = {
    update_id: 4,
    message: { from: { id: 55 }, text: '/help' },
  };
  assert.equal((await postUpdate(server.url, update, webhookSecret)).status, 200);
  const duplicate = await postUpdate(server.url, update, webhookSecret);
  assert.equal(duplicate.status, 200);
  assert.deepEqual(await duplicate.json(), { ok: true, duplicate: true });
  assert.equal(mocked.sent.length, 1);
});

test('start, networks, status, and help use per-user saved networks only', async (t) => {
  const mocked = createMockBot();
  const lookups: string[] = [];
  const server = await startTestServer({
    webhookSecret,
    miniAppUrl: 'https://mini.example.invalid/app',
    bot: mocked.bot,
    listNetworks: (ownerId) => {
      lookups.push(ownerId);
      if (ownerId === '101') {
        return [network('owned-1', 'Owner One Network')];
      }
      if (ownerId === '202') {
        return [network('owned-2', 'Owner Two Network', 'disconnected')];
      }
      return [];
    },
  });
  t.after(() => server.close());

  const commands = [
    { update_id: 10, message: { from: { id: 101 }, text: '/start' } },
    { update_id: 11, message: { from: { id: 101 }, text: '/networks' } },
    { update_id: 12, message: { from: { id: 101 }, text: '/status' } },
    { update_id: 13, message: { from: { id: 101 }, text: '/help' } },
    { update_id: 14, message: { from: { id: 202 }, text: '/networks' } },
  ];
  for (const update of commands) {
    assert.equal((await postUpdate(server.url, update, webhookSecret)).status, 200);
  }

  assert.deepEqual(lookups, ['101', '101', '202']);
  assert.equal(mocked.sent.length, 5);
  assert.equal(mocked.sent[0].chatId, '101');
  assert.deepEqual(mocked.sent[0].options?.replyMarkup?.inline_keyboard, [
    [{ text: 'Open NetMind AI', web_app: { url: 'https://mini.example.invalid/app' } }],
    [
      { text: 'Networks', callback_data: 'networks' },
      { text: 'Status', callback_data: 'status' },
      { text: 'Help', callback_data: 'help' },
    ],
  ]);
  assert.match(mocked.sent[1].text, /Owner One Network/);
  assert.doesNotMatch(mocked.sent[1].text, /Owner Two Network/);
  assert.match(mocked.sent[2].text, /last recorded/);
  assert.doesNotMatch(mocked.sent[2].text, /live router stats/i);
  assert.match(mocked.sent[4].text, /Owner Two Network/);
  assert.doesNotMatch(mocked.sent[4].text, /Owner One Network/);
});

test('callbacks are owner scoped and always answered, including unsupported data', async (t) => {
  const mocked = createMockBot();
  const lookups: string[] = [];
  const server = await startTestServer({
    webhookSecret,
    bot: mocked.bot,
    listNetworks: (ownerId) => {
      lookups.push(ownerId);
      return ownerId === '303' ? [network('owner-303', 'Private Network')] : [];
    },
  });
  t.after(() => server.close());

  const updates = [
    {
      update_id: 20,
      callback_query: { id: 'callback-networks', from: { id: 303 }, data: 'networks' },
    },
    {
      update_id: 21,
      callback_query: { id: 'callback-help', from: { id: 404 }, data: 'help' },
    },
    {
      update_id: 22,
      callback_query: { id: 'callback-unknown', from: { id: 303 }, data: 'unknown' },
    },
  ];
  for (const update of updates) {
    assert.equal((await postUpdate(server.url, update, webhookSecret)).status, 200);
  }
  assert.deepEqual(lookups, ['303']);
  assert.deepEqual(mocked.answered.map((item) => item.id), [
    'callback-networks',
    'callback-help',
    'callback-unknown',
  ]);
  assert.equal(mocked.sent[0].chatId, '303');
  assert.match(mocked.sent[0].text, /Private Network/);
  assert.equal(mocked.sent[1].chatId, '404');
});

test('callback queries are answered even when owner data lookup fails', async (t) => {
  const mocked = createMockBot();
  const server = await startTestServer({
    webhookSecret,
    bot: mocked.bot,
    listNetworks: () => {
      throw new Error('private storage failure');
    },
  });
  t.after(() => server.close());

  const response = await postUpdate(
    server.url,
    {
      update_id: 23,
      callback_query: {
        id: 'callback-storage-failure',
        from: { id: 303 },
        data: 'networks',
      },
    },
    webhookSecret
  );
  assert.equal(response.status, 500);
  assert.deepEqual(mocked.answered.map((item) => item.id), [
    'callback-storage-failure',
  ]);
  assert.doesNotMatch(await response.text(), /private storage failure/);
});

test('owner notification cooldown is network/event scoped and reveals no credentials', async () => {
  const mocked = createMockBot();
  let currentTime = 1000;
  const notifier = createNetworkStatusNotifier({
    bot: mocked.bot,
    now: () => currentTime,
    cooldownMs: 5000,
    listNetworks: (ownerId) =>
      ownerId === '505' ? [network('private-network', 'private-name', 'disconnected')] : [],
  });

  assert.equal(await notifier('404', 'private-network', 'disconnected'), false);
  assert.equal(await notifier('505', 'not-owned', 'disconnected'), false);
  assert.equal(await notifier('505', 'private-network', 'connected'), false);
  assert.equal(await notifier('505', 'private-network', 'disconnected'), true);
  assert.equal(await notifier('505', 'private-network', 'disconnected'), false);
  assert.equal(mocked.sent.length, 1);
  assert.equal(mocked.sent[0].chatId, '505');
  assert.match(mocked.sent[0].text, /disconnected/);
  assert.doesNotMatch(mocked.sent[0].text, /private-name|password|router-user|token/i);

  currentTime += 5001;
  assert.equal(await notifier('505', 'private-network', 'disconnected'), true);
  assert.equal(mocked.sent.length, 2);
});

test('notification failures are redacted and do not leave a cooldown reservation', async () => {
  const mocked = createMockBot({
    sendError: new Error(`failed with ${webhookSecret} and a router password`),
  });
  const notifier = createNetworkStatusNotifier({
    bot: mocked.bot,
    listNetworks: () => [network('owned', 'name', 'disconnected')],
  });
  await assert.rejects(
    () => notifier('707', 'owned', 'disconnected'),
    (error: Error) => {
      assert.equal(error.message, 'Unable to send the Telegram network status notification.');
      assert.doesNotMatch(error.message, /test-secret|router password/);
      return true;
    }
  );
});

test('webhook failures return sanitized JSON without echoing secrets or passwords', async (t) => {
  const token = '123456:fake-unit-test-token';
  const password = 'router-password-never-return';
  const mocked = createMockBot({
    sendError: new Error(`failed for ${token} with ${password} and ${webhookSecret}`),
  });
  const server = await startTestServer({ webhookSecret, bot: mocked.bot });
  t.after(() => server.close());

  const response = await postUpdate(
    server.url,
    { update_id: 30, message: { from: { id: 606 }, text: '/help' } },
    webhookSecret
  );
  assert.equal(response.status, 500);
  const body = await response.text();
  assert.doesNotMatch(body, /fake-unit-test-token|router-password-never-return|test-secret/);
  assert.match(body, /UPDATE_FAILED/);
});
