import { PAIRING_CODE_TTL_MS } from '@lemon-pairing/protocol';
import { DEFAULT_MAX_COMPANIONS_PER_THREAD } from './connections';

export interface RelayConfig {
  readonly port: number;
  readonly signingKey: string;
  readonly relayToken: string;
  readonly allowedUsers: readonly string[];
  readonly codeTtlMs: number;
  readonly maxCompanionsPerThread: number;
}

const MIN_SIGNING_KEY_LENGTH = 32;

function required(
  env: Record<string, string | undefined>,
  name: string,
): string {
  const value = env[name]?.trim();
  if (value === undefined || value.length === 0) {
    throw new Error(`${name} is required`);
  }
  return value;
}

/**
 * Fails closed: a relay without a signing key, a machine token, or an explicit
 * user allowlist refuses to start instead of running in a permissive mode.
 */
export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): RelayConfig {
  const signingKey = required(env, 'LEMON_PAIRING_SIGNING_KEY');
  if (signingKey.length < MIN_SIGNING_KEY_LENGTH) {
    throw new Error(
      `LEMON_PAIRING_SIGNING_KEY must be at least ${MIN_SIGNING_KEY_LENGTH} characters`,
    );
  }

  const relayToken = required(env, 'LEMON_PAIRING_RELAY_TOKEN');
  const allowedUsers = (env.LEMON_PAIRING_USERS ?? '')
    .split(',')
    .map((user) => user.trim())
    .filter((user) => user.length > 0);

  if (allowedUsers.length === 0) {
    throw new Error('LEMON_PAIRING_USERS must list at least one user id');
  }

  const port = Number.parseInt(env.LEMON_PAIRING_PORT ?? '8080', 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('LEMON_PAIRING_PORT must be a valid port');
  }

  return {
    port,
    signingKey,
    relayToken,
    allowedUsers,
    codeTtlMs: PAIRING_CODE_TTL_MS,
    maxCompanionsPerThread: DEFAULT_MAX_COMPANIONS_PER_THREAD,
  };
}
