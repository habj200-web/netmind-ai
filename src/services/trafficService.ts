import { getMockTrafficData } from '../mock/mockSimulator';
import type {
  InterfaceSummary,
  TrafficResponse,
  TrafficSample,
} from '../types/monitoring';
import {
  ApiRequestError,
  requestJson,
  simulateLatency,
  type ApiRequestOptions,
} from './apiClient';

type ApiRequester = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

export function createTrafficService(
  mode: 'mock' | 'real',
  request: ApiRequester = requestJson
): (networkId: string, interfaceName?: string) => Promise<TrafficResponse> {
  return async (networkId, interfaceName) => {
    if (mode === 'real') {
      const trimmedInterface = interfaceName?.trim();
      const query = trimmedInterface
        ? `?interface=${encodeURIComponent(trimmedInterface)}`
        : '';
      const response: unknown = await request(
        `/api/networks/${encodeURIComponent(networkId)}/traffic${query}`
      );
      if (
        !isRecord(response) ||
        typeof response.networkId !== 'string' ||
        !isStatus(response.status) ||
        !Array.isArray(response.interfaces) ||
        !response.interfaces.every(isInterfaceSummary) ||
        !nullableString(response.selectedInterface) ||
        !nullableTrafficSample(response.currentSample) ||
        !Array.isArray(response.history) ||
        !response.history.every(isTrafficSample) ||
        typeof response.hasEnoughHistory !== 'boolean' ||
        typeof response.checkedAt !== 'string' ||
        (response.errorCode !== undefined && !nullableString(response.errorCode)) ||
        (response.errorMessage !== undefined && !nullableString(response.errorMessage))
      ) {
        throw invalidTelemetryResponse();
      }
      return {
        networkId: response.networkId,
        status: response.status,
        interfaces: response.interfaces,
        selectedInterface: response.selectedInterface,
        currentSample: response.currentSample,
        history: response.history,
        hasEnoughHistory: response.hasEnoughHistory,
        checkedAt: response.checkedAt,
        ...(response.errorCode !== undefined ? { errorCode: response.errorCode } : {}),
        ...(response.errorMessage !== undefined
          ? { errorMessage: response.errorMessage }
          : {}),
      };
    }

    await simulateLatency(110);
    try {
      return getMockTrafficData(networkId, interfaceName);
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

function isStatus(value: unknown): value is TrafficResponse['status'] {
  return value === 'connected' || value === 'disconnected';
}

function isInterfaceSummary(value: unknown): value is InterfaceSummary {
  if (!isRecord(value)) return false;
  return (
    typeof value.name === 'string' &&
    nullableString(value.type) &&
    typeof value.running === 'boolean' &&
    typeof value.disabled === 'boolean' &&
    nullableNumber(value.rxBytes) &&
    nullableNumber(value.txBytes)
  );
}

function isTrafficSample(value: unknown): value is TrafficSample {
  if (!isRecord(value)) return false;
  return (
    typeof value.timestamp === 'string' &&
    typeof value.label === 'string' &&
    typeof value.interfaceName === 'string' &&
    finiteNumber(value.rxBitsPerSecond) &&
    finiteNumber(value.txBitsPerSecond)
  );
}

function nullableTrafficSample(value: unknown): value is TrafficSample | null {
  return value === null || isTrafficSample(value);
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function nullableNumber(value: unknown): value is number | null {
  return value === null || finiteNumber(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function invalidTelemetryResponse(): ApiRequestError {
  return new ApiRequestError(
    'The API returned an invalid traffic response.',
    502,
    'INVALID_API_RESPONSE'
  );
}

const appMode = import.meta.env?.VITE_APP_MODE === 'real' ? 'real' : 'mock';
const fetchTraffic = createTrafficService(appMode);

export function fetchNetworkTraffic(
  networkId: string,
  interfaceName?: string
): Promise<TrafficResponse> {
  return fetchTraffic(networkId, interfaceName);
}
