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

const routingProperties = {
  [BRIDGE]: {
    type: 'object',
    description:
      'Filled by the Hermes plugin from the calling session. Never set it yourself.',
    properties: {
      threadId: { type: 'string' },
      userId: { type: 'string' },
    },
    required: ['threadId', 'userId'],
    additionalProperties: false,
  },
  [CONNECTION]: {
    type: 'string',
    description:
      'The paired Studio to use when this thread has more than one. See list_connections.',
  },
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
      [BRIDGE]: routingProperties[BRIDGE],
      ...(withConnection
        ? { [CONNECTION]: routingProperties[CONNECTION] }
        : {}),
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
      name: tool.name,
      ...(tool.description === undefined
        ? {}
        : { description: tool.description }),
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
 * One server instance with a session id generator keeps `initialize` state
 * across requests, which a single Hermes client needs. The SDK refuses to
 * reuse a stateless transport, so the transport stays stateful on purpose.
 */
export function createMcpHandler(
  connections: Connections,
  passThrough: PassThrough,
): {
  handle: (request: Request) => Promise<Response>;
} {
  // The tool list follows the connected companions, and McpServer registers
  // tools once at startup; the low-level server can answer tools/list per call.
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see above
  const server = new Server(
    { name: 'lemon-pairing', version: '0.1.0' },
    { capabilities: { tools: {} } },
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
  });

  void server.connect(transport);

  return { handle: (request) => transport.handleRequest(request) };
}
