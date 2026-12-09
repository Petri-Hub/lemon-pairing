import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { TokenPayload } from '@lemon-pairing/protocol';
import { signToken, verifyToken } from '../src/tokens';

const key = 'a'.repeat(32);

const payload: TokenPayload = {
  v: 1,
  companionId: 'companion-0001',
  threadId: 'thread-1',
  userId: 'user-1',
  label: 'Roblox With SWE',
  iat: 1_700_000_000_000,
};

describe('tokens', () => {
  it('round trips a signed payload', () => {
    const token = signToken(payload, key);
    expect(verifyToken(token, key, payload.iat)).toEqual(payload);
  });

  it('rejects a tampered body', () => {
    const token = signToken(payload, key);
    const [body, signature] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...payload, threadId: 'thread-2' }),
    ).toString('base64url');

    expect(verifyToken(`${forged}.${signature ?? ''}`, key)).toBeNull();
    expect(body).not.toEqual(forged);
  });

  it('rejects a token signed with another key', () => {
    expect(verifyToken(signToken(payload, `${key}b`), key)).toBeNull();
  });

  it('rejects a token from the future', () => {
    const token = signToken(
      { ...payload, iat: payload.iat + 60 * 60 * 1000 },
      key,
    );
    expect(verifyToken(token, key, payload.iat)).toBeNull();
  });

  it('rejects a payload that does not match the schema', () => {
    const body = Buffer.from(JSON.stringify({ v: 1 })).toString('base64url');
    const signature = createHmac('sha256', key)
      .update(body)
      .digest('base64url');

    expect(verifyToken(`${body}.${signature}`, key)).toBeNull();
  });
});
