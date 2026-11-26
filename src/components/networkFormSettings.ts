import type { SavedNetwork } from '../types/network';

export interface NetworkFormSettings {
  port: string;
  useTls: boolean;
}

export function getNetworkFormSettings(
  network?: Pick<SavedNetwork, 'port' | 'useTls'> | null
): NetworkFormSettings {
  if (!network) {
    return { port: '8729', useTls: true };
  }
  return {
    port: String(network.port),
    useTls: Boolean(network.useTls),
  };
}

export function getPortForTlsChange(currentPort: string, useTls: boolean): string {
  if (useTls && currentPort === '8728') return '8729';
  if (!useTls && currentPort === '8729') return '8728';
  return currentPort;
}
