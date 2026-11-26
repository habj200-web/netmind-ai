import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  fetchMonitoringSnapshot,
  fetchSubscribersData,
  fetchTrafficData,
  testRouterConnection,
  withMikroTikTestTransport,
  withRouterSession,
  type RouterConnectionParams,
} from '../server/mikrotik.ts';
import { telegramAuthMiddleware } from '../server/telegramAuth.ts';

type MockCommandHandler = (command: string, args: string[]) => Buffer;

function encodeLength(length: number): Buffer {
  if (length < 0x80) return Buffer.from([length]);
  if (length < 0x4000) {
    const encoded = length | 0x8000;
    return Buffer.from([(encoded >>> 8) & 0xff, encoded & 0xff]);
  }
  if (length < 0x200000) {
    const encoded = length | 0xc00000;
    return Buffer.from([
      (encoded >>> 16) & 0xff,
      (encoded >>> 8) & 0xff,
      encoded & 0xff,
    ]);
  }
  if (length < 0x10000000) {
    const encoded = length | 0xe0000000;
    return Buffer.from([
      (encoded >>> 24) & 0xff,
      (encoded >>> 16) & 0xff,
      (encoded >>> 8) & 0xff,
      encoded & 0xff,
    ]);
  }
  const encoded = Buffer.allocUnsafe(5);
  encoded[0] = 0xf0;
  encoded.writeUInt32BE(length, 1);
  return encoded;
}

function encodeSentence(words: string[]): Buffer {
  return Buffer.concat([
    ...words.flatMap((word) => {
      const value = Buffer.from(word, 'utf8');
      return [encodeLength(value.length), value];
    }),
    Buffer.from([0]),
  ]);
}

function decodeLength(buffer: Buffer): { length: number; bytes: number } | null {
  if (!buffer.length) return null;
  const first = buffer[0];
  if ((first & 0x80) === 0) return { length: first, bytes: 1 };
  if ((first & 0xc0) === 0x80) {
    if (buffer.length < 2) return null;
    return { length: ((first & 0x3f) << 8) + buffer[1], bytes: 2 };
  }
  if ((first & 0xe0) === 0xc0) {
    if (buffer.length < 3) return null;
    return {
      length: ((first & 0x1f) << 16) + buffer[1] * 0x100 + buffer[2],
      bytes: 3,
    };
  }
  if ((first & 0xf0) === 0xe0) {
    if (buffer.length < 4) return null;
    return {
      length:
        ((first & 0x0f) << 24) +
        buffer[1] * 0x10000 +
        buffer[2] * 0x100 +
        buffer[3],
      bytes: 4,
    };
  }
  if (first === 0xf0) {
    if (buffer.length < 5) return null;
    return { length: buffer.readUInt32BE(1), bytes: 5 };
  }
  throw new Error('Invalid mock-client length prefix.');
}

function responseSentence(type: string, ...attributes: string[]): Buffer {
  return encodeSentence([type, ...attributes]);
}

function okResponse(...rows: string[][]): Buffer {
  return Buffer.concat([
    ...rows.map((row) => responseSentence('!re', ...row)),
    responseSentence('!done'),
  ]);
}

async function startMockRouter(handler: MockCommandHandler) {
  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    let words: string[] = [];
    const processBuffer = () => {
      while (buffer.length) {
        const prefix = decodeLength(buffer);
        if (!prefix) return;
        if (buffer.length < prefix.bytes + prefix.length) return;
        const word = buffer.subarray(prefix.bytes, prefix.bytes + prefix.length);
        buffer = buffer.subarray(prefix.bytes + prefix.length);
        if (prefix.length === 0) {
          const sentence = words;
          words = [];
          const command = sentence[0] ?? '';
          const response =
            command === '/login'
              ? responseSentence('!done')
              : handler(command, sentence.slice(1));
          for (let offset = 0; offset < response.length; offset += 997) {
            socket.write(response.subarray(offset, Math.min(offset + 997, response.length)));
          }
        } else {
          words.push(word.toString('utf8'));
        }
      }
    };
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      try {
        processBuffer();
      } catch {
        socket.destroy();
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return {
    port: address.port,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      ),
  };
}

const fakeCredentials = {
  username: 'unit-router-user',
  password: 'unit-router-password',
};

async function withRouterMock<T>(
  handler: MockCommandHandler,
  action: (params: RouterConnectionParams) => Promise<T>
): Promise<T> {
  const router = await startMockRouter(handler);
  const previous = process.env.MIKROTIK_ALLOW_PLAINTEXT;
  const previousPorts = process.env.MIKROTIK_ALLOWED_PORTS;
  process.env.MIKROTIK_ALLOW_PLAINTEXT = 'true';
  process.env.MIKROTIK_ALLOWED_PORTS = String(router.port);
  try {
    return await withMikroTikTestTransport(
      {
        resolve: async () => [{ address: '8.8.8.8', family: 4 }],
        connect: (_useTls, options) =>
          net.connect({ host: '127.0.0.1', port: options.port }),
      },
      () =>
        action({
          host: 'router.example.test',
          port: router.port,
          ...fakeCredentials,
          useTls: false,
          timeoutMs: 2000,
        })
    );
  } finally {
    if (previous === undefined) delete process.env.MIKROTIK_ALLOW_PLAINTEXT;
    else process.env.MIKROTIK_ALLOW_PLAINTEXT = previous;
    if (previousPorts === undefined) delete process.env.MIKROTIK_ALLOWED_PORTS;
    else process.env.MIKROTIK_ALLOWED_PORTS = previousPorts;
    await router.close();
  }
}

test('RouterOS reader handles split frames and two-, three-, and four-byte word lengths', async () => {
  const sizes = [200, 17_000, 2_100_000];
  let responseIndex = 0;
  await withRouterMock(
    () => {
      const name = 'x'.repeat(sizes[responseIndex++]);
      return okResponse([`=name=${name}`]);
    },
    async (params) => {
      await withRouterSession(params, async (session) => {
        for (const size of sizes) {
          const rows = await session.run('/system/identity/print');
          assert.equal(rows[0]?.name.length, size);
        }
      });
    }
  );
});

test('DNS validation pins the selected safe address to the socket without resolving again', async () => {
  const router = await startMockRouter(() =>
    okResponse(['=name=Pinned Router'])
  );
  const previousPlaintext = process.env.MIKROTIK_ALLOW_PLAINTEXT;
  const previousPorts = process.env.MIKROTIK_ALLOWED_PORTS;
  process.env.MIKROTIK_ALLOW_PLAINTEXT = 'true';
  process.env.MIKROTIK_ALLOWED_PORTS = String(router.port);
  let resolutionCount = 0;
  const socketHosts: Array<string | undefined> = [];

  try {
    const result = await withMikroTikTestTransport(
      {
        resolve: async () => {
          resolutionCount += 1;
          return resolutionCount === 1
            ? [{ address: '8.8.8.8', family: 4 }]
            : [{ address: '127.0.0.1', family: 4 }];
        },
        connect: (_useTls, options) => {
          socketHosts.push(options.host);
          return net.connect({ host: '127.0.0.1', port: options.port });
        },
      },
      () =>
        testRouterConnection({
          host: 'router.example.test',
          port: router.port,
          ...fakeCredentials,
          useTls: false,
        })
    );

    assert.equal(result.routerIdentity, 'Pinned Router');
    assert.equal(resolutionCount, 1);
    assert.deepEqual(socketHosts, ['8.8.8.8']);
  } finally {
    if (previousPlaintext === undefined) delete process.env.MIKROTIK_ALLOW_PLAINTEXT;
    else process.env.MIKROTIK_ALLOW_PLAINTEXT = previousPlaintext;
    if (previousPorts === undefined) delete process.env.MIKROTIK_ALLOWED_PORTS;
    else process.env.MIKROTIK_ALLOWED_PORTS = previousPorts;
    await router.close();
  }
});

test('system information and monitoring metrics tolerate missing or partial fields', async () => {
  const commands: string[] = [];
  await withRouterMock(
    (command) => {
      commands.push(command);
      if (command === '/system/identity/print') {
        return okResponse(['=name=Lab Router']);
      }
      if (command === '/system/resource/print') {
        return okResponse([
          '=version=7.15',
          '=cpu-load=not-a-number',
          '=free-memory=4096',
          '=total-memory=',
        ]);
      }
      return okResponse();
    },
    async (params) => {
      const connection = await testRouterConnection(params);
      assert.deepEqual(connection, {
        success: true,
        routerIdentity: 'Lab Router',
        routerVersion: '7.15',
        boardName: null,
        uptime: null,
      });
      const snapshot = await fetchMonitoringSnapshot('network-1', 'Lab', params);
      assert.equal(snapshot.routerName, 'Lab Router');
      assert.equal(snapshot.cpuLoadPercent, null);
      assert.equal(snapshot.ramUsedPercent, null);
      assert.equal(snapshot.totalSubscribers, 0);
    }
  );
  assert.ok(commands.includes('/system/resource/print'));
});

test('subscriber reader returns owner-independent RouterOS subscriber sources without NaN', async () => {
  await withRouterMock(
    (command) => {
      if (command === '/ip/hotspot/active/print') {
        return okResponse([
          '=user=hotspot-one',
          '=address=192.0.2.10',
          '=bytes-in=100',
          '=bytes-out=bad',
        ]);
      }
      if (command === '/ip/hotspot/user/print') {
        return okResponse(['=name=hotspot-one'], ['=name=hotspot-two']);
      }
      if (command === '/ppp/active/print') {
        return okResponse(['=name=ppp-one', '=address=192.0.2.20']);
      }
      if (command === '/ppp/secret/print') {
        return okResponse(['=name=ppp-two', '=profile=basic']);
      }
      if (command === '/ip/dhcp-server/lease/print') return okResponse();
      return responseSentence('!done');
    },
    async (params) => {
      const data = await fetchSubscribersData('network-2', params);
      assert.equal(data.totalCount, 3);
      assert.equal(data.activeCount, 2);
      assert.deepEqual(data.sourcesDetected, ['hotspot', 'ppp']);
      assert.ok(data.subscribers.some((subscriber) => subscriber.name === 'hotspot-two'));
      assert.ok(data.subscribers.every((subscriber) =>
        Object.values(subscriber).every((value) => typeof value !== 'number' || Number.isFinite(value))
      ));
      assert.equal(data.subscribers.find((subscriber) => subscriber.name === 'hotspot-one')?.totalTrafficBytes, 100);
    }
  );
});

test('traffic reader validates interface selection and returns one-shot throughput metrics', async () => {
  const commands: Array<{ command: string; args: string[] }> = [];
  await withRouterMock(
    (command, args) => {
      commands.push({ command, args });
      if (command === '/interface/print') {
        return okResponse(
          ['=name=ether1', '=type=ether', '=running=true', '=rx-byte=1234', '=tx-byte=5678'],
          ['=name=bridge1', '=type=bridge', '=running=true']
        );
      }
      if (command === '/interface/monitor-traffic') {
        return okResponse(['=rx-bits-per-second=1200', '=tx-bits-per-second=900']);
      }
      return responseSentence('!done');
    },
    async (params) => {
      const traffic = await fetchTrafficData('network-3', params, 'ether1');
      assert.equal(traffic.status, 'connected');
      assert.equal(traffic.selectedInterface, 'ether1');
      assert.equal(traffic.currentSample?.rxBitsPerSecond, 1200);
      assert.equal(traffic.currentSample?.txBitsPerSecond, 900);
      assert.equal(traffic.interfaces[0]?.rxBytes, 1234);
      await assert.rejects(() => fetchTrafficData('network-3', params, 'missing'), {
        code: 'INVALID_INPUT',
      });
    }
  );
  const monitor = commands.find((entry) => entry.command === '/interface/monitor-traffic');
  assert.ok(monitor);
  assert.ok(monitor.args.includes('=once='));
  assert.ok(monitor.args.includes('=interface=ether1'));
});

test('RouterOS !trap replies redact credentials and malformed prefixes close safely', async () => {
  const trapMessage = `access rejected for ${fakeCredentials.username} ${fakeCredentials.password}`;
  await withRouterMock(
    (command) =>
      command === '/system/resource/print'
        ? Buffer.concat([
            responseSentence('!trap', `=message=${trapMessage}`),
            responseSentence('!done'),
          ])
        : okResponse(['=name=Router']),
    async (params) => {
      await assert.rejects(
        () => testRouterConnection(params),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.equal('code' in error ? error.code : undefined, 'ROUTER_TRAP');
          assert.equal(error.message.includes(fakeCredentials.password), false);
          assert.equal(error.message.includes(fakeCredentials.username), false);
          assert.match(error.message, /\[REDACTED\]/);
          return true;
        }
      );
    }
  );

  const router = await startMockRouter(() => Buffer.from([0xf1]));
  const previous = process.env.MIKROTIK_ALLOW_PLAINTEXT;
  const previousPorts = process.env.MIKROTIK_ALLOWED_PORTS;
  process.env.MIKROTIK_ALLOW_PLAINTEXT = 'true';
  process.env.MIKROTIK_ALLOWED_PORTS = String(router.port);
  try {
    await assert.rejects(
      () => withMikroTikTestTransport(
        {
          resolve: async () => [{ address: '8.8.8.8', family: 4 }],
          connect: (_useTls, options) =>
            net.connect({ host: '127.0.0.1', port: options.port }),
        },
        () =>
          withRouterSession(
            {
              host: 'router.example.test',
              port: router.port,
              ...fakeCredentials,
              useTls: false,
              timeoutMs: 1000,
            },
            async (session) => session.run('/system/identity/print')
          )
        ),
      { code: 'PROTOCOL_ERROR' }
    );
  } finally {
    if (previous === undefined) delete process.env.MIKROTIK_ALLOW_PLAINTEXT;
    else process.env.MIKROTIK_ALLOW_PLAINTEXT = previous;
    if (previousPorts === undefined) delete process.env.MIKROTIK_ALLOWED_PORTS;
    else process.env.MIKROTIK_ALLOWED_PORTS = previousPorts;
    await router.close();
  }
});

test('network credential lookups remain strictly owner-scoped', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'netmind-step4-owner-'));
  const originalCwd = process.cwd();
  process.chdir(tempRoot);
  try {
    const storage = await import(`../server/storage.ts?step4-owner=${Date.now()}`);
    const saved = await storage.createNetwork({
      ownerTelegramUserId: 'owner-1',
      name: 'Owner network',
      host: 'router.example.invalid',
      port: 8729,
      username: 'router-user',
      password: 'private-router-password',
      useTls: true,
    });
    assert.ok(storage.getNetworkWithCredentials(saved.id, 'owner-1'));
    assert.equal(storage.getNetworkWithCredentials(saved.id, 'owner-2'), null);
    assert.equal(storage.getPublicNetworkById(saved.id, 'owner-2'), null);
  } finally {
    process.chdir(originalCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('authenticated network data endpoint pattern returns no records across owners', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'netmind-step4-endpoint-'));
  const originalCwd = process.cwd();
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  const token = '123456:offline-endpoint-test';
  process.env.TELEGRAM_BOT_TOKEN = token;
  process.chdir(tempRoot);
  let server: net.Server | undefined;
  try {
    const storage = await import(`../server/storage.ts?step4-endpoint=${Date.now()}`);
    const saved = await storage.createNetwork({
      ownerTelegramUserId: '1',
      name: 'Owner network',
      host: 'router.example.invalid',
      port: 8729,
      username: 'router-user',
      password: 'private-router-password',
      useTls: true,
    });
    const app = express();
    app.get('/api/networks/:id/monitoring', telegramAuthMiddleware, (req, res) => {
      const ownerId = req.telegramContext?.userId;
      const ownedNetwork =
        typeof ownerId === 'number'
          ? storage.getNetworkWithCredentials(req.params.id, String(ownerId))
          : null;
      if (!ownedNetwork) {
        res.status(404).json({ errorCode: 'NOT_FOUND' });
        return;
      }
      res.json({ networkId: ownedNetwork.id, name: ownedNetwork.name });
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server?.once('listening', resolve);
      server?.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');

    const makeInitData = (userId: number) => {
      const values = {
        auth_date: String(Math.floor(Date.now() / 1000)),
        query_id: `query-${userId}`,
        user: JSON.stringify({ id: userId, first_name: 'Offline' }),
      };
      const checkString = Object.entries(values)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');
      const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
      const hash = crypto.createHmac('sha256', secret).update(checkString).digest('hex');
      return new URLSearchParams({ ...values, hash }).toString();
    };
    const url = `http://127.0.0.1:${address.port}/api/networks/${saved.id}/monitoring`;
    const ownerResponse = await fetch(url, {
      headers: { 'X-Telegram-Init-Data': makeInitData(1) },
    });
    assert.equal(ownerResponse.status, 200);
    const otherOwnerResponse = await fetch(url, {
      headers: { 'X-Telegram-Init-Data': makeInitData(2) },
    });
    assert.equal(otherOwnerResponse.status, 404);
    assert.doesNotMatch(await otherOwnerResponse.text(), /private-router-password|router-user/);
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) =>
        server?.close((error) => error ? reject(error) : resolve())
      );
    }
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = originalToken;
    process.chdir(originalCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
