export type AppMode = 'real' | 'demo';

export type ConnectionStatus = 'connected' | 'disconnected' | 'unknown';

export interface SavedNetwork {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  useTls?: boolean;
  lastStatus: ConnectionStatus;
  lastCheckedAt: string | null;
  lastError: string | null;
  routerIdentity: string | null;
  routerVersion: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NetworkFormInput {
  name: string;
  host: string;
  port: number;
  username: string;
  password: string;
  useTls?: boolean;
}

export type NetworkUpdateInput = Omit<NetworkFormInput, 'password'> & {
  password?: string;
};

export interface TestConnectionInput {
  host: string;
  port: number;
  username: string;
  password: string;
  useTls?: boolean;
}

export interface TestConnectionResult {
  success: boolean;
  routerIdentity: string | null;
  routerVersion: string | null;
  boardName: string | null;
  uptime: string | null;
  checkedAt: string;
  errorCode?: string;
  message?: string;
}
