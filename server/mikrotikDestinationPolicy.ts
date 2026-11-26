import { lookup as dnsLookup } from 'node:dns/promises';
import net from 'node:net';

export interface ResolvedRouterAddress {
  address: string;
  family: 4 | 6;
}

interface ParsedAddress {
  family: 4 | 6;
  value: bigint;
}

interface Cidr {
  family: 4 | 6;
  value: bigint;
  prefix: number;
}

type Resolver = (
  hostname: string
) => Promise<readonly ResolvedRouterAddress[]>;

const IPV4_PRIVATE_CIDRS = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];
const IPV6_ULA_CIDRS = ['fc00::/7'];
const IPV4_BLOCKED_CIDRS = [
  '0.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.31.196.0/24',
  '192.52.193.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '192.175.48.0/24',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4',
];
const IPV6_BLOCKED_CIDRS = [
  '::/128',
  '::1/128',
  '64:ff9b::/96',
  '64:ff9b:1::/48',
  '100::/64',
  '2001::/23',
  '2001:db8::/32',
  '2002::/16',
  '3fff::/20',
  'fc00::/7',
  'fe80::/10',
  'ff00::/8',
];

function addressBits(family: 4 | 6): number {
  return family === 4 ? 32 : 128;
}

function maskForPrefix(family: 4 | 6, prefix: number): bigint {
  const bits = BigInt(addressBits(family));
  if (prefix === 0) return 0n;
  return ((1n << bits) - 1n) ^ ((1n << (bits - BigInt(prefix))) - 1n);
}

function parseAddress(address: string): ParsedAddress | null {
  const family = net.isIP(address);
  if (family === 4) {
    const octets = address.split('.').map(Number);
    if (octets.length !== 4 || octets.some((part) => part < 0 || part > 255)) {
      return null;
    }
    return {
      family: 4,
      value: octets.reduce((value, octet) => (value << 8n) | BigInt(octet), 0n),
    };
  }
  if (family !== 6 || address.includes('%')) {
    return null;
  }

  const halves = address.toLowerCase().split('::');
  if (halves.length > 2) return null;
  const parseHalf = (half: string): number[] => {
    if (!half) return [];
    return half.split(':').flatMap((part) => {
      if (part.includes('.')) {
        const ipv4 = parseAddress(part);
        if (!ipv4 || ipv4.family !== 4) return [Number.NaN, Number.NaN];
        return [
          Number((ipv4.value >> 16n) & 0xffffn),
          Number(ipv4.value & 0xffffn),
        ];
      }
      return /^[0-9a-f]{1,4}$/.test(part) ? [Number.parseInt(part, 16)] : [Number.NaN];
    });
  };
  const left = parseHalf(halves[0]);
  const right = parseHalf(halves[1] ?? '');
  if ([...left, ...right].some((part) => !Number.isInteger(part))) return null;
  const groups = halves.length === 1
    ? left
    : [...left, ...Array<number>(8 - left.length - right.length).fill(0), ...right];
  if (groups.length !== 8) return null;
  const value = groups.reduce((result, group) => (result << 16n) | BigInt(group), 0n);
  const mappedPrefix = value >> 32n;
  if (mappedPrefix === 0xffffn) {
    return { family: 4, value: value & 0xffffffffn };
  }
  return { family: 6, value };
}

function parseCidr(value: string): Cidr | null {
  const parts = value.split('/');
  if (parts.length !== 2 || !/^(?:0|[1-9]\d*)$/.test(parts[1])) return null;
  const parsed = parseAddress(parts[0]);
  if (!parsed) return null;
  const prefix = Number(parts[1]);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > addressBits(parsed.family)) {
    return null;
  }
  return {
    ...parsed,
    prefix,
    value: parsed.value & maskForPrefix(parsed.family, prefix),
  };
}

function addressMatches(address: ParsedAddress, cidr: Cidr): boolean {
  return (
    address.family === cidr.family &&
    (address.value & maskForPrefix(cidr.family, cidr.prefix)) === cidr.value
  );
}

function privateAddressMatches(address: ParsedAddress, cidr: Cidr): boolean {
  if (!addressMatches(address, cidr)) return false;
  if (address.family === 6) return true;
  if (cidr.prefix >= addressBits(cidr.family) - 1) return true;
  const hostMask = (1n << BigInt(addressBits(cidr.family) - cidr.prefix)) - 1n;
  const broadcastAddress = cidr.value | hostMask;
  return address.value !== cidr.value && address.value !== broadcastAddress;
}

function cidrIsWithinPrivateRange(cidr: Cidr): boolean {
  const parents = (cidr.family === 4 ? IPV4_PRIVATE_CIDRS : IPV6_ULA_CIDRS)
    .map((parent) => parseCidr(parent))
    .filter((parent): parent is Cidr => parent !== null);
  return parents.some(
    (parent) =>
      cidr.family === parent.family &&
      cidr.prefix >= parent.prefix &&
      (cidr.value & maskForPrefix(parent.family, parent.prefix)) === parent.value
  );
}

function parseAllowedCidrs(env: NodeJS.ProcessEnv): Cidr[] {
  const raw = env.MIKROTIK_ALLOWED_CIDRS?.trim();
  if (!raw) return [];
  const entries = raw.split(',');
  if (entries.some((entry) => !entry.trim())) {
    throw new Error('MIKROTIK_ALLOWED_CIDRS contains an empty CIDR entry.');
  }
  return entries.map((entry) => {
    const cidr = parseCidr(entry.trim());
    if (!cidr || !cidrIsWithinPrivateRange(cidr)) {
      throw new Error(
        'MIKROTIK_ALLOWED_CIDRS must contain valid subnets wholly within private IPv4 or IPv6 ULA ranges.'
      );
    }
    return cidr;
  });
}

function parseAllowedPorts(env: NodeJS.ProcessEnv): Set<number> {
  const raw = env.MIKROTIK_ALLOWED_PORTS?.trim();
  if (!raw) return new Set([8728, 8729]);
  const entries = raw.split(',');
  if (entries.some((entry) => !/^[1-9]\d{0,4}$/.test(entry.trim()))) {
    throw new Error('MIKROTIK_ALLOWED_PORTS must be a comma-separated list of ports from 1 to 65535.');
  }
  const ports = entries.map((entry) => Number(entry.trim()));
  if (ports.some((port) => port > 65535) || new Set(ports).size !== ports.length) {
    throw new Error('MIKROTIK_ALLOWED_PORTS contains an invalid or duplicate port.');
  }
  return new Set(ports);
}

export function validateMikroTikDestinationPolicy(
  env: NodeJS.ProcessEnv = process.env
): void {
  parseAllowedCidrs(env);
  parseAllowedPorts(env);
}

export function validateMikroTikDestinationPort(
  port: number,
  env: NodeJS.ProcessEnv = process.env
): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('MikroTik destination port must be an integer between 1 and 65535.');
  }
  if (!parseAllowedPorts(env).has(port)) {
    throw new Error('MikroTik destination port is not authorized by server policy.');
  }
}

export function isAllowedMikroTikDestinationAddress(
  address: string,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const allowedCidrs = parseAllowedCidrs(env);
  const parsed = parseAddress(address);
  if (!parsed) return false;
  const blockedCidrs = (
    parsed.family === 4 ? IPV4_BLOCKED_CIDRS : IPV6_BLOCKED_CIDRS
  ).map((cidr) => parseCidr(cidr) as Cidr);
  if (blockedCidrs.some((cidr) => addressMatches(parsed, cidr))) {
    if (
      parsed.family === 4 &&
      addressMatches(parsed, parseCidr('192.168.0.0/16') as Cidr)
    ) {
      return allowedCidrs.some((cidr) => privateAddressMatches(parsed, cidr));
    }
    if (parsed.family === 6 && addressMatches(parsed, parseCidr('fc00::/7') as Cidr)) {
      return allowedCidrs.some((cidr) => privateAddressMatches(parsed, cidr));
    }
    return false;
  }

  if (parsed.family === 4) {
    const inPrivateRange = IPV4_PRIVATE_CIDRS.some((cidr) =>
      addressMatches(parsed, parseCidr(cidr) as Cidr)
    );
    return !inPrivateRange || allowedCidrs.some((cidr) => privateAddressMatches(parsed, cidr));
  }

  const globalUnicast = addressMatches(parsed, parseCidr('2000::/3') as Cidr);
  return globalUnicast;
}

export async function resolveMikroTikDestination(
  host: string,
  port: number,
  resolver: Resolver = async (hostname) =>
    (await dnsLookup(hostname, { all: true, verbatim: true })).map((result) => {
      if (result.family !== 4 && result.family !== 6) {
        throw new Error('DNS returned an unsupported address family.');
      }
      return { address: result.address, family: result.family };
    }),
  env: NodeJS.ProcessEnv = process.env
): Promise<ResolvedRouterAddress> {
  validateMikroTikDestinationPolicy(env);
  validateMikroTikDestinationPort(port, env);
  const literal = parseAddress(host);
  if (literal) {
    if (!isAllowedMikroTikDestinationAddress(host, env)) {
      throw new Error('MikroTik destination address is prohibited by server policy.');
    }
    return { address: formatAddress(literal), family: literal.family };
  }

  let results: readonly ResolvedRouterAddress[];
  try {
    results = await resolver(host);
  } catch {
    throw new Error('MikroTik destination hostname could not be resolved.');
  }
  if (results.length === 0) {
    throw new Error('MikroTik destination hostname resolved to no addresses.');
  }
  const normalized = results.map((result) => {
    const parsed = parseAddress(result.address);
    if (
      !parsed ||
      parsed.family !== result.family ||
      !isAllowedMikroTikDestinationAddress(result.address, env)
    ) {
      throw new Error('MikroTik destination hostname resolved to a prohibited address.');
    }
    return { address: formatAddress(parsed), family: parsed.family };
  });
  return normalized[0];
}

function formatAddress(address: ParsedAddress): string {
  if (address.family === 4) {
    return [24n, 16n, 8n, 0n]
      .map((shift) => Number((address.value >> shift) & 0xffn))
      .join('.');
  }
  const groups = Array.from({ length: 8 }, (_, index) =>
    Number((address.value >> BigInt((7 - index) * 16)) & 0xffffn).toString(16)
  );
  return groups.join(':');
}
