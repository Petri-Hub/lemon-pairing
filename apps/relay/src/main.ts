import { randomUUID } from 'node:crypto';
import {
  parseCompanionFrame,
  PROTOCOL_VERSION,
  type CompanionFrame,
  type RelayFrame,
  type TokenPayload,
} from '@lemon-pairing/protocol';
import { loadConfig } from './config';
import { Connections, type RegisteredCompanion } from './connections';
import { bearerToken, createHttpHandler, tokenMatches } from './http';
import { createMcpHandler } from './mcp';
import { PairingCodes } from './pairing-codes';
import { PassThrough } from './pass-through';
import { verifyToken } from './tokens';

interface WebSocketData {
  readonly companion: TokenPayload;
  connectionId?: string;
}

const config = loadConfig();
const codes = new PairingCodes({ ttlMs: config.codeTtlMs });
const connections = new Connections(config.maxCompanionsPerThread);
const passThrough = new PassThrough();
const httpHandler = createHttpHandler({ config, codes, connections });
const mcp = createMcpHandler(connections, passThrough);

function unauthorized(): Response {
  return new Response('unauthorized', { status: 401 });
}

function send(ws: Bun.ServerWebSocket<WebSocketData>, frame: RelayFrame): void {
  ws.send(JSON.stringify(frame));
}

function sendError(
  ws: Bun.ServerWebSocket<WebSocketData>,
  message: string,
  requestId?: string,
): void {
  send(
    ws,
    requestId === undefined
      ? { type: 'error', message }
      : { type: 'error', requestId, message },
  );
}

function registerCompanion(
  ws: Bun.ServerWebSocket<WebSocketData>,
  hello: Extract<CompanionFrame, { type: 'hello' }>,
): void {
  if (ws.data.connectionId !== undefined) {
    sendError(ws, 'connection is already registered');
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
    ...(hello.companionVersion === undefined
      ? {}
      : { companionVersion: hello.companionVersion }),
    tools: hello.studio.tools,
    connectedAt: Date.now(),
    send: (frame) => {
      send(ws, frame);
    },
    close: () => {
      ws.close();
    },
  };

  if (!connections.add(companion)) {
    sendError(ws, 'this thread already has the maximum number of companions');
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
  void mcp.notifyToolsChanged();
}

const server = Bun.serve<WebSocketData>({
  port: config.port,
  async fetch(request, bunServer) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      const token = bearerToken(request);
      const payload =
        token === null ? null : verifyToken(token, config.signingKey);
      if (payload === null) {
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

    // The socket address, not a client-supplied header: behind a tunnel the
    // header can be forged and would make the claim limiter useless.
    const clientKey = bunServer.requestIP(request)?.address ?? 'unknown';
    return httpHandler(request, clientKey);
  },
  websocket: {
    message(ws, raw) {
      const text =
        typeof raw === 'string' ? raw : Buffer.from(raw).toString('utf8');
      const frame = parseCompanionFrame(text);
      if (frame === null) {
        sendError(ws, 'invalid frame');
        return;
      }

      switch (frame.type) {
        case 'hello':
          registerCompanion(ws, frame);
          break;
        case 'ping':
          send(ws, { type: 'pong' });
          break;
        case 'mcp': {
          const connectionId = ws.data.connectionId;
          if (connectionId === undefined) {
            sendError(ws, 'register before sending MCP messages');
            return;
          }
          passThrough.settle(connectionId, frame.requestId, frame.message);
          break;
        }
      }
    },
    close(ws) {
      const connectionId = ws.data.connectionId;
      if (connectionId === undefined) return;

      connections.remove(connectionId);
      passThrough.failConnection(
        connectionId,
        'the companion disconnected before answering',
      );
      void mcp.notifyToolsChanged();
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
