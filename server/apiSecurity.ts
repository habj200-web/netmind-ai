import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface ApiRateLimitOptions {
  windowMs?: number;
  generalLimit?: number;
  strictLimit?: number;
  keyGenerator?: (req: Request) => string;
  now?: () => number;
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Download-Options', 'noopen');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  next();
}

function isStrictEndpoint(req: Request): boolean {
  const path = req.originalUrl.split('?', 1)[0];
  return (
    req.method === 'POST' ||
    req.method === 'PUT' ||
    req.method === 'PATCH' ||
    req.method === 'DELETE' ||
    /\/networks\/test-connection(?:\/|$)/.test(path)
  );
}

export function createApiRateLimiter(options: ApiRateLimitOptions = {}) {
  const windowMs = options.windowMs ?? 60_000;
  const generalLimit = options.generalLimit ?? 120;
  const strictLimit = options.strictLimit ?? 10;
  const keyGenerator = options.keyGenerator ?? ((req: Request) => req.ip || 'unknown');
  const now = options.now ?? Date.now;
  const buckets = new Map<string, RateLimitBucket>();
  let requestsSinceCleanup = 0;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (/^\/api\/health\/?$/.test(req.originalUrl.split('?', 1)[0])) {
      next();
      return;
    }

    const currentTime = now();
    if (++requestsSinceCleanup >= 128 || buckets.size >= 10_000) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= currentTime) {
          buckets.delete(key);
        }
      }
      requestsSinceCleanup = 0;
      if (buckets.size >= 10_000) {
        buckets.delete(buckets.keys().next().value as string);
      }
    }

    const strict = isStrictEndpoint(req);
    const key = `${strict ? 'strict' : 'general'}:${keyGenerator(req)}`;
    const bucket = buckets.get(key);
    const current =
      !bucket || bucket.resetAt <= currentTime
        ? { count: 0, resetAt: currentTime + windowMs }
        : bucket;
    const limit = strict ? strictLimit : generalLimit;
    current.count++;
    buckets.set(key, current);
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - current.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil(current.resetAt / 1000)));

    if (current.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((current.resetAt - currentTime) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        errorCode: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
      });
      return;
    }
    next();
  };
}

export const apiErrorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) {
    return;
  }
  const status =
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status >= 400 &&
    error.status < 500
      ? error.status
      : 500;
  const body =
    status === 413
      ? { errorCode: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.' }
      : status === 400
        ? { errorCode: 'INVALID_REQUEST', message: 'Request could not be processed.' }
        : { errorCode: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' };
  res.status(status).json(body);
};
