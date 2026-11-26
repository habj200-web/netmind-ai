import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { decryptSecret, encryptSecret } from './crypto.ts';

export type StoredConnectionStatus = 'connected' | 'disconnected' | 'unknown';

export interface StoredNetworkRecord {
  id: string;
  ownerTelegramUserId: string | null;
  name: string;
  host: string;
  port: number;
  encryptedUsername: string;
  encryptedPassword: string;
  useTls: boolean;
  lastStatus: StoredConnectionStatus;
  lastCheckedAt: string | null;
  lastError: string | null;
  routerIdentity: string | null;
  routerVersion: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicNetworkRecord {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  useTls: boolean;
  lastStatus: StoredConnectionStatus;
  lastCheckedAt: string | null;
  lastError: string | null;
  routerIdentity: string | null;
  routerVersion: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DecryptedNetworkCredentials {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  password: string;
  useTls: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const NETWORKS_FILE = path.join(DATA_DIR, 'networks.json');
let writeQueue: Promise<void> = Promise.resolve();

function ensureStorageDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readAllRaw(): StoredNetworkRecord[] {
  if (!fs.existsSync(NETWORKS_FILE)) {
    return [];
  }
  let parsed: unknown;
  try {
    const raw = fs.readFileSync(NETWORKS_FILE, 'utf8').trim();
    if (!raw) {
      return [];
    }
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Stored network data is corrupt or unreadable.');
  }
  if (
    !Array.isArray(parsed) ||
    parsed.some((record) => typeof record !== 'object' || record === null)
  ) {
    throw new Error('Stored network data has an invalid format.');
  }
  return parsed as StoredNetworkRecord[];
}

function writeAllRaw(records: StoredNetworkRecord[]): void {
  ensureStorageDir();
  const temporaryFile = path.join(
    DATA_DIR,
    `.networks-${process.pid}-${crypto.randomUUID()}.tmp`
  );
  let fd: number | undefined;
  try {
    fd = fs.openSync(temporaryFile, 'wx', 0o600);
    fs.writeFileSync(fd, JSON.stringify(records, null, 2), 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(temporaryFile, NETWORKS_FILE);
  } catch {
    if (fd !== undefined) {
      fs.closeSync(fd);
    }
    try {
      fs.unlinkSync(temporaryFile);
    } catch {
      // The temp file may already have been renamed or removed.
    }
    throw new Error('Unable to persist network storage.');
  }
}

function serializeWrite<T>(operation: () => T): Promise<T> {
  const result = writeQueue.then(operation);
  writeQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

function toPublicRecord(record: StoredNetworkRecord): PublicNetworkRecord {
  const password = decryptSecret(record.encryptedPassword);
  const lastError =
    password && record.lastError
      ? record.lastError.split(password).join('[REDACTED]')
      : record.lastError;
  return {
    id: record.id,
    name: record.name,
    host: record.host,
    port: record.port,
    username: decryptSecret(record.encryptedUsername),
    useTls: Boolean(record.useTls),
    lastStatus: record.lastStatus,
    lastCheckedAt: record.lastCheckedAt,
    lastError,
    routerIdentity: record.routerIdentity,
    routerVersion: record.routerVersion,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function listNetworks(ownerTelegramUserId: string): PublicNetworkRecord[] {
  return readAllRaw()
    .filter((item) => item.ownerTelegramUserId === ownerTelegramUserId)
    .map(toPublicRecord);
}

export function getNetworkWithCredentials(
  id: string,
  ownerTelegramUserId: string
): DecryptedNetworkCredentials | null {
  const found = readAllRaw().find(
    (item) => item.id === id && item.ownerTelegramUserId === ownerTelegramUserId
  );
  if (!found) {
    return null;
  }
  return {
    id: found.id,
    name: found.name,
    host: found.host,
    port: found.port,
    username: decryptSecret(found.encryptedUsername),
    password: decryptSecret(found.encryptedPassword),
    useTls: Boolean(found.useTls),
  };
}

export function getPublicNetworkById(
  id: string,
  ownerTelegramUserId: string
): PublicNetworkRecord | null {
  const found = readAllRaw().find(
    (item) => item.id === id && item.ownerTelegramUserId === ownerTelegramUserId
  );
  return found ? toPublicRecord(found) : null;
}

export function createNetwork(input: {
  ownerTelegramUserId: string;
  name: string;
  host: string;
  port: number;
  username: string;
  password: string;
  useTls?: boolean;
  lastStatus?: StoredConnectionStatus;
  routerIdentity?: string | null;
  routerVersion?: string | null;
}): Promise<PublicNetworkRecord> {
  return serializeWrite(() => {
    const all = readAllRaw();
    const now = new Date().toISOString();
    const record: StoredNetworkRecord = {
      id: crypto.randomUUID(),
      ownerTelegramUserId: input.ownerTelegramUserId,
      name: input.name.trim(),
      host: input.host.trim(),
      port: input.port,
      encryptedUsername: encryptSecret(input.username),
      encryptedPassword: encryptSecret(input.password),
      useTls: Boolean(input.useTls),
      lastStatus: input.lastStatus ?? 'unknown',
      lastCheckedAt: input.lastStatus && input.lastStatus !== 'unknown' ? now : null,
      lastError: null,
      routerIdentity: input.routerIdentity ?? null,
      routerVersion: input.routerVersion ?? null,
      createdAt: now,
      updatedAt: now,
    };
    all.push(record);
    writeAllRaw(all);
    return toPublicRecord(record);
  });
}

export function updateNetwork(
  id: string,
  ownerTelegramUserId: string,
  input: {
    name: string;
    host: string;
    port: number;
    username: string;
    password?: string;
    useTls?: boolean;
  }
): Promise<PublicNetworkRecord | null> {
  return serializeWrite(() => {
    const all = readAllRaw();
    const index = all.findIndex(
      (item) => item.id === id && item.ownerTelegramUserId === ownerTelegramUserId
    );
    if (index === -1) {
      return null;
    }

    const existing = all[index];
    const updated: StoredNetworkRecord = {
      ...existing,
      name: input.name.trim(),
      host: input.host.trim(),
      port: input.port,
      encryptedUsername: encryptSecret(input.username),
      encryptedPassword:
        input.password !== undefined && input.password !== ''
          ? encryptSecret(input.password)
          : existing.encryptedPassword,
      useTls: input.useTls !== undefined ? Boolean(input.useTls) : existing.useTls,
      updatedAt: new Date().toISOString(),
    };
    all[index] = updated;
    writeAllRaw(all);
    return toPublicRecord(updated);
  });
}

export function updateNetworkStatus(
  id: string,
  ownerTelegramUserId: string,
  status: StoredConnectionStatus,
  meta?: {
    error?: string | null;
    routerIdentity?: string | null;
    routerVersion?: string | null;
  }
): Promise<void> {
  return serializeWrite(() => {
    const all = readAllRaw();
    const index = all.findIndex(
      (item) => item.id === id && item.ownerTelegramUserId === ownerTelegramUserId
    );
    if (index === -1) {
      return;
    }
    const existing = all[index];
    const storedPassword = decryptSecret(existing.encryptedPassword);
    const storedError: string | null =
      meta?.error === undefined
        ? existing.lastError
        : meta.error && storedPassword
          ? meta.error.split(storedPassword).join('[REDACTED]')
          : meta.error;
    all[index] = {
      ...existing,
      lastStatus: status,
      lastCheckedAt: new Date().toISOString(),
      lastError: storedError,
      routerIdentity:
        meta?.routerIdentity !== undefined ? meta.routerIdentity : existing.routerIdentity,
      routerVersion: meta?.routerVersion !== undefined ? meta.routerVersion : existing.routerVersion,
    };
    writeAllRaw(all);
  });
}

export function deleteNetwork(id: string, ownerTelegramUserId: string): Promise<boolean> {
  return serializeWrite(() => {
    const all = readAllRaw();
    const next = all.filter(
      (item) => !(item.id === id && item.ownerTelegramUserId === ownerTelegramUserId)
    );
    if (next.length === all.length) {
      return false;
    }
    writeAllRaw(next);
    return true;
  });
}
