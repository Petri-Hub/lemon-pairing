import { createHmac, timingSafeEqual } from 'node:crypto';
import { tokenPayloadSchema, type TokenPayload } from '@lemon-pairing/protocol';

const CLOCK_SKEW_MS = 5 * 60 * 1000;

function sign(body: string, key: string): Buffer {
  return createHmac('sha256', key).update(body).digest();
}

export function signToken(payload: TokenPayload, key: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  return `${body}.${sign(body, key).toString('base64url')}`;
}

/**
 * Tokens are valid until the signing key rotates. That is deliberate: the relay
 * keeps no session state, so a restart must not unpair everyone. Revoking one
 * leaked token means rotating the key, which unpairs all companions.
 */
export function verifyToken(
  token: string,
  key: string,
  now: number = Date.now(),
): TokenPayload | null {
  const separator = token.lastIndexOf('.');
  if (separator <= 0 || separator === token.length - 1) return null;

  const body = token.slice(0, separator);
  const provided = Buffer.from(token.slice(separator + 1), 'base64url');
  const expected = sign(body, key);
  if (
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  )
    return null;

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const parsed = tokenPayloadSchema.safeParse(decoded);
  if (!parsed.success) return null;
  if (parsed.data.iat > now + CLOCK_SKEW_MS) return null;

  return parsed.data;
}
