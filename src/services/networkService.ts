import {
  createMockNetwork,
  deleteMockNetwork,
  listMockNetworks,
  restoreDefaultMockNetworks,
  simulateTestConnection,
  toggleMockNetworkConnection,
  updateMockNetwork,
} from '../mock/mockSimulator';
import type {
  NetworkFormInput,
  NetworkUpdateInput,
  SavedNetwork,
  TestConnectionInput,
  TestConnectionResult,
} from '../types/network';
import {
  ApiRequestError,
  requestJson,
  simulateLatency,
  type ApiRequestOptions,
} from './apiClient';

export type NetworkServiceMode = 'mock' | 'real';

type ApiRequester = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

export interface NetworkService {
  fetchNetworks(): Promise<SavedNetwork[]>;
  restoreSampleNetworks(): Promise<SavedNetwork[]>;
  testNetworkConnection(input: TestConnectionInput): Promise<TestConnectionResult>;
  createNetwork(input: NetworkFormInput): Promise<SavedNetwork>;
  updateNetwork(id: string, input: NetworkUpdateInput): Promise<SavedNetwork>;
  deleteNetwork(id: string): Promise<void>;
  toggleNetworkSimulationState(id: string): Promise<SavedNetwork>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isConnectionStatus(value: unknown): value is SavedNetwork['lastStatus'] {
  return value === 'connected' || value === 'disconnected' || value === 'unknown';
}

function invalidResponse(): ApiRequestError {
  return new ApiRequestError(
    'The API returned an invalid network response.',
    502,
    'INVALID_API_RESPONSE'
  );
}

function parseSavedNetwork(value: unknown): SavedNetwork {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.host !== 'string' ||
    typeof value.port !== 'number' ||
    !Number.isInteger(value.port) ||
    typeof value.username !== 'string' ||
    (value.useTls !== undefined && typeof value.useTls !== 'boolean') ||
    !isConnectionStatus(value.lastStatus) ||
    !isNullableString(value.lastCheckedAt) ||
    !isNullableString(value.lastError) ||
    !isNullableString(value.routerIdentity) ||
    !isNullableString(value.routerVersion) ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string'
  ) {
    throw invalidResponse();
  }
  return {
    id: value.id,
    name: value.name,
    host: value.host,
    port: value.port,
    username: value.username,
    useTls: value.useTls,
    lastStatus: value.lastStatus,
    lastCheckedAt: value.lastCheckedAt,
    lastError: value.lastError,
    routerIdentity: value.routerIdentity,
    routerVersion: value.routerVersion,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseTestConnectionResult(value: unknown): TestConnectionResult {
  if (
    !isRecord(value) ||
    typeof value.success !== 'boolean' ||
    !isNullableString(value.routerIdentity) ||
    !isNullableString(value.routerVersion) ||
    !isNullableString(value.boardName) ||
    !isNullableString(value.uptime) ||
    typeof value.checkedAt !== 'string' ||
    (value.errorCode !== undefined && typeof value.errorCode !== 'string') ||
    (value.message !== undefined && typeof value.message !== 'string')
  ) {
    throw invalidResponse();
  }
  return {
    success: value.success,
    routerIdentity: value.routerIdentity,
    routerVersion: value.routerVersion,
    boardName: value.boardName,
    uptime: value.uptime,
    checkedAt: value.checkedAt,
    ...(typeof value.errorCode === 'string' ? { errorCode: value.errorCode } : {}),
    ...(typeof value.message === 'string' ? { message: value.message } : {}),
  };
}

function requireMockMode(mode: NetworkServiceMode, operation: string): void {
  if (mode === 'real') {
    throw new ApiRequestError(
      `${operation} is only available in mock mode.`,
      409,
      'UNSUPPORTED_IN_REAL_MODE'
    );
  }
}

export function createNetworkService(
  mode: NetworkServiceMode,
  request: ApiRequester = requestJson
): NetworkService {
  return {
    async fetchNetworks(): Promise<SavedNetwork[]> {
      if (mode === 'mock') {
        await simulateLatency(140);
        return listMockNetworks();
      }

      const response: unknown = await request('/api/networks');
      if (!isRecord(response) || !Array.isArray(response.networks)) {
        throw invalidResponse();
      }
      return response.networks.map(parseSavedNetwork);
    },

    async restoreSampleNetworks(): Promise<SavedNetwork[]> {
      requireMockMode(mode, 'Restoring sample networks');
      await simulateLatency(160);
      return restoreDefaultMockNetworks();
    },

    async testNetworkConnection(
      input: TestConnectionInput
    ): Promise<TestConnectionResult> {
      if (mode === 'mock') {
        await simulateLatency(320);
        return simulateTestConnection(input);
      }
      const response: unknown = await request('/api/networks/test-connection', {
        method: 'POST',
        body: input,
      });
      return parseTestConnectionResult(response);
    },

    async createNetwork(input: NetworkFormInput): Promise<SavedNetwork> {
      if (mode === 'mock') {
        await simulateLatency(180);
        return createMockNetwork(input);
      }
      const response: unknown = await request('/api/networks', {
        method: 'POST',
        body: input,
      });
      if (!isRecord(response) || !('network' in response)) throw invalidResponse();
      return parseSavedNetwork(response.network);
    },

    async updateNetwork(
      id: string,
      input: NetworkUpdateInput
    ): Promise<SavedNetwork> {
      if (mode === 'mock') {
        await simulateLatency(180);
        try {
          return updateMockNetwork(id, input);
        } catch (error) {
          throw new ApiRequestError(
            error instanceof Error ? error.message : 'Network not found.',
            404,
            'NOT_FOUND'
          );
        }
      }
      const response: unknown = await request(
        `/api/networks/${encodeURIComponent(id)}`,
        { method: 'PUT', body: input }
      );
      if (!isRecord(response) || !('network' in response)) throw invalidResponse();
      return parseSavedNetwork(response.network);
    },

    async deleteNetwork(id: string): Promise<void> {
      if (mode === 'mock') {
        await simulateLatency(160);
        deleteMockNetwork(id);
        return;
      }
      const response: unknown = await request(
        `/api/networks/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (
        !isRecord(response) ||
        response.deleted !== true ||
        response.id !== id
      ) {
        throw invalidResponse();
      }
    },

    async toggleNetworkSimulationState(id: string): Promise<SavedNetwork> {
      requireMockMode(mode, 'Toggling simulated network state');
      await simulateLatency(120);
      try {
        return toggleMockNetworkConnection(id);
      } catch (error) {
        throw new ApiRequestError(
          error instanceof Error ? error.message : 'Network not found.',
          404,
          'NOT_FOUND'
        );
      }
    },
  };
}

const appMode: NetworkServiceMode =
  import.meta.env?.VITE_APP_MODE === 'real' ? 'real' : 'mock';
const defaultNetworkService = createNetworkService(appMode);

export function fetchNetworks(): Promise<SavedNetwork[]> {
  return defaultNetworkService.fetchNetworks();
}

export function restoreSampleNetworks(): Promise<SavedNetwork[]> {
  return defaultNetworkService.restoreSampleNetworks();
}

export function testNetworkConnection(
  input: TestConnectionInput
): Promise<TestConnectionResult> {
  return defaultNetworkService.testNetworkConnection(input);
}

export function createNetwork(input: NetworkFormInput): Promise<SavedNetwork> {
  return defaultNetworkService.createNetwork(input);
}

export function updateNetwork(
  id: string,
  input: NetworkUpdateInput
): Promise<SavedNetwork> {
  return defaultNetworkService.updateNetwork(id, input);
}

export function deleteNetwork(id: string): Promise<void> {
  return defaultNetworkService.deleteNetwork(id);
}

export function toggleNetworkSimulationState(id: string): Promise<SavedNetwork> {
  return defaultNetworkService.toggleNetworkSimulationState(id);
}
