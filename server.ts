import 'dotenv/config';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import fs from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { apiErrorHandler, createApiRateLimiter, securityHeaders } from './server/apiSecurity.ts';
import { validateEncryptionConfig } from './server/crypto.ts';
import { generateNetworkAssistantReply } from './server/gemini.ts';
import { createTelegramWebhookRouter } from './server/telegramBotHandler.ts';
import {
  getDemoMonitoringSnapshot,
  getDemoNetworks,
  getDemoSubscribersData,
  getDemoTrafficData,
  getDemoVlansData,
  isDemoNetworkId,
} from './server/demoSimulator.ts';
import {
  clearNetworkTrafficHistory,
  fetchMonitoringSnapshot,
  fetchSubscribersData,
  fetchTrafficData,
  fetchVlansData,
  isValidRouterHost,
  testRouterConnection,
  type MikroTikError,
} from './server/mikrotik.ts';
import {
  createNetwork,
  deleteNetwork,
  getNetworkWithCredentials,
  getPublicNetworkById,
  listNetworks,
  updateNetwork,
  updateNetworkStatus,
} from './server/storage.ts';
import {
  telegramAuthMiddleware,
  validateTelegramProductionConfig,
} from './server/telegramAuth.ts';

const DEFAULT_PORT = 3000;
const MAX_TRUSTED_PROXY_HOPS = 5;

export function resolveServerHost(env: NodeJS.ProcessEnv = process.env): string {
  const configuredHost = env.SERVER_HOST?.trim();
  if (!configuredHost) return '0.0.0.0';
  if (isIP(configuredHost) === 0) {
    throw new Error('SERVER_HOST must be a valid IPv4 or IPv6 bind address.');
  }
  return configuredHost;
}
const SHUTDOWN_TIMEOUT_MS = 10_000;

export interface CreateAppOptions {
  serveFrontend?: boolean;
  trustProxyHops?: number;
  webhookSecret?: string;
  miniAppUrl?: string;
}

function asyncRoute(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

function validateNetworkFields(
  body: unknown,
  options: { requireName: boolean; requirePassword: boolean }
): {
  valid: boolean;
  error?: string;
  data?: {
    name: string;
    host: string;
    port: number;
    username: string;
    password: string;
    useTls: boolean;
  };
} {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }
  const fields = body as Record<string, unknown>;
  const host = typeof fields.host === 'string' ? fields.host : '';
  const useTls = fields.useTls === undefined ? true : fields.useTls;
  if (typeof useTls !== 'boolean') {
    return { valid: false, error: 'TLS configuration must be a boolean.' };
  }
  const defaultPort = useTls ? 8729 : 8728;
  const portRaw =
    fields.port !== undefined && fields.port !== ''
      ? typeof fields.port === 'number' ||
        (typeof fields.port === 'string' && /^\d+$/.test(fields.port))
        ? Number(fields.port)
        : Number.NaN
      : defaultPort;
  const username = typeof fields.username === 'string' ? fields.username.trim() : '';
  const password = typeof fields.password === 'string' ? fields.password : '';
  const networkName = typeof fields.name === 'string' ? fields.name.trim() : '';

  if (fields.name !== undefined && typeof fields.name !== 'string') {
    return { valid: false, error: 'Network name must be a string.' };
  }
  if (options.requireName && !networkName) {
    return { valid: false, error: 'Network name is required (1–80 characters).' };
  }
  if (networkName.length > 80 || /[\p{Cc}]/u.test(networkName)) {
    return { valid: false, error: 'Network name must not exceed 80 characters or contain controls.' };
  }
  if (!isValidRouterHost(host)) {
    return { valid: false, error: 'A valid router IP address or hostname is required.' };
  }
  if (!Number.isInteger(portRaw) || portRaw < 1 || portRaw > 65535) {
    return { valid: false, error: 'Port must be an integer between 1 and 65535.' };
  }
  if (!username || username.length > 120 || /[\p{Cc}]/u.test(username)) {
    return { valid: false, error: 'Router API username is required.' };
  }
  if (typeof fields.username !== 'string') {
    return { valid: false, error: 'Router API username must be a string.' };
  }
  if (options.requirePassword && !password) {
    return { valid: false, error: 'Router API password is required.' };
  }
  if (fields.password !== undefined && typeof fields.password !== 'string') {
    return { valid: false, error: 'Router API password must be a string.' };
  }
  if (password.length > 1024) {
    return { valid: false, error: 'Router API password must not exceed 1024 characters.' };
  }
  if (useTls === false && process.env.MIKROTIK_ALLOW_PLAINTEXT !== 'true') {
    return {
      valid: false,
      error: 'Plaintext RouterOS API connections require MIKROTIK_ALLOW_PLAINTEXT=true.',
    };
  }

  return {
    valid: true,
    data: {
      name: networkName,
      host,
      port: portRaw,
      username,
      password,
      useTls,
    },
  };
}

function parseChatRequest(body: unknown):
  | { valid: false }
  | {
      valid: true;
      message: string;
      language: 'en' | 'ar';
      history: Array<{ role: 'user' | 'assistant'; content: string }>;
    } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { valid: false };
  }
  const input = body as Record<string, unknown>;
  if (typeof input.message !== 'string' || !input.message.trim() || input.message.length > 4000) {
    return { valid: false };
  }
  if (input.language !== undefined && input.language !== 'en' && input.language !== 'ar') {
    return { valid: false };
  }
  const history = input.history === undefined ? [] : input.history;
  if (
    !Array.isArray(history) ||
    history.length > 20 ||
    history.some(
      (item) =>
        typeof item !== 'object' ||
        item === null ||
        Array.isArray(item) ||
        !('role' in item) ||
        (item.role !== 'user' && item.role !== 'assistant') ||
        !('content' in item) ||
        typeof item.content !== 'string' ||
        item.content.length > 4000
    )
  ) {
    return { valid: false };
  }
  return {
    valid: true,
    message: input.message.trim(),
    language: input.language === 'en' ? 'en' : 'ar',
    history: history.slice(-6) as Array<{ role: 'user' | 'assistant'; content: string }>,
  };
}

function extractMikroTikError(err: unknown): { code: string; message: string } {
  const mtErr = err as Partial<MikroTikError>;
  const knownCodes: MikroTikError['code'][] = [
    'INVALID_INPUT',
    'AUTH_FAILED',
    'CONNECTION_REFUSED',
    'TIMEOUT',
    'UNREACHABLE',
    'ROUTER_TRAP',
    'PROTOCOL_ERROR',
    'READ_ONLY_POLICY_VIOLATION',
  ];
  const code = knownCodes.includes(mtErr?.code as MikroTikError['code'])
    ? (mtErr.code as MikroTikError['code'])
    : 'UNREACHABLE';
  const message =
    code !== 'UNREACHABLE' && err instanceof Error
      ? err.message
      : 'Unable to reach MikroTik router.';
  return { code, message };
}

function getAuthenticatedOwnerId(req: Request, res: Response): string | null {
  const userId = req.telegramContext?.userId;
  if (typeof userId !== 'number' || !Number.isSafeInteger(userId) || userId <= 0) {
    res.status(401).json({
      errorCode: 'TELEGRAM_AUTH_FAILED',
      message: 'A verified Telegram user is required.',
    });
    return null;
  }
  return String(userId);
}

function resolveTrustProxyHops(
  configured: number | undefined,
  env: NodeJS.ProcessEnv
): number {
  if (configured !== undefined) {
    if (
      !Number.isSafeInteger(configured) ||
      configured < 0 ||
      configured > MAX_TRUSTED_PROXY_HOPS
    ) {
      throw new Error(`Trusted proxy hops must be between 0 and ${MAX_TRUSTED_PROXY_HOPS}.`);
    }
    return configured;
  }

  const raw = env.TRUST_PROXY_HOPS?.trim();
  if (!raw) {
    return env.NODE_ENV === 'production' ? 1 : 0;
  }
  if (!/^(0|[1-5])$/.test(raw)) {
    throw new Error(`TRUST_PROXY_HOPS must be an integer between 0 and ${MAX_TRUSTED_PROXY_HOPS}.`);
  }
  return Number(raw);
}

function isKnownApiRoute(method: string, routePath: string): boolean {
  const normalizedMethod = method.toUpperCase();
  const candidates: Array<{ methods: readonly string[]; pattern: RegExp }> = [
    { methods: ['GET', 'HEAD'], pattern: /^\/health\/?$/ },
    { methods: ['GET'], pattern: /^\/networks\/?$/ },
    { methods: ['POST'], pattern: /^\/networks\/test-connection\/?$/ },
    { methods: ['POST'], pattern: /^\/networks\/?$/ },
    { methods: ['PUT', 'DELETE'], pattern: /^\/networks\/[^/]+\/?$/ },
    {
      methods: ['GET'],
      pattern: /^\/networks\/[^/]+\/(monitoring|subscribers|vlans|traffic)\/?$/,
    },
    { methods: ['POST'], pattern: /^\/networks\/[^/]+\/assistant\/chat\/?$/ },
    { methods: ['GET'], pattern: /^\/demo\/networks\/?$/ },
    {
      methods: ['GET'],
      pattern: /^\/demo\/networks\/[^/]+\/(monitoring|subscribers|vlans|traffic)\/?$/,
    },
    { methods: ['POST'], pattern: /^\/demo\/networks\/[^/]+\/assistant\/chat\/?$/ },
  ];
  return candidates.some(
    ({ methods, pattern }) =>
      methods.includes(normalizedMethod) && pattern.test(routePath)
  );
}

export async function createApp(options: CreateAppOptions = {}): Promise<Express> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustProxyHops(options.trustProxyHops, process.env));
  app.use(securityHeaders);
  app.use('/api', createApiRateLimiter());
  app.use(express.json({ limit: '256kb' }));

  app.use(
    '/api/telegram/webhook',
    createTelegramWebhookRouter({
      webhookSecret: options.webhookSecret,
      miniAppUrl: options.miniAppUrl,
    })
  );

  const api = express.Router();
  api.use(telegramAuthMiddleware);

  api.get('/health', (req, res) => {
    res.json({
      ok: true,
      service: 'NetMind AI API',
      readOnlyMode: true,
      telegramContext: req.telegramContext ?? { mode: 'development_fallback' },
      telegramBotConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  api.get('/networks', (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const networks = listNetworks(ownerId);
    res.json({ networks });
  });

  api.post('/networks/test-connection', asyncRoute(async (req, res) => {
    const parsed = validateNetworkFields(req.body ?? {}, {
      requireName: false,
      requirePassword: true,
    });
    if (!parsed.valid || !parsed.data) {
      res.status(400).json({
        success: false,
        errorCode: 'INVALID_INPUT',
        message: parsed.error,
        checkedAt: new Date().toISOString(),
      });
      return;
    }

    try {
      const result = await testRouterConnection(parsed.data);
      res.json({
        ...result,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      const { code, message } = extractMikroTikError(err);
      const status = code === 'AUTH_FAILED' ? 401 : 502;
      res.status(status).json({
        success: false,
        routerIdentity: null,
        routerVersion: null,
        boardName: null,
        uptime: null,
        checkedAt: new Date().toISOString(),
        errorCode: code,
        message,
      });
    }
  }));

  api.post('/networks', asyncRoute(async (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const parsed = validateNetworkFields(req.body ?? {}, {
      requireName: true,
      requirePassword: true,
    });
    if (!parsed.valid || !parsed.data) {
      res.status(400).json({
        errorCode: 'INVALID_INPUT',
        message: parsed.error,
      });
      return;
    }

    try {
      const testResult = await testRouterConnection(parsed.data);
      const saved = await createNetwork({
        ...parsed.data,
        ownerTelegramUserId: ownerId,
        lastStatus: 'connected',
        routerIdentity: testResult.routerIdentity,
        routerVersion: testResult.routerVersion,
      });
      res.status(201).json({ network: saved });
    } catch (err) {
      const { code, message } = extractMikroTikError(err);
      const status = code === 'AUTH_FAILED' ? 401 : 502;
      res.status(status).json({
        errorCode: code,
        message,
      });
    }
  }));

  api.put('/networks/:id', asyncRoute(async (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const { id } = req.params;
    const existing = getNetworkWithCredentials(id, ownerId);
    if (!existing) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Network not found.',
      });
      return;
    }

    const parsed = validateNetworkFields(req.body ?? {}, {
      requireName: true,
      requirePassword: false,
    });
    if (!parsed.valid || !parsed.data) {
      res.status(400).json({
        errorCode: 'INVALID_INPUT',
        message: parsed.error,
      });
      return;
    }

    const effectivePassword = parsed.data.password || existing.password;
    try {
      const testResult = await testRouterConnection({
        ...parsed.data,
        password: effectivePassword,
      });
      const updated = await updateNetwork(id, ownerId, {
        ...parsed.data,
        password: parsed.data.password || undefined,
      });
      if (updated) {
        await updateNetworkStatus(id, ownerId, 'connected', {
          error: null,
          routerIdentity: testResult.routerIdentity,
          routerVersion: testResult.routerVersion,
        });
      }
      res.json({ network: getPublicNetworkById(id, ownerId) });
    } catch (err) {
      const { code, message } = extractMikroTikError(err);
      const status = code === 'AUTH_FAILED' ? 401 : 502;
      res.status(status).json({
        errorCode: code,
        message,
      });
    }
  }));

  api.delete('/networks/:id', asyncRoute(async (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const { id } = req.params;
    const deleted = await deleteNetwork(id, ownerId);
    if (!deleted) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Network not found.',
      });
      return;
    }
    clearNetworkTrafficHistory(id);
    res.json({ deleted: true, id });
  }));

  api.get('/networks/:id/monitoring', asyncRoute(async (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const { id } = req.params;
    const creds = getNetworkWithCredentials(id, ownerId);
    if (!creds) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Network not found.',
      });
      return;
    }

    try {
      const snapshot = await fetchMonitoringSnapshot(id, creds.name, creds);
      await updateNetworkStatus(id, ownerId, 'connected', {
        error: null,
        routerIdentity: snapshot.routerName,
        routerVersion: snapshot.routerOsVersion,
      });
      res.json(snapshot);
    } catch (err) {
      const { code, message } = extractMikroTikError(err);
      await updateNetworkStatus(id, ownerId, 'disconnected', { error: message });
      res.json({
        networkId: id,
        networkName: creds.name,
        host: creds.host,
        port: creds.port,
        status: 'disconnected',
        routerName: null,
        routerOsVersion: null,
        boardName: null,
        architecture: null,
        uptime: null,
        cpuLoadPercent: null,
        cpuCount: null,
        freeMemoryBytes: null,
        totalMemoryBytes: null,
        ramUsedPercent: null,
        totalSubscribers: null,
        activeSubscribers: null,
        inactiveSubscribers: null,
        inactiveSupported: false,
        checkedAt: new Date().toISOString(),
        errorCode: code,
        errorMessage: message,
      });
    }
  }));

  api.get('/networks/:id/subscribers', asyncRoute(async (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const { id } = req.params;
    const creds = getNetworkWithCredentials(id, ownerId);
    if (!creds) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Network not found.',
      });
      return;
    }

    try {
      const data = await fetchSubscribersData(id, creds);
      res.json(data);
    } catch (err) {
      const { code, message } = extractMikroTikError(err);
      res.json({
        networkId: id,
        status: 'disconnected',
        totalCount: null,
        activeCount: null,
        inactiveCount: null,
        inactiveSupported: false,
        sourcesDetected: [],
        subscribers: [],
        checkedAt: new Date().toISOString(),
        errorCode: code,
        errorMessage: message,
      });
    }
  }));

  api.get('/networks/:id/vlans', asyncRoute(async (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const { id } = req.params;
    const creds = getNetworkWithCredentials(id, ownerId);
    if (!creds) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Network not found.',
      });
      return;
    }

    try {
      const data = await fetchVlansData(id, creds);
      res.json(data);
    } catch (err) {
      const { code, message } = extractMikroTikError(err);
      res.json({
        networkId: id,
        status: 'disconnected',
        vlans: [],
        checkedAt: new Date().toISOString(),
        errorCode: code,
        errorMessage: message,
      });
    }
  }));

  api.get('/networks/:id/traffic', asyncRoute(async (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const { id } = req.params;
    const creds = getNetworkWithCredentials(id, ownerId);
    if (!creds) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Network not found.',
      });
      return;
    }

    if (
      req.query.interface !== undefined &&
      typeof req.query.interface !== 'string'
    ) {
      res.status(400).json({
        errorCode: 'INVALID_INPUT',
        message: 'Interface name is invalid.',
      });
      return;
    }
    const requestedInterface =
      typeof req.query.interface === 'string' ? req.query.interface.trim() : undefined;
    if (
      requestedInterface !== undefined &&
      (requestedInterface.length < 1 ||
        requestedInterface.length > 128 ||
        /[\p{Cc}]/u.test(requestedInterface))
    ) {
      res.status(400).json({
        errorCode: 'INVALID_INPUT',
        message: 'Interface name is invalid.',
      });
      return;
    }

    try {
      const data = await fetchTrafficData(id, creds, requestedInterface);
      res.json(data);
    } catch (err) {
      const { code, message } = extractMikroTikError(err);
      if (code === 'INVALID_INPUT') {
        res.status(400).json({ errorCode: code, message });
        return;
      }
      res.json({
        networkId: id,
        status: 'disconnected',
        interfaces: [],
        selectedInterface: requestedInterface ?? null,
        currentSample: null,
        history: [],
        hasEnoughHistory: false,
        checkedAt: new Date().toISOString(),
        errorCode: code,
        errorMessage: message,
      });
    }
  }));

  api.post('/networks/:id/assistant/chat', asyncRoute(async (req, res) => {
    const ownerId = getAuthenticatedOwnerId(req, res);
    if (!ownerId) return;
    const { id } = req.params;
    const creds = getNetworkWithCredentials(id, ownerId);
    if (!creds) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Network not found.',
      });
      return;
    }

    const chat = parseChatRequest(req.body);
    if (!chat.valid) {
      res.status(400).json({
        errorCode: 'INVALID_INPUT',
        message: 'Chat message, language, or history is invalid.',
      });
      return;
    }
    const { message, language, history } = chat;

    const checkedAt = new Date().toISOString();
    let telemetryContext: Record<string, unknown>;
    let routerStatus: 'connected' | 'disconnected' = 'disconnected';

    try {
      const [monitoring, subscribers, vlans, traffic] = await Promise.all([
        fetchMonitoringSnapshot(id, creds.name, creds),
        fetchSubscribersData(id, creds),
        fetchVlansData(id, creds),
        fetchTrafficData(id, creds),
      ]);
      routerStatus = 'connected';
      await updateNetworkStatus(id, ownerId, 'connected', {
        error: null,
        routerIdentity: monitoring.routerName,
        routerVersion: monitoring.routerOsVersion,
      });

      const topSubscribersByTraffic = [...subscribers.subscribers]
        .filter((s) => s.totalTrafficBytes !== null)
        .sort((a, b) => (b.totalTrafficBytes ?? 0) - (a.totalTrafficBytes ?? 0))
        .slice(0, 15);

      telemetryContext = {
        networkName: creds.name,
        host: creds.host,
        port: creds.port,
        routerStatus: 'connected',
        checkedAt,
        monitoring,
        subscribersSummary: {
          totalCount: subscribers.totalCount,
          activeCount: subscribers.activeCount,
          inactiveCount: subscribers.inactiveCount,
          inactiveSupported: subscribers.inactiveSupported,
          sourcesDetected: subscribers.sourcesDetected,
          topConsumersByBytes: topSubscribersByTraffic,
          sampleSubscribers: subscribers.subscribers.slice(0, 30),
        },
        vlans: vlans.vlans,
        traffic: {
          selectedInterface: traffic.selectedInterface,
          currentSample: traffic.currentSample,
          historyCount: traffic.history.length,
          hasEnoughHistory: traffic.hasEnoughHistory,
          recentSamples: traffic.history.slice(-10),
          interfaces: traffic.interfaces,
        },
      };
    } catch (err) {
      const { code, message: errMsg } = extractMikroTikError(err);
      await updateNetworkStatus(id, ownerId, 'disconnected', { error: errMsg });
      telemetryContext = {
        networkName: creds.name,
        host: creds.host,
        port: creds.port,
        routerStatus: 'disconnected',
        checkedAt,
        connectionErrorCode: code,
        connectionErrorMessage: errMsg,
        monitoring: null,
        subscribers: null,
        vlans: null,
        traffic: null,
      };
    }

    try {
      const reply = await generateNetworkAssistantReply({
        question: message,
        language,
        history,
        telemetryContext,
      });
      res.json({
        reply,
        checkedAt,
        routerStatus,
        networkName: creds.name,
      });
    } catch (err) {
      res.status(502).json({
        errorCode: 'GEMINI_ERROR',
        message: 'Gemini AI service request failed.',
      });
    }
  }));

  // =========================================================================
  // ISOLATED VIRTUAL DEMO MODE ROUTES (/api/demo/*)
  // Never reads or writes real saved networks, never opens real RouterOS sockets.
  // =========================================================================

  api.get('/demo/networks', (_req, res) => {
    res.json({ networks: getDemoNetworks() });
  });

  api.get('/demo/networks/:id/monitoring', (req, res) => {
    if (!isDemoNetworkId(req.params.id)) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Demo network not found.',
      });
      return;
    }
    res.json(getDemoMonitoringSnapshot());
  });

  api.get('/demo/networks/:id/subscribers', (req, res) => {
    if (!isDemoNetworkId(req.params.id)) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Demo network not found.',
      });
      return;
    }
    res.json(getDemoSubscribersData());
  });

  api.get('/demo/networks/:id/vlans', (req, res) => {
    if (!isDemoNetworkId(req.params.id)) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Demo network not found.',
      });
      return;
    }
    res.json(getDemoVlansData());
  });

  api.get('/demo/networks/:id/traffic', (req, res) => {
    if (!isDemoNetworkId(req.params.id)) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Demo network not found.',
      });
      return;
    }
    const requestedInterface =
      typeof req.query.interface === 'string' ? req.query.interface.trim() : undefined;
    res.json(getDemoTrafficData(requestedInterface));
  });

  api.post('/demo/networks/:id/assistant/chat', asyncRoute(async (req, res) => {
    if (!isDemoNetworkId(req.params.id)) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'Demo network not found.',
      });
      return;
    }

    const chat = parseChatRequest(req.body);
    if (!chat.valid) {
      res.status(400).json({
        errorCode: 'INVALID_INPUT',
        message: 'Chat message, language, or history is invalid.',
      });
      return;
    }
    const { message, language, history } = chat;

    const monitoring = getDemoMonitoringSnapshot();
    const subscribers = getDemoSubscribersData();
    const vlans = getDemoVlansData();
    const traffic = getDemoTrafficData();
    const checkedAt = monitoring.checkedAt;

    const topSubscribersByTraffic = [...subscribers.subscribers]
      .sort((a, b) => (b.totalTrafficBytes ?? 0) - (a.totalTrafficBytes ?? 0))
      .slice(0, 10);

    const telemetryContext: Record<string, unknown> = {
      demoMode: true,
      networkName: monitoring.networkName,
      host: monitoring.host,
      port: monitoring.port,
      routerStatus: 'connected',
      checkedAt,
      monitoring,
      subscribersSummary: {
        totalCount: subscribers.totalCount,
        activeCount: subscribers.activeCount,
        inactiveCount: subscribers.inactiveCount,
        inactiveSupported: subscribers.inactiveSupported,
        sourcesDetected: subscribers.sourcesDetected,
        topConsumersByBytes: topSubscribersByTraffic,
        sampleSubscribers: subscribers.subscribers,
      },
      vlans: vlans.vlans,
      traffic: {
        selectedInterface: traffic.selectedInterface,
        currentSample: traffic.currentSample,
        historyCount: traffic.history.length,
        hasEnoughHistory: traffic.hasEnoughHistory,
        recentSamples: traffic.history.slice(-10),
        interfaces: traffic.interfaces,
      },
    };

    try {
      const reply = await generateNetworkAssistantReply({
        question: message,
        language,
        history,
        telemetryContext,
        isDemoMode: true,
      });
      res.json({
        reply,
        checkedAt,
        routerStatus: 'connected',
        networkName: monitoring.networkName,
      });
    } catch (err) {
      res.status(502).json({
        errorCode: 'GEMINI_ERROR',
        message: 'Gemini AI service request failed.',
      });
    }
  }));

  app.use('/api', (req, res, next) => {
    if (!isKnownApiRoute(req.method, req.path)) {
      res.status(404).json({
        errorCode: 'NOT_FOUND',
        message: 'API route not found.',
      });
      return;
    }
    next();
  });
  app.use('/api', api);
  app.use('/api', (_req, res) => {
    res.status(404).json({
      errorCode: 'NOT_FOUND',
      message: 'API route not found.',
    });
  });
  app.use(apiErrorHandler);

  if (options.serveFrontend !== false) {
    if (process.env.NODE_ENV !== 'production') {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        const indexPath = path.join(distDir, 'index.html');
        if (fs.existsSync(indexPath)) {
          res.sendFile(indexPath);
        } else {
          res.status(404).send('Production build not found. Run npm run build first.');
        }
      });
    }
  }

  return app;
}

function installShutdownHandlers(server: ReturnType<Express['listen']>): void {
  let shuttingDown = false;

  const shutdown = (signal: 'SIGINT' | 'SIGTERM') => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.info(`Received ${signal}; closing the HTTP server.`);

    const timeout = setTimeout(() => {
      console.error('Graceful shutdown timed out; closing active connections.');
      server.closeAllConnections();
    }, SHUTDOWN_TIMEOUT_MS);
    timeout.unref();

    server.close((error) => {
      clearTimeout(timeout);
      process.removeListener('SIGINT', handleSigint);
      process.removeListener('SIGTERM', handleSigterm);
      if (error) {
        console.error('HTTP server shutdown failed.');
        process.exitCode = 1;
        return;
      }
      console.info('HTTP server closed.');
    });
    server.closeIdleConnections();
  };

  const handleSigint = () => shutdown('SIGINT');
  const handleSigterm = () => shutdown('SIGTERM');
  process.once('SIGINT', handleSigint);
  process.once('SIGTERM', handleSigterm);
}

export async function startServer(): Promise<ReturnType<Express['listen']>> {
  const host = resolveServerHost();
  validateEncryptionConfig();
  validateTelegramProductionConfig();
  const app = await createApp();
  const parsedPort = Number(process.env.PORT);
  const port =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
      ? parsedPort
      : DEFAULT_PORT;
  const server = app.listen(port, host);
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  installShutdownHandlers(server);
  console.info(`NetMind AI server listening on port ${port}.`);
  return server;
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
  void startServer().catch(() => {
    console.error('Failed to start NetMind AI server.');
    process.exitCode = 1;
  });
}
