import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

const VALID = {
  LEMON_PAIRING_SIGNING_KEY: 's'.repeat(32),
  LEMON_PAIRING_RELAY_TOKEN: 'relay-token',
};

function message(env: Record<string, string | undefined>): string {
  try {
    loadConfig(env);
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

describe('loadConfig', () => {
  it('reads the required values and defaults the port', () => {
    const config = loadConfig(VALID);

    expect(config).toMatchObject({
      port: 8080,
      signingKey: VALID.LEMON_PAIRING_SIGNING_KEY,
      relayToken: 'relay-token',
    });
  });

  it('trims what a person or a compose file left around the value', () => {
    const config = loadConfig({
      LEMON_PAIRING_SIGNING_KEY: `  ${'s'.repeat(32)}  `,
      LEMON_PAIRING_RELAY_TOKEN: ' relay-token ',
      LEMON_PAIRING_PORT: ' 9090 ',
    });

    expect(config.signingKey).toBe('s'.repeat(32));
    expect(config.relayToken).toBe('relay-token');
    expect(config.port).toBe(9090);
  });

  it('reports every missing value at once, not the first one', () => {
    const text = message({});

    expect(text).toContain('LEMON_PAIRING_SIGNING_KEY');
    expect(text).toContain('LEMON_PAIRING_RELAY_TOKEN');
  });

  it('refuses a signing key that is too short', () => {
    const text = message({ ...VALID, LEMON_PAIRING_SIGNING_KEY: 'short' });

    expect(text).toContain('at least 32 characters');
  });

  it('refuses a port that is not a whole number', () => {
    expect(message({ ...VALID, LEMON_PAIRING_PORT: 'eighty' })).toContain(
      'whole number',
    );
  });

  it('refuses a port outside the usable range', () => {
    expect(message({ ...VALID, LEMON_PAIRING_PORT: '0' })).toContain(
      'between 1 and 65535',
    );
    expect(message({ ...VALID, LEMON_PAIRING_PORT: '70000' })).toContain(
      'between 1 and 65535',
    );
  });

  it('keeps the limits that are not configurable from the environment', () => {
    const config = loadConfig(VALID);

    expect(config.codeTtlMs).toBe(5 * 60 * 1000);
    expect(config.maxCompanionsPerThread).toBe(8);
  });
});
