import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface VerifiedTelegramContext {
  mode: 'telegram_verified' | 'development_fallback';
  userId: number | null;
  username: string | null;
  firstName: string | null;
}

declare global {
  namespace Express {
    interface Request {
      telegramContext?: VerifiedTelegramContext;
    }
  }
}

export function validateTelegramProductionConfig(
  env: NodeJS.ProcessEnv = process.env
): void {
  if (env.NODE_ENV === 'production' && !env.TELEGRAM_BOT_TOKEN?.trim()) {
    throw new Error('TELEGRAM_BOT_TOKEN is required when NODE_ENV=production.');
  }
}

export function verifyTelegramInitData(
  initDataRaw: string,
  botToken: string
): { valid: boolean; user: Record<string, unknown> | null; reason?: string } {
  try {
    const params = new URLSearchParams(initDataRaw);
    const hash = params.get('hash');
    if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
      return { valid: false, user: null, reason: 'MISSING_HASH' };
    }

    const authDateStr = params.get('auth_date');
    if (!authDateStr) {
      return { valid: false, user: null, reason: 'MISSING_AUTH_DATE' };
    }
    const authDate = Number(authDateStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authDate) || authDate < 0) {
      return { valid: false, user: null, reason: 'INVALID_AUTH_DATE' };
    }
    if (authDate > nowSec) {
      return { valid: false, user: null, reason: 'FUTURE_AUTH_DATE' };
    }
    if (nowSec - authDate > 86400) {
      return { valid: false, user: null, reason: 'EXPIRED_INIT_DATA' };
    }

    const dataCheckPairs: string[] = [];
    for (const [key, value] of params.entries()) {
      if (key !== 'hash') {
        dataCheckPairs.push(`${key}=${value}`);
      }
    }
    dataCheckPairs.sort((a, b) => a.localeCompare(b));
    const dataCheckString = dataCheckPairs.join('\n');

    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();

    const calculatedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const hashBuf = Buffer.from(hash, 'hex');
    const calcBuf = Buffer.from(calculatedHash, 'hex');
    if (hashBuf.length !== calcBuf.length || !crypto.timingSafeEqual(hashBuf, calcBuf)) {
      return { valid: false, user: null, reason: 'INVALID_SIGNATURE' };
    }

    const userRaw = params.get('user');
    let user: Record<string, unknown> | null = null;
    if (userRaw) {
      user = JSON.parse(userRaw) as Record<string, unknown>;
    }

    return { valid: true, user };
  } catch {
    return { valid: false, user: null, reason: 'MALFORMED_INIT_DATA' };
  }
}

export function telegramAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const initData = req.header('X-Telegram-Init-Data') ?? '';
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';

  if (req.path === '/health') {
    req.telegramContext = {
      mode: 'development_fallback',
      userId: null,
      username: null,
      firstName: null,
    };
    next();
    return;
  }

  if (initData) {
    if (botToken) {
      const check = verifyTelegramInitData(initData, botToken);
      if (!check.valid) {
        res.status(401).json({
          errorCode: 'TELEGRAM_AUTH_FAILED',
          message: `Telegram initData validation failed (${check.reason ?? 'INVALID'})`,
        });
        return;
      }
      const userId = check.user?.id;
      if (typeof userId !== 'number' || !Number.isSafeInteger(userId) || userId <= 0) {
        res.status(401).json({
          errorCode: 'TELEGRAM_AUTH_FAILED',
          message: 'Telegram initData validation failed (MISSING_USER_ID)',
        });
        return;
      }
      req.telegramContext = {
        mode: 'telegram_verified',
        userId,
        username: typeof check.user?.username === 'string' ? check.user.username : null,
        firstName: typeof check.user?.first_name === 'string' ? check.user.first_name : null,
      };
      next();
      return;
    }
    res.status(401).json({
      errorCode: 'TELEGRAM_AUTH_FAILED',
      message: 'Telegram initData verification is unavailable because TELEGRAM_BOT_TOKEN is not configured.',
    });
    return;
  }

  res.status(401).json({
    errorCode: 'TELEGRAM_INIT_DATA_REQUIRED',
    message: 'Telegram WebApp initData is required.',
  });
}
