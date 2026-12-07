import { randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { normalizePairingCode } from '@lemon-pairing/protocol';
import type { RelayConfig } from './config';
import type { Connections } from './connections';
import type { PairingCodes } from './pairing-codes';
import { signToken } from './tokens';

const MAX_BODY_BYTES = 8 * 1024;

const pairRequestSchema = z.object({
  threadId: z.string().min(1).max(128),
  userId: z.string().min(1).max(128),
});

const claimRequestSchema = z.object({
  code: z.string().min(1).max(32),
  label: z.string().min(1).max(80),
  platform: z.string().min(1).max(40),
  companionId: z.string().min(8).max(64).optional(),
});

export interface RelayRuntime {
  readonly config: RelayConfig;
  readonly codes: PairingCodes;
  readonly connections: Connections;
}

const NO_STORE = { 'cache-control': 'no-store' } as const;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...NO_STORE, 'content-type': 'application/json; charset=utf-8' },
  });
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (header === null) return null;

  const match = /^Bearer (.+)$/.exec(header);
  return match?.[1] ?? null;
}

export function tokenMatches(
  provided: string | null,
  expected: string,
): boolean {
  if (provided === null) return false;

  const left = Buffer.from(provided, 'utf8');
  const right = Buffer.from(expected, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

async function readJson(request: Request): Promise<unknown> {
  // The declared length can lie, so the body is measured again below.
  const declared = request.headers.get('content-length');
  if (declared !== null && Number.parseInt(declared, 10) > MAX_BODY_BYTES)
    return undefined;

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return undefined;

  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Small fixed-window limiter so a guessed code cannot be brute-forced. */
export class AttemptLimiter {
  readonly #max: number;
  readonly #windowMs: number;
  readonly #now: () => number;
  readonly #hits = new Map<string, { count: number; resetAt: number }>();

  constructor(max = 10, windowMs = 60_000, now: () => number = Date.now) {
    this.#max = max;
    this.#windowMs = windowMs;
    this.#now = now;
  }

  allow(key: string): boolean {
    const now = this.#now();
    const current = this.#hits.get(key);
    if (current === undefined || current.resetAt <= now) {
      this.#hits.set(key, { count: 1, resetAt: now + this.#windowMs });
      return true;
    }

    if (current.count >= this.#max) return false;
    current.count += 1;
    return true;
  }
}

export type HttpHandler = (
  request: Request,
  clientKey: string,
) => Promise<Response>;

export function createHttpHandler(runtime: RelayRuntime): HttpHandler {
  const limiter = new AttemptLimiter();

  return async (request, clientKey) => {
    const url = new URL(request.url);

    if (url.pathname === '/healthz') {
      if (request.method !== 'GET')
        return json(405, { error: 'method not allowed' });
      return json(200, { ok: true, connections: runtime.connections.size });
    }

    if (url.pathname === '/pair/codes') {
      if (request.method !== 'POST')
        return json(405, { error: 'method not allowed' });
      if (!tokenMatches(bearerToken(request), runtime.config.relayToken)) {
        return json(401, { error: 'unauthorized' });
      }

      const parsed = pairRequestSchema.safeParse(await readJson(request));
      if (!parsed.success) return json(400, { error: 'invalid request' });

      const { threadId, userId } = parsed.data;
      if (!runtime.config.allowedUsers.includes(userId)) {
        return json(403, { error: 'user is not allowed to pair' });
      }

      const pending = runtime.codes.issue(threadId, userId);
      return json(200, { code: pending.code, expiresAt: pending.expiresAt });
    }

    if (url.pathname === '/pair/claim') {
      if (request.method !== 'POST')
        return json(405, { error: 'method not allowed' });
      if (!limiter.allow(clientKey))
        return json(429, { error: 'too many attempts' });

      const parsed = claimRequestSchema.safeParse(await readJson(request));
      if (!parsed.success) return json(400, { error: 'invalid request' });

      const { code, label, companionId: requestedId } = parsed.data;
      const normalized = normalizePairingCode(code);
      if (normalized === null)
        return json(400, { error: 'invalid pairing code' });

      const pending = runtime.codes.claim(normalized);
      if (pending === null)
        return json(404, { error: 'pairing code not found' });
      if (!runtime.config.allowedUsers.includes(pending.userId)) {
        return json(403, { error: 'user is not allowed to pair' });
      }

      const companionId = requestedId ?? randomUUID();
      const token = signToken(
        {
          v: 1,
          companionId,
          threadId: pending.threadId,
          userId: pending.userId,
          label,
          iat: Date.now(),
        },
        runtime.config.signingKey,
      );

      return json(200, {
        token,
        companionId,
        threadId: pending.threadId,
        userId: pending.userId,
      });
    }

    return json(404, { error: 'not found' });
  };
}
