import { describe, expect, it } from 'vitest';
import { Connections, type RegisteredCompanion } from '../src/connections';
import { createHttpHandler, type RelayRuntime } from '../src/http';
import { PairingCodes } from '../src/pairing-codes';
import { verifyToken } from '../src/tokens';

const config = {
  port: 8080,
  signingKey: 'k'.repeat(32),
  relayToken: 'relay-token',
  allowedUsers: ['user-1'],
  codeTtlMs: 5 * 60 * 1000,
  maxCompanionsPerThread: 2,
};

function runtime(): RelayRuntime {
  return {
    config,
    codes: new PairingCodes({ random: (size) => new Uint8Array(size).fill(1) }),
    connections: new Connections(config.maxCompanionsPerThread),
  };
}

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`http://relay.test${path}`, init);
}

function authed(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: {
      authorization: 'Bearer relay-token',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  };
}

async function issueCode(
  handler: ReturnType<typeof createHttpHandler>,
): Promise<string> {
  const response = await handler(
    request('/pair/codes', authed({ threadId: 'thread-1', userId: 'user-1' })),
    'client',
  );
  const body = (await response.json()) as { code: string };
  return body.code;
}

describe('relay HTTP', () => {
  it('answers health without auth', async () => {
    const handler = createHttpHandler(runtime());
    const response = await handler(request('/healthz'), 'client');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      connections: 0,
    });
  });

  it('refuses to issue a code without the relay token', async () => {
    const handler = createHttpHandler(runtime());
    const response = await handler(
      request('/pair/codes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ threadId: 'thread-1', userId: 'user-1' }),
      }),
      'client',
    );

    expect(response.status).toBe(401);
  });

  it('refuses a user outside the allowlist', async () => {
    const handler = createHttpHandler(runtime());
    const response = await handler(
      request(
        '/pair/codes',
        authed({ threadId: 'thread-1', userId: 'someone-else' }),
      ),
      'client',
    );

    expect(response.status).toBe(403);
  });

  it('claims a code once and returns a token bound to the thread', async () => {
    const state = runtime();
    const handler = createHttpHandler(state);
    const code = await issueCode(handler);

    const claim = await handler(
      request('/pair/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, label: 'My Studio', platform: 'linux' }),
      }),
      'client',
    );

    expect(claim.status).toBe(200);
    const body = (await claim.json()) as { token: string; threadId: string };
    expect(body.threadId).toBe('thread-1');
    expect(verifyToken(body.token, config.signingKey)?.userId).toBe('user-1');

    const again = await handler(
      request('/pair/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, label: 'My Studio', platform: 'linux' }),
      }),
      'client',
    );
    expect(again.status).toBe(404);
  });

  it('normalizes what a person types', async () => {
    const handler = createHttpHandler(runtime());
    const code = await issueCode(handler);

    const claim = await handler(
      request('/pair/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: code.toLowerCase().replace('-', ' '),
          label: 'S',
          platform: 'linux',
        }),
      }),
      'client',
    );

    expect(claim.status).toBe(200);
  });

  it('rate limits repeated bad claims', async () => {
    const handler = createHttpHandler(runtime());
    const attempt = (): Promise<Response> =>
      handler(
        request('/pair/claim', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            code: 'ZZZZ-ZZZZ',
            label: 'S',
            platform: 'linux',
          }),
        }),
        'same-client',
      );

    for (let index = 0; index < 10; index += 1) {
      expect((await attempt()).status).toBe(404);
    }
    expect((await attempt()).status).toBe(429);
  });

  it('refuses a companion beyond the per-thread cap', () => {
    const connections = new Connections(1);
    const companion = (id: string): RegisteredCompanion => ({
      id,
      companionId: id,
      label: 'Studio',
      threadId: 'thread-1',
      userId: 'user-1',
      platform: 'linux',
      tools: [],
      connectedAt: 0,
      send: () => undefined,
      close: () => undefined,
    });

    expect(connections.add(companion('one'))).toBe(true);
    expect(connections.add(companion('two'))).toBe(false);
  });
});
