import type { PublicNetworkRecord } from './storage.ts';

export const DEMO_NETWORK_ID = 'demo-mikrotik-core';

interface DemoTrafficSample {
  timestamp: string;
  label: string;
  interfaceName: string;
  rxBitsPerSecond: number;
  txBitsPerSecond: number;
}

interface DemoSubscriberSeed {
  id: string;
  name: string;
  ipAddress: string;
  macAddress: string;
  baseUptimeSeconds: number;
  baseRxBytes: number;
  baseTxBytes: number;
  status: 'active' | 'inactive';
  source: 'hotspot' | 'ppp';
  serviceProfile: string;
  rxRateBps: number;
  txRateBps: number;
}

const SIMULATOR_STARTED_AT = Date.now();
const BASE_ROUTER_UPTIME_SECONDS = 4 * 86400 + 12 * 3600 + 18 * 60 + 32;

const DEMO_SUBSCRIBERS_SEED: DemoSubscriberSeed[] = [
  {
    id: 'demo-sub-1',
    name: 'ahmad_fiber_01',
    ipAddress: '10.254.10.14',
    macAddress: 'D4:CA:6D:11:4A:02',
    baseUptimeSeconds: 18420,
    baseRxBytes: 4_820_400_120,
    baseTxBytes: 612_880_410,
    status: 'active',
    source: 'ppp',
    serviceProfile: 'pppoe-20M',
    rxRateBps: 8_400_000,
    txRateBps: 1_900_000,
  },
  {
    id: 'demo-sub-2',
    name: 'sultan_office_vip',
    ipAddress: '10.254.10.22',
    macAddress: '48:A9:8A:32:7C:19',
    baseUptimeSeconds: 92410,
    baseRxBytes: 12_940_120_880,
    baseTxBytes: 2_310_450_100,
    status: 'active',
    source: 'ppp',
    serviceProfile: 'pppoe-50M',
    rxRateBps: 16_200_000,
    txRateBps: 4_100_000,
  },
  {
    id: 'demo-sub-3',
    name: 'khalid_hs_104',
    ipAddress: '172.16.50.104',
    macAddress: '7C:2E:BD:89:12:F4',
    baseUptimeSeconds: 5120,
    baseRxBytes: 1_450_220_000,
    baseTxBytes: 198_400_320,
    status: 'active',
    source: 'hotspot',
    serviceProfile: 'hotspot-10M',
    rxRateBps: 3_600_000,
    txRateBps: 740_000,
  },
  {
    id: 'demo-sub-4',
    name: 'noor_home_18',
    ipAddress: '10.254.10.35',
    macAddress: 'B8:69:F4:44:0B:91',
    baseUptimeSeconds: 31200,
    baseRxBytes: 3_110_800_400,
    baseTxBytes: 410_200_120,
    status: 'active',
    source: 'ppp',
    serviceProfile: 'pppoe-15M',
    rxRateBps: 5_100_000,
    txRateBps: 1_150_000,
  },
  {
    id: 'demo-sub-5',
    name: 'omar_cafe_guest',
    ipAddress: '172.16.50.118',
    macAddress: '00:0C:42:55:A9:21',
    baseUptimeSeconds: 2740,
    baseRxBytes: 890_120_000,
    baseTxBytes: 94_210_000,
    status: 'active',
    source: 'hotspot',
    serviceProfile: 'hotspot-8M',
    rxRateBps: 2_300_000,
    txRateBps: 420_000,
  },
  {
    id: 'demo-sub-6',
    name: 'tariq_studio_07',
    ipAddress: '10.254.10.41',
    macAddress: '2C:C8:1B:77:E2:08',
    baseUptimeSeconds: 64200,
    baseRxBytes: 7_420_650_900,
    baseTxBytes: 1_840_300_500,
    status: 'active',
    source: 'ppp',
    serviceProfile: 'pppoe-25M',
    rxRateBps: 6_800_000,
    txRateBps: 2_400_000,
  },
  {
    id: 'demo-sub-7',
    name: 'yasmin_hs_121',
    ipAddress: '172.16.50.121',
    macAddress: 'A4:5E:60:C1:3D:88',
    baseUptimeSeconds: 980,
    baseRxBytes: 412_300_000,
    baseTxBytes: 48_900_000,
    status: 'active',
    source: 'hotspot',
    serviceProfile: 'hotspot-10M',
    rxRateBps: 1_900_000,
    txRateBps: 310_000,
  },
  {
    id: 'demo-sub-8',
    name: 'rami_store_03',
    ipAddress: '10.254.10.58',
    macAddress: 'CC:2D:E0:9A:14:70',
    baseUptimeSeconds: 0,
    baseRxBytes: 0,
    baseTxBytes: 0,
    status: 'inactive',
    source: 'ppp',
    serviceProfile: 'pppoe-15M',
    rxRateBps: 0,
    txRateBps: 0,
  },
  {
    id: 'demo-sub-9',
    name: 'faisal_hs_130',
    ipAddress: '172.16.50.130',
    macAddress: '64:D1:54:08:B2:4C',
    baseUptimeSeconds: 0,
    baseRxBytes: 220_100_000,
    baseTxBytes: 18_400_000,
    status: 'inactive',
    source: 'hotspot',
    serviceProfile: 'hotspot-8M',
    rxRateBps: 0,
    txRateBps: 0,
  },
  {
    id: 'demo-sub-10',
    name: 'layla_clinic_09',
    ipAddress: '10.254.10.64',
    macAddress: 'DC:2C:6E:50:19:A3',
    baseUptimeSeconds: 41900,
    baseRxBytes: 5_210_900_000,
    baseTxBytes: 980_400_000,
    status: 'active',
    source: 'ppp',
    serviceProfile: 'pppoe-20M',
    rxRateBps: 4_500_000,
    txRateBps: 1_100_000,
  },
];

const DEMO_INTERFACE_BASES = [
  { name: 'ether1-WAN', type: 'ether', running: true, disabled: false, rxBaseMbps: 48, txBaseMbps: 14 },
  { name: 'bridge-LAN', type: 'bridge', running: true, disabled: false, rxBaseMbps: 14, txBaseMbps: 46 },
  { name: 'sfp-sfpplus1', type: 'ether', running: true, disabled: false, rxBaseMbps: 32, txBaseMbps: 9 },
  { name: 'wlan-Hotspot', type: 'wlan', running: true, disabled: false, rxBaseMbps: 8.5, txBaseMbps: 2.1 },
];

const demoTrafficHistoryByInterface = new Map<string, DemoTrafficSample[]>();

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

function getElapsedSeconds(): number {
  return Math.max(0, Math.floor((Date.now() - SIMULATOR_STARTED_AT) / 1000));
}

function computeDynamicMetrics(nowMs: number) {
  const t = nowMs / 1000;
  const cpuLoad = Math.round(28 + Math.sin(t * 0.23) * 11 + Math.cos(t * 0.67) * 5);
  const clampedCpu = Math.min(82, Math.max(12, cpuLoad));

  const totalMemoryBytes = 4 * 1024 * 1024 * 1024;
  const ramPercent = Number((37.4 + Math.sin(t * 0.09) * 3.1).toFixed(1));
  const usedMemoryBytes = Math.round((ramPercent / 100) * totalMemoryBytes);
  const freeMemoryBytes = totalMemoryBytes - usedMemoryBytes;

  return {
    cpuLoadPercent: clampedCpu,
    cpuCount: 4,
    totalMemoryBytes,
    freeMemoryBytes,
    ramUsedPercent: ramPercent,
  };
}

function computeInterfaceBitrates(ifaceName: string, timestampMs: number) {
  const base =
    DEMO_INTERFACE_BASES.find((i) => i.name === ifaceName) ?? DEMO_INTERFACE_BASES[0];
  const t = timestampMs / 1000;
  const rxWave = 1 + Math.sin(t * 0.18 + base.rxBaseMbps) * 0.22 + Math.cos(t * 0.51) * 0.08;
  const txWave = 1 + Math.cos(t * 0.16 + base.txBaseMbps) * 0.2 + Math.sin(t * 0.43) * 0.07;

  return {
    rxBitsPerSecond: Math.max(250_000, Math.round(base.rxBaseMbps * 1_000_000 * rxWave)),
    txBitsPerSecond: Math.max(120_000, Math.round(base.txBaseMbps * 1_000_000 * txWave)),
  };
}

function formatTimeLabel(date: Date): string {
  return date.toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function ensureDemoTrafficHistory(ifaceName: string): DemoTrafficSample[] {
  let history = demoTrafficHistoryByInterface.get(ifaceName);
  const nowMs = Date.now();

  if (!history) {
    history = [];
    for (let i = 10; i >= 1; i--) {
      const pointMs = nowMs - i * 15_000;
      const pointDate = new Date(pointMs);
      const { rxBitsPerSecond, txBitsPerSecond } = computeInterfaceBitrates(ifaceName, pointMs);
      history.push({
        timestamp: pointDate.toISOString(),
        label: formatTimeLabel(pointDate),
        interfaceName: ifaceName,
        rxBitsPerSecond,
        txBitsPerSecond,
      });
    }
    demoTrafficHistoryByInterface.set(ifaceName, history);
  }

  return history;
}

export function isDemoNetworkId(id: string): boolean {
  return id === DEMO_NETWORK_ID;
}

export function getDemoNetworks(): PublicNetworkRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: DEMO_NETWORK_ID,
      name: 'Sultan Core Lab (DEMO)',
      host: '10.254.0.1',
      port: 8728,
      username: 'demo_readonly',
      useTls: false,
      lastStatus: 'connected',
      lastCheckedAt: now,
      lastError: null,
      routerIdentity: 'MikroTik-CCR2004-DEMO',
      routerVersion: '7.16.2 (stable)',
      createdAt: new Date(SIMULATOR_STARTED_AT).toISOString(),
      updatedAt: now,
    },
  ];
}

export function getDemoMonitoringSnapshot() {
  const now = new Date();
  const elapsed = getElapsedSeconds();
  const metrics = computeDynamicMetrics(now.getTime());
  const activeCount = DEMO_SUBSCRIBERS_SEED.filter((s) => s.status === 'active').length;
  const inactiveCount = DEMO_SUBSCRIBERS_SEED.length - activeCount;

  return {
    networkId: DEMO_NETWORK_ID,
    networkName: 'Sultan Core Lab (DEMO)',
    host: '10.254.0.1',
    port: 8728,
    status: 'connected' as const,
    routerName: 'MikroTik-CCR2004-DEMO',
    routerOsVersion: '7.16.2 (stable)',
    boardName: 'CCR2004-16G-2S+',
    architecture: 'arm64',
    uptime: formatRouterUptime(BASE_ROUTER_UPTIME_SECONDS + elapsed),
    cpuLoadPercent: metrics.cpuLoadPercent,
    cpuCount: metrics.cpuCount,
    freeMemoryBytes: metrics.freeMemoryBytes,
    totalMemoryBytes: metrics.totalMemoryBytes,
    ramUsedPercent: metrics.ramUsedPercent,
    totalSubscribers: DEMO_SUBSCRIBERS_SEED.length,
    activeSubscribers: activeCount,
    inactiveSubscribers: inactiveCount,
    inactiveSupported: true,
    checkedAt: now.toISOString(),
    errorCode: null,
    errorMessage: null,
  };
}

export function getDemoSubscribersData() {
  const now = new Date();
  const elapsed = getElapsedSeconds();

  const subscribers = DEMO_SUBSCRIBERS_SEED.map((seed) => {
    const active = seed.status === 'active';
    const rxBytes = active
      ? seed.baseRxBytes + Math.round((seed.rxRateBps / 8) * elapsed * 0.35)
      : seed.baseRxBytes;
    const txBytes = active
      ? seed.baseTxBytes + Math.round((seed.txRateBps / 8) * elapsed * 0.35)
      : seed.baseTxBytes;

    return {
      id: seed.id,
      name: seed.name,
      ipAddress: seed.ipAddress,
      macAddress: seed.macAddress,
      uptime: active ? formatRouterUptime(seed.baseUptimeSeconds + elapsed) : null,
      rxBytes,
      txBytes,
      totalTrafficBytes: rxBytes + txBytes,
      status: seed.status,
      source: seed.source,
      serviceProfile: seed.serviceProfile,
    };
  });

  const activeCount = subscribers.filter((s) => s.status === 'active').length;

  return {
    networkId: DEMO_NETWORK_ID,
    status: 'connected' as const,
    totalCount: subscribers.length,
    activeCount,
    inactiveCount: subscribers.length - activeCount,
    inactiveSupported: true,
    sourcesDetected: ['ppp', 'hotspot'] as Array<'ppp' | 'hotspot'>,
    subscribers,
    checkedAt: now.toISOString(),
    errorCode: null,
    errorMessage: null,
  };
}

export function getDemoVlansData() {
  return {
    networkId: DEMO_NETWORK_ID,
    status: 'connected' as const,
    vlans: [
      {
        id: 'demo-vlan-10',
        name: 'vlan10-pppoe-subscribers',
        vlanId: 10,
        interfaceName: 'bridge-LAN',
        mtu: 1500,
        running: true,
        disabled: false,
        comment: 'Simulated PPPoE Subscribers VLAN',
      },
      {
        id: 'demo-vlan-20',
        name: 'vlan20-hotspot-clients',
        vlanId: 20,
        interfaceName: 'bridge-LAN',
        mtu: 1500,
        running: true,
        disabled: false,
        comment: 'Simulated Hotspot Clients VLAN',
      },
      {
        id: 'demo-vlan-30',
        name: 'vlan30-management',
        vlanId: 30,
        interfaceName: 'sfp-sfpplus1',
        mtu: 1500,
        running: true,
        disabled: false,
        comment: 'Simulated Management VLAN',
      },
      {
        id: 'demo-vlan-99',
        name: 'vlan99-backup-link',
        vlanId: 99,
        interfaceName: 'ether1-WAN',
        mtu: 1480,
        running: false,
        disabled: true,
        comment: 'Simulated Standby Backup VLAN',
      },
    ],
    checkedAt: new Date().toISOString(),
    errorCode: null,
    errorMessage: null,
  };
}

export function getDemoTrafficData(requestedInterface?: string) {
  const now = new Date();
  const elapsed = getElapsedSeconds();
  const selectedInterface =
    requestedInterface && DEMO_INTERFACE_BASES.some((i) => i.name === requestedInterface)
      ? requestedInterface
      : DEMO_INTERFACE_BASES[0].name;

  const history = ensureDemoTrafficHistory(selectedInterface);
  const { rxBitsPerSecond, txBitsPerSecond } = computeInterfaceBitrates(
    selectedInterface,
    now.getTime()
  );

  const currentSample: DemoTrafficSample = {
    timestamp: now.toISOString(),
    label: formatTimeLabel(now),
    interfaceName: selectedInterface,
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

  const interfaces = DEMO_INTERFACE_BASES.map((iface) => ({
    name: iface.name,
    type: iface.type,
    running: iface.running,
    disabled: iface.disabled,
    rxBytes: Math.round(iface.rxBaseMbps * 125_000 * (3600 + elapsed)),
    txBytes: Math.round(iface.txBaseMbps * 125_000 * (3600 + elapsed)),
  }));

  return {
    networkId: DEMO_NETWORK_ID,
    status: 'connected' as const,
    interfaces,
    selectedInterface,
    currentSample,
    history: [...history],
    hasEnoughHistory: history.length >= 2,
    checkedAt: now.toISOString(),
    errorCode: null,
    errorMessage: null,
  };
}
