import { describe, expect, it } from 'vitest';
import { Connections } from '../src/connections';
import { createHttpHandler, type RelayRuntime } from '../src/http';
import { PairingCodes } from '../src/pairing-codes';

/**
 * The lab's healthcheck and Gatus both hit this route without credentials, so a
 * regression here takes the relay out of monitoring exactly when it is needed.
 */
function runtime(): RelayRuntime {
  const config = {
    port: 8080,
    signingKey: 'k'.repeat(32),
    relayToken: 'relay-token',
    codeTtlMs: 5 * 60 * 1000,
    maxCompanionsPerThread: 2,
  };

  return {
    config,
    codes: new PairingCodes({ random: (size) => new Uint8Array(size).fill(1) }),
    connections: new Connections(config.maxCompanionsPerThread),
  };
}

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`http://relay.test${path}`, init);
}

describe('health endpoint', () => {
  it('answers without any token', async () => {
    const handler = createHttpHandler(runtime());
    const response = await handler(request('/healthz'), 'client');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      connections: 0,
    });
  });

  it('answers with a token that would be rejected everywhere else', async () => {
    const handler = createHttpHandler(runtime());
    const response = await handler(
      request('/healthz', { headers: { authorization: 'Bearer wrong' } }),
      'client',
    );

    expect(response.status).toBe(200);
  });

  it('refuses anything but GET', async () => {
    const handler = createHttpHandler(runtime());
    const response = await handler(
      request('/healthz', { method: 'POST' }),
      'client',
    );

    expect(response.status).toBe(405);
  });
});
