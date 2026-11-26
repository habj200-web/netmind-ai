import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { decryptSecret, encryptSecret, validateEncryptionConfig } from '../server/crypto.ts';

test('AES-GCM round-trips with unique IVs and rejects tampered ciphertext', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'netmind-crypto-test-'));
  const originalCwd = process.cwd();
  const originalSecret = process.env.ENCRYPTION_SECRET;
  delete process.env.ENCRYPTION_SECRET;
  process.chdir(tempRoot);
  try {
    const first = encryptSecret('router-password');
    const second = encryptSecret('router-password');
    assert.equal(decryptSecret(first), 'router-password');
    assert.equal(decryptSecret(second), 'router-password');
    assert.notEqual(first.split(':')[0], second.split(':')[0]);
    assert.ok(fs.existsSync(path.join(tempRoot, 'data', '.master.key')));

    const [iv, tag, data] = first.split(':');
    const replacement = data.endsWith('0') ? '1' : '0';
    assert.throws(
      () => decryptSecret(`${iv}:${tag}:${data.slice(0, -1)}${replacement}`),
      /failed authentication/
    );
    assert.throws(() => decryptSecret('not:a:ciphertext'), /Malformed encrypted payload/);
  } finally {
    process.chdir(originalCwd);
    if (originalSecret === undefined) {
      delete process.env.ENCRYPTION_SECRET;
    } else {
      process.env.ENCRYPTION_SECRET = originalSecret;
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('production requires an explicit encryption secret and local key files remain supported', () => {
  assert.throws(
    () => validateEncryptionConfig({ NODE_ENV: 'production' }),
    /ENCRYPTION_SECRET is required/
  );
  assert.doesNotThrow(() =>
    validateEncryptionConfig({
      NODE_ENV: 'production',
      ENCRYPTION_SECRET: 'stable-production-secret',
    })
  );
  assert.throws(
    () =>
      validateEncryptionConfig({
        NODE_ENV: 'production',
        ENCRYPTION_SECRET: 'short',
      }),
    /at least 16 characters/
  );

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'netmind-master-key-test-'));
  const originalCwd = process.cwd();
  const originalSecret = process.env.ENCRYPTION_SECRET;
  delete process.env.ENCRYPTION_SECRET;
  process.chdir(tempRoot);
  try {
    const dataDir = path.join(tempRoot, 'data');
    fs.mkdirSync(dataDir);
    const existingKey = 'a'.repeat(64);
    fs.writeFileSync(path.join(dataDir, '.master.key'), existingKey, { mode: 0o600 });
    const payload = encryptSecret('legacy-local-secret');
    assert.equal(decryptSecret(payload), 'legacy-local-secret');
    assert.equal(fs.readFileSync(path.join(dataDir, '.master.key'), 'utf8'), existingKey);
  } finally {
    process.chdir(originalCwd);
    if (originalSecret === undefined) {
      delete process.env.ENCRYPTION_SECRET;
    } else {
      process.env.ENCRYPTION_SECRET = originalSecret;
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('storage atomically persists concurrent writes without losing records', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'netmind-storage-queue-test-'));
  const originalCwd = process.cwd();
  const originalSecret = process.env.ENCRYPTION_SECRET;
  delete process.env.ENCRYPTION_SECRET;
  process.chdir(tempRoot);
  try {
    const storage = await import(`../server/storage.ts?concurrent=${Date.now()}`);
    const created = await Promise.all(
      Array.from({ length: 24 }, (_, index) =>
        storage.createNetwork({
          ownerTelegramUserId: 'owner-1',
          name: `Router ${index}`,
          host: '192.168.1.1',
          port: 8729,
          username: `operator-${index}`,
          password: `router-password-${index}`,
          useTls: true,
        })
      )
    );
    const rawPath = path.join(tempRoot, 'data', 'networks.json');
    const records = JSON.parse(fs.readFileSync(rawPath, 'utf8')) as Array<
      Record<string, unknown>
    >;
    assert.doesNotMatch(JSON.stringify(records), /router-password-\d+/);
    assert.equal(records.length, 24);
    assert.equal(new Set(records.map((record) => record.id)).size, 24);
    assert.equal(storage.listNetworks('owner-1').length, 24);
    assert.equal(storage.getNetworkWithCredentials(created[7].id, 'owner-1')?.password, 'router-password-7');
    await storage.updateNetworkStatus(created[7].id, 'owner-1', 'disconnected', {
      error: 'Router returned router-password-7 in an upstream message.',
    });
    const publicNetwork = JSON.stringify(
      storage.getPublicNetworkById(created[7].id, 'owner-1')
    );
    assert.doesNotMatch(publicNetwork, /router-password-7/);
    assert.match(publicNetwork, /\[REDACTED\]/);
    assert.deepEqual(
      fs.readdirSync(path.dirname(rawPath)).filter((name) => name.endsWith('.tmp')),
      []
    );

    const originalData = fs.readFileSync(rawPath, 'utf8');
    fs.writeFileSync(rawPath, '{invalid JSON');
    assert.throws(() => storage.listNetworks('owner-1'), /corrupt or unreadable/);
    assert.equal(fs.readFileSync(rawPath, 'utf8'), '{invalid JSON');
    assert.notEqual(fs.readFileSync(rawPath, 'utf8'), originalData);
  } finally {
    process.chdir(originalCwd);
    if (originalSecret === undefined) {
      delete process.env.ENCRYPTION_SECRET;
    } else {
      process.env.ENCRYPTION_SECRET = originalSecret;
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
