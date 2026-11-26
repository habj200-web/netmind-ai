export interface RouterMonitoringInfo {
  networkId: string;
  networkName: string;
  host: string;
  port: number;
  status: 'connected' | 'disconnected';
  routerName: string | null;
  routerOsVersion: string | null;
  boardName: string | null;
  architecture: string | null;
  uptime: string | null;
  cpuLoadPercent: number | null;
  cpuCount: number | null;
  freeMemoryBytes: number | null;
  totalMemoryBytes: number | null;
  ramUsedPercent: number | null;
  totalSubscribers: number | null;
  activeSubscribers: number | null;
  inactiveSubscribers: number | null;
  inactiveSupported: boolean;
  checkedAt: string;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export type SubscriberSource = 'hotspot' | 'ppp' | 'dhcp';

export interface SubscriberRecord {
  id: string;
  name: string;
  ipAddress: string | null;
  macAddress: string | null;
  uptime: string | null;
  rxBytes: number | null;
  txBytes: number | null;
  totalTrafficBytes: number | null;
  status: 'active' | 'inactive';
  source: SubscriberSource;
  serviceProfile: string | null;
}

export interface SubscribersResponse {
  networkId: string;
  status: 'connected' | 'disconnected';
  totalCount: number | null;
  activeCount: number | null;
  inactiveCount: number | null;
  inactiveSupported: boolean;
  sourcesDetected: SubscriberSource[];
  subscribers: SubscriberRecord[];
  checkedAt: string;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export interface VlanRecord {
  id: string;
  name: string;
  vlanId: number | null;
  interfaceName: string | null;
  mtu: number | null;
  running: boolean | null;
  disabled: boolean | null;
  comment: string | null;
}

export interface VlansResponse {
  networkId: string;
  status: 'connected' | 'disconnected';
  vlans: VlanRecord[];
  checkedAt: string;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export interface InterfaceSummary {
  name: string;
  type: string | null;
  running: boolean;
  disabled: boolean;
  rxBytes: number | null;
  txBytes: number | null;
}

export interface TrafficSample {
  timestamp: string;
  label: string;
  interfaceName: string;
  rxBitsPerSecond: number;
  txBitsPerSecond: number;
}

export interface TrafficResponse {
  networkId: string;
  status: 'connected' | 'disconnected';
  interfaces: InterfaceSummary[];
  selectedInterface: string | null;
  currentSample: TrafficSample | null;
  history: TrafficSample[];
  hasEnoughHistory: boolean;
  checkedAt: string;
  errorCode?: string | null;
  errorMessage?: string | null;
}
