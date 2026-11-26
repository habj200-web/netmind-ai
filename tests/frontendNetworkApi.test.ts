import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ApiRequestError,
  requestJson,
} from '../src/services/apiClient.ts';
import {
  createNetworkService,
  fetchNetworks,
  type NetworkServiceMode,
} from '../src/services/networkService.ts';
import type {
  NetworkFormInput,
  SavedNetwork,
  TestConnectionInput,
  TestConnectionResult,
} from '../src/types/network.ts';
import {
  listMockNetworks,
  simulateTestConnection,
} from '../src/mock/mockSimulator.ts';

const initData = 'user=%7B%22id%22%3A123%7D&hash=offline-test-signature';
const testInput: TestConnectionInput = {
  host: 'router.example.invalid',
  port: 8729,
  username: 'operator',
  password: 'router-password-never-returned',
  useTls: true,
};
const networkInput: NetworkFormInput = {
  name: 'Test Router',
  ...testInput,
};
const savedNetwork: SavedNetwork = {
  id: 'net-123',
  name: 'Test Router',
  host: testInput.host,
  port: testInput.port,
  username: testInput.username,
  useTls: true,
  lastStatus: 'connected',
  lastCheckedAt: '2026-01-01T00:00:00.000Z',
  lastError: null,
  routerIdentity: 'RouterOS',
  routerVersion: '7.16.2',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const connectionResult: TestConnectionResult = {
  success: true,
  routerIdentity: 'RouterOS',
  routerVersion: '7.16.2',
  boardName: 'RB5009',
  uptime: '1d2h',
  checkedAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(value: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json', ...Object.fromEntries(new Headers(headers)) },
  });
}

function createMockFetch(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
): { fetchImpl: typeof fetch; calls: Array<{ url: string; init?: RequestInit }> } {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  return {
    fetchImpl: async (input, init) => {
      calls.push({ url: String(input), init });
      return handler(input, init);
    },
    calls,
  };
}

function createRealService(
  fetchImpl: typeof fetch,
  mode: NetworkServiceMode = 'real'
) {
  return createNetworkService(mode, (path, options = {}) =>
    requestJson(path, {
      ...options,
      fetchImpl,
      getInitData: () => initData,
    })
  );
}

test('requestJson injects raw Telegram initData only as the same-origin API header', async () => {
  const mock = createMockFetch(async () => jsonResponse({ ok: true }));

  await requestJson('/api/networks', {
    fetchImpl: mock.fetchImpl,
    getInitData: () => initData,
  });

  assert.equal(mock.calls[0].url, '/api/networks');
  assert.equal(new Headers(mock.calls[0].init?.headers).get('X-Telegram-Init-Data'), initData);
  assert.equal(mock.calls[0].init?.credentials, 'same-origin');
  await assert.rejects(
    requestJson('/api/telegram/webhook', { fetchImpl: mock.fetchImpl }),
    TypeError
  );
  await assert.rejects(
    requestJson('https://elsewhere.example/api/networks', { fetchImpl: mock.fetchImpl }),
    TypeError
  );
});

test('requestJson maps JSON and text HTTP errors, redacts credentials, and preserves Retry-After', async () => {
  const jsonErrorFetch = createMockFetch(async () =>
    jsonResponse(
      { errorCode: 'AUTH_FAILED', message: `Rejected ${testInput.password}` },
      401
    )
  );
  await assert.rejects(
    requestJson('/api/networks/test-connection', {
      method: 'POST',
      body: testInput,
      fetchImpl: jsonErrorFetch.fetchImpl,
      getInitData: () => initData,
    }),
    (error: unknown) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.status, 401);
      assert.equal(error.errorCode, 'AUTH_FAILED');
      assert.equal(error.message, 'Rejected [REDACTED]');
      assert.equal(error.message.includes(testInput.password), false);
      return true;
    }
  );

  const textErrorFetch = createMockFetch(async () =>
    new Response('Resource does not exist.', { status: 404, statusText: 'Not Found' })
  );
  await assert.rejects(
    requestJson('/api/networks/missing', {
      fetchImpl: textErrorFetch.fetchImpl,
      getInitData: () => '',
    }),
    (error: unknown) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.status, 404);
      assert.equal(error.errorCode, 'HTTP_ERROR');
      assert.equal(error.message, 'Resource does not exist.');
      return true;
    }
  );

  const rateLimitFetch = createMockFetch(async () =>
    jsonResponse(
      { errorCode: 'RATE_LIMITED', message: 'Try again later.' },
      429,
      { 'Retry-After': '12' }
    )
  );
  await assert.rejects(
    requestJson('/api/networks', {
      fetchImpl: rateLimitFetch.fetchImpl,
      getInitData: () => '',
    }),
    (error: unknown) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.status, 429);
      assert.equal(error.errorCode, 'RATE_LIMITED');
      assert.equal(error.retryAfter, '12');
      return true;
    }
  );
});

test('requestJson aborts a stalled request at its configured timeout', async () => {
  const fetchImpl: typeof fetch = async (_input, init) =>
    await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });

  await assert.rejects(
    requestJson('/api/networks', {
      fetchImpl,
      getInitData: () => '',
      timeoutMs: 5,
    }),
    (error: unknown) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.errorCode, 'TIMEOUT');
      assert.equal(error.status, 0);
      return true;
    }
  );
});

test('real-mode network adapter unwraps and validates CRUD and connection envelopes', async () => {
  const mock = createMockFetch(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url === '/api/networks' && method === 'GET') {
      return jsonResponse({ networks: [savedNetwork] });
    }
    if (url === '/api/networks/test-connection') {
      return jsonResponse(connectionResult);
    }
    if (url === '/api/networks' && method === 'POST') {
      return jsonResponse({ network: savedNetwork }, 201);
    }
    if (url === '/api/networks/net-123' && method === 'PUT') {
      return jsonResponse({ network: savedNetwork });
    }
    if (url === '/api/networks/net-123' && method === 'DELETE') {
      return jsonResponse({ deleted: true, id: 'net-123' });
    }
    return jsonResponse({ errorCode: 'NOT_FOUND', message: 'Not found.' }, 404);
  });
  const service = createRealService(mock.fetchImpl);

  assert.deepEqual(await service.fetchNetworks(), [savedNetwork]);
  assert.deepEqual(await service.testNetworkConnection(testInput), connectionResult);
  assert.deepEqual(await service.createNetwork(networkInput), savedNetwork);
  assert.deepEqual(
    await service.updateNetwork('net-123', { ...networkInput, password: undefined }),
    savedNetwork
  );
  assert.equal(await service.deleteNetwork('net-123'), undefined);
  assert.deepEqual(
    mock.calls.map((call) => [call.url, call.init?.method ?? 'GET']),
    [
      ['/api/networks', 'GET'],
      ['/api/networks/test-connection', 'POST'],
      ['/api/networks', 'POST'],
      ['/api/networks/net-123', 'PUT'],
      ['/api/networks/net-123', 'DELETE'],
    ]
  );
  assert.equal(
    new Headers(mock.calls[2].init?.headers).get('X-Telegram-Init-Data'),
    initData
  );
});

test('real-mode failures propagate without falling back to mock data', async () => {
  const failure = new ApiRequestError('Unavailable.', 503, 'SERVICE_UNAVAILABLE');
  let requestCount = 0;
  const service = createNetworkService('real', async () => {
    requestCount += 1;
    throw failure;
  });

  await assert.rejects(service.fetchNetworks(), (error: unknown) => error === failure);
  assert.equal(requestCount, 1);
});

test('real-mode rejects mock-only operations and malformed API envelopes', async () => {
  let requestCount = 0;
  const service = createNetworkService('real', async <T>() => {
    requestCount += 1;
    return { networks: [{ id: 'malformed' }] } as T;
  });

  await assert.rejects(service.restoreSampleNetworks(), {
    errorCode: 'UNSUPPORTED_IN_REAL_MODE',
  });
  await assert.rejects(service.toggleNetworkSimulationState('net-123'), {
    errorCode: 'UNSUPPORTED_IN_REAL_MODE',
  });
  await assert.rejects(service.fetchNetworks(), { errorCode: 'INVALID_API_RESPONSE' });
  assert.equal(requestCount, 1);
});

test('mock mode preserves existing simulator behavior and does not call the API', async (t) => {
  t.mock.timers.enable({
    apis: ['Date'],
    now: new Date('2026-01-01T00:00:00.000Z'),
  });
  let requestCount = 0;
  const service = createNetworkService('mock', async () => {
    requestCount += 1;
    throw new Error('The mock path must not make an API request.');
  });

  assert.deepEqual(await service.fetchNetworks(), listMockNetworks());
  assert.deepEqual(
    await service.testNetworkConnection(testInput),
    simulateTestConnection(testInput)
  );
  assert.equal(requestCount, 0);

  assert.deepEqual(await fetchNetworks(), listMockNetworks());
});
