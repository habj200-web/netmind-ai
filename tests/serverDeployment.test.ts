import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp, resolveServerHost } from '../server.ts';

async function startTestServer(webhookSecret: string) {
  const app = await createApp({
    serveFrontend: false,
    trustProxyHops: 0,
    webhookSecret,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address() as AddressInfo;
  return {
    app,
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

test('createApp can be imported and exercised without starting a production listener', async () => {
  const server = await startTestServer('');
  try {
    assert.equal(server.app.get('trust proxy'), 0);
    const response = await fetch(`${server.baseUrl}/api/health`);
    assert.equal(response.status, 200);
  } finally {
    await server.close();
  }
});

test('SERVER_HOST defaults to all interfaces when unset', () => {
  assert.equal(resolveServerHost({}), '0.0.0.0');
  assert.equal(resolveServerHost({ SERVER_HOST: ' \t ' }), '0.0.0.0');
});

test('SERVER_HOST can bind the server to the local IPv4 loopback address', async () => {
  const host = resolveServerHost({ SERVER_HOST: '127.0.0.1' });
  assert.equal(host, '127.0.0.1');

  const app = await createApp({ serveFrontend: false, trustProxyHops: 0 });
  const server = app.listen(0, host);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address() as AddressInfo;
    assert.equal(address.address, '127.0.0.1');
    assert.ok(address.port > 0);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('SERVER_HOST rejects non-IP values with a sanitized error', () => {
  for (const invalidHost of [
    'localhost',
    '127.0.0.1:3000',
    'http://127.0.0.1',
    '127.0.0.1 extra',
    'not-an-ip',
  ]) {
    assert.throws(
      () => resolveServerHost({ SERVER_HOST: invalidHost }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message, 'SERVER_HOST must be a valid IPv4 or IPv6 bind address.');
        assert.equal(error.message.includes(invalidHost), false);
        return true;
      }
    );
  }
});

test('health endpoint returns JSON status without secret values', async () => {
  const server = await startTestServer('');
  try {
    const response = await fetch(`${server.baseUrl}/api/health`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /application\/json/i);
    const text = await response.text();
    const body: unknown = JSON.parse(text);
    assert.equal(typeof body, 'object');
    assert.ok(body !== null);
    assert.equal((body as Record<string, unknown>).ok, true);
    assert.equal(typeof (body as Record<string, unknown>).telegramBotConfigured, 'boolean');
    assert.equal(typeof (body as Record<string, unknown>).geminiConfigured, 'boolean');
    assert.doesNotMatch(text, /MY_SECRET|BOT_TOKEN_VALUE|GEMINI_KEY_VALUE/i);
  } finally {
    await server.close();
  }
});

test('network API requires Telegram initData authentication', async () => {
  const server = await startTestServer('');
  try {
    const response = await fetch(`${server.baseUrl}/api/networks`);
    assert.equal(response.status, 401);
    assert.match(response.headers.get('content-type') ?? '', /application\/json/i);
    assert.deepEqual(await response.json(), {
      errorCode: 'TELEGRAM_INIT_DATA_REQUIRED',
      message: 'Telegram WebApp initData is required.',
    });
  } finally {
    await server.close();
  }
});

test('unknown API routes return sanitized JSON 404 instead of frontend HTML', async () => {
  const server = await startTestServer('');
  try {
    const response = await fetch(`${server.baseUrl}/api/unknown-route`);
    assert.equal(response.status, 404);
    assert.match(response.headers.get('content-type') ?? '', /application\/json/i);
    const body = await response.text();
    assert.deepEqual(JSON.parse(body), {
      errorCode: 'NOT_FOUND',
      message: 'API route not found.',
    });
    assert.doesNotMatch(body, /<!doctype html|<html/i);
  } finally {
    await server.close();
  }
});

test('webhook returns 503 when unconfigured and 401 for missing or invalid secret', async () => {
  const unconfigured = await startTestServer('');
  try {
    const response = await fetch(`${unconfigured.baseUrl}/api/telegram/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { errorCode: 'WEBHOOK_NOT_CONFIGURED' });
  } finally {
    await unconfigured.close();
  }

  const configured = await startTestServer('offline-test-webhook-secret');
  try {
    for (const secret of [undefined, 'wrong-offline-secret']) {
      const response = await fetch(`${configured.baseUrl}/api/telegram/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(secret ? { 'X-Telegram-Bot-Api-Secret-Token': secret } : {}),
        },
        body: '{}',
      });
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { errorCode: 'UNAUTHORIZED' });
    }
  } finally {
    await configured.close();
  }
});

test('API security headers remain enabled on factory-created routes', async () => {
  const server = await startTestServer('');
  try {
    const response = await fetch(`${server.baseUrl}/api/health`);
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('x-dns-prefetch-control'), 'off');
    assert.equal(response.headers.get('x-download-options'), 'noopen');
    assert.equal(response.headers.get('x-permitted-cross-domain-policies'), 'none');
  } finally {
    await server.close();
  }
});

test('trust proxy rejects unsafe hop counts', async () => {
  await assert.rejects(
    createApp({ serveFrontend: false, trustProxyHops: 6 }),
    /Trusted proxy hops/
  );
});

test('trust proxy defaults to one production hop and zero outside production', async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousProxyHops = process.env.TRUST_PROXY_HOPS;
  try {
    delete process.env.TRUST_PROXY_HOPS;
    process.env.NODE_ENV = 'production';
    const productionApp = await createApp({ serveFrontend: false });
    assert.equal(productionApp.get('trust proxy'), 1);

    process.env.NODE_ENV = 'development';
    const developmentApp = await createApp({ serveFrontend: false });
    assert.equal(developmentApp.get('trust proxy'), 0);

    process.env.TRUST_PROXY_HOPS = '2';
    const configuredApp = await createApp({ serveFrontend: false });
    assert.equal(configuredApp.get('trust proxy'), 2);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousProxyHops === undefined) delete process.env.TRUST_PROXY_HOPS;
    else process.env.TRUST_PROXY_HOPS = previousProxyHops;
  }
});
