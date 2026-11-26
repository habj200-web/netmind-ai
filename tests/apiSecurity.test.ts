import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import {
  apiErrorHandler,
  createApiRateLimiter,
  securityHeaders,
} from '../server/apiSecurity.ts';

async function startTestServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(
    '/api',
    createApiRateLimiter({
      windowMs: 60_000,
      generalLimit: 2,
      strictLimit: 2,
      keyGenerator: () => 'test-client',
    })
  );
  app.use(express.json({ limit: '128b' }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/read', (_req, res) => res.json({ ok: true }));
  app.post('/api/networks', (_req, res) => res.json({ ok: true }));
  app.post('/api/echo', (req, res) => res.json(req.body));
  app.get('/api/error', (_req, _res, next) => {
    next(new Error('secret-value C:\\private\\server.js stack details'));
  });
  app.use('/api', (_req, res) => res.status(404).json({ errorCode: 'NOT_FOUND' }));
  app.use(apiErrorHandler);

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      ),
  };
}

test('API security headers are set without blocking Telegram iframe embedding', async () => {
  const server = await startTestServer();
  try {
    const response = await fetch(`${server.baseUrl}/api/health`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('x-dns-prefetch-control'), 'off');
    assert.equal(response.headers.get('x-frame-options'), null);
    assert.equal(response.headers.get('content-security-policy'), null);
  } finally {
    await server.close();
  }
});

test('API rate limiting exempts health and returns 429 with Retry-After', async () => {
  const server = await startTestServer();
  try {
    for (let i = 0; i < 4; i++) {
      const health = await fetch(`${server.baseUrl}/api/health`);
      assert.equal(health.status, 200);
    }

    assert.equal((await fetch(`${server.baseUrl}/api/read`)).status, 200);
    assert.equal((await fetch(`${server.baseUrl}/api/read`)).status, 200);
    const blockedRead = await fetch(`${server.baseUrl}/api/read`);
    assert.equal(blockedRead.status, 429);
    assert.ok(Number(blockedRead.headers.get('retry-after')) >= 1);
    assert.equal((await blockedRead.json()).errorCode, 'RATE_LIMITED');
  } finally {
    await server.close();
  }
});

test('router mutation endpoints use the stricter rate-limit bucket', async () => {
  const server = await startTestServer();
  try {
    assert.equal((await fetch(`${server.baseUrl}/api/networks`, { method: 'POST' })).status, 200);
    assert.equal((await fetch(`${server.baseUrl}/api/networks`, { method: 'POST' })).status, 200);
    const blocked = await fetch(`${server.baseUrl}/api/networks`, { method: 'POST' });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  } finally {
    await server.close();
  }
});

test('payload and unexpected errors return sanitized JSON responses', async () => {
  const server = await startTestServer();
  try {
    const tooLarge = await fetch(`${server.baseUrl}/api/echo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: 'x'.repeat(256) }),
    });
    assert.equal(tooLarge.status, 413);
    assert.deepEqual(await tooLarge.json(), {
      errorCode: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload is too large.',
    });

    const malformed = await fetch(`${server.baseUrl}/api/echo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{invalid',
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), {
      errorCode: 'INVALID_REQUEST',
      message: 'Request could not be processed.',
    });

    const unexpected = await fetch(`${server.baseUrl}/api/error`);
    assert.equal(unexpected.status, 500);
    const body = await unexpected.text();
    assert.match(body, /unexpected server error/i);
    assert.doesNotMatch(body, /secret-value|private|server\.js|stack details/i);
  } finally {
    await server.close();
  }
});
