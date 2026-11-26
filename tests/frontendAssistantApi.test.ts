import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiRequestError, requestJson } from '../src/services/apiClient.ts';
import { listMockNetworks } from '../src/mock/mockSimulator.ts';
import { createAssistantService } from '../src/services/assistantService.ts';
import type { AssistantMessage, AssistantChatResponse } from '../src/types/assistant.ts';
import type { Language } from '../src/i18n/translations.ts';
import type { ApiRequestOptions } from '../src/services/apiClient.ts';

const initData = 'user=%7B%22id%22%3A123%7D&hash=assistant-test-signature';
const response: AssistantChatResponse = {
  reply: 'Router telemetry indicates normal operation.',
  checkedAt: '2026-01-01T00:00:00.000Z',
  routerStatus: 'connected',
  networkName: 'Test router',
};
const history: AssistantMessage[] = [
  {
    id: 'm1',
    role: 'user',
    content: 'Summarize the router.',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'm2',
    role: 'assistant',
    content: 'The router is connected.',
    createdAt: '2026-01-01T00:00:01.000Z',
    dataBasis: {
      routerStatus: 'connected',
      checkedAt: '2026-01-01T00:00:01.000Z',
    },
  },
];

function validInput(overrides: Partial<{
  networkId: string;
  message: string;
  language: Language;
  history: AssistantMessage[];
}> = {}) {
  return {
    networkId: 'network / 1',
    message: '  Summarize current status.  ',
    language: 'en' as const,
    history,
    ...overrides,
  };
}

function jsonResponse(value: unknown, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json');
  return new Response(JSON.stringify(value), { status, headers: responseHeaders });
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

function createRequest(fetchImpl: typeof fetch) {
  return <T>(path: string, options: ApiRequestOptions = {}): Promise<T> =>
    requestJson<T>(path, {
      ...options,
      fetchImpl,
      getInitData: () => initData,
    });
}

test('real assistant uses the authenticated network endpoint and expected request body', async () => {
  const mock = createMockFetch(async () => jsonResponse(response));
  const service = createAssistantService('real', createRequest(mock.fetchImpl));
  const result = await service(validInput());

  assert.deepEqual(result, response);
  assert.equal(
    mock.calls[0].url,
    '/api/networks/network%20%2F%201/assistant/chat'
  );
  assert.equal(mock.calls[0].init?.method, 'POST');
  assert.equal(mock.calls[0].init?.credentials, 'same-origin');
  assert.equal(
    new Headers(mock.calls[0].init?.headers).get('X-Telegram-Init-Data'),
    initData
  );
  assert.deepEqual(JSON.parse(String(mock.calls[0].init?.body)), {
    message: 'Summarize current status.',
    language: 'en',
    history: [
      { role: 'user', content: 'Summarize the router.' },
      { role: 'assistant', content: 'The router is connected.' },
    ],
  });
  assert.ok(mock.calls.every((call) => String(call.url).startsWith('/api/')));
});

test('real assistant accepts valid disconnected response metadata', async () => {
  const disconnected: AssistantChatResponse = {
    reply: 'The selected router is disconnected.',
    checkedAt: '2026-01-01T00:00:00.000Z',
    routerStatus: 'disconnected',
    networkName: 'Offline router',
  };
  const mock = createMockFetch(async () => jsonResponse(disconnected));

  assert.deepEqual(
    await createAssistantService('real', createRequest(mock.fetchImpl))(validInput()),
    disconnected
  );
});

test('assistant rejects empty or invalid messages, missing network IDs, and invalid history before fetch', async () => {
  const mock = createMockFetch(async () => jsonResponse(response));
  const service = createAssistantService('real', createRequest(mock.fetchImpl));
  const invalidInputs = [
    validInput({ message: '   ' }),
    validInput({ message: 'x'.repeat(4001) }),
    validInput({ networkId: '  ' }),
    validInput({
      history: [
        {
          ...history[0],
          content: 'x'.repeat(4001),
        },
      ],
    }),
  ];

  for (const input of invalidInputs) {
    await assert.rejects(service(input), (error: unknown) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.status, 400);
      assert.equal(error.errorCode, 'INVALID_INPUT');
      return true;
    });
  }
  assert.equal(mock.calls.length, 0);
});

test('assistant rejects empty, malformed, or unexpected successful responses', async () => {
  const cases: Array<{ makeResponse: () => Promise<Response>; errorCode: string }> = [
    { makeResponse: async () => new Response('{not json', { status: 200 }), errorCode: 'INVALID_RESPONSE' },
    {
      makeResponse: async () =>
        jsonResponse({
          reply: '',
          checkedAt: response.checkedAt,
          routerStatus: 'connected',
          networkName: 'x',
        }),
      errorCode: 'INVALID_API_RESPONSE',
    },
    {
      makeResponse: async () => jsonResponse({ ...response, routerStatus: 'unknown' }),
      errorCode: 'INVALID_API_RESPONSE',
    },
    {
      makeResponse: async () => jsonResponse({ reply: response.reply }),
      errorCode: 'INVALID_API_RESPONSE',
    },
  ];

  for (const { makeResponse, errorCode } of cases) {
    const mock = createMockFetch(makeResponse);
    await assert.rejects(
      createAssistantService('real', createRequest(mock.fetchImpl))(validInput()),
      (error: unknown) => {
        assert.ok(error instanceof ApiRequestError);
        assert.equal(error.errorCode, errorCode);
        return true;
      }
    );
  }
});

test('assistant propagates HTTP validation, auth, ownership, not-found, rate-limit, and server errors', async () => {
  for (const status of [400, 401, 403, 404, 429, 500]) {
    const mock = createMockFetch(async () =>
      jsonResponse(
        { errorCode: `HTTP_${status}`, message: `Failure ${status}.` },
        status,
        status === 429 ? { 'Retry-After': '8' } : undefined
      )
    );
    await assert.rejects(
      createAssistantService('real', createRequest(mock.fetchImpl))(validInput()),
      (error: unknown) => {
        assert.ok(error instanceof ApiRequestError);
        assert.equal(error.status, status);
        assert.equal(error.errorCode, `HTTP_${status}`);
        if (status === 429) assert.equal(error.retryAfter, '8');
        return true;
      }
    );
  }
});

test('assistant propagates network and timeout failures without mock fallback', async () => {
  const networkFetch: typeof fetch = async () => {
    throw new TypeError('network failure detail');
  };
  await assert.rejects(
    createAssistantService('real', createRequest(networkFetch))(validInput()),
    (error: unknown) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.errorCode, 'NETWORK_ERROR');
      assert.equal(error.message, 'Unable to reach the API.');
      return true;
    }
  );

  const timeoutFetch: typeof fetch = async (_input, init) =>
    await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  const timedRequest = <T>(path: string, options: ApiRequestOptions = {}) =>
    requestJson<T>(path, {
      ...options,
      timeoutMs: 5,
      fetchImpl: timeoutFetch,
      getInitData: () => initData,
    });
  await assert.rejects(
    createAssistantService('real', timedRequest)(validInput()),
    (error: unknown) => {
      assert.ok(error instanceof ApiRequestError);
      assert.equal(error.errorCode, 'TIMEOUT');
      assert.equal(error.status, 0);
      return true;
    }
  );
});

test('mock assistant remains functional and performs no API request', async () => {
  const network = listMockNetworks()[0];
  assert.ok(network);
  let requestCount = 0;
  const request = async <T>(): Promise<T> => {
    requestCount += 1;
    throw new Error('Mock mode must not call the API.');
  };
  const result = await createAssistantService('mock', request)(
    validInput({ networkId: network.id })
  );

  assert.equal(typeof result.reply, 'string');
  assert.ok(result.reply.length > 0);
  assert.equal(result.networkName.length > 0, true);
  assert.ok(result.routerStatus === 'connected' || result.routerStatus === 'disconnected');
  assert.equal(requestCount, 0);
});
