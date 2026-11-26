import crypto, { X509Certificate } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import net from 'node:net';
import tls from 'node:tls';
import {
  resolveMikroTikDestination,
  validateMikroTikDestinationPort,
  type ResolvedRouterAddress,
} from './mikrotikDestinationPolicy.ts';

const DEFAULT_TIMEOUT_MS = 6000;
const MAX_TIMEOUT_MS = 120000;
const IDLE_TIMEOUT_MS = 30000;
const MAX_WORD_BYTES = 4 * 1024 * 1024;
const MAX_SENTENCE_BYTES = 8 * 1024 * 1024;
const MAX_SENTENCE_WORDS = 2048;
const PLAINTEXT_OPT_IN = 'MIKROTIK_ALLOW_PLAINTEXT';
const CUSTOM_CA_ENV = 'MIKROTIK_TLS_CA';

const READ_ONLY_WHITELIST = new Set<string>([
  '/login',
  '/system/identity/print',
  '/system/resource/print',
  '/interface/print',
  '/interface/vlan/print',
  '/interface/monitor-traffic',
  '/ip/hotspot/active/print',
  '/ip/hotspot/user/print',
  '/ppp/active/print',
  '/ppp/secret/print',
  '/ip/dhcp-server/lease/print',
  '/ip/address/print',
]);

export interface RouterConnectionParams {
  host: string;
  port: number;
  username: string;
  password: string;
  useTls?: boolean;
  timeoutMs?: number;
  ca?: string;
}

export interface MikroTikSocketOptions {
  host: string;
  port: number;
  family?: 4 | 6;
  servername?: string;
  rejectUnauthorized?: boolean;
  minVersion?: tls.SecureVersion;
  ca?: string;
}

export interface MikroTikTestTransport {
  resolve?: (hostname: string) => Promise<readonly ResolvedRouterAddress[]>;
  connect?: (
    useTls: boolean,
    options: MikroTikSocketOptions
  ) => net.Socket | tls.TLSSocket;
}

const testTransportContext = new AsyncLocalStorage<MikroTikTestTransport>();

export function withMikroTikTestTransport<T>(
  transport: MikroTikTestTransport,
  action: () => Promise<T>
): Promise<T> {
  return testTransportContext.run(transport, action);
}

export interface MikroTikError extends Error {
  code:
    | 'INVALID_INPUT'
    | 'AUTH_FAILED'
    | 'CONNECTION_REFUSED'
    | 'TIMEOUT'
    | 'UNREACHABLE'
    | 'ROUTER_TRAP'
    | 'PROTOCOL_ERROR'
    | 'READ_ONLY_POLICY_VIOLATION';
}

function createMikroTikError(
  code: MikroTikError['code'],
  message: string
): MikroTikError {
  const err = new Error(message) as MikroTikError;
  err.code = code;
  return err;
}

export function isValidRouterHost(host: string): boolean {
  if (!host || host.length > 253 || host.includes('%') || /[\s\p{Cc}]/u.test(host)) {
    return false;
  }
  if (net.isIP(host)) {
    return true;
  }
  return host.split('.').every(
    (label) =>
      label.length >= 1 &&
      label.length <= 63 &&
      /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label)
  );
}

function assertValidCa(ca: string | undefined): void {
  if (ca === undefined) {
    return;
  }
  const certificates = ca.match(
    /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g
  );
  if (!certificates || certificates.join('').replace(/\s/g, '') !== ca.replace(/\s/g, '')) {
    throw createMikroTikError('INVALID_INPUT', 'Configured MikroTik CA must be a PEM certificate.');
  }
  try {
    certificates.forEach((certificate) => new X509Certificate(certificate));
  } catch {
    throw createMikroTikError('INVALID_INPUT', 'Configured MikroTik CA must be a valid PEM certificate.');
  }
}

export function validateRouterConnectionParams(params: RouterConnectionParams): void {
  if (!isValidRouterHost(params.host)) {
    throw createMikroTikError('INVALID_INPUT', 'A valid router IP address or hostname is required.');
  }
  if (!Number.isInteger(params.port) || params.port < 1 || params.port > 65535) {
    throw createMikroTikError('INVALID_INPUT', 'Port must be an integer between 1 and 65535.');
  }
  try {
    validateMikroTikDestinationPort(params.port);
  } catch (error) {
    throw createMikroTikError(
      'INVALID_INPUT',
      error instanceof Error ? error.message : 'MikroTik destination port is not authorized.'
    );
  }
  if (typeof params.username !== 'string' || !params.username || params.username.length > 120) {
    throw createMikroTikError('INVALID_INPUT', 'Router API username is required.');
  }
  if (typeof params.password !== 'string' || !params.password) {
    throw createMikroTikError('INVALID_INPUT', 'Router API password is required.');
  }
  if (params.useTls !== undefined && typeof params.useTls !== 'boolean') {
    throw createMikroTikError('INVALID_INPUT', 'TLS configuration must be a boolean.');
  }
  if (params.useTls === false && process.env[PLAINTEXT_OPT_IN] !== 'true') {
    throw createMikroTikError(
      'INVALID_INPUT',
      `Plaintext RouterOS API connections require ${PLAINTEXT_OPT_IN}=true.`
    );
  }
  if (
    params.timeoutMs !== undefined &&
    (!Number.isInteger(params.timeoutMs) ||
      params.timeoutMs < 1 ||
      params.timeoutMs > MAX_TIMEOUT_MS)
  ) {
    throw createMikroTikError(
      'INVALID_INPUT',
      `Connection timeout must be between 1 and ${MAX_TIMEOUT_MS} milliseconds.`
    );
  }
  assertValidCa(params.ca ?? process.env[CUSTOM_CA_ENV]);
}

export function createRouterTlsOptions(
  params: Pick<RouterConnectionParams, 'host' | 'port' | 'ca'> & { servername?: string }
): MikroTikSocketOptions {
  const ca = params.ca ?? process.env[CUSTOM_CA_ENV];
  assertValidCa(ca);
  return {
    host: params.host,
    port: params.port,
    ...(params.servername ? { servername: params.servername } : {}),
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
    ...(ca ? { ca } : {}),
  };
}

function redactCredentials(message: string, credentials: string[]): string {
  return credentials
    .filter((credential) => credential.length > 0)
    .reduce((redacted, credential) => redacted.split(credential).join('[REDACTED]'), message);
}

function assertReadOnlyCommand(command: string, args: string[]): void {
  const normalized = command.trim();
  if (!READ_ONLY_WHITELIST.has(normalized)) {
    throw createMikroTikError(
      'READ_ONLY_POLICY_VIOLATION',
      `Command "${normalized}" is blocked by strict read-only monitoring policy.`
    );
  }
  if (normalized === '/interface/monitor-traffic' && !args.includes('=once=')) {
    throw createMikroTikError(
      'READ_ONLY_POLICY_VIOLATION',
      'Continuous monitor-traffic streams are disallowed; only one-shot (=once=) reads are permitted.'
    );
  }
}

function encodeLength(len: number): Buffer {
  if (!Number.isSafeInteger(len) || len < 0 || len > 0xffffffff) {
    throw createMikroTikError('PROTOCOL_ERROR', 'RouterOS API word length is invalid.');
  }
  if (len < 0x80) {
    return Buffer.from([len]);
  }
  if (len < 0x4000) {
    const val = len | 0x8000;
    return Buffer.from([(val >> 8) & 0xff, val & 0xff]);
  }
  if (len < 0x200000) {
    const val = len | 0xc00000;
    return Buffer.from([(val >> 16) & 0xff, (val >> 8) & 0xff, val & 0xff]);
  }
  if (len < 0x10000000) {
    const val = len | 0xe0000000;
    return Buffer.from([
      (val >>> 24) & 0xff,
      (val >> 16) & 0xff,
      (val >> 8) & 0xff,
      val & 0xff,
    ]);
  }
  const buf = Buffer.allocUnsafe(5);
  buf[0] = 0xf0;
  buf.writeUInt32BE(len, 1);
  return buf;
}

function encodeSentence(words: string[]): Buffer {
  const parts: Buffer[] = [];
  for (const word of words) {
    const wordBuf = Buffer.from(word, 'utf8');
    parts.push(encodeLength(wordBuf.length), wordBuf);
  }
  parts.push(Buffer.from([0x00]));
  return Buffer.concat(parts);
}

interface ParsedSentence {
  type: string;
  attributes: Record<string, string>;
}

function parseAttributes(words: string[]): ParsedSentence {
  const type = words[0] ?? '';
  const attributes: Record<string, string> = {};
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (w.startsWith('=')) {
      const idx = w.indexOf('=', 1);
      if (idx !== -1) {
        const key = w.slice(1, idx);
        const val = w.slice(idx + 1);
        attributes[key] = val;
      } else {
        attributes[w.slice(1)] = '';
      }
    } else if (w.startsWith('.')) {
      const idx = w.indexOf('=', 1);
      if (idx !== -1) {
        attributes[w.slice(0, idx)] = w.slice(idx + 1);
      }
    }
  }
  return { type, attributes };
}

class RouterOSSession {
  private socket: net.Socket | tls.TLSSocket;
  private buffer: Buffer = Buffer.alloc(0);
  private currentSentence: string[] = [];
  private sentenceQueue: string[][] = [];
  private waiters: Array<{
    resolve: (sentence: string[]) => void;
    reject: (err: Error) => void;
  }> = [];
  private closed = false;
  private fatalError: Error | null = null;
  private readonly credentials: string[];
  private commandQueue: Promise<void> = Promise.resolve();
  private currentSentenceBytes = 0;

  constructor(socket: net.Socket | tls.TLSSocket, credentials: string[]) {
    this.socket = socket;
    this.credentials = credentials;
    this.socket.on('data', (chunk: Buffer) => this.onData(chunk));
    this.socket.on('error', (err: NodeJS.ErrnoException) => this.onSocketError(err));
    this.socket.on('timeout', () => this.onSocketTimeout());
    this.socket.on('close', () => {
      this.closed = true;
      const err =
        this.fatalError ??
        createMikroTikError('UNREACHABLE', 'RouterOS socket closed unexpectedly.');
      while (this.waiters.length > 0) {
        const waiter = this.waiters.shift();
        waiter?.reject(err);
      }
    });
  }

  private onSocketError(err: NodeJS.ErrnoException): void {
    let mapped: MikroTikError;
    if (err.code === 'ECONNREFUSED') {
      mapped = createMikroTikError(
        'CONNECTION_REFUSED',
        'Connection refused by router API port.'
      );
    } else if (err.code === 'ETIMEDOUT') {
      mapped = createMikroTikError('TIMEOUT', 'Connection to router timed out.');
    } else if (
      err.code === 'ENOTFOUND' ||
      err.code === 'EHOSTUNREACH' ||
      err.code === 'ENETUNREACH'
    ) {
      mapped = createMikroTikError('UNREACHABLE', `Router host unreachable (${err.code}).`);
    } else {
      mapped = createMikroTikError('UNREACHABLE', 'Router socket error.');
    }
    this.failSession(mapped);
  }

  private onSocketTimeout(): void {
    const err = createMikroTikError('TIMEOUT', 'Router connection was idle for too long.');
    this.failSession(err);
  }

  private failSession(err: Error, destroySocket = true): void {
    this.fatalError = err;
    while (this.waiters.length > 0) {
      this.waiters.shift()?.reject(err);
    }
    if (destroySocket) {
      this.socket.destroy();
    }
  }

  private onData(chunk: Buffer): void {
    try {
      if (this.closed || this.fatalError) return;
      this.buffer = Buffer.concat([this.buffer, chunk]);
      while (this.buffer.length > 0) {
        const lenResult = this.tryReadLength();
        if (!lenResult) break;
        const { length, headerBytes } = lenResult;
        if (length > MAX_WORD_BYTES) {
          throw createMikroTikError('PROTOCOL_ERROR', 'RouterOS API word exceeded the allowed size.');
        }
        if (this.buffer.length < headerBytes + length) break;
        const wordBuf = this.buffer.subarray(headerBytes, headerBytes + length);
        this.buffer = this.buffer.subarray(headerBytes + length);

        if (length === 0) {
          const sentence = this.currentSentence;
          this.currentSentence = [];
          this.currentSentenceBytes = 0;
          if (sentence.length > 0) {
            const waiter = this.waiters.shift();
            if (waiter) {
              waiter.resolve(sentence);
            } else {
              this.sentenceQueue.push(sentence);
            }
          }
        } else {
          this.currentSentenceBytes += length;
          if (
            this.currentSentenceBytes > MAX_SENTENCE_BYTES ||
            this.currentSentence.length >= MAX_SENTENCE_WORDS
          ) {
            throw createMikroTikError('PROTOCOL_ERROR', 'RouterOS API sentence exceeded the allowed size.');
          }
          this.currentSentence.push(wordBuf.toString('utf8'));
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Invalid RouterOS API response.';
      this.failSession(
        createMikroTikError(
          'PROTOCOL_ERROR',
          redactCredentials(message, this.credentials)
        )
      );
    }
  }

  private tryReadLength(): { length: number; headerBytes: number } | null {
    if (this.buffer.length < 1) {
      return null;
    }
    const c = this.buffer[0];
    if ((c & 0x80) === 0x00) {
      return { length: c, headerBytes: 1 };
    }
    if ((c & 0xc0) === 0x80) {
      if (this.buffer.length < 2) return null;
      return {
        length: ((c & 0x3f) << 8) + this.buffer[1],
        headerBytes: 2,
      };
    }
    if ((c & 0xe0) === 0xc0) {
      if (this.buffer.length < 3) return null;
      return {
        length: ((c & 0x1f) << 16) + (this.buffer[1] << 8) + this.buffer[2],
        headerBytes: 3,
      };
    }
    if ((c & 0xf0) === 0xe0) {
      if (this.buffer.length < 4) return null;
      return {
        length:
          (((c & 0x0f) << 24) >>> 0) +
          this.buffer[1] * 0x10000 +
          this.buffer[2] * 0x100 +
          this.buffer[3],
        headerBytes: 4,
      };
    }
    if (c === 0xf0) {
      if (this.buffer.length < 5) return null;
      return {
        length: this.buffer.readUInt32BE(1),
        headerBytes: 5,
      };
    }
    throw createMikroTikError('PROTOCOL_ERROR', 'Invalid RouterOS API word length prefix.');
  }

  private nextSentence(timeoutMs: number): Promise<string[]> {
    if (this.sentenceQueue.length > 0) {
      return Promise.resolve(this.sentenceQueue.shift()!);
    }
    if (this.fatalError) {
      return Promise.reject(this.fatalError);
    }
    if (this.closed) {
      return Promise.reject(createMikroTikError('UNREACHABLE', 'RouterOS session closed.'));
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.resolve === wrappedResolve);
        if (idx !== -1) {
          this.waiters.splice(idx, 1);
        }
        const err = createMikroTikError('TIMEOUT', 'Timed out waiting for RouterOS response.');
        this.failSession(err);
        reject(err);
      }, timeoutMs);

      const wrappedResolve = (sentence: string[]) => {
        clearTimeout(timer);
        resolve(sentence);
      };

      const wrappedReject = (err: Error) => {
        clearTimeout(timer);
        reject(err);
      };

      this.waiters.push({ resolve: wrappedResolve, reject: wrappedReject });
    });
  }

  async run(
    command: string,
    args: string[] = [],
    timeoutMs = 6000
  ): Promise<Record<string, string>[]> {
    const result = this.commandQueue.then(() => this.execute(command, args, timeoutMs));
    this.commandQueue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private async execute(
    command: string,
    args: string[],
    timeoutMs: number
  ): Promise<Record<string, string>[]> {
    assertReadOnlyCommand(command, args);
    const payload = encodeSentence([command, ...args]);
    this.socket.setTimeout(Math.max(IDLE_TIMEOUT_MS, timeoutMs));
    try {
      this.socket.write(payload);
    } catch {
      throw createMikroTikError('UNREACHABLE', 'Unable to send a request to the router.');
    }

    const rows: Record<string, string>[] = [];
    let trapMessage: string | null = null;

    while (true) {
      const words = await this.nextSentence(timeoutMs);
      const parsed = parseAttributes(words);

      if (parsed.type === '!re') {
        rows.push(parsed.attributes);
      } else if (parsed.type === '!trap') {
        trapMessage = parsed.attributes.message || 'RouterOS returned !trap error';
      } else if (parsed.type === '!fatal') {
        throw createMikroTikError(
          'ROUTER_TRAP',
          redactCredentials(parsed.attributes.message || 'RouterOS fatal error', this.credentials)
        );
      } else if (parsed.type === '!done') {
        if (trapMessage) {
          if (/invalid user name or password|cannot log in/i.test(trapMessage)) {
            throw createMikroTikError(
              'AUTH_FAILED',
              redactCredentials(trapMessage, this.credentials)
            );
          }
          throw createMikroTikError(
            'ROUTER_TRAP',
            redactCredentials(trapMessage, this.credentials)
          );
        }
        if (Object.keys(parsed.attributes).length > 0 && rows.length === 0) {
          rows.push(parsed.attributes);
        }
        this.socket.setTimeout(IDLE_TIMEOUT_MS);
        return rows;
      } else {
        throw createMikroTikError(
          'PROTOCOL_ERROR',
          'RouterOS returned an unexpected response sentence.'
        );
      }
    }
  }

  async login(username: string, password: string, timeoutMs = 6000): Promise<void> {
    const modern = await this.run(
      '/login',
      [`=name=${username}`, `=password=${password}`],
      timeoutMs
    );
    const challenge = modern[0]?.ret;
    if (challenge) {
      const challengeBuf = Buffer.from(challenge, 'hex');
      const md5 = crypto
        .createHash('md5')
        .update(Buffer.concat([Buffer.from([0x00]), Buffer.from(password, 'utf8'), challengeBuf]))
        .digest('hex');
      await this.run('/login', [`=name=${username}`, `=response=00${md5}`], timeoutMs);
    }
  }

  close(): void {
    if (!this.closed) {
      this.socket.destroy();
      this.closed = true;
    }
  }
}

async function connectSocket(params: RouterConnectionParams): Promise<RouterOSSession> {
  validateRouterConnectionParams(params);
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const useTls = params.useTls !== false;
  const transport = testTransportContext.getStore();
  let destination: ResolvedRouterAddress;
  try {
    destination = await resolveMikroTikDestination(
      params.host,
      params.port,
      transport?.resolve
    );
  } catch (error) {
    throw createMikroTikError(
      'INVALID_INPUT',
      error instanceof Error ? error.message : 'MikroTik destination is prohibited.'
    );
  }

  const socketOptions: MikroTikSocketOptions = useTls
    ? createRouterTlsOptions({
        host: destination.address,
        port: params.port,
        ca: params.ca,
        ...(net.isIP(params.host) === 0 ? { servername: params.host } : {}),
      })
    : {
        host: destination.address,
        port: params.port,
        family: destination.family,
      };
  const socket = transport?.connect
    ? transport.connect(useTls, socketOptions)
    : useTls
      ? tls.connect(socketOptions)
      : net.connect(socketOptions);

  return new Promise((resolve, reject) => {
    let settled = false;

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    socket.setTimeout(timeoutMs);

    const onTimeout = () => {
      socket.destroy();
      finishError(createMikroTikError('TIMEOUT', 'Timed out connecting to MikroTik router.'));
    };

    const onError = (err: NodeJS.ErrnoException) => {
      socket.destroy();
      if (err.code === 'ECONNREFUSED') {
        finishError(
          createMikroTikError(
            'CONNECTION_REFUSED',
            `Connection refused on ${params.host}:${params.port}.`
          )
        );
      } else if (err.code === 'ETIMEDOUT') {
        finishError(createMikroTikError('TIMEOUT', 'Connection to router timed out.'));
      } else if (
        err.code === 'ENOTFOUND' ||
        err.code === 'EHOSTUNREACH' ||
        err.code === 'ENETUNREACH'
      ) {
        finishError(
          createMikroTikError('UNREACHABLE', `Router host unreachable (${err.code}).`)
        );
      } else {
        finishError(
          createMikroTikError(
            'UNREACHABLE',
            useTls ? 'Unable to establish a secure router connection.' : 'Connection failed.'
          )
        );
      }
    };

    const onReady = () => {
      if (settled) return;
      settled = true;
      socket.removeListener('timeout', onTimeout);
      socket.removeListener('error', onError);
      socket.setTimeout(IDLE_TIMEOUT_MS);
      resolve(new RouterOSSession(socket, [params.username, params.password]));
    };

    socket.once('timeout', onTimeout);
    socket.once('error', onError);
    socket.once(useTls ? 'secureConnect' : 'connect', onReady);
  });
}

export async function withRouterSession<T>(
  params: RouterConnectionParams,
  fn: (session: RouterOSSession) => Promise<T>
): Promise<T> {
  const session = await connectSocket(params);
  try {
    await session.login(
      params.username,
      params.password,
      params.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );
    return await fn(session);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Router connection failed.';
    const code =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string' &&
      [
        'INVALID_INPUT',
        'AUTH_FAILED',
        'CONNECTION_REFUSED',
        'TIMEOUT',
        'UNREACHABLE',
        'ROUTER_TRAP',
        'PROTOCOL_ERROR',
        'READ_ONLY_POLICY_VIOLATION',
      ].includes(error.code)
        ? (error.code as MikroTikError['code'])
        : 'UNREACHABLE';
    throw createMikroTikError(code, redactCredentials(message, [params.username, params.password]));
  } finally {
    session.close();
  }
}

export async function testRouterConnection(params: RouterConnectionParams): Promise<{
  success: boolean;
  routerIdentity: string | null;
  routerVersion: string | null;
  boardName: string | null;
  uptime: string | null;
}> {
  return withRouterSession(params, async (session) => {
    const [identityRows, resourceRows] = await Promise.all([
      session.run('/system/identity/print'),
      session.run('/system/resource/print'),
    ]);
    const identity = identityRows[0]?.name ?? null;
    const resource = resourceRows[0] ?? {};
    return {
      success: true,
      routerIdentity: identity,
      routerVersion: resource.version ?? null,
      boardName: resource['board-name'] ?? null,
      uptime: resource.uptime ?? null,
    };
  });
}

export interface LiveTrafficSample {
  timestamp: string;
  label: string;
  interfaceName: string;
  rxBitsPerSecond: number;
  txBitsPerSecond: number;
}

const trafficHistoryStore = new Map<string, LiveTrafficSample[]>();

export function clearNetworkTrafficHistory(networkId: string): void {
  trafficHistoryStore.delete(networkId);
}

export function getNetworkTrafficHistory(networkId: string): LiveTrafficSample[] {
  return trafficHistoryStore.get(networkId) ?? [];
}

function appendTrafficSample(networkId: string, sample: LiveTrafficSample): LiveTrafficSample[] {
  const existing = trafficHistoryStore.get(networkId) ?? [];
  const next = [...existing, sample].slice(-40);
  trafficHistoryStore.set(networkId, next);
  return next;
}

function toNumberOrNull(value: string | undefined): number | null {
  if (value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function addOrNull(left: number | null, right: number | null): number | null {
  if (left === null || right === null) return left ?? right;
  const sum = left + right;
  return Number.isFinite(sum) ? sum : null;
}

function safeRun(
  session: RouterOSSession,
  command: string,
  args: string[] = []
): Promise<Record<string, string>[] | null> {
  return session.run(command, args).catch(() => null);
}

export async function fetchMonitoringSnapshot(
  networkId: string,
  networkName: string,
  params: RouterConnectionParams
) {
  const checkedAt = new Date().toISOString();
  return withRouterSession(params, async (session) => {
    const [identityRows, resourceRows, hotspotActive, hotspotUsers, pppActive, pppSecrets, dhcpLeases] =
      await Promise.all([
        session.run('/system/identity/print'),
        session.run('/system/resource/print'),
        safeRun(session, '/ip/hotspot/active/print'),
        safeRun(session, '/ip/hotspot/user/print'),
        safeRun(session, '/ppp/active/print'),
        safeRun(session, '/ppp/secret/print'),
        safeRun(session, '/ip/dhcp-server/lease/print'),
      ]);

    const identity = identityRows?.[0]?.name ?? null;
    const res = resourceRows?.[0] ?? {};
    const cpuLoadPercent = toNumberOrNull(res['cpu-load']);
    const cpuCount = toNumberOrNull(res['cpu-count']);
    const freeMemoryBytes = toNumberOrNull(res['free-memory']);
    const totalMemoryBytes = toNumberOrNull(res['total-memory']);
    const ramUsedPercent =
      freeMemoryBytes !== null && totalMemoryBytes !== null && totalMemoryBytes > 0
        ? Math.round(((totalMemoryBytes - freeMemoryBytes) / totalMemoryBytes) * 1000) / 10
        : null;

    const counts = computeSubscriberCounts({
      hotspotActive,
      hotspotUsers,
      pppActive,
      pppSecrets,
      dhcpLeases,
    });

    return {
      networkId,
      networkName,
      host: params.host,
      port: params.port,
      status: 'connected' as const,
      routerName: identity,
      routerOsVersion: res.version ?? null,
      boardName: res['board-name'] ?? null,
      architecture: res['architecture-name'] ?? null,
      uptime: res.uptime ?? null,
      cpuLoadPercent,
      cpuCount,
      freeMemoryBytes,
      totalMemoryBytes,
      ramUsedPercent,
      totalSubscribers: counts.totalCount,
      activeSubscribers: counts.activeCount,
      inactiveSubscribers: counts.inactiveCount,
      inactiveSupported: counts.inactiveSupported,
      checkedAt,
      errorCode: null,
      errorMessage: null,
    };
  });
}

function computeSubscriberCounts(input: {
  hotspotActive: Record<string, string>[] | null;
  hotspotUsers: Record<string, string>[] | null;
  pppActive: Record<string, string>[] | null;
  pppSecrets: Record<string, string>[] | null;
  dhcpLeases: Record<string, string>[] | null;
}) {
  const { hotspotActive, hotspotUsers, pppActive, pppSecrets, dhcpLeases } = input;
  const activeNames = new Set<string>();

  const hasHotspotUsers = (hotspotUsers?.length ?? 0) > 0;
  const hasPppSecrets = (pppSecrets?.length ?? 0) > 0;
  const hasHotspotActive = (hotspotActive?.length ?? 0) > 0;
  const hasPppActive = (pppActive?.length ?? 0) > 0;

  if (hasHotspotUsers || hasPppSecrets || hasHotspotActive || hasPppActive) {
    let activeCount = 0;
    for (const row of hotspotActive ?? []) {
      activeCount++;
      if (row.user) activeNames.add(`hotspot:${row.user}`);
    }
    for (const row of pppActive ?? []) {
      activeCount++;
      if (row.name) activeNames.add(`ppp:${row.name}`);
    }

    if (hasHotspotUsers || hasPppSecrets) {
      let totalConfigured = 0;
      let inactiveCount = 0;

      for (const user of hotspotUsers ?? []) {
        if (user.name === 'default-trial') continue;
        totalConfigured++;
        if (!activeNames.has(`hotspot:${user.name}`)) {
          inactiveCount++;
        }
      }

      for (const secret of pppSecrets ?? []) {
        totalConfigured++;
        if (!activeNames.has(`ppp:${secret.name}`)) {
          inactiveCount++;
        }
      }

      const totalCount = Math.max(totalConfigured, activeCount);
      return {
        totalCount,
        activeCount,
        inactiveCount,
        inactiveSupported: true,
      };
    }

    return {
      totalCount: activeCount,
      activeCount,
      inactiveCount: null,
      inactiveSupported: false,
    };
  }

  if (dhcpLeases !== null) {
    const bound = dhcpLeases.filter((l) => l.status === 'bound').length;
    const total = dhcpLeases.length;
    return {
      totalCount: total,
      activeCount: bound,
      inactiveCount: total - bound,
      inactiveSupported: true,
    };
  }

  return {
    totalCount: null,
    activeCount: null,
    inactiveCount: null,
    inactiveSupported: false,
  };
}

export async function fetchSubscribersData(
  networkId: string,
  params: RouterConnectionParams
) {
  const checkedAt = new Date().toISOString();
  return withRouterSession(params, async (session) => {
    const [hotspotActive, hotspotUsers, pppActive, pppSecrets, dhcpLeases] =
      await Promise.all([
        safeRun(session, '/ip/hotspot/active/print'),
        safeRun(session, '/ip/hotspot/user/print'),
        safeRun(session, '/ppp/active/print'),
        safeRun(session, '/ppp/secret/print'),
        safeRun(session, '/ip/dhcp-server/lease/print'),
      ]);
    if (
      hotspotActive === null &&
      hotspotUsers === null &&
      pppActive === null &&
      pppSecrets === null &&
      dhcpLeases === null
    ) {
      throw createMikroTikError(
        'ROUTER_TRAP',
        'Router did not provide subscriber data for any supported service.'
      );
    }

    const subscribers: Array<{
      id: string;
      name: string;
      ipAddress: string | null;
      macAddress: string | null;
      uptime: string | null;
      rxBytes: number | null;
      txBytes: number | null;
      totalTrafficBytes: number | null;
      status: 'active' | 'inactive';
      source: 'hotspot' | 'ppp' | 'dhcp';
      serviceProfile: string | null;
    }> = [];

    const sourcesDetected = new Set<'hotspot' | 'ppp' | 'dhcp'>();
    const activeHotspotUsers = new Set<string>();
    const activePppUsers = new Set<string>();

    for (const row of hotspotActive ?? []) {
      sourcesDetected.add('hotspot');
      const name = row.user || row.address || row['mac-address'] || 'hotspot-client';
      if (row.user) activeHotspotUsers.add(row.user);
      const rx = toNumberOrNull(row['bytes-in']);
      const tx = toNumberOrNull(row['bytes-out']);
      subscribers.push({
        id: `hs-active-${row['.id'] ?? name}-${subscribers.length}`,
        name,
        ipAddress: row.address ?? null,
        macAddress: row['mac-address'] ?? null,
        uptime: row.uptime ?? null,
        rxBytes: rx,
        txBytes: tx,
        totalTrafficBytes: addOrNull(rx, tx),
        status: 'active',
        source: 'hotspot',
        serviceProfile: row.server ?? null,
      });
    }

    for (const row of hotspotUsers ?? []) {
      if (!row.name || row.name === 'default-trial') continue;
      sourcesDetected.add('hotspot');
      if (activeHotspotUsers.has(row.name)) continue;
      const rx = toNumberOrNull(row['bytes-in']);
      const tx = toNumberOrNull(row['bytes-out']);
      subscribers.push({
        id: `hs-user-${row['.id'] ?? row.name}`,
        name: row.name,
        ipAddress: row.address ?? null,
        macAddress: row['mac-address'] ?? null,
        uptime: row.uptime ?? null,
        rxBytes: rx,
        txBytes: tx,
        totalTrafficBytes: addOrNull(rx, tx),
        status: 'inactive',
        source: 'hotspot',
        serviceProfile: row.profile ?? null,
      });
    }

    for (const row of pppActive ?? []) {
      sourcesDetected.add('ppp');
      const name = row.name || row.address || 'ppp-session';
      if (row.name) activePppUsers.add(row.name);
      subscribers.push({
        id: `ppp-active-${row['.id'] ?? name}-${subscribers.length}`,
        name,
        ipAddress: row.address ?? null,
        macAddress: row['caller-id'] ?? null,
        uptime: row.uptime ?? null,
        rxBytes: null,
        txBytes: null,
        totalTrafficBytes: null,
        status: 'active',
        source: 'ppp',
        serviceProfile: row.service ?? null,
      });
    }

    for (const row of pppSecrets ?? []) {
      if (!row.name) continue;
      sourcesDetected.add('ppp');
      if (activePppUsers.has(row.name)) continue;
      subscribers.push({
        id: `ppp-secret-${row['.id'] ?? row.name}`,
        name: row.name,
        ipAddress: row['remote-address'] ?? null,
        macAddress: row['caller-id'] ?? null,
        uptime: null,
        rxBytes: null,
        txBytes: null,
        totalTrafficBytes: null,
        status: 'inactive',
        source: 'ppp',
        serviceProfile: row.profile ?? row.service ?? null,
      });
    }

    if (subscribers.length === 0 && dhcpLeases !== null) {
      for (const row of dhcpLeases) {
        sourcesDetected.add('dhcp');
        const isBound = row.status === 'bound';
        subscribers.push({
          id: `dhcp-${row['.id'] ?? row['mac-address'] ?? subscribers.length}`,
          name: row['host-name'] || row.comment || row['mac-address'] || row.address || 'dhcp-host',
          ipAddress: row.address ?? null,
          macAddress: row['mac-address'] ?? null,
          uptime: row['expires-after'] ?? null,
          rxBytes: null,
          txBytes: null,
          totalTrafficBytes: null,
          status: isBound ? 'active' : 'inactive',
          source: 'dhcp',
          serviceProfile: row.server ?? null,
        });
      }
    }

    const counts = computeSubscriberCounts({
      hotspotActive,
      hotspotUsers,
      pppActive,
      pppSecrets,
      dhcpLeases,
    });

    return {
      networkId,
      status: 'connected' as const,
      totalCount: counts.totalCount,
      activeCount: counts.activeCount,
      inactiveCount: counts.inactiveCount,
      inactiveSupported: counts.inactiveSupported,
      sourcesDetected: Array.from(sourcesDetected),
      subscribers,
      checkedAt,
      errorCode: null,
      errorMessage: null,
    };
  });
}

export async function fetchVlansData(
  networkId: string,
  params: RouterConnectionParams
) {
  const checkedAt = new Date().toISOString();
  return withRouterSession(params, async (session) => {
    const vlanRows = await session.run('/interface/vlan/print');
    const vlans = vlanRows.map((row, idx) => ({
      id: row['.id'] ?? `vlan-${idx}`,
      name: row.name ?? `vlan-${idx}`,
      vlanId: toNumberOrNull(row['vlan-id']),
      interfaceName: row.interface ?? null,
      mtu: toNumberOrNull(row.mtu),
      running: row.running !== undefined ? row.running === 'true' : null,
      disabled: row.disabled !== undefined ? row.disabled === 'true' : null,
      comment: row.comment ?? null,
    }));

    return {
      networkId,
      status: 'connected' as const,
      vlans,
      checkedAt,
      errorCode: null,
      errorMessage: null,
    };
  });
}

export async function fetchTrafficData(
  networkId: string,
  params: RouterConnectionParams,
  requestedInterface?: string
) {
  if (
    requestedInterface !== undefined &&
    (requestedInterface.length < 1 ||
      requestedInterface.length > 128 ||
      /[\p{Cc}]/u.test(requestedInterface))
  ) {
    throw createMikroTikError('INVALID_INPUT', 'Interface name is invalid.');
  }
  const checkedAt = new Date().toISOString();
  return withRouterSession(params, async (session) => {
    const interfaceRows = await safeRun(session, '/interface/print');
    if (interfaceRows === null) {
      throw createMikroTikError('ROUTER_TRAP', 'Router did not provide interface data.');
    }
    const interfaces = (interfaceRows ?? []).map((row) => ({
      name: row.name ?? 'unknown',
      type: row.type ?? null,
      running: row.running === 'true',
      disabled: row.disabled === 'true',
      rxBytes: toNumberOrNull(row['rx-byte']),
      txBytes: toNumberOrNull(row['tx-byte']),
    }));

    if (
      requestedInterface !== undefined &&
      !interfaces.some((i) => i.name === requestedInterface)
    ) {
      throw createMikroTikError('INVALID_INPUT', 'Requested interface was not found.');
    }
    const targetInterface =
      requestedInterface ??
      interfaces.find((i) => i.running && !i.disabled)?.name ??
      interfaces[0]?.name ??
      null;

    let currentSample: LiveTrafficSample | null = null;
    if (targetInterface) {
      const monitorRows = await safeRun(session, '/interface/monitor-traffic', [
        `=interface=${targetInterface}`,
        '=once=',
      ]);
      const row = monitorRows?.[0];
      if (row) {
        const rxBps = toNumberOrNull(row['rx-bits-per-second']);
        const txBps = toNumberOrNull(row['tx-bits-per-second']);
        if (rxBps !== null && txBps !== null) {
          const now = new Date();
          const label = now.toLocaleTimeString('en-GB', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          currentSample = {
            timestamp: now.toISOString(),
            label,
            interfaceName: targetInterface,
            rxBitsPerSecond: rxBps,
            txBitsPerSecond: txBps,
          };
          appendTrafficSample(networkId, currentSample);
        }
      }
    }

    const allHistory = getNetworkTrafficHistory(networkId).filter(
      (s) => !targetInterface || s.interfaceName === targetInterface
    );

    return {
      networkId,
      status: 'connected' as const,
      interfaces,
      selectedInterface: targetInterface,
      currentSample,
      history: allHistory,
      hasEnoughHistory: allHistory.length >= 2,
      checkedAt,
      errorCode: null,
      errorMessage: null,
    };
  });
}
