/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect } from 'react';
import { AppShell } from './components/AppShell';
import { AppProvider, useAppContext } from './context/AppContext';
import { useConnectionNotifications } from './hooks/useConnectionNotifications';
import { useNetworks } from './hooks/useNetworks';
import { AssistantPage } from './pages/AssistantPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { MyNetworksPage } from './pages/MyNetworksPage';

function NetMindAIView() {
  const { activeSection } = useAppContext();
  const {
    networks,
    loading,
    errorCode,
    errorMessage,
    reload,
    addNetwork,
    editNetwork,
    removeNetwork,
    restoreSamples,
    toggleSimulatedStatus,
  } = useNetworks();

  const handleStatusChanged = useCallback(() => {
    void reload({ silent: true });
  }, [reload]);

  const { alerts, alertsEnabled, dismissAlert, toggleAlertsEnabled } =
    useConnectionNotifications(networks, handleStatusChanged);

  useEffect(() => {
    if (activeSection === 'networks') {
      void reload({ silent: true });
    }
  }, [activeSection, reload]);

  return (
    <AppShell
      networks={networks}
      alerts={alerts}
      alertsEnabled={alertsEnabled}
      onDismissAlert={dismissAlert}
      onToggleAlerts={toggleAlertsEnabled}
    >
      {activeSection === 'networks' ? (
        <MyNetworksPage
          networks={networks}
          loading={loading}
          errorCode={errorCode}
          errorMessage={errorMessage}
          onReload={reload}
          onAdd={addNetwork}
          onEdit={editNetwork}
          onDelete={removeNetwork}
          onRestoreSamples={restoreSamples}
          onToggleSimulatedStatus={toggleSimulatedStatus}
        />
      ) : null}

      {activeSection === 'monitoring' ? (
        <MonitoringPage
          networks={networks}
          onToggleSimulatedStatus={toggleSimulatedStatus}
        />
      ) : null}

      {activeSection === 'assistant' ? <AssistantPage networks={networks} /> : null}
    </AppShell>
  );
}

export default function App() {
  return (
    <AppProvider>
      <NetMindAIView />
    </AppProvider>
  );
}
