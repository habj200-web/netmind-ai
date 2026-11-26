import assert from 'node:assert/strict';
import net from 'node:net';
import tls from 'node:tls';
import { test } from 'node:test';
import {
  createRouterTlsOptions,
  isValidRouterHost,
  validateRouterConnectionParams,
  withMikroTikTestTransport,
  withRouterSession,
} from '../server/mikrotik.ts';

const caPem = tls.rootCertificates[0];

function encodeRouterSentence(words: string[]): Buffer {
  const encoded = words.map((word) => {
    const value = Buffer.from(word, 'utf8');
    assert.ok(value.length < 0x80);
    return Buffer.concat([Buffer.from([value.length]), value]);
  });
  return Buffer.concat([...encoded, Buffer.from([0])]);
}

async function listen(server: net.Server): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}

async function withLoopbackTestTransport<T>(
  port: number,
  action: () => Promise<T>
): Promise<T> {
  const previousPorts = process.env.MIKROTIK_ALLOWED_PORTS;
  process.env.MIKROTIK_ALLOWED_PORTS = String(port);
  try {
    return await withMikroTikTestTransport(
      {
        resolve: async () => [{ address: '8.8.8.8', family: 4 }],
        connect: (_useTls, options) =>
          net.connect({ host: '127.0.0.1', port: options.port }),
      },
      action
    );
  } finally {
    if (previousPorts === undefined) delete process.env.MIKROTIK_ALLOWED_PORTS;
    else process.env.MIKROTIK_ALLOWED_PORTS = previousPorts;
  }
}

test('TLS options verify certificates and require TLS 1.2 or newer by default', () => {
  const options = createRouterTlsOptions({ host: 'router.example', port: 8729 });

  assert.equal(options.rejectUnauthorized, true);
  assert.equal(options.minVersion, 'TLSv1.2');
  assert.equal(options.port, 8729);
  assert.equal('ca' in options, false);

  const pinnedOptions = createRouterTlsOptions({
    host: '8.8.8.8',
    port: 8729,
    servername: 'router.example.test',
  });
  assert.equal(pinnedOptions.host, '8.8.8.8');
  assert.equal(pinnedOptions.servername, 'router.example.test');
  assert.equal(pinnedOptions.rejectUnauthorized, true);
  assert.equal(pinnedOptions.minVersion, 'TLSv1.2');
});

test('custom CA is accepted while a caller cannot disable certificate verification', () => {
  const attemptedOverride = {
    host: 'router.example',
    port: 8729,
    ca: caPem,
    rejectUnauthorized: false,
    minVersion: 'TLSv1',
  };
  const options = createRouterTlsOptions(attemptedOverride);

  assert.equal(options.ca, caPem);
  assert.equal(options.rejectUnauthorized, true);
  assert.equal(options.minVersion, 'TLSv1.2');
  assert.throws(
    () => createRouterTlsOptions({ host: 'router.example', port: 8729, ca: 'not a PEM' }),
    { code: 'INVALID_INPUT' }
  );
});

test('router hosts and ports are validated before opening a socket', () => {
  for (const host of ['router.example', '192.168.1.1', '2001:db8::1']) {
    assert.equal(isValidRouterHost(host), true, `${host} should be accepted`);
  }
  for (const host of [
    '',
    ' router.example',
    'router.example\n',
    'bad_host',
    'a..b',
    '-router',
    'fe80::1%1',
  ]) {
    assert.equal(isValidRouterHost(host), false, `${JSON.stringify(host)} should be rejected`);
  }

  assert.throws(
    () =>
      validateRouterConnectionParams({
        host: 'router.example',
        port: 65536,
        username: 'operator',
        password: 'secret',
      }),
    { code: 'INVALID_INPUT' }
  );
  assert.throws(
    () =>
      validateRouterConnectionParams({
        host: 'bad host',
        port: 8729,
        username: 'operator',
        password: 'secret',
      }),
    { code: 'INVALID_INPUT' }
  );
});

test('plaintext connections require an explicit server-side opt-in', () => {
  const previous = process.env.MIKROTIK_ALLOW_PLAINTEXT;
  delete process.env.MIKROTIK_ALLOW_PLAINTEXT;
  try {
    assert.throws(
      () =>
        validateRouterConnectionParams({
          host: 'router.example.test',
          port: 8728,
          username: 'operator',
          password: 'secret',
          useTls: false,
        }),
      { code: 'INVALID_INPUT' }
    );
    process.env.MIKROTIK_ALLOW_PLAINTEXT = 'true';
    assert.doesNotThrow(() =>
      validateRouterConnectionParams({
        host: 'router.example.test',
        port: 8728,
        username: 'operator',
        password: 'secret',
        useTls: false,
      })
    );
  } finally {
    if (previous === undefined) {
      delete process.env.MIKROTIK_ALLOW_PLAINTEXT;
    } else {
      process.env.MIKROTIK_ALLOW_PLAINTEXT = previous;
    }
  }
});

test('command timeout rejects and tears down the RouterOS socket', async () => {
  const server = net.createServer((socket) => {
    socket.on('data', () => undefined);
  });
  const port = await listen(server);
  let resolveClosed: (() => void) | undefined;
  const clientClosed = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });
  server.once('connection', (socket) => socket.once('close', () => resolveClosed?.()));

  const previous = process.env.MIKROTIK_ALLOW_PLAINTEXT;
  process.env.MIKROTIK_ALLOW_PLAINTEXT = 'true';
  try {
    await assert.rejects(
      withLoopbackTestTransport(
        port,
        () =>
          withRouterSession(
            {
              host: 'router.example.test',
              port,
              username: 'operator',
              password: 'secret',
              useTls: false,
              timeoutMs: 40,
            },
            async () => undefined
          )
      ),
      { code: 'TIMEOUT' }
    );
    await Promise.race([
      clientClosed,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Timed-out socket was not closed.')), 1000)
      ),
    ]);
  } finally {
    if (previous === undefined) {
      delete process.env.MIKROTIK_ALLOW_PLAINTEXT;
    } else {
      process.env.MIKROTIK_ALLOW_PLAINTEXT = previous;
    }
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});

test('router errors redact the configured password', async () => {
  const password = 'router-secret-value';
  const server = net.createServer((socket) => {
    socket.on('data', () => {
      socket.write(
        encodeRouterSentence(['!fatal', `=message=Router rejected ${password}`])
      );
    });
  });
  const port = await listen(server);
  const previous = process.env.MIKROTIK_ALLOW_PLAINTEXT;
  process.env.MIKROTIK_ALLOW_PLAINTEXT = 'true';
  try {
    await assert.rejects(
      withLoopbackTestTransport(
        port,
        () =>
          withRouterSession(
            {
              host: 'router.example.test',
              port,
              username: 'operator',
              password,
              useTls: false,
            },
            async () => undefined
          )
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal('code' in error ? error.code : undefined, 'ROUTER_TRAP');
        assert.equal(error.message.includes(password), false);
        assert.match(error.message, /\[REDACTED\]/);
        return true;
      }
    );
  } finally {
    if (previous === undefined) {
      delete process.env.MIKROTIK_ALLOW_PLAINTEXT;
    } else {
      process.env.MIKROTIK_ALLOW_PLAINTEXT = previous;
    }
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});
