import { getMockVlansData } from '../mock/mockSimulator';
import type { VlanRecord, VlansResponse } from '../types/monitoring';
import {
  ApiRequestError,
  requestJson,
  simulateLatency,
  type ApiRequestOptions,
} from './apiClient';

type ApiRequester = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

export function createVlanService(
  mode: 'mock' | 'real',
  request: ApiRequester = requestJson
): (networkId: string) => Promise<VlansResponse> {
  return async (networkId) => {
    if (mode === 'real') {
      const response: unknown = await request(
        `/api/networks/${encodeURIComponent(networkId)}/vlans`
      );
      if (
        !isRecord(response) ||
        typeof response.networkId !== 'string' ||
        !isStatus(response.status) ||
        !Array.isArray(response.vlans) ||
        !response.vlans.every(isVlanRecord) ||
        typeof response.checkedAt !== 'string' ||
        (response.errorCode !== undefined && !nullableString(response.errorCode)) ||
        (response.errorMessage !== undefined && !nullableString(response.errorMessage))
      ) {
        throw invalidTelemetryResponse();
      }
      return {
        networkId: response.networkId,
        status: response.status,
        vlans: response.vlans,
        checkedAt: response.checkedAt,
        ...(response.errorCode !== undefined ? { errorCode: response.errorCode } : {}),
        ...(response.errorMessage !== undefined
          ? { errorMessage: response.errorMessage }
          : {}),
      };
    }

    await simulateLatency(100);
    try {
      return getMockVlansData(networkId);
    } catch (err) {
      throw new ApiRequestError(
        err instanceof Error ? err.message : 'Network not found.',
        404,
        'NOT_FOUND'
      );
    }
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStatus(value: unknown): value is VlansResponse['status'] {
  return value === 'connected' || value === 'disconnected';
}

function isVlanRecord(value: unknown): value is VlanRecord {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    nullableNumber(value.vlanId) &&
    nullableString(value.interfaceName) &&
    nullableNumber(value.mtu) &&
    nullableBoolean(value.running) &&
    nullableBoolean(value.disabled) &&
    nullableString(value.comment)
  );
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function nullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function nullableBoolean(value: unknown): value is boolean | null {
  return value === null || typeof value === 'boolean';
}

function invalidTelemetryResponse(): ApiRequestError {
  return new ApiRequestError(
    'The API returned an invalid VLAN response.',
    502,
    'INVALID_API_RESPONSE'
  );
}

const appMode = import.meta.env?.VITE_APP_MODE === 'real' ? 'real' : 'mock';
const fetchVlans = createVlanService(appMode);

export function fetchNetworkVlans(networkId: string): Promise<VlansResponse> {
  return fetchVlans(networkId);
}
