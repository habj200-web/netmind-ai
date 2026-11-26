import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { ApiRequestError } from '../services/apiClient';
import {
  createNetwork,
  deleteNetwork,
  fetchNetworks,
  restoreSampleNetworks,
  toggleNetworkSimulationState,
  updateNetwork,
} from '../services/networkService';
import type { NetworkFormInput, NetworkUpdateInput, SavedNetwork } from '../types/network';

export function useNetworks() {
  const { selectedNetworkId, setSelectedNetworkId } = useAppContext();
  const [networks, setNetworks] = useState<SavedNetwork[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedIdRef = useRef<string | null>(selectedNetworkId);
  selectedIdRef.current = selectedNetworkId;
  const networksRef = useRef<SavedNetwork[]>(networks);
  networksRef.current = networks;

  const loadNetworks = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) {
        setLoading(true);
      }
      setErrorCode(null);
      setErrorMessage(null);
      try {
        const list = await fetchNetworks();
        setNetworks(list);
        const currentSelected = selectedIdRef.current;
        if (currentSelected && !list.some((n) => n.id === currentSelected)) {
          setSelectedNetworkId(list[0]?.id ?? null);
        } else if (!currentSelected && list.length > 0) {
          setSelectedNetworkId(list[0].id);
        }
      } catch (err) {
        if (err instanceof ApiRequestError) {
          setErrorCode(err.errorCode);
          setErrorMessage(err.message);
        } else {
          setErrorCode('GENERIC');
          setErrorMessage('Failed to load networks.');
        }
      } finally {
        if (!opts?.silent) {
          setLoading(false);
        }
      }
    },
    [setSelectedNetworkId]
  );

  useEffect(() => {
    void loadNetworks();
  }, [loadNetworks]);

  const addNetwork = useCallback(
    async (input: NetworkFormInput): Promise<SavedNetwork> => {
      const created = await createNetwork(input);
      setNetworks((prev) => [...prev, created]);
      setSelectedNetworkId(created.id);
      return created;
    },
    [setSelectedNetworkId]
  );

  const editNetwork = useCallback(
    async (
      id: string,
      input: NetworkUpdateInput
    ): Promise<SavedNetwork> => {
      const updated = await updateNetwork(id, input);
      setNetworks((prev) => prev.map((item) => (item.id === id ? updated : item)));
      return updated;
    },
    []
  );

  const removeNetwork = useCallback(
    async (id: string): Promise<void> => {
      await deleteNetwork(id);
      const remaining = networksRef.current.filter((item) => item.id !== id);
      setNetworks((prev) => prev.filter((item) => item.id !== id));
      if (selectedIdRef.current === id) {
        setSelectedNetworkId(remaining[0]?.id ?? null);
      }
    },
    [setSelectedNetworkId]
  );

  const restoreSamples = useCallback(async (): Promise<SavedNetwork[]> => {
    setLoading(true);
    try {
      const list = await restoreSampleNetworks();
      setNetworks(list);
      setSelectedNetworkId(list[0]?.id ?? null);
      return list;
    } finally {
      setLoading(false);
    }
  }, [setSelectedNetworkId]);

  const toggleSimulatedStatus = useCallback(async (id: string): Promise<SavedNetwork> => {
    const updated = await toggleNetworkSimulationState(id);
    setNetworks((prev) => prev.map((item) => (item.id === id ? updated : item)));
    return updated;
  }, []);

  return {
    networks,
    loading,
    errorCode,
    errorMessage,
    reload: loadNetworks,
    addNetwork,
    editNetwork,
    removeNetwork,
    restoreSamples,
    toggleSimulatedStatus,
  };
}
