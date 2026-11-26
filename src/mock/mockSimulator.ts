import type {
  RouterMonitoringInfo,
  SubscribersResponse,
  TrafficResponse,
  TrafficSample,
  VlansResponse,
} from '../types/monitoring';
import type {
  NetworkFormInput,
  NetworkUpdateInput,
  SavedNetwork,
  TestConnectionInput,
  TestConnectionResult,
} from '../types/network';
import {
  buildCustomNetworkSeed,
  INITIAL_MOCK_NETWORK_SEEDS,
  type MockNetworkSeed,
} from './mockData';

const STORAGE_MOCK_NETWORKS_KEY = 'netmind_mock_networks_v1';
const LEGACY_STORAGE_MOCK_NETWORKS_KEY = 'snm_mock_networks_v1';
const SIMULATOR_STARTED_AT = Date.now();
const trafficHistoryStore = new Map<string, TrafficSample[]>();

function cloneInitialNetworks(): SavedNetwork[] {
  return INITIAL_MOCK_NETWORK_SEEDS.map((seed) => ({ ...seed.network }));
}

function readStoredNetworks(): SavedNetwork[] {
  if (typeof window === 'undefined') {
    return cloneInitialNetworks();
  }
  try {
    let raw = localStorage.getItem(STORAGE_MOCK_NETWORKS_KEY);
    if (raw === null) {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_MOCK_NETWORKS_KEY);
      if (legacyRaw !== null) {
        localStorage.setItem(STORAGE_MOCK_NETWORKS_KEY, legacyRaw);
        raw = legacyRaw;
      }
    }
    if (raw === null) {
      const defaults = cloneInitialNetworks();
      localStorage.setItem(STORAGE_MOCK_NETWORKS_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as SavedNetwork[];
    }
  } catch {
    // Fallback to initial sample data
  }
  return cloneInitialNetworks();
}

function writeStoredNetworks(networks: SavedNetwork[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_MOCK_NETWORKS_KEY, JSON.stringify(networks));
  } catch {
    // Ignore storage quota errors
  }
}

function findSeedForNetwork(network: SavedNetwork): MockNetworkSeed {
  const existing = INITIAL_MOCK_NETWORK_SEEDS.find((s) => s.network.id === network.id);
  if (existing) {
    return { ...existing, network };
  }
  return buildCustomNetworkSeed(network);
}

function formatRouterUptime(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  if (minutes > 0 || hours > 0 || days > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join('');
}

function formatTimeLabel(date: Date): string {
  return date.toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getElapsedSeconds(): number {
  return Math.max(0, Math.floor((Date.now() - SIMULATOR_STARTED_AT) / 1000));
}

function computeDynamicSystemStats(seed: MockNetworkSeed, nowMs: number) {
  const t = nowMs / 1000;
  const cpuRaw = Math.round(
    seed.baseCpuPercent + Math.sin(t * 0.23 + seed.baseCpuPercent) * 9 + Math.cos(t * 0.67) * 4
  );
  const cpuLoadPercent = Math.min(88, Math.max(8, cpuRaw));
  const ramUsedPercent = Number(
    Math.min(89, Math.max(18, seed.baseRamPercent + Math.sin(t * 0.09 + seed.baseRamPercent) * 2.8)).toFixed(1)
  );
  const usedMemoryBytes = Math.round((ramUsedPercent / 100) * seed.totalMemoryBytes);
  const freeMemoryBytes = seed.totalMemoryBytes - usedMemoryBytes;

  return {
    cpuLoadPercent,
    cpuCount: seed.cpuCount,
    totalMemoryBytes: seed.totalMemoryBytes,
    freeMemoryBytes,
    ramUsedPercent,
  };
}

function computeInterfaceBitrates(
  rxBaseMbps: number,
  txBaseMbps: number,
  timestampMs: number
) {
  const t = timestampMs / 1000;
  const rxWave = 1 + Math.sin(t * 0.18 + rxBaseMbps) * 0.22 + Math.cos(t * 0.51) * 0.08;
  const txWave = 1 + Math.cos(t * 0.16 + txBaseMbps) * 0.2 + Math.sin(t * 0.43) * 0.07;

  return {
    rxBitsPerSecond: Math.max(250_000, Math.round(rxBaseMbps * 1_000_000 * rxWave)),
    txBitsPerSecond: Math.max(120_000, Math.round(txBaseMbps * 1_000_000 * txWave)),
  };
}

function getTrafficHistoryKey(networkId: string, ifaceName: string): string {
  return `${networkId}::${ifaceName}`;
}

function ensureTrafficHistory(
  networkId: string,
  ifaceName: string,
  rxBaseMbps: number,
  txBaseMbps: number
): TrafficSample[] {
  const key = getTrafficHistoryKey(networkId, ifaceName);
  let history = trafficHistoryStore.get(key);
  const nowMs = Date.now();

  if (!history) {
    history = [];
    for (let i = 11; i >= 1; i--) {
      const pointMs = nowMs - i * 15_000;
      const pointDate = new Date(pointMs);
      const { rxBitsPerSecond, txBitsPerSecond } = computeInterfaceBitrates(
        rxBaseMbps,
        txBaseMbps,
        pointMs
      );
      history.push({
        timestamp: pointDate.toISOString(),
        label: formatTimeLabel(pointDate),
        interfaceName: ifaceName,
        rxBitsPerSecond,
        txBitsPerSecond,
      });
    }
    trafficHistoryStore.set(key, history);
  }

  return history;
}

export function listMockNetworks(): SavedNetwork[] {
  return readStoredNetworks();
}

export function restoreDefaultMockNetworks(): SavedNetwork[] {
  const defaults = cloneInitialNetworks();
  writeStoredNetworks(defaults);
  trafficHistoryStore.clear();
  return defaults;
}

export function simulateTestConnection(input: TestConnectionInput): TestConnectionResult {
  const hostLower = input.host.trim().toLowerCase();
  const userLower = input.username.trim().toLowerCase();
  const checkedAt = new Date().toISOString();

  if (hostLower === '0.0.0.0' || hostLower === 'unreachable') {
    return {
      success: false,
      routerIdentity: null,
      routerVersion: null,
      boardName: null,
      uptime: null,
      checkedAt,
      errorCode: 'UNREACHABLE',
      message: 'Simulated connection check: host is unreachable.',
    };
  }

  if (userLower === 'invalid' || input.password === 'wrong') {
    return {
      success: false,
      routerIdentity: null,
      routerVersion: null,
      boardName: null,
      uptime: null,
      checkedAt,
      errorCode: 'AUTH_FAILED',
      message: 'Simulated authentication error: invalid username or password.',
    };
  }

  return {
    success: true,
    routerIdentity: `MikroTik-${hostLower.replace(/[^a-z0-9]/gi, '-').slice(0, 12)}-SIM`,
    routerVersion: '7.16.2 (stable)',
    boardName: input.useTls ? 'RB5009UG+S+IN (SIM)' : 'CCR2004-16G-2S+ (SIM)',
    uptime: '3d14h22m10s',
    checkedAt,
  };
}

const MAX_NETWORK_ID_ATTEMPTS = 16;
let mockIdFallbackCounter = 0;

function buildCandidateMockNetworkId(): string {
  const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return `sim-net-${webCrypto.randomUUID()}`;
  }
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    webCrypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `sim-net-${hex}`;
  }
  mockIdFallbackCounter += 1;
  const entropy = `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;
  return `sim-net-${Date.now()}-${mockIdFallbackCounter}-${entropy}`;
}

export function generateUniqueMockNetworkId(
  existingIds: ReadonlySet<string>,
  candidateFactory: () => string = buildCandidateMockNetworkId,
  maxAttempts: number = MAX_NETWORK_ID_ATTEMPTS
): string {
  const boundedAttempts = Math.max(1, Math.floor(maxAttempts));
  for (let attempt = 0; attempt < boundedAttempts; attempt++) {
    const candidate = candidateFactory();
    if (typeof candidate === 'string' && candidate.length > 0 && !existingIds.has(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Unable to generate a unique mock network ID after ${boundedAttempts} attempts.`
  );
}

export function createMockNetwork(input: NetworkFormInput): SavedNetwork {
  const list = readStoredNetworks();
  const existingIds = new Set(list.map((item) => item.id));
  const now = new Date().toISOString();
  const id = generateUniqueMockNetworkId(existingIds);
  const created: SavedNetwork = {
    id,
    name: input.name.trim(),
    host: input.host.trim(),
    port: input.port,
    username: input.username.trim(),
    useTls: Boolean(input.useTls),
    lastStatus: 'connected',
    lastCheckedAt: now,
    lastError: null,
    routerIdentity: `MikroTik-${input.name.trim().slice(0, 14).replace(/\s+/g, '-')}-SIM`,
    routerVersion: '7.16.2 (stable)',
    createdAt: now,
    updatedAt: now,
  };
  writeStoredNetworks([...list, created]);
  return created;
}

export function updateMockNetwork(
  id: string,
  input: NetworkUpdateInput
): SavedNetwork {
  const list = readStoredNetworks();
  const idx = list.findIndex((item) => item.id === id);
  if (idx === -1) {
    throw new Error('Network not found in local mock store.');
  }
  const now = new Date().toISOString();
  const updated: SavedNetwork = {
    ...list[idx],
    name: input.name.trim(),
    host: input.host.trim(),
    port: input.port,
    username: input.username.trim(),
    useTls: Boolean(input.useTls),
    updatedAt: now,
  };
  const next = list.map((item) => (item.id === id ? updated : item));
  writeStoredNetworks(next);
  return updated;
}

export function deleteMockNetwork(id: string): void {
  const list = readStoredNetworks();
  const next = list.filter((item) => item.id !== id);
  writeStoredNetworks(next);
}

export function toggleMockNetworkConnection(id: string): SavedNetwork {
  const list = readStoredNetworks();
  const target = list.find((item) => item.id === id);
  if (!target) {
    throw new Error('Network not found in local mock store.');
  }
  const now = new Date().toISOString();
  const nextStatus = target.lastStatus === 'disconnected' ? 'connected' : 'disconnected';
  const updated: SavedNetwork = {
    ...target,
    lastStatus: nextStatus,
    lastCheckedAt: now,
    lastError:
      nextStatus === 'disconnected'
        ? 'Simulated timeout: connection drop triggered for local preview.'
        : null,
    updatedAt: now,
  };
  writeStoredNetworks(list.map((item) => (item.id === id ? updated : item)));
  return updated;
}

function getTargetNetworkOrThrow(networkId: string): SavedNetwork {
  const list = readStoredNetworks();
  const found = list.find((n) => n.id === networkId);
  if (!found) {
    throw new Error('Network not found.');
  }
  return found;
}

export function getMockMonitoringSnapshot(networkId: string): RouterMonitoringInfo {
  const network = getTargetNetworkOrThrow(networkId);
  const seed = findSeedForNetwork(network);
  const now = new Date();

  if (network.lastStatus === 'disconnected') {
    return {
      networkId: network.id,
      networkName: network.name,
      host: network.host,
      port: network.port,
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
      checkedAt: now.toISOString(),
      errorCode: 'TIMEOUT',
      errorMessage:
        network.lastError ||
        'Simulated router offline state for local UI testing.',
    };
  }

  const elapsed = getElapsedSeconds();
  const stats = computeDynamicSystemStats(seed, now.getTime());
  const activeCount = seed.subscribers.filter((s) => s.status === 'active').length;

  return {
    networkId: network.id,
    networkName: network.name,
    host: network.host,
    port: network.port,
    status: 'connected',
    routerName: network.routerIdentity || seed.network.routerIdentity || network.name,
    routerOsVersion: network.routerVersion || seed.network.routerVersion || '7.16.2 (stable)',
    boardName: seed.boardName,
    architecture: seed.architecture,
    uptime: formatRouterUptime(seed.baseUptimeSeconds + elapsed),
    cpuLoadPercent: stats.cpuLoadPercent,
    cpuCount: stats.cpuCount,
    freeMemoryBytes: stats.freeMemoryBytes,
    totalMemoryBytes: stats.totalMemoryBytes,
    ramUsedPercent: stats.ramUsedPercent,
    totalSubscribers: seed.subscribers.length,
    activeSubscribers: activeCount,
    inactiveSubscribers: seed.subscribers.length - activeCount,
    inactiveSupported: true,
    checkedAt: now.toISOString(),
    errorCode: null,
    errorMessage: null,
  };
}

export function getMockSubscribersData(networkId: string): SubscribersResponse {
  const network = getTargetNetworkOrThrow(networkId);
  const seed = findSeedForNetwork(network);
  const now = new Date();

  if (network.lastStatus === 'disconnected') {
    return {
      networkId: network.id,
      status: 'disconnected',
      totalCount: null,
      activeCount: null,
      inactiveCount: null,
      inactiveSupported: false,
      sourcesDetected: [],
      subscribers: [],
      checkedAt: now.toISOString(),
      errorCode: 'TIMEOUT',
      errorMessage: network.lastError || 'Simulated offline state.',
    };
  }

  const elapsed = getElapsedSeconds();
  const subscribers = seed.subscribers.map((sub) => {
    const active = sub.status === 'active';
    const baseRx = sub.rxBytes ?? 0;
    const baseTx = sub.txBytes ?? 0;
    const rxBytes = active ? baseRx + Math.round((sub.rxRateBps / 8) * elapsed * 0.35) : baseRx;
    const txBytes = active ? baseTx + Math.round((sub.txRateBps / 8) * elapsed * 0.35) : baseTx;

    return {
      id: sub.id,
      name: sub.name,
      ipAddress: sub.ipAddress,
      macAddress: sub.macAddress,
      uptime: active ? formatRouterUptime(sub.baseUptimeSeconds + elapsed) : null,
      rxBytes,
      txBytes,
      totalTrafficBytes: rxBytes + txBytes,
      status: sub.status,
      source: sub.source,
      serviceProfile: sub.serviceProfile,
    };
  });

  const activeCount = subscribers.filter((s) => s.status === 'active').length;
  const sourcesDetected = Array.from(new Set(subscribers.map((s) => s.source)));

  return {
    networkId: network.id,
    status: 'connected',
    totalCount: subscribers.length,
    activeCount,
    inactiveCount: subscribers.length - activeCount,
    inactiveSupported: true,
    sourcesDetected,
    subscribers,
    checkedAt: now.toISOString(),
    errorCode: null,
    errorMessage: null,
  };
}

export function getMockVlansData(networkId: string): VlansResponse {
  const network = getTargetNetworkOrThrow(networkId);
  const seed = findSeedForNetwork(network);
  const now = new Date();

  if (network.lastStatus === 'disconnected') {
    return {
      networkId: network.id,
      status: 'disconnected',
      vlans: [],
      checkedAt: now.toISOString(),
      errorCode: 'TIMEOUT',
      errorMessage: network.lastError || 'Simulated offline state.',
    };
  }

  return {
    networkId: network.id,
    status: 'connected',
    vlans: seed.vlans,
    checkedAt: now.toISOString(),
    errorCode: null,
    errorMessage: null,
  };
}

export function getMockTrafficData(
  networkId: string,
  requestedInterface?: string
): TrafficResponse {
  const network = getTargetNetworkOrThrow(networkId);
  const seed = findSeedForNetwork(network);
  const now = new Date();

  if (network.lastStatus === 'disconnected') {
    return {
      networkId: network.id,
      status: 'disconnected',
      interfaces: [],
      selectedInterface: requestedInterface ?? null,
      currentSample: null,
      history: [],
      hasEnoughHistory: false,
      checkedAt: now.toISOString(),
      errorCode: 'TIMEOUT',
      errorMessage: network.lastError || 'Simulated offline state.',
    };
  }

  const elapsed = getElapsedSeconds();
  const ifaceObj =
    (requestedInterface && seed.interfaces.find((i) => i.name === requestedInterface)) ||
    seed.interfaces[0];

  const history = ensureTrafficHistory(
    network.id,
    ifaceObj.name,
    ifaceObj.rxBaseMbps,
    ifaceObj.txBaseMbps
  );

  const { rxBitsPerSecond, txBitsPerSecond } = computeInterfaceBitrates(
    ifaceObj.rxBaseMbps,
    ifaceObj.txBaseMbps,
    now.getTime()
  );

  const currentSample: TrafficSample = {
    timestamp: now.toISOString(),
    label: formatTimeLabel(now),
    interfaceName: ifaceObj.name,
    rxBitsPerSecond,
    txBitsPerSecond,
  };

  const lastEntry = history[history.length - 1];
  if (!lastEntry || now.getTime() - new Date(lastEntry.timestamp).getTime() >= 4000) {
    history.push(currentSample);
    if (history.length > 30) {
      history.shift();
    }
  }

  return {
    networkId: network.id,
    status: 'connected',
    interfaces: seed.interfaces.map((iface) => ({
      name: iface.name,
      type: iface.type,
      running: iface.running,
      disabled: iface.disabled,
      rxBytes: Math.round(iface.rxBaseMbps * 125_000 * (3600 + elapsed)),
      txBytes: Math.round(iface.txBaseMbps * 125_000 * (3600 + elapsed)),
    })),
    selectedInterface: ifaceObj.name,
    currentSample,
    history: [...history],
    hasEnoughHistory: history.length >= 2,
    checkedAt: now.toISOString(),
    errorCode: null,
    errorMessage: null,
  };
}
