import { getMockSubscribersData } from '../mock/mockSimulator';
import type { SubscriberRecord, SubscribersResponse, SubscriberSource } from '../types/monitoring';
import {
  ApiRequestError,
  requestJson,
  simulateLatency,
  type ApiRequestOptions,
} from './apiClient';

type ApiRequester = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

export function createSubscriberService(
  mode: 'mock' | 'real',
  request: ApiRequester = requestJson
): (networkId: string) => Promise<SubscribersResponse> {
  return async (networkId) => {
    if (mode === 'real') {
      const response: unknown = await request(
        `/api/networks/${encodeURIComponent(networkId)}/subscribers`
      );
      if (!isRecord(response) || !isStatus(response.status)) {
        throw invalidTelemetryResponse();
      }
      if (
        typeof response.networkId !== 'string' ||
        !nullableNumber(response.totalCount) ||
        !nullableNumber(response.activeCount) ||
        !nullableNumber(response.inactiveCount) ||
        typeof response.inactiveSupported !== 'boolean' ||
        !Array.isArray(response.sourcesDetected) ||
        !response.sourcesDetected.every(isSubscriberSource) ||
        !Array.isArray(response.subscribers) ||
        !response.subscribers.every(isSubscriberRecord) ||
        typeof response.checkedAt !== 'string' ||
        (response.errorCode !== undefined && !nullableString(response.errorCode)) ||
        (response.errorMessage !== undefined && !nullableString(response.errorMessage))
      ) {
        throw invalidTelemetryResponse();
      }
      return {
        networkId: response.networkId,
        status: response.status,
        totalCount: response.totalCount,
        activeCount: response.activeCount,
        inactiveCount: response.inactiveCount,
        inactiveSupported: response.inactiveSupported,
        sourcesDetected: response.sourcesDetected,
        subscribers: response.subscribers,
        checkedAt: response.checkedAt,
        ...(response.errorCode !== undefined ? { errorCode: response.errorCode } : {}),
        ...(response.errorMessage !== undefined
          ? { errorMessage: response.errorMessage }
          : {}),
      };
    }

    await simulateLatency(120);
    try {
      return getMockSubscribersData(networkId);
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

function isStatus(value: unknown): value is SubscribersResponse['status'] {
  return value === 'connected' || value === 'disconnected';
}

function isSubscriberSource(value: unknown): value is SubscriberSource {
  return value === 'hotspot' || value === 'ppp' || value === 'dhcp';
}

function isSubscriberRecord(value: unknown): value is SubscriberRecord {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    nullableString(value.ipAddress) &&
    nullableString(value.macAddress) &&
    nullableString(value.uptime) &&
    nullableNumber(value.rxBytes) &&
    nullableNumber(value.txBytes) &&
    nullableNumber(value.totalTrafficBytes) &&
    (value.status === 'active' || value.status === 'inactive') &&
    isSubscriberSource(value.source) &&
    nullableString(value.serviceProfile)
  );
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function nullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function invalidTelemetryResponse(): ApiRequestError {
  return new ApiRequestError(
    'The API returned an invalid subscribers response.',
    502,
    'INVALID_API_RESPONSE'
  );
}

const appMode = import.meta.env?.VITE_APP_MODE === 'real' ? 'real' : 'mock';
const fetchSubscribers = createSubscriberService(appMode);

export function fetchNetworkSubscribers(
  networkId: string
): Promise<SubscribersResponse> {
  return fetchSubscribers(networkId);
}
