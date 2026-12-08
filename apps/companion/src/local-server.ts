import { normalizePairingCode } from '@lemon-pairing/protocol';
import { pairingPage } from './page';
import { isJsonContentType, isLoopbackHost, isSameOrigin } from './guards';

const MAX_PAIR_BODY_BYTES = 1024;
/** Long enough for the page to paint its success state before the port vanishes. */
const CLOSE_AFTER_PAIRING_MS = 500;
const NO_STORE = { 'cache-control': 'no-store' } as const;

export interface PairedResult {
  readonly token: string;
  readonly companionId: string;
  readonly threadId: string;
}

export interface PairingServerOptions {
  readonly port: number;
  readonly relayUrl: string;
  readonly label: string;
  readonly companionId: string;
  readonly onPaired: (result: PairedResult) => Promise<void> | void;
}

type ClaimOutcome =
  | { readonly ok: true; readonly paired: PairedResult }
  | { readonly ok: false; readonly error: string };

function securityHeaders(): Record<string, string> {
  return {
    ...NO_STORE,
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-security-policy':
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; frame-ancestors 'none'",
  };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...securityHeaders(),
      'content-type': 'application/json; charset=utf-8',
    },
  });
}

async function claim(
  options: PairingServerOptions,
  code: string,
): Promise<ClaimOutcome> {
  let response: Response;
  try {
    response = await fetch(
      `${options.relayUrl.replace(/\/$/, '')}/pair/claim`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code,
          label: options.label,
          companionId: options.companionId,
        }),
      },
    );
  } catch {
    return { ok: false, error: 'could not reach the relay' };
  }

  if (!response.ok) {
    return {
      ok: false,
      error:
        response.status === 404
          ? 'that code is wrong or expired'
          : 'pairing was refused',
    };
  }

  let body: Partial<PairedResult>;
  try {
    body = (await response.json()) as Partial<PairedResult>;
  } catch {
    return { ok: false, error: 'the relay answered with something unexpected' };
  }
  if (
    typeof body.token !== 'string' ||
    typeof body.companionId !== 'string' ||
    typeof body.threadId !== 'string'
  ) {
    return { ok: false, error: 'the relay answered with something unexpected' };
  }

  return {
    ok: true,
    paired: {
      token: body.token,
      companionId: body.companionId,
      threadId: body.threadId,
    },
  };
}

/**
 * A page on loopback, not a public service: it refuses a foreign Host (DNS
 * rebinding), a foreign Origin, and any content type but JSON.
 */
export function startPairingServer(options: PairingServerOptions): {
  url: string;
  close: () => void;
} {
  const url = `http://127.0.0.1:${String(options.port)}/`;
  let closed = false;

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: options.port,
    async fetch(request) {
      const requestUrl = new URL(request.url);

      if (!isLoopbackHost(request.headers.get('host'), options.port)) {
        return new Response('forbidden host', { status: 403 });
      }

      if (request.method === 'OPTIONS')
        return new Response(null, { status: 405 });

      if (requestUrl.pathname === '/' && request.method === 'GET') {
        return new Response(pairingPage(options.port), {
          headers: {
            ...securityHeaders(),
            'content-type': 'text/html; charset=utf-8',
          },
        });
      }

      if (requestUrl.pathname !== '/api/pair' || request.method !== 'POST') {
        return json(404, { error: 'not found' });
      }

      if (!isSameOrigin(request.headers.get('origin'), options.port)) {
        return json(403, { error: 'forbidden origin' });
      }
      if (!isJsonContentType(request.headers.get('content-type'))) {
        return json(415, { error: 'expected application/json' });
      }

      const text = await request.text();
      if (text.length > MAX_PAIR_BODY_BYTES)
        return json(413, { error: 'body too large' });

      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return json(400, { error: 'invalid JSON' });
      }

      const input = body as { code?: unknown; allow?: unknown };
      if (input.allow !== true)
        return json(400, { error: 'pairing was not allowed' });
      if (typeof input.code !== 'string')
        return json(400, { error: 'missing code' });

      const code = normalizePairingCode(input.code);
      if (code === null) return json(400, { error: 'invalid pairing code' });

      const result = await claim(options, code);
      // A refused claim is always 404 to the page, whatever the relay said.
      if (!result.ok) return json(404, { error: result.error });

      await options.onPaired(result.paired);

      // Let the page show its success state before the port goes away.
      const response = json(200, {
        paired: true,
        threadId: result.paired.threadId,
      });
      setTimeout(() => {
        close();
      }, CLOSE_AFTER_PAIRING_MS);
      return response;
    },
  });

  function close(): void {
    if (closed) return;
    closed = true;
    void server.stop(true);
  }

  return { url, close };
}
