import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiRequestError, requestJson } from '../src/services/apiClient.ts';
import {
  listMockNetworks,
} from '../src/mock/mockSimulator.ts';
import { createMonitoringService } from '../src/services/monitoringService.ts';
import { createSubscriberService } from '../src/services/subscriberService.ts';
import { createTrafficService } from '../src/services/trafficService.ts';
import { createVlanService } from '../src/services/vlanService.ts';
import type {
  RouterMonitoringInfo,
  SubscribersResponse,
  TrafficResponse,
  VlansResponse,
} from '../src/types/monitoring.ts';
import type { ApiRequestOptions } from '../src/services/apiClient.ts';

const initData = 'user=%7B%22id%22%3A123%7D&hash=telemetry-test-signature';
const networkId = 'router / one';
const encodedId = encodeURIComponent(networkId);

const monitoring: RouterMonitoringInfo = {
  networkId,
  networkName: 'Test router',
  host: 'router.example.invalid',
  port: 8729,
  status: 'connected',
  routerName: 'RouterOS',
  routerOsVersion: '7.16.2',
  boardName: 'RB5009',
  architecture: 'arm64',
  uptime: '1d2h',
  cpuLoadPercent: 6,
  cpuCount: 4,
  freeMemoryBytes: 1024,
  totalMemoryBytes: 2048,
  ramUsedPercent: 50,
  totalSubscribers: 3,
  activeSubscribers: 2,
  inactiveSubscribers: 1,
  inactiveSupported: true,
  checkedAt: '2026-01-01T00:00:00.000Z',
};

const subscribers: SubscribersResponse = {
  networkId,
  status: 'connected',
  totalCount: 3,
  activeCount: 2,
  inactiveCount: 1,
  inactiveSupported: true,
  sourcesDetected: ['hotspot', 'ppp'],
  subscribers: [
    {
      id: '1',
      name: 'client',
      ipAddress: '192.0.2.1',
      macAddress: null,
      uptime: null,
      rxBytes: 100,
      txBytes: null,
      totalTrafficBytes: null,
      status: 'active',
      source: 'hotspot',
      serviceProfile: null,
    },
  ],
  checkedAt: '2026-01-01T00:00:00.000Z',
};

const vlans: VlansResponse = {
  networkId,
  status: 'connected',
  vlans: [
    {
      id: 'vlan1',
      name: 'vlan10',
      vlanId: null,
      interfaceName: null,
      mtu: null,
      running: null,
      disabled: null,
      comment: null,
    },
  ],
  checkedAt: '2026-01-01T00:00:00.000Z',
};

const traffic: TrafficResponse = {
  networkId,
  status: 'connected',
  interfaces: [
    {
      name: 'ether 1',
      type: null,
      running: true,
      disabled: false,
      rxBytes: null,
      txBytes: 200,
    },
  ],
  selectedInterface: 'ether 1',
  currentSample: null,
  history: [],
  hasEnoughHistory: false,
  checkedAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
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

function createRequest(fetchImpl: typeof fetch) {
  return <T>(path: string, options: ApiRequestOptions = {}): Promise<T> =>
    requestJson<T>(path, {
      ...options,
      fetchImpl,
      getInitData: () => initData,
    });
}

test('real telemetry services request their endpoints with Telegram initData', async () => {
  const payloads = new Map<string, unknown>([
    [`/api/networks/${encodedId}/monitoring`, monitoring],
    [`/api/networks/${encodedId}/subscribers`, subscribers],
    [`/api/networks/${encodedId}/vlans`, vlans],
    [`/api/networks/${encodedId}/traffic`, traffic],
  ]);
  const mock = createMockFetch(async (input) => {
    const result = payloads.get(String(input));
    return result === undefined
      ? jsonResponse({ errorCode: 'NOT_FOUND', message: 'Unexpected path.' }, 404)
      : jsonResponse(result);
  });
  const request = createRequest(mock.fetchImpl);

  assert.deepEqual(await createMonitoringService('real', request)(networkId), monitoring);
  assert.deepEqual(await createSubscriberService('real', request)(networkId), subscribers);
  assert.deepEqual(await createVlanService('real', request)(networkId), vlans);
  assert.deepEqual(await createTrafficService('real', request)(networkId), traffic);
  assert.deepEqual(
    mock.calls.map((call) => call.url),
    [...payloads.keys()]
  );
  for (const call of mock.calls) {
    assert.equal(
      new Headers(call.init?.headers).get('X-Telegram-Init-Data'),
      initData
    );
    assert.equal(call.init?.credentials, 'same-origin');
  }
});

test('traffic interface query is omitted when empty and URL encoded when supplied', async () => {
  const mock = createMockFetch(async () => jsonResponse(traffic));
  const fetchTraffic = createTrafficService('real', createRequest(mock.fetchImpl));

  await fetchTraffic(networkId, '');
  await fetchTraffic(networkId, ' ether / 1 ');

  assert.equal(mock.calls[0].url, `/api/networks/${encodedId}/traffic`);
  assert.equal(
    mock.calls[1].url,
    `/api/networks/${encodedId}/traffic?interface=${encodeURIComponent('ether / 1')}`
  );
});

test('HTTP 200 disconnected telemetry payloads are returned as data', async () => {
  const disconnectedMonitoring: RouterMonitoringInfo = {
    ...monitoring,
    status: 'disconnected',
    routerName: null,
    routerOsVersion: null,
    boardName: null,
    architecture: null,
    uptime: null,
    cpuLoadPercent: null,
    cpuCount: null,
    freeMemoryBytes: null,
    totalMemoryBytes: null,
    ramUsedPercent: null,
    totalSubscribers: null,
    activeSubscribers: null,
    inactiveSubscribers: null,
    inactiveSupported: false,
    errorCode: 'TIMEOUT',
    errorMessage: 'Router did not respond.',
  };
  const disconnectedSubscribers: SubscribersResponse = {
    ...subscribers,
    status: 'disconnected',
    totalCount: null,
    activeCount: null,
    inactiveCount: null,
    inactiveSupported: false,
    sourcesDetected: [],
    subscribers: [],
    errorCode: 'TIMEOUT',
    errorMessage: 'Router did not respond.',
  };
  const disconnectedVlans: VlansResponse = {
    ...vlans,
    status: 'disconnected',
    vlans: [],
    errorCode: 'TIMEOUT',
    errorMessage: 'Router did not respond.',
  };
  const disconnectedTraffic: TrafficResponse = {
    ...traffic,
    status: 'disconnected',
    interfaces: [],
    selectedInterface: null,
    currentSample: null,
    history: [],
    hasEnoughHistory: false,
    errorCode: 'TIMEOUT',
    errorMessage: 'Router did not respond.',
  };
  const responses = [
    disconnectedMonitoring,
    disconnectedSubscribers,
    disconnectedVlans,
    disconnectedTraffic,
  ];
  const mock = createMockFetch(async () => jsonResponse(responses.shift()));
  const request = createRequest(mock.fetchImpl);

  assert.deepEqual(
    await createMonitoringService('real', request)(networkId),
    disconnectedMonitoring
  );
  assert.deepEqual(
    await createSubscriberService('real', request)(networkId),
    disconnectedSubscribers
  );
  assert.deepEqual(
    await createVlanService('real', request)(networkId),
    disconnectedVlans
  );
  assert.deepEqual(
    await createTrafficService('real', request)(networkId),
    disconnectedTraffic
  );
});

test('real telemetry HTTP errors propagate as ApiRequestError without mock fallback', async () => {
  for (const status of [400, 401, 404, 429]) {
    let requestCount = 0;
    const mock = createMockFetch(async () => {
      requestCount += 1;
      return jsonResponse(
        { errorCode: `HTTP_${status}`, message: 'Request rejected.' },
        status
      );
    });
    const request = createRequest(mock.fetchImpl);
    const actions = [
      createMonitoringService('real', request),
      createSubscriberService('real', request),
      createVlanService('real', request),
      createTrafficService('real', request),
    ].map((service) => () => service(networkId));

    for (const action of actions) {
      await assert.rejects(action(), (error: unknown) => {
        assert.ok(error instanceof ApiRequestError);
        assert.equal(error.status, status);
        assert.equal(error.errorCode, `HTTP_${status}`);
        return true;
      });
    }
    assert.equal(requestCount, 4);
  }
});

test('mock telemetry services preserve simulator data and never call the API', async () => {
  let requestCount = 0;
  const mockNetwork = listMockNetworks()[0];
  assert.ok(mockNetwork);
  const request = async <T>(): Promise<T> => {
    requestCount += 1;
    throw new Error('Mock mode must not request the API.');
  };

  const mockMonitoring = await createMonitoringService('mock', request)(mockNetwork.id);
  const mockSubscribers = await createSubscriberService('mock', request)(mockNetwork.id);
  const mockVlans = await createVlanService('mock', request)(mockNetwork.id);
  const mockTraffic = await createTrafficService('mock', request)(
    mockNetwork.id,
    'ether1'
  );
  assert.equal(mockMonitoring.networkId, mockNetwork.id);
  assert.equal(mockMonitoring.status === 'connected' || mockMonitoring.status === 'disconnected', true);
  assert.equal(mockSubscribers.networkId, mockNetwork.id);
  assert.ok(Array.isArray(mockSubscribers.subscribers));
  assert.equal(mockVlans.networkId, mockNetwork.id);
  assert.ok(Array.isArray(mockVlans.vlans));
  assert.equal(mockTraffic.networkId, mockNetwork.id);
  assert.ok(Array.isArray(mockTraffic.interfaces));
  assert.equal(requestCount, 0);
});
