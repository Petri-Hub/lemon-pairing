import { randomUUID } from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { Connections } from './connections';

const LIST_CONNECTIONS = 'list_connections';

/**
 * The relay's own MCP server. Slice 1 exposes only the connection list; the
 * pass-through tools arrive in slice 2, once the companion pipe is wired.
 *
 * One server instance with a session id generator keeps `initialize` state
 * across requests, which a single Hermes client needs. The SDK refuses to
 * reuse a stateless transport, so the transport stays stateful on purpose.
 */
export function createMcpHandler(connections: Connections): {
  handle: (request: Request) => Promise<Response>;
} {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the pass-through needs raw request handlers
  const server = new Server(
    { name: 'lemon-pairing', version: '0.1.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [
      {
        name: LIST_CONNECTIONS,
        description:
          'List the Roblox Studio companions currently paired with this relay.',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, (request) => {
    if (request.params.name !== LIST_CONNECTIONS) {
      return {
        isError: true,
        content: [
          { type: 'text', text: `unknown tool: ${request.params.name}` },
        ],
      };
    }

    const entries = connections.list().map((companion) => ({
      id: companion.id,
      label: companion.label,
      threadId: companion.threadId,
      userId: companion.userId,
      platform: companion.platform,
      tools: companion.tools,
    }));

    return {
      content: [{ type: 'text', text: JSON.stringify(entries) }],
    };
  });

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    sessionIdGenerator: () => randomUUID(),
  });

  void server.connect(transport);

  return { handle: (request) => transport.handleRequest(request) };
}
