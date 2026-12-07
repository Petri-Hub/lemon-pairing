import { randomUUID } from 'node:crypto';
import {
  parseCompanionFrame,
  PROTOCOL_VERSION,
  type RelayFrame,
  type TokenPayload,
} from '@lemon-pairing/protocol';
import { loadConfig } from './config';
import { Connections, type RegisteredCompanion } from './connections';
import { bearerToken, createHttpHandler, tokenMatches } from './http';
import { createMcpHandler } from './mcp';
import { PairingCodes } from './pairing-codes';
import { verifyToken } from './tokens';

interface WebSocketData {
  readonly companion: TokenPayload;
  connectionId?: string;
}

const config = loadConfig();
const codes = new PairingCodes({ ttlMs: config.codeTtlMs });
const connections = new Connections(config.maxCompanionsPerThread);
const httpHandler = createHttpHandler({ config, codes, connections });
const mcp = createMcpHandler(connections);

function unauthorized(): Response {
  return new Response('unauthorized', { status: 401 });
}

function send(ws: Bun.ServerWebSocket<WebSocketData>, frame: RelayFrame): void {
  ws.send(JSON.stringify(frame));
}

function registerCompanion(
  ws: Bun.ServerWebSocket<WebSocketData>,
  hello: {
    companionId: string;
    label: string;
    platform: string;
    tools: readonly string[];
  },
): void {
  if (ws.data.connectionId !== undefined) {
    send(ws, { type: 'error', message: 'connection is already registered' });
    return;
  }

  const id = randomUUID();
  const companion: RegisteredCompanion = {
    id,
    companionId: hello.companionId,
    label: hello.label,
    threadId: ws.data.companion.threadId,
    userId: ws.data.companion.userId,
    platform: hello.platform,
    tools: hello.tools,
    connectedAt: Date.now(),
    send: (frame) => {
      send(ws, frame);
    },
    close: () => {
      ws.close();
    },
  };

  if (!connections.add(companion)) {
    send(ws, {
      type: 'error',
      message: 'this thread already has the maximum number of companions',
    });
    ws.close();
    return;
  }

  ws.data.connectionId = id;
  send(ws, {
    type: 'welcome',
    protocol: PROTOCOL_VERSION,
    connectionId: id,
    threadId: companion.threadId,
  });
}

const server = Bun.serve<WebSocketData>({
  port: config.port,
  async fetch(request, bunServer) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      const token = bearerToken(request);
      const payload =
        token === null ? null : verifyToken(token, config.signingKey);
      if (payload === null || !config.allowedUsers.includes(payload.userId)) {
        return unauthorized();
      }

      if (bunServer.upgrade(request, { data: { companion: payload } }))
        return undefined;
      return new Response('websocket upgrade failed', { status: 400 });
    }

    if (url.pathname === '/mcp') {
      if (!tokenMatches(bearerToken(request), config.relayToken))
        return unauthorized();
      return mcp.handle(request);
    }

    return httpHandler(request, request.headers.get('x-real-ip') ?? 'unknown');
  },
  websocket: {
    message(ws, raw) {
      const text =
        typeof raw === 'string' ? raw : Buffer.from(raw).toString('utf8');
      const frame = parseCompanionFrame(text);
      if (frame === null) {
        send(ws, { type: 'error', message: 'invalid frame' });
        return;
      }

      switch (frame.type) {
        case 'hello':
          registerCompanion(ws, {
            companionId: frame.companionId,
            label: frame.label,
            platform: frame.platform,
            tools: frame.studio.tools,
          });
          break;
        case 'ping':
          send(ws, { type: 'pong' });
          break;
        case 'mcp':
          // Slice 2 turns this into the pass-through pipe. Until then, answer so
          // a caller does not hang waiting for a response that never comes.
          send(ws, {
            type: 'error',
            requestId: frame.requestId,
            message: 'tool pass-through is not implemented yet',
          });
          break;
      }
    },
    close(ws) {
      if (ws.data.connectionId !== undefined)
        connections.remove(ws.data.connectionId);
    },
  },
});

console.info(`lemon-pairing relay listening on :${server.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.info(`received ${signal}, closing relay`);
    void server.stop(true);
    process.exit(0);
  });
}
