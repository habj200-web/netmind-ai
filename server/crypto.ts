import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const cachedKeys = new Map<string, Buffer>();

export function validateEncryptionConfig(env: NodeJS.ProcessEnv = process.env): void {
  const secret = env.ENCRYPTION_SECRET?.trim();
  if (env.NODE_ENV === 'production' && !secret) {
    throw new Error('ENCRYPTION_SECRET is required when NODE_ENV=production.');
  }
  if (secret && secret.length < 16) {
    throw new Error('ENCRYPTION_SECRET must contain at least 16 characters.');
  }
}

function getMasterKey(): Buffer {
  validateEncryptionConfig();
  const envSecret = process.env.ENCRYPTION_SECRET?.trim();
  if (envSecret) {
    const cacheId = `env:${envSecret}`;
    let key = cachedKeys.get(cacheId);
    if (!key) {
      key = crypto.createHash('sha256').update(envSecret).digest();
      cachedKeys.set(cacheId, key);
    }
    return key;
  }

  const dataDir = path.resolve(process.cwd(), 'data');
  const keyFile = path.join(dataDir, '.master.key');
  fs.mkdirSync(dataDir, { recursive: true });

  const cached = cachedKeys.get(keyFile);
  if (cached) {
    return cached;
  }

  if (fs.existsSync(keyFile)) {
    const raw = fs.readFileSync(keyFile, 'utf8').trim();
    if (!/^[a-f0-9]{64}$/i.test(raw)) {
      throw new Error('Local encryption key is invalid; refusing to replace it.');
    }
    const key = Buffer.from(raw, 'hex');
    cachedKeys.set(keyFile, key);
    return key;
  }

  const generated = crypto.randomBytes(32);
  try {
    fs.writeFileSync(keyFile, generated.toString('hex'), { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw new Error('Unable to create the local encryption key.');
    }
    const raw = fs.readFileSync(keyFile, 'utf8').trim();
    if (!/^[a-f0-9]{64}$/i.test(raw)) {
      throw new Error('Local encryption key is invalid; refusing to replace it.');
    }
    const key = Buffer.from(raw, 'hex');
    cachedKeys.set(keyFile, key);
    return key;
  }
  cachedKeys.set(keyFile, generated);
  return generated;
}

export function encryptSecret(plaintext: string): string {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted payload');
  }
  const [ivHex, tagHex, dataHex] = parts;
  if (
    !/^[a-f0-9]{24}$/i.test(ivHex) ||
    !/^[a-f0-9]{32}$/i.test(tagHex) ||
    !/^(?:[a-f0-9]{2})*$/i.test(dataHex)
  ) {
    throw new Error('Malformed encrypted payload');
  }
  const key = getMasterKey();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new Error('Encrypted value failed authentication.');
  }
}
