import { fetchNetworkMonitoring } from './monitoringService';
import { triggerTelegramNotificationHaptic } from './telegramService';
import type { ConnectionAlert } from '../types/notification';
import type { ConnectionStatus, SavedNetwork } from '../types/network';

export type NotificationListener = (alert: ConnectionAlert) => void;
export type StatusChangeListener = (
  networkId: string,
  status: 'connected' | 'disconnected'
) => void;

const DEFAULT_POLL_INTERVAL_MS = 20_000;

export class NotificationService {
  private networks: SavedNetwork[] = [];
  private lastKnownStatus = new Map<string, ConnectionStatus>();
  private listeners = new Set<NotificationListener>();
  private statusListeners = new Set<StatusChangeListener>();
  private timerId: number | null = null;
  private pollIntervalMs = DEFAULT_POLL_INTERVAL_MS;
  private enabled = true;
  private pollingInFlight = false;

  public start(
    networks: SavedNetwork[],
    options?: { intervalMs?: number }
  ): void {
    if (options?.intervalMs && options.intervalMs >= 5000) {
      this.pollIntervalMs = options.intervalMs;
    }
    this.updateNetworks(networks);
    this.ensureTimer();
  }

  public updateNetworks(networks: SavedNetwork[]): void {
    this.networks = networks;
    const activeIds = new Set(networks.map((n) => n.id));

    for (const key of this.lastKnownStatus.keys()) {
      if (!activeIds.has(key)) {
        this.lastKnownStatus.delete(key);
      }
    }

    for (const net of networks) {
      if (!this.lastKnownStatus.has(net.id)) {
        this.lastKnownStatus.set(net.id, net.lastStatus);
      }
    }

    this.ensureTimer();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearTimer();
    } else {
      this.ensureTimer();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public stop(): void {
    this.clearTimer();
  }

  public subscribe(listener: NotificationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeStatusChanges(listener: StatusChangeListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  public async pollOnce(): Promise<void> {
    if (!this.enabled || this.pollingInFlight || this.networks.length === 0) {
      return;
    }

    this.pollingInFlight = true;
    try {
      await Promise.all(
        this.networks.map((network) => this.checkNetwork(network))
      );
    } finally {
      this.pollingInFlight = false;
    }
  }

  private async checkNetwork(network: SavedNetwork): Promise<void> {
    const previousStatus = this.lastKnownStatus.get(network.id) ?? network.lastStatus;

    try {
      const snapshot = await fetchNetworkMonitoring(network.id);
      const nextStatus = snapshot.status;
      this.lastKnownStatus.set(network.id, nextStatus);

      if (previousStatus !== nextStatus) {
        for (const cb of this.statusListeners) {
          cb(network.id, nextStatus);
        }
      }

      if (previousStatus === 'connected' && nextStatus === 'disconnected') {
        const hapticTriggered = triggerTelegramNotificationHaptic('error');
        this.emitAlert({
          id: `drop-${network.id}-${Date.now()}`,
          networkId: network.id,
          networkName: network.name,
          host: network.host,
          port: network.port,
          kind: 'connection_drop',
          errorCode: snapshot.errorCode ?? null,
          errorMessage: snapshot.errorMessage ?? null,
          detectedAt: snapshot.checkedAt,
          hapticTriggered,
        });
      } else if (previousStatus === 'disconnected' && nextStatus === 'connected') {
        const hapticTriggered = triggerTelegramNotificationHaptic('success');
        this.emitAlert({
          id: `recover-${network.id}-${Date.now()}`,
          networkId: network.id,
          networkName: network.name,
          host: network.host,
          port: network.port,
          kind: 'recovered',
          errorCode: null,
          errorMessage: null,
          detectedAt: snapshot.checkedAt,
          hapticTriggered,
        });
      }
    } catch {
      // Backend unavailable or transient network error; do not fabricate a router state
    }
  }

  private emitAlert(alert: ConnectionAlert): void {
    for (const listener of this.listeners) {
      listener(alert);
    }
  }

  private ensureTimer(): void {
    if (!this.enabled || this.networks.length === 0) {
      this.clearTimer();
      return;
    }
    if (this.timerId !== null || typeof window === 'undefined') {
      return;
    }
    this.timerId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void this.pollOnce();
    }, this.pollIntervalMs);
  }

  private clearTimer(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}

export const notificationService = new NotificationService();
