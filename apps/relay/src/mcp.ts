import { randomUUID } from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { isToolAllowed, type StudioTool } from '@lemon-pairing/protocol';
import { z } from 'zod';
import type { Connections, RegisteredCompanion } from './connections';
import type { PassThrough } from './pass-through';

const LIST_CONNECTIONS = 'list_connections';
const BRIDGE = '_bridge';
const CONNECTION = '_connection';

const bridgeSchema = z.object({
  threadId: z.string().min(1).max(128),
  userId: z.string().min(1).max(128),
});

const connectionChoiceSchema = z.string().min(1).max(64);

const BRIDGE_PROPERTY = {
  type: 'object',
  description:
    'Filled by the Hermes plugin from the calling session. Never set it yourself.',
  properties: {
    threadId: { type: 'string' },
    userId: { type: 'string' },
  },
  required: ['threadId', 'userId'],
  additionalProperties: false,
};

const CONNECTION_PROPERTY = {
  type: 'string',
  description:
    'The paired Studio to use when this thread has more than one. See list_connections.',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isToolResult(value: unknown): value is CallToolResult {
  return isRecord(value) && Array.isArray(value.content);
}

function textResult(text: string, isError = false): CallToolResult {
  return isError
    ? { isError: true, content: [{ type: 'text', text }] }
    : { content: [{ type: 'text', text }] };
}

/**
 * Adds the two routing fields to a Studio tool's own schema, so the model sees
 * the real parameters plus how the relay identifies the thread and connection.
 */
function routingSchema(
  base: Record<string, unknown> | undefined,
  withConnection: boolean,
): Tool['inputSchema'] {
  const schema = base ?? {};
  const properties = isRecord(schema.properties) ? schema.properties : {};

  return {
    ...schema,
    type: 'object',
    properties: {
      ...properties,
      [BRIDGE]: BRIDGE_PROPERTY,
      ...(withConnection ? { [CONNECTION]: CONNECTION_PROPERTY } : {}),
    },
  };
}

function advertisedTools(connections: Connections): Tool[] {
  const byName = new Map<string, StudioTool>();
  for (const connection of connections.list()) {
    for (const tool of connection.tools) {
      if (!isToolAllowed(tool.name) || byName.has(tool.name)) continue;
      byName.set(tool.name, tool);
    }
  }

  return [
    {
      name: LIST_CONNECTIONS,
      description:
        'List the Roblox Studio companions paired with the calling thread.',
      inputSchema: routingSchema(undefined, false),
    },
    ...[...byName.values()].map((tool) => ({
      ...tool,
      inputSchema: routingSchema(tool.inputSchema, true),
    })),
  ];
}

function summary(companion: RegisteredCompanion): Record<string, unknown> {
  return {
    id: companion.id,
    label: companion.label,
    threadId: companion.threadId,
    userId: companion.userId,
    platform: companion.platform,
    ...(companion.companionVersion === undefined
      ? {}
      : { companionVersion: companion.companionVersion }),
    tools: companion.tools.map((tool) => tool.name),
  };
}

/** The one Studio of a thread, or the reason the call cannot pick one. */
function chooseConnection(
  candidates: readonly RegisteredCompanion[],
  wanted: string | undefined,
): RegisteredCompanion | string {
  if (candidates.length === 0) {
    return 'this thread has no paired Studio; ask the person to run /pair';
  }

  if (wanted !== undefined) {
    return (
      candidates.find((candidate) => candidate.id === wanted) ??
      `this thread has no Studio with id ${wanted}; use list_connections`
    );
  }

  const only = candidates[0];
  if (candidates.length === 1 && only !== undefined) return only;

  return `this thread has ${String(candidates.length)} Studios; pass _connection with one of: ${candidates
    .map((candidate) => candidate.id)
    .join(', ')}`;
}

/**
 * The relay's own MCP server: the connection list plus every allowlisted tool
 * the paired companions report, forwarded to the Studio on the other side.
 *
 * Each `initialize` gets its own server and transport, kept by session id.
 * A client that loses its session, or a relay that never restarted while the
 * client did, gets a fresh one instead of the SDK's "already initialized"
 * refusal — the Hermes side must be able to reconnect on its own.
 */
const SESSION_IDLE_MS = 10 * 60 * 1000;
const MAX_SESSIONS = 4;

interface McpSession {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- low-level server on purpose
  readonly server: Server;
  readonly transport: WebStandardStreamableHTTPServerTransport;
  lastUsed: number;
}

export function createMcpHandler(
  connections: Connections,
  passThrough: PassThrough,
): {
  handle: (request: Request) => Promise<Response>;
  notifyToolsChanged: () => Promise<boolean>;
} {
  const sessions = new Map<string, McpSession>();
  let lastToolsFingerprint = JSON.stringify(advertisedTools(connections));

  function closeSession(session: McpSession): void {
    void session.transport.close();
    void session.server.close();
  }

  function evictSessions(): void {
    const now = Date.now();
    for (const [id, session] of sessions) {
      if (now - session.lastUsed < SESSION_IDLE_MS) continue;
      sessions.delete(id);
      closeSession(session);
    }

    while (sessions.size > MAX_SESSIONS) {
      const oldest = [...sessions.entries()].sort(
        (left, right) => left[1].lastUsed - right[1].lastUsed,
      )[0];
      if (oldest === undefined) break;
      sessions.delete(oldest[0]);
      closeSession(oldest[1]);
    }
  }

  async function openSession(): Promise<{
    session: McpSession;
    sessionId: () => string;
  }> {
    let sessionId = '';

    // The tool list follows the connected companions, and McpServer registers
    // tools once at startup; the low-level server can answer tools/list per call.
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- see above
    const server = new Server(
      { name: 'lemon-pairing', version: '0.1.0' },
      { capabilities: { tools: { listChanged: true } } },
    );

    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: advertisedTools(connections),
    }));

    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const args = isRecord(request.params.arguments)
        ? request.params.arguments
        : {};

      // The bridge comes from the plugin, never from the model (threat T7).
      const bridge = bridgeSchema.safeParse(args[BRIDGE]);
      if (!bridge.success) {
        return textResult(
          'a Studio call needs a paired thread; the Hermes plugin adds _bridge',
          true,
        );
      }

      // Ownership is the thread, not the user: one thread may hold Studios
      // paired by different people, so `userId` is recorded and not routed on.
      const candidates = connections.forThread(bridge.data.threadId);

      if (request.params.name === LIST_CONNECTIONS) {
        return textResult(JSON.stringify(candidates.map(summary)));
      }

      const name = request.params.name;
      if (!isToolAllowed(name)) {
        return textResult(`the relay does not forward ${name}`, true);
      }

      const choice = connectionChoiceSchema.safeParse(args[CONNECTION]);
      if (args[CONNECTION] !== undefined && !choice.success) {
        return textResult(
          '_connection must be a connection id from list_connections',
          true,
        );
      }

      const target = chooseConnection(
        candidates,
        choice.success ? choice.data : undefined,
      );
      if (typeof target === 'string') return textResult(target, true);

      if (!target.tools.some((tool) => tool.name === name)) {
        return textResult(`${target.label} does not expose ${name}`, true);
      }

      const forwarded = Object.fromEntries(
        Object.entries(args).filter(
          ([key]) => key !== BRIDGE && key !== CONNECTION,
        ),
      );

      try {
        const response = await passThrough.call(target, {
          jsonrpc: '2.0',
          id: randomUUID(),
          method: 'tools/call',
          params: { name, arguments: forwarded },
        });

        if (response.error !== undefined) {
          return textResult(response.error.message, true);
        }
        if (!isToolResult(response.result)) {
          return textResult(
            'the Studio returned an unexpected tool result',
            true,
          );
        }
        return response.result;
      } catch (error) {
        return textResult(
          error instanceof Error ? error.message : String(error),
          true,
        );
      }
    });

    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id) => {
        sessionId = id;
      },
      onsessionclosed: (id) => {
        const session = sessions.get(id);
        if (session === undefined) return;
        sessions.delete(id);
        closeSession(session);
      },
    });

    const session: McpSession = { server, transport, lastUsed: Date.now() };
    await server.connect(transport);
    return { session, sessionId: () => sessionId };
  }

  return {
    async handle(request: Request): Promise<Response> {
      const requested = request.headers.get('mcp-session-id');
      if (requested !== null) {
        const session = sessions.get(requested);
        if (session === undefined) {
          // The client must initialize again; a 400 here would make the SDK
          // give up and need a restart of both sides.
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: null,
              error: { code: -32000, message: 'unknown session' },
            }),
            {
              status: 404,
              headers: { 'content-type': 'application/json' },
            },
          );
        }

        session.lastUsed = Date.now();
        return session.transport.handleRequest(request);
      }

      const { session, sessionId } = await openSession();
      const response = await session.transport.handleRequest(request);
      const id = sessionId();
      if (id.length === 0) {
        // Not an initialize (a notification, or a malformed call): nothing to
        // keep, so the transport does not linger.
        closeSession(session);
        return response;
      }

      session.lastUsed = Date.now();
      sessions.set(id, session);
      evictSessions();
      return response;
    },
    async notifyToolsChanged(): Promise<boolean> {
      const fingerprint = JSON.stringify(advertisedTools(connections));
      if (fingerprint === lastToolsFingerprint) return false;
      lastToolsFingerprint = fingerprint;

      await Promise.allSettled(
        [...sessions.values()].map((session) =>
          session.server.sendToolListChanged(),
        ),
      );
      return true;
    },
  };
}
