import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('legacy networks remain unclaimed and network operations are owner-scoped', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'netmind-owner-test-'));
  const originalCwd = process.cwd();
  process.chdir(tempRoot);

  try {
    const storage = await import(`../server/storage.ts?ownership=${Date.now()}`);

    const ownerA = '123456';
    const ownerB = '789012';
    const created = await storage.createNetwork({
      ownerTelegramUserId: ownerA,
      name: 'Owner A Network',
      host: '192.168.1.1',
      port: 8728,
      username: 'api-user',
      password: 'router-secret',
      useTls: false,
    });

    assert.equal(storage.listNetworks(ownerA).length, 1);
    assert.equal(storage.listNetworks(ownerB).length, 0);
    assert.ok(storage.getNetworkWithCredentials(created.id, ownerA));
    assert.equal(storage.getNetworkWithCredentials(created.id, ownerB), null);
    assert.equal(storage.getPublicNetworkById(created.id, ownerB), null);
    assert.equal(await storage.updateNetwork(created.id, ownerB, {
      name: 'Intruder',
      host: '192.168.1.1',
      port: 8728,
      username: 'intruder',
    }), null);
    assert.equal(await storage.deleteNetwork(created.id, ownerB), false);

    const publicJson = JSON.stringify(storage.getPublicNetworkById(created.id, ownerA));
    assert.doesNotMatch(publicJson, /router-secret|password|encrypted|master/i);

    fs.mkdirSync(path.join(tempRoot, 'data'), { recursive: true });
    const records = JSON.parse(
      fs.readFileSync(path.join(tempRoot, 'data', 'networks.json'), 'utf8')
    ) as Array<Record<string, unknown>>;
    delete records[0].ownerTelegramUserId;
    fs.writeFileSync(
      path.join(tempRoot, 'data', 'networks.json'),
      JSON.stringify(records, null, 2),
      { mode: 0o600 }
    );

    assert.equal(storage.listNetworks(ownerA).length, 0);
    assert.equal(storage.listNetworks(ownerB).length, 0);
    assert.equal(storage.getNetworkWithCredentials(created.id, ownerA), null);
    assert.equal(storage.getNetworkWithCredentials(created.id, ownerB), null);
    assert.equal(await storage.updateNetwork(created.id, ownerA, {
      name: 'Legacy',
      host: '192.168.1.1',
      port: 8728,
      username: 'api-user',
    }), null);
    assert.equal(await storage.deleteNetwork(created.id, ownerA), false);
  } finally {
    process.chdir(originalCwd);
  }
});
