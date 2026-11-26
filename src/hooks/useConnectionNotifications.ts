import { useCallback, useEffect, useState } from 'react';
import { notificationService } from '../services/notificationService';
import type { SavedNetwork } from '../types/network';
import type { ConnectionAlert } from '../types/notification';

const ALERTS_ENABLED_KEY = 'netmind_drop_alerts_enabled';
const LEGACY_ALERTS_ENABLED_KEY = 'snm_drop_alerts_enabled';

function readMigratedAlertsPreference(): string | null {
  try {
    const current = localStorage.getItem(ALERTS_ENABLED_KEY);
    if (current !== null) {
      return current;
    }
    const legacy = localStorage.getItem(LEGACY_ALERTS_ENABLED_KEY);
    if (legacy !== null) {
      localStorage.setItem(ALERTS_ENABLED_KEY, legacy);
      return legacy;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function useConnectionNotifications(
  networks: SavedNetwork[],
  onStatusChanged?: () => void
) {
  const [alerts, setAlerts] = useState<ConnectionAlert[]>([]);
  const [alertsEnabled, setAlertsEnabledState] = useState<boolean>(() => {
    const saved = readMigratedAlertsPreference();
    return saved !== 'false';
  });

  useEffect(() => {
    notificationService.setEnabled(alertsEnabled);
    try {
      localStorage.setItem(ALERTS_ENABLED_KEY, String(alertsEnabled));
    } catch {
      // Ignore storage quota or restricted WebView errors
    }
    if (!alertsEnabled) {
      setAlerts([]);
    }
  }, [alertsEnabled]);

  useEffect(() => {
    notificationService.start(networks, { intervalMs: 8_000 });
  }, [networks]);

  useEffect(() => {
    const unsubAlerts = notificationService.subscribe((alert) => {
      setAlerts((prev) => {
        const filtered = prev.filter((item) => item.networkId !== alert.networkId);
        return [alert, ...filtered].slice(0, 5);
      });
    });

    const unsubStatus = notificationService.subscribeStatusChanges(() => {
      onStatusChanged?.();
    });

    return () => {
      unsubAlerts();
      unsubStatus();
      notificationService.stop();
    };
  }, [onStatusChanged]);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toggleAlertsEnabled = useCallback(() => {
    setAlertsEnabledState((prev) => !prev);
  }, []);

  return {
    alerts,
    alertsEnabled,
    dismissAlert,
    toggleAlertsEnabled,
  };
}
