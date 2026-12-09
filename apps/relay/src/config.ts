import { z } from 'zod';
import { PAIRING_CODE_TTL_MS } from '@lemon-pairing/protocol';
import { DEFAULT_MAX_COMPANIONS_PER_THREAD } from './connections';

export interface RelayConfig {
  readonly port: number;
  readonly signingKey: string;
  readonly relayToken: string;
  readonly codeTtlMs: number;
  readonly maxCompanionsPerThread: number;
}

const MIN_SIGNING_KEY_LENGTH = 32;

/**
 * The environment is the only boundary not written by us, so it is parsed like
 * every other one. Missing values become empty strings so each rule reports the
 * variable it is about instead of "expected string, received undefined".
 */
const envSchema = z.object({
  LEMON_PAIRING_SIGNING_KEY: z
    .string()
    .trim()
    .min(
      MIN_SIGNING_KEY_LENGTH,
      `LEMON_PAIRING_SIGNING_KEY must be at least ${MIN_SIGNING_KEY_LENGTH} characters`,
    ),
  LEMON_PAIRING_RELAY_TOKEN: z
    .string()
    .trim()
    .min(1, 'LEMON_PAIRING_RELAY_TOKEN is required'),
  LEMON_PAIRING_PORT: z
    .string()
    .trim()
    .transform((value) => Number(value))
    .refine(Number.isInteger, 'LEMON_PAIRING_PORT must be a whole number')
    .refine(
      (port) => port >= 1 && port <= 65535,
      'LEMON_PAIRING_PORT must be between 1 and 65535',
    ),
});

function rawEnv(env: Record<string, string | undefined>) {
  return {
    LEMON_PAIRING_SIGNING_KEY: env.LEMON_PAIRING_SIGNING_KEY ?? '',
    LEMON_PAIRING_RELAY_TOKEN: env.LEMON_PAIRING_RELAY_TOKEN ?? '',
    LEMON_PAIRING_PORT: env.LEMON_PAIRING_PORT ?? '8080',
  };
}

/**
 * Fails closed and reports every problem at once: a relay without a signing key
 * or a machine token refuses to start instead of running in a permissive mode.
 *
 * Who may pair is Hermes' decision, made where `/pair` is allowed, so the relay
 * keeps no user list of its own.
 */
export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): RelayConfig {
  const parsed = envSchema.safeParse(rawEnv(env));
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => issue.message)
      .join('\n');
    throw new Error(`invalid relay configuration:\n${details}`);
  }

  return {
    port: parsed.data.LEMON_PAIRING_PORT,
    signingKey: parsed.data.LEMON_PAIRING_SIGNING_KEY,
    relayToken: parsed.data.LEMON_PAIRING_RELAY_TOKEN,
    codeTtlMs: PAIRING_CODE_TTL_MS,
    maxCompanionsPerThread: DEFAULT_MAX_COMPANIONS_PER_THREAD,
  };
}
