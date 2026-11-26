import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '../services/apiClient';
import { fetchNetworkMonitoring } from '../services/monitoringService';
import { fetchNetworkSubscribers } from '../services/subscriberService';
import { fetchNetworkTraffic } from '../services/trafficService';
import { fetchNetworkVlans } from '../services/vlanService';
import type {
  RouterMonitoringInfo,
  SubscribersResponse,
  TrafficResponse,
  VlansResponse,
} from '../types/monitoring';

export function useMonitoringData(networkId: string | null) {
  const [monitoring, setMonitoring] = useState<RouterMonitoringInfo | null>(null);
  const [subscribers, setSubscribers] = useState<SubscribersResponse | null>(null);
  const [vlans, setVlans] = useState<VlansResponse | null>(null);
  const [traffic, setTraffic] = useState<TrafficResponse | null>(null);
  const [selectedInterface, setSelectedInterface] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [backendErrorCode, setBackendErrorCode] = useState<string | null>(null);
  const [backendErrorMessage, setBackendErrorMessage] = useState<string | null>(null);

  const selectedInterfaceRef = useRef<string | undefined>(undefined);
  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadAll = useCallback(
    async (opts?: { silent?: boolean; iface?: string }) => {
      const seq = ++requestSeqRef.current;
      if (!networkId) {
        setMonitoring(null);
        setSubscribers(null);
        setVlans(null);
        setTraffic(null);
        return;
      }

      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setBackendErrorCode(null);
      setBackendErrorMessage(null);

      try {
        const ifaceToUse = opts?.iface ?? selectedInterfaceRef.current;
        const [monRes, subRes, vlanRes, trafRes] = await Promise.all([
          fetchNetworkMonitoring(networkId),
          fetchNetworkSubscribers(networkId),
          fetchNetworkVlans(networkId),
          fetchNetworkTraffic(networkId, ifaceToUse),
        ]);
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setMonitoring(monRes);
        setSubscribers(subRes);
        setVlans(vlanRes);
        setTraffic(trafRes);
        if (!ifaceToUse && trafRes.selectedInterface) {
          selectedInterfaceRef.current = trafRes.selectedInterface;
          setSelectedInterface(trafRes.selectedInterface);
        }
      } catch (err) {
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        if (err instanceof ApiRequestError) {
          setBackendErrorCode(err.errorCode);
          setBackendErrorMessage(err.message);
        } else {
          setBackendErrorCode('GENERIC');
          setBackendErrorMessage('Failed to load simulated monitoring data.');
        }
      } finally {
        if (isMountedRef.current && seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [networkId]
  );

  useEffect(() => {
    requestSeqRef.current += 1;
    selectedInterfaceRef.current = undefined;
    setSelectedInterface(undefined);
    setMonitoring(null);
    setSubscribers(null);
    setVlans(null);
    setTraffic(null);
  }, [networkId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!networkId) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void loadAll({ silent: true });
    }, 6000);
    return () => window.clearInterval(timer);
  }, [networkId, loadAll]);

  const changeTrafficInterface = useCallback(
    async (iface: string) => {
      selectedInterfaceRef.current = iface;
      setSelectedInterface(iface);
      if (!networkId) return;
      const seq = ++requestSeqRef.current;
      setRefreshing(true);
      try {
        const trafRes = await fetchNetworkTraffic(networkId, iface);
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setTraffic(trafRes);
      } catch (err) {
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        if (err instanceof ApiRequestError) {
          setBackendErrorCode(err.errorCode);
          setBackendErrorMessage(err.message);
        }
      } finally {
        if (isMountedRef.current && seq === requestSeqRef.current) {
          setRefreshing(false);
        }
      }
    },
    [networkId]
  );

  const refresh = useCallback(() => loadAll({ silent: false }), [loadAll]);

  return {
    monitoring,
    subscribers,
    vlans,
    traffic,
    selectedInterface,
    loading,
    refreshing,
    backendErrorCode,
    backendErrorMessage,
    refresh,
    changeTrafficInterface,
  };
}
