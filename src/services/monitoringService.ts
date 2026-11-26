import { getMockMonitoringSnapshot } from '../mock/mockSimulator';
import type { RouterMonitoringInfo } from '../types/monitoring';
import {
  ApiRequestError,
  requestJson,
  simulateLatency,
  type ApiRequestOptions,
} from './apiClient';

type ApiRequester = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

export function createMonitoringService(
  mode: 'mock' | 'real',
  request: ApiRequester = requestJson
): (networkId: string) => Promise<RouterMonitoringInfo> {
  return async (networkId) => {
    if (mode === 'real') {
      const response: unknown = await request(
        `/api/networks/${encodeURIComponent(networkId)}/monitoring`
      );
      if (
        typeof response !== 'object' ||
        response === null ||
        Array.isArray(response)
      ) {
        throw invalidTelemetryResponse();
      }

      const data = response as Record<string, unknown>;
      if (
        typeof data.networkId !== 'string' ||
        typeof data.networkName !== 'string' ||
        typeof data.host !== 'string' ||
        typeof data.port !== 'number' ||
        (data.status !== 'connected' && data.status !== 'disconnected') ||
        !nullableString(data.routerName) ||
        !nullableString(data.routerOsVersion) ||
        !nullableString(data.boardName) ||
        !nullableString(data.architecture) ||
        !nullableString(data.uptime) ||
        !nullableNumber(data.cpuLoadPercent) ||
        !nullableNumber(data.cpuCount) ||
        !nullableNumber(data.freeMemoryBytes) ||
        !nullableNumber(data.totalMemoryBytes) ||
        !nullableNumber(data.ramUsedPercent) ||
        !nullableNumber(data.totalSubscribers) ||
        !nullableNumber(data.activeSubscribers) ||
        !nullableNumber(data.inactiveSubscribers) ||
        typeof data.inactiveSupported !== 'boolean' ||
        typeof data.checkedAt !== 'string' ||
        (data.errorCode !== undefined && !nullableString(data.errorCode)) ||
        (data.errorMessage !== undefined && !nullableString(data.errorMessage))
      ) {
        throw invalidTelemetryResponse();
      }
      return {
        networkId: data.networkId,
        networkName: data.networkName,
        host: data.host,
        port: data.port,
        status: data.status,
        routerName: data.routerName,
        routerOsVersion: data.routerOsVersion,
        boardName: data.boardName,
        architecture: data.architecture,
        uptime: data.uptime,
        cpuLoadPercent: data.cpuLoadPercent,
        cpuCount: data.cpuCount,
        freeMemoryBytes: data.freeMemoryBytes,
        totalMemoryBytes: data.totalMemoryBytes,
        ramUsedPercent: data.ramUsedPercent,
        totalSubscribers: data.totalSubscribers,
        activeSubscribers: data.activeSubscribers,
        inactiveSubscribers: data.inactiveSubscribers,
        inactiveSupported: data.inactiveSupported,
        checkedAt: data.checkedAt,
        ...(data.errorCode !== undefined ? { errorCode: data.errorCode } : {}),
        ...(data.errorMessage !== undefined ? { errorMessage: data.errorMessage } : {}),
      };
    }

    await simulateLatency(120);
    try {
      return getMockMonitoringSnapshot(networkId);
    } catch (err) {
      throw new ApiRequestError(
        err instanceof Error ? err.message : 'Network not found.',
        404,
        'NOT_FOUND'
      );
    }
  };
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function nullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function invalidTelemetryResponse(): ApiRequestError {
  return new ApiRequestError(
    'The API returned an invalid monitoring response.',
    502,
    'INVALID_API_RESPONSE'
  );
}

const appMode = import.meta.env?.VITE_APP_MODE === 'real' ? 'real' : 'mock';
const fetchMonitoring = createMonitoringService(appMode);

export function fetchNetworkMonitoring(
  networkId: string
): Promise<RouterMonitoringInfo> {
  return fetchMonitoring(networkId);
}
