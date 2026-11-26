import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isAllowedMikroTikDestinationAddress,
  resolveMikroTikDestination,
  validateMikroTikDestinationPolicy,
  validateMikroTikDestinationPort,
  type ResolvedRouterAddress,
} from '../server/mikrotikDestinationPolicy.ts';

const noPrivateRanges: NodeJS.ProcessEnv = {};

function resolver(...addresses: ResolvedRouterAddress[]) {
  return async () => addresses;
}

test('allows globally routable IPv4 and IPv6 destinations', () => {
  assert.equal(isAllowedMikroTikDestinationAddress('8.8.8.8', noPrivateRanges), true);
  assert.equal(
    isAllowedMikroTikDestinationAddress('2606:4700:4700::1111', noPrivateRanges),
    true
  );
});

test('rejects loopback, link-local, unspecified, multicast, broadcast, and reserved addresses', () => {
  for (const address of [
    '127.0.0.1',
    '::1',
    '169.254.10.2',
    'fe80::1',
    '0.0.0.0',
    '::',
    '224.0.0.1',
    'ff02::1',
    '255.255.255.255',
    '240.0.0.1',
    '192.0.2.1',
    '2001:db8::1',
    '3fff::1',
  ]) {
    assert.equal(
      isAllowedMikroTikDestinationAddress(address, noPrivateRanges),
      false,
      `${address} must be blocked`
    );
  }
});

test('rejects cloud metadata and IPv4-mapped IPv6 special destinations', () => {
  for (const address of [
    '169.254.169.254',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:10.0.0.1',
  ]) {
    assert.equal(isAllowedMikroTikDestinationAddress(address, noPrivateRanges), false);
  }
});

test('private IPv4 and IPv6 ULA require a matching explicit CIDR allowlist', () => {
  assert.equal(isAllowedMikroTikDestinationAddress('10.4.5.6', noPrivateRanges), false);
  assert.equal(isAllowedMikroTikDestinationAddress('172.20.1.5', noPrivateRanges), false);
  assert.equal(isAllowedMikroTikDestinationAddress('192.168.10.5', noPrivateRanges), false);
  assert.equal(isAllowedMikroTikDestinationAddress('fd12:3456::5', noPrivateRanges), false);

  const allowed: NodeJS.ProcessEnv = {
    MIKROTIK_ALLOWED_CIDRS: '192.168.10.0/24,fd12:3456::/48',
  };
  assert.equal(isAllowedMikroTikDestinationAddress('192.168.10.5', allowed), true);
  assert.equal(isAllowedMikroTikDestinationAddress('fd12:3456::5', allowed), true);
  assert.equal(isAllowedMikroTikDestinationAddress('192.168.11.5', allowed), false);
  assert.equal(isAllowedMikroTikDestinationAddress('fd12:3457::5', allowed), false);

  const broadNonPrivate: NodeJS.ProcessEnv = {
    MIKROTIK_ALLOWED_CIDRS: '0.0.0.0/0',
  };
  assert.throws(() => validateMikroTikDestinationPolicy(broadNonPrivate), /private IPv4 or IPv6 ULA/);
});

test('CIDR boundaries are enforced and prohibited special ranges cannot be allowlisted', () => {
  const allowed: NodeJS.ProcessEnv = {
    MIKROTIK_ALLOWED_CIDRS: '192.168.10.0/24',
  };
  assert.equal(isAllowedMikroTikDestinationAddress('192.168.10.0', allowed), false);
  assert.equal(isAllowedMikroTikDestinationAddress('192.168.10.1', allowed), true);
  assert.equal(isAllowedMikroTikDestinationAddress('192.168.10.254', allowed), true);
  assert.equal(isAllowedMikroTikDestinationAddress('192.168.10.255', allowed), false);
  assert.equal(isAllowedMikroTikDestinationAddress('192.168.11.0', allowed), false);

  const metadataAllowlist: NodeJS.ProcessEnv = {
    MIKROTIK_ALLOWED_CIDRS: '169.254.169.254/32',
  };
  assert.throws(() => validateMikroTikDestinationPolicy(metadataAllowlist), /private IPv4 or IPv6 ULA/);
  assert.equal(
    isAllowedMikroTikDestinationAddress('169.254.169.254', {
      MIKROTIK_ALLOWED_CIDRS: '192.168.10.0/24',
    }),
    false
  );
});

test('malformed CIDR policy fails closed, including for public destinations', async () => {
  const malformed: NodeJS.ProcessEnv = {
    MIKROTIK_ALLOWED_CIDRS: '192.168.10.0/33',
  };
  assert.throws(() => validateMikroTikDestinationPolicy(malformed), /valid subnets/);
  await assert.rejects(
    resolveMikroTikDestination('router.example.test', 8729, resolver({
      address: '8.8.8.8',
      family: 4,
    }), malformed),
    /valid subnets/
  );
});

test('DNS resolution rejects unsafe and mixed safe/unsafe results', async () => {
  await assert.rejects(
    resolveMikroTikDestination('router.example.test', 8729, resolver({
      address: '127.0.0.1',
      family: 4,
    }), noPrivateRanges),
    /prohibited address/
  );
  await assert.rejects(
    resolveMikroTikDestination(
      'router.example.test',
      8729,
      resolver(
        { address: '8.8.8.8', family: 4 },
        { address: '169.254.169.254', family: 4 }
      ),
      noPrivateRanges
    ),
    /prohibited address/
  );
  await assert.rejects(
    resolveMikroTikDestination('router.example.test', 8729, resolver(), noPrivateRanges),
    /no addresses/
  );
});

test('accepts only default RouterOS ports unless custom ports are explicitly configured', () => {
  assert.doesNotThrow(() => validateMikroTikDestinationPort(8728, noPrivateRanges));
  assert.doesNotThrow(() => validateMikroTikDestinationPort(8729, noPrivateRanges));
  for (const port of [0, -1, 8727, 8730, 65536, 1.5]) {
    assert.throws(() => validateMikroTikDestinationPort(port, noPrivateRanges));
  }
  assert.throws(
    () => validateMikroTikDestinationPort(9000, noPrivateRanges),
    /not authorized/
  );
  assert.doesNotThrow(() =>
    validateMikroTikDestinationPort(9000, { MIKROTIK_ALLOWED_PORTS: '8728,8729,9000' })
  );
  for (const value of ['0', '-1', '65536', '8729,', '8729,8729', '8729,abc']) {
    assert.throws(
      () => validateMikroTikDestinationPolicy({ MIKROTIK_ALLOWED_PORTS: value }),
      /MIKROTIK_ALLOWED_PORTS/
    );
  }
});
